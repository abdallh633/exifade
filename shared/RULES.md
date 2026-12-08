# MetaScrub risk rules

`rules.json` holds every privacy rule. The web app (`web/src/core/risk.js`) and the Python CLI both read it, so **both must apply it exactly as described here**. `rules.schema.json` (JSON Schema draft 2020-12) describes the file format.

## Input

The engine takes one **metadata result** (made by the reader) and the parsed `rules.json`.

| Result property | Meaning |
|-----------------|---------|
| `ok` | `false` if nothing could be read (not an image, or completely damaged) |
| `fields[]` | `{ key, rawKey, value, display, source }`. `key` is the canonical name (e.g. `BodySerialNumber`, `By-line`, `creator`), `source` is where it came from: `ifd0`, `exif`, `gps`, `ifd1`, `interop`, `iptc`, `xmp`, `jfif`, `ihdr`, `comment`, `png-text`, `png-time` |
| `gps` | `{ latitude, longitude, altitude }` or `null` (decoded position, not a field) |
| `hasThumbnail`, `thumbnailBytes` | embedded preview image |
| `trailer` | `{ offset, length }` of bytes after the end of the image, or `null` |
| `containers[]` | metadata block labels, e.g. `APP1:exif`, `COM`, `PNG:tEXt`, `WEBP:XMP ` |

Rules match on **`key` and `source` only**, never on `display` (display text is for people and may change).

## File format

```jsonc
{
  "version": 1,
  "levels": [{ "name": "low", "min": 0 }, { "name": "medium", "min": 15 }, ...],
  "technicalSources": ["jfif", "ihdr", "ifd1", "interop"],
  "technicalKeys": ["GPSVersionID", "Orientation", "XResolution", ...],
  "categories": {
    "location": { "label": "Location", "icon": "📍", "keys": ["GPSLatitude", ...] },
    ...
    "other": { "label": "Other", "icon": "📄", "keys": [] }   // required
  },
  "rules": [
    {
      "id": "gps-location",          // unique, lower-case-with-dashes
      "category": "location",        // must be a key of "categories"
      "severity": "critical",        // low | medium | high | critical
      "weight": 50,                  // integer 0-100
      "match": { "flag": "gps" },    // exactly one match type, see below
      "icon": "📍", "title": "...", "explanation": "...", "advice": "..."
    }
  ]
}
```

## Algorithm

All key, source and category-key comparisons are **case-insensitive**: compare `lower(a) == lower(b)`. Container labels are compared **exactly** (they're fixed strings, and `"WEBP:XMP "` has a trailing space).

### 1. Technical fields

A field is **technical** if `lower(field.source)` is in `technicalSources` **or** `lower(field.key)` is in `technicalKeys`. Technical fields:
- never trigger a rule (they are removed before matching), and
- always go into the `technical` group.

### 2. Groups (every field in exactly one group)

Create one empty group per entry in `categories` (in file order), then a `technical` group. For each field, in the result's order:
1. technical → `technical`
2. else the **first** category (in file order) whose `keys` contains `field.key` → that category
3. else → `other`

The rules test enforces that each key appears in at most one category, so step 2 is never ambiguous.

### 3. Not assessable

If `result.ok` is `false`, return
`{ assessable: false, score: 0, level: null, findings: [], counts: {critical:0, high:0, medium:0, low:0}, groups }`
(groups are still filled, normally empty). **Damaged files with `ok: true` are assessed normally.**

### 4. Matching rules

For each rule, in file order, look at its `match`. Each rule produces **at most one finding**, however many fields match.

| Match | Matches when | `matchedFields` | `evidence` |
|-------|--------------|-----------------|------------|
| `{ "anyField": [keys], "sources": [sources]? }` | at least one **non-technical** field has a key in `anyField` and, if `sources` is given, a source in `sources` | the distinct `key`s of the matching fields, in **match order** (below) | `display` of the first field in match order (or `str(value)` if display is empty), **with its unit** (see *Units* below), plus `" +N more"` when N more fields matched |
| `{ "flag": "gps" }` | `result.gps` is not null | `[]` | `"{lat:.4f}, {lon:.4f}"`, e.g. `48.8584, 2.2945` |
| `{ "flag": "thumbnail" }` | `result.hasThumbnail` is true | `[]` | the thumbnail size: `< 1024` → `"N B"`, `< 1 MiB` → `"{N/1024:.1f} KB"`, else `"{N/1048576:.1f} MB"` (e.g. `2.1 KB`) |
| `{ "flag": "trailer" }` | `result.trailer` is not null | `[]` | `"{length} bytes"`, e.g. `19 bytes` |
| `{ "container": [labels] }` | any label in `result.containers` | `[]` | the matching labels (distinct, in file order), joined with `", "` |

**Match order** for `anyField`: sort the matching fields by the position of their key in the rule's `anyField` list (case-insensitive), and keep the result's field order for fields with the same key (a stable sort). Rules list their most telling keys first, so `device-serial` shows `SN-TEST-0001` (BodySerialNumber) before the image ID.

An unknown match type never matches. The schema allows exactly one match type per rule.

**Units:** if the first field's text is a bare number (regex `^-?\d+(\.\d+)?$`) and its key (case-insensitive) is in this table, the unit is appended. Otherwise the text is unchanged. The table is `UNITS` in `web/src/core/format.js`.

| Keys | Appended |
|------|----------|
| `GPSAltitude`, `GPSHPositioningError`, `SubjectDistance` | `" m"` |
| `GPSImgDirection`, `GPSDestBearing`, `GPSTrack` | `"°"` |
| `FocalLength`, `FocalLengthIn35mmFormat`, `FocalLengthIn35mmFilm` | `" mm"` |
| `ExposureTime` | `" s"` |

So `gps-extra` on `gps_full.jpg` gives `35 m +2 more`.

**Structured values** (XMP structures; `display` is built by `formatValue` in `web/src/core/format.js` and `format_value` in `cli/metascrub_cli/format.py`):
- An **editing event** is an object with an `action` or `softwareAgent` key (an `xmpMM:History` entry). It is shown as `"<action> with <softwareAgent> (<date>)"`. `<date>` is the date part of `when` (`2024-05-01T14:40:00` → `2024-05-01`). Missing parts are left out: `saved (2024-05-01)`, `FakeEditor 2.0`, `created`.
- Any other object is shown as `key: value` pairs joined with `"; "`, leaving out `parseType` (an RDF detail, not data).
- A list is its items joined with `", "`, so two events give `saved with A (2024-05-01), converted with B`.

So `edit-history` on `with_xmp.jpg` gives `saved with FakeEditor 2.0 (2024-05-01) +1 more`.

**Evidence length:** at most **80 characters** (count Unicode code points, not bytes). If `main + suffix` is too long, cut `main` to `80 - len(suffix) - 1` characters and add `"…"`, then the suffix (`" +N more"`).

A finding is the rule's `id, icon, title, explanation, advice, severity, weight, category` plus `matchedFields` and `evidence`.

### 5. Sort

Sort the findings by:
1. severity, highest first (critical > high > medium > low)
2. weight, highest first
3. id, alphabetical (only to make the order stable)

### 6. Score and level

- `score = min(100, sum of the weights of all findings)`
- **score level** = the entry in `levels` with the largest `min` that is `<= score` (`low` if none)
- **top severity** = the highest severity among the findings (`low` if there are none)
- `level` = whichever of score level and top severity is higher

So GPS alone (weight 50 → `high` by score) is **critical**, because its severity is critical. With no findings, the score is 0 and the level is `low`.

### 7. Counts

`counts = { critical, high, medium, low }`: the number of findings with each severity (zeros included).

## Output (RiskReport)

```js
{
  assessable: true,
  score: 100,
  level: 'critical',
  findings: [{ id, icon, title, explanation, advice, severity, weight, category, matchedFields, evidence }],
  counts: { critical: 1, high: 3, medium: 3, low: 1 },
  groups: { location: [...], device: [...], time: [...], people: [...],
            software: [...], text: [...], other: [...], technical: [...] }
}
```

## Changing the rules

- Edit `rules.json` only. No code change is needed to change weights, texts, keys or levels.
- Keep texts short and friendly: a non-expert reads them.
- Put every key a rule matches into that rule's category too, so the matching fields are shown under the same heading. (The rules test checks this.)
- Run the web tests (`npm test` in `web/`): they validate the file against the schema and check the fixtures.
