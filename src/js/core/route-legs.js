// 1.7.4 (plan 1.7, PR 5): the way between two stops, as a Google Maps directions link.
// Only the names the user entered (and the country, so a short name finds the right place). No coordinates, times or
// distances are made up, and no travel mode is forced: Google picks the way, ferries included. Maps URLs need no API
// key (the official Maps URLs guide, see docs/GOALS_1.7.md). The link opens only on the user's tap (rule 5).

const clean = (name) => (typeof name === 'string' ? name.trim() : '');

/** The directions link from one stop name to the next, or null when a name is missing or both are the same. */
export function legUrl(from, to, { base, region } = {}) {
  const a = clean(from);
  const b = clean(to);
  if (!a || !b || a === b || typeof base !== 'string' || !base) return null;
  const where = (name) => encodeURIComponent(region ? `${name}, ${region}` : name);
  return `${base}&origin=${where(a)}&destination=${where(b)}`;
}

/** One leg per pair of stops, in the order given: { fromId, toId, from, to, url }. url is null when it cannot be built. */
export function routeLegs(stops, opts = {}) {
  const list = Array.isArray(stops) ? stops.filter((s) => s && s.id) : [];
  const out = [];
  for (let i = 1; i < list.length; i += 1) {
    const a = list[i - 1];
    const b = list[i];
    out.push({ fromId: a.id, toId: b.id, from: clean(a.name), to: clean(b.name), url: legUrl(a.name, b.name, opts) });
  }
  return out;
}
