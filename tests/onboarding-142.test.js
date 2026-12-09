// 1.4.2 PR A: the first-run setup (onboarding) logic and data. Owner decisions 2026-12-07 (docs/GOALS_1.4.2.md):
// a new user starts with NO preset dates; the trip is written only on an explicit yes, and only once; existing users
// never see the flow; "delete all data" shows it again. Sample dates only (2030, rule 16). Written before the code (TDD).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  STEPS, TOTAL_STEPS, onboardingOf, startOnboarding, shouldShow, goTo, saveDates, skipDates, routePreview,
  createTripOnce, saveBudget, finish, skipAll, markTourSeen, progress, validateOnboarding,
} from '../src/js/core/onboarding.js';
import { readyTrip } from '../src/js/core/template.js';
import { createDefaultState, validateState } from '../src/js/core/schema.js';
import { exportBackup, parseBackup } from '../src/js/core/backup.js';
import { TH } from '../data/packs/th.js';
import { readText } from './helpers.js';

const idGen = (p = 'x') => { let n = 0; return () => `${p}${++n}`; };
const opts = () => ({ now: () => new Date('2030-01-01T00:00:00Z'), appVersion: '0.0.0-test', makeId: idGen('s'), countryCode: 'TH', tripName: 'תאילנד', language: 'he' });
const START = '2030-02-01';
const END = '2030-02-22';
const NOW = '2030-01-05T10:00:00.000Z';
/** A new install, as app.js makes it: default state, readyTrip, then the onboarding starts. */
function freshInstall() {
  const st = createDefaultState(opts());
  readyTrip(st.trips[st.activeTripId], TH, 'he', idGen('r'));
  startOnboarding(st);
  return st;
}
const tripOf = (st) => st.trips[st.activeTripId];

test('O-1: a new install starts the flow, and its trip has no preset dates and no route', () => {
  const st = freshInstall();
  const trip = tripOf(st);
  assert.equal(trip.startDate, null);
  assert.equal(trip.endDate, null);
  assert.equal(trip.destinations.length, 0, 'no route without dates the user chose');
  assert.equal(trip.checklist.length, TH.checklistBuiltin.length, 'the built-in checklist is still ready');
  assert.ok('flight' in trip.budget.categoriesMinor, 'the budget categories are still ready, at 0');
  const o = onboardingOf(st);
  assert.equal(o.status, 'new');
  assert.equal(o.step, 0);
  assert.equal(o.tripCreatedAt, null);
  assert.equal(o.tourSeen, false);
  assert.deepEqual(validateState(st), []);
  assert.equal(shouldShow(st, 'new', ''), true);
});

test('O-2: a saved state without the field is an existing user: done, never shown, trip untouched', () => {
  const st = createDefaultState(opts());
  const trip = tripOf(st);
  trip.startDate = START; trip.endDate = END;
  const before = structuredClone(st);
  assert.equal(onboardingOf(st).status, 'done');
  for (const status of ['ok', 'migrated', 'new']) assert.equal(shouldShow(st, status, ''), false, status);
  assert.deepEqual(st, before, 'reading the field changes nothing');
});

test('O-3: the draft keeps the step and the dates; the trip does not change until the yes', () => {
  const st = freshInstall();
  const tripBefore = structuredClone(tripOf(st));
  goTo(st, 1);
  goTo(st, 2);
  assert.deepEqual(saveDates(st, { start: START, end: END }), []);
  const o = onboardingOf(st);
  assert.equal(o.status, 'draft');
  assert.equal(o.step, 3);
  assert.deepEqual(o.draft, { start: START, end: END });
  assert.deepEqual(tripOf(st), tripBefore, 'the draft never touches the trip');
  const back = JSON.parse(JSON.stringify(st)); // what a reload reads
  assert.deepEqual(onboardingOf(back), o);
  assert.equal(shouldShow(back, 'ok', ''), false, 'a draft opens home with the resume card, not the welcome');
  assert.deepEqual(saveDates(st, { start: END, end: START }), ['end.beforeStart'], 'the existing date rules');
  assert.equal(onboardingOf(st).step, 3, 'a bad answer does not move on');
});

test('O-4: the trip is created once: a second yes, an edit tap or a reload never adds a second route', () => {
  const st = freshInstall();
  goTo(st, 2);
  saveDates(st, { start: START, end: END });
  const first = createTripOnce(st, TH, 'he', idGen('a'), NOW);
  assert.equal(first.created, true);
  const trip = tripOf(st);
  assert.equal(trip.startDate, START);
  assert.equal(trip.endDate, END);
  const stops = structuredClone(trip.destinations);
  assert.ok(stops.length > 0, 'the suggested route of the existing engine');
  assert.equal(onboardingOf(st).tripCreatedAt, NOW);
  assert.equal(onboardingOf(st).step, 4, 'next: the budget');
  const again = createTripOnce(st, TH, 'he', idGen('b'), '2030-01-06T00:00:00.000Z');
  assert.equal(again.created, false);
  const reloaded = JSON.parse(JSON.stringify(st));
  createTripOnce(reloaded, TH, 'he', idGen('c'), '2030-01-07T00:00:00.000Z');
  assert.deepEqual(tripOf(st).destinations, stops);
  assert.deepEqual(tripOf(reloaded).destinations, stops);
  assert.equal(onboardingOf(st).tripCreatedAt, NOW, 'the first time stays');
});

test('O-5: skipped dates or a short trip: an honest preview, and a trip with no route', () => {
  const st = freshInstall();
  goTo(st, 2);
  skipDates(st);
  assert.equal(onboardingOf(st).step, 3);
  assert.deepEqual(routePreview(onboardingOf(st).draft, TH), { status: 'noDates', nights: 0 });
  assert.deepEqual(routePreview({ start: START, end: '2030-02-07' }, TH), { status: 'tooShort', nights: 6 });
  assert.deepEqual(routePreview({ start: START, end: '2030-02-08' }, TH), { status: 'ready', nights: 7 });
  assert.equal(createTripOnce(st, TH, 'he', idGen('a'), NOW).created, true);
  assert.equal(tripOf(st).startDate, null);
  assert.equal(tripOf(st).destinations.length, 0);
  assert.equal(onboardingOf(st).step, 4);
});

test('O-6: the budget is saved as the existing total; skipping leaves the budget; a bad amount is refused', () => {
  const st = freshInstall();
  goTo(st, 2); saveDates(st, { start: START, end: END }); createTripOnce(st, TH, 'he', idGen('a'), NOW);
  const budgetBefore = structuredClone(tripOf(st).budget);
  assert.deepEqual(saveBudget(st, 'abc'), ['amount.invalid']);
  assert.deepEqual(saveBudget(st, ''), ['amount.missing']);
  assert.deepEqual(tripOf(st).budget, budgetBefore);
  assert.deepEqual(saveBudget(st, '25,000'), []);
  assert.equal(tripOf(st).budget.totalMinor, 2_500_000);
  assert.equal(tripOf(st).budget.anchor, 'total', 'the same rule as the budget sheet (setTotal)');
  assert.deepEqual(tripOf(st).budget.categoriesMinor, budgetBefore.categoriesMinor, 'categories stay');
  const st2 = freshInstall();
  goTo(st2, 2); skipDates(st2); createTripOnce(st2, TH, 'he', idGen('a'), NOW);
  const b2 = structuredClone(tripOf(st2).budget);
  finish(st2);
  assert.deepEqual(tripOf(st2).budget, b2, '"later" changes nothing');
  assert.equal(onboardingOf(st2).status, 'done');
});

test('O-7: progress always counts 4 steps, forward and back, with skips', () => {
  assert.equal(TOTAL_STEPS, 4);
  assert.deepEqual(STEPS, ['destination', 'dates', 'route', 'budget']);
  assert.deepEqual(progress(1), { current: 1, total: 4, name: 'destination' });
  assert.deepEqual(progress(4), { current: 4, total: 4, name: 'budget' });
  assert.equal(progress(0), null, 'the welcome screen has no progress bar');
  const st = freshInstall();
  goTo(st, 3); goTo(st, 1);
  assert.equal(onboardingOf(st).step, 1, 'back is allowed');
  goTo(st, 9);
  assert.equal(onboardingOf(st).step, 4, 'never past the last step');
  goTo(st, 2); createTripOnce(st, TH, 'he', idGen('a'), NOW);
  goTo(st, 1);
  assert.equal(onboardingOf(st).step, 4, 'after the yes, the dates are edited in the app, not in the flow');
});

test('O-8: the tour shows once; "straight to the app" ends the flow with no tour', () => {
  const st = freshInstall();
  skipAll(st);
  assert.equal(onboardingOf(st).status, 'done');
  assert.equal(onboardingOf(st).tourSeen, false);
  assert.equal(shouldShow(st, 'ok', ''), false);
  assert.equal(tripOf(st).startDate, null, 'no trip written');
  const st2 = freshInstall();
  markTourSeen(st2);
  assert.equal(onboardingOf(st2).tourSeen, true);
  finish(st2);
  assert.equal(onboardingOf(st2).status, 'done');
});

test('O-9: backup and restore keep the field; an old backup without it opens as done', () => {
  const st = freshInstall();
  goTo(st, 2); saveDates(st, { start: START, end: END });
  const text = JSON.stringify(exportBackup(st, new Date('2030-01-05T10:00:00Z')));
  const back = parseBackup(text, opts());
  assert.equal(back.ok, true);
  assert.deepEqual(onboardingOf(back.state), onboardingOf(st));
  const old = createDefaultState(opts());
  const oldBack = parseBackup(JSON.stringify(exportBackup(old, new Date('2030-01-05T10:00:00Z'))), opts());
  assert.equal(onboardingOf(oldBack.state).status, 'done');
});

test('O-10: no personal dates in the country pack; a new trip gets none', () => {
  assert.equal('defaultTrip' in TH, false);
  assert.doesNotMatch(readText('data/packs/th.js'), /defaultTrip/);
});

test('O-11: the approved texts, word for word (owner 2026-12-07)', () => {
  const he = JSON.parse(readText('locales/he.json'));
  assert.equal(he['ob.dest.info'], 'גרסה ניסיונית: רק תאילנד.\nגלובלי יגיע בהמשך…');
  assert.equal(he['ob.budget.q'], 'כמה תקציב מתכננים להביא?');
  assert.equal(he['ob.welcome.title'], 'הטיול שלכם, במקום אחד');
  assert.equal(he['ob.welcome.start'], 'המשך להכנת הטיול');
  assert.equal(he['ob.welcome.tour'], 'קודם להכיר את האפליקציה');
  assert.equal(he['ob.route.confirm'], 'אישור ויצירת הטיול');
  const en = JSON.parse(readText('locales/en.json'));
  for (const k of Object.keys(he).filter((x) => x.startsWith('ob.'))) assert.ok(k in en, `en has ${k}`);
});

test('O-12: a return from an account e-mail link never meets the welcome screen', () => {
  const st = freshInstall();
  assert.equal(shouldShow(st, 'new', '#access_token=abc&type=recovery'), false);
  assert.equal(shouldShow(st, 'new', '#/home?type=signup'), false);
  assert.equal(shouldShow(st, 'new', '#/home'), true);
  for (const status of ['unavailable', 'corrupt', 'future']) assert.equal(shouldShow(st, status, ''), false, status);
});

test('O-13: the shape is checked, and the wiring: new install and "delete all data" start the flow', () => {
  assert.deepEqual(validateOnboarding(undefined), []);
  assert.deepEqual(validateOnboarding({ status: 'new', step: 0, draft: { start: null, end: null }, tripCreatedAt: null, tourSeen: false }), []);
  assert.deepEqual(validateOnboarding({ status: 'maybe', step: 7, draft: null, tripCreatedAt: 5, tourSeen: 'no' }).sort(),
    ['onboarding.draft', 'onboarding.status', 'onboarding.step', 'onboarding.tourSeen', 'onboarding.tripCreatedAt']);
  const st = freshInstall();
  st.settings.onboarding.status = 'maybe';
  assert.ok(validateState(st).includes('settings.onboarding.status'));
  const app = readText('src/js/app.js');
  assert.match(app, /status === 'new'[^\n]*startOnboarding/);
  assert.match(app, /storage\.reset\(\)[\s\S]{0,300}startOnboarding/);
  assert.doesNotMatch(readText('src/js/core/onboarding.js'), /localStorage/);
});

test('O-14: the version rose from 1.4.2 (now 1.4.10, pinned by T1410-7) in all three places (rule 18)', () => {
  assert.equal(JSON.parse(readText('package.json')).version, '1.4.10');
  assert.equal(JSON.parse(readText('config/app.config.json')).appVersion, '1.4.10');
  assert.match(readText('sw.js'), /const VERSION = '1\.4\.10';/);
});
