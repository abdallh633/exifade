# MetaScrub — Progress

One short section per finished step. Details are in `docs/reports/STEP_XX_REPORT.md`.

## Step 01 — Setup ✅ (2026-12-07)
- Vite + vanilla JS app in `web/` showing "Hello MetaScrub", with `base: '/metascrub/'` for GitHub Pages.
- Installed `exifr`, `leaflet`, `jszip`; dev tools `vitest`, `jsdom`, ESLint (flat config) + Prettier.
- Empty folders ready: `web/src/core/`, `web/src/core/strip/`, `web/src/ui/`, `web/src/styles/`, `web/tests/`.
- `shared/rules.json` (`{ "version": 1, "rules": [] }`), imported by a web test and a CLI test.
- Python CLI skeleton in `cli/` (`metascrub version`), with ruff and pytest.
- GitHub Actions CI (`.github/workflows/ci.yml`) with `web` and `cli` jobs.
- Tests: web 2/2, CLI 2/2. Lint clean, build OK.

## Step 02 — Test fixtures ✅ (2026-12-07)
- `fixtures/generate_fixtures.py` builds 20 deterministic test files with fake metadata (Eiffel Tower GPS) in `fixtures/images/` (123 KB total).
- Covers EXIF + GPS + serials + "UNCROPPED" thumbnail, orientation 6, XMP, IPTC, COM, ICC, PNG text/tIME/eXIf, WebP EXIF/XMP, trailers after EOI/IEND, and broken files (truncated, garbage, bad length, PNG named .jpg, text file).
- `fixtures/expected.json` (answer key) is written by the script; `fixtures/README.md` explains every file.
- `cli/tests/test_fixtures.py` checks the committed files against the answer key with Pillow/piexif.
- Ruff config moved to a repo-root `ruff.toml` shared by `cli/` and `fixtures/`; CI now also runs `ruff check`/`ruff format --check` on both.
- Tests: CLI 117/117 (2 smoke + 115 fixture), web 2/2. Lint clean, build OK. Two generator runs are byte-identical.
