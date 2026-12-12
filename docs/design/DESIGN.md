# Exifade design

This file has three parts: a critique of the design before Step 12, the design spec the
redesign follows, and a before/after comparison. The screenshots are full-page captures of
the production build (`npm run screenshots` also runs `web/screenshots/design.spec.js`;
`DESIGN_PHASE=before` wrote `before/`).

## 1. Critique of the old design (v1.1.0)

Screens: [`before/`](before/) (light/dark × empty/results/cleaned, mobile empty/results).

The site worked well, but it read like a generated template. The specific reasons:

**Decoration without a job**
- Emoji everywhere: 📷 in the drop zone, 🔒 in the promise line, 🧹 Clean, ⬇ Download,
  ✕ Remove, 🗺 Show on map, ⚙️ Cleaning options, ✅ Verified, ⚠️ warnings, ⓘ kept items, and
  one emoji per finding and per field group (📍 🔢 👤 🧭 🖼️ 🕒 📷 🛠). Emoji render differently
  on every OS, carry their own colours (so colour stops meaning anything), and look playful
  in a tool that talks about stalkers and serial numbers.
- Each finding row has *two* markers in front of the title: a coloured dot and an emoji.
- A thick red left border on the whole result card, a red outlined "CRITICAL 100/100" box,
  and red text inside it: the same fact said three times.
- "How it works" and "Why it matters" are seven bordered cards with the same radius and
  shadow. Cards are used as the default container, not because the content is a card.
- The privacy points are five green pills ("No uploads", "No cookies" …) that look like
  buttons or tags but do nothing.

**Layout**
- A centred marketing hero (big centred headline, centred one-liner, a dashed box), then
  the content snaps to a left-aligned 960 px column. The tool and the copy don't share a
  grid.
- The drop zone is a large, mostly empty dashed rectangle with a small emoji and a blue
  pill "button" that is not a separate button. It is the main element, but it has no
  hierarchy inside it.
- "No photo handy? Try a sample" is a lonely underlined link floating between sections.
- The JPEG diagram in "How it works" uses equal-width boxes, so the "Image data" box is
  barely bigger than "SOI". It says "proportional" without being proportional, and its
  struck-through red text is hard to read.
- (Capture note: the sticky top bar appears mid-page in the old full-page captures because
  the page was scrolled to the result before the capture. The new capture scrolls to the
  top first.)

**Type and colour**
- The system font stack (Segoe UI on Windows, SF on Mac): no character of its own, and
  metric differences between systems shift the layout.
- Monospace only in a few places; metadata values (coordinates, serials, sizes) are set in
  the UI font, so they don't look like data.
- GitHub's Primer palette (`#0969da`, `#cf222e`, `#1a7f37` …). Saturated and familiar,
  which is part of why the page feels borrowed. Green is used both for "low risk" and for
  the decorative privacy pills.
- Upper-case labels ("REMOVED", "KEPT ON PURPOSE", "CRITICAL") with wide tracking add noise.

**Copy**
- "See what your photos **secretly** reveal." The word "secretly" is hype.
- Exclamation-free, but several stock phrases: "Don't take our word for it", "Everything
  happens on your device", "Clean & download".
- The cleaned panel repeats itself: "Cleaning result" → "Verified clean: no personal data
  left" → "Risk: CRITICAL 100 → LOW 0".

## 2. Design spec

### Principles
1. **The tool is the hero.** The drop zone sits in the first screen, beside the headline,
   not below a marketing block. Results appear right there.
2. **Data looks like data.** Values, sizes, offsets and coordinates are set in monospace,
   aligned, never decorated. Tables look like a dev tool, not a form.
3. **One accent colour, used for action and focus only.** Severity colours are a separate,
   muted set that only ever means risk. Nothing is coloured for decoration.
4. **No decoration without a job.** No emoji, no shadows on static content, no cards
   unless the content is an object (a photo result is; a paragraph is not).
5. **Show, then tell.** The file anatomy bar shows what a file is made of and what
   cleaning removes, so the copy can stay short.

### Type
- **UI:** Inter (variable, `@fontsource-variable/inter`, OFL), Latin subset only,
  weights 400–650 from one variable file (`inter-latin-wght-normal.woff2`, 48 KB).
- **Data:** JetBrains Mono (variable, `@fontsource-variable/jetbrains-mono`, OFL), Latin
  only (`jetbrains-mono-latin-wght-normal.woff2`, 40 KB). Total fonts: 88 KB (budget 120).
- Our own `@font-face` rules (not the package CSS, which would pull in every subset),
  `font-display: swap`, size-adjusted local fallbacks to limit layout shift, and a
  `<link rel="preload">` for the Inter file.
- Scale (px / line height / tracking):

  | Token | Size | Line | Tracking | Use |
  |-------|------|------|----------|-----|
  | `--text-xs` | 12 | 16 | 0 | labels, legend, footer |
  | `--text-sm` | 14 | 20 | 0 | UI, tables, findings |
  | `--text-md` | 16 | 24 | 0 | body copy |
  | `--text-lg` | 20 | 28 | -0.01em | card titles, h3 |
  | `--text-xl` | 28 | 34 | -0.02em | section headings (h2) |
  | `--text-2xl` | 40 | 46 | -0.025em | the h1 (32 on phones) |

- Weights: 400 body, 500 UI labels, 600 headings. Text measure ≤ 68ch.

### Colour
A cool neutral scale (12 steps) and one accent: a deep ink blue.

| Token | Light | Dark |
|-------|-------|------|
| `--bg` | `#fbfbfc` | `#0c0e11` |
| `--surface` | `#ffffff` | `#13161a` |
| `--surface-2` (table headers, insets) | `#f4f5f7` | `#1a1e23` |
| `--border` | `#e2e5e9` | `#272c33` |
| `--border-strong` | `#c9ced5` | `#3a4049` |
| `--fg` | `#15181c` | `#e9ebee` |
| `--muted` (≥ 4.5:1 on surface and bg) | `#596069` | `#9ba2ab` |
| `--accent` | `#2c55c9` | `#8aa6f6` |
| `--accent-fg` (text on accent) | `#ffffff` | `#0c0e11` |
| `--accent-tint` (drag-over) | `#eef2fc` | `#18213a` |

Severity set, designed together: same lightness band, desaturated, each `fg` ≥ 4.5:1 on its
`bg` and on the surface (checked by `web/tests/design.test.js`).

| Level | Light fg / bg | Dark fg / bg |
|-------|---------------|--------------|
| critical | `#b3261e` / `#fcefed` | `#f2958c` / `#2b1614` |
| high | `#a64b0c` / `#fcf1e6` | `#eea56b` / `#2a1d10` |
| medium | `#82620a` / `#faf4e1` | `#dcc06a` / `#252010` |
| low | `#2e6a6e` / `#eaf4f4` | `#82c3c4` / `#112223` |
| clean | `#22704a` / `#eaf5ee` | `#79c99a` / `#10231a` |

- The bar segments use the severity `fg` colour as their fill; image data and file
  structure use neutral greys; metadata with no finding uses a mid grey.
- Colour is never the only signal: every level is also written, and every segment has a
  label in the legend and the table.

### Space and shape
- 4 px spacing scale: `--space-1` … `--space-16` (4, 8, 12, 16, 20, 24, 32, 40, 48, 64).
- Radius: `--radius-sm` 6 px (buttons, inputs, pills), `--radius-md` 10 px (cards, the
  drop zone). Nothing else.
- 1 px borders separate things. One elevation (`--shadow-overlay`) for the only overlays:
  the anatomy tooltip and the copy-value button.
- Content width 1120 px with a 12-column grid (24 px gutters); text blocks ≤ 68ch.
- Top bar 56 px, 1 px bottom border, no shadow.

### Icons
- **Lucide** (`lucide`, ISC). Only the icons used are imported (one ES module per icon, so
  the bundle only holds those) and rendered by `src/ui/icons.js` as inline SVG with
  `createElementNS` (no HTML strings), `aria-hidden="true"`, `stroke="currentColor"`, 16 px
  in text and buttons, 20 px in section items, stroke width 1.75.
- No emoji in the UI, the static pages or our UI strings (a test scans for them).
  `shared/rules.json` still carries an `icon` emoji per rule and category: those are data
  for the CLI's terminal output; the web UI maps rule ids and categories to Lucide icons
  instead and never shows the emoji.

### Voice
Short, concrete, calm. No exclamation marks, no "secretly", no hype, no "Don't take our
word for it". Say what is true, then what to do.
- "Processed on your device. Nothing is uploaded."
- "This photo includes its exact location."
- "Verified clean. 2.7 KB of metadata removed; the image data is unchanged."

### Logo and wordmark
**Idea: an image frame whose right edge fades away.** A rounded square frame drawn as a
solid stroke on the left and dissolving into three shorter dashes on the right, with a
small sun/dot inside the frame (the "photo"). It reads as "a picture, with something
fading out of it", which is the name (Exif + fade). It is pure geometry (one path, one
circle, three short lines), works in one colour, and at 16 px the dashes still read as a
broken edge.
- Files: `web/public/favicon.svg` (accent on transparent, adapts to dark mode with a
  `prefers-color-scheme` rule inside the SVG), the same mark inline in the top bar
  (`currentColor`), `apple-touch-icon.png` (`npm run make-icons`, white mark on accent),
  and the OG image.
- Wordmark: "Exifade" in Inter 650, tracking -0.02em, next to the mark.

### Components (summary)
- **Buttons:** primary (accent fill), secondary (1 px border), ghost (text only); sizes sm
  (28 px) and md (36 px); focus ring 2 px accent with 2 px offset; loading state swaps the
  icon for a spinning `loader` icon and keeps the width.
- **Drop zone:** idle (1 px dashed strong border), drag-over (accent border + accent tint),
  processing (spinner + "Reading photo…"), error (critical text under it). No bouncing.
- **Result card:** two columns on desktop (preview, name, type, size, anatomy bar | risk
  summary + findings); one column on phones.
- **Risk summary:** a small pill with the level, then "Critical · 100" in type, then one
  generated sentence from the top findings.
- **Findings:** a list with dividers; severity icon, title, evidence in mono; expands to
  explanation and advice.
- **Fields table:** mono values, muted key column, sticky group headers, row hover, a copy
  button on hover/focus, search in the table header.
- **Anatomy bar:** see Part A2 in the step file; `src/core/anatomy.js` builds the data,
  `src/ui/anatomyBar.js` draws it.
- **Motion:** 160 ms ease-out for hover/expand; segments removed by cleaning fade to an
  outline over 200 ms (a removed block that held personal data keeps its severity colour as
  the outline). All of it is off under `prefers-reduced-motion`.

## 3. Before and after

Full-page captures of the production build at 1280×800 (mobile: 390×844), with the test
photo `gps_full.jpg` (fake data). Left: v1.1.0. Right: v1.2.0.

| | Before (v1.1.0) | After (v1.2.0) |
|---|---|---|
| Empty, light | ![](before/light-empty.png) | ![](after/light-empty.png) |
| Results, light | ![](before/light-results.png) | ![](after/light-results.png) |
| Cleaned, light | ![](before/light-cleaned.png) | ![](after/light-cleaned.png) |
| Empty, dark | ![](before/dark-empty.png) | ![](after/dark-empty.png) |
| Results, dark | ![](before/dark-results.png) | ![](after/dark-results.png) |
| Cleaned, dark | ![](before/dark-cleaned.png) | ![](after/dark-cleaned.png) |
| Mobile, empty | ![](before/mobile-empty.png) | ![](after/mobile-empty.png) |
| Mobile, results | ![](before/mobile-results.png) | ![](after/mobile-results.png) |

New pages (no "before"): a guide page in [light](after/light-guide.png) and
[dark](after/dark-guide.png).

### What changed, in short

- **Hero:** the headline, the promise and three trust points sit beside the drop zone,
  instead of a centred stack with emoji. The drop zone is calmer (dashed border, one icon,
  the formats in monospace) and has idle, drag, busy and error states.
- **Result card:** two columns. The photo (with the hidden thumbnail inset on it) and the
  file anatomy bar on the left; the risk chip, score, one plain sentence and the findings
  on the right. Severity is a small chip and icon, not a full-width coloured banner.
- **Cleaning result:** "Verified clean" first, then the before/after anatomy bars on one
  scale, then removed / kept, then size, method and risk as three facts.
- **Icons and type:** Lucide line icons everywhere (no emoji), Inter for text and
  JetBrains Mono for numbers, sizes and values, both self-hosted.
- **Pages:** a real top bar and footer, four guides, a guide index and a 404 page.

### Reserved heights (layout shift)

Measured after the redesign in Chromium: `#app` renders at 316 px on desktop and 294 px at
390 px wide, and the "How it works" bars at 52 px. The `:empty` reservations in
`sections.css` use these values; the measured CLS on load was below 0.001 at 1280, 700 and
390 px wide.
