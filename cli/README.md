# metascrub-cli

The command-line companion to the MetaScrub website. It scans whole folders of photos for
privacy-sensitive metadata (GPS location, camera serial numbers, names, dates, editing
history, hidden thumbnails, data after the end of the image) and writes cleaned copies.

- **Same engine as the website.** It uses the same risk rules (`shared/rules.json`) and the
  same field names. Tests check that every fixture gets the same score, level, findings and
  evidence text as on the website, and that cleaned files are **byte-identical** to the
  website's output.
- **Lossless.** JPEG, PNG and WebP are cleaned by leaving out metadata blocks, never by
  re-encoding, so not one pixel changes.
- **Offline.** Nothing is uploaded or sent anywhere.
- **Never touches originals.** Cleaned copies go to a separate folder, and every copy is read
  back and verified.

## Install

Python 3.10 or newer. Current version: **1.0.0** (`metascrub version`).

```bash
# straight from GitHub, as an isolated tool (recommended)
pipx install "git+https://github.com/abdallh633/metascrub.git#subdirectory=cli"

# from a clone of the repo (run in the repo root)
pipx install ./cli               # as a tool
pip install ./cli                # or into the current environment
pip install -e "cli[dev]"        # for development (adds pytest, ruff, piexif, pip-audit)
```

## Commands

```
metascrub scan PATH... [--recursive] [--json] [--rules FILE]
metascrub clean PATH... --out DIR [--recursive] [--no-keep-orientation]
                [--no-keep-color-profile] [--json] [--dry-run] [--rules FILE]
metascrub version
```

`PATH` can be files and/or folders. In folders, images are found by their **content**
(magic bytes), not their extension. Hidden files, hidden folders and symbolic links are
skipped. Use `--recursive` (`-r`) to include subfolders. Files over 200 MB are skipped with
a message.

### scan

Shows a panel per file with the risk level and score, every finding with its evidence, and
the GPS position, then a summary table.

```
┌─ fixtures\images\gps_full.jpg ──────────────────────────────────────────┐
│ CRITICAL  risk score 100/100                                            │
│ 📍 Exact location revealed  48.8584, 2.2945                             │
│ 🔢 Camera serial number or unique ID  SN-TEST-0001 +2 more              │
│ 👤 A name is stored in the photo  Test User +1 more                     │
│ 🧭 Extra location details  35 m +2 more                                 │
│ 🖼️ Hidden preview image  2.1 KB                                         │
│ 🕒 Date and time it was taken  2024-05-01 14:32:10                      │
│ 📷 Camera or phone model  FakeCam +1 more                               │
│ 🛠 Software used  FakeEditor 2.0                                         │
│ 📍 Location: 48.85840, 2.29450 (altitude 35 m)                          │
└─────────────────────────────────────────────────────────────────────────┘
```

`--json` prints only JSON on stdout (messages go to stderr): an array of
`{ path, type, assessable, score, level, findings, gps, hasThumbnail, trailer, malformed, error }`.

### clean

Writes `<name>_clean.<ext>` into `--out` (with `--recursive`, the subfolders are kept).

```
✓ fixtures\images\gps_full.jpg → gps_full_clean.jpg  (10.6 KB → 7.9 KB, removed: EXIF, thumbnail)
✓ fixtures\images\truncated.jpg → truncated_clean.jpg  (5.3 KB → 2.6 KB, removed: EXIF, thumbnail)  ⚠️ file was damaged
Cleaned 17 files (8.2 KB of metadata removed, every output verified), 1 failed
```

- The rotation tag is kept (as a tiny orientation-only EXIF) so photos stay upright; the
  colour profile is kept so colours stay right. Turn these off with
  `--no-keep-orientation` / `--no-keep-color-profile`.
- `--dry-run` shows what would be removed and writes nothing.
- A damaged JPEG whose image data is cut off is still cleaned: its header metadata is
  removed and the incomplete picture is copied as it is (`lossless-partial`).
- HEIC, AVIF, GIF and TIFF can be scanned but not cleaned by the CLI, because they can't be
  cleaned losslessly here. Use the website (it can redraw the image), or convert to JPEG.

### Exit codes

| Code | Meaning |
|------|---------|
| `0` | OK |
| `1` | errors: unreadable or damaged files, failed cleans, bad arguments |
| `2` | `scan` only: at least one file is **high** or **critical** risk (wins over `1`) |

### Use it as a CI or pre-commit check

Fail the build if any photo in `uploads/` reveals a location or another high-risk detail:

```yaml
# GitHub Actions
- run: pip install ./cli
- run: metascrub scan uploads/ --recursive
```

```yaml
# .pre-commit-config.yaml
- repo: local
  hooks:
    - id: metascrub
      name: metascrub (no risky photo metadata)
      entry: metascrub scan
      language: system
      types_or: [jpeg, png, webp]
```

`types_or` keeps other image types (SVG, ICO…) away from the hook. The CLI can't read
them, so it would report them as errors and fail the commit.

Use `--rules my-rules.json` to apply your own rules (same format as `shared/rules.json`).

## Security notes

Photos are untrusted input. The CLI:

- parses XMP with **defusedxml**: no entity expansion ("billion laughs"), no external
  entities, no DTDs. A crafted packet is skipped with a note.
- caps decompression of PNG `zTXt` / compressed `iTXt` text at **100 KB**, so a tiny chunk
  can't inflate to gigabytes (zip bomb).
- runs a **TIFF guard** before Pillow parses EXIF: entries that claim more values than the
  block can hold are neutralised, so a damaged count can't make parsing hang.
- bounds-checks every read and caps every loop in the format walkers (at most 10,000
  segments or chunks).
- **never overwrites anything**: it refuses an `--out` folder inside an input folder, adds
  ` (2)`, ` (3)`… instead of replacing an existing file, and opens outputs in exclusive
  mode. An output that fails verification is deleted.

## Development

```bash
pytest cli                                   # all CLI tests, incl. parity with the website
ruff check cli fixtures && ruff format --check cli fixtures
python cli/scripts/sync_rules.py             # after editing shared/rules.json
```

Files generated from the website (re-create them with `npm run …` in `web/`; CI fails if
they are stale):

| File | Command |
|------|---------|
| `fixtures/stripped/*` | `npm run export-stripped` |
| `fixtures/expected_risk.json` | `npm run export-risk` |
| `cli/metascrub_cli/data/tag_names.json` | `npm run export-tag-names` |
