// 1.4.2: the first-run setup screens (owner-approved design v2 and FIX-PLAN, 2026-12-07). The logic is core/onboarding.js.
// - A new user meets the welcome screen BEFORE the home screen (theme-boot.js hides the app before the first paint).
// - One question per screen, four fixed steps; the plane flies to the matching gem on every step change.
// - "שמירה ויציאה" keeps the draft and opens the normal home; Settings (right after the account card) offers "המשך הכנת טיול", and once the
//   setup is done "עריכת הטיול". The home screen gets no setup or progress card (owner, 2026-12-07).
// All text through t(); all colors in tokens.css; no storage here (ctx.change saves through core/storage.js).
import {
  shouldShow, goTo, saveDates, skipDates, routePreview, createTripOnce, saveBudget, finish, skipAll, markTourSeen,
  progress, onboardingOf, exitFlow, startTourFirst, settingsAction, resumeStep, startEdit, TOTAL_STEPS,
} from './core/onboarding.js';
import { interpolate } from './core/i18n.js';
import { validateDates } from './core/trip.js';
import { makeId } from './core/ids.js';
import { startGuidedTour } from './tour-view.js';

const $ = (sel, root = document) => root.querySelector(sel);
// The address as the page opened: the account code reads an e-mail return link and clears it before setup runs.
const BOOT_HASH = location.hash;
const ICONS = './assets/icons.svg#';
const TOUR = [
  { key: 'intro', icon: 'i-plane' },
  { key: 'transfers', icon: 'i-plane' },
  { key: 'lists', icon: 'i-list' },
  { key: 'info', icon: 'i-sos' },
  { key: 'summary', icon: 'i-summary' },
  { key: 'talk', icon: 'i-mic' },
];
const reduced = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** A small element builder: text always through textContent, never HTML. */
function el(tag, attrs = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else n.setAttribute(k, v === true ? '' : v);
  }
  for (const kid of kids.flat()) if (kid) n.append(kid);
  return n;
}
/** Icons and the plane come from a template (the HTML parser makes real SVG), so no SVG namespace string is needed. */
function svgFrom(markup) {
  const tpl = document.createElement('template');
  tpl.innerHTML = markup;
  return tpl.content.firstElementChild;
}
const icon = (id) => svgFrom(`<svg class="icon" aria-hidden="true"><use href="${ICONS}${id}"/></svg>`);
const plane = () => svgFrom('<svg aria-hidden="true" viewBox="0 0 120 120"><use href="#ob-plane"/></svg>');
const btn = (cls, text, action) => el('button', { class: cls, type: 'button', 'data-ob': action, text });

export function setupOnboarding(ctx) {
  const { t } = ctx;
  const root = $('#onboarding');
  const wrap = $('[data-slot="ob-wrap"]');
  const back = $('[data-slot="ob-return"]');
  if (!root || !wrap) return;
  let screen = null; // 'welcome' | 1..4 | 'tour'
  let tourIndex = 0;
  let infoOpen = false;
  let prog = null; // the progress bar stays between steps, so the plane can fly
  // 1.6.5: index.html ships the welcome screen (first paint); keep its mascot once, the rest is rebuilt the same way.
  let staticMascot = wrap.hasAttribute('data-ob-static') ? wrap.querySelector('.ob-mascot') : null;
  wrap.removeAttribute('data-ob-static');
  const ob = () => onboardingOf(ctx.state);
  const editing = () => ob().status === 'edit';
  const save = (fn) => ctx.change(fn, { now: true });

  function setOpen(on) {
    if (on) document.documentElement.setAttribute('data-onboarding', 'open');
    else { document.documentElement.removeAttribute('data-onboarding'); delete document.documentElement.dataset.obBg; }
    root.hidden = !on;
  }
  /** The photo behind each screen (design-130.css, the only file that loads images): home, mist or sea. */
  const setBg = (name) => { document.documentElement.dataset.obBg = name; };

  function topRow({ backTo = null, exit = true, start = null } = {}) {
    const themeBtn = el('button', { class: 'ob-icon-btn', type: 'button', 'data-ob': 'theme', 'aria-label': t('theme.toggle') });
    const moon = icon('i-moon'); moon.classList.add('only-light');
    const sun = icon('i-sun'); sun.classList.add('only-dark');
    themeBtn.append(moon, sun);
    const startEl = start ?? (backTo !== null
      ? (() => { const b = el('button', { class: 'ob-icon-btn', type: 'button', 'data-ob': 'back', 'aria-label': t('ob.back') }); b.append(icon('i-back')); return b; })()
      : el('span'));
    const end = el('span', { class: 'ob-top-end' }, themeBtn, exit ? btn('ob-text-btn', t(editing() ? 'ob.edit.close' : 'ob.exit'), 'exit') : null);
    return el('div', { class: 'ob-top' }, startEl, end);
  }

  function makeProg() {
    const box = el('div', { class: 'ob-prog', 'data-slot': 'ob-prog', 'aria-hidden': 'true' },
      el('span', { class: 'ob-track' }), el('span', { class: 'ob-fill' }));
    for (let i = 0; i < TOTAL_STEPS; i += 1) {
      box.append(el('span', { class: 'ob-gem', 'data-i': String(i) }, el('i', { class: 'g0' }), el('i', { class: 'g1' }), el('i', { class: 'g2' }), el('i', { class: 'spark' })));
    }
    const fly = el('span', { class: 'ob-fly', 'data-slot': 'ob-plane' });
    fly.append(plane());
    box.append(fly);
    const label = el('p', { class: 'ob-prog-label' }, el('span', { 'data-slot': 'ob-step-name' }), el('span', { 'data-slot': 'ob-count' }));
    return { box, label, at: null };
  }

  /** Move the progress to step n (1-4): the plane flies to gem n, the line fills, finished gems turn gold. */
  function setProgress(n, animate) {
    const p = progress(n);
    if (!p) return;
    const { box, label } = prog;
    $('[data-slot="ob-step-name"]', label).textContent = t(`ob.step.${p.name}`);
    $('[data-slot="ob-count"]', label).textContent = interpolate(t('ob.step'), { current: p.current, total: p.total });
    const i = n - 1;
    for (const g of box.querySelectorAll('.ob-gem')) {
      const k = Number(g.dataset.i);
      const was = g.classList.contains('is-done');
      g.classList.toggle('is-done', k < i);
      g.classList.toggle('is-now', k === i);
      if (k < i && !was && animate && !reduced()) { g.classList.remove('burst'); void g.offsetWidth; g.classList.add('burst'); }
    }
    box.style.setProperty('--ob-fill-s', String(i / (TOTAL_STEPS - 1)));
    const w = box.clientWidth - 22;
    const fly = $('[data-slot="ob-plane"]', box);
    const dir = document.documentElement.dir === 'ltr' ? 1 : -1;
    fly.style.setProperty('--ob-x-s', `${dir * (i * w) / (TOTAL_STEPS - 1)}px`);
    if (animate && !reduced() && prog.at !== null && prog.at !== n) {
      fly.classList.add('flying');
      setTimeout(() => fly.classList.remove('flying'), 560);
    }
    prog.at = n;
  }

  function focusTitle() {
    const h = wrap.querySelector('h1, h2');
    if (h) { h.tabIndex = -1; h.focus({ preventScroll: true }); }
    root.scrollTop = 0;
  }

  // ---------- screens ----------
  function welcome() {
    setBg('home');
    const mascot = el('div', { class: 'ob-mascot', 'aria-hidden': 'true' }, el('span', { class: 'ob-trail' }), el('span', { class: 'ob-sheen' }),
      el('span', { class: 'ob-twinkle t1' }), el('span', { class: 'ob-twinkle t2' }));
    mascot.prepend(plane());
    return [
      topRow({ exit: false, start: el('span', { class: 'ob-brand ltr', text: 'LATISA' }) }),
      mascot,
      el('div', { class: 'ob-spacer' }),
      el('div', { class: 'ob-glass' },
        el('h2', { class: 'ob-title', id: 'ob-title', text: t('ob.welcome.title') }),
        el('p', { class: 'ob-lead', text: t('ob.welcome.lead') }),
        el('p', { class: 'ob-q', text: t('ob.welcome.q') }),
        el('div', { class: 'ob-stack' }, btn('btn btn-primary', t('ob.welcome.start'), 'start'), btn('btn btn-ghost', t('ob.welcome.tour'), 'tour-first'))),
      el('p', { class: 'ob-center' }, btn('ob-quiet', t('ob.welcome.skip'), 'skip-all')),
    ];
  }

  function stepShell(n, body, foot, bg = 'mist') {
    setBg(bg);
    const backTo = n > 1 || !editing() ? n - 1 : null;
    const card = el('div', { class: 'ob-glass' }, prog.label, prog.box, body);
    return [topRow({ backTo }), card, el('div', { class: 'ob-spacer' }), el('div', { class: 'ob-foot' }, foot)];
  }

  function stepDestination() {
    const info = el('button', { class: 'ob-info', type: 'button', 'data-ob': 'info', 'aria-expanded': String(infoOpen), 'aria-controls': 'ob-info-text', 'aria-label': t('ob.dest.infoLabel'), text: '!' });
    const check = el('span', { class: 'ob-check', 'aria-hidden': 'true', text: '✓' });
    const body = el('div', { class: 'ob-body' },
      el('h2', { class: 'ob-h', id: 'ob-title', text: t('ob.dest.q') }),
      el('p', { class: 'ob-sub', text: t('ob.dest.sub') }),
      el('div', { class: 'ob-choice', role: 'group', 'aria-label': ctx.country.names[ctx.locale] ?? ctx.country.names.en },
        el('span', { class: 'ob-flag', 'aria-hidden': 'true' }),
        el('div', {}, el('p', { class: 'ob-name', text: ctx.country.names[ctx.locale] ?? ctx.country.names.en }), el('p', { class: 'ob-latin ltr', text: 'THAILAND' })),
        el('span', { class: 'ob-choice-end' }, info, check)),
      el('p', { class: 'ob-pop', id: 'ob-info-text', role: 'note', hidden: !infoOpen, text: t('ob.dest.info') }));
    return stepShell(1, body, btn('btn btn-primary', t('ob.next'), 'next'));
  }

  function stepDates() {
    const d = ob().draft ?? {};
    const form = el('form', { class: 'ob-body', 'data-slot': 'ob-dates', novalidate: true },
      el('h2', { class: 'ob-h', id: 'ob-title', text: t('ob.dates.q') }),
      el('p', { class: 'ob-sub', text: t('ob.dates.sub') }),
      el('div', { class: 'ob-fields' },
        el('label', { class: 'ob-field' }, el('span', { text: t('ob.dates.start') }), el('input', { type: 'date', name: 'start', value: d.start ?? '' })),
        el('label', { class: 'ob-field' }, el('span', { text: t('ob.dates.end') }), el('input', { type: 'date', name: 'end', value: d.end ?? '' }))),
      el('p', { class: 'ob-error', role: 'alert', 'data-slot': 'ob-error' }),
      el('p', { class: 'ob-note' }, icon('i-clock'), el('span', { text: t('ob.dates.min') })));
    const foot = editing()
      ? [btn('btn btn-primary', t('ob.next'), 'dates-save')]
      : [btn('btn btn-primary', t('ob.dates.next'), 'dates-save'), btn('btn btn-ghost', t('ob.dates.skip'), 'dates-skip')];
    return stepShell(2, form, foot);
  }

  function stepRoute() {
    const body = el('div', { class: 'ob-body' }, el('h2', { class: 'ob-h', id: 'ob-title', text: t(editing() ? 'ob.route.current' : 'ob.route.q') }));
    const trip = ctx.trip();
    let foot;
    if (editing()) {
      const stops = (trip.destinations ?? []).filter((x) => !x.archived);
      if (stops.length) body.append(el('ul', { class: 'ob-chips' }, stops.map((x) => el('li', { class: 'ob-chip', text: x.name }))));
      else body.append(el('p', { class: 'ob-sub', text: t('ob.route.none') }));
      body.append(el('p', { class: 'ob-note' }, icon('i-edit'), el('span', { text: t('ob.route.note') })));
      foot = [btn('btn btn-primary', t('ob.next'), 'next'), btn('btn btn-ghost', t('ob.route.edit'), 'route-edit')];
    } else {
      const draft = ob().draft ?? {};
      const pv = routePreview(draft, ctx.pack);
      if (pv.status === 'ready') {
        body.append(el('p', { class: 'ob-sub', text: t('ob.route.sub') }));
        body.append(el('p', { class: 'ob-tripline' },
          el('span', {}, icon('i-calendar'), el('b', { class: 'ltr', text: `${draft.start.slice(8, 10)}.${draft.start.slice(5, 7)} – ${draft.end.slice(8, 10)}.${draft.end.slice(5, 7)}` })),
          el('span', { text: interpolate(t('ob.route.nights'), { n: pv.nights }) })));
        const names = t('ob.route.exampleList').split('|'); // the owner's flexible example list (decision 6); the route is planRoute's
        body.append(el('div', { class: 'ob-examples' }, el('p', { class: 'ob-exlabel', text: t('ob.route.examples') }),
          el('ul', { class: 'ob-chips' }, names.map((x) => el('li', { class: 'ob-chip', text: x })))));
        body.append(el('p', { class: 'ob-note' }, icon('i-edit'), el('span', { text: t('ob.route.note') })));
      } else {
        body.append(el('p', { class: 'ob-sub', text: t(pv.status === 'noDates' ? 'ob.route.noDates' : 'ob.route.tooShort') }));
      }
      foot = [btn('btn btn-primary', t('ob.route.confirm'), 'create'),
        el('div', { class: 'ob-row' }, btn('btn btn-ghost', t('ob.route.dates'), 'to-dates'), btn('btn btn-ghost', t('ob.route.edit'), 'route-edit'))];
    }
    return stepShell(3, body, foot, 'sea');
  }

  function stepBudget() {
    const total = ctx.trip().budget?.totalMinor;
    const value = editing() && Number.isInteger(total) && total > 0 ? String(total / 100) : '';
    const form = el('form', { class: 'ob-body', 'data-slot': 'ob-budget', novalidate: true },
      el('h2', { class: 'ob-h', id: 'ob-title', text: t('ob.budget.q') }),
      el('p', { class: 'ob-sub', text: t('ob.budget.sub') }),
      el('label', { class: 'ob-amount' }, el('span', { class: 'cur', 'aria-hidden': 'true', text: '₪' }),
        el('span', { class: 'sr-only', text: t('ob.budget.amount') }),
        el('input', { name: 'amount', inputmode: 'numeric', autocomplete: 'off', class: 'ltr', value })),
      el('p', { class: 'ob-error', role: 'alert', 'data-slot': 'ob-error' }));
    const foot = editing()
      ? [btn('btn btn-primary', t('ob.edit.done'), 'budget-save')]
      : [btn('btn btn-primary', t('ob.budget.save'), 'budget-save'), btn('btn btn-ghost', t('ob.budget.later'), 'budget-later')];
    return stepShell(4, form, foot);
  }

  function tour() {
    setBg('home');
    const card = TOUR[tourIndex];
    const shot = el('div', { class: 'ob-tourshot', 'aria-hidden': 'true' });
    const live = card.key === 'talk' ? document.querySelector('[data-slot="talk-tile"]') : null;
    if (live) { // the real tile, copied as it is now (not a picture), without ids or focus
      const copy = live.cloneNode(true);
      for (const n of [copy, ...copy.querySelectorAll('[id]')]) n.removeAttribute('id');
      for (const n of copy.querySelectorAll('button, a, input')) { n.tabIndex = -1; n.removeAttribute('data-go'); }
      copy.removeAttribute('data-slot');
      copy.inert = true;
      shot.append(copy);
    } else shot.append(el('span', { class: 'ob-tour-icon' }, icon(card.icon)));
    const last = tourIndex === TOUR.length - 1;
    const dots = el('div', { class: 'ob-dots', 'aria-hidden': 'true' }, TOUR.map((_, i) => el('i', { class: i === tourIndex ? 'on' : null })));
    const tb = el('div', { class: 'ob-top' },
      el('span', { class: 'ob-brand', text: t('ob.tour.title') }),
      el('span', { class: 'ob-top-end' }, btn('ob-text-btn', t('ob.tour.skip'), 'tour-end')));
    return [
      tb,
      el('div', { class: 'ob-glass ob-tourcard' }, shot,
        el('div', { class: 'ob-tourtext' },
          el('h2', { class: 'ob-h', id: 'ob-title', text: t(`ob.tour.${card.key}.title`) }),
          el('p', { class: 'ob-sub', text: t(`ob.tour.${card.key}.text`) }),
          el('p', { class: 'sr-only', text: interpolate(t('ob.tour.count'), { current: tourIndex + 1, total: TOUR.length }) }),
          dots)),
      el('div', { class: 'ob-spacer' }),
      el('div', { class: 'ob-foot' }, btn('btn btn-primary', t(last ? 'ob.tour.done' : 'ob.tour.next'), last ? 'tour-end' : 'tour-next')),
    ];
  }

  function draw({ focus = true } = {}) {
    const from = prog?.at ?? null;
    wrap.replaceChildren();
    const step = typeof screen === 'number' ? screen : null;
    if (step && !prog) prog = makeProg();
    const parts = screen === 'welcome' ? welcome() : screen === 'tour' ? tour()
      : [null, stepDestination, stepDates, stepRoute, stepBudget][screen]();
    if (staticMascot && screen === 'welcome') parts[1] = staticMascot; // 1.6.5: its entrance already started at the first paint
    staticMascot = null;
    wrap.append(...parts);
    if (step) {
      // Place the plane at the previous gem first, then fly to this one (two frames, so the transition runs).
      if (from !== null && from !== step) { setProgress(from, false); requestAnimationFrame(() => requestAnimationFrame(() => setProgress(step, true))); }
      else setProgress(step, false);
    }
    if (focus) focusTitle();
  }

  function open(to) {
    screen = to;
    if (to === 'tour') tourIndex = 0;
    infoOpen = false;
    back.hidden = true;
    setOpen(true);
    draw();
  }
  ctx.openOnboarding = open;

  function close() {
    screen = null;
    prog = null;
    setOpen(false);
    ctx.go('home');
    renderOnboarding(ctx);
    $('#main')?.focus({ preventScroll: true });
  }

  function toStep(n) {
    save((s) => goTo(s, n));
    screen = ob().step || n;
    infoOpen = false;
    draw();
  }

  function afterBudget() {
    const wasEdit = editing();
    save((s) => finish(s));
    if (wasEdit || ob().tourSeen) close(); else { screen = 'tour'; tourIndex = 0; draw(); }
  }

  root.addEventListener('submit', (e) => e.preventDefault());
  root.addEventListener('click', (e) => {
    const action = e.target.closest('[data-ob]')?.dataset.ob;
    if (!action) return;
    const form = e.target.closest('.ob-wrap')?.querySelector('form');
    const showError = (keys) => { const p = $('[data-slot="ob-error"]', wrap); if (p) p.textContent = keys.map((k) => t(k)).join(' '); };
    switch (action) {
      case 'theme': {
        const now = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
        ctx.change((s) => { s.settings.theme = now; });
        break;
      }
      case 'start': toStep(1); break;
      case 'tour-first': save((s) => startTourFirst(s)); screen = 'tour'; tourIndex = 0; draw(); break;
      case 'skip-all': save((s) => skipAll(s)); close(); break;
      case 'exit': save((s) => exitFlow(s)); close(); break;
      case 'back': if (screen === 1) { screen = 'welcome'; draw(); } else toStep(screen - 1); break;
      case 'info': infoOpen = !infoOpen; e.target.closest('[data-ob]').setAttribute('aria-expanded', String(infoOpen)); $('#ob-info-text').hidden = !infoOpen; break;
      case 'next': toStep(screen + 1); break;
      case 'dates-save': {
        const dates = { start: form.start.value, end: form.end.value };
        if (editing()) {
          const errors = validateDates(dates);
          if (errors.length) { showError(errors); return; }
          const old = ctx.trip();
          if (old.startDate === dates.start && old.endDate === dates.end) { toStep(3); return; }
          const done = ctx.saveTripDates(dates, e.target.closest('button'), null);
          if (done) { save((s) => { s.settings.onboarding.draft = dates; }); toStep(3); }
          return;
        }
        let errors = [];
        save((s) => { errors = saveDates(s, dates); });
        if (errors.length) { showError(errors); return; }
        screen = 3; draw();
        break;
      }
      case 'dates-skip': save((s) => skipDates(s)); screen = 3; draw(); break;
      case 'to-dates': toStep(2); break;
      case 'create': {
        let made = null;
        save((s) => { made = createTripOnce(s, ctx.pack, ctx.locale, () => makeId(), new Date().toISOString()); });
        if (made?.created) ctx.toast('ob.route.created');
        screen = 4; draw();
        break;
      }
      case 'route-edit': {
        if (!editing()) save((s) => { createTripOnce(s, ctx.pack, ctx.locale, () => makeId(), new Date().toISOString()); });
        screen = null;
        setOpen(false);
        back.hidden = false;
        ctx.go('itinerary');
        break;
      }
      case 'budget-save': {
        let errors = [];
        save((s) => { errors = saveBudget(s, form.amount.value); });
        if (errors.length) { showError(errors); return; }
        afterBudget();
        break;
      }
      case 'budget-later': afterBudget(); break;
      case 'tour-next': tourIndex += 1; draw(); break;
      case 'tour-end': save((s) => markTourSeen(s)); close(); break;
      default: break;
    }
  });

  // "המשך לתקציב" on the route screen: back to the budget step of the same draft (no second trip).
  $('[data-action="ob-to-budget"]')?.addEventListener('click', () => { back.hidden = true; open(4); });

  // Settings, right after the account card
  $('[data-action="ob-settings-go"]')?.addEventListener('click', () => {
    const action = settingsAction(ctx.state);
    if (action === 'resume') { const n = resumeStep(ctx.state); if (onboardingOf(ctx.state).step === 0) save((s) => goTo(s, 1)); open(n); }
    else if (action === 'edit') { save((s) => startEdit(s)); open(1); }
  });
  $('[data-action="ob-tour-again"]')?.addEventListener('click', () => startGuidedTour(t));

  // First start: the welcome screen for a new user; otherwise make sure the app is shown (theme-boot guessed).
  if (shouldShow(ctx.state, ctx.status, BOOT_HASH)) open('welcome');
  else setOpen(false);
}

/** The Settings card: "המשך הכנת טיול" for a draft, "עריכת הטיול" afterwards; nothing while the welcome is up. */
export function renderOnboarding(ctx) {
  const card = $('[data-slot="ob-settings"]');
  if (!card) return;
  const { t } = ctx;
  const action = settingsAction(ctx.state);
  card.hidden = action === null;
  if (!action) return;
  const n = resumeStep(ctx.state);
  const total = TOTAL_STEPS;
  $('[data-slot="ob-settings-title"]', card).textContent = t(action === 'resume' ? 'ob.settings.resume.title' : 'ob.settings.edit.title');
  $('[data-slot="ob-settings-text"]', card).textContent = action === 'resume'
    ? interpolate(t('ob.settings.resume.text'), { current: n, total })
    : t('ob.settings.edit.text');
  $('[data-slot="ob-settings-go"]', card).textContent = action === 'resume'
    ? interpolate(t('ob.settings.resume.go'), { current: n })
    : t('ob.settings.edit.go');
  $('[data-action="ob-tour-again"]', card).hidden = action !== 'edit';
}
