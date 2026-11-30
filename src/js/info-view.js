// Stage 11: country info and emergency (#/info, opened from home; the home tab stays lit). Data: core/info.js and
// data/info/<id>.json, cached by the service worker, so the screen works in airplane mode with no requests.
// Every detail shows its status: verified (with source and check date), given by the user, or "not verified yet".
// Calls use tel: links (they need a phone signal); maps open only on tap and only from a verified address (rule 5).
// Own class names and data attributes (rule 14). All copy from locales; the facts come only from the data file.
import { interpolate } from './core/i18n.js';
import {
  isShown, emergencyNumbers, telHref, mapLink, sourceOf, setNote, noteOf, NOTE_MAX, CONDUCT_GROUPS, phraseItems, particleItems, conductByGroup,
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
  c.append(head);
  if (sub) c.append(el('p', 'muted info-card-sub', sub));
  const shown = fields.filter(isShown).sort(byOrder);
  const done = shown.filter((f) => f.status !== 'unverified');
  const pending = shown.filter((f) => f.status === 'unverified');
  const label = (f) => t(`info.field.${f.key}`);
  // Hospitals fold to keep the screen short: the call button stays outside; details, sources and notes open on tap.
  let host = c;
  if (fold) {
    const tel = telHref(fields.find((f) => f.key === 'phone'));
    if (tel) {
      const call = el('a', 'btn btn-primary info-call info-quick-call');
      call.href = tel;
      call.innerHTML = `${icon('i-phone')}<span></span>`;
      call.querySelector('span').textContent = interpolate(t('info.call'), { n: `\u2066${fields.find((f) => f.key === 'phone').value}\u2069` });
      c.append(call);
    }
    host = el('details', 'info-fold');
    host.open = open;
    host.append(el('summary', 'info-fold-sum', t('info.details')));
    c.append(host);
  }
  if (done.length) {
    const ul = el('ul', 'info-list');
    for (const f of done) ul.append(row(ctx, f, label(f), `${key}.${f.key}`));
    host.append(ul);
  }
  const map = mapLink(fields, ctx.config.mapsSearchUrl);
  if (map) {
    const b = el('button', 'btn btn-ghost info-map');
    b.type = 'button';
    b.dataset.action = 'info-map';
    b.dataset.url = map;
    b.innerHTML = `${icon('i-pin')}<span></span>`;
    b.querySelector('span').textContent = t('info.map');
    host.append(b);
  }
  if (pending.length) {
    const d = el('details', 'info-pending');
    d.append(el('summary', 'info-pending-sum', interpolate(t('info.pending'), { n: pending.length })));
    const ul = el('ul', 'info-list');
    for (const f of pending) ul.append(row(ctx, f, label(f), `${key}.${f.key}`));
    d.append(ul);
    host.append(d);
  }
  host.append(noteBox(ctx, key, title));
  return c;
}

/** 1.3.4: one Thai phrase or polite particle: Thai script (copy on tap), Latin, approximate Hebrew sound, meaning, when to
 *  use it, the phrase source (TAT) and the language check (Wiktionary, a community dictionary, never shown as official). */
function phraseCard(ctx, x) {
  const { t, locale, fmtLocale, info } = ctx;
  const c = el('li', 'card surface info-phrase');
  c.dataset.phraseKey = x.key;
  const th = el('p', 'info-thai', x.value.th);
  th.lang = 'th';
  th.dir = 'ltr';
  const latin = el('p', 'info-latin', x.value.latin);
  latin.lang = 'th-Latn';
  latin.dir = 'ltr';
  const head = el('div', 'info-phrase-head');
  head.append(el('p', 'info-phrase-meaning', pick(x.meaning, locale)));
  const copy = el('button', 'btn btn-ghost info-copy info-phrase-copy');
  copy.type = 'button';
  copy.dataset.action = 'info-copy';
  copy.dataset.copy = x.value.th;
  copy.innerHTML = `${icon('i-copy')}<span></span>`;
  copy.querySelector('span').textContent = t('info.phrase.copy');
  copy.setAttribute('aria-label', interpolate(t('info.phrase.copyLabel'), { meaning: pick(x.meaning, locale) }));
  head.append(copy);
  c.append(head, th, latin, el('p', 'info-sound', interpolate(t('info.phrase.sound'), { he: x.value.he })), el('p', 'info-use', pick(x.when, locale)));
  const src = el('div', 'info-phrase-src');
  if (x.source !== x.langSources?.[0]) {
    const own = srcLine(ctx, x.source);
    if (own) src.append(own);
  }
  const lang = el('p', 'info-src info-lang');
  lang.append(el('span', null, interpolate(t('info.lang'), { date: day(x.checkedAt, fmtLocale) })), ' ');
  (x.langSources ?? []).forEach((k, i) => {
    const s = info.sources?.[k];
    if (!s?.url) return;
    if (i) lang.append(', ');
    const a = srcLink(s.url, decodeURIComponent(s.url.split('/wiki/')[1] ?? s.url));
    a.lang = 'th';
    lang.append(a);
  });
  src.append(lang);
  c.append(src);
  return c;
}

/** 1.3.4: one conduct rule with its label (law, site rule, custom, advice, foreign government warning) and its source. */
function ruleRow(ctx, x) {
  const { t, locale } = ctx;
  const li = el('li', 'info-row info-rule');
  li.dataset.conductKey = x.key;
  li.dataset.type = x.type;
  li.dataset.status = x.status;
  li.append(el('span', `badge info-type is-${x.type}`, t(`info.type.${x.type}`)), el('p', 'info-value', pick(x.value, locale)));
  if (x.note) li.append(el('p', 'info-note-text info-rule-note', pick(x.note, locale)));
  const src = srcLine(ctx, x.source);
  if (src) li.append(src);
  return li;
}

/** 1.3.4: the guide: polite particles, the 10 phrases, then conduct rules by topic. Only parts that are not hidden. */
function guide(ctx) {
  const { t, locale, info } = ctx;
  const out = [];
  const phrases = phraseItems(info);
  const particles = particleItems(info);
  if (phrases.length || particles.length) {
    const sec = el('section', 'info-guide info-phrases');
    sec.setAttribute('aria-labelledby', 'info-phrases-title');
    const h = el('h3', 'info-guide-title', t('info.phrases.title'));
    h.id = 'info-phrases-title';
    sec.append(h);
    if (info.phrases.lead) sec.append(el('p', 'muted info-guide-lead', pick(info.phrases.lead, locale)));
    if (particles.length) {
      const hp = el('h4', 'info-sub-title', t('info.particles.title'));
      sec.append(hp);
      if (info.phrases.particlesNote) sec.append(el('p', 'muted info-guide-lead', pick(info.phrases.particlesNote, locale)));
      const ul = el('ul', 'info-phrase-list');
      ul.dataset.list = 'particles';
      ul.append(...particles.map((x) => phraseCard(ctx, x)));
      sec.append(ul);
    }
    if (phrases.length) {
      sec.append(el('h4', 'info-sub-title', t('info.phrases.list')));
      const ul = el('ul', 'info-phrase-list');
      ul.dataset.list = 'phrases';
      ul.append(...phrases.map((x) => phraseCard(ctx, x)));
      sec.append(ul);
    }
    out.push(sec);
  }
  const groups = conductByGroup(info);
  if (CONDUCT_GROUPS.some((g) => groups[g].length)) {
    const sec = el('section', 'info-guide info-conduct');
    sec.setAttribute('aria-labelledby', 'info-conduct-title');
    const h = el('h3', 'info-guide-title', t('info.conduct.title'));
    h.id = 'info-conduct-title';
    sec.append(h);
    if (info.conduct.lead) sec.append(el('p', 'muted info-guide-lead', pick(info.conduct.lead, locale)));
    for (const g of CONDUCT_GROUPS) {
      if (!groups[g].length) continue;
      const card = el('article', 'card surface info-card info-conduct-group');
      card.dataset.conductGroup = g;
      card.append(el('h4', 'info-card-title', t(`info.conduct.group.${g}`)));
      const ul = el('ul', 'info-list');
      ul.append(...groups[g].map((x) => ruleRow(ctx, x)));
      card.append(ul);
      sec.append(card);
    }
    out.push(sec);
  }
  return out;
}

function build(ctx) {
  const { t, locale, info } = ctx;
  const sos = $('[data-slot="info-sos"]');
  const err = $('[data-slot="info-error"]');
  err.hidden = !!info;
  if (!info) return;
  sos.replaceChildren(...emergencyNumbers(info).map((x) => row(ctx, x, pick(x.label, locale), `emergency.${x.key}`)));
  // Emergency numbers that are not verified are never in the emergency list; if any, they wait below with their status.
  const others = info.emergency.filter((x) => isShown(x) && !emergencyNumbers(info).includes(x));
  const rest = $('[data-slot="info-sos-other"]');
  rest.hidden = others.length === 0;
  rest.querySelector('ul').replaceChildren(...others.map((x) => row(ctx, x, pick(x.label, locale), `emergency.${x.key}`)));

  $('[data-slot="info-contacts"]').replaceChildren(...info.contacts.map((c) => card(ctx, { key: c.key, title: pick(c.title, locale), fields: c.fields })));
  $('[data-slot="info-draft"]').textContent = info.hospitals.draft ? pick(info.hospitals.draftNote, locale) : '';
  $('[data-slot="info-draft"]').hidden = !info.hospitals.draft;
  const prio = { high: 'is-high', normal: 'is-normal', low: 'is-low' };
  $('[data-slot="info-hospitals"]').replaceChildren(...info.hospitals.list.map((h) => {
    const name = h.fields.find((f) => f.key === 'name' && f.status === 'verified-official');
    return card(ctx, {
      key: `hospital-${h.key}`, title: pick(h.area, locale), sub: name ? pick(name.value, locale) : t('info.noName'), fields: h.fields,
      badge: { cls: prio[h.priority], text: t(`info.priority.${h.priority}`) }, fold: true, open: h.priority === 'high',
    });
  }));
  $('[data-slot="info-insurance"]').replaceChildren(noteBox(ctx, 'insurance', t('info.insurance.title')));
  $('[data-slot="info-insurance"] details').open = true;
  const hiddenNotes = ['phrases', 'conduct'].filter((p) => info[p]?.status === 'hidden').map((p) => el('p', 'muted', pick(info[p].note, locale)));
  $('[data-slot="info-more"]').replaceChildren(...hiddenNotes, ...guide(ctx));
  $('[data-slot="info-checked"]').textContent = interpolate(t('info.checkedAll'), { date: day(info.checkedAt, ctx.fmtLocale) });
}

export function renderInfo(ctx) {
  const panel = $('#panel-info');
  if (!panel || !ctx.info) return;
  const trip = ctx.trip();
  for (const area of panel.querySelectorAll('[data-note-for]')) {
    if (document.activeElement === area) continue; // never overwrite what the user is typing
    area.value = noteOf(trip.info, area.dataset.noteFor);
  }
}

export function setupInfo(ctx) {
  const panel = $('#panel-info');
  if (!panel) return;
  build(ctx);
  $('[data-action="home-emergency"]')?.addEventListener('click', () => ctx.go('info'));
  panel.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-action]');
    if (!b) return;
    if (b.dataset.action === 'info-copy') {
      ctx.toast(await copyText(b.dataset.copy) ? 'info.copied' : 'info.copyFailed');
    } else if (b.dataset.action === 'info-map') {
      if (navigator.onLine === false) ctx.toast('place.map.offline');
      window.open(b.dataset.url, '_blank', 'noopener');
    } else if (b.dataset.action === 'info-note-save') {
      const key = b.dataset.noteKey;
      const area = panel.querySelector(`[data-note-for="${key}"]`);
      const res = ctx.change((s) => { const trip = s.trips[s.activeTripId]; trip.info = setNote(trip.info, key, area.value); }, { now: true });
      area.value = noteOf(ctx.trip().info, key);
      ctx.toast(res?.ok === false ? 'form.saveFailed' : 'info.note.saved');
    }
  });
}
