"""Handwriting integration. The ML models are replaced by fakes here; real model quality is measured by training/ + docs/HYBRID_OCR.md."""
import numpy as np

from app import pipeline
from app.config import Settings
from app.handwriting import H, W, NamePrediction, prep_crop
from app.name_detector import decode
from app.pipeline import analyze
from tests.test_api_and_ocr import FakeBackend, png_bytes


class FakeDet:
    meta = {"version": "t", "sha256": "0" * 64}

    def __init__(self, boxes):
        self.boxes = boxes

    def available(self):
        return True

    def detect(self, page):
        return [{"box": b, "score": 0.9} for b in self.boxes]


class FakeRec:
    def __init__(self, preds):
        self.preds = preds

    def available(self):
        return True

    def info(self):
        return {"version": "t", "classes": 3, "sha256": "x", "test_acc_top1": 0.0}

    def predict(self, crops):
        return self.preds[: len(crops)]


def P(status, name=None, prob=0.9):
    c = [{"name": name or "Napa", "generic": "Paracetamol", "probability": prob}]
    return NamePrediction(status, name if status == "accepted" else None, "Paracetamol" if name and status == "accepted" else None, prob, c)


BOXES = [[0.1, 0.1, 0.5, 0.15], [0.1, 0.3, 0.5, 0.35], [0.1, 0.5, 0.5, 0.55]]


def run(monkeypatch, preds, texts=("Rx",)):
    monkeypatch.setattr(pipeline, "_DET", FakeDet(BOXES))
    monkeypatch.setattr(pipeline, "_REC", FakeRec(preds))
    return analyze(png_bytes(), Settings(), [FakeBackend(list(texts))])


def test_prep_crop_shape_polarity_and_blank_input():
    img = np.full((60, 200, 3), 235, np.uint8)
    img[20:40, 30:170] = 30
    x = prep_crop(img)
    assert x.shape == (H, W) and x.dtype == np.float32 and 0 <= x.min() and x.max() <= 1
    assert x[H // 2, W // 2] > 0.8 and x[0, 0] == 0  # ink high, background low
    blank = prep_crop(np.full((40, 100, 3), 200, np.uint8))
    assert blank.shape == (H, W) and np.isfinite(blank).all()


def test_decode_finds_peaks_with_boxes_and_suppresses_duplicates():
    out = np.full((3, 20, 20), -9.0, np.float32)
    out[0, 5, 5] = 4.0; out[1, 5, 5] = 0.4; out[2, 5, 5] = 0.1
    out[0, 5, 6] = 3.0; out[1, 5, 6] = 0.4; out[2, 5, 6] = 0.1  # neighbour of the same word
    out[0, 15, 12] = 3.5; out[1, 15, 12] = 0.3; out[2, 15, 12] = 0.08
    d = decode(out, 0.3)
    assert len(d) == 2 and all(0 <= v <= 1 for x in d for v in x["box"])


def test_accepted_names_become_review_only_medicines_with_everything_else_missing(monkeypatch):
    r = run(monkeypatch, [P("accepted", "Napa", 0.93), P("uncertain", prob=0.5), P("unknown", prob=0.1)])
    assert r.handwriting.used and len(r.handwriting.regions) == 3
    assert len(r.medicines) == 1  # only the accepted one; uncertain/unknown are NOT turned into medicines
    m = r.medicines[0]
    assert m.source == "handwriting_model" and m.name.value == "Napa" and m.needs_review and m.region == BOXES[0]
    assert "closed_vocabulary" in m.name.flags
    for f in (m.strength, m.dose_pattern, m.frequency, m.duration, m.dose, m.route):
        assert f.value is None and "missing" in f.flags  # nothing invented around the name
    assert [x.status for x in r.handwriting.regions] == ["accepted", "uncertain", "unknown"]
    assert all(x.name is None for x in r.handwriting.regions[1:])


def test_handwriting_name_is_linked_not_duplicated_when_text_ocr_found_it(monkeypatch):
    r = run(monkeypatch, [P("accepted", "Napa", 0.9), P("unknown", prob=0.1), P("unknown", prob=0.1)], texts=("Rx", "Tab. Napa 500mg 1+0+1 x 7 days"))
    assert len(r.medicines) == 1 and r.medicines[0].source == "ocr"
    assert r.handwriting.regions[0].matched_medicine == 0


def test_page_with_only_handwriting_does_not_fail(monkeypatch):
    r = run(monkeypatch, [P("accepted", "Napa", 0.9), P("unknown", prob=0.1), P("unknown", prob=0.1)], texts=())
    assert "handwriting_only" in r.warnings and len(r.medicines) == 1


def test_models_missing_or_disabled_changes_nothing(monkeypatch):
    class Gone(FakeDet):
        def available(self):
            return False

    monkeypatch.setattr(pipeline, "_DET", Gone([]))
    r = analyze(png_bytes(), Settings(), [FakeBackend(["Rx", "Tab. Napa 500mg 1+0+1"])])
    assert not r.handwriting.used and r.handwriting.regions == []
    monkeypatch.setattr(pipeline, "_DET", FakeDet(BOXES))
    monkeypatch.setattr(pipeline, "_REC", FakeRec([P("accepted", "Napa")] * 3))
    r2 = analyze(png_bytes(), Settings(handwriting_enabled=False), [FakeBackend(["Rx", "Tab. Napa 500mg 1+0+1"])])
    assert not r2.handwriting.used


def test_model_crash_never_breaks_the_scan(monkeypatch):
    class Boom(FakeRec):
        def predict(self, crops):
            raise RuntimeError("onnx exploded")

    monkeypatch.setattr(pipeline, "_DET", FakeDet(BOXES))
    monkeypatch.setattr(pipeline, "_REC", Boom([]))
    r = analyze(png_bytes(), Settings(), [FakeBackend(["Rx", "Tab. Napa 500mg 1+0+1"])])
    assert len(r.medicines) == 1 and not r.handwriting.used
