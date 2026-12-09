"""Accuracy benchmark. Usage:  python -m benchmark.run <dataset_dir> [--out report.json]

Dataset: pairs  <name>.(jpg|jpeg|png|webp|pdf)  +  <name>.json  with ground truth, written by a human from the ORIGINAL prescription:
  { "fields": {"doctor_name": "...", "prescription_date": "YYYY-MM-DD", ...},
    "medicines": [ {"name": "Napa", "strength": "500mg", "dose_pattern": "1+0+1", "duration": "7", "timing": "after_meal", "dose_form": "tablet", "frequency": "BD"} ] }

It reports, per field, exact-match accuracy over ground-truth items, how many wrong values were FLAGGED for review (the safety metric
that matters), and the share of medicines needing review. NO accuracy figure should be quoted unless it comes from a real, representative
dataset (hundreds of real Bangladeshi prescriptions, printed AND handwritten) and the dataset size is stated next to it.
"""
from __future__ import annotations

import argparse
import json
import sys
from collections import defaultdict
from pathlib import Path

from rapidfuzz import fuzz

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.config import Settings  # noqa: E402
from app.pipeline import analyze  # noqa: E402

MED_FIELDS = ["name", "strength", "dose_form", "dose_pattern", "frequency", "timing", "duration", "route", "refill"]
IMG = {".jpg", ".jpeg", ".png", ".webp", ".pdf"}


def norm(v) -> str:
    return "".join(str(v or "").lower().split())


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("dataset")
    ap.add_argument("--out", default="benchmark_report.json")
    a = ap.parse_args()
    files = sorted(p for p in Path(a.dataset).iterdir() if p.suffix.lower() in IMG and p.with_suffix(".json").exists())
    if not files:
        print("No labelled samples found (need image + same-named .json).")
        return 2
    settings = Settings()
    tot = defaultdict(lambda: {"n": 0, "correct": 0, "wrong": 0, "wrong_flagged": 0})
    med_total = med_found = med_review = 0
    failures = []
    for p in files:
        truth = json.loads(p.with_suffix(".json").read_text(encoding="utf-8"))
        try:
            res = analyze(p.read_bytes(), settings)
        except Exception as e:  # noqa: BLE001
            failures.append({"file": p.name, "error": str(e)})
            continue
        for k, want in (truth.get("fields") or {}).items():
            got = res.fields.get(k)
            t = tot[f"fields.{k}"]
            t["n"] += 1
            ok = got is not None and norm(got.value) == norm(want)
            t["correct"] += ok
            if not ok and got is not None and got.value is not None:
                t["wrong"] += 1
                t["wrong_flagged"] += bool(set(got.flags) - {"cross_checked"})
        pool = list(res.medicines)
        for want in truth.get("medicines", []):
            med_total += 1
            best = max(pool, key=lambda m: fuzz.ratio(norm(m.name.value), norm(want.get("name"))), default=None)
            if not best or fuzz.ratio(norm(best.name.value), norm(want.get("name"))) < 80:
                continue
            pool.remove(best)
            med_found += 1
            med_review += best.needs_review
            for k in MED_FIELDS:
                if k not in want:
                    continue
                f = getattr(best, k)
                t = tot[f"medicine.{k}"]
                t["n"] += 1
                ok = norm(f.value) == norm(want[k])
                t["correct"] += ok
                if not ok and f.value is not None:
                    t["wrong"] += 1
                    t["wrong_flagged"] += bool(set(f.flags) - {"cross_checked"})
    report = {
        "samples": len(files), "failed_samples": failures, "medicines_in_truth": med_total, "medicines_located": med_found,
        "medicines_needing_review": med_review,
        "per_field": {k: {**v, "accuracy": round(v["correct"] / v["n"], 4) if v["n"] else None,
                          "wrong_but_flagged_share": round(v["wrong_flagged"] / v["wrong"], 4) if v["wrong"] else None} for k, v in sorted(tot.items())},
        "note": "Quote results only together with the sample count and dataset description.",
    }
    Path(a.out).write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
