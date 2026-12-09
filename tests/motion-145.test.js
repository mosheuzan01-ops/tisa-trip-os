// 1.4.5 (owner, 2026-12-08, design round 3, decision 1): the screen background moves with the page scroll.
// Light: rises 120px and settles from a 116% zoom; dark: 60px from 109%. A pale wash (light) or a dark veil (dark)
// grows a little as you scroll, so the text keeps its contrast. CSS only: a scroll timeline, no scroll listener.
// Reduced motion and browsers without scroll timelines keep today's still background. The onboarding flow is untouched.
// The browser half (measured values, reduced motion, no sideways scroll, contrast) is scripts/qa/motion-145-browser.cjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, readText, readJson, listFiles } from './helpers.js';
import { parseThemes } from '../src/js/core/contrast.js';

const CSS = 'src/css/motion-145.css';
const css = () => (existsSync(join(ROOT, CSS)) ? readText(CSS).replace(/\/\*[\s\S]*?\*\//g, '') : '');
const SCREENS = ['home', 'itinerary', 'money', 'checklist', 'tools', 'settings', 'talk'];

test('M-1: the motion stylesheet loads last in index.html and is precached for offline use', () => {
  const html = readText('index.html');
  const at = html.indexOf('src/css/motion-145.css');
  assert.ok(at > 0, 'index.html links src/css/motion-145.css');
  for (const before of ['design-130.css', 'design-133.css', 'design-141.css', 'onboarding-142.css']) {
    assert.ok(html.indexOf(before) < at, `motion-145.css loads after ${before}`);
  }
  assert.match(readText('sw.js'), /'\.\/src\/css\/motion-145\.css'/, 'sw.js precaches it');
});

test('M-2: everything moves only inside @supports (animation-timeline: scroll()) and prefers-reduced-motion: no-preference', () => {
  const c = css();
  assert.match(c, /@supports\s*\(animation-timeline:\s*scroll\(\)\)\s*\{\s*@media\s*\(prefers-reduced-motion:\s*no-preference\)\s*\{/);
  // nothing outside the guarded block except the @keyframes
  const outside = c.replace(/@supports[\s\S]*?\n\}\n/, '').replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/g, '').trim();
  assert.equal(outside, '', 'no rule outside the reduced-motion and @supports guard');
});

test('M-3: driven by the page scroll (no script), only transform and opacity animate', () => {
  const c = css();
  assert.match(c, /animation-timeline:\s*scroll\(root block\)/);
  assert.match(c, /animation-range:\s*0 900px/);
  const frames = [...c.matchAll(/@keyframes[^{]*\{((?:[^{}]*\{[^{}]*\})*)[^{}]*\}/g)].map((m) => m[1]);
  assert.ok(frames.length >= 2, 'two keyframes: the background and its veil');
  for (const f of frames) for (const [, prop] of f.matchAll(/([a-z-]+)\s*:/g)) assert.ok(['transform', 'opacity'].includes(prop), `animates ${prop}`);
  for (const file of listFiles('src', ['.js'])) assert.doesNotMatch(readText(file), /animation-timeline|motion-145/, `${file} plays no part in the motion`);
});

test('M-4: the approved strength: light 120px from 116%, dark 60px from 109%', () => {
  const c = css();
  assert.match(c, /html\[data-theme="light"\][^{]*\{[^}]*--bg-move-y:\s*-120px;[^}]*--bg-move-zoom:\s*1\.16;/);
  assert.match(c, /html\[data-theme="dark"\][^{]*\{[^}]*--bg-move-y:\s*-60px;[^}]*--bg-move-zoom:\s*1\.09;/);
  assert.match(c, /@keyframes bg-move-145\s*\{\s*from\s*\{\s*transform:\s*translateY\(0\) scale\(var\(--bg-move-zoom\)\);\s*\}\s*to\s*\{\s*transform:\s*translateY\(var\(--bg-move-y\)\) scale\(1\);\s*\}\s*\}/);
});

test('M-5: on the seven main screens, never during onboarding', () => {
  const c = css();
  for (const s of SCREENS) assert.match(c, new RegExp(`#panel-${s}\\b`), `covers ${s}`);
  for (const s of ['assistant', 'calendar', 'photos', 'places', 'luggage', 'smart-bag', 'info', 'summary', 'transfers', 'soon']) {
    assert.doesNotMatch(c, new RegExp(`#panel-${s}\\b`), `${s} keeps a still background`);
  }
  const sels = [...c.matchAll(/([^{}@]+)\{/g)].map((m) => m[1].trim()).filter((s) => s.startsWith('html'));
  assert.ok(sels.length >= 4);
  for (const s of sels) assert.match(s, /^html\[data-theme[^\s]*:not\(\[data-onboarding\]\)/, `"${s}" skips onboarding`);
});

test('M-6: the layer is taller than the screen, so its edge never shows while it moves (18vh, at least 140px: short screens too)', () => {
  const c = css();
  assert.match(c, /body::before\s*\{[^}]*top:\s*calc\(-1 \* max\(18vh, 140px\)\);[^}]*bottom:\s*calc\(-1 \* max\(18vh, 140px\)\);/);
});

test('M-7: the veil colours are tokens in both themes; no colour is written in the motion file', () => {
  assert.doesNotMatch(css(), /#[0-9a-f]{3,8}\b|rgba?\(|hsla?\(/i);
  const t = parseThemes(readText('src/css/tokens.css'));
  for (const theme of ['light', 'dark']) assert.ok(t[theme]['--bg-move-wash'], `--bg-move-wash in ${theme}`);
  assert.match(css(), /body::after\s*\{[^}]*background:\s*var\(--bg-move-wash\)/);
});

test('M-8: the version rose from 1.4.4 (now 1.4.10, pinned by T1410-7) in all three places (rule 18)', () => {
  assert.equal(readJson('package.json').version, '1.4.10');
  assert.equal(readJson('config/app.config.json').appVersion, '1.4.10');
  assert.match(readText('sw.js'), /const VERSION = '1\.4\.10';/);
});
