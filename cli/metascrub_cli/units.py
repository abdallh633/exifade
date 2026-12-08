"""Units and number formatting shared by the reader and the risk engine
(port of ``UNITS``/``withUnit``/``formatSize`` in web/src/core/format.js)."""

from __future__ import annotations

import math
import re
from decimal import ROUND_HALF_UP, Decimal

#: Units for keys whose value is a bare number, fixed by the EXIF/XMP spec.
UNITS = {
    "GPSAltitude": " m",
    "GPSHPositioningError": " m",
    "GPSImgDirection": "°",
    "GPSDestBearing": "°",
    "GPSTrack": "°",
    "FocalLength": " mm",
    "FocalLengthIn35mmFormat": " mm",
    "FocalLengthIn35mmFilm": " mm",
    "ExposureTime": " s",
    "SubjectDistance": " m",
}
_UNIT_LOOKUP = {key.lower(): unit for key, unit in UNITS.items()}
_PLAIN_NUMBER = re.compile(r"-?\d+(?:\.\d+)?", re.ASCII)


def with_unit(key: str, display: str) -> str:
    """Add the unit for a known key: ("GPSAltitude", "35") -> "35 m"."""
    unit = _UNIT_LOOKUP.get(str(key).lower())
    if not unit or not _PLAIN_NUMBER.fullmatch(display):
        return display
    return f"{display}{unit}"


def to_fixed(value: float, digits: int) -> str:
    """JavaScript's ``Number.prototype.toFixed``: halves round away from zero, using the
    exact binary value (Python's format() rounds halves to even)."""
    if not math.isfinite(value):
        return "NaN" if math.isnan(value) else ("Infinity" if value > 0 else "-Infinity")
    quantum = Decimal(1).scaleb(-digits)
    text = str(Decimal(abs(value)).quantize(quantum, rounding=ROUND_HALF_UP))
    negative = value < 0 and Decimal(text) != 0
    return f"-{text}" if negative else text


def js_number(value: float) -> str:
    """``String(n)`` for the numbers metadata holds: 35.0 -> "35", 30.24 -> "30.24"."""
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, int):
        return str(value)
    if math.isnan(value):
        return "NaN"
    if math.isinf(value):
        return "Infinity" if value > 0 else "-Infinity"
    if value.is_integer() and abs(value) < 1e21:
        return str(int(value))
    return repr(value)


def format_number(value: float) -> str:
    """``formatNumber``: integers as they are, other numbers rounded to 6 decimals."""
    if isinstance(value, bool):
        return js_number(value)
    if isinstance(value, int):
        return str(value)
    if not math.isfinite(value) or value.is_integer():
        return js_number(value)
    return js_number(float(to_fixed(value, 6)))


def format_size(size: int) -> str:
    """File size as short text: 512 B, 10.6 KB, 50.0 MB."""
    if size < 1024:
        return f"{size} B"
    if size < 1024 * 1024:
        return f"{to_fixed(size / 1024, 1)} KB"
    return f"{to_fixed(size / (1024 * 1024), 1)} MB"
