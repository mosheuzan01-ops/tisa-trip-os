import test from 'node:test';
import assert from 'node:assert/strict';
import { allocatePeriod, allocationGap } from '../src/js/core/money.js';
test('plan split sums to total', () => {
  const out = allocatePeriod(100000, { food: 3, green: 1, stay: 6 }, 'plan');
  assert.equal(Object.values(out).reduce((a, v) => a + v, 0), 100000);
  assert.equal(out.stay, 60000);
});
test('unallocated keeps whole total', () => {
  assert.deepEqual(allocatePeriod(50000, { food: 1 }, 'unallocated'), { unallocated: 50000 });
});
test('zero weights stay unallocated', () => {
  assert.deepEqual(allocatePeriod(50000, { food: 0 }, 'average'), { unallocated: 50000 });
});
test('gap reports missing and over', () => {
  assert.equal(allocationGap(100000, { green: 60000, food: 15000 }), 25000);
  assert.equal(allocationGap(100000, { green: 120000 }), -20000);
});
