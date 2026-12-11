"""Field-level comparison of the native reading and the (optional) Gemini reading.

Principles
  * Evidence, not voting: two engines agreeing is stronger evidence than one, but never proof; disagreement is never resolved
    by trusting either engine. `final_result` is null whenever the engines conflict, and for anything only Gemini saw.
  * The native result is never overwritten. Both raw readings are kept next to the verdict for audit.
  * Medicine strengths/doses get stricter treatment: a unit or decimal difference (mg vs mcg, 0.5 vs 5, 500 vs 50) is a *critical* conflict.
  * Model-reported legibility is not a calibrated probability, so it is only ever used to ADD doubt, never to add certainty.
  * Fusion only decides what to show and what must be reviewed. Review by a human stays mandatory regardless.
"""
from __future__ import annotations

import re
from dataclasses import asdict, dataclass, field

from rapidfuzz import fuzz

from .schema import FieldResult, Medicine

NAME_SAME = 92        # similarity (0-100) at which two medicine names are considered the same reading
NAME_LOOKALIKE = 70   # similar but not the same -> look-alike medicines (e.g. Losectil/Losectin): conflict, never merged
MATCH_MIN = 70        # minimum similarity to pair a native medicine with a Gemini medicine
LOW_NATIVE = 0.75
PROBLEM_FLAGS = re.compile(r"^(low_ocr_confidence|ocr_fixed|ambiguous_.*|conflict_.*|ocr_disagreement|unrecognized_medicine|uncertain_medicine_name|multiple_strengths)$")

STRENGTH_RE = re.compile(r"^\s*(\d+(?:[.,]\d+)?)\s*(mg|mcg|µg|ug|g|ml|iu|%)\b", re.I)


@dataclass
class FieldFusion:
    field: str
    scope: str                      # "header" | "medicine:<index>"
    native_result: str | None
    gemini_result: str | None
    final_result: str | None        # only set when evidence supports it (engines agree, or native-only & reliable)
    native_confidence: float | None
    gemini_confidence: None = None  # deliberately always None: model self-reports are not calibrated
    agreement: bool | None = None   # None when a comparison was not possible
    status: str = "native_only"     # agreed | native_only | conflicting | candidate | unreadable
    review_required: bool = True
    flags: list[str] = field(default_factory=list)
    alternatives: list[str] = field(default_factory=list)


# ------------------------------------------------------------------ normalisers
def _squash(v: str | None) -> str:
    return re.sub(r"[^0-9a-zA-Zঀ-৿]+", "", (v or "").lower())


def _strength(v: str | None) -> tuple[str, str] | None:
    m = STRENGTH_RE.match(v or "")
    if not m:
        return None
    unit = m.group(2).lower().replace("µg", "mcg").replace("ug", "mcg")
    num = m.group(1).replace(",", ".")
    num = num.rstrip("0").rstrip(".") if "." in num else num
    return num, unit


def _pattern(v: str | None) -> str:
    return re.sub(r"[\s\-–/]+", "+", (v or "").strip().lower())


def _digits(v: str | None) -> str:
    m = re.search(r"\d+", v or "")
    return m.group(0) if m else ""


def _doctor(v: str | None) -> str:
    return _squash(re.sub(r"^\s*(dr|doctor)\.?\s*", "", v or "", flags=re.I))


def _compare(kind: str, a: str, b: str) -> tuple[bool, list[str]]:
    """(same?, extra flags). `a`=native, `b`=gemini; both non-empty."""
    if kind == "strength":
        sa, sb = _strength(a), _strength(b)
        if sa and sb:
            if sa == sb:
                return True, []
            if sa[1] != sb[1]:
                return False, ["critical_unit_mismatch"]
            return False, ["critical_strength_mismatch"]  # same unit, different number (decimal point / digit)
        return _squash(a) == _squash(b), []
    if kind == "dose_pattern":
        return _pattern(a) == _pattern(b), []
    if kind == "frequency":
        return _squash(a) == _squash(b), []
    if kind == "duration":
        da, db = _digits(a), _digits(b)
        return bool(da) and da == db, (["critical_duration_mismatch"] if da and db and da != db else [])
    if kind == "medicine_name":
        r = fuzz.ratio(_squash(a), _squash(b))
        if r >= NAME_SAME:
            return True, []
        return False, ["lookalike_name"] if r >= NAME_LOOKALIKE else []
    if kind == "doctor_name":
        return fuzz.ratio(_doctor(a), _doctor(b)) >= NAME_SAME, []
    if kind in ("patient_age",):
        return _digits(a) == _digits(b) and bool(_digits(a)), []
    if kind == "prescription_date":
        return _squash(a) == _squash(b), []
    return fuzz.token_set_ratio(a.lower(), b.lower()) >= 90, []  # free text (diagnosis, patient name…)


def _doubt(f: FieldResult | None) -> bool:
    return f is not None and f.value is not None and (f.confidence < LOW_NATIVE or any(PROBLEM_FLAGS.match(x) for x in f.flags))


def fuse_field(name: str, scope: str, kind: str, native: FieldResult | None, g_value: str | None, gemini_ran: bool,
               legibility: str = "clear", alts: list[str] | None = None) -> FieldFusion | None:
    nv = native.value if native else None
    nc = native.confidence if native and nv is not None else None
    base = dict(field=name, scope=scope, native_result=nv, gemini_result=g_value, native_confidence=nc, alternatives=list(alts or []))
    if nv is None and g_value is None:
        if gemini_ran and legibility == "illegible":
            return FieldFusion(**base, final_result=None, agreement=None, status="unreadable", review_required=True, flags=["unreadable"])
        return None  # nothing to report: absent in both
    if not gemini_ran:
        return FieldFusion(**base, final_result=nv if not _doubt(native) else None, agreement=None, status="native_only", review_required=_doubt(native) or nv is None,
                           flags=list(native.flags) if native else [])
    if nv is not None and g_value is not None:
        same, flags = _compare(kind, nv, g_value)
        if same:
            doubt = _doubt(native)
            return FieldFusion(**base, final_result=nv, agreement=True, status="agreed", review_required=doubt or legibility != "clear", flags=["hybrid_agreed"] + (["doubtful_despite_agreement"] if doubt else []))
        return FieldFusion(**base, final_result=None, agreement=False, status="conflicting", review_required=True, flags=["hybrid_conflict", *flags])
    if nv is not None:  # Gemini did not return this field
        extra = [] if legibility == "clear" else [f"gemini_{legibility}"]
        return FieldFusion(**base, final_result=nv if not _doubt(native) and not extra else None, agreement=None, status="native_only",
                           review_required=_doubt(native) or bool(extra), flags=["not_confirmed_by_gemini", *extra])
    # only Gemini produced a value: a CANDIDATE, never a fact
    return FieldFusion(**base, final_result=None, agreement=None, status="candidate", review_required=True, flags=["gemini_only_candidate", *([] if legibility == "clear" else [f"gemini_{legibility}"])])


HEADER_FIELDS = {  # native field key -> (gemini key, comparison kind)
    "patient_name": ("patient_name", "text"), "patient_age": ("patient_age", "patient_age"), "doctor_name": ("doctor_name", "doctor_name"),
    "prescription_date": ("prescription_date", "prescription_date"), "diagnosis": ("diagnosis", "text"),
}
MED_FIELDS = [("name", "name", "medicine_name"), ("strength", "strength", "strength"), ("dose_pattern", "dose_pattern", "dose_pattern"),
              ("frequency", "frequency", "frequency"), ("duration", "duration_days", "duration")]


def _pair(meds: list[Medicine], gmeds: list[dict]) -> tuple[dict[int, int], list[int]]:
    """Greedy one-to-one pairing by name similarity. Returns ({native_idx: gemini_idx}, unmatched_gemini_idx)."""
    scores = []
    for i, m in enumerate(meds):
        for j, g in enumerate(gmeds):
            if m.name.value and g.get("name"):
                scores.append((fuzz.ratio(_squash(m.name.value), _squash(g["name"])), i, j))
    scores.sort(reverse=True)
    pairs: dict[int, int] = {}
    used: set[int] = set()
    for s, i, j in scores:
        if s >= MATCH_MIN and i not in pairs and j not in used:
            pairs[i] = j
            used.add(j)
    return pairs, [j for j in range(len(gmeds)) if j not in used]


def fuse(fields: dict[str, FieldResult], meds: list[Medicine], gemini: dict | None) -> dict:
    """Compare native vs Gemini. `gemini` None = Gemini did not run (native-only verdicts). Mutates `meds`/`fields` flags only (never values)."""
    ran = gemini is not None
    records: list[FieldFusion] = []
    for key, (gkey, kind) in HEADER_FIELDS.items():
        rec = fuse_field(key, "header", kind, fields.get(key), (gemini or {}).get(gkey), ran)
        if rec:
            records.append(rec)
            f = fields.get(key)
            if f is not None and rec.status in {"conflicting", "candidate"}:
                f.flags = list(dict.fromkeys([*f.flags, *rec.flags]))

    gmeds = (gemini or {}).get("medicines") or []
    pairs, g_only = _pair(meds, gmeds) if ran else ({}, [])
    for i, m in enumerate(meds):
        g = gmeds[pairs[i]] if i in pairs else None
        scope = f"medicine:{i}"
        for key, gkey, kind in MED_FIELDS:
            native: FieldResult = getattr(m, key if key != "name" else "name")
            if ran and g is None and key == "name":
                recs = [FieldFusion(field="name", scope=scope, native_result=native.value, gemini_result=None, final_result=None, native_confidence=native.confidence if native.value else None,
                                    agreement=None, status="native_only", review_required=True, flags=["not_seen_by_gemini"])] if native.value else []
            else:
                rec = fuse_field(key, scope, kind, native, (g or {}).get(gkey), ran and g is not None, (g or {}).get("legibility", "clear"), (g or {}).get("alternatives") if key == "name" else None)
                recs = [rec] if rec else []
            for rec in recs:
                records.append(rec)
                if rec.status in {"conflicting", "candidate"} or (rec.status == "native_only" and rec.review_required and ran):
                    m.needs_review = True
                    m.flags = list(dict.fromkeys([*m.flags, *(f"{key}:{x}" for x in rec.flags if x.startswith(("hybrid_conflict", "critical", "lookalike", "gemini_only", "not_seen")))]))
                if rec.status == "conflicting":
                    native.flags = list(dict.fromkeys([*native.flags, *rec.flags]))
    candidates = []
    for j in g_only:
        g = gmeds[j]
        if g.get("name") is None and g.get("legibility") == "clear":
            continue
        candidates.append({"index": j, "name": g.get("name"), "strength": g.get("strength"), "dose_pattern": g.get("dose_pattern"), "frequency": g.get("frequency"),
                           "duration_days": g.get("duration_days"), "legibility": g.get("legibility"), "alternatives": g.get("alternatives", []),
                           "status": "candidate", "review_required": True, "note": "Seen by Gemini only. Not added to the prescription; check the original."})

    n = lambda s: sum(1 for r in records if r.status == s)  # noqa: E731
    summary = {"agreed": n("agreed"), "conflicting": n("conflicting"), "candidates": n("candidate") + len(candidates), "native_only": n("native_only"), "unreadable": n("unreadable")}
    if not ran:
        status = "native_only"
    elif summary["conflicting"] or summary["candidates"] or summary["unreadable"]:
        status = "conflicts"
    elif any(r.review_required for r in records):
        status = "needs_review"
    else:
        status = "agreed"
    return {"fields": [asdict(r) for r in records], "gemini_only_medicines": candidates, "summary": summary, "fusion_status": status}


# ------------------------------------------------------------------ when is a second reader worth the cost / privacy trade-off?
def smart_triggers(fields: dict[str, FieldResult], meds: list[Medicine], mean_conf: float, warnings: list[str]) -> list[str]:
    why = []
    if mean_conf < 0.88:
        why.append("low_mean_confidence")
    if not meds:
        why.append("no_medicines_found")
    if any(m.needs_review for m in meds):
        why.append("medicine_needs_review")
    if any(w in warnings for w in ("blurry_image", "low_resolution", "low_contrast")):
        why.append("poor_image_quality")
    return why
