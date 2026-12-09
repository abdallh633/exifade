"""The smallest EXIF that keeps a photo upright: one Orientation tag, nothing else
(port of web/src/core/strip/orientation.js)."""

from __future__ import annotations

import struct

from ..walk import walk

ORIENTATION_TAG = 0x0112
SHORT = 3
EXIF_LABELS = {"APP1:exif", "PNG:eXIf", "WEBP:EXIF"}


def build_orientation_tiff(orientation: int) -> bytes:
    """26 bytes of big-endian TIFF: header, one IFD with one Orientation entry."""
    if not isinstance(orientation, int) or not 1 <= orientation <= 8:
        raise ValueError(f"Orientation must be an integer from 1 to 8, got {orientation}")
    return b"MM\x00\x2a" + struct.pack(
        ">IHHHIHHI", 8, 1, ORIENTATION_TAG, SHORT, 1, orientation, 0, 0
    )


def build_orientation_app1(orientation: int) -> bytes:
    """A complete JPEG APP1 segment: FF E1, length 34, "Exif\\0\\0", the TIFF (36 bytes)."""
    tiff = build_orientation_tiff(orientation)
    return b"\xff\xe1" + struct.pack(">H", 2 + 6 + len(tiff)) + b"Exif\x00\x00" + tiff


def minimal_orientation_value(data: bytes) -> int | None:
    """The orientation if ``data`` is exactly our minimal TIFF, else None."""
    if len(data) != 26:
        return None
    value = (data[18] << 8) | data[19]
    if not 1 <= value <= 8:
        return None
    return value if bytes(data) == build_orientation_tiff(value) else None


def read_tiff_orientation(tiff: bytes) -> int | None:
    """Read IFD0 Orientation from TIFF bytes; bounds-checked, None when odd."""
    if len(tiff) < 8 or tiff[:2] not in (b"II", b"MM"):
        return None
    e = "<" if tiff[:2] == b"II" else ">"

    def u16(o: int) -> int:
        return struct.unpack_from(e + "H", tiff, o)[0]

    def u32(o: int) -> int:
        return struct.unpack_from(e + "I", tiff, o)[0]

    if u16(2) != 42:
        return None
    ifd = u32(4)
    if ifd + 2 > len(tiff):
        return None
    count = min(u16(ifd), (len(tiff) - ifd - 2) // 12)
    for i in range(count):
        entry = ifd + 2 + i * 12
        if u16(entry) != ORIENTATION_TAG:
            continue
        if u16(entry + 2) != SHORT or u32(entry + 4) < 1:
            return None
        value = u16(entry + 8)
        return value if 1 <= value <= 8 else None
    return None


def detect_orientation(data: bytes, ftype: str) -> int | None:
    """The orientation stored in a file's EXIF block, without the full reader."""
    layout = walk(data, ftype)
    if layout is None:
        return None
    block = next((p for p in layout.parts if p.label in EXIF_LABELS), None)
    if block is None:
        return None
    body = data[block.data_offset : block.data_offset + block.data_length]
    if body.startswith(b"Exif\x00\x00"):
        body = body[6:]
    return read_tiff_orientation(body)
