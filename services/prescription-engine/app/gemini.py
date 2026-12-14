"""Optional Gemini second reader.

Rules (enforced here and in tests):
  * Only called by the pipeline when the request carries explicit consent AND the mode asks for it AND a key is configured.
  * Returns STRUCTURED, nullable fields; illegible -> null + legibility "illegible". It is told never to guess.
  * The result is an independent opinion that `fusion.py` compares with the native OCR. It is never ground truth.
  * Backend-only: the key comes from the environment, requests have a timeout and a bounded retry, nothing the model
    returns or is sent is ever logged (only request id, status, latency and token counts).
"""
from __future__ import annotations

import json
import logging
import time
import uuid

import numpy as np

from .config import Settings
from .reader import HEADER_KEYS, LEGIBILITY, MEDICINE_KEYS, PROMPT, ReaderError, ReaderOutput, clean, encode_jpeg, request_text

log = logging.getLogger("engine.gemini")

ENDPOINT = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"

GeminiError, GeminiOutput = ReaderError, ReaderOutput

_STR = {"type": "STRING", "nullable": True}
RESPONSE_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        **{k: _STR for k in HEADER_KEYS},
        "tests": {"type": "ARRAY", "items": {"type": "STRING"}},
        "medicines": {
            "type": "ARRAY",
            "items": {
                "type": "OBJECT",
                "properties": {**{k: _STR for k in MEDICINE_KEYS}, "legibility": {"type": "STRING", "enum": list(LEGIBILITY)},
                               "alternatives": {"type": "ARRAY", "items": {"type": "STRING"}}, "note": _STR},
                "required": [*MEDICINE_KEYS, "legibility"],  # optional keys get skipped even when clearly written
            },
        },
    },
    "required": [*HEADER_KEYS, "tests", "medicines"],
}


class GeminiClient:
    def __init__(self, settings: Settings, http=None) -> None:
        self.key, self.model = settings.gemini_api_key, settings.gemini_model
        self.fallback = settings.gemini_fallback_model
        self.timeout, self.retries = settings.gemini_timeout_s, settings.gemini_max_retries
        self._http = http

    def available(self) -> bool:
        return bool(self.key)

    def read(self, pages: list[np.ndarray], native_summary: dict) -> GeminiOutput:
        try:
            return self._read(self.model, pages, native_summary)
        except GeminiError as e:
            if not (e.retryable and self.fallback and self.fallback != self.model):
                raise
            return self._read(self.fallback, pages, native_summary)

    def _read(self, model: str, pages: list[np.ndarray], native_summary: dict) -> GeminiOutput:
        """pages: ORIGINAL decoded pages (not the enhanced ones). native_summary: {"uncertain_fields": [...], "native_text": "..."}"""
        import httpx

        rid = uuid.uuid4().hex[:10]
        parts: list[dict] = [{"text": PROMPT + "\n" + request_text(native_summary)}]
        for p in pages[:5]:
            parts.append({"inline_data": {"mime_type": "image/jpeg", "data": encode_jpeg(p)}})
        body = {"contents": [{"parts": parts}], "generationConfig": {"temperature": 0, "responseMimeType": "application/json", "responseSchema": RESPONSE_SCHEMA}}
        client = self._http or httpx.Client(timeout=self.timeout)
        started, attempt = time.monotonic(), 0
        while True:
            attempt += 1
            try:
                r = client.post(ENDPOINT.format(model=model), headers={"x-goog-api-key": self.key or ""}, json=body, timeout=self.timeout)
                if r.status_code == 429 or r.status_code >= 500:
                    raise GeminiError("rate_limited" if r.status_code == 429 else "upstream_error", retryable=True)
                if r.status_code >= 400:
                    raise GeminiError(f"http_{r.status_code}")
                payload = r.json()
                text = payload["candidates"][0]["content"]["parts"][0]["text"]
                data = clean(json.loads(text))
                usage = payload.get("usageMetadata") or {}
                ms = int((time.monotonic() - started) * 1000)
                log.info("gemini ok id=%s attempts=%d ms=%d in_tok=%s out_tok=%s", rid, attempt, ms, usage.get("promptTokenCount"), usage.get("candidatesTokenCount"))
                return GeminiOutput(data, rid, model, ms, usage.get("promptTokenCount"), usage.get("candidatesTokenCount"), attempt)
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
