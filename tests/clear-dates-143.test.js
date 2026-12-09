// 1.4.3 (owner, 2026-12-07): "ניקוי התאריכים" moves to the Settings dates card, behind a yes/no confirmation.
// The old home dates sheet (#dlg-dates) lost its only opener in 1.4.2, so it and its open/save/clear code go away.
// Clearing removes the trip dates and nothing else: stops, budget, other trips and the rest stay as they are.
// Sample dates only (2030, rule 16). Written before the code (TDD).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as tripCore from '../src/js/core/trip.js';
import { readyTrip } from '../src/js/core/template.js';
import { createDefaultState } from '../src/js/core/schema.js';
import { TH } from '../data/packs/th.js';
import { readText } from './helpers.js';

const idGen = (p = 'x') => { let n = 0; return () => `${p}${++n}`; };
const opts = () => ({ now: () => new Date('2030-01-01T00:00:00Z'), appVersion: '0.0.0-test', makeId: idGen('s'), countryCode: 'TH', tripName: 'תאילנד', language: 'he' });
const readJson = (f) => JSON.parse(readText(f));
const clearTripDates = (st) => {
  assert.equal(typeof tripCore.clearTripDates, 'function', 'core/trip.js exports clearTripDates');
  return tripCore.clearTripDates(st);
};

function tripWithDates() {
  const st = createDefaultState(opts());
  const trip = st.trips[st.activeTripId];
  trip.startDate = '2030-12-20';
  trip.endDate = '2031-01-10';
  readyTrip(trip, TH, 'he', idGen('r')); // the suggested route and the budget template
  trip.budget.totalMinor = 1500000;
  const other = structuredClone(trip);
  other.id = 'other-trip';
  st.trips[other.id] = other;
  return st;
}

test('C-1: clearing removes only the trip dates; stops, budget and every other field stay', () => {
  const st = tripWithDates();
  const trip = st.trips[st.activeTripId];
  assert.ok(trip.destinations.length > 0, 'the sample trip has stops');
  const before = structuredClone(trip);
  assert.equal(clearTripDates(st), true);
  assert.equal(trip.startDate, null);
  assert.equal(trip.endDate, null);
  assert.deepEqual({ ...trip, startDate: before.startDate, endDate: before.endDate }, before, 'nothing but the dates changed');
});

test('C-2: other trips and the rest of the state are not touched', () => {
  const st = tripWithDates();
  const otherBefore = structuredClone(st.trips['other-trip']);
  const settingsBefore = structuredClone(st.settings);
  clearTripDates(st);
  assert.deepEqual(st.trips['other-trip'], otherBefore);
  assert.deepEqual(st.settings, settingsBefore);
});

test('C-3: a trip with no dates reports no change, and a new user still starts with no dates', () => {
  const st = createDefaultState(opts());
  readyTrip(st.trips[st.activeTripId], TH, 'he', idGen('r'));
  assert.equal(st.trips[st.activeTripId].startDate ?? null, null);
  assert.equal(st.trips[st.activeTripId].endDate ?? null, null);
  assert.equal(clearTripDates(st), false);
});

test('C-4: the Settings dates card has "ניקוי התאריכים", and it asks first in its own dialog', () => {
  const html = readText('index.html');
  const card = html.slice(html.indexOf('aria-labelledby="set-dates-title"'), html.indexOf('</section>', html.indexOf('aria-labelledby="set-dates-title"')));
  assert.match(card, /<button[^>]*data-action="dates-clear-open"[^>]*data-i18n="form\.clearDates"/, 'clear button in the Settings dates card');
  assert.match(html, /<dialog[^>]*id="dlg-dates-clear"/, 'confirmation dialog');
  const dlg = html.slice(html.indexOf('id="dlg-dates-clear"'), html.indexOf('</dialog>', html.indexOf('id="dlg-dates-clear"')));
  assert.match(dlg, /data-action="dates-clear-yes"/, 'a yes button');
  assert.match(dlg, /data-close/, 'a cancel button');
  for (const f of ['locales/he.json', 'locales/en.json']) {
    const l = readJson(f);
    for (const k of ['datesClear.title', 'datesClear.text']) assert.ok(l[k], `${f} has ${k}`);
  }
  assert.equal(readJson('locales/he.json')['datesClear.title'], 'לנקות את תאריכי הטיול?');
});

test('C-5: the old home dates sheet and its open, save and clear code are gone (no dead code)', () => {
  const html = readText('index.html');
  const app = readText('src/js/app.js');
  assert.doesNotMatch(html, /id="dlg-dates"/);
  assert.doesNotMatch(html, /data-form="dates"/);
  assert.doesNotMatch(html, /data-clear="dates"/);
  assert.doesNotMatch(app, /#dlg-dates'|sheets\.dates|data-form="dates"|part === 'dates'|name === 'dates'/);
  assert.match(app, /clearTripDates/, 'Settings uses the core clear');
});

test('C-6: the version rose from 1.4.3 (now 1.4.10, pinned by T1410-7) in all three places (rule 18)', () => {
  assert.equal(readJson('package.json').version, '1.4.10');
  assert.equal(readJson('config/app.config.json').appVersion, '1.4.10');
  assert.match(readText('sw.js'), /VERSION = '1\.4\.10'/);
});
