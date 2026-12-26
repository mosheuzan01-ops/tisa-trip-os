// 1.6.0 PR 1 (owner, 2026-12-11): split correctness. Written before the code (rule 12 / rule 23).
// - Removing a participant who has history only marks them removed: balances stay exactly as they were.
// - A participant deleted in older data comes back with the SAME id, never as a duplicate.
// - Every split expense and every repayment lands in exactly one group: counted, planned, committed or an issue
//   with a reason. Nothing is counted with a wrong number and nothing disappears without a reason.
// - A split by amounts keeps its amounts when a flight's price changes; a flight's currency change is refused.
// Sample data only (rule 16).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  balances, settle, validatePerson, splitIssue, repaymentIssue, splitStatus, missingPeople,
  removePerson, unremovePerson, restorePerson, activePeople,
} from '../src/js/core/split.js';
import { saveTransfer, transferSplitConflict } from '../src/js/core/transfers.js';
import { tripToRecords, recordsToTrip } from '../src/js/core/sync-map.js';
import { emptySyncState, runSync, uploadTrip, downloadTrip, noteLocalChanges } from '../src/js/core/sync-engine.js';
import { createCloudApi } from '../src/js/core/cloud-api.js';
import { createDefaultState } from '../src/js/core/schema.js';
import { exportBackup, parseBackup } from '../src/js/core/backup.js';
import { validateSplit } from '../src/js/core/split.js';
import { createFakeCloud, fakeClient } from './fakes/fake-cloud.js';

const A = { id: 'a', name: "משתתף א'" };
const B = { id: 'b', name: "משתתף ב'" };
const C = { id: 'c', name: "משתתף ג'" };
const ex = (id, minor, status, paidBy, more = {}) => ({ id, amountMinor: minor, currency: 'ILS', rate: 1, baseMinor: minor, category: 'food', date: '2030-12-22', destinationId: null, description: id, note: '', method: 'card', status, paidBy, ...more });
const sample = () => ({
  people: [A, B, C].map((p) => ({ ...p })),
  expenses: [
    ex('hotel', 90000, 'paid', 'a', { sharedBy: ['a', 'b', 'c'] }),
    ex('dinner', 10000, 'paid', 'b', { sharedBy: ['a', 'b', 'c'] }),
    ex('taxi', 20000, 'paid', 'c', { split: { mode: 'percent', shares: { a: 5000, b: 3000, c: 2000 } } }),
    ex('tour', 30000, 'planned', 'a', { sharedBy: ['a', 'b', 'c'] }),
    ex('inner-flight', 150000, 'committed', 'a', { sharedBy: ['a', 'b', 'c'] }),
  ],
  repayments: [{ id: 'r1', from: 'b', to: 'a', minor: 20000, date: '2030-12-23' }],
});
const sum = (o) => Object.values(o).reduce((x, y) => x + y, 0);

/** balances() exactly as it was in 1.5.1, kept here only to compare valid data with it. */
function legacyBalances(expenses, people, repayments) {
  const splitShares = (minor, ids) => { const base = Math.floor(minor / ids.length); let left = minor - base * ids.length; const out = {}; for (const id of ids) { out[id] = base + (left > 0 ? 1 : 0); if (left > 0) left -= 1; } return out; };
  const proportional = (total, w) => { const ids = Object.keys(w); const s = ids.reduce((x, id) => x + w[id], 0); if (!s) return {}; const raw = ids.map((id) => [id, (total * w[id]) / s]); const out = Object.fromEntries(raw.map(([id, v]) => [id, Math.floor(v)])); let left = total - Object.values(out).reduce((x, v) => x + v, 0); const order = raw.map(([id, v], i) => [id, v - Math.floor(v), i]).sort((p, q) => q[1] - p[1] || p[2] - q[2]); for (const [id] of order) { if (left <= 0) break; out[id] += 1; left -= 1; } return out; };
  const shares = (e) => { const m = e.split?.mode; if ((m === 'percent' || m === 'amount') && e.split.shares && Object.keys(e.split.shares).length) return proportional(e.baseMinor, e.split.shares); if (Array.isArray(e.sharedBy) && e.sharedBy.length) return splitShares(e.baseMinor, e.sharedBy); return null; };
  const known = new Set(people.map((p) => p.id)); const bal = Object.fromEntries(people.map((p) => [p.id, 0]));
  for (const e of expenses) { if (e?.status !== 'paid' || !known.has(e.paidBy)) continue; const s = shares(e); if (!s || !Object.keys(s).every((id) => known.has(id))) continue; bal[e.paidBy] += e.baseMinor; for (const [id, v] of Object.entries(s)) bal[id] -= v; }
  for (const r of repayments) { if (!known.has(r?.from) || !known.has(r?.to) || !Number.isInteger(r.minor) || r.minor <= 0) continue; bal[r.from] += r.minor; bal[r.to] -= r.minor; }
  return bal;
}

// ---------------------------------------------------------------- removing and bringing back
test('P160-1: removing a participant with history marks them removed, and balances and moves stay exactly the same', () => {
  const t = sample();
  const before = balances(t.expenses, t.people, t.repayments);
  assert.deepEqual(before, { a: 26666, b: -9333, c: -17333 });
  const res = removePerson(t.people, 'c', t.expenses, t.repayments);
  assert.equal(res.soft, true);
  assert.equal(res.people.length, 3, 'nobody is deleted');
  assert.equal(res.people.find((p) => p.id === 'c')?.removed, true);
  assert.equal(res.people.find((p) => p.id === 'c')?.name, "משתתף ג'");
  assert.deepEqual(balances(t.expenses, res.people, t.repayments), before);
  assert.deepEqual(settle(balances(t.expenses, res.people, t.repayments)), settle(before));
  assert.deepEqual(activePeople(res.people).map((p) => p.id), ['a', 'b']);
});

test('P160-2: a participant with no history is deleted as before; bringing a removed one back restores the exact data', () => {
  const t = sample();
  const extra = [...t.people, { id: 'd', name: "משתתף ד'" }];
  const gone = removePerson(extra, 'd', t.expenses, t.repayments);
  assert.equal(gone.soft, false);
  assert.deepEqual(gone.people, t.people);
  const removed = removePerson(t.people, 'c', t.expenses, t.repayments).people;
  assert.deepEqual(unremovePerson(removed, 'c'), t.people, 'no leftover field');
});

test('P160-3: a repayment alone is history too', () => {
  const people = [A, B, C];
  const res = removePerson(people, 'c', [], [{ id: 'r', from: 'c', to: 'a', minor: 100 }]);
  assert.equal(res.soft, true);
});

test('P160-4: missingPeople lists ids used in expenses or repayments that are not in the list, in first-seen order', () => {
  const t = sample();
  const people = t.people.filter((p) => p.id !== 'c');
  t.repayments.push({ id: 'r2', from: 'x', to: 'a', minor: 500 });
  assert.deepEqual(missingPeople(t.expenses, people, t.repayments).map((m) => m.id), ['c', 'x']);
  const c = missingPeople(t.expenses, people, t.repayments).find((m) => m.id === 'c');
  assert.deepEqual([c?.expenses, c?.repayments], [5, 0]);
  assert.deepEqual(missingPeople(t.expenses, t.people, t.repayments.slice(0, 1)), []);
  const soft = removePerson(t.people, 'c', t.expenses, t.repayments).people;
  assert.deepEqual(missingPeople(t.expenses, soft, t.repayments.slice(0, 1)), [], 'a removed participant is not missing');
});

test('P160-5: restorePerson brings a deleted participant back with the SAME id and gives back the old balances', () => {
  const t = sample();
  const before = balances(t.expenses, t.people, t.repayments);
  const deleted = t.people.filter((p) => p.id !== 'c'); // how 1.5.1 removed people
  assert.notDeepEqual(balances(t.expenses, deleted, t.repayments), { ...before, c: undefined });
  const res = restorePerson(deleted, 'c', "משתתף ג'");
  assert.equal(res.result, 'restored');
  assert.deepEqual(res.people.map((p) => p.id), ['a', 'b', 'c']);
  assert.deepEqual(balances(t.expenses, res.people, t.repayments), before);
});

test('P160-6: restorePerson never makes a duplicate: already back, removed, or a name in use', () => {
  const t = sample();
  const again = restorePerson(t.people, 'c', "משתתף ג'");
  assert.equal(again.result, 'exists');
  assert.deepEqual(again.people, t.people);
  const soft = removePerson(t.people, 'c', t.expenses, t.repayments).people;
  const un = restorePerson(soft, 'c', 'any name');
  assert.equal(un.result, 'unremoved');
  assert.deepEqual(un.people, t.people, 'the old name stays, no second record');
  const readded = [A, B, { id: 'c2', name: "משתתף ג'" }];
  const clash = restorePerson(readded, 'c', "משתתף ג'");
  assert.deepEqual(clash.errors, ['name.taken']);
  assert.deepEqual(clash.people, readded);
  assert.deepEqual(restorePerson([A], 'c', '  ').errors, ['name.missing']);
  for (const r of [restorePerson([A], 'c', 'x'), restorePerson([A], 'c', "משתתף ג' (קודם)")]) {
    assert.equal(new Set(r.people.map((p) => p.id)).size, r.people.length, 'ids are unique');
  }
});

test('P160-7: adding a name that a removed participant has points to bringing them back', () => {
  const soft = removePerson([A, B, C], 'c', [ex('e', 100, 'paid', 'c', { sharedBy: ['a', 'c'] })], []).people;
  assert.deepEqual(validatePerson("משתתף ג'", soft), ['name.removed']);
  assert.deepEqual(validatePerson("משתתף א'", soft), ['name.taken']);
  assert.deepEqual(validatePerson("משתתף ד'", soft), []);
});

// ---------------------------------------------------------------- what is not counted, and why
const P2 = [A, B];
const odd = {
  'removed payer': [ex('c1', 10000, 'paid', 'x', { sharedBy: ['a', 'b'] }), 'personMissing'],
  'removed sharer': [ex('c2', 10000, 'paid', 'a', { sharedBy: ['a', 'x'] }), 'personMissing'],
  'amount sum != price': [ex('c3', 12000, 'paid', 'a', { split: { mode: 'amount', shares: { a: 7000, b: 3000 } } }), 'amountMismatch'],
  'percent sum != 100%': [ex('c4', 10000, 'paid', 'a', { split: { mode: 'percent', shares: { a: 5000, b: 3000 } } }), 'percentMismatch'],
  'payer, no sharers': [ex('c5', 10000, 'paid', 'a'), 'noSharers'],
  'sharers, no payer': [ex('c6', 10000, 'paid', undefined, { sharedBy: ['a', 'b'] }), 'noPayer'],
  'base not whole agorot': [{ ...ex('c7', 10000, 'paid', 'a', { sharedBy: ['a', 'b'] }), baseMinor: 100.5 }, 'badAmount'],
  'unknown split mode': [ex('c8', 10000, 'paid', 'a', { split: { mode: 'weird', shares: { a: 1, b: 1 } } }), 'badShares'],
  'negative share': [ex('c9', 10000, 'paid', 'a', { split: { mode: 'amount', shares: { a: 15000, b: -5000 } } }), 'badShares'],
  'share not whole': [ex('c10', 10000, 'paid', 'a', { split: { mode: 'amount', shares: { a: 5000.5, b: 4999.5 } } }), 'badShares'],
  'unknown status': [ex('c11', 10000, 'maybe', 'a', { sharedBy: ['a', 'b'] }), 'badStatus'],
};

test('P160-8: splitIssue names the exact reason for every expense that cannot be counted', () => {
  for (const [name, [e, reason]] of Object.entries(odd)) assert.equal(splitIssue(e, P2)?.reason, reason, name);
  for (const e of sample().expenses) assert.equal(splitIssue(e, [A, B, C]), null, e.id);
  const gap = splitIssue(odd['amount sum != price'][0], P2);
  assert.deepEqual([gap?.sharesMinor, gap?.amountMinor, gap?.gapMinor, gap?.currency], [10000, 12000, 2000, 'ILS']);
  assert.equal(splitIssue(odd['percent sum != 100%'][0], P2)?.percentSum, 8000);
  assert.deepEqual(splitIssue(odd['removed sharer'][0], P2)?.ids, ['x']);
  assert.equal(splitIssue(odd['removed payer'][0], P2)?.payerMissing, true);
});

test('P160-9: repaymentIssue: a missing participant, a sum that is not a positive whole number, or to oneself', () => {
  assert.equal(repaymentIssue({ id: 'r', from: 'b', to: 'a', minor: 100 }, P2), null);
  assert.equal(repaymentIssue({ id: 'r', from: 'x', to: 'a', minor: 100 }, P2)?.reason, 'personMissing');
  for (const r of [{ id: 'r', from: 'b', to: 'a', minor: 0 }, { id: 'r', from: 'b', to: 'a', minor: 5.5 }, { id: 'r', from: 'a', to: 'a', minor: 100 }, { id: 'r', from: 'b', to: 'a' }]) {
    assert.equal(repaymentIssue(r, P2)?.reason, 'invalid', JSON.stringify(r));
  }
});

test('P160-10: splitStatus puts every split expense and every repayment in exactly one group; nothing disappears', () => {
  const t = sample();
  const expenses = [...t.expenses, ...Object.values(odd).map(([e]) => e), ex('own', 5000, 'paid', undefined)];
  const repayments = [...t.repayments, { id: 'r2', from: 'x', to: 'a', minor: 100 }, { id: 'r3', from: 'b', to: 'a', minor: 0 }, { id: 'r4', from: 'a', to: 'a', minor: 10 }];
  const st = splitStatus(expenses, [A, B, C], repayments);
  const groups = [st.counted, st.planned, st.committed, st.issues.filter((i) => i.kind === 'expense').map((i) => i.id)];
  const all = groups.flat();
  const split = expenses.filter((e) => e.id !== 'own').map((e) => e.id);
  assert.deepEqual([...all].sort(), [...split].sort(), 'every split expense once, the personal one not at all');
  assert.equal(new Set(all).size, all.length);
  assert.deepEqual(st.planned, ['tour']);
  assert.deepEqual(st.committed, ['inner-flight']);
  const reps = [...st.countedRepayments, ...st.issues.filter((i) => i.kind === 'repayment').map((i) => i.id)];
  assert.deepEqual(reps.sort(), ['r1', 'r2', 'r3', 'r4']);
});

test('P160-11: balances count only what splitStatus counts; valid data gives exactly the 1.5.1 result', () => {
  const t = sample();
  assert.deepEqual(balances(t.expenses, t.people, t.repayments), legacyBalances(t.expenses, t.people, t.repayments));
  // Seeded random valid data (equal, percent, amount, foreign currency, odd agorot).
  let seed = 160;
  const rnd = (n) => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed % n; };
  for (let round = 0; round < 200; round += 1) {
    const ppl = [A, B, C, { id: 'd', name: 'd' }].slice(0, 2 + rnd(3));
    const ids = ppl.map((p) => p.id);
    const expenses = [];
    for (let i = 0; i < 1 + rnd(6); i += 1) {
      const amountMinor = 1 + rnd(500000);
      const rate = [1, 0.1, 3.7][rnd(3)];
      const e = { ...ex(`e${i}`, amountMinor, ['paid', 'planned', 'committed'][rnd(3)], ids[rnd(ids.length)]), rate, baseMinor: Math.round(amountMinor * rate) };
      const who = ids.filter(() => rnd(2)).length ? ids.filter((_, k) => (round + k + i) % 2 === 0) : ids;
      const sharers = who.length ? who : ids;
      const mode = ['equal', 'percent', 'amount'][rnd(3)];
      if (mode === 'equal') e.sharedBy = sharers;
      else {
        const total = mode === 'percent' ? 10000 : amountMinor;
        const shares = {}; let left = total;
        sharers.forEach((id, k) => { const v = k === sharers.length - 1 ? left : rnd(left + 1); shares[id] = v; left -= v; });
        e.split = { mode, shares };
      }
      expenses.push(e);
    }
    const repayments = [{ id: 'r', from: ids[0], to: ids[1], minor: 1 + rnd(10000) }];
    const now = balances(expenses, ppl, repayments);
    assert.deepEqual(now, legacyBalances(expenses, ppl, repayments), `round ${round}`);
    assert.equal(sum(now), 0);
  }
});

test('P160-12: data that is not valid is no longer counted with a wrong number; the sum stays 0', () => {
  for (const name of ['amount sum != price', 'percent sum != 100%', 'negative share', 'share not whole']) {
    const [e] = odd[name];
    assert.notDeepEqual(legacyBalances([e], P2, []), { a: 0, b: 0 }, `${name} was counted in 1.5.1`);
    assert.deepEqual(balances([e], P2, []), { a: 0, b: 0 }, name);
  }
  const all = Object.values(odd).map(([e]) => e);
  assert.equal(sum(balances([...sample().expenses, ...all], [A, B, C], [])), 0);
});

// ---------------------------------------------------------------- flights: amounts kept, currency change refused
const flightInput = { kind: 'flight', from: 'TLV', to: 'BKK', date: '2030-12-20', time: '10:00', price: '1000', currency: 'ILS', status: 'paid', ticket: 'oneway', flightNo: 'XX1' };
function splitFlight(mode, shares) {
  let n = 0;
  const mk = () => `f${++n}`;
  const trip = saveTransfer({ transfers: [], expenses: [] }, flightInput, null, { ILS_THB: 10 }, mk);
  Object.assign(trip.expenses[0], { paidBy: 'a', split: { mode, shares } });
  return { trip, mk };
}

test('P160-13: a new flight price keeps a split by amounts as it was and shows the exact gap; percent keeps its ratio', () => {
  const { trip, mk } = splitFlight('amount', { a: 70000, b: 30000 });
  const next = saveTransfer(trip, { ...flightInput, price: '1200' }, trip.transfers[0], { ILS_THB: 10 }, mk);
  const e = next.expenses[0];
  assert.deepEqual(e.split.shares, { a: 70000, b: 30000 }, 'the amounts the user chose');
  const issue = splitIssue(e, P2);
  assert.deepEqual([issue?.reason, issue?.gapMinor], ['amountMismatch', 20000]);
  assert.deepEqual(balances([e], P2, []), { a: 0, b: 0 }, 'not counted until split again');
  const pct = splitFlight('percent', { a: 7000, b: 3000 });
  const p2 = saveTransfer(pct.trip, { ...flightInput, price: '1200' }, pct.trip.transfers[0], { ILS_THB: 10 }, pct.mk);
  assert.equal(splitIssue(p2.expenses[0], P2), null);
  assert.deepEqual(balances(p2.expenses, P2, []), { a: 36000, b: -36000 }, '70% / 30% of 1,200');
});

test('P160-14: changing the currency of a flight split by amounts is refused (1,000 ILS -> 1,000 THB would count 70 instead of 700)', () => {
  const { trip } = splitFlight('amount', { a: 70000, b: 30000 });
  const t = trip.transfers[0];
  assert.equal(transferSplitConflict(trip, { ...flightInput, currency: 'THB' }, t), 'currency.splitAmounts');
  assert.equal(transferSplitConflict(trip, { ...flightInput, currency: 'THB', price: '1200' }, t), 'currency.splitAmounts');
  assert.equal(transferSplitConflict(trip, { ...flightInput, price: '1200' }, t), null, 'a price change alone is allowed');
  assert.equal(transferSplitConflict(trip, { ...flightInput, currency: 'ILS' }, t), null);
  const pct = splitFlight('percent', { a: 7000, b: 3000 });
  assert.equal(transferSplitConflict(pct.trip, { ...flightInput, currency: 'THB' }, pct.trip.transfers[0]), null, 'percent has no currency');
  assert.equal(transferSplitConflict(trip, { ...flightInput, currency: 'THB' }, null), null, 'a new flight has no split yet');
});

// ---------------------------------------------------------------- sync and backup
test('P160-15: the removed mark goes through sync records and back unchanged', () => {
  const trip = { id: 'trip-1', name: 'דוגמה', ...sample() };
  trip.people = removePerson(trip.people, 'c', trip.expenses, trip.repayments).people;
  const { meta, records } = tripToRecords(trip);
  assert.deepEqual(recordsToTrip({ id: 'trip-1' }, meta, records).people, trip.people);
});

const T = (m) => new Date(Date.parse('2030-11-23T12:00:00Z') + m * 60000).toISOString();
async function twoPhones() {
  let n = 0;
  const makeId = () => `id-${++n}`;
  const fake = createFakeCloud();
  fake.addUser({ email: 'a@example.com', status: 'approved', display_name: 'A' });
  fake.addUser({ email: 'b@example.com', status: 'approved', display_name: 'B' });
  const cA = fakeClient(fake); const cB = fakeClient(fake);
  await cA.auth.signInWithPassword({ email: 'a@example.com', password: 'Sample-Passw0rd!' });
  await cB.auth.signInWithPassword({ email: 'b@example.com', password: 'Sample-Passw0rd!' });
  const w = { fake, api: { A: createCloudApi(cA), B: createCloudApi(cB) }, st: {}, sync: {} };
  w.st.A = createDefaultState({ now: () => new Date(T(0)), appVersion: '1.6.1', makeId, countryCode: 'TH', tripName: 'דוגמה' });
  w.id = w.st.A.activeTripId;
  Object.assign(w.st.A.trips[w.id], sample());
  w.sync.A = (await uploadTrip({ api: w.api.A, sync: emptySyncState(), trip: w.st.A.trips[w.id], nowIso: T(1) })).sync;
  const up = await runSync({ api: w.api.A, sync: w.sync.A, state: w.st.A, nowIso: T(1.5) });
  for (const [id, trip] of Object.entries(up.trips)) w.st.A.trips[id] = trip;
  w.sync.A = up.sync;
  await w.api.A.share(w.id, 'b@example.com');
  w.st.B = createDefaultState({ now: () => new Date(T(0)), appVersion: '1.6.1', makeId, countryCode: 'TH', tripName: 'B' });
  const first = await runSync({ api: w.api.B, sync: emptySyncState(), state: w.st.B, nowIso: T(2) });
  const dl = await downloadTrip({ api: w.api.B, sync: first.sync, serverTrip: first.sync.cloudTrips[0], nowIso: T(3) });
  w.st.B.trips[w.id] = dl.trip; w.sync.B = dl.sync;
  return w;
}
async function syncPhone(w, who, m) {
  noteLocalChanges(w.sync[who], w.st[who], T(m));
  const res = await runSync({ api: w.api[who], sync: w.sync[who], state: w.st[who], nowIso: T(m + 0.5) });
  for (const [id, trip] of Object.entries(res.trips)) w.st[who].trips[id] = trip;
  w.sync[who] = res.sync;
}
const tripOf = (w, who) => w.st[who].trips[w.id];

test('P160-16: a participant deleted by an older version comes back once, with the same id, on both phones', async () => {
  const w = await twoPhones();
  const before = balances(tripOf(w, 'B').expenses, tripOf(w, 'B').people, tripOf(w, 'B').repayments);
  tripOf(w, 'A').people = tripOf(w, 'A').people.filter((p) => p.id !== 'c'); // 1.5.1 delete
  await syncPhone(w, 'A', 10); await syncPhone(w, 'B', 11);
  assert.deepEqual(missingPeople(tripOf(w, 'B').expenses, tripOf(w, 'B').people, tripOf(w, 'B').repayments).map((m) => m.id), ['c']);
  tripOf(w, 'A').people = restorePerson(tripOf(w, 'A').people, 'c', "משתתף ג'").people;
  await syncPhone(w, 'A', 20); await syncPhone(w, 'B', 21);
  for (const who of ['A', 'B']) {
    assert.deepEqual(tripOf(w, who).people.map((p) => p.id), ['a', 'b', 'c'], who);
    assert.deepEqual(balances(tripOf(w, who).expenses, tripOf(w, who).people, tripOf(w, who).repayments), before, who);
  }
  const rows = [...w.fake.records.values()].filter((r) => r.kind === 'person' && r.rec_id === 'c');
  assert.deepEqual(rows.map((r) => r.deleted), [false], 'one record in the cloud, not deleted');
});

test('P160-17: two phones bring the same participant back at once: one participant, the other name kept as a copy', async () => {
  const w = await twoPhones();
  tripOf(w, 'A').people = tripOf(w, 'A').people.filter((p) => p.id !== 'c');
  await syncPhone(w, 'A', 10); await syncPhone(w, 'B', 11);
  tripOf(w, 'A').people = restorePerson(tripOf(w, 'A').people, 'c', "ג' (א')").people;
  tripOf(w, 'B').people = restorePerson(tripOf(w, 'B').people, 'c', "ג' (ב')").people;
  await syncPhone(w, 'A', 20); await syncPhone(w, 'B', 21); await syncPhone(w, 'A', 22);
  const a = tripOf(w, 'A').people; const b = tripOf(w, 'B').people;
  assert.deepEqual(a, b, 'both phones agree');
  assert.equal(a.filter((p) => p.id === 'c').length, 1);
  assert.ok([...w.sync.A.conflicts ?? [], ...w.sync.B.conflicts ?? []].some((c) => String(c.key).includes('|person|c')), 'the other version is kept');
});

test('P160-18: a soft removal reaches the other phone with the same balances', async () => {
  const w = await twoPhones();
  const before = balances(tripOf(w, 'B').expenses, tripOf(w, 'B').people, tripOf(w, 'B').repayments);
  const t = tripOf(w, 'A');
  t.people = removePerson(t.people, 'c', t.expenses, t.repayments).people;
  await syncPhone(w, 'A', 10); await syncPhone(w, 'B', 11);
  assert.equal(tripOf(w, 'B').people.find((p) => p.id === 'c')?.removed, true);
  assert.deepEqual(balances(tripOf(w, 'B').expenses, tripOf(w, 'B').people, tripOf(w, 'B').repayments), before);
});

// ---------------------------------------------------------------- backups (written after the code: it pins what already works)
test('P160-20: a backup keeps the removed mark, and an older backup without it gives the same balances', () => {
  const state = createDefaultState({ now: () => new Date('2030-11-01T10:00:00Z'), appVersion: '1.6.1', makeId: (() => { let n = 0; return () => `s-${++n}`; })(), countryCode: 'TH', tripName: 'דוגמה', language: 'he' });
  const t = sample();
  Object.assign(state.trips[state.activeTripId], t);
  const before = balances(t.expenses, t.people, t.repayments);
  const old = parseBackup(JSON.stringify(exportBackup(state, new Date('2030-11-02T10:00:00Z'))));
  assert.equal(old.ok, true, 'a backup with no removed mark (as 1.5.1 wrote) still loads');
  const ot = old.state.trips[old.state.activeTripId];
  assert.deepEqual(balances(ot.expenses, ot.people, ot.repayments), before);
  state.trips[state.activeTripId].people = removePerson(t.people, 'c', t.expenses, t.repayments).people;
  const neu = parseBackup(JSON.stringify(exportBackup(state, new Date('2030-11-02T10:00:00Z'))));
  assert.equal(neu.ok, true);
  const nt = neu.state.trips[neu.state.activeTripId];
  assert.equal(nt.people.find((p) => p.id === 'c')?.removed, true, 'the mark survives the backup');
  assert.deepEqual(balances(nt.expenses, nt.people, nt.repayments), before);
});

// ---------------------------------------------------------------- owner's focused check before commit (2026-12-11)
// Written after the code, as a whole-flow check of what P160-1..14 test one step at a time.
test('P160-21: remove, repay, bring back: ids, expenses, repayments and history kept, balances right, no duplicates', () => {
  const t = sample();
  const expensesBefore = structuredClone(t.expenses);
  const start = balances(t.expenses, t.people, t.repayments);
  let people = removePerson(t.people, 'c', t.expenses, t.repayments).people;
  assert.deepEqual(removePerson(people, 'c', t.expenses, t.repayments).people, people, 'removing twice changes nothing');
  assert.deepEqual(balances(t.expenses, people, t.repayments), start);
  // a removed participant can still settle up: the repayment counts and changes only their two balances
  const repayments = [...t.repayments, { id: 'r2', from: 'c', to: 'a', minor: 17333, date: '2030-12-24' }];
  const paid = balances(t.expenses, people, repayments);
  assert.deepEqual(paid, { a: start.a - 17333, b: start.b, c: start.c + 17333 });
  assert.deepEqual(settle(paid), [{ from: 'b', to: 'a', minor: 9333 }]);
  assert.deepEqual(splitStatus(t.expenses, people, repayments).countedRepayments, ['r1', 'r2']);
  people = unremovePerson(people, 'c');
  assert.deepEqual(people, [A, B, C], 'the same three, the same ids and names, no mark left');
  assert.equal(new Set(people.map((p) => p.id)).size, people.length);
  assert.deepEqual(t.expenses, expensesBefore, 'no expense was touched');
  assert.deepEqual(balances(t.expenses, people, repayments), paid);
  assert.deepEqual(unremovePerson(people, 'c'), people, 'bringing back twice changes nothing');
});

test('P160-22: a participant deleted by older data, with a repayment: listed, brought back once, everything counts again', () => {
  const t = sample();
  t.repayments.push({ id: 'r2', from: 'c', to: 'a', minor: 5000, date: '2030-12-24' });
  const start = balances(t.expenses, t.people, t.repayments);
  const deleted = t.people.filter((p) => p.id !== 'c');
  assert.deepEqual(missingPeople(t.expenses, deleted, t.repayments).map((x) => [x.id, x.expenses, x.repayments]), [['c', 5, 1]], 'five expenses (paid, planned and committed) and one repayment');
  const st = splitStatus(t.expenses, deleted, t.repayments);
  assert.deepEqual(st.issues.filter((i) => i.kind === 'repayment').map((i) => [i.id, i.reason]), [['r2', 'personMissing']]);
  const back = restorePerson(deleted, 'c', "משתתף ג'");
  assert.equal(back.result, 'restored');
  assert.deepEqual(back.people.map((p) => p.id), ['a', 'b', 'c']);
  assert.deepEqual(balances(t.expenses, back.people, t.repayments), start, 'the balances from before the delete');
  assert.deepEqual(splitStatus(t.expenses, back.people, t.repayments).issues, [], 'nothing left out');
  const again = restorePerson(back.people, 'c', "משתתף ג'");
  assert.deepEqual([again.result, again.people.length], ['exists', 3], 'a second restore adds no one');
});

test('P160-23: a flight price change on a split by amounts: the gap both ways, the form refuses a wrong sum, a re-split counts again', () => {
  for (const [price, gap, over] of [['1200', 20000, false], ['900', -10000, true]]) {
    const { trip, mk } = splitFlight('amount', { a: 70000, b: 30000 });
    const before = balances(trip.expenses, P2, []);
    assert.deepEqual(before, { a: 30000, b: -30000 }, 'counted before the change');
    const e = saveTransfer(trip, { ...flightInput, price }, trip.transfers[0], { ILS_THB: 10 }, mk).expenses[0];
    const issue = splitIssue(e, P2);
    assert.equal(issue?.reason, 'amountMismatch');
    assert.equal(issue.gapMinor, gap, over ? 'shares over the price' : 'shares under the price');
    assert.deepEqual([issue.sharesMinor, issue.amountMinor], [100000, Number(price) * 100]);
    assert.deepEqual(balances([e], P2, []), { a: 0, b: 0 }, 'not counted with a wrong number');
    const st = splitStatus([e], P2, []);
    assert.deepEqual([st.counted, st.issues.map((i) => i.id)], [[], [e.id]], 'listed, not gone');
    // the expense form refuses shares that do not add up to the new price, then accepts a fixed split
    assert.deepEqual(validateSplit('amount', { a: 70000, b: 30000 }, e.amountMinor), ['amount.sum']);
    const fixed = over ? { a: 63000, b: 27000 } : { a: 84000, b: 36000 };
    assert.deepEqual(validateSplit('amount', fixed, e.amountMinor), []);
    const resplit = { ...e, split: { mode: 'amount', shares: fixed } };
    assert.equal(splitIssue(resplit, P2), null);
    const after = balances([resplit], P2, []);
    assert.deepEqual(after, { a: fixed.b, b: -fixed.b }, 'counted again with the new amounts');
    assert.equal(after.a + after.b, 0);
  }
});

test('P160-24: one participant has its own words in both languages, not "{n}" with 1 (owner, 2026-12-11)', async () => {
  const fs = await import('node:fs');
  const loc = (l) => JSON.parse(fs.readFileSync(new URL(`../locales/${l}.json`, import.meta.url), 'utf8'));
  assert.equal(loc('he')['split.sub.one'], 'משתתף אחד');
  assert.equal(loc('en')['split.sub.one'], '1 person');
  const view = fs.readFileSync(new URL('../src/js/money-view.js', import.meta.url), 'utf8');
  assert.match(view, /active\.length === 1 \? t\('split\.sub\.one'\)/, 'the screen uses it for exactly one');
});

// ---------------------------------------------------------------- version (rule 18)
test('P160-19: the version rose from 1.5.1 (now 1.9.12, pinned by R177-5) in all three places (rule 18)', async () => {
  const fs = await import('node:fs');
  const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
  assert.equal(JSON.parse(read('package.json')).version, '1.9.12');
  assert.equal(JSON.parse(read('config/app.config.json')).appVersion, '1.9.12');
  assert.match(read('sw.js'), /const VERSION = '1\.9\.12';/);
});
