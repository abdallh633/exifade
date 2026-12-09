# Step 10 — Launch: GitHub Pages, Documentation & Release v1.0.0

## Goal
Put MetaScrub live at `https://abdallh633.github.io/metascrub/`, write the documentation that recruiters and reviewers read first, and release v1.0.0.
The deploy must only happen when all tests pass.

## Context from Step 09 (read the report)
- 656 web tests, 8 e2e, 392 CLI. Lighthouse 100 ×4. Strict meta CSP (`web/csp.config.js`), with no loosening.
- Missing (this step): `SECURITY.md`, `docs/ARCHITECTURE.md`, the deploy workflow, the full README
- `og:url`, canonical and `og:image` already point to `https://abdallh633.github.io/metascrub/`
- Version is `0.9.0` in `web/package.json`. The CLI is `0.1.0`.
- `.claude/launch.json` is local tooling and must stay out of git
- The meta-CSP limits (no `frame-ancestors`/reporting/sandbox; no custom headers on Pages) go into `SECURITY.md`
- Trusted Types was tried and left out (it blocks `new Worker(url)` and Leaflet's `innerHTML`)

## Tasks

### 1. Housekeeping
- Add `.claude/` to `.gitignore`. Confirm `docs/security-notes/` is still ignored.
- `robots.txt`: keep it, with a comment in `ARCHITECTURE.md` that project sites can't use it (it's harmless)
- Move the build process docs: move `docs/steps/` and `docs/reports/` into `docs/build-log/` (with `git mv`, to keep the history), and add `docs/build-log/README.md`:
  "MetaScrub was built step by step with Claude Code as an AI pair-programmer. Each step started from a written plan (`steps/`) and ended with a report (`reports/`) describing what was built, how it was verified, and any deviations. I reviewed each step, ran the checks, and planned the next one."
  - Update the paths in `CLAUDE.md` and `docs/PROGRESS.md`
  - (Being open about AI-assisted development is honest and increasingly expected. The tests, parity checks and reports show the work was verified, not just generated.)

### 2. Deploy job — in `.github/workflows/ci.yml`
- Add a job `deploy`:
  - `needs: [web, cli, e2e]`
  - `if: github.event_name == 'push' && github.ref == 'refs/heads/main'`
  - `permissions` at job level only: `contents: read`, `pages: write`, `id-token: write` (the rest of the workflow keeps read-only defaults; add a top-level `permissions: contents: read` if it isn't there)
  - `environment: { name: github-pages, url: ${{ steps.deployment.outputs.page_url }} }`
  - `concurrency: { group: pages, cancel-in-progress: false }`
  - Steps: checkout → setup-node → `npm ci` → `npm run build` (in `web/`) → `actions/configure-pages` → `actions/upload-pages-artifact` (path `web/dist`) → `actions/deploy-pages` (id `deployment`)
  - Use the current major versions of these actions (check them on GitHub, as in Step 03), and pin them like the other actions
- Add `workflow_dispatch` to the workflow triggers, so I can redeploy by hand
- Post-deploy smoke test: a job `smoke` (`needs: deploy`) that runs a small Playwright spec `web/e2e/live.spec.js` against `${{ needs.deploy.outputs.page_url }}` (pass it in as `BASE_URL`):
  - the page loads, the CSP meta is present, the title is right
  - "Try a sample" → CRITICAL badge → Clean → "Verified clean"
  - no console errors, no CSP violations, no requests to other origins
  - Retry the first navigation a few times (Pages can take ~1 minute to serve a new build)
  - This spec must be excluded from the normal `npm run e2e` (separate config or project, only run with `npm run e2e:live`)

### 3. Version 1.0.0
- `web/package.json` → `1.0.0` (the footer shows it). CLI `pyproject.toml` + `metascrub_cli/__init__.py` → `1.0.0`. Update any test that checks the version string.
- `CHANGELOG.md` (Keep a Changelog format), 1.0.0 — 2026-12-XX with Added sections for: Web app, Lossless cleaning, Verification, CLI, Security, Testing
- `docs/RELEASE_NOTES_v1.0.0.md`: the text I'll paste into the GitHub Release (short intro, highlights, live link, CLI install, checks summary)

### 4. README.md (the most important file — rewrite completely)
Structure:
1. Logo + "MetaScrub" + one line: "See what your photos secretly reveal, and remove it. 100% in your browser."
2. Badges: CI (the workflow badge), "Live demo" (links to the site), License MIT, Lighthouse 100, "No tracking"
3. 🔗 Live demo: a big link + `docs/screenshots/result-critical.png`
4. Why it matters: 4 bullets (location, serial, hidden thumbnail, hidden trailer data), with `hidden-thumbnail.png`
5. Features: a short list (web + CLI)
6. How it works:
   - a Mermaid diagram of the data flow: File → Worker (reader → risk → strip → verify) → Download, with "no network" marked
   - one paragraph on lossless cleaning vs re-encoding, and a link to `docs/FORMAT_NOTES.md`
7. Privacy by design: no uploads; strict CSP (`connect-src 'self'`, no external hosts); the opt-in map; e2e tests that fail on any foreign request or request body. Include `network-empty.png`.
8. Security engineering highlights (this section is for interviewers), each with 1–2 lines:
   - magic-byte file detection (never trust the extension)
   - bounds-checked, loop-capped parsers for JPEG/PNG/WebP
   - fuzz testing (500-round mutation tests on reader and stripper). It found a third-party parser that could stall for over a second on crafted EXIF counts; a structure guard (`sanitizeTiff`) cut the worst case to a few milliseconds. Describe this generally only, with no reproduction details, since that issue hasn't been reported to the library yet.
   - verification after cleaning (re-read + risk rules)
   - independent pixel proof (Pillow decodes original vs cleaned)
   - hidden data most cleaners miss (JFXX thumbnails, MPF, trailer/motion-photo data)
   - zip-bomb caps, XML-bomb protection (`defusedxml`), no `innerHTML` (lint-enforced), `npm audit`/`pip-audit`, Dependabot
   - two implementations, proven identical (JS and Python parity in CI)
9. CLI: install (`pipx install "git+https://github.com/abdallh633/metascrub.git#subdirectory=cli"`, and test that this command really works), the commands, example output, exit codes, the pre-commit example (link to `cli/README.md`)
10. Run locally: web (`cd web && npm ci && npm run dev`), tests (`npm test`, `npm run e2e`, `pytest cli`)
11. Project structure: a short tree
12. Limitations (honest):
    - can't remove what's visible in the image
    - HEIC/AVIF/GIF/TIFF only by re-encoding, and only if the browser can decode them
    - extended XMP not merged
    - meta-CSP limits on GitHub Pages
13. Roadmap: selective removal (keep date, remove GPS), PWA/offline install, Arabic UI (RTL), more formats
14. Built with AI assistance: 2–3 sentences + a link to `docs/build-log/`
15. License + author: Abdellah Mohamed, LinkedIn link

- Every screenshot uses a relative path and has alt text. Keep it scannable.
- Check that the Mermaid diagram renders on GitHub (correct ```` ```mermaid ```` syntax, no unsupported features)

### 5. `docs/ARCHITECTURE.md`
- Module map (web core / ui / worker / CLI), the data flow, the worker protocol, the shared rules + parity mechanism (export scripts → committed files → CI diff checks), the test layers (unit, fuzz, parity, pixel, e2e, live smoke), and the key design decisions with their reasons:
  - no backend
  - lossless first
  - allowlist for PNG
  - APP14 kept
  - orientation-only EXIF
  - theme-init.js instead of inline script
  - why Trusted Types was left out

### 6. `SECURITY.md`
- Reporting: use GitHub's private vulnerability reporting (no personal email in the file). Tell me in the report how to switch it on: Settings → Security → Private vulnerability reporting.
- Threat model:
  - Protects against: metadata leaks in shared photos; malicious image files attacking the parser (DoS, injection into the page)
  - Doesn't protect against: visible content in the image; a compromised browser or device; a malicious fork or a copy hosted elsewhere
- Hardening summary
- The meta-CSP limitations (from the Step 09 report)
- Supported versions: 1.x

### 7. Other files
- `CONTRIBUTING.md` (short: how to run the tests, the regenerate commands for the fixtures/parity files, the commit style)
- `.github/ISSUE_TEMPLATE/bug_report.md`, with a warning: "Never attach a photo with real personal metadata."
- `cli/README.md`: check the install command and version

### 8. Private material (git-ignored, NOT committed)
Create a git-ignored folder `private/` (add it to `.gitignore`) containing:
- `private/LINKEDIN_POST.md`: a LinkedIn post (~150–200 words):
  - hook ("Your photos may be telling strangers where you live.")
  - what I built and the privacy-by-design point
  - 3 technical highlights
  - the live link + GitHub link
  - 4–5 hashtags
  - plus a shorter alternative version
- `private/CV_LINES.md`: 2–3 versions of a CV project bullet (one line, two lines, detailed), e.g. "MetaScrub: client-side photo privacy tool that detects and losslessly removes metadata (GPS, serial numbers, hidden thumbnails, trailer data); hand-written JPEG/PNG/WebP parsers with fuzz testing, strict CSP, Playwright e2e proving zero uploads, and a Python CLI proven byte-identical to the web engine. [live link]"
- `private/INTERVIEW_PREP.md`: 15 likely interview questions about this project, with short answers in plain English. Cover:
  - how lossless JPEG stripping works
  - why client-side
  - what CSP `connect-src` does
  - how fuzzing found the slow-parser issue
  - what parity testing proves
  - the hidden thumbnail risk
  - why keep orientation/ICC
  - what you'd do with a backend
  - the limitations
  - "how did you use AI, and how did you verify its work?"

### 9. Final checks (before the report)
- All tests: web, CLI, e2e; lint/format; the parity/export diff checks; `npm audit`; `pip-audit`
- `npm run build` → the `dist/index.html` has the CSP and the version `1.0.0`
- The `pipx install "git+https://…#subdirectory=cli"` command: test it after the push (it needs the code on GitHub). If it can't be tested yet, write the exact command for me to run.

## Acceptance criteria
- [ ] The workflow has `deploy` (needs all test jobs, main only, job-level permissions) and `smoke`; `npm run e2e` doesn't run the live spec
- [ ] Version 1.0.0 everywhere; `CHANGELOG.md` and release notes written
- [ ] README, ARCHITECTURE, SECURITY, CONTRIBUTING and the issue template written; images and Mermaid render (check with a Markdown preview)
- [ ] `docs/build-log/` with its README; paths updated
- [ ] The `private/` files written and git-ignored (`git status` doesn't show them)
- [ ] All tests and checks pass locally
- [ ] A list of the manual steps for me at the top of the report (Pages setting, private vulnerability reporting, repo description/topics, release, pipx test)
- [ ] `docs/PROGRESS.md` updated, `docs/build-log/reports/STEP_10_REPORT.md` written

## Commit
`docs: v1.0.0 readme, architecture, security policy, changelog and github pages deployment`
