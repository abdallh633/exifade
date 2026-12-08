"""Detect an image's real type from its first bytes (port of web/src/core/filetype.js).

The file name is never used: a PNG renamed to .jpg is still a PNG.
"""

from __future__ import annotations

PNG_SIGNATURE = b"\x89PNG\r\n\x1a\n"
HEIC_BRANDS = {b"heic", b"heix", b"mif1", b"msf1"}

#: MIME type for each detected type.
MIME_TYPES = {
    "jpeg": "image/jpeg",
    "png": "image/png",
    "webp": "image/webp",
    "heic": "image/heic",
    "avif": "image/avif",
    "gif": "image/gif",
    "tiff": "image/tiff",
}


def detect_type(data: bytes) -> str:
    """Return 'jpeg', 'png', 'webp', 'heic', 'avif', 'gif', 'tiff' or 'unknown'.

    Never raises; input shorter than 12 bytes is 'unknown'.
    """
    if not isinstance(data, (bytes, bytearray, memoryview)) or len(data) < 12:
        return "unknown"
    head = bytes(data[:12])
    if head.startswith(b"\xff\xd8\xff"):
        return "jpeg"
    if head.startswith(PNG_SIGNATURE):
        return "png"
    if head.startswith(b"RIFF") and head[8:12] == b"WEBP":
        return "webp"
    if head.startswith(b"GIF87a") or head.startswith(b"GIF89a"):
        return "gif"
    if head.startswith(b"II*\x00") or head.startswith(b"MM\x00*"):
        return "tiff"
    # ISO base media file (HEIC/AVIF): [4-byte box size]["ftyp"][4-byte major brand]
    if head[4:8] == b"ftyp":
        brand = head[8:12]
        if brand in (b"avif", b"avis"):
            return "avif"
        if brand in HEIC_BRANDS:
            return "heic"
    return "unknown"
