# Step 01 Report — Project Setup

> Written by Claude Code at the end of the step. The user gives this file to the planning assistant to get the next step.

## 1. Status
- Overall: ✅ Complete
- Date: 2026-12-07

## 2. What was built
- Repo root files: README (placeholder), MIT LICENSE, `.gitignore`, `.editorconfig`, `.gitattributes`, `docs/PROGRESS.md`.
- Vite + vanilla JS web app in `web/` (demo code removed) that renders "Hello MetaScrub".
- Runtime deps `exifr`, `leaflet`, `jszip`; dev deps `vitest`, `jsdom`, `eslint`, `@eslint/js`, `globals`, `prettier`, `eslint-config-prettier`.
- ESLint flat config + Prettier config, npm scripts `dev`, `build`, `preview`, `test`, `test:watch`, `lint`, `format`.
- Empty folders `src/core/`, `src/core/strip/`, `src/ui/` (kept in git with `.gitkeep`), `src/styles/`, `tests/`.
- `shared/rules.json` with `{ "version": 1, "rules": [] }`.
- Python CLI skeleton `cli/` (package `metascrub-cli`, Typer app with a `version` command) + smoke tests.
- GitHub Actions CI with a `web` job and a `cli` job.
- Environment setup done before the step: installed Node.js LTS (v26.14.0) with winget, created the public GitHub repo `abdallh633/metascrub` and cloned it to `Documents\metascrub`.

## 3. Files created or changed
| File | What it does |
|------|--------------|
| `README.md` | Placeholder: name, one-line description, "🚧 Work in progress", repo layout |
| `LICENSE` | MIT, © 2026 Abdellah Mohamed |
| `.gitignore` | Node, Python, editor/OS files, `dist/`, `.venv/`, `__pycache__/`, `.env*` |
| `.editorconfig` | 2 spaces default, 4 for Python, LF, UTF-8 |
| `.gitattributes` | Forces LF in the repo; marks image types as binary (protects future fixtures) |
| `docs/PROGRESS.md` | Progress log, "Step 01 — Setup" section |
| `docs/reports/STEP_01_REPORT.md` | This report |
| `shared/rules.json` | Empty rule set, `version: 1` |
| `web/package.json` / `package-lock.json` | Deps and scripts; `name: metascrub-web`, `engines.node >=20` |
| `web/vite.config.js` | `base: '/metascrub/'`, `server.fs.allow: ['..']`, Vitest `environment: 'node'`, `include: tests/**/*.test.js` |
| `web/eslint.config.js` | ESLint flat config: recommended + browser globals; node globals for config files; Prettier last |
| `web/.prettierrc.json`, `web/.prettierignore` | Single quotes, width 100; ignores dist, lockfile |
| `web/index.html` | Title "MetaScrub", `<main id="app">`, meta description, favicon |
| `web/public/favicon.svg` | Simple own icon (blue square with a check mark), replaces the Vite logo |
| `web/src/main.js` | Imports CSS, renders `<h1>Hello MetaScrub</h1>` into `#app` |
| `web/src/styles/main.css` | CSS variables `--bg`, `--fg`, `--accent` with a dark-mode override |
| `web/src/core/.gitkeep`, `web/src/core/strip/.gitkeep`, `web/src/ui/.gitkeep` | Keep empty folders in git |
| `web/tests/smoke.test.js` | Trivial test + imports `../../shared/rules.json` |
| `cli/pyproject.toml` | setuptools project, deps, `[dev]` extras, `metascrub` entry point, ruff + pytest config |
| `cli/README.md` | Short placeholder (referenced by `pyproject.toml`) |
| `cli/metascrub_cli/__init__.py` | `__version__ = "0.1.0"` |
| `cli/metascrub_cli/main.py` | Typer `app` with a callback and a `version` command (uses `rich`) |
| `cli/tests/test_smoke.py` | Tests `metascrub version` via `CliRunner` and reads `shared/rules.json` |
| `.github/workflows/ci.yml` | CI: `web` job (Node `lts/*`) and `cli` job (Python 3.12) |

## 4. Acceptance criteria
- [x] `cd web && npm run dev` shows the page (started the dev server and opened `http://localhost:5179/metascrub/` in a browser: page text "Hello MetaScrub", no console errors, only localhost requests)
- [x] `npm test`, `npm run lint` and `npm run build` all succeed (run locally; output in section 5)
- [x] `pip install -e "cli[dev]"` works, and `metascrub version` prints a version (in a `.venv` at the repo root; prints `metascrub 0.1.0`)
- [x] `pytest cli` passes (2 passed)
- [x] The CI workflow file is valid YAML and runs both jobs (parsed with PyYAML: jobs `web` and `cli`). ⚠️ It has not run on GitHub yet, because nothing is pushed. Check the Actions tab after the first push.
- [x] Folder layout matches `CLAUDE.md` (for the parts this step covers; `SECURITY.md`, `ARCHITECTURE.md`, `fixtures/`, `deploy.yml` belong to later steps)
- [x] `docs/reports/STEP_01_REPORT.md` is written using the template

## 5. Test results
- Web tests: 2 passed / 0 failed (`npm test`)
- CLI tests: 2 passed / 0 failed (`pytest cli`)
- Lint: clean (`npm run lint`, `ruff check cli`, `ruff format --check cli`, `prettier --check .`)
- Build: OK

```
 Test Files  1 passed (1)
      Tests  2 passed (2)

dist/index.html                 0.63 kB │ gzip: 0.37 kB
dist/assets/index-VsNz1WGl.css  0.44 kB │ gzip: 0.28 kB
dist/assets/index-D4kpsUwz.js   0.74 kB │ gzip: 0.43 kB
✓ built in 74ms

All checks passed!            (ruff)
cli\tests\test_smoke.py ..    [100%]
2 passed in 0.34s
```

## 6. Deviations from the plan
- **Small additions** not in the step file: `.gitattributes` (LF + binary images, since the dev machine is Windows and fixtures will be committed), `web/.prettierrc.json`/`.prettierignore`, `cli/README.md` (needed by `readme =` in `pyproject.toml`), a meta description and own favicon in `index.html`, and `engines.node >=20` in `package.json`.
- The smoke tests also import `shared/rules.json`, to prove the `fs.allow: ['..']` / cross-folder path works for web and CLI.
- `vite.config.js` imports `defineConfig` from `vitest/config` (not `vite`) so the `test` block is typed. Vitest `include` is set to `tests/**/*.test.js`.
- `main.py` has an empty `@app.callback()`. Without it, Typer treats a single-command app as that command, so `metascrub version` would fail ("unexpected extra argument"). With it, `version` stays a real subcommand and later `scan`/`clean` slot in.
- The Vite template's own `web/.gitignore` was deleted; the root `.gitignore` covers it.
- CI uses `node-version: lts/*` (whatever the current LTS is) and caches npm/pip.

## 7. Important decisions and details for the next step
- **Paths:** web tests live in `web/tests/*.test.js`. From there, the shared rules are `../../shared/rules.json` and fixtures will be `../../fixtures/images/...`.
- **Test environment:** default is `node`. A test that needs a DOM adds `// @vitest-environment jsdom` as its first line.
- **Reading fixture bytes in Vitest:** use `fs.readFileSync(new URL('../../fixtures/images/x.jpg', import.meta.url))` (node env), which gives a `Buffer` (a `Uint8Array` subclass), matching the `core/` contract.
- **CLI:** package `metascrub_cli`, Typer `app` in `metascrub_cli/main.py`, `console = Console()` from rich. Add new commands with `@app.command()`. Ruff rules: `E, F, W, I, B, UP`, line length 100, target py310.
- **Python env:** local venv at repo root `.venv/` (git-ignored). `piexif` is already in `cli[dev]`, so Step 02's fixture script can use the same venv. Pillow is 13.0.0.
- **Line endings:** `.gitattributes` forces LF and marks `*.jpg/png/webp/heic/...` as binary. Add any new binary type (e.g. `*.zip`) there if needed.
- **ESLint:** flat config; `globals.browser` for app code. If Node scripts are added under `web/` (other than config files), add them to the node-globals block in `eslint.config.js`.
- GitHub repo: `https://github.com/abdallh633/metascrub` (public), so the Pages URL will be `https://abdallh633.github.io/metascrub/`, matching `base: '/metascrub/'`.

## 8. Known issues / TODO
- CI has not run on GitHub yet; first push will tell. Nothing is known to be broken.
- `pip install -e` prints a setuptools "Editable installation" warning. It's informational, not an error.
- Node 26 is the current LTS here and npm suggests upgrading npm to 12; not needed.
- The CSS is a minimal starter (variables + dark mode); real design is Step 09.

## 9. Current project tree
```
.
├── .editorconfig
├── .gitattributes
├── .gitignore
├── .github/workflows/ci.yml
├── CLAUDE.md
├── LICENSE
├── README.md
├── cli/
│   ├── README.md
│   ├── pyproject.toml
│   ├── metascrub_cli/ (__init__.py, main.py)
│   └── tests/ (test_smoke.py)
├── docs/
│   ├── PROGRESS.md
│   ├── PROJECT_PLAN.md
│   ├── reports/ (REPORT_TEMPLATE.md, STEP_01_REPORT.md)
│   └── steps/ (STEP_01_setup.md)
├── shared/
│   └── rules.json
└── web/
    ├── .prettierignore
    ├── .prettierrc.json
    ├── eslint.config.js
    ├── index.html
    ├── package.json
    ├── package-lock.json
    ├── vite.config.js
    ├── public/ (favicon.svg)
    ├── src/
    │   ├── main.js
    │   ├── core/ (.gitkeep, strip/.gitkeep)
    │   ├── styles/ (main.css)
    │   └── ui/ (.gitkeep)
    └── tests/ (smoke.test.js)
```

## 10. Versions
- Node v26.14.0, npm 11.21.3, Python 3.12.10
- vite 8.4.1, vitest 5.1.2, jsdom 31.0.1, eslint 10.16.0, prettier 3.10.2
- exifr 7.1.3, leaflet 1.9.4, jszip 3.10.2
- Pillow 13.0.0, typer 0.29.3, rich 15.0.0, pytest 9.2.0, ruff 0.17.6, piexif 1.1.3

## 11. Suggested commit message
`chore: project skeleton with vite web app, python cli and ci`
