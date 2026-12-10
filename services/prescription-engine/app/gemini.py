"""Optional Gemini second reader.

Rules (enforced here and in tests):
  * Only called by the pipeline when the request carries explicit consent AND the mode asks for it AND a key is configured.
  * Returns STRUCTURED, nullable fields; illegible -> null + legibility "illegible". It is told never to guess.
  * The result is an independent opinion that `fusion.py` compares with the native OCR. It is never ground truth.
  * Backend-only: the key comes from the environment, requests have a timeout and a bounded retry, nothing the model
    returns or is sent is ever logged (only request id, status, latency and token counts).
"""
from __future__ import annotations

import base64
import json
import logging
import time
import uuid
from dataclasses import dataclass, field

import cv2
import numpy as np

from .config import Settings

log = logging.getLogger("engine.gemini")

ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
MAX_IMAGE_SIDE = 1800  # minimum necessary resolution; larger images are downscaled before leaving the server

_STR = {"type": "STRING", "nullable": True}
RESPONSE_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "patient_name": _STR, "patient_age": _STR, "doctor_name": _STR, "prescription_date": _STR, "diagnosis": _STR,
        "medicines": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {
                    "name": _STR, "strength": _STR, "dose_pattern": _STR, "frequency": _STR, "duration_days": _STR,
                    "legibility": {"type": "STRING", "enum": ["clear", "uncertain", "illegible"]},
                    "alternatives": {"type": "ARRAY", "items": {"type": "STRING"}},
                    "note": _STR,
                },
                "required": ["name", "legibility"],
            },
        },
    },
    "required": ["medicines"],
}

PROMPT = (
    "You are a second reader for a medical prescription. Read the IMAGE yourself and return JSON that matches the schema.\n"
    "Rules:\n"
    "- Transcribe only what is visible. If any value is not legible, return null for it and legibility \"illegible\". NEVER guess or complete a medicine name, strength or dose.\n"
    "- If you can read it but are not sure, set legibility \"uncertain\" and put other plausible readings in `alternatives` (at most 3).\n"
    "- Keep strengths exactly as written including the unit (mg, mcg, ml, g, IU). Do not convert units.\n"
    "- dose_pattern is written like 1+0+1 only if it is visibly written that way. frequency is a code such as OD, BD, TDS, QID, SOS only if visible.\n"
    "- Do not interpret, translate or give medical advice.\n"
    "A first machine reading is given below ONLY to tell you which fields were uncertain. It may be wrong; trust the image over it.\n"
)


class GeminiError(Exception):
    def __init__(self, kind: str, retryable: bool = False) -> None:
        super().__init__(kind)
        self.kind, self.retryable = kind, retryable


@dataclass
class GeminiOutput:
    data: dict
    request_id: str
    model: str
    latency_ms: int
    prompt_tokens: int | None = None
    output_tokens: int | None = None
    attempts: int = 1
    extra: dict = field(default_factory=dict)


def _encode(img: np.ndarray) -> str:
    h, w = img.shape[:2]
    s = MAX_IMAGE_SIDE / max(h, w)
    if s < 1:
        img = cv2.resize(img, None, fx=s, fy=s, interpolation=cv2.INTER_AREA)
    ok, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 88])
    if not ok:
        raise GeminiError("image_encode_failed")
    return base64.b64encode(buf.tobytes()).decode()


def _clean(raw: dict) -> dict:
    """Defensive normalisation of the model's JSON. Unknown keys are dropped; non-strings become null."""
    def s(v):
        return v.strip()[:200] if isinstance(v, str) and v.strip() and v.strip().lower() not in {"null", "n/a", "none", "[illegible]", "illegible"} else None

    meds = []
    for m in (raw.get("medicines") or [])[:40]:
        if not isinstance(m, dict):
            continue
        leg = m.get("legibility") if m.get("legibility") in {"clear", "uncertain", "illegible"} else "uncertain"
        alts = [a.strip()[:100] for a in (m.get("alternatives") or []) if isinstance(a, str) and a.strip()][:3]
        meds.append({"name": s(m.get("name")), "strength": s(m.get("strength")), "dose_pattern": s(m.get("dose_pattern")), "frequency": s(m.get("frequency")),
                     "duration_days": s(m.get("duration_days")), "legibility": leg, "alternatives": alts, "note": s(m.get("note"))})
    out = {k: s(raw.get(k)) for k in ("patient_name", "patient_age", "doctor_name", "prescription_date", "diagnosis")}
    out["medicines"] = meds
    return out


class GeminiClient:
    def __init__(self, settings: Settings, http=None) -> None:
        self.key, self.model = settings.gemini_api_key, settings.gemini_model
        self.timeout, self.retries = settings.gemini_timeout_s, settings.gemini_max_retries
        self._http = http

    def available(self) -> bool:
        return bool(self.key)

    def read(self, pages: list[np.ndarray], native_summary: dict) -> GeminiOutput:
        """pages: ORIGINAL decoded pages (not the enhanced ones). native_summary: {"uncertain_fields": [...], "native_text": "..."}"""
        import httpx

        rid = uuid.uuid4().hex[:10]
        parts: list[dict] = [{"text": PROMPT + "\nUncertain fields in the first reading: " + ", ".join(native_summary.get("uncertain_fields") or ["none flagged"])
                              + "\nFirst machine reading:\n" + (native_summary.get("native_text") or "")[:4000]}]
        for p in pages[:3]:
            parts.append({"inline_data": {"mime_type": "image/jpeg", "data": _encode(p)}})
        body = {"contents": [{"parts": parts}], "generationConfig": {"temperature": 0, "responseMimeType": "application/json", "responseSchema": RESPONSE_SCHEMA}}
        client = self._http or httpx.Client(timeout=self.timeout)
        started, attempt = time.monotonic(), 0
        while True:
            attempt += 1
            try:
                r = client.post(ENDPOINT.format(model=self.model), headers={"x-goog-api-key": self.key or ""}, json=body, timeout=self.timeout)
                if r.status_code == 429 or r.status_code >= 500:
                    raise GeminiError("rate_limited" if r.status_code == 429 else "upstream_error", retryable=True)
                if r.status_code >= 400:
                    raise GeminiError(f"http_{r.status_code}")
                payload = r.json()
                text = payload["candidates"][0]["content"]["parts"][0]["text"]
                data = _clean(json.loads(text))
                usage = payload.get("usageMetadata") or {}
                ms = int((time.monotonic() - started) * 1000)
                log.info("gemini ok id=%s attempts=%d ms=%d in_tok=%s out_tok=%s", rid, attempt, ms, usage.get("promptTokenCount"), usage.get("candidatesTokenCount"))
                return GeminiOutput(data, rid, self.model, ms, usage.get("promptTokenCount"), usage.get("candidatesTokenCount"), attempt)
            except GeminiError as e:
                err = e
            except (httpx.TimeoutException, httpx.TransportError):
                err = GeminiError("timeout_or_network", retryable=True)
            except (KeyError, IndexError, ValueError, TypeError):
                err = GeminiError("invalid_response")  # includes bad JSON; never retried blindly
            if not err.retryable or attempt > self.retries:
                log.warning("gemini failed id=%s kind=%s attempts=%d", rid, err.kind, attempt)
                raise err
            time.sleep(min(2 ** attempt * 0.5, 4))
