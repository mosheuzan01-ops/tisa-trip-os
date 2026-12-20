// 1.6.1 PR 2 (owner, 2026-12-11): each participant's account, and "how it is worked out". Written before the code.
// The report is built only from what balances() counts, so the balance it shows is always the one the moves use.
// Sample data only (rule 16).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { balances, splitReport, removePerson } from '../src/js/core/split.js';

const A = { id: 'a', name: "משתתף א'" };
const B = { id: 'b', name: "משתתף ב'" };
const C = { id: 'c', name: "משתתף ג'" };
const ex = (id, minor, status, paidBy, more = {}) => ({ id, amountMinor: minor, currency: 'ILS', rate: 1, baseMinor: minor, category: 'food', date: '2030-12-22', destinationId: null, description: id, note: '', method: 'card', status, paidBy, ...more });
const sample = () => ({
  people: [A, B, C].map((p) => ({ ...p })),
  expenses: [
    ex('hotel', 90000, 'paid', 'a', { sharedBy: ['a', 'b', 'c'] }),
    ex('dinner', 10000, 'paid', 'b', { sharedBy: ['a', 'b', 'c'] }),
    ex('taxi', 20000, 'paid', 'c', { split: { mode: 'percent', shares: { a: 5000, b: 3000, c: 2000 } } }),
    ex('tour', 30000, 'planned', 'a', { sharedBy: ['a', 'b', 'c'] }),
    ex('inner-flight', 150000, 'committed', 'a', { sharedBy: ['a', 'b', 'c'] }),
  ],
  repayments: [{ id: 'r1', from: 'b', to: 'a', minor: 20000, date: '2030-12-23' }],
});
const pick = (p) => p && [p.paidMinor, p.shareMinor, p.repaidOutMinor, p.repaidInMinor, p.balanceMinor];
/** The line arithmetic: paid - share + repayments paid - repayments got, from the lines alone. */
const fromLines = (p) => p.items.reduce((s, x) => s + (x.kind === 'expense' ? x.paidMinor - x.shareMinor : x.kind === 'repaidOut' ? x.minor : -x.minor), 0);

test('R161-1: the worked example (plan section 6) comes out exactly', () => {
  const t = sample();
  const r = splitReport(t.expenses, t.people, t.repayments);
  assert.deepEqual(pick(r.perPerson.a), [90000, 43334, 0, 20000, 26666]);
  assert.deepEqual(pick(r.perPerson.b), [10000, 39333, 20000, 0, -9333]);
  assert.deepEqual(pick(r.perPerson.c), [20000, 37333, 0, 0, -17333]);
  assert.deepEqual(r.perPerson.a?.items, [
    { kind: 'expense', id: 'hotel', paidMinor: 90000, shareMinor: 30000 },
    { kind: 'expense', id: 'dinner', paidMinor: 0, shareMinor: 3334 },
    { kind: 'expense', id: 'taxi', paidMinor: 0, shareMinor: 10000 },
    { kind: 'repaidIn', id: 'r1', minor: 20000, with: 'b' },
  ]);
  assert.deepEqual(r.perPerson.b?.items.at(-1), { kind: 'repaidOut', id: 'r1', minor: 20000, with: 'a' });
});

test('R161-2: the lines add up to the balance, and the balance is the one balances() gives, on 200 random datasets', () => {
  let seed = 161;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  for (let round = 0; round < 200; round += 1) {
    const ppl = [A, B, C, { id: 'd', name: 'd' }].slice(0, 2 + rnd(3)).map((p) => ({ ...p }));
    const ids = ppl.map((p) => p.id);
    const expenses = [];
    for (let i = 0; i < 1 + rnd(6); i += 1) {
      const amountMinor = 1 + rnd(500000);
      const rate = [1, 0.1, 3.7][rnd(3)];
      const e = { ...ex(`e${i}`, amountMinor, ['paid', 'planned', 'committed'][rnd(3)], ids[rnd(ids.length)]), rate, baseMinor: Math.round(amountMinor * rate) };
      const sharers = ids.filter((_, k) => (round + k + i) % 2 === 0);
      const who = sharers.length ? sharers : ids;
      const mode = ['equal', 'percent', 'amount', 'broken'][rnd(4)];
      if (mode === 'equal') e.sharedBy = who;
      else if (mode === 'broken') e.split = { mode: 'amount', shares: { [who[0]]: amountMinor + 1 } };
      else {
        const total = mode === 'percent' ? 10000 : amountMinor;
        const shares = {}; let left = total;
        who.forEach((id, k) => { const v = k === who.length - 1 ? left : rnd(left + 1); shares[id] = v; left -= v; });
        e.split = { mode, shares };
      }
      expenses.push(e);
    }
    const repayments = [{ id: 'r', from: ids[0], to: ids[1], minor: 1 + rnd(10000) }, { id: 'bad', from: ids[0], to: 'gone', minor: 5 }];
    if (rnd(3) === 0) ppl[1].removed = true;
    const bal = balances(expenses, ppl, repayments);
    const r = splitReport(expenses, ppl, repayments);
    assert.deepEqual(Object.keys(r.perPerson), ids, `round ${round}: everyone, in list order`);
    for (const id of ids) {
      const p = r.perPerson[id];
      assert.equal(p.balanceMinor, bal[id], `round ${round} ${id}: the same balance as the moves`);
      assert.equal(p.paidMinor - p.shareMinor + p.repaidOutMinor - p.repaidInMinor, p.balanceMinor, `round ${round} ${id}: the sum`);
      assert.equal(fromLines(p), p.balanceMinor, `round ${round} ${id}: the lines add up`);
      assert.ok(p.items.every((x) => Object.values(x).every((v) => typeof v !== 'number' || Number.isInteger(v))), 'whole agorot');
    }
  }
});

test('R161-3: planned, committed, invalid expenses and invalid repayments have no line and no amount', () => {
  const t = sample();
  t.expenses.push(ex('gap', 10000, 'paid', 'a', { split: { mode: 'amount', shares: { a: 5000, b: 4000 } } }));
  t.repayments.push({ id: 'r-bad', from: 'b', to: 'x', minor: 500 });
  const r = splitReport(t.expenses, t.people, t.repayments);
  const ids = Object.values(r.perPerson).flatMap((p) => p.items.map((x) => x.id));
  for (const id of ['tour', 'inner-flight', 'gap', 'r-bad']) assert.ok(!ids.includes(id), `${id} is not in the account`);
  assert.deepEqual(pick(r.perPerson.a), [90000, 43334, 0, 20000, 26666], 'the same numbers as without them');
});

test('R161-4: a removed participant keeps their account; one with no history shows zeros; no people, no report', () => {
  const t = sample();
  const people = [...removePerson(t.people, 'c', t.expenses, t.repayments).people, { id: 'd', name: "משתתף ד'" }];
  const r = splitReport(t.expenses, people, t.repayments);
  assert.deepEqual(pick(r.perPerson.c), [20000, 37333, 0, 0, -17333]);
  assert.deepEqual([pick(r.perPerson.d), r.perPerson.d?.items], [[0, 0, 0, 0, 0], []]);
  assert.deepEqual(splitReport([], [], []).perPerson, {});
});

test('R161-5: an expense in another currency counts in shekel agorot, its percent split exact to the agora', () => {
  const e = { ...ex('boat', 333, 'paid', 'a', { split: { mode: 'percent', shares: { a: 3333, b: 3333, c: 3334 } } }), currency: 'THB', rate: 0.1, baseMinor: 33 };
  const r = splitReport([e], [A, B, C], []);
  const shares = ['a', 'b', 'c'].map((id) => r.perPerson[id]?.items[0]?.shareMinor);
  assert.equal(shares.reduce((s, v) => s + v, 0), 33, 'the shares add up to the shekel value');
  assert.deepEqual(pick(r.perPerson.a)?.slice(0, 2), [33, shares[0]]);
});

test('R161-6: the version rose to 1.6.1 in all three places (rule 18), so installed apps get the breakdown (now 1.7.15, pinned by R177-5)', async () => {
  const fs = await import('node:fs');
  const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
  assert.equal(JSON.parse(read('package.json')).version, '1.7.15');
  assert.equal(JSON.parse(read('config/app.config.json')).appVersion, '1.7.15');
  assert.match(read('sw.js'), /const VERSION = '1\.7\.15';/);
});
