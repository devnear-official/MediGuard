"""Train the handwritten medicine-name REGION detector (a small CenterNet-style network) and export it to ONNX.

    python -m training.train_detector "<dataset root>" --out app/models/name_detector/v1

Data: Dataset/images/*.jpeg|jpg + Dataset/labels/*.txt (YOLO: class cx cy w h, normalised) for ~195 prescription photos.
Pages are split BY PAGE (train 80 % / val 10 % / test 10 %) so no page is shared between splits. Threshold tuned on validation, test reported once.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import math
import random
import sys
import time
from pathlib import Path

import cv2
import numpy as np
import torch
import torch.nn as nn
import torch.nn.functional as F

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.name_detector import S, STRIDE, decode  # noqa: E402


def load_pages(root: Path):
    pages = []
    for img in sorted((root / "Dataset" / "images").iterdir()):
        lab = root / "Dataset" / "labels" / f"{img.stem}.txt"
        if not lab.exists():
            continue
        boxes = []
        for line in lab.read_text().splitlines():
            p = line.split()
            if len(p) >= 5:
                try:
                    cx, cy, w, h = map(float, p[1:5])
                except ValueError:
                    continue
                boxes.append([cx - w / 2, cy - h / 2, cx + w / 2, cy + h / 2])
        im = cv2.imdecode(np.fromfile(str(img), np.uint8), cv2.IMREAD_COLOR)
        if im is not None and boxes:
            pages.append((img.name, im, np.array(boxes, np.float32)))
    return pages


def blk(i, o, s=1):
    return nn.Sequential(nn.Conv2d(i, o, 3, s, 1, bias=False), nn.BatchNorm2d(o), nn.ReLU(inplace=True), nn.Conv2d(o, o, 3, 1, 1, bias=False), nn.BatchNorm2d(o), nn.ReLU(inplace=True))


class Det(nn.Module):
    """ImageNet-pretrained ResNet-18 (through layer3, stride 16) + a small FPN-style decoder to stride 4. Input: RGB in [0,1] (normalised inside)."""

    def __init__(self, pretrained: bool = True) -> None:
        super().__init__()
        import torchvision

        r = torchvision.models.resnet18(weights=torchvision.models.ResNet18_Weights.IMAGENET1K_V1 if pretrained else None)
        self.stem = nn.Sequential(r.conv1, r.bn1, r.relu, r.maxpool)   # /4
        self.l1, self.l2, self.l3 = r.layer1, r.layer2, r.layer3         # /4 64ch, /8 128ch, /16 256ch
        self.register_buffer("mean", torch.tensor([0.485, 0.456, 0.406]).view(1, 3, 1, 1))
        self.register_buffer("std", torch.tensor([0.229, 0.224, 0.225]).view(1, 3, 1, 1))
        self.d3, self.d2 = blk(256 + 128, 128), blk(128 + 64, 96)
        self.head = nn.Sequential(nn.Conv2d(96, 64, 3, 1, 1), nn.ReLU(inplace=True), nn.Conv2d(64, 3, 1))  # heatmap logit, w, h

    def forward(self, x):
        x = (x - self.mean) / self.std
        c1 = self.l1(self.stem(x)); c2 = self.l2(c1); c3 = self.l3(c2)
        up = lambda a, b: torch.cat([F.interpolate(a, size=b.shape[2:], mode="bilinear", align_corners=False), b], 1)  # noqa: E731
        y = self.d3(up(c3, c2)); y = self.d2(up(y, c1))
        o = self.head(y)
        return torch.cat([o[:, :1], torch.sigmoid(o[:, 1:])], 1)


def augment(im: np.ndarray, boxes: np.ndarray, rng: random.Random):
    h, w = im.shape[:2]
    s = rng.uniform(0.7, 1.0)
    cw, ch = int(w * s * rng.uniform(0.9, 1.0)), int(h * s * rng.uniform(0.9, 1.0))
    x0, y0 = rng.randint(0, w - cw), rng.randint(0, h - ch)
    im = im[y0:y0 + ch, x0:x0 + cw]
    b = boxes * np.array([w, h, w, h], np.float32) - np.array([x0, y0, x0, y0], np.float32)
    c = np.clip(b, 0, [cw, ch, cw, ch])
    area_keep = ((c[:, 2] - c[:, 0]) * (c[:, 3] - c[:, 1])) / np.maximum((b[:, 2] - b[:, 0]) * (b[:, 3] - b[:, 1]), 1e-6)
    keep = area_keep > 0.6
    b = c[keep] / np.array([cw, ch, cw, ch], np.float32)
    im = cv2.resize(im, (S, S), interpolation=cv2.INTER_AREA).astype(np.float32) / 255
    if rng.random() < 0.8:
        im = np.clip(im * rng.uniform(0.7, 1.3) + rng.uniform(-0.12, 0.12), 0, 1)
    if rng.random() < 0.3:
        im = cv2.GaussianBlur(im, (0, 0), rng.uniform(0.5, 1.5))
    return im, b


def plain(im: np.ndarray, boxes: np.ndarray):
    return cv2.resize(im, (S, S), interpolation=cv2.INTER_AREA).astype(np.float32) / 255, boxes


def targets(boxes: np.ndarray):
    g = S // STRIDE
    hm, wh = np.zeros((g, g), np.float32), np.zeros((2, g, g), np.float32)
    msk = np.zeros((g, g), np.float32)
    yy, xx = np.mgrid[0:g, 0:g]
    for x1, y1, x2, y2 in boxes:
        cx, cy, bw, bh = (x1 + x2) / 2 * g, (y1 + y2) / 2 * g, (x2 - x1) * g, (y2 - y1) * g
        ix, iy = min(int(cx), g - 1), min(int(cy), g - 1)
        sx, sy = max(bw / 6, 0.8), max(bh / 6, 0.8)
        hm = np.maximum(hm, np.exp(-((xx - ix) ** 2 / (2 * sx ** 2) + (yy - iy) ** 2 / (2 * sy ** 2))))
        hm[iy, ix] = 1
        wh[:, iy, ix] = [x2 - x1, y2 - y1]
        msk[iy, ix] = 1
    return hm, wh, msk


def focal(logit, hm):
    p = torch.sigmoid(logit).clamp(1e-4, 1 - 1e-4)
    pos = hm.eq(1).float()
    neg = (1 - hm) ** 4
    l = -(((1 - p) ** 2 * torch.log(p) * pos).sum() + (p ** 2 * torch.log(1 - p) * neg * (1 - pos)).sum())
    return l / pos.sum().clamp(min=1)


def iou(a, b):
    ix = max(0, min(a[2], b[2]) - max(a[0], b[0])); iy = max(0, min(a[3], b[3]) - max(a[1], b[1]))
    i = ix * iy
    return i / max((a[2] - a[0]) * (a[3] - a[1]) + (b[2] - b[0]) * (b[3] - b[1]) - i, 1e-9)


def predict(model, pages, thr):
    model.eval()
    out = []
    with torch.no_grad():
        for _, im, _ in pages:
            x = torch.from_numpy(plain(im, np.zeros((0, 4), np.float32))[0]).permute(2, 0, 1)[None]
            out.append(decode(model(x)[0].numpy(), thr))
    return out


def score(preds, pages, thr_iou=0.5):
    tp = fp = fn = 0
    for pr, (_, _, gt) in zip(preds, pages):
        used = set()
        for p in sorted(pr, key=lambda d: -d["score"]):
            best = max(((iou(p["box"], g), j) for j, g in enumerate(gt) if j not in used), default=(0, -1))
            if best[0] >= thr_iou:
                tp += 1; used.add(best[1])
            else:
                fp += 1
        fn += len(gt) - len(used)
    pr_, rc = tp / max(tp + fp, 1), tp / max(tp + fn, 1)
    return {"precision": round(pr_, 4), "recall": round(rc, 4), "f1": round(2 * pr_ * rc / max(pr_ + rc, 1e-9), 4), "tp": tp, "fp": fp, "fn": fn}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("root"); ap.add_argument("--out", required=True)
    ap.add_argument("--epochs", type=int, default=60); ap.add_argument("--seed", type=int, default=7)
    a = ap.parse_args()
    rng = random.Random(a.seed); torch.manual_seed(a.seed)
    pages = load_pages(Path(a.root))
    order = list(range(len(pages))); rng.shuffle(order)
    n = len(pages); nv = nt = max(int(n * 0.1), 1)
    test = [pages[i] for i in order[:nt]]; val = [pages[i] for i in order[nt:nt + nv]]; train = [pages[i] for i in order[nt + nv:]]
    print(f"pages train {len(train)} val {len(val)} test {len(test)}; boxes train {sum(len(p[2]) for p in train)}", flush=True)
    model = Det()
    bs, spe = 4, math.ceil(len(train) / 4)
    opt = torch.optim.AdamW(model.parameters(), lr=5e-4, weight_decay=1e-2)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, max_lr=1e-3, total_steps=a.epochs * spe, pct_start=0.15)
    t0, best, best_state = time.time(), -1, None
    for ep in range(a.epochs):
        model.train(); rng.shuffle(train)
        for i in range(0, len(train), bs):
            xs, hms, whs, msks = [], [], [], []
            for _, im, bx in train[i:i + bs]:
                x, b = augment(im, bx, rng); hm, wh, mk = targets(b)
                xs.append(x.transpose(2, 0, 1)); hms.append(hm); whs.append(wh); msks.append(mk)
            x = torch.from_numpy(np.stack(xs)); hm = torch.from_numpy(np.stack(hms))[:, None]; wh = torch.from_numpy(np.stack(whs)); mk = torch.from_numpy(np.stack(msks))[:, None]
            o = model(x)
            loss = focal(o[:, :1], hm) + 5 * ((o[:, 1:] - wh).abs() * mk).sum() / mk.sum().clamp(min=1)
            opt.zero_grad(); loss.backward(); opt.step(); sched.step()
        if ep % 5 == 4 or ep == a.epochs - 1:
            m = score(predict(model, val, 0.25), val)
            print(f"epoch {ep + 1:3d} loss {loss.item():.3f} val {m} ({time.time() - t0:.0f}s)", flush=True)
            if m["f1"] >= best:
                best, best_state = m["f1"], {k: v.clone() for k, v in model.state_dict().items()}
    model.load_state_dict(best_state)
    thr, vb = 0.3, -1
    for t in np.linspace(0.1, 0.7, 13):
        m = score(predict(model, val, float(t)), val)
        if m["f1"] > vb:
            vb, thr = m["f1"], float(t)
    metrics = {"score_threshold": round(thr, 3), "val": score(predict(model, val, thr), val), "test": score(predict(model, test, thr), test),
               "pages": {"train": len(train), "val": len(val), "test": len(test)}, "iou": 0.5}
    print(json.dumps(metrics, indent=1))
    out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
    model.eval()
    torch.onnx.export(model, torch.zeros(1, 3, S, S), str(out / "model.onnx"), input_names=["x"], output_names=["y"], opset_version=17, dynamo=False)
    (out / "meta.json").write_text(json.dumps({"version": "1", "input": S, "stride": STRIDE, "score_threshold": thr, "metrics": metrics, "sha256": hashlib.sha256((out / "model.onnx").read_bytes()).hexdigest(),
                                               "trained_on": "Doctor's Handwritten Prescription BD dataset, page-level split, seed %d" % a.seed}, indent=1), encoding="utf-8")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
