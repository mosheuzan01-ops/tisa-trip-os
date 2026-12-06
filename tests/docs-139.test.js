// 1.3.9 PR 3 (owner, 2026-12-05): document photos on flights and hotels, and the entry status (trip.entry).
// A document photo is a normal record in trip.photos with kind "doc": its file lives in the existing IndexedDB store
// (tisa-photos), so the existing photo backup carries it. It never shows in the trip's photo gallery or slideshow.
// trip.entry = { status: "exempt"|"visa"|"pending", visaValidUntil, admittedUntil, tdacConfirmed, docs: [{kind, photoId}] }
// arrives by a schema migration (9 -> 10) that only adds it, with status "pending". Nothing else changes.
// Written before the change (rule 12): every test here ran and failed on an assertion first.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readText } from './helpers.js';
import { SCHEMA_VERSION, createDefaultState, migrate, validateState } from '../src/js/core/schema.js';
import { exportBackup, parseBackup } from '../src/js/core/backup.js';
import { groupPhotos, slideshow, makePhoto } from '../src/js/core/photos.js';
import { buildPhotoManifest } from '../src/js/core/photo-backup.js';
import { tripToRecords, recordsToTrip } from '../src/js/core/sync-map.js';
import { makeCheckin } from '../src/js/core/checkins.js';
import { tripSummary } from '../src/js/core/summary.js';

const opts = { now: () => new Date('2030-11-01T10:00:00Z'), appVersion: '1.3.7', makeId: () => 'trip-1', countryCode: 'TH', tripName: 'תאילנד' };
const NAMES = ['ENTRY_STATUSES', 'emptyEntry', 'validateEntryEdit', 'updateEntry', 'attachDoc', 'detachDoc', 'removeItemDocs', 'docOf', 'galleryPhotos'];
const docs = async () => {
  const m = await import('../src/js/core/trip-docs.js').catch(() => ({}));
  for (const k of NAMES) assert.ok(m[k] !== undefined, `src/js/core/trip-docs.js exports ${k}`);
  return m;
};
const fresh = () => createDefaultState(opts);
const flight = { id: 'f1', kind: 'flight', from: 'TLV', to: 'BKK', date: '2030-12-20', time: '', status: 'planned', ticket: 'oneway' };
const bus = { id: 'b1', kind: 'bus', from: 'A', to: 'B', date: '2030-12-21', time: '', status: 'planned' };
const hotel = { id: 'h1', kind: 'hotel', title: 'מלון דוגמה', date: '2030-12-20', time: '', zone: 'Asia/Bangkok', booking: '', link: '', note: '', done: false, transferId: null, stopId: null };
const pic = (id, extra = {}) => makePhoto({ id, width: 800, height: 600, bytes: 1000, addedAt: '2030-11-01T10:00:00Z', date: '2030-12-20', dateSource: 'manual', ...extra });
const withTrip = (fn) => { const s = fresh(); fn(s.trips['trip-1']); return s; };

test('D139-1 entry: status pending by default, three statuses, and a trip made today has it', async () => {
  const { ENTRY_STATUSES, emptyEntry } = await docs();
  assert.deepEqual(ENTRY_STATUSES, ['exempt', 'visa', 'pending']);
  assert.deepEqual(emptyEntry(), { status: 'pending', visaValidUntil: null, admittedUntil: null, tdacConfirmed: false, docs: [] });
  assert.deepEqual(fresh().trips['trip-1'].entry, emptyEntry());
  assert.equal(SCHEMA_VERSION, 10);
});

test('D139-2 validateState: entry must be an object with a known status, ISO dates or null, and a docs list', () => {
  assert.deepEqual(validateState(fresh()), []);
  for (const bad of [undefined, null, [], { status: 'maybe', docs: [] }, { status: 'visa', visaValidUntil: '31/1/2031', docs: [] }, { status: 'pending' }]) {
    const s = withTrip((t) => { t.entry = bad; });
    assert.ok(validateState(s).includes('trip.trip-1.entry'), JSON.stringify(bad));
  }
});

test('D139-3 migration 9 -> 10 only adds entry (pending); a valid entry is kept; nothing else changes', async () => {
  const { emptyEntry } = await docs();
  const v9 = fresh();
  v9.schemaVersion = 9;
  const trip = v9.trips['trip-1'];
  delete trip.entry;
  trip.transfers = [flight];
  trip.photos = [pic('p1')];
  trip.unknownField = { keep: true };
  const before = structuredClone(v9);
  const out = migrate(v9, opts);
  assert.equal(out.schemaVersion, 10);
  assert.deepEqual(out.trips['trip-1'].entry, emptyEntry());
  const { entry, ...rest } = out.trips['trip-1'];
  assert.deepEqual(rest, before.trips['trip-1'], 'every other trip field is exactly as it was');
  assert.deepEqual(out.settings, before.settings);
  assert.deepEqual(v9, before, 'the input is not changed');
  assert.deepEqual(validateState(out), []);
  const kept = structuredClone(before);
  kept.trips['trip-1'].entry = { status: 'visa', visaValidUntil: '2031-02-01', admittedUntil: null, tdacConfirmed: true, docs: [] };
  assert.deepEqual(migrate(kept, opts).trips['trip-1'].entry, kept.trips['trip-1'].entry);
});

test('D139-4 an old backup (schema 9, and schema 1) loads; the restored data is valid and keeps its photos', () => {
  const v9 = fresh();
  v9.schemaVersion = 9;
  delete v9.trips['trip-1'].entry;
  v9.trips['trip-1'].photos = [pic('p1')];
  const file = JSON.stringify(exportBackup(v9, opts.now()));
  const r = parseBackup(file, opts);
  assert.equal(r.ok, true, JSON.stringify(r));
  assert.equal(r.state.trips['trip-1'].entry?.status, 'pending');
  assert.deepEqual(r.state.trips['trip-1'].photos, v9.trips['trip-1'].photos);
  assert.deepEqual(validateState(r.state), []);
});

test('D139-5 attachDoc: a flight or a hotel gets docPhotoId; the photo is kind "doc"; a bus or a missing item is refused', async () => {
  const { attachDoc } = await docs();
  const s = withTrip((t) => { t.transfers = [flight, bus]; t.checkins = [hotel]; });
  const trip = s.trips['trip-1'];
  const a = attachDoc(trip, { list: 'transfers', id: 'f1' }, pic('d1'));
  assert.equal(a.ok, true);
  assert.equal(a.trip.transfers.find((x) => x.id === 'f1').docPhotoId, 'd1');
  assert.equal(a.trip.photos.find((p) => p.id === 'd1').kind, 'doc');
  assert.equal(a.replaced, null);
  assert.equal(trip.transfers[0].docPhotoId, undefined, 'the given trip is not changed');
  const h = attachDoc(a.trip, { list: 'checkins', id: 'h1' }, pic('d2'));
  assert.equal(h.ok, true);
  assert.equal(h.trip.checkins[0].docPhotoId, 'd2');
  assert.equal(attachDoc(trip, { list: 'transfers', id: 'b1' }, pic('d3')).ok, false, 'a bus has no document');
  assert.equal(attachDoc(trip, { list: 'transfers', id: 'nope' }, pic('d3')).ok, false);
  assert.equal(attachDoc(trip, { list: 'expenses', id: 'f1' }, pic('d3')).ok, false);
});

test('D139-6 replacing a document reports the old photo; the old record leaves trip.photos', async () => {
  const { attachDoc } = await docs();
  const s = withTrip((t) => { t.transfers = [flight]; });
  const one = attachDoc(s.trips['trip-1'], { list: 'transfers', id: 'f1' }, pic('d1'));
  const two = attachDoc(one.trip, { list: 'transfers', id: 'f1' }, pic('d2'));
  assert.equal(two.replaced, 'd1');
  assert.deepEqual(two.trip.photos.map((p) => p.id), ['d2']);
  assert.equal(two.trip.transfers[0].docPhotoId, 'd2');
});

test('D139-7 detachDoc and removeItemDocs return the photo ids to delete from the device', async () => {
  const { attachDoc, detachDoc, removeItemDocs } = await docs();
  const s = withTrip((t) => { t.transfers = [flight]; t.checkins = [hotel]; t.photos = [pic('p1')]; });
  let trip = attachDoc(s.trips['trip-1'], { list: 'transfers', id: 'f1' }, pic('d1')).trip;
  trip = attachDoc(trip, { list: 'checkins', id: 'h1' }, pic('d2')).trip;
  const d = detachDoc(trip, { list: 'transfers', id: 'f1' });
  assert.equal(d.removed, 'd1');
  assert.equal('docPhotoId' in d.trip.transfers[0], false);
  assert.deepEqual(d.trip.photos.map((p) => p.id), ['p1', 'd2']);
  assert.equal(detachDoc(d.trip, { list: 'transfers', id: 'f1' }).removed, null);
  const r = removeItemDocs(trip, 'checkins', 'h1');
  assert.deepEqual(r.removed, ['d2']);
  assert.deepEqual(r.trip.photos.map((p) => p.id), ['p1', 'd1'], 'only that item\'s document goes; ordinary photos stay');
});

test('D139-8 entry documents (TDAC, visa) attach the same way', async () => {
  const { attachDoc, detachDoc, docOf } = await docs();
  const s = fresh();
  const a = attachDoc(s.trips['trip-1'], { entry: 'tdac' }, pic('t1'));
  assert.equal(a.ok, true);
  assert.deepEqual(a.trip.entry.docs, [{ kind: 'tdac', photoId: 't1' }]);
  assert.equal(docOf(a.trip, { entry: 'tdac' })?.id, 't1');
  assert.equal(docOf(a.trip, { entry: 'visa' }), null);
  assert.equal(attachDoc(s.trips['trip-1'], { entry: 'passport' }, pic('x')).ok, false);
  const d = detachDoc(a.trip, { entry: 'tdac' });
  assert.equal(d.removed, 't1');
  assert.deepEqual(d.trip.entry.docs, []);
});

test('D139-9 updateEntry: checks the input; the visa date is kept only for "visa"; nothing is guessed', async () => {
  const { updateEntry, validateEntryEdit } = await docs();
  assert.deepEqual(validateEntryEdit({ status: 'visa', visaValidUntil: '2031-02-01' }), []);
  assert.deepEqual(validateEntryEdit({ status: 'other' }), ['status.invalid']);
  assert.deepEqual(validateEntryEdit({ status: 'visa', visaValidUntil: '1.2.2031' }), ['visaValidUntil.invalid']);
  assert.deepEqual(validateEntryEdit({ status: 'exempt', admittedUntil: 'soon' }), ['admittedUntil.invalid']);
  const trip = fresh().trips['trip-1'];
  const v = updateEntry(trip, { status: 'visa', visaValidUntil: '2031-02-01', tdacConfirmed: true });
  assert.deepEqual(v.entry, { status: 'visa', visaValidUntil: '2031-02-01', admittedUntil: null, tdacConfirmed: true, docs: [] });
  const e = updateEntry(v, { status: 'exempt', visaValidUntil: '2031-02-01' });
  assert.equal(e.entry.visaValidUntil, null, 'a visa date does not stay on "exempt"');
  assert.equal(e.entry.tdacConfirmed, true, 'fields not given stay as they were');
  assert.equal(updateEntry(trip, { status: 'other' }), trip, 'bad input changes nothing');
});

test('D139-10 document photos stay out of the gallery, the slideshow, the summary count and the place picker', async () => {
  const { attachDoc, galleryPhotos } = await docs();
  const s = withTrip((t) => { t.transfers = [flight]; t.photos = [pic('p1', { featured: true })]; t.destinations = []; });
  const trip = attachDoc(s.trips['trip-1'], { list: 'transfers', id: 'f1' }, pic('d1', { featured: true })).trip;
  assert.deepEqual(galleryPhotos(trip.photos).map((p) => p.id), ['p1']);
  const g = groupPhotos(trip);
  assert.equal(g.count, 1);
  assert.deepEqual([...g.unassigned, ...g.days.flatMap((d) => d.photos)].map((p) => p.id), ['p1']);
  assert.deepEqual(slideshow(trip).list.map((p) => p.id), ['p1']);
  assert.equal(tripSummary(trip, { paidMinor: 0, plannedMinor: 0, committedMinor: 0, emergency: { usedMinor: 0 }, categories: [] }, '2030-11-01').photos, 1);
  assert.match(readText('src/js/places-view.js'), /galleryPhotos\(/, 'the place photo picker lists gallery photos only');
});

test('D139-11 the photo backup ZIP lists document photos too (so a restore brings them back)', async () => {
  const { attachDoc } = await docs();
  const s = withTrip((t) => { t.transfers = [flight]; t.photos = [pic('p1')]; });
  const trip = attachDoc(s.trips['trip-1'], { list: 'transfers', id: 'f1' }, pic('d1')).trip;
  const m = buildPhotoManifest(trip, new Date('2030-11-01T10:00:00Z'));
  assert.deepEqual(m.photos.map((p) => [p.id, p.kind ?? 'photo']), [['p1', 'photo'], ['d1', 'doc']]);
});

test('D139-12 the JSON backup round-trips docPhotoId and entry', async () => {
  const { attachDoc, updateEntry } = await docs();
  const s = withTrip((t) => { t.transfers = [flight]; t.checkins = [hotel]; });
  let trip = attachDoc(s.trips['trip-1'], { list: 'transfers', id: 'f1' }, pic('d1')).trip;
  trip = attachDoc(trip, { list: 'checkins', id: 'h1' }, pic('d2')).trip;
  trip = attachDoc(trip, { entry: 'visa' }, pic('v1')).trip;
  trip = updateEntry(trip, { status: 'visa', visaValidUntil: '2031-02-01' });
  s.trips['trip-1'] = trip;
  const r = parseBackup(JSON.stringify(exportBackup(s, opts.now())), opts);
  assert.equal(r.ok, true, JSON.stringify(r));
  const back = r.state.trips['trip-1'];
  assert.equal(back.transfers[0].docPhotoId, 'd1');
  assert.equal(back.checkins[0].docPhotoId, 'd2');
  assert.deepEqual(back.entry, trip.entry);
});

test('D139-13 sync: documents and the entry status are personal; nothing goes to the shared trip', async () => {
  const { attachDoc, updateEntry } = await docs();
  const s = withTrip((t) => { t.transfers = [flight]; });
  let trip = attachDoc(s.trips['trip-1'], { list: 'transfers', id: 'f1' }, pic('d1')).trip;
  trip = updateEntry(trip, { status: 'exempt' });
  const { meta, records } = tripToRecords(trip);
  const shared = [...records.values()].filter((r) => r.scope === 'shared');
  assert.ok(!JSON.stringify(shared).includes('docPhotoId'), 'docPhotoId is not shared');
  assert.ok(!JSON.stringify(shared).includes('"exempt"'), 'the entry status is not shared');
  const back = recordsToTrip({ id: trip.id, photos: trip.photos }, meta, records);
  assert.equal(back.transfers[0].docPhotoId, 'd1');
  assert.deepEqual(back.entry, trip.entry);
});

test('D139-14 editing a hotel check-in keeps its document', () => {
  const edited = makeCheckin({ ...hotel, title: 'שם חדש' }, () => 'x', { ...hotel, docPhotoId: 'd2' });
  assert.equal(edited.docPhotoId, 'd2');
  assert.equal('docPhotoId' in makeCheckin(hotel, () => 'x', null), false, 'a new check-in has no document field');
});

test('D139-15 version: 1.3.7 until the last PR, then 1.3.9 (A139-9); the new module is precached for offline', () => {
  assert.match(readText('sw.js'), /'\.\/src\/js\/core\/trip-docs\.js'/);
  assert.match(readText('sw.js'), /'\.\/src\/js\/doc-view\.js'/);
  assert.equal(JSON.parse(readText('package.json')).version, '1.3.10');
});

test('D139-16 a slow document upload is saved on the item and trip chosen when it began (Graphify review, PR #71)', () => {
  const src = readText('src/js/doc-view.js');
  const start = src.indexOf("input.addEventListener('change'");
  const body = src.slice(start, src.indexOf('\n  });', start));
  const firstAwait = body.indexOf('await ');
  assert.ok(start > 0 && firstAwait > 0, 'the change handler and its first await');
  const before = body.slice(0, firstAwait);
  const after = body.slice(firstAwait);
  assert.match(before, /const to = target;/, 'the target is copied before the first await');
  assert.match(before, /const tripId = ctx\.trip\(\)\?\.id;/, 'the trip is copied before the first await');
  assert.doesNotMatch(after, /\btarget\b/, 'after an await the shared target (which a second tap can change) is not read');
  assert.doesNotMatch(after, /s\.activeTripId/, 'after an await the active trip (which a trip switch can change) is not read');
});
