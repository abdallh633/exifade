/**
 * The risk summary: a small level pill, the score set in type, and one sentence built from
 * the top findings. The level is always written out, so colour is never the only signal.
 */

import { el } from './dom.js';
import { SEVERITY_ICONS, icon } from './icons.js';

/** Text for files that could not be assessed. */
const NOT_ASSESSABLE = {
  unsupported: 'Not an image',
  corrupt: 'Unreadable',
};

export const NO_FINDINGS_SENTENCE = 'No hidden personal data was found in this photo.';

/** What each finding means, as the subject of "… is stored in this file". */
const PHRASES = /** @type {Record<string, string>} */ ({
  'gps-location': 'the exact location',
  'gps-extra': 'location details',
  'device-serial': "the camera's serial number",
  'person-name': 'a name',
  'iptc-location': 'a place name',
  'hidden-trailer': 'data after the image',
  'embedded-thumbnail': 'a hidden thumbnail',
  'capture-time': 'the date and time',
  'comment-text': 'a comment',
  'device-model': 'the camera model',
  'edit-history': 'the editing history',
  software: 'the software used',
});

/** @param {string} level */
export const levelName = (level) => level.charAt(0).toUpperCase() + level.slice(1);

/**
 * One sentence from the top three findings, e.g. "The exact location, the camera's serial
 * number and a name are stored in this file."
 * @param {import('../core/risk.js').RiskReport} report
 */
export function riskSentence(report) {
  if (!report.findings.length) return NO_FINDINGS_SENTENCE;
  const ids = report.findings.map((f) => f.id);
  // "Location details" adds nothing next to "the exact location".
  const phrases = ids
    .filter((id) => !(id === 'gps-extra' && ids.includes('gps-location')))
    .map((id) => PHRASES[id] ?? 'other personal data')
    .filter((p, i, all) => all.indexOf(p) === i);
  const top = phrases.slice(0, 3);
  const list = top.length === 1 ? top[0] : `${top.slice(0, -1).join(', ')} and ${top.at(-1)}`;
  const verb = top.length === 1 ? 'is' : 'are';
  const sentence = `${list.charAt(0).toUpperCase()}${list.slice(1)} ${verb} stored in this file.`;
  const more = phrases.length - top.length;
  return more > 0
    ? `${sentence} ${more} more ${more === 1 ? 'finding' : 'findings'} below.`
    : sentence;
}

/**
 * A small pill: severity icon + level name.
 * @param {Document} doc
 * @param {string} level  critical | high | medium | low | clean | none
 * @param {string} [text]  defaults to the level name
 */
export function renderLevelChip(doc, level, text = levelName(level)) {
  const chip = el(doc, 'span', undefined, `level-chip level-${level}`);
  chip.append(
    icon(doc, SEVERITY_ICONS[/** @type {keyof typeof SEVERITY_ICONS} */ (level)] ?? 'info', 14),
    el(doc, 'span', text, 'level-text'),
  );
  return chip;
}

/**
 * @param {Document} doc
 * @param {import('../core/risk.js').RiskReport} report
 * @param {'unsupported'|'corrupt'|null} [error]  the reader's error, for non-assessable files
 * @returns {HTMLElement}
 */
export function renderRiskBadge(doc, report, error = null) {
  const box = el(doc, 'div', undefined, 'risk-summary');
  const badge = el(doc, 'div', undefined, 'risk-badge');
  badge.setAttribute('role', 'img');
  if (!report.assessable) {
    const text = NOT_ASSESSABLE[error ?? 'unsupported'] ?? NOT_ASSESSABLE.unsupported;
    const chip = renderLevelChip(doc, 'none', text);
    chip.querySelector('.level-text')?.classList.add('risk-level');
    badge.append(chip);
    badge.setAttribute('aria-label', text);
    box.append(badge);
    return box;
  }
  const level = report.level ?? 'low';
  const chip = renderLevelChip(doc, level);
  chip.querySelector('.level-text')?.classList.add('risk-level');
  const score = el(doc, 'span', undefined, 'risk-score');
  score.append(el(doc, 'span', String(report.score), 'mono'), el(doc, 'span', '/100', 'risk-of'));
  badge.append(chip, score);
  badge.setAttribute('aria-label', `Privacy risk ${level}, score ${report.score} out of 100`);
  box.append(badge, el(doc, 'p', riskSentence(report), 'risk-sentence'));
  return box;
}
