"""Lossless PNG stripper (port of web/src/core/strip/png.js): copies the allowed chunks
byte for byte with their original CRC. IDAT is never touched."""

from __future__ import annotations

import struct

from ..crc32 import crc32
from ..walk import PNG_SIGNATURE, walk_png
from .common import (
    KEEP_REASONS,
    FormatStripOptions,
    FormatStripResult,
    KeptItem,
    RemovedItem,
    add_kept,
    add_removed,
    require_well_formed,
    wanted_orientation,
)
from .orientation import build_orientation_tiff, minimal_orientation_value

IMAGE_CHUNKS = {"IHDR", "PLTE", "IDAT", "IEND"}
COLOUR_CHUNKS = {"tRNS", "gAMA", "cHRM", "sRGB", "sBIT", "pHYs", "bKGD"}
ANIMATION_CHUNKS = {"acTL", "fcTL", "fdAT"}


def build_png_chunk(ctype: str, data: bytes) -> bytes:
    """length, type, data, CRC-32 of type + data."""
    body = ctype.encode("latin-1") + data
    return struct.pack(">I", len(data)) + body + struct.pack(">I", crc32(body))


def strip_png(data: bytes, options: FormatStripOptions) -> FormatStripResult:
    """Strip metadata from a PNG without re-encoding."""
    layout = walk_png(data)
    require_well_formed(layout)

    out: list[bytes] = [PNG_SIGNATURE]
    removed: list[RemovedItem] = []
    kept: list[KeptItem] = []
    orientation = wanted_orientation(options)
    orientation_done = orientation is None

    for part in layout.parts:
        if part.kind != "chunk":
            continue
        ctype = part.type or ""
        piece = data[part.offset : part.offset + part.length]

        if not orientation_done and ctype == "eXIf":
            body = data[part.data_offset : part.data_offset + part.data_length]
            if minimal_orientation_value(body) == orientation:
                out.append(piece)
                add_kept(kept, "orientation", KEEP_REASONS["orientation"])
                orientation_done = True
                continue
        if not orientation_done and ctype == "IDAT":
            assert orientation is not None
            out.append(build_png_chunk("eXIf", build_orientation_tiff(orientation)))
            add_kept(kept, "orientation", KEEP_REASONS["orientation"])
            orientation_done = True

        if ctype in IMAGE_CHUNKS:
            out.append(piece)
        elif ctype in COLOUR_CHUNKS:
            out.append(piece)
            add_kept(kept, part.label, KEEP_REASONS["pngColour"])
        elif ctype in ANIMATION_CHUNKS:
            out.append(piece)
            add_kept(kept, part.label, KEEP_REASONS["pngAnimation"])
        elif ctype == "iCCP" and options.keep_color_profile:
            out.append(piece)
            add_kept(kept, part.label, KEEP_REASONS["icc"])
        else:
            add_removed(removed, part.label, part.length)

    if layout.trailer:
        add_removed(removed, "trailer", layout.trailer.length)
    return FormatStripResult(b"".join(out), removed, kept, [])
