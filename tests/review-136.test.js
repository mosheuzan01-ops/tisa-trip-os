// 1.3.6: the five fixes of the 2026-12-02 product review (owner asked: review like a professional app developer, fix
// the five biggest problems, remove no feature). Browser side: scripts/qa/review-136-browser.cjs.
//   1. Setup card: the gold button follows the next open step (it stayed on "dates" when only the budget was missing).
//   2. No budget: home said "set it on home or here" while on home, with nothing to tap. Now one button opens the sheet.
//   3. A new expense starts with the category and currency of the last one added (it always started at flight, ₪).
//   4. Lists: the four section notes jump to their section (61 items, one long page, no way to get to "bag").
//   5. A photo whose file is not on the phone: a short label that fits the small tile; the full sentence in its name.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readText, readJson } from './helpers.js';
import * as money from '../src/js/core/money.js';

const HE = readJson('locales/he.json');
const EN = readJson('locales/en.json');
const HTML = readText('index.html');
const CATS = ['flight', 'food', 'lodging', 'emergency'];
const CURS = ['ILS', 'THB', 'USD'];

// 1.3.7: the exact version is pinned by tests/share-137.test.js (S137-V); here, the same version in all three places
test('R136-V one version everywhere it appears', () => {
  const v = readJson('package.json').version;
  assert.equal(readJson('config/app.config.json').appVersion, v);
  assert.match(readText('sw.js'), new RegExp(`VERSION = '${v.replace(/\./g, '\\.')}'`));
});

test('R136-1 the setup card picks its gold button from the open steps', async () => {
  const trip = await import('../src/js/core/trip.js');
  assert.equal(typeof trip.nextSetupStep, 'function');
  assert.equal(trip.nextSetupStep({ dates: false, budget: false }), 'dates');
  assert.equal(trip.nextSetupStep({ dates: true, budget: false }), 'budget');
  assert.equal(trip.nextSetupStep({ dates: false, budget: true }), 'dates');
  assert.equal(trip.nextSetupStep({ dates: true, budget: true }), 'dates'); // all done: the card looks as it did
  // 1.4.2 (owner, 2026-12-07): the "הקמת הטיול" card was removed from home, so app.js no longer draws it
  // (tests/onboarding-entry-142.test.js E-6). The pure helper stays, tested above.
  assert.doesNotMatch(readText('index.html'), /class="card setup/);
});

test('R136-2 no budget: the copy never sends you "home" and home has a button to the budget sheet', () => {
  for (const [L, word] of [[HE, 'בבית'], [EN, 'on home']]) {
    assert.ok(!L['money.today.noBudget'].includes(word), L['money.today.noBudget']);
    assert.ok(L['money.today.noBudgetHome'] && !L['money.today.noBudgetHome'].includes(word));
    assert.ok(L['today.setBudget']);
  }
  assert.match(HTML, /<button[^>]*data-slot="today-set-budget"[^>]*data-open="budget"[^>]*hidden/);
});

test('R136-3 a new expense starts from the last one added', () => {
  assert.equal(typeof money.expenseDefaults, 'function');
  const d = money.expenseDefaults;
  assert.deepEqual(d([], CATS, CURS), { category: 'flight', currency: 'ILS' });
  assert.deepEqual(d([{ category: 'food', currency: 'THB' }], CATS, CURS), { category: 'food', currency: 'THB' });
  // the last one in the list is the last one added
  assert.deepEqual(d([{ category: 'food', currency: 'THB' }, { category: 'lodging', currency: 'USD' }], CATS, CURS), { category: 'lodging', currency: 'USD' });
  // a category or currency that no longer exists falls back on its own, the other one is kept
  assert.deepEqual(d([{ category: 'gone', currency: 'THB' }], CATS, CURS), { category: 'flight', currency: 'THB' });
  assert.deepEqual(d([{ category: 'food', currency: 'EUR' }], CATS, CURS), { category: 'food', currency: 'ILS' });
  assert.deepEqual(d(null, CATS, CURS), { category: 'flight', currency: 'ILS' });
});

test('R136-4 the four section notes on lists are buttons that jump to their section', () => {
  for (const s of ['prep', 'carry', 'bag', 'arrival']) {
    assert.match(HTML, new RegExp(`<button class="bar-row" type="button" data-jump="${s}"`), s);
  }
  assert.match(readText('src/js/checklist-view.js'), /dataset\.section = groupSection\(g\)/);
  for (const L of [HE, EN]) assert.ok(L['lists.jump'] && L['lists.jump'].includes('{name}'));
});

test('R136-5 a missing photo shows a short label; the full sentence is in the tile name', () => {
  for (const L of [HE, EN]) {
    assert.ok(L['photo.missingShort']);
    assert.ok(L['photo.missingShort'].length <= 12, L['photo.missingShort']);
  }
  const src = readText('src/js/photos-view.js');
  assert.match(src, /photo\.missingShort/);
  assert.match(src, /aria-label/);
});

// Round 2 (owner, 2026-12-02, same PR): the budget figures and the route tags.
test('R136-6 route tags: one word, in Hebrew (no DONE / AHEAD / NOW drawn next to it)', () => {
  const css = readText('src/css/design.css');
  for (const code of ['DONE', 'AHEAD', 'NOW']) assert.doesNotMatch(css, new RegExp(`content:\\s*"${code}"`), code);
  for (const k of ['itin.status.done', 'itin.status.ahead', 'itin.badge.today']) assert.ok(HE[k] && EN[k], k);
});

test('R136-7 budget: one name for what is left, no "free after / free before planning" pair', () => {
  assert.equal(HE['money.free.title'], 'נשאר להוציא');
  assert.equal(HE['money.freeShort'], HE['money.free.title']);
  assert.equal(HE['tip.freeAfter.name'], HE['money.free.title']);
  assert.equal(EN['money.freeShort'], EN['money.free.title']);
  for (const [L, a, b] of [[HE, 'פנוי אחרי התכנון', 'פנוי לפני התכנון'], [EN, 'Free after planning', 'Free before planning']]) {
    for (const [k, v] of Object.entries(L)) assert.ok(!v.includes(a) && !v.includes(b), `${k}: ${v}`);
  }
  assert.match(HTML, /data-i18n="money\.free\.title">נשאר להוציא</);
  // the "before what is planned" line shows only when it says something new (it differs from what is left)
  assert.match(readText('src/js/money-view.js'), /before\.hidden = !s\.hasBudget \|\| s\.freeBeforePlanMinor === s\.freeMinor/);
});
