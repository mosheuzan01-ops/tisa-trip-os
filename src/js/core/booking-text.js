// 1.7.3: flights from a pasted booking confirmation. Pure functions, no DOM; tested in tests/paste-173.test.js.
// The text stays on the phone. Only what is written is taken, and nothing is guessed: a date needs its year, a route
// needs two airport codes (TLV → BKK, TLV-BKK, or "(TLV) ... (BKK)"), and a field that is not found stays empty and is
// listed as missing. Dates with slashes or dots are read day first, as in Israel (05/04/2030 = 5 April). Each flight
// number starts a part of the text; the route, date and time are looked for only in that part.
import { isIsoDate } from './trip.js';

// Two characters for the airline (a letter in them), 1-4 digits; not inside a longer word or number.
const FLIGHT = /(?<![A-Za-z0-9])([A-Z][A-Z0-9]|[0-9][A-Z])\s?(\d{1,4})(?![A-Za-z0-9])/g;
const ROUTE_ARROW = /(?<![A-Za-z])([A-Z]{3})\s*(?:→|->|-|–|—|>|to)\s*([A-Z]{3})(?![A-Za-z])/;
const ROUTE_BRACKETS = /\(([A-Z]{3})\)/g;
const EN_MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
// Hebrew month names from the platform (Intl), so no copy lives in this file (B9): month -> 1..12.
const HE_MONTHS = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [
  new Intl.DateTimeFormat('he', { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2030, i, 1))), i + 1]));
const EN = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?';
// \u05D1 below: the optional Hebrew one-letter prefix "in" before a month name ("20 in-April").
const DATES = [
  { re: /(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/, ymd: (m) => [m[1], m[2], m[3]] },
  { re: /(?<!\d)(\d{1,2})[./](\d{1,2})[./](\d{4})(?!\d)/, ymd: (m) => [m[3], m[2], m[1]] },
  { re: new RegExp(`(?<!\\d)(\\d{1,2})\\s+${EN},?\\s+(\\d{4})(?!\\d)`, 'i'), ymd: (m) => [m[3], EN_MONTHS.indexOf(m[2].toLowerCase()) + 1, m[1]] },
  { re: new RegExp(`(?<![A-Za-z])${EN}\\s+(\\d{1,2}),?\\s+(\\d{4})(?!\\d)`, 'i'), ymd: (m) => [m[3], EN_MONTHS.indexOf(m[1].toLowerCase()) + 1, m[2]] },
  { re: new RegExp(`(?<!\\d)(\\d{1,2})\\s+\\u05D1?(${Object.keys(HE_MONTHS).join('|')})\\s+(\\d{4})(?!\\d)`), ymd: (m) => [m[3], HE_MONTHS[m[2]], m[1]] },
];
const TIME = /(?<![\d:])([01]?\d|2[0-3]):([0-5]\d)(?![\d:])(?:\s*([AaPp])\.?[Mm]\.?)?/;

const pad = (n) => String(n).padStart(2, '0');

/** The first date in the part: { found, iso }. A date that is written but does not exist gives found with iso ''. */
function findDate(part) {
  let best = null;
  for (const d of DATES) {
    const m = part.match(d.re);
    if (m && (best === null || m.index < best.m.index)) best = { m, d };
  }
  if (!best) return '';
  const [y, mo, da] = best.d.ymd(best.m).map(Number);
  const iso = `${y}-${pad(mo)}-${pad(da)}`;
  return isIsoDate(iso) ? iso : '';
}

function findTime(part) {
  const m = part.match(TIME);
  if (!m) return '';
  let h = Number(m[1]);
  if (m[3]) {
    if (h < 1 || h > 12) return '';
    h = (h % 12) + (/p/i.test(m[3]) ? 12 : 0);
  }
  return `${pad(h)}:${m[2]}`;
}

function findRoute(part) {
  const a = part.match(ROUTE_ARROW);
  if (a) return [a[1], a[2]];
  const b = [...part.matchAll(ROUTE_BRACKETS)].map((m) => m[1]);
  return b.length >= 2 ? [b[0], b[1]] : ['', ''];
}

/**
 * The flights written in a booking confirmation.
 * @returns {{ flights: { flightNo, from, to, date, time, missing: ('from'|'to'|'date')[] }[] }}
 */
export function parseBookingText(text) {
  if (typeof text !== 'string' || !text.trim()) return { flights: [] };
  // A flight number with neither a route nor a date in its part was cut short by what came next (a gate, a terminal,
  // or the same flight written again in the details): the next candidate is dropped and its text joins this flight.
  // The last candidate with nothing is dropped. Repeated until nothing changes.
  let hits = [...text.matchAll(FLIGHT)];
  let rows;
  for (;;) {
    rows = hits.map((m, i) => {
      const part = text.slice(m.index + m[0].length, i + 1 < hits.length ? hits[i + 1].index : text.length);
      const [from, to] = findRoute(part);
      return { m, from, to, date: findDate(part), time: findTime(part) };
    });
    const empty = rows.findIndex((r) => !r.from && !r.date);
    if (empty < 0) break;
    hits = hits.filter((_, i) => i !== (empty + 1 < hits.length ? empty + 1 : empty));
  }
  const flights = [];
  const seen = new Set();
  for (const { m, from, to, date, time } of rows) {
    const key = `${m[1]}${m[2]}|${date}`;
    if (seen.has(key)) continue; // the same flight written twice (a summary and the details)
    seen.add(key);
    const missing = [!from && 'from', !to && 'to', !date && 'date'].filter(Boolean);
    flights.push({ flightNo: `${m[1]} ${m[2]}`, from, to, date, time, missing });
  }
  return { flights };
}
