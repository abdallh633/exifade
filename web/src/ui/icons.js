/**
 * The UI's icons: Lucide (ISC licence, https://lucide.dev). Only the icons below are
 * imported, one module each, so the bundle holds just these. They are drawn with
 * createElementNS (no HTML strings), hidden from screen readers, and take the text
 * colour (currentColor). The build uses the same data to inline icons into the static
 * pages (layout.config.js).
 */

import ArrowRight from 'lucide/dist/esm/icons/arrow-right.mjs';
import ArrowUpRight from 'lucide/dist/esm/icons/arrow-up-right.mjs';
import BookOpen from 'lucide/dist/esm/icons/book-open.mjs';
import Building from 'lucide/dist/esm/icons/building.mjs';
import Camera from 'lucide/dist/esm/icons/camera.mjs';
import Check from 'lucide/dist/esm/icons/check.mjs';
import ChevronDown from 'lucide/dist/esm/icons/chevron-down.mjs';
import ChevronRight from 'lucide/dist/esm/icons/chevron-right.mjs';
import CircleCheck from 'lucide/dist/esm/icons/circle-check.mjs';
import CircleExclamation from 'lucide/dist/esm/icons/circle-exclamation-point.mjs';
import CircleX from 'lucide/dist/esm/icons/circle-x.mjs';
import Clock from 'lucide/dist/esm/icons/clock.mjs';
import CodeXml from 'lucide/dist/esm/icons/code-xml.mjs';
import Compass from 'lucide/dist/esm/icons/compass.mjs';
import Copy from 'lucide/dist/esm/icons/copy.mjs';
import Download from 'lucide/dist/esm/icons/download.mjs';
import Eraser from 'lucide/dist/esm/icons/eraser.mjs';
import Eye from 'lucide/dist/esm/icons/eye.mjs';
import FileIcon from 'lucide/dist/esm/icons/file.mjs';
import FileClock from 'lucide/dist/esm/icons/file-clock.mjs';
import FileImage from 'lucide/dist/esm/icons/file-image.mjs';
import Hash from 'lucide/dist/esm/icons/hash.mjs';
import ImageIcon from 'lucide/dist/esm/icons/image.mjs';
import ImageUp from 'lucide/dist/esm/icons/image-up.mjs';
import Info from 'lucide/dist/esm/icons/info.mjs';
import Layers from 'lucide/dist/esm/icons/layers.mjs';
import LoaderCircle from 'lucide/dist/esm/icons/loader-circle.mjs';
import Lock from 'lucide/dist/esm/icons/lock.mjs';
import MapIcon from 'lucide/dist/esm/icons/map.mjs';
import MapPin from 'lucide/dist/esm/icons/map-pin.mjs';
import MessageSquareText from 'lucide/dist/esm/icons/message-square-text.mjs';
import MonitorSmartphone from 'lucide/dist/esm/icons/monitor-smartphone.mjs';
import Moon from 'lucide/dist/esm/icons/moon.mjs';
import OctagonExclamation from 'lucide/dist/esm/icons/octagon-exclamation-point.mjs';
import RotateCcw from 'lucide/dist/esm/icons/rotate-ccw.mjs';
import ScanSearch from 'lucide/dist/esm/icons/scan-search.mjs';
import Search from 'lucide/dist/esm/icons/search.mjs';
import Settings2 from 'lucide/dist/esm/icons/settings-2.mjs';
import ShieldCheck from 'lucide/dist/esm/icons/shield-check.mjs';
import SlidersHorizontal from 'lucide/dist/esm/icons/sliders-horizontal.mjs';
import Sun from 'lucide/dist/esm/icons/sun.mjs';
import SunMoon from 'lucide/dist/esm/icons/sun-moon.mjs';
import Table2 from 'lucide/dist/esm/icons/table-2.mjs';
import TriangleExclamation from 'lucide/dist/esm/icons/triangle-exclamation-point.mjs';
import UserRound from 'lucide/dist/esm/icons/user-round.mjs';
import Wrench from 'lucide/dist/esm/icons/wrench.mjs';
import X from 'lucide/dist/esm/icons/x.mjs';

/** @typedef {Array<[string, Record<string, string|number>]>} IconNode */

/** Every icon the site uses, by Lucide name. */
export const ICONS = /** @type {Record<string, IconNode>} */ ({
  'arrow-right': ArrowRight,
  'arrow-up-right': ArrowUpRight,
  'book-open': BookOpen,
  building: Building,
  camera: Camera,
  check: Check,
  'chevron-down': ChevronDown,
  'chevron-right': ChevronRight,
  'circle-check': CircleCheck,
  'circle-exclamation': CircleExclamation,
  'circle-x': CircleX,
  clock: Clock,
  'code-xml': CodeXml,
  compass: Compass,
  copy: Copy,
  download: Download,
  eraser: Eraser,
  eye: Eye,
  file: FileIcon,
  'file-clock': FileClock,
  'file-image': FileImage,
  hash: Hash,
  image: ImageIcon,
  'image-up': ImageUp,
  info: Info,
  layers: Layers,
  'loader-circle': LoaderCircle,
  lock: Lock,
  map: MapIcon,
  'map-pin': MapPin,
  'message-square-text': MessageSquareText,
  'monitor-smartphone': MonitorSmartphone,
  moon: Moon,
  'octagon-exclamation': OctagonExclamation,
  'rotate-ccw': RotateCcw,
  'scan-search': ScanSearch,
  search: Search,
  'settings-2': Settings2,
  'shield-check': ShieldCheck,
  'sliders-horizontal': SlidersHorizontal,
  sun: Sun,
  'sun-moon': SunMoon,
  'table-2': Table2,
  'triangle-exclamation': TriangleExclamation,
  'user-round': UserRound,
  wrench: Wrench,
  x: X,
});

/** The icon for each risk level (findings, the risk pill). */
export const SEVERITY_ICONS = {
  critical: 'octagon-exclamation',
  high: 'triangle-exclamation',
  medium: 'circle-exclamation',
  low: 'info',
  none: 'info',
  clean: 'circle-check',
};

/** Field groups (rules.json categories, plus "technical"). */
export const CATEGORY_ICONS = {
  location: 'map-pin',
  device: 'camera',
  time: 'clock',
  people: 'user-round',
  software: 'wrench',
  text: 'message-square-text',
  other: 'file',
  technical: 'settings-2',
};

const SVG_NS = 'http://www.w3.org/2000/svg';
export const STROKE_WIDTH = 1.75;

/**
 * The attributes of the outer <svg>.
 * @param {number} size
 */
export function svgAttributes(size) {
  return {
    xmlns: SVG_NS,
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': STROKE_WIDTH,
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
    focusable: 'false',
  };
}

/**
 * An inline SVG icon element.
 * @param {Document} doc
 * @param {string} name  a key of ICONS
 * @param {number} [size]  16 in text and buttons, 20 for section items
 * @returns {SVGSVGElement}
 */
export function icon(doc, name, size = 16) {
  const node = ICONS[name];
  if (!node) throw new Error(`Unknown icon: ${name}`);
  const svg = /** @type {SVGSVGElement} */ (doc.createElementNS(SVG_NS, 'svg'));
  for (const [key, value] of Object.entries(svgAttributes(size))) {
    if (key !== 'xmlns') svg.setAttribute(key, String(value));
  }
  svg.setAttribute('class', `icon icon-${name}`);
  for (const [tag, attrs] of node) {
    const child = doc.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(attrs)) child.setAttribute(key, String(value));
    svg.append(child);
  }
  return svg;
}
