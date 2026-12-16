// 1.7.3: the trip as a calendar file (.ics, RFC 5545) for the phone's own calendar. Pure functions, no DOM; tested in
// tests/paste-173.test.js. Every entry is an all-day event: stops over their nights, transfers and check-ins on their
// date. Times are kept in the title as they were entered (a transfer has no time zone, so a timed event could land at
// the wrong hour). Made on the phone and saved as a file; nothing is sent anywhere.
import { isIsoDate } from './trip.js';
import { addDays, cleanStops, sortStops } from './itinerary.js';
import { sortTransfers } from './transfers.js';

const CRLF = '\r\n';

/** TEXT value escaping: backslash, semicolon, comma, new line. */
export const icsEscape = (s) => String(s ?? '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

/** Fold a content line to 75 octets (UTF-8), never inside a character; continuation lines start with a space. */
export function foldLine(line) {
  const enc = new TextEncoder();
  const parts = [];
  let cur = '';
  let size = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    const limit = parts.length ? 74 : 75; // a continuation line also carries its leading space
    if (size + n > limit) { parts.push(cur); cur = ''; size = 0; }
    cur += ch;
    size += n;
  }
  parts.push(cur);
  return parts.join(`${CRLF} `);
}

const day = (iso) => iso.replace(/-/g, '');
const stamp = (iso) => iso.replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');

function event(uid, now, start, endExclusive, summary) {
  return ['BEGIN:VEVENT', `UID:${uid}@latisa`, `DTSTAMP:${stamp(now)}`, `DTSTART;VALUE=DATE:${day(start)}`,
    `DTEND;VALUE=DATE:${day(endExclusive)}`, `SUMMARY:${icsEscape(summary)}`, 'END:VEVENT'];
}

/**
 * @param trip the active trip
 * @param {{ now: string, labels: { checkin: string } }} opts now: an ISO time (DTSTAMP)
 * @returns {string} the file text, CRLF line ends
 */
export function buildIcs(trip, { now, labels }) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//LATISA//Trip//HE', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH'];
  for (const s of sortStops(cleanStops(trip?.destinations))) {
    lines.push(...event(s.id, now, s.startDate, addDays(s.endDate, 1), s.name)); // the leaving day included, as in the calendar
  }
  const transfers = sortTransfers((Array.isArray(trip?.transfers) ? trip.transfers : []).filter((x) => x && typeof x.id === 'string' && isIsoDate(x.date)));
  for (const x of transfers) {
    const title = [x.time, x.flightNo, `${x.from} → ${x.to}`].filter(Boolean).join(' ');
    lines.push(...event(x.id, now, x.date, addDays(x.date, 1), title));
  }
  for (const c of (Array.isArray(trip?.checkins) ? trip.checkins : []).filter((x) => x && typeof x.id === 'string' && isIsoDate(x.date))) {
    lines.push(...event(c.id, now, c.date, addDays(c.date, 1), [c.time, `${labels.checkin}: ${c.title}`].filter(Boolean).join(' ')));
  }
  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join(CRLF) + CRLF;
}
