// 1.7.1 (plan 1.7, PR 2): the day view. Places planned for a day appear in that day of the calendar, and during the
// trip the stop you are at (the route opens on it, 1.7.0) lists what is planned for today: transfers, check-ins,
// places, open tasks. Nothing is guessed: only what the user entered for that date.
// Browser check: scripts/qa/day-171-browser.cjs. Written before the code (TDD).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readText, readJson } from './helpers.js';
import * as calendar from '../src/js/core/calendar.js';

const { buildCalendar, placesOnDay } = calendar;

const html = readText('index.html');
const he = readJson('locales/he.json');
const en = readJson('locales/en.json');

const trip = {
  startDate: '2030-12-20', endDate: '2030-12-22',
  destinations: [{ id: 's1', name: 'תחנה א', startDate: '2030-12-20', endDate: '2030-12-22' }],
  places: [
    { id: 'p1', name: 'מקום ב', category: 'food', status: 'want', plannedDate: '2030-12-21' },
    { id: 'p2', name: 'מקום א', category: 'beach', status: 'visited', plannedDate: '2030-12-21' },
    { id: 'p3', name: 'בלי יום', category: 'sight', status: 'want', plannedDate: null },
    { id: 'p4', name: 'יום אחר', category: 'sight', status: 'want', plannedDate: '2030-12-22' },
    { name: 'שבור, בלי מזהה', plannedDate: '2030-12-21' },
    null,
  ],
  transfers: [], tasks: [], expenses: [], checkins: [],
};

test('D171-1: places planned for a day, in the order they were saved; broken entries and other days are left out', () => {
  assert.equal(typeof placesOnDay, 'function', 'core/calendar.js exports placesOnDay');
  assert.deepEqual(placesOnDay(trip.places, '2030-12-21').map((p) => p.id), ['p1', 'p2']);
  assert.deepEqual(placesOnDay(trip.places, '2030-12-20'), []);
  assert.deepEqual(placesOnDay(undefined, '2030-12-21'), []);
  const p = placesOnDay(trip.places, '2030-12-21')[0];
  assert.deepEqual(p, { id: 'p1', name: 'מקום ב', category: 'food', status: 'want' });
});

test('D171-2: every calendar day carries its planned places', () => {
  const cal = buildCalendar(trip, '2030-12-21');
  assert.deepEqual(cal.days.map((d) => d.places?.length), [0, 2, 1]);
  assert.equal(cal.days[1].isToday, true);
  assert.equal(buildCalendar({ ...trip, places: undefined }, '2030-12-21').days[1].places?.length, 0);
});

test('D171-3: the calendar draws a planned place with the pin icon', () => {
  const view = readText('src/js/calendar-view.js');
  assert.match(view, /d\.places/);
  assert.match(view, /cal-place/);
  assert.match(view, /'i-pin'/);
  assert.match(view, /'cal\.place'/);
});

test('D171-4: during the trip, today\'s plan sits inside the stop you are at; the calendar link stays in Tools (TL-3)', () => {
  const view = readText('src/js/itinerary-view.js');
  assert.match(view, /buildCalendar/);
  assert.match(view, /where\.phase === 'during'/);
  assert.match(view, /'itin-today'/);
  assert.match(view, /stop\.id === where\.currentId\) li\.append\(todayPlan/);
  assert.doesNotMatch(html, /data-go="calendar"[^>]*itin/);
});

test('D171-5: the copy, Hebrew and English', () => {
  const want = {
    'itin.today.title': 'התוכנית להיום',
    'itin.today.none': 'אין משהו מתוכנן להיום.',
    'cal.place': 'מקום מתוכנן: {name}',
  };
  for (const [k, v] of Object.entries(want)) {
    assert.equal(he[k], v, k);
    assert.ok(typeof en[k] === 'string' && en[k].length > 0, `en ${k}`);
  }
  assert.match(he['cal.lead'], /מקומות/, 'the calendar lead mentions places');
});

test('D171-6: the version rose to 1.7.1 in all three places (now 1.7.12, pinned by R177-5)', () => {
  assert.equal(readJson('package.json').version, '1.7.12');
  assert.equal(readJson('config/app.config.json').appVersion, '1.7.12');
  assert.match(readText('sw.js'), /const VERSION = '1\.7\.12'/);
});
