# MetaScrub v1.0.0

**See what your photos secretly reveal, and remove it. 100% in your browser.**

🔗 **Live: <https://abdallh633.github.io/metascrub/>**

Photos carry hidden data: the exact GPS position where they were taken, the camera's serial
number, the owner's name, editing history, and sometimes a small preview image that still
shows what you cropped out. MetaScrub shows you all of it, explains the risk in plain
words, and removes it, without your photos ever leaving your device.

## Highlights

- 🔍 **Find it:** a risk score and clear findings for GPS, serial numbers, names, hidden
  thumbnails, data hidden after the end of the image, and more.
- 🧹 **Remove it losslessly:** JPEG, PNG and WebP are cleaned by cutting out the metadata
  blocks. The image data is copied byte for byte, so quality is untouched.
- ✅ **Verified:** every cleaned file is re-read with the same rules before you can
  download it.
- 🔒 **Private by design:** no uploads, no server, no cookies, no analytics. A strict
  Content Security Policy blocks the page from sending data anywhere, and the end-to-end
  tests fail on any outside request.
- 🐍 **CLI for folders and CI:** `metascrub scan` / `metascrub clean`, with exactly the
  same results as the website (checked in CI).

## Install the CLI

```bash
pipx install "git+https://github.com/abdallh633/metascrub.git#subdirectory=cli"
metascrub scan ~/Pictures --recursive
metascrub clean ~/Pictures/holiday --out ~/Pictures/clean
```

## Checks behind this release

- 650+ web unit tests (including mutation fuzzing), 390+ CLI tests, 8 Playwright end-to-end
  tests with axe accessibility checks, and a live smoke test after deploy
- Web and CLI results proven identical; cleaned pixels proven identical with Pillow
- Lighthouse 100 / 100 / 100 / 100 (performance, accessibility, best practices, SEO) on
  desktop and mobile
- `npm audit` and `pip-audit`: no known vulnerabilities

See [CHANGELOG.md](https://github.com/abdallh633/metascrub/blob/main/CHANGELOG.md) for the
full list, and [SECURITY.md](https://github.com/abdallh633/metascrub/blob/main/SECURITY.md)
for the threat model.
