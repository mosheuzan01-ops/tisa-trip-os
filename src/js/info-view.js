// Stage 11: country info and emergency (#/info, opened from home; the home tab stays lit). Data: core/info.js and
// data/info/<id>.json, cached by the service worker, so the screen works in airplane mode with no requests.
// Every detail shows its status: verified (with source and check date), given by the user, or "not verified yet".
// Calls use tel: links (they need a phone signal); maps open only on tap and only from a verified address (rule 5).
// Own class names and data attributes (rule 14). All copy from locales; the facts come only from the data file.
import { interpolate } from './core/i18n.js';
import {
  isShown, emergencyNumbers, telHref, mapLink, sourceOf, setNote, noteOf, NOTE_MAX, sosPhrases,
  cleanEmergencyContacts, addEmergencyContact, removeEmergencyContact, updateEmergencyContact,
} from './core/info.js';
import { copyText } from './places-view.js';
import { tipButton } from './tip.js';

const $ = (sel, root = document) => root.querySelector(sel);
const ICONS = './assets/icons.svg#';
const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};
const icon = (name) => `<svg class="icon" aria-hidden="true"><use href="${ICONS}${name}"/></svg>`;
const BADGE = { 'verified-official': 'is-verified', 'user-provided': 'is-user', unverified: 'is-pending' };
// Stage 12: the statuses that need explaining get an info button (core/tips.js).
const TIP_OF_STATUS = { 'user-provided': 'userProvided', unverified: 'unverified' };
const FIELD_ORDER = ['name', 'nameTh', 'address', 'addressTh', 'phone', 'hours', 'er', 'english', 'site', 'emergencyPhone', 'insurance', 'preapproval', 'payment'];

const pick = (v, locale) => (v && typeof v === 'object' ? v[locale] ?? v.he ?? v.en ?? '' : v ?? '');
const day = (iso, fmtLocale) => new Intl.DateTimeFormat(fmtLocale, { day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));
const byOrder = (a, b) => FIELD_ORDER.indexOf(a.key) - FIELD_ORDER.indexOf(b.key);

/** 1.3.4: a source link. It opens only when the user taps it (RULES.md rule 5); nothing is loaded in the background. */
function srcLink(url, text) {
  const a = el('a', 'info-src-url', text ?? url);
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  a.dir = 'auto';
  return a;
}

/** "Source: <title>. Checked on <date>." with a link to the page, or null when the source is unknown. */
function srcLine(ctx, key, cls = 'info-src', template = 'info.source') {
  const src = ctx.info.sources?.[key];
  if (!src?.url) return null;
  const p = el('p', cls);
  p.append(el('span', null, interpolate(ctx.t(template), { title: pick(src.title, ctx.locale), date: day(src.checkedAt, ctx.fmtLocale) })), ' ', srcLink(src.url));
  return p;
}

/** One detail: label, status, value (or how to check it), source and date, and its actions. */
function row(ctx, item, label, path) {
  const { t, locale, fmtLocale } = ctx;
  const li = el('li', 'info-row');
  li.dataset.infoKey = path;
  li.dataset.status = item.status;
  const top = el('div', 'info-row-top');
  top.append(el('span', 'info-label', label), el('span', `badge info-badge ${BADGE[item.status]}`, t(`info.status.${item.status}`)));
  if (TIP_OF_STATUS[item.status]) top.append(tipButton(t, TIP_OF_STATUS[item.status]));
  li.append(top);
  if (item.status === 'unverified') {
    li.append(el('p', 'info-how', pick(item.how, locale)));
    return li;
  }
  const value = el('p', `info-value info-value-${item.kind}`, pick(item.value, locale));
  if (item.kind !== 'text' || /[฀-๿]/.test(value.textContent)) value.dir = /[฀-๿]/.test(value.textContent) ? 'auto' : 'ltr';
  li.append(value);
  if (item.note) li.append(el('p', 'info-note-text muted', pick(item.note, locale)));
  const src = sourceOf(ctx.info, item);
  const meta = el('p', 'info-src');
  if (item.status === 'verified-official' && src) {
    meta.append(el('span', null, interpolate(t('info.source'), { title: pick(src.title, locale), date: day(item.checkedAt, fmtLocale) })), ' ', srcLink(src.url));
  } else meta.textContent = interpolate(t('info.userGiven'), { date: day(item.checkedAt, fmtLocale) });
  if (item.use) li.append(el('p', 'info-use', pick(item.use, locale)));
  li.append(meta);
  if (item.useSource && item.useSource !== item.source) {
    const more = srcLine(ctx, item.useSource, 'info-src', 'info.useSource');
    if (more) li.append(more);
  }
  const tel = telHref(item);
  if (tel || item.kind === 'phone' || item.kind === 'address') {
    const acts = el('div', 'info-acts');
    if (tel) {
      const call = el('a', 'btn btn-primary info-call');
      call.href = tel;
      call.innerHTML = `${icon('i-phone')}<span></span>`;
      call.querySelector('span').textContent = interpolate(t('info.call'), { n: `\u2066${item.value}\u2069` });
      acts.append(call);
    }
    const copy = el('button', 'btn btn-ghost info-copy');
    copy.type = 'button';
    copy.dataset.action = 'info-copy';
    copy.dataset.copy = pick(item.value, locale);
    copy.innerHTML = `${icon('i-copy')}<span></span>`;
    copy.querySelector('span').textContent = t('info.copy');
    copy.setAttribute('aria-label', interpolate(t('info.copyLabel'), { label }));
    acts.append(copy);
    li.append(acts);
  }
  return li;
}

/** The user's own note for a card (policy number, insurer line, remarks). Saved in the trip, so it is in the backup. */
function noteBox(ctx, key, labelText) {
  const { t } = ctx;
  const box = el('details', 'info-note');
  box.dataset.noteKey = key;
  const sum = el('summary', 'info-note-sum', t('info.note.title'));
  const field = el('label', 'field info-note-field');
  const area = el('textarea', 'info-note-input');
  area.maxLength = NOTE_MAX;
  area.rows = 3;
  area.dataset.noteFor = key;
  field.append(el('span', null, interpolate(t('info.note.label'), { name: labelText })), area);
  const save = el('button', 'btn btn-ghost info-note-save', t('info.note.save'));
  save.type = 'button';
  save.dataset.action = 'info-note-save';
  save.dataset.noteKey = key;
  box.append(sum, field, el('p', 'muted info-note-hint', t('info.note.hint')), save);
  return box;
}

/** A card: verified and user-given details first; details not verified yet folded under one line. */
function card(ctx, { key, title, sub, fields, badge, fold = false, open = false }) {
  const { t } = ctx;
  const c = el('article', 'card surface info-card');
  c.dataset.infoCard = key;
  const head = el('div', 'info-card-head');
  head.append(el('h3', 'info-card-title', title));
  if (badge) head.append(el('span', `badge info-prio ${badge.cls}`, badge.text));
  if (sub) head.append(el('p', 'muted info-card-sub', sub));
  c.append(head);
  const shown = (fields ?? []).filter(isShown).sort(byOrder);
  const ready = shown.filter((f) => f.status !== 'unverified');
  const pending = shown.filter((f) => f.status === 'unverified');
  if (ready.length) {
    const ul = el('ul', 'info-list');
    for (const f of ready) ul.append(row(ctx, f, t(`info.field.${f.key}`), `${key}.${f.key}`));
    c.append(ul);
  }
  if (pending.length) {
    const det = el('details', 'info-pending');
    if (open) det.open = true;
    det.append(el('summary', 'info-pending-sum', t('info.pending')));
    const ul = el('ul', 'info-list');
    for (const f of pending) ul.append(row(ctx, f, t(`info.field.${f.key}`), `${key}.${f.key}`));
    det.append(ul);
    c.append(det);
  }
  const map = mapLink(fields, ctx.config?.mapsSearchUrl);
  if (map) {
    const a = el('a', 'btn btn-ghost info-map', t('info.map'));
    a.href = map; a.target = '_blank'; a.rel = 'noopener noreferrer';
    c.append(a);
  }
  c.append(noteBox(ctx, key, title));
  return c;
}

function build(ctx) {
  const { t, locale, info } = ctx;
  const sos = $('[data-slot="info-sos"]');
  if (sos) {
    const nums = emergencyNumbers(info);
    sos.replaceChildren(...nums.map((x) => row(ctx, x, pick(x.label, locale) || x.value, `emergency.${x.key}`)));
  }
  const phrase = $('[data-slot="info-sos-phrase"]');
  if (phrase) {
    const items = sosPhrases(info);
    if (items.length) {
      phrase.hidden = false;
      phrase.replaceChildren(...items.map((x) => {
        const box = el('div', 'info-sos-phrase-item');
        box.append(el('p', 'info-sos-phrase-title', t('info.sos.phrase')));
        box.append(el('p', 'info-sos-phrase-th', pick(x.value?.th, locale) || x.value?.th || ''));
        const latin = pick(x.value?.latin, locale) || x.value?.latin;
        if (latin) box.append(el('p', 'muted info-sos-phrase-latin', latin));
        const he = pick(x.value?.he, locale) || x.value?.he;
        if (he) box.append(el('p', 'info-sos-phrase-he', he));
        return box;
      }));
    } else phrase.hidden = true;
  }
  const other = $('[data-slot="info-sos-other"]');
  if (other) {
    const rest = (info?.emergency ?? []).filter((x) => x.status === 'unverified' && isShown(x));
    other.hidden = !rest.length;
    if (rest.length) {
      const ul = other.querySelector('ul') || el('ul', 'info-list');
      ul.replaceChildren(...rest.map((x) => row(ctx, x, pick(x.label, locale) || x.key, `emergency.${x.key}`)));
      if (!other.contains(ul)) other.append(ul);
    }
  }
  const contacts = $('[data-slot="info-contacts"]');
  if (contacts) {
    contacts.replaceChildren(...(info?.contacts ?? []).filter((c) => isShown(c) || (c.fields ?? []).some(isShown)).map((c) => card(ctx, {
      key: c.key, title: pick(c.title, locale) || c.key, fields: c.fields,
    })));
  }
  const hospitals = $('[data-slot="info-hospitals"]');
  if (hospitals) {
    hospitals.replaceChildren(...(info?.hospitals?.list ?? []).map((h) => card(ctx, {
      key: h.key, title: pick(h.title, locale) || h.key, fields: h.fields,
      badge: h.priority === 'high' ? { cls: 'is-high', text: t('info.priority.high') } : null,
    })));
  }
  const insSlot = $('[data-slot="info-insurance"]');
  if (insSlot) {
    insSlot.replaceChildren(noteBox(ctx, 'insurance', t('info.insurance.title')));
    const insDetails = insSlot.querySelector('details');
    if (insDetails) insDetails.open = true;
  }
  renderMyContacts(ctx);
}

/** Own emergency contacts as separate cards: bold name title, phone below, gold dial like official numbers. */
function renderMyContacts(ctx) {
  const list = $('[data-slot="info-my-contacts"]');
  if (!list) return;
  const contacts = cleanEmergencyContacts(ctx.trip().info?.emergencyContacts);
  list.replaceChildren(...contacts.map((c, i) => {
    const card = el('article', 'card surface info-my-card');
    card.dataset.contactIndex = String(i);
    card.append(el('h3', 'info-card-title', c.name));
    const phone = el('p', 'info-value info-value-phone', c.phone);
    phone.dir = 'ltr';
    card.append(phone);
    const acts = el('div', 'info-acts');
    const call = el('a', 'btn btn-primary info-call');
    call.href = `tel:${c.phone.replace(/[^\d+]/g, '')}`;
    call.innerHTML = `${icon('i-phone')}<span></span>`;
    call.querySelector('span').textContent = interpolate(ctx.t('info.call'), { n: `\u2066${c.phone}\u2069` });
    const edit = el('button', 'btn btn-ghost', ctx.t('info.myContacts.edit'));
    edit.type = 'button';
    edit.dataset.action = 'info-contact-edit';
    edit.dataset.index = String(i);
    const rm = el('button', 'btn btn-ghost', ctx.t('info.myContacts.remove'));
    rm.type = 'button';
    rm.dataset.action = 'info-contact-remove';
    rm.dataset.index = String(i);
    acts.append(call, edit, rm);
    card.append(acts);
    return card;
  }));
}

function contactFormMode(panel, { editIndex = null, name = '', phone = '' } = {}) {
  const form = panel?.querySelector('[data-slot="info-add-contact"]');
  const nameEl = panel?.querySelector('[data-slot="info-contact-name"]');
  const phoneEl = panel?.querySelector('[data-slot="info-contact-phone"]');
  const save = panel?.querySelector('[data-slot="info-contact-save"]');
  const cancel = panel?.querySelector('[data-slot="info-contact-cancel"]');
  const title = panel?.querySelector('[data-slot="info-contact-form-title"]');
  if (!form || !nameEl || !phoneEl || !save) return;
  const editing = editIndex !== null && editIndex !== undefined && editIndex !== '';
  if (editing) form.dataset.editIndex = String(editIndex);
  else delete form.dataset.editIndex;
  nameEl.value = name;
  phoneEl.value = phone;
  if (save.dataset.labelAdd && save.dataset.labelSave) {
    save.textContent = editing ? save.dataset.labelSave : save.dataset.labelAdd;
  }
  if (title?.dataset.labelAdd && title.dataset.labelEdit) {
    title.textContent = editing ? title.dataset.labelEdit : title.dataset.labelAdd;
  }
  if (cancel) cancel.hidden = !editing;
}

export function renderInfo(ctx) {
  build(ctx);
}

export function setupInfo(ctx) {
  const panel = $('#panel-info');
  if (!panel) return;
  build(ctx);
  // Labels for add vs edit on the own-contacts form (filled once from i18n).
  const saveBtn = panel.querySelector('[data-slot="info-contact-save"]');
  const formTitle = panel.querySelector('[data-slot="info-contact-form-title"]');
  if (saveBtn) {
    saveBtn.dataset.labelAdd = ctx.t('info.myContacts.add');
    saveBtn.dataset.labelSave = ctx.t('info.myContacts.save');
  }
  if (formTitle) {
    formTitle.dataset.labelAdd = ctx.t('info.myContacts.addTitle');
    formTitle.dataset.labelEdit = ctx.t('info.myContacts.editTitle');
  }
  contactFormMode(panel);
  $('[data-action="home-emergency"]')?.addEventListener('click', () => ctx.go('info'));
  panel.addEventListener('click', (e) => {
    const b = e.target.closest('[data-action]');
    if (!b || !panel.contains(b)) return;
    if (b.dataset.action === 'info-copy') {
      copyText(b.dataset.copy || '');
      ctx.toast('info.copied');
    } else if (b.dataset.action === 'info-contact-save') {
      const name = panel.querySelector('[data-slot="info-contact-name"]');
      const phone = panel.querySelector('[data-slot="info-contact-phone"]');
      const form = panel.querySelector('[data-slot="info-add-contact"]');
      if (!name || !phone) return;
      const editRaw = form?.dataset.editIndex;
      const editing = editRaw !== undefined && editRaw !== '';
      const editIndex = editing ? Number(editRaw) : null;
      if (editing) {
        const before = cleanEmergencyContacts(ctx.trip().info?.emergencyContacts);
        const prev = before[editIndex];
        ctx.change((s) => { const trip = s.trips[s.activeTripId]; trip.info = updateEmergencyContact(trip.info, editIndex, name.value, phone.value); }, { now: true });
        const after = cleanEmergencyContacts(ctx.trip().info?.emergencyContacts);
        const changed = prev && after[editIndex] && (after[editIndex].name !== prev.name || after[editIndex].phone !== prev.phone);
        if (changed) { contactFormMode(panel); ctx.toast('info.myContacts.saved'); }
        else ctx.toast('info.myContacts.bad');
      } else {
        const before = cleanEmergencyContacts(ctx.trip().info?.emergencyContacts).length;
        ctx.change((s) => { const trip = s.trips[s.activeTripId]; trip.info = addEmergencyContact(trip.info, name.value, phone.value); }, { now: true });
        const after = cleanEmergencyContacts(ctx.trip().info?.emergencyContacts).length;
        if (after > before) { contactFormMode(panel); ctx.toast('info.myContacts.saved'); }
        else ctx.toast('info.myContacts.bad');
      }
      renderMyContacts(ctx);
    } else if (b.dataset.action === 'info-contact-edit') {
      const contacts = cleanEmergencyContacts(ctx.trip().info?.emergencyContacts);
      const c = contacts[Number(b.dataset.index)];
      if (!c) return;
      contactFormMode(panel, { editIndex: Number(b.dataset.index), name: c.name, phone: c.phone });
      panel.querySelector('[data-slot="info-contact-name"]')?.focus();
    } else if (b.dataset.action === 'info-contact-cancel') {
      contactFormMode(panel);
    } else if (b.dataset.action === 'info-contact-remove') {
      ctx.change((s) => { const trip = s.trips[s.activeTripId]; trip.info = removeEmergencyContact(trip.info, Number(b.dataset.index)); }, { now: true });
      const form = panel.querySelector('[data-slot="info-add-contact"]');
      if (form?.dataset.editIndex !== undefined) contactFormMode(panel);
      renderMyContacts(ctx);
    } else if (b.dataset.action === 'info-note-save') {
      const key = b.dataset.noteKey;
      const area = panel.querySelector(`[data-note-for="${key}"]`);
      const res = ctx.change((s) => { const trip = s.trips[s.activeTripId]; trip.info = setNote(trip.info, key, area.value); }, { now: true });
      area.value = noteOf(ctx.trip().info, key);
      ctx.toast(res?.ok === false ? 'form.saveFailed' : 'info.note.saved');
    }
  });
}
