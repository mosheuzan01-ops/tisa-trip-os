// 1.4.6 (owner, 2026-12-08, design round 3, decision 6): purple in exactly two places, light theme only.
// (1) the "הכנות" (prep) folder on the light lists screen; (2) the label over the first stop on the light route screen.
// The dark route label stays orange. No purple anywhere else (the Travel Talk tile keeps its approved purple).
// The browser half (computed colours, a purple scan of 16 screens, contrast) is scripts/qa/purple-146-browser.cjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, readText, readJson } from './helpers.js';

const CSS = 'src/css/purple-146.css';
const css = () => (existsSync(join(ROOT, CSS)) ? readText(CSS).replace(/\/\*[\s\S]*?\*\//g, '') : '');
const tokens = () => readText('src/css/tokens.css');
// the declarations of one tokens.css rule, found by its exact selector
const block = (sel) => { const t = tokens(); const at = t.indexOf(`${sel} {`); return at < 0 ? '' : t.slice(at, t.indexOf('}', at)); };
const LIGHT_LISTS = "html[data-theme='light'][data-theme][data-theme][data-theme] #panel-checklist";
const LIGHT_ROUTE = "html[data-theme='light'][data-theme][data-theme][data-theme] #panel-itinerary";
const DARK_LISTS = "html[data-theme='dark'][data-theme][data-theme][data-theme] #panel-checklist";
const DARK_ROUTE = "html[data-theme='dark'][data-theme][data-theme][data-theme] #panel-itinerary";

test('P-1: the approved purples are tokens of the light lists and light route screens, with the values the owner saw', () => {
  const l = block(LIGHT_LISTS); const r = block(LIGHT_ROUTE);
  assert.match(l, /--prep-folder:\s*#DCCBF2;/);
  assert.match(l, /--prep-folder-glow:\s*#F4EDFC;/);
  assert.match(l, /--prep-tape:\s*rgba\(214, 196, 240, \.92\);/);
  assert.match(r, /--first-stop-ink:\s*#5A2A9E;/);
});

test('P-2: the dark theme gets none of them (the dark route label stays orange)', () => {
  for (const b of [block(DARK_LISTS), block(DARK_ROUTE)]) assert.doesNotMatch(b, /--prep-|--first-stop-ink/);
  assert.doesNotMatch(tokens(), /\[data-theme="dark"\][^{]*\{[^}]*--(prep-|first-stop-ink)/);
});

test('P-3: the stylesheet loads after motion-145.css, is precached, and colours only through those tokens', () => {
  const html = readText('index.html');
  const at = html.indexOf('src/css/purple-146.css');
  assert.ok(at > 0, 'index.html links src/css/purple-146.css');
  assert.ok(html.indexOf('src/css/motion-145.css') < at, 'after motion-145.css');
  assert.match(readText('sw.js'), /'\.\/src\/css\/purple-146\.css'/);
  const c = css();
  assert.ok(c.length > 0);
  assert.doesNotMatch(c, /#[0-9A-Fa-f]{3,8}\b|rgba?\(|hsla?\(/, 'no colour written in the file');
  for (const v of ['--prep-folder', '--prep-folder-glow', '--prep-tape', '--first-stop-ink']) assert.match(c, new RegExp(`var\\(${v}\\)`), v);
});

test('P-4: only the two approved places, and only in light', () => {
  const sels = [...css().matchAll(/([^{}]+)\{[^}]*\}/g)].map((m) => m[1].trim());
  assert.ok(sels.length >= 2);
  for (const s of sels) {
    assert.match(s, /^html\[data-theme='light'\]/, `"${s}" is light only`);
    assert.match(s, /#panel-checklist \.lists-progress > :nth-child\(2\)(::before)?$|#panel-itinerary \.itin-now-label$/, `"${s}" is one of the two places`);
  }
  // the prep folder is the second child of .lists-progress (after the hidden heading)
  const html = readText('index.html');
  const sec = html.slice(html.indexOf('class="card surface lists-progress"'));
  assert.match(sec, /^[^>]*>\s*<h2[^>]*>[^<]*<\/h2>\s*<button class="bar-row" type="button" data-jump="prep">/);
});

test('P-5: no other purple token (D8-1 allows the Travel Talk tile and these, nothing else; the pale glow #F4EDFC reads as grey)', () => {
  const hue = (hex) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255); const mx = Math.max(r, g, b); const mn = Math.min(r, g, b); const d = mx - mn;
    if (d < 0.08) return null; const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return (h * 60 + 360) % 360; };
  const purple = [...tokens().matchAll(/(--[\w-]+):\s*(#[0-9A-Fa-f]{6})/g)].filter(([, , hex]) => { const h = hue(hex); return h !== null && h >= 250 && h <= 345; }).map(([, n]) => n);
  assert.deepEqual([...new Set(purple.filter((n) => !n.startsWith('--talk-')))].sort(), ['--first-stop-ink', '--prep-folder']);
});

test('P-6: the version rose from 1.4.5 (now 1.4.10, pinned by T1410-7) in all three places (rule 18)', () => {
  assert.equal(readJson('package.json').version, '1.4.10');
  assert.equal(readJson('config/app.config.json').appVersion, '1.4.10');
  assert.match(readText('sw.js'), /const VERSION = '1\.4\.10';/);
});
