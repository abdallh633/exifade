# CLAUDE.md — MetaScrub Project Rules

> Claude Code reads this file automatically. Follow it in every session.

## What this project is
**MetaScrub** is a photo privacy website. It shows people the hidden metadata in their photos (GPS location, camera serial number, owner name, dates, editing history, embedded thumbnails), gives a **privacy risk score**, and removes the metadata **losslessly**, entirely **inside the browser**. Photos are never uploaded anywhere.

The repo also contains a small **Python CLI** that uses the same risk rules, for batch cleaning folders.

Full plan: `docs/PROJECT_PLAN.md`. Current step instructions: `docs/build-log/steps/`. Step reports: `docs/build-log/reports/`.

## How we work (step-by-step workflow)
The project is built in **steps**. Step files are written outside Claude Code (by my planning assistant) and added to `docs/build-log/steps/` one at a time. Each step is done in a **fresh Claude Code chat**.

At the start of every chat:
1. Read this file, `docs/PROJECT_PLAN.md` and `docs/PROGRESS.md`.
2. Read the latest reports in `docs/build-log/reports/`, so you know what earlier steps did.
3. Do **only** the step file I name. Don't start the next step on your own.

At the end of every step:
1. Run all tests (`npm test` in `web/`, `pytest` in `cli/` once they exist). They must pass.
2. Check every item in the step's **Acceptance criteria**.
3. Update `docs/PROGRESS.md` (a short summary per step).
4. **Write the step report** `docs/build-log/reports/STEP_XX_REPORT.md` using the template in `docs/build-log/reports/REPORT_TEMPLATE.md`. Fill in every section, and be honest about anything unfinished or changed. I give this report to my planning assistant to get the next step.
5. Suggest a commit message in Conventional Commits style (`feat:`, `fix:`, `test:`, `docs:`, `chore:`).

If something in a step file is wrong or impossible, **stop and explain**. Don't silently change the design. If you had to deviate, record it in the report's "Deviations" section.

## Golden rules (never break these)
- **No uploads, ever.** The web app must never send image data or metadata to any server. No `fetch`/XHR with file data. No analytics, no trackers, no CDN scripts. All libraries are installed with npm and bundled.
- The only allowed external request is **OpenStreetMap map tiles**, and only after the user clicks "Show on map" (opt-in).
- **Lossless cleaning first.** JPEG, PNG and WebP are cleaned by editing the file's bytes, not by re-encoding. Canvas re-encoding is only a fallback, and the UI must tell the user when it's used.
- **Never trust input files.** Every parser must handle truncated, corrupt or malicious files without crashing or freezing (bounds-check every read, cap loops, enforce size limits).
- **Always verify.** After cleaning, re-read the cleaned file and confirm that no sensitive metadata remains.
- Risk rules live in **one place**: `shared/rules.json`. Web and CLI both read it.
- Test fixtures use **fake data only** (fake names, fake serial numbers, GPS of a public landmark).

## Tech stack
| Part | Choice |
|------|--------|
| Web app | Vite + vanilla JavaScript (ES modules), no framework |
| Styling | Plain CSS with CSS variables (light/dark) |
| Metadata reading | `exifr` (npm) |
| Map | `leaflet` (npm) + OpenStreetMap tiles, opt-in |
| ZIP download | `jszip` (npm) |
| Web tests | `vitest` (+ `jsdom` where needed) |
| Lint/format | ESLint + Prettier |
| CLI | Python 3.10+, `Pillow`, `typer`, `rich` |
| CLI tests | `pytest` |
| Fixtures | Python script using `Pillow` + `piexif` |
| CI/CD | GitHub Actions → GitHub Pages |

## Repo layout (target)
```
metascrub/
├── CLAUDE.md
├── README.md
├── LICENSE                 (MIT)
├── SECURITY.md
├── docs/
│   ├── PROJECT_PLAN.md
│   ├── PROGRESS.md
│   ├── ARCHITECTURE.md
│   └── build-log/
│       ├── steps/STEP_XX_*.md       (one task file per step)
│       └── reports/STEP_XX_REPORT.md (written by Claude Code after each step)
├── shared/
│   └── rules.json          (privacy risk rules, used by web + CLI)
├── fixtures/
│   ├── generate_fixtures.py
│   └── images/             (generated test images, committed)
├── web/
│   ├── index.html
│   ├── vite.config.js
│   ├── package.json
│   ├── src/
│   │   ├── main.js
│   │   ├── styles/
│   │   ├── core/           (pure logic, no DOM: reader, risk, strip/*, verify)
│   │   └── ui/             (DOM code only)
│   └── tests/
├── cli/
│   ├── pyproject.toml
│   ├── metascrub_cli/
│   └── tests/
└── .github/workflows/
    ├── ci.yml
    └── deploy.yml
```

## Code style
- `web/src/core/` must be **pure functions** that take `Uint8Array` / `ArrayBuffer` and return data. No DOM there, so it's easy to test.
- `web/src/ui/` only handles the page. It calls `core/`.
- Small functions, clear names, JSDoc comments on exported functions.
- Python: type hints, docstrings, `ruff` for lint.
- Comments explain **why**, not what.
- Never commit secrets. There are no API keys in this project, and it should stay that way.
