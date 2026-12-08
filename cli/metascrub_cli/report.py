"""Rich output and JSON shapes for the scan and clean commands."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from rich.console import Console, Group
from rich.panel import Panel
from rich.table import Table
from rich.text import Text

from .reader import MetadataResult
from .risk import RiskReport
from .strip import StripResult
from .units import format_size, to_fixed
from .verify import VerifyResult

LEVEL_STYLES = {
    "low": "green",
    "medium": "yellow",
    "high": "dark_orange",
    "critical": "bold red",
}
LEVEL_ORDER = ("critical", "high", "medium", "low")

# Short names for the "removed:" list of a cleaned file.
FRIENDLY_LABELS = {
    "APP1:exif": "EXIF",
    "PNG:eXIf": "EXIF",
    "WEBP:EXIF": "EXIF",
    "APP1:xmp": "XMP",
    "WEBP:XMP ": "XMP",
    "APP1": "XMP",
    "APP13:iptc": "IPTC",
    "COM": "comment",
    "PNG:tEXt": "text",
    "PNG:zTXt": "text",
    "PNG:iTXt": "text",
    "PNG:tIME": "time",
    "trailer": "hidden trailer",
    "APP2:icc": "colour profile",
    "PNG:iCCP": "colour profile",
    "WEBP:ICCP": "colour profile",
    "APP0": "JFIF thumbnail",
}


@dataclass
class ScanItem:
    """One scanned file."""

    path: str
    result: MetadataResult | None = None
    report: RiskReport | None = None
    error: str | None = None  # a file that couldn't be opened or was skipped


@dataclass
class CleanItem:
    """One cleaned (or failed) file."""

    path: str
    output: str | None = None
    strip: StripResult | None = None
    verify: VerifyResult | None = None
    had_thumbnail: bool = False
    error: str | None = None
    dry_run: bool = False
    removed_names: list[str] = field(default_factory=list)

    @property
    def ok(self) -> bool:
        return self.error is None and self.verify is not None and self.verify.clean


# ---------------------------------------------------------------- JSON


def gps_json(result: MetadataResult | None) -> dict[str, Any] | None:
    if result is None or result.gps is None:
        return None
    g = result.gps
    return {"latitude": g.latitude, "longitude": g.longitude, "altitude": g.altitude}


def scan_json(item: ScanItem) -> dict[str, Any]:
    """The stable JSON shape of one scanned file."""
    result, report = item.result, item.report
    return {
        "path": item.path,
        "type": result.type if result else None,
        "assessable": bool(report and report.assessable),
        "score": report.score if report else 0,
        "level": report.level if report else None,
        "findings": [
            {
                "id": f.id,
                "severity": f.severity,
                "weight": f.weight,
                "category": f.category,
                "title": f.title,
                "evidence": f.evidence,
                "matchedFields": f.matched_fields,
            }
            for f in (report.findings if report else [])
        ],
        "gps": gps_json(result),
        "hasThumbnail": bool(result and result.has_thumbnail),
        "trailer": (
            {"offset": result.trailer.offset, "length": result.trailer.length}
            if result and result.trailer
            else None
        ),
        "malformed": bool(result and result.malformed),
        "error": item.error or (result.error if result else None),
    }


def clean_json(item: CleanItem) -> dict[str, Any]:
    """The stable JSON shape of one cleaned file."""
    strip = item.strip
    return {
        "path": item.path,
        "output": item.output,
        "ok": item.ok,
        "dryRun": item.dry_run,
        "method": strip.method if strip else None,
        "verified": bool(item.verify and item.verify.clean),
        "originalSize": strip.original_size if strip else None,
        "cleanedSize": strip.cleaned_size if strip and strip.ok else None,
        "removed": [r.label for r in strip.removed] if strip else [],
        "kept": [k.label for k in strip.kept] if strip else [],
        "warnings": strip.warnings if strip else [],
        "error": item.error,
    }


# ---------------------------------------------------------------- scan text


def _gps_line(result: MetadataResult) -> str | None:
    if result.gps is None:
        return None
    g = result.gps
    text = f"📍 Location: {to_fixed(g.latitude, 5)}, {to_fixed(g.longitude, 5)}"
    if g.altitude is not None:
        text += f" (altitude {to_fixed(g.altitude, 0)} m)"
    return text


def print_scan_item(console: Console, item: ScanItem) -> None:
    if item.error or item.report is None or item.result is None:
        console.print(
            Panel(Text(item.error or "Could not be read"), title=item.path, border_style="red")
        )
        return
    report, result = item.report, item.result
    if not report.assessable:
        reason = "not a supported image" if result.error == "unsupported" else "file is damaged"
        console.print(
            Panel(Text(f"Could not be read: {reason}"), title=item.path, border_style="red")
        )
        return
    style = LEVEL_STYLES.get(report.level or "low", "white")
    lines: list[Text] = [
        Text.assemble(
            (f"{(report.level or 'low').upper()}", style), f"  risk score {report.score}/100"
        )
    ]
    if not report.findings:
        lines.append(Text("No privacy-sensitive metadata found."))
    for f in report.findings:
        lines.append(Text.assemble(f"{f.icon} ", (f.title, "bold"), "  ", (f.evidence, "dim")))
    gps = _gps_line(result)
    if gps:
        lines.append(Text(gps))
    if result.malformed:
        lines.append(Text("⚠️ The file is damaged; what could be read is shown.", style="yellow"))
    console.print(Panel(Group(*lines), title=item.path, border_style=style, title_align="left"))


def print_scan_summary(console: Console, items: list[ScanItem], skipped: int) -> None:
    table = Table(title="Summary", show_header=False)
    table.add_column("What")
    table.add_column("Count", justify="right")
    table.add_row("Files scanned", str(len(items)))
    for level in LEVEL_ORDER:
        count = sum(1 for i in items if i.report and i.report.level == level)
        table.add_row(Text(level.capitalize(), style=LEVEL_STYLES[level]), str(count))
    table.add_row(
        "Unreadable", str(sum(1 for i in items if not (i.report and i.report.assessable)))
    )
    table.add_row(
        "Reveal a location", str(sum(1 for i in items if i.result and i.result.gps is not None))
    )
    if skipped:
        table.add_row("Skipped (not images)", str(skipped))
    console.print(table)


# ---------------------------------------------------------------- clean text


def removed_names(item: CleanItem) -> list[str]:
    names: list[str] = []
    if item.strip is None:
        return names
    for r in item.strip.removed:
        name = FRIENDLY_LABELS.get(r.label, r.label.strip())
        if name not in names:
            names.append(name)
    if item.had_thumbnail and "thumbnail" not in names:
        names.append("thumbnail")
    return names


def clean_line(item: CleanItem, name: str, out_name: str | None) -> Text:
    strip = item.strip
    if not item.ok or strip is None or not strip.ok:
        return Text.assemble(("✗ ", "red"), name, "  ", (item.error or "failed", "red"))
    sizes = f"{format_size(strip.original_size)} → {format_size(strip.cleaned_size)}"
    removed = ", ".join(removed_names(item)) or "nothing"
    verb = "would write" if item.dry_run else "→"
    line = Text.assemble(
        ("✓ ", "green"), f"{name} {verb} {out_name}  ({sizes}, removed: {removed})"
    )
    if strip.method == "lossless-partial":
        line.append("  ⚠️ file was damaged", style="yellow")
    return line


def print_clean_summary(console: Console, items: list[CleanItem], dry_run: bool) -> None:
    ok = sum(1 for i in items if i.ok)
    failed = len(items) - ok
    saved = sum(i.strip.original_size - i.strip.cleaned_size for i in items if i.ok and i.strip)
    verb = "Would clean" if dry_run else "Cleaned"
    text = f"{verb} {ok} file{'s' if ok != 1 else ''}"
    if ok:
        text += f" ({format_size(max(saved, 0))} of metadata removed, every output verified)"
    if failed:
        text += f", {failed} failed"
    console.print(Text(text, style="bold red" if failed else "bold green"), soft_wrap=True)
