"""Cut every labelled medicine-name box out of the prescription photos so a human can TRANSCRIBE them.

    python -m training.export_crops_for_labelling "<dataset root>" --out labelling/

Writes labelling/crops/<page>_<n>.png and labelling/transcriptions.csv (crop,transcription,legible). Fill `transcription` with exactly what is
written (leave empty + legible=0 if it cannot be read). Rows are pre-filled with the closed-vocabulary model's suggestion in `suggestion` ONLY
as a hint for the annotator, never as the label. A transcribed set of a few thousand crops is what a general handwriting recogniser
(CRNN/TrOCR fine-tune) needs; the 78-name classifier cannot read the ~97 % of real page names outside its vocabulary.
Crops contain patient handwriting: keep the output private and respect the dataset licence.
"""
from __future__ import annotations

import argparse
import csv
import sys
from pathlib import Path

import cv2

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from training.train_detector import load_pages  # noqa: E402


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("root"); ap.add_argument("--out", required=True)
    a = ap.parse_args()
    out = Path(a.out); (out / "crops").mkdir(parents=True, exist_ok=True)
    rows = []
    for name, im, boxes in load_pages(Path(a.root)):
        h, w = im.shape[:2]
        for i, (x1, y1, x2, y2) in enumerate(boxes):
            c = im[int(y1 * h):int(y2 * h), int(x1 * w):int(x2 * w)]
            if c.size == 0:
                continue
            fn = f"{Path(name).stem}_{i}.png"
            cv2.imwrite(str(out / "crops" / fn), c)
            rows.append({"crop": fn, "transcription": "", "legible": "", "suggestion": ""})
    try:
        from app.handwriting import NameRecognizer

        rec = NameRecognizer()
        if rec.available():
            for i in range(0, len(rows), 128):
                batch = rows[i:i + 128]
                crops = [cv2.imread(str(out / "crops" / r["crop"])) for r in batch]
                for r, p in zip(batch, rec.predict(crops)):
                    r["suggestion"] = p.name or ""
    except Exception:  # noqa: BLE001  (suggestions are optional)
        pass
    with open(out / "transcriptions.csv", "w", newline="", encoding="utf-8") as f:
        wr = csv.DictWriter(f, fieldnames=["crop", "transcription", "legible", "suggestion"])
        wr.writeheader(); wr.writerows(rows)
    print(f"{len(rows)} crops -> {out}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
