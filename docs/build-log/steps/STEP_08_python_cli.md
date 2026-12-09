# Step 08 — Python CLI (+ damaged-JPEG salvage on the web)

## Goal
**Part A (small, web):** let damaged JPEGs still have their metadata removed, instead of failing. Right now `truncated.jpg` still contains GPS but can't be cleaned, because Chrome refuses to decode incomplete JPEGs.

**Part B (main, Python):** build the `metascrub` command-line tool, which scans and cleans whole folders. It must give **exactly the same results as the website**: same risk scores and findings (from `shared/rules.json` + `shared/RULES.md`), and **byte-identical cleaned files**.

## Context from earlier reports
- CLI skeleton (Step 01): package `metascrub_cli`, Typer app in `main.py` with an empty `@app.callback()`, `console = Console()`, the `version` command. Ruff config in the root `ruff.toml`.
- `shared/RULES.md` documents the exact algorithm: case-insensitive keys/sources, container labels, rule-key match order, evidence format (80 characters, "+N more", units), sort severity → weight → id, level = max(score level, top severity), technical sources/keys, groups
- Canonical keys/sources (Step 03/04 reports): e.g. `BodySerialNumber` (exifr calls it `SerialNumber`), `By-line`, `Comment` (source `comment`), XMP local names (`creator`, `CreatorTool`, `History`), PNG `tIME` with source `png-time`, PNG text with source `png-text`
- Stripping rules: `docs/FORMAT_NOTES.md` + the Step 06 keep/drop tables. `fixtures/stripped/` holds the website's output for every valid fixture.
- Pixel check (`cli/tests/test_stripped_pixels.py`) already exists

## Part A — Damaged JPEG salvage (web)
### A1. Partial strip — `web/src/core/strip/jpeg.js` (+ `walk.js` if needed)
Today `requireWellFormed` throws for any malformed JPEG. Add a **salvage path**: if the segment walk reaches **SOS** with every segment before it inside bounds, but the file breaks later (missing EOI / truncated entropy data):
- Build the cleaned header with the normal keep/drop rules
- Copy the bytes from SOS to the end of the file unchanged
- Append `FF D9` (EOI) if it's missing, so viewers can show the partial image
- Return `method: 'lossless-partial'` with the warning: "This file was already damaged. Its hidden data was removed, but the picture itself was incomplete before cleaning."
- If the damage is **before** SOS (e.g. `bad_length.jpg`) → still `malformed` (nothing is safe to copy)
- The dispatcher tries salvage **before** the canvas re-encode
- `verifyClean` must accept the salvaged output (no findings, no metadata containers)

### A2. UI + tests
- Clean panel method label: "Lossless (file was damaged) ⚠️" + the warning
- Tests:
  - `truncated.jpg` → `ok: true`, `method: 'lossless-partial'`, GPS gone, `verifyClean` clean, the scan data before the cut is identical, ends with `FF D9`
  - `bad_length.jpg` → still malformed
  - A hand-built JPEG cut in the middle of a header segment → malformed
  - The fuzz test still passes
- Add `truncated.jpg` to `export-stripped` → `fixtures/stripped/truncated.jpg`
- The pixel test can't compare pixels for it (the original can't be fully decoded). Instead assert that Pillow opens the stripped file with `ImageFile.LOAD_TRUNCATED_IMAGES = True` and that it has no EXIF.

## Part B — Python CLI
### B1. Package layout — `cli/metascrub_cli/`
| Module | Job | Port of (web) |
|---|---|---|
| `filetype.py` | `detect_type(data: bytes) -> str` | `core/filetype.js` |
| `walk.py` | `walk_jpeg/png/webp`, bounds-checked, 10,000 cap, trailer | `core/walk.js` |
| `scan.py` | `scan_containers` with the same labels | `core/scan.js` |
| `crc32.py` | use `zlib.crc32` (same CRC-32) | `core/crc32.js` |
| `reader.py` | `read_metadata(data) -> MetadataResult` (dataclass or dict) with the same keys/sources | `core/reader.js` |
| `tiffguard.py` | the same impossible-count guard before Pillow parses EXIF | `core/tiff.js` |
| `rules.py` | load + validate `rules.json` | — |
| `risk.py` | `assess_risk(result, rules)` following RULES.md exactly | `core/risk.js` |
| `units.py` | the `withUnit` table | `core/format.js` |
| `strip/jpeg.py`, `png.py`, `webp.py`, `orientation.py`, `__init__.py` | lossless strippers + salvage + dispatcher (no re-encode in the CLI) | `core/strip/*` |
| `verify.py` | `verify_clean` | `core/verify.js` |
| `report.py` | rich output | — |
| `main.py` | Typer commands | — |

WebP cleaning is included (it's simple, and keeps parity with the web).

### B2. Reader in Python
- EXIF / GPS / IFD1: use **Pillow** (`Image.open` → `getexif()`, `get_ifd(0x8769)` Exif, `get_ifd(0x8825)` GPS, `get_ifd(0xA005)` Interop) with `PIL.ExifTags` names. Map them to the web's canonical keys/sources (`ifd0`, `exif`, `gps`, `ifd1`, `interop`).
  - Run the **TIFF guard** on the raw EXIF bytes first
  - For PNG `eXIf` / WebP `EXIF` / damaged JPEGs, parse the raw TIFF block from the scanner (`Image.Exif().load(...)`)
  - Decimal GPS with the N/S/E/W sign, altitude (negative if `AltitudeRef = 1`)
  - Thumbnail: IFD1 `JPEGInterchangeFormat`/`Length` → `has_thumbnail`, `thumbnail_bytes`
  - Orientation: 1–8 | None
- **IPTC**: parse the APP13 8BIM 0x0404 records yourself (2:80 → `By-line`, 2:90 `City`, 2:101 `Country`, 2:116 `CopyrightNotice`, …), with source `iptc` and the same names as the web
- **XMP**: parse with **`defusedxml`** (add it as a dependency). This protects against XML attacks like "billion laughs" and external entities in a crafted file. Mention it in the README security notes. Use local names (`creator`, `CreatorTool`, `History`, `City`…), with source `xmp`.
- JPEG COM → `Comment`/`comment`. PNG tEXt/iTXt/zTXt → keyword/`png-text` (zTXt and compressed iTXt via `zlib.decompress` with a **size cap of 100 KB**, to block a zip bomb). tIME → `tIME`/`png-time`.
- Values for display: dates as `2024-05-01 14:32:10`, no time-zone conversion
- **Never raises** on bad input: `ok`, `malformed`, `error` with the same meanings as the web

### B3. Parity with the website (the key proof)
- `web/scripts/export-risk.mjs` (+ npm script `export-risk`) writes `fixtures/expected_risk.json`: for every fixture, the website's `{ assessable, score, level, findings: [{id, severity, evidence}], counts, fieldKeys: [sorted "source:key"] }`
  - CI web job: run it and `git diff --exit-code` (like export-stripped)
- `cli/tests/test_parity.py`: for every fixture, the Python result equals `expected_risk.json`, field by field (score, level, finding ids in order, evidence strings, counts, and the set of `source:key` excluding technical sources). **Any difference is a bug. Fix the code, not the test.**
- `cli/tests/test_strip_parity.py`: for every file in `fixtures/stripped/`, the Python strip output (default options) is **byte-identical** to the web's
- **Rules data:** the package must work when installed (not only in the repo)
  - Copy `shared/rules.json` → `cli/metascrub_cli/data/rules.json` with a small script `cli/scripts/sync_rules.py`
  - Include it as package data
  - CI fails if the two files differ
  - At runtime: `--rules PATH` override, else the package data

### B4. Commands
```
metascrub scan PATH... [--recursive] [--json] [--rules FILE]
metascrub clean PATH... --out DIR [--recursive] [--no-keep-orientation]
                 [--no-keep-color-profile] [--json] [--dry-run]
metascrub version
```
**scan**
- Files and/or folders. Folders take image types by magic bytes, not extension. Skip hidden files and symlinks.
- Rich output per file: a panel with the level + score, findings (icon, title, evidence), and the GPS line, plus a summary table at the end: files, by level, how many reveal a location
- `--json`: a stable JSON array on stdout (**only JSON on stdout**; messages go to stderr): `[{ path, type, assessable, score, level, findings: [...], gps, hasThumbnail, trailer, malformed }]`

**clean**
- Writes `<name>_clean.<ext>` into `--out`, keeping the subfolder structure with `--recursive`
- **Never overwrites originals**:
  - refuse if `--out` is the same as, or inside, any input folder
  - refuse to overwrite an existing output file (add a number instead, like the web)
- Safe names: the same sanitize rules as `core/filename.js`
- Runs `verify_clean` on every output. Not verified → delete that output and report a failure.
- `--dry-run`: show what would be removed, write nothing
- Prints a per-file line: `✓ gps_full.jpg → gps_full_clean.jpg  (10.6 KB → 7.9 KB, removed: EXIF, thumbnail)`, and a summary

**Exit codes** (document them in `--help` and the README):
- `0` OK
- `1` errors (unreadable files, failed cleans, bad arguments)
- `2` scan only: at least one file is **high or critical**, which makes it usable as a CI/pre-commit check, e.g. "fail if any photo in uploads/ has GPS"

**Limits:** skip files over 200 MB with a message.

### B5. Tests — `cli/tests/`
- `test_filetype.py`, `test_scan.py` (containers + trailers equal `expected.json` for all fixtures), `test_reader.py` (GPS/fields/thumbnail/orientation equal `expected.json`)
- `test_parity.py` + `test_strip_parity.py` (above)
- `test_strip.py`: idempotent, input not modified, orientation keep/drop, ICC keep/drop, salvage of `truncated.jpg`, bad files → errors, PNG CRCs valid
- `test_security.py`:
  - an XMP with an entity-expansion bomb → no expansion, no crash
  - a zTXt that decompresses to > 100 KB → capped
  - the impossible-count EXIF → fast (< 200 ms)
  - a 200-round byte-flip fuzz on 3 fixtures with a time limit per round
- `test_cli.py` (Typer `CliRunner`, `tmp_path`):
  - scan text + `--json` (valid JSON, only JSON on stdout)
  - exit codes 0/1/2
  - clean writes verified files with the right names
  - refuses `--out` inside an input folder
  - doesn't overwrite (adds a number)
  - `--dry-run` writes nothing
  - `--recursive` keeps subfolders
  - a non-image in the folder is skipped

### B6. Docs
- `cli/README.md`: install (`pip install -e "cli[dev]"`, or `pipx install ./cli`), commands, example output, exit codes, the CI/pre-commit example, and the security notes (defusedxml, decompression cap, TIFF guard, never overwrites)
- `docs/PROGRESS.md` + the report

## Acceptance criteria
- [ ] Part A: `truncated.jpg` cleans in the browser (dev) with the "file was damaged" label, and re-dropping the result shows no findings
- [ ] All web and CLI tests pass, including **parity** (risk + byte-identical strip) for every fixture; lint/format/build clean; the CI diff checks pass for `fixtures/stripped`, `fixtures/expected_risk.json` and the rules copy
- [ ] Manual run, with the output pasted in the report:
  - `metascrub scan fixtures/images`
  - `metascrub scan fixtures/images --json | python -m json.tool | head -40`
  - `metascrub clean fixtures/images --out %TEMP%\ms_out` (+ the folder listing)
  - `metascrub scan %TEMP%\ms_out` → every file low/0
  - `echo %ERRORLEVEL%` after a scan of `fixtures/images` → `2`
- [ ] Installed outside the repo (`pipx install ./cli` or a fresh venv + `pip install ./cli`, then run from another folder): `metascrub scan` works with the packaged rules
- [ ] `docs/PROGRESS.md` updated, `docs/reports/STEP_08_REPORT.md` written

## Commit
`feat: python cli with parity to the web engine, plus damaged-jpeg salvage`
