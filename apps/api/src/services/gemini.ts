import type { Config } from "../config";
import { EngineError, EngineResult, type Engine, type EngineResultT } from "./engine";

const ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models";
const TIMEOUT_MS = 45_000;

const HEADER_KEYS = [
  "patient_name", "patient_age", "patient_sex", "doctor_name", "doctor_specialty",
  "facility", "prescription_date", "diagnosis", "advice", "follow_up",
] as const;
const MEDICINE_KEYS = [
  "name", "strength", "form", "route", "dose", "dose_pattern", "frequency", "timing", "duration_days", "instructions",
] as const;
const LEGIBILITY = ["clear", "uncertain", "illegible"] as const;
const TIMINGS = new Set(["before_meal", "after_meal", "with_meal"]);
const LIMITS: Record<string, number> = {
  strength: 60, form: 60, route: 60, dose: 60, frequency: 100, instructions: 500, advice: 2000, diagnosis: 1000,
};
const CONFIDENCE: Record<string, number> = { clear: 0.85, uncertain: 0.5, illegible: 0.2 };

const PROMPT = [
  "You transcribe a photographed or PDF medical prescription into JSON matching the schema. The result is shown to the patient, who checks every field against the paper before it is saved.",
  "Rules:",
  "- Transcribe only what is visible. If a value is absent or not legible, leave it empty. Never guess or complete a medicine name, strength or dose: a wrong medicine is far more harmful than a blank one.",
  "- Read the whole page: letterhead, patient line, date, every medicine (including gels, paints, drops and syrups written under advice), advice, tests and follow-up.",
  '- legibility is "clear" only when you are sure of the medicine name; "uncertain" when you can read it but other readings are plausible (put up to 3 in alternatives); "illegible" when you cannot read it.',
  '- A bracket or note covering several medicines (for example "after meals") applies to each of them.',
  "- Keep strengths exactly as written, with the unit. Do not convert units.",
  "- dose_pattern is morning+noon+night written with plus signs (1-0-1 becomes 1+0+1). frequency is a code such as OD, BD, TDS, QID, SOS, only if written.",
  "- timing is before_meal, after_meal or with_meal, only if written. duration_days is a number of days (1 week is 7).",
  "- prescription_date is YYYY-MM-DD when day, month and year are unambiguous (dates in Bangladesh and India are day/month/year), otherwise exactly as written.",
  "- Prescriptions from Bangladesh often mix English medicine names with Bangla instructions. Read the Bangla too; it belongs to the medicine it is written beside or under.",
  "  Bangla digits are ordinary digits: ১+০+১ is 1+0+1. A duration after an arrow goes in duration_days (দিন = days, সপ্তাহ = 7 days, মাস = 30 days, so ২ মাস is 60).",
  "  খাবার আগে or খালি পেটে is before_meal; খাবার পরে or ভরা পেটে is after_meal. Put wording that does not fit a field (চলবে, প্রতি শনিবার, দিনে দুইবার, how to apply) in instructions, in Bangla as written.",
  "- Handwritten Bangla ১ (one) is a curl that looks like a Latin 2 or 9. Inside a dose such as 0+১+0 it is 1. Report 2 only when it is really ২ or a Latin 2.",
  "- A medicine or order that is struck through or crossed out is cancelled: leave it out of medicines.",
  "- dose_pattern holds only the numbers and plus signs. Meal notes beside it go in timing (A/M or PC is after_meal, B/M or AC is before_meal); anything else goes in instructions.",
  "- Do not translate, interpret or add medical advice.",
].join("\n");

const strSchema = { type: "STRING", nullable: true };
const RESPONSE_SCHEMA = {
  type: "OBJECT",
  properties: {
    ...Object.fromEntries(HEADER_KEYS.map((k) => [k, strSchema])),
    tests: { type: "ARRAY", items: { type: "STRING" } },
    medicines: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          ...Object.fromEntries(MEDICINE_KEYS.map((k) => [k, strSchema])),
          legibility: { type: "STRING", enum: [...LEGIBILITY] },
          alternatives: { type: "ARRAY", items: { type: "STRING" } },
          note: strSchema,
        },
        required: [...MEDICINE_KEYS, "legibility"],
      },
    },
  },
  required: [...HEADER_KEYS, "tests", "medicines"],
};

const BANGLA_DIGITS: Record<string, string> = { "০": "0", "১": "1", "২": "2", "৩": "3", "৪": "4", "৫": "5", "৬": "6", "৭": "7", "৮": "8", "৯": "9" };
const toAsciiDigits = (s: string) => s.replace(/[০-৯]/g, (d) => BANGLA_DIGITS[d] ?? d);

function cleanText(v: unknown, limit = 200): string | null {
  if (typeof v !== "string") return null;
  const s = v.trim().slice(0, limit);
  if (!s || ["null", "n/a", "none", "[illegible]", "illegible"].includes(s.toLowerCase())) return null;
  return s;
}

function normalizeDosePattern(raw: string | null): string | null {
  if (!raw) return null;
  const normalized = toAsciiDigits(raw.replace(/\([^)]*\)/g, ""))
    .trim()
    .replace(/\s*[-–/+]\s*/g, "+");
  return /^\d+(?:\.\d+)?(?:\+\d+(?:\.\d+)?){2,3}$/.test(normalized) ? normalized : null;
}

function normalizeDuration(raw: string | null): string | null {
  if (!raw) return null;
  const m = toAsciiDigits(raw).trim().match(/^(\d{1,4})(?:\s*days?)?$/i);
  if (!m) return null;
  const days = Number(m[1]);
  return days >= 1 && days <= 3650 ? String(days) : null;
}

const field = (value: string | null, legibility = "clear") =>
  value === null
    ? { value: null, confidence: 0, flags: ["missing"] }
    : { value, confidence: CONFIDENCE[legibility] ?? 0.5, flags: ["ai_reading"] };

/** Normalises raw Gemini JSON into the EngineResult v1 contract expected by ScanWorker and the review UI. */
export function buildEngineResult(raw: Record<string, unknown>, model: string): EngineResultT {
  const fields: Record<string, ReturnType<typeof field>> = {};
  for (const k of HEADER_KEYS) {
    let val = cleanText(raw[k], LIMITS[k] ?? 200);
    if (k === "prescription_date" && val && !/^\d{4}-\d{2}-\d{2}$/.test(val)) val = null;
    fields[k] = field(val);
  }

  const rawMeds = Array.isArray(raw.medicines) ? raw.medicines.slice(0, 40) : [];
  const medicines = rawMeds
    .filter((m): m is Record<string, unknown> => !!m && typeof m === "object")
    .map((m) => {
      const legibility = typeof m.legibility === "string" && (LEGIBILITY as readonly string[]).includes(m.legibility) ? m.legibility : "uncertain";
      const rawName = cleanText(m.name, 200);
      const readable = !!rawName && legibility !== "illegible";
      const rawPattern = cleanText(m.dose_pattern, 60);
      const pattern = normalizeDosePattern(rawPattern);
      let instructions = cleanText(m.instructions, LIMITS.instructions);
      if (rawPattern && !pattern) {
        instructions = [instructions, `Dose as written: ${rawPattern}`].filter(Boolean).join("; ").slice(0, LIMITS.instructions);
      }
      const timingRaw = cleanText(m.timing, 40);
      const timing = timingRaw && TIMINGS.has(timingRaw) ? timingRaw : null;
      const duration = normalizeDuration(cleanText(m.duration_days, 40));
      const alternatives = Array.isArray(m.alternatives)
        ? m.alternatives.filter((a): a is string => typeof a === "string" && !!a.trim()).map((a) => a.trim().slice(0, 100)).slice(0, 3)
        : [];

      return {
        raw_text: "(AI reader)",
        name: readable ? field(rawName, legibility) : { value: null, confidence: 0, flags: ["missing"] },
        generic_suggestion: null,
        strength: field(cleanText(m.strength, LIMITS.strength), legibility),
        dose_form: field(cleanText(m.form, LIMITS.form), legibility),
        route: field(cleanText(m.route, LIMITS.route), legibility),
        dose: field(cleanText(m.dose, LIMITS.dose), legibility),
        dose_pattern: field(pattern, legibility),
        frequency: field(cleanText(m.frequency, LIMITS.frequency), legibility),
        timing: field(timing, legibility),
        duration: field(duration, legibility),
        refill: { value: null, confidence: 0, flags: ["missing"] },
        instructions: field(instructions, legibility),
        flags: ["ai_reading"],
        needs_review: true,
        source: "ai",
        alternatives,
      };
    });

  const tests = (Array.isArray(raw.tests) ? raw.tests.slice(0, 40) : [])
    .map((t) => cleanText(t, 200))
    .filter((t): t is string => t !== null)
    .map((t) => field(t));

  const candidate = {
    schema_version: "1" as const,
    engine_version: "gemini-direct-1",
    requires_review: true as const,
    ocr: { backends: [], mean_confidence: null },
    hybrid: {
      mode: "full",
      gemini_requested: true,
      gemini_used: true,
      skipped_reason: null,
      model,
      provider: "gemini",
      fusion_status: "needs_review" as const,
      summary: {},
      fields: [],
      gemini_only_medicines: [],
    },
    fields,
    medicines,
    tests,
    warnings: medicines.length === 0 && tests.length === 0 ? ["no_medicines_detected"] : [],
    page_count: 1,
    raw_text: "",
  };

  const parsed = EngineResult.safeParse(candidate);
  if (!parsed.success) throw new EngineError("Gemini result failed schema validation", false);
  return parsed.data;
}

async function callGemini(apiKey: string, model: string, bytes: Buffer, mime: string, fetchImpl: typeof fetch): Promise<Record<string, unknown>> {
  const body = {
    contents: [{
      parts: [
        { text: `${PROMPT}\nTranscribe this prescription.` },
        { inline_data: { mime_type: mime, data: bytes.toString("base64") } },
      ],
    }],
    generationConfig: {
      temperature: 0,
      responseMimeType: "application/json",
      responseSchema: RESPONSE_SCHEMA,
    },
  };

  let res: Response;
  try {
    res = await fetchImpl(`${ENDPOINT}/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": apiKey },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    throw new EngineError("Gemini API unreachable or timed out", true);
  }

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    const retryable = res.status === 429 || res.status >= 500 || res.status === 404;
    throw new EngineError(`Gemini API responded ${res.status}${detail ? `: ${detail.slice(0, 200)}` : ""}`, retryable);
  }

  const payload = await res.json().catch(() => null) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> } | null;
  const text = payload?.candidates?.[0]?.content?.parts?.[0]?.text;
  if (!text) throw new EngineError("Gemini API returned no content", false);
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new EngineError("Gemini API returned invalid JSON", false);
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new EngineError("Gemini API returned unexpected JSON shape", false);
  }
  return data as Record<string, unknown>;
}

/** Direct Gemini API prescription engine (runs inside Node.js without Python). */
export function geminiEngine(c: Config, fetchImpl: typeof fetch = fetch): Engine {
  return {
    async analyze(bytes, mime) {
      const apiKey = c.GEMINI_API_KEY;
      if (!apiKey) throw new EngineError("GEMINI_API_KEY is not configured", false);
      const primary = c.GEMINI_MODEL;
      const fallback = c.GEMINI_FALLBACK_MODEL;
      try {
        const raw = await callGemini(apiKey, primary, bytes, mime, fetchImpl);
        return buildEngineResult(raw, primary);
      } catch (e) {
        if (!(e instanceof EngineError && e.retryable && fallback && fallback !== primary)) throw e;
        const raw = await callGemini(apiKey, fallback, bytes, mime, fetchImpl);
        return buildEngineResult(raw, fallback);
      }
    },
  };
}
