"""Container scanner: lists the metadata containers in a JPEG, PNG or WebP file without
decoding any metadata (port of web/src/core/scan.js)."""

from __future__ import annotations

from dataclasses import dataclass, field

from .walk import MAX_STRUCTURES, Trailer, is_jpeg_metadata_marker, walk

__all__ = ["MAX_STRUCTURES", "Block", "ScanResult", "scan_containers"]

PNG_IMAGE_CHUNKS = {"IHDR", "PLTE", "IDAT", "IEND"}
WEBP_IMAGE_CHUNKS = {"VP8 ", "VP8L", "VP8X", "ALPH", "ANIM", "ANMF"}


@dataclass
class Block:
    label: str
    offset: int
    length: int
    data_offset: int
    data_length: int


@dataclass
class ScanResult:
    containers: list[str] = field(default_factory=list)
    blocks: list[Block] = field(default_factory=list)
    trailer: Trailer | None = None
    malformed: bool = False
    notes: list[str] = field(default_factory=list)


def _is_container(part) -> bool:
    if part.kind == "segment":
        return is_jpeg_metadata_marker(part.marker)
    if part.kind != "chunk":
        return False
    if part.label.startswith("PNG:"):
        return part.type not in PNG_IMAGE_CHUNKS
    return part.type not in WEBP_IMAGE_CHUNKS


def scan_containers(data: bytes, ftype: str) -> ScanResult:
    """List the metadata containers in a file, with the web's labels. Never raises."""
    result = ScanResult()
    layout = walk(data, ftype)
    if layout is None:
        if ftype != "unknown":
            result.notes.append(f"Container scan is not supported for {ftype}")
        return result
    for part in layout.parts:
        if not _is_container(part):
            continue
        # Block length is the chunk without the WebP pad byte, as on the web.
        length = 8 + part.data_length if part.label.startswith("WEBP:") else part.length
        result.containers.append(part.label)
        result.blocks.append(
            Block(part.label, part.offset, length, part.data_offset, part.data_length)
        )
    result.trailer = layout.trailer
    result.malformed = layout.malformed
    result.notes.extend(layout.notes)
    return result
