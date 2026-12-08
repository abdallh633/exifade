"""Hostile input: XML bombs, zip bombs, impossible EXIF counts, random damage."""

from __future__ import annotations

import random
import struct
import time
import zlib

import pytest
from conftest import fixture_bytes

from metascrub_cli.reader import MAX_INFLATED_BYTES, read_metadata
from metascrub_cli.rules import load_rules
from metascrub_cli.strip import strip_metadata
from metascrub_cli.verify import verify_clean

RULES = load_rules()


def _jpeg_with_app1(payload: bytes) -> bytes:
    clean = fixture_bytes("clean.jpg")
    segment = b"\xff\xe1" + struct.pack(">H", len(payload) + 2) + payload
    return clean[:2] + segment + clean[2:]


def _png_with(ctype: bytes, data: bytes) -> bytes:
    clean = fixture_bytes("clean.png")
    crc = zlib.crc32(ctype + data) & 0xFFFFFFFF
    chunk = struct.pack(">I", len(data)) + ctype + data + struct.pack(">I", crc)
    return clean[:33] + chunk + clean[33:]  # after the signature and IHDR


BILLION_LAUGHS = b"""<?xml version="1.0"?>
<!DOCTYPE lolz [
 <!ENTITY lol "lol">
 <!ENTITY lol2 "&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;&lol;">
 <!ENTITY lol3 "&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;&lol2;">
 <!ENTITY lol4 "&lol3;&lol3;&lol3;&lol3;&lol3;&lol3;&lol3;&lol3;&lol3;&lol3;">
 <!ENTITY lol5 "&lol4;&lol4;&lol4;&lol4;&lol4;&lol4;&lol4;&lol4;&lol4;&lol4;">
 <!ENTITY lol6 "&lol5;&lol5;&lol5;&lol5;&lol5;&lol5;&lol5;&lol5;&lol5;&lol5;">
 <!ENTITY lol7 "&lol6;&lol6;&lol6;&lol6;&lol6;&lol6;&lol6;&lol6;&lol6;&lol6;">
 <!ENTITY lol8 "&lol7;&lol7;&lol7;&lol7;&lol7;&lol7;&lol7;&lol7;&lol7;&lol7;">
 <!ENTITY lol9 "&lol8;&lol8;&lol8;&lol8;&lol8;&lol8;&lol8;&lol8;&lol8;&lol8;">
]>
<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF
 xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description
 xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:creator>&lol9;</dc:creator>
</rdf:Description></rdf:RDF></x:xmpmeta>"""

EXTERNAL_ENTITY = b"""<!DOCTYPE x [<!ENTITY ext SYSTEM "file:///etc/passwd">]>
<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF
 xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#"><rdf:Description
 xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:creator>&ext;</dc:creator>
</rdf:Description></rdf:RDF></x:xmpmeta>"""


@pytest.mark.parametrize("xml", [BILLION_LAUGHS, EXTERNAL_ENTITY], ids=["bomb", "external"])
def test_xmp_entities_are_never_expanded(xml: bytes) -> None:
    data = _jpeg_with_app1(b"http://ns.adobe.com/xap/1.0/\x00" + xml)
    start = time.perf_counter()
    result = read_metadata(data)
    assert time.perf_counter() - start < 1
    assert result.ok
    assert not any(f.source == "xmp" for f in result.fields)
    assert any("unsafe XML" in n for n in result.notes)
    # The file is still cleaned: the XMP segment is dropped without being parsed.
    cleaned = strip_metadata(data)
    assert cleaned.ok and verify_clean(cleaned.data or b"", RULES).clean


def test_ztxt_zip_bomb_is_capped() -> None:
    bomb = zlib.compress(b"A" * (50 * 1024 * 1024), 9)  # 50 MB of text in ~50 KB
    assert len(bomb) < 100_000
    data = _png_with(b"zTXt", b"Comment\x00\x00" + bomb)
    start = time.perf_counter()
    result = read_metadata(data)
    assert time.perf_counter() - start < 2
    comment = next(f for f in result.fields if f.key == "Comment")
    assert len(comment.value) <= MAX_INFLATED_BYTES
    assert any("cut" in n for n in result.notes)


def _impossible_count_exif() -> bytes:
    # IFD0 with one ASCII entry that claims 4 billion characters at offset 26.
    tiff = b"MM\x00\x2a" + struct.pack(">I", 8)
    tiff += struct.pack(">H", 1) + struct.pack(">HHII", 0x010F, 2, 0xFFFFFFF0, 26)
    tiff += struct.pack(">I", 0) + b"FakeCam\x00"
    return b"Exif\x00\x00" + tiff


def test_impossible_exif_count_is_fast() -> None:
    data = _jpeg_with_app1(_impossible_count_exif())
    start = time.perf_counter()
    result = read_metadata(data)
    elapsed = time.perf_counter() - start
    assert elapsed < 0.2, elapsed
    assert result.malformed
    assert any("Damaged EXIF" in n for n in result.notes)
    assert strip_metadata(data).ok


@pytest.mark.parametrize("name", ["gps_full.jpg", "text_chunks.png", "exif.webp"])
def test_byte_flip_fuzz(name: str) -> None:
    """200 rounds of random damage: no exception, no hang, and a "clean" output is clean."""
    original = fixture_bytes(name)
    rng = random.Random(f"metascrub-{name}")
    for _ in range(200):
        data = bytearray(original)
        for _ in range(rng.randint(1, 12)):
            data[rng.randrange(len(data))] = rng.randrange(256)
        if rng.random() < 0.2:
            data = data[: rng.randrange(len(data))]
        start = time.perf_counter()
        read_metadata(bytes(data))
        result = strip_metadata(bytes(data))
        if result.ok:
            verify_clean(result.data or b"", RULES)
        assert time.perf_counter() - start < 1.0
