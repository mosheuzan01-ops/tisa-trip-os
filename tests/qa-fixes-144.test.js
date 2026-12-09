// 1.4.4 (owner, 2026-12-07, after the QA gate on 1.4.3): fixes from docs/evidence/1.4.4 / the QA report.
// Q-1 backup file names carry the date on the user's clock, not UTC (00:00-02:00 in Israel used to say "yesterday").
// Q-2 the home "left for today" row keeps its "להגדרת תקציב" button in place, so keyboard focus survives a redraw.
// Q-3 ready-trip-browser passes through the 1.4.2 onboarding flow on a fresh install (it timed out with shots on).
// Sample dates only (2030, rule 16). Written before the code (TDD).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { backupFileName } from '../src/js/core/backup.js';
import { photoBackupName } from '../src/js/core/photo-backup.js';
import { audioBackupName } from '../src/js/core/audio.js';
import { placesFileName } from '../src/js/core/place-share.js';
import { readText } from './helpers.js';

const LATE = new Date('2030-11-01T22:30:00Z'); // 00:30 on 2 Nov in Israel, 05:30 on 2 Nov in Bangkok, still 1 Nov in UTC

test('Q-1: every backup file name uses the date on the given clock (the device clock when none is given)', () => {
  assert.equal(backupFileName(LATE, 'Asia/Jerusalem'), 'tisa-backup-2030-11-02.json');
  assert.equal(photoBackupName(LATE, 'Asia/Jerusalem'), 'tisa-photos-2030-11-02.zip');
  assert.equal(audioBackupName(LATE, 'Asia/Bangkok'), 'tisa-audio-2030-11-02.zip');
  assert.equal(placesFileName(LATE, 'Asia/Jerusalem'), 'tisa-places-2030-11-02.json');
  assert.equal(backupFileName(LATE, 'UTC'), 'tisa-backup-2030-11-01.json');
  // No zone given: the device clock, never toISOString (which is always UTC)
  for (const f of ['src/js/core/backup.js', 'src/js/core/photo-backup.js', 'src/js/core/audio.js', 'src/js/core/place-share.js']) {
    assert.doesNotMatch(readText(f), /toISOString\(\)\.slice\(0, ?10\)/, `${f} names files by the local date`);
  }
});

test('Q-2: the home money row never wipes its children (that dropped the button and its keyboard focus)', () => {
  const src = readText('src/js/money-view.js');
  const start = src.indexOf('// Home: "left for today" under the clock');
  const block = src.slice(start, src.indexOf('// Hero', start));
  assert.ok(start > 0, 'the home block is found');
  assert.doesNotMatch(block, /home\.textContent\s*=/, 'no textContent on the row that holds the button');
  assert.doesNotMatch(block, /home\.(replaceChildren|innerHTML)/);
});

test('Q-3: ready-trip-browser skips the onboarding flow on a fresh install', () => {
  const s = readText('scripts/qa/ready-trip-browser.cjs');
  assert.match(s, /require\('\.\/lib\/onboarding-done\.cjs'\)/);
  assert.match(s, /autoSkipOnboarding\(ctx\)/, 'open() lets every fresh context pass the flow');
});

// ---- Dates (owner picked "fix everything, dates included"; how the route goes: see the PR) ----
import * as tripCore from '../src/js/core/trip.js';
import { readyTrip } from '../src/js/core/template.js';
import { createDefaultState } from '../src/js/core/schema.js';
import { TH } from '../data/packs/th.js';

const idGen = (p = 'x') => { let n = 0; return () => `${p}${++n}`; };
const AT = '2030-11-01T10:00:00.000Z';
function datedTrip() {
  const st = createDefaultState({ now: () => new Date(AT), appVersion: '0.0.0-test', makeId: idGen('s'), countryCode: 'TH', tripName: 'תאילנד', language: 'he' });
  const trip = st.trips[st.activeTripId];
  trip.startDate = '2030-12-20';
  trip.endDate = '2031-01-10';
  readyTrip(trip, TH, 'he', idGen('r'));
  trip.budget.totalMinor = 1500000;
  trip.expenses = [{ id: 'e1', baseMinor: 5000, amountMinor: 5000, currency: 'ILS', rate: 1, category: 'food', date: '2030-12-21', status: 'paid', destinationId: trip.destinations[0].id }];
  return st;
}

test('Q-4: clearing with "the route too" empties the stops into the archive; budget and expenses stay', () => {
  const st = datedTrip();
  const trip = st.trips[st.activeTripId];
  const before = structuredClone(trip);
  assert.ok(before.destinations.length > 0);
  assert.equal(tripCore.clearTripDates(st, { route: true, nowIso: AT }), true);
  assert.equal(trip.startDate, null);
  assert.equal(trip.endDate, null);
  assert.deepEqual(trip.destinations, []);
  assert.deepEqual(trip.archive.routes.at(-1), { at: AT, destinations: before.destinations }, 'the old route is kept in the archive');
  assert.deepEqual(trip.expenses, before.expenses);
  assert.deepEqual(trip.budget, before.budget);
  const { destinations, archive, startDate, endDate, ...rest } = trip;
  const { destinations: d0, archive: a0, startDate: s0, endDate: e0, ...rest0 } = before;
  assert.deepEqual(rest, rest0, 'nothing else changed');
});

test('Q-5: without "the route too" only the dates go (the 1.4.3 behaviour); a trip with no stops archives nothing', () => {
  const st = datedTrip();
  const trip = st.trips[st.activeTripId];
  const stops = structuredClone(trip.destinations);
  tripCore.clearTripDates(st);
  assert.deepEqual(trip.destinations, stops);
  const st2 = datedTrip();
  const t2 = st2.trips[st2.activeTripId];
  t2.destinations = [];
  const archived = t2.archive?.routes?.length ?? 0;
  assert.equal(tripCore.clearTripDates(st2, { route: true, nowIso: AT }), true);
  assert.equal(t2.archive?.routes?.length ?? 0, archived);
});

test('Q-6: the clear dialog asks about the route with a checkbox that starts unticked', () => {
  const html = readText('index.html');
  const dlg = html.slice(html.indexOf('id="dlg-dates-clear"'), html.indexOf('</dialog>', html.indexOf('id="dlg-dates-clear"')));
  const box = dlg.match(/<input[^>]*name="clearRoute"[^>]*>/)?.[0];
  assert.ok(box, 'a clearRoute checkbox');
  assert.match(box, /type="checkbox"/);
  assert.doesNotMatch(box, /checked/);
  for (const f of ['locales/he.json', 'locales/en.json']) assert.ok(JSON.parse(readText(f))['datesClear.route'], `${f} has datesClear.route`);
  assert.doesNotMatch(JSON.parse(readText('locales/he.json'))['datesClear.text'], /התחנות/, 'the text no longer promises the stops stay');
  assert.match(readText('src/js/app.js'), /clearTripDates\(s, \{ route[,:]/);
});

test('Q-7: the version rose from 1.4.4 (now 1.4.10, pinned by T1410-7) in all three places (rule 18)', () => {
  assert.equal(JSON.parse(readText('package.json')).version, '1.4.10');
  assert.equal(JSON.parse(readText('config/app.config.json')).appVersion, '1.4.10');
  assert.match(readText('sw.js'), /const VERSION = '1\.4\.10';/);
});
