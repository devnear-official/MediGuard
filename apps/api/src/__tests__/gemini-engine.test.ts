import { describe, expect, it, vi } from "vitest";
import { loadConfig } from "../config";
import { EngineError, engineConfigured, selectEngine } from "../services/engine";
import { buildEngineResult, geminiEngine } from "../services/gemini";

const baseConfig = (overrides: Record<string, string | undefined> = {}) =>
  loadConfig({
    NODE_ENV: "test",
    MONGODB_URI: "mongodb://127.0.0.1:27017/test",
    JWT_ACCESS_SECRET: "s".repeat(48),
    ...overrides,
  } as NodeJS.ProcessEnv);

describe("direct Gemini engine selection", () => {
  it("reports configured when GEMINI_API_KEY is set without Python service", () => {
    const cfg = baseConfig({ GEMINI_API_KEY: "test-gemini-key-12345" });
    expect(engineConfigured(cfg)).toBe(true);
    expect(selectEngine(cfg)).toBeDefined();
  });

  it("prefers Gemini directly when GEMINI_DIRECT=always even if Python URL is present", async () => {
    const cfg = baseConfig({
      GEMINI_DIRECT: "always",
      GEMINI_API_KEY: "test-gemini-key-12345",
      PRESCRIPTION_SERVICE_URL: "http://127.0.0.1:8001",
      PRESCRIPTION_SERVICE_TOKEN: "t".repeat(32),
    });
    expect(engineConfigured(cfg)).toBe(true);
    const fakeFetch = vi.fn(async () =>
      new Response(
        JSON.stringify({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      patient_name: "Rahim",
                      patient_age: "35",
                      patient_sex: "Male",
                      doctor_name: "Dr. Karim",
                      doctor_specialty: null,
                      facility: null,
                      prescription_date: "2026-12-10",
                      diagnosis: null,
                      advice: null,
                      follow_up: null,
                      tests: ["CBC"],
                      medicines: [
                        {
                          name: "Napa",
                          strength: "500mg",
                          form: "Tab",
                          route: null,
                          dose: "1",
                          dose_pattern: "১+০+১",
                          frequency: null,
                          timing: "after_meal",
                          duration_days: "৭ days",
                          instructions: "জ্বর হলে",
                          legibility: "clear",
                          alternatives: [],
                          note: null,
                        },
                      ],
                    }),
                  },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    );

    const eng = geminiEngine(cfg, fakeFetch as unknown as typeof fetch);
    const out = await eng.analyze(Buffer.from("img"), "image/jpeg");

    expect(fakeFetch).toHaveBeenCalledTimes(1);
    expect(out.engine_version).toBe("gemini-direct-1");
    expect(out.hybrid?.gemini_used).toBe(true);
    expect(out.fields.doctor_name?.value).toBe("Dr. Karim");
    expect(out.medicines[0]?.name.value).toBe("Napa");
    expect(out.medicines[0]?.dose_pattern.value).toBe("1+0+1");
    expect(out.medicines[0]?.duration.value).toBe("7");
    expect(out.medicines[0]?.needs_review).toBe(true);
    expect(out.tests[0]?.value).toBe("CBC");
  });

  it("falls back to GEMINI_FALLBACK_MODEL on 429/404 and marks 400 as non-retryable", async () => {
    const cfg = baseConfig({
      GEMINI_API_KEY: "test-gemini-key-12345",
      GEMINI_MODEL: "primary-model",
      GEMINI_FALLBACK_MODEL: "fallback-model",
    });

    const urls: string[] = [];
    const fallbackFetch = vi.fn(async (input: string | URL | Request) => {
      urls.push(String(input));
      if (urls.length === 1) return new Response("rate limited", { status: 429 });
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: JSON.stringify({ tests: [], medicines: [] }) }] } }],
        }),
        { status: 200 },
      );
    });

    const eng = geminiEngine(cfg, fallbackFetch as unknown as typeof fetch);
    const res = await eng.analyze(Buffer.from("pdf"), "application/pdf");
    expect(urls[0]).toContain("primary-model");
    expect(urls[1]).toContain("fallback-model");
    expect(res.hybrid?.model).toBe("fallback-model");

    const badFetch = vi.fn(async () => new Response("bad key", { status: 400 }));
    const badEng = geminiEngine(cfg, badFetch as unknown as typeof fetch);
    await expect(badEng.analyze(Buffer.from("img"), "image/png")).rejects.toMatchObject({
      retryable: false,
    });
  });

  it("preserves non-standard dose pattern in instructions instead of dropping it", () => {
    const res = buildEngineResult(
      {
        medicines: [
          {
            name: "Monas",
            strength: "10mg",
            dose_pattern: "1 at night",
            instructions: "Before sleep",
            legibility: "uncertain",
            alternatives: ["Montair"],
          },
        ],
        tests: [],
      },
      "gemini-3.5-flash-lite",
    );
    expect(res.medicines[0]?.dose_pattern.value).toBeNull();
    expect(res.medicines[0]?.instructions.value).toContain("Dose as written: 1 at night");
    expect(res.medicines[0]?.name.confidence).toBe(0.5);
  });
});
