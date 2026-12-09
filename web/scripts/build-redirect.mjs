// `npm run build:redirect`: writes ../redirect-site/ (the old GitHub Pages address) from
// site.config.js. The files are committed; CI checks they are up to date.
import { mkdirSync, writeFileSync } from 'node:fs';
import { buildRedirectSite } from '../redirect.config.js';

const dir = new URL('../../redirect-site/', import.meta.url);
mkdirSync(dir, { recursive: true });
for (const [name, content] of Object.entries(buildRedirectSite())) {
  writeFileSync(new URL(name, dir), content);
  console.log(`wrote redirect-site/${name}`);
}
