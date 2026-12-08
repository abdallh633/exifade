"""Lossless WebP stripper (port of web/src/core/strip/webp.js): copies the image chunks,
drops EXIF/XMP/unknown chunks, fixes the VP8X flags and the RIFF size."""

from __future__ import annotations

import struct

from ..walk import walk_webp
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

IMAGE_CHUNKS = {"VP8 ", "VP8L", "VP8X", "ALPH", "ANIM", "ANMF"}
VP8X_FLAGS = {"animation": 0x02, "xmp": 0x04, "exif": 0x08, "alpha": 0x10, "icc": 0x20}
NO_VP8X_WARNING = (
    "This simple WebP has no extended header, so the rotation value could not be kept. "
    "Most WebP files are already stored upright."
)


def build_webp_chunk(ctype: str, data: bytes) -> bytes:
    """FourCC, LE size, data, and a 0 pad byte when the size is odd."""
    return ctype.encode("latin-1") + struct.pack("<I", len(data)) + data + b"\x00" * (len(data) & 1)


def strip_webp(data: bytes, options: FormatStripOptions) -> FormatStripResult:
    """Strip metadata from a WebP without re-encoding."""
    layout = walk_webp(data)
    require_well_formed(layout)

    removed: list[RemovedItem] = []
    kept: list[KeptItem] = []
    warnings: list[str] = []
    chunks = [p for p in layout.parts if p.kind == "chunk"]
    vp8x = next((c for c in chunks if c.type == "VP8X" and c.data_length >= 1), None)
    orientation = wanted_orientation(options)

    body: list[bytes] = []
    own_orientation_chunk: bytes | None = None
    icc_kept = False
    vp8x_index = -1

    for chunk in chunks:
        ctype = chunk.type or ""
        piece = data[chunk.offset : chunk.offset + chunk.length]
        needs_pad = chunk.data_length & 1 and chunk.length == 8 + chunk.data_length

        if ctype == "EXIF" and orientation is not None and vp8x is not None:
            payload = data[chunk.data_offset : chunk.data_offset + chunk.data_length]
            if minimal_orientation_value(payload) == orientation and own_orientation_chunk is None:
                own_orientation_chunk = piece
                continue
        if ctype in IMAGE_CHUNKS or (ctype == "ICCP" and options.keep_color_profile):
            if ctype == "VP8X":
                vp8x_index = len(body)
            if ctype == "ICCP":
                icc_kept = True
                add_kept(kept, chunk.label, KEEP_REASONS["icc"])
            body.append(piece)
            if needs_pad:
                body.append(b"\x00")
        else:
            add_removed(removed, chunk.label, chunk.length)

    orientation_chunk = None
    if orientation is not None:
        if vp8x is not None:
            orientation_chunk = own_orientation_chunk or build_webp_chunk(
                "EXIF", build_orientation_tiff(orientation)
            )
            body.append(orientation_chunk)
            add_kept(kept, "orientation", KEEP_REASONS["orientation"])
        else:
            warnings.append(NO_VP8X_WARNING)

    if vp8x_index != -1:
        original = body[vp8x_index]
        flags = original[8] & ~(VP8X_FLAGS["exif"] | VP8X_FLAGS["xmp"])
        if not icc_kept:
            flags &= ~VP8X_FLAGS["icc"]
        if orientation_chunk is not None:
            flags |= VP8X_FLAGS["exif"]
        if flags != original[8]:
            body[vp8x_index] = original[:8] + bytes([flags]) + original[9:]

    if layout.trailer:
        add_removed(removed, "trailer", layout.trailer.length)

    content = b"".join(body)
    header = data[:4] + struct.pack("<I", 4 + len(content)) + data[8:12]
    return FormatStripResult(header + content, removed, kept, warnings)
