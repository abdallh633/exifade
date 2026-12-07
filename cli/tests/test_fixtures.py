"""Check the committed fixture images against fixtures/expected.json.

These tests never run the generator: they read the files that are in the repo, so
they catch fixtures that were edited by hand, regenerated without updating
expected.json, or damaged by line-ending conversion.
"""

from __future__ import annotations

import io
import json
import struct
from pathlib import Path

import piexif
import pytest
from PIL import Image

REPO_ROOT = Path(__file__).resolve().parents[2]
FIXTURES_DIR = REPO_ROOT / "fixtures"
IMAGES_DIR = FIXTURES_DIR / "images"
EXPECTED: dict[str, dict] = json.loads((FIXTURES_DIR / "expected.json").read_text(encoding="utf-8"))
TRAILER = b"SECRET-TRAILER-DATA"
MAX_TOTAL_BYTES = 2 * 1024 * 1024

VALID_IMAGES = [
    name
    for name, info in EXPECTED.items()
    if info["valid"] and info["type"] in ("jpeg", "png", "webp")
]

EXIF_MAKE, EXIF_MODEL, EXIF_ORIENTATION, GPS_IFD = 0x010F, 0x0110, 0x0112, 0x8825


def _magic_type(data: bytes) -> str:
    if data.startswith(b"\xff\xd8\xff"):
        return "jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "png"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "webp"
    return "unknown"


def _dms_to_float(dms: tuple) -> float:
    degrees, minutes, seconds = (float(v) for v in dms)
    return degrees + minutes / 60 + seconds / 3600


def _jpeg_app_markers(data: bytes) -> list[int]:
    """APPn/COM markers before SOS. Kept separate from the generator on purpose."""
    markers = []
    pos = 2
    while pos + 4 <= len(data) and data[pos] == 0xFF:
        marker = data[pos + 1]
        if marker == 0xDA:
            break
        (length,) = struct.unpack(">H", data[pos + 2 : pos + 4])
        if 0xE0 <= marker <= 0xEF or marker == 0xFE:
            markers.append(marker)
        pos += 2 + length
    return markers


def test_expected_and_folder_list_the_same_files() -> None:
    on_disk = {p.name for p in IMAGES_DIR.iterdir() if p.is_file()}
    assert on_disk == set(EXPECTED)


@pytest.mark.parametrize("name", sorted(EXPECTED))
def test_magic_bytes_match_type(name: str) -> None:
    data = (IMAGES_DIR / name).read_bytes()
    assert _magic_type(data) == EXPECTED[name]["type"]


@pytest.mark.parametrize("name", VALID_IMAGES)
def test_valid_images_open_with_pillow(name: str) -> None:
    with Image.open(IMAGES_DIR / name) as img:
        img.load()
        assert img.size in ((320, 240), (240, 320))


@pytest.mark.parametrize("name", VALID_IMAGES)
def test_gps_matches(name: str) -> None:
    info = EXPECTED[name]
    with Image.open(IMAGES_DIR / name) as img:
        gps = img.getexif().get_ifd(GPS_IFD)
    if not info["hasGps"]:
        assert 2 not in gps and 4 not in gps
        return
    assert gps[1] == "N" and gps[3] == "E"
    assert round(_dms_to_float(gps[2]), 4) == info["gps"]["lat"]
    assert round(_dms_to_float(gps[4]), 4) == info["gps"]["lon"]


@pytest.mark.parametrize("name", VALID_IMAGES)
def test_make_model_and_orientation(name: str) -> None:
    info = EXPECTED[name]
    with Image.open(IMAGES_DIR / name) as img:
        exif = img.getexif()
    for tag, key in ((EXIF_MAKE, "Make"), (EXIF_MODEL, "Model")):
        if key in info["fields"]:
            assert exif.get(tag) == info["fields"][key]
        else:
            assert tag not in exif
    assert exif.get(EXIF_ORIENTATION) == info["orientation"]


@pytest.mark.parametrize("name", [n for n in VALID_IMAGES if EXPECTED[n]["type"] == "jpeg"])
def test_thumbnail_presence(name: str) -> None:
    data = (IMAGES_DIR / name).read_bytes()
    has_exif = 0xE1 in _jpeg_app_markers(data) and b"Exif\x00\x00" in data
    thumbnail = piexif.load(data).get("thumbnail") if has_exif else None
    assert bool(thumbnail) == EXPECTED[name]["hasThumbnail"]
    if thumbnail:
        with Image.open(io.BytesIO(thumbnail)) as thumb:
            assert thumb.size == (80, 60)


@pytest.mark.parametrize("name", [n for n in VALID_IMAGES if EXPECTED[n]["type"] == "jpeg"])
def test_jpeg_containers(name: str) -> None:
    """The APPn/COM segments in the file match the container list (by marker)."""
    labels = {
        "APP0": 0xE0,
        "APP1:exif": 0xE1,
        "APP1:xmp": 0xE1,
        "APP2:icc": 0xE2,
        "APP13:iptc": 0xED,
        "COM": 0xFE,
    }
    expected = [labels[c] for c in EXPECTED[name]["containers"]]
    assert _jpeg_app_markers((IMAGES_DIR / name).read_bytes()) == expected


def test_icc_profile_is_present() -> None:
    with Image.open(IMAGES_DIR / "with_icc.jpg") as img:
        assert img.info.get("icc_profile", b"")[36:40] == b"acsp"  # ICC signature


def test_png_text_chunks() -> None:
    with Image.open(IMAGES_DIR / "text_chunks.png") as img:
        img.load()
        assert img.text["Author"] == "Test User"
        assert img.text["Comment"] == "private note"


@pytest.mark.parametrize("name", sorted(EXPECTED))
def test_trailer_flag(name: str) -> None:
    data = (IMAGES_DIR / name).read_bytes()
    assert data.endswith(TRAILER) == EXPECTED[name]["trailer"]


def test_trailer_files_end_with_secret() -> None:
    for name in ("jpeg_trailer.jpg", "png_trailer.png"):
        assert (IMAGES_DIR / name).read_bytes().endswith(TRAILER)


def test_broken_files_are_marked_invalid() -> None:
    invalid = {name for name, info in EXPECTED.items() if not info["valid"]}
    assert invalid == {"truncated.jpg", "garbage.jpg", "bad_length.jpg", "not_image.txt"}


def test_png_as_jpg_is_really_png() -> None:
    assert EXPECTED["png_as_jpg.jpg"]["type"] == "png"
    assert (IMAGES_DIR / "png_as_jpg.jpg").read_bytes() == (IMAGES_DIR / "clean.png").read_bytes()


def test_total_size_under_2_mb() -> None:
    total = sum(p.stat().st_size for p in IMAGES_DIR.iterdir() if p.is_file())
    assert total < MAX_TOTAL_BYTES
