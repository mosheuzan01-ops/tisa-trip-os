// 1.7.6: "who brings what", a list shared with the trip members (owner decision 2026-12-16: the checklist and tasks
// stay personal; this is a new, separate list). Each line: what to bring, who brings it (a participant, or nobody
// yet), and whether it is packed. It travels in the sync as its own shared kind ('bring'); the server needs no change.
// Old data has no list and stays exactly as it was. Browser check: scripts/qa/bring-176-browser.cjs. TDD.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readText, readJson } from './helpers.js';
import * as bring from '../src/js/core/bring.js';
import { tripToRecords, recordsToTrip } from '../src/js/core/sync-map.js';
import { emptySyncState, runSync, uploadTrip, downloadTrip, noteLocalChanges } from '../src/js/core/sync-engine.js';
import { createCloudApi } from '../src/js/core/cloud-api.js';
import { createDefaultState, validateState, SCHEMA_VERSION } from '../src/js/core/schema.js';
import { exportBackup, parseBackup } from '../src/js/core/backup.js';
import { createFakeCloud, fakeClient } from './fakes/fake-cloud.js';

const { validateBring, makeBring, cleanBring, bringSummary, BRING_NAME_MAX } = bring;
const html = readText('index.html');
const he = readJson('locales/he.json');
const en = readJson('locales/en.json');
const people = [{ id: 'p1', name: 'משתתף א' }, { id: 'p2', name: 'משתתף ב' }, { id: 'p3', name: 'משתתף ג', removed: true }];
let n = 0;
const makeId = () => { n += 1; return `id-${String(n).padStart(4, '0')}`; };
const T = (min) => new Date(Date.parse('2026-12-16T12:00:00Z') + min * 60_000).toISOString();

test('B176-1: an item needs a name; who brings it is an active participant or nobody yet', () => {
  assert.equal(typeof validateBring, 'function', 'core/bring.js exports validateBring');
  assert.deepEqual(validateBring({ name: 'רמקול', who: 'p1' }, people), []);
  assert.deepEqual(validateBring({ name: 'רמקול', who: '' }, people), []);
  assert.deepEqual(validateBring({ name: 'רמקול', who: null }, people), []);
  assert.deepEqual(validateBring({ name: '  ', who: 'p1' }, people), ['name.missing']);
  assert.deepEqual(validateBring({ name: 'א'.repeat(BRING_NAME_MAX + 1) }, people), ['name.tooLong']);
  assert.deepEqual(validateBring({ name: 'רמקול', who: 'nobody-like-this' }, people), ['who.invalid']);
  assert.deepEqual(validateBring({ name: 'רמקול', who: 'p3' }, people), ['who.invalid'], 'a removed participant is not offered');
  assert.deepEqual(validateBring({ name: 'רמקול', who: 'p3' }, people, { keep: 'p3' }), [], 'but an item that already has them keeps them');
});

test('B176-2: a saved item; editing keeps its id, its tick and any field this version does not know', () => {
  const a = makeBring({ name: '  רמקול ', who: 'p1' }, makeId);
  assert.deepEqual(Object.keys(a).sort(), ['done', 'id', 'name', 'who']);
  assert.equal(a.name, 'רמקול'); assert.equal(a.who, 'p1'); assert.equal(a.done, false); assert.ok(a.id);
  assert.equal(makeBring({ name: 'מטען', who: '' }, makeId).who, null, 'nobody yet = null');
  const b = makeBring({ name: 'מטען נייד', who: 'p2' }, makeId, { ...a, done: true, later: 1 });
  assert.equal(b.id, a.id); assert.equal(b.done, true); assert.equal(b.later, 1); assert.equal(b.who, 'p2'); assert.equal(b.name, 'מטען נייד');
});

test('B176-3: broken entries are not drawn (and never deleted); the count says how many are open and unassigned', () => {
  const list = [{ id: 'x1', name: 'א', who: 'p1', done: true }, null, { name: 'no id' }, { id: 'x2', name: 'ב', who: null, done: false }, { id: 'x3', name: 'ג', who: 'p2', done: false }];
  assert.deepEqual(cleanBring(list).map((x) => x.id), ['x1', 'x2', 'x3']);
  assert.deepEqual(cleanBring(undefined), []);
  assert.deepEqual(bringSummary(list), { total: 3, done: 1, open: 2, nobody: 1 });
  assert.deepEqual(bringSummary([]), { total: 0, done: 0, open: 0, nobody: 0 });
});

test('B176-4: in the sync the list is shared (kind "bring"); the checklist and tasks stay personal', () => {
  const trip = { id: 't', name: 'ט', countryCode: 'TH', startDate: null, endDate: null,
    bring: [{ id: 'x1', name: 'רמקול', who: 'p1', done: false }, { id: 'x2', name: 'מטען', who: null, done: true }],
    checklist: [{ id: 'i1', group: 'documents', name: 'דרכון', qty: 1, note: '', done: false }], tasks: [{ id: 'k1', title: 'מ', status: 'open' }] };
  const { meta, records } = tripToRecords(trip);
  const kinds = [...records.values()].map((r) => `${r.scope}:${r.kind}`).sort();
  assert.deepEqual(kinds, ['personal:item', 'personal:task', 'shared:bring', 'shared:bring']);
  const back = recordsToTrip({ id: 't' }, meta, records);
  assert.deepEqual(back.bring, trip.bring, 'back in the same order, every field');
  const old = { id: 't', name: 'ט', countryCode: 'TH', startDate: null, endDate: null, checklist: [] };
  const again = recordsToTrip({ id: 't', checklist: [] }, tripToRecords(old).meta, tripToRecords(old).records);
  assert.equal('bring' in again, false, 'a trip without the list stays without it');
});

test('B176-5: the stored shape does not change: no schema step, a trip with or without the list is valid and backs up', () => {
  assert.equal(SCHEMA_VERSION, 10);
  const st = createDefaultState({ now: () => new Date(T(0)), appVersion: '1.7.6', makeId, countryCode: 'TH', tripName: 'ט' });
  assert.deepEqual(validateState(st), [], 'no list');
  assert.equal('bring' in st.trips[st.activeTripId], false, 'a new trip does not get one until something is added');
  st.trips[st.activeTripId].bring = [{ id: 'x1', name: 'רמקול', who: null, done: false }];
  assert.deepEqual(validateState(st), [], 'with the list');
  const res = parseBackup(JSON.stringify(exportBackup(st, new Date(T(1)))), { now: () => new Date(T(1)), appVersion: '1.7.6', makeId, countryCode: 'TH', tripName: 'ט' });
  assert.equal(res.ok, true);
  assert.deepEqual(res.state.trips[st.activeTripId].bring, st.trips[st.activeTripId].bring, 'a backup keeps it');
});

test('B176-6: two trip members, one list: A adds, B sees it, B takes an item and packs it, A sees that', async () => {
  const fake = createFakeCloud();
  fake.addUser({ email: 'user-a@example.com', status: 'approved', display_name: 'Sample A' });
  fake.addUser({ email: 'user-b@example.com', status: 'approved', display_name: 'Sample B' });
  const cA = fakeClient(fake); const cB = fakeClient(fake);
  for (const [c, e] of [[cA, 'user-a@example.com'], [cB, 'user-b@example.com']]) assert.equal((await c.auth.signInWithPassword({ email: e, password: 'Sample-Passw0rd!' })).error, null);
  const apiA = createCloudApi(cA); const apiB = createCloudApi(cB);
  const commit = (state, res) => { for (const [id, trip] of Object.entries(res.trips)) state.trips[id] = trip; return res.sync; };

  const stA = createDefaultState({ now: () => new Date(T(0)), appVersion: '1.7.6', makeId, countryCode: 'TH', tripName: 'ט' });
  const id = stA.activeTripId;
  Object.assign(stA.trips[id], { people: [{ id: 'p1', name: 'Sample A' }, { id: 'p2', name: 'Sample B' }],
    bring: [{ id: 'x1', name: 'Sample speaker', who: null, done: false }],
    checklist: [{ id: 'i1', group: 'documents', name: 'Sample passport', qty: 1, note: '', done: false }] });
  let syncA = (await uploadTrip({ api: apiA, sync: emptySyncState(), trip: stA.trips[id], nowIso: T(1) })).sync;
  syncA = commit(stA, await runSync({ api: apiA, sync: syncA, state: stA, nowIso: T(2) }));
  assert.equal(await apiA.share(id, 'user-b@example.com'), 'ok');

  const stB = createDefaultState({ now: () => new Date(T(0)), appVersion: '1.7.6', makeId, countryCode: 'TH', tripName: 'B' });
  let syncB = commit(stB, await runSync({ api: apiB, sync: emptySyncState(), state: stB, nowIso: T(3) }));
  const dl = await downloadTrip({ api: apiB, sync: syncB, serverTrip: syncB.cloudTrips.find((x) => x.id === id), nowIso: T(4) });
  stB.trips[id] = dl.trip; syncB = dl.sync;
  assert.deepEqual(stB.trips[id].bring, [{ id: 'x1', name: 'Sample speaker', who: null, done: false }], 'B sees the list');
  assert.deepEqual(stB.trips[id].checklist, [], 'but not A\'s checklist');

  stB.trips[id].bring[0] = { ...stB.trips[id].bring[0], who: 'p2', done: true };
  stB.trips[id].bring.push({ id: 'x2', name: 'Sample charger', who: 'p2', done: false });
  noteLocalChanges(syncB, stB, T(5));
  syncB = commit(stB, await runSync({ api: apiB, sync: syncB, state: stB, nowIso: T(6) }));
  syncA = commit(stA, await runSync({ api: apiA, sync: syncA, state: stA, nowIso: T(7) }));
  assert.deepEqual(stA.trips[id].bring, [{ id: 'x1', name: 'Sample speaker', who: 'p2', done: true }, { id: 'x2', name: 'Sample charger', who: 'p2', done: false }]);
  assert.equal(stA.trips[id].checklist.length, 1, 'A keeps their own checklist');
  assert.deepEqual(validateState(stA), []);
});

test('B176-7: the screen: a shared section on the lists screen, its dialog, the copy in both locales, cached offline', () => {
  const panel = html.slice(html.indexOf('id="panel-checklist"'), html.indexOf('</section>\n\n', html.indexOf('data-slot="task-list"')));
  assert.match(panel, /data-slot="bring-card"/);
  assert.match(panel, /data-action="bring-add"/);
  assert.match(panel, /data-slot="bring-list"/);
  assert.match(panel, /data-slot="bring-empty"/);
  assert.match(panel, /data-i18n="bring\.shared"/, 'says the list is shared with the trip members');
  assert.match(html, /<dialog[^>]*id="dlg-bring"/);
  assert.match(html, /data-form="bring"/);
  assert.match(html, /name="who"/);
  for (const key of ['bring.title', 'bring.shared', 'bring.add', 'bring.addTitle', 'bring.editTitle', 'bring.name', 'bring.who', 'bring.nobody',
    'bring.empty.title', 'bring.empty.text', 'bring.count', 'bring.listTitle', 'bring.nobodyCount', 'bring.editLabel', 'bring.deleteLabel', 'bring.delete.title', 'bring.delete.text',
    'bring.delete.confirm', 'bring.saved', 'bring.deleted', 'bring.noPeople', 'bringErr.name.missing', 'bringErr.name.tooLong', 'bringErr.who.invalid']) {
    assert.ok(he[key], `he: ${key}`);
    assert.ok(en[key], `en: ${key}`);
  }
  assert.match(readText('sw.js'), /core\/bring\.js/);
  const view = readText('src/js/checklist-view.js');
  assert.match(view, /from '\.\/core\/bring\.js'/);
  assert.doesNotMatch(view, /trip\.checklist[^\n]*bring|bring[^\n]*trip\.checklist/, 'the personal checklist is not touched by the new list');
});

test('B176-8: version rose to 1.7.6 in all three places (now 1.7.12, pinned by R177-5)', () => {
  assert.equal(readJson('package.json').version, '1.7.12');
  assert.equal(readJson('config/app.config.json').appVersion, '1.7.12');
  assert.match(readText('sw.js'), /VERSION = '1\.7\.12'/);
});
