"""Train the closed-vocabulary handwritten MEDICINE-NAME recogniser and export it to ONNX.

    python -m training.train_word_classifier "<dataset root>" --out app/models/handwriting_names/v1 [--holdout-classes 8]

Dataset layout (Doctor's Handwritten Prescription BD): Training|Validation|Testing / <split>_labels.csv + <split>_words/*.png.
Protocol: fit on Training only, early-stop/tune/calibrate on Validation only, report on Testing ONCE at the end.
--holdout-classes N trains without N classes to measure how well UNKNOWN medicines are rejected (the final model uses all classes).
The model only knows the names it was trained on. Anything else must be rejected, not guessed: see app/handwriting.py.
"""
from __future__ import annotations

import argparse
import csv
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
from app.handwriting import H, W, prep_crop  # noqa: E402  (the SAME preprocessing is used for training and inference)
from training.train_detector import load_pages  # noqa: E402

SPLITS = {"train": ("Training", "training"), "val": ("Validation", "validation"), "test": ("Testing", "testing")}


def load_split(root: Path, key: str):
    d, f = SPLITS[key]
    rows = list(csv.DictReader(open(root / d / f"{f}_labels.csv", encoding="utf-8")))
    X = np.stack([prep_crop(cv2.imdecode(np.fromfile(str(root / d / f"{f}_words" / r["IMAGE"]), np.uint8), cv2.IMREAD_COLOR)) for r in rows])
    return X, [r["MEDICINE_NAME"] for r in rows], {r["MEDICINE_NAME"]: r["GENERIC_NAME"] for r in rows}


def mine_negatives(pages, per_page: int = 18, seed: int = 7):
    """Crops of NON-medicine-name writing from the prescription pages (Bangla lines, doses, 'Tab.', printed text, ...), away from every labelled box.
    These teach the model an explicit 'unknown' class so that detector false positives and unfamiliar writing are rejected."""
    rng = random.Random(seed)
    out = []
    for _, im, boxes in pages:
        h0, w0 = im.shape[:2]
        sc = 900 / max(h0, w0)
        small = cv2.resize(im, None, fx=sc, fy=sc, interpolation=cv2.INTER_AREA)
        g = cv2.cvtColor(small, cv2.COLOR_BGR2GRAY)
        ink = cv2.adaptiveThreshold(cv2.GaussianBlur(g, (3, 3), 0), 255, cv2.ADAPTIVE_THRESH_GAUSSIAN_C, cv2.THRESH_BINARY_INV, 35, 12)
        ink = cv2.dilate(ink, cv2.getStructuringElement(cv2.MORPH_RECT, (21, 3)))
        cnts, _ = cv2.findContours(ink, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        H_, W_ = g.shape
        gt = boxes * np.array([W_, H_, W_, H_], np.float32)
        cand = []
        for c in cnts:
            x, y, w, h = cv2.boundingRect(c)
            if w < 50 or not 14 <= h <= 90 or not 1.8 <= w / h <= 14:
                continue
            a = np.array([x, y, x + w, y + h], np.float32)
            ix = np.maximum(0, np.minimum(a[2], gt[:, 2]) - np.maximum(a[0], gt[:, 0])); iy = np.maximum(0, np.minimum(a[3], gt[:, 3]) - np.maximum(a[1], gt[:, 1]))
            if (ix * iy / (w * h)).max() > 0.05 and True:
                continue  # overlaps a labelled medicine name
            cand.append(small[y:y + h, x:x + w])
        rng.shuffle(cand)
        out += [prep_crop(c) for c in cand[:per_page]]
    return np.stack(out) if out else np.zeros((0, H, W), np.float32)


class Net(nn.Module):
    def __init__(self, n: int) -> None:
        super().__init__()

        def blk(i, o):
            return nn.Sequential(nn.Conv2d(i, o, 3, padding=1, bias=False), nn.BatchNorm2d(o), nn.ReLU(inplace=True), nn.Conv2d(o, o, 3, padding=1, bias=False), nn.BatchNorm2d(o), nn.ReLU(inplace=True))

        self.f = nn.Sequential(blk(1, 24), nn.MaxPool2d(2), blk(24, 48), nn.MaxPool2d(2), blk(48, 96), nn.MaxPool2d(2), blk(96, 160), nn.MaxPool2d(2))
        self.drop = nn.Dropout(0.3)
        self.fc = nn.Linear(160 * 2, n)  # mean+max pooled features

    def forward(self, x):
        z = self.f(x)
        z = torch.cat([z.mean((2, 3)), z.amax((2, 3))], 1)
        return self.fc(self.drop(z))


def augment(x: torch.Tensor) -> torch.Tensor:
    """Batch augmentation on (B,1,H,W) tensors in [0,1], ink = 1. Geometry + photometric; no label-changing transforms (no flips)."""
    b = x.shape[0]
    ang = (torch.rand(b) - 0.5) * 2 * math.radians(5)
    sc = 1 + (torch.rand(b) - 0.5) * 0.25
    sx = 1 + (torch.rand(b) - 0.5) * 0.30
    sh = (torch.rand(b) - 0.5) * 0.3
    tx, ty = (torch.rand(b) - 0.5) * 0.12, (torch.rand(b) - 0.5) * 0.16
    cos, sin = torch.cos(ang), torch.sin(ang)
    theta = torch.zeros(b, 2, 3)
    theta[:, 0, 0] = cos / (sc * sx); theta[:, 0, 1] = (-sin + sh) / sc * (H / W); theta[:, 0, 2] = tx
    theta[:, 1, 0] = sin / sx * (W / H); theta[:, 1, 1] = cos / sc; theta[:, 1, 2] = ty
    x = F.grid_sample(x, F.affine_grid(theta, x.shape, align_corners=False), padding_mode="zeros", align_corners=False)
    gain = 0.7 + torch.rand(b, 1, 1, 1) * 0.6
    x = (x * gain + (torch.rand(b, 1, 1, 1) - 0.5) * 0.15 + torch.randn_like(x) * torch.rand(b, 1, 1, 1) * 0.06)
    if random.random() < 0.3:
        x = F.avg_pool2d(x, 3, 1, 1)  # blur
    if random.random() < 0.25:
        x = F.max_pool2d(x, 3, 1, 1)  # thicker pen
    return x.clamp(0, 1)


def evaluate(model, X, y, T=1.0):
    model.eval()
    with torch.no_grad():
        logits = torch.cat([model(X[i:i + 256]) for i in range(0, len(X), 256)])
    return logits, (logits.argmax(1) == y).float().mean().item()


def fit_temperature(logits, y):
    t = torch.zeros(1, requires_grad=True)
    opt = torch.optim.LBFGS([t], lr=0.1, max_iter=100)

    def closure():
        opt.zero_grad()
        loss = F.cross_entropy(logits / t.exp(), y)
        loss.backward()
        return loss

    opt.step(closure)
    return float(t.detach().exp())


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("root")
    ap.add_argument("--out", required=True)
    ap.add_argument("--epochs", type=int, default=45)
    ap.add_argument("--holdout-classes", type=int, default=0)
    ap.add_argument("--seed", type=int, default=7)
    a = ap.parse_args()
    random.seed(a.seed); np.random.seed(a.seed); torch.manual_seed(a.seed)
    root = Path(a.root)
    data = {k: load_split(root, k) for k in SPLITS}
    names = sorted(set(data["train"][1]))
    generic = {**data["train"][2], **data["val"][2], **data["test"][2]}
    held: list[str] = []
    if a.holdout_classes:
        held = random.Random(a.seed).sample(names, a.holdout_classes)
        names = [n for n in names if n not in held]
    idx = {n: i for i, n in enumerate(names)}

    def tens(key):
        X, y, _ = data[key]
        keep = [i for i, n in enumerate(y) if n in idx]
        return torch.from_numpy(X[keep]).unsqueeze(1), torch.tensor([idx[y[i]] for i in keep])

    Xtr, ytr = tens("train"); Xva, yva = tens("val"); Xte, yte = tens("test")
    pages = load_pages(root)
    order = list(range(len(pages))); random.Random(a.seed).shuffle(order)
    npg = len(pages); nt = max(int(npg * 0.1), 1)
    neg = {"test": [pages[i] for i in order[:nt]], "val": [pages[i] for i in order[nt:2 * nt]], "train": [pages[i] for i in order[2 * nt:]]}
    NEG = {k: torch.from_numpy(mine_negatives(v, seed=a.seed)).unsqueeze(1) for k, v in neg.items()}
    print("negatives", {k: len(v) for k, v in NEG.items()}, flush=True)
    U = len(names)  # index of the explicit 'unknown' class
    Xtr = torch.cat([Xtr, NEG["train"]]); ytr = torch.cat([ytr, torch.full((len(NEG["train"]),), U)])
    Xva_all = torch.cat([Xva, NEG["val"]]); yva_all = torch.cat([yva, torch.full((len(NEG["val"]),), U)])
    model = Net(len(names) + 1)
    steps = a.epochs * math.ceil(len(Xtr) / 64)
    opt = torch.optim.AdamW(model.parameters(), lr=2e-3, weight_decay=1e-2)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, max_lr=4e-3, total_steps=steps)
    best, best_state, t0 = -1.0, None, time.time()
    for ep in range(a.epochs):
        model.train()
        perm = torch.randperm(len(Xtr))
        for i in range(0, len(Xtr), 64):
            b = perm[i:i + 64]
            loss = F.cross_entropy(model(augment(Xtr[b])), ytr[b], label_smoothing=0.1)
            opt.zero_grad(); loss.backward(); opt.step(); sched.step()
        _, va = evaluate(model, Xva_all, yva_all)
        if va >= best:
            best, best_state = va, {k: v.clone() for k, v in model.state_dict().items()}
        if ep % 5 == 4 or ep == a.epochs - 1:
            print(f"epoch {ep + 1:3d} val_acc {va:.4f} ({time.time() - t0:.0f}s)", flush=True)
    model.load_state_dict(best_state)

    vlog, vacc = evaluate(model, Xva_all, yva_all)
    T = fit_temperature(vlog, yva_all)  # calibrate on VALIDATION only
    vp = F.softmax(vlog / T, 1)

    def accepted(p, thr):  # accept = best KNOWN name is the argmax (not 'unknown') and its probability reaches the threshold
        conf, pred = p.max(1)
        return (pred != U) & (conf >= thr), pred

    # accept threshold: lowest threshold whose validation accept-set is >= 98 % correct AND lets <= 3 % of val negatives through
    thr = 1.0
    for t in np.linspace(0.30, 0.995, 140):
        m, pred = accepted(vp, t)
        known = yva_all != U
        prec = (pred[m & known] == yva_all[m & known]).float().mean().item() if (m & known).any() else 0.0
        neg_acc = (m & ~known).float().sum().item() / max((~known).sum().item(), 1)
        if prec >= 0.98 and neg_acc <= 0.03:
            thr = float(t)
            break
    tlog, tacc = evaluate(model, Xte, yte)           # TEST: touched once
    tp = F.softmax(tlog / T, 1)
    acc_mask, tpred = accepted(tp, thr)
    tok = tpred == yte
    top3 = float((tlog[:, :U].topk(3, 1).indices == yte[:, None]).any(1).float().mean())
    nlog, _ = evaluate(model, NEG["test"], torch.zeros(len(NEG["test"]), dtype=torch.long))
    neg_accept = float(accepted(F.softmax(nlog / T, 1), thr)[0].float().mean())
    metrics = {
        "val_acc": round(vacc, 4), "test_acc_top1": round(tacc, 4), "test_acc_top3": round(top3, 4), "temperature": round(T, 4), "accept_threshold": round(thr, 4),
        "test_coverage_at_threshold": round(float(acc_mask.float().mean()), 4),
        "test_precision_of_accepted": round(float(tok[acc_mask].float().mean()), 4) if acc_mask.any() else None,
        "test_false_confident_rate": round(float((acc_mask & ~tok).float().mean()), 4),
        "negatives_test_n": len(NEG["test"]), "negatives_test_accepted_as_a_medicine": round(neg_accept, 4),
        "classes": len(names), "train_n": len(Xtr), "val_n": len(Xva), "test_n": len(Xte),
    }
    if held:
        unk = [i for i, n in enumerate(data["test"][1]) if n in held]
        Xu = torch.from_numpy(data["test"][0][unk]).unsqueeze(1)
        ulog, _ = evaluate(model, Xu, torch.zeros(len(unk), dtype=torch.long))
        fa = accepted(F.softmax(ulog / T, 1), thr)[0].float().mean()
        metrics.update({"holdout_classes": held, "unknown_n": len(unk), "unknown_rejected_rate": round(1 - float(fa), 4), "unknown_falsely_accepted_rate": round(float(fa), 4)})
    print(json.dumps(metrics, indent=1))
    if held:
        return 0  # experiment only: nothing is exported
    out = Path(a.out); out.mkdir(parents=True, exist_ok=True)
    model.eval()
    torch.onnx.export(model, torch.zeros(1, 1, H, W), str(out / "model.onnx"), input_names=["x"], output_names=["logits"], dynamic_axes={"x": {0: "b"}, "logits": {0: "b"}}, opset_version=17, dynamo=False)
    onnx_bytes = (out / "model.onnx").read_bytes()
    meta = {"version": "1", "labels": names, "generic": {n: generic[n] for n in names}, "temperature": T, "accept_threshold": thr, "has_unknown_class": True, "input": {"h": H, "w": W},
            "metrics": metrics, "sha256": hashlib.sha256(onnx_bytes).hexdigest(), "trained_on": "Doctor's Handwritten Prescription BD dataset (Training split); tuned on Validation",
            "seed": a.seed, "note": "Closed vocabulary. Unknown names must be rejected. Test metrics come from a random crop split and may be optimistic (see docs/HYBRID_OCR.md)."}
    (out / "meta.json").write_text(json.dumps(meta, indent=1, ensure_ascii=False), encoding="utf-8")
    print("exported", out, len(onnx_bytes) // 1024, "KiB")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
