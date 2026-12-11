"""The SHIPPED model files: they load, produce well-formed output, and their model cards carry honest metrics."""
import json

import cv2
import numpy as np
import pytest

from app.handwriting import MODEL_DIR as REC_DIR, NameRecognizer
from app.name_detector import MODEL_DIR as DET_DIR, NameDetector

rec, det = NameRecognizer(), NameDetector()
pytestmark = pytest.mark.skipif(not (rec.available() and det.available()), reason="model files not present")


def word(text="Napa"):
    img = np.full((60, 200, 3), 235, np.uint8)
    cv2.putText(img, text, (10, 42), cv2.FONT_HERSHEY_SCRIPT_SIMPLEX, 1.4, (40, 40, 40), 2, cv2.LINE_AA)
    return img


def test_recognizer_output_is_well_formed_and_never_names_unless_accepted():
    preds = rec.predict([word("Napa"), np.full((40, 120, 3), 230, np.uint8), word("zzqx")])
    assert len(preds) == 3
    for p in preds:
        assert p.status in {"accepted", "uncertain", "unknown"} and 0 <= p.probability <= 1 and len(p.candidates) <= 3
        assert (p.name is not None) == (p.status == "accepted")
    assert preds[1].status == "unknown"  # a blank crop is never a medicine


def test_detector_returns_normalised_boxes_and_nothing_on_a_blank_page():
    assert det.detect(np.full((900, 700, 3), 255, np.uint8)) == []
    page = np.full((900, 700, 3), 250, np.uint8)
    for y in range(100, 800, 90):
        page[y:y + 30, 200:520] = word("Napa 500")[10:40, 10:130].mean()  # grey slab: must not crash, boxes (if any) stay in [0,1]
    for d in det.detect(page):
        assert all(0 <= v <= 1 for v in d["box"]) and 0 < d["score"] <= 1


def test_model_cards_are_present_with_integrity_hash_and_honest_notes():
    import hashlib

    for d in (REC_DIR, DET_DIR):
        meta = json.loads((d / "meta.json").read_text(encoding="utf-8"))
        assert meta["sha256"] == hashlib.sha256((d / "model.onnx").read_bytes()).hexdigest()  # weights are what was evaluated
        assert "metrics" in meta and meta["trained_on"]
    m = json.loads((REC_DIR / "meta.json").read_text(encoding="utf-8"))
    assert m["has_unknown_class"] and 0 < m["accept_threshold"] < 1 and m["metrics"]["negatives_test_accepted_as_a_medicine"] <= 0.03
