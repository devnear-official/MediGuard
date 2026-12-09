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


class OcrInfo(BaseModel):
    backends: list[str]
    mean_confidence: float | None
    quality: dict[str, float] = Field(default_factory=dict)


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
