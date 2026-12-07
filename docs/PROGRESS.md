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
