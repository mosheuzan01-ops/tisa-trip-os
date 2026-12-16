// Stage 14: local-first sync. The phone stays the working copy (tisa:v1, unchanged); this module only works out
// what to send and what to take, and returns new trip objects for the app to save. It never deletes the app's data:
//  - a failure (offline, server down, paused or restricted project, session ended) throws a CloudError BEFORE anything
//    is returned, so the caller keeps both the data and the waiting changes exactly as they were;
//  - a change that loses a conflict, and a record a friend deleted, are kept as copies in sync.conflicts;
//  - the trip header (name, country, dates) is changed only by the owner; a member's local change is kept as a copy.
// Sync state lives under latisa:sync:v1 (src/js/core/storage.js). Pure apart from the api calls; tests in
// tests/stage14-sync.test.js. Conflict rule: the later edit time wins (edited_at, the phone's clock when edited).
import { tripToRecords, recordsToTrip, hashValue, recKey, parseKey, stableJson } from './sync-map.js';
import { createTrip } from './schema.js';
import { CloudError } from './cloud-api.js';
import { changeOf, addRecent } from './recent-changes.js';

const PULL_OVERLAP_MS = 120_000;
const PAGE = 1000;
const BATCH = 500;
const KEEP_COPIES = 300;
const MAX_RECORD_CHARS = 900_000; // the server refuses a record over 1 MB; a bigger one stays on the phone only
const SETTINGS_FIELDS = ['language', 'assistantQuestionLimit'];
const EPOCH = '1970-01-01T00:00:00.000Z';
const GONE = '#removed-on-this-phone'; // stands in for the shadow of a record deleted on the phone before it was linked
const UNKNOWN = '#not-known-on-this-phone'; // the shadow of a phone record whose version the account never had from this phone

const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const later = (a, b) => Date.parse(a) > Date.parse(b);

export const emptySyncState = () => ({
  v: 1, userId: null, profile: null, trips: {}, declined: {}, restorePending: false,
  conflicts: [], cloudTrips: [], recent: [], settings: { shadow: null, lastLocal: null, dirtyAt: null },
  lastSyncAt: null, lastError: null,
});

const newEntry = (role) => ({ linked: true, role, cursor: null, shadow: {}, lastLocal: {}, dirtyAt: {}, meta: { shadow: null, lastLocal: null, dirtyAt: null } });
const metaOfServer = (st) => ({ name: st?.name ?? '', countryCode: st?.country_code ?? '', startDate: st?.start_date ?? null, endDate: st?.end_date ?? null });
const settingsOf = (state) => Object.fromEntries(SETTINGS_FIELDS.map((k) => [k, state?.settings?.[k] ?? null]));

/** Mark what changed on the phone since the last look, with the time it was noticed (the edit time for LWW).
 *  Called after every save, and at the start of each sync. Mutates and returns `sync`. */
export function noteLocalChanges(sync, state, nowIso) {
  for (const [id, entry] of Object.entries(sync.trips ?? {})) {
    const trip = state?.trips?.[id];
    if (!entry.linked || !trip) continue;
    const { meta, records } = tripToRecords(trip);
    const cur = {};
    for (const [k, r] of records) cur[k] = hashValue(r.data);
    for (const [k, h] of Object.entries(cur)) if (entry.lastLocal[k] !== h) entry.dirtyAt[k] = nowIso;
    for (const k of Object.keys(entry.lastLocal)) if (!(k in cur)) entry.dirtyAt[k] = nowIso;
    entry.lastLocal = cur;
    const mh = hashValue(meta);
    if (entry.meta.lastLocal !== mh) { entry.meta.dirtyAt = nowIso; entry.meta.lastLocal = mh; }
  }
  const sh = hashValue(settingsOf(state));
  sync.settings ??= { shadow: null, lastLocal: null, dirtyAt: null };
  // The first look at a phone's settings is not an edit: a new phone takes the account's settings.
  if (sync.settings.lastLocal === null) sync.settings.lastLocal = sh;
  else if (sync.settings.lastLocal !== sh) { sync.settings.lastLocal = sh; sync.settings.dirtyAt = nowIso; }
  return sync;
}

/** How many records wait to be sent (for the "waiting to sync" indicator). */
export function pendingCount(sync, state) {
  let n = 0;
  for (const [id, entry] of Object.entries(sync.trips ?? {})) {
    const trip = state?.trips?.[id];
    if (!entry.linked || !trip) continue;
    const { meta, records } = tripToRecords(trip);
    const seen = new Set();
    for (const [k, r] of records) { seen.add(k); if (entry.shadow[k] !== hashValue(r.data)) n += 1; }
    for (const k of Object.keys(entry.shadow)) if (!seen.has(k)) n += 1;
    if (entry.role === 'owner' && hashValue(meta) !== entry.meta.shadow) n += 1;
  }
  return n;
}

async function pullAll(api, tripId, cursor) {
  const out = [];
  let since = cursor ? new Date(Date.parse(cursor) - PULL_OVERLAP_MS).toISOString() : null;
  for (;;) {
    const rows = await api.pull(tripId, since);
    out.push(...rows);
    if (rows.length < PAGE) break;
    since = rows[rows.length - 1].server_at;
  }
  return out;
}

/** Sync one linked trip. Returns { trip (or null when nothing changed here), entry, copies, notices }. Throws on failure.
 *  removed: keys this phone sent in an earlier, unfinished move and has deleted since (see migrateTrip). If the cloud
 *  still has one, it is a delete made on the phone: it is sent, not taken back from the cloud.
 *  unknown: keys of phone records with no known baseline (see migrateTrip, M2). If the cloud has one, the phone's
 *  version counts as an edit with no known time, so the cloud's version is taken and the phone's is kept as a copy. */
export async function syncTrip({ api, entry: entryIn, trip, userId, serverTrip, nowIso, removed = [], unknown = [] }) {
  const e = clone(entryIn);
  const removedHere = new Set(removed);
  const unknownHere = new Set(unknown);
  const tripId = trip.id;
  let { meta, records } = tripToRecords(trip);
  const copies = [];
  const notices = [];
  const changes = []; // 1.7.7: shared records taken from the cloud that changed the trip here
  let changed = false;
  const setShadow = (k, h) => { if (h === null) delete e.shadow[k]; else e.shadow[k] = h; };

  // ---------- the trip header: only the owner sends it ----------
  const server = metaOfServer(serverTrip);
  const sh = hashValue(server);
  const lh = hashValue(meta);
  if (e.role === 'owner') {
    if (lh !== e.meta.shadow && lh !== sh) {
      if (await api.updateTrip(tripId, meta)) e.meta.shadow = lh;
    } else if (sh !== lh) { meta = server; changed = true; e.meta.shadow = sh; } else e.meta.shadow = sh;
  } else {
    if (sh !== lh) {
      if (e.meta.shadow !== null && lh !== e.meta.shadow) {
        copies.push({ type: 'datesOwnerOnly', tripId, key: 'meta', local: meta, remote: server, at: nowIso });
        notices.push({ type: 'datesOwnerOnly', tripId });
      }
      meta = server; changed = true;
    }
    e.meta.shadow = sh;
  }

  // ---------- take what changed in the cloud ----------
  const apply = (rows) => {
    for (const row of rows) {
      if (!e.cursor || later(row.server_at, e.cursor)) e.cursor = row.server_at;
      if (row.scope !== 'shared' && row.scope !== userId) continue; // an admin may read others' personal rows: never take them
      const scope = row.scope === 'shared' ? 'shared' : 'personal';
      const k = recKey(scope, row.kind, row.rec_id);
      const rh = row.deleted ? null : hashValue(row.data);
      const local = records.get(k);
      const lhash = local ? hashValue(local.data) : null;
      const shadow = e.shadow[k] ?? (removedHere.has(k) && !local ? GONE : unknownHere.has(k) && local ? UNKNOWN : null);
      if (rh === shadow) continue;                      // nothing new in the cloud for this record
      if (rh === lhash) { setShadow(k, rh); continue; } // the phone already has it
      const localDirty = lhash !== shadow;
      if (!localDirty || later(row.edited_at, e.dirtyAt[k] ?? EPOCH)) {
        if (localDirty) {
          copies.push({ type: 'replaced', tripId, key: k, local: local?.data ?? null, remote: row.deleted ? null : row.data, at: nowIso });
          notices.push({ type: 'replaced', tripId, kind: row.kind });
        }
        if (scope === 'shared') { // 1.7.7: recent changes (phone only)
          const c = changeOf({ tripId, kind: row.kind, recId: row.rec_id, local: local?.data, row, nowIso });
          if (c) changes.push(c);
        }
        if (row.deleted) {
          if (local) { copies.push({ type: 'removed', tripId, key: k, local: local.data, at: nowIso }); records.delete(k); }
        } else records.set(k, { scope, kind: row.kind, rec_id: row.rec_id, data: row.data });
        setShadow(k, rh);
        delete e.dirtyAt[k];
        changed = true;
      } else {
        // The phone's edit is newer: keep it (it is sent below) and keep the older cloud version as a copy.
        copies.push({ type: 'kept-local', tripId, key: k, remote: row.deleted ? null : row.data, at: nowIso });
        setShadow(k, rh);
      }
    }
  };
  apply(await pullAll(api, tripId, e.cursor));

  // ---------- send what changed on the phone ----------
  const pushOnce = async () => {
    const rows = [];
    const sent = new Map();
    for (const [k, r] of records) {
      const h = hashValue(r.data);
      if (e.shadow[k] === h) continue;
      if (stableJson(r.data).length > MAX_RECORD_CHARS) { if (!notices.some((x) => x.type === 'tooBig')) notices.push({ type: 'tooBig', tripId, kind: r.kind }); continue; }
      rows.push({ trip_id: tripId, scope: r.scope === 'shared' ? 'shared' : userId, kind: r.kind, rec_id: r.rec_id, data: r.data, deleted: false, edited_at: e.dirtyAt[k] ?? nowIso });
      sent.set(k, h);
    }
    for (const k of Object.keys(e.shadow)) {
      if (records.has(k)) continue;
      const p = parseKey(k);
      rows.push({ trip_id: tripId, scope: p.scope === 'shared' ? 'shared' : userId, kind: p.kind, rec_id: p.rec_id, data: {}, deleted: true, edited_at: e.dirtyAt[k] ?? nowIso });
      sent.set(k, null);
    }
    let rejected = 0;
    for (let i = 0; i < rows.length; i += BATCH) {
      const res = await api.push(rows.slice(i, i + BATCH));
      for (const r of res) {
        const k = recKey(r.scope === 'shared' ? 'shared' : 'personal', r.kind, r.rec_id);
        if (r.accepted) { setShadow(k, sent.get(k) ?? null); delete e.dirtyAt[k]; } else rejected += 1;
      }
    }
    return rejected;
  };
  if (await pushOnce()) {
    apply(await pullAll(api, tripId, e.cursor)); // the cloud had something newer: take it, then send what is left
    await pushOnce();
  }

  // What the phone holds after this sync is the new baseline for noticing local edits.
  e.lastLocal = {};
  for (const [k, r] of records) e.lastLocal[k] = hashValue(r.data);
  e.meta.lastLocal = hashValue(meta);
  return { trip: changed ? recordsToTrip(trip, meta, records) : null, entry: e, copies, notices, changes };
}

function keepCopies(sync, copies) {
  if (!copies.length) return;
  sync.conflicts = [...(sync.conflicts ?? []), ...copies].slice(-KEEP_COPIES);
}

/** One full sync for the signed-in user. Returns { sync, trips: { id: trip }, notices, status, settings }.
 *  status: 'approved' | 'pending' | 'blocked' | 'restore'. Throws a CloudError on any failure (nothing is returned
 *  then, so nothing changes on the phone). */
export async function runSync({ api, sync: syncIn, state, nowIso }) {
  const sync = clone(syncIn ?? emptySyncState());
  const profile = await api.profile();
  if (!profile) throw new CloudError('auth', 'no profile');
  if (sync.userId && sync.userId !== profile.id) Object.assign(sync, emptySyncState()); // another account on this phone
  sync.userId = profile.id;
  sync.profile = { id: profile.id, email: profile.email, displayName: profile.display_name ?? '', role: profile.role, status: profile.status };
  const out = { sync, trips: {}, notices: [], status: profile.status, settings: null };
  if (profile.status !== 'approved') return out;
  if (sync.restorePending) { out.status = 'restore'; return out; }

  noteLocalChanges(sync, state, nowIso);
  const server = await api.myTrips();
  const byId = new Map(server.map((x) => [x.id, x]));
  sync.cloudTrips = server.map((x) => ({ id: x.id, name: x.name, role: x.my_role, startDate: x.start_date ?? null, endDate: x.end_date ?? null, countryCode: x.country_code ?? '' }));
  for (const [id, entry] of Object.entries(sync.trips)) {
    if (!entry.linked) continue;
    const st = byId.get(id);
    if (!st) {
      // Gone from the account: the owner deleted it (1.1.2), or a friend's share was removed. The copy on this
      // phone stays as it is, "on this device only". An owner's deleted trip is not offered for a move by itself.
      const deleted = entry.role === 'owner';
      entry.linked = false; entry.lost = nowIso;
      if (deleted) sync.declined = { ...(sync.declined ?? {}), [id]: true };
      out.notices.push({ type: deleted ? 'deleted' : 'lost', tripId: id });
      continue;
    }
    entry.role = st.my_role === 'owner' ? 'owner' : 'member';
    const trip = state?.trips?.[id];
    if (!trip) continue; // in the cloud, not on this phone (e.g. after a reset): offered again in "My trips"
    const r = await syncTrip({ api, entry, trip, userId: profile.id, serverTrip: st, nowIso });
    sync.trips[id] = r.entry;
    if (r.trip) out.trips[id] = r.trip;
    keepCopies(sync, r.copies);
    out.notices.push(...r.notices);
    if (r.changes.length) sync.recent = addRecent(sync.recent, r.changes);
  }

  // Settings that follow the account: language and the assistant limit (theme and backup date stay on the phone).
  const local = settingsOf(state);
  const lh = hashValue(local);
  const remote = await api.getSettings();
  const s = sync.settings;
  if (lh !== s.shadow && (!remote || !later(remote.edited_at, s.dirtyAt ?? EPOCH))) {
    if (await api.saveSettings(local, s.dirtyAt ?? nowIso)) s.shadow = lh;
  } else if (remote && hashValue(remote.data) !== lh) {
    const patch = {};
    for (const k of SETTINGS_FIELDS) if (remote.data?.[k] !== undefined && remote.data[k] !== null) patch[k] = remote.data[k];
    if (Object.keys(patch).length) out.settings = patch;
    s.shadow = hashValue({ ...local, ...patch });
    s.lastLocal = s.shadow;
  }
  sync.lastSyncAt = nowIso;
  sync.lastError = null;
  return out;
}

/** Put a trip from the phone into the account (the first upload, after a backup and the user's yes). Idempotent:
 *  uploading the same trip again answers 'exists' and the next sync sends only what differs. 'taken' = the id
 *  belongs to someone else's trip (not expected with random ids); nothing is linked then. */
export async function uploadTrip({ api, sync: syncIn, trip, nowIso }) {
  const sync = clone(syncIn ?? emptySyncState());
  const { meta } = tripToRecords(trip);
  const result = await api.createTrip(trip.id, meta);
  if (result === 'created' || result === 'exists') {
    const entry = newEntry('owner');
    entry.meta.shadow = result === 'created' ? hashValue(meta) : null;
    entry.meta.lastLocal = hashValue(meta);
    entry.meta.dirtyAt = nowIso;
    sync.trips[trip.id] = entry;
    delete sync.declined[trip.id];
  }
  return { sync, result };
}

/** Bring a trip that is in the account but not on this phone (shared with me, or mine from another phone).
 *  The phone's other trips are not touched. Returns { sync, trip }. */
export async function downloadTrip({ api, sync: syncIn, serverTrip, nowIso }) {
  const sync = clone(syncIn ?? emptySyncState());
  if (!sync.userId) throw new CloudError('auth', 'not signed in');
  const shell = createTrip({ makeId: () => serverTrip.id, countryCode: serverTrip.countryCode ?? serverTrip.country_code ?? '', tripName: serverTrip.name ?? '' });
  const entry = newEntry(serverTrip.role ?? serverTrip.my_role ?? 'member');
  // The empty shell is not an edit: mark it as already known, so the cloud's records simply fill it.
  const { meta, records } = tripToRecords(shell);
  for (const [k, r] of records) { entry.shadow[k] = hashValue(r.data); entry.lastLocal[k] = entry.shadow[k]; }
  entry.meta.shadow = hashValue(meta);
  entry.meta.lastLocal = entry.meta.shadow;
  const full = { id: serverTrip.id, name: serverTrip.name, country_code: serverTrip.countryCode ?? serverTrip.country_code, start_date: serverTrip.startDate ?? serverTrip.start_date ?? null, end_date: serverTrip.endDate ?? serverTrip.end_date ?? null };
  const r = await syncTrip({ api, entry, trip: shell, userId: sync.userId, serverTrip: full, nowIso });
  sync.trips[serverTrip.id] = r.entry;
  keepCopies(sync, r.copies);
  return { sync, trip: r.trip ?? shell };
}

/** Stop syncing a trip on this phone (the "restore to this phone only" choice). The phone keeps its data; the cloud
 *  copy is not touched. */
export function unlinkAll(syncIn) {
  const sync = clone(syncIn);
  for (const e of Object.values(sync.trips)) e.linked = false;
  sync.restorePending = false;
  return sync;
}

/** "Restore and update the cloud too": everything on the phone is sent as the newest version (nothing in the cloud
 *  is deleted by this: records the backup does not have stay there and come back on the next sync).
 *  lastLocal is cleared, so the next noteLocalChanges() marks every record as edited now, and the phone wins. */
export function resendAll(syncIn) {
  const sync = clone(syncIn);
  for (const e of Object.values(sync.trips)) {
    if (!e.linked) continue;
    e.shadow = {}; e.dirtyAt = {}; e.lastLocal = {}; e.meta.shadow = null; e.meta.dirtyAt = null; e.meta.lastLocal = null;
  }
  sync.restorePending = false;
  return sync;
}

// ---------- moving a trip from this phone into the account (1.1.1: two steps) ----------
// Step 1 is the backup file (on an iPhone it opens the share sheet). Step 2 starts only when the user comes back and
// taps "move now". Two things are kept in latisa:sync:v1:
//  - sync.migration: what the dialog shows after a reload, for the last trip the dialog worked on:
//    { tripId, step: 'ready' | 'done' | 'failed', backupAt, stage: 'create' | 'records', kind, at }.
//  - sync.moves[tripId]: the progress of each trip's unfinished move, on its own (B, 1.1.3: one shared slot let a
//    move of another trip erase it). { sentKeys, created, adopted }; removed once that trip is moved or deleted.
// sentKeys: the records an unfinished move may have put in the cloud (the answer can be lost after the server took
// them). A key there that is no longer on the phone was deleted on the phone, so the retry deletes it in the cloud too.
// created: an earlier try of this phone got 'created' for this trip, so what the account holds came from this phone.
// adopted: an earlier try found the trip already in the account (M2). Neither flag with sentKeys = a try of 1.1.2,
// which had always created the trip itself: it is still treated as created.
// 1.1.2 (and the first 1.1.3 build) kept that progress inside sync.migration; it is moved to sync.moves the first
// time a move function runs (liftProgress), so an update in the middle of a move loses nothing.

const PROGRESS = ['sentKeys', 'created', 'adopted'];
/** Move progress kept the old way (inside sync.migration) to sync.moves[tripId]. Mutates `sync`. */
function liftProgress(sync) {
  const m = sync.migration;
  if (!m || !PROGRESS.some((f) => f in m)) return;
  const old = { sentKeys: m.sentKeys, created: m.created, adopted: m.adopted };
  if (m.tripId && !sync.moves?.[m.tripId]) setProgress(sync, m.tripId, old);
  const rest = { ...m };
  for (const f of PROGRESS) delete rest[f];
  sync.migration = rest;
}
/** Keep one trip's move progress, or drop it when there is nothing to keep. Mutates `sync`. */
function setProgress(sync, tripId, p) {
  const moves = { ...(sync.moves ?? {}) };
  const keep = { ...(p?.sentKeys?.length ? { sentKeys: p.sentKeys } : {}), ...(p?.created ? { created: true } : {}), ...(p?.adopted ? { adopted: true } : {}) };
  if (Object.keys(keep).length) moves[tripId] = keep; else delete moves[tripId];
  sync.moves = moves;
}
/** The progress of one trip's unfinished move ({} when none). */
export function moveProgress(sync, tripId) {
  const s = clone(sync ?? {});
  liftProgress(s);
  return s.moves?.[tripId] ?? {};
}

/** Step 1 is done: the backup file was handed to the phone. Returns a new sync state; the trips are not touched. */
export function markBackup(syncIn, tripId, nowIso) {
  const sync = clone(syncIn ?? emptySyncState());
  liftProgress(sync); // the progress of every trip stays in sync.moves; only the dialog's state is replaced
  sync.migration = { tripId, step: 'ready', backupAt: nowIso, stage: null, kind: null, at: nowIso };
  return sync;
}

/** The move could not start at all (e.g. the sync library did not load): a failure of the first stage, for the
 *  dialog. The progress of this and every other trip is kept as it was. */
export function markMoveFailed(syncIn, tripId, kind, nowIso) {
  const sync = clone(syncIn ?? emptySyncState());
  liftProgress(sync);
  const same = sync.migration?.tripId === tripId ? sync.migration : null;
  sync.migration = { tripId, step: 'failed', backupAt: same?.backupAt ?? null, stage: 'create', kind, at: nowIso };
  return sync;
}

/** Step 2: create the trip in the account, then send all its records. The trip is linked only when both worked, so a
 *  failure leaves it "on this device only" and a retry is safe ('exists', records sent again by key, no duplicate).
 *  Never throws and never changes the phone's trip. Returns { sync, result: 'done' | 'taken' | 'failed', trip, notices }:
 *  trip is a new trip object only when the cloud changed it (not expected on a first move), else null. */
export async function migrateTrip({ api, sync: syncIn, trip, nowIso }) {
  const sync = clone(syncIn ?? emptySyncState());
  liftProgress(sync);
  const prev = sync.migration?.tripId === trip.id ? sync.migration : null; // the dialog's state (backupAt)
  const progress = sync.moves?.[trip.id] ?? {}; // this trip's own unfinished move, whatever trip the dialog showed since
  const onPhone = [...tripToRecords(trip).records.keys()];
  const earlier = progress.sentKeys ?? [];
  let sentKeys = earlier;
  // this phone's own try created the trip in the account (kept for a retry); see "adopted" above for a 1.1.2 try
  let created = Boolean(progress.created) || (earlier.length > 0 && !progress.adopted);
  let adopted = false;
  const fail = (stage, kind) => {
    setProgress(sync, trip.id, { sentKeys, created, adopted: adopted || progress.adopted });
    sync.migration = { tripId: trip.id, step: 'failed', backupAt: prev?.backupAt ?? null, stage, kind, at: nowIso };
    return { sync, result: kind === 'taken' ? 'taken' : 'failed', trip: null, notices: [] };
  };
  const kindOf = (e) => (e instanceof CloudError ? e.kind : 'bad');
  if (!sync.userId) return fail('create', 'auth');
  let up;
  try { up = await uploadTrip({ api, sync, trip, nowIso }); } catch (e) { return fail('create', kindOf(e)); }
  if (up.result === 'taken') return fail('create', 'taken');
  if (up.result !== 'created' && up.result !== 'exists') return fail('create', 'bad');
  // When this phone created the trip in the account (now, or in an earlier unfinished try), everything on the phone is
  // the newest version (a copy half sent by that try loses), and so is its header. M2: a trip that was already in the
  // account ('exists' and this phone never got 'created' for it, e.g. moved from another phone and then restored here
  // from a backup) is not overwritten by this copy: the later edit wins, as in every sync. The phone's version, whose
  // edit time is not known, loses to what the account has and is kept as a copy; records only the phone has are sent.
  const entry = up.sync.trips[trip.id];
  created = created || up.result === 'created';
  adopted = !created;
  const unknown = created ? [] : onPhone;
  if (created) for (const k of onPhone) entry.dirtyAt[k] = nowIso;
  let serverTrip = { id: trip.id };
  const metaCopy = [];
  if (created) entry.meta.shadow = null; // its header (name, country, dates) is sent, never taken from the cloud
  else {
    // The account's header stays; the phone's, if different, is kept as a copy.
    try { serverTrip = (await api.myTrips()).find((x) => x.id === trip.id); } catch (e) { return fail('records', kindOf(e)); }
    if (!serverTrip) return fail('records', 'bad'); // not expected after 'exists'; nothing is sent or changed then
    const { meta } = tripToRecords(trip);
    entry.meta.shadow = hashValue(meta);
    if (hashValue(metaOfServer(serverTrip)) !== entry.meta.shadow) {
      metaCopy.push({ type: 'replaced', tripId: trip.id, key: 'meta', local: meta, remote: metaOfServer(serverTrip), at: nowIso });
    }
  }
  // Records an earlier attempt sent that are gone from the phone now were deleted here: deleted in the cloud too.
  const has = new Set(onPhone);
  const removed = earlier.filter((k) => !has.has(k));
  for (const k of removed) entry.dirtyAt[k] = nowIso;
  // From here records may reach the server even if the answer is lost: remember them for the retry.
  sentKeys = [...new Set([...earlier, ...onPhone])];
  let r;
  try {
    r = await syncTrip({ api, entry, trip, userId: sync.userId, serverTrip, nowIso, removed, unknown });
  } catch (e) { return fail('records', kindOf(e)); }
  for (const k of removed) if (!(k in r.entry.shadow)) delete r.entry.dirtyAt[k]; // it never reached the cloud: nothing to send
  sync.trips[trip.id] = r.entry;
  delete sync.declined?.[trip.id];
  keepCopies(sync, [...metaCopy, ...r.copies]);
  setProgress(sync, trip.id, null); // moved: nothing of this trip's move is needed any more
  sync.migration = { tripId: trip.id, step: 'done', backupAt: prev?.backupAt ?? null, stage: null, kind: null, at: nowIso };
  return { sync, result: 'done', trip: r.trip, notices: r.notices };
}

/** One run at a time: a second call while the first runs gets the same promise (a double tap moves once). */
export function singleFlight(fn) {
  let running = null;
  return () => {
    if (!running) running = Promise.resolve().then(fn).finally(() => { running = null; });
    return running;
  };
}

// ---------- deleting a trip from the account (1.1.2, owner only; supabase/migrations/0003_delete_trip.sql) ----------
/** Ask the server to delete one trip of the account: the trip, its records and its members. The phone's own copy is
 *  NOT touched (no state goes in here): the returned sync state marks it unlinked, "on this device only", and not to
 *  be offered for a move again by itself. 'missing' (already gone, e.g. the answer of an earlier try was lost) counts
 *  as done. Only the owner: a member is refused here without a call, and the server refuses anyone else too.
 *  Throws a CloudError on failure; the sync state passed in is never changed. Returns { sync, result }. */
export async function deleteTripFromAccount({ api, sync: syncIn, tripId, nowIso }) {
  const entry = syncIn?.trips?.[tripId];
  if (!syncIn?.userId) throw new CloudError('auth', 'not signed in');
  if (!entry || entry.role !== 'owner') throw new CloudError('denied', 'only the owner deletes a trip');
  const result = await api.deleteTrip(tripId);
  if (result !== 'deleted' && result !== 'missing') throw new CloudError('bad', `unexpected answer: ${result}`);
  const sync = clone(syncIn);
  const e = sync.trips[tripId];
  e.linked = false;
  e.deletedAt = nowIso;
  sync.declined = { ...(sync.declined ?? {}), [tripId]: true };
  sync.cloudTrips = (sync.cloudTrips ?? []).filter((x) => x.id !== tripId);
  liftProgress(sync);
  setProgress(sync, tripId, null); // the account's copy is gone: what an earlier move sent is gone with it
  if (sync.migration?.tripId === tripId) sync.migration = null;
  return { sync, result };
}
