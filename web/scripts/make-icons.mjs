// Renders public/apple-touch-icon.png (180×180) from public/favicon.svg with Playwright's
// Chromium. Run once after changing the logo: `npm run make-icons`. The PNG is committed.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

// The favicon's mark, drawn white (no dark-mode rule): it sits on the accent colour.
const svg = readFileSync(new URL('../public/favicon.svg', import.meta.url), 'utf8')
  .replace(/<style>.*?<\/style>/, '')
  .replace(/stroke="#[0-9a-f]{6}"/i, 'stroke="#ffffff"');
const ACCENT = /stroke="(#[0-9a-f]{6})"/i.exec(
  readFileSync(new URL('../public/favicon.svg', import.meta.url), 'utf8'),
)?.[1];
const out = new URL('../public/apple-touch-icon.png', import.meta.url);

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 180, height: 180 } });
// iOS puts its own rounded mask on the icon, so: a full accent square, the mark in white.
await page.setContent(
  `<body style="margin:0;background:${ACCENT};display:grid;place-items:center;height:180px">
     <img style="width:112px;height:112px" src="data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}">
   </body>`,
);
await page.screenshot({ path: fileURLToPath(out) });
await browser.close();
console.log('wrote public/apple-touch-icon.png');
