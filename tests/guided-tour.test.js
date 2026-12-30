// The guided tour on the real screens (owner, 2026-12-30, option 3): the feature AND its tab are lit, the rest is dark, a
// bubble with an arrow points at the feature, and Skip / Back / Next sit in one fixed bar above the tab bar.
// Written before the code (rule 12): every test here ran and failed on an assertion first.
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readText, readJson } from './helpers.js';
import { TOUR_STEPS, pickTarget, nextStep, layoutStep } from '../src/js/core/tour.js';

const html = readText('index.html');
const view = readText('src/js/tour-view.js');
const ob = readText('src/js/onboarding-view.js');
const css = readText('src/css/onboarding-142.css');
const tokens = readText('src/css/tokens.css');
const he = readJson('locales/he.json');
const en = readJson('locales/en.json');

test('GT-1 the order: the app intro first, then home, route, budget, lists, tools; no Travel Talk', () => {
  assert.deepEqual(TOUR_STEPS.map((s) => [s.key, s.route, s.tab]), [
    ['intro', 'home', null], ['home', 'home', 'home'], ['itinerary', 'itinerary', 'itinerary'],
    ['budget', 'money', 'budget'], ['lists', 'checklist', 'lists'], ['tools', 'tools', 'tools']]);
  assert.doesNotMatch(JSON.stringify(TOUR_STEPS), /talk/i);
});

test('GT-2 every step has short texts in both languages, and its tab and features exist in the page', () => {
  assert.equal(TOUR_STEPS.length, 6);
  for (const s of TOUR_STEPS) {
    if (s.tab) assert.ok(html.includes(`data-tab="${s.tab}"`), s.tab);
    for (const x of s.targets) {
      for (const k of [`tour.${s.key}.title`, x.text ?? `tour.${s.key}.text`]) {
        assert.ok(he[k] && en[k], k);
        assert.ok(he[k].length <= 75, `${k} is short`);
      }
      const name = /\[data-slot="([^"]+)"\]$|\.([\w-]+)$/.exec(x.sel);
      assert.ok(html.includes(name[1] ? `data-slot="${name[1]}"` : name[2]), x.sel);
    }
  }
  for (const k of ['tour.count', 'tour.next', 'tour.back', 'tour.skip', 'tour.done']) assert.ok(he[k] && en[k], k);
  assert.equal(he['tour.skip'], 'דלג');
  for (const dict of [he, en]) for (const k of Object.keys(dict).filter((x) => x.startsWith('tour.'))) assert.ok(k in he && k in en, k);
});

test('GT-3 a missing feature: the next target of the step is used, else the step is passed over in both directions', () => {
  const step = { targets: [{ sel: 'a' }, { sel: 'b' }] };
  assert.equal(pickTarget(step, (sel) => sel === 'b')?.sel, 'b');
  assert.equal(pickTarget(step, () => false), null);
  const ok = [true, false, false, true];
  assert.equal(nextStep(ok, 0, 1), 3);
  assert.equal(nextStep(ok, 3, -1), 0);
  assert.equal(nextStep(ok, 3, 1), -1, 'nothing after the last one');
  assert.equal(nextStep([false, true], -1, 1), 1, 'the first step may be missing too');
  assert.equal(nextStep([false, false], -1, 1), -1);
});

const area = { top: 12, bottom: 680, width: 390 };
const inside = (r) => {
  assert.ok(r.hole.top >= area.top && r.hole.top + r.hole.height <= area.bottom, JSON.stringify(r));
  assert.ok(r.bubbleTop >= area.top && r.bubbleTop + r.bubbleHeight <= area.bottom, JSON.stringify(r));
  const over = r.bubbleTop < r.hole.top + r.hole.height && r.bubbleTop + r.bubbleHeight > r.hole.top;
  assert.equal(over, false, 'the bubble never covers the feature');
};

test('GT-4 the bubble: under the feature when it fits, above when not, never over it and never outside', () => {
  const lay = (target, bubbleHeight = 100) => ({ ...layoutStep({ area, target, bubbleWidth: 316, bubbleHeight }), bubbleHeight });
  const mid = lay({ left: 20, top: 180, width: 350, height: 214 });
  assert.equal(mid.side, 'below'); inside(mid);
  const low = lay({ left: 20, top: 560, width: 350, height: 90 });
  assert.equal(low.side, 'above'); inside(low);
  inside(lay({ left: 20, top: 40, width: 350, height: 900 })); // taller than the screen: only the part that fits is lit
  inside(lay({ left: 20, top: -200, width: 350, height: 900 }));
});

test('GT-5 the arrow points at the middle of the feature and the bubble stays on the screen, also at the edges', () => {
  for (const [left, width] of [[20, 350], [300, 80], [6, 60], [150, 90]]) {
    const r = layoutStep({ area, target: { left, top: 100, width, height: 60 }, bubbleWidth: 316, bubbleHeight: 100 });
    assert.ok(r, 'a layout');
    assert.ok(r.bubbleLeft >= 12 && r.bubbleLeft + 316 <= 378);
    assert.ok(r.arrow >= 26 && r.arrow <= 290);
    const want = left + width / 2 - r.bubbleLeft;
    assert.equal(Math.round(r.arrow), Math.round(Math.min(290, Math.max(26, want))));
  }
});

test('GT-6 the view: a modal dialog (focus stays in, Escape closes), one bar with Skip, Back and Next', () => {
  assert.match(view, /showModal\(\)/);
  assert.match(view, /on\(dialog, 'cancel'/);
  for (const c of ['gt-skip', 'gt-back', 'gt-next']) assert.ok(view.includes(c), c);
  assert.doesNotMatch(view, /localStorage|ctx\.change|innerHTML = `[^`]*\$\{/);
  assert.match(css, /\.gt-bar button \{[^}]*min-height: 4[4-9]px[^}]*min-width: 4[4-9]px/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{[^@]*\.gt-/);
});

test('GT-7 sunset glass in light, dark sea in dark; colors only in tokens.css', () => {
  const block = css.slice(css.indexOf('/* Guided tour'));
  assert.doesNotMatch(block.replace(/\/\*[\s\S]*?\*\//g, ''), /#[0-9a-fA-F]{3,8}\b|rgba?\(/);
  const dark = tokens.slice(tokens.indexOf('[data-theme="dark"] {'));
  assert.match(dark, /--gt-card: linear-gradient\([^;]*#144A58/i, 'dark: the deep sea');
  assert.match(tokens.slice(0, tokens.indexOf('[data-theme="dark"] {')), /--gt-card: linear-gradient\([^;]*#FFE8CE/i, 'light: the sunset');
});

test('GT-8 Settings always offers the tour, and the first setup ends with it; the old card tour is gone', () => {
  assert.match(html, /data-action="ob-tour-again" data-i18n="ob\.tour\.again">סיור מודרך באפליקציה</);
  assert.equal(he['ob.tour.again'], 'סיור מודרך באפליקציה');
  assert.doesNotMatch(ob, /ob-tour-again"\]', card\)\.hidden/, 'also for a trip that is still being set up');
  assert.match(ob, /startGuidedTour\(/);
  assert.match(ob, /onEnd: \(\) => save\(\(s\) => markTourSeen\(s\)\)/);
  assert.doesNotMatch(ob, /const TOUR = |ob-tourcard/);
  assert.deepEqual(Object.keys(he).filter((k) => k.startsWith('ob.tour.')), ['ob.tour.again']);
});

test('GT-9 the tour works offline: its files are in the service worker list', () => {
  const sw = readText('sw.js');
  for (const f of ['src/js/tour-view.js', 'src/js/core/tour.js']) { assert.ok(existsSync(new URL(`../${f}`, import.meta.url))); assert.ok(sw.includes(`'./${f}'`), f); }
});
