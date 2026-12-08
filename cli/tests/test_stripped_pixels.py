"""Independent proof that the web stripper is lossless.

`npm run export-stripped` (web/scripts/export-stripped.mjs) writes the stripped version of
every valid fixture to fixtures/stripped/. Here a second, unrelated decoder (Pillow)
opens each original and stripped file and checks that every pixel is the same, and that
no metadata is left.
"""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from PIL import Image

REPO_ROOT = Path(__file__).resolve().parents[2]
FIXTURES_DIR = REPO_ROOT / "fixtures"
IMAGES_DIR = FIXTURES_DIR / "images"
STRIPPED_DIR = FIXTURES_DIR / "stripped"
EXPECTED: dict[str, dict] = json.loads((FIXTURES_DIR / "expected.json").read_text(encoding="utf-8"))

VALID = [name for name, info in EXPECTED.items() if info["valid"]]

EXIF_ORIENTATION = 0x0112

# Image info keys that describe how to show the pixels, not who took the photo.
ALLOWED_INFO_KEYS = {
    "jfif",
    "jfif_version",
    "jfif_unit",
    "jfif_density",
    "dpi",
    "icc_profile",
    "progressive",
    "progression",
    "adobe",
    "adobe_transform",
    "gamma",
    "transparency",
    "srgb",
    "chromaticity",
    "loop",
    "duration",
    "background",
    "exif",  # checked separately below: Orientation only
}


def test_every_valid_fixture_was_exported() -> None:
    assert sorted(p.name for p in STRIPPED_DIR.iterdir()) == sorted(VALID)


@pytest.mark.parametrize("name", VALID)
def test_pixels_are_identical(name: str) -> None:
    with Image.open(IMAGES_DIR / name) as original, Image.open(STRIPPED_DIR / name) as stripped:
        assert stripped.format == original.format
        assert stripped.size == original.size
        assert stripped.mode == original.mode
        assert stripped.tobytes() == original.tobytes()


@pytest.mark.parametrize("name", VALID)
def test_no_metadata_left(name: str) -> None:
    with Image.open(STRIPPED_DIR / name) as image:
        exif = dict(image.getexif())
        if name == "orientation_6.jpg":
            assert exif == {EXIF_ORIENTATION: 6}
        else:
            assert exif == {}
        assert not image.getexif().get_ifd(0x8825)  # GPS IFD
        assert set(image.info) <= ALLOWED_INFO_KEYS, set(image.info) - ALLOWED_INFO_KEYS
        assert not getattr(image, "text", {})  # PNG tEXt/iTXt/zTXt


def test_stripped_files_are_smaller_or_equal() -> None:
    for name in VALID:
        assert (STRIPPED_DIR / name).stat().st_size <= (IMAGES_DIR / name).stat().st_size
