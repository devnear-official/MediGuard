"""Locates handwritten MEDICINE-NAME regions on a prescription page (small local ONNX CenterNet-style model).

Output boxes are proposals: they tell the reviewer where a medicine name probably is and feed the name recogniser (handwriting.py).
They are never treated as proof that a medicine exists.
"""
from __future__ import annotations

import json
import logging
from pathlib import Path

import cv2
import numpy as np

log = logging.getLogger("engine.name_detector")
S, STRIDE = 512, 4
MODEL_DIR = Path(__file__).parent / "models" / "name_detector" / "v1"


def _nms(dets: list[dict], thr: float = 0.4) -> list[dict]:
    keep: list[dict] = []
    for d in sorted(dets, key=lambda d: -d["score"]):
        a = d["box"]
        ok = True
        for k in keep:
            b = k["box"]
            ix = max(0, min(a[2], b[2]) - max(a[0], b[0])); iy = max(0, min(a[3], b[3]) - max(a[1], b[1]))
            i = ix * iy
            if i / max((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - i, 1e-9) > thr:
                ok = False
                break
        if ok:
            keep.append(d)
    return keep


def decode(out: np.ndarray, thr: float, topk: int = 40) -> list[dict]:
    """out: (3, g, g) = heatmap logit, w, h  ->  [{box: [x1,y1,x2,y2] normalised, score}]"""
    g = out.shape[1]
    hm = 1 / (1 + np.exp(-out[0]))
    peak = (cv2.dilate(hm, np.ones((3, 3), np.uint8)) == hm) & (hm >= thr)
    ys, xs = np.where(peak)
    dets = []
    for y, x in zip(ys, xs):
        w, h = float(out[1, y, x]), float(out[2, y, x])
        if w < 0.02 or h < 0.01:
            continue
        cx, cy = (x + 0.5) / g, (y + 0.5) / g
        dets.append({"box": [max(cx - w / 2, 0), max(cy - h / 2, 0), min(cx + w / 2, 1), min(cy + h / 2, 1)], "score": float(hm[y, x])})
    return _nms(sorted(dets, key=lambda d: -d["score"])[:topk])


class NameDetector:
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

    def detect(self, page_bgr: np.ndarray, thr: float | None = None) -> list[dict]:
        self._load()
        x = cv2.resize(page_bgr, (S, S), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
        out = self._sess.run(None, {"x": x.transpose(2, 0, 1)[None]})[0][0]
        return decode(out, self.meta["score_threshold"] if thr is None else thr)
