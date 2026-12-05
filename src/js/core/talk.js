// 1.3.9 PR 4 (owner, 2026-12-05): Travel Talk, border control. Pure functions, no DOM; tests/talk-screen-139.test.js.
// The English sentences are shown to (or read by the user to) the immigration officer, so they are fixed text and never
// translated; they live with the country facts in data/info/<id>.json ("talk"), passed in here as `text`. The declaration is built only from the confirmed exit flight (a flight marked booked or paid): no exit
// flight, no sentence. It never states a length of stay and never says the stay is allowed. The stay warnings are for
// the user only, in the app language; their limit comes from data/info/<id>.json (entry.stayLimit), never from code.
import { daysBetween, isIsoDate } from './trip.js';
import { docOf, isValidEntry } from './trip-docs.js';

const CONFIRMED = ['booked', 'paid'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const str = (v) => typeof v === 'string' && v.trim() !== '';

const list = (v) => (Array.isArray(v) ? v : []);
const entryOf = (trip) => (isValidEntry(trip?.entry) ? trip.entry : null);

/** Flights the user marked booked or paid, with a valid date, in date and time order. */
export function confirmedFlights(trip) {
  return list(trip?.transfers)
    .filter((x) => x?.kind === 'flight' && CONFIRMED.includes(x.status) && isIsoDate(x.date))
    .sort((a, b) => `${a.date} ${a.time ?? ''}`.localeCompare(`${b.date} ${b.time ?? ''}`));
}

/** Arrival = the first confirmed flight; exit = the last one, only when there are two or more (one flight is the way in). */
export function entryFlights(trip) {
  const f = confirmedFlights(trip);
  return { arrival: f[0] ?? null, exit: f.length > 1 ? f[f.length - 1] : null };
}

/** "2031-01-20" -> "20 January 2031" (English, as said to the officer). */
export function exitDateText(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** The main declaration, or { ok: false, reason: 'noExitFlight' } (the screen then shows a task in Hebrew). */
export function declaration(trip, text) {
  const { exit } = entryFlights(trip);
  if (!exit || !str(text?.declaration)) return { ok: false, reason: 'noExitFlight' };
  return {
    ok: true,
    flightId: exit.id,
    exitDate: exit.date,
    text: text.declaration.replace('{exitDate}', exitDateText(exit.date)),
  };
}

/**
 * The ready sentences, in the approved order. One that points at a document shows only when that document is attached
 * (and its record is there); "arrival card" also needs the user's "I submitted the TDAC". Each carries the document to open.
 */
export function readySentences(trip, text) {
  const out = [];
  const { exit } = entryFlights(trip);
  if (exit && docOf(trip, { list: 'transfers', id: exit.id })) out.push({ key: 'returnTicket', doc: { list: 'transfers', id: exit.id } });
  const hotel = list(trip?.checkins).filter((h) => h?.kind === 'hotel').sort((a, b) => String(a.date).localeCompare(String(b.date)))
    .find((h) => docOf(trip, { list: 'checkins', id: h.id }));
  if (hotel) out.push({ key: 'hotelBooking', doc: { list: 'checkins', id: hotel.id } });
  out.push({ key: 'screen' });
  if (entryOf(trip)?.tdacConfirmed && docOf(trip, { entry: 'tdac' })) out.push({ key: 'arrivalCard', doc: { entry: 'tdac' } });
  out.push({ key: 'oneMoment' });
  return out.map((s) => ({ ...s, text: text?.sentences?.[s.key] ?? '' })).filter((s) => s.text);
}

/** Nights between the arrival and exit flights, or null without both. */
export function stayNights(trip) {
  const { arrival, exit } = entryFlights(trip);
  return arrival && exit ? daysBetween(arrival.date, exit.date) : null;
}

/**
 * Warnings for the user (never shown to the officer, never read aloud). The exemption warning starts at the limit itself
 * (30 nights, not 31): no official source says how the arrival day is counted, so it warns early. No limit, no number.
 * @returns {{ key: string, nights?: number, days?: number }[]}
 */
export function stayWarnings(trip, stayLimit) {
  const out = [];
  const e = entryOf(trip) ?? { status: 'pending', visaValidUntil: null, admittedUntil: null };
  const { exit } = entryFlights(trip);
  const nights = stayNights(trip);
  if (e.status === 'pending') out.push({ key: 'pending' });
  if (nights === null) {
    out.push({ key: 'missingFlight' });
    return out;
  }
  const days = Number.isInteger(stayLimit?.days) && stayLimit.days > 0 ? stayLimit.days : null;
  if (e.status === 'exempt' && days !== null && nights >= days) out.push({ key: 'overExemption', nights, days });
  if (e.status === 'visa' && e.visaValidUntil && exit.date > e.visaValidUntil) out.push({ key: 'afterVisa' });
  if (e.admittedUntil && exit.date > e.admittedUntil) out.push({ key: 'afterStamp' });
  return out;
}
