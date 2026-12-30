// 1.9.13: "הוצאה מתוכננת לתקופה" takes money from a plan and gives back exactly what it took.
// Sample data only (rule 16). Browser side: scripts/qa/planned-1913-browser.cjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as money from '../src/js/core/money.js';
import { tripToRecords, recordsToTrip } from '../src/js/core/sync-map.js';
import { createDefaultState } from '../src/js/core/schema.js';
import { exportBackup, parseBackup } from '../src/js/core/backup.js';
import { readJson } from './helpers.js';

const run = (name, ...args) => {
  assert.equal(typeof money[name], 'function', `core/money.js exports ${name}`);
  return money[name](...args);
};
const plan = (id, category, amountMinor, rate = 1, currency = 'ILS') => ({
  id, category, amountMinor, currency, rate, baseMinor: Math.round(amountMinor * rate), status: 'planned', date: '2030-12-20', method: 'card', description: 'plan', note: '',
});
const paid = (id, category, baseMinor) => ({ id, category, amountMinor: baseMinor, currency: 'ILS', rate: 1, baseMinor, status: 'paid', date: '2030-12-20', method: 'cash', description: '', note: '' });
const pay = (trip, exp, cuts, mode) => {
  const withPaid = { ...trip, expenses: [...trip.expenses, exp] };
  return { ...withPaid, ...run('cutPlans', withPaid, exp.id, cuts, mode) };
};
const drop = (trip, exp) => {
  const back = run('restorePlans', trip, exp, () => 'new-id');
  return { ...trip, ...back, expenses: back.expenses.filter((x) => x.id !== exp.id) };
};
const edit = (trip, old, next) => {
  const swapped = { ...trip, expenses: trip.expenses.map((x) => (x.id === old.id ? next : x)) };
  return { ...swapped, ...run('recutPlans', swapped, old, next, () => 'new-id') };
};
const byId = (trip, id) => trip.expenses.find((x) => x.id === id);

test('F1913-1 a baht plan stays right in baht: 1,000 THB (100 ILS) minus 20 ILS is 800 THB', () => {
  const t = pay({ expenses: [plan('p', 'food', 100000, 0.1, 'THB')] }, paid('x', 'food', 2000), { food: 2000 }, 'category');
  assert.equal(byId(t, 'p').baseMinor, 8000);
  assert.equal(byId(t, 'p').amountMinor, 80000);
});

test('F1913-2 deleting an overpaid expense gives back the plan as it was, not the whole payment', () => {
  const before = { expenses: [plan('p', 'food', 10000)] };
  const x = paid('x', 'food', 30000);
  const t = pay(before, x, { food: 30000 }, 'category');
  assert.equal(byId(t, 'p'), undefined, 'a used up plan leaves the list');
  assert.deepEqual(drop(t, x), { ...before, planDeducts: {} });
});

test('F1913-3 delete is exact for any baht amount, also when the rate does not divide', () => {
  for (const [amount, rate, cut] of [[33300, 0.1037, 1234], [99999, 0.0971, 9000], [5, 0.1037, 1], [777700, 0.1037, 9999999]]) {
    const before = { expenses: [plan('p', 'food', amount, rate, 'THB')] };
    const x = paid('x', 'food', cut);
    assert.deepEqual(drop(pay(before, x, { food: cut }, 'category'), x).expenses, before.expenses, `${amount} at ${rate}`);
  }
});

test('F1913-4 two payments on one plan, deleted in either order, end at the same plan', () => {
  const before = { expenses: [plan('p', 'food', 100000, 0.1, 'THB')] };
  const a = paid('a', 'food', 6000);
  const b = paid('b', 'food', 5000);
  const both = pay(pay(before, a, { food: 6000 }, 'category'), b, { food: 5000 }, 'category');
  assert.equal(byId(both, 'p'), undefined);
  for (const order of [[a, b], [b, a]]) {
    const t = drop(drop(both, order[0]), order[1]);
    assert.deepEqual(t.expenses, before.expenses);
  }
});

test('F1913-5 editing the amount moves the plan to the new amount, up, down and past the plan', () => {
  const x = paid('x', 'food', 3000);
  let t = pay({ expenses: [plan('p', 'food', 10000)] }, x, { food: 3000 }, 'category');
  let last = x;
  for (const [amount, left] of [[8000, 2000], [1000, 9000], [30000, null], [4000, 6000]]) {
    const next = paid('x', 'food', amount);
    t = edit(t, last, next);
    last = next;
    assert.equal(byId(t, 'p')?.baseMinor ?? null, left, `edited to ${amount}`);
  }
  assert.equal(drop(t, last).expenses[0].baseMinor, 10000);
});

test('F1913-6 editing the category moves the cut to the plan of the new category', () => {
  const x = paid('x', 'food', 3000);
  const t = edit(pay({ expenses: [plan('p', 'food', 10000), plan('q', 'stay', 20000)] }, x, { food: 3000 }, 'category'), x, paid('x', 'stay', 3000));
  assert.equal(byId(t, 'p').baseMinor, 10000);
  assert.equal(byId(t, 'q').baseMinor, 17000);
});

test('F1913-7 an edit that does not touch the money leaves the plans alone', () => {
  const x = paid('x', 'food', 3000);
  const t = pay({ expenses: [plan('p', 'food', 10000)] }, x, { food: 3000 }, 'category');
  assert.deepEqual(edit(t, x, { ...x, note: 'n', status: 'committed' }).expenses.filter((e) => e.id === 'p'), t.expenses.filter((e) => e.id === 'p'));
});

test('F1913-8 a payment split over categories keeps its shares when the amount changes', () => {
  const x = paid('x', 'food', 3000);
  const t = edit(pay({ expenses: [plan('p', 'food', 10000), plan('q', 'stay', 20000)] }, x, { food: 1000, stay: 2000 }, 'parts'), x, paid('x', 'food', 6000));
  assert.equal(byId(t, 'p').baseMinor, 8000);
  assert.equal(byId(t, 'q').baseMinor, 16000);
});

test('F1913-9 a remembered amount ("keep") stays the amount taken after an edit', () => {
  const x = paid('x', 'food', 3000);
  const t = edit(pay({ expenses: [plan('p', 'food', 10000)] }, x, { food: 1000 }, 'fixed'), x, paid('x', 'food', 6000));
  assert.equal(byId(t, 'p').baseMinor, 9000);
});

test('F1913-10 a payment without a plan takes nothing and gives nothing back', () => {
  const x = paid('x', 'food', 3000);
  const t = pay({ expenses: [] }, x, { unallocated: 3000 }, 'parts');
  assert.deepEqual(t.planDeducts, {});
  assert.deepEqual(drop(t, x).expenses, []);
});

test('F1913-11 when the plan became a paid expense, the part taken comes back as its own plan', () => {
  const x = paid('x', 'food', 2000);
  const t = pay({ expenses: [plan('p', 'food', 10000)] }, x, { food: 2000 }, 'category');
  const done = { ...t, expenses: t.expenses.map((e) => (e.id === 'p' ? { ...e, status: 'paid' } : e)) };
  const back = drop(done, x);
  assert.equal(byId(back, 'p').baseMinor, 8000);
  assert.deepEqual([byId(back, 'new-id').baseMinor, byId(back, 'new-id').status], [2000, 'planned']);
});

test('F1913-12 an expense saved before 1.9.13 gives back in the currency of the plan, never to "unallocated"', () => {
  const x = { ...paid('x', 'food', 2000), plannedDeduct: [{ category: 'food', minor: 2000 }, { category: 'unallocated', minor: 500 }] };
  const t = { expenses: [plan('p', 'food', 80000, 0.1, 'THB'), x] };
  const back = drop(t, x);
  assert.deepEqual(back.expenses, [plan('p', 'food', 100000, 0.1, 'THB')]);
  assert.deepEqual(edit(t, x, { ...x, baseMinor: 9000, amountMinor: 9000 }).expenses[0], t.expenses[0], 'an edit does not guess');
});

test('F1913-13 a baht plan the old bug left out of step is put right by the next payment', () => {
  const broken = { ...plan('p', 'food', 100000, 0.1, 'THB'), baseMinor: 8000, amountMinor: 98000 };
  const x = paid('x', 'food', 1000);
  const t = pay({ expenses: [broken] }, x, { food: 1000 }, 'category');
  assert.equal(byId(t, 'p').amountMinor, 70000);
  assert.equal(drop(t, x).expenses[0].amountMinor, 80000);
});

test('F1913-14 the inputs are not changed', () => {
  const trip = { expenses: [plan('p', 'food', 10000), paid('x', 'food', 3000)] };
  const copy = structuredClone(trip);
  const cut = { ...trip, ...run('cutPlans', trip, 'x', { food: 3000 }, 'category') };
  const cutCopy = structuredClone(cut);
  run('restorePlans', cut, cut.expenses.at(-1), () => 'n');
  run('recutPlans', cut, paid('x', 'food', 3000), paid('x', 'food', 9000), () => 'n');
  assert.deepEqual(trip, copy);
  assert.deepEqual(cut, cutCopy);
});

test('F1913-15 every text the screens ask for by name exists in both languages', () => {
  const he = readJson('locales/he.json');
  const en = readJson('locales/en.json');
  const missing = [];
  for (const f of fs.readdirSync('src/js', { recursive: true }).filter((x) => x.endsWith('.js'))) {
    for (const [, key] of fs.readFileSync(`src/js/${f}`, 'utf8').matchAll(/(?<![\w.$])t\('([\w.-]+)'\)/g)) {
      if (!(key in he) || !(key in en)) missing.push(`${f}: ${key}`);
    }
  }
  assert.deepEqual(missing, []);
});

test('F1913-16 what a payment took stays through sync and through a backup, and is never shared', () => {
  const x = { ...paid('x', 'food', 2000), paidBy: 'a', sharedBy: ['a', 'b'] };
  const t = pay({ id: 't', name: 'n', countryCode: 'TH', startDate: null, endDate: null, expenses: [plan('p', 'food', 10000)] }, x, { food: 2000 }, 'category');
  const { meta, records } = tripToRecords(t);
  assert.deepEqual(recordsToTrip({ id: 't' }, meta, records).planDeducts, t.planDeducts);
  const shared = [...records.values()].filter((r) => r.scope === 'shared');
  assert.deepEqual(shared.map((r) => r.rec_id), ['x'], 'only the split expense is shared');
  assert.ok(!JSON.stringify(shared).includes('taken'));

  let n = 0;
  const opts = { now: () => new Date('2030-01-01T00:00:00.000Z'), appVersion: '1.9.13', makeId: () => `id-${n += 1}`, countryCode: 'TH', tripName: 'n' };
  const state = createDefaultState(opts);
  Object.assign(state.trips[state.activeTripId], { expenses: t.expenses, planDeducts: t.planDeducts });
  const back = parseBackup(JSON.stringify(exportBackup(state, opts.now())), opts);
  assert.equal(back.ok, true);
  const restored = back.state.trips[state.activeTripId];
  assert.deepEqual(restored.planDeducts, t.planDeducts);
});
