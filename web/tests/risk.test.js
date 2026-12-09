import { describe, expect, it } from 'vitest';
import rules from '../../shared/rules.json';
import { assessRisk, levelForScore, MAX_EVIDENCE_LENGTH, SEVERITIES } from '../src/core/risk.js';
import { readMetadata } from '../src/core/reader.js';
import { fixtureNames, loadFixture } from './fixtures.js';

const reports = new Map();
async function report(name) {
  if (!reports.has(name)) {
    const result = await readMetadata(loadFixture(name));
    reports.set(name, { result, report: assessRisk(result, rules) });
  }
  return reports.get(name);
}
const ids = (r) => r.findings.map((f) => f.id);

// The expected table from docs/build-log/steps/STEP_04_risk_engine.md.
const TABLE = [
  ['clean.jpg', 'low', [], 'ALL'],
  ['clean.png', 'low', [], 'ALL'],
  ['clean.webp', 'low', [], 'ALL'],
  ['png_as_jpg.jpg', 'low', [], 'ALL'],
  [
    'gps_full.jpg',
    'critical',
    [
      'gps-location',
      'gps-extra',
      'device-serial',
      'person-name',
      'embedded-thumbnail',
      'capture-time',
      'device-model',
      'software',
    ],
    ['hidden-trailer'],
  ],
  ['gps_only.jpg', 'critical', ['gps-location'], ['device-model']],
  ['device_only.jpg', 'medium', ['device-model', 'software'], ['gps-location']],
  ['orientation_6.jpg', 'critical', ['gps-location'], []],
  ['with_xmp.jpg', 'high', ['person-name', 'edit-history'], ['gps-location']],
  ['with_iptc.jpg', 'high', ['person-name', 'iptc-location'], ['gps-location']],
  ['with_comment.jpg', 'medium', ['comment-text'], []],
  ['with_icc.jpg', 'critical', ['gps-location'], []],
  ['jpeg_trailer.jpg', 'critical', ['gps-location', 'hidden-trailer'], []],
  ['png_trailer.png', 'high', ['hidden-trailer'], []],
  [
    'text_chunks.png',
    'critical',
    ['gps-location', 'person-name', 'comment-text', 'capture-time'],
    [],
  ],
  ['exif.webp', 'critical', ['gps-location', 'device-model'], []],
  ['truncated.jpg', 'critical', ['gps-location'], []],
];

describe('assessRisk on the fixtures (table from the step file)', () => {
  it.each(TABLE)('%s → %s', async (name, level, mustInclude, mustNotInclude) => {
    const { report: r } = await report(name);
    expect(r.assessable).toBe(true);
    expect(r.level).toBe(level);
    expect(ids(r)).toEqual(expect.arrayContaining(mustInclude));
    if (mustNotInclude === 'ALL') {
      expect(r.findings).toEqual([]);
      expect(r.score).toBe(0);
    } else {
      for (const id of mustNotInclude) expect(ids(r)).not.toContain(id);
    }
  });

  it('gps_full.jpg scores exactly 100 with 8 findings', async () => {
    const { report: r } = await report('gps_full.jpg');
    expect(r.score).toBe(100);
    expect(r.findings).toHaveLength(8);
    expect(r.counts).toEqual({ critical: 1, high: 3, medium: 3, low: 1 });
  });

  it('orientation and ICC never become findings', async () => {
    const { report: o } = await report('orientation_6.jpg');
    expect(ids(o)).toEqual(['gps-location']);
    expect(o.groups.technical.map((f) => f.key)).toContain('Orientation');
    const { report: icc } = await report('with_icc.jpg');
    expect(ids(icc)).toEqual(['gps-location']);
  });

  it.each(['not_image.txt', 'garbage.jpg', 'bad_length.jpg'])(
    '%s is not assessable',
    async (name) => {
      const { report: r } = await report(name);
      expect(r).toMatchObject({ assessable: false, score: 0, level: null, findings: [] });
    },
  );

  it('a damaged file is still assessed', async () => {
    const { result, report: r } = await report('truncated.jpg');
    expect(result.malformed).toBe(true);
    expect(r.assessable).toBe(true);
    expect(r.level).toBe('critical');
  });
});

describe('assessRisk properties', () => {
  it.each(fixtureNames)('%s: every field lands in exactly one group', async (name) => {
    const { result, report: r } = await report(name);
    const grouped = Object.values(r.groups).flat();
    expect(grouped).toHaveLength(result.fields.length);
    expect(new Set(grouped).size).toBe(result.fields.length);
    for (const field of result.fields) expect(grouped).toContain(field);
  });

  it.each(fixtureNames)('%s: score ≤ 100, evidence ≤ 80 chars, sorted', async (name) => {
    const { report: r } = await report(name);
    expect(r.score).toBeLessThanOrEqual(100);
    for (const f of r.findings)
      expect([...f.evidence].length).toBeLessThanOrEqual(MAX_EVIDENCE_LENGTH);
    const rank = (s) => SEVERITIES.indexOf(s);
    for (let i = 1; i < r.findings.length; i++) {
      const [a, b] = [r.findings[i - 1], r.findings[i]];
      expect(
        rank(a.severity) > rank(b.severity) ||
          (rank(a.severity) === rank(b.severity) && a.weight >= b.weight),
      ).toBe(true);
    }
  });

  it('groups include every category plus technical', async () => {
    const { report: r } = await report('clean.jpg');
    expect(Object.keys(r.groups)).toEqual([...Object.keys(rules.categories), 'technical']);
  });

  it('technical fields never trigger rules and land in technical', async () => {
    const { report: r } = await report('gps_full.jpg');
    const technical = r.groups.technical.map((f) => `${f.source}.${f.key}`);
    expect(technical).toEqual(
      expect.arrayContaining(['jfif.XResolution', 'gps.GPSVersionID', 'ifd1.Compression']),
    );
    const matched = r.findings.flatMap((f) => f.matchedFields);
    expect(matched).not.toContain('GPSVersionID');
    expect(matched).not.toContain('XResolution');

    // Even a rule that names a technical key can't fire on it.
    const custom = structuredClone(rules);
    custom.rules.push({
      ...custom.rules[0],
      id: 'bad',
      match: { anyField: ['XResolution', 'GPSVersionID'] },
    });
    expect(ids(assessRisk((await report('clean.jpg')).result, custom))).toEqual([]);
  });

  it('each rule counts once, even when several fields match', async () => {
    const { report: r } = await report('gps_full.jpg');
    const serial = r.findings.find((f) => f.id === 'device-serial');
    // Ordered by the rule's key list, not by position in the file.
    expect(serial.matchedFields).toEqual(['BodySerialNumber', 'LensSerialNumber', 'ImageUniqueID']);
    expect(serial.weight).toBe(20);
    expect(serial.evidence).toBe('SN-TEST-0001 +2 more');
    expect(new Set(ids(r)).size).toBe(r.findings.length);
  });

  it('adds units to evidence: gps-extra is "35 m +2 more"', async () => {
    const { report: r } = await report('gps_full.jpg');
    expect(r.findings.find((f) => f.id === 'gps-extra').evidence).toBe('35 m +2 more');
  });

  it('caps the score at 100', async () => {
    const heavy = structuredClone(rules);
    for (const rule of heavy.rules) rule.weight = 100;
    const r = assessRisk((await report('gps_full.jpg')).result, heavy);
    expect(r.score).toBe(100);
  });

  it('changing a weight in a copy of the rules changes the score (no code change)', async () => {
    const { result } = await report('device_only.jpg');
    expect(assessRisk(result, rules).score).toBe(8);
    const tweaked = structuredClone(rules);
    tweaked.rules.find((r) => r.id === 'software').weight = 30;
    const r = assessRisk(result, tweaked);
    expect(r.score).toBe(35);
    expect(r.level).toBe('medium');
  });

  it('builds the expected evidence texts', async () => {
    const evidence = async (name, id) =>
      (await report(name)).report.findings.find((f) => f.id === id).evidence;
    expect(await evidence('gps_full.jpg', 'gps-location')).toBe('48.8584, 2.2945');
    expect(await evidence('gps_full.jpg', 'embedded-thumbnail')).toBe('2.1 KB');
    expect(await evidence('jpeg_trailer.jpg', 'hidden-trailer')).toBe('19 bytes');
    expect(await evidence('with_comment.jpg', 'comment-text')).toBe('secret comment');
  });

  it('cuts long evidence to 80 characters and keeps "+N more"', () => {
    const long = 'x'.repeat(300);
    const result = {
      ok: true,
      fields: [
        { key: 'Comment', rawKey: 'COM', value: long, display: long, source: 'comment' },
        { key: 'UserComment', rawKey: 'UserComment', value: 'y', display: 'y', source: 'exif' },
      ],
      gps: null,
      hasThumbnail: false,
      thumbnailBytes: 0,
      trailer: null,
      containers: ['COM'],
    };
    const finding = assessRisk(result, rules).findings[0];
    expect([...finding.evidence]).toHaveLength(80);
    expect(finding.evidence.endsWith('… +1 more')).toBe(true);
  });

  it('supports container matches and the sources filter', () => {
    const custom = structuredClone(rules);
    custom.rules = [
      { ...rules.rules[0], id: 'com-block', match: { container: ['COM', 'APP1:xmp'] } },
      {
        ...rules.rules[0],
        id: 'png-author',
        match: { anyField: ['author'], sources: ['png-text'] },
      },
    ];
    const base = { ok: true, gps: null, hasThumbnail: false, thumbnailBytes: 0, trailer: null };
    const r1 = assessRisk(
      {
        ...base,
        containers: ['APP0', 'COM'],
        fields: [{ key: 'Author', rawKey: 'Author', value: 'A', display: 'A', source: 'xmp' }],
      },
      custom,
    );
    expect(ids(r1)).toEqual(['com-block']);
    expect(r1.findings[0].evidence).toBe('COM');
    const r2 = assessRisk(
      {
        ...base,
        containers: [],
        fields: [{ key: 'Author', rawKey: 'Author', value: 'A', display: 'A', source: 'png-text' }],
      },
      custom,
    );
    expect(ids(r2)).toEqual(['png-author']);
  });

  it('matches keys case-insensitively', () => {
    const result = {
      ok: true,
      gps: null,
      hasThumbnail: false,
      thumbnailBytes: 0,
      trailer: null,
      containers: [],
      fields: [
        {
          key: 'usercomment',
          rawKey: 'userComment',
          value: 'hi',
          display: 'hi',
          source: 'userComment',
        },
      ],
    };
    const r = assessRisk(result, rules);
    expect(ids(r)).toEqual(['comment-text']);
    expect(r.groups.text).toHaveLength(1);
  });

  it('levelForScore uses the thresholds', () => {
    expect([0, 14, 15, 39, 40, 69, 70, 100].map((s) => levelForScore(s, rules.levels))).toEqual([
      'low',
      'low',
      'medium',
      'medium',
      'high',
      'high',
      'critical',
      'critical',
    ]);
  });

  it('handles a missing or empty result without throwing', () => {
    expect(assessRisk(/** @type {any} */ (null), rules)).toMatchObject({ assessable: false });
    expect(assessRisk(/** @type {any} */ ({ ok: true }), rules)).toMatchObject({
      assessable: true,
      score: 0,
      level: 'low',
    });
  });
});
