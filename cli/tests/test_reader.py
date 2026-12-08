"""read_metadata: the same fields, GPS, thumbnail and orientation as expected.json."""

from __future__ import annotations

import math
import struct
import zlib

import pytest
from conftest import EXPECTED, fixture_bytes

from metascrub_cli.reader import canonical_key, read_metadata


def _value(name: str, key: str):
    result = read_metadata(fixture_bytes(name))
    for field in result.fields:
        if field.key == key:
            return field.value
    raise AssertionError(f"{name} has no field {key}")


@pytest.mark.parametrize("name", sorted(EXPECTED))
def test_reader_matches_expected(name: str) -> None:
    info = EXPECTED[name]
    result = read_metadata(fixture_bytes(name))
    assert result.type == info["type"]
    assert result.containers == info["containers"]
    assert (result.gps is not None) == info["hasGps"]
    if info["gps"]:
        assert result.gps is not None
        assert math.isclose(result.gps.latitude, info["gps"]["lat"], abs_tol=1e-4)
        assert math.isclose(result.gps.longitude, info["gps"]["lon"], abs_tol=1e-4)
    assert result.has_thumbnail == info["hasThumbnail"]
    assert result.orientation == info["orientation"]
    for key, expected in info["fields"].items():
        assert _value(name, key) == expected, key


def test_bad_files_are_not_ok() -> None:
    for name, error in [
        ("garbage.jpg", "unsupported"),
        ("not_image.txt", "unsupported"),
        ("bad_length.jpg", "corrupt"),
    ]:
        result = read_metadata(fixture_bytes(name))
        assert not result.ok and result.error == error, name


def test_truncated_jpeg_is_read_but_marked_damaged() -> None:
    result = read_metadata(fixture_bytes("truncated.jpg"))
    assert result.ok and result.malformed and result.gps is not None


def test_thumbnail_size_and_bytes() -> None:
    result = read_metadata(fixture_bytes("gps_full.jpg"))
    assert result.thumbnail_bytes == 2149
    assert result.thumbnail_data is not None and result.thumbnail_data[:2] == b"\xff\xd8"


def test_gps_altitude() -> None:
    result = read_metadata(fixture_bytes("gps_full.jpg"))
    assert result.gps is not None and result.gps.altitude == 35


def test_canonical_keys() -> None:
    assert canonical_key("exif", "SerialNumber") == "BodySerialNumber"
    assert canonical_key("iptc", "Byline") == "By-line"
    assert canonical_key("comment", "COM") == "Comment"
    assert canonical_key("xmp", "dc:creator") == "creator"
    assert canonical_key("ifd0", "Make") == "Make"


def test_display_texts() -> None:
    fields = {f.key: f for f in read_metadata(fixture_bytes("gps_full.jpg")).fields}
    assert fields["DateTimeOriginal"].display == "2024-05-01 14:32:10"
    assert fields["GPSLatitude"].display == "48° 51′ 30.24″"
    assert fields["GPSVersionID"].display == "2.3.0.0"
    assert fields["GPSTimeStamp"].display == "12:32:10"


def _png(*chunks: tuple[bytes, bytes]) -> bytes:
    def chunk(ctype: bytes, data: bytes) -> bytes:
        crc = zlib.crc32(ctype + data) & 0xFFFFFFFF
        return struct.pack(">I", len(data)) + ctype + data + struct.pack(">I", crc)

    ihdr = struct.pack(">IIBBBBB", 1, 1, 8, 0, 0, 0, 0)
    idat = zlib.compress(b"\x00\x00")
    body = b"".join(chunk(t, d) for t, d in chunks)
    return (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", ihdr)
        + body
        + chunk(b"IDAT", idat)
        + chunk(b"IEND", b"")
    )


def test_ztxt_is_decompressed() -> None:
    data = _png((b"zTXt", b"Author\x00\x00" + zlib.compress(b"Fake Person")))
    fields = {f.key: f for f in read_metadata(data).fields}
    assert fields["Author"].value == "Fake Person"
    assert fields["Author"].source == "png-text"


def test_compressed_itxt_is_decompressed() -> None:
    payload = b"Comment\x00\x01\x00en\x00\x00" + zlib.compress("café note".encode())
    fields = {f.key: f for f in read_metadata(_png((b"iTXt", payload))).fields}
    assert fields["Comment"].value == "café note"
