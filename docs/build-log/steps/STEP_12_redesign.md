# Step 12 — Professional Redesign + Guide Pages

## Goal
Today the site works perfectly but looks AI-generated: emoji everywhere, generic cards, a centred hero, stock phrases, decoration without purpose. Redesign it so it looks like an experienced product designer and front-end engineer built it, in the style of serious developer and privacy tools (think: Squoosh, Linear, Vercel's tools, Proton, 1Password's pages): calm, precise, confident, with typography and layout doing the work.

Also add a few guide pages that answer real search questions, so people find Exifade through Google.

No behaviour change in the engine. All tests, privacy guarantees, the CSP and accessibility must still hold.

## Updates after Step 11 (read the Step 11 report first)
- The project is now **Exifade**: site `https://exifade.pages.dev/`, repo `abdallh633/exifade`, CLI `exifade`. Old "MetaScrub" text only stays in history and fixture pixels.
- The new name deserves a real identity. Part 0's design spec includes a wordmark + logo for "Exifade": simple, geometric, own SVG, works at 16px (favicon) and in mono. An idea to explore: something "fading" away from an image frame, fitting the name. Update the favicon, the apple-touch-icon (`npm run make-icons`) and the OG image.
- All URLs come from `web/site.config.js`. Add the guide paths to `PAGES` (e.g. `'guides/'`, `'guides/what-is-exif-data/'`), so the sitemap picks them up.
- Per-page head tags: `seoPlugin()` currently injects the home page's canonical/OG/JSON-LD into every HTML entry. Make `headTags()` per page (path from `transformIndexHtml`'s `ctx.path`/`ctx.filename`): home → `WebApplication`; guides → `Article` + `BreadcrumbList`; unique title/description per page (from a small per-page config). Add tests in `siteFiles.test.js` that every built page has its own canonical, title and description, and that no page has two canonicals.
- Add a real `404.html` (designed, with links to the tool and the guides). Pages currently returns the home page with 200 for unknown paths (soft 404). Add an e2e/live check that an unknown path returns 404.
- Fonts are built into `/assets/`, so they get the immutable cache automatically. Don't set the same header in both `/*` and `/assets/*` (Cloudflare merges values).
- The live smoke compares the security headers exactly. If the CSP must change (it shouldn't: fonts are `'self'`), change `CSP_DIRECTIVES` only, and expect the smoke test to need the new deploy.
- Lighthouse: local Lighthouse didn't start in Step 11. Try again. If it still fails, measure the live site with PageSpeed Insights after the deploy, or give me exact instructions to do it, and record the scores in the report.

## Part 0 — Look first, then write a design spec (before any code)
1. Take full-page screenshots of the current site (light + dark, empty + results + cleaned + mobile) with the existing screenshot script. Save them to `docs/design/before/`.
2. Write a short critique of the current design in `docs/design/DESIGN.md`: what makes it look AI-generated (be specific: which elements, which copy, which spacing)
3. Write the design spec in the same file, before coding:
   - Principles (3–5), e.g. "the tool is the hero", "data looks like data", "one accent colour, used only for meaning", "no decoration without a job"
   - Type:
     - one self-hosted sans for the UI (e.g. Inter via `@fontsource-variable/inter`, OFL) and one monospace for metadata values and byte sizes (e.g. JetBrains Mono via `@fontsource/jetbrains-mono`, OFL)
     - only the needed weights/subsets, `font-display: swap`, preload the main woff2
     - a type scale (e.g. 12/14/16/20/28/40) with line heights and letter-spacing for large sizes
   - Colour:
     - a neutral grey scale (≈ 10 steps) + one accent
     - muted, desaturated severity colours (critical, high, medium, low, clean) designed together as a set, for light and dark, each with text-on-background contrast ≥ 4.5:1
     - colour only carries meaning
   - Space and shape: a 4px spacing scale; one radius scale (e.g. 6/10); prefer 1px borders over shadows; one subtle elevation for overlays only
   - Icons: replace every UI emoji with one consistent line-icon set: Lucide (ISC licence). Import only the icons used (tree-shaken, inline SVG, `aria-hidden`, `currentColor`, 16/20px). No emoji anywhere in the UI or static copy. (Emoji inside file metadata values are data and stay as they are.)
   - Voice: short, concrete and calm. No exclamation marks, no "secretly", no hype. Examples:
     - "Processed on your device. Nothing is uploaded."
     - "This photo includes its exact location."
4. Show the spec to me in the chat as a short summary and continue (no need to wait). I'll comment in my next message if I disagree.

## Part A — Layout and components

### A1. Page structure
- Top bar: wordmark (the shield logo, refined to match the new style) + nav (How it works, Guides, FAQ, GitHub) + theme toggle. 56px high, a 1px bottom border, no shadow.
- Hero = the tool:
  - a left column: a concise headline (e.g. "See what your photos reveal. Remove it.") + a one-line subhead + the 3 trust facts as a small inline list with icons ("Runs locally" · "Lossless" · "Open source")
  - a right column: the drop zone, as the main focal point
  - on mobile they stack, with the drop zone first after the headline
  - no centred marketing hero
- Content width ~1120px with a 12-column grid. Text measure ≤ 68 characters.

### A2. The "file anatomy" bar (signature element)
- A horizontal bar showing what the file is made of, built from the existing walker data (`walk()` parts, via the worker): image data, metadata blocks (EXIF, XMP, IPTC, ICC, thumbnail, comments) and the trailer, with segment widths proportional to bytes (a minimum visible width for tiny blocks)
- Neutral for image data, the severity colours for risky blocks, a legend with byte sizes in monospace
- Hovering/focusing a segment shows its label and size (an accessible tooltip, keyboard focusable). Also provide a visually hidden table of the same data for screen readers.
- After cleaning, show before and after anatomy bars stacked. Removed parts fade out, so the user sees what was removed.
- This replaces generic decoration, and makes Exifade look like a real engineering tool
- Expose the needed part data in the analyse/clean results (small engine change; keep the worker protocol versioned and the tests updated)

### A3. Result card redesign
- Desktop: two columns.
  - Left: the image preview (with a "hidden thumbnail" inset when present), file name, type, size, anatomy bar
  - Right: the risk summary + the findings
- Risk summary: a level label + score, set in type (no big coloured blob). For example a small severity pill + "Critical · 100" + one sentence ("Location, camera serial number and your name are stored in this file.") generated from the top findings.
- Findings: a clean list with severity icon + title + evidence in monospace. Expanding shows the explanation and advice. Dividers instead of boxes.
- Fields table: a dev-tool style data table: monospace values, a muted key column, sticky group headers, zebra or row hover, a copy-value button on hover/focus, and a search field styled as part of the table header
- Clean result:
  - a compact "Verified clean" status line with a check icon
  - removed/kept as two short lists
  - the before/after anatomy bars
  - the size change in monospace
  - the primary "Download" button
- Map: match the theme (neutral controls, the new marker in the accent colour). Keep the consent notice as a calm inline panel.

### A4. Buttons, inputs and states
- One button system: primary (accent fill), secondary (border), ghost; sizes sm/md; a visible focus ring (2px accent + offset); a loading state with a spinner icon that keeps the width stable
- Drop zone states: idle, drag-over (accent border + a subtle tint), processing, error. No bouncing.
- Batch bar: a compact toolbar with the progress inline
- Empty, loading and error states all designed (no plain-text fallbacks)

### A5. Motion
- Only functional motion: 150–200ms ease-out for expand/collapse and hover, and the anatomy segments fading on clean
- Everything disabled under `prefers-reduced-motion`

### A6. Content sections (rewrite copy, same facts)
- How it works: 3 steps in a horizontal row with numbers (not emoji) + the anatomy bar used as the explanation of lossless cleaning (a static example of `gps_full.jpg` before/after)
- Why it matters: 4 short items in a 2×2 grid, icon + title + 2 lines. No cards with shadows.
- Privacy: a concise statement + a "Verify it yourself" list (open DevTools → Network; read the CSP header; the source code link)
- FAQ: a tidy accordion
- Footer: two rows, small text, the version in monospace

## Part B — Guide pages (search traffic)
- Make the build multi-page (Vite `build.rollupOptions.input`) with a shared layout (top bar + footer). Static HTML pages, no framework.
- Create 4 pages under `/guides/`, each original, accurate and useful (600–900 words, plain English, with headings, short paragraphs and one simple diagram or table where it helps):
  1. `/guides/remove-location-from-photos/`: how to stop phones adding location (iPhone camera settings, Android camera settings, the "send without location" options when sharing) + how to remove it from existing photos with Exifade. Keep phone menu paths general and note that menu names vary by version. No made-up exact paths.
  2. `/guides/what-is-exif-data/`: what EXIF/XMP/IPTC are, what they contain, why they exist, and the privacy risks
  3. `/guides/hidden-thumbnails-in-photos/`: the embedded-thumbnail and trailer-data risks, explained with the anatomy idea
  4. `/guides/check-photo-metadata-before-sharing/`: a short checklist for sellers, journalists, people sending photos to strangers; which platforms usually strip metadata and which often keep it, as general guidance only (behaviour changes, so recommend checking with Exifade)
- Each page has:
  - a unique `<title>` + meta description + canonical + OG tags + JSON-LD `Article` (author Abdellah Mohamed, dates)
  - breadcrumbs (also as JSON-LD `BreadcrumbList`)
  - a clear call to action to the tool
  - "Related guides" links
- A `/guides/` index page
- Add all pages to `sitemap.xml` (from the page list in `site.config.js`)
- A link in the top nav "Guides" + a footer list
- The same CSP and headers apply. No new external hosts.
- No invented facts or statistics. If unsure about a platform's current behaviour, say it varies and recommend checking.

## Part C — Quality bar
- Before/after: take the same screenshots after the redesign → `docs/design/after/`, and add a side-by-side comparison to `docs/design/DESIGN.md`
- Update the README screenshots (`npm run screenshots`) + `og-image.png` (redesigned: the wordmark + headline + an anatomy bar visual, 1200×630)
- Tests:
  - update the unit/e2e tests whose selectors or text changed. Keep every behavioural assertion (no deleting checks to make them pass).
  - add unit tests for the anatomy bar (proportions, minimum width, labels, the screen-reader table) and e2e for the guide pages (load, no CSP violations, the CTA reaches the tool, axe clean)
- axe: 0 serious/critical issues in light and dark on the home page (empty, results, cleaned) and every guide page
- Lighthouse (production build, mobile + desktop): all four categories ≥ 95. Watch the font weight count and CLS (re-measure the reserved heights from Step 09).
- No emoji left in UI or static copy: add a small test that scans `index.html`, the guide pages and `src/ui/**` string literals for emoji code points (allow-list nothing)
- Bundle: the main JS stays ≤ 70 KB gzip. The fonts total ≤ 120 KB.
- CSP: still 0 violations. Fonts are served from `'self'`.

## Acceptance criteria
- [ ] `docs/design/DESIGN.md` has the critique, spec and before/after
- [ ] No emoji in the UI. Lucide icons are used consistently. Self-hosted fonts.
- [ ] Anatomy bar on result cards, the clean result and "How it works"
- [ ] 4 guide pages + the index, in the sitemap, with structured data, linked from the nav
- [ ] All unit, CLI and e2e tests pass; axe and Lighthouse targets met; CSP 0 violations
- [ ] README screenshots and the OG image updated
- [ ] Version 1.2.0 (web + CLI + CHANGELOG: "Changed: complete visual redesign; Added: file anatomy view, guides")
- [ ] `docs/PROGRESS.md` updated, `docs/build-log/reports/STEP_12_REPORT.md` written, with a list of anything that needs my eyes (design choices I may want to change)

## Commit
`feat: professional redesign with file anatomy view and guide pages`
