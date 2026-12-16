// 1.7.7: "recent changes" (owner decision 2026-12-16). Shared changes that came in from the cloud and changed the trip
// on this phone, newest first, at most 20. Kept in the sync state on this phone only (latisa:sync:v1), never in the
// trip data or a backup. No author: the server does not return who changed a record. Pure functions, no DOM.
// The engine (core/sync-engine.js) makes the entries; tests in tests/recent-177.test.js.
export const RECENT_MAX = 20;
const NAME_MAX = 60;
export const RECENT_KINDS = ['stop', 'place', 'transfer', 'person', 'repayment', 'expense', 'bring'];

const str = (x) => (typeof x === 'string' ? x.trim() : '');

/** The item's own name as it is stored (data = a record's data, { o, v }). '' when it has none. */
export function changeName(kind, data) {
  const v = data?.v;
  if (!v || typeof v !== 'object') return '';
  let name = '';
  if (kind === 'transfer') name = [str(v.from), str(v.to)].filter(Boolean).join(' – ');
  else if (kind === 'expense') name = str(v.description);
  else if (kind !== 'repayment') name = str(v.name) || str(v.title);
  return name.slice(0, NAME_MAX);
}

/** One entry for a shared record the sync took, or null when nothing on the phone changed. */
export function changeOf({ tripId, kind, recId, local, row, nowIso }) {
  if (row.deleted && !local) return null;
  const action = row.deleted ? 'removed' : local ? 'changed' : 'added';
  return { tripId, kind, recId, action, name: changeName(kind, row.deleted ? local : row.data), at: row.server_at ?? nowIso };
}

/** New entries first (newest first), then the old ones, at most RECENT_MAX. */
export function addRecent(list, changes) {
  const fresh = [...(changes ?? [])].sort((a, b) => String(b.at).localeCompare(String(a.at)));
  return [...fresh, ...(Array.isArray(list) ? list : [])].slice(0, RECENT_MAX);
}

export const recentFor = (list, tripId) => (Array.isArray(list) ? list : []).filter((x) => x?.tripId === tripId);
