"""Claude vision reader (official Anthropic SDK, structured output). Shared rules: see reader.py."""
from __future__ import annotations

import json
import logging
import time
import uuid

import numpy as np

from .config import Settings
from .reader import HEADER_KEYS, LEGIBILITY, MEDICINE_KEYS, PROMPT, ReaderError, ReaderOutput, clean, encode_jpeg, request_text

log = logging.getLogger("engine.claude")

# Every field is a required string ("" = not on the paper): structured outputs limit how many nullable fields a schema may have.
_S = {"type": "string"}
_MEDICINE = {
    "type": "object",
    "properties": {**{k: _S for k in MEDICINE_KEYS}, "legibility": {"type": "string", "enum": list(LEGIBILITY)}, "alternatives": {"type": "array", "items": _S}, "note": _S},
    "required": [*MEDICINE_KEYS, "legibility", "alternatives", "note"],
    "additionalProperties": False,
}
RESPONSE_SCHEMA = {
    "type": "object",
    "properties": {**{k: _S for k in HEADER_KEYS}, "tests": {"type": "array", "items": _S}, "medicines": {"type": "array", "items": _MEDICINE}},
    "required": [*HEADER_KEYS, "tests", "medicines"],
    "additionalProperties": False,
}


class ClaudeClient:
    def __init__(self, settings: Settings, sdk=None) -> None:
        self.key, self.model = settings.anthropic_api_key, settings.claude_model
        self.timeout, self.retries = settings.claude_timeout_s, settings.claude_max_retries
        self._sdk = sdk

    def available(self) -> bool:
        return bool(self.key)

    def read(self, pages: list[np.ndarray], native_summary: dict) -> ReaderOutput:
        import anthropic

        rid = uuid.uuid4().hex[:10]
        content: list[dict] = [{"type": "image", "source": {"type": "base64", "media_type": "image/jpeg", "data": encode_jpeg(p)}} for p in pages[:5]]
        content.append({"type": "text", "text": request_text(native_summary)})
        sdk = self._sdk or anthropic.Anthropic(api_key=self.key, timeout=self.timeout, max_retries=self.retries)
        started = time.monotonic()
        try:
            r = sdk.beta.messages.create(
                model=self.model, max_tokens=16000, system=PROMPT, messages=[{"role": "user", "content": content}],
                output_config={"effort": "medium", "format": {"type": "json_schema", "schema": RESPONSE_SCHEMA}},
                betas=["server-side-fallback-2026-07-01"], fallbacks="default",  # a safety-classifier decline is retried server-side
            )
            if r.stop_reason in ("refusal", "max_tokens"):
                raise ReaderError(r.stop_reason)
            data = clean(json.loads(next(b.text for b in r.content if b.type == "text")))
        except ReaderError as e:
            err = e
        except anthropic.RateLimitError:
            err = ReaderError("rate_limited", retryable=True)
        except anthropic.APIStatusError as e:
            err = ReaderError("upstream_error" if e.status_code >= 500 else f"http_{e.status_code}", retryable=e.status_code >= 500)
        except anthropic.APIConnectionError:
            err = ReaderError("timeout_or_network", retryable=True)
        except (StopIteration, ValueError, TypeError, AttributeError):
            err = ReaderError("invalid_response")
        else:
            ms = int((time.monotonic() - started) * 1000)
            log.info("claude ok id=%s ms=%d in_tok=%s out_tok=%s", rid, ms, r.usage.input_tokens, r.usage.output_tokens)
            return ReaderOutput(data, rid, r.model, ms, r.usage.input_tokens, r.usage.output_tokens)
        log.warning("claude failed id=%s kind=%s", rid, err.kind)
        raise err
