<p align="center">
  <img src="web/public/favicon.svg" alt="Exifade logo: a photo frame whose right edge fades away" width="88" height="88">
</p>

<h1 align="center">Exifade</h1>

<p align="center"><b>See what your photos secretly reveal, and remove it. 100% in your browser.</b></p>

<p align="center">
  <a href="https://github.com/abdallh633/exifade/actions/workflows/ci.yml"><img src="https://github.com/abdallh633/exifade/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI status"></a>
  <a href="https://exifade.pages.dev/"><img src="https://img.shields.io/badge/live-exifade.pages.dev-0969da" alt="Live site: exifade.pages.dev"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-green" alt="License: MIT"></a>
  <img src="https://img.shields.io/badge/Lighthouse-99%2B%20%C2%B7%20100%20%C2%B7%20100%20%C2%B7%20100-brightgreen" alt="Lighthouse scores: 99 or more for performance, 100 for accessibility, best practices and SEO">
  <img src="https://img.shields.io/badge/tracking-none-brightgreen" alt="No tracking">
</p>

## 🔗 Live demo

### **[exifade.pages.dev](https://exifade.pages.dev/)**

No photo at hand? Click **"Try a sample photo"** on the page.

> Exifade was called **MetaScrub** until v1.1.0. Old links to the site and the repo still lead here.

![Exifade showing a photo with a Critical risk score of 100: its file anatomy, the hidden thumbnail, and findings for the exact location, the camera serial number and a name](docs/screenshots/result-critical.png)

## Why it matters

Most photos carry more than the picture:

- 📍 **Your location.** Phones store GPS coordinates in every photo. Shared online, a photo of your garden can show where you live, to within a few metres.
- 🔢 **Your camera's serial number.** It links photos to one camera, so pictures posted under different names can be traced to the same person.
- 🖼️ **A hidden thumbnail.** Files often keep a small preview image. Some editors don't update it, so it can still show what you cropped out or blurred.
- 🧩 **Data after the image.** Bytes stuck after the end of the picture (appended files, phone "motion photo" videos) are ignored by viewers but readable by anyone.

![The hidden preview image inside a cropped photo still shows the word UNCROPPED](docs/screenshots/hidden-thumbnail.png)

## Features

**Website**
- Drop, paste or choose photos: JPEG, PNG, WebP (also reads HEIC, AVIF, GIF, TIFF)
- Privacy risk score (0–100) with plain-language findings and advice
- **File anatomy:** a bar that shows the file's blocks to scale (image data, EXIF, thumbnail, XMP…), coloured by risk, and before/after once cleaned
- Every field in a searchable table, the hidden thumbnail, and an opt-in map of the GPS position
- **Lossless** cleaning, verified after every clean; batch "Clean all" and ZIP download
- Keeps rotation and colour profile (optional), dark mode, keyboard and screen-reader friendly
- [Guides](https://exifade.pages.dev/guides/) in plain English: removing location, what EXIF is, hidden thumbnails, a checklist before sharing

**Command line**
- `exifade scan` / `exifade clean` for whole folders, with JSON output and CI-friendly exit codes
- Same rules, same results and byte-identical output as the website

## How it works

```mermaid
flowchart LR
    F["📷 Your photo"] --> W
    subgraph B["Your browser: no network requests"]
        direction LR
        subgraph W["Web Worker"]
            direction LR
            R["Reader<br/>EXIF, XMP, IPTC,<br/>PNG text, trailers"] --> K["Risk engine<br/>shared/rules.json"]
            K --> S["Lossless strip<br/>drop metadata blocks"]
            S --> V["Verify<br/>re-read + same rules"]
        end
    end
    V --> D["⬇️ Clean download"]
```

JPEG, PNG and WebP files are containers: a list of labelled blocks, of which only some hold the
compressed picture. Exifade walks those blocks, copies the picture blocks **byte for byte**
and leaves out the metadata blocks, so nothing is decoded or re-compressed and not one pixel
changes. Typical tools instead redraw the image on a canvas and save it again, which loses
quality and can still miss data. Exifade only redraws as a fallback (for formats it can't
clean losslessly) and tells you when it does. The keep/drop table for every block type is in
[docs/FORMAT_NOTES.md](docs/FORMAT_NOTES.md).

## Privacy by design

- **No uploads.** There is no server: the site is static files on Cloudflare Pages. Photos are
  read, cleaned and checked on your device.
- **The browser enforces it.** A strict Content Security Policy (`default-src 'none'`,
  `connect-src 'self'`, no outside hosts) blocks the page from sending data anywhere, even if
  there were a bug.
- **The map is opt-in.** OpenStreetMap tiles load only after you click "Load map", and only
  tiles are requested, never your photo.
- **Tested, not promised.** Every end-to-end test fails on any request to another website, any
  request with a body, any CSP violation or any console error.

![Network log while a photo is dropped, cleaned and downloaded: 0 requests, 0 to other websites, 0 bytes sent](docs/screenshots/network-empty.png)

## Security engineering highlights

- **Magic-byte file detection.** The file type comes from its first bytes, never from the
  extension, so a PNG named `.jpg` is handled as a PNG.
- **Hand-written, bounds-checked parsers.** The JPEG, PNG and WebP walkers check every read
  and cap every loop (10,000 blocks), so a truncated or crafted file gives "damaged", never a
  crash or a hang.
- **Fuzz testing.** 500-round mutation tests hammer the reader and the stripper with broken
  files. They found a third-party parser that could stall for over a second on crafted EXIF
  entry counts; a structure guard (`sanitizeTiff`) now neutralises such entries first and cut
  the worst case to a few milliseconds.
- **Verification after cleaning.** Every output is re-read with the same reader and risk
  rules, and only "Verified clean" files can go into the ZIP.
- **Independent pixel proof.** The CLI tests decode each original and cleaned fixture with
  Pillow and check that every pixel is identical.
- **Hidden data most cleaners miss.** JFXX thumbnails, MPF multi-picture data (depth maps,
  extra previews), and trailer / motion-photo data after the end of the image.
- **Defence in depth.** Compressed PNG text is capped at 100 KB (zip bombs), XMP in the CLI is
  parsed with `defusedxml` (XML bombs), `innerHTML` and other HTML sinks are banned by a lint
  rule, `npm audit` and `pip-audit` run in CI, and Dependabot keeps dependencies current.
- **Two implementations, proven identical.** The JavaScript engine and the Python CLI give the
  same risk results and byte-identical cleaned files for every fixture, checked in CI.

## Command-line tool

```bash
pipx install "git+https://github.com/abdallh633/exifade.git#subdirectory=cli"
```

```text
exifade scan PATH... [--recursive] [--json]
exifade clean PATH... --out DIR [--recursive] [--dry-run] [--no-keep-orientation] [--no-keep-color-profile]
exifade version
```

```text
$ exifade scan fixtures/images/gps_full.jpg
┌─ fixtures/images/gps_full.jpg ─────────────────────────────────────┐
│ CRITICAL  risk score 100/100                                       │
│ 📍 Exact location revealed  48.8584, 2.2945                        │
│ 🔢 Camera serial number or unique ID  SN-TEST-0001 +2 more         │
│ 👤 A name is stored in the photo  Test User +1 more                │
│ ...                                                                │
└────────────────────────────────────────────────────────────────────┘
```

| Exit code | Meaning |
|-----------|---------|
| `0` | OK |
| `1` | errors (unreadable files, failed cleans, bad arguments) |
| `2` | `scan` only: at least one photo is high or critical risk |

So it can guard a repository: `exifade scan uploads/ --recursive` fails a CI job, or a
pre-commit hook, when a risky photo is about to be published. See
[cli/README.md](cli/README.md) for the pre-commit config and all options.

## Run locally

```bash
cd web
npm ci
npm run dev          # http://localhost:5173/
npm test             # unit tests (Vitest)
npm run e2e          # end-to-end tests on the production build (Playwright)

cd ..
pip install -e "cli[dev]"
pytest cli           # CLI tests, incl. parity with the website
```

## Project structure

```text
exifade/
├── web/                 the website (Vite + vanilla JS)
│   ├── src/core/        pure logic: reader, risk, strip/, verify, worker (no DOM)
│   ├── src/ui/          DOM code only
│   ├── tests/           Vitest unit, fuzz and fixture tests
│   └── e2e/             Playwright tests (+ live smoke test)
├── cli/                 the Python CLI (same engine, ported)
├── shared/rules.json    the privacy rules, used by both
├── fixtures/            generated test photos (fake data only) + expected results
└── docs/                architecture, format notes, screenshots, build log
```

More: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · [SECURITY.md](SECURITY.md) ·
[CONTRIBUTING.md](CONTRIBUTING.md) · [CHANGELOG.md](CHANGELOG.md)

## Limitations

- **It can't remove what you can see.** Faces, street signs, house numbers, screens and
  reflections are part of the picture. Look at the photo before you share it.
- **HEIC, AVIF, GIF and TIFF** can only be cleaned by redrawing the image, and only if your
  browser can open that format (the CLI scans them but doesn't clean them).
- **Extended XMP** (XMP split over several JPEG segments) is removed, but not merged and shown
  as one block.
- **No violation reporting:** there is no server, so CSP violations aren't reported anywhere
  (the end-to-end tests catch them instead). See [SECURITY.md](SECURITY.md).

## Roadmap

- Selective removal (for example keep the date, remove the GPS)
- Installable PWA that works fully offline
- Arabic interface (right-to-left)
- More formats (lossless HEIC/AVIF cleaning)

## Built with AI assistance

Exifade was built step by step with Claude Code as an AI pair-programmer. Every step started
from a written plan and ended with a report of what was built, how it was verified and what
changed; I reviewed each step, ran the checks and planned the next one. The plans and reports
are in [docs/build-log/](docs/build-log/).

## License and author

[MIT](LICENSE) © Abdellah Mohamed ·
[LinkedIn](https://linkedin.com/in/abdellah-mohamed-42a297353)
