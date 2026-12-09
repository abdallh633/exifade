# Step 11 — New Home on Cloudflare Pages, Real Security Headers & Search Basics

## Goal
1. Move the live site from `https://abdallh633.github.io/metascrub/` to a cleaner, free address: `https://metascrub.pages.dev/` (Cloudflare Pages). The code stays on GitHub, and deploys still run from GitHub Actions only after all tests pass.
2. Use Cloudflare's `_headers` file to send real HTTP security headers. This fixes the limits documented in `SECURITY.md` (`frame-ancestors`/clickjacking, nosniff, etc.).
3. Turn the old GitHub Pages address into a redirect to the new site, so old links keep working.
4. Lay the technical groundwork for search engines (sitemap, robots, structured data, verification files).

The redesign is Step 12. Don't change the look in this step.

## Context
- Read `docs/build-log/reports/STEP_10_REPORT.md`: CI jobs `web, cli → e2e → deploy → smoke`, the live smoke waits for the footer version, `web/csp.config.js` (single source of the CSP), and the meta-CSP limits in `SECURITY.md`
- Today `vite.config.js` uses `base: '/metascrub/'`, and the e2e/preview/screenshot configs use `/metascrub/`. `og:url`, canonical and `og:image` point to the github.io address.
- Secrets rule: never print, log or commit a Cloudflare token. I add the secrets in the GitHub UI myself. Don't ask me to paste them into the chat.

## Tasks

### 1. One source of truth for the site URL
- Create `web/site.config.js` exporting:
  - `SITE_URL` (e.g. `https://metascrub.pages.dev/`)
  - `BASE_PATH` (`/`)
  - `PROJECT_NAME` (`metascrub`)
  - `OLD_URL` (`https://abdallh633.github.io/metascrub/`)
- Everything uses it:
  - Vite `base`
  - canonical, `og:url`, `og:image` (absolute), `twitter:*` (inject at build with `transformIndexHtml`, no hard-coded URLs in `index.html`)
  - the sitemap, robots, the Playwright configs, the screenshots config, the live smoke default `BASE_URL`, README/SECURITY/ARCHITECTURE links
- If Cloudflare gives a different subdomain (task 3), only `site.config.js` changes
- Grep the whole repo for `abdallh633.github.io` and `/metascrub/` afterwards. The only remaining hits should be `OLD_URL`, the redirect site, the CHANGELOG history and the build log.

### 2. Base path `/`
- Switch to `BASE_PATH = '/'`. Update e2e (baseURL `http://localhost:4174/`), the screenshots and the tests that check paths.
- All unit tests, e2e and the Lighthouse targets must still pass

### 3. Create the Cloudflare Pages project (with me)
- Check the current Cloudflare docs for Pages + Wrangler + GitHub Actions (versions change; use the current major of `cloudflare/wrangler-action`, or `npx wrangler@<current major>`)
- Ask me to run `npx wrangler login` in my own terminal (it opens the browser so I can approve). Then create the project: `npx wrangler pages project create metascrub --production-branch main`
  - If the name is taken or the given subdomain isn't `metascrub.pages.dev`, tell me the real URL and put it in `site.config.js`
- Do a first manual deploy from my machine to check it works: `npm run build` → `npx wrangler pages deploy web/dist --project-name metascrub --branch main`

### 4. Security headers — `_headers` generated at build
- A Vite plugin (build only) writes `dist/_headers` from `csp.config.js`, so there's one CSP source:

```
/*
  Content-Security-Policy: <same directives as now> ; frame-ancestors 'none'
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()
  Cross-Origin-Opener-Policy: same-origin
  Cross-Origin-Resource-Policy: same-origin

/assets/*
  Cache-Control: public, max-age=31536000, immutable
```

- Don't add `Cross-Origin-Embedder-Policy: require-corp`. OSM tiles don't send CORP headers, so the map would break. Write this reason in `ARCHITECTURE.md`.
- `Referrer-Policy: strict-origin-when-cross-origin` keeps OSM working (they need the origin). Never use `no-referrer`.
- Keep the `<meta>` CSP too (defence in depth; it also protects a local preview). Both must allow the same things.
- Check the Cloudflare `_headers` syntax and limits in the docs (rule count, line length). Make the plugin fail the build if a line is over the limit.
- Unit test: the generated `_headers` contains every directive from `csp.config.js` + `frame-ancestors 'none'` + each header above
- `HSTS`: pages.dev already sends HSTS and is on the browser preload list. Don't add your own (record this in `SECURITY.md`).

### 5. CI deploy to Cloudflare
- Replace the GitHub Pages deploy job with a Cloudflare deploy:
  - same gates: `needs: [web, cli, e2e]`, main only, push or `workflow_dispatch`
  - `permissions: contents: read` (Pages permissions no longer needed)
  - build → `wrangler pages deploy web/dist --project-name=<PROJECT_NAME> --branch=main`
  - secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` from GitHub Actions secrets
  - if a secret is missing, fail with a clear message ("Add CLOUDFLARE_API_TOKEN in Settings → Secrets → Actions")
  - `environment: { name: production, url: <SITE_URL> }`
- The smoke job runs `npm run e2e:live` against `SITE_URL`, and now also checks the response headers of `/` (CSP with `frame-ancestors 'none'`, nosniff, X-Frame-Options, Referrer-Policy, Permissions-Policy, COOP) and `/assets/*` (immutable cache)
- Write the exact steps for me to create the API token in the report:
  - Cloudflare → My Profile → API Tokens → Create Token → Custom → permission Account · Cloudflare Pages · Edit, limited to my account
  - where to find the Account ID
  - GitHub repo → Settings → Secrets and variables → Actions → New repository secret (×2)

### 6. Old GitHub Pages address → redirect
- A tiny separate folder `redirect-site/` with `index.html` and `404.html`. Each has:
  - `<meta http-equiv="refresh" content="0; url=<SITE_URL>">`
  - `<link rel="canonical" href="<SITE_URL>">`
  - `<meta name="robots" content="noindex">`
  - a visible link "MetaScrub has moved to <SITE_URL>"
  - No JavaScript needed. Generate the files from `site.config.js` with a small script (`npm run build:redirect`), so the URL isn't typed twice.
- A CI job `redirect` (main only, after `deploy`) publishes `redirect-site/` to GitHub Pages with the existing Pages actions and job-level Pages permissions
- Result: `https://abdallh633.github.io/metascrub/` and any old deep link go to the new site

### 7. Search basics (technical SEO)
- `public/robots.txt`: `User-agent: *`, `Allow: /`, and `Sitemap: <SITE_URL>sitemap.xml` (generated from `site.config.js`). On a root domain robots.txt now really works; update the note in `ARCHITECTURE.md`.
- `sitemap.xml`, generated at build from a list of pages (only `/` for now; Step 12 adds the guide pages). Use the `lastmod` of the build date.
- Structured data: a JSON-LD block (`<script type="application/ld+json">`) describing a `WebApplication`:
  - name, url, description, `applicationCategory: "SecurityApplication"`, `operatingSystem: "Any (web browser)"`, `offers` price 0, `isAccessibleForFree: true`, author Abdellah Mohamed with the LinkedIn URL, `license` MIT
  - JSON-LD is a data block, not executed, so `script-src 'self'` doesn't block it. Prove it: the e2e CSP guard must stay at 0 violations.
- Title and description, written for what people search for:
  - title like `MetaScrub — Remove EXIF & GPS location data from photos, privately in your browser`
  - description ~150 characters
- Verification files (support only, I'll get the real codes later):
  - allow an optional `public/google*.html` and `public/BingSiteAuth.xml` to be deployed as-is
  - document in the report how I add them: Google Search Console → URL-prefix property → HTML file method; Bing Webmaster Tools → import from Google or XML file
  - no codes in this step
- Lighthouse SEO must stay at 100

### 8. Docs
- Update `README.md` (live link + badge), `SECURITY.md` (the real headers now; clickjacking protected via `frame-ancestors` + XFO; HSTS via pages.dev preload; the remaining meta-CSP notes only for local previews), `ARCHITECTURE.md` (the hosting diagram: GitHub → Actions → Cloudflare Pages; the redirect site; why not COEP), `CONTRIBUTING.md` (deploy secrets), and `CHANGELOG.md` → 1.1.0 (Changed: hosting; Added: security headers, sitemap, structured data)
- Version 1.1.0 in web + CLI (+ the version test)

## Acceptance criteria
- [ ] Manual deploy worked, and the real site URL is in `site.config.js`
- [ ] All unit, CLI and e2e tests pass with base `/`; lint, build and Lighthouse ≥ 95 in every category
- [ ] `dist/_headers`, `dist/sitemap.xml` and `dist/robots.txt` are generated correctly (tests)
- [ ] The CI deploy and smoke jobs are written. After I add the secrets and push: the site deploys, the smoke test checks the content and the headers, and the redirect job updates GitHub Pages.
- [ ] `curl -I <SITE_URL>` output pasted in the report, showing all the headers (from the manual deploy)
- [ ] The old URL redirects (check after the redirect job runs, or test the generated HTML locally)
- [ ] Grep check: no stray old URLs
- [ ] A clear numbered list of my manual steps at the top of the report (wrangler login, API token, the 2 secrets, push, check)
- [ ] `docs/PROGRESS.md` updated, `docs/build-log/reports/STEP_11_REPORT.md` written

## Commit
`feat: move hosting to cloudflare pages with security headers, redirect and seo basics`
