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
        default_factory=lambda: tuple(x.strip() for x in os.getenv("OCR_BACKENDS", "rapidocr,tesseract,gemini").split(",") if x.strip())
    )
    gemini_api_key: str | None = field(default_factory=lambda: os.getenv("GEMINI_API_KEY") or None)
    gemini_model: str = field(default_factory=lambda: os.getenv("GEMINI_MODEL", "gemini-2.0-flash"))
    max_pages: int = field(default_factory=lambda: _int("MAX_PAGES", 5))
    max_bytes: int = field(default_factory=lambda: _int("MAX_UPLOAD_BYTES", 10 * 1024 * 1024))
    log_level: str = field(default_factory=lambda: os.getenv("LOG_LEVEL", "INFO"))

    def validate(self) -> None:
        """Refuse to run an open endpoint by accident."""
        if self.allow_no_auth:
            return
        if not self.token or len(self.token) < 24:
            raise RuntimeError("ENGINE_TOKEN must be set (>= 24 characters). For local experiments only: ENGINE_ALLOW_NO_AUTH=1")
