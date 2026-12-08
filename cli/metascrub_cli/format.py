"""Turn raw metadata values into short, readable display strings
(port of web/src/core/format.js, so evidence text matches the website exactly)."""

from __future__ import annotations

import math
import re
from typing import Any

from .units import format_number

MAX_DISPLAY_LENGTH = 200
MAX_SMALL_BINARY = 8  # byte arrays up to this size are shown as numbers
MAX_DEPTH = 3

_EXIF_DATE = re.compile(r"(\d{4}):(\d{2}):(\d{2})(?:[ T](\d{2}:\d{2}(?::\d{2})?)(.*))?", re.ASCII)
_ISO_DATE = re.compile(r"(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2}(?::\d{2})?)(.*)", re.ASCII)
_DMS_KEYS = {"GPSLatitude", "GPSLongitude", "GPSDestLatitude", "GPSDestLongitude"}


def _strip_control_chars(text: str) -> str:
    """Remove control characters (keeps tab and newline)."""
    return "".join(
        ch for ch in text if not ((ord(ch) < 0x20 and ch not in "\t\n") or ord(ch) == 0x7F)
    )


def truncate(text: str) -> str:
    """Cut long text to MAX_DISPLAY_LENGTH characters and add "…"."""
    return text[:MAX_DISPLAY_LENGTH] + "…" if len(text) > MAX_DISPLAY_LENGTH else text


def format_date_text(text: str) -> str:
    """Rewrite EXIF and ISO dates as "2024-05-01 14:32:10".

    Pure text work: no time-zone conversion.
    """
    exif = _EXIF_DATE.fullmatch(text)
    if exif:
        y, m, d, time, rest = exif.groups()
        return f"{y}-{m}-{d} {time}{rest or ''}" if time else f"{y}-{m}-{d}"
    iso = _ISO_DATE.fullmatch(text)
    if iso:
        return f"{iso.group(1)} {iso.group(2)}{iso.group(3)}"
    return text


def _is_number(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool)


def _format_dms(value: Any) -> str | None:
    if not isinstance(value, list) or len(value) != 3:
        return None
    if not all(_is_number(v) and math.isfinite(v) for v in value):
        return None
    d, m, s = value
    return f"{format_number(d)}° {format_number(m)}′ {format_number(s)}″"


def format_gps_time(value: Any) -> str | None:
    """GPS time [12, 32, 10] -> "12:32:10"."""
    if not isinstance(value, list) or len(value) != 3:
        return None
    if not all(_is_number(v) and math.isfinite(v) for v in value):
        return None
    return ":".join(f"0{format_number(v)}" if v < 10 else format_number(v) for v in value)


def _js_trim(text: str) -> str:
    return text.strip()


def _format_event(record: dict, depth: int) -> str | None:
    """An XMP editing event (xmpMM:History entry) as short text, like the website:
    {action: saved, softwareAgent: FakeEditor 2.0, when: 2024-05-01T14:40:00}
    -> "saved with FakeEditor 2.0 (2024-05-01)". Missing parts are left out."""
    if "action" not in record and "softwareAgent" not in record:
        return None

    def text(key: str) -> str:
        return _format_inner(record.get(key), key, depth + 1)

    action, agent = text("action"), text("softwareAgent")
    date = text("when").split(" ")[0]
    head = f"{action} with {agent}" if action and agent else action or agent
    if head and date:
        return f"{head} ({date})"
    return head or date


def _format_inner(value: Any, key: str, depth: int) -> str:
    if value is None:
        return ""
    if isinstance(value, str):
        return format_date_text(_js_trim(_strip_control_chars(value)))
    if isinstance(value, bool):
        return "true" if value else "false"
    if _is_number(value):
        return format_number(value)
    if isinstance(value, (bytes, bytearray, memoryview)):
        raw = bytes(value)
        if len(raw) > MAX_SMALL_BINARY:
            return f"<binary, {len(raw)} bytes>"
        return ("." if key == "GPSVersionID" else ", ").join(str(b) for b in raw)
    if depth >= MAX_DEPTH:
        return "…"
    if isinstance(value, (list, tuple)):
        items = list(value)
        if key in _DMS_KEYS:
            dms = _format_dms(items)
            if dms:
                return dms
        return ", ".join(_format_inner(v, key, depth + 1) for v in items[:50])
    if isinstance(value, dict):
        event = _format_event(value, depth)
        if event is not None:
            return event
        items = [(k, v) for k, v in value.items() if k != "parseType"][:50]  # RDF detail
        return "; ".join(f"{k}: {_format_inner(v, k, depth + 1)}" for k, v in items)
    return str(value)


def format_value(value: Any, key: str = "") -> str:
    """Format any metadata value for display."""
    return truncate(_format_inner(value, key, 0))
