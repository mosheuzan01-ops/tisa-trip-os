// 1.7.6: "who brings what", one list shared with the trip members (owner decision 2026-12-16). Pure functions, no DOM.
// An item: { id, name, who, done }. `who` is a participant id (trip.people) or null (nobody yet). Fields this version
// does not know are kept on edit. The list travels in the sync as the shared kind 'bring' (core/sync-map.js).
// Tested in tests/bring-176.test.js.
export const BRING_NAME_MAX = 60;

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/** Problems with an item, as short codes. `keep`: a participant the item already has stays allowed even if removed. */
export function validateBring({ name, who } = {}, people = [], { keep = null } = {}) {
  const errors = [];
  const n = String(name ?? '').trim();
  if (!n) errors.push('name.missing');
  else if (n.length > BRING_NAME_MAX) errors.push('name.tooLong');
  if (who !== null && who !== undefined && who !== '') {
    const p = (Array.isArray(people) ? people : []).find((x) => x?.id === who);
    if (!p || (p.removed && who !== keep)) errors.push('who.invalid');
  }
  return errors;
}

/** A saved item. Editing keeps the id, the tick and unknown fields. */
export function makeBring(input, makeId, existing = null) {
  const who = input?.who === '' || input?.who === undefined ? null : input.who;
  return {
    ...(existing ?? {}),
    id: existing?.id ?? makeId(),
    name: String(input?.name ?? '').trim(),
    who,
    done: existing?.done ?? false,
  };
}

/** The items that can be drawn. Broken entries stay in the data; they are only not drawn. */
export const cleanBring = (list) => (Array.isArray(list) ? list : [])
  .filter((x) => isObj(x) && typeof x.id === 'string' && x.id !== '' && typeof x.name === 'string');

/** Counts for the section head: total, packed, still open, and open with nobody on it yet. */
export function bringSummary(list) {
  const items = cleanBring(list);
  const done = items.filter((x) => x.done === true).length;
  return { total: items.length, done, open: items.length - done, nobody: items.filter((x) => x.done !== true && !x.who).length };
}
