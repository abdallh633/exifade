# Test fixtures

Small test images with **known metadata**. Every later part of MetaScrub (reader, risk engine, stripper, CLI) is tested against these files. They are committed, so tests never need to run the generator.

> ⚠️ **All metadata here is fake.** Names, serial numbers and IDs are made up. The GPS position is the **Eiffel Tower** (48.8584 N, 2.2945 E), chosen because it's a public landmark and not anyone's home.

- `images/`: the generated files
- `expected.json`: the answer key, describing every file (real type, valid or not, GPS, fields, thumbnail, orientation, metadata containers, trailer). It is **written by the generator**, never by hand.
- `generate_fixtures.py`: the generator. It's also commented learning material about the JPEG, PNG, WebP, IPTC and XMP byte formats.

## Files

| File | Contents |
|------|----------|
| `clean.jpg` | JPEG with no metadata (only APP0/JFIF) |
| `gps_full.jpg` | EXIF: Make `FakeCam`, Model `X100`, Software `FakeEditor 2.0`, DateTimeOriginal, Artist/Copyright `Test User`, Body/Lens serial numbers, ImageUniqueID, GPS + altitude + GPS time/date, and an 80×60 **embedded thumbnail** with a red "UNCROPPED" label |
| `gps_only.jpg` | Only GPS latitude/longitude (+ refs) |
| `device_only.jpg` | Only Make, Model, Software |
| `orientation_6.jpg` | Pixels stored rotated 90° counter-clockwise + Orientation = 6 + GPS. Shows an upright arrow with "TOP" only when the viewer applies the orientation |
| `with_xmp.jpg` | Only an APP1 XMP packet (CreatorTool, dc:creator, xmpMM:History), no EXIF |
| `with_iptc.jpg` | Only an APP13 IPTC block: By-line `Test User`, City `Paris`, Country `France` |
| `with_comment.jpg` | Only a COM segment: `secret comment` |
| `with_icc.jpg` | sRGB ICC profile in APP2 (must be **kept** by cleaning) + GPS (must be removed) |
| `jpeg_trailer.jpg` | `gps_only.jpg` + `SECRET-TRAILER-DATA` after the EOI marker |
| `clean.png` | PNG with no metadata chunks |
| `text_chunks.png` | tEXt `Author=Test User`, iTXt `Comment=private note`, tIME `2024-05-01 14:32:10`, eXIf with GPS |
| `png_trailer.png` | `clean.png` + `SECRET-TRAILER-DATA` after IEND |
| `ztxt.png` | zTXt `Comment=compressed secret` and compressed iTXt `Author=Test User` (both zlib) |
| `exif.webp` | WebP with EXIF (GPS, Make, Model) and XMP chunks |
| `clean.webp` | WebP with no metadata |
| `truncated.jpg` | First half of `gps_full.jpg` (headers intact, image data cut off) |
| `garbage.jpg` | 2048 random bytes (seeded) named `.jpg` |
| `bad_length.jpg` | `FF D8`, then APP1 with length `0xFFF0` but only 20 data bytes |
| `png_as_jpg.jpg` | The bytes of `clean.png` with a `.jpg` name |
| `not_image.txt` | A text file: "This is not an image." |

## Regenerating

From the repo root, with the venv active:

```bash
python fixtures/generate_fixtures.py
```

It deletes and recreates `images/`, rewrites `expected.json` and prints a summary table. The output is deterministic: running it twice gives byte-identical files.

A **different Pillow (or libjpeg/libwebp) version may produce different bytes**. That's fine: commit the new images **together with** the new `expected.json`, then run `pytest cli` to make sure everything still matches.

`cli/tests/test_fixtures.py` checks the committed files against `expected.json` without running the generator.
