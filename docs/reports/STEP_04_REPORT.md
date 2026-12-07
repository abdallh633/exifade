# Step 04 Report — Privacy Risk Engine

> Written by Claude Code at the end of the step. The user gives this file to the planning assistant to get the next step.

## 1. Status
- Overall: ✅ Complete (including the optional exifr write-up)
- Date: 2026-12-07
- ⚠️ **Step 03 was never committed or pushed.** START_STEP_04 asks for Step 03 to be pushed with green CI (and the Node 20 warning gone) first. That didn't happen, so the working tree now holds Step 03 **and** Step 04 together, and the Step 03 CI change (actions v7) hasn't run on GitHub yet. See section 8.

## 2. What was built
- **`shared/rules.json`**: 12 rules (the exact ids/severities/weights from the step table), 4 levels, `technicalSources`, `technicalKeys` (65 resolution/colour/exposure keys) and 7 categories (`location`, `device`, `time`, `people`, `software`, `text`, `other`).
- **`shared/rules.schema.json`**: JSON Schema draft 2020-12. It checks the severity enum, integer weight 0–100, exactly one match type (`oneOf`), required text fields with length limits, id pattern, a required `other` category, and that `technical` can't be used as a category name.
- **`shared/RULES.md`**: the full algorithm, written to be ported to Python as-is (case rules, grouping, match types, evidence formats and the 80-character cut, sort order, score/level, counts).
- **`web/src/core/risk.js`**: `assessRisk(result, rules)`, a pure function.
- **Card UI**: coloured level badge "CRITICAL · 100/100", findings (icon + title + evidence, explanation, advice), "✅ No hidden personal data found", fields under category headings, "Technical details (N)" collapsed. Still `textContent` only.
- **Tests**: `rules.test.js` (9), `risk.test.js` (74, including the full table), and `fileList.test.js` rewritten (15).
- **Optional side task**: `docs/security-notes/exifr-large-count.md` + a runnable minimal repro. Private: kept on the local PC only (folder is git-ignored), not posted.

## 3. Files created or changed
| File | What it does |
|------|--------------|
| `shared/rules.json` | Rules, levels, technical lists, categories |
| `shared/rules.schema.json` | Schema for `rules.json` |
| `shared/RULES.md` | Match logic and algorithm for both implementations |
| `web/src/core/risk.js` | `assessRisk`, `levelForScore`, constants `SEVERITIES`, `MAX_SCORE`, `MAX_EVIDENCE_LENGTH`, `OTHER_GROUP`, `TECHNICAL_GROUP` |
| `web/src/core/format.js` | `formatSize` moved here from `ui/fileList.js` (the engine needs it for thumbnail evidence; `core/` must not import from `ui/`) |
| `web/src/ui/fileList.js` | Risk badge + findings + category groups; `renderFileCard({ name, size, result, report, categories })`; re-exports `formatSize` |
| `web/src/main.js` | Imports `../../shared/rules.json`, calls `assessRisk`, passes `rules.categories` to the card |
| `web/src/styles/main.css` | Level colours (light/dark), badge, findings list |
| `web/tests/rules.test.js` | Schema validation (ajv 2020, strict), schema rejects broken copies, unique ids, categories exist, one category per key, rule keys inside their category, no technical key in a category, the planned id/severity/weight table |
| `web/tests/risk.test.js` | The step's fixture table + property tests |
| `web/tests/fileList.test.js` | Card tests on real fixtures (jsdom) |
| `web/tests/fixtures.js` | Now builds paths with `path.resolve(import.meta.dirname, …)` (see Deviations) |
| `web/package.json`, `package-lock.json` | `ajv` ^8.20.0 dev dependency |
| `docs/security-notes/exifr-large-count.md`, `exifr-large-count-repro.mjs` | Private bug write-up + reproduction (local only, git-ignored, not committed) |
| `docs/steps/STEP_04_risk_engine.md`, `docs/PROGRESS.md` | Step file copied in; progress updated |

## 4. Acceptance criteria
- [x] All web tests (including the full table) and CLI tests pass; lint and build are clean: web **334/334**, CLI **117/117**, ESLint, Prettier (also on `shared/*.json`), ruff check/format, and `npm run build` all OK.
- [x] `rules.json` validates against the schema: `rules.test.js` uses `Ajv2020` with `strict: true` and `allErrors: true`. It also checks that broken copies are rejected (bad severity, weight 101, two match types, empty match, missing title, missing `other`).
- [x] **In the browser** (dev server, Chromium in the app's browser pane; files passed in with a synthetic drop event):
  - `gps_full.jpg` → **"CRITICAL · 100/100"** in red, **8 findings**
  - `clean.jpg` → "LOW · 0/100" in green + **"✅ No hidden personal data found"**
  - `png_trailer.png` → "HIGH · 15/100" in orange + "🕵️ Hidden data after the image · 19 bytes"
  - No console errors, 0 network requests during the drop.
- [x] The real key names for PNG tIME and XMP are recorded (section 7).
- [x] `shared/RULES.md` explains the match logic step by step, with exact formats for evidence, sorting and levels.
- [x] `docs/PROGRESS.md` updated, `docs/reports/STEP_04_REPORT.md` written.

**The fixture table:** no real result disagreed with it. Every row passes exactly as written in the step file, with no test changed to fit. I added the weights up for each row before writing the rules. For example, `with_xmp.jpg` scores 25 = "medium" by score, but its top severity is high (person-name), so it's "high" as the table says.

## 5. Test results
- Web tests: 334 passed / 0 failed (`npm test`)
  - risk 74, rules 9, fileList 15, reader 111, scan 67, filetype 38, format 11, tiff 6, fuzz 1, smoke 2
- CLI tests: 117 passed / 0 failed (`pytest cli`). The CLI smoke test still reads the new `rules.json`.
- Lint: clean
- Build: OK (JS 104.7 kB, 37.6 kB gzip; the rules add about 11 kB)

```
 Test Files  10 passed (10)
      Tests  334 passed (334)
117 passed in 0.44s
✓ built in 69ms
```

Per-fixture results (score / level / findings):

| Fixture | Score | Level | Findings |
|---|---|---|---|
| gps_full.jpg | 100 | critical | gps-location, device-serial, person-name, gps-extra, embedded-thumbnail, capture-time, device-model, software |
| gps_only / orientation_6 / with_icc.jpg | 50 | critical | gps-location |
| jpeg_trailer.jpg | 65 | critical | gps-location, hidden-trailer |
| text_chunks.png | 86 | critical | gps-location, person-name, capture-time, comment-text |
| exif.webp | 80 | critical | gps-location, person-name, device-model, edit-history |
| truncated.jpg | 100 | critical | same 8 as gps_full |
| with_xmp.jpg | 25 | high | person-name, edit-history |
| with_iptc.jpg | 35 | high | person-name, iptc-location |
| png_trailer.png | 15 | high | hidden-trailer |
| device_only.jpg | 8 | medium | device-model, software |
| with_comment.jpg | 8 | medium | comment-text |
| clean.jpg/png/webp, png_as_jpg.jpg | 0 | low | — |
| not_image.txt, garbage.jpg, bad_length.jpg | — | `assessable: false` | — |

## 6. Deviations from the plan
1. **An `other` category in `rules.json`.** `hidden-trailer` and `embedded-thumbnail` need a category, and "every category key used by a rule exists" must hold. Neither fits Location/Device/Time/People/Software/Text, so they use a real `other` category (`"keys": []`). The schema requires `other`, and unmatched fields also go there.
2. **`matchedFields` is `[]` for every flag rule, including `gps`.** The step's sample output shows `['GPSLatitude', 'GPSLongitude']` for gps, but its own comment says "[] for flags". I followed the comment, because the gps flag is decided by `result.gps`, not by fields. If the UI wants to highlight GPS fields, it can use `groups.location`.
3. **Match order for `anyField`.** Matching fields are ordered by the rule's key list (stable sort), not by file order. Without this, `device-serial` showed `0123456789… +2 more` (ImageUniqueID comes first in the file) instead of the step's example `SN-TEST-0001`. This is documented in RULES.md, and the test checks for `SN-TEST-0001 +2 more`.
4. **Extra keys beyond the step table**, taken from exifr's real names or obvious equivalents:
   - **person-name:** `CopyrightNotice` (exifr's IPTC 2:116), `XPAuthor`, `Writer`
   - **iptc-location:** `Sublocation`, `State` (exifr's IPTC names), `ContentLocationName`, `Location` (XMP Iptc4xmpCore)
   - **comment-text:** `Caption` (exifr's name for IPTC Caption-Abstract)
   - **capture-time:** `DateCreated`, `DigitalCreationDate`
   - **gps-extra:** `GPSTrack`, `GPSDestDistance`, `GPSHPositioningError`, `GPSAreaInformation`

   All the spec's own names are also listed.
5. **Category-only keys** (shown in the group, but never scored): `Credit`, `Contact`, `By-lineTitle`, `OffsetTime*`, `SubSecTime*`, `ModifyDate`, `MetadataDate`, `Keywords`, `Headline`, `title`, `subject`, `XPTitle`, the GPS `*Ref` keys, and more.
6. **Exposure settings are technical.** `technicalKeys` includes ISO, FNumber, ExposureTime, Flash, FocalLength, WhiteBalance and similar keys, so real phone photos don't fill the "Other" group with camera settings. They're shown under "Technical details".
7. **Schema limits:** JSON Schema can't express "unique ids across array items", so `rules.test.js` checks that instead. The schema also limits text lengths (title ≤ 60, explanation ≤ 300, advice ≤ 160) to keep the texts short.
8. **The card no longer has separate GPS/thumbnail/trailer/orientation lines.** The findings show the same information with evidence, and orientation is in Technical details. The "Damaged file" warning, the type mismatch and the container list stay. "Technical notes" was renamed to "Reader notes".
9. **Test helper path fix:** `tests/fixtures.js` now uses `path.resolve(import.meta.dirname, '../../fixtures')` instead of `new URL(…, import.meta.url)`. In the jsdom test environment the global `URL` is jsdom's, and Node's `fs` rejected it ("The URL must be of scheme file").

## 7. Important decisions and details for the next step
### Real keys used by the rules (printed from `readMetadata` on the fixtures before writing the rules)
| What | `key` | `source` |
|------|-------|----------|
| PNG tIME | `tIME` | `png-time` |
| XMP creator | `creator` (raw `dc:creator`) | `xmp` |
| XMP tool | `CreatorTool` (raw `xmp:CreatorTool`) | `xmp` |
| XMP history | `History` (raw `xmpMM:History`) | `xmp` |
| PNG text | `Author`, `Comment` | `png-text` |
| JPEG COM | `Comment` (raw `COM`) | `comment` |
| IPTC | `By-line` (raw `Byline`), `City`, `Country` | `iptc` |
| Body serial | `BodySerialNumber` (raw `SerialNumber`) | `exif` |
| Technical | JFIF fields (`jfif`), PNG IHDR fields (`ihdr`), IFD1 fields (`ifd1`), `GPSVersionID`, `Orientation` | — |

### RiskReport (as built)
```js
{
  assessable, score, level,           // level: 'low'|'medium'|'high'|'critical'|null
  findings: [{ id, icon, title, explanation, advice, severity, weight, category, matchedFields, evidence }],
  counts: { critical, high, medium, low },
  groups: { location, device, time, people, software, text, other, technical }  // Field[] each, in this order
}
```
- **Groups:** the order is the category order in `rules.json`, then `technical`. Every field is in exactly one group (tested for all 20 fixtures).
- **`categories`** (label + icon) come from `rules.categories`. The UI gets them as a parameter, so Step 05 can restyle without touching the engine.
- **Evidence:** first match (in rule key order) + ` +N more`, cut to 80 characters with "…". gps `48.8584, 2.2945`, thumbnail `2.1 KB`, trailer `19 bytes`.
- **Level** = max(score level, top severity). With no findings: score 0, level `low`.
- **Changing rules:** edit `rules.json` only. A test changes a weight in a copy and sees the score change with no code change.

### For the Python CLI (Step 08)
Follow `shared/RULES.md` exactly: case-insensitive keys/sources, exact container labels, stable "match order" sort, evidence formats, the 80-character cut with "…" before " +N more", and the sort by severity → weight → id. The CLI will need its own reader that produces the same `key`/`source` names (see the table above and the Step 03 key map).

### For the UI (Step 05)
- **Classes:**
  - badge: `risk-badge level-<level>`
  - findings: `finding severity-<severity>`, with children `finding-title`, `finding-evidence`, `finding-explanation`, `finding-advice`
  - groups: `field-group`, and `field-group technical` for the collapsed technical block
- **Colour variables:** `--level-low/medium/high/critical` (light and dark).
- **Not built yet** (left for Step 05): the map (uses `result.gps`), the "Show on map" opt-in and fancier layouts.

## 8. Known issues / TODO
- **Step 03 + 04 are uncommitted together.** They touch the same files (`fileList.js`, `main.js`, `main.css`, `tests/fixtures.js`), so they can't be cleanly split into two commits any more. Options: one combined commit, or two commits where the first holds the Step 03-only files. After pushing, check that the Actions run is green and that the Node 20 annotation is gone (the Step 03 housekeeping item that is still open).
- Evidence uses `display`, so `gps-extra` shows `35 +2 more` (35 is the altitude, without a unit). That's readable, but Step 05 could add units for known keys.
- **Rule gaps:**
  - The GPS rule depends on the reader decoding a valid position. A file with `GPSLatitude` but no usable longitude shows the field under Location, with no finding.
  - The `container` match type is supported and tested but not used by any rule yet.
- **exifr note:** private draft only. It wasn't reported upstream (the owner decides). Measured on Node 26 / Windows; browser numbers weren't measured.
- Manual check with a real phone photo is still to do (START_STEP_04 step 2).

## 9. Current project tree
```
.
├── .editorconfig, .gitattributes, .gitignore, ruff.toml
├── .github/workflows/ci.yml
├── CLAUDE.md, LICENSE, README.md
├── cli/ (README.md, pyproject.toml, metascrub_cli/, tests/)
├── docs/
│   ├── PROGRESS.md, PROJECT_PLAN.md
│   ├── reports/ (REPORT_TEMPLATE.md, STEP_01..04_REPORT.md)
│   ├── security-notes/ (exifr-large-count.md, exifr-large-count-repro.mjs)
│   └── steps/ (STEP_01..04_*.md)
├── fixtures/ (README.md, expected.json, generate_fixtures.py, images/ — 20 files)
├── shared/ (rules.json, rules.schema.json, RULES.md)
└── web/
    ├── eslint.config.js, index.html, package.json, package-lock.json, vite.config.js
    ├── public/favicon.svg
    ├── src/
    │   ├── main.js
    │   ├── core/ (fieldKeys, filetype, format, reader, risk, scan, tiff .js; strip/.gitkeep)
    │   ├── styles/main.css
    │   └── ui/ (dropzone.js, fileList.js)
    └── tests/ (fixtures.js + 10 *.test.js)
```

## 10. Versions
- Node v26.14.0, npm 11.21.3, Python 3.12.10
- vite 8.4.1, vitest 5.1.2, jsdom 31.0.1, eslint 10.16.0, prettier 3.10.2, **ajv 8.20.0 (new, dev only)**
- exifr 7.1.3 (latest on npm, last published 2022), leaflet 1.9.4, jszip 3.10.2 (not used yet)
- Pillow 13.0.0, piexif 1.1.3, typer 0.29.3, rich 15.0.0, pytest 9.2.0, ruff 0.17.6

## 11. Suggested commit message
`feat: privacy risk engine with shared json rules and schema`

(Because Step 03 is in the same working tree: either commit everything once as `feat: metadata reader, privacy risk engine and shared rules`, or make the Step 03 commit first: `feat: metadata reader with magic-byte detection, container scanner and drop zone`.)
