"""MetaScrub command-line interface: ``metascrub scan`` / ``clean`` / ``version``.

Exit codes:
  0  everything OK
  1  errors (unreadable files, failed cleans, bad arguments)
  2  scan only: at least one file is high or critical risk (this wins over 1, so a CI
     check like "fail if any photo has GPS" never passes by accident)
"""

from __future__ import annotations

import json
import os
import stat
import sys
from collections.abc import Iterator
from dataclasses import dataclass
from pathlib import Path
from typing import Annotated

import typer
from rich.console import Console

from . import __version__
from .filename import clean_file_name, numbered
from .filetype import MIME_TYPES, detect_type
from .reader import read_metadata
from .report import (
    CleanItem,
    ScanItem,
    clean_json,
    clean_line,
    print_clean_summary,
    print_scan_item,
    print_scan_summary,
    scan_json,
)
from .risk import assess_risk
from .rules import RulesError, load_rules
from .strip import strip_metadata
from .verify import verify_clean

MAX_FILE_BYTES = 200 * 1024 * 1024
EXIT_OK, EXIT_ERROR, EXIT_RISK = 0, 1, 2

EXIT_CODES_HELP = (
    "Exit codes: 0 = OK, 1 = errors (unreadable files, failed cleans, bad arguments), "
    "2 = scan found at least one high or critical file."
)

app = typer.Typer(
    help="Scan photos for privacy-sensitive metadata and remove it, losslessly and "
    "offline. " + EXIT_CODES_HELP,
    no_args_is_help=True,
    add_completion=False,
)
console = Console()
# Messages are single lines (paths, errors): never wrap them, so pipes and logs stay intact.
err_console = Console(stderr=True, soft_wrap=True)


@app.callback()
def main() -> None:
    """MetaScrub: find and remove hidden photo metadata."""
    # A redirected stdout on Windows may not be able to encode emoji: replace, never crash.
    for stream in (sys.stdout, sys.stderr):
        reconfigure = getattr(stream, "reconfigure", None)
        if reconfigure is not None:
            try:
                reconfigure(errors="replace")
            except (ValueError, OSError):
                pass


@app.command()
def version() -> None:
    """Show the MetaScrub CLI version."""
    console.print(f"metascrub {__version__}")


# ---------------------------------------------------------------- finding files


@dataclass
class Source:
    """A file to process, with the folder it was found in (for --recursive outputs)."""

    path: Path
    root: Path | None  # the folder argument it came from, None for a file argument


def _is_hidden(path: Path) -> bool:
    if path.name.startswith("."):
        return True
    try:
        attributes = getattr(path.lstat(), "st_file_attributes", 0)
    except OSError:
        return False
    return bool(attributes & getattr(stat, "FILE_ATTRIBUTE_HIDDEN", 0))


def _looks_like_image(path: Path) -> bool:
    try:
        with path.open("rb") as f:
            return detect_type(f.read(12)) != "unknown"
    except OSError:
        return False


def _folder_files(folder: Path, recursive: bool) -> Iterator[Path]:
    """Files in a folder, sorted, without hidden files or symlinks."""
    if not recursive:
        entries = sorted(folder.iterdir(), key=lambda p: p.name.lower())
        yield from (p for p in entries if p.is_file() and not p.is_symlink() and not _is_hidden(p))
        return
    for dirpath, dirnames, filenames in os.walk(folder, followlinks=False):
        here = Path(dirpath)
        dirnames[:] = sorted(
            (d for d in dirnames if not _is_hidden(here / d) and not (here / d).is_symlink()),
            key=str.lower,
        )
        for name in sorted(filenames, key=str.lower):
            p = here / name
            if not p.is_symlink() and not _is_hidden(p) and p.is_file():
                yield p


def _collect(paths: list[Path], recursive: bool) -> tuple[list[Source], list[str], int]:
    """(files to process, error messages, number of non-images skipped in folders)."""
    sources: list[Source] = []
    errors: list[str] = []
    skipped = 0
    for path in paths:
        if path.is_symlink():
            errors.append(f"{path}: symbolic links are skipped")
        elif path.is_dir():
            for p in _folder_files(path, recursive):
                if _looks_like_image(p):
                    sources.append(Source(p, path))
                else:
                    skipped += 1
        elif path.is_file():
            sources.append(Source(path, None))
        else:
            errors.append(f"{path}: no such file or folder")
    return sources, errors, skipped


def _read(path: Path) -> tuple[bytes | None, str | None]:
    try:
        size = path.stat().st_size
        if size > MAX_FILE_BYTES:
            return None, f"skipped: larger than {MAX_FILE_BYTES // (1024 * 1024)} MB"
        return path.read_bytes(), None
    except OSError as err:
        return None, f"could not be read: {err.strerror or err}"


def _load_rules_or_exit(rules_path: Path | None) -> dict:
    try:
        return load_rules(rules_path)
    except RulesError as err:
        err_console.print(f"[red]{err}[/red]")
        raise typer.Exit(EXIT_ERROR) from err


def _show(path: Path) -> str:
    return str(path)


# ---------------------------------------------------------------- scan

PathsArg = Annotated[list[Path], typer.Argument(help="Photos and/or folders.", show_default=False)]
RecursiveOpt = Annotated[
    bool, typer.Option("--recursive", "-r", help="Also look inside subfolders.")
]
JsonOpt = Annotated[
    bool, typer.Option("--json", help="Print JSON on stdout (messages go to stderr).")
]
RulesOpt = Annotated[
    Path | None,
    typer.Option("--rules", help="Use this rules.json instead of the built-in rules."),
]


@app.command(epilog=EXIT_CODES_HELP)
def scan(
    paths: PathsArg,
    recursive: RecursiveOpt = False,
    as_json: JsonOpt = False,
    rules_path: RulesOpt = None,
) -> None:
    """Show the hidden metadata in photos and how risky it is. Nothing is changed.

    Folders are searched for images by their content, not their extension; hidden files
    and symbolic links are skipped.
    """
    rules = _load_rules_or_exit(rules_path)
    sources, errors, skipped = _collect(paths, recursive)
    for message in errors:
        err_console.print(f"[red]{message}[/red]")

    items: list[ScanItem] = []
    for source in sources:
        data, problem = _read(source.path)
        if data is None:
            items.append(ScanItem(_show(source.path), error=problem))
            if not as_json:
                err_console.print(f"[yellow]{source.path}: {problem}[/yellow]")
            continue
        result = read_metadata(data)
        items.append(ScanItem(_show(source.path), result, assess_risk(result, rules)))

    if as_json:
        typer.echo(json.dumps([scan_json(i) for i in items], indent=2, ensure_ascii=True))
    else:
        for item in items:
            if item.report is not None or item.error is None:
                print_scan_item(console, item)
        print_scan_summary(console, items, skipped)

    risky = any(i.report and i.report.level in ("high", "critical") for i in items)
    failed = bool(errors) or any(not (i.report and i.report.assessable) for i in items)
    if not items and not errors:
        err_console.print("No images found.")
    raise typer.Exit(EXIT_RISK if risky else EXIT_ERROR if failed else EXIT_OK)


# ---------------------------------------------------------------- clean


def _inside(child: Path, parent: Path) -> bool:
    try:
        child.relative_to(parent)
        return True
    except ValueError:
        return False


def _output_path(
    source: Source, out: Path, recursive: bool, mime_type: str, taken: set[str]
) -> Path:
    """Where the cleaned copy goes: never an existing file, never a name used in this run."""
    folder = out
    if recursive and source.root is not None:
        relative = source.path.parent.relative_to(source.root)
        folder = out.joinpath(*relative.parts)
    name = clean_file_name(source.path.name, mime_type)
    candidate, n = folder / name, 2
    while str(candidate).lower() in taken or candidate.exists():
        candidate = folder / numbered(name, n)
        n += 1
    taken.add(str(candidate).lower())
    return candidate


@app.command(epilog=EXIT_CODES_HELP)
def clean(
    paths: PathsArg,
    out: Annotated[
        Path,
        typer.Option(
            "--out", "-o", help="Folder for the cleaned copies (originals are never changed)."
        ),
    ],
    recursive: RecursiveOpt = False,
    keep_orientation: Annotated[
        bool,
        typer.Option(
            "--keep-orientation/--no-keep-orientation",
            help="Keep a minimal rotation tag so photos stay upright.",
        ),
    ] = True,
    keep_color_profile: Annotated[
        bool,
        typer.Option(
            "--keep-color-profile/--no-keep-color-profile",
            help="Keep the ICC colour profile so colours stay accurate.",
        ),
    ] = True,
    as_json: JsonOpt = False,
    dry_run: Annotated[
        bool, typer.Option("--dry-run", help="Show what would be removed; write nothing.")
    ] = False,
    rules_path: RulesOpt = None,
) -> None:
    """Write cleaned copies of photos as <name>_clean.<ext> into --out.

    JPEG, PNG and WebP are cleaned losslessly (not one pixel changes). Every output is
    read back and verified; an output that still holds metadata is deleted.
    """
    rules = _load_rules_or_exit(rules_path)
    out_resolved = out.resolve()
    for path in paths:
        if path.is_dir() and _inside(out_resolved, path.resolve()):
            err_console.print(
                f"[red]--out {out} is inside the input folder {path}. Choose a folder "
                "outside it, so originals and cleaned copies never mix.[/red]"
            )
            raise typer.Exit(EXIT_ERROR)
    if out.exists() and not out.is_dir():
        err_console.print(f"[red]--out {out} is a file, not a folder.[/red]")
        raise typer.Exit(EXIT_ERROR)

    sources, errors, skipped = _collect(paths, recursive)
    for message in errors:
        err_console.print(f"[red]{message}[/red]")

    items: list[CleanItem] = []
    taken: set[str] = set()
    for source in sources:
        item = _clean_one(
            source, out, recursive, rules, taken, keep_orientation, keep_color_profile, dry_run
        )
        items.append(item)
        if not as_json:
            target = Path(item.output).name if item.output else None
            console.print(clean_line(item, _show(source.path), target), soft_wrap=True)

    if as_json:
        typer.echo(json.dumps([clean_json(i) for i in items], indent=2, ensure_ascii=True))
    else:
        print_clean_summary(console, items, dry_run)
        if skipped:
            console.print(
                f"Skipped {skipped} file{'s' if skipped != 1 else ''} that are not images."
            )
    if not items and not errors:
        err_console.print("No images found.")
    failed = bool(errors) or any(not i.ok for i in items)
    raise typer.Exit(EXIT_ERROR if failed else EXIT_OK)


def _clean_one(
    source: Source,
    out: Path,
    recursive: bool,
    rules: dict,
    taken: set[str],
    keep_orientation: bool,
    keep_color_profile: bool,
    dry_run: bool,
) -> CleanItem:
    item = CleanItem(_show(source.path), dry_run=dry_run)
    data, problem = _read(source.path)
    if data is None:
        item.error = problem
        return item
    original = read_metadata(data)
    item.had_thumbnail = original.has_thumbnail
    strip = strip_metadata(
        data,
        keep_orientation=keep_orientation,
        keep_color_profile=keep_color_profile,
        orientation=original.orientation,
    )
    item.strip = strip
    if not strip.ok or strip.data is None:
        item.error = _strip_error_text(strip.type, strip.error, strip.message)
        return item

    target = _output_path(source, out, recursive, strip.mime_type or MIME_TYPES["jpeg"], taken)
    item.output = str(target)
    if dry_run:
        item.verify = verify_clean(strip.data, rules)
        if not item.verify.clean:
            item.error = "cleaning would not remove everything"
        return item

    try:
        target.parent.mkdir(parents=True, exist_ok=True)
        with target.open("xb") as f:  # "x": fails instead of overwriting
            f.write(strip.data)
        written = target.read_bytes()
    except OSError as err:
        item.error = f"could not write {target}: {err.strerror or err}"
        return item

    item.verify = verify_clean(written, rules)
    if not item.verify.clean:
        try:
            target.unlink()
        except OSError:
            pass
        item.output = None
        item.error = "verification failed: metadata was still found, the output was deleted"
    return item


def _strip_error_text(ftype: str, error: str | None, message: str | None) -> str:
    if error == "unsupported" and ftype != "unknown":
        return (
            f"{ftype.upper()} can't be cleaned losslessly by the CLI. "
            "Use the website (it can redraw the image), or convert it to JPEG first."
        )
    if error == "unsupported":
        return "not an image MetaScrub can read"
    return f"the file is damaged ({message})" if message else "the file is damaged"


if __name__ == "__main__":  # pragma: no cover
    app()
