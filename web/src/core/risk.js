/**
 * Privacy risk engine: turns a MetadataResult into a RiskReport using the shared rules
 * (shared/rules.json). Pure function, no DOM. The algorithm is documented in
 * shared/RULES.md so the Python CLI can do exactly the same.
 */

import { formatSize, withUnit } from './format.js';

/** @typedef {'low'|'medium'|'high'|'critical'} Severity */

/**
 * @typedef {object} Finding
 * @property {string} id
 * @property {string} icon
 * @property {string} title
 * @property {string} explanation
 * @property {string} advice
 * @property {Severity} severity
 * @property {number} weight
 * @property {string} category
 * @property {string[]} matchedFields  canonical keys that triggered it ([] for flag rules)
 * @property {string} evidence         short display text, at most 80 characters
 */

/**
 * @typedef {object} RiskReport
 * @property {boolean} assessable  false when the file could not be read at all
 * @property {number} score        0-100
 * @property {Severity|null} level
 * @property {Finding[]} findings  sorted: severity desc, weight desc, id asc
 * @property {Record<Severity, number>} counts
 * @property {Record<string, import('./reader.js').Field[]>} groups
 *   one entry per category in rules.json, plus "technical"; every field is in exactly one
 */

export const SEVERITIES = /** @type {const} */ (['low', 'medium', 'high', 'critical']);
export const MAX_SCORE = 100;
export const MAX_EVIDENCE_LENGTH = 80;
export const OTHER_GROUP = 'other';
export const TECHNICAL_GROUP = 'technical';

/** @param {string} severity */
const rank = (severity) => SEVERITIES.indexOf(/** @type {Severity} */ (severity));

/** @param {string} key */
const norm = (key) => key.toLowerCase();

/**
 * Cut text to MAX_EVIDENCE_LENGTH characters, keeping a "+N more" suffix intact.
 * @param {string} main
 * @param {string} [suffix]
 */
function evidenceText(main, suffix = '') {
  const room = MAX_EVIDENCE_LENGTH - [...suffix].length;
  const chars = [...main];
  const head = chars.length > room ? chars.slice(0, room - 1).join('') + '…' : main;
  return head + suffix;
}

/**
 * Build lookup tables from the rules once per call.
 * @param {any} rules
 */
function prepare(rules) {
  const technicalSources = new Set((rules.technicalSources ?? []).map(norm));
  const technicalKeys = new Set((rules.technicalKeys ?? []).map(norm));
  /** @type {Map<string, string>} lower-case key → category name */
  const categoryOf = new Map();
  for (const [name, category] of Object.entries(rules.categories ?? {})) {
    for (const key of /** @type {any} */ (category).keys ?? []) {
      if (!categoryOf.has(norm(key))) categoryOf.set(norm(key), name);
    }
  }
  return { technicalSources, technicalKeys, categoryOf };
}

/**
 * @param {import('./reader.js').Field} field
 * @param {ReturnType<typeof prepare>} tables
 */
function isTechnical(field, tables) {
  return (
    tables.technicalSources.has(norm(field.source)) || tables.technicalKeys.has(norm(field.key))
  );
}

/**
 * @param {any} rule
 * @param {import('./reader.js').MetadataResult} result
 * @param {import('./reader.js').Field[]} candidates  non-technical fields
 * @returns {{ matched: boolean, fields: import('./reader.js').Field[], evidence: string }}
 */
function evaluate(rule, result, candidates) {
  const match = rule.match ?? {};

  if (Array.isArray(match.anyField)) {
    /** @type {Map<string, number>} lower-case key → position in the rule's list */
    const order = new Map(match.anyField.map((/** @type {string} */ k, i) => [norm(k), i]));
    const sources = Array.isArray(match.sources) ? new Set(match.sources.map(norm)) : null;
    const fields = candidates
      .filter((f) => order.has(norm(f.key)) && (!sources || sources.has(norm(f.source))))
      // The rule lists its keys most-telling first, so the evidence shows e.g. the body
      // serial number before an image ID. Array.sort is stable: file order breaks ties.
      .sort((a, b) => (order.get(norm(a.key)) ?? 0) - (order.get(norm(b.key)) ?? 0));
    if (!fields.length) return { matched: false, fields: [], evidence: '' };
    // Units come from format.js (e.g. GPSAltitude "35" → "35 m"), as in the field table.
    const first = withUnit(fields[0].key, fields[0].display || String(fields[0].value ?? ''));
    const more = fields.length > 1 ? ` +${fields.length - 1} more` : '';
    return { matched: true, fields, evidence: evidenceText(first, more) };
  }

  if (match.flag === 'gps') {
    if (!result.gps) return { matched: false, fields: [], evidence: '' };
    const { latitude, longitude } = result.gps;
    return {
      matched: true,
      fields: [],
      evidence: `${latitude.toFixed(4)}, ${longitude.toFixed(4)}`,
    };
  }
  if (match.flag === 'thumbnail') {
    if (!result.hasThumbnail) return { matched: false, fields: [], evidence: '' };
    return { matched: true, fields: [], evidence: formatSize(result.thumbnailBytes) };
  }
  if (match.flag === 'trailer') {
    if (!result.trailer) return { matched: false, fields: [], evidence: '' };
    return { matched: true, fields: [], evidence: `${result.trailer.length} bytes` };
  }

  if (Array.isArray(match.container)) {
    const wanted = new Set(match.container);
    const found = (result.containers ?? []).filter((c) => wanted.has(c));
    if (!found.length) return { matched: false, fields: [], evidence: '' };
    return { matched: true, fields: [], evidence: evidenceText([...new Set(found)].join(', ')) };
  }

  return { matched: false, fields: [], evidence: '' }; // unknown match type: never matches
}

/**
 * Level from the score: the level with the highest `min` that is <= score.
 * @param {number} score
 * @param {Array<{name: string, min: number}>} levels
 * @returns {Severity}
 */
export function levelForScore(score, levels) {
  let best = { name: 'low', min: -1 };
  for (const level of levels ?? []) {
    if (level.min <= score && level.min > best.min) best = level;
  }
  return /** @type {Severity} */ (best.name);
}

/**
 * Put every field into exactly one group: technical, a category, or other.
 * @param {import('./reader.js').Field[]} fields
 * @param {any} rules
 * @param {ReturnType<typeof prepare>} tables
 */
function groupFields(fields, rules, tables) {
  /** @type {Record<string, import('./reader.js').Field[]>} */
  const groups = {};
  for (const name of Object.keys(rules.categories ?? {})) groups[name] = [];
  groups[OTHER_GROUP] ??= [];
  groups[TECHNICAL_GROUP] = [];
  for (const field of fields) {
    if (isTechnical(field, tables)) groups[TECHNICAL_GROUP].push(field);
    else groups[tables.categoryOf.get(norm(field.key)) ?? OTHER_GROUP].push(field);
  }
  return groups;
}

/** @returns {Record<Severity, number>} */
function zeroCounts() {
  return { critical: 0, high: 0, medium: 0, low: 0 };
}

/**
 * Assess the privacy risk of a metadata result.
 *
 * @param {import('./reader.js').MetadataResult} result
 * @param {any} rules  the parsed shared/rules.json
 * @returns {RiskReport}
 */
export function assessRisk(result, rules) {
  const tables = prepare(rules);
  const fields = Array.isArray(result?.fields) ? result.fields : [];
  const groups = groupFields(fields, rules, tables);

  if (!result || result.ok === false) {
    return { assessable: false, score: 0, level: null, findings: [], counts: zeroCounts(), groups };
  }

  const candidates = fields.filter((f) => !isTechnical(f, tables));
  /** @type {Finding[]} */
  const findings = [];
  for (const rule of rules.rules ?? []) {
    const { matched, fields: hits, evidence } = evaluate(rule, result, candidates);
    if (!matched) continue;
    findings.push({
      id: rule.id,
      icon: rule.icon,
      title: rule.title,
      explanation: rule.explanation,
      advice: rule.advice,
      severity: rule.severity,
      weight: rule.weight,
      category: rule.category,
      matchedFields: [...new Set(hits.map((f) => f.key))],
      evidence,
    });
  }

  findings.sort(
    (a, b) =>
      rank(b.severity) - rank(a.severity) || b.weight - a.weight || a.id.localeCompare(b.id),
  );

  const score = Math.min(
    MAX_SCORE,
    findings.reduce((sum, f) => sum + f.weight, 0),
  );
  const scoreLevel = levelForScore(score, rules.levels);
  const topSeverity = findings.length ? findings[0].severity : 'low';
  const level = rank(topSeverity) > rank(scoreLevel) ? topSeverity : scoreLevel;

  const counts = zeroCounts();
  for (const f of findings) counts[f.severity] += 1;

  return { assessable: true, score, level, findings, counts, groups };
}
