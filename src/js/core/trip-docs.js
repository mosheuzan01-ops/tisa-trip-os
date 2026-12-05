// 1.3.9 PR 3 (owner, 2026-12-05): document photos and the entry status. Pure functions, no DOM; tests/docs-139.test.js.
// A document photo is an ordinary record in trip.photos with kind "doc". Its file lives in the existing IndexedDB store
// (photo-store.js), so the existing photo backup ZIP carries it; it never shows in the gallery or the slideshow.
// Where it belongs: a flight (trip.transfers, kind "flight") or a hotel (trip.checkins, kind "hotel") through
// docPhotoId, or the entry status (trip.entry.docs: TDAC or visa). Nothing here reads, guesses or checks a document's
// contents: the dates in trip.entry are typed by the user from the document.
import { isIsoDate } from './trip.js';
import { cleanPhotos, isDocPhoto, galleryPhotos } from './photos.js';

export { isDocPhoto, galleryPhotos };

export const ENTRY_STATUSES = ['exempt', 'visa', 'pending'];
export const ENTRY_DOC_KINDS = ['tdac', 'visa'];
/** Which list items may carry a document: flights and hotels only. */
const TARGETS = { transfers: 'flight', checkins: 'hotel' };

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const dateOrNull = (v) => (v === null || v === undefined || v === '' ? null : v);

export const emptyEntry = () => ({ status: 'pending', visaValidUntil: null, admittedUntil: null, tdacConfirmed: false, docs: [] });

/** True when an entry object has the saved shape (used by validateState and the migration). */
export function isValidEntry(e) {
  return isObj(e) && ENTRY_STATUSES.includes(e.status)
    && (e.visaValidUntil === null || isIsoDate(e.visaValidUntil))
    && (e.admittedUntil === null || isIsoDate(e.admittedUntil))
    && typeof e.tdacConfirmed === 'boolean'
    && Array.isArray(e.docs);
}

/** Problems with an entry edit, as message keys. Empty dates are allowed (they mean "not entered"). */
export function validateEntryEdit(input = {}) {
  const errors = [];
  if (input.status !== undefined && !ENTRY_STATUSES.includes(input.status)) errors.push('status.invalid');
  for (const k of ['visaValidUntil', 'admittedUntil']) {
    const v = dateOrNull(input[k]);
    if (v !== null && !isIsoDate(v)) errors.push(`${k}.invalid`);
  }
  return errors;
}

/** A new trip with the entry changed. Fields not given stay; the visa date is kept only on "visa". Bad input: same trip. */
export function updateEntry(trip, input = {}) {
  if (validateEntryEdit(input).length) return trip;
  const cur = isValidEntry(trip?.entry) ? trip.entry : emptyEntry();
  const next = { ...cur };
  if (input.status !== undefined) next.status = input.status;
  for (const k of ['visaValidUntil', 'admittedUntil']) if (input[k] !== undefined) next[k] = dateOrNull(input[k]);
  if (input.tdacConfirmed !== undefined) next.tdacConfirmed = input.tdacConfirmed === true;
  if (next.status !== 'visa') next.visaValidUntil = null;
  return { ...trip, entry: next };
}

/** The photo id a target points at, or null. Target: { list: 'transfers'|'checkins', id } or { entry: 'tdac'|'visa' }. */
function linkedId(trip, target) {
  if (target?.entry) return (isValidEntry(trip?.entry) ? trip.entry.docs : []).find((d) => d?.kind === target.entry)?.photoId ?? null;
  const item = (Array.isArray(trip?.[target?.list]) ? trip[target.list] : []).find((x) => x?.id === target?.id);
  return typeof item?.docPhotoId === 'string' ? item.docPhotoId : null;
}

function targetOk(trip, target) {
  if (target?.entry !== undefined) return ENTRY_DOC_KINDS.includes(target.entry);
  const kind = TARGETS[target?.list];
  return Boolean(kind) && (Array.isArray(trip?.[target.list]) ? trip[target.list] : []).some((x) => x?.id === target.id && x?.kind === kind);
}

/** The document photo record of a target, or null. */
export function docOf(trip, target) {
  const id = linkedId(trip, target);
  return id ? cleanPhotos(trip?.photos).find((p) => p.id === id) ?? null : null;
}

/** Set (or clear, with photoId null) the link on a target. Returns a new trip. */
function link(trip, target, photoId) {
  if (target.entry) {
    const e = isValidEntry(trip.entry) ? trip.entry : emptyEntry();
    const docs = e.docs.filter((d) => d?.kind !== target.entry);
    return { ...trip, entry: { ...e, docs: photoId ? [...docs, { kind: target.entry, photoId }] : docs } };
  }
  return {
    ...trip,
    [target.list]: trip[target.list].map((x) => {
      if (x?.id !== target.id) return x;
      if (photoId) return { ...x, docPhotoId: photoId };
      const { docPhotoId, ...rest } = x;
      return rest;
    }),
  };
}

const withoutPhotos = (trip, ids) => ({ ...trip, photos: (Array.isArray(trip.photos) ? trip.photos : []).filter((p) => !ids.includes(p?.id)) });

/**
 * Attach a document photo (its file is already stored). A document that was there is replaced: its record leaves
 * trip.photos and its id comes back as `replaced`, so the caller deletes the file. The given trip is not changed.
 * @returns {{ ok: true, trip, replaced: string|null } | { ok: false }}
 */
export function attachDoc(trip, target, photo) {
  if (!targetOk(trip, target) || !isObj(photo) || typeof photo.id !== 'string' || !photo.id) return { ok: false };
  const replaced = linkedId(trip, target);
  let next = replaced ? withoutPhotos(trip, [replaced]) : { ...trip };
  next = { ...next, photos: [...(Array.isArray(next.photos) ? next.photos : []), { ...photo, kind: 'doc', featured: false }] };
  return { ok: true, trip: link(next, target, photo.id), replaced };
}

/** Remove a target's document. `removed` is the photo id whose file the caller deletes (null when there was none). */
export function detachDoc(trip, target) {
  const removed = linkedId(trip, target);
  if (!removed) return { trip, removed: null };
  return { trip: link(withoutPhotos(trip, [removed]), target, null), removed };
}

/** Before a flight or a hotel is deleted: its document records go, and their ids come back for the files. */
export function removeItemDocs(trip, list, id) {
  const one = linkedId(trip, { list, id });
  if (!one) return { trip, removed: [] };
  return { trip: withoutPhotos(trip, [one]), removed: [one] };
}
