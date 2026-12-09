"""Rule-based extraction from OCR lines. Principles:
  * extract only what is written; absent -> value None + "missing" (nothing is defaulted or inferred);
  * every field carries a heuristic confidence and flags; anything doubtful is flagged for human review;
  * the lexicon only ever produces a *suggestion* next to the printed medicine name.
"""
from __future__ import annotations

import re
from datetime import date
from statistics import mean

from rapidfuzz import fuzz

from . import normalize as N
from .ocr import Line
from .schema import FieldResult, GenericSuggestion, Medicine, missing

LOW_OCR = 0.80
MONTHS = {m: i + 1 for i, m in enumerate(["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"])}
PROBLEM = re.compile(r"^(low_ocr_confidence|ocr_fixed|ambiguous_.*|conflict_.*|ocr_disagreement|unrecognized_medicine|uncertain_medicine_name|multiple_strengths|no_dosing_info)$")

MED_START = re.compile(
    r"^\s*(?:\(?\d{1,2}[\).:]\s*)?(?P<form>tab|tablet|tb|cap|capsule|syr|syp|syrup|inj|injection|drops?|gtt|oint|ointment|cream|gel|lotion|susp|suspension|inh|inhaler|supp|sachet)\b\.?\s*(?P<rest>.+)$",
    re.I,
)
NUMBERED = re.compile(r"^\s*\(?\d{1,2}[\).:]\s*(?P<rest>[A-Za-z].+)$")
HEADERS = {
    "rx": re.compile(r"^\s*(?:Rx|R/|℞)\s*[:.\-]?\s*(?P<c>.*)$", re.I),
    "diagnosis": re.compile(r"^\s*(?:Dx|Diagnosis|Impression|Provisional\s+diagnosis)\b\s*[:\-.]?\s*(?P<c>.*)$", re.I),
    "notes": re.compile(r"^\s*(?:C/?C|C/?O|Chief\s+complaints?|History|Notes?)\b\s*[:\-.]?\s*(?P<c>.*)$", re.I),
    "advice": re.compile(r"^\s*(?:Adv(?:ice|ised)?|Instructions?)\b\s*[:\-.]?\s*(?P<c>.*)$", re.I),
    "tests": re.compile(r"^\s*(?:Inv(?:estigations?)?|Tests?(?:\s+advised)?|Lab(?:\s+tests?)?)\b\s*[:\-.]?\s*(?P<c>.*)$", re.I),
    "follow_up": re.compile(r"^\s*(?:F/?U|Follow\s*-?\s*up|Next\s+visit|Review(?:\s+after)?)\b\s*[:\-.]?\s*(?P<c>.*)$", re.I),
}
DOSING_TOKEN = re.compile(N.PATTERN_RE.pattern + "|" + N.DURATION_RE.pattern + "|" + N.FREQ_CODE_RE.pattern + "|" + r"\b(?:before|after)\s*(?:meals?|food)\b", re.I)
DEGREES = re.compile(r"\b(?:MBBS|FCPS|MD|MS|BCS|DCH|MRCP|FRCS|PhD|MPH|DGO|DDV)\b", re.I)
SPECIALTY = re.compile(r"(Specialist|ologist|Surgeon|Physician|Consultant|Pediatrician|Paediatrician|Gynaecologist|Obstetrician|Dentist)", re.I)
FACILITY = re.compile(r"\b(Hospital|Clinic|Medical|Diagnostic|Chamber|Centre|Center)\b", re.I)


def _mean(lines: list[Line]) -> float:
    return mean(l.conf for l in lines) if lines else 0.0


def _field(value: str | None, ocr_conf: float, certainty: float = 1.0, flags: list[str] | None = None, src: str | None = None) -> FieldResult:
    if value is None:
        return FieldResult(value=None, confidence=0.0, flags=(flags or []) or ["missing"], source_text=src)
    fl = list(dict.fromkeys(flags or []))
    if ocr_conf < LOW_OCR:
        fl.append("low_ocr_confidence")
    return FieldResult(value=value, confidence=round(max(0.0, min(1.0, ocr_conf * certainty)), 3), flags=fl, source_text=src)


class _CrossCheck:
    """Second-opinion lines (other OCR backends). Agreement raises confidence slightly; contradiction lowers it and flags."""

    def __init__(self, other: list[Line]) -> None:
        self.other = [l.text.lower() for l in other]

    def apply(self, f: FieldResult) -> FieldResult:
        if not self.other or not f.value or not f.source_text:
            return f
        src = f.source_text.lower()
        best = max((fuzz.partial_ratio(src, o) for o in self.other), default=0)
        if best >= 85:
            f.confidence = round(min(0.99, f.confidence + 0.04), 3)
            f.flags = list(dict.fromkeys([*f.flags, "cross_checked"]))
        elif best < 55:
            f.confidence = round(f.confidence * 0.85, 3)
            f.flags = list(dict.fromkeys([*f.flags, "ocr_disagreement"]))
        return f


def parse_date(text: str) -> tuple[str | None, list[str]]:
    flags: list[str] = []
    m = re.search(r"\b(\d{4})-(\d{2})-(\d{2})\b", text)
    cands: list[tuple[int, int, int]] = []
    if m:
        cands.append((int(m[1]), int(m[2]), int(m[3])))
    else:
        m = re.search(r"\b(\d{1,2})\s*[/\-.]\s*(\d{1,2})\s*[/\-.]\s*(\d{2,4})\b", text)
        if m:
            d, mo, y = int(m[1]), int(m[2]), int(m[3])
            if y < 100:
                y += 2000; flags.append("two_digit_year")
            if d <= 12 and mo <= 12 and d != mo:
                flags.append("ambiguous_day_month")  # read as day/month/year
            cands.append((y, mo, d))
        else:
            m = re.search(r"\b(\d{1,2})\s*(?:st|nd|rd|th)?[\s,\-]+([A-Za-z]{3,9})\.?,?\s+(\d{2,4})\b", text)
            if m and m[2][:3].lower() in MONTHS:
                y = int(m[3]) + (2000 if int(m[3]) < 100 else 0)
                cands.append((y, MONTHS[m[2][:3].lower()], int(m[1])))
    for y, mo, d in cands:
        try:
            return date(y, mo, d).isoformat(), flags
        except ValueError:
            return None, ["invalid_date"]
    return None, []


class Parser:
    def __init__(self, lines: list[Line], secondary: list[Line] | None = None) -> None:
        for l in lines:
            l.text = N.ascii_digits(l.text)
        self.lines = [l for l in lines if l.text.strip()]
        self.cc = _CrossCheck(secondary or [])

    # ------------------------------------------------------------ header fields
    def _top(self, frac: float = 0.6) -> list[Line]:
        return self.lines[: max(1, int(len(self.lines) * frac))]

    def header_fields(self) -> dict[str, FieldResult]:
        out: dict[str, FieldResult] = {k: missing() for k in ["patient_name", "patient_age", "patient_sex", "doctor_name", "doctor_registration", "doctor_specialty", "facility", "prescription_date"]}
        for l in self.lines:
            t = l.text
            if out["patient_name"].value is None and not re.match(r"\s*(?:Dr|Doctor)\b", t, re.I):
                m = re.search(r"(?:Patient(?:'s)?\s*)?Name\s*[:\-]\s*(?P<v>[^|:]+?)(?=\s+(?:Age|Sex|Gender|Date|Reg|ID|Mobile|Phone|Ph)\b|\s*$)", t, re.I)
                if m and len(m["v"].strip()) >= 2:
                    out["patient_name"] = self.cc.apply(_field(m["v"].strip(" .,"), l.conf, 0.95, src=t))
            if out["patient_age"].value is None:
                m = re.search(r"\bAge\s*[:\-]?\s*(?P<n>\d{1,3})\s*(?P<u>years?|yrs?|y|months?|mos?|m)?\b", t, re.I)
                if m and 0 < int(m["n"]) <= 120:
                    unit = (m["u"] or "").lower()
                    val = f"{m['n']} {'months' if unit.startswith('m') else 'years'}" if unit else m["n"]
                    out["patient_age"] = _field(val, l.conf, 0.95, [] if unit else ["unit_missing"], t)
            if out["patient_sex"].value is None:
                m = re.search(r"\b(?:Sex|Gender)\s*[:\-]?\s*(?P<s>Male|Female|M|F)\b", t, re.I)
                if m:
                    out["patient_sex"] = _field("male" if m["s"].lower().startswith("m") else "female", l.conf, 0.95, src=t)
            if out["doctor_registration"].value is None:
                m = re.search(r"BMDC[^\dA-Za-z]*(?:Reg(?:istration)?\.?)?\s*(?:No\.?)?\s*[:\-]?\s*(?P<r>[A-Z]?[-\s]?\d{3,7})", t, re.I)
                if m:
                    out["doctor_registration"] = _field(re.sub(r"\s+", "", m["r"]), l.conf, 0.9, src=t)
        # doctor name (top of the page). OCR often drops spaces ("Dr.RahmanKhan,MBBS"): tolerate it, repair, and flag.
        top = self._top(0.6)
        for l in top:
            m = re.match(r"^\s*(?i:Dr\.?|Doctor)(?:\s+|(?=[A-Z]))(?P<v>.+)$|^\s*(?:ডা\.?|ডাঃ)\s*(?P<v2>.+)$", l.text)
            if not m:
                continue
            raw_name = m["v"] or m["v2"]
            name = re.split(r"[,;]|\s+(?=" + DEGREES.pattern + ")|(?<=[a-z])(?=" + DEGREES.pattern + ")", raw_name, maxsplit=1, flags=0)[0].strip(" .,-")
            flags: list[str] = []
            if " " not in name and re.search(r"[a-z][A-Z]", name):
                name = re.sub(r"(?<=[a-z])(?=[A-Z])", " ", name); flags.append("ocr_spacing_fixed")
            if len(name) >= 2:
                out["doctor_name"] = self.cc.apply(_field("Dr. " + name, l.conf, 0.9 if not flags else 0.8, flags, l.text))
                break
        for l in top:  # specialty is independent of finding the doctor's name
            if SPECIALTY.search(l.text) and not DEGREES.search(l.text) or re.search(r"\bSpecialist\b", l.text, re.I):
                spaced = re.sub(r"(?<=[a-z])(?=[A-Z])", " ", l.text.strip()) if " " not in l.text.strip() else l.text.strip()
                out["doctor_specialty"] = _field(spaced, l.conf, 0.85, ["ocr_spacing_fixed"] if spaced != l.text.strip() else [], l.text)
                break
        for l in self.lines[:8]:
            if FACILITY.search(l.text) and not re.match(r"\s*Dr\b", l.text, re.I):
                out["facility"] = _field(l.text.strip(), l.conf, 0.8, src=l.text)
                break
        # prescription date: prefer a line labelled Date, else the first date in the top half
        pool = [l for l in self.lines if re.search(r"\bDate\b", l.text, re.I)] + self._top(0.5)
        for l in pool:
            val, fl = parse_date(l.text)
            if val:
                out["prescription_date"] = _field(val, l.conf, 0.9, fl, l.text)
                break
            if fl:
                out["prescription_date"] = _field(None, 0, flags=fl, src=l.text)
        return out

    # ------------------------------------------------------------ sections + medicines
    def sections(self) -> tuple[dict[str, list[Line]], list[list[Line]]]:
        buf: dict[str, list[Line]] = {k: [] for k in HEADERS}
        blocks: list[list[Line]] = []
        section = "header"
        for l in self.lines:
            t = l.text
            matched = None
            for name, rx in HEADERS.items():
                m = rx.match(t)
                if m:
                    matched = (name, m.group("c").strip())
                    break
            if matched and not (matched[0] == "notes" and section == "rx" and N.PATTERN_RE.search(t)):
                section = matched[0]
                if matched[1]:
                    rest = Line(text=matched[1], conf=l.conf, y=l.y, x=l.x, backend=l.backend)
                    if section == "rx":
                        blocks.append([rest]) if (MED_START.match(rest.text) or NUMBERED.match(rest.text)) else None
                    else:
                        buf[section].append(rest)
                continue
            if MED_START.match(t) or (section == "rx" and NUMBERED.match(t)):
                blocks.append([l]); section = "rx"
            elif section == "rx" and blocks:
                (blocks[-1].append(l))  # continuation / loosely attached text, judged in parse_block
            elif section in buf:
                buf[section].append(l)
        return buf, blocks

    def text_field(self, lines: list[Line], certainty: float = 0.85) -> FieldResult:
        if not lines:
            return missing()
        text = " ".join(l.text.strip() for l in lines).strip()
        return self.cc.apply(_field(text or None, _mean(lines), certainty, src=text))

    def parse_block(self, block: list[Line]) -> Medicine:
        head = block[0].text
        m = MED_START.match(head)
        form = N.FORMS.get(m["form"].lower()) if m else None
        first_rest = m["rest"] if m else (NUMBERED.match(head)["rest"] if NUMBERED.match(head) else head)  # type: ignore[index]
        # attach continuation lines only if they carry dosing information; other text becomes loose instructions
        parts, loose = [first_rest], []
        for l in block[1:]:
            (parts if DOSING_TOKEN.search(l.text) else loose).append(l.text)
        text = " ".join(parts)
        oc = _mean(block[: 1 + sum(1 for l in block[1:] if DOSING_TOKEN.search(l.text))])
        raw = " ".join(l.text for l in block)

        spans: list[tuple[int, int]] = []
        # --- dose pattern
        pats, pflags = [], []
        for pm in N.PATTERN_RE.finditer(text):
            val, fl = N.parse_dose_pattern(pm.group(0))
            if val:
                pats.append((val, fl, pm)); spans.append(pm.span())
        distinct = {p[0] for p in pats}
        if len(distinct) == 1:
            val, fl, pm = pats[0]
            pattern = _field(val, oc, 0.85 if "ocr_fixed" in fl else 1.0, fl, pm.group(0))
        elif len(distinct) > 1:
            pattern = _field(None, 0, flags=["ambiguous_dose_pattern"], src=raw)
        else:
            pattern = missing()
        # --- strength (a bare "5 ml" on a liquid is a dose, not a strength)
        strengths = [sm for sm in N.STRENGTH_RE.finditer(text)]
        strength, dose = missing(), missing()
        liquid = form in {"syrup", "suspension", "drops", "injection"}
        real = [sm for sm in strengths if not (liquid and sm["u"].lower() == "ml" and not sm["per"])]
        for sm in strengths:
            spans.append(sm.span())
        if len({re.sub(r"\s+", "", sm.group(0).lower()) for sm in real}) == 1:
            sm = real[0]
            strength = _field(re.sub(r"\s+", "", sm.group(0)), oc, 0.98, src=sm.group(0))
        elif len(real) > 1:
            strength = _field(None, 0, flags=["multiple_strengths"], src=" / ".join(s.group(0) for s in real))
        bare = [sm for sm in strengths if sm not in real]
        if bare:
            dose = _field(re.sub(r"\s+", "", bare[0].group(0)), oc, 0.95, src=bare[0].group(0))
        dm = re.search(r"\b(\d+(?:\.\d+)?|½)\s*(tabs?|tablets?|caps?|capsules?)\b", text, re.I)
        if dm and dose.value is None:
            dose = _field(f"{dm[1]} {'tablet' if dm[2].lower().startswith('t') else 'capsule'}", oc, 0.95, src=dm.group(0)); spans.append(dm.span())
        if dose.value is None and pattern.value:
            amts = {a for a in pattern.value.split("+") if float(a) > 0}
            dose = _field(next(iter(amts)), oc, 0.9, ["from_pattern"], pattern.source_text) if len(amts) == 1 else _field(None, 0, flags=["varies_by_time"], src=pattern.source_text)
        # --- frequency
        code, ffl = N.frequency_of(text)
        for fm in list(N.FREQ_CODE_RE.finditer(text)) + [x for rx, _ in N.FREQ_WORDS for x in rx.finditer(text)]:
            spans.append(fm.span())
        frequency = _field(code, oc, 0.95, src=code) if code else (_field(None, 0, flags=ffl, src=raw) if ffl else missing())
        if code:
            frequency.source_text = next((fm.group(0) for fm in N.FREQ_CODE_RE.finditer(text)), code)
        # --- timing, route, duration, refill
        timing_v = N.timing_of(text)
        for rx, _ in N.TIMING_RES:
            spans += [x.span() for x in rx.finditer(text)]
        timing = _field(timing_v, oc, 0.95, src=timing_v) if timing_v else missing()
        rm = N.ROUTE_RE.search(text)
        route = _field(N.ROUTES[rm.group(1).lower()], oc, 0.9, src=rm.group(0)) if rm else missing()
        if rm:
            spans.append(rm.span())
        duration = missing()
        dms = list(N.DURATION_RE.finditer(text))
        if dms:
            vals = {N.parse_duration_days(x)[0] for x in dms}
            if len(vals) == 1:
                v, fl = N.parse_duration_days(dms[0])
                duration = _field(v, oc, 0.85 if fl else 0.95, fl, dms[0].group(0))
            else:
                duration = _field(None, 0, flags=["ambiguous_duration"], src=raw)
            spans += [x.span() for x in dms]
        rf = N.REFILL_RE.search(text)
        refill = _field(rf.group(1).lower(), oc, 0.9, src=rf.group(0)) if rf else missing()
        if rf:
            spans.append(rf.span())
        # --- name = text before the first parsed token
        cut = min([s for s, _ in spans], default=len(text))
        name_txt = re.sub(r"^[\s.,;:\-–]+|[\s.,;:\-–]+$", "", text[:cut]).strip()
        suggestion: GenericSuggestion | None = None
        if name_txt and len(name_txt) >= 2:
            suggestion, nfl = N.identify(name_txt)
            cert = {"unrecognized_medicine": 0.7, "uncertain_medicine_name": 0.75}.get(nfl[0] if nfl else "", 1.0)
            name = self.cc.apply(_field(name_txt, oc, 0.95 * cert, nfl, name_txt))
        else:
            name = _field(None, 0, flags=["missing", "name_unreadable"], src=raw)
        # --- leftover words = free-text instructions (kept verbatim, low certainty)
        keep, pos = [], 0
        for st, en in sorted(set(spans)):
            if st > pos:
                keep.append(text[pos:st])
            pos = max(pos, en)
        keep.append(text[pos:])
        left = re.sub(r"\s+", " ", " ".join(keep)).strip(" .,;:-+")
        if name_txt:
            left = left.replace(name_txt, "", 1).strip(" .,;:-+")
        extra = " ".join(loose).strip()
        instr_txt = " ".join(x for x in [left if re.search(r"[A-Za-z]{3,}", left) else "", extra] if x).strip()
        instructions = _field(instr_txt, oc, 0.7, ["loosely_attached"] if extra else [], instr_txt) if instr_txt else missing()
        # --- consistency checks between pattern and frequency
        if pattern.value and frequency.value in {"OD", "BD", "TDS", "QID"}:
            slots = sum(1 for a in pattern.value.split("+") if float(a) > 0)
            if slots != {"OD": 1, "BD": 2, "TDS": 3, "QID": 4}[frequency.value]:
                for f in (pattern, frequency):
                    f.flags = list(dict.fromkeys([*f.flags, "conflict_frequency"]))
        pattern = self.cc.apply(pattern)

        flags: list[str] = []
        for key, f in [("name", name), ("strength", strength), ("dose_pattern", pattern), ("frequency", frequency), ("duration", duration)]:
            flags += [f"{key}:{x}" for x in f.flags if PROBLEM.match(x) or (x == "missing" and key == "name")]
        if pattern.value is None and frequency.value is None:
            flags.append("no_dosing_info")
        needs = bool(flags) or name.confidence < 0.85 or (pattern.value is not None and pattern.confidence < 0.85)
        return Medicine(raw_text=raw, name=name, generic_suggestion=suggestion, strength=strength, dose_form=_field(form, oc, 0.98, src=m["form"]) if m and form else missing(),
                        route=route, dose=dose, dose_pattern=pattern, frequency=frequency, timing=timing, duration=duration, refill=refill, instructions=instructions,
                        flags=list(dict.fromkeys(flags)), needs_review=needs)

    def tests(self, lines: list[Line]) -> list[FieldResult]:
        out, seen = [], set()
        for l in lines:
            for part in re.split(r"[,;]|\s+\band\b\s+|\s{3,}", l.text):
                t = re.sub(r"^[\s\-•*\d.)]+", "", part).strip(" .")
                if 2 <= len(t) <= 80 and re.search(r"[A-Za-z]{2}", t) and t.lower() not in seen:
                    seen.add(t.lower())
                    out.append(_field(t, l.conf, 0.85, src=t))
        return out


def parse(lines: list[Line], secondary: list[Line] | None = None):
    p = Parser(lines, secondary)
    fields = p.header_fields()
    sec, blocks = p.sections()
    fields["diagnosis"] = p.text_field(sec["diagnosis"])
    fields["notes"] = p.text_field(sec["notes"], 0.8)
    fields["advice"] = p.text_field(sec["advice"])
    fields["follow_up"] = p.text_field(sec["follow_up"])
    fields["signature"] = FieldResult(value=None, confidence=0.0, flags=["not_detectable_by_ocr"])  # ink signatures cannot be read; never claimed
    meds = [p.parse_block(b) for b in blocks]
    warnings: list[str] = []
    if not meds:
        warnings.append("no_medicines_detected")
    return fields, meds, p.tests(sec["tests"]), warnings
