"""Lossless JPEG stripper (port of web/src/core/strip/jpeg.js).

Copies the image segments and the compressed scan data byte for byte and leaves out the
metadata segments; see docs/FORMAT_NOTES.md for the keep/drop table. A JPEG that breaks
only after the first SOS is salvaged: the header is cleaned, the rest copied as it is,
and an EOI added.
"""

from __future__ import annotations

from dataclasses import dataclass

from ..walk import Part, has_at, walk_jpeg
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
from .orientation import build_orientation_app1, minimal_orientation_value

SALVAGE_WARNING = (
    "This file was already damaged. Its hidden data was removed, but the picture itself "
    "was incomplete before cleaning."
)
EOI = b"\xff\xd9"
JFIF_HEADER_LENGTH = 14


@dataclass
class _Decision:
    action: str  # keep | drop | rewrite
    label: str = ""
    description: str | None = None
    kept_label: str | None = None
    reason: str | None = None
    data: bytes = b""
    removed_bytes: int = 0


def _jfif_without_thumbnail(data: bytes) -> bytes:
    return bytes([0xFF, 0xE0, 0x00, 2 + JFIF_HEADER_LENGTH]) + data[:12] + b"\x00\x00"


def _decide(data: bytes, part: Part, options: FormatStripOptions) -> _Decision:
    if part.kind != "segment":
        return _Decision("keep")
    marker = part.marker or 0
    body = data[part.data_offset : part.data_offset + part.data_length]

    if marker == 0xE0:
        if has_at(body, 0, b"JFXX\x00"):
            return _Decision("drop", "APP0", "JFIF extension with an embedded thumbnail")
        if not has_at(body, 0, b"JFIF\x00"):
            return _Decision("drop", "APP0")
        if len(body) < JFIF_HEADER_LENGTH:
            return _Decision("drop", "APP0", "Damaged JFIF header")
        has_thumbnail = body[12] != 0 or body[13] != 0 or len(body) > JFIF_HEADER_LENGTH
        if not has_thumbnail:
            return _Decision("keep", kept_label="APP0", reason=KEEP_REASONS["jfif"])
        rewritten = _jfif_without_thumbnail(body)
        return _Decision(
            "rewrite",
            label="APP0",
            description="Thumbnail inside the JFIF header",
            kept_label="APP0",
            reason=KEEP_REASONS["jfif"],
            data=rewritten,
            removed_bytes=part.length - len(rewritten),
        )
    if marker == 0xE2:
        if part.label == "APP2:icc" and options.keep_color_profile:
            return _Decision("keep", kept_label="APP2:icc", reason=KEEP_REASONS["icc"])
        if has_at(body, 0, b"MPF\x00"):
            return _Decision("drop", "APP2", "Multi-picture index (points to extra images)")
        return _Decision("drop", part.label)
    if marker == 0xEE:
        if has_at(body, 0, b"Adobe"):
            return _Decision("keep", kept_label="APP14", reason=KEEP_REASONS["adobe"])
        return _Decision("drop", "APP14")
    if 0xE1 <= marker <= 0xEF or marker == 0xFE:
        return _Decision("drop", part.label)
    return _Decision("keep")


def _is_own_orientation_app1(data: bytes, part: Part, orientation: int) -> bool:
    if part.label != "APP1:exif" or part.data_length != 32:
        return False
    tiff = data[part.data_offset + 6 : part.data_offset + 32]
    return minimal_orientation_value(tiff) == orientation


def strip_jpeg(data: bytes, options: FormatStripOptions) -> FormatStripResult:
    """Strip metadata from a JPEG without re-encoding. Raises StripError('malformed')
    when the damage is before the image data."""
    layout = walk_jpeg(data)
    salvage = layout.malformed and any(p.label == "SOS" for p in layout.parts)
    if not salvage:
        require_well_formed(layout)

    out: list[bytes] = []
    removed: list[RemovedItem] = []
    kept: list[KeptItem] = []
    orientation = wanted_orientation(options)
    orientation_done = orientation is None

    for part in layout.parts:
        decision = _decide(data, part, options)
        piece = data[part.offset : part.offset + part.length]

        if not orientation_done:
            assert orientation is not None
            if _is_own_orientation_app1(data, part, orientation):
                out.append(piece)
                add_kept(kept, "orientation", KEEP_REASONS["orientation"])
                orientation_done = True
                continue
            is_jfif = part.marker == 0xE0 and decision.action != "drop"
            if part.label != "SOI" and not is_jfif:
                out.append(build_orientation_app1(orientation))
                add_kept(kept, "orientation", KEEP_REASONS["orientation"])
                orientation_done = True

        if decision.action == "keep":
            out.append(piece)
            if decision.kept_label:
                add_kept(kept, decision.kept_label, decision.reason or "")
        elif decision.action == "rewrite":
            out.append(decision.data)
            add_removed(removed, decision.label, decision.removed_bytes, decision.description)
            add_kept(kept, decision.kept_label or "", decision.reason or "")
        else:
            add_removed(removed, decision.label, part.length, decision.description)

    if salvage:
        last = layout.parts[-1]
        out.append(data[last.offset + last.length :])
        if not (len(data) >= 4 and data[-2:] == EOI):
            out.append(EOI)
        return FormatStripResult(b"".join(out), removed, kept, [SALVAGE_WARNING], partial=True)
    if layout.trailer:
        add_removed(removed, "trailer", layout.trailer.length)
    return FormatStripResult(b"".join(out), removed, kept, [])
