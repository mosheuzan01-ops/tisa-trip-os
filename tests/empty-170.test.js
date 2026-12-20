// 1.7.0 (owner approved the improvement plan, 2026-12-16): one empty-state look on every screen, copy that says what
// the screen gives you, an empty card for expenses, and the route opens on "you are here" during the trip.
// Browser check: scripts/qa/empty-170-browser.cjs. Written before the code (TDD).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readText, readJson } from './helpers.js';

const html = readText('index.html');
const he = readJson('locales/he.json');
const en = readJson('locales/en.json');

// slot -> icon on the empty card
const CARDS = {
  'itin-empty': 'i-route', 'money-empty': 'i-wallet', 'exp-empty-card': 'i-wallet', 'list-empty': 'i-list',
  'tasks-empty': 'i-list', 'transfers-empty': 'i-plane', 'checkins-empty': 'i-clock', 'cal-empty': 'i-calendar',
  'photo-empty': 'i-image', 'place-empty': 'i-pin', 'luggage-empty': 'i-bag',
};

const section = (slot) => {
  const start = html.indexOf(`data-slot="${slot}"`);
  assert.ok(start > 0, `index.html has data-slot="${slot}"`);
  const open = html.lastIndexOf('<section', start);
  const close = html.indexOf('</section>', start);
  return html.slice(open, close);
};

test('E170-1: every empty card has the shared empty-state class, an icon badge and a heading', () => {
  for (const [slot, icon] of Object.entries(CARDS)) {
    const s = section(slot);
    assert.match(s, /class="[^"]*\bempty-state\b/, `${slot}: empty-state class`);
    assert.match(s, new RegExp(`<span class="empty-icon" aria-hidden="true"><svg class="icon"[^>]*><use href="\\./assets/icons\\.svg#${icon}"/></svg></span>`), `${slot}: ${icon} badge`);
    assert.match(s, /<h[23][^>]*>/, `${slot}: a heading`);
  }
});

test('E170-2: the expenses screen has its own empty card; the small line is left for "no results"', () => {
  const s = section('exp-empty-card');
  assert.match(s, /data-i18n="money\.exp\.emptyTitle"/);
  assert.match(s, /data-i18n="money\.exp\.emptyText"/);
  const view = readText('src/js/money-view.js');
  assert.match(view, /exp-empty-card/);
  assert.doesNotMatch(view, /'money\.exp\.empty'\)/, 'the bare "no expenses yet." line is not drawn any more');
});

test('E170-3: the copy says what each screen gives you (Hebrew and English)', () => {
  const want = {
    'itin.empty.title': 'המסלול שלכם מתחיל כאן',
    'itin.empty.text': 'קובעים תאריכים ומקבלים מסלול מוצע, או מוסיפים תחנות בעצמכם. הלילות נספרים לבד.',
    'money.exp.emptyTitle': 'עוד אין הוצאות',
    'money.exp.emptyText': 'כל ההוצאות במקום אחד. מוסיפים הוצאה, ורואים כמה נשאר ומי חייב למי.',
    'transfers.empty.text': 'כל הטיסות והמעברים במקום אחד, לפי תאריך. מוסיפים טיסה, אוטובוס, רכבת או מעבורת.',
    'list.empty.text': 'רשימת ציוד מוכנה לתאילנד, לשינוי חופשי. מוסיפים אותה, או פריטים משלכם.',
    'checkins.emptyTitle': "עוד אין צ'ק-אין",
    'place.empty.text': 'מסעדה שאהבתם? חוף שרוצים לראות? שומרים אותו עם המיקום, ומשבצים אותו ליום במסלול.',
  };
  for (const [k, v] of Object.entries(want)) {
    assert.equal(he[k], v, k);
    assert.ok(typeof en[k] === 'string' && en[k].length > 0, `en ${k}`);
  }
});

test('E170-4: the empty-state CSS is loaded and kept offline; its colours come from tokens only', () => {
  assert.match(html, /<link rel="stylesheet" href="\.\/src\/css\/empty-170\.css">/);
  assert.match(readText('sw.js'), /'\.\/src\/css\/empty-170\.css'/);
  const css = readText('src/css/empty-170.css');
  assert.match(css, /\.empty-state\b/);
  assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b|rgba?\(/i, 'no colour values outside tokens.css');
});

test('E170-5: during the trip the route opens on the stop you are at, like the calendar opens on today', () => {
  assert.match(readText('src/js/itinerary-view.js'), /export function revealHere\(/);
  assert.match(readText('src/js/app.js'), /if \(route === 'itinerary'\) revealHere\(\)/);
});

test('E170-6: the version rose to 1.7.0 in all three places (now 1.7.11, pinned by R177-5)', () => {
  assert.equal(readJson('package.json').version, '1.7.11');
  assert.equal(readJson('config/app.config.json').appVersion, '1.7.11');
  assert.match(readText('sw.js'), /const VERSION = '1\.7\.11';/);
});
