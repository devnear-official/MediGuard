"""Pluggable OCR backends. Each returns text LINES with a 0-1 confidence; none invents text.

- rapidocr  : default, pip-only (ONNX). Printed text. Weak on handwriting.
- tesseract : used only if the `tesseract` binary is on PATH.
- gemini    : optional vision-LLM transcription for handwriting (needs GEMINI_API_KEY). Its lines get a fixed, low confidence
              and are only used as a SECOND OPINION to cross-check the primary OCR — never as ground truth.
"""
from __future__ import annotations

import base64
import csv
import io
import logging
import shutil
import subprocess
from dataclasses import dataclass
from typing import Protocol

import cv2
import numpy as np

from .config import Settings

log = logging.getLogger("engine.ocr")


@dataclass
class Line:
    text: str
    conf: float  # 0..1
    y: float = 0.0
    x: float = 0.0
    backend: str = ""


class Backend(Protocol):
    name: str

    def available(self) -> bool: ...
    def read(self, img: np.ndarray) -> list[Line]: ...


def group_lines(items: list[tuple[float, float, float, str, float]], backend: str) -> list[Line]:
    """items: (x_left, y_center, height, text, conf). Merge fragments sharing a baseline into one line, top to bottom."""
    items = sorted(items, key=lambda t: (t[1], t[0]))
    rows: list[list[tuple[float, float, float, str, float]]] = []
    for it in items:
        if rows and abs(it[1] - rows[-1][0][1]) < 0.6 * max(it[2], rows[-1][0][2], 1):
            rows[-1].append(it)
        else:
            rows.append([it])
    out = []
    for row in rows:
        row.sort(key=lambda t: t[0])
        text = " ".join(t[3].strip() for t in row if t[3].strip())
        if text:
            out.append(Line(text=text, conf=float(np.mean([t[4] for t in row])), y=float(np.mean([t[1] for t in row])), x=row[0][0], backend=backend))
    return out


class RapidOcrBackend:
    name = "rapidocr"

    def __init__(self) -> None:
        self._engine = None

    def available(self) -> bool:
        try:
            import rapidocr_onnxruntime  # noqa: F401
            return True
        except Exception:
            return False

    def read(self, img: np.ndarray) -> list[Line]:
        if self._engine is None:
            from rapidocr_onnxruntime import RapidOCR

            self._engine = RapidOCR()
        result, _ = self._engine(img)
        items = []
        for box, text, score in result or []:
            ys = [p[1] for p in box]
            xs = [p[0] for p in box]
            items.append((min(xs), (min(ys) + max(ys)) / 2, max(ys) - min(ys), str(text), float(score)))
        return group_lines(items, self.name)


class TesseractBackend:
    name = "tesseract"

    def available(self) -> bool:
        return shutil.which("tesseract") is not None

    def read(self, img: np.ndarray) -> list[Line]:
        ok, buf = cv2.imencode(".png", img)
        if not ok:
            return []
        proc = subprocess.run(["tesseract", "stdin", "stdout", "--psm", "6", "-l", "eng", "tsv"], input=buf.tobytes(), capture_output=True, timeout=90, check=False)
        if proc.returncode != 0:
            raise RuntimeError("tesseract failed")
        items = []
        for row in csv.DictReader(io.StringIO(proc.stdout.decode("utf-8", "replace")), delimiter="\t", quoting=csv.QUOTE_NONE):
            txt = (row.get("text") or "").strip()
            conf = float(row.get("conf") or -1)
            if txt and conf >= 0:
                top, hh = float(row["top"]), float(row["height"])
                items.append((float(row["left"]), top + hh / 2, hh, txt, conf / 100))
        return group_lines(items, self.name)


class GeminiBackend:
    """Handwriting second opinion. Output is UNVERIFIED model text: fixed low confidence, used for cross-checking only."""

    name = "gemini"
    FIXED_CONF = 0.55

    def __init__(self, key: str | None, model: str, client=None) -> None:
        self.key, self.model, self._client = key, model, client

    def available(self) -> bool:
        return bool(self.key)

    def read(self, img: np.ndarray) -> list[Line]:
        import httpx

        ok, buf = cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, 90])
        if not ok:
            return []
        prompt = (
            "Transcribe the text in this prescription image EXACTLY as written, one line per output line. "
            "Do not correct, complete, translate or interpret anything. If a word is illegible write [illegible]. Output only the transcription."
        )
        body = {"contents": [{"parts": [{"text": prompt}, {"inline_data": {"mime_type": "image/jpeg", "data": base64.b64encode(buf.tobytes()).decode()}}]}],
                "generationConfig": {"temperature": 0}}
        client = self._client or httpx.Client(timeout=60)
        r = client.post(f"https://generativelanguage.googleapis.com/v1beta/models/{self.model}:generateContent", headers={"x-goog-api-key": self.key or ""}, json=body)
        r.raise_for_status()
        try:
            text = r.json()["candidates"][0]["content"]["parts"][0]["text"]
        except (KeyError, IndexError):
            return []
        return [Line(text=t.strip(), conf=self.FIXED_CONF, y=float(i), backend=self.name) for i, t in enumerate(text.splitlines()) if t.strip() and "[illegible]" not in t.lower()]


def build_backends(s: Settings) -> list[Backend]:
    registry = {"rapidocr": RapidOcrBackend(), "tesseract": TesseractBackend(), "gemini": GeminiBackend(s.gemini_api_key, s.gemini_model)}
    return [registry[n] for n in s.ocr_backends if n in registry and registry[n].available()]
