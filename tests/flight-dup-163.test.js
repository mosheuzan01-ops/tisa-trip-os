// 1.6.3 PR 4 (owner, 2026-12-11): a member who adds a price to a flight whose expense is already shared does not get a
// second expense for it. Two phones on the fake cloud (stage 14), Node only. Written before the code. Sample data only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { saveTransfer, sharedTransferExpense } from '../src/js/core/transfers.js';
import { emptySyncState, runSync, uploadTrip, downloadTrip, noteLocalChanges } from '../src/js/core/sync-engine.js';
import { createCloudApi } from '../src/js/core/cloud-api.js';
import { createDefaultState } from '../src/js/core/schema.js';
import { createFakeCloud, fakeClient } from './fakes/fake-cloud.js';
import { balances } from '../src/js/core/split.js';

const T = (m) => new Date(Date.parse('2030-11-23T12:00:00Z') + m * 60000).toISOString();
const flight = { kind: 'flight', from: 'נקודה א', to: 'נקודה ב', date: '2030-12-20', time: '10:00', price: '1000', currency: 'ILS', status: 'paid', ticket: 'oneway', flightNo: 'XX1' };
async function setup() {
  let n = 0; const makeId = () => `id-${++n}`;
  const fake = createFakeCloud();
  fake.addUser({ email: 'a@example.com', status: 'approved', display_name: 'A' });
  fake.addUser({ email: 'b@example.com', status: 'approved', display_name: 'B' });
  const cA = fakeClient(fake); const cB = fakeClient(fake);
  await cA.auth.signInWithPassword({ email: 'a@example.com', password: 'Sample-Passw0rd!' });
  await cB.auth.signInWithPassword({ email: 'b@example.com', password: 'Sample-Passw0rd!' });
  const w = { api: { A: createCloudApi(cA), B: createCloudApi(cB) }, st: {}, sync: {}, makeId };
  w.st.A = createDefaultState({ now: () => new Date(T(0)), appVersion: '1.6.3', makeId, countryCode: 'TH', tripName: 'דוגמה' });
  w.id = w.st.A.activeTripId;
  const trip = w.st.A.trips[w.id];
  trip.people = [{ id: 'a', name: "משתתף א'" }, { id: 'b', name: "משתתף ב'" }];
  const next = saveTransfer(trip, flight, null, {}, makeId);
  Object.assign(trip, { transfers: next.transfers, expenses: next.expenses });
  Object.assign(trip.expenses[0], { paidBy: 'a', sharedBy: ['a', 'b'] });
  w.sync.A = (await uploadTrip({ api: w.api.A, sync: emptySyncState(), trip, nowIso: T(1) })).sync;
  let up = await runSync({ api: w.api.A, sync: w.sync.A, state: w.st.A, nowIso: T(1.5) });
  for (const [id, t] of Object.entries(up.trips)) w.st.A.trips[id] = t; w.sync.A = up.sync;
  await w.api.A.share(w.id, 'b@example.com');
  w.st.B = createDefaultState({ now: () => new Date(T(0)), appVersion: '1.6.3', makeId, countryCode: 'TH', tripName: 'B' });
  const first = await runSync({ api: w.api.B, sync: emptySyncState(), state: w.st.B, nowIso: T(2) });
  const dl = await downloadTrip({ api: w.api.B, sync: first.sync, serverTrip: first.sync.cloudTrips[0], nowIso: T(3) });
  w.st.B.trips[w.id] = dl.trip; w.sync.B = dl.sync;
  return w;
}
async function syncPhone(w, who, m) {
  noteLocalChanges(w.sync[who], w.st[who], T(m));
  const res = await runSync({ api: w.api[who], sync: w.sync[who], state: w.st[who], nowIso: T(m + 0.5) });
  for (const [id, t] of Object.entries(res.trips)) w.st[who].trips[id] = t; w.sync[who] = res.sync;
}
const tripOf = (w, who) => w.st[who].trips[w.id];

const ofFlight = (trip, id) => trip.expenses.filter((e) => e.transferId === id);

test('R163-1: B adds a price to the shared flight: no second expense on B, on A or in the cloud', async () => {
  const w = await setup();
  const tb = tripOf(w, 'B');
  const fl = tb.transfers[0];
  assert.equal(fl.expenseId ?? null, null, 'B has the flight without its price (personal fields stay with A)');
  const next = saveTransfer(tb, flight, fl, {}, w.makeId);
  Object.assign(tb, { transfers: next.transfers, expenses: next.expenses });
  assert.equal(ofFlight(tb, fl.id).length, 1, 'B: one expense for the flight');
  await syncPhone(w, 'B', 5);
  await syncPhone(w, 'A', 6);
  await syncPhone(w, 'B', 7);
  for (const who of ['A', 'B']) {
    const tr = tripOf(w, who);
    assert.equal(ofFlight(tr, fl.id).length, 1, `${who}: one expense for the flight after syncing`);
    assert.deepEqual(balances(tr.expenses, tr.people, tr.repayments ?? []), { a: 50000, b: -50000 }, `${who}: balances`);
  }
  const mine = tripOf(w, 'B').transfers.find((x) => x.id === fl.id);
  assert.equal(mine.priceMinor, 100000, 'B keeps the price on the flight card');
  assert.equal(mine.expenseId ?? null, null, 'B does not take over the shared expense');
});

test('R163-2: sharedTransferExpense finds the shared expense another member keeps for this transfer', async () => {
  const w = await setup();
  const tb = tripOf(w, 'B');
  const fl = tb.transfers[0];
  assert.equal(sharedTransferExpense(tb, fl)?.id, tripOf(w, 'A').transfers[0].expenseId);
  const ta = tripOf(w, 'A');
  assert.equal(sharedTransferExpense(ta, ta.transfers[0]), null, 'A owns it: it is its own linked expense, nothing to warn');
});

test('R163-3: unchanged: a personal expense still follows its flight, and a flight without a shared expense gets one', () => {
  let n = 0; const makeId = () => `x-${++n}`;
  const trip = { people: [], transfers: [], expenses: [] };
  const first = saveTransfer(trip, flight, null, {}, makeId);
  assert.equal(first.expenses.length, 1);
  const t = first.transfers[0];
  const again = saveTransfer(first, { ...flight, price: '1200' }, t, {}, makeId);
  assert.equal(again.expenses.length, 1);
  assert.equal(again.expenses[0].amountMinor, 120000);
  // a personal (not split) expense left over with this transferId does not block a new one
  const lone = { ...first, transfers: [{ ...t, expenseId: null }] };
  assert.equal(sharedTransferExpense(lone, lone.transfers[0]), null);
});

test('R163-4: the version rose to 1.6.3 in all three places (rule 18) (now 1.7.14, pinned by R177-5)', async () => {
  const fs = await import('node:fs');
  const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
  assert.equal(JSON.parse(read('package.json')).version, '1.7.14');
  assert.equal(JSON.parse(read('config/app.config.json')).appVersion, '1.7.14');
  assert.match(read('sw.js'), /const VERSION = '1\.7\.14';/);
});

test('R163-5: the message exists in Hebrew and English', async () => {
  const fs = await import('node:fs');
  for (const lang of ['he', 'en']) {
    const d = JSON.parse(fs.readFileSync(new URL(`../locales/${lang}.json`, import.meta.url), 'utf8'));
    assert.ok(d['transfer.savedShared'], lang);
  }
});
