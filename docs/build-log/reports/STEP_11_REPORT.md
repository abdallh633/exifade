# Step 11 Report — Cloudflare Pages, Real Security Headers, SEO Basics (and a new name: Exifade)

> Written by Claude Code at the end of the step. The user gives this file to the planning assistant to get the next step.

## ⚠️ Your manual steps (do these in order)

Already done for you in this chat: Wrangler login (you clicked Allow), the Cloudflare Pages
project `exifade`, the first manual deploy, the GitHub repo rename to `abdallh633/exifade`, the
repo's Website field, and the small `abdallh633/metascrub` redirect repo with its Pages on.

1. **Create the Cloudflare API token** (never paste it into a chat):
   1. Open <https://dash.cloudflare.com/profile/api-tokens> (My Profile → API Tokens).
   2. **Create Token** → at the bottom, **Custom token → Get started**.
   3. Token name: `exifade github actions`.
   4. Permissions: **Account** · **Cloudflare Pages** · **Edit** (only this one row).
   5. Account Resources: **Include** · *your account* (`Abdallh.smba@gmail.com's Account`).
   6. Leave the rest, **Continue to summary → Create Token**, and keep the page open (the token
      is shown only once).
2. **Find your Account ID:** in the Cloudflare dashboard open **Workers & Pages**. The
   **Account ID** is in the right-hand column (click to copy). It's also the long hex part of
   the dashboard URL: `dash.cloudflare.com/<account id>/…`.
3. **Add the two GitHub secrets:** <https://github.com/abdallh633/exifade/settings/secrets/actions>
   (repo → Settings → Secrets and variables → Actions) → **New repository secret**, twice:
   - Name `CLOUDFLARE_API_TOKEN`, value: the token from step 1.
   - Name `CLOUDFLARE_ACCOUNT_ID`, value: the ID from step 2.
4. **Commit and push** (message in section 11). Locally the remote already points to
   `https://github.com/abdallh633/exifade.git`.
5. **Check Actions** (<https://github.com/abdallh633/exifade/actions>): `web`, `cli`, `e2e` →
   `deploy` → `smoke` and `redirect`, all green. If `deploy` fails with "Add
   CLOUDFLARE_API_TOKEN …", a secret is missing or misspelt.
6. **Look at it:** <https://exifade.pages.dev/>. Then open the old link
   <https://abdallh633.github.io/metascrub/>; it should land on the new site.
7. **Lighthouse:** I couldn't run it on this PC this time (see section 5). Open
   <https://pagespeed.web.dev/>, paste `https://exifade.pages.dev/`, and check that all four
   scores are ≥ 95 on mobile and desktop.
8. **Later (after Step 12), search engines:**
   - **Google Search Console** → Add property → **URL prefix** → `https://exifade.pages.dev/`
     → **HTML file** method → download `googleXXXX.html` → put it in `web/public/` → commit and
     push → click **Verify** → **Sitemaps** → submit `sitemap.xml`.
   - **Bing Webmaster Tools** → **Import from Google Search Console** (easiest), or the XML
     file method: put `BingSiteAuth.xml` in `web/public/`, push, verify.
   - Both files are copied to the site as-is (anything in `web/public/` is). No codes were
     added in this step.
9. **Optional cleanups:**
   - Cloudflare → Workers & Pages → `exifade` → Deployments: the preview `nel-test` deployment
     (used to test a header, noindexed by Cloudflare) can be deleted.
   - Wrangler also registered the workers.dev subdomain `metascrub-web` on your account when
     it briefly created a Worker (that Worker is deleted). It's harmless; you can leave it.
   - Enable GitHub 2FA if you haven't yet.

## 1. Status
- Overall: ✅ Complete, except Lighthouse not measured (tooling, see 5) and the CI deploy,
  which needs your two secrets (manual steps 1–5)
- Date: 2026-12-09

## 2. What was built
- **New name: Exifade** (your choice: "change the name everywhere, make it creative").
  `metascrub.pages.dev` was already taken by an unrelated site that is also called MetaScrub.
  I checked that "Exifade" is unused on PyPI, npm, GitHub, pages.dev, `.com`, `.app` and in a
  web search.
  - Renamed: the site and its copy, docs, the CLI command `exifade` / package `exifade_cli` /
    distribution `exifade-cli`, the npm package `exifade-web`, the localStorage keys
    (`exifade.theme`, `exifade.options.v1`), the ZIP name (`exifade_cleaned_….zip`), Vite plugin
    names, and the GitHub repo (`abdallh633/exifade`).
  - Kept: history (build log, `PROGRESS.md` before Step 11, the 1.0.0 changelog and release
    notes), and the text "MetaScrub test" drawn into the committed fixture images.
- **Cloudflare Pages:** classic Pages project `exifade` → <https://exifade.pages.dev/>, base
  path `/`.
- **One source of truth for the URL:** `web/site.config.js`.
- **Real HTTP security headers:** `dist/_headers`, generated from `web/csp.config.js`.
- **CI:** Cloudflare deploy, a header-checking smoke test, and a redirect job.
- **Old address:** redirect pages generated from the config.
- **SEO basics:** canonical/OG/Twitter tags, JSON-LD, `robots.txt`, `sitemap.xml`, and a
  search-friendly title and description.
- **Version 1.1.0** and the updated docs.

## 3. Files created or changed
| File | What it does |
|------|--------------|
| `web/site.config.js` (new) | `SITE_URL` `https://exifade.pages.dev/`, `BASE_PATH` `/`, `PROJECT_NAME` `exifade`, `OLD_URL` `https://abdallh633.github.io/metascrub/`, `REPO_URL`, `AUTHOR`, `SITE_TITLE`, `SITE_DESCRIPTION`, `PAGES` (`['']`), `siteUrl(path)` |
| `web/seo.config.js` (new) | `buildRobots()`, `buildSitemap(pages, date)`, `buildJsonLd()`, `scriptSafeJson()`, `headTags()`, `seoPlugin()` (fills `%SITE_TITLE%`/`%SITE_DESCRIPTION%`, injects head tags, emits `robots.txt` + `sitemap.xml`) |
| `web/csp.config.js` | + `CSP_HEADER`, `SECURITY_HEADERS`, `ASSET_HEADERS`, `HEADERS_LIMITS`, `buildHeadersFile()` (throws over 100 rules / 2,000 chars a line), `headersPlugin()` |
| `web/redirect.config.js` (new), `web/scripts/build-redirect.mjs` (new), `redirect-site/index.html` + `404.html` (new) | `npm run build:redirect`: meta refresh, canonical, `noindex`, visible link "MetaScrub is now Exifade. Exifade has moved to …", strict CSP meta, no JS |
| `web/vite.config.js` | `base: BASE_PATH`, plugins `cspPlugin, headersPlugin, seoPlugin` |
| `web/index.html` | Title/description placeholders; hard-coded canonical/OG URLs removed (injected at build); new name |
| `web/public/robots.txt` | Deleted (now generated) |
| `web/tests/siteFiles.test.js` (new) | 15 tests: config, `_headers` (every CSP directive + `frame-ancestors`, each header, no COEP/HSTS, NEL off, limits), robots, sitemap, JSON-LD, head tags, redirect pages (and the committed copies match) |
| `web/e2e/live.spec.js` | + test of the live headers on `/` and on a hashed `/assets/*.js` (values from `csp.config.js`) |
| `web/e2e/app.spec.js`, `web/tests/theme.test.js` | Paths for base `/` (the theme test still covers a non-root base with `/base/`) |
| `web/playwright.config.js`, `web/playwright.live.config.js` | `BASE_PATH` and `SITE_URL` from the config |
| `.github/workflows/ci.yml` | `web` also checks `redirect-site/`; `deploy` → Cloudflare (pinned `wrangler@4.172.1`, secret check, `environment: production`, `contents: read`); `smoke` uses `site_url`; new `redirect` job (GitHub Pages) |
| `cli/metascrub_cli/` → `cli/exifade_cli/` (git mv), `cli/pyproject.toml`, CLI tests | New package/command name, version 1.1.0 |
| `README.md`, `SECURITY.md`, `docs/ARCHITECTURE.md`, `CONTRIBUTING.md`, `CHANGELOG.md`, `CLAUDE.md`, `docs/PROJECT_PLAN.md`, `cli/README.md`, `shared/*`, `fixtures/README.md`, issue templates | New name and URL, real headers, hosting diagram, deploy secrets, 1.1.0 entry |
| `docs/screenshots/*.png`, `web/public/og-image.png` | Regenerated (`npm run screenshots`) with the new name; the look itself is unchanged |
| `docs/build-log/README.md`, `docs/PROGRESS.md` | Rename note, Step 11 entry |
| `private/*.md` (git-ignored) | LinkedIn post, CV lines and interview prep switched to Exifade + new links |
| **Outside the repo** | Cloudflare Pages project `exifade`; GitHub repo renamed; new public repo `abdallh633/metascrub` (README + the two redirect pages + `.nojekyll`, Pages from `main /`) |

## 4. Acceptance criteria
- [x] Manual deploy worked, and the real site URL is in `site.config.js`. The URL is `https://exifade.pages.dev/`, deployed with `wrangler pages deploy web/dist --project-name=exifade --branch=main`.
- [~] All unit, CLI and e2e tests pass with base `/`, and lint and build are clean. **Lighthouse was not measured**: the local Chromium wouldn't start for Lighthouse, and the PageSpeed API quota was used up. This step didn't change the look. The only head changes are tags (canonical, OG, JSON-LD) and the title and description, and Step 10 had 100 ×4. Please check it once at pagespeed.web.dev (manual step 7).
- [x] `dist/_headers`, `dist/sitemap.xml` and `dist/robots.txt` are generated correctly. `siteFiles.test.js` checks them, and they are live on the site.
- [x] The CI deploy, smoke and redirect jobs are written. The YAML parses, and the smoke test passes against the live site from this PC. The CI deploy runs once you add the secrets (manual steps 1–5).
- [x] `curl -I` output is pasted below.
- [x] The old URL redirects. `https://abdallh633.github.io/metascrub/` and a deep link (`/metascrub/some/old/link`) both serve `url=https://exifade.pages.dev/`; the `metascrub` repo serves them. This repo's own `github.io/exifade/` switches to the redirect on the first `redirect` job run.
- [x] Grep check: no stray old URLs. The remaining "metascrub" hits are all intentional: `OLD_URL`, the redirect pages and their config, the rename notes (README, CHANGELOG, SECURITY, ARCHITECTURE, CI comment, PROJECT_PLAN), the CHANGELOG 1.0.0 history, the build log, the old `PROGRESS.md` sections, `RELEASE_NOTES_v1.0.0.md`, and the "MetaScrub test" text drawn in the fixture images.
- [x] A numbered list of manual steps is at the top of this report.
- [x] `docs/PROGRESS.md` is updated and this report is written.

`curl -sI https://exifade.pages.dev/`. I removed the Date, CF-Ray, ETag, Alt-Svc and Connection lines.

```text
HTTP/1.1 200 OK
Content-Type: text/html; charset=utf-8
Access-Control-Allow-Origin: *
Cache-Control: public, max-age=0, must-revalidate
content-security-policy: default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob: data: https://tile.openstreetmap.org; connect-src 'self'; worker-src 'self'; font-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'; object-src 'none'; upgrade-insecure-requests; frame-ancestors 'none'
cross-origin-opener-policy: same-origin
cross-origin-resource-policy: same-origin
nel: {"max_age":0}
permissions-policy: camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()
referrer-policy: strict-origin-when-cross-origin
x-content-type-options: nosniff
x-frame-options: DENY
Server: cloudflare
```

`/assets/index-*.js`: `Cache-Control: public, max-age=31536000, immutable`, `x-content-type-options: nosniff`.

## 5. Test results
- Web tests: **671 passed** / 0 failed (`npm test`, 34 files; +15 new in `siteFiles.test.js`)
- E2E: **8 passed** (`npm run e2e`, base `/`, CSP guard at 0 violations with the JSON-LD block)
- Live smoke on the real site: **2 passed** (`npm run e2e:live`): sample → CRITICAL → clean → verified with nothing sent, and all security headers plus the immutable asset cache
- Live map (one-off headless check, not committed): **8 real OSM tiles returned 200** with the real headers, 0 console errors, and only two hosts contacted (`exifade.pages.dev` and `tile.openstreetmap.org`)
- CLI tests: **393 passed** (`pytest cli`); `exifade version` → `exifade 1.1.0`
- Lint: ESLint, Prettier, `ruff check` and `ruff format --check` are clean. `sync_rules --check` is OK, and the parity exports are unchanged.
- Build: OK. Main JS is 21.3 KB gzip.
- **Lighthouse: not measured.** Lighthouse 12.8.2 hung at "Navigating" (PROTOCOL_TIMEOUT) on Playwright's headless shell. The full Chromium wouldn't start (`spawn UNKNOWN`, Windows side-by-side error). The anonymous PageSpeed API quota was used up for the day.

## 6. Deviations from the plan
1. **New name and address.** `metascrub.pages.dev` belongs to someone else, so (your decision) the project is now **Exifade** at `exifade.pages.dev`. The rename covered the repo, the CLI and the docs. It also resets saved theme and options (new storage keys).
2. **Classic Pages via `--force`.** Wrangler 4.172 now sends `pages project create` to Cloudflare Workers. In this repo it then edited `package.json`, `vite.config.js` and the lockfile, added `wrangler.jsonc`, and deployed a Worker on a new `*.workers.dev` subdomain without asking. I undid all of those repo edits. With your OK I deleted that Worker and created the classic Pages project from an empty folder with `--force`. All later commands use `pages deploy`, which goes straight to Pages.
3. **Extra header `NEL: {"max_age":0}`.** Cloudflare adds Network Error Logging (`NEL` + `Report-To` → `a.nel.cloudflare.com`). Browsers would send failure reports to that host, which breaks the "only OSM, only after opt-in" rule. Detaching (`! Nel`) doesn't work, because the edge adds these after `_headers` is applied. Overriding with `max_age: 0` works, and Cloudflare then also drops `Report-To` (tested on a preview branch first).
4. **HSTS wording.** `pages.dev` doesn't send an HSTS header itself. HTTPS is enforced because the whole `.dev` TLD is HSTS-preloaded. SECURITY.md says that, instead of "pages.dev sends HSTS".
5. **Old address served by a second repo.** Renaming the repo moves its GitHub Pages to `/exifade/`, and GitHub doesn't redirect Pages after a rename. With your OK, the new public repo `abdallh633/metascrub` serves the same two redirect pages at the old address. Side effect: `github.com/abdallh633/metascrub` shows that tiny repo (which links to Exifade) instead of forwarding. The `redirect` CI job still runs as the step describes, publishing to this repo's own `github.io/exifade/`, so no stale copy of the app stays online there.
6. **Wrangler via pinned `npx` instead of `cloudflare/wrangler-action@v4`.** The step allowed either. An exact version (`wrangler@4.172.1`) runs with the deploy token and needs no third-party action. No `deployments: write`/`gitHubToken`, so the job keeps `contents: read`.
7. **Lighthouse not measured** (see 5).

## 7. Important decisions and details for the next step
- **Name:** Exifade. Repo `abdallh633/exifade`. Site `https://exifade.pages.dev/`. The local folder is still `C:\Users\abdal\Documents\metascrub` (harmless).
- **URLs** only from `web/site.config.js`. **Step 12 adds the guide paths to `PAGES`** (e.g. `'guides/'`, `'guides/what-is-exif-data/'`). The sitemap picks them up automatically.
- **`seoPlugin()` currently injects the home page's canonical/OG/JSON-LD into every HTML entry it transforms.** For the multi-page build in Step 12, make `headTags()` per page: take the path from `transformIndexHtml`'s `ctx.path`/`ctx.filename`, and give guides an `Article` and `BreadcrumbList` instead of the `WebApplication`.
- **Unknown paths return the home page with 200** (Pages treats a site without `404.html` as a single-page app). Step 12 could add a real `404.html` (it also stops `/_headers` showing the home page).
- `_headers` merges `/*` and `/assets/*`. Don't set the same header in both, because values are comma-joined (Cloudflare docs). Fonts in Step 12 live under `/assets/`, so they get the immutable cache.
- New fonts or icons: CSP `font-src 'self'` is already there. Adding a host means changing `CSP_DIRECTIVES`, which updates both the header and the meta tag.
- The live smoke compares every `SECURITY_HEADERS` value exactly, so changing a header means a redeploy before the smoke test turns green.
- CI deploy needs `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. Forks and PRs never deploy.

## 8. Known issues / TODO
- Lighthouse not measured this step (manual step 7).
- `Access-Control-Allow-Origin: *` is sent by Cloudflare Pages by default. It only lets other sites *read* public static files, which are public anyway. CORP `same-origin` stops them embedding the files. I left it as is.
- Soft 404s (see 7).
- Fixture images still have "MetaScrub test" drawn in their pixels. Changing that means regenerating every fixture plus the parity exports, for no gain.
- The preview deployment `nel-test.exifade.pages.dev` still exists (noindexed). You can delete it in the dashboard.

## 9. Current project tree
```
metascrub/            (repo: abdallh633/exifade)
├── .github/ (ISSUE_TEMPLATE/, dependabot.yml, workflows/ci.yml)
├── CHANGELOG.md  CLAUDE.md  CONTRIBUTING.md  LICENSE  README.md  SECURITY.md  ruff.toml
├── cli/
│   ├── README.md  pyproject.toml
│   ├── exifade_cli/ (main.py, reader.py, risk.py, scan.py, strip/, data/, …)
│   ├── scripts/sync_rules.py
│   └── tests/
├── docs/
│   ├── ARCHITECTURE.md  FORMAT_NOTES.md  PROGRESS.md  PROJECT_PLAN.md  RELEASE_NOTES_v1.0.0.md
│   ├── build-log/ (README.md, steps/, reports/)
│   └── screenshots/
├── fixtures/ (generate_fixtures.py, images/, stripped/, expected*.json, README.md)
├── redirect-site/ (index.html, 404.html)
├── shared/ (rules.json, rules.schema.json, RULES.md)
└── web/
    ├── index.html  package.json  vite.config.js
    ├── site.config.js  seo.config.js  csp.config.js  redirect.config.js
    ├── playwright.config.js  playwright.live.config.js  screenshots.config.js  eslint.config.js
    ├── e2e/  screenshots/  scripts/  tests/
    ├── public/ (favicon.svg, apple-touch-icon.png, og-image.png, sample.jpg, theme-init.js)
    └── src/ (main.js, core/, ui/, styles/)
```

## 10. Versions
Node v26.14.0, npm 11.21.3, Python 3.12.10. vite 8.4.1, vitest 5.1.2, exifr 7.1.3, leaflet 1.9.4,
jszip 3.10.2, @playwright/test 1.65.2, wrangler 4.172.1 (CI, via npx). Pillow 13.0.0, typer
0.29.3, rich 15.0.0. Exifade web + CLI 1.1.0.

## 11. Suggested commit message
```
feat: move hosting to cloudflare pages with security headers, redirect and seo basics

Rename the project from MetaScrub to Exifade (metascrub.pages.dev was taken):
site, docs, CLI (exifade / exifade_cli) and repository.
```
