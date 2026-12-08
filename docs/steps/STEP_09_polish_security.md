# Step 09 — Polish, Accessibility & Security Hardening

## Goal
Make MetaScrub look like a finished product and prove its privacy promise:

- design polish (dark mode, logo, sample photo, content sections)
- accessibility fixes
- a strict Content Security Policy
- end-to-end browser tests in CI (Playwright) that check for "no external requests" and "no CSP violations"
- two web/CLI consistency fixes

Deployment and the README come in Step 10.

## Part 0 — Check the repo first
The Step 08 report's tree lists `SECURITY.md`, `docs/ARCHITECTURE.md` and `.github/workflows/deploy.yml`, but no step has created them. Run `git ls-files` and check:

- If they don't exist: fine. They're Step 10. Say so in the report.
- If they do exist: show what's in them in the report (who created them and when, via `git log --oneline -- <file>`), and don't change them in this step.

## Part A — Consistency fixes (web + CLI, keep parity)
### A1. Compressed PNG text on the web
- The CLI decompresses `zTXt` and compressed `iTXt` (100 KB cap). The website shows "compressed text chunk". Make the web do the same as the CLI:
  - use `DecompressionStream('deflate')` (works in browsers, workers and Node 18+)
  - read the stream chunk by chunk, and stop and cancel once the output passes 100 KB (zip-bomb guard: never buffer the whole output)
  - on failure, fall back to the current placeholder
- `readMetadata` is already async, so this fits
- New fixture `ztxt.png`: add it to `fixtures/generate_fixtures.py` with a zTXt `Comment=compressed secret` and a compressed iTXt `Author=Test User`. Regenerate, and add it to `expected.json` (generated). Commit the new image and expected file only (check that the other fixtures are byte-identical after regenerating; if Pillow changes them, stop and report).
- A web test with a zTXt that decompresses to 50 MB → capped, fast, no crash

### A2. Readable XMP history evidence (web + CLI)
- Today: `parseType: Resource; action: saved; when: 2024-05-01 14:40:00; software…`
- Wanted: short and human, e.g. `saved with FakeEditor 2.0 (2024-05-01)` for `History`, and plain values for `CreatorTool`
- Do it in the evidence/display formatting for XMP structure values (both `web/src/core` and `cli/metascrub_cli`):
  - for an object with `action`/`softwareAgent`/`when` → `"<action> with <softwareAgent> (<date part of when>)"`, with missing parts left out
  - other objects → `key: value` pairs without `parseType`
- Document the rule in `shared/RULES.md`
- Regenerate `fixtures/expected_risk.json` (`npm run export-risk`) and check that `test_parity.py` still passes, with no hand edits

### A3. CLI README pre-commit example
- Narrow the file types to `types_or: [jpeg, png, webp]`, so SVG/ICO files don't make the hook fail

## Part B — Design polish
### B1. Logo + favicon
- A simple own SVG logo: a shield with a small photo/mountain shape inside, using the accent colour, drawn by hand in SVG. Use it in the top bar and as `favicon.svg`.
- Add an `apple-touch-icon` PNG (180×180), generated from the SVG once with a small script and committed
- `<meta name="theme-color">` for light and dark

### B2. Dark mode toggle
- A button in the top bar that cycles through Auto → Light → Dark (icon + `aria-label` that says the current mode)
- Saved in `localStorage` (try/catch). Auto follows `prefers-color-scheme`.
- Set the theme before the first paint, without inline JavaScript (the CSP blocks inline scripts):
  - use a tiny external `theme-init.js` loaded in `<head>` (not deferred), or
  - use only CSS for Auto with a `data-theme` attribute set by the main script, and accept a possible flash only for users who chose a non-Auto mode
- Pick one and explain the choice in the report
- Check every component in both themes: badges, map controls and attribution, tables, the clean panel, the batch bar. Contrast ≥ 4.5:1 for text in both.

### B3. "Try a sample photo"
- Copy `fixtures/images/gps_full.jpg` to `web/public/sample.jpg` (fake data only)
- A secondary button under the drop zone: "No photo handy? Try a sample" → fetches `sample.jpg` (same origin) → goes through the normal analyse path as `sample.jpg`
- This is very important for recruiters who visit the site without a photo ready

### B4. Content sections (below the tool, all static HTML in `index.html` or small UI modules)
1. How it works: 3 steps (Drop → See the risk → Clean & download) + a small diagram of a JPEG file (segments as coloured blocks: kept = grey, removed = red), built with HTML/CSS or inline SVG
2. Why it matters: 4 short cards: location, device serial ("links photos to one camera"), hidden thumbnail ("can show what you cropped out"), hidden trailer data. General explanations only (no real people or news stories).
3. Your privacy: "No uploads · No cookies · No analytics · No account · Open source". Explain that cleaning happens on your device, that the map is optional and loads from OpenStreetMap only after you agree, and that the browser's security policy blocks the page from sending data anywhere. Link to the GitHub repo.
4. FAQ (`<details>`):
   - Does cleaning reduce quality?
   - Which formats are supported?
   - Why keep rotation and the colour profile?
   - What can't MetaScrub remove? (things visible in the picture: faces, street signs, screens, reflections)
   - Does it work offline? (after the page has loaded, yes)
   - Is there a command-line version?
5. Footer: GitHub link, MIT licence, "Made by Abdellah Mohamed", LinkedIn link (`https://linkedin.com/in/abdellah-mohamed-42a297353`), and the version from `package.json` (injected at build with Vite `define`)

### B5. Layout and details
- A sticky slim top bar; a smooth scroll to the results after the first file is dropped
- Empty state: before any file, the area under the drop zone shows the 3-step strip
- Subtle animations (card fade-in, badge pop) under `prefers-reduced-motion: no-preference` only
- Print stylesheet: hide the drop zone/buttons and print the cards cleanly (useful for reports)

## Part C — Accessibility
- Fix the Step 05 TODOs:
  - the summary bar's `aria-live` region must exist (empty) from page load, so the first "2 photos" update is announced
  - tab order after opening the fields table: focus is already moved into the panel (Step 07). Confirm it.
- A skip link "Skip to the tool"
- Every icon-only button has an `aria-label`; decorative emoji get `aria-hidden="true"`
- Headings are in a logical order (one `h1`)
- Run axe-core in the Playwright tests (Part E) on: the empty page, the page with results, the cleaned state, and dark mode. 0 serious/critical violations.

## Part D — Security hardening
### D1. Content Security Policy (production build only)
A small Vite plugin (`apply: 'build'`, `transformIndexHtml`) injects:

```
default-src 'none';
script-src 'self';
style-src 'self';
img-src 'self' blob: data: https://tile.openstreetmap.org;
connect-src 'self';
worker-src 'self';
font-src 'self';
manifest-src 'self';
base-uri 'none';
form-action 'none';
object-src 'none';
upgrade-insecure-requests
```

- Start with `style-src 'self'` (strict). Only if the browser reports real violations (e.g. Leaflet), add the narrowest fix (e.g. `style-src-attr 'unsafe-inline'`), and write in the report exactly which violation needed it
- `connect-src 'self'` allows the sample-photo fetch and Vite's own module preload. No external host. Even exifr's unused URL fetch is blocked by the browser.
- Meta-tag CSP limits (write these in `SECURITY.md` in Step 10, and in the report now): `frame-ancestors`, `report-uri` and `sandbox` don't work in a `<meta>` CSP, and GitHub Pages can't set custom headers. So clickjacking protection isn't possible on Pages. That's acceptable because the page has no account or actions to hijack.
- Don't add a `no-referrer` meta (OSM tiles need the origin)
- Optional, if it works cleanly: `require-trusted-types-for 'script'`. Only keep it if Leaflet and the app run with zero violations. Otherwise leave it out and note why.

### D2. Other hardening
- Make sure no `innerHTML`/`outerHTML`/`insertAdjacentHTML`/`document.write` is used with file data anywhere in `web/src` (an ESLint `no-restricted-properties`/`no-restricted-syntax` rule for `innerHTML` etc. in `src/`, with a documented exception only if truly needed)
- All external links: `rel="noopener noreferrer"` and `target="_blank"` only where needed
- `npm audit --omit=dev` → no high/critical issues (record the output). Same check with `pip-audit` for the CLI deps if it's quick to add (dev dependency).
- Add `.github/dependabot.yml` for npm (web), pip (cli) and GitHub Actions, weekly

## Part E — End-to-end tests with Playwright (CI)
- Add `@playwright/test` (dev) in `web/`, Chromium only, with tests in `web/e2e/`. Config: `webServer` runs `npm run build && npm run preview` on a fixed port with base `/metascrub/`.
- Tests (all with a listener that fails the test on any `securitypolicyviolation` event, any console error, or any request to a host other than the preview server, except `tile.openstreetmap.org` in the map test only, where tile requests are intercepted and answered with a local blank PNG, so CI doesn't hit OSM):
  1. Empty page loads, and axe has no serious violations
  2. Upload `gps_full.jpg` (via `setInputFiles`) → CRITICAL badge → Clean → "Verified clean" → Download (`page.waitForEvent('download')`) → re-upload the downloaded file → no findings
  3. The sample button works
  4. Batch: 5 fixtures → Clean all → ZIP download → open the ZIP with JSZip in the test → unique names
  5. Map: Show on map → notice → Load map → the map container is visible; requests only to OSM (intercepted)
  6. Dark mode toggle → `data-theme` changes, axe passes in dark mode
  7. `truncated.jpg` → "Lossless (file was damaged)" → verified
  8. No-upload proof: during tests 2–4, record every request. Assert that none has a request body, and none goes to another origin.
- CI: a new job `e2e` (needs `web`) that installs Chromium (`npx playwright install --with-deps chromium`), runs the tests, and uploads the Playwright report as an artifact on failure
- Add npm scripts `e2e` and `e2e:ui`

## Part F — Lighthouse + screenshots
- Run Lighthouse (Chrome DevTools or `npx lighthouse`) on the production preview, desktop + mobile. Targets: Performance ≥ 90, Accessibility ≥ 95, Best Practices ≥ 95, SEO ≥ 90.
  - add a `<meta name="description">`, Open Graph tags (`og:title`, `og:description`, `og:image` = a 1200×630 PNG preview image made from a screenshot)
  - `robots.txt` that allows everything
  - Record the scores in the report
- Save the README screenshots to `docs/screenshots/`:
  - `hero-light.png`, `hero-dark.png`
  - `result-critical.png` (gps_full with findings open)
  - `hidden-thumbnail.png` ("UNCROPPED" visible)
  - `cleaned-verified.png`
  - `map.png`
  - `mobile.png`
  - `network-empty.png` (the DevTools Network tab with no external requests during a clean)
  - `og-image.png` (1200×630)
- These are captured at real sizes (use Playwright's `page.screenshot` at a 1280×800 viewport, so they're not scaled down)

## Acceptance criteria
- [ ] Part 0 answered in the report
- [ ] All web, CLI and e2e tests pass locally; lint/format/build clean; parity and fixture diff checks pass
- [ ] The production build has the CSP; e2e proves 0 violations, 0 external requests (except the intercepted tiles) and no request bodies
- [ ] axe: 0 serious/critical violations in light and dark
- [ ] Lighthouse scores recorded and meeting the targets (or a clear reason if one doesn't)
- [ ] `npm audit --omit=dev` clean (or explained)
- [ ] Sample button, dark mode toggle, content sections and footer working
- [ ] All screenshots saved at full size
- [ ] `docs/PROGRESS.md` updated, `docs/reports/STEP_09_REPORT.md` written

## Commit
`feat: polish, dark mode, sample photo, strict csp, accessibility and e2e tests`
