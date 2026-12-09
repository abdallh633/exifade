# Step 10 Report — Launch: GitHub Pages, Documentation & Release v1.0.0

> Written by Claude Code at the end of the step. The user gives this file to the planning assistant to get the next step.

## ✋ Your manual steps (in this order)

1. **Commit and push** (I didn't commit). Check that `private/` and `.claude/` don't show up:
   ```powershell
   git status
   git add .
   git commit -m "docs: v1.0.0 readme, architecture, security policy, changelog and github pages deployment"
   git push
   ```
2. **Watch Actions:** web + cli → e2e → deploy → smoke, all green. Then open
   <https://abdallh633.github.io/metascrub/>: try the sample, clean, download, and open it on
   your phone.
3. **GitHub Pages:** already done by me via the API (Settings → Pages → Source: **GitHub
   Actions**). Nothing to do; check that it shows "GitHub Actions" there.
4. **Private vulnerability reporting:** Settings → Security (left menu: "Advanced Security"
   or "Code security") → **Private vulnerability reporting → Enable**. `SECURITY.md` and the
   issue-template link depend on it.
5. **Repo About box** (⚙️ next to "About" on the repo page):
   - Description: `See what your photos secretly reveal, and remove it. 100% in your browser.`
   - Website: `https://abdallh633.github.io/metascrub/`
   - Topics: `privacy` `exif` `metadata` `cybersecurity` `security-tools` `javascript` `python` `opsec` `osint`
6. **Release:** Releases → Draft a new release → tag `v1.0.0` (target `main`) → title
   `MetaScrub v1.0.0` → paste `docs/RELEASE_NOTES_v1.0.0.md` → Publish.
7. **pipx test after the push** (it installs from GitHub, so it should now say 1.0.0):
   ```powershell
   pipx install "git+https://github.com/abdallh633/metascrub.git#subdirectory=cli"
   metascrub version
   ```
   (If pipx isn't installed: `python -m pip install --user pipx`, then `python -m pipx ensurepath`
   and open a new terminal. If you already installed it, use `pipx reinstall metascrub-cli`.)
8. **Pin the repo** on your profile (Profile → Customize your pins).

## 1. Status
- Overall: ✅ Complete (the live deploy and smoke run happen when you push, see the manual steps)
- Date: 2026-12-09

## 2. What was built
- **Housekeeping**
  - `.gitignore`: added `.claude/` and `private/`. `docs/security-notes/` is confirmed still ignored (`git check-ignore`).
  - `docs/steps/` and `docs/reports/` were moved to `docs/build-log/steps/` and `docs/build-log/reports/` with `git mv`, so the history is kept.
  - `docs/build-log/README.md` has the text you gave, plus a table linking every plan and report.
  - Updated the paths in `CLAUDE.md` (workflow text and repo tree), `docs/PROGRESS.md`, and two code comments (`web/src/core/fieldKeys.js`, `web/tests/risk.test.js`).
  - `robots.txt` is kept; `ARCHITECTURE.md` explains that project sites can't use it.
- **GitHub Pages** is switched on via the API (`build_type: workflow`). The URL is `https://abdallh633.github.io/metascrub/` and HTTPS is enforced.
- **Deploy job** (`.github/workflows/ci.yml`)
  - Needs `[web, cli, e2e]` and runs on `refs/heads/main` only, for `push` or `workflow_dispatch` (see §6).
  - Job-level permissions: `contents: read`, `pages: write`, `id-token: write`. The workflow default stays `contents: read`.
  - `environment: github-pages` with the deployment URL; `concurrency: pages`, no cancelling.
  - Steps: checkout@v7 → setup-node@v7 → `npm ci` → `npm run build` → `configure-pages@v6` → `upload-pages-artifact@v5` (`web/dist`) → `deploy-pages@v5` (id `deployment`).
  - Versions are the latest majors checked on GitHub today: configure-pages v6.0.0, upload-pages-artifact v5.0.0, deploy-pages v5.0.1. They are pinned to the major tag, like the other actions.
  - The job exposes `outputs.page_url`.
  - `workflow_dispatch` was added to the workflow triggers.
- **Smoke job** (`needs: deploy`)
  - Installs Chromium and runs `npm run e2e:live` with `BASE_URL: ${{ needs.deploy.outputs.page_url }}`, and uploads the report on failure.
  - `web/playwright.live.config.js` runs only `e2e/live.spec.js`, with no local server. `playwright.config.js` has `testIgnore: 'live.spec.js'`, so `npm run e2e` still runs exactly 8 tests.
  - `web/e2e/live.spec.js` reuses the guard (it fails on any CSP violation, console error or foreign request).
  - It retries the first navigation up to 12 × 15 s, with a cache-busting `?v=`, **until the footer shows the version from `package.json`**. That proves the new build is being served, not an old cached one.
  - It then checks the title, the CSP meta (`default-src 'none'`, `connect-src 'self'`) and sample → CRITICAL → Clean → "Verified clean", and calls `expectNoUploads()`.
  - Tested locally against a production preview with `BASE_URL=http://localhost:4176/metascrub`: it passes.
- **Version 1.0.0**
  - `web/package.json` (+ lock file), `cli/pyproject.toml` and `cli/metascrub_cli/__init__.py`. The built footer shows `v1.0.0`.
  - New CLI test `test_versions_are_in_step`: the package, pyproject and web versions must all be `1.0.0`.
  - `test_version_command_prints_version` now checks the exact output.
- **Changelog and release notes**
  - `CHANGELOG.md`: Keep a Changelog 1.1.0 format, `[1.0.0] — 2026-12-09`, with Added sections for Web app, Lossless cleaning, Verification, CLI, Security and Testing.
  - `docs/RELEASE_NOTES_v1.0.0.md`: intro, live link, highlights, CLI install, checks.
- **README.md**, rewritten in the step's 15-section order:
  - logo, one-liner and 5 badges (CI, Live demo, MIT, Lighthouse 100, No tracking)
  - live demo + `result-critical.png`; why it matters + `hidden-thumbnail.png`; features
  - a Mermaid data-flow diagram ("no network requests"), the lossless explanation and a link to FORMAT_NOTES
  - privacy by design + `network-empty.png`; 8 security highlights (the fuzz finding described generally only)
  - CLI (pipx, commands, example output, exit codes, link to `cli/README.md`); run locally; structure; limitations; roadmap; AI assistance; license and author
- **`docs/ARCHITECTURE.md`**: the module map (core, UI, CLI), a data-flow diagram, the worker protocol table, shared rules and the parity mechanism, test layers, and the decisions (no backend, lossless first, PNG allowlist, APP14 kept, orientation-only EXIF, theme-init.js, Trusted Types left out, meta CSP, robots.txt).
- **`SECURITY.md`**: supported versions (1.x); reporting via GitHub private vulnerability reporting (no email); the threat model (protects against / doesn't); the hardening summary with the full CSP; the meta-CSP limits (frame-ancestors, reporting, sandbox, placement) and why Trusted Types is left out.
- **Other files**
  - `CONTRIBUTING.md`: ground rules, setup and tests, a table of regenerate commands, commit style.
  - `.github/ISSUE_TEMPLATE/bug_report.md` with the "Never attach a photo with real personal metadata" warning, plus `config.yml` pointing security reports to the private advisory form.
  - `cli/README.md`: the pipx-from-GitHub install command and the 1.0.0 version.
- **Private files** (git-ignored, not committed): `private/LINKEDIN_POST.md` (a ~190-word post plus a short version), `private/CV_LINES.md` (one line, two lines, detailed), `private/INTERVIEW_PREP.md` (15 questions with answers covering every topic in the list).
- **Fix (a Step 09 defect):** `web/src/core/reader.js` had 5 raw NUL bytes in a doc comment. My Part A edit had written `\0` as a real NUL character, so git treated the file as binary.
  - They are now the text `\0` again, as in Step 08. It was comment-only, so behaviour didn't change.
  - All other tracked text files were scanned: no NUL bytes.

## 3. Files created or changed
| File | What it does |
|------|--------------|
| `.github/workflows/ci.yml` | `workflow_dispatch`; `deploy` and `smoke` jobs |
| `web/playwright.live.config.js`, `web/e2e/live.spec.js` (new) | Live smoke test (`npm run e2e:live`) |
| `web/playwright.config.js` | `testIgnore: 'live.spec.js'` |
| `web/package.json`, `package-lock.json` | 1.0.0; `e2e:live` script |
| `web/eslint.config.js` | Node globals for the live config |
| `cli/pyproject.toml`, `cli/metascrub_cli/__init__.py` | 1.0.0 |
| `cli/tests/test_smoke.py` | Exact version output; versions in step |
| `cli/README.md` | pipx-from-GitHub install, version |
| `README.md` | Rewritten |
| `CHANGELOG.md`, `SECURITY.md`, `CONTRIBUTING.md` (new) | Project docs |
| `docs/ARCHITECTURE.md`, `docs/RELEASE_NOTES_v1.0.0.md` (new) | Architecture; release text |
| `.github/ISSUE_TEMPLATE/bug_report.md`, `config.yml` (new) | Bug template; private security link |
| `docs/build-log/README.md` (new); `docs/build-log/steps/*`, `docs/build-log/reports/*` (moved) | Build log |
| `docs/build-log/steps/STEP_10_launch.md` (new) | This step's file (from your paste) |
| `CLAUDE.md`, `docs/PROGRESS.md`, `web/src/core/fieldKeys.js`, `web/tests/risk.test.js` | New build-log paths |
| `web/src/core/reader.js` | NUL bytes in a comment → `\0` text |
| `.gitignore` | `.claude/`, `private/` |
| `private/*.md` (git-ignored) | LinkedIn post, CV lines, interview prep |

## 4. Acceptance criteria
- [x] **The workflow has `deploy` (needs all test jobs, main only, job-level permissions) and `smoke`; `npm run e2e` doesn't run the live spec.** Checked by parsing the YAML (job graph, permissions, `if`). `npx playwright test --list` shows 8 tests; the live config lists only `live.spec.js`.
- [x] **Version 1.0.0 everywhere; `CHANGELOG.md` and release notes written.** `metascrub version` → `metascrub 1.0.0`, the built footer is `v1.0.0`, and the version test passes.
- [x] **README, ARCHITECTURE, SECURITY, CONTRIBUTING and the issue template written; images and Mermaid render.**
  - Both Mermaid blocks were rendered with mermaid 11 in Chromium without errors, and I looked at the PNGs.
  - Every relative link and image path in the new docs resolves to a real file (scripted check).
  - I didn't view the pages in GitHub's own preview; check the README on GitHub after the push.
- [x] **`docs/build-log/` with its README; paths updated.** Moved with `git mv`; no old `docs/steps` / `docs/reports` paths are left outside the build log.
- [x] **The `private/` files written and git-ignored.** `git status` doesn't show `private/` or `.claude/`.
- [x] **All tests and checks pass locally** (§5).
- [x] **A list of the manual steps at the top of the report.**
- [x] **`docs/PROGRESS.md` updated, `docs/build-log/reports/STEP_10_REPORT.md` written.**

## 5. Test results
- Web tests: **656 passed / 0 failed** (`npm test`, 33 files)
- E2E: **8 passed / 0 failed** (`npm run e2e`)
- Live smoke: **1 passed** against a local production preview (`BASE_URL=http://localhost:4176/metascrub npm run e2e:live`). The real run happens in CI after the deploy.
- CLI tests: **393 passed / 0 failed** (`pytest cli`; +1 version test)
- Lint and format: ESLint, Prettier, ruff check/format, `sync_rules.py --check`: all clean
- Parity and exports: re-running `export-stripped`, `export-risk` and `export-tag-names` → no changes
- Build: OK. `dist/index.html` has the CSP meta, and the bundle shows `v1.0.0`.
- `npm audit --omit=dev`: `found 0 vulnerabilities`. `pip-audit --skip-editable`: `No known vulnerabilities found`.
- **pipx:** in an isolated pipx (throwaway venv, `PIPX_HOME` in the scratchpad), `pipx install "git+https://github.com/abdallh633/metascrub.git#subdirectory=cli"` installed `metascrub-cli 0.1.0` from the current `main`. `metascrub scan fixtures/images/gps_full.jpg` printed CRITICAL 100/100 and exited 2. After you push, the same command gives 1.0.0 (manual step 7).

```
 Test Files  33 passed (33)
      Tests  656 passed (656)
  8 passed (28.0s)
393 passed in 12.26s
```

## 6. Deviations from the plan
- **The deploy condition also allows `workflow_dispatch`.** The step asked for `if: github.event_name == 'push' && …`, but also for `workflow_dispatch` "so I can redeploy by hand". With the original condition a manual run would skip the deploy. So it is `(push || workflow_dispatch) && ref == main`: still main only, and still behind all test jobs.
- **I turned on GitHub Pages myself** through the GitHub API, because you asked me to do the setup steps on my own. The source is GitHub Actions.
- **`STEP_10_launch.md`** was written by me from your paste (into `docs/steps/` first, then moved with the folder).
- **Extra files:**
  - `.github/ISSUE_TEMPLATE/config.yml`, a link to the private security advisory form.
  - `docs/build-log/README.md` has a table of links in addition to your paragraph.
- **Step 09 defect fixed here:** the NUL bytes in `reader.js` (see §2).
- **The smoke test waits for the version**, not just any page. Without that, Pages could serve the previous build and the test would check stale code.

## 7. Important decisions and details for the next step
- **CI order:** `web` and `cli` → `e2e` (needs web) → `deploy` (needs web, cli, e2e; main only) → `smoke`. Pull requests and other branches run the tests but never deploy.
- **Redeploy by hand:** Actions → CI → "Run workflow" on `main`.
- **Live smoke locally:** `BASE_URL=https://abdallh633.github.io/metascrub/ npm run e2e:live` (the default `BASE_URL` is the live site).
- **The `github-pages` environment** was created by GitHub when Pages was enabled. By default it only accepts deployments from the default branch (`main`).
- **Release:** the tag `v1.0.0` doesn't exist yet. The CHANGELOG link `[1.0.0]` points to the release page and works once you publish it.
- **The build-log README links `reports/STEP_10_REPORT.md`** (this file).

## 8. Known issues / TODO
- The first real deploy and live smoke run happen after your push. If the smoke job fails because Pages is slow, re-run the job (it already waits up to 3 minutes).
- `robots.txt` has no effect on a project site (documented). A custom domain would make it work.
- The README badges for Lighthouse and "No tracking" are static shields.io images (the values are from Step 09's measurement).
- Private vulnerability reporting must be switched on by you (manual step 4). Until then, the "Report a vulnerability" button in `SECURITY.md` and the issue chooser won't appear.
- The fuzz finding in a third-party parser is still unreported to the library. The docs describe it generally only, and the details stay in the git-ignored `docs/security-notes/`.

## 9. Current project tree
```
metascrub/
├── .github/
│   ├── dependabot.yml
│   ├── ISSUE_TEMPLATE/ (bug_report.md, config.yml)
│   └── workflows/ci.yml          (web, cli, e2e, deploy, smoke)
├── CHANGELOG.md, CLAUDE.md, CONTRIBUTING.md, LICENSE, README.md, SECURITY.md
├── cli/ (README.md, pyproject.toml, metascrub_cli/, scripts/, tests/)
├── docs/
│   ├── ARCHITECTURE.md, FORMAT_NOTES.md, PROGRESS.md, PROJECT_PLAN.md
│   ├── RELEASE_NOTES_v1.0.0.md
│   ├── build-log/ (README.md, steps/STEP_01…10, reports/REPORT_TEMPLATE.md + STEP_01…10)
│   └── screenshots/ (13 PNGs)
├── fixtures/ (generate_fixtures.py, expected*.json, images/, stripped/)
├── shared/ (RULES.md, rules.json, rules.schema.json)
├── web/
│   ├── index.html, package.json, vite.config.js, csp.config.js, eslint.config.js
│   ├── playwright.config.js, playwright.live.config.js, screenshots.config.js
│   ├── e2e/ (app.spec.js, fixtures.js, live.spec.js)
│   ├── public/, scripts/, screenshots/, src/ (core/, ui/, styles/, main.js), tests/
└── (git-ignored: private/, .claude/, docs/security-notes/)
```

## 10. Versions
- MetaScrub web **1.0.0**, CLI **1.0.0**
- Node v26.14.0, npm 11.21.3; vite 8.4.1, vitest 5.1.2, exifr 7.1.3, leaflet 1.9.4, jszip 3.10.2, @playwright/test 1.65.2, @axe-core/playwright 4.14.1
- Python 3.12.10, Pillow 13.0.0, typer 0.29.3, rich 15.0.0, defusedxml 0.7.1, pip-audit 2.10.1
- GitHub Actions: checkout@v7, setup-node@v7, setup-python@v7, upload-artifact@v7, configure-pages@v6, upload-pages-artifact@v5, deploy-pages@v5

## 11. Suggested commit message
`docs: v1.0.0 readme, architecture, security policy, changelog and github pages deployment`
