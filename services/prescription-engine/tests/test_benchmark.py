"""The benchmark harness itself must be trustworthy: metrics are computed on controlled fake readings with known answers."""
import json

import pytest

from benchmark import run as bm
from app.config import Settings
from app.pipeline import analyze as real_analyze
from tests.test_api_and_ocr import FakeBackend, png_bytes
from tests.test_parser import TEXT


def test_cer_wer_known_values():
    assert bm.cer_wer("abcd", "abcd") == (0.0, 0.0)
    cer, wer = bm.cer_wer("take one tablet", "take on tablet")
    assert cer == pytest.approx(1 / 15) and wer == pytest.approx(1 / 3)
    assert bm.cer_wer("abc", "")[0] == 1.0


def _dataset(tmp_path, truth_strength):
    (tmp_path / "a.png").write_bytes(png_bytes())
    (tmp_path / "a.json").write_text(json.dumps({
        "category": {"writing": "printed", "language": "en"}, "text": "\n".join(TEXT),
        "fields": {"doctor_name": "Dr. Rahman Khan"},
        "medicines": [{"name": "Napa", "strength": truth_strength, "dose_pattern": "1+0+1"}],
    }), encoding="utf-8")
    return [tmp_path / "a.png"]


def test_metrics_and_false_confident_accounting(tmp_path, monkeypatch):
    monkeypatch.setattr(bm, "analyze", lambda data, s, mode="native", gemini_consent=False: real_analyze(data, s, [FakeBackend(TEXT)], mode, gemini_consent))
    ok = bm.evaluate(_dataset(tmp_path, "500mg"), Settings(), "native", False)
    assert ok["per_field"]["medicine.strength"]["accuracy"] == 1.0 and ok["cer"] == 0.0 and ok["wer"] == 0.0
    assert ok["per_category"]["writing=printed"]["fields.doctor_name"]["accuracy"] == 1.0
    # truth says 250mg but the engine confidently read 500mg with no flags: that is a FALSE-CONFIDENT error, the dangerous kind
    bad = bm.evaluate(_dataset(tmp_path, "250mg"), Settings(), "native", False)
    s = bad["per_field"]["medicine.strength"]
    assert s["accuracy"] == 0.0 and s["wrong"] == 1 and s["false_confident"] == 1 and s["false_confident_rate"] == 1.0
