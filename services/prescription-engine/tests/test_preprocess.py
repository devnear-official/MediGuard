import cv2
import numpy as np

from app.preprocess import correct_perspective, flatten_background, preprocess, quarter_turn


def text_page(w=900, h=1200):
    """White page with rows of short black 'words' — enough structure for the line-orientation heuristic."""
    img = np.full((h, w, 3), 255, np.uint8)
    for y in range(80, h - 80, 36):
        x = 70
        while x < w - 150:
            ww = int(np.random.default_rng(x + y).integers(40, 120))
            cv2.rectangle(img, (x, y), (x + ww, y + 12), (0, 0, 0), -1)
            x += ww + 20
    return img


def test_quarter_turn_detects_sideways_text_and_leaves_upright_alone():
    page = text_page()
    assert quarter_turn(cv2.cvtColor(page, cv2.COLOR_BGR2GRAY)) == 0
    side = cv2.rotate(page, cv2.ROTATE_90_COUNTERCLOCKWISE)
    assert quarter_turn(cv2.cvtColor(side, cv2.COLOR_BGR2GRAY)) == 90


def test_perspective_is_corrected_for_a_photographed_page_but_flat_scans_are_untouched():
    page = text_page(800, 1100)
    canvas = np.full((1500, 1300, 3), 60, np.uint8)  # dark desk
    src = np.float32([[0, 0], [800, 0], [800, 1100], [0, 1100]])
    dst = np.float32([[250, 150], [1050, 230], [1000, 1330], [180, 1250]])  # skewed quad inside the frame
    warped = cv2.warpPerspective(page, cv2.getPerspectiveTransform(src, dst), (1300, 1500), dst=canvas, borderMode=cv2.BORDER_TRANSPARENT)
    out, changed = correct_perspective(warped)
    assert changed and 0.55 < out.shape[1] / out.shape[0] < 0.95  # a portrait page again, desk cropped away
    assert out.mean() > 150  # mostly paper now, not desk
    flat, changed2 = correct_perspective(page)
    assert not changed2 and flat is page


def test_shadow_removal_only_when_lighting_is_uneven():
    gray = cv2.cvtColor(text_page(), cv2.COLOR_BGR2GRAY)
    same, flat = flatten_background(gray)
    assert not flat and same is gray
    grad = np.tile(np.linspace(0.25, 1.0, gray.shape[1], dtype=np.float32), (gray.shape[0], 1))
    shaded = (gray * grad).astype(np.uint8)
    fixed, flat = flatten_background(shaded)
    assert flat
    assert fixed[:, :100].mean() > shaded[:, :100].mean() + 50  # the dark side was brought back up
    assert abs(float(fixed[:, :100].mean()) - float(fixed[:, -100:].mean())) < 25  # and is now even


def test_preprocess_records_steps_writes_debug_stages_and_keeps_input_intact(tmp_path):
    page = text_page()
    before = page.copy()
    res = preprocess(page, debug_dir=str(tmp_path), debug_name="t")
    assert (page == before).all()  # in-memory copy only; the caller's pixels are untouched
    assert (tmp_path / "t_0_original.png").exists() and (tmp_path / "t_2_enhanced.png").exists()
    assert res.image.shape[2] == 3
