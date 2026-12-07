// 1.4.2: the first-run setup (onboarding). Pure functions on the app state, no DOM; tests/onboarding-142.test.js.
// Owner decisions 2026-12-07 (docs/GOALS_1.4.2.md):
// - Only a new install (and "delete all data") starts it. A saved state without the field is an existing user: done.
// - The answers live in settings.onboarding.draft until the explicit yes; only createTripOnce writes the trip, once.
// - Four fixed steps (destination, dates, route, budget), so "step X of 4" never misleads after a skip.
// - The route is the existing engine's (planRoute / fillRoute), unchanged.
import { validateDates, isIsoDate, daysBetween } from './trip.js';
import { planRoute } from './route-plan.js';
import { fillRoute } from './template.js';
import { parseWholeShekels, setTotal } from './money.js';

export const STEPS = ['destination', 'dates', 'route', 'budget'];
export const TOTAL_STEPS = STEPS.length;
const STATUSES = ['new', 'draft', 'edit', 'done'];
const DONE = Object.freeze({ status: 'done', step: 0, draft: { start: null, end: null }, tripCreatedAt: null, tourSeen: false });
/** An account e-mail link (sign-up confirmation, new-pass link) comes back with these in the address. */
const AUTH_RETURN = /access_token=|type=(recovery|signup|invite|magiclink)/;

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const tripOf = (state) => state.trips[state.activeTripId];

/** The onboarding record, read only. Missing = an existing user, who is done. */
export function onboardingOf(state) {
  const o = state?.settings?.onboarding;
  return isObj(o) ? o : structuredClone(DONE);
}

/** A new install or "delete all data": start the flow from the welcome screen. */
export function startOnboarding(state) {
  state.settings.onboarding = { status: 'new', step: 0, draft: { start: null, end: null }, tripCreatedAt: null, tourSeen: false };
}

/** Open the welcome screen on its own? Only a fresh start, with working storage, and not an account e-mail return.
 *  A draft (the user left in the middle) opens the normal home; Settings offers "המשך הכנת טיול" (owner 2026-12-07).
 *  src/js/theme-boot.js makes the same choice before the first paint, so home never flashes first. */
export function shouldShow(state, loadStatus, hash = '') {
  if (!['new', 'ok', 'migrated'].includes(loadStatus)) return false;
  if (AUTH_RETURN.test(String(hash))) return false;
  return onboardingOf(state).status === 'new';
}

function record(state) {
  if (!isObj(state.settings.onboarding)) startOnboarding(state);
  return state.settings.onboarding;
}

/** Move to a step (0 = welcome, 1-4). Never past 4; once the trip exists, only the budget step is left. */
export function goTo(state, step) {
  const o = record(state);
  const n = Math.max(0, Math.min(TOTAL_STEPS, Math.trunc(Number(step) || 0)));
  o.step = o.tripCreatedAt && o.status !== 'edit' ? TOTAL_STEPS : n;
  if (o.step >= 1 && o.status === 'new') o.status = 'draft';
}

/** The dates answer, with the app's date rules. Errors are message keys; nothing moves on an error. */
export function saveDates(state, { start, end } = {}) {
  const errors = validateDates({ start, end });
  if (errors.length) return errors;
  record(state).draft = { start, end };
  goTo(state, 3);
  return [];
}

/** "Not sure yet": no dates, on to the route step (which says so honestly). */
export function skipDates(state) {
  record(state).draft = { start: null, end: null };
  goTo(state, 3);
}

/** What the route step can show for the draft. Never builds or stores a route. */
export function routePreview(draft, pack) {
  if (!isIsoDate(draft?.start) || !isIsoDate(draft?.end)) return { status: 'noDates', nights: 0 };
  const nights = daysBetween(draft.start, draft.end);
  const route = planRoute(draft.start, draft.end, pack?.routeTemplate, 'he', () => 'preview');
  return { status: route.stops.length ? 'ready' : 'tooShort', nights };
}

/** The explicit yes ("create the trip" or "edit the route"): write the dates and the suggested route, once.
 *  A second call (another tap, a reload, back from the route screen) changes nothing. */
export function createTripOnce(state, pack, locale, makeId, nowIso) {
  const o = record(state);
  if (o.tripCreatedAt) return { created: false };
  const trip = tripOf(state);
  const { start, end } = o.draft ?? {};
  let added = 0;
  if (validateDates({ start, end }).length === 0) {
    trip.startDate = start;
    trip.endDate = end;
    added = fillRoute(trip, pack, locale, makeId).added;
  }
  o.tripCreatedAt = nowIso;
  o.status = 'draft';
  o.step = TOTAL_STEPS;
  return { created: true, added };
}

/** The budget answer: the same whole-shekel total as the budget sheet. Errors are message keys. */
export function saveBudget(state, text) {
  if (String(text ?? '').trim() === '') return ['amount.missing'];
  const minor = parseWholeShekels(text);
  if (!Number.isFinite(minor)) return ['amount.invalid'];
  const trip = tripOf(state);
  trip.budget = setTotal(trip.budget, minor);
  return [];
}

/** Leave in the middle ("שמירה ויציאה"): the step and the draft stay, the normal home opens. Leaving the trip editor
 *  just closes it: what was already saved stays. */
export function exitFlow(state) {
  const o = record(state);
  if (o.status === 'edit') o.status = 'done';
  else if (o.status === 'new') o.status = 'draft';
}

/** "קודם להכיר את האפליקציה": the tour first, then home. The trip setup waits in Settings, at step 1. */
export function startTourFirst(state) {
  const o = record(state);
  o.status = 'draft';
  o.step = 0;
}

/** The Settings card (first row): 'resume' for a draft, 'edit' once done (and for an existing user), none on the welcome. */
export function settingsAction(state) {
  const status = onboardingOf(state).status;
  if (status === 'new') return null;
  return status === 'draft' ? 'resume' : 'edit';
}

/** Where "המשך הכנת טיול" goes back to: the saved step, at least the first question. */
export function resumeStep(state) {
  const o = onboardingOf(state);
  return o.tripCreatedAt ? TOTAL_STEPS : Math.max(1, Math.min(TOTAL_STEPS, o.step));
}

/** "עריכת הטיול": the same four steps with the trip's own values. The trip exists, so nothing creates a second one. */
export function startEdit(state) {
  const o = record(state);
  const trip = tripOf(state);
  o.status = 'edit';
  o.step = 1;
  o.draft = { start: isIsoDate(trip.startDate) ? trip.startDate : null, end: isIsoDate(trip.endDate) ? trip.endDate : null };
  o.tripCreatedAt = o.tripCreatedAt ?? 'existing';
}

/** End of the flow (after the budget, saved or "later"). The tour follows on screen. */
export function finish(state) {
  record(state).status = 'done';
}

/** "Straight to the app": done, no questions, no tour, nothing written to the trip. */
export function skipAll(state) {
  record(state).status = 'done';
}

export function markTourSeen(state) {
  record(state).tourSeen = true;
}

/** The progress bar: step X of 4 (null on the welcome screen). */
export function progress(step) {
  const n = Math.trunc(Number(step));
  if (!(n >= 1 && n <= TOTAL_STEPS)) return null;
  return { current: n, total: TOTAL_STEPS, name: STEPS[n - 1] };
}

/** Problems with settings.onboarding, as short codes. A missing field is fine (existing user). */
export function validateOnboarding(o) {
  if (o === undefined) return [];
  if (!isObj(o)) return ['onboarding'];
  const errors = [];
  if (!STATUSES.includes(o.status)) errors.push('onboarding.status');
  if (!Number.isInteger(o.step) || o.step < 0 || o.step > TOTAL_STEPS) errors.push('onboarding.step');
  const d = o.draft;
  if (!isObj(d) || ![d.start, d.end].every((x) => x === null || isIsoDate(x))) errors.push('onboarding.draft');
  if (o.tripCreatedAt !== null && typeof o.tripCreatedAt !== 'string') errors.push('onboarding.tripCreatedAt');
  if (typeof o.tourSeen !== 'boolean') errors.push('onboarding.tourSeen');
  return errors;
}

