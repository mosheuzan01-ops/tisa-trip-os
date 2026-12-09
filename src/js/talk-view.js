// 1.3.9 PR 2 (owner, 2026-12-05): the Travel Talk tile (variation 2, "Velvet"). One tile in the page; this view puts it
// in the home slot (the default, above the four shortcuts) or in the Tools tab, by settings.travelTalkPlace. Only the
// pin button moves it; nothing moves it on its own. PR 4: the screen itself (#/talk), below.
import { talkPlace, otherTalkPlace } from './core/talk-place.js';
import { interpolate } from './core/i18n.js';
import { declaration, readySentences, stayWarnings, entryFlights } from './core/talk.js';
import { updateEntry, isValidEntry, emptyEntry } from './core/trip-docs.js';
import { talkPhrasesByTopic, TALK_TOPICS, sourceOf, sourceRefs, conductByGroup, CONDUCT_GROUPS } from './core/info.js';
import { copyText } from './places-view.js';
import { docLine, fillDocThumbs } from './doc-view.js';

const $ = (sel, root = document) => root.querySelector(sel);

/** Put the tile where it belongs and label its pin for the move it will make. The #/talk screen lights the tab the
 *  tile lives in (SCREENS.talk.tab), so Back and the tab bar agree with what the user sees. */
export function renderTalk(ctx) {
  const tile = $('[data-slot="talk-tile"]');
  if (!tile) return;
  const place = talkPlace(ctx.state);
  const slot = $(`[data-slot="talk-${place}"]`);
  if (slot && tile.parentElement !== slot) slot.append(tile);
  tile.dataset.place = place;
  const key = place === 'home' ? 'talk.toTools' : 'talk.toHome';
  const pin = $('[data-action="talk-pin"]', tile);
  const label = ctx.t(key);
  if (pin.getAttribute('aria-label') !== label) {
    pin.dataset.i18nLabel = key;
    pin.setAttribute('aria-label', label);
    pin.title = label;
  }
  if (ctx.screens?.talk) ctx.screens.talk.tab = place;
  if (screenReady) renderTalkScreen(ctx);
}

export function setupTalk(ctx) {
  const tile = $('[data-slot="talk-tile"]');
  if (!tile) return;
  $('[data-action="talk-pin"]', tile).addEventListener('click', () => {
    const next = otherTalkPlace(talkPlace(ctx.state));
    ctx.change((s) => { s.settings.travelTalkPlace = next; }, { now: true });
    // The tile has left this screen: keep the keyboard on this screen's heading, and say where the tile went.
    const heading = $(next === 'tools' ? '#tools-title' : '#tools-tab-title');
    if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
    ctx.toast(next === 'tools' ? 'talk.movedTools' : 'talk.movedHome');
  });
  renderTalk(ctx);
}

// ---------------------------------------------------------------------------------------------------------------------
// 1.3.9 PR 4 (owner, 2026-12-05): the Travel Talk screen (#/talk). Logic: core/talk.js (border control) and
// core/info.js (Thai phrases by topic). The English sentences are fixed text for the officer; everything else is in the
// app language, for the user only. Sound comes only from the user's own recordings (audio-view.js, PR 5): Thai is never
// read by the browser (owner).

const ICON = (name) => `<svg class="icon" aria-hidden="true"><use href="./assets/icons.svg#${name}"/></svg>`;
const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};
const en = (tag, className, text) => {
  const node = el(tag, className, text);
  node.lang = 'en';
  node.dir = 'ltr';
  return node;
};
// Thai and Latin lines keep the page direction (they line up with the Hebrew); their own letters run left to right.
const thai = (tag, className, text) => {
  const node = el(tag, className, text);
  node.lang = 'th';
  return node;
};
const pick = (v, locale) => (v && typeof v === 'object' ? v[locale] ?? v.he ?? v.en ?? '' : v ?? '');
const day = (iso, fmtLocale) => new Intl.DateTimeFormat(fmtLocale, { day: 'numeric', month: 'numeric', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${iso}T00:00:00Z`));
const srcLink = (url, text) => {
  const a = el('a', 'info-src-url', text);
  a.href = url;
  a.target = '_blank';
  a.rel = 'noopener noreferrer';
  return a;
};
let screenReady = false; // set once the screen's events are wired (setupTalkScreen)
let workOk = false; // "the sentence is true for me": asked again each time the app opens (nothing is stored)

const entryOf = (trip) => (isValidEntry(trip?.entry) ? trip.entry : emptyEntry());
/** An empty recording slot; audio-view.js draws its buttons (record, play, again, delete). */
const recSlot = (key, name, kind = 'talk') => {
  const d = el('div', 'rec');
  d.dataset.recKey = key;
  d.dataset.recName = name;
  d.dataset.recKind = kind;
  return d;
};
const flightName = (f) => [f.flightNo, `${f.from} - ${f.to}`].filter(Boolean).join(' · ');

function renderSay(ctx, trip) {
  const { t, fmtLocale } = ctx;
  const host = $('[data-slot="talk-declaration"]');
  const text = ctx.info?.talk;
  const d = declaration(trip, text);
  host.replaceChildren();
  if (d.ok) {
    const block = el('div', 'talk-declare-block');
    block.dataset.playKey = 'talk:declaration';
    block.append(en('p', 'talk-en talk-declare', d.text), recSlot('talk:declaration', t('talk.say.title')));
    host.append(block);
    const exit = entryFlights(trip).exit;
    const from = el('p', 'muted talk-from');
    const [before, after] = t('talk.say.from').split('{flight}');
    const flight = document.createElement('bdi');
    flight.textContent = flightName(exit);
    from.append(before, flight, interpolate(after, { date: day(exit.date, fmtLocale) }));
    host.append(from);
  } else {
    const box = el('div', 'talk-task');
    box.append(el('p', null, t('talk.say.noExit')));
    const go = el('button', 'btn btn-ghost talk-go');
    go.type = 'button';
    go.dataset.action = 'talk-go-flights';
    go.innerHTML = ICON('i-plane');
    go.append(el('span', null, t('talk.say.toFlights')));
    box.append(go);
    host.append(box);
  }
  const ul = $('[data-slot="talk-lines"]');
  ul.replaceChildren(...readySentences(trip, text).map((s) => {
    const li = el('li', 'talk-line');
    li.dataset.line = s.key;
    li.dataset.playKey = `talk:${s.key}`;
    li.append(en('p', 'talk-en talk-en-sm', s.text));
    if (s.doc) {
      const b = el('button', 'btn btn-ghost talk-doc');
      b.type = 'button';
      b.dataset.action = 'talk-show-doc';
      b.dataset.target = JSON.stringify(s.doc);
      b.innerHTML = ICON('i-image');
      b.append(el('span', null, t(`talk.doc.${s.key}`)));
      li.append(b);
    }
    li.append(recSlot(`talk:${s.key}`, s.text));
    return li;
  }));
  const polite = $('[data-slot="talk-polite"]');
  if (!polite.childElementCount && Array.isArray(text?.politeEnd)) {
    polite.append(el('h3', 'info-sub-title', t('talk.polite.title')));
    const list = el('ul', 'talk-polite-list');
    for (const p of text.politeEnd) {
      const li = el('li', 'talk-polite-row');
      li.append(thai('span', 'talk-thai-sm', p.th), el('span', 'talk-sound', p.he), el('span', 'muted', t(`talk.polite.${p.who}`)), recSlot(`talk:polite-${p.who}`, `${p.he} (${t(`talk.polite.${p.who}`)})`));
      list.append(li);
    }
    polite.append(list, el('p', 'muted talk-small', t('talk.polite.note')));
  }
}

function renderWarns(ctx, trip) {
  const { t, info, fmtLocale } = ctx;
  const limit = info?.entry?.stayLimit ?? null;
  const host = $('[data-slot="talk-warns"]');
  host.replaceChildren(...stayWarnings(trip, limit).map((w) => {
    const c = el('div', 'card talk-warn');
    c.dataset.warn = w.key;
    const p = el('p', 'talk-warn-text');
    p.innerHTML = ICON('i-info');
    p.append(el('span', null, interpolate(t(`talk.warn.${w.key}`), { nights: w.nights, days: w.days })));
    c.append(p);
    if (w.key === 'overExemption') {
      const s = info.sources?.[limit.sources?.[0]];
      if (s?.url) {
        const line = el('p', 'info-src');
        line.append(el('span', null, interpolate(t('talk.warn.source'), { date: day(limit.checkedAt, fmtLocale) })), ' ', srcLink(s.url, pick(s.title, ctx.locale)));
        c.append(line);
      }
    }
    return c;
  }));
}

function renderEntry(ctx, trip) {
  const { t, info, fmtLocale, locale } = ctx;
  const e = entryOf(trip);
  const panel = $('#talk-border');
  for (const r of panel.querySelectorAll('input[name="talk-status"]')) r.checked = r.value === e.status;
  $('[data-slot="talk-visa"]').hidden = e.status !== 'visa';
  const setVal = (name, v) => {
    const input = panel.querySelector(`input[name="${name}"]`);
    if (document.activeElement !== input) input.value = v ?? '';
  };
  setVal('talk-visa-until', e.visaValidUntil);
  setVal('talk-admitted', e.admittedUntil);
  panel.querySelector('input[name="talk-tdac"]').checked = e.tdacConfirmed;
  const rule = $('[data-slot="talk-rule"]');
  rule.replaceChildren();
  if (e.status === 'exempt') {
    const item = (info?.entry?.items ?? []).find((x) => x.key === 'exemption-30' && x.status === 'verified-official');
    if (item) {
      rule.append(el('span', null, pick(item.value, locale)));
      const s = sourceOf(info, item);
      if (s?.url) {
        const line = el('span', 'info-src talk-rule-src');
        line.append(el('span', null, interpolate(t('talk.warn.source'), { date: day(item.checkedAt, fmtLocale) })), ' ', srcLink(s.url, pick(s.title, locale)));
        rule.append(line);
      }
    }
  }
  if (e.status === 'visa') rule.textContent = t('talk.status.visaNote');
  rule.hidden = !rule.childNodes.length;
  $('[data-slot="talk-visa-doc"]').replaceChildren(docLine(ctx, { entry: 'visa' }, t('talk.doc.visa')));
  $('[data-slot="talk-tdac-doc"]').replaceChildren(docLine(ctx, { entry: 'tdac' }, t('talk.doc.tdac')));
  fillDocThumbs(ctx, panel);
}

// Source kinds: an official one (government, tourism authority, organization), a community dictionary (Wiktionary), or
// 1.4.9 a travel guide, published dictionary or university language centre (never shown as official).
const OFFICIAL = ['government', 'tourism-authority', 'organization'];
const srcLabel = (type) => (OFFICIAL.includes(type) ? 'talk.src.official' : type === 'community-dictionary' ? 'talk.src.community' : 'talk.src.dict');

/** The source line of a phrase: its kind and date, then every source; one with no https page is plain text (1.4.9). */
function phraseSources(ctx, x) {
  const { t, info, locale, fmtLocale } = ctx;
  const src = el('p', 'info-src talk-src');
  src.append(el('span', null, interpolate(t(srcLabel(info.sources?.[x.source]?.type)), { date: day(x.checkedAt, fmtLocale) })), ' ');
  // Short link names: the line before already says what kind of source it is.
  sourceRefs(info, x).forEach((s, i) => {
    if (i) src.append(', ');
    if (s.linkless) { const plain = el('bdi', 'talk-src-plain', s.site); src.append(plain); return; }
    // A Latin name drops its Hebrew gloss in brackets ("Culture Trip (מדריך נסיעות)" -> "Culture Trip"); the line says the kind.
    const name = pick(s.title, locale).split(':')[0];
    const a = srcLink(s.url, s.type === 'community-dictionary' ? `Wiktionary: ${decodeURIComponent(s.url.split('/wiki/')[1] ?? '').replace(/_/g, ' ')}`
      : /^[A-Za-z]/.test(name) ? name.replace(/\s*\([^)]*\)\s*$/, '') : name);
    a.dir = 'auto';
    src.append(a);
  });
  return src;
}

/** One phrase: Thai, sound, Latin, meaning, when to use it, its note, copy, the recording, and its sources. */
function phraseItem(ctx, x) {
  const { t, locale } = ctx;
  const li = el('li', 'talk-phrase');
  li.dataset.phraseKey = x.key;
  li.append(thai('p', 'talk-thai', x.value.th), el('p', 'talk-sound', x.value.he));
  const latin = el('p', 'talk-latin', x.value.latin);
  latin.lang = 'th-Latn';
  li.append(latin, el('p', 'talk-meaning', pick(x.meaning, locale)));
  if (x.when) li.append(el('p', 'talk-use', pick(x.when, locale))); // 1.4.9: was shown only in "מידע וחירום"
  if (x.note) li.append(el('p', 'talk-note', pick(x.note, locale)));
  if (x.verify === 'words') li.append(el('p', 'talk-verify', t('talk.verify.words')));
  const acts = el('div', 'talk-phrase-acts');
  const copy = el('button', 'btn btn-ghost talk-copy');
  copy.type = 'button';
  copy.dataset.action = 'talk-copy';
  copy.dataset.copy = x.value.th;
  copy.innerHTML = `${ICON('i-copy')}<span></span>`;
  copy.querySelector('span').textContent = t('talk.copy');
  copy.setAttribute('aria-label', interpolate(t('talk.copyLabel'), { meaning: pick(x.meaning, locale) }));
  acts.append(copy);
  li.append(acts, recSlot(`phrase:${x.key}`, pick(x.meaning, locale), 'phrase'), phraseSources(ctx, x));
  return li;
}

function renderThai(ctx) {
  const { t, info, locale } = ctx;
  const host = $('[data-slot="talk-topics"]');
  if (!host || host.childElementCount || !info) return;
  // 1.4.9: the note that stood above the phrases in "מידע וחירום" (spelling check). Its particle note is in talk.thai.lead.
  for (const k of ['lead']) if (info.phrases?.[k]) host.append(el('p', 'muted talk-guide-lead', pick(info.phrases[k], locale)));
  const by = talkPhrasesByTopic(info);
  for (const topic of TALK_TOPICS) {
    if (!by[topic].length) continue;
    const d = el('details', 'card surface fold talk-topic');
    d.dataset.topic = topic;
    const sum = el('summary', 'fold-head');
    sum.append(el('h2', null, t(`talk.topic.${topic}`)), el('span', 'fold-sub', interpolate(t('talk.topic.count'), { n: by[topic].length })));
    const ul = el('ul', 'talk-phrases');
    ul.append(...by[topic].map((x) => phraseItem(ctx, x)));
    d.append(sum, ul);
    host.append(d);
  }
}

/** 1.4.9 (owner): the conduct rules, moved from "מידע וחירום": by topic, each with its label (law, site rule, custom,
 *  advice, foreign government warning) and its source with the date it was checked. */
function renderConduct(ctx) {
  const { t, info, locale, fmtLocale } = ctx;
  const host = $('[data-slot="talk-conduct"]');
  if (!host || host.childElementCount || !info) return;
  if (info.conduct?.lead) host.append(el('p', 'muted talk-guide-lead', pick(info.conduct.lead, locale)));
  const groups = conductByGroup(info);
  for (const g of CONDUCT_GROUPS) {
    if (!groups[g].length) continue;
    const card = el('section', 'card surface talk-conduct-group');
    card.dataset.conductGroup = g;
    card.append(el('h2', 'tool-title', t(`info.conduct.group.${g}`)));
    const ul = el('ul', 'talk-rules');
    ul.append(...groups[g].map((x) => {
      const li = el('li', 'talk-rule-row');
      li.dataset.conductKey = x.key;
      li.dataset.type = x.type;
      li.append(el('span', `badge info-type is-${x.type}`, t(`info.type.${x.type}`)), el('p', 'talk-rule-text', pick(x.value, locale)));
      if (x.note) li.append(el('p', 'talk-rule-note', pick(x.note, locale)));
      const s = sourceOf(info, x);
      if (s?.url) {
        const line = el('p', 'info-src talk-src');
        line.append(el('span', null, interpolate(t('info.source'), { title: pick(s.title, locale), date: day(s.checkedAt, fmtLocale) })), ' ');
        const a = srcLink(s.url, s.url); // the address itself, as "מידע וחירום" showed it
        a.dir = 'auto';
        line.append(a);
        li.append(line);
      }
      return li;
    }));
    card.append(ul);
    host.append(card);
  }
}

/** Draw the parts of the Travel Talk screen that follow the data. */
export function renderTalkScreen(ctx) {
  if (!$('#panel-talk')) return;
  const trip = ctx.trip();
  renderSay(ctx, trip);
  renderWarns(ctx, trip);
  renderEntry(ctx, trip);
  renderThai(ctx);
  renderConduct(ctx);
  const work = $('[data-slot="talk-work-text"]');
  work.textContent = ctx.info?.talk?.work ?? '';
  work.hidden = !workOk;
  $('[data-slot="talk-work-rec"]').hidden = !workOk;
  $('input[name="talk-work-ok"]').checked = workOk;
  $('[data-slot="talk-ext-text"]').textContent = ctx.info?.talk?.extension ?? '';
  for (const k of ['work', 'extension']) $(`[data-rec-key="talk:${k}"]`).dataset.recName = ctx.info?.talk?.[k] ?? '';
  ctx.fillRec?.($('#panel-talk')); // 1.3.9 PR 5: the recording buttons
}

function selectTab(name, { focus = false } = {}) {
  for (const b of document.querySelectorAll('[data-talk-tab]')) {
    const on = b.dataset.talkTab === name;
    b.setAttribute('aria-selected', String(on));
    b.tabIndex = on ? 0 : -1;
    $(`#${b.getAttribute('aria-controls')}`).hidden = !on;
    if (on && focus) b.focus();
  }
}

/** The screen's events. The tile on home always opens on "border control". */
export function setupTalkScreen(ctx) {
  const panel = $('#panel-talk');
  if (!panel) return;
  const tabs = [...panel.querySelectorAll('[data-talk-tab]')];
  for (const b of tabs) {
    b.addEventListener('click', () => selectTab(b.dataset.talkTab));
    b.addEventListener('keydown', (e) => {
      const i = tabs.indexOf(b);
      const rtl = document.documentElement.dir === 'rtl';
      const step = { ArrowLeft: rtl ? 1 : -1, ArrowRight: rtl ? -1 : 1 }[e.key];
      let next = null;
      if (step) next = tabs[(i + step + tabs.length) % tabs.length];
      else if (e.key === 'Home') next = tabs[0];
      else if (e.key === 'End') next = tabs[tabs.length - 1];
      if (!next) return;
      e.preventDefault();
      selectTab(next.dataset.talkTab, { focus: true });
    });
  }
  for (const open of document.querySelectorAll('[data-go="talk"]')) open.addEventListener('click', () => selectTab('border'));
  // 1.4.9: "מידע וחירום" opens Travel Talk on the Thai tab (data-talk-open names the tab).
  for (const open of document.querySelectorAll('[data-talk-open]')) open.addEventListener('click', () => selectTab(open.dataset.talkOpen));

  const edit = (input) => {
    const result = ctx.change((s) => { s.trips[s.activeTripId] = updateEntry(s.trips[s.activeTripId], input); }, { now: true });
    if (result && !result.ok) ctx.toast('form.saveFailed');
  };
  panel.addEventListener('change', (e) => {
    const x = e.target;
    if (x.name === 'talk-status') edit({ status: x.value });
    if (x.name === 'talk-visa-until') edit({ visaValidUntil: x.value });
    if (x.name === 'talk-admitted') edit({ admittedUntil: x.value });
    if (x.name === 'talk-tdac') edit({ tdacConfirmed: x.checked });
    if (x.name === 'talk-work-ok') { workOk = x.checked; renderTalkScreen(ctx); }
  });
  panel.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-action]');
    if (!b) return;
    if (b.dataset.action === 'talk-show-doc') ctx.openDoc?.(JSON.parse(b.dataset.target), b);
    if (b.dataset.action === 'talk-go-flights') ctx.go('transfers');
    if (b.dataset.action === 'talk-copy') copyText(b.dataset.copy).then((ok) => ctx.toast(ok ? 'info.copied' : 'info.copyFailed'));
  });
  screenReady = true;
  renderTalkScreen(ctx);
}
