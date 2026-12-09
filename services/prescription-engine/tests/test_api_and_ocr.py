import io
import os
from pathlib import Path

import numpy as np
import pytest
from fastapi.testclient import TestClient
from PIL import Image, ImageDraw, ImageFont

from app import main as engine_main
from app.config import Settings
from app.ocr import Line
from app.pipeline import analyze
from tests.test_parser import TEXT

TOKEN = os.environ["ENGINE_TOKEN"]
AUTH = {"Authorization": f"Bearer {TOKEN}"}


class FakeBackend:
    name = "fake"

    def __init__(self, lines):
        self.lines = lines

    def available(self):
        return True

    def read(self, img):
        return [Line(t, 0.97, y=float(i), backend="fake") for i, t in enumerate(self.lines)]


def png_bytes(w=1000, h=1200, color=255) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (w, h), (color, color, color)).save(buf, "PNG")
    return buf.getvalue()


@pytest.fixture()
def client(monkeypatch):
    monkeypatch.setattr(engine_main, "backends", [FakeBackend(TEXT)])
    return TestClient(engine_main.app)


def test_requires_token(client):
    r = client.post("/v1/analyze", files={"file": ("a.png", png_bytes(), "image/png")})
    assert r.status_code == 401
    assert client.post("/v1/analyze", headers={"Authorization": "Bearer wrong"}, files={"file": ("a.png", png_bytes(), "image/png")}).status_code == 401
    assert client.get("/health").status_code == 200


def test_rejects_non_images_and_oversize(client, monkeypatch):
    assert client.post("/v1/analyze", headers=AUTH, files={"file": ("a.txt", b"hello world", "text/plain")}).status_code == 415
    assert client.post("/v1/analyze", headers=AUTH, files={"file": ("a.png", b"\x89PNG\r\n\x1a\nnot really", "image/png")}).status_code == 422
    big = b"\xff\xd8\xff" + b"0" * (engine_main.settings.max_bytes + 10)
    assert client.post("/v1/analyze", headers=AUTH, files={"file": ("a.jpg", big, "image/jpeg")}).status_code == 413


def test_successful_analysis_contract(client):
    r = client.post("/v1/analyze", headers=AUTH, files={"file": ("a.png", png_bytes(), "image/png")})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["schema_version"] == "1" and body["requires_review"] is True
    assert body["ocr"]["backends"] == ["fake"]
    assert [m["name"]["value"] for m in body["medicines"]] == ["Napa", "Seclo", "Ace"]
    assert body["fields"]["doctor_name"]["value"] == "Dr. Rahman Khan"
    assert all(0 <= m["name"]["confidence"] <= 1 for m in body["medicines"])


def test_blank_image_is_reported_not_hallucinated(monkeypatch):
    res = None
    with pytest.raises(Exception) as e:
        analyze(png_bytes(), Settings(), [FakeBackend([])])
    assert "No readable text" in str(e.value)
    assert res is None


def test_blank_endpoint_422(monkeypatch):
    monkeypatch.setattr(engine_main, "backends", [FakeBackend([])])
    c = TestClient(engine_main.app)
    assert c.post("/v1/analyze", headers=AUTH, files={"file": ("a.png", png_bytes(), "image/png")}).status_code == 422


def test_a_failing_backend_does_not_sink_the_analysis():
    class Broken(FakeBackend):
        name = "broken"

        def read(self, img):
            raise RuntimeError("boom")

    out = analyze(png_bytes(), Settings(), [Broken([]), FakeBackend(TEXT)])
    assert "ocr_backend_failed:broken" in out.warnings and len(out.medicines) == 3


def test_pdf_input_is_supported():
    import pymupdf as fitz

    doc = fitz.open()
    page = doc.new_page()
    page.insert_text((72, 100), "Rx  Tab. Napa 500mg 1+0+1", fontsize=14)
    out = analyze(doc.tobytes(), Settings(), [FakeBackend(["Rx", "Tab. Napa 500mg 1+0+1 x 7 days"])])
    assert out.page_count == 1 and out.medicines[0].name.value == "Napa"


# ---------------------------------------------------------------- real OCR on a synthetic PRINTED prescription
def _font():
    for p in ("C:/Windows/Fonts/arial.ttf", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf", "/System/Library/Fonts/Supplemental/Arial.ttf"):
        if Path(p).exists():
            return ImageFont.truetype(p, 34)
    return None


@pytest.mark.skipif(_font() is None, reason="no TTF font available to render the test image")
def test_real_ocr_on_synthetic_printed_prescription():
    font = _font()
    img = Image.new("RGB", (1400, 1000), "white")
    d = ImageDraw.Draw(img)
    for i, t in enumerate(TEXT):
        d.text((60, 40 + i * 62), t, fill="black", font=font)
    arr = np.asarray(img)
    buf = io.BytesIO()
    Image.fromarray(arr).save(buf, "PNG")
    out = analyze(buf.getvalue(), Settings())
    names = [m.name.value for m in out.medicines]
    print("OCR backends:", out.ocr.backends, "mean_conf:", out.ocr.mean_confidence)
    print("medicines:", [(m.name.value, m.strength.value, m.dose_pattern.value, m.duration.value, m.needs_review) for m in out.medicines])
    # This is a smoke test of the whole pipeline on clean printed text — NOT an accuracy benchmark.
    assert len(out.medicines) >= 2
    assert any(n and n.lower().startswith("napa") for n in names)
    assert out.requires_review is True and out.ocr.mean_confidence and out.ocr.mean_confidence > 0.8
