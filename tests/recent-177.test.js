// 1.7.14: "recent changes" in the account card (owner decision 2026-12-16). The last 20 shared changes that came in
// from the cloud and changed the trip on this phone: what happened (added, changed, deleted), in which list, the item's
// name and when. Kept on this phone only, in the sync state (latisa:sync:v1), never in the trip data or the backup.
// No names of who changed it: the server does not return that today. Browser check: scripts/qa/recent-177-browser.cjs.
// Written before the code (TDD). Sample data only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readText, readJson } from './helpers.js';
import * as recent from '../src/js/core/recent-changes.js';
import { emptySyncState, runSync, uploadTrip, downloadTrip, noteLocalChanges } from '../src/js/core/sync-engine.js';
import { createCloudApi } from '../src/js/core/cloud-api.js';
import { createDefaultState } from '../src/js/core/schema.js';
import { createFakeCloud, fakeClient } from './fakes/fake-cloud.js';

const { changeName, addRecent, recentFor, RECENT_MAX } = recent;
const html = readText('index.html');
const he = readJson('locales/he.json');
const en = readJson('locales/en.json');
let n = 0;
const makeId = () => { n += 1; return `id-${String(n).padStart(4, '0')}`; };
const T = (min) => new Date(Date.parse('2026-12-16T12:00:00Z') + min * 60_000).toISOString();

test('R177-1: the name of a changed item, per list; nothing made up when there is none', () => {
  assert.equal(typeof changeName, 'function', 'core/recent-changes.js exports changeName');
  assert.equal(changeName('stop', { v: { name: 'עיר לדוגמה' } }), 'עיר לדוגמה');
  assert.equal(changeName('place', { v: { name: 'מקום לדוגמה' } }), 'מקום לדוגמה');
  assert.equal(changeName('bring', { v: { name: 'רמקול' } }), 'רמקול');
  assert.equal(changeName('person', { v: { name: 'משתתף א' } }), 'משתתף א');
  assert.equal(changeName('expense', { v: { description: 'ארוחה לדוגמה' } }), 'ארוחה לדוגמה');
  assert.equal(changeName('transfer', { v: { from: 'TLV', to: 'BKK' } }), 'TLV – BKK');
  assert.equal(changeName('transfer', { v: { from: 'TLV' } }), 'TLV');
  assert.equal(changeName('repayment', { v: { from: 'p1', to: 'p2', minor: 100 } }), '', 'no name: the line says only what and where');
  assert.equal(changeName('stop', null), '');
  assert.equal(changeName('stop', { v: { name: 'א'.repeat(100) } }).length, 60, 'long names are cut');
});

test('R177-2: newest first, at most 20, per trip', () => {
  assert.equal(RECENT_MAX, 20);
  const mk = (i, tripId = 't1') => ({ tripId, kind: 'stop', recId: `s${i}`, action: 'added', name: `${i}`, at: T(i) });
  const list = addRecent([], Array.from({ length: 25 }, (_, i) => mk(i)));
  assert.equal(list.length, 20);
  assert.deepEqual(list.slice(0, 2).map((x) => x.name), ['24', '23']);
  const more = addRecent(list, [mk(30, 't2')]);
  assert.equal(more[0].name, '30');
  assert.equal(more.length, 20);
  assert.deepEqual(recentFor(more, 't2').map((x) => x.name), ['30']);
  assert.deepEqual(recentFor(undefined, 't1'), []);
  assert.deepEqual(addRecent(undefined, []), []);
});

test('R177-3: two members: A sees what B added, changed and deleted; B sees nothing of its own; nothing on download', async () => {
  const fake = createFakeCloud();
  fake.addUser({ email: 'user-a@example.com', status: 'approved', display_name: 'Sample A' });
  fake.addUser({ email: 'user-b@example.com', status: 'approved', display_name: 'Sample B' });
  const cA = fakeClient(fake); const cB = fakeClient(fake);
  for (const [c, e] of [[cA, 'user-a@example.com'], [cB, 'user-b@example.com']]) assert.equal((await c.auth.signInWithPassword({ email: e, password: 'Sample-Passw0rd!' })).error, null);
  const apiA = createCloudApi(cA); const apiB = createCloudApi(cB);
  const commit = (state, res) => { for (const [id, trip] of Object.entries(res.trips)) state.trips[id] = trip; return res.sync; };

  const stA = createDefaultState({ now: () => new Date(T(0)), appVersion: '1.7.14', makeId, countryCode: 'TH', tripName: 'ט' });
  const id = stA.activeTripId;
  Object.assign(stA.trips[id], {
    destinations: [{ id: 'stop-1', name: 'Sample city', startDate: null, endDate: null, note: '' }],
    places: [{ id: 'place-1', name: 'Sample temple', category: 'temple', status: 'want', note: '' }, { id: 'place-2', name: 'Sample market', category: 'food', status: 'want', note: '' }],
    people: [{ id: 'p1', name: 'Sample A' }, { id: 'p2', name: 'Sample B' }],
  });
  let syncA = (await uploadTrip({ api: apiA, sync: emptySyncState(), trip: stA.trips[id], nowIso: T(1) })).sync;
  syncA = commit(stA, await runSync({ api: apiA, sync: syncA, state: stA, nowIso: T(2) }));
  assert.deepEqual(syncA.recent ?? [], [], 'the owner\'s own upload is not a change from someone else');
  await apiA.share(id, 'user-b@example.com');

  const stB = createDefaultState({ now: () => new Date(T(0)), appVersion: '1.7.14', makeId, countryCode: 'TH', tripName: 'B' });
  let syncB = commit(stB, await runSync({ api: apiB, sync: emptySyncState(), state: stB, nowIso: T(3) }));
  const dl = await downloadTrip({ api: apiB, sync: syncB, serverTrip: syncB.cloudTrips.find((x) => x.id === id), nowIso: T(4) });
  stB.trips[id] = dl.trip; syncB = dl.sync;
  assert.deepEqual(syncB.recent ?? [], [], 'opening a shared trip is not a list of changes');

  const tB = stB.trips[id];
  tB.destinations.push({ id: 'stop-2', name: 'Sample island', startDate: null, endDate: null, note: '' });
  tB.places = tB.places.filter((x) => x.id !== 'place-1');
  tB.places[0] = { ...tB.places[0], name: 'Sample night market' };
  tB.bring = [{ id: 'b1', name: 'Sample speaker', who: 'p2', done: false }];
  noteLocalChanges(syncB, stB, T(5));
  syncB = commit(stB, await runSync({ api: apiB, sync: syncB, state: stB, nowIso: T(6) }));
  syncB = commit(stB, await runSync({ api: apiB, sync: syncB, state: stB, nowIso: T(7) }));
  assert.deepEqual(syncB.recent ?? [], [], 'B\'s own changes are not listed on B\'s phone');

  syncA = commit(stA, await runSync({ api: apiA, sync: syncA, state: stA, nowIso: T(8) }));
  const got = recentFor(syncA.recent, id).map(({ kind, action, name }) => `${action} ${kind} ${name}`).sort();
  assert.deepEqual(got, ['added bring Sample speaker', 'added stop Sample island', 'changed place Sample night market', 'removed place Sample temple']);
  assert.ok(syncA.recent.every((x) => typeof x.at === 'string' && x.tripId === id));
  assert.equal(JSON.stringify(stA).includes('Sample speaker'), true, 'the change itself reached the trip');
  assert.equal('recent' in stA.trips[id], false, 'the list is not part of the trip data (and so not in a backup)');

  syncA = commit(stA, await runSync({ api: apiA, sync: syncA, state: stA, nowIso: T(9) }));
  assert.equal(syncA.recent.length, 4, 'a sync with nothing new adds nothing');
});

test('R177-4: the card: a "recent changes" fold in the account card, hidden until there is something; the copy', () => {
  const card = html.slice(html.indexOf('data-slot="cloud-card"'), html.indexOf('</section>', html.indexOf('data-slot="cloud-card"')));
  assert.match(card, /<details[^>]*data-slot="cloud-recent"[^>]*hidden/);
  assert.match(card, /data-slot="cloud-recent-list"/);
  for (const key of ['recent.title', 'recent.note', 'recent.line', 'recent.lineNoName', 'recent.added', 'recent.changed', 'recent.removed',
    'recent.kind.stop', 'recent.kind.place', 'recent.kind.transfer', 'recent.kind.person', 'recent.kind.repayment', 'recent.kind.expense', 'recent.kind.bring', 'recent.kind.other']) {
    assert.ok(he[key], `he: ${key}`);
    assert.ok(en[key], `en: ${key}`);
  }
  assert.match(he['recent.line'], /\{name\}/);
  assert.match(readText('sw.js'), /core\/recent-changes\.js/);
  assert.match(readText('src/js/cloud-view.js'), /recentFor\(/);
});

test('R177-5: version 1.7.14 in all three places', () => {
  assert.equal(readJson('package.json').version, '1.7.14');
  assert.equal(readJson('config/app.config.json').appVersion, '1.7.14');
  assert.match(readText('sw.js'), /VERSION = '1\.7\.14'/);
});
