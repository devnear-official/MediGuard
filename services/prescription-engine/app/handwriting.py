"""Handwritten medicine-name recogniser (closed vocabulary, local ONNX model, no network).

It answers one question about a cropped word image: "which of the medicine names I was trained on is this, if any?"
It is NOT general handwriting OCR. Anything outside its vocabulary must come back `unknown`, never as a confident wrong name:
  accepted  : calibrated probability >= the threshold chosen on validation data (still shown to the user as a suggestion)
  uncertain : plausible but below the threshold -> candidates only
  unknown   : no vocabulary name is a good match
Training/evaluation: training/train_word_classifier.py. Model card: app/models/handwriting_names/v1/meta.json.
"""
from __future__ import annotations

import json
import logging
from dataclasses import dataclass, field
from pathlib import Path

import cv2
import numpy as np

log = logging.getLogger("engine.handwriting")
H, W = 48, 160  # model input; shared by training and inference
UNKNOWN_BELOW = 0.35
# The validation-tuned threshold in meta.json (~0.4) comes from crops drawn from the same augmented pool as the training data and is far too
# optimistic for real prescription pages: on the 1086 real page crops, 22 of the 31 names it accepted had probability < 0.65 and the page
# visited in manual testing got a confident WRONG name at 0.4-0.6. Pages therefore need much stronger evidence.
PAGE_ACCEPT = 0.85
MODEL_DIR = Path(__file__).parent / "models" / "handwriting_names" / "v1"


def prep_crop(img: np.ndarray) -> np.ndarray:
    """BGR/gray crop -> float32 (H, W) in [0,1], ink = 1, background = 0. Tight crop around the ink, aspect preserved."""
    g = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY) if img.ndim == 3 else img
    g = g.astype(np.float32)
    bg, fg = np.percentile(g, 92), np.percentile(g, 2)
    ink = np.clip((bg - g) / max(bg - fg, 25.0), 0, 1)
    ys, xs = np.where(ink > 0.35)
    if len(xs) > 20:
        pad = 3
        ink = ink[max(ys.min() - pad, 0): ys.max() + pad + 1, max(xs.min() - pad, 0): xs.max() + pad + 1]
    h, w = ink.shape
    s = min((H - 4) / h, (W - 4) / w)
    nh, nw = max(int(round(h * s)), 1), max(int(round(w * s)), 1)
    r = cv2.resize(ink, (nw, nh), interpolation=cv2.INTER_AREA if s < 1 else cv2.INTER_CUBIC)
    out = np.zeros((H, W), np.float32)
    y0, x0 = (H - nh) // 2, (W - nw) // 2
    out[y0:y0 + nh, x0:x0 + nw] = np.clip(r, 0, 1)  # bicubic upscaling can overshoot
    return out


@dataclass
class NamePrediction:
    status: str                      # accepted | uncertain | unknown
    name: str | None                 # only set when accepted
    generic: str | None
    probability: float               # calibrated top-1 probability (temperature scaling on validation data; a model estimate, not a guarantee)
    candidates: list[dict] = field(default_factory=list)  # top-3: {name, generic, probability}


class NameRecognizer:
    def __init__(self, model_dir: Path = MODEL_DIR) -> None:
        self.dir, self._sess, self.meta = model_dir, None, None

    def available(self) -> bool:
        return (self.dir / "model.onnx").exists() and (self.dir / "meta.json").exists()

    def _load(self) -> None:
        if self._sess is None:
            import onnxruntime as ort

            self.meta = json.loads((self.dir / "meta.json").read_text(encoding="utf-8"))
            so = ort.SessionOptions()
            so.log_severity_level = 3
            self._sess = ort.InferenceSession(str(self.dir / "model.onnx"), so, providers=["CPUExecutionProvider"])

    def info(self) -> dict | None:
        if not self.available():
            return None
        self._load()
        m = self.meta["metrics"]
        return {"version": self.meta["version"], "classes": len(self.meta["labels"]), "sha256": self.meta["sha256"][:12], "test_acc_top1": m["test_acc_top1"]}

    def predict(self, crops: list[np.ndarray]) -> list[NamePrediction]:
        if not crops:
            return []
        self._load()
        m = self.meta
        x = np.stack([prep_crop(c) for c in crops])[:, None].astype(np.float32)
        z = self._sess.run(None, {"x": x})[0] / m["temperature"]
        z = z - z.max(1, keepdims=True)
        p = np.exp(z) / np.exp(z).sum(1, keepdims=True)
        out = []
        unk = len(m["labels"]) if m.get("has_unknown_class") else None
        for row in p:
            if unk is not None and int(row.argmax()) == unk:
                known = row[:unk]
                top = np.argsort(-known)[:3]
                out.append(NamePrediction("unknown", None, None, round(float(known[top[0]]), 4), [{"name": m["labels"][i], "generic": m["generic"][m["labels"][i]], "probability": round(float(known[i]), 4)} for i in top]))
                continue
            row = row[:unk] if unk is not None else row
            top = np.argsort(-row)[:3]
            cands = [{"name": m["labels"][i], "generic": m["generic"][m["labels"][i]], "probability": round(float(row[i]), 4)} for i in top]
            pr = float(row[top[0]])
            if pr >= max(m["accept_threshold"], PAGE_ACCEPT):
                out.append(NamePrediction("accepted", cands[0]["name"], cands[0]["generic"], round(pr, 4), cands))
            elif pr >= UNKNOWN_BELOW:
                out.append(NamePrediction("uncertain", None, None, round(pr, 4), cands))
            else:
                out.append(NamePrediction("unknown", None, None, round(pr, 4), cands))
        return out
