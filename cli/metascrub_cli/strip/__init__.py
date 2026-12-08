"""The stripping dispatcher (port of web/src/core/strip/index.js, without the canvas
re-encode: the CLI only cleans losslessly). Never raises, never modifies the input."""

from __future__ import annotations

from dataclasses import dataclass, field

from ..filetype import MIME_TYPES, detect_type
from .common import FormatStripOptions, KeptItem, RemovedItem, StripError
from .jpeg import SALVAGE_WARNING, strip_jpeg
from .orientation import detect_orientation
from .png import strip_png
from .webp import strip_webp

__all__ = ["SALVAGE_WARNING", "StripError", "StripResult", "strip_metadata"]

LOSSLESS = {"jpeg": strip_jpeg, "png": strip_png, "webp": strip_webp}
_UNSET = object()


@dataclass
class StripResult:
    ok: bool
    type: str
    method: str  # lossless | lossless-partial | none
    data: bytes | None
    mime_type: str | None
    original_size: int
    cleaned_size: int
    removed: list[RemovedItem] = field(default_factory=list)
    kept: list[KeptItem] = field(default_factory=list)
    warnings: list[str] = field(default_factory=list)
    error: str | None = None  # unsupported | malformed
    message: str | None = None


def _failure(ftype: str, size: int, error: str, message: str) -> StripResult:
    return StripResult(False, ftype, "none", None, None, size, 0, error=error, message=message)


def strip_metadata(
    data: bytes,
    *,
    keep_orientation: bool = True,
    keep_color_profile: bool = True,
    orientation: int | None | object = _UNSET,
) -> StripResult:
    """Remove metadata from a JPEG, PNG or WebP losslessly. Other types are 'unsupported'
    (the website can re-encode them in the browser; the CLI never re-encodes)."""
    data = bytes(data)
    ftype = detect_type(data)
    stripper = LOSSLESS.get(ftype)
    if stripper is None:
        message = (
            "Not an image MetaScrub can read"
            if ftype == "unknown"
            else f"{ftype.upper()} files can't be cleaned losslessly"
        )
        return _failure(ftype, len(data), "unsupported", message)
    try:
        wanted = detect_orientation(data, ftype) if orientation is _UNSET else orientation
        result = stripper(
            data,
            FormatStripOptions(keep_orientation, keep_color_profile, wanted),  # type: ignore[arg-type]
        )
    except StripError as err:
        return _failure(ftype, len(data), err.code, str(err))
    except Exception as err:  # a damaged file must never crash the CLI
        return _failure(ftype, len(data), "malformed", str(err))
    return StripResult(
        ok=True,
        type=ftype,
        method="lossless-partial" if result.partial else "lossless",
        data=result.data,
        mime_type=MIME_TYPES[ftype],
        original_size=len(data),
        cleaned_size=len(result.data),
        removed=result.removed,
        kept=result.kept,
        warnings=result.warnings,
    )
