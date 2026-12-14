"""decode -> preprocess -> OCR (all available backends) -> parse -> result. Stateless; never logs prescription content."""
from __future__ import annotations

import logging
from statistics import mean

from . import ENGINE_VERSION, SCHEMA_VERSION
from .config import Settings
from .fusion import fuse, smart_triggers
from .prefill import apply_reading, from_reading
from .handwriting import NameRecognizer
from .name_detector import NameDetector
from .ocr import Backend, Line, build_backends
from .parser import parse
from .preprocess import UnreadableInput, decode, preprocess
from .reader import ReaderError, make_reader
from .schema import AnalysisResult, FieldResult, HandwritingInfo, HandwritingRegion, HybridInfo, Medicine, OcrInfo, missing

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


_DET, _REC = NameDetector(), NameRecognizer()  # loaded lazily, once per process (warm after the first scan)
MIN_REGION_PX = 14


def _handwriting(pages, meds: list[Medicine], settings: Settings) -> HandwritingInfo:
    """Find handwritten medicine-name regions and name the ones the closed-vocabulary model knows. Failure never breaks a scan."""
    import cv2
    from rapidfuzz import fuzz

    info = HandwritingInfo()
    if not settings.handwriting_enabled or not (_DET.available() and _REC.available()):
        return info
    try:
        regions: list[HandwritingRegion] = []
        for pi, page in enumerate(pages):
            h, w = page.shape[:2]
            dets = _DET.detect(page)
            crops, keep = [], []
            for d in dets:
                x1, y1, x2, y2 = d["box"]
                px = [int(x1 * w), int(y1 * h), int(x2 * w), int(y2 * h)]
                if px[2] - px[0] < MIN_REGION_PX or px[3] - px[1] < MIN_REGION_PX // 2:
                    continue
                m = 0.1 * (px[3] - px[1])  # small margin so descenders/ascenders are not cut
                crops.append(page[max(int(px[1] - m), 0): min(int(px[3] + m), h), max(px[0] - 4, 0): min(px[2] + 4, w)])
                keep.append(d)
            for d, p in zip(keep, _REC.predict(crops)):
                regions.append(HandwritingRegion(page=pi, box=[round(v, 4) for v in d["box"]], detector_score=round(d["score"], 3), status=p.status, name=p.name, generic=p.generic,
                                                 probability=p.probability, candidates=p.candidates))
        regions.sort(key=lambda r: (r.page, r.box[1], r.box[0]))
        # same medicine already found by text OCR? link it, do not duplicate it
        for r in regions:
            if r.name:
                for i, m in enumerate(meds):
                    if m.name.value and fuzz.ratio(m.name.value.lower(), r.name.lower()) >= 85:
                        r.matched_medicine = i
                        break
        info.used, info.detector, info.recognizer, info.regions = True, _DET.meta and {"version": _DET.meta["version"], "sha256": _DET.meta["sha256"][:12]}, _REC.info(), regions
    except Exception as e:  # noqa: BLE001
        log.warning("handwriting models failed: %s", type(e).__name__)
    return info


def _add_handwritten_medicines(info: HandwritingInfo, meds: list[Medicine]) -> None:
    """Accepted handwritten names become medicine rows with ONLY a name (every other field missing) that always need review."""
    for r in info.regions:
        if r.status != "accepted" or r.matched_medicine is not None:
            continue
        name = FieldResult(value=r.name, confidence=r.probability, flags=["handwriting_model", "closed_vocabulary", "needs_check_against_original"], source_text=None)
        meds.append(Medicine(raw_text="(handwritten)", name=name, strength=missing(), dose_form=missing(), route=missing(), dose=missing(), dose_pattern=missing(), frequency=missing(),
                             timing=missing(), duration=missing(), refill=missing(), instructions=missing(), flags=["name:handwriting_model", "no_dosing_info"], needs_review=True,
                             source="handwriting_model", region=r.box, region_page=r.page))
        r.matched_medicine = len(meds) - 1


MODES = ("native", "smart", "full")


def _hybrid(mode: str, consent: bool, settings: Settings, client, pages, fields, meds, tests, mean_conf: float, warnings: list[str], raw_text: str) -> HybridInfo:
    """Native-only unless mode + consent + configuration all allow the AI reader. Any failure degrades to native-only (never fails the scan)."""
    info = HybridInfo(mode=mode, gemini_requested=mode != "native")
    why: str | None = None
    if mode == "native":
        why = "mode_native"
    elif not consent:
        why = "no_consent"          # patient documents are never sent to a third party without explicit consent
    elif not settings.gemini_enabled:
        why = "gemini_disabled"
    elif not client.available():
        why = "no_api_key"
    if why is None and mode == "smart":
        info.smart_triggers = smart_triggers(fields, meds, mean_conf, warnings)
        if not info.smart_triggers:
            why = "smart_not_needed"
    gem = None
    if why is None:
        uncertain = [f"medicine:{i}:{k}" for i, m in enumerate(meds) for k in ("name", "strength", "dose_pattern", "frequency", "duration") if getattr(m, k).value is not None and (getattr(m, k).confidence < 0.8 or getattr(m, k).flags and getattr(m, k).flags != ["from_pattern"])]
        try:
            out = client.read(pages, {"uncertain_fields": uncertain[:30], "native_text": raw_text})
            gem = out.data
            info.gemini_used, info.model, info.request_id, info.latency_ms = True, out.model, out.request_id, out.latency_ms
            info.provider = "claude" if out.model.startswith("claude") else "gemini"
            info.prompt_tokens, info.output_tokens = out.prompt_tokens, out.output_tokens
        except ReaderError as e:
            why = f"error:{e.kind}"
            warnings.append("gemini_unavailable")
    info.skipped_reason = why
    verdict = fuse(fields, meds, gem)
    if gem is not None:
        verdict = apply_reading(verdict, gem, fields, meds, tests)
    info.fusion_status, info.summary, info.fields, info.gemini_only_medicines = verdict["fusion_status"], verdict["summary"], verdict["fields"], verdict["gemini_only_medicines"]
    return info


def _ai_first(client, pages) -> AnalysisResult | None:
    """The AI reader alone. None when it fails or finds nothing, so the caller can fall back to the local OCR."""
    out = client.read(pages, {})
    fields, meds, tests = from_reading(out.data)
    if not meds and not tests:
        return None
    hybrid = HybridInfo(mode="full", gemini_requested=True, gemini_used=True, model=out.model, provider="claude" if out.model.startswith("claude") else "gemini",
                        request_id=out.request_id, latency_ms=out.latency_ms, prompt_tokens=out.prompt_tokens, output_tokens=out.output_tokens, fusion_status="needs_review")
    return AnalysisResult(schema_version=SCHEMA_VERSION, engine_version=ENGINE_VERSION, requires_review=True, ocr=OcrInfo(backends=[], mean_confidence=None),
                          fields=fields, medicines=meds, tests=tests, warnings=[] if meds else ["no_medicines_detected"], page_count=len(pages), raw_text="", hybrid=hybrid)


def analyze(data: bytes, settings: Settings, backends: list[Backend] | None = None, mode: str = "native", gemini_consent: bool = False,
            gemini_client=None) -> AnalysisResult:
    if mode not in MODES:
        mode = "native"
    backends = backends if backends is not None else build_backends(settings)
    if not backends:
        raise RuntimeError("No OCR backend available (install rapidocr-onnxruntime or tesseract)")
    pages = decode(data, settings.max_pages)

    client = gemini_client or make_reader(settings)
    ai_possible = mode != "native" and gemini_consent and settings.gemini_enabled and client.available()
    ai_error: str | None = None
    if ai_possible and mode == "full" and settings.ai_primary:
        try:
            result = _ai_first(client, pages)
            if result is not None:
                return result
            ai_error = "no_medicines"
        except ReaderError as e:
            ai_error = e.kind
        mode_used = "native"  # the AI had its turn; do not call it again below
    else:
        mode_used = mode

    primary: list[Line] = []
    secondary: list[Line] = []
    quality: dict[str, float] = {}
    warnings: list[str] = []
    used: list[str] = []
    for n, img in enumerate(pages):
        page = preprocess(img, debug_dir=settings.debug_dir, debug_name=f"page{n + 1}")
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
    fields, meds, tests, pw = parse(primary, secondary) if primary else (parse([], [])[0], [], [], [])
    hw = _handwriting(pages, meds, settings)
    _add_handwritten_medicines(hw, meds)
    ai_possible = ai_possible and ai_error is None
    # handwriting-only pages often give the text OCR nothing at all; the AI reader may still read them
    ai_possible = mode != "native" and gemini_consent and settings.gemini_enabled and client.available()
    no_text = NoTextFound("No readable text found. Retake the photo in good light, flat and in focus.")
    if not primary and not hw.regions and not ai_possible:
        raise no_text
    if not primary:
        warnings.append("handwriting_only")
    mc = round(mean(l.conf for l in primary), 3) if primary else 0.0
    if mc < 0.75:
        warnings.append("low_mean_ocr_confidence")
    if "blurry_image" in warnings or "low_resolution" in warnings:
        warnings.append("image_quality_may_reduce_accuracy")
    raw_text = "\n".join(l.text for l in primary)
    hybrid = _hybrid(mode_used, gemini_consent, settings, client, pages, fields, meds, tests, mc, warnings, raw_text)
    if not primary and not hw.regions and not meds:
        raise no_text
    if ai_error:
        hybrid.mode, hybrid.gemini_requested, hybrid.skipped_reason = mode, True, f"error:{ai_error}"
        warnings.append("gemini_unavailable")
    return AnalysisResult(
        schema_version=SCHEMA_VERSION, engine_version=ENGINE_VERSION, requires_review=True,
        ocr=OcrInfo(backends=used, mean_confidence=mc, quality=quality), fields=fields, medicines=meds, tests=tests,
        warnings=list(dict.fromkeys(warnings + pw)), page_count=len(pages), raw_text=raw_text, hybrid=hybrid, handwriting=hw,
    )


__all__ = ["analyze", "NoTextFound", "UnreadableInput"]
