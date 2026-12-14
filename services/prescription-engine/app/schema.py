"""Response contract (schema_version "1"). Mirrors apps/api/src/services/engine.ts — change both together."""
from __future__ import annotations

from pydantic import BaseModel, Field


class FieldResult(BaseModel):
    """One extracted value. `value` is None when the item is absent/unreadable — never a guess."""

    value: str | None = None
    # Heuristic score in [0, 1] (OCR confidence x pattern certainty x cross-check). NOT a calibrated probability.
    confidence: float = 0.0
    flags: list[str] = Field(default_factory=list)
    source_text: str | None = None


def missing() -> FieldResult:
    return FieldResult(value=None, confidence=0.0, flags=["missing"])


class GenericSuggestion(BaseModel):
    generic: str
    score: float
    source: str  # "lexicon:generic" | "lexicon:brand"


class Medicine(BaseModel):
    raw_text: str
    name: FieldResult
    generic_suggestion: GenericSuggestion | None = None
    strength: FieldResult
    dose_form: FieldResult
    route: FieldResult
    dose: FieldResult
    dose_pattern: FieldResult
    frequency: FieldResult
    timing: FieldResult
    duration: FieldResult
    refill: FieldResult
    instructions: FieldResult
    flags: list[str] = Field(default_factory=list)
    needs_review: bool = True
    source: str = "ocr"                    # "ocr" | "handwriting_model" | "ai" (AI second reader)
    region: list[float] | None = None      # [x1, y1, x2, y2] normalised box on `region_page` (handwriting model only)
    region_page: int = 0
    alternatives: list[str] = Field(default_factory=list)  # other plausible readings of the name (AI reader)


class OcrInfo(BaseModel):
    backends: list[str]
    mean_confidence: float | None
    quality: dict[str, float] = Field(default_factory=dict)


class HandwritingRegion(BaseModel):
    """A handwritten medicine-name region found on the page and what the closed-vocabulary name model made of it."""

    page: int = 0
    box: list[float]                       # normalised [x1, y1, x2, y2]
    detector_score: float
    status: str                            # accepted | uncertain | unknown
    name: str | None = None                # only when accepted
    generic: str | None = None
    probability: float = 0.0               # calibrated model estimate, not a guarantee
    candidates: list[dict] = Field(default_factory=list)
    matched_medicine: int | None = None    # index into `medicines` when it is the same medicine the text OCR found


class HandwritingInfo(BaseModel):
    used: bool = False
    detector: dict | None = None
    recognizer: dict | None = None
    regions: list[HandwritingRegion] = Field(default_factory=list)
    vocabulary_note: str = "Closed vocabulary: only medicine names seen in training can be named; everything else is reported as unreadable."


class HybridInfo(BaseModel):
    """What the optional Gemini second reader did, and the field-by-field comparison with the native OCR."""

    mode: str = "native"                 # native | smart | full  (what was requested)
    gemini_requested: bool = False
    gemini_used: bool = False
    skipped_reason: str | None = None    # mode_native | no_consent | gemini_disabled | no_api_key | smart_not_needed | error:<kind>
    smart_triggers: list[str] = Field(default_factory=list)
    model: str | None = None
    provider: str | None = None          # claude | gemini (gemini_* field names are kept for both, for compatibility)
    request_id: str | None = None
    latency_ms: int | None = None
    prompt_tokens: int | None = None
    output_tokens: int | None = None
    fusion_status: str = "native_only"   # native_only | agreed | needs_review | conflicts
    summary: dict[str, int] = Field(default_factory=dict)
    fields: list[dict] = Field(default_factory=list)
    gemini_only_medicines: list[dict] = Field(default_factory=list)


class AnalysisResult(BaseModel):
    schema_version: str
    engine_version: str
    requires_review: bool = True  # always: a human must confirm before anything is saved
    ocr: OcrInfo
    fields: dict[str, FieldResult]
    medicines: list[Medicine]
    tests: list[FieldResult]
    warnings: list[str]
    page_count: int
    raw_text: str
    hybrid: HybridInfo = Field(default_factory=HybridInfo)
    handwriting: HandwritingInfo = Field(default_factory=HandwritingInfo)
