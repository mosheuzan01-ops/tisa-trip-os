// 1.4.2 fix plan (owner 2026-12-07, /FIX-PLAN): the first-run flow opens BEFORE the home screen, and the home screen gets
// no setup or progress card at all. "Delete all data" and a new install open the welcome screen; leaving in the middle
// keeps the draft and goes to the normal home; Settings (first row) offers "המשך הכנת טיול" for a draft and
// "עריכת הטיול" afterwards (also for existing users). The old "הקמת הטיול" home card is removed for everyone.
// Sample dates only (2030, rule 16). Written before the code (TDD).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {
  startOnboarding, shouldShow, goTo, saveDates, createTripOnce, finish, exitFlow, settingsAction, resumeStep,
  startEdit, startTourFirst, validateOnboarding,
} from '../src/js/core/onboarding.js';
import { readyTrip } from '../src/js/core/template.js';
import { createDefaultState } from '../src/js/core/schema.js';
import { TH } from '../data/packs/th.js';
import { readText } from './helpers.js';

const idGen = (p = 'x') => { let n = 0; return () => `${p}${++n}`; };
const opts = () => ({ now: () => new Date('2030-01-01T00:00:00Z'), appVersion: '0.0.0-test', makeId: idGen('s'), countryCode: 'TH', tripName: 'תאילנד', language: 'he' });
function freshInstall() {
  const st = createDefaultState(opts());
  readyTrip(st.trips[st.activeTripId], TH, 'he', idGen('r'));
  startOnboarding(st);
  return st;
}
const existingUser = () => createDefaultState(opts()); // no settings.onboarding: an existing user
const tripOf = (st) => st.trips[st.activeTripId];

test('E-1: leaving in the middle keeps the step and the draft, and the next start opens home (not the welcome)', () => {
  const st = freshInstall();
  goTo(st, 1);
  saveDates(st, { start: '2030-02-01', end: '2030-02-22' });
  exitFlow(st);
  const o = st.settings.onboarding;
  assert.equal(o.status, 'draft');
  assert.equal(o.step, 3);
  assert.deepEqual(o.draft, { start: '2030-02-01', end: '2030-02-22' });
  assert.equal(shouldShow(st, 'ok', '#/home'), false, 'a draft opens the normal home');
  assert.equal(tripOf(st).startDate, null, 'leaving writes nothing to the trip');
});

test('E-2: Settings offers "continue" for a draft, "edit the trip" once done and for existing users, nothing on the welcome', () => {
  const st = freshInstall();
  assert.equal(settingsAction(st), null);
  goTo(st, 2);
  exitFlow(st);
  assert.equal(settingsAction(st), 'resume');
  assert.equal(resumeStep(st), 2);
  finish(st);
  assert.equal(settingsAction(st), 'edit');
  assert.equal(settingsAction(existingUser()), 'edit');
});

test('E-3: "first get to know the app" shows the tour, then home with a draft that resumes at step 1', () => {
  const st = freshInstall();
  startTourFirst(st);
  assert.equal(st.settings.onboarding.status, 'draft');
  assert.equal(shouldShow(st, 'ok', ''), false);
  assert.equal(settingsAction(st), 'resume');
  assert.equal(resumeStep(st), 1);
});

test('E-4: "edit the trip" opens the same steps with the trip\'s values, never a second trip, and ends as done', () => {
  const st = existingUser();
  const trip = tripOf(st);
  trip.startDate = '2030-03-01';
  trip.endDate = '2030-03-20';
  const before = JSON.stringify(trip);
  startEdit(st);
  const o = st.settings.onboarding;
  assert.ok(o, 'startEdit makes the record');
  assert.equal(o.status, 'edit');
  assert.equal(o.step, 1);
  assert.deepEqual(o.draft, { start: '2030-03-01', end: '2030-03-20' });
  assert.ok(o.tripCreatedAt, 'the trip already exists, so createTripOnce adds nothing');
  goTo(st, 2);
  assert.equal(o.step, 2, 'edit mode moves freely between the steps');
  assert.deepEqual(createTripOnce(st, TH, 'he', idGen('z'), '2030-01-05T10:00:00.000Z'), { created: false });
  assert.equal(JSON.stringify(trip), before, 'opening the editor changes nothing in the trip');
  assert.equal(shouldShow(st, 'ok', ''), false, 'a reload in edit mode opens home');
  assert.equal(settingsAction(st), 'edit');
  exitFlow(st);
  assert.equal(o.status, 'done');
  startEdit(st);
  finish(st);
  assert.equal(o.status, 'done');
  assert.deepEqual(validateOnboarding({ ...o, status: 'edit' }), []);
});

test('E-5: a draft that already created its trip resumes at the budget step', () => {
  const st = freshInstall();
  goTo(st, 1);
  saveDates(st, { start: '2030-02-01', end: '2030-02-22' });
  createTripOnce(st, TH, 'he', idGen('z'), '2030-01-05T10:00:00.000Z');
  exitFlow(st);
  assert.equal(resumeStep(st), 4);
});

test('E-6: the home screen has no setup or onboarding card; the flow has its own screen outside <main>', () => {
  const html = readText('index.html');
  const home = html.slice(html.indexOf('id="panel-home"'), html.indexOf('id="panel-itinerary"'));
  assert.doesNotMatch(home, /class="card setup/, 'the "הקמת הטיול" card is gone (owner 2026-12-07)');
  assert.doesNotMatch(home, /data-slot="ob-/, 'no onboarding piece inside home');
  assert.match(html, /<section[^>]*id="onboarding"/);
  assert.ok(html.indexOf('id="onboarding"') > html.indexOf('</main>'), 'the flow lives outside <main>');
  const settings = html.slice(html.indexOf('id="panel-settings"'));
  // Owner, 2026-12-07 (before PR B): "החשבון והטיולים שלי" first, then the trip setup card ("המשך הכנת טיול" /
  // "עריכת הטיול"), right after it. Only the order changed.
  const cards = [...settings.matchAll(/<section class="card surface settings-card[^"]*"[^>]*data-slot="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(cards.slice(0, 2), ['cloud-card', 'ob-settings'], 'account card first, the trip setup card second');
});

test('E-7: the owner\'s words; no home "continue" card texts', () => {
  const he = JSON.parse(readText('locales/he.json'));
  assert.equal(he['ob.settings.resume.title'], 'המשך הכנת טיול');
  assert.equal(he['ob.settings.edit.title'], 'עריכת הטיול');
  assert.ok(!Object.keys(he).some((k) => k.startsWith('ob.resume.')), 'the home card is cancelled');
  const en = JSON.parse(readText('locales/en.json'));
  for (const k of Object.keys(he).filter((x) => x.startsWith('ob.'))) assert.ok(k in en, `en has ${k}`);
  for (const k of Object.keys(en).filter((x) => x.startsWith('ob.'))) assert.ok(k in he, `he has ${k}`);
});

/** Run theme-boot.js against a stored value and an address; returns the html data-onboarding value. */
function boot(stored, hash = '') {
  const attrs = {};
  const document = { documentElement: { setAttribute: (k, v) => { attrs[k] = v; } } };
  const localStorage = { getItem: (k) => (k === 'tisa:v1' ? stored : null) };
  const window = { matchMedia: () => ({ matches: false }) };
  vm.runInNewContext(readText('src/js/theme-boot.js'), { document, localStorage, window, location: { hash } });
  return attrs['data-onboarding'] ?? null;
}

test('E-8: before the first paint, a new install or a "new" flow hides the app; nothing else does', () => {
  assert.equal(boot(null), 'open', 'a new install');
  const st = freshInstall();
  assert.equal(boot(JSON.stringify(st)), 'open', 'after "delete all data"');
  assert.equal(boot(null, '#access_token=abc&type=signup'), null, 'an account e-mail return');
  exitFlow(st);
  assert.equal(boot(JSON.stringify(st)), null, 'a draft opens home');
  assert.equal(boot(JSON.stringify(existingUser())), null, 'an existing user');
  assert.equal(boot('{not json'), null, 'broken data: the app shows its banner, not the flow');
  const css = readText('src/css/onboarding-142.css');
  assert.match(css, /html\[data-onboarding\] :is\([^)]*\.topbar[^)]*#main[^)]*\.tabbar\) \{ display: none/, 'home, its bars and <main> are hidden (dialogs stay)');
});

test('E-9: the flow is wired: one view module, cached offline, its colors from tokens.css only', () => {
  const app = readText('src/js/app.js');
  assert.match(app, /import \{[^}]*setupOnboarding[^}]*\} from '\.\/onboarding-view\.js'/);
  assert.match(app, /setupOnboarding\(ctx/);
  const sw = readText('sw.js');
  for (const f of ['./src/js/onboarding-view.js', './src/css/onboarding-142.css']) assert.ok(sw.includes(`'${f}'`), `sw caches ${f}`);
  assert.match(readText('index.html'), /<link rel="stylesheet" href="\.\/src\/css\/onboarding-142\.css">/);
  const css = readText('src/css/onboarding-142.css');
  assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ''), /#[0-9a-fA-F]{3,8}\b|rgba?\(/, 'colors only through tokens.css');
  assert.doesNotMatch(readText('src/js/onboarding-view.js'), /localStorage/);
});
