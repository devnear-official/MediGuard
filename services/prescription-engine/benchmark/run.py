"""Accuracy benchmark. Usage:
    python -m benchmark.run <dataset_dir> [--out report.json] [--hybrid]

Dataset: pairs  <name>.(jpg|jpeg|png|webp|pdf)  +  <name>.json  with ground truth written by a human from the ORIGINAL prescription:
  { "category": {"writing": "printed|handwritten|mixed", "language": "bn|en|mixed", "quality": "good|blurred|rotated|low_light|multi_page"},
    "text": "optional: full transcription, enables CER/WER",
    "fields": {"doctor_name": "...", "prescription_date": "YYYY-MM-DD", ...},
    "medicines": [ {"name": "Napa", "strength": "500mg", "dose_pattern": "1+0+1", "duration": "7", "timing": "after_meal", "dose_form": "tablet", "frequency": "BD"} ] }

Reports, per field (overall and per category): exact-match accuracy, how many WRONG values were flagged for review, and the
FALSE-CONFIDENT rate (wrong and NOT flagged: the dangerous case). With --hybrid (needs GEMINI_API_KEY, sends the dataset to Gemini:
only use data you are allowed to send) it runs native-only and native+Gemini (full) on the same files and prints both side by side,
so the benefit of the hybrid system is measured, not assumed.

Keep training / validation / test sets separate and report only on the held-out TEST set. NO accuracy figure should be quoted unless it
comes from a real, representative dataset and its size is stated next to it.
"""
from __future__ import annotations

import argparse
import json
import sys
from collections import defaultdict
from pathlib import Path

from rapidfuzz import fuzz
from rapidfuzz.distance import Levenshtein

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from app.config import Settings  # noqa: E402
from app.pipeline import analyze  # noqa: E402

MED_FIELDS = ["name", "strength", "dose_form", "dose_pattern", "frequency", "timing", "duration", "route", "refill"]
IMG = {".jpg", ".jpeg", ".png", ".webp", ".pdf"}
IGNORED_FLAGS = {"cross_checked", "hybrid_agreed"}


def norm(v) -> str:
    return "".join(str(v or "").lower().split())


def flagged(flags) -> bool:
    return bool(set(flags) - IGNORED_FLAGS)


def cer_wer(ref: str, hyp: str) -> tuple[float, float]:
    ref_c, hyp_c = " ".join(ref.split()), " ".join(hyp.split())
    cer = Levenshtein.distance(ref_c, hyp_c) / max(len(ref_c), 1)
    rw, hw = ref_c.split(), hyp_c.split()
    wer = Levenshtein.distance(rw, hw) / max(len(rw), 1)
    return cer, wer


def new_tot():
    return {"n": 0, "correct": 0, "wrong": 0, "wrong_flagged": 0, "false_confident": 0}


def count(t, ok: bool, has_value: bool, is_flagged: bool) -> None:
    t["n"] += 1
    t["correct"] += ok
    if not ok and has_value:
        t["wrong"] += 1
        t["wrong_flagged"] += is_flagged
        t["false_confident"] += not is_flagged


def evaluate(files: list[Path], settings: Settings, mode: str, consent: bool) -> dict:
    tot = defaultdict(new_tot)
    cats: dict[str, dict] = defaultdict(lambda: defaultdict(new_tot))
    med_total = med_found = med_review = 0
    cer_sum = wer_sum = 0.0
    text_n = gem_used = 0
    failures = []
    for p in files:
        truth = json.loads(p.with_suffix(".json").read_text(encoding="utf-8"))
        cat = truth.get("category") or {}
        tags = [f"{k}={v}" for k, v in cat.items()]
        try:
            res = analyze(p.read_bytes(), settings, mode=mode, gemini_consent=consent)
        except Exception as e:  # noqa: BLE001
            failures.append({"file": p.name, "error": type(e).__name__})
            continue
        gem_used += res.hybrid.gemini_used
        if truth.get("text"):
            c, w = cer_wer(truth["text"], res.raw_text)
            cer_sum += c
            wer_sum += w
            text_n += 1

        def record(key: str, ok: bool, f) -> None:
            has = f is not None and f.value is not None
            fl = flagged(f.flags) if f is not None else False
            for t in [tot[key], *[cats[tag][key] for tag in tags]]:
                count(t, ok, has, fl)

        for k, want in (truth.get("fields") or {}).items():
            got = res.fields.get(k)
            record(f"fields.{k}", got is not None and norm(got.value) == norm(want), got)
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
                if k in want:
                    f = getattr(best, k)
                    # a medicine flagged for review as a whole also protects its individual fields
                    record(f"medicine.{k}", norm(f.value) == norm(want[k]), f if not best.needs_review else type(f)(value=f.value, confidence=f.confidence, flags=[*f.flags, "medicine_needs_review"]))

    def fin(d):
        return {k: {**v, "accuracy": round(v["correct"] / v["n"], 4) if v["n"] else None,
                    "wrong_but_flagged_share": round(v["wrong_flagged"] / v["wrong"], 4) if v["wrong"] else None,
                    "false_confident_rate": round(v["false_confident"] / v["n"], 4) if v["n"] else None} for k, v in sorted(d.items())}

    return {
        "mode": mode, "samples": len(files), "failed_samples": failures, "gemini_used_on_samples": gem_used,
        "medicines_in_truth": med_total, "medicines_located": med_found, "medicines_needing_review": med_review,
        "cer": round(cer_sum / text_n, 4) if text_n else None, "wer": round(wer_sum / text_n, 4) if text_n else None, "samples_with_full_text": text_n,
        "per_field": fin(tot), "per_category": {c: fin(v) for c, v in sorted(cats.items())},
    }


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("dataset")
    ap.add_argument("--out", default="benchmark_report.json")
    ap.add_argument("--hybrid", action="store_true", help="also run native+Gemini (full) on the same files and compare")
    a = ap.parse_args()
    files = sorted(p for p in Path(a.dataset).iterdir() if p.suffix.lower() in IMG and p.with_suffix(".json").exists())
    if not files:
        print("No labelled samples found (need image + same-named .json).")
        return 2
    settings = Settings()
    report = {"dataset": str(a.dataset), "native": evaluate(files, settings, "native", False)}
    if a.hybrid:
        if not settings.gemini_api_key:
            print("--hybrid needs GEMINI_API_KEY in the environment.")
            return 2
        report["hybrid_full"] = evaluate(files, settings, "full", True)
        n, h = report["native"]["per_field"], report["hybrid_full"]["per_field"]
        report["hybrid_vs_native"] = {k: {"accuracy_native": n[k]["accuracy"], "accuracy_hybrid": h[k]["accuracy"],
                                          "false_confident_native": n[k]["false_confident_rate"], "false_confident_hybrid": h[k]["false_confident_rate"]} for k in n if k in h}
    report["note"] = "Quote results only with the sample count and a description of the dataset. Evaluate on a held-out TEST set only."
    Path(a.out).write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(report, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
