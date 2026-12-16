// 0.5.3 flights and transfers screen: everything entered by hand. A price keeps one linked expense in step
// (core/transfers.js), and each stop on the itinerary lists the transfers on its days. All copy from locales.
import { interpolate } from './core/i18n.js';
import {
  KINDS, TRANSFER_STATUSES, TICKETS, validateTransfer, saveTransfer, removeTransfer, sortTransfers, safeLink,
  transferSplitConflict, sharedTransferExpense,
} from './core/transfers.js';
import { splitIssue } from './core/split.js';
import { parseFlightsFile, importFlights } from './core/flights.js';
import { parseBookingText } from './core/booking-text.js';
import { currenciesFor } from './core/money.js';
import { formatDate } from './core/itinerary.js';
import { moneyState, formatMinor, peopleOf } from './money-view.js';
import { makeId } from './core/ids.js';
import { removeItemDocs } from './core/trip-docs.js';
import { docLine, fillDocThumbs, deleteDocFiles } from './doc-view.js';

const $ = (sel, root = document) => root.querySelector(sel);
const ICONS = './assets/icons.svg#';
const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

const cleanTransfers = (list) => (Array.isArray(list) ? list.filter((x) => x && typeof x.id === 'string' && KINDS.includes(x.kind)) : []);
export const routeText = (t, x) => interpolate(t('transfer.route'), { from: x.from, to: x.to });

export function renderTransfers(ctx) {
  const panel = $('#panel-transfers');
  if (!panel) return;
  const { t, fmtLocale } = ctx;
  const list = sortTransfers(cleanTransfers(ctx.trip().transfers));
  $('[data-slot="transfers-empty"]').hidden = list.length > 0;
  const box = $('[data-slot="transfer-list"]');
  const focused = box.contains(document.activeElement) ? [document.activeElement.dataset.action, document.activeElement.dataset.id] : null;
  box.replaceChildren(...list.map((x) => {
    const li = el('li', `transfer surface is-${x.status}`);
    li.dataset.id = x.id;
    const top = el('div', 'item-top');
    const kind = el('span', 'transfer-kind');
    kind.innerHTML = `<svg class="icon" aria-hidden="true"><use href="${ICONS}${x.kind === 'flight' ? 'i-plane' : 'i-route'}"/></svg>`;
    kind.append(el('span', 'sr-only', t(`transfer.kind.${x.kind}`)));
    top.append(kind, el('span', 'transfer-route', routeText(t, x)), el('span', `badge transfer-status`, t(`transfer.status.${x.status}`)));
    const actions = el('div', 'stop-actions row-actions');
    for (const [icon, label, action] of [['i-edit', 'transfer.editLabel', 'transfer-edit'], ['i-trash', 'transfer.deleteLabel', 'transfer-delete']]) {
      const b = el('button', 'icon-btn stop-btn');
      b.type = 'button';
      b.dataset.action = action;
      b.dataset.id = x.id;
      b.setAttribute('aria-label', interpolate(t(label), { route: routeText(t, x) }));
      b.innerHTML = `<svg class="icon" aria-hidden="true"><use href="${ICONS}${icon}"/></svg>`;
      actions.append(b);
    }
    top.append(actions);
    const meta = el('p', 'exp-meta');
    meta.append(el('span', '', formatDate(x.date, fmtLocale)), el('span', x.time ? 'ltr' : 'muted', x.time || t('transfer.timeNone')), el('span', '', t(`transfer.kind.${x.kind}`)));
    if (x.flightNo) meta.append(el('span', 'ltr transfer-flightno', x.flightNo));
    if (x.company) meta.append(el('span', '', x.company));
    if (x.booking) meta.append(el('span', '', interpolate(t('transfer.bookingShort'), { booking: x.booking })));
    if (Number.isInteger(x.priceMinor)) meta.append(el('span', 'ltr transfer-price', formatMinor(x.priceMinor, x.currency, fmtLocale)));
    if (x.kind === 'flight' && (x.ticket === 'roundtrip' || x.ticket === 'included')) meta.append(el('span', 'badge transfer-ticket', t(`transfer.ticketShort.${x.ticket}`)));
    li.append(top, meta);
    // Stage 9 PR 2: seat details stay on the flight; the seat payment is shown as not in the budget.
    if (x.kind === 'flight' && (x.seat || Number.isInteger(x.seatPriceMinor))) {
      const seat = el('p', 'exp-meta transfer-seat');
      if (x.seat) seat.append(el('span', '', interpolate(t('transfer.seatShort'), { seat: x.seat })));
      if (Number.isInteger(x.seatPriceMinor)) seat.append(el('span', '', interpolate(t('transfer.seatPriceShort'), { price: formatMinor(x.seatPriceMinor, x.currency, fmtLocale) })));
      li.append(seat);
    }
    if (x.note) li.append(el('p', 'item-note', x.note));
    const href = safeLink(x.link); // QP-1: also from a backup, a file or a shared trip, so checked again here
    if (href) {
      const a = el('a', 'transfer-link', t('transfer.openLink'));
      a.href = href;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      li.append(a);
    }
    if (x.kind === 'flight') li.append(docLine(ctx, { list: 'transfers', id: x.id }, routeText(t, x))); // 1.3.9 PR 3
    return li;
  }));
  fillDocThumbs(ctx, box);
  if (focused) box.querySelector(`[data-action="${focused[0]}"][data-id="${CSS.escape(String(focused[1]))}"]`)?.focus();
}

export function setupTransfers(ctx, { wireDialog, showFormErrors }) {
  const panel = $('#panel-transfers');
  if (!panel) return;
  const { t } = ctx;
  let opener = null;
  const restore = () => { (opener?.isConnected ? opener : panel.querySelector('[data-action="transfer-add"]')).focus(); };
  const option = (value, label) => Object.assign(document.createElement('option'), { value, textContent: label });
  const list = () => cleanTransfers(ctx.trip().transfers);

  const dlg = $('#dlg-transfer');
  const form = $('[data-form="transfer"]');
  let editing = null;
  wireDialog(dlg, restore);
  const FIELDS = ['kind', 'from', 'to', 'date', 'time', 'flightNo', 'ticket', 'seat', 'company', 'booking', 'currency', 'link', 'status', 'note'];
  const showFlight = () => { $('[data-slot="transfer-flight"]').hidden = form.kind.value !== 'flight'; };
  form.kind.addEventListener('change', showFlight);
  function open(x, from) {
    opener = from;
    editing = x;
    form.reset();
    showFormErrors(t, form, [], 'transferErr');
    $('[data-slot="transfer-title"]').textContent = t(x ? 'transfer.editTitle' : 'transfer.addTitle');
    $('[data-slot="transfer-kind"]').replaceChildren(...KINDS.map((k) => option(k, t(`transfer.kind.${k}`))));
    $('[data-slot="transfer-status"]').replaceChildren(...Object.keys(TRANSFER_STATUSES).map((k) => option(k, t(`transfer.status.${k}`))));
    $('[data-slot="transfer-ticket"]').replaceChildren(...TICKETS.map((k) => option(k, t(`transfer.ticket.${k}`))));
    const currencies = currenciesFor(moneyState(ctx).rates);
    $('[data-slot="transfer-currency"]').replaceChildren(...currencies.map((c) => option(c, c)));
    if (x) {
      for (const k of FIELDS) form[k].value = x[k] ?? '';
      if (!form.ticket.value) form.ticket.value = 'oneway'; // records from before Stage 9 have no ticket
      const asText = (m) => (Number.isInteger(m) ? (m / 100).toFixed(m % 100 ? 2 : 0) : '');
      form.price.value = asText(x.priceMinor);
      form.seatPrice.value = asText(x.seatPriceMinor);
    } else {
      form.kind.value = 'flight';
      form.status.value = 'planned';
      form.ticket.value = 'oneway';
      form.currency.value = currencies[0];
    }
    showFlight();
    dlg.showModal();
    form.from.focus();
  }
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const m = moneyState(ctx);
    const input = Object.fromEntries([...FIELDS, 'price', 'seatPrice'].map((k) => [k, form[k].value]));
    if (input.kind !== 'flight') Object.assign(input, { flightNo: '', ticket: 'oneway', seat: '', seatPrice: '' }); // hidden fields never block a bus
    const errors = validateTransfer(input, currenciesFor(m.rates));
    // 1.6.0: an amount split is in the expense's currency, so changing the currency would keep the numbers and
    // change their meaning. Block it here; the split is changed in the budget first.
    const conflict = editing ? transferSplitConflict(m.trip, input, editing) : null;
    if (conflict) errors.push(conflict);
    if (errors.length) { showFormErrors(t, form, errors, 'transferErr'); return; }
    let savedId = null;
    let splitGap = false;
    let shared = false;
    const result = ctx.change((st) => {
      const trip = st.trips[st.activeTripId];
      const next = saveTransfer(trip, input, editing, m.rates, () => makeId());
      trip.transfers = next.transfers;
      trip.expenses = next.expenses;
      savedId = editing?.id ?? next.transfers[next.transfers.length - 1].id;
      const saved = next.transfers.find((x) => x.id === savedId);
      const linked = saved?.expenseId ? trip.expenses.find((x) => x.id === saved.expenseId) : null;
      splitGap = linked?.split?.mode === 'amount' && splitIssue(linked, peopleOf(trip))?.reason === 'amountMismatch';
      // 1.6.3: the price stays on this card only, because the budget already has the shared expense for it
      shared = !linked && Number.isInteger(saved?.priceMinor) && !!sharedTransferExpense(trip, saved);
    }, { now: true });
    ctx.toast(!result?.ok ? 'form.saveFailed' : splitGap ? 'transfer.savedSplitGap' : shared ? 'transfer.savedShared'
      : (input.price.trim() && input.ticket !== 'included' ? 'transfer.saved' : 'transfer.savedNoPrice'));
    opener = $(`#panel-transfers [data-action="transfer-edit"][data-id="${CSS.escape(String(savedId))}"]`) ?? opener;
    dlg.close();
  });

  const dlgDel = $('#dlg-transfer-delete');
  let deleting = null;
  wireDialog(dlgDel, () => { deleting = null; restore(); });
  $('[data-action="transfer-delete-confirm"]').addEventListener('click', () => {
    const id = deleting;
    if (!id) return;
    const withExpense = dlgDel.querySelector('[name="withExpense"]').checked;
    let docs = [];
    const result = ctx.change((st) => {
      const r = removeItemDocs(st.trips[st.activeTripId], 'transfers', id); // 1.3.9 PR 3: its document photo goes too
      docs = r.removed;
      st.trips[st.activeTripId] = r.trip;
      const trip = st.trips[st.activeTripId];
      const next = removeTransfer(trip, id, withExpense);
      trip.transfers = next.transfers;
      trip.expenses = next.expenses;
      trip.checkins = next.checkins; // 6.0d: a linked check-in stays, unlinked
    }, { now: true });
    ctx.toast(result?.ok ? 'transfer.deleted' : 'form.saveFailed');
    if (result?.ok) deleteDocFiles(docs);
    opener = panel.querySelector('[data-action="transfer-edit"]') ?? panel.querySelector('[data-action="transfer-add"]');
    dlgDel.close();
  });

  // ---------- Stage 9 PR 2: import a latisa-flights file, after a yes ----------
  const fileInput = $('#flights-import-file');
  const importError = $('[data-slot="flights-import-error"]');
  const dlgImport = $('#dlg-flights-import');
  const importYes = $('[data-action="flights-import-confirm"]');
  let pendingFlights = null;
  wireDialog(dlgImport, () => { pendingFlights = null; fileInput.value = ''; restore(); });
  const importOpts = (m) => ({ rates: m.rates, currencies: currenciesFor(m.rates), makeId: () => makeId() });
  fileInput.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    if (!file) return;
    let text;
    try { text = await file.text(); } catch { importError.textContent = t('flights.import.err.read'); fileInput.value = ''; return; }
    const parsed = parseFlightsFile(text);
    if (!parsed.ok) { importError.textContent = t(`flights.import.err.${parsed.error}`); fileInput.value = ''; return; }
    const preview = importFlights(ctx.trip(), parsed.flights, importOpts(moneyState(ctx))); // a dry run: nothing is saved
    pendingFlights = parsed.flights;
    $('[data-slot="flights-import-text"]').textContent = interpolate(t('flights.import.text'), { added: preview.added, dup: preview.duplicates.length, bad: preview.invalid.length });
    importYes.disabled = preview.added === 0;
    dlgImport.showModal();
    (preview.added ? importYes : dlgImport.querySelector('[data-close]')).focus();
  });
  importYes.addEventListener('click', () => {
    const flights = pendingFlights;
    if (!flights) return;
    pendingFlights = null; // a double tap imports once
    const m = moneyState(ctx);
    let added = 0;
    const result = ctx.change((st) => {
      const trip = st.trips[st.activeTripId];
      const r = importFlights(trip, flights, importOpts(m)); // against the saved trip, so a duplicate is never added
      trip.transfers = r.trip.transfers;
      trip.expenses = r.trip.expenses;
      added = r.added;
    }, { now: true });
    dlgImport.close();
    if (!result?.ok) { ctx.toast('form.saveFailed'); return; }
    if (added) ctx.toast('flights.import.done', { n: added }); else ctx.toast('flights.import.nothing');
  });

  // ---------- 1.7.3: flights from a pasted booking confirmation (preview, then the same import as the file) ----------
  const dlgPaste = $('#dlg-flights-paste');
  const pasteForm = dlgPaste.querySelector('form');
  const pasteResult = $('[data-slot="flights-paste-result"]');
  const pasteYes = $('[data-action="flights-paste-confirm"]');
  let pasteReady = null; // the complete flights found, as the flights file would hold them
  wireDialog(dlgPaste, () => { pasteReady = null; restore(); });
  const pasteCheck = () => {
    const found = parseBookingText(pasteForm['booking-text'].value).flights;
    const ok = found.filter((f) => !f.missing.length).map(({ missing, ...f }) => ({ ...f, status: 'planned' }));
    const preview = importFlights(ctx.trip(), ok, importOpts(moneyState(ctx))); // a dry run: nothing is saved
    const dupAt = new Set(preview.duplicates.map((d) => d.index)); // indexes in `ok`
    let okIndex = -1;
    const rows = found.map((f) => {
      if (!f.missing.length) okIndex += 1;
      const li = document.createElement('li');
      const route = f.from && f.to ? `${f.from} → ${f.to}` : '';
      const when = [f.date ? formatDate(f.date, ctx.fmtLocale, { day: '2-digit', month: '2-digit', year: 'numeric' }) : '', f.time].filter(Boolean).join(' ');
      const lineText = Object.assign(document.createElement('bdi'), { textContent: `${f.flightNo}: ${[route, when].filter(Boolean).join(', ')}` });
      lineText.dir = 'ltr'; // codes and times read left to right; the notes under it stay Hebrew
      li.append(lineText);
      if (f.missing.length) {
        li.className = 'paste-missing';
        li.append(document.createElement('br'), interpolate(t('flights.paste.missing'), { fields: f.missing.map((k) => t(`flights.paste.field.${k}`)).join(', ') }));
      } else if (dupAt.has(okIndex)) {
        li.className = 'paste-dup';
        li.append(document.createElement('br'), t('flights.paste.dup'));
      }
      return li;
    });
    const list = document.createElement('ul');
    list.className = 'paste-list';
    list.append(...rows);
    const summary = document.createElement('p');
    summary.textContent = found.length ? interpolate(t('flights.import.text'), { added: preview.added, dup: preview.duplicates.length, bad: found.length - ok.length }) : t('flights.paste.none');
    pasteResult.replaceChildren(summary, ...(found.length ? [list] : []));
    pasteReady = preview.added ? ok : null;
    pasteYes.disabled = !pasteReady;
  };
  $('[data-action="flights-paste-check"]').addEventListener('click', pasteCheck);
  pasteForm['booking-text'].addEventListener('input', () => { pasteReady = null; pasteYes.disabled = true; });
  pasteYes.addEventListener('click', () => {
    const flights = pasteReady;
    if (!flights) return;
    pasteReady = null; // a double tap adds once
    const m = moneyState(ctx);
    let added = 0;
    const result = ctx.change((st) => {
      const trip = st.trips[st.activeTripId];
      const r = importFlights(trip, flights, importOpts(m)); // against the saved trip, so a duplicate is never added
      trip.transfers = r.trip.transfers;
      trip.expenses = r.trip.expenses;
      added = r.added;
    }, { now: true });
    dlgPaste.close();
    if (!result?.ok) { ctx.toast('form.saveFailed'); return; }
    if (added) ctx.toast('flights.import.done', { n: added }); else ctx.toast('flights.import.nothing');
  });

  panel.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-action]');
    if (!btn) return;
    const { action, id } = btn.dataset;
    if (action === 'flights-import') { opener = btn; importError.textContent = ''; fileInput.click(); }
    if (action === 'flights-paste') {
      opener = btn;
      pasteForm.reset();
      pasteResult.replaceChildren();
      pasteYes.disabled = true;
      dlgPaste.showModal();
      pasteForm['booking-text'].focus();
    }
    if (action === 'transfer-add') open(null, btn);
    if (action === 'transfer-edit') open(list().find((x) => x.id === id), btn);
    if (action === 'transfer-delete') {
      const x = list().find((y) => y.id === id);
      opener = btn;
      deleting = id;
      $('[data-slot="transfer-delete-text"]').textContent = interpolate(t('transfer.delete.text'), { route: routeText(t, x) });
      const box = dlgDel.querySelector('[name="withExpense"]');
      box.checked = true;
      $('[data-slot="transfer-delete-expense"]').hidden = !x?.expenseId;
      dlgDel.showModal();
      dlgDel.querySelector('[data-close]').focus();
    }
  });
}
