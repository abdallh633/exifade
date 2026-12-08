"""CRC-32 for PNG chunks (port of web/src/core/crc32.js). PNG uses the same polynomial
as zlib, so zlib's fast C implementation gives identical values."""

from __future__ import annotations

import zlib


def crc32(data: bytes) -> int:
    """CRC-32 of ``data`` as an unsigned 32-bit integer."""
    return zlib.crc32(data) & 0xFFFFFFFF
