"""Lossless stripping: options, idempotence, salvage, bad input, PNG CRCs."""

from __future__ import annotations

import struct
import zlib

import pytest
from conftest import EXPECTED, STRIPPED_DIR, fixture_bytes

from metascrub_cli.reader import read_metadata
from metascrub_cli.rules import load_rules
from metascrub_cli.strip import SALVAGE_WARNING, strip_metadata
from metascrub_cli.strip.orientation import build_orientation_app1, build_orientation_tiff
from metascrub_cli.verify import verify_clean
from metascrub_cli.walk import walk_jpeg, walk_png

RULES = load_rules()
VALID = [n for n, i in EXPECTED.items() if i["valid"]]


@pytest.mark.parametrize("name", VALID)
def test_strip_is_idempotent(name: str) -> None:
    once = strip_metadata(fixture_bytes(name))
    twice = strip_metadata(once.data or b"")
    assert twice.ok and twice.data == once.data
    assert twice.removed == []


@pytest.mark.parametrize("name", VALID)
def test_input_is_not_modified_and_output_verifies(name: str) -> None:
    original = bytearray(fixture_bytes(name))
    copy = bytes(original)
    result = strip_metadata(original)
    assert bytes(original) == copy
    assert result.ok and result.method == "lossless"
    assert verify_clean(result.data or b"", RULES).clean


def test_orientation_kept_by_default() -> None:
    result = strip_metadata(fixture_bytes("orientation_6.jpg"))
    assert build_orientation_app1(6) in (result.data or b"")
    assert read_metadata(result.data or b"").orientation == 6
    assert any(k.label == "orientation" for k in result.kept)


def test_orientation_dropped_when_asked() -> None:
    result = strip_metadata(fixture_bytes("orientation_6.jpg"), keep_orientation=False)
    assert read_metadata(result.data or b"").orientation is None
    assert b"Exif" not in (result.data or b"")


def test_icc_kept_or_dropped() -> None:
    kept = strip_metadata(fixture_bytes("with_icc.jpg"))
    dropped = strip_metadata(fixture_bytes("with_icc.jpg"), keep_color_profile=False)
    assert "APP2:icc" in read_metadata(kept.data or b"").containers
    assert "APP2:icc" not in read_metadata(dropped.data or b"").containers
    assert any(r.label == "APP2:icc" for r in dropped.removed)


def test_salvage_of_truncated_jpeg() -> None:
    data = fixture_bytes("truncated.jpg")
    result = strip_metadata(data)
    assert result.ok and result.method == "lossless-partial"
    assert result.warnings == [SALVAGE_WARNING]
    out = result.data or b""
    assert out.endswith(b"\xff\xd9")
    assert read_metadata(out).gps is None
    assert verify_clean(out, RULES).clean
    # Everything from the first DQT on is the original bytes, unchanged (the embedded
    # thumbnail has its own DQT, so ask the walker where the image's DQT is).
    dqt = next(p.offset for p in walk_jpeg(data).parts if p.label == "DQT")
    assert out.endswith(data[dqt:] + b"\xff\xd9")
    assert out == (STRIPPED_DIR / "truncated.jpg").read_bytes()


@pytest.mark.parametrize(
    ("name", "error"),
    [
        ("bad_length.jpg", "malformed"),
        ("garbage.jpg", "unsupported"),
        ("not_image.txt", "unsupported"),
    ],
)
def test_bad_files_give_errors(name: str, error: str) -> None:
    result = strip_metadata(fixture_bytes(name))
    assert not result.ok and result.error == error and result.data is None


def test_cut_inside_a_header_segment_is_malformed() -> None:
    data = fixture_bytes("clean.jpg")
    dqt = data.index(b"\xff\xdb")
    assert strip_metadata(data[: dqt + 10]).error == "malformed"


def test_other_types_are_unsupported_in_the_cli() -> None:
    heic = b"\0\0\0\x18ftypheic" + b"\0" * 20
    result = strip_metadata(heic)
    assert result.error == "unsupported" and "losslessly" in (result.message or "")


@pytest.mark.parametrize("name", ["text_chunks.png", "png_trailer.png", "clean.png"])
def test_png_crcs_are_valid(name: str) -> None:
    out = strip_metadata(fixture_bytes(name)).data or b""
    layout = walk_png(out)
    assert not layout.malformed
    for part in layout.parts[1:]:
        body = out[part.offset + 4 : part.offset + 8 + part.data_length]
        (crc,) = struct.unpack(
            ">I", out[part.offset + 8 + part.data_length : part.offset + part.length]
        )
        assert crc == zlib.crc32(body) & 0xFFFFFFFF


def test_png_orientation_is_written_before_idat() -> None:
    # A PNG whose eXIf says orientation 6 keeps only a minimal eXIf, before IDAT.
    data = fixture_bytes("clean.png")
    result = strip_metadata(data, orientation=6)
    out = result.data or b""
    assert out.index(b"eXIf") < out.index(b"IDAT")
    assert build_orientation_tiff(6) in out
    assert verify_clean(out, RULES).clean


def test_webp_flags_and_riff_size() -> None:
    out = strip_metadata(fixture_bytes("exif.webp")).data or b""
    assert struct.unpack("<I", out[4:8])[0] == len(out) - 8
    assert b"EXIF" not in out and b"XMP " not in out
