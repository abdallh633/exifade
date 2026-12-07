# Step 01 — Project Setup

## Goal
Create the repo skeleton so all later phases have a clean base: Vite web app, linting, testing, Python CLI skeleton and a CI workflow.

## Tasks
1. **Root files**
   - `README.md` (placeholder: name, one-line description, "🚧 work in progress")
   - `LICENSE` (MIT, with my name)
   - `.gitignore` (Node, Python, OS files, `dist/`, `.venv/`, `__pycache__/`)
   - `.editorconfig` (2 spaces for JS/CSS/HTML/JSON, 4 for Python, LF line endings)
   - `docs/PROGRESS.md` with a "Step 01 — Setup" section (add future steps as they're done)
   - Keep `docs/reports/REPORT_TEMPLATE.md` as it is (it's already provided)
2. **Web app** in `web/`
   - Create with Vite, vanilla JS template (`npm create vite@latest web -- --template vanilla`), then remove the demo code
   - Install: `exifr`, `leaflet`, `jszip`
   - Dev install: `vitest`, `jsdom`, `eslint`, `@eslint/js`, `globals`, `prettier`, `eslint-config-prettier`
   - Folders: `src/core/`, `src/core/strip/`, `src/ui/`, `src/styles/`, `tests/`
   - `vite.config.js`:
     - `base: '/metascrub/'` (for GitHub Pages; repo name must match)
     - `server.fs.allow: ['..']`, so the app can import `../shared/rules.json` and test fixtures
     - Vitest config: `environment: 'node'` by default
   - `package.json` scripts: `dev`, `build`, `preview`, `test`, `test:watch`, `lint`, `format`
   - `index.html`: simple page with a title "MetaScrub" and an empty `<main id="app">`
   - `src/main.js`: imports CSS, renders "Hello MetaScrub"
   - One sample test `tests/smoke.test.js` that passes
3. **Shared** folder `shared/` with an empty `rules.json` (`{ "version": 1, "rules": [] }`)
4. **CLI skeleton** in `cli/`
   - `pyproject.toml` (package `metascrub-cli`, Python ≥3.10, deps `Pillow`, `typer`, `rich`; dev extras `pytest`, `ruff`, `piexif`)
   - Entry point: `metascrub = "metascrub_cli.main:app"`
   - `metascrub_cli/__init__.py`, `metascrub_cli/main.py` with a Typer app and a `version` command
   - `tests/test_smoke.py`
5. **CI** `.github/workflows/ci.yml`
   - Trigger: push and pull_request
   - Job `web`: Node LTS, `npm ci`, `npm run lint`, `npm test`, `npm run build` (working directory `web`)
   - Job `cli`: Python 3.12, `pip install -e "cli[dev]"`, `ruff check cli`, `pytest cli`

## Acceptance criteria
- [ ] `cd web && npm run dev` shows the page
- [ ] `npm test`, `npm run lint` and `npm run build` all succeed
- [ ] `pip install -e "cli[dev]"` works, and `metascrub version` prints a version
- [ ] `pytest cli` passes
- [ ] The CI workflow file is valid YAML and runs both jobs
- [ ] Folder layout matches `CLAUDE.md`
- [ ] `docs/reports/STEP_01_REPORT.md` is written using the template

## Commit
`chore: project skeleton with vite web app, python cli and ci`
