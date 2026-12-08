/**
 * The Content Security Policy for the production build, injected as a <meta> tag by
 * cspPlugin() in vite.config.js. GitHub Pages can't send custom headers, so a meta tag is
 * the only option (which means frame-ancestors, report-uri and sandbox can't be used).
 *
 * Strict on purpose: the page may load code, styles and fonts only from itself, may only
 * fetch from itself, and may only show images from itself, blob:/data: (previews) and the
 * OpenStreetMap tile server (the opt-in map). So even a bug could not send photo data
 * anywhere. Loosen a directive only for a real violation, and write down which.
 */
export const CSP_DIRECTIVES = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' blob: data: https://tile.openstreetmap.org",
  "connect-src 'self'",
  "worker-src 'self'",
  "font-src 'self'",
  "manifest-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "object-src 'none'",
  'upgrade-insecure-requests',
];

export const CSP = CSP_DIRECTIVES.join('; ');

/**
 * Vite plugin: put the CSP <meta> first in <head> (it only covers what comes after it).
 * Build only: the dev server needs inline scripts for hot reload.
 * @returns {import('vite').Plugin}
 */
export function cspPlugin() {
  return {
    name: 'metascrub-csp',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler(html) {
        if (!html.includes('<meta charset="UTF-8" />')) {
          throw new Error('csp: <meta charset> not found in index.html');
        }
        return html.replace(
          '<meta charset="UTF-8" />',
          `<meta charset="UTF-8" />\n    <meta http-equiv="Content-Security-Policy" content="${CSP}" />`,
        );
      },
    },
  };
}
