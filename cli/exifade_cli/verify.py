"""Verify a cleaned file by reading it again with the normal reader and risk engine
(port of web/src/core/verify.js). Output is only called clean when this agrees."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from .reader import read_metadata
from .risk import Finding, assess_risk
from .strip.common import KEEP_REASONS
from .walk import Trailer

ALLOWED_CONTAINERS = {
    "APP0": KEEP_REASONS["jfif"],
    "APP2:icc": KEEP_REASONS["icc"],
    "APP14": KEEP_REASONS["adobe"],
    "PNG:iCCP": KEEP_REASONS["icc"],
    "PNG:sRGB": KEEP_REASONS["pngColour"],
    "PNG:gAMA": KEEP_REASONS["pngColour"],
    "PNG:cHRM": KEEP_REASONS["pngColour"],
    "PNG:pHYs": KEEP_REASONS["pngColour"],
    "PNG:sBIT": KEEP_REASONS["pngColour"],
    "PNG:bKGD": KEEP_REASONS["pngColour"],
    "PNG:tRNS": KEEP_REASONS["pngColour"],
    "PNG:acTL": KEEP_REASONS["pngAnimation"],
    "PNG:fcTL": KEEP_REASONS["pngAnimation"],
    "PNG:fdAT": KEEP_REASONS["pngAnimation"],
    "WEBP:ICCP": KEEP_REASONS["icc"],
}
EXIF_CONTAINERS = {"APP1:exif", "PNG:eXIf", "WEBP:EXIF"}
TIFF_SOURCES = {"ifd0", "exif", "gps", "ifd1", "interop"}


@dataclass
class VerifyResult:
    clean: bool
    readable: bool
    remaining_findings: list[Finding] = field(default_factory=list)
    unexpected_containers: list[str] = field(default_factory=list)
    kept_on_purpose: list[tuple[str, str]] = field(default_factory=list)
    trailer: Trailer | None = None
    score: int = 0
    level: str | None = None


def verify_clean(cleaned: bytes, rules: dict[str, Any]) -> VerifyResult:
    """True ``clean`` only if nothing personal is left in ``cleaned``."""
    result = read_metadata(cleaned)
    report = assess_risk(result, rules)

    tiff_fields = [f for f in result.fields if f.source in TIFF_SOURCES]
    exif_blocks = [c for c in result.containers if c in EXIF_CONTAINERS]
    orientation_only = (
        len(exif_blocks) == 1 and len(tiff_fields) == 1 and tiff_fields[0].key == "Orientation"
    )

    unexpected: list[str] = []
    kept: list[tuple[str, str]] = []

    def keep(label: str, reason: str) -> None:
        if all(k[0] != label for k in kept):
            kept.append((label, reason))

    for label in result.containers:
        if label in ALLOWED_CONTAINERS:
            keep(label, ALLOWED_CONTAINERS[label])
        elif label in EXIF_CONTAINERS and orientation_only:
            keep("orientation", KEEP_REASONS["orientation"])
        elif label not in unexpected:
            unexpected.append(label)
    if tiff_fields and not exif_blocks:
        unexpected.append("EXIF")

    readable = result.ok
    clean = (
        readable
        and not result.malformed
        and not report.findings
        and result.trailer is None
        and not unexpected
    )
    return VerifyResult(
        clean,
        readable,
        report.findings,
        unexpected,
        kept,
        result.trailer,
        report.score,
        report.level,
    )
