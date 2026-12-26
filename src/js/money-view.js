// Money screen (features 2-4, Stage 4): "money left", "left for today", paid / planned / committed / free,
// nine categories with overspend, quick expenses with filters and a plain SVG pie, planning rates.
// Logic lives in core/money.js; this file only draws and wires. All copy comes from the locale files.
import { interpolate } from './core/i18n.js';
import { todayIn, isIsoDate } from './core/trip.js';
import {
  EMERGENCY, BASE_CURRENCY, STATUSES, METHODS, parseMoney, effectiveRates, rateToBase, currenciesFor, validateRates,
  ratesConsistent, categoryIds, validateExpense, makeExpense, editExpense, profileToBudget, summarize, daysLeft,
  dailyAllowance, filterExpenses, pieSlices, convertAll, atmCost, affordability, toCsv, stampRates,
  dailyBase, moveBetween, renameCategory, categoryLabel, visibleCategories, CATEGORY_NAME_MAX,
  parseWholeShekels, setTotal, suggestSplit, applySuggestion, withProfile, fxApprox,
  ringShare, expenseDefaults, ltrAmount, allocatePeriod, allocationGap,
} from './core/money.js';
import { needsTemplateOffer, declineTemplate, applyTemplate, templatePreview, stopNameFor, TEMPLATE_ID } from './core/template.js';
import { tripCounts } from './core/route-plan.js';
import {
  validatePerson, balances, settle, validateSplit, SPLIT_MODES, activePeople, removePerson, unremovePerson, restorePerson,
  missingPeople, splitStatus, splitReport, deleteMovesRepaid, repayCap, parseRepay,
} from './core/split.js';
import { searchList, sumBase } from './core/search.js';
import { setupSearch } from './search-view.js';
import { sortStops, cleanStops, formatDate } from './core/itinerary.js';
import { makeId } from './core/ids.js';
import { tipButton } from './tip.js';
import { fitFigures } from './fit-figures.js';
import { settleText } from './core/settle-share.js';
import { copyText } from './places-view.js';

const $ = (sel, root = document) => root.querySelector(sel);
// 1.3.1 (QA 2026-11-28): the big budget figures that shrink only when a long amount does not fit (fit-figures.js).
const FIT_SLOTS = { 'total-amount': 'box', 'money-free': 'screen' };
// Measured only after the first render, in the next frame: a measurement during start-up would compute the home styles
// while the home is still hidden for boot (data-boot) and make it fade in late.
let moneyRendered = false;
const refit = () => { if (moneyRendered) requestAnimationFrame(() => fitFigures(FIT_SLOTS)); };
const ICONS = './assets/icons.svg#';
const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

/** Whole shekels when the amount is round, agorot otherwise. */
export function formatMinor(minor, currency, locale) {
  const value = minor / 100;
  const text = new Intl.NumberFormat(locale, {
    style: 'currency', currency, minimumFractionDigits: minor % 100 === 0 ? 0 : 2, maximumFractionDigits: 2,
  }).format(value);
  return minor < 0 ? `\u2066${text}\u2069` : text; // keep the minus sign before the number inside Hebrew text
}

/** 1.0.1: a total as typed in the field: whole shekels with thousands commas. */
export const wholeShekels = (minor) => (Number.isInteger(minor) && minor > 0 ? new Intl.NumberFormat('en-US').format(Math.floor(minor / 100)) : '');

/** 1.0.1: the total in dollars and baht (the pack's other currencies), small under the shekel field. */
export function fxText(ctx, minor, rates) {
  if (!(Number.isInteger(minor) && minor > 0)) return '';
  const fx = fxApprox(minor, rates);
  const f = (code) => (fx[code] === undefined ? '' : new Intl.NumberFormat(ctx.fmtLocale, { style: 'currency', currency: code, currencyDisplay: 'narrowSymbol', maximumFractionDigits: 0 }).format(fx[code]));
  const codes = Object.keys(fx);
  if (!codes.length) return '';
  const usd = codes.includes('USD') ? f('USD') : '';
  const other = codes.filter((c) => c !== 'USD').map(f);
  return interpolate(ctx.t('total.fx'), { usd, thb: other.join(', ') });
}

const tripDates = (trip) => (isIsoDate(trip.startDate) && isIsoDate(trip.endDate) ? { start: trip.startDate, end: trip.endDate } : null);

/** Everything the screens need about money, computed once per render. */
export function moneyState(ctx) {
  const trip = ctx.trip();
  const pack = ctx.pack;
  const rates = effectiveRates(trip.rates, pack?.planningRates ?? {});
  const expenses = Array.isArray(trip.expenses) ? trip.expenses.filter((e) => e && Number.isInteger(e.baseMinor)) : [];
  const summary = summarize(trip.budget, expenses, rates);
  const days = daysLeft(tripDates(trip), todayIn(ctx.country.timeZone));
  return { trip, pack, rates, expenses, summary, days, daily: dailyAllowance(summary.freeMinor, days) };
}

export function catName(ctx, id) {
  if (id === EMERGENCY) return ctx.t('money.cat.emergency');
  if (id === 'general') return ctx.t('money.cat.general');
  const c = ctx.pack?.budgetCategories.find((x) => x.id === id);
  return categoryLabel(ctx.trip?.()?.budget, id, c ? (c.name[ctx.locale] ?? c.name.en) : id); // 9.0b: the trip's own name first
}
const catIndex = (ctx, id) => Math.max(0, categoryIds(ctx.pack).indexOf(id)) + 1;

function dailyText(ctx, m) {
  const { t, fmtLocale } = ctx;
  if (!m.summary.hasBudget) return t('money.today.noBudget');
  if (m.daily.kind === 'ok') return interpolate(t('money.today.ok'), { amount: formatMinor(m.daily.minor, BASE_CURRENCY, fmtLocale) });
  if (m.daily.kind === 'over') return interpolate(t('money.today.over'), { amount: formatMinor(-m.daily.minor, BASE_CURRENCY, fmtLocale) });
  return t(m.daily.kind === 'after' ? 'money.today.after' : 'money.today.noDates');
}

let setBudgetBtn = null; // 1.3.6: home "no budget yet" button (index.html), kept while it is out of the page

const filters = { date: '', category: '', destinationId: '' };
let query = ''; // 0.5.1 text search (screen only, not saved)

// 1.3.0: true while the total card is open for editing (view state only, never stored).
let totalEditing = false;

export function renderMoney(ctx) {
  const panel = $('#panel-money');
  if (!panel || !ctx.pack) return;
  const { t, fmtLocale } = ctx;
  const m = moneyState(ctx);
  const s = m.summary;
  const fm = (minor) => formatMinor(minor, BASE_CURRENCY, fmtLocale);
  const fmLtr = (minor) => ltrAmount(fm(minor)); // 1.4.1: the left-to-right figures on this screen

  // Home: "left for today" under the clock
  const home = $('[data-slot="today-money"]');
  if (home) {
    // 1.3.6: on home, "no budget yet" comes with one button to the budget sheet (it used to say "set it on home").
    // The button lives in index.html (so the app's data-open listener is bound to it) and moves into this row.
    setBudgetBtn ??= $('[data-slot="today-set-budget"]');
    // 1.4.4: only the text node changes. Wiping the row (textContent) took the button out of the page on every redraw
    // (each save and every 60 s), and a button that leaves the page loses keyboard focus.
    const text = s.hasBudget ? dailyText(ctx, m) : t('money.today.noBudgetHome');
    let label = [...home.childNodes].find((n) => n.nodeType === Node.TEXT_NODE);
    if (!label) label = home.insertBefore(document.createTextNode(''), home.firstChild);
    if (label.data !== text) label.data = text;
    for (const n of [...home.childNodes]) if (n !== label && n !== setBudgetBtn) n.remove();
    home.hidden = false;
    if (setBudgetBtn) {
      setBudgetBtn.hidden = s.hasBudget;
      if (!s.hasBudget && setBudgetBtn.parentNode !== home) home.append(setBudgetBtn);
      // With a budget the hidden button goes back next to the row (as in index.html), so the row holds its text only.
      if (s.hasBudget && setBudgetBtn.parentNode === home) home.after(setBudgetBtn);
    }
    home.dataset.kind = s.hasBudget ? m.daily.kind : 'none';
    home.closest('.today')?.classList.toggle('is-over', s.hasBudget && m.daily.kind === 'over'); // soft dark red, not a shout
  }

  // Hero
  $('[data-slot="money-free"]').textContent = s.hasBudget ? fmLtr(s.freeMinor) : '—';
  $('[data-slot="money-free"]').classList.toggle('is-over', s.freeMinor < 0);
  // PR #56: the ring's arc, paid / running budget; its caption says the same in words.
  const share = s.hasBudget ? ringShare(s.paidMinor, s.totalMinor) : null;
  const arc = $('[data-slot="money-ring-arc"]');
  const circ = 2 * Math.PI * Number(arc.getAttribute('r'));
  arc.setAttribute('stroke-dasharray', `${((share ?? 0) * circ).toFixed(2)} ${circ.toFixed(2)}`);
  arc.toggleAttribute('data-empty', !share || Math.round(share * 100) === 0); // under 0.5%: no lone dot
  $('[data-slot="money-ring"]').classList.toggle('is-over', s.hasBudget && s.freeMinor < 0);
  const ringSub = $('[data-slot="money-ring-sub"]');
  ringSub.hidden = share === null;
  ringSub.textContent = share === null ? '' : interpolate(t('money.ring.paid'), { pct: Math.round(share * 100) });
  const before = $('[data-slot="money-free-before"]');
  before.textContent = s.hasBudget ? interpolate(t('money.freeBefore'), { amount: fm(s.freeBeforePlanMinor) }) : '';
  if (s.hasBudget) before.append(tipButton(t, 'freeBefore'));
  before.hidden = !s.hasBudget || s.freeBeforePlanMinor === s.freeMinor;
  const today = $('[data-slot="money-today"]');
  today.textContent = s.unconvertible ? interpolate(t('money.unconvertible'), { cur: s.unconvertible }) : dailyText(ctx, m);
  if (!s.unconvertible && s.hasBudget && (m.daily.kind === 'ok' || m.daily.kind === 'over')) today.append(tipButton(t, 'today'));
  today.dataset.kind = s.hasBudget ? m.daily.kind : 'none';
  for (const k of ['paid', 'planned', 'committed']) $(`[data-slot="money-${k}"]`).textContent = fmLtr(s[`${k}Minor`]);
  $('[data-slot="money-free-small"]').textContent = fmLtr(s.freeMinor);
  // Stage 13: the money planned for the flight, kept out of "free" until flight expenses cover it (docs/BUDGET_AND_START.md).
  $('[data-slot="money-reserved-row"]').hidden = !(s.hasBudget && s.flightReserveMinor > 0);
  $('[data-slot="money-reserved"]').textContent = fmLtr(s.flightReserveMinor);
  $('[data-slot="money-total"]').textContent = fmLtr(s.totalMinor);
  // 1.0.1: the total field (not while it is being typed in), its dollars and baht, and the emergency fund inside the total.
  const totalInput = $('[data-form="total"] [name="total"]');
  if (totalInput && document.activeElement !== totalInput) totalInput.value = s.hasBudget ? wholeShekels(s.totalMinor) : '';
  $('[data-slot="total-fx"]').textContent = s.hasBudget ? fxText(ctx, s.totalMinor, m.rates) : '';
  // 1.3.0: a saved total is shown as a card; the round pencil opens the same form (no budget yet: the form at once).
  const editing = totalEditing || !s.hasBudget;
  $('[data-slot="total-show"]').hidden = editing;
  $('[data-form="total"]').hidden = !editing;
  $('[data-slot="total-amount"]').textContent = s.hasBudget ? fmLtr(s.totalMinor) : '';
  $('[data-slot="total-show-fx"]').textContent = s.hasBudget ? fxText(ctx, s.totalMinor, m.rates) : '';
  if (!moneyRendered) {
    moneyRendered = true;
    // The figures use the headline font; it can arrive after the first render and make them wider. Asked only now:
    // document.fonts.ready during start-up computes the styles while the home is still hidden for boot.
    document.fonts?.addEventListener?.('loadingdone', refit);
    document.fonts?.ready.then(refit);
  }
  refit();
  $('[data-slot="money-emheld-row"]').hidden = !(s.anchored && s.emergencyHeldMinor > 0);
  $('[data-slot="money-emheld"]').textContent = fmLtr(s.emergencyHeldMinor);
  $('[data-slot="money-estimate"]').hidden = !m.trip.budget?.estimate;
  // 9.0b: daily base (budget without the flight / trip dates), the counts, and the emergency fund kept apart.
  const dates = tripDates(m.trip);
  const baseMinor = dailyBase(m.trip.budget, dates);
  const flightMinor = m.trip.budget?.categoriesMinor?.flight ?? 0;
  const counts = dates ? tripCounts(dates.start, dates.end, cleanStops(m.trip.destinations)) : null;
  const baseEl = $('[data-slot="money-base"]');
  baseEl.hidden = baseMinor === null;
  const baseBudget = s.totalMinor - flightMinor - (s.anchored ? s.emergency.planMinor : 0); // 1.0.1: the fund is inside an anchored total
  if (baseMinor !== null) { baseEl.textContent = interpolate(t('money.base'), { amount: fm(baseMinor), budget: fm(baseBudget), days: counts.dates }); baseEl.append(tipButton(t, 'base')); }
  const countsEl = $('[data-slot="money-counts"]');
  countsEl.hidden = !counts;
  if (counts) countsEl.textContent = interpolate(t('money.counts'), { dates: counts.dates, nights: counts.nights, lodging: counts.lodgingNights });
  const emEl = $('[data-slot="money-emergency-note"]');
  emEl.hidden = !(s.emergency.planMinor > 0);
  if (s.emergency.planMinor > 0) {
    emEl.textContent = s.anchored
      ? interpolate(t('money.emergencyInside'), { em: fm(s.emergency.planMinor), base: fm(s.totalMinor) })
      : interpolate(t('money.emergencyApart'), { em: fm(s.emergency.planMinor), base: fm(s.totalMinor), both: fm(s.totalMinor + s.emergency.planMinor) });
    emEl.append(tipButton(t, 'emergency'));
  }
  $('[data-slot="template-card"]').hidden = !needsTemplateOffer(m.trip);
  const bar = $('[data-slot="money-bar"]');
  const parts = [['paid', s.paidMinor], ['planned', s.plannedMinor], ['committed', s.committedMinor], ['reserved', s.flightReserveMinor], ['emheld', s.emergencyHeldMinor], ['free', Math.max(0, s.freeMinor)]];
  const whole = parts.reduce((a, [, v]) => a + v, 0);
  bar.replaceChildren(...parts.filter(([, v]) => v > 0).map(([k, v]) => {
    const seg = el('span', `seg seg-${k}`);
    seg.style.flexGrow = String(v / whole);
    return seg;
  }));
  bar.hidden = whole === 0;
  // 1.4.1: a fresh budget screen (no budget and no amount at all) shows no list of zeros under the ring.
  $('#panel-money .money-split').hidden = !s.hasBudget && whole === 0;

  // 1.0.1 "details": what is left to split of the total, and the suggested split (shown only; saved on "approve").
  const unalloc = $('[data-slot="money-unallocated"]');
  const unallocText = s.anchored && s.hasBudget
    ? interpolate(t(s.unallocatedMinor < 0 ? 'money.unallocated.over' : 'money.unallocated.left'), { amount: fm(Math.abs(s.unallocatedMinor)) }) : '';
  unalloc.hidden = !unallocText;
  unalloc.textContent = unallocText;
  unalloc.classList.toggle('is-over', s.anchored && s.unallocatedMinor < 0);
  $('[data-slot="money-details-sub"]').textContent = unallocText;
  const suggestBox = $('[data-slot="money-suggest"]');
  suggestBox.hidden = !(s.anchored && s.totalMinor > 0);
  if (!suggestBox.hidden) {
    const sug = suggestSplit(s.totalMinor, m.pack);
    const shown = visibleCategories(m.trip.budget, m.expenses, Object.keys(sug)).filter((id) => sug[id] > 0);
    $('[data-slot="suggest-list"]').replaceChildren(...shown.map((id) => {
      const li = el('li');
      const amount = el('b', 'ltr', ltrAmount(fm(sug[id])));
      amount.dataset.suggest = id;
      li.append(el('span', '', catName(ctx, id)), amount);
      return li;
    }));
    $('[data-slot="suggest-warn"]').hidden = !(s.allocatedMinor - s.emergency.planMinor > 0);
  }

  // Categories
  $('[data-slot="money-empty"]').hidden = s.hasCategories;
  $('[data-slot="money-cats"]').hidden = !s.hasCategories;
  const list = $('[data-slot="cat-list"]');
  const ids = visibleCategories(m.trip.budget, m.expenses, categoryIds(m.pack).filter((id) => id !== EMERGENCY));
  const lines = new Map(s.categories.map((c) => [c.id, c]));
  const catLine = (c, name) => {
    const li = el('li', `cat c-${catIndex(ctx, c.id)}${c.over ? ' is-over' : ''}`);
    Object.assign(li.dataset, { cat: c.id, planMinor: String(c.planMinor), usedMinor: String(c.usedMinor) }); // 7.0c: the summary is checked against these
    const head = el('div', 'cat-head');
    head.append(el('span', 'cat-dot'), el('span', 'cat-name', name));
    if (c.over) head.append(el('span', 'badge badge-over', t('money.cat.overBadge')));
    head.append(el('span', 'cat-nums', interpolate(t('money.cat.line'), { used: fm(c.usedMinor), plan: fm(c.planMinor) })));
    const meter = el('span', 'cat-meter');
    const fill = el('span', 'cat-fill');
    fill.style.width = `${c.planMinor ? Math.min(100, (c.usedMinor / c.planMinor) * 100) : (c.usedMinor ? 100 : 0)}%`;
    meter.append(fill);
    const left = el('p', 'cat-left', c.over ? interpolate(t('money.cat.over'), { amount: fm(-c.leftMinor) }) : interpolate(t('money.cat.left'), { amount: fm(c.leftMinor) }));
    li.append(head, meter, left);
    if (c.id !== EMERGENCY) { // 9.0b: rename / move money (own data-* name, rule 14)
      const edit = el('button', 'link-btn cat-edit-btn', t('cat.edit'));
      edit.type = 'button';
      edit.dataset.action = 'cat-edit';
      edit.dataset.catId = c.id;
      edit.setAttribute('aria-label', interpolate(t('cat.editLabel'), { name }));
      li.append(edit);
    }
    return li;
  };
  list.replaceChildren(...ids.map((id) => catLine(lines.get(id) ?? { id, planMinor: 0, usedMinor: 0, leftMinor: 0, over: false }, catName(ctx, id))));
  const em = $('[data-slot="cat-emergency"]');
  const emLine = catLine({ id: EMERGENCY, ...s.emergency }, catName(ctx, EMERGENCY));
  emLine.append(el('p', 'cat-note', t(s.anchored ? 'money.cat.emergencyInside' : 'money.cat.emergencyNote'))); // 1.0.1: inside a typed total
  em.replaceChildren(emLine);

  // Filters (options reflect the data; a stale choice falls back to "all")
  const stops = sortStops(cleanStops(m.trip.destinations));
  const stopName = new Map(stops.map((x) => [x.id, x.name]));
  const days = [...new Set(m.expenses.map((e) => e.date))].sort();
  const fill = (options, key) => {
    const node = $(`[data-filter="${key}"]`);
    if (!options.some(([v]) => v === filters[key])) filters[key] = '';
    const keep = document.activeElement === node;
    node.replaceChildren(...[['', t('money.filter.all')], ...options].map(([v, label]) => Object.assign(document.createElement('option'), { value: v, textContent: label })));
    node.value = filters[key];
    if (keep) node.focus();
  };
  fill(days.map((d) => [d, formatDate(d, fmtLocale)]), 'date');
  fill(categoryIds(m.pack).map((id) => [id, catName(ctx, id)]), 'category');
  fill(stops.map((x) => [x.id, x.name]), 'destinationId');

  // Search: description, category, stop, payment method, note. Only the list narrows; the totals above never change.
  const searchFields = (e) => [e.description, catName(ctx, e.category), stopNameFor(m.trip, e.destinationId)?.name, t(`exp.method.${e.method}`), e.note];
  const shown = searchList(filterExpenses(m.expenses, filters), query, searchFields)
    .sort((a, b) => ((a.status === 'planned' ? 0 : 1) - (b.status === 'planned' ? 0 : 1)) || (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
  const any = Object.values(filters).some(Boolean) || query.trim() !== '';
  // 1.7.0: no expenses at all -> the empty card (what this list gives you); the small line is only for "no results".
  $('[data-slot="exp-empty-card"]').hidden = m.expenses.length > 0;
  $('[data-slot="exp-empty"]').textContent = shown.length || !m.expenses.length ? '' : t('money.exp.emptyFiltered');
  const fsum = $('[data-slot="money-filtered"]');
  fsum.hidden = !any || shown.length === 0;
  fsum.textContent = shown.length === 1 ? interpolate(t('money.filtered.one'), { sum: fm(sumBase(shown)) })
    : interpolate(t('money.filtered.other'), { n: shown.length, sum: fm(sumBase(shown)) });

  // Pie (plain SVG). The same numbers are in the screen-reader text and the legend.
  const slices = pieSlices(shown);
  $('[data-slot="pie-card"]').hidden = slices.length === 0;
  const pie = $('[data-slot="pie"]');
  const pct = (f) => Math.round(f * 1000) / 10;
  pie.replaceChildren(...slices.map((p) => {
    let node;
    if (p.fraction >= 0.9999) {
      node = document.createElementNS(pie.namespaceURI, 'circle');
      node.setAttribute('r', '1');
    } else {
      node = document.createElementNS(pie.namespaceURI, 'path');
      const pt = (a) => `${(Math.sin(a)).toFixed(5)} ${(-Math.cos(a)).toFixed(5)}`;
      node.setAttribute('d', `M0 0L${pt(p.start)}A1 1 0 ${p.end - p.start > Math.PI ? 1 : 0} 1 ${pt(p.end)}Z`);
    }
    node.setAttribute('class', `slice c-${catIndex(ctx, p.id)}`);
    node.dataset.category = p.id;
    node.dataset.minor = String(p.minor);
    return node;
  }));
  const items = slices.map((p) => interpolate(t('pie.item'), { name: catName(ctx, p.id), amount: fm(p.minor), pct: pct(p.fraction) }));
  $('[data-slot="pie-desc"]').textContent = interpolate(t('pie.desc'), { list: items.join(', ') });
  $('[data-slot="pie-legend"]').replaceChildren(...slices.map((p, i) => {
    const li = el('li', `c-${catIndex(ctx, p.id)}`);
    li.append(el('span', 'cat-dot'), el('span', '', items[i]));
    return li;
  }));

  // 1.6.0: what the split cannot count, and why (shown in the split card; a tag on the expense points there)
  const split = splitStatus(m.expenses, peopleOf(m.trip), rawRepayments(m.trip));
  const issueIds = new Set(split.issues.filter((i) => i.kind === 'expense').map((i) => i.id));

  // Expense list
  const box = $('[data-slot="exp-list"]');
  const focused = box.contains(document.activeElement) ? [document.activeElement.dataset.action, document.activeElement.dataset.id] : null;
  box.replaceChildren(...shown.map((e) => {
    const name = e.description || catName(ctx, e.category);
    const li = el('li', `exp surface c-${catIndex(ctx, e.category)}`);
    li.dataset.id = e.id;
    const top = el('div', 'exp-top');
    const amount = el('span', 'exp-amount ltr', ltrAmount(formatMinor(e.amountMinor, e.currency, fmtLocale)));
    top.append(el('span', 'cat-dot'), el('span', 'exp-name', name), amount);
    const meta = el('p', 'exp-meta');
    meta.append(
      el('span', '', formatDate(e.date, fmtLocale)),
      ...(e.description ? [el('span', '', catName(ctx, e.category))] : []),
      el('span', `badge exp-status exp-${e.status}`, t(`exp.status.${e.status}`)),
    );
    if (issueIds.has(e.id)) {
      const tag = el('button', 'badge exp-issue', t('split.issue.tag'));
      tag.type = 'button';
      tag.dataset.action = 'split-issues-open';
      tag.dataset.id = e.id;
      meta.append(tag);
    }
    if (e.destinationId) { // 9.0b: a stop that moved to the archive still shows its name
      const where = stopNameFor(m.trip, e.destinationId);
      if (where) meta.append(el('span', where.archived ? 'muted' : '', where.archived ? interpolate(t('exp.stopArchived'), { name: where.name }) : where.name));
    }
    if (e.currency !== BASE_CURRENCY) meta.append(el('span', 'ltr', ltrAmount(fm(e.baseMinor))));
    li.append(top, meta);
    if (e.note) li.append(el('p', 'exp-note', e.note));
    const actions = el('div', 'stop-actions');
    for (const [icon, label, action] of [['i-edit', 'exp.editLabel', 'expense-edit'], ['i-trash', 'exp.deleteLabel', 'expense-delete']]) {
      const b = el('button', 'icon-btn stop-btn');
      b.type = 'button';
      b.dataset.action = action;
      b.dataset.id = e.id;
      b.setAttribute('aria-label', interpolate(t(label), { name }));
      b.innerHTML = `<svg class="icon" aria-hidden="true"><use href="${ICONS}${icon}"/></svg>`;
      actions.append(b);
    }
    li.append(actions);
    return li;
  }));
  if (focused) box.querySelector(`[data-action="${focused[0]}"][data-id="${CSS.escape(String(focused[1]))}"]`)?.focus();

  const cashInput = $('[data-slot="cash-input"]');
  if (document.activeElement !== cashInput) cashInput.value = Number.isInteger(m.trip.cashBahtMinor) ? String(m.trip.cashBahtMinor / 100) : '';
  const cashRate = rateToBase(ctx.country.currency, m.rates);
  $('[data-slot="cash-out"]').textContent = Number.isInteger(m.trip.cashBahtMinor) && Number.isFinite(cashRate)
    ? formatMinor(Math.round(m.trip.cashBahtMinor * cashRate), BASE_CURRENCY, fmtLocale) : '';
  // Sub-budgets
  $('[data-slot="sub-list"]').replaceChildren(...(m.trip.subBudgets ?? []).map((b) => {
    const li = el('li', '');
    li.append(el('span', '', `${b.name} · ${formatMinor(b.amountMinor, BASE_CURRENCY, fmtLocale)} · ${t(b.kind === 'extra' ? 'money.sub.extra' : 'money.sub.inside')}${b.from ? ` · ${b.from}` : ''}${b.to ? `–${b.to}` : ''}`));
    const del = el('button', 'btn btn-ghost btn-small', t('form.delete'));
    del.type = 'button'; del.dataset.action = 'sub-delete'; del.dataset.id = b.id;
    li.append(del);
    return li;
  }));
  // Rates
  $('[data-slot="rates-badge"]').textContent = t(m.rates.planning ? 'money.rates.planning' : 'money.rates.custom');
  $('[data-slot="rates-list"]').replaceChildren(...Object.keys(m.pack.planningRates).map((k) => {
    const [from, to] = k.split('_');
    return el('li', 'ltr', interpolate(t('money.rates.line'), { from, to, rate: m.rates[k] }));
  }));
  $('[data-slot="rates-warn"]').textContent = t('money.rates.warn');
  $('[data-slot="rates-warn"]').hidden = ratesConsistent(m.rates);
  const upd = $('[data-slot="rates-updated"]');
  upd.hidden = !m.rates.updatedAt;
  upd.textContent = m.rates.updatedAt ? interpolate(t('money.rates.updated'), { date: formatDate(m.rates.updatedAt, fmtLocale, { day: 'numeric', month: 'long', year: 'numeric' }) }) : '';

  // Split: people and who pays whom (paid expenses only). 1.6.0: a removed participant stays, marked, with their history.
  const people = peopleOf(m.trip);
  const peopleBox = $('[data-slot="people"]');
  const focusedPerson = peopleBox.contains(document.activeElement) ? document.activeElement.dataset.id : null;
  peopleBox.replaceChildren(...people.map((p) => {
    const li = el('li', p.removed ? 'person is-removed' : 'person');
    const name = el('span', 'person-name', p.name);
    if (p.removed) name.append(' ', el('span', 'badge person-removed', t('split.removedTag')));
    const b = el('button', p.removed ? 'btn btn-ghost btn-small' : 'icon-btn stop-btn');
    b.type = 'button';
    b.dataset.action = p.removed ? 'person-unremove' : 'person-delete';
    b.dataset.id = p.id;
    if (p.removed) {
      b.textContent = t('split.unremove');
      b.setAttribute('aria-label', interpolate(t('split.unremoveLabel'), { name: p.name }));
    } else {
      b.setAttribute('aria-label', interpolate(t('split.removeLabel'), { name: p.name }));
      b.innerHTML = `<svg class="icon" aria-hidden="true"><use href="${ICONS}i-trash"/></svg>`;
    }
    li.append(name, b);
    return li;
  }));
  if (focusedPerson) peopleBox.querySelector(`[data-id="${CSS.escape(String(focusedPerson))}"]`)?.focus();
  const settleBox = $('[data-slot="settle"]');
  const active = activePeople(people);
  $('[data-slot="split-sub"]').textContent = !active.length ? '' : active.length === 1 ? t('split.sub.one') : interpolate(t('split.sub'), { n: active.length });
  const nameOf = personName(t, people);
  const repayments = repaymentsOf(m.trip);
  const repaidBox = $('[data-slot="repaid"]');
  const shareBox = $('[data-slot="settle-share"]');
  shareBox.hidden = true;
  if (people.length < 2) settleBox.replaceChildren(el('p', 'muted', t('split.need')));
  else {
    const moves = settle(balances(m.expenses, people, rawRepayments(m.trip)));
    shareBox.hidden = moves.length === 0; // 1.7.5: share only when someone owes someone
    const ul = el('ul', 'settle-list');
    for (const x of moves) {
      const li = el('li', 'settle-item');
      const b = el('button', 'btn btn-ghost btn-small', t('split.markPaid'));
      b.type = 'button';
      Object.assign(b.dataset, { action: 'repay', from: x.from, to: x.to, minor: String(x.minor) });
      b.setAttribute('aria-label', interpolate(t('split.markPaidLabel'), { from: nameOf(x.from), to: nameOf(x.to) }));
      li.append(el('span', '', interpolate(t('split.transfer'), { from: nameOf(x.from), to: nameOf(x.to), amount: fm(x.minor) })), b);
      ul.append(li);
    }
    // 1.6.1: each participant's account, before the moves. Open "how it is worked out" folds stay open on a redraw.
    const openIds = new Set([...settleBox.querySelectorAll('.acct-how[open]')].map((d) => d.dataset.id));
    const report = renderReport(ctx, m, people, nameOf, fm, openIds);
    settleBox.replaceChildren(...report, el('h3', 'tool-title', t('split.settleTitle')), moves.length ? ul : el('p', 'muted', t('split.none')));
  }
  renderSplitIssues(ctx, m, split, people, nameOf);
  renderExcluded(ctx, m, split);
  const counted = new Set(split.countedRepayments);
  const shownRepaid = repayments.filter((r) => counted.has(r.id));
  repaidBox.replaceChildren(...(shownRepaid.length ? [el('h3', 'tool-title', t('split.repaid.title')), (() => {
    const ul = el('ul', 'settle-list');
    for (const r of shownRepaid) {
      const li = el('li', 'settle-item');
      const b = el('button', 'icon-btn stop-btn');
      b.type = 'button';
      Object.assign(b.dataset, { action: 'unrepay', id: r.id });
      b.setAttribute('aria-label', interpolate(t('split.repaid.remove'), { from: nameOf(r.from), to: nameOf(r.to) }));
      b.innerHTML = `<svg class="icon" aria-hidden="true"><use href="${ICONS}i-trash"/></svg>`;
      li.append(el('span', '', interpolate(t('split.repaid.item'), { from: nameOf(r.from), to: nameOf(r.to), amount: fm(r.minor) })), b);
      ul.append(li);
    }
    return ul;
  })()] : []));
  $('[data-slot="csv-btn"]').hidden = m.expenses.length === 0;
  renderTools(ctx, m);
}

/** 1.7.5: "who pays whom" as text, worked out again on the tap (a sync may have changed it), through the share sheet
 * (WhatsApp is one of its targets) or the clipboard. The app itself sends nothing. */
async function shareSettle(ctx) {
  const { t, fmtLocale } = ctx;
  const status = $('[data-slot="settle-share-status"]');
  const m = moneyState(ctx); // the same expenses the screen counts
  const trip = m.trip;
  const people = peopleOf(trip);
  const nameOf = personName(t, people);
  const moves = settle(balances(m.expenses, people, rawRepayments(trip)));
  const text = settleText(moves, {
    trip: trip.name || '', nameOf, fmt: (x) => formatMinor(x, BASE_CURRENCY, fmtLocale),
    strings: { title: t('split.share.title'), line: t('split.transfer'), none: t('split.none') },
  });
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share({ title: interpolate(t('split.share.title'), { trip: trip.name || '' }).trim(), text });
      status.textContent = t('split.share.sent');
      return;
    } catch (error) {
      if (error?.name === 'AbortError') { status.textContent = t('split.share.cancelled'); return; }
    }
  }
  const ok = await copyText(text); // no share sheet here (most computers): copy instead, and say so
  status.textContent = t(ok ? 'split.share.noSheetCopied' : 'split.share.failed');
}

const repaymentsOf = (trip) => (Array.isArray(trip.repayments) ? trip.repayments.filter((r) => r && typeof r.id === 'string' && Number.isInteger(r.minor)) : []);
/** 1.6.0: every repayment as stored, so one that cannot be counted is listed with its reason and never dropped. */
const rawRepayments = (trip) => (Array.isArray(trip.repayments) ? trip.repayments.filter((r) => r && typeof r === 'object') : []);

/** 1.6.0: a participant's name as shown in the split: marked when removed, a plain label when deleted by older data. */
const personName = (t, people) => {
  const byId = new Map(people.map((p) => [p.id, p]));
  return (id) => {
    const p = byId.get(id);
    if (!p) return t('split.missingName');
    return p.removed ? interpolate(t('split.removedName'), { name: p.name }) : p.name;
  };
};

/** 1.6.1: "balances by participant": paid, their share, repayments, the balance in words, and "how it is worked out". */
function renderReport(ctx, m, people, nameOf, fm, openIds) {
  const { t } = ctx;
  const { perPerson } = splitReport(m.expenses, people, rawRepayments(m.trip));
  const expenses = new Map(m.expenses.map((e) => [e.id, e]));
  const money = (x) => ltrAmount(fm(x));
  const words = (bal) => (bal > 0 ? interpolate(t('split.bal.owed'), { amount: money(bal) }) : bal < 0 ? interpolate(t('split.bal.owes'), { amount: money(-bal) }) : t('split.bal.even'));
  const ul = el('ul', 'acct-list');
  for (const person of people) {
    const a = perPerson[person.id];
    if (!a) continue;
    const li = el('li', 'acct');
    li.dataset.id = person.id;
    const head = el('div', 'acct-head');
    const badge = el('span', `badge acct-bal ${a.balanceMinor > 0 ? 'is-owed' : a.balanceMinor < 0 ? 'is-owes' : 'is-even'}`, words(a.balanceMinor));
    head.append(el('span', 'acct-name', nameOf(person.id)), badge);
    const parts = [interpolate(t('split.acct.paid'), { amount: money(a.paidMinor) }), interpolate(t('split.acct.share'), { amount: money(a.shareMinor) })];
    if (a.repaidInMinor) parts.push(interpolate(t('split.acct.got'), { amount: money(a.repaidInMinor) }));
    if (a.repaidOutMinor) parts.push(interpolate(t('split.acct.gave'), { amount: money(a.repaidOutMinor) }));
    li.append(head, el('p', 'muted acct-line', parts.join(', ')));
    if (a.items.length) {
      const how = document.createElement('details');
      how.className = 'acct-how';
      how.dataset.id = person.id;
      how.open = openIds.has(person.id);
      const sum = el('summary', '', t('split.acct.how'));
      sum.setAttribute('aria-label', interpolate(t('split.acct.howLabel'), { name: nameOf(person.id) }));
      const table = el('table', 'acct-table');
      const cap = el('caption', 'sr-only', interpolate(t('split.acct.caption'), { name: nameOf(person.id) }));
      const thead = el('thead');
      const hr = el('tr');
      for (const k of ['split.acct.col.item', 'split.acct.col.paid', 'split.acct.col.share']) { const th = el('th', '', t(k)); th.scope = 'col'; hr.append(th); }
      thead.append(hr);
      const tbody = el('tbody');
      for (const x of a.items) {
        const tr = el('tr');
        if (x.kind === 'expense') {
          const e = expenses.get(x.id);
          tr.append(el('th', '', e?.description || catName(ctx, e?.category)), el('td', '', x.paidMinor ? money(x.paidMinor) : '–'), el('td', '', money(x.shareMinor)));
        } else {
          const into = x.kind === 'repaidIn';
          const td = el('td', '', interpolate(t(into ? 'split.acct.got' : 'split.acct.gave'), { amount: money(x.minor) }));
          td.colSpan = 2;
          tr.append(el('th', '', interpolate(t(into ? 'split.acct.repaidIn' : 'split.acct.repaidOut'), { name: nameOf(x.with) })), td);
        }
        tr.firstChild.scope = 'row';
        tbody.append(tr);
      }
      const total = el('tr', 'acct-total');
      const th = el('th', '', t('split.acct.total'));
      th.scope = 'row';
      // paid - share (+ repayments paid) (- repayments got) = the balance in words, in reading order
      let calc = `${money(a.paidMinor)} − ${money(a.shareMinor)}`;
      if (a.repaidOutMinor) calc += ` + ${money(a.repaidOutMinor)}`;
      if (a.repaidInMinor) calc += ` − ${money(a.repaidInMinor)}`;
      const td = el('td', '', interpolate(t('split.acct.sum'), { calc, result: words(a.balanceMinor) }));
      td.colSpan = 2;
      total.append(th, td);
      tbody.append(total);
      table.append(cap, thead, tbody);
      how.append(sum, table);
      li.append(how);
    }
    ul.append(li);
  }
  return [el('h3', 'tool-title', t('split.acct.title')), ul];
}

/** 1.6.2: split expenses that are not in the balances by design: planned ones, and committed ones until paid. */
function renderExcluded(ctx, m, split) {
  const { t, fmtLocale } = ctx;
  const box = $('[data-slot="split-excluded"]');
  const items = [...split.planned.map((id) => ['planned', id]), ...split.committed.map((id) => ['committed', id])];
  if (!items.length) { box.replaceChildren(); box.hidden = true; return; }
  box.hidden = false;
  const byId = new Map(m.expenses.map((e) => [e.id, e]));
  const ul = el('ul', 'settle-list split-excluded-list');
  for (const [kind, id] of items) {
    const e = byId.get(id);
    if (!e) continue;
    const name = e.description || catName(ctx, e.category);
    const li = el('li', 'settle-item split-excluded-item');
    li.dataset.kind = kind;
    const amount = Number.isInteger(e.amountMinor) ? ltrAmount(formatMinor(e.amountMinor, e.currency, fmtLocale)) : '';
    li.append(el('span', '', interpolate(t(`split.excluded.${kind}`), { name, amount })));
    const b = el('button', 'btn btn-ghost btn-small', t('split.issue.edit'));
    b.type = 'button';
    Object.assign(b.dataset, { action: 'expense-edit', id });
    b.setAttribute('aria-label', interpolate(t('split.issue.editLabel'), { name }));
    li.append(b);
    ul.append(li);
  }
  box.replaceChildren(el('h3', 'tool-title', t('split.excluded.title')), ul);
}

/** 1.6.0: "not counted in the balances": each item, its exact reason and the action that fixes it. */
function renderSplitIssues(ctx, m, split, people, nameOf) {
  const { t, fmtLocale } = ctx;
  const box = $('[data-slot="split-issues"]');
  const missing = missingPeople(m.expenses, people, rawRepayments(m.trip));
  if (!split.issues.length && !missing.length) { box.replaceChildren(); box.hidden = true; return; }
  box.hidden = false;
  const fm = (x) => formatMinor(x, BASE_CURRENCY, fmtLocale);
  const action = (name, id, label, aria) => {
    const b = el('button', 'btn btn-ghost btn-small', label);
    b.type = 'button';
    Object.assign(b.dataset, { action: name, id });
    if (aria) b.setAttribute('aria-label', aria);
    return b;
  };
  const ul = el('ul', 'settle-list split-issue-list');
  for (const x of missing) {
    const li = el('li', 'settle-item split-issue');
    li.append(el('span', '', interpolate(t('split.missing.item'), { exp: x.expenses, rep: x.repayments })), action('person-restore', x.id, t('split.restore')));
    ul.append(li);
  }
  const expenses = new Map(m.expenses.map((e) => [e.id, e]));
  const reps = new Map(rawRepayments(m.trip).filter((r) => typeof r.id === 'string').map((r) => [r.id, r]));
  for (const issue of split.issues) {
    const li = el('li', 'settle-item split-issue');
    li.dataset.reason = issue.reason;
    if (issue.kind === 'expense') {
      const e = expenses.get(issue.id);
      const name = e?.description || catName(ctx, e?.category);
      const amount = Number.isInteger(e?.amountMinor) ? ltrAmount(formatMinor(e.amountMinor, e.currency, fmtLocale)) : '';
      li.append(el('span', '', interpolate(t('split.issue.expense'), { name, amount, reason: issueReason(ctx, issue) })));
      const fix = ['amountMismatch', 'percentMismatch', 'badShares'].includes(issue.reason) ? 'split.issue.resplit' : 'split.issue.edit';
      li.append(action('expense-edit', issue.id, t(fix), interpolate(t(`${fix}Label`), { name })));
    } else {
      const r = reps.get(issue.id) ?? {};
      const amount = Number.isInteger(r.minor) ? fm(r.minor) : String(r.minor ?? '');
      li.append(el('span', '', interpolate(t('split.issue.repayment'), { from: nameOf(r.from), to: nameOf(r.to), amount, reason: t(`split.issue.r.${issue.reason}`) })));
      if (issue.reason === 'invalid' && typeof issue.id === 'string') li.append(action('repay-issue-delete', issue.id, t('split.issue.deleteRepay')));
    }
    ul.append(li);
  }
  const n = split.issues.length + missing.length;
  const title = el('h3', 'tool-title', interpolate(t('split.issues.title'), { n }));
  title.id = 'split-issues-title';
  title.tabIndex = -1;
  box.replaceChildren(title, el('p', 'muted', t('split.issues.text')), ul);
}

/** The exact reason, in words. */
function issueReason(ctx, issue) {
  const { t, fmtLocale } = ctx;
  if (issue.reason === 'personMissing') return t(issue.payerMissing ? 'split.issue.payerMissing' : 'split.issue.personMissing');
  if (issue.reason === 'percentMismatch') return interpolate(t('split.issue.percentMismatch'), { sum: issue.percentSum / 100 });
  if (issue.reason === 'amountMismatch') {
    const f = (x) => ltrAmount(formatMinor(x, issue.currency, fmtLocale));
    return interpolate(t(issue.gapMinor > 0 ? 'split.issue.amountShort' : 'split.issue.amountOver'), { shares: f(issue.sharesMinor), amount: f(issue.amountMinor), gap: f(Math.abs(issue.gapMinor)) });
  }
  return t(`split.issue.${issue.reason}`);
}
export const peopleOf = (trip) => (Array.isArray(trip.people) ? trip.people.filter((p) => p && typeof p.id === 'string' && typeof p.name === 'string') : []);

/** Converter and ATM: computed from the inputs and today's rates; nothing is saved. */
function renderTools(ctx, m = moneyState(ctx)) {
  const { t, fmtLocale } = ctx;
  const conv = $('[data-form="convert"]');
  const sel = $('[data-slot="convert-currency"]');
  const list = currenciesFor(m.rates);
  if (sel.options.length !== list.length) {
    const keep = sel.value;
    sel.replaceChildren(...list.map((c) => Object.assign(document.createElement('option'), { value: c, textContent: c })));
    sel.value = list.includes(keep) ? keep : BASE_CURRENCY;
  }
  const rows = convertAll(parseMoney(conv.amount.value), sel.value, m.rates);
  $('[data-slot="convert-out"]').replaceChildren(...rows.map((r) => el('li', r.currency === sel.value ? 'is-from' : '', ltrAmount(formatMinor(r.minor, r.currency, fmtLocale)))));

  // "Is it worth it?": the price in shekels against free money after planning
  const af = $('[data-form="afford"]');
  const afSel = $('[data-slot="afford-currency"]');
  if (afSel.options.length !== list.length) {
    const keep = afSel.value;
    afSel.replaceChildren(...list.map((c) => Object.assign(document.createElement('option'), { value: c, textContent: c })));
    afSel.value = list.includes(keep) ? keep : BASE_CURRENCY;
  }
  const afOut = $('[data-slot="afford-out"]');
  const priceMinor = parseMoney(af.price.value);
  const rate = rateToBase(afSel.value, m.rates);
  const res = affordability(m.summary, Number.isNaN(priceMinor) ? NaN : Math.round(priceMinor * rate), m.days);
  $('[data-slot="afford-add"]').hidden = !res;
  if (!af.price.value.trim()) afOut.replaceChildren(el('p', 'muted', t('afford.hint')));
  else if (!res) afOut.replaceChildren(el('p', 'tool-warn', t('expErr.amount.invalid')));
  else if (res.verdict === 'noBudget') afOut.replaceChildren(el('p', 'muted', t('afford.noBudget')));
  else {
    const fm = (x) => formatMinor(x, BASE_CURRENCY, fmtLocale);
    const daily = (d) => (d.kind === 'ok' ? fm(d.minor) : d.kind === 'over' ? fm(d.minor) : '—');
    const verdict = el('p', `afford-verdict is-${res.verdict}`, res.verdict === 'ok' ? t('afford.ok') : interpolate(t('afford.over'), { amount: fm(-res.freeAfterMinor) }));
    afOut.replaceChildren(
      verdict,
      el('p', '', interpolate(t('afford.now'), { amount: fm(res.freeNowMinor) })),
      el('p', '', interpolate(t('afford.after'), { amount: fm(res.freeAfterMinor) })),
      el('p', '', res.dailyNow.kind === 'noDates' ? t('afford.dailyNone') : interpolate(t('afford.daily'), { before: daily(res.dailyNow), after: daily(res.dailyAfter) })),
    );
  }

  const fee = m.pack.atmFee;
  const atm = $('[data-form="atm"]');
  $('[data-slot="atm-amount-label"]').textContent = interpolate(t('atm.amountLabel'), { cur: fee.currency });
  $('[data-slot="atm-fee-label"]').textContent = interpolate(t('atm.feeLabel'), { cur: fee.currency });
  if (!atm.dataset.ready) { atm.fee.value = String(fee.amount); atm.dataset.ready = '1'; }
  const feeText = atm.fee.value.trim();
  const feeMinor = /^0+(\.0+)?$/.test(feeText) ? 0 : parseMoney(feeText);
  const out = $('[data-slot="atm-out"]');
  if (!atm.amount.value.trim()) { out.textContent = t('atm.tip'); return; }
  const r = atmCost(parseMoney(atm.amount.value), feeMinor, m.rates, fee.currency);
  out.textContent = r ? interpolate(t('atm.result'), {
    total: formatMinor(r.totalMinor, fee.currency, fmtLocale), base: formatMinor(r.totalBaseMinor, BASE_CURRENCY, fmtLocale), pct: r.feePct,
  }) : t('atm.invalid');
}

export function setupMoney(ctx, { wireDialog, showFormErrors }) {
  const panel = $('#panel-money');
  if (!panel) return;
  const { t, fmtLocale } = ctx;
  let opener = null;
  const restore = () => { if (opener?.isConnected) opener.focus(); };
  const commit = (fn, message) => {
    const result = ctx.change(fn, { now: true });
    ctx.toast(result?.ok ? message : 'form.saveFailed');
  };
  const option = (value, label) => Object.assign(document.createElement('option'), { value, textContent: label });
  const fmtBase = (minor) => formatMinor(minor, BASE_CURRENCY, fmtLocale);

  // ---------- 1.0.1: one total (whole shekels) and the suggested split, saved only on "approve" ----------
  // 1.3.1: refit the total when its card appears or changes width (screen shown, rotated, pencil form closed).
  if ('ResizeObserver' in window) { const ro = new ResizeObserver(refit); ro.observe($('[data-slot="total-show"]')); ro.observe($('[data-slot="money-free"]')); }
  const tForm = $('[data-form="total"]');
  const tInput = tForm.total;
  const tError = tForm.querySelector('.form-error');
  $('[data-action="total-edit"]').addEventListener('click', () => {
    totalEditing = true;
    $('[data-slot="total-show"]').hidden = true;
    tForm.hidden = false;
    tInput.focus();
    tInput.select();
  });
  tInput.addEventListener('input', () => {
    const v = parseWholeShekels(tInput.value);
    $('[data-slot="total-fx"]').textContent = Number.isNaN(v) ? '' : fxText(ctx, v, moneyState(ctx).rates);
  });
  tForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const v = parseWholeShekels(tInput.value);
    tInput.setAttribute('aria-invalid', String(Number.isNaN(v)));
    tError.textContent = Number.isNaN(v) ? t('total.err') : '';
    if (Number.isNaN(v)) { tInput.focus(); return; }
    tInput.blur();
    totalEditing = false;
    commit((st) => { const trip = st.trips[st.activeTripId]; trip.budget = setTotal(trip.budget, v); }, 'total.saved');
    const pen = $('[data-action="total-edit"]');
    if (pen && !pen.closest('[hidden]')) pen.focus();
  });
  $('[data-action="suggest-apply"]').addEventListener('click', () => {
    commit((st) => {
      const trip = st.trips[st.activeTripId];
      if (trip.budget?.anchor !== 'total') return; // the suggestion is only offered for a typed total
      trip.budget = applySuggestion(trip.budget, suggestSplit(trip.budget.totalMinor, ctx.pack));
    }, 'suggest.applied');
  });

  const cashForm = $('[data-form="cash"]');
  cashForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const v = parseMoney(cashForm.cash.value);
    if (Number.isNaN(v) || v < 0) { cashForm.cash.focus(); return; }
    commit((st) => { st.trips[st.activeTripId].cashBahtMinor = v; }, 'money.cash.saved');
  });
  setupSearch($('[data-search="money"]'), (v) => { query = v; renderMoney(ctx); });
  for (const node of panel.querySelectorAll('select[data-filter]')) {
    node.addEventListener('change', () => { filters[node.dataset.filter] = node.value; renderMoney(ctx); });
  }

  // ---------- Expense add / edit ----------
  const dlg = $('#dlg-expense');
  const form = $('[data-form="expense"]');
  let editing = null;
  wireDialog(dlg, restore);

  const showConvert = () => {
    const rates = moneyState(ctx).rates;
    const minor = parseMoney(form.amount.value);
    const cur = form.currency.value;
    const old = editing && minor === editing.amountMinor && cur === editing.currency ? editing : null;
    const rate = old ? old.rate : rateToBase(cur, rates);
    $('[data-slot="exp-convert"]').textContent = cur === BASE_CURRENCY || Number.isNaN(minor) ? '' : interpolate(t('exp.convert'), {
      base: formatMinor(old ? old.baseMinor : Math.round(minor * rate), BASE_CURRENCY, fmtLocale),
      cur, rate: Math.round(rate * 10000) / 10000,
    });
  };

  function openExpense(exp, from) {
    opener = from;
    editing = exp;
    const m = moneyState(ctx);
    form.reset();
    showFormErrors(t, form, [], 'expErr');
    $('[data-slot="expense-title"]').textContent = t(exp ? 'exp.editTitle' : 'exp.addTitle');
    $('[data-slot="exp-currency"]').replaceChildren(...currenciesFor(m.rates).map((c) => option(c, c)));
    $('[data-slot="exp-category"]').replaceChildren(...categoryIds(m.pack).map((id) => option(id, catName(ctx, id))));
    $('[data-slot="exp-status"]').replaceChildren(...STATUSES.map((x) => option(x, t(`exp.status.${x}`))));
    $('[data-slot="exp-method"]').replaceChildren(...METHODS.map((x) => option(x, t(`exp.method.${x}`))));
    const stops = sortStops(cleanStops(m.trip.destinations));
    $('[data-slot="exp-stop"]').replaceChildren(option('', t('exp.noStop')), ...stops.map((x) => option(x.id, x.name)));
    const today = todayIn(ctx.country.timeZone);
    const people = formPeople(t, m.trip, exp);
    formPeopleCount = people.length;
    $('[data-slot="exp-split"]').hidden = people.length < 2;
    $('[data-slot="exp-paid-by"]').replaceChildren(option('', t('split.noOne')), ...people.map((p) => option(p.id, p.name)));
    const mode = exp?.split?.mode ?? 'equal';
    const shares = exp?.split?.shares ?? null;
    const shared = shares ? Object.keys(shares) : (exp?.sharedBy ?? people.filter((p) => !p.removed).map((p) => p.id));
    $('[data-slot="exp-split-mode"]').replaceChildren(...SPLIT_MODES.map((x) => option(x, t(`split.mode.${x}`))));
    form.splitMode.value = mode;
    $('[data-slot="exp-shared-by"]').replaceChildren(...people.map((p) => {
      const row = el('div', 'split-row');
      const label = el('label', 'split-check');
      label.append(Object.assign(document.createElement('input'), { type: 'checkbox', name: 'sharedBy', value: p.id, checked: shared.includes(p.id) }), el('span', '', p.name));
      const v = shares?.[p.id];
      const input = Object.assign(document.createElement('input'), {
        type: 'text', name: `share-${p.id}`, inputMode: 'decimal', autocomplete: 'off', className: 'ltr split-value',
        value: Number.isInteger(v) ? String(v / 100) : '',
      });
      input.dataset.person = p.id;
      input.setAttribute('aria-label', interpolate(t('split.shareLabel'), { name: p.name }));
      row.append(label, input);
      return row;
    }));
    form.paidBy.value = exp?.paidBy && people.some((p) => p.id === exp.paidBy) ? exp.paidBy : '';
    if (exp) {
      form.amount.value = (exp.amountMinor / 100).toFixed(exp.amountMinor % 100 ? 2 : 0);
      for (const k of ['currency', 'category', 'date', 'status', 'method', 'description', 'note']) form[k].value = exp[k] ?? '';
      form.destinationId.value = exp.destinationId ?? '';
    } else {
      // Sensible defaults the user can change: today's date (trip clock), the stop of today, paid, cash.
      // 1.3.6: category and currency of the last expense added (the first one: first category, shekels).
      const start = expenseDefaults(m.trip.expenses, categoryIds(m.pack), currenciesFor(m.rates));
      form.date.value = today;
      form.currency.value = start.currency;
      form.category.value = start.category;
      form.status.value = 'paid';
      form.method.value = 'cash';
      const here = stops.find((x) => x.startDate <= today && today <= x.endDate);
      form.destinationId.value = here?.id ?? '';
    }
    showConvert();
    showSplit();
    dlg.showModal();
    form.amount.focus();
  }

  let formPeopleCount = 0;
  /** The values typed for the split, in hundredths (percent) or minor units (amount). */
  const splitValues = () => {
    const out = {};
    for (const box of form.querySelectorAll('input[name="sharedBy"]:checked')) {
      const raw = form.querySelector(`[data-person="${CSS.escape(String(box.value))}"]`).value.trim();
      out[box.value] = form.splitMode.value === 'equal' ? 1 : (raw === '' || /^0+(\.0+)?$/.test(raw) ? 0 : parseMoney(raw));
    }
    return out;
  };
  function showSplit() {
    const mode = form.splitMode.value;
    form.querySelector('[data-slot="exp-split"]').dataset.mode = mode;
    for (const input of form.querySelectorAll('.split-value')) {
      input.hidden = mode === 'equal';
      input.disabled = !form.querySelector(`input[name="sharedBy"][value="${CSS.escape(String(input.dataset.person))}"]`).checked;
    }
    const sum = Object.values(splitValues()).reduce((a, v) => a + (Number.isInteger(v) ? v : 0), 0);
    const amount = parseMoney(form.amount.value);
    $('[data-slot="split-sum"]').textContent = mode === 'percent' ? interpolate(t('split.sum.percent'), { sum: sum / 100 })
      : mode === 'amount' ? interpolate(t('split.sum.amount'), { sum: formatMinor(sum, form.currency.value, fmtLocale), total: Number.isNaN(amount) ? '—' : formatMinor(amount, form.currency.value, fmtLocale) }) : '';
  }

  const periodParts = () => {
    const m = moneyState(ctx);
    const minor = parseMoney(form.amount.value);
    const rate = rateToBase(form.currency.value, m.rates);
    const total = Number.isNaN(minor) || !Number.isFinite(rate) ? 0 : Math.round(minor * rate);
    const cats = categoryIds(m.pack).filter((id) => id !== EMERGENCY);
    const weights = {};
    const off = new Set([...form.querySelectorAll('input[name="allocCat"]:not(:checked)')].map((i) => i.value));
    const plannedAvg = (() => { const v = cats.map((id) => m.expenses.filter((e) => e.category === id && e.status === 'planned').reduce((a, e) => a + (e.baseMinor || 0), 0)).filter((x) => x > 0); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0; })();
    for (const id of cats) weights[id] = off.has(id) ? 0 : form.allocate.value === 'average'
      ? m.expenses.filter((e) => e.category === id && e.status === 'paid').reduce((a, e) => a + (e.baseMinor || 0), 0)
      : (m.expenses.filter((e) => e.category === id && e.status === 'planned').reduce((a, e) => a + (e.baseMinor || 0), 0) || plannedAvg);
    return { m, total, parts: form.allocate.value === 'category' ? { [form.category.value]: total } : allocatePeriod(total, weights, form.allocate.value) };
  };
  const showPeriod = () => {
    const on = form.plannedPeriod.checked && !editing;
    $('[data-slot="exp-period-box"]').hidden = !on;
    if (!on) return;
    const mm = moneyState(ctx);
    const box = $('[data-slot="exp-alloc-cats"]');
    const plannedCats = categoryIds(mm.pack).filter((id) => id !== EMERGENCY);
    if (box.dataset.cats !== plannedCats.join(',')) {
      box.dataset.cats = plannedCats.join(',');
      box.replaceChildren(...plannedCats.map((id) => {
        const label = el('label', 'split-row');
        const input = Object.assign(document.createElement('input'), { type: 'checkbox', name: 'allocCat', value: id, checked: mm.expenses.some((e) => e.category === id && e.status === 'planned') });
        label.append(el('span', '', catName(ctx, id)), input);
        return label;
      }));
    }
    const { parts } = periodParts();
    const remembered = parseMoney(form.remembered.value);
    const gap = Number.isNaN(remembered) ? 0 : allocationGap(periodParts().total, { remembered });
    $('[data-slot="exp-gap-preview"]').textContent = gap !== 0 && form.gap.value === 'ask'
      ? interpolate(t('exp.gap.text'), { gap: formatMinor(Math.abs(gap), BASE_CURRENCY, fmtLocale) }) : '';
    $('[data-slot="exp-period-preview"]').textContent = Object.entries(parts)
      .filter(([, v]) => v > 0)
      .map(([id, v]) => `${id === 'unallocated' ? t('exp.allocate.unallocated') : catName(ctx, id)}: ${formatMinor(v, BASE_CURRENCY, fmtLocale)}`)
      .join(' · ');
  };
  form.querySelector('[data-action="rates-open"]')?.addEventListener('click', (e) => openRates(e.currentTarget));
  document.querySelector('[data-form="sub-budget"]')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const f = e.currentTarget;
    const amountMinor = parseMoney(f.amount.value);
    if (!f.name.value.trim() || Number.isNaN(amountMinor) || amountMinor <= 0) return;
    commit((st) => { const trip = st.trips[st.activeTripId]; trip.subBudgets = [...(trip.subBudgets ?? []), { id: makeId(), name: f.name.value.trim(), amountMinor, kind: f.kind.value, from: f.from.value, to: f.to.value }]; }, 'exp.saved');
    f.reset();
  });
  document.querySelector('[data-slot="sub-list"]')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action="sub-delete"]');
    if (!btn) return;
    commit((st) => { const trip = st.trips[st.activeTripId]; trip.subBudgets = (trip.subBudgets ?? []).filter((b) => b.id !== btn.dataset.id); }, 'exp.deleted');
  });
  form.addEventListener('input', () => { showConvert(); showSplit(); showPeriod(); });
  form.addEventListener('change', () => { showConvert(); showSplit(); showPeriod(); });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const m = moneyState(ctx);
    const input = Object.fromEntries(['amount', 'currency', 'category', 'date', 'status', 'method', 'description', 'note', 'destinationId'].map((k) => [k, form[k].value]));
    const errors = validateExpense(input, categoryIds(m.pack), currenciesFor(m.rates));
    if (errors.length) { showFormErrors(t, form, errors, 'expErr'); return; }
    if (!editing && form.plannedPeriod.checked) {
      const { total, parts } = periodParts();
      const remembered = parseMoney(form.remembered.value);
      const gap = Number.isNaN(remembered) ? 0 : allocationGap(total, { remembered });
      if (gap !== 0 && form.gap.value === 'ask') { form.gap.focus(); return; }
      if (gap !== 0 && form.gap.value === 'keep') { for (const k of Object.keys(parts)) delete parts[k]; parts[input.category] = remembered; }
      const paid = makeExpense({ ...input, status: 'paid' }, m.rates, () => makeId());
      const cuts = form.allocate.value === 'category' || form.allocate.value === 'unallocated'
        ? { [input.category]: paid.baseMinor || 0 } : parts;
      paid.plannedDeduct = Object.entries(cuts).filter(([, v]) => v > 0).map(([category, minor]) => ({ category, minor }));
      commit((st) => {
        const trip = st.trips[st.activeTripId];
        trip.expenses.push(paid);
        for (const { category, minor } of paid.plannedDeduct) {
          let left = minor;
          for (const e of trip.expenses.filter((x) => x.category === category && x.status === 'planned')) {
            if (left <= 0) break;
            const cut = Math.min(left, e.baseMinor || 0);
            e.baseMinor -= cut; e.amountMinor = Math.max(0, (e.amountMinor || 0) - cut); left -= cut;
          }
        }
        trip.expenses = trip.expenses.filter((x) => !(x.status === 'planned' && (x.baseMinor || 0) <= 0));
      }, 'exp.saved');
      dlg.close();
      return;
    }
    const next = editing ? editExpense(editing, input, m.rates) : makeExpense(input, m.rates, () => makeId());
    delete next.paidBy; delete next.sharedBy; delete next.split;
    if (formPeopleCount >= 2 && form.paidBy.value) {
      const mode = form.splitMode.value;
      const values = splitValues();
      const bad = Object.values(values).some((v) => Number.isNaN(v)) ? ['value.invalid'] : validateSplit(mode, values, next.amountMinor);
      if (bad.length) { form.querySelector('.form-error').textContent = t(`splitErr.${bad[0]}`); form.querySelector('.split-value:not([hidden]):not([disabled])')?.focus(); return; }
      next.paidBy = form.paidBy.value;
      if (mode === 'equal') next.sharedBy = Object.keys(values); else next.split = { mode, shares: values };
    }
    commit((st) => {
      const trip = st.trips[st.activeTripId];
      const i = trip.expenses.findIndex((x) => x?.id === next.id);
      if (i >= 0) trip.expenses[i] = next; else trip.expenses.push(next);
    }, 'exp.saved');
    opener = $(`[data-slot="exp-list"] [data-id="${CSS.escape(String(next.id))}"] [data-action="expense-edit"]`) ?? opener;
    dlg.close();
  });

  // ---------- Delete (after a yes) ----------
  const dlgDelete = $('#dlg-expense-delete');
  let deleting = null;
  wireDialog(dlgDelete, () => { deleting = null; restore(); });
  $('[data-action="expense-delete-confirm"]').addEventListener('click', () => {
    const id = deleting;
    if (!id) return;
    commit((st) => {
      const trip = st.trips[st.activeTripId];
      const gone = trip.expenses.find((x) => x?.id === id);
      trip.expenses = trip.expenses.filter((x) => x?.id !== id);
      for (const d of gone?.plannedDeduct ?? []) {
        const plan = trip.expenses.find((x) => x.category === d.category && x.status === 'planned');
        if (plan) { plan.baseMinor += d.minor; plan.amountMinor = (plan.amountMinor || 0) + d.minor; }
        else trip.expenses.push({ id: makeId(), amountMinor: d.minor, currency: BASE_CURRENCY, baseMinor: d.minor, category: d.category, date: gone.date, status: 'planned', method: gone.method, description: '', note: '', destinationId: gone.destinationId });
      }
    }, 'exp.deleted');
    opener = $('[data-slot="exp-list"] [data-action="expense-edit"]') ?? $('#panel-money [data-action="expense-add"]');
    dlgDelete.close();
  });

  // ---------- Profile (only after a yes) ----------
  const dlgProfile = $('#dlg-profile');
  const pForm = $('[data-form="profile"]');
  wireDialog(dlgProfile, restore);
  function openProfile(from) {
    opener = from;
    const m = moneyState(ctx);
    const templates = m.pack.budgetTemplates ?? [];
    const archived = m.pack.archive?.budgetProfiles ?? [];
    const all = [...templates, ...archived];
    const current = all.find((p) => p.id === m.trip.budget?.profileId) ?? templates[0] ?? archived[0];
    const option = (p, stale) => {
      const label = el('label', 'replan-mode');
      const input = Object.assign(document.createElement('input'), { type: 'radio', name: 'profile', value: p.id, checked: p === current });
      const text = el('span');
      text.append(el('b', '', `${p.name[ctx.locale] ?? p.name.en}: ${formatMinor(p.total * 100, p.currency, fmtLocale)}`));
      if (p.description) text.append(el('small', '', p.description[ctx.locale] ?? p.description.en));
      if (stale) text.append(el('small', 'profile-stale', m.pack.archive.staleLabel?.[ctx.locale] ?? m.pack.archive.staleLabel?.en ?? ''));
      label.append(input, text);
      return label;
    };
    // 9.0b: the template first; the three old profiles only in a folded archive, marked stale (owner, 2026-11-21)
    const box = el('details', 'profile-archive');
    box.open = archived.some((p) => p.id === current?.id);
    box.append(el('summary', '', t('money.profile.archive')), ...archived.map((p) => option(p, true)));
    $('[data-slot="profile-options"]').replaceChildren(...templates.map((p) => option(p, false)), ...(archived.length ? [box] : []));
    $('[data-slot="profile-warn"]').textContent = m.summary.allocatedMinor > 0 ? t('money.profile.replace') : ''; // only when there are amounts to replace
    dlgProfile.showModal();
    pForm.querySelector('input:checked')?.focus();
  }
  pForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const pack = ctx.pack;
    const profile = [...(pack.budgetTemplates ?? []), ...(pack.archive?.budgetProfiles ?? [])].find((p) => p.id === pForm.profile.value);
    if (!profile) return;
    commit((st) => {
      const trip = st.trips[st.activeTripId];
      trip.budget = withProfile(trip.budget, profile, ctx.locale); // never wipes the user's own emergency amount; 1.0.1: an anchored total stays
      if (profile.id === TEMPLATE_ID && trip.templateOffer == null) trip.templateOffer = 'applied';
    }, 'money.profile.done');
    dlgProfile.close();
  });

  // ---------- 9.0b: the one-time template card (only after a yes; expenses never change) ----------
  const dlgTpl = $('#dlg-template');
  wireDialog(dlgTpl, restore);
  panel.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn) return;
    if (btn.dataset.action === 'template-decline') {
      commit((st) => declineTemplate(st.trips[st.activeTripId]), 'tpl.declined');
      $('[data-action="cats-open"]')?.focus();
    }
    if (btn.dataset.action === 'template-open') {
      opener = btn;
      const pv = templatePreview(ctx.trip());
      const lines = [t('tpl.dlg.budget'), pv.replacesRoute ? t('tpl.dlg.route') : t('tpl.dlg.noDates'), interpolate(t('tpl.dlg.keeps'), { n: pv.keepsExpenses })];
      $('[data-slot="template-preview"]').replaceChildren(...lines.map((x) => el('p', '', x)));
      dlgTpl.showModal();
      $('[data-action="template-apply"]').focus();
    }
  });
  $('[data-action="template-apply"]').addEventListener('click', () => {
    let warnings = [];
    commit((st) => { ({ warnings } = applyTemplate(st.trips[st.activeTripId], ctx.pack, ctx.locale, () => makeId(), new Date().toISOString())); }, 'tpl.applied');
    if (warnings.length) ctx.toast(`routeWarn.${warnings[0]}`);
    dlgTpl.close();
  });

  // ---------- 9.0b: one category: rename, move money ----------
  const dlgCat = $('#dlg-cat');
  const kForm = $('[data-form="cat"]');
  let catId = null;
  wireDialog(dlgCat, restore);
  function openCat(id, from) {
    opener = from;
    catId = id;
    kForm.reset();
    showFormErrors(t, kForm, [], 'catErr');
    const m = moneyState(ctx);
    $('[data-slot="cat-title"]').textContent = catName(ctx, id);
    kForm.name.value = m.trip.budget?.categoryNames?.[id] ?? '';
    kForm.name.placeholder = (() => { const c = ctx.pack.budgetCategories.find((x) => x.id === id); return c ? (c.name[ctx.locale] ?? c.name.en) : id; })();
    const targets = visibleCategories(m.trip.budget, m.expenses, categoryIds(m.pack).filter((x) => x !== EMERGENCY && x !== id));
    $('[data-slot="cat-to"]').replaceChildren(...targets.map((x) => Object.assign(el('option', '', catName(ctx, x)), { value: x })));
    dlgCat.showModal();
    kForm.name.focus();
  }
  panel.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action="cat-edit"]');
    if (btn) openCat(btn.dataset.catId, btn);
  });
  kForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const raw = kForm.amount.value.trim();
    const minor = raw === '' ? 0 : parseMoney(raw);
    const budget = ctx.trip().budget;
    const have = budget?.categoriesMinor?.[catId] ?? 0;
    const errs = [];
    if (raw !== '' && !(minor > 0)) errs.push('amount.invalid');
    else if (minor > have) errs.push('amount.tooMuch');
    if (kForm.name.value.trim().length > CATEGORY_NAME_MAX) errs.push('name.tooLong');
    if (errs.length) {
      showFormErrors(t, kForm, errs, 'catErr');
      kForm.querySelector('.form-error').textContent = errs.map((x) => interpolate(t(`catErr.${x}`), { max: CATEGORY_NAME_MAX, have: formatMinor(have, BASE_CURRENCY, fmtLocale) })).join(' ');
      return;
    }
    commit((st) => {
      const trip = st.trips[st.activeTripId];
      let next = renameCategory(trip.budget, catId, kForm.name.value);
      if (minor > 0) next = moveBetween(next, catId, kForm.to.value, minor);
      trip.budget = next;
    }, 'cat.saved');
    dlgCat.close();
  });

  // ---------- Category amounts ----------
  const dlgCats = $('#dlg-cats');
  const cForm = $('[data-form="cats"]');
  wireDialog(dlgCats, restore);
  const readCat = (v) => (String(v).trim() === '' || /^0+(\.0+)?$/.test(String(v).trim()) ? 0 : parseMoney(v));
  const catsSum = () => {
    let total = 0; let emergency = 0;
    for (const input of cForm.querySelectorAll('input')) {
      const v = readCat(input.value);
      if (Number.isNaN(v)) continue;
      if (input.name === EMERGENCY) emergency = v; else total += v;
    }
    let text = interpolate(t('money.cats.sum'), { total: formatMinor(total, BASE_CURRENCY, fmtLocale), emergency: formatMinor(emergency, BASE_CURRENCY, fmtLocale) });
    const sm = moneyState(ctx).summary;
    if (sm.anchored) { // 1.0.1: the typed total stays; show what is left to split of it (or the overspend)
      const left = sm.totalMinor - total - emergency;
      text += ` ${interpolate(t('money.cats.left'), { total: formatMinor(sm.totalMinor, BASE_CURRENCY, fmtLocale), state: interpolate(t(left < 0 ? 'money.unallocated.over' : 'money.unallocated.left'), { amount: formatMinor(Math.abs(left), BASE_CURRENCY, fmtLocale) }) })}`;
    }
    $('[data-slot="cats-sum"]').textContent = text;
  };
  function openCats(from) {
    opener = from;
    const m = moneyState(ctx);
    const cats = m.trip.budget?.categoriesMinor ?? {};
    $('[data-slot="cats-fields"]').replaceChildren(...categoryIds(m.pack).map((id) => {
      const label = el('label', 'field field-inline');
      const input = Object.assign(document.createElement('input'), { type: 'text', name: id, inputMode: 'decimal', autocomplete: 'off', className: 'ltr' });
      input.value = Number.isInteger(cats[id]) ? String(cats[id] / 100) : '';
      label.append(el('span', '', catName(ctx, id)), input);
      return label;
    }));
    cForm.querySelector('.form-error').textContent = '';
    catsSum();
    dlgCats.showModal();
    cForm.querySelector('input').focus();
  }
  cForm.addEventListener('input', catsSum);
  cForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const next = {};
    for (const input of cForm.querySelectorAll('input')) {
      const v = readCat(input.value);
      input.setAttribute('aria-invalid', String(Number.isNaN(v)));
      if (Number.isNaN(v)) {
        cForm.querySelector('.form-error').textContent = interpolate(t('catsErr.invalid'), { name: catName(ctx, input.name) });
        input.focus();
        return;
      }
      next[input.name] = v;
    }
    commit((st) => {
      const trip = st.trips[st.activeTripId];
      trip.budget = { ...trip.budget, currency: BASE_CURRENCY, categoriesMinor: next }; // the "estimate" label stays while it came from a profile
    }, 'money.cats.saved');
    dlgCats.close();
  });

  // ---------- Rates ----------
  const dlgRates = $('#dlg-rates');
  const rForm = $('[data-form="rates"]');
  wireDialog(dlgRates, restore);
  function openRates(from) {
    opener = from;
    const m = moneyState(ctx);
    $('[data-slot="rates-fields"]').replaceChildren(...Object.keys(m.pack.planningRates).map((k) => {
      const [a, b] = k.split('_');
      const label = el('label', 'field field-inline');
      const input = Object.assign(document.createElement('input'), { type: 'text', name: k, inputMode: 'decimal', autocomplete: 'off', className: 'ltr', value: String(m.rates[k]) });
      label.append(el('span', 'ltr', `1 ${a} = ? ${b}`), input);
      return label;
    }));
    rForm.querySelector('.form-error').textContent = '';
    dlgRates.showModal();
    rForm.querySelector('input').focus();
  }
  rForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const input = Object.fromEntries([...rForm.querySelectorAll('input')].map((x) => [x.name, x.value.trim().replace(',', '.')]));
    const errors = validateRates(input, Object.keys(input));
    for (const x of rForm.querySelectorAll('input')) x.setAttribute('aria-invalid', String(errors.includes(`${x.name}.invalid`)));
    if (errors.length) { rForm.querySelector('.form-error').textContent = t('ratesErr.invalid'); rForm.querySelector('[aria-invalid="true"]')?.focus(); return; }
    const defaults = ctx.pack.planningRates;
    const own = {};
    for (const [k, v] of Object.entries(input)) if (Number(v) !== defaults[k]) own[k] = Number(v);
    commit((st) => { st.trips[st.activeTripId].rates = stampRates(own, todayIn(ctx.country.timeZone)); }, 'money.rates.saved');
    dlgRates.close();
  });
  $('[data-action="rates-restore"]').addEventListener('click', () => {
    commit((st) => { st.trips[st.activeTripId].rates = {}; }, 'money.rates.restored');
    dlgRates.close();
  });

  // ---------- Split: people ----------
  const personForm = $('[data-form="person"]');
  personForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = personForm.name.value.trim();
    const errors = validatePerson(name, peopleOf(ctx.trip()));
    if (errors.length) { showFormErrors(t, personForm, errors, 'splitErr'); return; }
    showFormErrors(t, personForm, [], 'splitErr');
    commit((st) => { const trip = st.trips[st.activeTripId]; trip.people = [...peopleOf(trip), { id: makeId(), name }]; }, 'split.added');
    personForm.reset();
    personForm.name.focus();
  });
  const dlgPerson = $('#dlg-person-delete');
  let removing = null;
  wireDialog(dlgPerson, () => { removing = null; restore(); });
  $('[data-action="person-delete-confirm"]').addEventListener('click', () => {
    const id = removing;
    if (!id) return;
    let soft = false;
    const result = ctx.change((st) => {
      const trip = st.trips[st.activeTripId];
      const res = removePerson(peopleOf(trip), id, Array.isArray(trip.expenses) ? trip.expenses : [], rawRepayments(trip));
      trip.people = res.people;
      soft = res.soft;
    }, { now: true });
    ctx.toast(!result?.ok ? 'form.saveFailed' : (soft ? 'split.removedSoft' : 'split.removed'));
    opener = $('[data-form="person"] [name="name"]');
    dlgPerson.close();
  });

  // ---------- 1.6.0: bring back a participant that older data deleted, with the same id ----------
  const dlgRestore = $('#dlg-person-restore');
  const restoreForm = $('[data-form="person-restore"]');
  let restoring = null;
  wireDialog(dlgRestore, () => { restoring = null; restore(); });
  restoreForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const id = restoring;
    if (!id) return;
    const name = restoreForm.name.value.trim();
    const check = restorePerson(peopleOf(ctx.trip()), id, name);
    if (check.errors.length) { showFormErrors(t, restoreForm, check.errors, 'splitErr'); return; }
    let res = null;
    const result = ctx.change((st) => { // again on the latest data: a sync may have brought them back meanwhile
      const trip = st.trips[st.activeTripId];
      res = restorePerson(peopleOf(trip), id, name);
      trip.people = res.people;
    }, { now: true });
    ctx.toast(!result?.ok || res?.errors.length ? 'form.saveFailed' : `split.restore.${res.result}`);
    opener = $(`[data-slot="people"] [data-id="${CSS.escape(String(id))}"]`) ?? $('[data-form="person"] [name="name"]');
    dlgRestore.close();
  });

  // ---------- Generic yes / no for split actions ----------
  const dlgConfirm = $('#dlg-confirm');
  let onYes = null;
  wireDialog(dlgConfirm, () => { onYes = null; restore(); });
  const repayField = $('[data-slot="repay-field"]');
  const repayInput = repayField.querySelector('input');
  const repayError = $('[data-slot="repay-error"]');
  const setRepayError = (msg) => {
    repayError.textContent = msg;
    if (msg) repayInput.setAttribute('aria-invalid', 'true'); else repayInput.removeAttribute('aria-invalid');
  };
  /** `amount` (1.6.4): show the repayment amount field with this value; fn returning false keeps the sheet open. */
  function openConfirm(from, title, text, yes, fn, amount = null) {
    opener = from;
    onYes = fn;
    $('[data-slot="confirm-title"]').textContent = title;
    $('[data-slot="confirm-text"]').textContent = text;
    $('[data-slot="confirm-yes"]').textContent = yes;
    repayField.hidden = amount === null;
    repayInput.value = amount ?? '';
    setRepayError('');
    dlgConfirm.showModal();
    dlgConfirm.querySelector('[data-close]').focus();
  }
  $('[data-action="confirm-yes"]').addEventListener('click', () => {
    const fn = onYes;
    if (fn && fn() === false) return;
    opener = $('#panel-money .settle-list button') ?? $('[data-form="person"] [name="name"]');
    dlgConfirm.close();
  });

  // ---------- Calculators (nothing saved) ----------
  for (const f of ['afford', 'convert', 'atm']) {
    const node = $(`[data-form="${f}"]`);
    node.addEventListener('input', () => renderTools(ctx));
    node.addEventListener('change', () => renderTools(ctx));
    node.addEventListener('submit', (e) => e.preventDefault());
  }

  // ---------- One delegated handler for the screen ----------
  panel.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-action]');
    if (!btn || btn.disabled) return;
    const { action, id } = btn.dataset;
    const find = () => moneyState(ctx).expenses.find((x) => x.id === id);
    if (action === 'expense-add') openExpense(null, btn);
    if (action === 'expense-edit') openExpense(find(), btn);
    if (action === 'expense-delete') {
      opener = btn;
      deleting = id;
      const exp = find();
      $('[data-slot="expense-delete-text"]').textContent = interpolate(t('exp.delete.text'), { name: exp?.description || catName(ctx, exp?.category) });
      // 1.6.2: only when recorded repayments were based on it: they stay, and the balances move
      $('[data-slot="expense-delete-warn"]').hidden = !deleteMovesRepaid(exp, peopleOf(ctx.trip()), rawRepayments(ctx.trip()));
      dlgDelete.showModal();
      dlgDelete.querySelector('[data-close]').focus(); // the safe choice has focus
    }
    if (action === 'afford-add') {
      const af = $('[data-form="afford"]');
      openExpense(null, btn);
      form.amount.value = af.price.value.trim();
      form.currency.value = af.currency.value;
      form.description.value = af.item.value.trim();
      showConvert();
      showSplit();
    }
    if (action === 'csv-export') exportCsv(ctx);
    if (action === 'settle-share') shareSettle(ctx);
    if (action === 'repay') {
      // 1.6.4: the amount can be part of the suggested move; the cap is checked again when it is confirmed, because
      // a sync may change the balances while the sheet is open.
      const names = new Map(peopleOf(ctx.trip()).map((p) => [p.id, p.name]));
      const r = { from: btn.dataset.from, to: btn.dataset.to, minor: Number(btn.dataset.minor) };
      const vars = { from: names.get(r.from), to: names.get(r.to), amount: formatMinor(r.minor, BASE_CURRENCY, fmtLocale) };
      openConfirm(btn, t('split.repay.title'), interpolate(t('split.repay.text'), vars), t('split.repay.confirm'), () => {
        const trip = ctx.trip();
        const cap = repayCap(trip.expenses ?? [], peopleOf(trip), repaymentsOf(trip), r.from, r.to);
        const got = parseRepay(repayInput.value, cap);
        if (got.error) {
          setRepayError(interpolate(t(got.error), { max: formatMinor(got.max ?? 0, BASE_CURRENCY, fmtLocale) }));
          repayInput.focus();
          return false;
        }
        commit((st) => {
          const tr = st.trips[st.activeTripId];
          const list = rawRepayments(tr); // 1.6.0: keep every stored repayment, even one that cannot be counted
          tr.repayments = [...list, { id: makeId(), from: r.from, to: r.to, minor: got.minor, date: todayIn(ctx.country.timeZone) }];
        }, got.minor < cap ? 'split.repaidPart' : 'split.repaidDone');
        return true;
      }, (r.minor / 100).toFixed(2).replace(/\.00$/, ''));
    }
    if (action === 'unrepay') {
      const names = new Map(peopleOf(ctx.trip()).map((p) => [p.id, p.name]));
      const r = repaymentsOf(ctx.trip()).find((x) => x.id === id);
      if (!r) return;
      const vars = { from: names.get(r.from), to: names.get(r.to), amount: formatMinor(r.minor, BASE_CURRENCY, fmtLocale) };
      openConfirm(btn, t('split.unrepay.title'), interpolate(t('split.unrepay.text'), vars), t('split.unrepay.confirm'), () => commit((st) => {
        const trip = st.trips[st.activeTripId];
        trip.repayments = rawRepayments(trip).filter((x) => x.id !== r.id);
      }, 'split.unrepaidDone'));
    }
    if (action === 'person-unremove') {
      commit((st) => { const trip = st.trips[st.activeTripId]; trip.people = unremovePerson(peopleOf(trip), id); }, 'split.unremoved');
      $(`[data-slot="people"] [data-action="person-delete"][data-id="${CSS.escape(String(id))}"]`)?.focus();
    }
    if (action === 'person-restore') {
      opener = btn;
      restoring = id;
      restoreForm.reset();
      showFormErrors(t, restoreForm, [], 'splitErr');
      dlgRestore.showModal();
      restoreForm.name.focus();
    }
    if (action === 'repay-issue-delete') {
      openConfirm(btn, t('split.unrepay.title'), t('split.issue.deleteRepayText'), t('split.unrepay.confirm'), () => commit((st) => {
        const trip = st.trips[st.activeTripId];
        trip.repayments = rawRepayments(trip).filter((x) => x.id !== id);
      }, 'split.unrepaidDone'));
    }
    if (action === 'split-issues-open') {
      const fold = $('[data-slot="split-fold"]');
      fold.open = true;
      const head = $('#split-issues-title');
      head?.scrollIntoView({ block: 'start', behavior: 'smooth' });
      head?.focus({ preventScroll: true });
    }
    if (action === 'person-delete') {
      opener = btn;
      removing = id;
      const trip = ctx.trip();
      const p = peopleOf(trip).find((x) => x.id === id);
      const exps = (Array.isArray(trip.expenses) ? trip.expenses : []).filter((e) => e && (e.paidBy === id || (Array.isArray(e.sharedBy) && e.sharedBy.includes(id)) || (e.split?.shares && Object.hasOwn(e.split.shares, id)))).length;
      const reps = rawRepayments(trip).filter((r) => r.from === id || r.to === id).length;
      const bal = balances(trip.expenses ?? [], peopleOf(trip), rawRepayments(trip))[id] ?? 0;
      const balance = bal > 0 ? interpolate(t('split.bal.owed'), { amount: fmtBase(bal) }) : bal < 0 ? interpolate(t('split.bal.owes'), { amount: fmtBase(-bal) }) : t('split.bal.even');
      $('[data-slot="person-delete-text"]').textContent = exps || reps
        ? interpolate(t('split.remove.soft'), { name: p?.name ?? '', exp: exps, rep: reps, balance })
        : interpolate(t('split.remove.text'), { name: p?.name ?? '' });
      dlgPerson.showModal();
      dlgPerson.querySelector('[data-close]').focus();
    }
    if (action === 'profile-open') openProfile(btn);
    if (action === 'cats-open') openCats(btn);
    if (action === 'rates-open') openRates(btn);
  });
}

/** Expenses as CSV for Excel, in the screen's language. Nothing leaves the device but the downloaded file. */
function exportCsv(ctx) {
  const { t } = ctx;
  const m = moneyState(ctx);
  const stops = new Map(cleanStops(m.trip.destinations).map((x) => [x.id, x.name]));
  const people = new Map(peopleOf(m.trip).map((p) => [p.id, p.name]));
  const amount = (minor) => (minor / 100).toFixed(2);
  const splitText = (e) => {
    if (e.split?.shares) return Object.entries(e.split.shares).map(([id, v]) => `${people.get(id) ?? '?'} ${e.split.mode === 'percent' ? `${v / 100}%` : amount(v)}`).join('; ');
    return (e.sharedBy ?? []).map((id) => people.get(id) ?? '?').join('; ');
  };
  const head = ['date', 'description', 'category', 'amount', 'currency', 'rate', 'base', 'status', 'method', 'stop', 'paidBy', 'split', 'note'].map((k) => t(`csv.h.${k}`));
  const rows = [...m.expenses].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)).map((e) => [
    e.date, e.description, catName(ctx, e.category), amount(e.amountMinor), e.currency, String(Math.round(e.rate * 1e6) / 1e6), amount(e.baseMinor),
    t(`exp.status.${e.status}`), t(`exp.method.${e.method}`), stops.get(e.destinationId) ?? '', people.get(e.paidBy) ?? '', splitText(e), e.note,
  ]);
  const url = URL.createObjectURL(new Blob([toCsv([head, ...rows])], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: `tisa-expenses-${todayIn(ctx.country.timeZone)}.csv` });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  ctx.toast('csv.done');
}

/** 1.6.0: who the expense form offers: everyone active, plus anyone already on this expense who was removed (marked)
 *  or deleted by older data (a plain label), so saving never drops their part without the user seeing it. */
function formPeople(t, trip, exp) {
  const people = peopleOf(trip);
  const onIt = new Set(exp ? [exp.paidBy, ...(Array.isArray(exp.sharedBy) ? exp.sharedBy : []), ...Object.keys(exp.split?.shares ?? {})].filter((x) => typeof x === 'string' && x) : []);
  const out = people.filter((p) => !p.removed || onIt.has(p.id)).map((p) => (p.removed ? { ...p, name: interpolate(t('split.removedName'), { name: p.name }) } : p));
  const known = new Set(people.map((p) => p.id));
  for (const id of onIt) if (!known.has(id)) out.push({ id, name: t('split.missingName'), missing: true });
  return out;
}
