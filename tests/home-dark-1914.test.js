// 1.9.14 (owner, 2026-12-30, option 1 "gentle"): on the dark home the moving sea shows through the cards. The cards, the
// shortcut tiles and the emergency button turn into dark glass; the "tools" title loses its plate for a soft shade; the
// bottom of the photo gets darker. Only the dark home, only looks: the pass, the order of the screen, light and data stay.
// The browser half (contrast on real pixels, light unchanged) is scripts/qa/home-dark-1914-browser.cjs.
// Written before the change (rule 12): every test here ran and failed on an assertion first.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, readText, readJson } from './helpers.js';
import { parseThemes } from '../src/js/core/contrast.js';

const CSS = 'src/css/home-dark-1914.css';
const css = () => (existsSync(join(ROOT, CSS)) ? readText(CSS).replace(/\/\*[\s\S]*?\*\//g, '') : '');
const rules = () => [...css().matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2] }));
const TOKENS = ['--home-glass', '--home-glass-line', '--home-glass-warm', '--home-head-shade', '--home-head-halo', '--home-floor'];

test('H1914-1 the stylesheet loads last, is precached, colours only through tokens, no outside address', () => {
  assert.ok(css().length > 0, CSS);
  const links = [...readText('index.html').matchAll(/<link rel="stylesheet" href="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(links.at(-1), './src/css/home-dark-1914.css');
  assert.match(readText('sw.js'), /'\.\/src\/css\/home-dark-1914\.css'/);
  assert.doesNotMatch(css(), /#[0-9A-Fa-f]{3,8}\b|rgba?\(|hsla?\(|https?:\/\//);
});

test('H1914-2 every rule is the dark theme and the home panel only, outside onboarding; the pass is never touched', () => {
  const r = rules(); assert.ok(r.length >= 4, `${r.length} rules`);
  for (const { sel } of r) {
    assert.match(sel, /^html\[data-theme="dark"\][^\s]*:not\(\[data-onboarding\]\)/, sel); assert.match(sel, /#panel-home/, sel);
    assert.equal((sel.match(/html\[/g) || []).length, 1, `one selector, fully scoped: ${sel}`);
    assert.doesNotMatch(sel.replaceAll(':not(.talk-open)', ''), /\.pass|\.talk-open|\.hero/, sel);
  }
});

test('H1914-3 the glass keeps text readable: dark enough to stand on its own, solid where the phone asks for less transparency', () => {
  const t = parseThemes(readText('src/css/tokens.css'));
  const alpha = Number((String(t.dark['--home-glass']).match(/([\d.]+)\)$/) || [])[1]);
  assert.ok(alpha >= 0.72 && alpha <= 0.8, `alpha ${alpha}`);
  const glass = rules().find(({ body }) => /var\(--home-glass\)/.test(body) && /backdrop-filter:\s*blur\(/.test(body));
  assert.ok(glass, 'a glass rule');
  for (const part of ['.home-sos', '.card', '.tile']) assert.ok(glass.sel.includes(part), part);
  assert.match(glass.body, /-webkit-backdrop-filter:\s*blur\(/, 'the iPhone spelling too');
  const c = css(); const less = c.slice(c.indexOf('@media (prefers-reduced-transparency: reduce)'));
  assert.ok(c.includes('@media (prefers-reduced-transparency: reduce)'));
  assert.match(less, /background:\s*var\(--surface\)/); assert.match(less, /backdrop-filter:\s*none/);
});

test('H1914-4 the emergency button keeps its red border; nothing is moved, hidden or resized', () => {
  const r = rules(); assert.ok(r.length > 0);
  for (const { sel, body } of r) {
    assert.doesNotMatch(body, /(^|[;\s])(order|display|width|height|margin|transform|font-size|visibility|opacity)\s*:/, sel);
    if (/border-color/.test(body)) assert.doesNotMatch(sel, /\.home-sos/, 'the red border stays');
  }
});

test('H1914-5 the new tokens are in dark only, and all are used', () => {
  const t = parseThemes(readText('src/css/tokens.css'));
  for (const k of TOKENS) {
    assert.ok(t.dark[k], `${k} in dark`); assert.equal(t.light[k], undefined, `${k} not in light`);
    assert.ok(css().includes(`var(${k})`), `${k} used`);
  }
});

test('H1914-6 the version rose from 1.9.13 in all three places (rule 18)', () => {
  assert.equal(readJson('package.json').version, '1.9.16');
  assert.equal(readJson('config/app.config.json').appVersion, '1.9.16');
  assert.match(readText('sw.js'), /const VERSION = '1\.9\.16';/);
});
