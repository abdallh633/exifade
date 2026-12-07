# Step 04 — Privacy Risk Engine

## Goal
Turn a `MetadataResult` into a **privacy risk report**: a score (0–100), a level (low / medium / high / critical), plain-English findings, and every field sorted into a category for the UI. The rules live in `shared/rules.json`, so the Python CLI (Step 08) can use exactly the same rules.

Keep the UI change in this step small: show the level, score and findings on the existing card, with simple styling. The full design comes in Step 05.

## Context from Step 03 (read the report)
- `MetadataResult.fields[] = { key, rawKey, value, display, source }`. Match rules on **`key` (+ optional `source`)**, and never on `display`.
- `source` values: `ifd0, exif, gps, ifd1, interop, iptc, xmp, jfif, ihdr, comment, png-text, png-time`
- Canonical keys: `BodySerialNumber` (not SerialNumber), `By-line`, `Comment` (JPEG COM), XMP local names (`creator`, `CreatorTool`, `History`)
- Computed GPS is in `result.gps` (not in fields). Use a flag rule for it.
- `jfif`, `ihdr`, `ifd1` and `interop` fields are technical, and must not count as privacy risks
- `result.trailer` = hidden bytes after the end of the image. This is a **new finding**.
- Before writing the rules, print the real `key`/`source` for each fixture (especially the PNG `tIME` key and the XMP keys), so the rules match real data

## Tasks
### 1. Rules format — `shared/rules.json` + `shared/rules.schema.json` + `shared/RULES.md`
```json
{
  "version": 1,
  "levels": [
    { "name": "low", "min": 0 },
    { "name": "medium", "min": 15 },
    { "name": "high", "min": 40 },
    { "name": "critical", "min": 70 }
  ],
  "technicalSources": ["jfif", "ihdr", "ifd1", "interop"],
  "technicalKeys": ["GPSVersionID", "Orientation", "XResolution", "YResolution", "ResolutionUnit", "ExifVersion", "ColorSpace", "..."],
  "categories": {
    "location": { "label": "Location", "icon": "📍", "keys": ["GPSLatitude", "..."] },
    "device":   { "label": "Device",   "icon": "📷", "keys": ["Make", "..."] },
    "time":     { "label": "Time",     "icon": "🕒", "keys": ["DateTimeOriginal", "..."] },
    "people":   { "label": "People",   "icon": "👤", "keys": ["Artist", "..."] },
    "software": { "label": "Software & editing", "icon": "🛠", "keys": ["Software", "..."] },
    "text":     { "label": "Comments & text",    "icon": "💬", "keys": ["Comment", "..."] }
  },
  "rules": [
    {
      "id": "gps-location",
      "category": "location",
      "severity": "critical",
      "weight": 50,
      "match": { "flag": "gps" },
      "icon": "📍",
      "title": "Exact location revealed",
      "explanation": "This photo contains GPS coordinates showing where it was taken, often accurate to a few metres. Anyone with the file can find this place on a map.",
      "advice": "Remove the location before sharing photos taken at home, school or work."
    }
  ]
}
```
**Match types** (document all of them in `shared/RULES.md`, because Python must follow the same logic):
- `{ "anyField": ["Artist", "By-line"], "sources": ["ifd0", "iptc"] }`: any field with one of these keys (case-insensitive). `sources` is optional.
- `{ "flag": "gps" | "thumbnail" | "trailer" }`: `result.gps != null`, `result.hasThumbnail`, `result.trailer != null`
- `{ "container": ["COM", "APP1:xmp"] }`: any of these container labels is present

**Rules to create:**

| id | Severity | Weight | Matches |
|----|----------|--------|---------|
| `gps-location` | critical | 50 | flag gps |
| `gps-extra` | high | 10 | GPSAltitude, GPSTimeStamp, GPSDateStamp, GPSImgDirection, GPSSpeed, GPSDestLatitude… |
| `device-serial` | high | 20 | BodySerialNumber, LensSerialNumber, CameraSerialNumber, ImageUniqueID, InternalSerialNumber |
| `person-name` | high | 20 | Artist, Copyright, OwnerName, CameraOwnerName, By-line, creator (xmp), rights (xmp), Author (png-text) |
| `iptc-location` | high | 15 | City, Country, Sub-location, Province-State, Country-PrimaryLocationName, and XMP `City`/`Country`/`State` |
| `hidden-trailer` | high | 15 | flag trailer. Explain: "Extra data is hidden after the end of the image. Some phones store a short video or extra images here." |
| `embedded-thumbnail` | medium | 10 | flag thumbnail. Explain that the thumbnail can still show parts of the photo you cropped out. |
| `capture-time` | medium | 8 | DateTimeOriginal, CreateDate, DateTimeDigitized, DateTime, the PNG tIME key |
| `comment-text` | medium | 8 | Comment (comment/png-text), UserComment, ImageDescription, XPComment, Description, Caption-Abstract |
| `device-model` | medium | 5 | Make, Model, LensModel, LensMake |
| `edit-history` | low | 5 | History, CreatorTool, DocumentID, InstanceID, OriginalDocumentID, DerivedFrom |
| `software` | low | 3 | Software, ProcessingSoftware, HostComputer |

All texts must be short, friendly and non-technical (a non-expert reads them).

**Schema:** `shared/rules.schema.json` (JSON Schema draft 2020-12) describes the format: unique ids, severity enum, weight 0–100, exactly one match type, required text fields.

### 2. Engine — `web/src/core/risk.js`
`assessRisk(result, rules) → RiskReport`
```js
{
  assessable: true,          // false when result.ok === false (not an image) → score 0, level null, no findings
  score: 100,                // sum of matched rule weights, capped at 100
  level: 'critical',         // the higher of: the score-based level and the highest matched severity
  findings: [                // sorted by severity (desc), then weight (desc)
    {
      id, icon, title, explanation, advice, severity, weight, category,
      matchedFields: ['GPSLatitude', 'GPSLongitude'],   // keys that triggered it ([] for flags)
      evidence: '48.8584, 2.2945'                        // short display text, ≤ 80 chars
    }
  ],
  counts: { critical: 1, high: 3, medium: 3, low: 1 },
  groups: {                  // EVERY field of the result goes into exactly one group
    location: [field, ...], device: [...], time: [...], people: [...],
    software: [...], text: [...], other: [...], technical: [...]
  }
}
```
- A rule counts **once**, even if several fields match
- Technical fields (by source or key) go into `technical` and never trigger a rule
- Fields that match no category go into `other` (shown, score 0)
- Pure function, no DOM. Rules are passed in (import `../../shared/rules.json` in `main.js` and tests).
- Evidence examples:
  - gps → `"48.8584, 2.2945"`
  - device-serial → `"SN-TEST-0001"` (first match + "+1 more")
  - trailer → `"19 bytes"`
  - thumbnail → `"2.1 KB"`

### 3. Tests — `web/tests/risk.test.js` + `web/tests/rules.test.js`
**rules.test.js:**
- `rules.json` is valid against `rules.schema.json` (add `ajv` as a **dev** dependency only; at runtime the bundled rules are our own file, so validating them in tests is enough)
- Every category key used by a rule exists
- Every key appears in at most one category

**risk.test.js:** run `readMetadata` → `assessRisk` on the fixtures and check:

| Fixture | Level | Must include | Must NOT include |
|---------|-------|--------------|------------------|
| `clean.jpg`, `clean.png`, `clean.webp`, `png_as_jpg.jpg` | low, score 0 | none | any finding |
| `gps_full.jpg` | critical, score 100 | gps-location, gps-extra, device-serial, person-name, embedded-thumbnail, capture-time, device-model, software | hidden-trailer |
| `gps_only.jpg` | critical | gps-location | device-model |
| `device_only.jpg` | medium | device-model, software | gps-location |
| `orientation_6.jpg` | critical | gps-location | (orientation is NOT a finding) |
| `with_xmp.jpg` | high | person-name, edit-history | gps-location |
| `with_iptc.jpg` | high | person-name, iptc-location | gps-location |
| `with_comment.jpg` | medium | comment-text | — |
| `with_icc.jpg` | critical | gps-location | (ICC is not a finding) |
| `jpeg_trailer.jpg` | critical | gps-location, hidden-trailer | — |
| `png_trailer.png` | high | hidden-trailer | — |
| `text_chunks.png` | critical | gps-location, person-name, comment-text, capture-time | — |
| `exif.webp` | critical | gps-location, device-model | — |
| `truncated.jpg` | critical | gps-location (damaged files are still assessed) | — |
| `not_image.txt`, `garbage.jpg` | `assessable: false` | — | — |

If a real result disagrees with this table, **stop and explain why** in the report, rather than quietly changing the test.

Also test:
- The score never goes above 100
- Each rule counts once
- Technical fields (e.g. JFIF `XResolution`, `GPSVersionID`) never trigger anything and land in `technical`
- Every field lands in exactly one group
- The sort order is correct
- Changing a weight in a copy of the rules changes the score with no code change
- Evidence text is ≤ 80 chars

### 4. Small UI update — `web/src/ui/fileList.js`
- At the top of each card: the level as **text + colour** (e.g. "CRITICAL · 100/100"), plus the list of findings (icon + title, then the explanation underneath)
- If no findings: "✅ No hidden personal data found"
- Fields are shown in the new `groups` (category headings, with `technical` collapsed under a `<details>` "Technical details")
- Still `textContent` only

### 5. Optional side task (only if everything else is done): exifr bug write-up
In Step 03 you found that exifr loops for a long time on EXIF entries with huge counts. Write `docs/security-notes/exifr-large-count.md`:
- What happens, which version (7.1.3)
- A **minimal** reproduction: a tiny script that builds the smallest TIFF/JPEG that triggers it and times `exifr.parse`
- Impact (a slow/frozen tab when opening a crafted image, i.e. client-side DoS)
- How MetaScrub mitigates it (`sanitizeTiff`)

**Don't post anything publicly.** I'll decide later whether to report it to the maintainer.

## Acceptance criteria
- [ ] All web tests (including the full table above) and CLI tests pass; lint and build are clean
- [ ] `rules.json` validates against the schema
- [ ] In the browser: `gps_full.jpg` shows "CRITICAL · 100/100" and 8 findings; `clean.jpg` shows "No hidden personal data found"; `png_trailer.png` shows the hidden-data finding
- [ ] The real key names used for PNG tIME and XMP are recorded in the report
- [ ] `shared/RULES.md` explains the match logic clearly enough to port to Python
- [ ] `docs/PROGRESS.md` updated, `docs/reports/STEP_04_REPORT.md` written

## Commit
`feat: privacy risk engine with shared json rules and schema`
