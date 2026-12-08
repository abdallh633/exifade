# Format notes: how MetaScrub strips JPEG, PNG and WebP

All three formats are **containers**: a list of labelled blocks, where only some blocks hold
the compressed picture. Lossless stripping means copying the picture blocks byte for byte
and leaving out the rest. Nothing is decoded or re-compressed, so not one pixel changes.

Code: `web/src/core/walk.js` (one walker per format, shared by the scanner and the
strippers), `web/src/core/strip/{jpeg,png,webp}.js`, verification in
`web/src/core/verify.js`.

---

## 1. JPEG: markers and segments

```
FF D8                         SOI  (start of image, no length)
FF E0 00 10 "JFIF\0" ...      APP0  ┐
FF E1 LL LL "Exif\0\0" TIFF   APP1  │ segments: FF, marker, 2-byte big-endian length
FF E2 LL LL "ICC_PROFILE\0".. APP2  │ (the length counts itself, not the FF xx)
FF DB LL LL ...               DQT   │ quantisation tables
FF C0 LL LL ...               SOF0  │ size, components
FF C4 LL LL ...               DHT   ┘ Huffman tables
FF DA LL LL ...               SOS   start of scan header
<entropy-coded data>          the picture; FF bytes are stuffed as FF 00,
                              FF D0..D7 are restart markers (RSTn)
FF D9                         EOI  (end of image)
<anything here>               trailer: ignored by decoders, a classic hiding place
```

Notes the walker handles:

- **Fill bytes**: any number of `FF` may come before a marker. They're copied as they are.
- **Entropy data** has no length field, so the walker scans for the next `FF` that isn't
  `FF 00` or an `RSTn` (fast `indexOf` search, so a 20 MB file strips in milliseconds).
- **Progressive JPEGs** have several `SOS` + data pairs, with `DHT` segments in between;
  everything from the first `SOS` to `EOI` is copied unchanged.
- Every read is bounds-checked and the loop is capped (`MAX_STRUCTURES = 10000`), so a
  damaged file gives `malformed` instead of a crash or a hang.

### Keep / drop table

| Segment                    | Decision | Why |
| -------------------------- | -------- | --- |
| SOI, DQT, SOFn, DHT, DRI, SOS + data, RSTn, EOI | keep | the picture itself |
| APP0 `JFIF\0`              | keep, rewritten to 16 bytes if it has a thumbnail | pixel aspect / density; the optional RGB thumbnail is a copy of the photo |
| APP0 `JFXX\0`              | drop | JFIF extension whose only job is to carry a thumbnail |
| APP0 other                 | drop | unknown vendor data |
| APP1 `Exif\0\0`            | drop (replaced by a minimal one if orientation is 2–8) | GPS, serial numbers, owner, dates, thumbnail |
| APP1 XMP / extended XMP    | drop | editing history, creator, descriptions |
| APP2 `ICC_PROFILE\0`       | keep (option `keepColorProfile`) | colours look wrong without it; a standard profile identifies nobody |
| APP2 `MPF\0`               | drop | Multi-Picture index: points at extra images (depth maps, previews) appended after the main image |
| APP2 other (FlashPix…)     | drop | metadata |
| APP3–APP12, APP15          | drop | vendor metadata (e.g. maker notes, Ducky) |
| APP13 Photoshop / IPTC     | drop | captions, keywords, creator, location |
| APP14 `Adobe`              | keep | says whether the data is RGB, YCbCr or YCCK; without it CMYK JPEGs decode with wrong colours. It holds no personal data |
| APP14 other                | drop | not the Adobe colour-transform block |
| COM                        | drop | free text comments |
| Trailer after EOI          | drop | not part of the image; often hidden data (appended ZIPs, MPF images, phone "motion photo" videos) |

**Orientation.** If the photo is rotated with an EXIF tag (values 2–8), dropping EXIF would
show it sideways. So MetaScrub writes a fresh 36-byte APP1 with only that one tag, right
after SOI/APP0:

```
FF E1 00 22  "Exif\0\0"  4D 4D 00 2A 00 00 00 08   ← big-endian TIFF, IFD at 8
             00 01                                  ← 1 entry
             01 12 00 03 00 00 00 01 00 0N 00 00    ← Orientation, SHORT, count 1, value N
             00 00 00 00                            ← no next IFD
```

If the file already has exactly this block, it's reused, so stripping twice gives the same
bytes (idempotent).

---

## 2. PNG: chunks with CRCs

```
89 50 4E 47 0D 0A 1A 0A                 signature
┌──────────┬──────┬───────────┬───────┐
│ length 4 │ type │ data      │ CRC 4 │  every chunk; length = data only, big-endian;
└──────────┴──────┴───────────┴───────┘  CRC-32 over type + data
IHDR → (PLTE) → IDAT … IDAT → IEND → <trailer>
```

The case of the type's first letter says whether a chunk is critical (`IHDR`) or ancillary
(`tEXt`). Ancillary chunks can be dropped without breaking the file, and kept chunks are
copied byte for byte with their original CRC. New chunks (an orientation `eXIf`) get their
CRC computed by `web/src/core/crc32.js`.

| Chunk | Decision | Why |
| ----- | -------- | --- |
| IHDR, PLTE, IDAT, IEND | keep | the picture |
| tRNS, gAMA, cHRM, sRGB, sBIT, pHYs, bKGD | keep | how to display the pixels (transparency, colour, density) |
| acTL, fcTL, fdAT | keep | APNG animation frames |
| iCCP | keep (option `keepColorProfile`) | colour profile |
| tEXt, zTXt, iTXt | drop | author, comments, software, XMP |
| tIME | drop | last-modified time |
| eXIf | drop (or a minimal one before the first IDAT for orientation 2–8) | full EXIF |
| anything else (private chunks) | drop | unknown data |
| Trailer after IEND | drop | hidden data |

---

## 3. WebP: RIFF chunks and VP8X flags

```
"RIFF" size(LE 4) "WEBP"                size = file length − 8
┌──────┬───────────┬──────────┬─────┐
│ FourCC│ size LE 4 │ data     │ pad │   pad byte (0) when size is odd
└──────┴───────────┴──────────┴─────┘
Simple:   VP8  or VP8L                   (one image chunk, no metadata possible)
Extended: VP8X → ICCP → ANIM/ANMF… or ALPH + VP8 → EXIF → XMP
```

The `VP8X` chunk's first byte is a set of flags that **must match** the chunks present:

| Bit  | Flag  | Meaning |
| ---- | ----- | ------- |
| 0x20 | ICC   | an `ICCP` chunk follows |
| 0x10 | Alpha | transparency |
| 0x08 | EXIF  | an `EXIF` chunk is present |
| 0x04 | XMP   | an `XMP ` chunk is present |
| 0x02 | Anim  | animated |

| Chunk | Decision | Why |
| ----- | -------- | --- |
| VP8X | keep, flags fixed on a copy | clear EXIF/XMP, clear ICC if no ICCP is kept, set EXIF if an orientation chunk was added |
| VP8, VP8L, ALPH, ANIM, ANMF | keep | the picture |
| ICCP | keep (option `keepColorProfile`) | colour profile |
| EXIF | drop (minimal one appended for orientation 2–8, only if VP8X exists) | full EXIF |
| XMP  | drop | XMP |
| unknown | drop | unknown data |
| Trailer after the RIFF size | drop | hidden data |

After dropping chunks the RIFF size is recomputed. A simple WebP (no VP8X) can't hold
EXIF, so orientation can't be kept there; the stripper returns a warning instead of
inventing a VP8X chunk (that would need the canvas size, which lives in the bitstream).

---

## 4. Verification

After stripping, `verifyClean()` reads the new file with the **same reader and risk rules**
as the scan, and calls it clean only if:

- it can be read and isn't malformed,
- there are no risk findings and no trailer,
- every container left is on the allow-list (JFIF, ICC, Adobe, PNG colour/animation chunks),
  or is an EXIF block whose only field is `Orientation`.

On top of that, `cli/tests/test_stripped_pixels.py` decodes every original and stripped
fixture with Pillow (a different decoder) and checks `tobytes()` is identical.

## 5. When lossless isn't possible

Damaged files and formats without a lossless stripper (HEIC, AVIF, GIF, TIFF) can go through
an injected re-encoder (`strip/canvas.js`: decode → draw on a canvas → save). It copies no
metadata at all but re-compresses the image, so the result always carries a warning. The UI
for this arrives in Step 07.
