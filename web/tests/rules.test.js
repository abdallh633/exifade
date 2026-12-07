import { describe, expect, it } from 'vitest';
import Ajv2020 from 'ajv/dist/2020.js';
import rules from '../../shared/rules.json';
import schema from '../../shared/rules.schema.json';

const lower = (s) => s.toLowerCase();

describe('shared/rules.json', () => {
  it('is valid against rules.schema.json', () => {
    const ajv = new Ajv2020({ allErrors: true, strict: true });
    const validate = ajv.compile(schema);
    const ok = validate(rules);
    expect(validate.errors ?? [], JSON.stringify(validate.errors, null, 2)).toEqual([]);
    expect(ok).toBe(true);
  });

  it('the schema rejects broken rules', () => {
    const validate = new Ajv2020({ strict: true }).compile(schema);
    const broken = (patch) => {
      const copy = structuredClone(rules);
      patch(copy);
      return validate(copy);
    };
    expect(broken((r) => (r.rules[0].severity = 'extreme'))).toBe(false);
    expect(broken((r) => (r.rules[0].weight = 101))).toBe(false);
    expect(broken((r) => (r.rules[0].match = { flag: 'gps', anyField: ['Make'] }))).toBe(false);
    expect(broken((r) => (r.rules[0].match = {}))).toBe(false);
    expect(broken((r) => delete r.rules[0].title)).toBe(false);
    expect(broken((r) => delete r.categories.other)).toBe(false);
  });

  it('has unique rule ids', () => {
    const ids = rules.rules.map((r) => r.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('every rule uses a category that exists', () => {
    for (const rule of rules.rules) expect(rules.categories, rule.id).toHaveProperty(rule.category);
  });

  it('every key appears in at most one category', () => {
    const seen = new Map();
    for (const [name, category] of Object.entries(rules.categories)) {
      for (const key of category.keys) {
        expect(
          seen.get(lower(key)),
          `${key} is in ${seen.get(lower(key))} and ${name}`,
        ).toBeUndefined();
        seen.set(lower(key), name);
      }
    }
  });

  it("every key a rule matches is listed in that rule's category", () => {
    for (const rule of rules.rules) {
      const keys = new Set(rules.categories[rule.category].keys.map(lower));
      for (const key of rule.match.anyField ?? []) {
        expect(keys.has(lower(key)), `${rule.id}: ${key} not in ${rule.category}`).toBe(true);
      }
    }
  });

  it('no technical key is also a category key or a rule key', () => {
    const technical = new Set(rules.technicalKeys.map(lower));
    for (const category of Object.values(rules.categories)) {
      for (const key of category.keys) expect(technical.has(lower(key)), key).toBe(false);
    }
  });

  it('levels use severity names and start at 0', () => {
    expect(rules.levels.map((l) => l.name)).toEqual(['low', 'medium', 'high', 'critical']);
    expect(rules.levels[0].min).toBe(0);
  });

  it('has the rules the plan asks for, with the planned severity and weight', () => {
    const table = {
      'gps-location': ['critical', 50],
      'gps-extra': ['high', 10],
      'device-serial': ['high', 20],
      'person-name': ['high', 20],
      'iptc-location': ['high', 15],
      'hidden-trailer': ['high', 15],
      'embedded-thumbnail': ['medium', 10],
      'capture-time': ['medium', 8],
      'comment-text': ['medium', 8],
      'device-model': ['medium', 5],
      'edit-history': ['low', 5],
      software: ['low', 3],
    };
    const actual = Object.fromEntries(rules.rules.map((r) => [r.id, [r.severity, r.weight]]));
    expect(actual).toEqual(table);
  });
});
