/**
 * Write the website's risk result for every fixture to fixtures/expected_risk.json.
 * The Python CLI test (cli/tests/test_parity.py) must give exactly the same result.
 * CI re-runs this and fails on any diff.
 *
 * Usage: npm run export-risk
 */
import fs from 'node:fs';
import path from 'node:path';
import { readMetadata } from '../src/core/reader.js';
import { assessRisk } from '../src/core/risk.js';

const ROOT = path.resolve(import.meta.dirname, '../..');
const FIXTURES = path.join(ROOT, 'fixtures');
const rules = JSON.parse(fs.readFileSync(path.join(ROOT, 'shared', 'rules.json'), 'utf8'));
const technicalSources = new Set(rules.technicalSources.map((s) => s.toLowerCase()));

const names = fs
  .readdirSync(path.join(FIXTURES, 'images'))
  .filter((n) => !n.startsWith('.'))
  .sort();

/** @type {Record<string, unknown>} */
const out = {};
for (const name of names) {
  const bytes = new Uint8Array(fs.readFileSync(path.join(FIXTURES, 'images', name)));
  const result = await readMetadata(bytes);
  const report = assessRisk(result, rules);
  const fieldKeys = [
    ...new Set(
      result.fields
        .filter((f) => !technicalSources.has(f.source.toLowerCase()))
        .map((f) => `${f.source}:${f.key}`),
    ),
  ].sort();
  out[name] = {
    assessable: report.assessable,
    score: report.score,
    level: report.level,
    findings: report.findings.map((f) => ({
      id: f.id,
      severity: f.severity,
      evidence: f.evidence,
    })),
    counts: report.counts,
    fieldKeys,
  };
}

const file = path.join(FIXTURES, 'expected_risk.json');
fs.writeFileSync(file, JSON.stringify(out, null, 2) + '\n');
console.log(`Wrote ${names.length} fixtures to ${path.relative(ROOT, file)}`);
