"""HTTP surface of the prescription engine. Called only by the MediBox API (shared bearer token)."""
from __future__ import annotations

import hmac
import logging
import uuid

from fastapi import Depends, FastAPI, File, Form, Header, HTTPException, UploadFile
from fastapi.concurrency import run_in_threadpool

from . import ENGINE_VERSION
from .config import Settings
from .ocr import build_backends
from .reader import make_reader, provider_for
from .pipeline import MODES, NoTextFound, analyze
from .preprocess import UnreadableInput, sniff
from .schema import AnalysisResult

settings = Settings()
settings.validate()
logging.basicConfig(level=settings.log_level, format="%(asctime)s %(levelname)s %(name)s %(message)s")
log = logging.getLogger("engine")
backends = build_backends(settings)
app = FastAPI(title="MediBox Prescription Engine", version=ENGINE_VERSION, docs_url=None, redoc_url=None, openapi_url=None)


def require_token(authorization: str | None = Header(default=None)) -> None:
    if settings.allow_no_auth:
        return
    supplied = (authorization or "").removeprefix("Bearer ").strip()
    if not settings.token or not hmac.compare_digest(supplied.encode(), settings.token.encode()):  # constant-time
        raise HTTPException(status_code=401, detail="unauthorized")


@app.get("/health")
def health() -> dict:
    reader = make_reader(settings)
    provider = provider_for(settings)
    model = settings.claude_model if provider == "claude" else settings.gemini_model
    return {"ok": bool(backends), "version": ENGINE_VERSION, "ocr_backends": [b.name for b in backends],
            "gemini": {"enabled": settings.gemini_enabled, "configured": reader.available(), "model": model if reader.available() else None},
            "ai_provider": provider if reader.available() else None}


@app.post("/v1/analyze", response_model=AnalysisResult, dependencies=[Depends(require_token)])
async def analyze_endpoint(file: UploadFile = File(...), mode: str = Form(default="native"), gemini_consent: bool = Form(default=False)) -> AnalysisResult:
    rid = uuid.uuid4().hex[:8]
    if mode not in MODES:
        raise HTTPException(status_code=422, detail=f"mode must be one of {', '.join(MODES)}")
    data = await file.read(settings.max_bytes + 1)
    if len(data) > settings.max_bytes:
        raise HTTPException(status_code=413, detail="file too large")
    if sniff(data) is None:
        raise HTTPException(status_code=415, detail="only JPEG, PNG, WebP or PDF are supported")
    try:
        result = await run_in_threadpool(analyze, data, settings, backends, mode, gemini_consent)
    except (UnreadableInput, NoTextFound) as e:
        log.info("analysis rejected id=%s reason=%s", rid, type(e).__name__)  # content is never logged
        raise HTTPException(status_code=422, detail=str(e))
    except RuntimeError as e:
        log.error("engine misconfigured id=%s: %s", rid, e)
        raise HTTPException(status_code=503, detail="engine not ready")
    except Exception:
        log.exception("analysis failed id=%s", rid)
        raise HTTPException(status_code=500, detail="analysis failed")
    log.info("analysis ok id=%s medicines=%d mean_conf=%s mode=%s gemini_used=%s fusion=%s", rid, len(result.medicines), result.ocr.mean_confidence, mode, result.hybrid.gemini_used, result.hybrid.fusion_status)
    return result
