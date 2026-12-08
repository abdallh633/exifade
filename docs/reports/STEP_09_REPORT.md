# Step 09 Report — Polish, Accessibility & Security Hardening

> Written by Claude Code at the end of the step. The user gives this file to the planning assistant to get the next step.

## 1. Status
- Overall: ✅ Complete
- Date: 2026-12-08

## 2. What was built
**Part 0, repo check.** `SECURITY.md`, `docs/ARCHITECTURE.md` and `.github/workflows/deploy.yml` **don't exist** and never did (no git history for them). They are Step 10 work. `LICENSE`, `README.md`, `cli/README.md` and `fixtures/README.md` exist.

**Part A, parity fixes (web + CLI)**
- **A1:** the web reads compressed PNG text: `zTXt` and compressed `iTXt`.
  - `core/inflate.js` uses `DecompressionStream('deflate')`, reads chunk by chunk, and cancels the stream past **100,000 bytes**.
  - A 50 MB zip bomb is capped in about 1 ms.
  - Damaged, cut-off or junk-trailing data falls back to the placeholder `compressed text chunk`.
  - The CLI `_inflate` now rejects the same damaged, cut-off and junk-trailing cases, so both sides agree.
  - New fixture `ztxt.png`: zTXt `Comment` plus compressed iTXt `Author`. It scores high (28).
- **A2:** XMP editing history is readable. `formatEvent` (web) and `_format_event` (CLI) show `saved with FakeEditor 2.0 (2024-05-01)`. Other objects drop `parseType`. Documented in `shared/RULES.md` under "Structured values"; `expected_risk.json` regenerated.
- **A3:** the CLI README pre-commit example uses `types_or: [jpeg, png, webp]`, with the reason.

**Part B, design**
- **B1 Logo and icons:**
  - The logo is a hand-drawn SVG: a shield with a photo/mountain inside, in the accent colour. It is `public/favicon.svg` and is also used in the top bar.
  - `public/apple-touch-icon.png` (180×180) is rendered from the SVG by `npm run make-icons` (Playwright).
  - Two `theme-color` metas (light `#ffffff`, dark `#161b22`). In a manual mode, the toggle sets both to the chosen theme.
- **B2 Dark mode toggle:**
  - The top-bar button cycles Auto → Light → Dark.
  - Its icon changes (◐ ☀ ☾) and its `aria-label` names the current mode and the next one ("Colour theme: Dark. Switch to Auto.").
  - The choice is saved in `localStorage['metascrub.theme']` (with try/catch). In Auto, it follows system changes live.
- **B3 Sample photo:**
  - `web/public/sample.jpg` is a copy of `gps_full.jpg`.
  - The link-style button "No photo handy? Try a sample" sits under the drop zone. It fetches `${BASE_URL}sample.jpg` (same origin) and runs the normal `handleFiles` path as `sample.jpg`.
  - If the fetch fails it shows "The sample could not be loaded."
- **B4 Static sections** in `index.html`:
  - **How it works:** 3 steps plus a JPEG diagram (an `<ol>` of blocks; kept = grey, removed = red with a strike-through, visible legend, and visually hidden "(kept)/(removed)" text).
  - **Why it matters:** 4 cards (location, serial, thumbnail, trailer).
  - **Your privacy:** "No uploads · No cookies · No analytics · No account · Open source", plus on-device processing, the opt-in map, the CSP and a GitHub link.
  - **FAQ:** 6 `<details>`.
  - **Footer:** GitHub, MIT licence, "Made by Abdellah Mohamed", LinkedIn, and `v0.9.0` from `package.json` via Vite `define` (`__APP_VERSION__`).
- **B5 Layout and details:**
  - The top bar is sticky and slim, with section links that hide on phones.
  - After the first file of an empty list, the page scrolls smoothly to the first card (instantly with reduced motion). `scroll-margin-top` clears the bar.
  - An empty-state 3-step strip shows under the drop zone until a card exists.
  - Card fade-in and badge pop run only under `prefers-reduced-motion: no-preference`.
  - `print.css` hides the controls, sections and footer, opens finding details, avoids card breaks and prints link URLs.

**Part C, accessibility**
- The summary live region (`role="status"`, `aria-live="polite"`) is now a separate, visually hidden element. It is in the page, empty, from load, **outside** the hidden bar, so the first "2 photos" is announced (Step 05 TODO).
- Focus moving into the fields table (Step 07) is confirmed by `tests/focus.test.js`, which still passes.
- A "Skip to the tool" link targets `#tool` (`tabindex="-1"`).
- Decorative emoji:
  - New `setIconText()` / `iconEl()` in `ui/dom.js` wrap each icon of our own UI strings in `aria-hidden` spans, keeping `textContent` the same. `button()` uses it automatically.
  - Status texts, category headings, finding icons, the options summary and the static HTML emoji are hidden from screen readers.
  - The theme toggle is the only icon-only button, and it has an `aria-label`.
- There is one `h1`. Sections use `h2` with `h3` cards; result cards keep `h2` titles.
- Fixes found by axe:
  - Light `--accent` changed `#1f6feb` → `#0969da` (4.32 → ≥ 4.9:1), and the logo matches it.
  - `--level-none` changed `#6e7781` → `#57606a` (3.9 → ≥ 4.5:1).
  - The clean button's `aria-label` now starts with its visible word (`Clean / Cleaning / Cleaned <name>`), WCAG 2.5.3.
- axe-core: **0 serious/critical** issues on the empty page, with results, after cleaning, and in dark mode (empty + cleaned).

**Part D, security hardening**
- **CSP:** `web/csp.config.js` holds the CSP and `cspPlugin()` (`apply: 'build'`, `transformIndexHtml`, order `post`). It puts the `<meta http-equiv="Content-Security-Policy">` tag right after `<meta charset>`, before every script. The policy is exactly the one in the step file. **Nothing was loosened**: see §7.
- **ESLint** (`src/**` only):
  - `no-restricted-properties` bans `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `createContextualFragment` and `document.write/writeln`.
  - `no-restricted-globals` bans `DOMParser`.
  - `no-eval`, `no-implied-eval` and `no-new-func` are on.
  - There are **no exceptions**. `write` is limited to `document.write`, because `inflate.js` uses a stream `writer.write`. A throwaway probe file confirmed each rule fires.
- **External links:** all have `target="_blank" rel="noopener noreferrer"` plus a visually hidden "(opens in a new tab)". No `no-referrer` meta was added.
- **Audits:**
  - `npm audit --omit=dev` → `found 0 vulnerabilities` (all deps too: 0). CI step: `npm audit --omit=dev --audit-level=high`.
  - `pip-audit` (added to the CLI `dev` extra) → `No known vulnerabilities found` (the editable CLI itself is skipped). CI step: `pip-audit --skip-editable`.
- **Dependabot:** `.github/dependabot.yml` covers npm `/web` (dev deps grouped), pip `/cli` and github-actions `/`, weekly.

**Part E, Playwright e2e**
- **Setup:** `@playwright/test` 1.65.2 and `@axe-core/playwright` 4.14.1, Chromium only.
  - `web/playwright.config.js`: the `webServer` runs `npm run build && npm run preview -- --port 4174 --strictPort`; `baseURL` is `http://localhost:4174/metascrub/`; viewport 1280×800; `reducedMotion: 'reduce'`.
  - Scripts: `e2e`, `e2e:ui`.
- **The `guard` fixture** (`e2e/fixtures.js`, automatic in every test) fails the test on:
  - any `securitypolicyviolation`, reported through an init script and `exposeBinding`
  - any console error or page error
  - any request to a host other than the preview server
- **Tile handling:** `tile.openstreetmap.org/**` is always routed to a local 1×1 PNG, so nothing reaches OSM. It is only *allowed* in the map test.
- **No-upload helper:** `guard.expectNoUploads()` asserts that every request is a same-origin GET with no body.
- **Tests** (`e2e/app.spec.js`), all passing:
  1. Empty page: the `h1`, the CSP meta, the live region present and the footer version, plus axe.
  2. `gps_full.jpg` → CRITICAL → axe → Clean → "Verified clean" → axe → download (`gps_full_clean.jpg`) → re-upload the downloaded bytes → "No hidden personal data", 0 findings, no uploads.
  3. The sample button → `sample.jpg` is CRITICAL, the empty state is hidden, no uploads.
  4. Batch of 5 (with **two files named `gps_full.jpg`**) → Clean all → ZIP → opened with JSZip: 5 unique names incl. `gps_full_clean.jpg`, no uploads.
  5. Map: the notice mentions OpenStreetMap and nothing is requested before "Load map"; then the Leaflet container is visible, and every foreign request is a GET to `https://tile.openstreetmap.org/z/x/y.png` (answered locally).
  6. Dark toggle: Auto → Light → Dark, `data-theme="dark"`, the label updates, the choice survives a reload, and axe passes in dark (empty page and cleaned card).
  7. `truncated.jpg` → "Lossless (file was damaged)" → "Verified clean".
  8. No-upload proof: 2 photos + sample → Clean all → ZIP → single download. Every request is a body-less same-origin GET, and the only paths are the page's own files (`/metascrub/`, `assets/*`, `favicon.svg`, `theme-init.js`, `sample.jpg`).
- **Guard check:** a throwaway probe spec (deleted afterwards) confirmed that an outside `fetch` POST and an inline script both make the guard fail the test. The CSP blocked both.
- **CI:** a new `e2e` job (`needs: web`) runs `npm ci`, `npx playwright install --with-deps chromium` and `npm run e2e`. On failure it uploads `web/playwright-report/` with `actions/upload-artifact@v7` (latest release v7.0.2).

**Part F, Lighthouse, metadata and screenshots**
- **Meta tags:** a longer meta description; `og:type/url/title/description/image(+width/height/alt)`; `twitter:card`; `canonical` → `https://abdallh633.github.io/metascrub/`. `public/og-image.png` is 1200×630.
- **robots.txt:** `public/robots.txt` allows everything.
- **Lighthouse** 12.8.2 on the production preview: see §5.
- **Screenshots:** `docs/screenshots/*.png` at real size, made with `npm run screenshots` (`web/screenshots.config.js` + `web/screenshots/screenshots.spec.js`).

## 3. Files created or changed
| File | What it does |
|------|--------------|
| `web/src/core/inflate.js` (new) | Capped zlib inflate with DecompressionStream (A1) |
| `web/src/core/reader.js` | Async `pngTextField`, inflates zTXt/compressed iTXt, placeholder fallback |
| `web/src/core/format.js`, `cli/metascrub_cli/format.py` | Readable XMP events, `parseType` dropped (A2) |
| `cli/metascrub_cli/reader.py` | `_inflate` rejects damaged, cut-off or junk-trailing streams (same as the web) |
| `fixtures/generate_fixtures.py`, `fixtures/images/ztxt.png`, `fixtures/expected.json`, `fixtures/README.md` | New `ztxt.png` fixture (the other 20 are byte-identical) |
| `fixtures/expected_risk.json`, `fixtures/stripped/ztxt.png` | Regenerated by `npm run export-risk` / `export-stripped` |
| `shared/RULES.md` | "Structured values" section |
| `cli/README.md` | `types_or` pre-commit example |
| `cli/pyproject.toml` | `pip-audit` in the `dev` extra |
| `web/index.html` | Static shell: CSP target, OG/meta, theme-color, skip link, top bar with theme toggle, `#tool` hero, How/Why/Privacy/FAQ sections, footer |
| `web/public/theme-init.js` (new) | Sets `data-theme` / `data-theme-mode` before the first paint |
| `web/public/favicon.svg` | New shield logo |
| `web/public/apple-touch-icon.png`, `og-image.png`, `robots.txt`, `sample.jpg` (new) | Icons, OG image, robots, sample photo |
| `web/src/main.js` | Mounts into `#app` in the static hero; theme init; version; sample button; empty state; live region; scroll to the first result |
| `web/src/ui/theme.js` (new) | Theme toggle (`initThemeToggle`, `nextMode`, `resolveTheme`, `themeLabel`) |
| `web/src/ui/sample.js` (new) | `createSampleButton`, `createEmptyState` |
| `web/src/ui/dom.js` | `setIconText`, `iconEl`; `button()` hides icons |
| `web/src/ui/summaryBar.js` | Separate always-present `live` region |
| `web/src/ui/cleanPanel.js`, `fileCard.js`, `findingsList.js`, `map.js`, `metadataTable.js`, `options.js` | Icons `aria-hidden`; clean button label matches its visible text |
| `web/src/styles/variables.css` | Dark tokens on `:root[data-theme='dark']`; contrast fixes |
| `web/src/styles/layout.css` | Sticky top bar, nav, icon button, skip link, scroll margins, reserved `#app:empty` height |
| `web/src/styles/sections.css`, `print.css` (new) | Content sections, empty state, sample link, animations; print layout |
| `web/csp.config.js` (new) | CSP directives and the build-only Vite plugin |
| `web/vite.config.js` | `cspPlugin()`, `define: { __APP_VERSION__ }` |
| `web/eslint.config.js` | HTML-sink ban in `src/`, the `__APP_VERSION__` global, Node globals for the config/e2e files, Playwright output ignored |
| `web/package.json`, `package-lock.json` | Version 0.9.0; scripts `e2e`, `e2e:ui`, `screenshots`, `make-icons`; Playwright and axe dev deps |
| `web/playwright.config.js`, `web/e2e/fixtures.js`, `web/e2e/app.spec.js` (new) | E2E setup, guard, 8 tests |
| `web/screenshots.config.js`, `web/screenshots/screenshots.spec.js` (new) | README screenshot generator |
| `web/scripts/make-icons.mjs` (new) | Renders the apple-touch-icon |
| `web/tests/theme.test.js` (new) | Theme, `theme-init.js`, icon text, sample button, empty state (12 tests) |
| `web/tests/inflate.test.js` (new), `format.test.js`, `fileList.test.js`; `cli/tests/test_reader.py` | Part A tests; live region test |
| `web/.prettierignore`, `.gitignore` | Ignore `playwright-report/`, `test-results/` |
| `.github/workflows/ci.yml` | `npm audit` step, `pip-audit` step, new `e2e` job |
| `.github/dependabot.yml` (new) | Weekly npm / pip / actions updates |
| `docs/screenshots/*.png` (9 new) | README screenshots |
| `docs/PROGRESS.md`, this report | Docs |

## 4. Acceptance criteria
- [x] **Part 0 answered in the report.** See §2: the three files don't exist yet.
- [x] **All web, CLI and e2e tests pass locally; lint, format and build are clean; the parity and fixture diff checks pass.** Web 656/656, CLI 392/392, e2e 8/8. ESLint, Prettier, ruff check/format and `sync_rules.py --check` are clean, and the build is OK. Re-running `export-stripped/risk/tag-names` creates no new changes, and `test_parity` passes for all 21 fixtures.
- [x] **The production build has the CSP; e2e proves 0 violations, 0 external requests (except the intercepted tiles) and no request bodies.** E2E test 1 checks the meta tag. The guard enforces this in all 8 tests, and tests 2, 3, 4 and 8 call `expectNoUploads()`.
- [x] **axe: 0 serious/critical violations in light and dark.** E2E tests 1, 2 and 6.
- [x] **Lighthouse scores recorded and meeting the targets.** 100/100/100/100 on desktop and mobile (§5).
- [x] **`npm audit --omit=dev` clean.** 0 vulnerabilities.
- [x] **Sample button, dark mode toggle, content sections and footer working.** Checked in the production preview (browser pane) and by e2e tests 3 and 6 and the unit tests.
- [x] **All screenshots saved at full size.** 1280×800 (mobile 390×844, og-image 1200×630). `network-empty.png` is a substitute (see §6).
- [x] **`docs/PROGRESS.md` updated, `docs/reports/STEP_09_REPORT.md` written.**

## 5. Test results
- Web tests: **656 passed / 0 failed** (33 files; `npm test`)
- E2E: **8 passed / 0 failed** (`npm run e2e`, ~8 s). Flakiness check: `--repeat-each=4` gave 32/32.
- CLI tests: **392 passed / 0 failed** (`pytest cli`)
- Lint: clean (ESLint, Prettier, ruff check + format)
- Build: OK (CSP meta present in `dist/index.html`)
- Audits:
  ```
  $ npm audit --omit=dev
  found 0 vulnerabilities
  $ pip-audit --skip-editable
  No known vulnerabilities found
  metascrub-cli  distribution marked as editable (skipped)
  ```
- Lighthouse 12.8.2 (`vite preview` of the production build, Chromium 1255 via Playwright, `--port` mode):

  | | Performance | Accessibility | Best Practices | SEO |
  |---|---|---|---|---|
  | Desktop (`--preset=desktop`) | 100 | 100 | 100 | 100 |
  | Mobile (default, throttled) | 100 | 100 | 100 | 100 |

  The first mobile run scored **Performance 86** because of CLS 0.279. The static sections painted first, and then the JS-built drop zone pushed them down. Fixed by reserving the drop zone's height on `#app:empty` (281 px, 340 px on phones). After the fix CLS is 0 and LCP is 1.1 s on mobile and 0.3 s on desktop.

```
 Test Files  33 passed (33)
      Tests  656 passed (656)
  8 passed (8.1s)
392 passed in 6.20s
```

## 6. Deviations from the plan
- **`network-empty.png` is not a DevTools screenshot.** Playwright can't photograph the DevTools UI. Instead the screenshot script records every request during "drop gps_full.jpg → clean → download" and renders that log as a table: 0 requests during reading, cleaning and downloading, 0 to other websites, 0 bytes sent. The 6 page-load GETs are listed. If you want the real DevTools look for the README, take it by hand (Network tab, clean a photo) and overwrite the file.
- **The map screenshot uses real OSM tiles.** `map.png` is the only place real tiles were loaded: once, locally, by `npm run screenshots`, after the opt-in click. In e2e (and CI) the tiles are always answered locally.
- **The e2e port is 4174, not Vite's default 4173**, so a dev's own `vite preview` doesn't collide. (Vite 8 also refuses a second preview of the same project; stop other previews before `npm run e2e`.)
- **E2E runs with `reducedMotion: 'reduce'`.** With the fade-in on, axe measured contrast halfway through the animation and reported false failures.
- **The version was bumped `0.0.0` → `0.9.0`**, so the footer doesn't show `v0.0.0`. Step 10 may set 1.0.0 at release.
- **Two colours changed** for contrast (light accent and the grey "none" level, see §2 C). The logo uses the new accent too.
- **FAQ wording on formats:** HEIC, AVIF, GIF and TIFF can be cleaned only by redrawing, and only if the browser can open them. That is what the code does (the drop zone still says "HEIC (read only)").

## 7. Important decisions and details for the next step
- **Theme approach:** the external `public/theme-init.js`, loaded in `<head>` without `defer` (option 1 of the step).
  - Why: it applies a saved Light/Dark choice before the first paint, so there is **no flash for anyone**, and it is a same-origin file, so `script-src 'self'` allows it.
  - The CSS-only option would flash for anyone who picked a non-Auto mode, and putting the tokens in both a media query and an attribute selector would duplicate them.
  - Contract: `localStorage['metascrub.theme']` ∈ `auto|light|dark`. `<html data-theme="light|dark" data-theme-mode="…">`. Dark tokens live only on `:root[data-theme='dark']`.
  - Without JavaScript the page is light, but the tool needs JS anyway.
- **CSP:** `web/csp.config.js` exports `CSP_DIRECTIVES`, `CSP` and `cspPlugin()`. It is build-only, because the dev server needs inline scripts for HMR.
  - **No directive was loosened.** 0 violations through load → sample → clean → map (Leaflet + tiles) → fields table → ZIP, checked both in the browser pane and by the e2e guard. Leaflet sets styles through the CSSOM (`el.style.x = …`), which `style-src 'self'` doesn't block.
  - **Meta-CSP limits** (for `SECURITY.md` in Step 10):
    - `frame-ancestors`, `report-uri`/`report-to` and `sandbox` are ignored in a `<meta>` CSP.
    - GitHub Pages can't send custom headers, so there is no clickjacking protection.
    - That's acceptable: there is no account, session or state-changing action to hijack.
    - The policy covers only what comes after the meta tag, so the plugin puts it right after `<meta charset>`.
  - **Trusted Types was tried and left out.** With `require-trusted-types-for 'script'`, Chrome blocked:
    1. `new Worker(url)`: "This document requires 'TrustedScriptURL' assignment". The app silently fell back to the main thread.
    2. Leaflet's `Element.innerHTML` (`<svg/>`, the attribution flag) in `leaflet-src.js`.
    
    Keeping it would need a TT policy for the worker URL and would break Leaflet. The step allows leaving it out.
- **Page shell:** `index.html` holds static markup. `main.js` only fills `#app` (inside `section#tool.hero`) with the drop zone, sample row, empty state, options, live region, summary bar and list. The version goes into `#app-version`.
- **Accessible icons:** use `button(doc, '🧹 Text')`, `iconEl()` or `setIconText()` for fixed UI strings that contain emoji or symbols. Never use them for metadata values (`el()` keeps file text untouched).
- **E2E helpers** (`e2e/fixtures.js`): `test`, `expect`, `fixture(name)`, `fixtureBytes(name)`, `addFiles(page, files)`, `expectAccessible(page)`, and the auto `guard` (`requests`, `allowOsmTiles()`, `expectNoUploads()`).
- **Scripts:**
  - `npm run screenshots` regenerates `docs/screenshots/*` and `public/og-image.png`.
  - `npm run make-icons` regenerates the apple-touch-icon.
- **Lighthouse locally:** `npx lighthouse` couldn't spawn Chrome here (`spawn UNKNOWN`). It worked by launching Playwright's Chromium with `--remote-debugging-port` and passing `--port` to Lighthouse.

## 8. Known issues / TODO
- `SECURITY.md`, `docs/ARCHITECTURE.md`, `deploy.yml` and the README screenshots section are still to do (Step 10).
- `robots.txt` is at `/metascrub/robots.txt`. On a GitHub Pages *project* site, crawlers only read `https://abdallh633.github.io/robots.txt`, so the file has no effect there (it is harmless). Lighthouse SEO is still 100.
- `og:url`, `canonical` and the absolute `og:image` assume the site will be at `https://abdallh633.github.io/metascrub/` (Step 10 deploy).
- The `#app:empty` reserved heights (281 / 340 px) are measured values. If the drop zone's size changes a lot, update them, or Lighthouse CLS will go up again.
- `.claude/launch.json` (the browser-pane preview config used during this step) is untracked. It's local tooling; leave it out of the commit.
- With the sample link and the empty state, the page has two "how it works" summaries (the strip and the section). That's intentional: the strip disappears once a photo is loaded.

## 9. Current project tree
```
metascrub/
├── .github/
│   ├── dependabot.yml
│   └── workflows/ci.yml
├── CLAUDE.md, README.md, LICENSE, ruff.toml, .editorconfig, .gitattributes, .gitignore
├── cli/
│   ├── README.md, pyproject.toml
│   ├── metascrub_cli/ (crc32, filename, filetype, format, main, reader, report, risk,
│   │                   rules, scan, tiffguard, units, verify, walk, data/, strip/)
│   ├── scripts/sync_rules.py
│   └── tests/ (11 test files + conftest.py)
├── docs/
│   ├── FORMAT_NOTES.md, PROGRESS.md, PROJECT_PLAN.md
│   ├── reports/ (REPORT_TEMPLATE.md, STEP_01…09_REPORT.md)
│   ├── screenshots/ (13 PNGs: 9 from this step, 2 each from Steps 05 and 07)
│   └── steps/ (STEP_01…09)
├── fixtures/
│   ├── README.md, expected.json, expected_risk.json, generate_fixtures.py
│   ├── images/ (21 files)
│   └── stripped/ (18 files)
├── shared/ (RULES.md, rules.json, rules.schema.json)
└── web/
    ├── index.html, package.json, vite.config.js, csp.config.js, eslint.config.js
    ├── playwright.config.js, screenshots.config.js, .prettierrc.json, .prettierignore
    ├── e2e/ (app.spec.js, fixtures.js)
    ├── screenshots/screenshots.spec.js
    ├── public/ (favicon.svg, apple-touch-icon.png, og-image.png, robots.txt,
    │            sample.jpg, theme-init.js)
    ├── scripts/ (export-risk, export-stripped, export-tag-names, make-icons)
    ├── src/
    │   ├── main.js
    │   ├── core/ (batch, crc32, engine, fieldKeys, filename, filetype, format, inflate,
    │   │          reader, risk, scan, tiff, verify, walk, worker, zip, strip/)
    │   ├── styles/ (variables, base, components, sections, layout, print)
    │   └── ui/ (batchBar, cleanPanel, dom, download, dropzone, fieldNames, fileCard,
    │            fileList, findingsList, map, metadataTable, options, riskBadge,
    │            sample, summaryBar, theme, thumbnailPreview, workerClient)
    └── tests/ (33 test files + helpers)
```

## 10. Versions
- Node v26.14.0, npm 11.21.3
- vite 8.4.1, vitest 5.1.2, exifr 7.1.3, leaflet 1.9.4, jszip 3.10.2
- @playwright/test 1.65.2 (Chromium build 1255), @axe-core/playwright 4.14.1, eslint 10.16.0, prettier 3.10.2
- Lighthouse 12.8.2 (via `npx`, not a dependency)
- Python 3.12.10, Pillow 13.0.0, typer 0.29.3, rich 15.0.0, defusedxml 0.7.1, pip-audit 2.10.1

## 11. Suggested commit message
`feat: polish, dark mode, sample photo, strict csp, accessibility and e2e tests`
