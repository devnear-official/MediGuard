"""Image decoding and enhancement. The original bytes are never modified — only in-memory copies are processed."""
from __future__ import annotations

import io
from dataclasses import dataclass

import cv2
import numpy as np
from PIL import Image, ImageOps


class UnreadableInput(Exception):
    """The upload is not a decodable image/PDF."""


@dataclass
class Page:
    image: np.ndarray  # BGR uint8
    quality: dict[str, float]
    warnings: list[str]


def sniff(data: bytes) -> str | None:
    if data[:3] == b"\xff\xd8\xff":
        return "image/jpeg"
    if data[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    if data[:5] == b"%PDF-":
        return "application/pdf"
    return None


def decode(data: bytes, max_pages: int = 5) -> list[np.ndarray]:
    kind = sniff(data)
    if kind is None:
        raise UnreadableInput("Unsupported file type")
    try:
        if kind == "application/pdf":
            import pymupdf as fitz  # PyMuPDF

            doc = fitz.open(stream=data, filetype="pdf")
            pages = []
            for i, p in enumerate(doc):
                if i >= max_pages:
                    break
                pix = p.get_pixmap(dpi=200, alpha=False)
                arr = np.frombuffer(pix.samples, dtype=np.uint8).reshape(pix.height, pix.width, pix.n)
                pages.append(cv2.cvtColor(arr, cv2.COLOR_RGB2BGR) if pix.n == 3 else cv2.cvtColor(arr, cv2.COLOR_GRAY2BGR))
            if not pages:
                raise UnreadableInput("PDF has no pages")
            return pages
        img = ImageOps.exif_transpose(Image.open(io.BytesIO(data))).convert("RGB")  # honour camera rotation
        return [cv2.cvtColor(np.asarray(img), cv2.COLOR_RGB2BGR)]
    except UnreadableInput:
        raise
    except Exception as e:  # corrupt/encrypted/etc.
        raise UnreadableInput(f"Could not decode file: {type(e).__name__}") from e


def _deskew_angle(gray: np.ndarray) -> float:
    """Skew of the text block in degrees (small corrections only)."""
    bw = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)[1]
    coords = np.column_stack(np.where(bw > 0))
    if len(coords) < 500:
        return 0.0
    angle = cv2.minAreaRect(coords[:, ::-1].astype(np.float32))[-1]
    angle = angle - 90 if angle > 45 else angle
    angle = angle + 90 if angle < -45 else angle
    return float(angle) if 0.4 <= abs(angle) <= 12 else 0.0


def _order(pts: np.ndarray) -> np.ndarray:
    s, d = pts.sum(axis=1), np.diff(pts, axis=1).ravel()
    return np.array([pts[np.argmin(s)], pts[np.argmin(d)], pts[np.argmax(s)], pts[np.argmax(d)]], dtype=np.float32)  # tl, tr, br, bl


def correct_perspective(img: np.ndarray) -> tuple[np.ndarray, bool]:
    """Find the paper boundary and flatten it. Conservative: only acts on a clear 4-corner page covering most of the frame,
    and refuses implausible results, so a normal flat scan is returned untouched."""
    h, w = img.shape[:2]
    scale = 800 / max(h, w)
    small = cv2.resize(img, None, fx=scale, fy=scale, interpolation=cv2.INTER_AREA)
    gray = cv2.GaussianBlur(cv2.cvtColor(small, cv2.COLOR_BGR2GRAY), (7, 7), 0)
    edges = cv2.dilate(cv2.Canny(gray, 40, 120), np.ones((3, 3), np.uint8), iterations=1)
    cnts, _ = cv2.findContours(edges, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)
    area_img = small.shape[0] * small.shape[1]
    for c in sorted(cnts, key=cv2.contourArea, reverse=True)[:5]:
        if cv2.contourArea(c) < 0.35 * area_img:
            break
        approx = cv2.approxPolyDP(c, 0.02 * cv2.arcLength(c, True), True)
        if len(approx) != 4 or not cv2.isContourConvex(approx):
            continue
        quad = _order(approx.reshape(4, 2).astype(np.float32) / scale)
        tl, tr, br, bl = quad
        ww = int(max(np.linalg.norm(br - bl), np.linalg.norm(tr - tl)))
        hh = int(max(np.linalg.norm(tr - br), np.linalg.norm(tl - bl)))
        if ww < 0.4 * w or hh < 0.4 * h or not 0.5 < ww / max(hh, 1) < 2.0:
            continue
        # already (almost) axis-aligned and filling the frame -> nothing to correct
        if np.abs(quad - np.array([[0, 0], [w, 0], [w, h], [0, h]], dtype=np.float32)).max() < 0.02 * max(h, w):
            return img, False
        dst = np.array([[0, 0], [ww - 1, 0], [ww - 1, hh - 1], [0, hh - 1]], dtype=np.float32)
        return cv2.warpPerspective(img, cv2.getPerspectiveTransform(quad, dst), (ww, hh), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE), True
    return img, False


def quarter_turn(gray: np.ndarray) -> int:
    """Return 0 or 90 (degrees clockwise to apply) from text-line structure: lines of text make the row profile far spikier than the column one.
    Cannot tell 0 from 180 (upside-down pages are NOT corrected)."""
    small = cv2.resize(gray, None, fx=0.25, fy=0.25, interpolation=cv2.INTER_AREA)
    ink = (cv2.threshold(small, 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)[1] > 0).astype(np.float32)
    if ink.sum() < 200:
        return 0
    rows, cols = ink.sum(axis=1), ink.sum(axis=0)
    return 90 if cols.std() > 1.6 * rows.std() else 0


def flatten_background(gray: np.ndarray) -> tuple[np.ndarray, bool]:
    """Remove uneven lighting/shadows by dividing out the estimated paper background. Only when lighting is clearly uneven."""
    k = max(31, (min(gray.shape) // 12) | 1)
    bg = cv2.medianBlur(cv2.dilate(gray, np.ones((7, 7), np.uint8)), k)
    if float(bg.std()) < 14:
        return gray, False
    return cv2.normalize(cv2.divide(gray, bg, scale=255), None, 0, 255, cv2.NORM_MINMAX), True


def _dump(debug_dir: str | None, name: str, stage: str, img: np.ndarray) -> None:
    if debug_dir:
        import os

        os.makedirs(debug_dir, exist_ok=True)
        cv2.imwrite(os.path.join(debug_dir, f"{name}_{stage}.png"), img)


def preprocess(img: np.ndarray, debug_dir: str | None = None, debug_name: str = "page") -> Page:
    warnings: list[str] = []
    steps: list[str] = []
    _dump(debug_dir, debug_name, "0_original", img)
    h, w = img.shape[:2]
    scale = 1.0
    if max(h, w) > 3200:
        scale = 3200 / max(h, w)
    elif min(h, w) < 900:
        scale = min(2.0, 1200 / min(h, w))
        warnings.append("low_resolution")
    if scale != 1.0:
        img = cv2.resize(img, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC if scale > 1 else cv2.INTER_AREA)

    img, warped = correct_perspective(img)
    if warped:
        steps.append("perspective")
        _dump(debug_dir, debug_name, "1_perspective", img)
    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
    if quarter_turn(gray) == 90:
        img = cv2.rotate(img, cv2.ROTATE_90_CLOCKWISE)
        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
        steps.append("rotate90")
        warnings.append("rotated_90")
    blur = float(cv2.Laplacian(gray, cv2.CV_64F).var())
    if blur < 60:
        warnings.append("blurry_image")
    contrast = float(gray.std())
    if contrast < 35:
        warnings.append("low_contrast")

    ang = _deskew_angle(gray)
    if ang:
        hh, ww = gray.shape
        m = cv2.getRotationMatrix2D((ww / 2, hh / 2), ang, 1.0)
        img = cv2.warpAffine(img, m, (ww, hh), flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
        gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)

    gray, flat = flatten_background(gray)
    if flat:
        steps.append("shadow_removal")
    gray = cv2.fastNlMeansDenoising(gray, None, h=7, templateWindowSize=7, searchWindowSize=21)
    gray = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8)).apply(gray)  # even out lighting / shadows
    enhanced = cv2.cvtColor(gray, cv2.COLOR_GRAY2BGR)
    _dump(debug_dir, debug_name, "2_enhanced", enhanced)
    return Page(image=enhanced, quality={"sharpness": round(blur, 1), "contrast": round(contrast, 1), "deskew_deg": round(ang, 2)}, warnings=warnings + [f"preprocess:{x}" for x in steps])
