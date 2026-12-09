"""Medical-terminology normalisation. Pure functions; every mapping is explicit. Nothing is defaulted:
if the prescription does not say it, the field stays empty."""
from __future__ import annotations

import json
import os
import re
from functools import lru_cache
from pathlib import Path

from rapidfuzz import fuzz, process

from .schema import GenericSuggestion

BN_DIGITS = str.maketrans("০১২৩৪৫৬৭৮৯", "0123456789")


def ascii_digits(s: str) -> str:
    return s.translate(BN_DIGITS)


FORMS = {
    "tab": "tablet", "tablet": "tablet", "tb": "tablet", "cap": "capsule", "capsule": "capsule", "syr": "syrup", "syp": "syrup", "syrup": "syrup",
    "inj": "injection", "injection": "injection", "drop": "drops", "drops": "drops", "gtt": "drops", "oint": "ointment", "ointment": "ointment",
    "cream": "cream", "gel": "gel", "lotion": "lotion", "susp": "suspension", "suspension": "suspension", "inh": "inhaler", "inhaler": "inhaler",
    "supp": "suppository", "sachet": "sachet",
}
ROUTES = {"po": "oral", "oral": "oral", "im": "intramuscular", "iv": "intravenous", "sc": "subcutaneous", "sq": "subcutaneous", "sl": "sublingual",
          "pr": "rectal", "pv": "vaginal", "topical": "topical", "nasal": "nasal", "ophthalmic": "ophthalmic", "inhalation": "inhalation", "eye": "ophthalmic", "ear": "otic"}
FREQ_CODES = {"od": "OD", "qd": "OD", "bd": "BD", "bid": "BD", "tds": "TDS", "tid": "TDS", "qid": "QID", "qds": "QID", "hs": "HS", "sos": "SOS", "prn": "SOS", "stat": "STAT"}
FREQ_WORDS = [
    (re.compile(r"\bonce\s+(?:a\s+)?(?:daily|day)\b", re.I), "OD"), (re.compile(r"\btwice\s+(?:a\s+)?(?:daily|day)\b", re.I), "BD"),
    (re.compile(r"\b(?:thrice|three\s+times)\s+(?:a\s+)?(?:daily|day)\b", re.I), "TDS"), (re.compile(r"\bfour\s+times\s+(?:a\s+)?(?:daily|day)\b", re.I), "QID"),
    (re.compile(r"\b(?:at\s+)?(?:bed\s?time|night)\b", re.I), "HS"), (re.compile(r"\bwhen\s+needed\b|\bas\s+needed\b", re.I), "SOS"),
]
FREQ_HUMAN = {"OD": "once daily", "BD": "twice daily", "TDS": "three times daily", "QID": "four times daily", "HS": "at bedtime", "SOS": "when needed", "STAT": "immediately"}

TIMING_RES = [
    (re.compile(r"\b(?:before|bef\.?)\s*(?:meals?|food|eating)\b|\ba[/.]c\b|\bAC\b|খাবারের\s*আগে", re.I), "before_meal"),
    (re.compile(r"\b(?:after|aft\.?)\s*(?:meals?|food|eating)\b|\bp[/.]c\b|\bPC\b|খাবারের\s*পরে", re.I), "after_meal"),
    (re.compile(r"\bwith\s*(?:meals?|food)\b", re.I), "with_meal"),
]

_OCR_DIGIT = {"O": "0", "o": "0", "l": "1", "I": "1", "|": "1", "½": "0.5", "¼": "0.25"}
_PAT_TOKEN = r"(?:\d+(?:\.\d+)?|\d/\d|[Oo]|[lI|]|½|¼)"
PATTERN_RE = re.compile(rf"(?<![\w./]){_PAT_TOKEN}(?:\s*[+\-–—]\s*{_PAT_TOKEN}){{2,3}}(?![\w/])")
STRENGTH_RE = re.compile(r"(?P<n>\d+(?:\.\d+)?)\s*(?P<u>mg|mcg|µg|ug|g|ml|iu|%)(?P<per>\s*/\s*\d*\s*(?:ml|mg|g))?(?![a-z])", re.I)
DURATION_RE = re.compile(r"(?:(?:x|×|for|duration|continue)\s*[:\-]?\s*)(?P<n>\d{1,3})\s*(?P<u>days?|d|din|weeks?|wks?|months?|mo)\b|\b(?P<n2>\d{1,3})\s*(?P<u2>days?|din|weeks?|months?)\b", re.I)
ROUTE_RE = re.compile(r"\b(PO|IM|IV|SC|SQ|SL|PR|PV|topical|oral|nasal|ophthalmic|inhalation|eye|ear)\b", re.I)
FREQ_CODE_RE = re.compile(r"\b(OD|QD|BD|BID|TDS|TID|QID|QDS|HS|SOS|PRN|STAT)\b", re.I)
REFILL_RE = re.compile(r"\b(?:refill|repeat)s?\s*[:\-]?\s*(\d+|nil|none|no)\b", re.I)


def parse_dose_pattern(token: str) -> tuple[str | None, list[str]]:
    """'1 - 0 - 1' -> ('1+0+1', []); 'l+0+l' -> ('1+0+1', ['ocr_fixed']). Rejects dates like 12-11-2026."""
    parts = [p.strip() for p in re.split(r"\s*[+\-–—]\s*", token.strip())]
    flags: list[str] = []
    out: list[str] = []
    for p in parts:
        if p in _OCR_DIGIT:
            out.append(_OCR_DIGIT[p]); flags.append("ocr_fixed")
        elif re.fullmatch(r"\d/\d", p):
            a, b = p.split("/")
            if int(b) == 0:
                return None, []
            v = int(a) / int(b)
            out.append(("%g" % v)); flags.append("fraction")
        elif re.fullmatch(r"\d+(?:\.\d+)?", p):
            if len(p.split(".")[0]) > 2:  # 2026, 12345… not a dose
                return None, []
            out.append(p)
        else:
            return None, []
    if not 3 <= len(out) <= 4:
        return None, []
    return "+".join(out), sorted(set(flags))


def parse_duration_days(m: re.Match[str]) -> tuple[str, list[str]]:
    n = int(m.group("n") or m.group("n2"))
    u = (m.group("u") or m.group("u2")).lower()
    flags: list[str] = []
    if u.startswith(("w",)):
        n *= 7
    elif u.startswith("m"):
        n *= 30; flags.append("approx_month")
    return str(n), flags


def timing_of(text: str) -> str | None:
    found = {v for rx, v in TIMING_RES if rx.search(text)}
    return found.pop() if len(found) == 1 else None  # conflicting mentions -> let a human decide


def frequency_of(text: str) -> tuple[str | None, list[str]]:
    """Returns (canonical code, flags). Several different codes in one line is ambiguous -> None + flag."""
    codes = {FREQ_CODES[m.group(1).lower()] for m in FREQ_CODE_RE.finditer(text)}
    for rx, code in FREQ_WORDS:
        if rx.search(text):
            codes.add(code)
    if len(codes) == 1:
        return next(iter(codes)), []
    return (None, ["ambiguous_frequency"]) if len(codes) > 1 else (None, [])


# ---------------------------------------------------------------- medicine identification
@lru_cache(maxsize=1)
def lexicon() -> tuple[dict[str, str], list[str]]:
    path = Path(os.getenv("LEXICON_PATH", Path(__file__).parent / "data" / "lexicon.json"))
    data = json.loads(path.read_text(encoding="utf-8"))
    return {k.lower(): v for k, v in data.get("brands", {}).items()}, [g.lower() for g in data.get("generics", [])]


def identify(name: str) -> tuple[GenericSuggestion | None, list[str]]:
    """Suggest a generic for the printed name. Never replaces it. Returns (suggestion, flags)."""
    brands, generics = lexicon()
    q = re.sub(r"[^a-z0-9 +]", " ", name.lower()).strip()
    if not q:
        return None, ["unrecognized_medicine"]
    first = q.split()[0]
    if q in brands or first in brands:
        key = q if q in brands else first
        return GenericSuggestion(generic=brands[key], score=100.0, source="lexicon:brand"), []
    best = process.extractOne(q, generics, scorer=fuzz.WRatio)
    if best and best[1] >= 92:
        return GenericSuggestion(generic=best[0], score=float(best[1]), source="lexicon:generic"), []
    if best and best[1] >= 78:
        return GenericSuggestion(generic=best[0], score=float(best[1]), source="lexicon:generic"), ["uncertain_medicine_name"]
    return None, ["unrecognized_medicine"]
