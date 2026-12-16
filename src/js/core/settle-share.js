// 1.7.5 (plan 1.7, PR 6): "who pays whom" as plain text, to send through the phone's share sheet or the clipboard.
// Only the moves the app already worked out (core/split.js settle). A move without both people or with an amount that
// is not a positive whole number of agorot is left out, never fixed or guessed. All words come from the caller.
import { interpolate } from './i18n.js';

const goodMove = (m) => m && typeof m.from === 'string' && m.from && typeof m.to === 'string' && m.to && Number.isInteger(m.minor) && m.minor > 0;

/** The summary: a title line with the trip name, then one line per move, or the "all even" line. */
export function settleText(moves, { trip = '', nameOf, fmt, strings }) {
  const lines = [interpolate(strings.title, { trip: trip || '' }).trim()];
  const good = Array.isArray(moves) ? moves.filter(goodMove) : [];
  if (!good.length) lines.push(strings.none);
  for (const m of good) lines.push(interpolate(strings.line, { from: nameOf(m.from), to: nameOf(m.to), amount: fmt(m.minor) }));
  return lines.join('\n');
}
