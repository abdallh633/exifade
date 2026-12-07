# Step 05 — Results UI (make it look great)

## Goal
Turn the plain cards into a clear, attractive results page. A non-technical person should understand the risk **in 3 seconds**. Add the opt-in map, a preview of the **hidden thumbnail**, friendly field names, a search box, and a summary bar for several files.

No change to how risk is scored. `risk.js` and `rules.json` stay as they are (except the small reader addition in task 4).

## Context from Step 04 (read the report)
- `RiskReport = { assessable, score, level, findings[], counts, groups }`. The groups are already in display order (`location, device, time, people, software, text, other, technical`).
- `rules.categories` (label + icon) is passed to the UI as a parameter
- Existing CSS classes: `risk-badge level-<level>`, `finding severity-<severity>` (+ `finding-title/-evidence/-explanation/-advice`), `field-group`, `field-group technical`. Colour variables `--level-low/medium/high/critical`.
- Evidence uses `display`, so `gps-extra` shows `35 +2 more` without a unit
- All metadata text must stay `textContent` (never `innerHTML` with file data)

## Page layout
```
┌──────────────────────────────────────────────────────────────┐
│ 🛡️ MetaScrub                                     [GitHub ↗]   │
├──────────────────────────────────────────────────────────────┤
│        See what your photos secretly reveal.                 │
│        🔒 Everything happens on your device. No uploads.      │
│   ┌──────────────────────────────────────────────────────┐   │
│   │   📷  Drop photos here, paste, or  [Choose photos]   │   │
│   │        JPEG · PNG · WebP · HEIC (read only)          │   │
│   └──────────────────────────────────────────────────────┘   │
├──────────────────────────────────────────────────────────────┤
│ 3 photos · 2 reveal a location · 1 has hidden data  [Clear all]│
├──────────────────────────────────────────────────────────────┤
│ ┌──────────────────────────────────────────────────────────┐ │
│ │ [preview]  holiday.jpg                      ┌──────────┐ │ │
│ │            JPEG · 2.4 MB                    │ CRITICAL │ │ │
│ │                                             │ 100/100  │ │ │
│ │                                             └──────────┘ │ │
│ │ 📍 Exact location revealed        48.8584, 2.2945      ▸ │ │
│ │ 🔢 Device serial number found     SN-TEST-0001 +2 more ▸ │ │
│ │ 👤 Your name is in this photo     Test User            ▸ │ │
│ │ 🖼 Hidden thumbnail               2.1 KB  [View]        ▸ │ │
│ │ ...                                                      │ │
│ │ [🗺 Show on map]   [▾ All 34 fields]          [✕ Remove] │ │
│ └──────────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────┘
```
(The "Clean" button is added in Step 07. Leave space for it in the card's action row.)

## Tasks
### 1. Split the UI into small modules — `web/src/ui/`
| File | Job |
|------|-----|
| `fileCard.js` | Builds one card (header, badge, findings, actions, details) |
| `riskBadge.js` | Level + score badge |
| `findingsList.js` | Findings, each expandable (a `<details>`/`<summary>` or button with `aria-expanded`) showing the explanation + advice |
| `metadataTable.js` | Grouped table + search |
| `fieldNames.js` | Friendly names |
| `thumbnailPreview.js` | Shows the hidden embedded thumbnail |
| `map.js` | The opt-in map |
| `summaryBar.js` | Totals for all files + "Clear all" |
| `fileList.js` | Keeps the list of cards (add/remove/clear) |

Keep `ui/` free of parsing logic. Update the existing tests to the new modules.

### 2. Card header and badge
- Preview of the photo using `URL.createObjectURL(file)`. If the browser can't display it (e.g. HEIC in Chrome → the `<img>` fires `error`), show a neutral placeholder icon instead.
- **Revoke every object URL** when a card is removed or cleared
- File name (truncated with an ellipsis + full name in `title`), type and size. Keep the existing "PNG file named .jpg" and "damaged file" notes.
- Badge: big level text + score, using the level colours. **Never colour alone:** the text is always visible. For a non-assessable file (not an image), show a grey "Not an image" card.

### 3. Findings
- Sorted as the engine gives them
- Each row: icon, title, evidence (muted), expand arrow. When expanded: explanation + advice.
- The first finding (the most serious) starts expanded
- No findings → a friendly green "✅ No hidden personal data found in this photo"

### 4. Hidden thumbnail preview (a great demo feature)
- **Small reader change:** `readMetadata` also returns `thumbnailData: Uint8Array | null` (from `exifr.thumbnail()`, only if ≤ 256 KB). Add a test.
- In the thumbnail finding row, add a **[View]** button that shows the thumbnail image with a caption: "This small copy is hidden inside your file. If you cropped the photo, it may still show the parts you cut out."
- Only display it if the bytes start with a JPEG signature (`FF D8 FF`). Otherwise show "Thumbnail in unknown format".
- Object URL revoked when the card closes
- With `gps_full.jpg`, this should show the red "UNCROPPED" label from Step 02

### 5. Metadata table — `metadataTable.js` + `fieldNames.js`
- Collapsed by default: a "▾ All N fields" button (`aria-expanded`)
- Shows the groups in the engine's order, with each category's icon + label as a heading. Skip empty groups. `technical` sits at the end inside its own collapsed "Technical details (N)".
- Columns: **Field** (friendly name, with the original key in a smaller muted font), **Value**
- `fieldNames.js`: friendly names for the common keys, e.g.
  - `DateTimeOriginal` → "Date taken"
  - `BodySerialNumber` → "Camera serial number"
  - `GPSAltitude` → "Altitude"
  - `Make` → "Camera maker"
  - `By-line` → "Photographer"
  - `CreatorTool` → "Editing app"
  - …at least 40 keys
  - Unknown keys: split camelCase (`LensSerialNumber` → "Lens Serial Number")
- **Units** for known keys in the table *and* in the evidence: `GPSAltitude` → `35 m`, `GPSImgDirection` → `120°`, `FocalLength` → `mm`. Put the units map in `core/format.js` (`withUnit(key, display)`), and use it in `risk.js` evidence too. `gps-extra` evidence becomes `35 m +2 more`. Update the affected tests.
- Search box (shown only when there are more than 20 fields): filters by friendly name, key or value, and hides empty groups. "No fields match".

### 6. Map — `map.js` (opt-in, privacy-aware)
- Button "🗺 Show on map", only when `result.gps` exists
- On the first click, show a small notice with **Load map** / Cancel:
  > "The map is loaded from OpenStreetMap. Your photo is never sent, but the map server will see which area is being viewed."

  (That's honest: tile requests reveal the area. Remember the choice for this page session only.)
- Then lazy-load: `const L = await import('leaflet')` + `import('leaflet/dist/leaflet.css')`. Leaflet must **not** be in the main bundle (check the build output).
- Tile layer `https://tile.openstreetmap.org/{z}/{x}/{y}.png`, `maxZoom: 19`, attribution `© OpenStreetMap contributors` (with a link to openstreetmap.org/copyright). This is required by OSM's tile usage policy.
- Set the tile layer's `referrerPolicy: 'strict-origin-when-cross-origin'`. OSM requires a valid Referer for browser apps, and this sends only the site origin, never a path or photo data. Also fix `docs/PROJECT_PLAN.md`/later CSP notes: **don't** use `<meta name="referrer" content="no-referrer">`, or the tiles may be blocked.
- Marker: use an **`L.divIcon` with inline SVG/CSS**, not Leaflet's default PNG marker (its image paths break with bundlers, and it avoids extra requests)
- Zoom 16, a "Copy coordinates" button (`navigator.clipboard.writeText`, with a fallback message), and the coordinates shown as both decimal and degrees/minutes/seconds
- Destroy the map (`map.remove()`) when the card is removed

### 7. Summary bar — `summaryBar.js`
- Visible when 2+ files are loaded: "**N photos** · X reveal a location · Y have serial numbers · Z have hidden data" (only non-zero parts)
- The highest level among the files as a small badge
- "Clear all" button → removes all cards, revokes URLs, destroys maps
- `aria-live="polite"` for count changes

### 8. Styles — `web/src/styles/`
- Split into `variables.css`, `base.css`, `layout.css`, `components.css`
- Modern and clean:
  - System font stack, max-width ~960px, cards with a soft shadow and 12px radius
  - The level colour as a thin left border on the card
  - A comfortable drop zone with a dashed border and a hover/drag-over state
- Light theme polished. Keep the existing dark variables working (full dark-mode toggle comes in Step 09).
- **Responsive:** at 375px the badge moves under the title, the table scrolls horizontally inside its own box, and buttons are full-width
- Visible focus outlines on every interactive element
- Respect `prefers-reduced-motion` for any transitions

### 9. Tests (jsdom) — update + add
- Badge shows the level text and score; non-image → "Not an image"
- Findings: first expanded, others collapsed, toggling works, `aria-expanded` updates
- Thumbnail preview: `gps_full.jpg` → [View] shows an `<img>`; non-JPEG bytes → no `<img>`
- Table: friendly names used, unknown key split, technical collapsed, search filters and hides empty groups
- `withUnit`: altitude → `35 m`; the gps-extra evidence is `35 m +2 more`
- Map: **Leaflet is not imported** until "Load map" is clicked (mock the dynamic import and check it's called only after the click). No map button without GPS.
- Remove card / Clear all call `URL.revokeObjectURL` (spy) and destroy the map (mock)
- Summary bar counts are correct for 3 fixture results
- XSS: a field value of `<img src=x onerror=alert(1)>` is shown as text (keep the existing test)

## Acceptance criteria
- [ ] All web tests and CLI tests pass; lint and build are clean
- [ ] The build output shows Leaflet in a **separate chunk**, not in the main JS
- [ ] In the browser:
  - `gps_full.jpg` shows the CRITICAL badge, 8 findings, and a thumbnail [View] with the "UNCROPPED" label
  - The map loads only after the notice + click, shows the marker at the Eiffel Tower, and has OSM attribution
  - The table shows friendly names, units and search
- [ ] Network tab: **zero** requests before clicking "Load map"; after it, only `tile.openstreetmap.org` requests
- [ ] Looks good at 375px and 1280px (save two screenshots to `docs/screenshots/step05-mobile.png` and `step05-desktop.png`)
- [ ] Keyboard only: you can reach and use every button, expand findings, open the table and load the map
- [ ] `docs/PROGRESS.md` updated, `docs/reports/STEP_05_REPORT.md` written

## Commit
`feat: results ui with badges, findings, hidden thumbnail preview, opt-in map and summary`
