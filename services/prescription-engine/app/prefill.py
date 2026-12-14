"""Put the AI reader's values into the review form.

`fusion` compares the two readings and never changes values. This step only fills what the native reading left EMPTY
and adds medicines only the AI reader saw. Every value added here is marked "ai_reading" and needs the user's review;
a native value is never overwritten (conflicts stay visible side by side).
"""
from __future__ import annotations

from .fusion import _pair, _squash
from .normalize import identify
from .schema import FieldResult, Medicine, missing

FLAG = "ai_reading"
CONFIDENCE = {"clear": 0.85, "uncertain": 0.5}  # display hint only; model self-reports are not calibrated
MED_MAP = (("strength", "strength"), ("dose_form", "form"), ("route", "route"), ("dose", "dose"), ("dose_pattern", "dose_pattern"),
           ("frequency", "frequency"), ("timing", "timing"), ("duration", "duration_days"), ("instructions", "instructions"))


def _value(v: str, legibility: str = "clear") -> FieldResult:
    return FieldResult(value=v, confidence=CONFIDENCE.get(legibility, 0.5), flags=[FLAG], source_text=None)


def _medicine(g: dict) -> Medicine:
    suggestion, flags = identify(g["name"])
    name = _value(g["name"], g["legibility"])
    # a brand missing from the small local lexicon is not a reading problem, so only the doubtful-match flag is shown
    name.flags += [f for f in flags if f == "uncertain_medicine_name"]
    values = {attr: _value(g[key], g["legibility"]) if g.get(key) else missing() for attr, key in MED_MAP}
    return Medicine(raw_text="(AI reader)", name=name, generic_suggestion=None if flags else suggestion, refill=missing(),
                    flags=[FLAG], needs_review=True, source="ai", **values)


def from_reading(reading: dict) -> tuple[dict[str, FieldResult], list[Medicine], list[FieldResult]]:
    """AI-first result: everything comes from the AI reading. An unreadable medicine still gets a row (empty name), so it is not silently lost."""
    fields = {k: _value(v) if v else missing() for k, v in reading.items() if k not in ("medicines", "tests")}
    meds = []
    for g in reading.get("medicines") or []:
        readable = bool(g.get("name")) and g["legibility"] != "illegible"
        m = _medicine(g) if readable else _medicine({**g, "name": "unreadable"})
        if not readable:
            m.name, m.generic_suggestion = FieldResult(value=None, flags=["missing"]), None
        m.alternatives = g.get("alternatives") or []
        meds.append(m)
    return fields, meds, [_value(t) for t in reading.get("tests") or []]


def apply_reading(verdict: dict, reading: dict, fields: dict[str, FieldResult], meds: list[Medicine], tests: list[FieldResult]) -> dict:
    for key, value in reading.items():
        if key in ("medicines", "tests") or not value:
            continue
        current = fields.get(key)
        if current is None or current.value is None:
            fields[key] = _value(value)

    seen = {_squash(t.value) for t in tests if t.value}
    tests += [_value(t) for t in reading.get("tests") or [] if _squash(t) not in seen]

    gmeds = reading.get("medicines") or []
    pairs, _ = _pair(meds, gmeds)
    for i, j in pairs.items():
        for attr, key in MED_MAP:
            if gmeds[j].get(key) and getattr(meds[i], attr).value is None:
                setattr(meds[i], attr, _value(gmeds[j][key], gmeds[j]["legibility"]))
                meds[i].needs_review = True

    left = []
    for c in verdict["gemini_only_medicines"]:
        g = gmeds[c["index"]]
        if g.get("name") and g.get("legibility") != "illegible":
            meds.append(_medicine(g))
        else:
            left.append(c)  # unreadable: reported, never turned into a medicine row
    verdict["gemini_only_medicines"] = left
    return verdict
