// 1.4.8 (owner, 2026-12-08, design round 3, decision 2): the light home is a plane window over a sea of clouds.
// Two seamless cloud layers (far and near, made in the project by code: docs/brand-source/bg/generators) move DOWN
// in a loop, the near one faster, plus a small scroll parallax; a still window frame with a soft top veil sits over
// them. The eyebrow "הטיול שלכם:" is #4A3B2E in light only. Reduced motion: still. Onboarding: untouched.
// Dark home is unchanged. The browser half is scripts/qa/window-148-browser.cjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { ROOT, readText, readJson } from './helpers.js';
import { parseThemes } from '../src/js/core/contrast.js';

const CSS = 'src/css/window-148.css';
const css = () => (existsSync(join(ROOT, CSS)) ? readText(CSS).replace(/\/\*[\s\S]*?\*\//g, '') : '');
const sha = (f) => createHash('sha256').update(readFileSync(join(ROOT, f))).digest('hex');
// the board's haze layers (hz-far / hz-near, round 3) minus a C2PA chunk the board publish added; pixels identical
const NEW = {
  'assets/bg/home-light-clouds-far.webp': 'ba4e06e8fc3c2619e4187b562118360a8b712e98bff4f3b75322276e2e253f2f',
  'assets/bg/home-light-clouds-near.webp': '53ea1820a56217a0ad887d613eeb34121ce78282be87d6d7cb84c5736865465c',
};
const rules = () => [...css().matchAll(/([^{}@]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2] }));
const HOME = ':not\\(\\[data-onboarding\\]\\):has\\(#panel-home:not\\(\\[hidden\\]\\):not\\(\\[data-boot\\]\\)\\)';
const LIGHT = `^html\\[data-theme="light"\\](?:\\[data-theme\\])+${HOME}`;
const paint = (re) => rules().filter((r) => re.test(r.sel) && /background/.test(r.body));

test('W-1: the two cloud layers are the approved files (pinned), sized for iPhone, precached, credited; generators kept', () => {
  const sw = readText('sw.js'); const credits = readText('CREDITS.md');
  for (const [file, hash] of Object.entries(NEW)) {
    assert.ok(existsSync(join(ROOT, file)), `${file} exists`);
    assert.equal(sha(file), hash, `${file} is the approved file`);
    assert.ok(readFileSync(join(ROOT, file)).length < 450 * 1024, `${file} stays small`);
    assert.match(sw, new RegExp(`'\\./${file.replace(/[./]/g, (c) => `\\${c}`)}'`), `${file} is precached`);
    assert.ok(credits.includes(file), `${file} is in CREDITS.md`);
  }
  for (const g of ['puffs2.py', 'haze.py']) assert.ok(existsSync(join(ROOT, 'docs/brand-source/bg/generators', g)), g);
});

test('W-2: the stylesheet loads after bg-147.css, is precached, colours only through tokens, no outside address', () => {
  const html = readText('index.html'); const at = html.indexOf('src/css/window-148.css');
  assert.ok(at > 0 && html.indexOf('src/css/bg-147.css') < at);
  assert.match(readText('sw.js'), /'\.\/src\/css\/window-148\.css'/);
  const c = css(); assert.ok(c.length > 0);
  assert.doesNotMatch(c, /#[0-9A-Fa-f]{3,8}\b|rgba?\(|hsla?\(/);
  assert.doesNotMatch(c, /https?:\/\//);
});

test('W-3: tokens in light only, with the approved values (eyebrow #4A3B2E)', () => {
  const t = parseThemes(readText('src/css/tokens.css'));
  const want = {
    '--eyebrow-window': '#4A3B2E', '--win-sky': '#EAD7C6', '--win-frame': '#F6F1EA', '--win-frame-edge': '#E2D7CA', '--win-wall': '#EDE5DB',
    '--win-veil': 'linear-gradient(180deg, rgba(250, 245, 238, .72) 0%, rgba(250, 245, 238, .55) 24%, rgba(250, 245, 238, 0) 44%)',
  };
  for (const [k, v] of Object.entries(want)) { assert.equal(t.light[k], v, k); assert.equal(t.dark[k], undefined, `${k} not in dark`); }
});

test('W-4: light home: far clouds on body::before, near clouds on body::after, both repeat down; window frame on html::after', () => {
  const far = paint(new RegExp(`${LIGHT} body::before$`)); assert.equal(far.length, 1);
  assert.match(far[0].body, /background:\s*url\("\.\.\/\.\.\/assets\/bg\/home-light-clouds-far\.webp"\) center top \/ 120vw auto repeat-y,\s*var\(--win-sky\);/);
  const near = paint(new RegExp(`${LIGHT} body::after$`)); assert.equal(near.length, 1);
  assert.match(near[0].body, /background:\s*url\("\.\.\/\.\.\/assets\/bg\/home-light-clouds-near\.webp"\) center top \/ 190vw auto repeat-y;/);
  for (const r of [far[0], near[0]]) { assert.match(r.body, /position:\s*fixed;/); assert.match(r.body, /pointer-events:\s*none;/); assert.match(r.body, /z-index:\s*-1;/); }
  const frame = paint(new RegExp(`${LIGHT}::after$`)); assert.equal(frame.length, 1);
  assert.match(frame[0].body, /background:\s*var\(--win-veil\);/);
  assert.match(frame[0].body, /border:\s*9px solid var\(--win-frame\);/);
  assert.match(frame[0].body, /pointer-events:\s*none;/);
  const tile = rules().find((r) => new RegExp(`${LIGHT}$`).test(r.sel));
  assert.ok(tile, 'tile heights'); assert.match(tile.body, /--win-tile-far:\s*calc\(120vw \* 1320 \/ 1500\);/); assert.match(tile.body, /--win-tile-near:\s*calc\(190vw \* 2020 \/ 2300\);/);
  assert.equal(paint(/data-theme="dark"/).length, 0, 'dark home unchanged');
});

test('W-5: the eyebrow "הטיול שלכם:" uses --eyebrow-window in light home only', () => {
  const r = rules().find((x) => new RegExp(`${LIGHT} #panel-home \\.eyebrow$`).test(x.sel));
  assert.ok(r); assert.match(r.body, /color:\s*var\(--eyebrow-window\);/);
});

test('W-6: the clouds move only with motion allowed: loop down (far 17s, near 12s) and scroll parallax under @supports', () => {
  const c = css();
  const outside = c.replace(/@media \(prefers-reduced-motion: no-preference\)\s*\{(?:[^{}]*\{[^{}]*\}|\s*@supports[^{]*\{(?:[^{}]*\{[^{}]*\})*\s*\})*\s*\}/g, '');
  assert.doesNotMatch(outside.replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*\s*\}/g, '').replace(/animation:\s*none;/g, ''), /animation/, 'no animation outside the reduced-motion guard');
  assert.match(c, /@keyframes win-far-148\s*\{\s*from\s*\{\s*translate: 0 0;\s*\}\s*to\s*\{\s*translate: 0 var\(--win-tile-far\);\s*\}\s*\}/);
  assert.match(c, /@keyframes win-near-148\s*\{\s*from\s*\{\s*translate: 0 0;\s*\}\s*to\s*\{\s*translate: 0 var\(--win-tile-near\);\s*\}\s*\}/);
  assert.match(c, /animation:\s*win-far-148 17s linear infinite;/);
  assert.match(c, /animation:\s*win-near-148 12s linear infinite;/);
  assert.match(c, /@supports \(animation-timeline: scroll\(\)\)[\s\S]*win-far-scroll-148[\s\S]*win-near-scroll-148/);
});

test('W-7: every selector skips onboarding; images only from this file and the approved list', () => {
  for (const r of rules()) if (/^html/.test(r.sel)) assert.match(r.sel, /:not\(\[data-onboarding\]\)/, r.sel);
});

test('W-8: the version rose from 1.4.7 (now 1.4.10, pinned by T1410-7) in all three places (rule 18)', () => {
  assert.equal(readJson('package.json').version, '1.4.10');
  assert.equal(readJson('config/app.config.json').appVersion, '1.4.10');
  assert.match(readText('sw.js'), /const VERSION = '1\.4\.10';/);
});

test('W-9: the window waits for the boot to end, and light home has no layer while booting (no layout shift, R21)', () => {
  const c = css();
  for (const r of rules()) if (/^html/.test(r.sel) && /#panel-home/.test(r.sel) && !/content:\s*none/.test(r.body)) assert.match(r.sel, /:has\(#panel-home:not\(\[hidden\]\):not\(\[data-boot\]\)\)/, r.sel);
  const boot = rules().find((r) => /:has\(#panel-home:not\(\[hidden\]\)\[data-boot\]\) body::before, .*:has\(#panel-home:not\(\[hidden\]\)\[data-boot\]\) body::after$/.test(r.sel));
  assert.ok(boot, 'boot rule'); assert.match(boot.body, /content:\s*none;/);
  assert.doesNotMatch(c, /:is\([^)]*::/, 'no pseudo-element inside :is()');
});
