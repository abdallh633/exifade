# Step 12 Report — Professional redesign, file anatomy view and guide pages

> Written by Claude Code at the end of the step. The user gives this file to the planning assistant to get the next step.

## 1. Status
- Overall: ✅ Complete (deployed as v1.2.0, live checks passed)
- Date: 2026-12-09
- Nothing is committed or pushed. The suggested commit message is in §11.

## 2. What was built
**Part 0: design spec first**
- `docs/design/DESIGN.md` has three parts:
  - a critique of v1.1.0
  - the spec: principles, type scale, colour tokens, space, icons, voice, logo, components
  - before/after screenshots, side by side (`docs/design/before/`, `docs/design/after/`)
- `web/screenshots/design.spec.js` takes the full-page captures. `DESIGN_PHASE=before|after` picks the folder.

**A1: tokens, type, icons, logo**
- `src/styles/tokens.css` replaces `variables.css` (colours for light and dark, type, space, radius, motion).
- Inter and JetBrains Mono are self-hosted from `@fontsource-variable`: Latin only, with metric-matched fallbacks and a preload for Inter. The two woff2 files are 88.7 KB together.
- All icons are Lucide (`lucide` 1.89.0, deep imports):
  - `src/ui/icons.js` draws them with `createElementNS`.
  - `layout.config.js` writes the same markup into static HTML.
- No emoji anywhere in the UI. `tests/design.test.js` scans every HTML page and the string literals of `src/ui/**`, `main.js`, `page.js` and `layout.config.js`.
- New logo: a photo frame whose right edge fades away in three dashes. From it:
  - `favicon.svg` (generated from `faviconSvg()`, and a test keeps them equal)
  - the Apple touch icon (white mark on the accent colour, `npm run make-icons`)
  - the wordmark in the top bar

**A2: file anatomy view**
- `src/core/anatomy.js` (pure):
  - `buildAnatomy(bytes, {type, thumbnailBytes})` lists the file's blocks in order, built from the existing walkers: image data, structure, EXIF, thumbnail, XMP, IPTC, ICC, JFIF, comment, text, other, trailer.
  - `blockSeverities(report, fields)` colours each block by the worst finding it holds.
  - `segmentWidths()` sets a 1.5 % minimum width, so small blocks stay visible.
- `src/ui/anatomyBar.js` draws:
  - the bar
  - a tooltip on hover and on keyboard focus (Escape closes it)
  - a legend
  - a visually hidden table for screen readers
  - `createAnatomyComparison` (before/after on one scale)
- The anatomy appears:
  - on every result card, under the preview
  - in the cleaning result, as before/after
  - in "How it works" and in two guides (`EXAMPLE_ANATOMY`, generated from `gps_full.jpg`)
- Worker protocol version 2 (`src/core/protocol.js`):
  - analyze and clean replies carry `anatomy`
  - the ping reply carries `version`
  - an old cached worker with another version makes the client use the main-thread fallback

**A3–A6: components and sections**
- Hero: the headline and three trust points sit beside the drop zone. The drop zone has idle, drag, busy and error states.
- Result card: two columns.
  - Left: the photo with a "Hidden thumbnail" inset, the file name, the anatomy bar.
  - Right: risk chip + score + one plain sentence, then the findings (severity icon, title, evidence in mono, chevron).
- Cleaning result, in this order: "Verified clean", the before/after bars, removed / kept on purpose, Size / Method / Risk, then Download.
- Metadata table: toolbar with count and search, group headings with icons, copy buttons.
- Sections: How it works (01/02/03), Why it matters (2×2), Privacy with a "Verify it yourself" box, Guides, FAQ.
- Every page has a top bar (How it works, Guides, FAQ, GitHub, theme toggle) and a footer (Tool, Guides, Project, version).

**B: guides, per-page SEO, real 404**
- `/guides/` plus 4 guides:
  - `remove-location-from-photos`
  - `what-is-exif-data`
  - `hidden-thumbnails-in-photos`
  - `check-photo-metadata-before-sharing`
- Each guide is 600–900 words and has breadcrumbs, one h1, a byline and date, a call to action to the tool and related guides.
- `layout.config.js` fills the shared parts at build time and fails the build if a placeholder is left.
- `seo.config.js` writes a unique title, description, canonical and OG/Twitter tags per page, plus JSON-LD:
  - `WebApplication` for the tool
  - `CollectionPage` + `BreadcrumbList` for the guide index
  - `Article` + `BreadcrumbList` for the guides
  - nothing but `noindex` for the 404 page
- All pages are in `sitemap.xml`.
- `404.html` plus Vite `appType: 'mpa'`: an unknown path now answers 404, not the home page. Cloudflare Pages serves `404.html` for it.

**C: quality**
- New tests:
  - unit: `anatomy`, `anatomyBar`, `design` (emoji scan, contrast of every text and severity token in light and dark, logo source), `pages` (builds the site and checks every page)
  - e2e: `pages.spec.js` (each guide: CSP, axe in light and dark, CTA to the tool; the nav; 404; example bars), plus an anatomy test and dark-mode axe on results in `app.spec.js`
  - layout: no sideways scrolling at 1280 and 390 px on every page; breadcrumbs line up with the h1
  - live: guides answer 200, an unknown path answers 404 with the 404 page
- Reserved heights re-measured (`#app:empty` 316 / 294 px, "How it works" bars 52 px). CLS on load is under 0.001.
- README screenshots and the OG image regenerated. The OG image is 1200×630: wordmark + headline + one line + the before/after anatomy bars, drawn from the real page.

## 3. Files created or changed
| File | What it does |
|------|--------------|
| `docs/design/DESIGN.md`, `docs/design/before/*`, `docs/design/after/*` | Critique, spec, before/after |
| `web/src/core/anatomy.js` (new) | File anatomy from the walkers; block severities; segment widths |
| `web/src/core/protocol.js` (new) | `PROTOCOL_VERSION = 2` |
| `web/src/core/engine.js` | Adds `anatomy` to replies and `version` to the ping |
| `web/src/ui/anatomyBar.js`, `exampleAnatomy.js`, `icons.js` (new) | Anatomy bar and comparison; example data; Lucide icons |
| `web/src/ui/*.js` (all UI modules) | New markup and classes, icons instead of emoji, new texts |
| `web/src/main.js`, `web/src/page.js` (new) | Tool entry; guide/404 entry (styles, theme, example bars) |
| `web/src/styles/tokens.css`, `anatomy.css`, `prose.css` (new); `base`, `layout`, `components`, `sections`, `print.css`; `variables.css` (deleted) | The new design |
| `web/index.html`, `web/404.html`, `web/guides/**/index.html` | Home page rewritten; guide index, 4 guides, 404 page |
| `web/layout.config.js` (new) | Top bar, footer, breadcrumbs, related guides, CTA, icons, logo at build time; font preload |
| `web/site.config.js` | `GUIDES`, `PAGE_META`, `PAGES`, `HTML_ENTRIES`, `pageKey()` |
| `web/seo.config.js` | Per-page head tags and JSON-LD |
| `web/vite.config.js` | Multi-page input, `appType: 'mpa'`, layout plugin |
| `web/public/favicon.svg`, `apple-touch-icon.png`, `og-image.png` | New logo, icon, social image |
| `web/scripts/make-icons.mjs` | White mark on the accent colour |
| `web/screenshots/screenshots.spec.js`, `design.spec.js` (new) | README shots and new OG image; design before/after shots |
| `web/tests/anatomy`, `anatomyBar`, `design`, `pages.test.js` (new); 8 updated test files | Unit tests |
| `web/e2e/app.spec.js`, `live.spec.js`, `pages.spec.js` (new) | e2e and live checks |
| `web/package.json`, `package-lock.json` | 1.2.0; `lucide`, `@fontsource-variable/inter`, `@fontsource-variable/jetbrains-mono` |
| `cli/pyproject.toml`, `cli/exifade_cli/__init__.py`, `cli/tests/test_smoke.py`, `cli/README.md` | 1.2.0 |
| `CHANGELOG.md`, `README.md`, `docs/ARCHITECTURE.md`, `docs/PROGRESS.md`, `docs/screenshots/*.png` | Docs |

## 4. Acceptance criteria
- [x] `docs/design/DESIGN.md` has the critique, spec and before/after. Sections 1–3, with 8 before/after pairs and 2 guide shots.
- [x] No emoji in the UI. Lucide icons are used consistently. Self-hosted fonts.
  - `tests/design.test.js` scans every page and the UI strings.
  - The only symbols allowed are `→` (in sizes, "10.6 KB → 7.9 KB") and `©` (the OpenStreetMap attribution its licence requires).
  - The fonts come from `/assets/`; the e2e no-upload test lists every request.
- [x] Anatomy bar on result cards, the clean result and "How it works". Checked by e2e test 9 and the unit tests.
- [x] 4 guide pages + the index, in the sitemap, with structured data, linked from the nav. Checked by `tests/pages.test.js` and the e2e "nav links to the guides" test.
- [x] All unit, CLI and e2e tests pass; axe and Lighthouse targets met; CSP 0 violations.
  - Tests in §5.
  - axe shows 0 serious/critical in light and dark on: home empty, results, cleaned, the guide index, all 4 guides and the 404 page.
  - The CSP guard runs on every e2e test.
  - Lighthouse: see §5. On the live site, PageSpeed gives 100 in all four categories, mobile and desktop.
- [x] README screenshots and the OG image updated. `npm run screenshots`; the OG image was redesigned.
- [x] Version 1.2.0 in web, CLI and CHANGELOG. CHANGELOG: "Changed: complete visual redesign; Added: file anatomy view, guides", with details.
- [x] `docs/PROGRESS.md` updated, this report written. The design choices to review are in §8.

## 5. Test results
- Web tests: **714 passed / 0 failed** (38 files, `npx vitest run`)
- e2e: **29 passed / 0 failed** (`npm run e2e`; was 8)
- Live smoke (`live.spec.js`): updated (new texts, plus a guides/404 test). It can only run after deploy.
- CLI tests: **393 passed** (`pytest cli`)
- Lint: ESLint clean; `prettier --check .` clean; `ruff check` and `ruff format --check` clean
- Build: OK. Bundle sizes:
  - main JS: `index` 19.6 KB + `theme` 11.4 KB gzip = 31 KB (limit 70)
  - fonts: 40.4 + 48.3 KB = 88.7 KB (limit 120)
  - guide pages load 0.2 KB of their own JS plus the shared `theme` chunk
- Lighthouse 12.8.2: the cached `npx` copy from Step 9, run on `vite preview` with Playwright's Chromium.

| Page | Mobile (perf / a11y / BP / SEO) | Desktop |
|------|------|------|
| `/` | 99 / 100 / 100 / 100 (twice); the first, cold run: 94 (TBT 270 ms) | 100 / 100 / 100 / 100 |
| `/guides/` | 99 / 100 / 100 / 100 | 100 / 100 / 100 / 100 |
| `/guides/what-is-exif-data/` | 99 / 100 / 100 / 100 | 100 / 100 / 100 / 100 |

  Mobile LCP is 1.7–1.8 s, CLS 0. The 94 came from one 344 ms long task on the first run and did not repeat.

- **Live check after deploy (2026-12-12), PageSpeed Insights on https://exifade.pages.dev/:**

| Page | Mobile (perf / a11y / BP / SEO) | Desktop |
|------|------|------|
| `/` | 100 / 100 / 100 / 100 (LCP 0.9 s, TBT 0 ms, CLS 0) | 100 / 100 / 100 / 100 (LCP 0.2 s) |
| `/guides/what-is-exif-data/` | 100 / 100 / 100 / 100 (LCP 0.9 s, TBT 0 ms, CLS 0) | 100 / 100 / 100 / 100 (LCP 0.2 s) |

- **CI run 48912719751 (commit b38c018):** all jobs green (web, CLI, e2e, deploy, live smoke test including the new guides/404 test, redirect). The live site shows v1.2.0, all guides and `sitemap.xml` answer 200, and an unknown path answers 404 with the 404 page.

## 6. Deviations from the plan
- **Removed blocks in the before bar:** they keep their severity colour as an outline on a light tint, instead of a plain grey outline. With grey, the "before" bar no longer showed which blocks were risky. DESIGN.md is updated to match.
- **404 locally vs live:** `vite preview` answers an unknown path with 404 but an empty body. Cloudflare Pages serves `404.html` itself. So the local e2e checks the status and loads `/404.html` directly, and the live test checks the real 404 page.
- **OG image:** drawn from the real home page (its fonts, tokens and the example anatomy bars) with CSSOM styles, not from a separate design file. It stays in step with the design.
- **The README keeps its emoji bullets.** It is not part of the UI; tell me if you want them gone too.
- **New texts:**
  - The sample button is now "Try a sample photo" (lead: "No photo at hand?").
  - The risk level reads "Critical", not "CRITICAL".
  - The damaged-file method reads "Lossless, from a damaged file".
  - The e2e tests were updated to these texts; no behavioural check was removed.
- **No-upload e2e:** now also allows `/assets/*.woff2`. These are the self-hosted fonts, same origin, GET only.

- **Two layout bugs found in the visual check, both fixed:**
  - The anatomy bar's screen-reader table made the guide pages scroll sideways (1380 px wide at 1280, 453 px at 390). A table can't be narrower than its content, so `.visually-hidden` now sits on a wrapper `div` around it (`.anatomy-table-wrap`), and the prose table styles skip `.anatomy-table`.
  - The breadcrumbs were indented, because `.prose ol` overrode `.breadcrumbs ol`. Those rules are now scoped under `.page-main`.

## 7. Important decisions and details for the next step
- **Adding a page:**
  1. Add it to `GUIDES` (or `PAGES`) and `PAGE_META` in `web/site.config.js`.
  2. Create `<path>/index.html` with the placeholders.
  3. The build input, sitemap, head tags and nav lists follow from that.
  4. `tests/pages.test.js` checks it, including 600–900 words for guides.
- **Placeholders:** `<!--layout:header|footer|breadcrumbs|related|cta|guide-list-->`, `{{icon:name[:size]}}`, `{{logo}}`, `{{version}}`. Icons must be listed in `ICONS` (`src/ui/icons.js`).
- **Worker protocol:** version 2. Change `PROTOCOL_VERSION` whenever the reply shapes change.
- **Anatomy shape:** `{format, total, segments: [{block, offset, length, labels}], malformed}` or `null`.
- **Example data:** `EXAMPLE_ANATOMY` was generated from `fixtures/images/gps_full.jpg`. Regenerate it if the fixture or `buildAnatomy` changes.
- **Contrast:** `tests/design.test.js` reads `tokens.css` and requires at least 4.5:1 for text, muted text, links and every severity colour on its tint and on the surfaces, in both themes.
- **Reserved heights:** `#app:empty` 316 px (desktop) and 294 px (≤600 px), `.how-anatomy-slot:empty` 52 px. Re-measure them if the drop zone changes.
- **Screenshots:** `npm run screenshots` regenerates the README shots, the OG image and `docs/design/after/`. Use `DESIGN_PHASE=before` only to redo the old set.

## 8. Known issues / TODO, and design choices you may want to change
**Please look at these (all are easy to change):**
1. **Accent colour:** blue `#2c55c9` (dark mode `#8aa6f6`). It is used for the logo, links and primary buttons.
2. **Logo:** a photo frame whose right edge fades away in three dashes. Is it clear enough at 16 px in a browser tab?
3. **Headline:** "See what your photos reveal. Remove it." (was "See what your photos secretly reveal.").
4. **Severity colours:** red, orange, amber and teal, as small chips and icons instead of big coloured banners. Is the risk still "loud" enough?
5. **Fonts:** Inter for text, JetBrains Mono for numbers, sizes and field values.
6. **Guide byline:** "By Abdellah Mohamed", dated 9 December 2026, with a reading time.
7. **Guide content:** please read the 4 guides. The platform table in "Check photo metadata before you share" is written as a rough guide, not a guarantee. Services change, so check it if you want to name specific apps.
8. **OG image** (`web/public/og-image.png`): wordmark, headline, one line and the anatomy bars on a light background.
9. **404 page text:** "This page doesn't exist", with buttons to the tool and the guides.

**Known issues**
- None left from the deploy: the live smoke test and PageSpeed (100 everywhere) passed after deploy (§5).
- The README screenshots use the test photo; the fixture pixels still read "MetaScrub test" (kept on purpose).

## 9. Current project tree
```
.github/ (workflows/ci.yml, ISSUE_TEMPLATE/, dependabot.yml)
CHANGELOG.md  CLAUDE.md  CONTRIBUTING.md  LICENSE  README.md  SECURITY.md  ruff.toml
cli/
  README.md  pyproject.toml
  exifade_cli/ (main, reader, risk, scan, strip/, verify, walk, …)
  scripts/sync_rules.py
  tests/ (12 test files)
docs/
  ARCHITECTURE.md  FORMAT_NOTES.md  PROGRESS.md  PROJECT_PLAN.md  RELEASE_NOTES_v1.0.0.md
  build-log/ (steps/, reports/)
  design/ (DESIGN.md, before/, after/)
  screenshots/
fixtures/ (generate_fixtures.py, images/, stripped/, expected*.json)
redirect-site/ (index.html, 404.html)
shared/ (rules.json, rules.schema.json, RULES.md)
web/
  index.html  404.html  guides/ (index.html + 4 guide folders)
  vite.config.js  site.config.js  layout.config.js  seo.config.js  csp.config.js
  playwright*.config.js  screenshots.config.js  eslint.config.js
  public/ (favicon.svg, apple-touch-icon.png, og-image.png, sample.jpg, theme-init.js)
  scripts/ (make-icons.mjs, build-redirect.mjs, export-*.mjs)
  screenshots/ (screenshots.spec.js, design.spec.js)
  e2e/ (app.spec.js, pages.spec.js, live.spec.js, fixtures.js)
  src/ (main.js, page.js, core/, ui/, styles/)
  tests/ (38 test files)
```

## 10. Versions
- Node 26.14.0, npm 11.21.3, Python 3.12.10
- vite 8.4.1, vitest 5.1.2, @playwright/test 1.65.2, exifr 7.1.3, leaflet 1.9.4, jszip 3.10.2
- lucide 1.89.0, @fontsource-variable/inter 5.3.1, @fontsource-variable/jetbrains-mono 5.3.1 (new)
- Pillow 13.0.0, typer 0.29.3, rich 15.0.0
- Lighthouse 12.8.2 (via `npx`, not a dependency)

## 11. Suggested commit message
`feat: professional redesign with file anatomy view and guide pages`
