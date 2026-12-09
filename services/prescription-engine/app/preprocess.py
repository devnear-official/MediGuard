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


def preprocess(img: np.ndarray) -> Page:
    warnings: list[str] = []
    h, w = img.shape[:2]
    scale = 1.0
    if max(h, w) > 3200:
        scale = 3200 / max(h, w)
    elif min(h, w) < 900:
        scale = min(2.0, 1200 / min(h, w))
        warnings.append("low_resolution")
    if scale != 1.0:
        img = cv2.resize(img, None, fx=scale, fy=scale, interpolation=cv2.INTER_CUBIC if scale > 1 else cv2.INTER_AREA)

    gray = cv2.cvtColor(img, cv2.COLOR_BGR2GRAY)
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

    gray = cv2.fastNlMeansDenoising(gray, None, h=7, templateWindowSize=7, searchWindowSize=21)
    gray = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8)).apply(gray)  # even out lighting / shadows
    enhanced = cv2.cvtColor(gray, cv2.COLOR_GRAY2BGR)
    return Page(image=enhanced, quality={"sharpness": round(blur, 1), "contrast": round(contrast, 1), "deskew_deg": round(ang, 2)}, warnings=warnings)
