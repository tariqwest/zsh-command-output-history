import { createRequire } from 'node:module';

const req = createRequire(import.meta.url);
const isBun = typeof (globalThis as any).Bun !== 'undefined';

let describe: any, test: any, expect: any, beforeEach: any, afterEach: any, afterAll: any;

if (isBun) {
  const bt = req('bun:test');
  describe = bt.describe;
  test = bt.test;
  expect = bt.expect;
  beforeEach = bt.beforeEach;
  afterEach = bt.afterEach;
  afterAll = bt.afterAll;
} else {
  const nt = req('node:test');
  const assert = req('node:assert/strict');
  describe = nt.describe;
  test = nt.test;
  beforeEach = nt.beforeEach;
  afterEach = nt.afterEach;
  afterAll = nt.after;

  const createMatchers = (actual: any, isNot: boolean = false) => ({
    toBe: (expected: any) => isNot ? assert.notStrictEqual(actual, expected) : assert.strictEqual(actual, expected),
    toEqual: (expected: any) => isNot ? assert.notDeepStrictEqual(actual, expected) : assert.deepStrictEqual(actual, expected),
    toBeGreaterThan: (expected: any) => isNot ? assert.ok(actual <= expected) : assert.ok(actual > expected),
    toContain: (expected: any) => {
      const contains = typeof actual === 'string' || Array.isArray(actual) ? actual.includes(expected) : false;
      isNot ? assert.ok(!contains) : assert.ok(contains);
    },
    toBeNull: () => isNot ? assert.notStrictEqual(actual, null) : assert.strictEqual(actual, null),
    get not() {
      return createMatchers(actual, true);
    },
  });

  expect = (actual: any) => createMatchers(actual, false);
}

export { describe, test, expect, beforeEach, afterEach, afterAll };
