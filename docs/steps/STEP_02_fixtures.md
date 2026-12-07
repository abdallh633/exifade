# Step 02 — Test Fixtures (fake test images)

## Goal
Generate a set of small test images with **known, fake metadata**. Every later step (reader, risk engine, stripper, CLI) is tested against these files. The generated images are **committed**, so tests never need to run the generator.

## Context from Step 01
- Use the repo-root venv `.venv/`. `Pillow` 13 and `piexif` are already installed through `cli[dev]`.
- `.gitattributes` already marks `*.jpg/png/webp` as binary. Add `*.txt` fixtures as text (default) and nothing else is needed.
- Web tests will load fixtures with `fs.readFileSync(new URL('../../fixtures/images/<name>', import.meta.url))`.

## Tasks
### 1. Generator — `fixtures/generate_fixtures.py`
- Python script, run from the repo root: `python fixtures/generate_fixtures.py`
- Draws simple images with Pillow (gradient background + a few shapes + the text "MetaScrub test"), **320×240**, JPEG quality 85, so files stay small
- Uses `random.seed(1337)` for anything random, so the output is the same every run
- Writes everything to `fixtures/images/` (delete and recreate the folder at the start)
- Small helper functions, with comments explaining the byte formats (this code is also learning material):
  - `insert_jpeg_segment(jpeg: bytes, marker: int, payload: bytes) -> bytes`: inserts a segment right after APP0 (or after SOI if there's no APP0). The length field = `len(payload) + 2`, big-endian.
  - `build_iptc_app13(records: dict) -> bytes`: builds an APP13 payload by hand:
    - `b"Photoshop 3.0\x00"` + `b"8BIM"` + resource ID `0x0404` (2 bytes) + empty Pascal name `b"\x00\x00"` + 4-byte size + IPTC data (padded to an even length)
    - Each IPTC record: `0x1C`, record number `2`, dataset number, 2-byte length, value
    - Datasets: `80` By-line, `90` City, `101` Country
  - `build_xmp_app1(xml: str) -> bytes`: `b"http://ns.adobe.com/xap/1.0/\x00"` + an XMP packet (`<?xpacket begin=...?>` … `<?xpacket end="w"?>`) with `xmp:CreatorTool`, `dc:creator`, and an `xmpMM:History` entry
- At the end, print a summary table: file name, size, and what metadata it contains (read back with Pillow / piexif)

### 2. Files to generate
| File | Content |
|------|---------|
| `clean.jpg` | JPEG with no metadata at all (only APP0/JFIF) |
| `gps_full.jpg` | EXIF via piexif: Make `FakeCam`, Model `X100`, Software `FakeEditor 2.0`, DateTimeOriginal `2024:05:01 14:32:10`, Artist `Test User`, Copyright `Test User`, BodySerialNumber `SN-TEST-0001`, LensSerialNumber `LS-TEST-0002`, ImageUniqueID `0123456789abcdef0123456789abcdef`, **GPS of the Eiffel Tower** (48.8584 N, 2.2945 E), GPSAltitude 35 m, GPSTimeStamp + GPSDateStamp, plus an **embedded thumbnail** (a 80×60 JPEG that is visibly different: draw a red "UNCROPPED" label on it) |
| `gps_only.jpg` | Only GPSLatitude/Longitude (+ refs) |
| `device_only.jpg` | Only Make, Model, Software |
| `orientation_6.jpg` | Pixels stored rotated + Orientation = 6 + GPS. Draw an upright arrow with the word "TOP", then rotate the image 90° counter-clockwise before saving, so it only looks correct when the viewer applies orientation 6. |
| `with_xmp.jpg` | Only an APP1 XMP segment (no EXIF) |
| `with_iptc.jpg` | Only an APP13 IPTC segment: By-line `Test User`, City `Paris`, Country `France` |
| `with_comment.jpg` | Only a COM segment (`0xFFFE`) with text `secret comment` |
| `with_icc.jpg` | An sRGB ICC profile in APP2 (`ImageCms.createProfile("sRGB")` → `ImageCmsProfile(...).tobytes()` → `save(icc_profile=...)`) + GPS. Used to prove ICC is **kept** while GPS is removed. |
| `jpeg_trailer.jpg` | `gps_only.jpg` + the bytes `b"SECRET-TRAILER-DATA"` appended **after** the EOI marker (some phones store extra data, even videos, after the image end; used in Step 06) |
| `text_chunks.png` | PNG with tEXt `Author=Test User`, iTXt `Comment=private note`, a `tIME` chunk (use `PngInfo.add(b"tIME", ...)` with 7 bytes: year (2), month, day, hour, min, sec), and an `eXIf` chunk with GPS (save with `exif=`) |
| `png_trailer.png` | `clean.png` + `b"SECRET-TRAILER-DATA"` appended after IEND |
| `clean.png` | PNG with no metadata chunks |
| `exif.webp` | WebP with EXIF (GPS + Make/Model) and XMP (Pillow: `save(..., exif=..., xmp=...)`) |
| `clean.webp` | WebP with no metadata |
| `truncated.jpg` | The first half of `gps_full.jpg`'s bytes |
| `garbage.jpg` | 2048 random bytes (seeded) with a `.jpg` name |
| `bad_length.jpg` | `FF D8`, then an APP1 marker `FF E1` with length `0xFFF0`, then only ~20 bytes (the length points past the end of the file) |
| `png_as_jpg.jpg` | The bytes of `clean.png`, but named `.jpg` (for testing magic-byte detection) |
| `not_image.txt` | A text file: "This is not an image." |

### 3. Answer key — `fixtures/expected.json`
Machine-readable description of every file. Use this shape:
```json
{
  "gps_full.jpg": {
    "type": "jpeg",
    "valid": true,
    "hasGps": true,
    "gps": { "lat": 48.8584, "lon": 2.2945 },
    "fields": { "Make": "FakeCam", "Model": "X100", "Artist": "Test User", "BodySerialNumber": "SN-TEST-0001" },
    "hasThumbnail": true,
    "orientation": null,
    "containers": ["APP0", "APP1:exif"],
    "trailer": false,
    "notes": "Full EXIF + GPS + thumbnail"
  }
}
```
- `type` is the **real** type from the bytes (`png_as_jpg.jpg` → `"png"`, `garbage.jpg` → `"unknown"`, `not_image.txt` → `"unknown"`)
- `valid: false` for truncated, garbage, bad_length and not_image
- `containers`: the metadata containers in the file, e.g. `"APP1:exif"`, `"APP1:xmp"`, `"APP2:icc"`, `"APP13:iptc"`, `"COM"`, `"PNG:tEXt"`, `"PNG:iTXt"`, `"PNG:tIME"`, `"PNG:eXIf"`, `"WEBP:EXIF"`, `"WEBP:XMP "`
- **Generate `expected.json` from the script** (don't write it by hand), so it always matches the files

### 4. `fixtures/README.md`
- What the fixtures are for, and a warning that all data is fake (the Eiffel Tower is used because it's a public landmark)
- A table of every file and its contents
- How to regenerate: `python fixtures/generate_fixtures.py`, and a note that the generated bytes may change with a different Pillow version (that's OK; commit the new files together with the new `expected.json`)

### 5. Fixture test — `cli/tests/test_fixtures.py`
A pytest file that checks the committed fixtures against `expected.json` **without running the generator**:
- Every file in `expected.json` exists, and every file in `fixtures/images/` is in `expected.json`
- Magic bytes match `type`
- For valid JPEG/PNG/WebP files: open with Pillow, and check the GPS (to 4 decimals), Make/Model, Orientation and the thumbnail presence where expected
- `jpeg_trailer.jpg` / `png_trailer.png` end with `b"SECRET-TRAILER-DATA"`
- Total size of `fixtures/images/` is under 2 MB

### 6. Lint and CI
- `ruff check fixtures` must be clean. Add `ruff check fixtures` (and `ruff format --check fixtures`) to the `cli` job in `.github/workflows/ci.yml`.

## Acceptance criteria
- [ ] `python fixtures/generate_fixtures.py` creates every file in the table and prints the summary
- [ ] Running it twice in a row produces identical files (check with a hash comparison and record it in the report)
- [ ] `expected.json` is generated by the script and matches the files
- [ ] `pytest cli` passes (smoke + fixture tests)
- [ ] `ruff check fixtures cli` is clean
- [ ] `gps_full.jpg` opened in a normal image viewer shows the test image; its thumbnail shows the "UNCROPPED" label (extract with piexif to check)
- [ ] `orientation_6.jpg` appears upright in a browser (browsers apply EXIF orientation)
- [ ] `fixtures/images/` total size < 2 MB
- [ ] `docs/PROGRESS.md` updated and `docs/reports/STEP_02_REPORT.md` written using the template

## Commit
`test: add deterministic fixture generator and fake-metadata test images`
