"""Hybrid (native + Gemini) behaviour. Gemini is always faked: no network, no key."""
import json
from types import SimpleNamespace

import httpx
import numpy as np
import pytest

from app.config import Settings
from app.fusion import fuse, fuse_field
from app.claude import RESPONSE_SCHEMA, ClaudeClient
from app.gemini import GeminiClient, GeminiError, GeminiOutput
from app.normalize import identify
from app.ocr import Line
from app.parser import parse
from app.pipeline import NoTextFound, analyze
from app.prefill import apply_reading
from app.reader import ReaderError, clean, provider_for
from app.schema import FieldResult
from tests.test_api_and_ocr import FakeBackend, png_bytes
from tests.test_parser import TEXT


def settings(**kw):
    return Settings(**{"gemini_api_key": "k" * 20, "ai_primary": False, **kw})


class FakeGemini(GeminiClient):
    def __init__(self, data=None, error=None):
        super().__init__(settings())
        self.data, self.error, self.calls = data, error, 0

    def read(self, pages, native_summary):
        self.calls += 1
        if self.error:
            raise self.error
        return GeminiOutput(self.data, "rid123", "fake-model", 5, 10, 20)


def med(name, strength="500mg", pattern="1+0+1", freq=None, days="7", leg="clear", alts=None):
    return {"name": name, "strength": strength, "dose_pattern": pattern, "frequency": freq, "duration_days": days, "legibility": leg, "alternatives": alts or [], "note": None}


AGREE = {"patient_name": "Karim Uddin", "doctor_name": "Dr. Rahman Khan", "patient_age": "45", "prescription_date": "2026-11-15", "diagnosis": "Type 2 diabetes",
         "medicines": [med("Napa"), med("Seclo", "20mg", days="14"), med("Ace", "125mg/5ml", None, "TDS", "5")]}


def sharp_png() -> bytes:
    """A high-contrast, sharp page so the image-quality triggers do not fire (a blank page is rightly judged poor quality)."""
    import io

    from PIL import Image, ImageDraw

    im = Image.new("RGB", (1200, 1600), "white")
    d = ImageDraw.Draw(im)
    for y in range(60, 1500, 24):
        d.rectangle([80, y, 1100, y + 8], fill="black")
    buf = io.BytesIO()
    im.save(buf, "PNG")
    return buf.getvalue()


def run(gemini, mode="full", consent=True, texts=TEXT, **kw):
    return analyze(sharp_png(), settings(**kw), [FakeBackend(texts)], mode, consent, gemini)


# ---- privacy / mode gating
def test_native_mode_never_calls_gemini():
    g = FakeGemini(AGREE)
    r = run(g, mode="native")
    assert g.calls == 0 and not r.hybrid.gemini_used and r.hybrid.skipped_reason == "mode_native" and r.hybrid.fusion_status == "native_only"


def test_no_consent_means_no_gemini_call():
    g = FakeGemini(AGREE)
    r = run(g, mode="full", consent=False)
    assert g.calls == 0 and r.hybrid.skipped_reason == "no_consent" and r.hybrid.gemini_requested


def test_disabled_or_unconfigured_degrades_to_native():
    g = FakeGemini(AGREE)
    assert run(g, gemini_enabled=False).hybrid.skipped_reason == "gemini_disabled" and g.calls == 0
    r = analyze(png_bytes(), Settings(gemini_api_key=None), [FakeBackend(TEXT)], "full", True)
    assert r.hybrid.skipped_reason == "no_api_key" and len(r.medicines) == 3


def test_smart_mode_skips_clean_documents_and_calls_for_doubtful_ones():
    g = FakeGemini(AGREE)
    assert run(g, mode="smart").hybrid.skipped_reason == "smart_not_needed" and g.calls == 0
    g2 = FakeGemini(AGREE)
    r = run(g2, mode="smart", texts=["Rx", "Tab. Napa"])  # no dosing info -> medicine needs review
    assert g2.calls == 1 and r.hybrid.gemini_used and "medicine_needs_review" in r.hybrid.smart_triggers


@pytest.mark.parametrize("err", [GeminiError("timeout_or_network", True), GeminiError("rate_limited", True), GeminiError("invalid_response")])
def test_gemini_failure_never_breaks_the_scan(err):
    r = run(FakeGemini(error=err))
    assert len(r.medicines) == 3 and not r.hybrid.gemini_used
    assert r.hybrid.skipped_reason == f"error:{err.kind}" and "gemini_unavailable" in r.warnings and r.hybrid.fusion_status == "native_only"


# ---- fusion
def test_agreement_is_recorded_but_not_overclaimed():
    r = run(FakeGemini(AGREE))
    assert r.hybrid.gemini_used and r.hybrid.fusion_status in {"agreed", "needs_review"}
    by = {(f["scope"], f["field"]): f for f in r.hybrid.fields}
    napa = by[("medicine:0", "name")]
    assert napa["status"] == "agreed" and napa["agreement"] is True and napa["final_result"] == "Napa"
    assert all(f["gemini_confidence"] is None for f in r.hybrid.fields)  # never present a model self-report as calibrated


def test_disagreement_has_no_final_value_and_forces_review():
    bad = json.loads(json.dumps(AGREE))
    bad["medicines"][1]["strength"] = "20mcg"       # mg vs mcg: critical
    bad["medicines"][2]["duration_days"] = "50"     # digit difference
    r = run(FakeGemini(bad))
    by = {(f["scope"], f["field"]): f for f in r.hybrid.fields}
    s = by[("medicine:1", "strength")]
    assert s["status"] == "conflicting" and s["final_result"] is None and "critical_unit_mismatch" in s["flags"]
    assert "critical_duration_mismatch" in by[("medicine:2", "duration")]["flags"]
    assert r.hybrid.fusion_status == "conflicts" and r.medicines[1].needs_review and r.medicines[2].needs_review
    assert r.medicines[1].strength.value == "20mg"  # native value is preserved, never replaced by Gemini's


def test_decimal_point_difference_is_critical():
    rec = fuse_field("strength", "medicine:0", "strength", FieldResult(value="0.5mg", confidence=0.97), "5mg", True)
    assert rec.status == "conflicting" and "critical_strength_mismatch" in rec.flags and rec.final_result is None


def test_lookalike_names_conflict_and_are_not_merged():
    rec = fuse_field("name", "medicine:0", "medicine_name", FieldResult(value="Losectil", confidence=0.95), "Losectin", True)
    assert rec.status == "conflicting" and "lookalike_name" in rec.flags and rec.final_result is None


def test_ai_only_medicines_are_added_but_always_need_review():
    r = run(FakeGemini({**AGREE, "medicines": AGREE["medicines"] + [med("Zyrex", "10mg", None, None, None, "uncertain", ["Zyrtec"])]}))
    assert len(r.medicines) == 4 and r.requires_review
    m = r.medicines[-1]
    assert m.source == "ai" and m.needs_review and m.name.value == "Zyrex" and m.strength.value == "10mg"
    assert "ai_reading" in m.name.flags and m.name.confidence < 0.8 and m.dose_pattern.value is None  # nothing invented
    assert r.hybrid.gemini_only_medicines == []


def test_illegible_ai_medicine_is_never_added():
    r = run(FakeGemini({**AGREE, "medicines": AGREE["medicines"] + [med(None, None, "1+0+1", None, None, "illegible")]}))
    assert len(r.medicines) == 3 and r.hybrid.gemini_only_medicines[0]["legibility"] == "illegible"


def test_ai_fills_empty_fields_but_never_overwrites_native_values():
    reading = {**AGREE, "patient_name": "Someone Else", "facility": "City Clinic", "tests": ["CBC-AI"], "medicines": [dict(med("Napa", "650mg"), timing="before_meal")]}
    fields, meds, tests, _ = parse([Line(t, 0.96) for t in TEXT])
    before = (fields["patient_name"].value, meds[0].strength.value, meds[0].timing.value)
    fields["facility"] = FieldResult(value=None, confidence=0, flags=["missing"])
    apply_reading(fuse(fields, meds, reading), reading, fields, meds, tests)
    assert fields["facility"].value == "City Clinic" and fields["facility"].flags == ["ai_reading"]
    assert (fields["patient_name"].value, meds[0].strength.value, meds[0].timing.value) == before == ("Karim Uddin", "500mg", "after_meal")
    assert any(t.value == "CBC-AI" for t in tests)


def test_ai_reads_a_page_the_text_ocr_cannot():
    r = run(FakeGemini({"medicines": [med("Napa")]}), texts=[])
    assert [m.name.value for m in r.medicines] == ["Napa"] and r.medicines[0].source == "ai"
    with pytest.raises(NoTextFound):
        run(FakeGemini({"medicines": []}), texts=[])
    g = FakeGemini({"medicines": [med("Napa")]})
    with pytest.raises(NoTextFound):
        run(g, consent=False, texts=[])
    assert g.calls == 0


def test_short_brand_is_not_partially_matched_to_a_generic():
    suggestion, flags = identify("Tofen")
    assert suggestion is None and flags == ["unrecognized_medicine"]


def test_native_missing_gemini_value_is_candidate():
    rec = fuse_field("patient_name", "header", "text", FieldResult(value=None, confidence=0, flags=["missing"]), "Some Name", True)
    assert rec.status == "candidate" and rec.final_result is None and rec.review_required


def test_illegible_in_both_is_unreadable():
    rec = fuse_field("name", "medicine:0", "medicine_name", None, None, True, legibility="illegible")
    assert rec.status == "unreadable" and rec.review_required


def test_gemini_uncertain_adds_doubt_to_native_value():
    rec = fuse_field("name", "medicine:0", "medicine_name", FieldResult(value="Napa", confidence=0.97), None, True, legibility="uncertain")
    assert rec.review_required and rec.final_result is None


def test_native_low_confidence_agreement_still_needs_review():
    rec = fuse_field("name", "medicine:0", "medicine_name", FieldResult(value="Napa", confidence=0.5, flags=["low_ocr_confidence"]), "Napa", True)
    assert rec.status == "agreed" and rec.review_required


def test_fuse_without_gemini_is_native_only():
    f, meds, _, _ = parse([Line(t, 0.96) for t in ["Rx", "Tab. Napa"]])
    v = fuse(f, meds, None)
    assert v["fusion_status"] == "native_only" and v["gemini_only_medicines"] == []


# ---- Gemini client: protocol, key handling, sanitising
def _client(handler, **kw):
    return GeminiClient(settings(**kw), http=httpx.Client(transport=httpx.MockTransport(handler)))


def _ok(payload):
    return httpx.Response(200, json={"candidates": [{"content": {"parts": [{"text": json.dumps(payload)}]}}], "usageMetadata": {"promptTokenCount": 11, "candidatesTokenCount": 7}})


IMG = [np.full((200, 200, 3), 255, np.uint8)]


def test_client_parses_cleans_and_reports_usage():
    seen = {}

    def h(req: httpx.Request):
        seen.update(key=req.headers["x-goog-api-key"], url=str(req.url), body=json.loads(req.content))
        return _ok({"doctor_name": "[illegible]", "medicines": [{"name": " Napa ", "legibility": "bogus", "alternatives": ["a", 3, "b", "c", "d"], "extra": 1}]})

    out = _client(h).read(IMG, {"uncertain_fields": ["medicine:0:name"], "native_text": "Tab Napa"})
    assert seen["key"] == "k" * 20 and "key=" not in seen["url"]  # key travels in a header, never in the URL
    cfg = seen["body"]["generationConfig"]
    assert cfg["temperature"] == 0 and "responseSchema" in cfg
    assert out.data["doctor_name"] is None  # "[illegible]" -> null, never text
    m = out.data["medicines"][0]
    assert m["name"] == "Napa" and m["legibility"] == "uncertain" and m["alternatives"] == ["a", "b", "c"] and "extra" not in m
    assert (out.prompt_tokens, out.output_tokens) == (11, 7) and out.request_id


def test_client_retries_rate_limit_then_gives_up(monkeypatch):
    import app.gemini as G

    monkeypatch.setattr(G.time, "sleep", lambda s: None)
    n = {"c": 0}

    def flaky(req):
        n["c"] += 1
        return httpx.Response(429) if n["c"] == 1 else _ok({"medicines": []})

    assert _client(flaky, gemini_max_retries=1).read(IMG, {}).attempts == 2
    with pytest.raises(GeminiError) as e:
        _client(lambda r: httpx.Response(429), gemini_max_retries=1).read(IMG, {})
    assert e.value.kind == "rate_limited"
    with pytest.raises(GeminiError) as e2:
        _client(lambda r: httpx.Response(200, text="not json"), gemini_max_retries=3).read(IMG, {})
    assert e2.value.kind == "invalid_response"  # not retried blindly


def test_endpoint_validates_mode_and_requires_consent_for_gemini():
    from fastapi.testclient import TestClient

    from app import main as m
    from tests.test_api_and_ocr import AUTH

    old = m.backends
    m.backends = [FakeBackend(TEXT)]
    try:
        c = TestClient(m.app)
        f = {"file": ("a.png", png_bytes(), "image/png")}
        assert c.post("/v1/analyze", headers=AUTH, files=f, data={"mode": "bogus"}).status_code == 422
        r = c.post("/v1/analyze", headers=AUTH, files=f, data={"mode": "full", "gemini_consent": "false"})
        assert r.status_code == 200 and r.json()["hybrid"]["skipped_reason"] == "no_consent"
        assert c.get("/health").json()["gemini"].keys() == {"enabled", "configured", "model"}
    finally:
        m.backends = old


# ---- Claude client: request shape, refusal handling, provider choice (the SDK is faked: no network, no key)
def _claude(response=None, error=None):
    seen = {}

    def create(**kw):
        seen.update(kw)
        if error:
            raise error
        return response

    sdk = SimpleNamespace(beta=SimpleNamespace(messages=SimpleNamespace(create=create)))
    return ClaudeClient(Settings(anthropic_api_key="k" * 20), sdk=sdk), seen


def _reply(payload, stop="end_turn"):
    return SimpleNamespace(stop_reason=stop, model="claude-opus-5-5", usage=SimpleNamespace(input_tokens=11, output_tokens=7),
                           content=[SimpleNamespace(type="thinking"), SimpleNamespace(type="text", text=json.dumps(payload))])


def test_claude_client_sends_image_and_schema_and_cleans_answer():
    client, seen = _claude(_reply({"doctor_name": "", "tests": ["CBC"], "medicines": [{"name": " Napa ", "timing": "sometimes", "strength": "", "legibility": "clear"}]}))
    out = client.read(IMG, {"native_text": "Tab Napa"})
    assert seen["messages"][0]["content"][0]["source"]["media_type"] == "image/jpeg"
    assert seen["output_config"]["format"]["schema"] is RESPONSE_SCHEMA and seen["model"] == "claude-opus-5-5"
    m = out.data["medicines"][0]
    assert out.data["doctor_name"] is None and m["name"] == "Napa" and m["strength"] is None and m["timing"] is None
    assert out.data["tests"] == ["CBC"] and (out.prompt_tokens, out.output_tokens) == (11, 7)


@pytest.mark.parametrize("response,kind", [(_reply({}, "refusal"), "refusal"), (_reply({}, "max_tokens"), "max_tokens")])
def test_claude_client_reports_unusable_answers(response, kind):
    with pytest.raises(ReaderError) as e:
        _claude(response)[0].read(IMG, {})
    assert e.value.kind == kind


def test_reader_answers_are_normalised_for_the_review_form():
    d = clean({"prescription_date": "12/10/22", "medicines": [{"name": "Pan D", "dose_pattern": "1-0-0", "duration_days": "5 days", "legibility": "clear"},
                                                              {"name": "X", "dose_pattern": "daily", "duration_days": "a week", "legibility": "clear"}]})
    a, b = d["medicines"]
    assert d["prescription_date"] is None and (a["dose_pattern"], a["duration_days"]) == ("1+0+0", "5")
    assert b["dose_pattern"] is None and b["duration_days"] is None


def test_ai_first_reads_alone_and_skips_local_ocr():
    class Never(FakeBackend):
        def read(self, image):
            raise AssertionError("local OCR must not run")

    reading = {"doctor_name": "Dr. X", "tests": ["CBC"], "medicines": [med("Napa", alts=["Nopa"]), med(None, None, "1+0+1", None, None, "illegible")]}
    r = analyze(sharp_png(), settings(ai_primary=True), [Never(TEXT)], "full", True, FakeGemini(reading))
    assert r.ocr.backends == [] and r.hybrid.gemini_used and r.requires_review and r.fields["doctor_name"].value == "Dr. X"
    a, b = r.medicines
    assert (a.name.value, a.alternatives, a.needs_review) == ("Napa", ["Nopa"], True)
    assert b.name.value is None and b.dose_pattern.value == "1+0+1"  # unreadable medicine keeps a row


def test_ai_first_falls_back_to_local_ocr_and_never_runs_without_consent():
    g = FakeGemini(error=ReaderError("upstream_error", True))
    r = run(g, ai_primary=True)
    assert g.calls == 1 and len(r.medicines) == 3 and r.hybrid.skipped_reason == "error:upstream_error" and "gemini_unavailable" in r.warnings
    g2 = FakeGemini({"medicines": [med("Napa")]})
    assert run(g2, consent=False, ai_primary=True).hybrid.skipped_reason == "no_consent" and g2.calls == 0


def test_busy_gemini_model_falls_back_to_the_second_model(monkeypatch):
    import app.gemini as G

    monkeypatch.setattr(G.time, "sleep", lambda s: None)
    seen = []

    def h(req):
        seen.append(str(req.url))
        return httpx.Response(503) if "main-model" in str(req.url) else _ok({"medicines": []})

    out = _client(h, gemini_model="main-model", gemini_fallback_model="spare-model", gemini_max_retries=0).read(IMG, {})
    assert out.model == "spare-model" and len(seen) == 2


def test_provider_choice():
    assert provider_for(Settings(anthropic_api_key="a", second_reader="auto")) == "claude"
    assert provider_for(Settings(anthropic_api_key=None, second_reader="auto")) == "gemini"
    assert provider_for(Settings(anthropic_api_key="a", second_reader="gemini")) == "gemini"


def test_dose_text_is_never_silently_dropped():
    from app.reader import clean

    a, b = clean({"medicines": [{"name": "Napa", "dose_pattern": "1+1+1 (A/M)"}, {"name": "Napa", "dose_pattern": "two puffs at night"}]})["medicines"]
    assert a["dose_pattern"] == "1+1+1"
    assert b["dose_pattern"] is None and b["instructions"] == "Dose as written: two puffs at night"
