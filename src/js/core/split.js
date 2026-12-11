// Expense split between travellers (Stage 4 add-on). Pure functions, whole agorot only.
// An expense can say who paid (paidBy) and who shares it (sharedBy). Only paid expenses count.
// Tested in tests/money-tools.test.js.

export const PERSON_MAX = 30;

export function validatePerson(name, people = []) {
  const n = String(name ?? '').trim();
  if (!n) return ['name.missing'];
  if (n.length > PERSON_MAX) return ['name.tooLong'];
  const same = people.find((p) => p.name.trim() === n);
  if (same) return [same.removed ? 'name.removed' : 'name.taken']; // 1.6.0: a removed one is brought back, not added twice
  return [];
}

/** Equal shares in whole agorot. The leftover agorot go to the first sharers, so the shares add up exactly. */
export function splitShares(minor, ids = []) {
  if (!ids.length) return {};
  const base = Math.floor(minor / ids.length);
  let left = minor - base * ids.length;
  const out = {};
  for (const id of ids) { out[id] = base + (left > 0 ? 1 : 0); if (left > 0) left -= 1; }
  return out;
}

export const SPLIT_MODES = ['equal', 'percent', 'amount'];

/** Split `total` in proportion to whole-number weights; leftover agorot go to the biggest remainders. Exact sum. */
function proportional(total, weights) {
  const ids = Object.keys(weights);
  const sum = ids.reduce((a, id) => a + weights[id], 0);
  if (!sum) return {};
  const raw = ids.map((id) => [id, (total * weights[id]) / sum]);
  const out = Object.fromEntries(raw.map(([id, v]) => [id, Math.floor(v)]));
  let left = total - Object.values(out).reduce((a, v) => a + v, 0);
  const order = raw.map(([id, v], i) => [id, v - Math.floor(v), i]).sort((a, b) => b[1] - a[1] || a[2] - b[2]);
  for (const [id] of order) { if (left <= 0) break; out[id] += 1; left -= 1; }
  return out;
}

/**
 * Each person's share of an expense, in shekel agorot (exact sum), or null if the expense is not split.
 * equal: sharedBy (0.4.1 data). percent: shares in hundredths of a percent (7000 = 70%).
 * amount: shares in the expense's own currency minor units, converted in proportion to its shekel value.
 */
export function expenseShares(e) {
  if (!e || !Number.isInteger(e.baseMinor)) return null;
  const mode = e.split?.mode;
  if ((mode === 'percent' || mode === 'amount') && e.split.shares && Object.keys(e.split.shares).length) {
    return proportional(e.baseMinor, e.split.shares);
  }
  if (Array.isArray(e.sharedBy) && e.sharedBy.length) return splitShares(e.baseMinor, e.sharedBy);
  return null;
}

/** Problems with a split form. values: percent in hundredths, or amounts in the expense currency's minor units. */
export function validateSplit(mode, values = {}, amountMinor = 0) {
  if (mode === 'equal') return Object.keys(values).length ? [] : ['shares.none'];
  const v = Object.values(values);
  if (!v.length) return ['shares.none'];
  if (v.some((x) => !Number.isInteger(x) || x < 0)) return ['value.invalid'];
  const sum = v.reduce((a, x) => a + x, 0);
  if (mode === 'percent' && sum !== 10000) return ['percent.sum'];
  if (mode === 'amount' && sum !== amountMinor) return ['amount.sum'];
  return [];
}

/**
 * What each person is owed (+) or owes (-), after recorded repayments.
 * Only paid expenses with a valid split count. People marked removed (1.6.0) still count: their history stays.
 */
export function balances(expenses = [], people = [], repayments = []) {
  const known = new Set(people.map((p) => p.id));
  const bal = Object.fromEntries(people.map((p) => [p.id, 0]));
  for (const e of expenses) {
    // 1.6.0: only what splitStatus counts. Anything else is listed with its reason (splitIssue), never guessed.
    if (e?.status !== 'paid' || !isSplitExpense(e) || splitIssue(e, people)) continue;
    const shares = expenseShares(e);
    bal[e.paidBy] += e.baseMinor;
    for (const [id, share] of Object.entries(shares)) bal[id] -= share;
  }
  for (const r of repayments) {
    if (repaymentIssue(r, people)) continue;
    bal[r.from] += r.minor;
    bal[r.to] -= r.minor;
  }
  return bal;
}

/** Who pays whom: the biggest debt goes to the biggest credit first. */
export function settle(bal) {
  const debtors = Object.entries(bal).filter(([, v]) => v < 0).map(([id, v]) => [id, -v]).sort((a, b) => b[1] - a[1]);
  const creditors = Object.entries(bal).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
  const out = [];
  let i = 0;
  let j = 0;
  while (i < debtors.length && j < creditors.length) {
    const minor = Math.min(debtors[i][1], creditors[j][1]);
    out.push({ from: debtors[i][0], to: creditors[j][0], minor });
    debtors[i][1] -= minor;
    creditors[j][1] -= minor;
    if (debtors[i][1] === 0) i += 1;
    if (creditors[j][1] === 0) j += 1;
  }
  return out;
}


// ---------------------------------------------------------------- 1.6.0: removing, bringing back, what is not counted
// Owner decisions (2026-12-11), docs/GOALS_1.6.0.md. One optional field only: people[i].removed (true). No migration:
// old data has no mark, so everyone stays active, as before. Sync and backups carry the field as it is.

/** People who can be picked in a new expense. */
export const activePeople = (people = []) => people.filter((p) => !p?.removed);

/** True when the expense carries split data (the same rule as the shared list in sync-map.js). */
export function isSplitExpense(e) {
  if (!e || typeof e !== 'object') return false;
  return (typeof e.paidBy === 'string' && e.paidBy !== '') || (Array.isArray(e.sharedBy) && e.sharedBy.length > 0)
    || (e.split !== null && typeof e.split === 'object' && !Array.isArray(e.split));
}

const usesPerson = (id, expenses, repayments) => expenses.some((e) => e && (e.paidBy === id
  || (Array.isArray(e.sharedBy) && e.sharedBy.includes(id)) || (e.split?.shares && Object.hasOwn(e.split.shares, id))))
  || repayments.some((r) => r && (r.from === id || r.to === id));

/** Remove a participant. With any expense or repayment they are only marked removed (history and balances stay);
 *  with none they are deleted as before. Returns { people, soft }. */
export function removePerson(people = [], id, expenses = [], repayments = []) {
  if (!usesPerson(id, expenses, repayments)) return { people: people.filter((p) => p.id !== id), soft: false };
  return { people: people.map((p) => (p.id === id ? { ...p, removed: true } : p)), soft: true };
}

/** Bring a removed participant back to the trip. */
export const unremovePerson = (people = [], id) => people.map((p) => {
  if (p.id !== id || !p.removed) return p;
  const { removed, ...rest } = p;
  return rest;
});

/**
 * Bring back a participant that older data deleted, with the SAME id, so every expense and repayment of theirs counts
 * again. Run it on the latest data (inside the save), so a sync that already brought them back makes no duplicate.
 * Returns { people, result: 'restored' | 'unremoved' | 'exists' | null, errors }.
 */
export function restorePerson(people = [], id, name) {
  const here = people.find((p) => p.id === id);
  if (here) return here.removed ? { people: unremovePerson(people, id), result: 'unremoved', errors: [] } : { people, result: 'exists', errors: [] };
  const errors = validatePerson(name, people).map((e) => (e === 'name.removed' ? 'name.taken' : e));
  if (errors.length) return { people, result: null, errors };
  return { people: [...people, { id, name: String(name).trim() }], result: 'restored', errors: [] };
}

/** Ids that expenses or repayments use but the participant list no longer has (deleted by an older version), in the
 *  order they are first seen, with how many expenses and repayments use each. */
export function missingPeople(expenses = [], people = [], repayments = []) {
  const known = new Set(people.map((p) => p.id));
  const out = new Map();
  const note = (id, kind) => {
    if (typeof id !== 'string' || id === '' || known.has(id)) return;
    const m = out.get(id) ?? { id, expenses: 0, repayments: 0 };
    m[kind] += 1;
    out.set(id, m);
  };
  for (const e of expenses) {
    if (!isSplitExpense(e)) continue;
    const ids = new Set([e.paidBy, ...(Array.isArray(e.sharedBy) ? e.sharedBy : []), ...Object.keys(e.split?.shares ?? {})]);
    for (const id of ids) note(id, 'expenses');
  }
  for (const r of repayments) for (const id of new Set([r?.from, r?.to])) note(id, 'repayments');
  return [...out.values()];
}

const isShares = (o) => o !== null && typeof o === 'object' && !Array.isArray(o) && Object.keys(o).length > 0;

/**
 * Why a split expense cannot be counted, or null when it can. Reasons: badStatus, badAmount, noPayer, badShares,
 * percentMismatch { percentSum }, amountMismatch { sharesMinor, amountMinor, gapMinor, currency }, noSharers,
 * personMissing { ids, payerMissing }. Nothing is rescaled or guessed: a split by amounts that no longer adds up to
 * the price (a flight's price changed) waits for the user to split it again.
 */
export function splitIssue(e, people = []) {
  if (!isSplitExpense(e)) return null;
  if (!['paid', 'planned', 'committed'].includes(e.status)) return { reason: 'badStatus' };
  if (!Number.isInteger(e.baseMinor) || e.baseMinor < 0) return { reason: 'badAmount' };
  if (typeof e.paidBy !== 'string' || e.paidBy === '') return { reason: 'noPayer' };
  let sharers;
  const mode = e.split?.mode;
  if (e.split && typeof e.split === 'object' && mode !== 'equal' && (mode !== undefined || isShares(e.split.shares))) {
    if (!SPLIT_MODES.includes(mode) || !isShares(e.split.shares)) return { reason: 'badShares' };
    const values = Object.values(e.split.shares);
    if (values.some((v) => !Number.isInteger(v) || v < 0)) return { reason: 'badShares' };
    const total = values.reduce((a, v) => a + v, 0);
    if (mode === 'percent' && total !== 10000) return { reason: 'percentMismatch', percentSum: total };
    if (mode === 'amount') {
      if (!Number.isInteger(e.amountMinor)) return { reason: 'badAmount' };
      if (total !== e.amountMinor) return { reason: 'amountMismatch', sharesMinor: total, amountMinor: e.amountMinor, gapMinor: e.amountMinor - total, currency: e.currency };
    }
    if (total === 0) return { reason: 'badShares' };
    sharers = Object.keys(e.split.shares);
  } else sharers = Array.isArray(e.sharedBy) ? e.sharedBy.filter((id) => typeof id === 'string') : [];
  if (!sharers.length) return { reason: 'noSharers' };
  const known = new Set(people.map((p) => p.id));
  const ids = [...new Set([e.paidBy, ...sharers])].filter((id) => !known.has(id));
  if (ids.length) return { reason: 'personMissing', ids, payerMissing: !known.has(e.paidBy) };
  return null;
}

/** Why a repayment cannot be counted, or null: personMissing { ids }, or invalid (not a positive whole sum, or to oneself). */
export function repaymentIssue(r, people = []) {
  if (!r || typeof r !== 'object' || !Number.isInteger(r.minor) || r.minor <= 0 || typeof r.from !== 'string' || typeof r.to !== 'string' || r.from === r.to) return { reason: 'invalid' };
  const known = new Set(people.map((p) => p.id));
  const ids = [...new Set([r.from, r.to])].filter((id) => !known.has(id));
  return ids.length ? { reason: 'personMissing', ids } : null;
}

/**
 * Every split expense and every repayment in exactly one group: counted, planned, committed, countedRepayments, or
 * issues [{ kind: 'expense' | 'repayment', id, reason, ... }]. Expenses without split data are personal and not listed.
 */
export function splitStatus(expenses = [], people = [], repayments = []) {
  const out = { counted: [], planned: [], committed: [], countedRepayments: [], issues: [] };
  for (const e of expenses) {
    if (!isSplitExpense(e)) continue;
    const issue = splitIssue(e, people);
    if (issue) out.issues.push({ kind: 'expense', id: e.id, ...issue });
    else if (e.status === 'paid') out.counted.push(e.id);
    else out[e.status].push(e.id);
  }
  for (const r of repayments) {
    const issue = repaymentIssue(r, people);
    if (issue) out.issues.push({ kind: 'repayment', id: r?.id, ...issue });
    else out.countedRepayments.push(r.id);
  }
  return out;
}

// ---------------------------------------------------------------- 1.6.1: each participant's account, line by line
/**
 * Each participant's account, built only from what balances() counts (splitStatus): what they paid, their share,
 * repayments they paid and got, the balance, and one line per expense or repayment. balanceMinor === balances()[id].
 * Returns { perPerson: { [id]: { paidMinor, shareMinor, repaidOutMinor, repaidInMinor, balanceMinor, items[] } } }.
 */
export function splitReport(expenses = [], people = [], repayments = []) {
  const perPerson = {};
  for (const p of people) perPerson[p.id] = { paidMinor: 0, shareMinor: 0, repaidOutMinor: 0, repaidInMinor: 0, balanceMinor: 0, items: [] };
  for (const e of expenses) {
    if (e?.status !== 'paid' || !isSplitExpense(e) || splitIssue(e, people)) continue; // the same rule as balances()
    const shares = expenseShares(e);
    for (const id of Object.keys(perPerson)) {
      const paidMinor = e.paidBy === id ? e.baseMinor : 0;
      const shareMinor = shares[id] ?? 0;
      if (!paidMinor && !Object.hasOwn(shares, id)) continue;
      const p = perPerson[id];
      p.paidMinor += paidMinor;
      p.shareMinor += shareMinor;
      p.items.push({ kind: 'expense', id: e.id, paidMinor, shareMinor });
    }
  }
  for (const r of repayments) {
    if (repaymentIssue(r, people)) continue;
    perPerson[r.from].repaidOutMinor += r.minor;
    perPerson[r.from].items.push({ kind: 'repaidOut', id: r.id, minor: r.minor, with: r.to });
    perPerson[r.to].repaidInMinor += r.minor;
    perPerson[r.to].items.push({ kind: 'repaidIn', id: r.id, minor: r.minor, with: r.from });
  }
  for (const p of Object.values(perPerson)) p.balanceMinor = p.paidMinor - p.shareMinor + p.repaidOutMinor - p.repaidInMinor;
  return { perPerson };
}

// ---------------------------------------------------------------- 1.6.2: what deleting an expense does to the balances
/**
 * True when deleting this expense changes balances that recorded repayments were based on: the expense is counted
 * (paid, split, no issue) and a counted repayment involves someone on it. The repayments stay; the balances move.
 */
export function deleteMovesRepaid(e, people = [], repayments = []) {
  if (e?.status !== 'paid' || !isSplitExpense(e) || splitIssue(e, people)) return false;
  const on = new Set([e.paidBy, ...Object.keys(expenseShares(e) ?? {})]);
  return repayments.some((r) => !repaymentIssue(r, people) && (on.has(r.from) || on.has(r.to)));
}

// ---------------------------------------------------------------- 1.6.4: partial repayments
/**
 * The most `from` can repay `to` now: the smaller of what `from` owes and what `to` is owed, in agorot, never below
 * 0. So no repayment turns a debt around (owner, 2026-12-11). Run again when the repayment is confirmed.
 */
export function repayCap(expenses = [], people = [], repayments = [], from, to) {
  const bal = balances(expenses, people, repayments);
  return Math.max(0, Math.min(-(bal[from] ?? 0), bal[to] ?? 0));
}

/** The repayment amount typed in shekels -> { minor } or { error, max? }. Whole agorot, more than 0, at most the cap. */
export function parseRepay(text, capMinor) {
  const s = String(text ?? '').replace(/\s/g, '');
  if (s === '') return { error: 'repay.invalid' };
  if (/^-/.test(s) || /^0+([.,]0*)?$/.test(s)) return { error: 'repay.positive' };
  if (/^\d+[.,]\d{3,}$/.test(s) && !/^\d{1,3}(,\d{3})+$/.test(s)) return { error: 'repay.agorot' };
  let clean = s;
  if (/^\d{1,3}(,\d{3})+(\.\d{1,2})?$/.test(s)) clean = s.replace(/,/g, '');
  else if (/^\d+,\d{1,2}$/.test(s)) clean = s.replace(',', '.');
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(clean);
  if (!m) return { error: 'repay.invalid' };
  const minor = Number(m[1]) * 100 + Number((m[2] ?? '').padEnd(2, '0'));
  if (!Number.isSafeInteger(minor)) return { error: 'repay.invalid' };
  return minor > capMinor ? { error: 'repay.over', max: capMinor } : { minor };
}
