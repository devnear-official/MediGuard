"""What the optional AI second readers (Claude, Gemini) share: what they are asked for and how their answers are cleaned.

Rules (enforced here, in the pipeline and in tests):
  * Only called when the request carries explicit consent AND the mode asks for it AND a key is configured.
  * A value that is not legible is null. The model is told never to guess.
  * Nothing the model returns or is sent is ever logged (only request id, status, latency and token counts).
  * The answer is never ground truth: a human reviews and confirms everything.
"""
from __future__ import annotations

import base64
import re
from dataclasses import dataclass, field

import cv2
import numpy as np

from .config import Settings
from .normalize import parse_dose_pattern

MAX_IMAGE_SIDE = 2400  # minimum necessary resolution; larger images are downscaled before leaving the server

HEADER_KEYS = ("patient_name", "patient_age", "patient_sex", "doctor_name", "doctor_specialty", "facility", "prescription_date", "diagnosis", "advice", "follow_up")
MEDICINE_KEYS = ("name", "strength", "form", "route", "dose", "dose_pattern", "frequency", "timing", "duration_days", "instructions")
LEGIBILITY = ("clear", "uncertain", "illegible")
TIMINGS = {"before_meal", "after_meal", "with_meal"}
LIMITS = {"strength": 60, "form": 60, "route": 60, "dose": 60, "frequency": 100, "instructions": 500}  # the API's field limits

PROMPT = (
    "You transcribe a photographed medical prescription into JSON matching the schema. The result is shown to the patient, who checks every field against the paper before it is saved.\n"
    "Rules:\n"
    "- Transcribe only what is visible. If a value is absent or not legible, leave it empty. Never guess or complete a medicine name, strength or dose: a wrong medicine is far more harmful than a blank one.\n"
    "- Read the whole page: letterhead, patient line, date, every medicine (including gels, paints, drops and syrups written under advice), advice, tests and follow-up.\n"
    "- legibility is \"clear\" only when you are sure of the medicine name; \"uncertain\" when you can read it but other readings are plausible (put up to 3 in alternatives); \"illegible\" when you cannot read it.\n"
    "- A bracket or note covering several medicines (for example \"after meals\") applies to each of them.\n"
    "- Keep strengths exactly as written, with the unit. Do not convert units.\n"
    "- dose_pattern is morning+noon+night written with plus signs (1-0-1 becomes 1+0+1). frequency is a code such as OD, BD, TDS, QID, SOS, only if written.\n"
    "- timing is before_meal, after_meal or with_meal, only if written. duration_days is a number of days (1 week is 7).\n"
    "- prescription_date is YYYY-MM-DD when day, month and year are unambiguous (dates in Bangladesh and India are day/month/year), otherwise exactly as written.\n"
    "- Prescriptions from Bangladesh often mix English medicine names with Bangla instructions. Read the Bangla too; it belongs to the medicine it is written beside or under.\n"
    "  Bangla digits are ordinary digits: ১+০+১ is 1+0+1. A duration after an arrow goes in duration_days (দিন = days, সপ্তাহ = 7 days, মাস = 30 days, so ২ মাস is 60).\n"
    "  খাবার আগে or খালি পেটে is before_meal; খাবার পরে or ভরা পেটে is after_meal. Put wording that does not fit a field (চলবে, প্রতি শনিবার, দিনে দুইবার, how to apply) in instructions, in Bangla as written.\n"
    "- Handwritten Bangla ১ (one) is a curl that looks like a Latin 2 or 9. Inside a dose such as 0+১+0 it is 1. Report 2 only when it is really ২ or a Latin 2.\n"
    "- A medicine or order that is struck through or crossed out is cancelled: leave it out of medicines.\n"
    "- dose_pattern holds only the numbers and plus signs. Meal notes beside it go in timing (A/M or PC is after_meal, B/M or AC is before_meal); anything else goes in instructions.\n"
    "- Do not translate, interpret or add medical advice.\n"
    "A first machine reading may be given to show which fields were uncertain. It is often wrong for handwriting; trust the image.\n"
)


class ReaderError(Exception):
    def __init__(self, kind: str, retryable: bool = False) -> None:
        super().__init__(kind)
        self.kind, self.retryable = kind, retryable


@dataclass
class ReaderOutput:
    data: dict
    request_id: str
    model: str
    latency_ms: int
    prompt_tokens: int | None = None
    output_tokens: int | None = None
    attempts: int = 1
    extra: dict = field(default_factory=dict)


def request_text(native_summary: dict) -> str:
    if not native_summary.get("native_text"):
        return "Transcribe this prescription."
    return ("Uncertain fields in the first reading: " + ", ".join(native_summary.get("uncertain_fields") or ["none flagged"])
            + "\nFirst machine reading:\n" + (native_summary.get("native_text") or "")[:4000])


def encode_jpeg(img: np.ndarray) -> str:
    h, w = img.shape[:2]
    s = MAX_IMAGE_SIDE / max(h, w)
    if s < 1:
        img = cv2.resize(img, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
    ok, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 88])
    if not ok:
        raise ReaderError("image_encode_failed")
    return base64.b64encode(buf.tobytes()).decode()


def _text(v, limit: int = 200) -> str | None:
    return v.strip()[:limit] if isinstance(v, str) and v.strip() and v.strip().lower() not in {"null", "n/a", "none", "[illegible]", "illegible"} else None


def clean(raw: dict) -> dict:
    """Defensive normalisation of the model's JSON. Unknown keys are dropped; empty and non-strings become null."""
    meds = []
    for m in (raw.get("medicines") or [])[:40]:
        if not isinstance(m, dict):
            continue
        out = {k: _text(m.get(k), LIMITS.get(k, 200)) for k in MEDICINE_KEYS}
        if out["timing"] not in TIMINGS:
            out["timing"] = None
        # the review form only accepts "1+0+1" and a plain number of days; anything else is left for the user
        written = out["dose_pattern"]
        out["dose_pattern"] = parse_dose_pattern(re.sub(r"\([^)]*\)", "", written).strip())[0] if written else None
        if written and not out["dose_pattern"]:  # never drop what was read: show it to the user instead
            out["instructions"] = "; ".join(x for x in (out["instructions"], f"Dose as written: {written}") if x)[: LIMITS["instructions"]]
        days = re.fullmatch(r"(\d{1,4})(?:\s*days?)?", out["duration_days"] or "")
        out["duration_days"] = days.group(1) if days and 1 <= int(days.group(1)) <= 3650 else None
        out["legibility"] = m.get("legibility") if m.get("legibility") in LEGIBILITY else "uncertain"
        out["alternatives"] = [a.strip()[:100] for a in (m.get("alternatives") or []) if isinstance(a, str) and a.strip()][:3]
        out["note"] = _text(m.get("note"))
        meds.append(out)
    res: dict = {k: _text(raw.get(k), 1000 if k in ("advice", "diagnosis") else 200) for k in HEADER_KEYS}
    if res["prescription_date"] and not re.fullmatch(r"\d{4}-\d{2}-\d{2}", res["prescription_date"]):
        res["prescription_date"] = None  # ambiguous date: the user types it from the paper
    res["tests"] = [t for t in (_text(x) for x in (raw.get("tests") or [])[:40]) if t]
    res["medicines"] = meds
    return res


def provider_for(settings: Settings) -> str:
    """Which AI reader to use. `auto` prefers Claude when its key is configured."""
    if settings.second_reader in ("claude", "gemini"):
        return settings.second_reader
    return "claude" if settings.anthropic_api_key else "gemini"


def make_reader(settings: Settings):
    from .claude import ClaudeClient
    from .gemini import GeminiClient

    return ClaudeClient(settings) if provider_for(settings) == "claude" else GeminiClient(settings)
