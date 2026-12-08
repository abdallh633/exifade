"""Shared pieces for the format strippers (port of web/src/core/strip/common.js)."""

from __future__ import annotations

import re
from dataclasses import dataclass, field

from ..walk import Walk


class StripError(Exception):
    """A file that can't be cleaned. ``code`` is 'malformed' or 'unsupported'."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code


@dataclass
class RemovedItem:
    label: str
    bytes: int
    description: str


@dataclass
class KeptItem:
    label: str
    reason: str


@dataclass
class FormatStripResult:
    data: bytes
    removed: list[RemovedItem] = field(default_factory=list)
    kept: list[KeptItem] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    partial: bool = False  # a damaged JPEG was salvaged


@dataclass
class FormatStripOptions:
    keep_orientation: bool = True
    keep_color_profile: bool = True
    orientation: int | None = None


KEEP_REASONS = {
    "orientation": "Keeps the photo upright (rotation value only)",
    "icc": "Colour profile keeps colours accurate",
    "jfif": "Basic JFIF header (version and pixel density, no personal data)",
    "adobe": "Adobe colour-transform marker, needed for correct colours in CMYK JPEGs",
    "pngColour": "Colour or display information needed to show the image correctly",
    "pngAnimation": "Animation data (part of the image)",
}

DESCRIPTIONS = {
    "APP1:exif": "EXIF metadata (camera, GPS, dates…)",
    "APP1:xmp": "XMP metadata (editing history, creator, descriptions)",
    "APP1": "Other APP1 data (e.g. extended XMP)",
    "APP2:icc": 'Colour profile (removed because "keep colour profile" is off)',
    "APP13:iptc": "IPTC / Photoshop metadata (captions, names, places)",
    "COM": "Text comment",
    "trailer": "Hidden data after the end of the image",
    "PNG:tEXt": "Text metadata",
    "PNG:zTXt": "Compressed text metadata",
    "PNG:iTXt": "International text metadata",
    "PNG:eXIf": "EXIF metadata (camera, GPS, dates…)",
    "PNG:tIME": "Last-modified time",
    "PNG:iCCP": 'Colour profile (removed because "keep colour profile" is off)',
    "WEBP:EXIF": "EXIF metadata (camera, GPS, dates…)",
    "WEBP:XMP ": "XMP metadata (editing history, creator, descriptions)",
    "WEBP:ICCP": 'Colour profile (removed because "keep colour profile" is off)',
}


def describe_removed(label: str) -> str:
    if label in DESCRIPTIONS:
        return DESCRIPTIONS[label]
    if re.match(r"APP\d+", label):
        return f"Application data ({label})"
    if label.startswith("PNG:"):
        return f'Unknown PNG chunk "{label[4:]}"'
    if label.startswith("WEBP:"):
        return f'Unknown WebP chunk "{label[5:].strip()}"'
    return "Metadata"


def add_removed(
    removed: list[RemovedItem], label: str, size: int, description: str | None = None
) -> None:
    removed.append(RemovedItem(label, size, description or describe_removed(label)))


def add_kept(kept: list[KeptItem], label: str, reason: str) -> None:
    if not any(k.label == label for k in kept):
        kept.append(KeptItem(label, reason))


def require_well_formed(layout: Walk) -> None:
    if layout.malformed:
        raise StripError(
            "malformed",
            layout.notes[0] if layout.notes else f"Damaged {layout.format.upper()} file",
        )


def wanted_orientation(options: FormatStripOptions) -> int | None:
    """The orientation to write (2-8), or None (1 is the default and needs no tag)."""
    o = options.orientation
    if options.keep_orientation and isinstance(o, int) and not isinstance(o, bool) and 2 <= o <= 8:
        return o
    return None
