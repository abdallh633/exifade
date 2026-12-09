/**
 * The old GitHub Pages addresses (OLD_URL, from when the project was called MetaScrub, and
 * this repo's own github.io/exifade/) serve only a redirect to SITE_URL.
 * `npm run build:redirect` writes ../redirect-site/ from this, so the URL is never typed
 * twice; the `redirect` CI job publishes that folder to GitHub Pages. GitHub Pages serves
 * 404.html for any unknown path, so old deep links redirect too.
 */
import { SITE_URL } from './site.config.js';

/** @param {string} text */
function escapeHtml(text) {
  return text.replace(/[<>&'"]/g, (c) => `&#${c.charCodeAt(0)};`);
}

/**
 * The redirect page: a meta refresh (no JavaScript), a canonical link for search engines,
 * noindex so the old address drops out of results, and a visible link as a fallback.
 * @param {string} [target]
 */
export function buildRedirectPage(target = SITE_URL) {
  const url = escapeHtml(target);
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; base-uri 'none'; form-action 'none'" />
    <meta http-equiv="refresh" content="0; url=${url}" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="robots" content="noindex" />
    <link rel="canonical" href="${url}" />
    <title>MetaScrub is now Exifade</title>
  </head>
  <body>
    <p>MetaScrub is now Exifade. Exifade has moved to <a href="${url}">${url}</a></p>
  </body>
</html>
`;
}

/** File name → content for the redirect site. */
export function buildRedirectSite(target = SITE_URL) {
  const page = buildRedirectPage(target);
  return { 'index.html': page, '404.html': page };
}
