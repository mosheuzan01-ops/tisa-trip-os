// 1.7.2 (plan 1.7, PR 3): home follows the phase of the trip. During the trip the "today" card shows today's plan
// (the same lines as the stop you are at in the route, 1.7.1); after the trip it leads to the trip summary.
// No readiness card: the home "הקמת הטיול" card was removed by the owner in 1.4.2, and the trip is set up in the
// first-run flow and Settings. Browser check: scripts/qa/home-172-browser.cjs. Written before the code (TDD).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readText, readJson } from './helpers.js';

const html = readText('index.html');
const he = readJson('locales/he.json');
const en = readJson('locales/en.json');
const todayCard = () => {
  const start = html.indexOf('aria-labelledby="today-title"');
  assert.ok(start > 0);
  return html.slice(start, html.indexOf('</section>', start));
};

test('H172-1: the home today card has a slot for today\'s plan, right after the stop of the day', () => {
  const card = todayCard();
  assert.match(card, /data-slot="today-stop"[^>]*><\/p>\s*<div class="home-today-plan" data-slot="home-today-plan" hidden><\/div>/);
});

test('H172-2: after the trip the card leads to the summary', () => {
  const card = todayCard();
  assert.match(card, /<button class="btn btn-ghost btn-small home-summary" type="button" data-go="summary" data-slot="home-summary" hidden>/);
  assert.match(card, /data-i18n="home\.summary"/);
  assert.equal(he['home.summary'], 'לסיכום הטיול');
  assert.ok(typeof en['home.summary'] === 'string' && en['home.summary'].length > 0);
});

test('H172-3: one plan builder for the route and home; the home copy has its own heading level and id', () => {
  const view = readText('src/js/itinerary-view.js');
  assert.match(view, /home-today-plan/);
  assert.match(view, /todayPlan\(t, todayDay, \{ level: 'h3', id: 'home-today-title' \}\)/);
  assert.match(view, /todayPlan\(t, todayDay, \{ level: 'h4', id: 'itin-today-title' \}\)/);
  assert.match(readText('src/js/app.js'), /home-summary/);
});

test('H172-4: the version rose to 1.7.2 in all three places (now 1.9.12, pinned by R177-5)', () => {
  assert.equal(readJson('package.json').version, '1.9.12');
  assert.equal(readJson('config/app.config.json').appVersion, '1.9.12');
  assert.match(readText('sw.js'), /const VERSION = '1\.9\.12'/);
});
