from app.ocr import Line
from app.parser import parse, parse_date
from app import normalize as N

TEXT = [
    "City Hospital & Diagnostic Centre",
    "Dr. Rahman Khan, MBBS, FCPS",
    "Medicine Specialist",
    "BMDC Reg. No: A-12345",
    "Name: Karim Uddin Age: 45 years Sex: Male",
    "Date: 15/11/2026",
    "Dx: Type 2 diabetes",
    "Rx",
    "1. Tab. Napa 500mg 1+0+1 x 7 days after meal",
    "2) Cap. Seclo 20 mg 1 - 0 - 1 for 14 days before meal",
    "Syr. Ace 125mg/5ml 5 ml TDS x 5 days",
    "Inv: CBC, Blood glucose (fasting), Serum creatinine",
    "Advice: drink plenty of water",
    "F/U: after 7 days",
]


def run(texts, conf=0.96, secondary=None):
    return parse([Line(t, conf) for t in texts], secondary)


def test_full_prescription():
    f, meds, tests, warn = run(TEXT)
    assert f["doctor_name"].value == "Dr. Rahman Khan"
    assert f["doctor_registration"].value == "A-12345"
    assert f["doctor_specialty"].value == "Medicine Specialist"
    assert f["facility"].value.startswith("City Hospital")
    assert f["patient_name"].value == "Karim Uddin"
    assert f["patient_age"].value == "45 years"
    assert f["patient_sex"].value == "male"
    assert f["prescription_date"].value == "2026-11-15"
    assert f["diagnosis"].value == "Type 2 diabetes"
    assert f["advice"].value == "drink plenty of water"
    assert f["follow_up"].value == "after 7 days"
    assert [t.value for t in tests] == ["CBC", "Blood glucose (fasting)", "Serum creatinine"]
    assert len(meds) == 3 and warn == []

    napa, seclo, syr = meds
    assert napa.name.value == "Napa" and napa.dose_form.value == "tablet" and napa.strength.value == "500mg"
    assert napa.dose_pattern.value == "1+0+1" and napa.duration.value == "7" and napa.timing.value == "after_meal"
    assert napa.generic_suggestion and napa.generic_suggestion.generic == "paracetamol"
    assert napa.name.value == "Napa"  # printed name is never replaced by the suggestion
    assert seclo.dose_form.value == "capsule" and seclo.strength.value == "20mg"
    assert seclo.dose_pattern.value == "1+0+1" and seclo.duration.value == "14" and seclo.timing.value == "before_meal"
    assert syr.dose_form.value == "syrup" and syr.strength.value == "125mg/5ml" and syr.dose.value == "5ml"
    assert syr.frequency.value == "TDS" and syr.duration.value == "5"
    assert f["signature"].value is None and "not_detectable_by_ocr" in f["signature"].flags


def test_nothing_is_invented():
    _, meds, tests, _ = run(["Rx", "Tab. Napa"])
    m = meds[0]
    assert m.name.value == "Napa"
    for field in (m.strength, m.dose_pattern, m.frequency, m.timing, m.duration, m.route, m.refill, m.dose, m.instructions):
        assert field.value is None and "missing" in field.flags and field.confidence == 0.0
    assert m.needs_review and "no_dosing_info" in m.flags
    f, _, tests, _ = run(["Rx", "Tab. Napa"])
    assert tests == []
    assert all(f[k].value is None for k in ("doctor_name", "patient_name", "prescription_date", "diagnosis", "follow_up"))


def test_route_and_form_are_not_inferred():
    _, meds, _, _ = run(["Rx", "Tab. Napa 500mg 1+0+1"])
    assert meds[0].route.value is None  # a tablet is probably oral, but the prescription did not say so


def test_unrecognised_and_uncertain_names_flagged():
    _, meds, _, _ = run(["Rx", "Tab. Zzqxv 10mg 1+0+1 x 5 days"])
    m = meds[0]
    assert m.name.value == "Zzqxv" and "unrecognized_medicine" in m.name.flags and m.needs_review and m.generic_suggestion is None
    _, meds, _, _ = run(["Rx", "Tab. Paracetmol 500mg 1+1+1 x 3 days"])  # typo -> suggestion, flagged only if not close enough
    assert meds[0].generic_suggestion and meds[0].generic_suggestion.generic == "paracetamol"
    assert meds[0].name.value == "Paracetmol"


def test_low_ocr_confidence_and_ocr_digit_fixes_flagged():
    _, meds, _, _ = run(["Rx", "Tab. Napa 500mg l+0+l x 7 days"], conf=0.9)
    p = meds[0].dose_pattern
    assert p.value == "1+0+1" and "ocr_fixed" in p.flags and meds[0].needs_review
    _, meds, _, _ = run(["Rx", "Tab. Napa 500mg 1+0+1 x 7 days"], conf=0.6)
    assert "low_ocr_confidence" in meds[0].dose_pattern.flags and meds[0].needs_review


def test_ambiguity_conflicts_and_multiple_values():
    _, meds, _, _ = run(["Rx", "Tab. Napa 500mg 1+0+1 and 1+1+1 x 7 days"])
    assert meds[0].dose_pattern.value is None and "ambiguous_dose_pattern" in meds[0].dose_pattern.flags and meds[0].needs_review
    _, meds, _, _ = run(["Rx", "Tab. Napa 500mg 1+0+1 TDS x 7 days"])
    assert "conflict_frequency" in meds[0].dose_pattern.flags and meds[0].needs_review
    _, meds, _, _ = run(["Rx", "Tab. Napa 500mg BD OD x 7 days"])
    assert meds[0].frequency.value is None and "ambiguous_frequency" in meds[0].frequency.flags
    _, meds, _, _ = run(["Rx", "Tab. Augmentin 500mg 125mg 1+0+1 x 5 days"])
    assert meds[0].strength.value is None and "multiple_strengths" in meds[0].strength.flags
    _, meds, _, _ = run(["Rx", "Tab. Napa 500mg 1+0+1 x 7 days x 10 days"])
    assert meds[0].duration.value is None and "ambiguous_duration" in meds[0].duration.flags


def test_dates():
    assert parse_date("Date: 15/11/2026") == ("2026-11-15", [])
    assert parse_date("05/11/2026") == ("2026-11-05", ["ambiguous_day_month"])
    assert parse_date("5 Nov 2026") == ("2026-11-05", [])
    assert parse_date("2026-11-05") == ("2026-11-05", [])
    assert parse_date("31/02/2026")[0] is None
    assert parse_date("15/11/26") == ("2026-11-15", ["two_digit_year"])


def test_dose_pattern_parsing_rejects_dates_and_handles_fractions():
    assert N.parse_dose_pattern("1-0-1") == ("1+0+1", [])
    assert N.parse_dose_pattern("½+0+½") == ("0.5+0+0.5", ["ocr_fixed"])
    assert N.parse_dose_pattern("12-11-2026")[0] is None
    assert N.parse_dose_pattern("1+1+1+1")[0] == "1+1+1+1"
    assert N.parse_dose_pattern("1+0")[0] is None


def test_bangla_digits_and_durations():
    f, meds, _, _ = run(["Rx", "Tab. Napa 500mg ১+০+১ x ৭ days"])
    assert meds[0].dose_pattern.value == "1+0+1" and meds[0].duration.value == "7"
    _, meds, _, _ = run(["Rx", "Tab. Napa 500mg 1+0+1 for 2 weeks"])
    assert meds[0].duration.value == "14"
    _, meds, _, _ = run(["Rx", "Tab. Napa 500mg 1+0+1 for 1 month"])
    assert meds[0].duration.value == "30" and "approx_month" in meds[0].duration.flags


def test_continuation_lines_and_loose_text():
    _, meds, _, _ = run(["Rx", "1. Tab. Napa 500mg", "1+0+1 x 7 days", "take with plenty of water", "Advice: rest"])
    m = meds[0]
    assert m.dose_pattern.value == "1+0+1" and m.duration.value == "7"
    assert "take with plenty of water" in (m.instructions.value or "") and "loosely_attached" in m.instructions.flags
    assert len(meds) == 1


def test_cross_check_raises_or_lowers_confidence():
    base_f, base_meds, _, _ = run(TEXT)
    agree = [Line(t, 0.5) for t in TEXT]
    _, agreed, _, _ = run(TEXT, secondary=agree)
    assert agreed[0].name.confidence > base_meds[0].name.confidence and "cross_checked" in agreed[0].name.flags
    other = [Line("totally different text here", 0.5)]
    _, disagreed, _, _ = run(TEXT, secondary=other)
    assert "ocr_disagreement" in disagreed[0].name.flags and disagreed[0].name.confidence < base_meds[0].name.confidence


def test_no_medicines_warning_and_garbage_input():
    _, meds, tests, warn = run(["Hello", "random words", "nothing here"])
    assert meds == [] and "no_medicines_detected" in warn


def test_ocr_dropped_spaces_in_doctor_line_are_repaired_and_flagged():
    f, _, _, _ = run(["City Hospital", "Dr.RahmanKhan,MBBS,FCPS", "Medicine Specialist", "Rx", "Tab. Napa 500mg 1+0+1"])
    assert f["doctor_name"].value == "Dr. Rahman Khan" and "ocr_spacing_fixed" in f["doctor_name"].flags
    assert f["doctor_specialty"].value == "Medicine Specialist"


def test_dr_prefix_does_not_swallow_ordinary_words():
    f, _, _, _ = run(["Drink plenty of water", "Drops for the eye", "Rx", "Tab. Napa"])
    assert f["doctor_name"].value is None
