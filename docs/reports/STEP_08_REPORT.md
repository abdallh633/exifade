# Step 08 Report — Python CLI + Damaged-JPEG Salvage

> Written by Claude Code at the end of the step. The user gives this file to the planning assistant to get the next step.

## 1. Status
- Overall: ✅ Complete
- Date: 2026-12-08

## 2. What was built
**Part A: damaged-JPEG salvage (web)**
- `stripJpeg` has a salvage path. If the walker reached **SOS** and every part before it is in bounds, but the file breaks later (cut-off scan data, no EOI):
  - the header is cleaned with the normal keep/drop rules
  - everything after the last walked part is copied unchanged
  - `FF D9` is added unless the file already ends with it
  - the result is `partial: true` with the warning "This file was already damaged. Its hidden data was removed, but the picture itself was incomplete before cleaning."
- The dispatcher returns `method: 'lossless-partial'`. Salvage happens inside the lossless stripper, so it always runs **before** the canvas re-encode, which is never called for such a file.
- Damage **before** SOS (`bad_length.jpg`, a cut inside DQT) is still `malformed`.
- The clean panel shows "Lossless (file was damaged) ⚠️" (warning colour) plus the warning.
- `export-stripped` also exports damaged fixtures that strip OK, which adds `fixtures/stripped/truncated.jpg`. The Pillow test opens it with `LOAD_TRUNCATED_IMAGES` and checks that it has no EXIF and ends with `FF D9`.
- The dev browser check: `truncated.jpg` went from CRITICAL 100/100 to "Lossless (file was damaged) ⚠️, Verified clean" (5.3 KB → 2.6 KB). Re-dropping the result gives LOW 0/100 with no findings.

**Part B: the `metascrub` CLI**
- **Engine:** a Python port of the web core (table in §3). It reads, scores, strips (lossless, with the same salvage) and verifies, with the same field keys, sources, container labels and evidence texts as the website.
- **Reader:**
  - EXIF: Pillow (`Image.Exif().load()` on the raw TIFF block from the scanner, after the TIFF guard). Field names and value texts come from **exifr's own tables** (see §6).
  - IPTC: own APP13 / 8BIM 0x0404 parser.
  - XMP: **defusedxml** (`forbid_dtd=True`).
  - JPEG COM, and PNG `tEXt` / `zTXt` / `iTXt` (zlib with a **100 KB** output cap) / `tIME` / IHDR, and the JFIF header.
  - `read_metadata` never raises.
- **Commands:**
  - `scan`: rich panels and a summary table, or `--json` (only JSON on stdout). Exit 0/1/2.
  - `clean --out`: `<name>_clean.<ext>`, subfolders kept with `-r`; `--dry-run`, `--no-keep-orientation`, `--no-keep-color-profile`, `--json`. Every output is read back from disk and verified; an output that doesn't verify is deleted. Never overwrites: refuses `--out` inside an input folder, numbers names, opens files in `xb` mode.
  - `version`.
  - Shared rules: folders take images by magic bytes; hidden files and symlinks are skipped; files over 200 MB are skipped with a message; `--rules FILE` overrides the packaged rules.
- **Parity:**
  - `web/scripts/export-risk.mjs` writes `fixtures/expected_risk.json` (the website's result for all 20 fixtures). `test_parity.py` matches it exactly, and **passed first time**, without any change to the expected file.
  - `test_strip_parity.py`: the Python output is byte-identical to `fixtures/stripped/` for all 17 files, including the salvaged `truncated.jpg`.
- **Packaging:** `cli/metascrub_cli/data/rules.json` (a copy made by `cli/scripts/sync_rules.py`) and `tag_names.json` ship as package data. CI checks both, plus `expected_risk.json`, for staleness.

## 3. Files created or changed
| File | What it does |
|------|--------------|
| `web/src/core/strip/jpeg.js` | salvage path, `SALVAGE_WARNING` |
| `web/src/core/strip/index.js`, `common.js` | `method: 'lossless-partial'`, `partial` flag |
| `web/src/ui/cleanPanel.js`, `styles/components.css` | "Lossless (file was damaged) ⚠️" label + warning colour |
| `web/scripts/export-stripped.mjs` | also exports damaged fixtures that can be salvaged |
| `web/scripts/export-risk.mjs` (new) | `npm run export-risk` → `fixtures/expected_risk.json` |
| `web/scripts/export-tag-names.mjs` (new) | `npm run export-tag-names` → exifr tag names + value texts for the CLI |
| `web/package.json` | the two new npm scripts |
| `web/tests/strip.jpeg.test.js` etc. | salvage tests; tests that used `truncated.jpg` as "unfixable" now use `bad_length.jpg` |
| `fixtures/stripped/truncated.jpg`, `fixtures/expected_risk.json` (new) | web outputs the CLI is compared with |
| `cli/metascrub_cli/filetype.py` | `detect_type`, `MIME_TYPES` |
| `cli/metascrub_cli/walk.py` | `walk_jpeg/png/webp`, `walk`, `Part`, `Walk`, `Trailer` (10,000 cap) |
| `cli/metascrub_cli/scan.py` | `scan_containers` → `ScanResult(containers, blocks, trailer, malformed, notes)` |
| `cli/metascrub_cli/crc32.py` | `crc32` (zlib) |
| `cli/metascrub_cli/tiffguard.py` | `sanitize_tiff(bytearray, start, end) -> list[str]` |
| `cli/metascrub_cli/reader.py` | `read_metadata(bytes) -> MetadataResult` (`Field`, `GpsPosition`), `canonical_key` |
| `cli/metascrub_cli/format.py`, `units.py` | `format_value`, `format_date_text`, `with_unit`, `to_fixed` (JS rounding), `format_size` |
| `cli/metascrub_cli/rules.py` | `load_rules(path=None)`, `validate_rules`, `RulesError` |
| `cli/metascrub_cli/risk.py` | `assess_risk(result, rules) -> RiskReport` (`Finding`), `level_for_score` |
| `cli/metascrub_cli/strip/` | `strip_metadata(data, keep_orientation, keep_color_profile, orientation)` → `StripResult`; `jpeg.py` (+ salvage), `png.py`, `webp.py`, `orientation.py`, `common.py` |
| `cli/metascrub_cli/verify.py` | `verify_clean(bytes, rules) -> VerifyResult` |
| `cli/metascrub_cli/filename.py` | `clean_file_name`, `unique_names`, `numbered` (same rules as `core/filename.js`) |
| `cli/metascrub_cli/report.py` | rich panels, summary table, clean lines, the JSON shapes |
| `cli/metascrub_cli/main.py` | Typer commands `scan`, `clean`, `version` |
| `cli/metascrub_cli/data/rules.json`, `tag_names.json` (new) | package data |
| `cli/scripts/sync_rules.py` (new) | copy / `--check` the packaged rules |
| `cli/pyproject.toml` | `defusedxml>=0.7` dependency, package data |
| `cli/tests/conftest.py`, `test_filetype.py`, `test_scan.py`, `test_reader.py`, `test_parity.py`, `test_strip_parity.py`, `test_strip.py`, `test_security.py`, `test_cli.py` (new) | see §5 |
| `cli/tests/test_stripped_pixels.py` | salvaged-file check |
| `cli/README.md` | install, commands, examples, exit codes, CI/pre-commit, security notes |
| `.github/workflows/ci.yml` | export-risk + export-tag-names diff checks, `sync_rules.py --check` |
| `docs/PROGRESS.md`, this report | |

## 4. Acceptance criteria
- [x] Part A: `truncated.jpg` cleans in the browser (dev) with the "file was damaged" label, and re-dropping the result shows no findings. Checked in the dev server: "Lossless (file was damaged) ⚠️", Verified clean, 5.3 KB → 2.6 KB; the result re-dropped gives LOW 0/100, 0 findings.
- [x] All web and CLI tests pass, including **parity** (risk + byte-identical strip) for every fixture; lint/format/build clean; the CI diff checks pass for `fixtures/stripped`, `fixtures/expected_risk.json` and the rules copy. Web 622/622, CLI 372/372. Re-running the three exports locally gives no diff; `sync_rules.py --check` passes. CI itself runs after the push.
- [x] Manual runs, output pasted below.
- [x] Installed outside the repo: a fresh venv in a temp folder, `pip install <repo>/cli`, then `metascrub version` and `metascrub scan .` run from another folder. It printed `metascrub 0.1.0`, CRITICAL 100/100 for `gps_full.jpg`, HIGH 25/100 for `with_xmp.jpg`, exit 2. The installed package holds `data/rules.json` and `data/tag_names.json`.
- [x] `docs/PROGRESS.md` updated, `docs/reports/STEP_08_REPORT.md` written.

### Manual run 1: `metascrub scan fixtures/images`
(Run from `cmd` with `PYTHONIOENCODING=utf-8`; the exit code is in run 5.)
```
┌─────────────────────────── fixtures\images\bad_length.jpg ────────────────────────────┐
│ Could not be read: file is damaged                                                    │
└───────────────────────────────────────────────────────────────────────────────────────┘
┌─ fixtures\images\clean.jpg ───────────────────────────────────────────────────────────┐
│ LOW  risk score 0/100                                                                 │
│ No privacy-sensitive metadata found.                                                  │
└───────────────────────────────────────────────────────────────────────────────────────┘
┌─ fixtures\images\clean.png ───────────────────────────────────────────────────────────┐
│ LOW  risk score 0/100                                                                 │
│ No privacy-sensitive metadata found.                                                  │
└───────────────────────────────────────────────────────────────────────────────────────┘
┌─ fixtures\images\clean.webp ──────────────────────────────────────────────────────────┐
│ LOW  risk score 0/100                                                                 │
│ No privacy-sensitive metadata found.                                                  │
└───────────────────────────────────────────────────────────────────────────────────────┘
┌─ fixtures\images\device_only.jpg ─────────────────────────────────────────────────────┐
│ MEDIUM  risk score 8/100                                                              │
│ 📷 Camera or phone model  FakeCam +1 more                                             │
│ 🛠 Software used  FakeEditor 2.0                                                       │
└───────────────────────────────────────────────────────────────────────────────────────┘
┌─ fixtures\images\exif.webp ───────────────────────────────────────────────────────────┐
│ CRITICAL  risk score 80/100                                                           │
│ 📍 Exact location revealed  48.8584, 2.2945                                           │
│ 👤 A name is stored in the photo  Test User                                           │
│ 📷 Camera or phone model  FakeCam +1 more                                             │
│ 📝 Editing history  parseType: Resource; action: saved; when: 2024-05-01 14:40:00;    │
│ software… +1 more                                                                     │
│ 📍 Location: 48.85840, 2.29450                                                        │
└───────────────────────────────────────────────────────────────────────────────────────┘
┌─ fixtures\images\gps_full.jpg ────────────────────────────────────────────────────────┐
│ CRITICAL  risk score 100/100                                                          │
│ 📍 Exact location revealed  48.8584, 2.2945                                           │
│ 🔢 Camera serial number or unique ID  SN-TEST-0001 +2 more                            │
│ 👤 A name is stored in the photo  Test User +1 more                                   │
│ 🧭 Extra location details  35 m +2 more                                               │
│ 🖼️ Hidden preview image  2.1 KB                                                       │
│ 🕒 Date and time it was taken  2024-05-01 14:32:10                                    │
│ 📷 Camera or phone model  FakeCam +1 more                                             │
│ 🛠 Software used  FakeEditor 2.0                                                       │
│ 📍 Location: 48.85840, 2.29450 (altitude 35 m)                                        │
└───────────────────────────────────────────────────────────────────────────────────────┘
┌─ fixtures\images\gps_only.jpg ────────────────────────────────────────────────────────┐
│ CRITICAL  risk score 50/100                                                           │
│ 📍 Exact location revealed  48.8584, 2.2945                                           │
│ 📍 Location: 48.85840, 2.29450                                                        │
└───────────────────────────────────────────────────────────────────────────────────────┘
┌─ fixtures\images\jpeg_trailer.jpg ────────────────────────────────────────────────────┐
│ CRITICAL  risk score 65/100                                                           │
│ 📍 Exact location revealed  48.8584, 2.2945                                           │
│ 🕵️ Hidden data after the image  19 bytes                                              │
│ 📍 Location: 48.85840, 2.29450                                                        │
└───────────────────────────────────────────────────────────────────────────────────────┘
┌─ fixtures\images\orientation_6.jpg ───────────────────────────────────────────────────┐
│ CRITICAL  risk score 50/100                                                           │
│ 📍 Exact location revealed  48.8584, 2.2945                                           │
│ 📍 Location: 48.85840, 2.29450                                                        │
└───────────────────────────────────────────────────────────────────────────────────────┘
┌─ fixtures\images\png_as_jpg.jpg ──────────────────────────────────────────────────────┐
│ LOW  risk score 0/100                                                                 │
│ No privacy-sensitive metadata found.                                                  │
└───────────────────────────────────────────────────────────────────────────────────────┘
┌─ fixtures\images\png_trailer.png ─────────────────────────────────────────────────────┐
│ HIGH  risk score 15/100                                                               │
│ 🕵️ Hidden data after the image  19 bytes                                              │
└───────────────────────────────────────────────────────────────────────────────────────┘
┌─ fixtures\images\text_chunks.png ─────────────────────────────────────────────────────┐
│ CRITICAL  risk score 86/100                                                           │
│ 📍 Exact location revealed  48.8584, 2.2945                                           │
│ 👤 A name is stored in the photo  Test User                                           │
│ 🕒 Date and time it was taken  2024-05-01 14:32:10                                    │
│ 💬 Hidden comment or description  private note                                        │
│ 📍 Location: 48.85840, 2.29450                                                        │
└───────────────────────────────────────────────────────────────────────────────────────┘
┌─ fixtures\images\truncated.jpg ───────────────────────────────────────────────────────┐
│ CRITICAL  risk score 100/100                                                          │
│ 📍 Exact location revealed  48.8584, 2.2945                                           │
│ 🔢 Camera serial number or unique ID  SN-TEST-0001 +2 more                            │
│ 👤 A name is stored in the photo  Test User +1 more                                   │
│ 🧭 Extra location details  35 m +2 more                                               │
│ 🖼️ Hidden preview image  2.1 KB                                                       │
│ 🕒 Date and time it was taken  2024-05-01 14:32:10                                    │
│ 📷 Camera or phone model  FakeCam +1 more                                             │
│ 🛠 Software used  FakeEditor 2.0                                                       │
│ 📍 Location: 48.85840, 2.29450 (altitude 35 m)                                        │
│ ⚠️ The file is damaged; what could be read is shown.                                  │
└───────────────────────────────────────────────────────────────────────────────────────┘
┌─ fixtures\images\with_comment.jpg ────────────────────────────────────────────────────┐
│ MEDIUM  risk score 8/100                                                              │
│ 💬 Hidden comment or description  secret comment                                      │
└───────────────────────────────────────────────────────────────────────────────────────┘
┌─ fixtures\images\with_icc.jpg ────────────────────────────────────────────────────────┐
│ CRITICAL  risk score 50/100                                                           │
│ 📍 Exact location revealed  48.8584, 2.2945                                           │
│ 📍 Location: 48.85840, 2.29450                                                        │
└───────────────────────────────────────────────────────────────────────────────────────┘
┌─ fixtures\images\with_iptc.jpg ───────────────────────────────────────────────────────┐
│ HIGH  risk score 35/100                                                               │
│ 👤 A name is stored in the photo  Test User                                           │
│ 🏙️ Place name written in the photo  Paris +1 more                                     │
└───────────────────────────────────────────────────────────────────────────────────────┘
┌─ fixtures\images\with_xmp.jpg ────────────────────────────────────────────────────────┐
│ HIGH  risk score 25/100                                                               │
│ 👤 A name is stored in the photo  Test User                                           │
│ 📝 Editing history  parseType: Resource; action: saved; when: 2024-05-01 14:40:00;    │
│ software… +1 more                                                                     │
└───────────────────────────────────────────────────────────────────────────────────────┘
           Summary           
┌──────────────────────┬────┐
│ Files scanned        │ 18 │
│ Critical             │  8 │
│ High                 │  3 │
│ Medium               │  2 │
│ Low                  │  4 │
│ Unreadable           │  1 │
│ Reveal a location    │  8 │
│ Skipped (not images) │  2 │
└──────────────────────┴────┘
```

### Manual run 2: `metascrub scan fixtures/images --json | python -m json.tool | head -40`
```
[
    {
        "path": "fixtures\\images\\bad_length.jpg",
        "type": "jpeg",
        "assessable": false,
        "score": 0,
        "level": null,
        "findings": [],
        "gps": null,
        "hasThumbnail": false,
        "trailer": null,
        "malformed": true,
        "error": "corrupt"
    },
    {
        "path": "fixtures\\images\\clean.jpg",
        "type": "jpeg",
        "assessable": true,
        "score": 0,
        "level": "low",
        "findings": [],
        "gps": null,
        "hasThumbnail": false,
        "trailer": null,
        "malformed": false,
        "error": null
    },
    {
        "path": "fixtures\\images\\clean.png",
        "type": "png",
        "assessable": true,
        "score": 0,
        "level": "low",
        "findings": [],
        "gps": null,
        "hasThumbnail": false,
        "trailer": null,
        "malformed": false,
        "error": null
    },
```

### Manual run 3: `metascrub clean fixtures/images --out %TEMP%\ms_out`
```
✗ fixtures\images\bad_length.jpg  the file is damaged (JPEG segment FFE1 at offset 2 has 
length 65520, which runs past the end of the file)
✓ fixtures\images\clean.jpg → clean_clean.jpg  (7.9 KB → 7.9 KB, removed: nothing)
✓ fixtures\images\clean.png → clean_clean.png  (5.0 KB → 5.0 KB, removed: nothing)
✓ fixtures\images\clean.webp → clean_clean.webp  (3.0 KB → 3.0 KB, removed: nothing)
✓ fixtures\images\device_only.jpg → device_only_clean.jpg  (8.0 KB → 7.9 KB, removed: 
EXIF)
✓ fixtures\images\exif.webp → exif_clean.webp  (4.1 KB → 3.0 KB, removed: EXIF, XMP)
✓ fixtures\images\gps_full.jpg → gps_full_clean.jpg  (10.6 KB → 7.9 KB, removed: EXIF, 
thumbnail)
✓ fixtures\images\gps_only.jpg → gps_only_clean.jpg  (8.1 KB → 7.9 KB, removed: EXIF)
✓ fixtures\images\jpeg_trailer.jpg → jpeg_trailer_clean.jpg  (8.1 KB → 7.9 KB, removed: 
EXIF, hidden trailer)
✓ fixtures\images\orientation_6.jpg → orientation_6_clean.jpg  (9.5 KB → 9.4 KB, removed:
EXIF)
✓ fixtures\images\png_as_jpg.jpg → png_as_jpg_clean.png  (5.0 KB → 5.0 KB, removed: 
nothing)
✓ fixtures\images\png_trailer.png → png_trailer_clean.png  (5.0 KB → 5.0 KB, removed: 
hidden trailer)
✓ fixtures\images\text_chunks.png → text_chunks_clean.png  (5.2 KB → 5.0 KB, removed: 
text, time, EXIF)
✓ fixtures\images\truncated.jpg → truncated_clean.jpg  (5.3 KB → 2.6 KB, removed: EXIF, 
thumbnail)  ⚠️ file was damaged
✓ fixtures\images\with_comment.jpg → with_comment_clean.jpg  (7.9 KB → 7.9 KB, removed: 
comment)
✓ fixtures\images\with_icc.jpg → with_icc_clean.jpg  (8.7 KB → 8.5 KB, removed: EXIF)
✓ fixtures\images\with_iptc.jpg → with_iptc_clean.jpg  (8.0 KB → 7.9 KB, removed: IPTC)
✓ fixtures\images\with_xmp.jpg → with_xmp_clean.jpg  (8.8 KB → 7.9 KB, removed: XMP)
Cleaned 17 files (8.2 KB of metadata removed, every output verified), 1 failed
Skipped 2 files that are not images.
EXIT 1
```
Folder listing (`dir /b %TEMP%\ms_out`):
```
clean_clean.jpg
clean_clean.png
clean_clean.webp
device_only_clean.jpg
exif_clean.webp
gps_full_clean.jpg
gps_only_clean.jpg
jpeg_trailer_clean.jpg
orientation_6_clean.jpg
png_as_jpg_clean.png
png_trailer_clean.png
text_chunks_clean.png
truncated_clean.jpg
with_comment_clean.jpg
with_icc_clean.jpg
with_iptc_clean.jpg
with_xmp_clean.jpg
```
Exit 1 is expected here: `bad_length.jpg` is damaged before the image data, so it can't be cleaned. `garbage.jpg` and `not_image.txt` aren't images, so they are skipped.

### Manual run 4: `metascrub scan %TEMP%\ms_out` (every file low/0)
```
┌─ C:\Users\abdal\AppData\Local\Temp\ms_out\clean_clean.jpg ────────────────────────────┐
│ LOW  risk score 0/100                                                                 │
│ No privacy-sensitive metadata found.                                                  │
└───────────────────────────────────────────────────────────────────────────────────────┘
┌─ C:\Users\abdal\AppData\Local\Temp\ms_out\clean_clean.png ────────────────────────────┐
│ LOW  risk score 0/100                                                                 │
│ No privacy-sensitive metadata found.                                                  │
└───────────────────────────────────────────────────────────────────────────────────────┘
┌─ C:\Users\abdal\AppData\Local\Temp\ms_out\clean_clean.webp ───────────────────────────┐
│ LOW  risk score 0/100                                                                 │
│ No privacy-sensitive metadata found.                                                  │
└───────────────────────────────────────────────────────────────────────────────────────┘
┌─ C:\Users\abdal\AppData\Local\Temp\ms_out\device_only_clean.jpg ──────────────────────┐
│ LOW  risk score 0/100                                                                 │
│ No privacy-sensitive metadata found.                                                  │
└───────────────────────────────────────────────────────────────────────────────────────┘
┌─ C:\Users\abdal\AppData\Local\Temp\ms_out\exif_clean.webp ────────────────────────────┐
│ LOW  risk score 0/100                                                                 │
│ No privacy-sensitive metadata found.                                                  │
└───────────────────────────────────────────────────────────────────────────────────────┘
┌─ C:\Users\abdal\AppData\Local\Temp\ms_out\gps_full_clean.jpg ─────────────────────────┐
│ LOW  risk score 0/100                                                                 │
│ No privacy-sensitive metadata found.                                                  │
└───────────────────────────────────────────────────────────────────────────────────────┘
┌─ C:\Users\abdal\AppData\Local\Temp\ms_out\gps_only_clean.jpg ─────────────────────────┐
│ LOW  risk score 0/100                                                                 │
│ No privacy-sensitive metadata found.                                                  │
└───────────────────────────────────────────────────────────────────────────────────────┘
┌─ C:\Users\abdal\AppData\Local\Temp\ms_out\jpeg_trailer_clean.jpg ─────────────────────┐
│ LOW  risk score 0/100                                                                 │
│ No privacy-sensitive metadata found.                                                  │
└───────────────────────────────────────────────────────────────────────────────────────┘
┌─ C:\Users\abdal\AppData\Local\Temp\ms_out\orientation_6_clean.jpg ────────────────────┐
│ LOW  risk score 0/100                                                                 │
│ No privacy-sensitive metadata found.                                                  │
└───────────────────────────────────────────────────────────────────────────────────────┘
┌─ C:\Users\abdal\AppData\Local\Temp\ms_out\png_as_jpg_clean.png ───────────────────────┐
│ LOW  risk score 0/100                                                                 │
│ No privacy-sensitive metadata found.                                                  │
└───────────────────────────────────────────────────────────────────────────────────────┘
┌─ C:\Users\abdal\AppData\Local\Temp\ms_out\png_trailer_clean.png ──────────────────────┐
│ LOW  risk score 0/100                                                                 │
│ No privacy-sensitive metadata found.                                                  │
└───────────────────────────────────────────────────────────────────────────────────────┘
┌─ C:\Users\abdal\AppData\Local\Temp\ms_out\text_chunks_clean.png ──────────────────────┐
│ LOW  risk score 0/100                                                                 │
│ No privacy-sensitive metadata found.                                                  │
└───────────────────────────────────────────────────────────────────────────────────────┘
┌─ C:\Users\abdal\AppData\Local\Temp\ms_out\truncated_clean.jpg ────────────────────────┐
│ LOW  risk score 0/100                                                                 │
│ No privacy-sensitive metadata found.                                                  │
└───────────────────────────────────────────────────────────────────────────────────────┘
┌─ C:\Users\abdal\AppData\Local\Temp\ms_out\with_comment_clean.jpg ─────────────────────┐
│ LOW  risk score 0/100                                                                 │
│ No privacy-sensitive metadata found.                                                  │
└───────────────────────────────────────────────────────────────────────────────────────┘
┌─ C:\Users\abdal\AppData\Local\Temp\ms_out\with_icc_clean.jpg ─────────────────────────┐
│ LOW  risk score 0/100                                                                 │
│ No privacy-sensitive metadata found.                                                  │
└───────────────────────────────────────────────────────────────────────────────────────┘
┌─ C:\Users\abdal\AppData\Local\Temp\ms_out\with_iptc_clean.jpg ────────────────────────┐
│ LOW  risk score 0/100                                                                 │
│ No privacy-sensitive metadata found.                                                  │
└───────────────────────────────────────────────────────────────────────────────────────┘
┌─ C:\Users\abdal\AppData\Local\Temp\ms_out\with_xmp_clean.jpg ─────────────────────────┐
│ LOW  risk score 0/100                                                                 │
│ No privacy-sensitive metadata found.                                                  │
└───────────────────────────────────────────────────────────────────────────────────────┘
         Summary          
┌───────────────────┬────┐
│ Files scanned     │ 17 │
│ Critical          │  0 │
│ High              │  0 │
│ Medium            │  0 │
│ Low               │ 17 │
│ Unreadable        │  0 │
│ Reveal a location │  0 │
└───────────────────┴────┘
EXIT 0
```

### Manual run 5: `echo %ERRORLEVEL%` after a scan of `fixtures/images`
```
2
```

## 5. Test results
- Web tests: **622 passed** / 0 failed (31 files), `npm test`
- CLI tests: **372 passed** / 0 failed, `pytest cli`
  - test_parity: 20 fixtures plus the packaged-rules check
  - test_strip_parity: 17 files
  - test_reader / test_scan / test_filetype against `expected.json`
  - test_strip: idempotent, input unchanged, orientation/ICC keep/drop, salvage, bad files, PNG CRCs, WebP RIFF/flags
  - test_security: billion laughs + external entity → no expansion and a note; a 50 MB zTXt bomb capped at 100 KB; the impossible-count EXIF read in < 200 ms; 200-round byte-flip fuzz × 3 fixtures with a 1 s limit per round
  - test_cli: 23 command tests
- Lint: ESLint clean, Prettier clean, `ruff check` + `ruff format --check` clean
- Build: OK (`vite build`)
```
 Test Files  31 passed (31)
      Tests  622 passed (622)
372 passed in 2.65s
```

## 6. Deviations from the plan
- **Field names come from exifr, not from `PIL.ExifTags`.** Pillow and exifr name about 200 tags differently. For example, 0x0132 is `DateTime` in Pillow but `ModifyDate` in exifr; 0x0201 is `JpegIFOffset` vs `ThumbnailOffset`. With Pillow's names the risk results could not match. Pillow still parses the EXIF; only the names and value texts (`Orientation 6` → "Rotate 90 CW") come from `cli/metascrub_cli/data/tag_names.json`, written by the new `npm run export-tag-names` and checked in CI.
- **`zTXt` / compressed `iTXt` are decompressed** in the CLI, as the step asked (with the 100 KB cap). The website still shows them as "compressed text chunk". No fixture has one, so parity isn't affected, but for such a file the CLI's evidence text would show the real text where the website shows the placeholder.
- **The CLI never re-encodes.** HEIC, AVIF, GIF and TIFF can be scanned (TIFF's EXIF directly; HEIC/AVIF by finding the embedded `Exif\0\0` + TIFF header), but `clean` reports them as unsupported and points to the website. This matches "no re-encode in the CLI" in the step's module table.
- **Exit code 2 wins over 1.** `fixtures/images` contains `bad_length.jpg` (unreadable, so an error) and several high/critical files, and the step expects `2` for it. So "at least one high or critical file" takes priority over errors. This is documented in `--help` and the README.
- **`clean` also accepts `--rules`.** Verification uses the rules, so it should be possible to point it at the same file as `scan`.
- **Two small extras:**
  - `scan` JSON has an `error` key (`unsupported` / `corrupt` / the skip reason), so unreadable files can be told apart.
  - `clean --json` prints `[{path, output, ok, dryRun, method, verified, originalSize, cleanedSize, removed, kept, warnings, error}]`.

## 7. Important decisions and details for the next step
- **Regenerate after changing the web engine:**
  - `npm run export-stripped`, `npm run export-risk` (and `npm run export-tag-names` after an exifr upgrade), then commit `fixtures/stripped/`, `fixtures/expected_risk.json` and `cli/metascrub_cli/data/tag_names.json`. CI fails on any diff.
  - After editing `shared/rules.json`, run `python cli/scripts/sync_rules.py`.
- **`expected_risk.json` shape:** `{ name: { assessable, score, level, findings: [{id, severity, evidence}], counts, fieldKeys: [sorted "source:key", technical sources excluded] } }`.
- **Python API (pure functions on `bytes`):**
  - `read_metadata`, `assess_risk(result, rules)`, `strip_metadata(data, *, keep_orientation=True, keep_color_profile=True, orientation=<auto>)`, `verify_clean(data, rules)`, `load_rules(path=None)`.
  - Dataclass fields use snake_case: `has_thumbnail`, `thumbnail_bytes`, `matched_fields`, `cleaned_size`…
- **JS number formatting is copied exactly:**
  - `to_fixed` rounds halves away from zero on the exact binary value, like `toFixed`; Python's `format` rounds halves to even.
  - `format_number` gives `35.0` → `"35"`.
- **XMP structures follow exifr:** an `rdf:li` with attributes becomes a dict that includes `parseType`, and a single-item Seq/Bag/Alt is unwrapped. That's why the evidence is "parseType: Resource; action: saved; …".
- **CLI exit codes:**
  - `scan`: 2 if any file is high/critical, else 1 if anything was unreadable/missing/too large, else 0.
  - `clean`: 1 if any file failed, else 0.
- **Windows console:** the CLI sets `errors="replace"` on stdout/stderr, so a cp1252 pipe shows `?` instead of crashing. Use `PYTHONIOENCODING=utf-8` (or Windows Terminal) for emoji.

## 8. Known issues / TODO
- HEIC/AVIF EXIF is found by a byte search, not a real ISO-BMFF box parser. That's good enough for reading, but a crafted file could hide its EXIF from the CLI. The website (exifr) parses the boxes.
- Extended XMP (several APP1 segments) isn't merged, on the web or in the CLI. Only the main packet is read. Both strip all APP1 segments, so cleaning isn't affected.
- `pre-commit` with `types: [image]` would also pass SVG/ICO files, which the CLI reports as "not a supported image" (exit 1). The README example could narrow the types if that matters.
- The CI diff checks were run locally, not yet in GitHub Actions (that happens after the push).

## 9. Current project tree
```
metascrub/
├── CLAUDE.md, README.md, LICENSE, SECURITY.md, ruff.toml
├── .github/workflows/  ci.yml, deploy.yml
├── docs/
│   ├── PROJECT_PLAN.md, PROGRESS.md, ARCHITECTURE.md, FORMAT_NOTES.md
│   ├── steps/       STEP_01 … STEP_08
│   ├── reports/     REPORT_TEMPLATE.md, STEP_01 … STEP_08
│   └── screenshots/
├── shared/          rules.json, rules.schema.json, RULES.md
├── fixtures/
│   ├── generate_fixtures.py, expected.json, expected_risk.json
│   ├── images/      20 test files
│   └── stripped/    17 web-cleaned files
├── web/
│   ├── index.html, vite.config.js, package.json, eslint.config.js
│   ├── scripts/     export-stripped.mjs, export-risk.mjs, export-tag-names.mjs
│   ├── src/         main.js, core/ (+ strip/), ui/, styles/
│   └── tests/       31 test files
└── cli/
    ├── pyproject.toml, README.md
    ├── scripts/     sync_rules.py
    ├── metascrub_cli/
    │   ├── main.py, report.py, reader.py, risk.py, rules.py, verify.py, filename.py
    │   ├── filetype.py, walk.py, scan.py, tiffguard.py, crc32.py, format.py, units.py
    │   ├── strip/   __init__.py, common.py, jpeg.py, png.py, webp.py, orientation.py
    │   └── data/    rules.json, tag_names.json
    └── tests/       conftest.py + 12 test files
```

## 10. Versions
- Node v26.14.0, npm 11.21.3
- vite 8.4.1, vitest 5.1.2, exifr 7.1.3, leaflet 1.9.4, jszip 3.10.2
- Python 3.12.10, Pillow 13.0.0, typer 0.29.3, rich 15.0.0, defusedxml 0.7.1, pytest 9.2, ruff 0.17.6

## 11. Suggested commit message
`feat: python cli with parity to the web engine, plus damaged-jpeg salvage`
