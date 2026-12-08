"""detect_type: by magic bytes only, never by file name."""

from __future__ import annotations

import pytest
from conftest import EXPECTED, fixture_bytes

from metascrub_cli.filetype import detect_type


@pytest.mark.parametrize("name", sorted(EXPECTED))
def test_fixture_types_match_expected(name: str) -> None:
    assert detect_type(fixture_bytes(name)) == EXPECTED[name]["type"]


@pytest.mark.parametrize(
    ("head", "expected"),
    [
        (b"\xff\xd8\xff\xe0" + b"\0" * 8, "jpeg"),
        (b"\x89PNG\r\n\x1a\n" + b"\0" * 4, "png"),
        (b"RIFF\0\0\0\0WEBPVP8 ", "webp"),
        (b"GIF89a" + b"\0" * 6, "gif"),
        (b"GIF87a" + b"\0" * 6, "gif"),
        (b"II*\0" + b"\0" * 8, "tiff"),
        (b"MM\0*" + b"\0" * 8, "tiff"),
        (b"\0\0\0\x18ftypheic", "heic"),
        (b"\0\0\0\x18ftypmif1", "heic"),
        (b"\0\0\0\x18ftypavif", "avif"),
        (b"\0\0\0\x18ftypisom", "unknown"),
        (b"\xff\xd8\xff", "unknown"),  # shorter than 12 bytes
        (b"", "unknown"),
        (b"hello world, not an image", "unknown"),
    ],
)
def test_magic_bytes(head: bytes, expected: str) -> None:
    assert detect_type(head) == expected


def test_non_bytes_input_is_unknown() -> None:
    assert detect_type("not bytes") == "unknown"  # type: ignore[arg-type]
