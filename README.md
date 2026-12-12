<p align="center">
  <img src="web/public/favicon.svg" alt="Exifade logo: a photo frame whose right edge fades away" width="88" height="88">
</p>

<h1 align="center">Exifade</h1>

<p align="center"><b>See what your photos reveal. Remove it. Everything happens in your browser.</b></p>

<p align="center">
  <a href="https://github.com/abdallh633/exifade/actions/workflows/ci.yml"><img src="https://github.com/abdallh633/exifade/actions/workflows/ci.yml/badge.svg?branch=main" alt="CI status"></a>
  <a href="https://exifade.pages.dev/"><img src="https://img.shields.io/badge/live-exifade.pages.dev-0969da" alt="Live site: exifade.pages.dev"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-green" alt="License: MIT"></a>
  <img src="https://img.shields.io/badge/Lighthouse-99%2B%20%C2%B7%20100%20%C2%B7%20100%20%C2%B7%20100-brightgreen" alt="Lighthouse scores: 99 or more for performance, 100 for accessibility, best practices and SEO">
  <img src="https://img.shields.io/badge/tracking-none-brightgreen" alt="No tracking">
</p>

## Try it

Open **[exifade.pages.dev](https://exifade.pages.dev/)** and drop in a photo. If you don't have
one at hand, click "Try a sample photo".

> Exifade was called MetaScrub until v1.1.0. Old links to the site and the repo still work.

![Exifade showing a photo with a Critical risk score of 100: its file anatomy, the hidden thumbnail, and findings for the exact location, the camera serial number and a name](docs/screenshots/result-critical.png)

## Why it matters

A photo file holds more than the picture. It can also hold:

- **Your location.** Phones save GPS coordinates in every photo. A photo of your garden can
  show where you live, to within a few metres.
- **Your camera's serial number.** It links photos to one camera, so photos posted under
  different names can be traced back to the same person.
- **A hidden thumbnail.** Many files keep a small preview copy of the photo. Some editors
  don't update it, so it can still show the part you cropped out or blurred.
- **Data after the image.** Some files have extra bytes after the end of the picture, such as
  an attached file or the short video of a phone "motion photo". Photo viewers don't show
  them, but anyone with the file can read them.

![The hidden preview image inside a cropped photo still shows the word UNCROPPED](docs/screenshots/hidden-thumbnail.png)

## What it does

On the website you can:

- add photos by dropping, pasting or choosing them. Exifade cleans JPEG, PNG and WebP, and it
  can also read HEIC, AVIF, GIF and TIFF.
- get a privacy score from 0 to 100, with each problem explained in plain words.
- see the file's anatomy: a bar that shows the blocks inside the file at their real size,
  coloured by risk, and the same bar before and after cleaning.
- look through every field in a searchable table, view the hidden thumbnail, and, if you
  choose to, see the GPS position on a map.
- clean photos without losing quality. Each cleaned file is checked again. You can clean many
  photos at once and download them as one ZIP file.
- keep the rotation and the colour profile if you want them.
- use dark mode, the keyboard or a screen reader.
- read short [guides](https://exifade.pages.dev/guides/) on removing location from photos,
  what EXIF data is, hidden thumbnails, and what to check before you share a photo.

There is also a command-line tool. `exifade scan` and `exifade clean` work on whole folders,
can print JSON, and return exit codes you can use in CI. It uses the same rules as the website
and gives the same results, down to the same bytes in the cleaned files.

## How it works

```mermaid
flowchart LR
    F["Your photo"] --> W
    subgraph B["Your browser: no network requests"]
        direction LR
        subgraph W["Web Worker"]
            direction LR
            R["Reader<br/>EXIF, XMP, IPTC,<br/>PNG text, trailers"] --> K["Risk engine<br/>shared/rules.json"]
            K --> S["Lossless strip<br/>drop metadata blocks"]
            S --> V["Verify<br/>re-read + same rules"]
        end
    end
    V --> D["Clean download"]
```

A JPEG, PNG or WebP file is a list of labelled blocks. Only some of them hold the picture.
Exifade copies the picture blocks byte for byte and leaves out the blocks that hold metadata.
The image is never decoded or saved again, so not a single pixel changes.

Many other tools draw the image on a canvas and save it again. That loses quality, and some
data can still slip through. Exifade only does this for formats it can't clean the lossless
way, and it tells you when it does. [docs/FORMAT_NOTES.md](docs/FORMAT_NOTES.md) lists which
blocks are kept and which are removed for each format.

## Privacy

- **Nothing is uploaded.** There is no server. The site is a set of static files on
  Cloudflare Pages, and your photos are read, cleaned and checked on your own device.
- **The browser blocks it anyway.** The page has a strict Content Security Policy
  (`default-src 'none'`, `connect-src 'self'`, no outside hosts). Even if there were a bug,
  the browser would not let the page send your data anywhere.
- **The map is your choice.** Map tiles come from OpenStreetMap, and only after you click
  "Load map". The page asks for tiles only, never for your photo.
- **The tests check it.** Every end-to-end test fails if the page makes a request to another
  website, sends data in a request, breaks the CSP or logs an error.

![Network log while a photo is dropped, cleaned and downloaded: 0 requests, 0 to other websites, 0 bytes sent](docs/screenshots/network-empty.png)

## Security

- **The file type comes from the file's first bytes**, not from its name. A PNG named `.jpg`
  is treated as a PNG.
- **The parsers are written by hand and check every read.** Every loop has a limit (10,000
  blocks), so a broken or crafted file is reported as damaged. It can't crash or freeze the
  page.
- **Fuzz tests** feed the reader and the cleaner 500 rounds of broken files. They found that a
  third-party parser could hang for over a second on crafted EXIF data. A guard
  (`sanitizeTiff`) now fixes those entries first, and the worst case takes a few milliseconds.
- **Every cleaned file is read again** with the same reader and rules. Only files that come
  back "Verified clean" can go into the ZIP.
- **The pixels are checked separately.** The CLI tests open each original and cleaned test
  photo with Pillow and compare every pixel.
- **It finds data that many cleaners miss:** JFXX thumbnails, MPF data (depth maps, extra
  previews) and data after the end of the image, such as motion-photo videos.
- **More limits:** compressed PNG text is capped at 100 KB (against zip bombs), the CLI reads
  XMP with `defusedxml` (against XML bombs), a lint rule bans `innerHTML` and other HTML sinks,
  `npm audit` and `pip-audit` run in CI, and Dependabot keeps the dependencies up to date.
- **Two engines, same results.** The JavaScript website and the Python CLI give the same risk
  results and byte-identical cleaned files for every test photo. CI checks this.

## Command-line tool

```bash
pipx install "git+https://github.com/abdallh633/exifade.git#subdirectory=cli"
```

```text
exifade scan PATH... [--recursive] [--json]
exifade clean PATH... --out DIR [--recursive] [--dry-run] [--no-keep-orientation] [--no-keep-color-profile]
exifade version
```

| Exit code | Meaning |
|-----------|---------|
| `0` | OK |
| `1` | errors (unreadable files, failed cleans, bad arguments) |
| `2` | `scan` only: at least one photo is high or critical risk |

You can use it to stop risky photos from being published. For example,
`exifade scan uploads/ --recursive` fails a CI job or a pre-commit hook when it finds one.
[cli/README.md](cli/README.md) has the pre-commit setup and all the options.

## Run it yourself

```bash
cd web
npm ci
npm run dev          # http://localhost:5173/
npm test             # unit tests (Vitest)
npm run e2e          # end-to-end tests on the production build (Playwright)

cd ..
pip install -e "cli[dev]"
pytest cli           # CLI tests, including checks against the website's results
```

## Project structure

```text
exifade/
├── web/                 the website (Vite + plain JavaScript)
│   ├── src/core/        logic only: reader, risk, strip/, verify, worker (no DOM)
│   ├── src/ui/          page code only
│   ├── tests/           Vitest unit, fuzz and fixture tests
│   └── e2e/             Playwright tests (and a test for the live site)
├── cli/                 the Python CLI (the same engine, in Python)
├── shared/rules.json    the privacy rules, used by both
├── fixtures/            generated test photos (fake data only) and expected results
└── docs/                architecture, format notes, screenshots, build log
```

More: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · [SECURITY.md](SECURITY.md) ·
[CONTRIBUTING.md](CONTRIBUTING.md) · [CHANGELOG.md](CHANGELOG.md)

## Limitations

- **It can't remove what you can see.** Faces, street signs, house numbers, screens and
  reflections are part of the picture. Look at the photo before you share it.
- **HEIC, AVIF, GIF and TIFF** can only be cleaned by redrawing the image, and only if your
  browser can open the format. The CLI can scan them but not clean them.
- **Extended XMP** (XMP split over several JPEG segments) is removed, but the table doesn't
  show it as one joined block.
- **CSP violations aren't reported anywhere,** because there is no server to send them to.
  The end-to-end tests catch them instead. See [SECURITY.md](SECURITY.md).

## Plans

- Remove only some fields (for example, keep the date and remove the GPS)
- An installable app that works fully offline
- An Arabic interface (right to left)
- Lossless cleaning for HEIC and AVIF

## License and author

[MIT](LICENSE) © Abdellah Mohamed ·
[LinkedIn](https://linkedin.com/in/abdellah-mohamed-42a297353)
