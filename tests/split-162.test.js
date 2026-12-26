// 1.6.2 PR 3 (owner, 2026-12-11): what is not in the balances, and a warning before deleting a split expense that
// recorded repayments were based on. Written before the code. Sample data only (rule 16).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deleteMovesRepaid, splitStatus, balances } from '../src/js/core/split.js';

const A = { id: 'a', name: "משתתף א'" };
const B = { id: 'b', name: "משתתף ב'" };
const C = { id: 'c', name: "משתתף ג'" };
const D = { id: 'd', name: "משתתף ד'" };
const P = [A, B, C, D];
const ex = (id, minor, status, paidBy, more = {}) => ({ id, amountMinor: minor, currency: 'ILS', rate: 1, baseMinor: minor, category: 'food', date: '2030-12-22', destinationId: null, description: id, note: '', method: 'card', status, paidBy, ...more });
const hotel = ex('hotel', 90000, 'paid', 'a', { sharedBy: ['a', 'b'] });
const rep = (from, to, minor = 20000, id = `${from}${to}`) => ({ id, from, to, minor, date: '2030-12-23' });

test('R162-1: a counted split expense with a repayment by someone on it warns', () => {
  assert.equal(deleteMovesRepaid(hotel, P, [rep('b', 'a')]), true);
  assert.equal(deleteMovesRepaid(hotel, P, [rep('c', 'a')]), true, 'the payer is on it');
  assert.equal(deleteMovesRepaid(ex('taxi', 20000, 'paid', 'c', { split: { mode: 'percent', shares: { a: 5000, b: 5000 } } }), P, [rep('b', 'd')]), true, 'a sharer by percent');
});

test('R162-2: no warning when nothing recorded is based on it', () => {
  assert.equal(deleteMovesRepaid(hotel, P, []), false, 'no repayments');
  assert.equal(deleteMovesRepaid(hotel, P, [rep('c', 'd')]), false, 'a repayment between others');
  assert.equal(deleteMovesRepaid(hotel, P, [rep('b', 'x')]), false, 'a repayment that is not counted');
  assert.equal(deleteMovesRepaid({ ...hotel, status: 'planned' }, P, [rep('b', 'a')]), false, 'a planned expense is not in the balances');
  assert.equal(deleteMovesRepaid({ ...hotel, status: 'committed' }, P, [rep('b', 'a')]), false, 'nor is a committed one');
  const { paidBy, sharedBy, ...plain } = hotel;
  assert.equal(deleteMovesRepaid(plain, P, [rep('b', 'a')]), false, 'not split');
  assert.equal(deleteMovesRepaid({ ...hotel, sharedBy: ['a', 'x'] }, P, [rep('b', 'a')]), false, 'not counted (a deleted participant)');
  assert.equal(deleteMovesRepaid(null, P, [rep('b', 'a')]), false);
});

test('R162-3: marking a planned or committed expense paid moves it from "not in the balances" into them', () => {
  const tour = ex('tour', 30000, 'planned', 'a', { sharedBy: ['a', 'b'] });
  const flight = ex('flight', 60000, 'committed', 'b', { sharedBy: ['a', 'b'] });
  const before = splitStatus([tour, flight], P, []);
  assert.deepEqual([before.planned, before.committed, before.counted], [['tour'], ['flight'], []]);
  assert.deepEqual(balances([tour, flight], P, []), { a: 0, b: 0, c: 0, d: 0 });
  const paid = [{ ...tour, status: 'paid' }, { ...flight, status: 'paid' }];
  const after = splitStatus(paid, P, []);
  assert.deepEqual([after.planned, after.committed, after.counted], [[], [], ['tour', 'flight']]);
  assert.deepEqual(balances(paid, P, []), { a: -15000, b: 15000, c: 0, d: 0 });
});

test('R162-4: the version rose to 1.6.2 in all three places (rule 18), so installed apps get the new notes (now 1.9.10, pinned by R177-5)', async () => {
  const fs = await import('node:fs');
  const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
  assert.equal(JSON.parse(read('package.json')).version, '1.9.10');
  assert.equal(JSON.parse(read('config/app.config.json')).appVersion, '1.9.10');
  assert.match(read('sw.js'), /const VERSION = '1\.9\.10';/);
});

test('R162-5: the texts exist in Hebrew and English, and the screen has a place for them', async () => {
  const fs = await import('node:fs');
  const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
  for (const lang of ['he', 'en']) {
    const d = JSON.parse(read(`locales/${lang}.json`));
    for (const k of ['split.excluded.title', 'split.excluded.planned', 'split.excluded.committed', 'exp.delete.repaid']) assert.ok(d[k], `${lang} ${k}`);
    for (const k of ['split.excluded.planned', 'split.excluded.committed']) assert.match(d[k], /\{name\}.*\{amount\}/, `${lang} ${k}`);
  }
  const html = read('index.html');
  assert.match(html, /data-slot="split-excluded"/);
  assert.match(html, /data-slot="expense-delete-warn"[^>]*hidden/);
});
