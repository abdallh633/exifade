# Exifade — Full Project Plan

## 1. The problem
Every photo taken with a phone or camera carries hidden data (metadata) inside the file:
- **Exact GPS location** where the photo was taken, which can reveal someone's home or school
- **Camera/phone model** and sometimes the **device serial number**, which can link photos to one person
- **Date and time** to the second
- **Owner / artist name**, copyright, software used
- **Editing history** (XMP), such as which tool was used and sometimes original file names
- **Embedded thumbnail**, a small copy of the *original* image. If the photo was cropped, the thumbnail can still show the part that was cut out.

Most people don't know this data exists. Some sites strip it on upload, but email, cloud links, forums, marketplaces and many chat apps' "send as file" options often keep it.

## 2. The solution
A website where you **drop a photo** and immediately see:
1. A **privacy risk score** (0–100) with a colour badge
2. Plain-English findings ("📍 This photo reveals where it was taken")
3. All metadata grouped by category, with an optional map of the location
4. A **Clean** button that removes metadata **without reducing image quality**
5. A **verification** step that proves the cleaned file is clean

All processing happens **in the browser**: *"Your photos never leave your device."* This privacy-by-design choice is the main selling point of the project.

The repo also includes a **Python CLI** for batch-cleaning folders (`exifade scan`, `exifade clean`) that uses the same rules, which shows Python skills as well.

## 3. Target users and demo story
- Regular people selling items online, posting on forums, or sending photos to strangers
- Journalists and activists protecting sources
- Security teams doing OSINT awareness training

**Demo story for the README:** "I took this photo at my desk. Exifade showed my exact location within 5 metres, my phone model and the time to the second. One click later, all of it was gone, and the image quality was unchanged."

## 4. Features
### MVP (Phases 0–7)
- Drag & drop or pick one or more images (JPEG, PNG, WebP; HEIC read-only)
- Read EXIF, GPS, XMP and IPTC metadata, and detect embedded thumbnails
- Risk engine with score, level (Low / Medium / High / Critical) and explanations
- Grouped metadata table (Location, Device, Time, People, Software, Other)
- Opt-in map showing the GPS location
- **Lossless strip** for JPEG (segment parser), PNG (chunk parser) and WebP (RIFF parser)
- **Keep orientation** option, so photos don't appear rotated after cleaning
- Canvas re-encode fallback for other formats, with a warning
- Verification: the cleaned file is re-scanned and should show "0 sensitive fields"
- Download one file, or **Clean all → ZIP**
- Cleaned file named `originalname_clean.jpg`

### Polish (Phase 8)
- Light/dark mode, responsive layout, keyboard accessible
- "How it works" section and a privacy explanation
- Content Security Policy that blocks all network requests from the app
- Friendly errors (unsupported file, too big, corrupt file)

### Python CLI (Phase 7)
- `exifade scan <file|folder> [--json]`: risk report in the terminal (with `rich`)
- `exifade clean <file|folder> --out <dir> [--keep-orientation]`: lossless JPEG/PNG strip

### Stretch ideas (after v1.0, optional)
- Selective removal (e.g. keep date, remove GPS)
- PWA, so the app works offline and can be installed
- Arabic interface (RTL)
- Detect faces or text in the thumbnail vs. the main image ("cropped content leak")

## 5. Architecture
```
┌──────────────────────────── Browser (everything happens here) ───────────────────────────┐
│                                                                                          │
│  UI layer (web/src/ui)                         Core layer (web/src/core) – pure functions │
│  ┌───────────────┐   File → ArrayBuffer        ┌──────────────┐                           │
│  │ Drop zone     │ ──────────────────────────▶ │ reader.js    │ exifr → normalized fields │
│  │ File cards    │                             └──────┬───────┘                           │
│  │ Risk badge    │ ◀── findings, score ────────┌──────▼───────┐                           │
│  │ Metadata table│                             │ risk.js      │ ◀── shared/rules.json     │
│  │ Map (opt-in)  │                             └──────────────┘                           │
│  │ Clean / ZIP   │ ── bytes ─────────────────▶ ┌──────────────┐                           │
│  └───────────────┘                             │ strip/       │ jpeg.js png.js webp.js    │
│         ▲                                      │              │ canvas.js (fallback)      │
│         │                                      │ orientation.js (minimal EXIF builder)    │
│         │                                      └──────┬───────┘                           │
│         └──── cleaned Blob + verify result ────┌──────▼───────┐                           │
│                                                │ verify.js    │ re-read cleaned bytes     │
│                                                └──────────────┘                           │
└──────────────────────────────────────────────────────────────────────────────────────────┘
          No network calls. (Only exception: OSM map tiles after the user clicks "Show on map".)
```

**Map tiles and the Referer (for the Step 09 CSP).** OpenStreetMap's tile policy requires a valid `Referer` from browser apps. The tile layer sets `referrerPolicy: 'strict-origin-when-cross-origin'`, which sends only the site origin (no path, no photo data). So **don't** add `<meta name="referrer" content="no-referrer">` or a `no-referrer` header, or the tiles may be blocked. Tiles are `<img>` loads, so the CSP needs `img-src 'self' blob: https://tile.openstreetmap.org` (blob: for previews and the hidden thumbnail). `connect-src` can stay `'self'`.

## 6. Key technical design: lossless stripping
Re-saving a JPEG with a canvas compresses it again, which loses quality and changes the file. Exifade instead **edits the file structure directly**:

**JPEG:** The file is a list of segments: `FF D8` (start), then segments `FF xx [2-byte length] [data]`, until `FF DA` (start of scan), followed by the image data and `FF D9` (end).
- **Remove:** APP1 (`FFE1`: EXIF and XMP), APP3–APP13 (`FFE3`–`FFED`, including Photoshop/IPTC in APP13), APP15 (`FFEF`), COM (`FFFE`, comments)
- **Keep:** APP0 (`FFE0`, JFIF), APP2 (`FFE2`, ICC colour profile), APP14 (`FFEE`, Adobe colour transform; removing it can break colours), and all non-APP segments (DQT, SOF, DHT, SOS…)
- Copy everything from SOS to the end unchanged.

**PNG:** An 8-byte signature, then chunks `[4-byte length][4-byte type][data][4-byte CRC]`.
- Use an **allowlist**: keep IHDR, PLTE, IDAT, IEND, tRNS, gAMA, cHRM, sRGB, iCCP, sBIT, pHYs, bKGD, acTL, fcTL, fdAT. Drop everything else (tEXt, zTXt, iTXt, eXIf, tIME, unknown chunks).

**WebP:** A RIFF container: `RIFF [size LE] WEBP`, then chunks `[FourCC][size LE][data][pad to even]`.
- Remove `EXIF` and `XMP ` chunks.
- If a `VP8X` chunk exists, clear the EXIF flag (`0x08`) and XMP flag (`0x04`) in its first byte.
- Recalculate the RIFF size.

**Orientation:** Phones often store a rotated photo plus an EXIF "Orientation" tag. If we delete all EXIF, the browser shows the photo sideways. When "Keep orientation" is on and the original orientation isn't 1, insert a **minimal APP1 segment** that contains only the Orientation tag, so no other data is kept.

**Fallback:** Other formats (or a failed parse) are drawn to a canvas and exported as JPEG/PNG. The UI shows: "This format was re-encoded; quality may change slightly."

## 7. Risk scoring
Rules live in `shared/rules.json`. Each rule has: `id`, `fields` (metadata keys to look for), `category`, `severity` (low/medium/high/critical), `weight`, `title`, `explanation`.

| Finding | Severity | Weight |
|---------|----------|--------|
| GPS latitude/longitude | critical | 50 |
| GPS altitude / GPS timestamp / direction | high | 10 |
| Device serial number (body, lens, ImageUniqueID) | high | 20 |
| Owner / artist / IPTC by-line / copyright with a name | high | 20 |
| IPTC location text (city, country, sub-location) | high | 15 |
| Embedded thumbnail | medium | 10 |
| Date/time original | medium | 8 |
| Camera/phone make & model | medium | 5 |
| Editing history / XMP tool info | low | 5 |
| Software | low | 3 |

Score = sum of the weights of matched rules, capped at 100. Level: 0–14 Low, 15–39 Medium, 40–69 High, 70+ Critical. The level is also at least the highest severity found, so GPS on its own always shows **Critical**.

## 8. Roadmap (steps)
Detailed step files are written one at a time, based on the report from the previous step. This roadmap is the overall direction and may be adjusted along the way.

| Step | Name | Output |
|------|------|--------|
| 01 | Setup | Repo, Vite app, lint, tests, CI skeleton |
| 02 | Test fixtures | Script that generates test images with fake metadata |
| 03 | Metadata reader | `reader.js` + drag & drop that lists the fields |
| 04 | Risk engine | `rules.json` + `risk.js` + tests |
| 05 | Results UI | Risk badge, findings, grouped table, opt-in map |
| 06 | Stripping engine | JPEG/PNG/WebP lossless strip, orientation, fallback, verify |
| 07 | Download & batch | Clean button, ZIP, verification badge, size comparison |
| 08 | Python CLI | `exifade scan` / `clean` using the same rules |
| 09 | Polish & security | Design, dark mode, accessibility, CSP, errors, "How it works" |
| 10 | Deploy & docs | GitHub Pages, README with GIF, SECURITY.md, release v1.0 |

Estimated time: 2–3 weeks at a relaxed pace.

## 9. Definition of done (v1.0)
- Live site on `https://<username>.github.io/metascrub/` (moved to `https://exifade.pages.dev/` in Step 11)
- All tests pass in CI (green badge in README)
- A test fixture with GPS → after cleaning, verify shows 0 sensitive fields, and the image pixels are unchanged (JPEG scan data is byte-identical)
- README has a demo GIF, a "how it works" diagram, and a privacy explanation
- No network requests while you analyse and clean a photo (checked in the DevTools Network tab, screenshot in README)
