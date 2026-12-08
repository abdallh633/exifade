"""Safe names for cleaned files (port of web/src/core/filename.js).

The original name is untrusted text: it may hold characters that are illegal on Windows,
control characters, or a reserved device name.
"""

from __future__ import annotations

import re

MAX_FILE_NAME_LENGTH = 120
FALLBACK_BASE = "photo"
CLEAN_SUFFIX = "_clean"

MIME_EXTENSIONS = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/gif": "gif",
    "image/avif": "avif",
    "image/heic": "heic",
    "image/tiff": "tiff",
}
MATCHING_EXTENSIONS = {
    "image/jpeg": ["jpg", "jpeg", "jpe", "jfif"],
    "image/png": ["png"],
    "image/webp": ["webp"],
    "image/gif": ["gif"],
    "image/avif": ["avif"],
    "image/heic": ["heic", "heif"],
    "image/tiff": ["tif", "tiff"],
}
RESERVED = re.compile(r"(con|prn|aux|nul|com[1-9]|lpt[1-9])", re.IGNORECASE)
ILLEGAL = re.compile(r'[/\:*?"<>|\x00-\x1f\x7f]')
_EDGES = re.compile(r"^[\s.]+|[\s.]+$")


def sanitize_file_name(text: str) -> str:
    """Remove illegal characters and trim dots and spaces at both ends."""
    return _EDGES.sub("", ILLEGAL.sub("", str(text or "")))


def _utf16_len(text: str) -> int:
    return len(text.encode("utf-16-le")) // 2


def _cut(text: str, max_units: int) -> str:
    """Cut to at most ``max_units`` UTF-16 units (like the web) without splitting a char."""
    out = ""
    for ch in text:
        if _utf16_len(out) + _utf16_len(ch) > max_units:
            break
        out += ch
    return out


def extension_for(original_ext: str, mime_type: str) -> str:
    if original_ext.lower() in MATCHING_EXTENSIONS.get(mime_type, []):
        return original_ext
    return MIME_EXTENSIONS.get(mime_type, "jpg")


def clean_file_name(original_name: str, mime_type: str) -> str:
    """``holiday.jpg`` -> ``holiday_clean.jpg``."""
    safe = ILLEGAL.sub("", str(original_name or ""))
    dot = safe.rfind(".")
    has_ext = dot != -1 and dot < len(safe) - 1
    base = sanitize_file_name(safe[:dot] if has_ext else safe)
    ext = sanitize_file_name(extension_for(safe[dot + 1 :].strip() if has_ext else "", mime_type))
    if not base:
        base = FALLBACK_BASE
    tail = f"{CLEAN_SUFFIX}.{ext}"
    base = (
        re.sub(r"[\s.]+$", "", _cut(base, MAX_FILE_NAME_LENGTH - _utf16_len(tail))) or FALLBACK_BASE
    )
    stem = f"{base}{CLEAN_SUFFIX}".split(".")[0]
    if RESERVED.fullmatch(stem):
        base = _cut(f"_{base}", MAX_FILE_NAME_LENGTH - _utf16_len(tail))
    return f"{base}{tail}"


def numbered(name: str, n: int) -> str:
    """``photo_clean.jpg`` -> ``photo_clean (2).jpg``."""
    dot = name.rfind(".")
    base, ext = (name[:dot], name[dot:]) if dot > 0 else (name, "")
    return f"{base} ({n}){ext}"


def unique_names(names: list[str]) -> list[str]:
    """Make names unique, ignoring case like Windows and macOS file systems."""
    used: set[str] = set()
    out = []
    for name in names:
        candidate, n = name, 2
        while candidate.lower() in used:
            candidate = numbered(name, n)
            n += 1
        used.add(candidate.lower())
        out.append(candidate)
    return out
