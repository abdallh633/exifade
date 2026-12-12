# Changelog

All notable changes to this project are documented here. The project was called
MetaScrub until v1.1.0.
The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this
project uses [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.2.0] — 2026-12-09

### Changed
- **Complete visual redesign.** A design spec (`docs/design/DESIGN.md`) with a type scale,
  colour tokens checked for contrast in light and dark, and one icon set. The hero puts the
  headline beside the drop zone; result cards show the photo and its file anatomy beside the
  risk summary and the findings; the cleaning result leads with "Verified clean".
- No emoji in the interface: Lucide line icons throughout. Inter and JetBrains Mono,
  self-hosted (no font CDN). New logo and favicon (a photo frame whose edge fades away), new
  Apple touch icon and a new social preview image.
- The site has a real top bar and footer on every page, and unknown paths get a 404 page.

### Added
- **File anatomy view:** a bar that draws the file's blocks to scale (image data, EXIF,
  thumbnail, XMP, IPTC, ICC, text, trailer), coloured by the risk they carry, with a keyboard
  tooltip and a table for screen readers. On each result, before/after on the cleaning
  result, and as an example in "How it works".
- **Guides:** four pages (removing location from photos, what EXIF data is, hidden
  thumbnails and data after the image, a checklist before sharing) and a guide index, with
  their own titles, descriptions, `Article` structured data and breadcrumbs, in the sitemap.
- Worker protocol version 2 (adds the anatomy to replies); an old cached worker falls back
  to the page.

## [1.1.0] — 2026-12-09

### Changed
- **New name: MetaScrub is now Exifade.** `metascrub.pages.dev` was already taken by an
  unrelated site, so the project took a name of its own: the website, the CLI (command
  `exifade`, Python package `exifade-cli`) and the repository (`abdallh633/exifade`). The
  saved theme and option settings start fresh, because their storage keys changed.
- **Hosting moved to Cloudflare Pages: <https://exifade.pages.dev/>.** The site is now
  served from the root of its own host (Vite `base: '/'`). Deploys still run from GitHub
  Actions, only after every test passes.
- The old address <https://abdallh633.github.io/metascrub/> (and any page under it) now
  redirects to the new site, served by the small `abdallh633/metascrub` repository.
- Search-friendly title and description.
- All URLs come from one file, `web/site.config.js`.

### Added
- **Real HTTP security headers** (`_headers`, generated from the same source as the CSP):
  the CSP with `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `nosniff`,
  `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy` and
  `Cross-Origin-Resource-Policy`; a year-long immutable cache for hashed assets.
- `sitemap.xml` and a working `robots.txt`, generated at build.
- Structured data (JSON-LD `WebApplication`), canonical, Open Graph and Twitter tags
  generated at build.
- The live smoke test now also checks the response headers.

## [1.0.0] — 2026-12-09

First public release. Live at <https://abdallh633.github.io/metascrub/>.

### Added — Web app
- Drop, paste or choose photos (JPEG, PNG, WebP; HEIC, AVIF, GIF and TIFF are read too).
  Files are recognised by their magic bytes, not their extension.
- A privacy risk score (0–100) and level (low → critical) per photo, with plain-language
  findings: exact location, camera serial number, owner names, extra GPS details, hidden
  preview images, dates, device model, software, editing history, comments, trailer data.
- Every metadata field in a searchable table, the hidden thumbnail shown next to the
  photo, and an opt-in OpenStreetMap view of the GPS position (nothing loads before you
  click "Load map").
- "Try a sample" button, batch summary, "Clean all" and "Download all (ZIP)" with unique
  file names.
- Light / dark / auto theme, keyboard and screen-reader support, print stylesheet,
  phone layout. Reading and cleaning run in a Web Worker, so big files don't freeze the page.

### Added — Lossless cleaning
- JPEG, PNG and WebP are cleaned by leaving out metadata blocks and copying the image data
  byte for byte: not one pixel changes.
- Removes EXIF (GPS, serials, owner, dates, thumbnails), XMP, IPTC/Photoshop, comments,
  JFXX thumbnails, MPF extra images, PNG text/time chunks and any data after the end of
  the image.
- Keeps what you need to see the photo correctly: the rotation (as a minimal
  orientation-only EXIF) and the colour profile, both optional.
- Damaged JPEGs whose picture data is cut off are still cleaned losslessly
  ("Lossless (file was damaged)").
- Other formats are redrawn with a canvas only as a fallback, and the page says so.

### Added — Verification
- Every cleaned file is read again with the same reader and risk rules; it is marked
  "Verified clean" only when nothing sensitive is left. Only verified files go into the ZIP.

### Added — CLI
- `metascrub scan` and `metascrub clean` (Python 3.10+): whole folders, `--recursive`,
  `--json`, `--dry-run`, exit codes for CI and pre-commit use, never overwrites anything.
- Same rules and results as the website: risk results and cleaned bytes are proven
  identical to the web engine in CI.

### Added — Security
- No uploads, no backend, no cookies, no analytics, no third-party scripts.
- Strict Content Security Policy in the production build (`default-src 'none'`,
  `connect-src 'self'`, only OpenStreetMap tiles as an outside image source).
- Hand-written, bounds-checked and loop-capped JPEG/PNG/WebP parsers; a TIFF structure guard
  in front of the EXIF library; 100 KB cap on compressed PNG text (zip bombs); `defusedxml`
  for XMP in the CLI (XML bombs); lint rule against `innerHTML` and other HTML sinks.
- `npm audit` and `pip-audit` in CI, Dependabot updates, private vulnerability reporting
  (see `SECURITY.md`).

### Added — Testing
- 650+ web unit tests (Vitest) including 500-round mutation fuzzing of the reader and the
  stripper, 390+ CLI tests (pytest) including web/CLI parity and a Pillow pixel-equality
  check of every cleaned fixture.
- 8 Playwright end-to-end tests on the production build with axe accessibility checks;
  every test fails on any CSP violation, console error or request to another website.
- A live smoke test after every deploy to GitHub Pages.

[1.2.0]: https://github.com/abdallh633/exifade/releases/tag/v1.2.0
[1.1.0]: https://github.com/abdallh633/exifade/releases/tag/v1.1.0
[1.0.0]: https://github.com/abdallh633/metascrub/releases/tag/v1.0.0
