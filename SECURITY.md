# Security policy

## Supported versions

| Version | Supported |
|---------|-----------|
| 1.x     | ✅ |
| < 1.0   | ❌ |

## Reporting a vulnerability

Please **don't open a public issue** for a security problem.

Report it privately through GitHub: open the repository's **Security** tab and click
**"Report a vulnerability"** (GitHub private vulnerability reporting). Only the maintainer
can see the report.

Please include:
- what you found and why it matters (for example, data that could leave the browser, a file
  that crashes or freezes the parser, or text from a file that runs as HTML)
- the steps to reproduce it, and the browser or Python version
- a test file only if it holds **no real personal data**. Make one with fake values (see
  `fixtures/generate_fixtures.py`).

I aim to reply within a week. Fixed issues are credited in the changelog unless you
prefer otherwise.

## Threat model

MetaScrub runs entirely in the browser (or locally, for the CLI). It has no server, no
accounts and no stored data.

**It protects against:**
- **Metadata leaks in shared photos:** GPS position, device serial numbers, owner names,
  dates, editing history, hidden thumbnails, comments and data hidden after the end of the
  image, found and removed before you share the photo.
- **Malicious image files attacking the parser:**
  - **Denial of service:** truncated files, impossible lengths, endless loops, decompression
    bombs and slow paths in third-party parsers.
  - **Injection into the page:** metadata text containing HTML or script.

**It doesn't protect against:**
- **What's visible in the picture:** faces, signs, house numbers, screens and reflections.
- **A compromised browser, extension or device:** anything that can read your page or files
  can read your photos.
- **A malicious fork, or a copy hosted elsewhere:** only
  `https://abdallh633.github.io/metascrub/`, built from this repository by its CI, is the
  official site.

## Hardening summary

- **No uploads, by construction.**
  - The site is static files with no backend.
  - No analytics, cookies, CDN scripts or third-party code at runtime: every library is
    installed with npm and bundled.
- **Content Security Policy** (production build, `web/csp.config.js`):

  ```text
  default-src 'none'; script-src 'self'; style-src 'self';
  img-src 'self' blob: data: https://tile.openstreetmap.org; connect-src 'self';
  worker-src 'self'; font-src 'self'; manifest-src 'self'; base-uri 'none';
  form-action 'none'; object-src 'none'; upgrade-insecure-requests
  ```

  - No `unsafe-inline` or `unsafe-eval`.
  - The only outside host is the OpenStreetMap tile server. Tiles are requested only after
    the visitor clicks "Load map", and only as images.
- **Parsers:**
  - **File type** comes from magic bytes, never the extension.
  - **JPEG, PNG and WebP walkers** bounds-check every read and cap every loop at 10,000
    structures.
  - **TIFF structure guard** (`sanitizeTiff`, and `tiffguard.py` in the CLI): neutralises
    EXIF entries whose value counts can't fit, before the EXIF library sees them.
  - **Compressed PNG text** is inflated with a 100 KB cap, so zip bombs stop early.
  - **XMP in the CLI** is parsed with `defusedxml`: no entities, no DTDs, no external
    references.
  - **Size limits:** 50 MB per file on the web, 200 MB in the CLI.
- **Output safety:**
  - Text from files is only ever inserted with `textContent`.
  - An ESLint rule bans `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`,
    `DOMParser` and `eval` in `web/src/`.
- **Verification:** every cleaned file is re-read with the same rules before it can be
  downloaded.
- **Testing:**
  - 500-round mutation fuzzing of the reader and the stripper.
  - Playwright end-to-end tests that fail on any CSP violation, console error, request to
    another origin or request body.
  - A live smoke test after each deploy.
- **Supply chain:**
  - `npm audit --omit=dev` and `pip-audit` in CI.
  - Dependabot for npm, pip and GitHub Actions.
  - Workflow permissions are read-only by default; only the deploy job gets
    `pages: write` / `id-token: write`.
- **CLI:**
  - Never overwrites a file.
  - Refuses an output folder inside an input folder.
  - Skips symbolic links and hidden files.
  - Deletes any output that fails verification.

## Limits of a `<meta>` CSP on GitHub Pages

GitHub Pages can't send custom HTTP headers, so the policy is delivered as a
`<meta http-equiv="Content-Security-Policy">` tag. That has known limits:

- **`frame-ancestors` is ignored in a meta tag**, so the page can't forbid being framed
  (no clickjacking protection). This is acceptable here: there is no account, session or
  action that changes state to hijack.
- **`report-uri` / `report-to` are ignored**, so violations can't be reported to a server.
  There is no server to report to anyway; the end-to-end tests catch violations instead.
- **`sandbox` is ignored** in a meta tag.
- **Coverage starts at the tag.** The policy only covers what comes after it, so the build
  puts it right after `<meta charset>`, before any script or style.
- **Trusted Types isn't enforced.** `require-trusted-types-for 'script'` was tried and left
  out: it blocks starting the Web Worker (`new Worker(url)` needs a `TrustedScriptURL`) and
  Leaflet's own attribution HTML.
