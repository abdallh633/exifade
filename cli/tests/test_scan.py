"""scan_containers / walkers: same labels and trailers as the website (expected.json)."""

from __future__ import annotations

import pytest
from conftest import EXPECTED, fixture_bytes

from metascrub_cli.filetype import detect_type
from metascrub_cli.scan import scan_containers
from metascrub_cli.walk import MAX_STRUCTURES, walk, walk_jpeg, walk_png, walk_webp


@pytest.mark.parametrize("name", sorted(EXPECTED))
def test_containers_and_trailer_match_expected(name: str) -> None:
    data = fixture_bytes(name)
    result = scan_containers(data, detect_type(data))
    assert result.containers == EXPECTED[name]["containers"]
    assert (result.trailer is not None) == EXPECTED[name]["trailer"]


@pytest.mark.parametrize("name", ["jpeg_trailer.jpg", "png_trailer.png"])
def test_trailer_is_the_19_secret_bytes(name: str) -> None:
    data = fixture_bytes(name)
    trailer = scan_containers(data, detect_type(data)).trailer
    assert trailer is not None
    assert data[trailer.offset : trailer.offset + trailer.length] == b"SECRET-TRAILER-DATA"


@pytest.mark.parametrize("name", [n for n, i in EXPECTED.items() if i["valid"]])
def test_walk_parts_are_contiguous(name: str) -> None:
    data = fixture_bytes(name)
    layout = walk(data, detect_type(data))
    assert layout is not None and not layout.malformed
    pos = 0
    for part in layout.parts:
        assert part.offset == pos
        pos += part.length
    end = layout.trailer.offset if layout.trailer else len(data)
    assert pos == end


def test_damaged_files_are_malformed_not_errors() -> None:
    assert walk_jpeg(fixture_bytes("truncated.jpg")).malformed
    assert walk_jpeg(fixture_bytes("bad_length.jpg")).malformed
    assert walk_jpeg(b"").malformed
    assert walk_png(b"\x89PNG\r\n\x1a\n" + b"\0\0\0\x10IHDR").malformed
    assert walk_webp(b"RIFF\xff\xff\xff\xffWEBP").malformed


def test_unknown_type_has_no_walker() -> None:
    assert walk(b"GIF89a......", "gif") is None
    result = scan_containers(b"GIF89a......", "gif")
    assert result.containers == [] and "not supported" in result.notes[0]


def test_structure_loop_is_capped() -> None:
    # 20,000 empty COM segments: the walker must stop at the cap, not run forever.
    data = b"\xff\xd8" + b"\xff\xfe\x00\x02" * (MAX_STRUCTURES * 2)
    layout = walk_jpeg(data)
    assert layout.malformed
    assert "Stopped after" in layout.notes[-1]
