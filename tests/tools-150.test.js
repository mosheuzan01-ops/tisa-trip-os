// 1.5.0 (owner, 2026-12-09, final plan section 5): backgrounds for the tool screens, as mocked and approved
// (/mnt/project-files/tisa/1.4.9-plan/tools-bg-proposal-*.jpg). Existing assets and tokens only, no time motion.
// Light home, dark budget and "מידע וחירום" are unchanged. The browser half is scripts/qa/tools-150-browser.cjs.
// Written before the change (rule 12): every test here ran and failed on an assertion first.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, readText, readJson } from './helpers.js';

const CSS = 'src/css/tools-150.css';
const css = () => (existsSync(join(ROOT, CSS)) ? readText(CSS).replace(/\/\*[\s\S]*?\*\//g, '') : '');
const rules = () => [...css().matchAll(/([^{}@]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2] }));
const paint = (theme, panel, pseudo = 'before') => rules().filter((r) => r.sel.includes(`html[data-theme="${theme}"]`) && r.sel.includes(`:has(#panel-${panel}:not([hidden]))`)
  && r.sel.includes(':not([data-onboarding])') && r.sel.endsWith(`body::${pseudo}`));
// [panel, theme, the image (or null), its position]
const WANT = [
  ['transfers', 'light', 'home-light-mist.webp', 'center 30%', '--veil-route'], ['transfers', 'dark', 'tools-dark-lagoon.webp', 'center 30%', '--veil-route'],
  ['calendar', 'light', 'settings-light-contour.svg', 'center 40%', '--bg-contour'], ['calendar', 'dark', 'home-dark-gold.webp', 'center 40%', '--veil-money'],
  ['photos', 'light', 'home-light-mist.webp', 'center 85%', '--veil-route'], ['photos', 'dark', 'tools-dark-lagoon.webp', 'center 85%', '--veil-route'],
  ['places', 'light', 'settings-light-contour.svg', 'center 70%', '--bg-contour'],
  ['luggage', 'light', 'route-light-sea.webp', 'center 70%', '--veil-route'], ['luggage', 'dark', 'route-dark-storm.webp', 'center 70%', '--veil-route'],
  ['smart-bag', 'light', 'route-light-sea.webp', 'center 70%', '--veil-route'], ['smart-bag', 'dark', 'route-dark-storm.webp', 'center 70%', '--veil-route'],
];

test('T150-1 the new file is linked after the 1.4.8 window and precached', () => {
  assert.ok(existsSync(join(ROOT, CSS)), CSS);
  const html = readText('index.html');
  assert.ok(html.indexOf('href="./src/css/tools-150.css"') > html.indexOf('href="./src/css/window-148.css"'));
  assert.match(readText('sw.js'), /'\.\/src\/css\/tools-150\.css'/);
});

test('T150-2 each tool screen gets its approved background, light and dark, never during onboarding', () => {
  for (const [panel, theme, img, pos, veil] of WANT) {
    const r = paint(theme, panel);
    assert.equal(r.length, 1, `${panel} ${theme}: one rule`);
    assert.ok(r[0].body.includes(`url("../../assets/bg/${img}") ${pos} / cover no-repeat`), `${panel} ${theme}: ${img} ${pos}`);
    assert.ok(r[0].body.includes(`var(${veil})`), `${panel} ${theme}: ${veil}`);
    assert.ok(existsSync(join(ROOT, 'assets/bg', img)), img);
  }
});

test('T150-3 dark saved places: the plain page and the gold contour lines at half strength', () => {
  const b = paint('dark', 'places');
  assert.equal(b.length, 1); assert.match(b[0].body, /background: var\(--bg\);/);
  const a = paint('dark', 'places', 'after');
  assert.equal(a.length, 1);
  assert.match(a[0].body, /background: var\(--gold-line\)/);
  assert.match(a[0].body, /opacity: \.5/);
  assert.match(a[0].body, /mask: url\("\.\.\/\.\.\/assets\/bg\/settings-light-contour\.svg"\) center 70% \/ cover no-repeat/);
  assert.match(a[0].body, /pointer-events: none/);
});

test('T150-4 no time motion, no new colour, and the other screens are untouched', () => {
  const c = css();
  assert.doesNotMatch(c, /@keyframes|animation|transition/);
  assert.doesNotMatch(c, /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/, 'colours only from tokens.css');
  assert.doesNotMatch(c, /#panel-(home|money|info|itinerary|checklist|tools|settings|talk)\b/);
});

test('T150-6 text straight on the photo gets the approved plate (--plate-soft, as the Travel Talk lead)', () => {
  const c = css();
  for (const p of ['transfers', 'calendar', 'photos', 'places', 'luggage', 'smart-bag']) {
    assert.match(c, new RegExp(`#panel-${p} > \\.itin-head > p \\{[^}]*background: var\\(--plate-soft\\)`), p);
  }
  assert.match(c, /#panel-transfers > \.money-card-head > \.section-title, #panel-transfers > p\.muted\) \{[^}]*background: var\(--plate-soft\)/);
});

test('T150-5 the version rose from 1.4.10 (now 1.7.11, pinned by R177-5) in all three places (rule 18)', () => {
  assert.equal(readJson('package.json').version, '1.7.11');
  assert.equal(readJson('config/app.config.json').appVersion, '1.7.11');
  assert.match(readText('sw.js'), /const VERSION = '1\.7\.11';/);
});
