from __future__ import annotations

import os
from dataclasses import dataclass, field


def _int(name: str, default: int) -> int:
    try:
        return int(os.getenv(name, default))
    except ValueError:
        return default


@dataclass(frozen=True)
class Settings:
    token: str | None = field(default_factory=lambda: os.getenv("ENGINE_TOKEN") or None)
    allow_no_auth: bool = field(default_factory=lambda: os.getenv("ENGINE_ALLOW_NO_AUTH") == "1")
    ocr_backends: tuple[str, ...] = field(
        default_factory=lambda: tuple(x.strip() for x in os.getenv("OCR_BACKENDS", "rapidocr,tesseract").split(",") if x.strip())
    )
    gemini_api_key: str | None = field(default_factory=lambda: os.getenv("GEMINI_API_KEY") or None)
    gemini_model: str = field(default_factory=lambda: os.getenv("GEMINI_MODEL", "gemini-flash-latest"))
    gemini_enabled: bool = field(default_factory=lambda: os.getenv("GEMINI_ENABLED", "1") != "0")  # master switch; the key alone is not enough to send anything
    gemini_timeout_s: float = field(default_factory=lambda: float(os.getenv("GEMINI_TIMEOUT_S", "45")))
    gemini_max_retries: int = field(default_factory=lambda: _int("GEMINI_MAX_RETRIES", 1))
    # Claude reader. GEMINI_ENABLED above is the kill switch for BOTH AI readers (nothing leaves the server when it is 0).
    anthropic_api_key: str | None = field(default_factory=lambda: os.getenv("ANTHROPIC_API_KEY") or None)
    claude_model: str = field(default_factory=lambda: os.getenv("CLAUDE_MODEL", "claude-opus-5-5"))
    claude_timeout_s: float = field(default_factory=lambda: float(os.getenv("CLAUDE_TIMEOUT_S", "55")))
    claude_max_retries: int = field(default_factory=lambda: _int("CLAUDE_MAX_RETRIES", 1))
    second_reader: str = field(default_factory=lambda: os.getenv("SECOND_READER", "auto").lower())  # auto | claude | gemini
    # AI-first: in "full" mode the AI reader reads the image on its own; the local OCR runs only if the AI cannot.
    ai_primary: bool = field(default_factory=lambda: os.getenv("AI_PRIMARY", "1") != "0")
    gemini_fallback_model: str = field(default_factory=lambda: os.getenv("GEMINI_FALLBACK_MODEL", "gemini-flash-lite-latest"))  # tried when the main model is busy
    debug_dir: str | None = field(default_factory=lambda: os.getenv("OCR_DEBUG_DIR") or None)  # if set, preprocessing stages are written here (contains patient data!)
    handwriting_enabled: bool = field(default_factory=lambda: os.getenv("HANDWRITING_MODELS", "1") != "0")  # local models; used only if the model files exist
    max_pages: int = field(default_factory=lambda: _int("MAX_PAGES", 5))
    max_bytes: int = field(default_factory=lambda: _int("MAX_UPLOAD_BYTES", 10 * 1024 * 1024))
    log_level: str = field(default_factory=lambda: os.getenv("LOG_LEVEL", "INFO"))

    def validate(self) -> None:
        """Refuse to run an open endpoint by accident."""
        if self.allow_no_auth:
            return
        if not self.token or len(self.token) < 24:
            raise RuntimeError("ENGINE_TOKEN must be set (>= 24 characters). For local experiments only: ENGINE_ALLOW_NO_AUTH=1")
