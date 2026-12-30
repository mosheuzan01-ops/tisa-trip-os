// The guided tour on the real screens (owner, 2026-12-30, option 3). The current feature and its tab are lit, the rest is
// dark; a bubble with an arrow points at the feature, and Skip / Back / Next stay in one fixed bar above the tab bar.
// It only looks: no data, schema or sync is touched. The logic is core/tour.js; all text through t(), colors in tokens.css.
// A modal <dialog>: the browser keeps the focus and the taps inside it, and Escape (or Android's back gesture) closes it.
import { TOUR_STEPS, pickTarget, nextStep, wantedTop, layoutStep } from './core/tour.js';
import { interpolate } from './core/i18n.js';

let current = null; // the open tour, so a second tap never opens two

function el(tag, cls, ...kids) {
  const n = document.createElement(tag);
  n.className = cls;
  n.append(...kids);
  return n;
}
/** The dark layer with its holes and frames; the HTML parser makes real SVG, so no namespace string is needed. */
function makeScrim() {
  const tpl = document.createElement('template');
  tpl.innerHTML = '<svg class="gt-scrim" aria-hidden="true" focusable="false"><path class="gt-dark" fill-rule="evenodd"/><path class="gt-frame"/><path class="gt-frame gt-frame-tab"/></svg>';
  return tpl.content.firstElementChild;
}
function roundRect({ left, top, width, height, radius }) {
  const r = Math.max(0, Math.min(radius, width / 2, height / 2));
  return `M${left + r} ${top}h${width - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${height - 2 * r}a${r} ${r} 0 0 1 ${-r} ${r}h${2 * r - width}a${r} ${r} 0 0 1 ${-r} ${-r}v${2 * r - height}a${r} ${r} 0 0 1 ${r} ${-r}z`;
}
/** Can this feature be shown? Every screen is in the page, so a hidden part is known before its screen opens. */
function has(sel) {
  const n = document.querySelector(sel);
  if (!n) return false;
  const hidden = n.closest('[hidden]');
  return !hidden || hidden.classList.contains('panel');
}

/**
 * Open the tour. route: the screen that is open now. returnTo: the screen to land on at the end.
 * onEnd: called once, when the tour closes in any way (finished, skipped, Escape, the phone's Back button).
 */
export function startGuidedTour({ t, route, returnTo = 'home', onEnd = () => {} }) {
  if (current) return;
  const available = TOUR_STEPS.map((s) => pickTarget(s, has) !== null);
  let i = nextStep(available, -1, 1);
  if (i < 0) { onEnd(); return; }

  const count = el('span', 'gt-count');
  const dots = el('span', 'gt-dots');
  dots.setAttribute('aria-hidden', 'true');
  const title = el('h2', 'gt-title');
  title.id = 'gt-title';
  const text = el('p', 'gt-text');
  const arrow = el('span', 'gt-arrow');
  arrow.setAttribute('aria-hidden', 'true');
  const say = el('div', 'gt-say', title, text);
  say.setAttribute('aria-live', 'polite');
  const bubble = el('div', 'gt-bubble', arrow, say);
  const btn = (cls, key, fn) => {
    const b = el('button', cls, t(key));
    b.type = 'button';
    b.addEventListener('click', fn);
    return b;
  };
  const skip = btn('gt-skip', 'tour.skip', () => end());
  const back = btn('gt-back', 'tour.back', () => move(-1));
  const next = btn('gt-next', 'tour.next', () => move(1));
  const bar = el('div', 'gt-bar', skip, el('div', 'gt-where', count, dots), back, next);
  const scrim = makeScrim();
  const [dark, frame, frameTab] = scrim.children;
  const dialog = el('dialog', 'gt', scrim, bubble, bar);
  dialog.id = 'dlg-tour';
  dialog.setAttribute('aria-labelledby', 'gt-title');
  document.body.append(dialog);

  const away = new AbortController();
  const on = (target, type, fn, opts = {}) => target.addEventListener(type, fn, { ...opts, signal: away.signal });
  const resized = new ResizeObserver(() => place());
  let shown = route; // the screen the tour believes is open
  let turn = 0; // a newer step cancels the wait of an older one

  /** Go to a screen without a new history entry, so the phone's Back button does not replay the tour. */
  function openScreen(name) {
    if (shown === name) return Promise.resolve();
    shown = name;
    return new Promise((done) => {
      // fast taps change the screen twice in a row: wait for this one, not for the one before it
      const opened = (e) => { if (e.newURL.endsWith(`#/${name}`)) { window.removeEventListener('hashchange', opened); done(); } };
      window.addEventListener('hashchange', opened);
      location.replace(`#/${name}`);
    });
  }

  /** Draw the light, the bubble and the bar where the feature is now. Returns its place, or null when it cannot be seen. */
  function place({ scroll = false } = {}) {
    const step = TOUR_STEPS[i];
    const target = pickTarget(step, has);
    const node = target && document.querySelector(target.sel);
    let box = node?.getBoundingClientRect();
    if (!box || box.width < 1 || box.height < 1) return null;
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    const nav = document.querySelector('.tabbar').getBoundingClientRect();
    const beside = nav.height > nav.width; // wide screens: the tabs stand at the side
    const barTop = (beside ? vh - 16 : nav.top - 10) - bar.offsetHeight;
    bar.style.top = `${barTop}px`;
    const area = { top: 12 + parseFloat(getComputedStyle(dialog).paddingTop), bottom: barTop - 10, width: vw };
    const size = { bubbleWidth: bubble.offsetWidth, bubbleHeight: bubble.offsetHeight };
    if (scroll) {
      const by = box.top - wantedTop(area, box.height, size.bubbleHeight);
      if (Math.abs(by) > 1) { window.scrollTo({ top: window.scrollY + by, behavior: 'instant' }); box = node.getBoundingClientRect(); }
    }
    const at = layoutStep({ area, target: box, ...size });
    const radius = target.round ? 999 : (parseFloat(getComputedStyle(node).borderTopLeftRadius) || 20) + 5;
    const lit = roundRect({ ...at.hole, radius });
    const tab = step.tab && document.querySelector(`[data-tab="${step.tab}"]`)?.getBoundingClientRect();
    const litTab = tab ? roundRect({ left: tab.left, top: tab.top, width: tab.width, height: tab.height, radius: 20 }) : '';
    dark.setAttribute('d', `M0 0H${window.innerWidth}V${vh}H0z${lit}${litTab}`);
    frame.setAttribute('d', lit);
    frameTab.setAttribute('d', litTab);
    bubble.style.left = `${at.bubbleLeft}px`;
    bubble.style.top = `${at.bubbleTop}px`;
    arrow.style.left = `${at.arrow}px`;
    bubble.dataset.side = at.side;
    return `${Math.round(at.hole.top)},${Math.round(at.hole.left)},${Math.round(at.hole.height)}`;
  }

  /** Keep the light on the feature while its screen settles (its entrance, a late layout), then stop. */
  function settle(mine) {
    let last = null;
    let still = 0;
    let frames = 0;
    const tick = () => {
      if (mine !== turn || !dialog.open) return;
      const now = place({ scroll: true });
      still = now === last ? still + 1 : 0;
      last = now;
      frames += 1;
      if (still < 20 && frames < 90) requestAnimationFrame(tick);
      else dialog.dataset.ready = TOUR_STEPS[i].key;
    };
    requestAnimationFrame(tick);
  }

  async function draw(dir) {
    turn += 1;
    const mine = turn;
    const step = TOUR_STEPS[i];
    delete dialog.dataset.ready;
    await openScreen(step.route);
    if (mine !== turn || !dialog.open) return;
    const target = pickTarget(step, has);
    title.textContent = t(`tour.${step.key}.title`);
    text.textContent = t(target?.text ?? `tour.${step.key}.text`);
    if (place({ scroll: true }) === null) { // it was there and now is not: pass over it, no error
      available[i] = false;
      const to = nextStep(available, i, dir);
      const other = to >= 0 ? to : nextStep(available, i, -dir);
      if (other < 0) { end(); return; }
      i = other;
      draw(dir);
      return;
    }
    const steps = TOUR_STEPS.map((_, n) => n).filter((n) => available[n]);
    const at = steps.indexOf(i);
    count.textContent = interpolate(t('tour.count'), { current: at + 1, total: steps.length });
    dots.replaceChildren(...steps.map((n) => el('i', n === i ? 'on' : '')));
    next.textContent = t(at === steps.length - 1 ? 'tour.done' : 'tour.next');
    back.hidden = at === 0;
    if (!dialog.contains(document.activeElement) || document.activeElement === dialog || back.hidden) next.focus({ preventScroll: true });
    settle(mine);
  }

  function move(dir) {
    const to = nextStep(available, i, dir);
    if (to >= 0) { i = to; draw(dir); } else if (dir > 0) end();
  }

  async function end({ stay = false } = {}) {
    if (current !== dialog) return;
    current = null;
    turn += 1;
    away.abort();
    resized.disconnect();
    dialog.close();
    dialog.remove();
    if (!stay) await openScreen(returnTo);
    onEnd();
  }

  on(dialog, 'cancel', (e) => { e.preventDefault(); end(); });
  on(dialog, 'close', () => end()); // closed by the browser itself
  // The page behind stands still; only the tour moves it.
  for (const type of ['wheel', 'touchmove']) on(dialog, type, (e) => e.preventDefault(), { passive: false });
  on(window, 'resize', () => { if (dialog.open) settle(turn); });
  on(window, 'scroll', () => place(), { passive: true });
  on(window, 'hashchange', () => { if (location.hash !== `#/${shown}`) end({ stay: true }); }); // the phone's Back button

  current = dialog;
  dialog.showModal();
  resized.observe(document.querySelector('#main'));
  draw(1);
}
