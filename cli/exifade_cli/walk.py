"""Format walkers: list the full structure of a JPEG, PNG or WebP file, every byte
accounted for (port of web/src/core/walk.js).

Shared by the container scanner (reading) and the strippers (cleaning), so both always
agree on the file layout. Input is untrusted: every read is bounds-checked, loops are
capped, and bad input sets ``malformed`` (with a note) instead of raising.
"""

from __future__ import annotations

from dataclasses import dataclass, field

MAX_STRUCTURES = 10_000

XMP_NAMESPACE = b"http://ns.adobe.com/xap/1.0/\x00"
PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"


@dataclass
class Part:
    """One piece of the file. Parts are contiguous and in file order."""

    kind: str  # marker | fill | segment | entropy | signature | header | chunk
    label: str
    offset: int
    length: int
    data_offset: int
    data_length: int
    marker: int | None = None  # JPEG: second marker byte
    type: str | None = None  # PNG/WebP: chunk type (FourCC)


@dataclass
class Trailer:
    """Bytes after the end of the image."""

    offset: int
    length: int


@dataclass
class Walk:
    """The result of walking one file."""

    format: str
    parts: list[Part] = field(default_factory=list)
    trailer: Trailer | None = None
    malformed: bool = False
    notes: list[str] = field(default_factory=list)

    def fail(self, note: str) -> None:
        self.malformed = True
        self.notes.append(note)


def u16be(b: bytes, o: int) -> int:
    return (b[o] << 8) | b[o + 1]


def u32be(b: bytes, o: int) -> int:
    return (b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]


def u32le(b: bytes, o: int) -> int:
    return b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)


def has_at(data: bytes, offset: int, expected: bytes) -> bool:
    """True if ``expected`` is at ``offset`` (bounds-checked)."""
    if offset < 0 or offset + len(expected) > len(data):
        return False
    return data[offset : offset + len(expected)] == expected


def four_cc(data: bytes, offset: int) -> str:
    return data[offset : offset + 4].decode("latin-1")


# ---------------------------------------------------------------- JPEG

JPEG_NAMES = {
    0xC4: "DHT",
    0xC8: "JPG",
    0xCC: "DAC",
    0xDA: "SOS",
    0xDB: "DQT",
    0xDC: "DNL",
    0xDD: "DRI",
    0xDE: "DHP",
    0xDF: "EXP",
    0xFE: "COM",
}


def jpeg_label(data: bytes, marker: int, data_offset: int) -> str:
    """A readable label for a JPEG marker, the same as the web ('APP1:exif', …)."""
    if marker == 0xE1 and has_at(data, data_offset, b"Exif\x00\x00"):
        return "APP1:exif"
    if marker == 0xE1 and has_at(data, data_offset, XMP_NAMESPACE):
        return "APP1:xmp"
    if marker == 0xE2 and has_at(data, data_offset, b"ICC_PROFILE\x00"):
        return "APP2:icc"
    if marker == 0xED and has_at(data, data_offset, b"Photoshop 3.0\x00"):
        return "APP13:iptc"
    if 0xE0 <= marker <= 0xEF:
        return f"APP{marker - 0xE0}"
    if marker in JPEG_NAMES:
        return JPEG_NAMES[marker]
    if 0xC0 <= marker <= 0xCF:
        return f"SOF{marker - 0xC0}"
    if 0xF0 <= marker <= 0xFD:
        return f"JPG{marker - 0xF0}"
    return f"FF{marker:02X}"


def is_jpeg_metadata_marker(marker: int | None) -> bool:
    """True for APP0-APP15 and COM, the segments that can hold metadata."""
    return marker is not None and (0xE0 <= marker <= 0xEF or marker == 0xFE)


def _find_marker_after_scan(data: bytes, start: int) -> int:
    """Offset of the next real marker in entropy-coded data, or -1.

    In scan data a literal 0xFF is written as FF 00, and FF D0-D7 are restart markers.
    """
    i = data.find(b"\xff", start)
    while i != -1 and i + 1 < len(data):
        nxt = data[i + 1]
        if not (nxt == 0x00 or 0xD0 <= nxt <= 0xD7 or nxt == 0xFF):
            return i
        i = data.find(b"\xff", i + 1)
    return -1


def walk_jpeg(data: bytes) -> Walk:
    """Walk a JPEG: FF D8, segments, SOS + scan data, EOI."""
    w = Walk("jpeg")
    parts = w.parts
    if len(data) < 2 or data[0] != 0xFF or data[1] != 0xD8:
        w.fail("JPEG does not start with the start-of-image marker")
        return w
    parts.append(Part("marker", "SOI", 0, 2, 2, 0, marker=0xD8))

    pos = 2
    for _ in range(MAX_STRUCTURES):
        if pos + 2 > len(data):
            w.fail("JPEG ends before the end-of-image marker")
            return w
        if data[pos] != 0xFF:
            w.fail(f"Expected a JPEG marker at offset {pos}")
            return w
        marker = data[pos + 1]
        if marker == 0xFF:
            parts.append(Part("fill", "fill", pos, 1, pos + 1, 0))
            pos += 1
            continue
        if marker == 0xD9:
            parts.append(Part("marker", "EOI", pos, 2, pos + 2, 0, marker=marker))
            end = pos + 2
            if end < len(data):
                w.trailer = Trailer(end, len(data) - end)
            return w
        if marker == 0x01 or 0xD0 <= marker <= 0xD7:
            label = "TEM" if marker == 0x01 else f"RST{marker - 0xD0}"
            parts.append(Part("marker", label, pos, 2, pos + 2, 0, marker=marker))
            pos += 2
            continue
        if pos + 4 > len(data):
            w.fail("JPEG segment header is cut off")
            return w
        length = u16be(data, pos + 2)
        end = pos + 2 + length
        if length < 2 or end > len(data):
            w.fail(
                f"JPEG segment FF{marker:X} at offset {pos} has length {length}, "
                "which runs past the end of the file"
            )
            return w
        parts.append(
            Part(
                "segment",
                jpeg_label(data, marker, pos + 4),
                pos,
                2 + length,
                pos + 4,
                length - 2,
                marker=marker,
            )
        )
        if marker == 0xDA:
            nxt = _find_marker_after_scan(data, end)
            if nxt == -1:
                w.fail("JPEG image data is cut off (no end-of-image marker)")
                return w
            if nxt > end:
                parts.append(Part("entropy", "scan data", end, nxt - end, end, nxt - end))
            pos = nxt
        else:
            pos = end
    w.fail(f"Stopped after {MAX_STRUCTURES} JPEG segments")
    return w


# ---------------------------------------------------------------- PNG


def walk_png(data: bytes) -> Walk:
    """Walk a PNG: signature, then [length][type][data][CRC] chunks until IEND."""
    w = Walk("png")
    if len(data) < 8 or data[:8] != PNG_SIGNATURE:
        w.fail("PNG signature is missing")
        return w
    w.parts.append(Part("signature", "PNG signature", 0, 8, 0, 8))

    pos = 8
    for _ in range(MAX_STRUCTURES):
        if pos + 12 > len(data):
            w.fail("PNG ends before the IEND chunk")
            return w
        length = u32be(data, pos)
        ctype = four_cc(data, pos + 4)
        end = pos + 12 + length
        if end > len(data):
            w.fail(f'PNG chunk "{ctype}" at offset {pos} runs past the end of the file')
            return w
        w.parts.append(Part("chunk", f"PNG:{ctype}", pos, 12 + length, pos + 8, length, type=ctype))
        if ctype == "IEND":
            if end < len(data):
                w.trailer = Trailer(end, len(data) - end)
            return w
        pos = end
    w.fail(f"Stopped after {MAX_STRUCTURES} PNG chunks")
    return w


# ---------------------------------------------------------------- WebP


def walk_webp(data: bytes) -> Walk:
    """Walk a WebP: RIFF header, then [FourCC][LE size][data] chunks padded to even."""
    w = Walk("webp")
    if len(data) < 12 or not has_at(data, 0, b"RIFF") or not has_at(data, 8, b"WEBP"):
        w.fail("Not a RIFF/WEBP file")
        return w
    riff_end = 8 + u32le(data, 4)
    limit = riff_end
    if riff_end < 12:
        w.fail("WebP RIFF size is too small")
        return w
    if riff_end > len(data):
        w.fail("WebP RIFF size is larger than the file")
        limit = len(data)
    elif riff_end < len(data):
        w.trailer = Trailer(riff_end, len(data) - riff_end)
    w.parts.append(Part("header", "RIFF header", 0, 12, 12, 0))

    pos = 12
    for count in range(MAX_STRUCTURES):
        if pos >= limit:
            if count == 0:
                w.fail("WebP file has no chunks")
            return w
        if pos + 8 > limit:
            w.fail("WebP chunk header is cut off")
            return w
        ctype = four_cc(data, pos)
        size = u32le(data, pos + 4)
        data_end = pos + 8 + size
        if data_end > limit:
            w.fail(f'WebP chunk "{ctype}" at offset {pos} runs past the end of the file')
            return w
        pad = 1 if size & 1 and data_end < limit else 0
        w.parts.append(
            Part("chunk", f"WEBP:{ctype}", pos, 8 + size + pad, pos + 8, size, type=ctype)
        )
        pos = data_end + (size & 1)
    w.fail(f"Stopped after {MAX_STRUCTURES} WebP chunks")
    return w


WALKERS = {"jpeg": walk_jpeg, "png": walk_png, "webp": walk_webp}


def walk(data: bytes, ftype: str) -> Walk | None:
    """Walk any supported format; None for formats without a walker. Never raises."""
    walker = WALKERS.get(ftype)
    if walker is None:
        return None
    try:
        return walker(data)
    except Exception as err:  # last line of defence: every read is bounds-checked
        result = Walk(ftype)
        result.fail(f"Walker error: {err}")
        return result
