// 1.7.3 (plan 1.7, PR 4): flights from a pasted booking confirmation, and the trip as a calendar file (.ics).
// The text never leaves the phone. Only what is written in it is taken; a missing year, route or date is never
// guessed, and such a flight is shown as "missing" and not added. Dates with slashes or dots are day first (Israel).
// Nothing is saved before the preview and a yes; the same dedupe as the flights file (number + date).
// Browser check: scripts/qa/paste-173-browser.cjs. Written before the code (TDD). Sample data only (rule 16).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readText, readJson } from './helpers.js';
import * as bookingMod from '../src/js/core/booking-text.js';
import * as icsMod from '../src/js/core/ics.js';

const { parseBookingText } = bookingMod;
const { buildIcs, icsEscape, foldLine } = icsMod;
const fn = (name, f) => assert.equal(typeof f, 'function', `${name} is exported`);

test('P173-1: an English confirmation with two flights, arrows and month names', () => {
  fn('parseBookingText', parseBookingText);
  const text = `Booking reference: ABC123
Flight ZZ 101  TLV → BKK
Departure: 12 Mar 2030, 08:05
Flight ZZ102 BKK - TLV
Mar 30, 2030 at 11:40 PM`;
  const r = parseBookingText(text);
  assert.deepEqual(r.flights, [
    { flightNo: 'ZZ 101', from: 'TLV', to: 'BKK', date: '2030-03-12', time: '08:05', missing: [] },
    { flightNo: 'ZZ 102', from: 'BKK', to: 'TLV', date: '2030-03-30', time: '23:40', missing: [] },
  ]);
});

test('P173-2: Hebrew text, airports in brackets, day-first numeric dates', () => {
  fn('parseBookingText', parseBookingText);
  const text = `טיסה מספר ZZ 7
מתל אביב (TLV) לבנגקוק (BKK)
תאריך: 05/04/2030 שעה 14:30

טיסה ZZ 8 מבנגקוק (BKK) לתל אביב (TLV)
ב-20 באפריל 2030, 09:00`;
  const r = parseBookingText(text);
  assert.deepEqual(r.flights.map(({ flightNo, from, to, date, time }) => [flightNo, from, to, date, time]), [
    ['ZZ 7', 'TLV', 'BKK', '2030-04-05', '14:30'],
    ['ZZ 8', 'BKK', 'TLV', '2030-04-20', '09:00'],
  ]);
});

test('P173-3: nothing is guessed: no year, no route or an impossible date leaves the field empty and marks it missing', () => {
  fn('parseBookingText', parseBookingText);
  const noYear = parseBookingText('Flight ZZ 55 TLV-BKK on 12 March, 10:00').flights[0];
  assert.equal(noYear.date, '');
  assert.deepEqual(noYear.missing, ['date']);
  const noRoute = parseBookingText('Flight ZZ 56 on 2030-03-12 10:00').flights[0];
  assert.equal(noRoute.from, '');
  assert.equal(noRoute.to, '');
  assert.deepEqual(noRoute.missing, ['from', 'to']);
  assert.deepEqual(parseBookingText('Flight ZZ 57 TLV-BKK 31/02/2030').flights[0].missing, ['date']);
  const noTime = parseBookingText('Flight ZZ 58 TLV-BKK 2030-03-12').flights[0];
  assert.equal(noTime.time, '');
  assert.deepEqual(noTime.missing, [], 'time is optional, as in the form');
});

test('P173-4: not a flight number: years, prices, codes inside words; empty and junk text', () => {
  fn('parseBookingText', parseBookingText);
  assert.deepEqual(parseBookingText('').flights, []);
  assert.deepEqual(parseBookingText(null).flights, []);
  assert.deepEqual(parseBookingText('Total 2030 USD 450, booking ref AB12CD, room 12').flights, []);
  assert.deepEqual(parseBookingText('lorem ipsum dolor').flights, []);
  // the same flight written twice (summary and details) is one flight
  const twice = parseBookingText('ZZ 101 TLV → BKK 12 Mar 2030 08:05\nItinerary: ZZ101 TLV → BKK 12 Mar 2030 08:05');
  assert.equal(twice.flights.length, 1);
  // a gate or terminal that looks like a flight number does not cut the flight before it
  const gate = parseBookingText('Flight ZZ 101 Gate B2 4 TLV → BKK 12 Mar 2030 08:05').flights;
  assert.deepEqual(gate.map((f) => [f.flightNo, f.from, f.date]), [['ZZ 101', 'TLV', '2030-03-12']]);
  // a list of flight numbers first, then the details of each
  const list = parseBookingText('Flights: ZZ 101, ZZ 102\nZZ 101 TLV → BKK 12 Mar 2030 08:05\nZZ 102 BKK → TLV 30 Mar 2030 23:40').flights;
  assert.deepEqual(list.map((f) => [f.flightNo, f.from, f.to, f.date]), [['ZZ 101', 'TLV', 'BKK', '2030-03-12'], ['ZZ 102', 'BKK', 'TLV', '2030-03-30']]);
});

test('P173-5: the found flights go through the same import as the file (same dedupe, nothing overwritten)', () => {
  const view = readText('src/js/transfers-view.js');
  assert.match(view, /parseBookingText/);
  assert.match(view, /importFlights\(/);
  const html = readText('index.html');
  assert.match(html, /<dialog class="sheet dmetal" id="dlg-flights-paste"/);
  assert.match(html, /<textarea[^>]*name="booking-text"/);
  assert.match(html, /data-action="flights-paste"/);
  assert.match(html, /data-action="flights-paste-check"/);
  assert.match(html, /data-action="flights-paste-confirm"/);
});

const trip = {
  id: 't1',
  destinations: [{ id: 's1', name: 'תחנה, א', startDate: '2030-03-12', endDate: '2030-03-15' }, { id: 'bad' }],
  transfers: [
    { id: 'f1', kind: 'flight', flightNo: 'ZZ 101', from: 'TLV', to: 'BKK', date: '2030-03-12', time: '08:05' },
    { id: 'b1', kind: 'bus', from: 'א', to: 'ב', date: '2030-03-15', time: '' },
  ],
  checkins: [{ id: 'c1', kind: 'hotel', title: 'מלון; דוגמה', date: '2030-03-12', time: '14:00', done: false }],
};

test('P173-6: the calendar file: one all-day event per stop, transfer and check-in; times stay in the title', () => {
  fn('buildIcs', buildIcs);
  const ics = buildIcs(trip, { now: '2030-01-01T00:00:00.000Z', labels: { checkin: "צ'ק-אין" } });
  assert.ok(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:'));
  assert.ok(ics.endsWith('END:VCALENDAR\r\n'));
  assert.equal(ics.split('BEGIN:VEVENT').length - 1, 4, 'stop, flight, bus, check-in; the broken stop is left out');
  assert.match(ics, /UID:s1@latisa\r\nDTSTAMP:20300101T000000Z\r\nDTSTART;VALUE=DATE:20300312\r\nDTEND;VALUE=DATE:20300316\r\nSUMMARY:תחנה\\, א\r\n/);
  assert.match(ics, /SUMMARY:08:05 ZZ 101 TLV → BKK\r\n/);
  assert.match(ics, /UID:b1@latisa\r\nDTSTAMP:20300101T000000Z\r\nDTSTART;VALUE=DATE:20300315\r\nDTEND;VALUE=DATE:20300316\r\nSUMMARY:א → ב\r\n/);
  assert.match(ics, /SUMMARY:14:00 צ'ק-אין: מלון\\; דוגמה\r\n/);
  assert.doesNotMatch(ics, /\r\n(?!\r\n)[^\r\n]{76,}/, 'no line over 75 characters');
});

test('P173-7: escaping and folding (RFC 5545)', () => {
  fn('icsEscape', icsEscape);
  fn('foldLine', foldLine);
  assert.equal(icsEscape('a,b;c\\d\ne'), 'a\\,b\\;c\\\\d\\ne');
  const long = `SUMMARY:${'א'.repeat(60)}`;
  const folded = foldLine(long);
  for (const part of folded.split('\r\n')) assert.ok(new TextEncoder().encode(part).length <= 75, 'each part fits 75 octets');
  assert.equal(folded.split('\r\n').map((p, i) => (i ? p.slice(1) : p)).join(''), long, 'unfolds back to the same line');
});

test('P173-8: the calendar screen offers the file; copy in Hebrew and English', () => {
  const html = readText('index.html');
  assert.match(html, /data-action="cal-ics"/);
  assert.match(readText('src/js/calendar-view.js'), /buildIcs/);
  const he = readJson('locales/he.json');
  const en = readJson('locales/en.json');
  for (const k of ['cal.ics', 'cal.icsHint', 'flights.paste.open', 'flights.paste.title', 'flights.paste.hint', 'flights.paste.check', 'flights.paste.confirm', 'flights.paste.none', 'flights.paste.missing']) {
    assert.ok(he[k], `he ${k}`);
    assert.ok(en[k], `en ${k}`);
  }
});

test('P173-9: the version rose to 1.7.3 in all three places (now 1.9.10, pinned by R177-5) (rule 18)', () => {
  assert.equal(readJson('package.json').version, '1.9.10');
  assert.equal(readJson('config/app.config.json').appVersion, '1.9.10');
  assert.match(readText('sw.js'), /const VERSION = '1\.9\.10'/);
});
