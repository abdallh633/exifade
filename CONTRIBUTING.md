# Contributing

Thanks for helping! Bug reports, ideas and pull requests are welcome.

## Ground rules

- **No uploads, ever.** The web app must not send image data or metadata anywhere. No
  analytics, trackers or CDN scripts: every library is installed with npm and bundled.
- **Lossless first.** JPEG, PNG and WebP are cleaned by editing bytes, not by re-encoding.
- **Never trust input.** Every parser must survive truncated, corrupt and malicious files
  (bounds-check every read, cap every loop).
- **Fake data only** in test files. Never commit a photo with real personal metadata.
- Risk rules live in one place: `shared/rules.json` (the algorithm is in `shared/RULES.md`).

## Setup and tests

```bash
# Website (Node 20+)
cd web
npm ci
npm run dev        # http://localhost:5173/metascrub/
npm test           # Vitest unit, fuzz and fixture tests
npm run lint       # ESLint (also bans innerHTML and other HTML sinks in src/)
npx prettier --check .
npx playwright install chromium   # once
npm run e2e        # Playwright on the production build (CSP on)

# CLI (Python 3.10+), from the repo root
pip install -e "cli[dev]"
pytest cli
ruff check cli fixtures && ruff format --check cli fixtures
```

## Regenerating generated files

Some files are generated and committed. CI fails if they're stale, so regenerate them when
you change the code they come from:

| When you change… | Run | Updates |
|------------------|-----|---------|
| `fixtures/generate_fixtures.py` | `python fixtures/generate_fixtures.py` (needs `Pillow` + `piexif`) | `fixtures/images/`, `fixtures/expected.json` |
| the web reader, risk engine or rules | `npm run export-risk` (in `web/`) | `fixtures/expected_risk.json` |
| the web strippers | `npm run export-stripped` | `fixtures/stripped/` |
| the exifr version | `npm run export-tag-names` | `cli/metascrub_cli/data/tag_names.json` |
| `shared/rules.json` | `python cli/scripts/sync_rules.py` | the CLI's packaged copy of the rules |
| the logo | `npm run make-icons` | `web/public/apple-touch-icon.png` |
| the look of the site | `npm run screenshots` | `docs/screenshots/`, `web/public/og-image.png` |

The CLI must give the same results as the website: after changing the engine on one side,
port the change to the other and run both test suites.

## Commits and pull requests

- [Conventional Commits](https://www.conventionalcommits.org/): `feat:`, `fix:`, `test:`,
  `docs:`, `chore:`, e.g. `fix: keep the ICC profile in progressive JPEGs`.
- One topic per pull request, with tests. CI (web, CLI, e2e) must be green.
- Update `CHANGELOG.md` for anything a user would notice.
