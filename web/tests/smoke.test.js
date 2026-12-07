import { describe, expect, it } from 'vitest';
import rules from '../../shared/rules.json';

describe('smoke', () => {
  it('runs the test runner', () => {
    expect(1 + 1).toBe(2);
  });

  it('can import the shared rules file from outside web/', () => {
    expect(rules.version).toBe(1);
    expect(Array.isArray(rules.rules)).toBe(true);
  });
});
