"""decode -> preprocess -> OCR (all available backends) -> parse -> result. Stateless; never logs prescription content."""
from __future__ import annotations

import logging
from statistics import mean

from . import ENGINE_VERSION, SCHEMA_VERSION
from .config import Settings
from .ocr import Backend, Line, build_backends
from .parser import parse
from .preprocess import UnreadableInput, decode, preprocess
from .schema import AnalysisResult, OcrInfo

log = logging.getLogger("engine.pipeline")


class NoTextFound(Exception):
    """OCR ran but produced no usable text (blank, too blurry, or not a document)."""


def _read_all(backends: list[Backend], page) -> tuple[dict[str, list[Line]], list[str]]:
    results: dict[str, list[Line]] = {}
    warnings: list[str] = []
    for b in backends:
        try:
            results[b.name] = b.read(page.image)
        except Exception as e:  # one failing backend must not sink the analysis
            log.warning("backend %s failed: %s", b.name, type(e).__name__)
            warnings.append(f"ocr_backend_failed:{b.name}")
    return results, warnings


def analyze(data: bytes, settings: Settings, backends: list[Backend] | None = None) -> AnalysisResult:
    backends = backends if backends is not None else build_backends(settings)
    if not backends:
        raise RuntimeError("No OCR backend available (install rapidocr-onnxruntime or tesseract)")
    pages = decode(data, settings.max_pages)

    primary: list[Line] = []
    secondary: list[Line] = []
    quality: dict[str, float] = {}
    warnings: list[str] = []
    used: list[str] = []
    for n, img in enumerate(pages):
        page = preprocess(img)
        warnings += [w for w in page.warnings if w not in warnings]
        if n == 0:
            quality = page.quality
        per, w = _read_all(backends, page)
        warnings += w
        names = [b.name for b in backends if per.get(b.name)]
        if not names:
            continue
        used = list(dict.fromkeys(used + names))
        # the backend with the best (confidence x amount of text) is primary for this page; the rest cross-check it
        best = max(names, key=lambda k: mean(l.conf for l in per[k]) * min(len(per[k]), 40))
        primary += per[best]
        for k in names:
            if k != best:
                secondary += per[k]
    if not primary:
        raise NoTextFound("No readable text found. Retake the photo in good light, flat and in focus.")

    fields, meds, tests, pw = parse(primary, secondary)
    mc = round(mean(l.conf for l in primary), 3)
    if mc < 0.75:
        warnings.append("low_mean_ocr_confidence")
    if "blurry_image" in warnings or "low_resolution" in warnings:
        warnings.append("image_quality_may_reduce_accuracy")
    return AnalysisResult(
        schema_version=SCHEMA_VERSION, engine_version=ENGINE_VERSION, requires_review=True,
        ocr=OcrInfo(backends=used, mean_confidence=mc, quality=quality), fields=fields, medicines=meds, tests=tests,
        warnings=list(dict.fromkeys(warnings + pw)), page_count=len(pages), raw_text="\n".join(l.text for l in primary),
    )


__all__ = ["analyze", "NoTextFound", "UnreadableInput"]
