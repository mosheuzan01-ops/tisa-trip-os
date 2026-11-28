// 1.3.1: fixes from the pre-publish QA of 2026-11-28 (docs/GOALS_1.3.1.md). Design and logic of 1.3.0 stay as approved.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const readText = (f) => readFileSync(join(ROOT, f), 'utf8');
const size = (f) => statSync(join(ROOT, f)).size;

test('Q1 budget figures: a total wider than its card is shrunk to fit, never pushing the screen sideways', () => {
  const css = readText('src/css/design-130.css');
  assert.match(css, /#panel-money \.money-total-card, html\[data-theme\]\[data-theme\] \.total-show \{ min-width: 0; \}/);
  assert.match(css, /\.total-show \{ grid-template-columns: minmax\(0, 1fr\); \}/);
  assert.match(css, /\[data-slot="total-amount"\], \[data-slot="money-free"\] \{ transition-property: none; \}/);
  assert.match(readText('src/js/fit-figures.js'), /export function fitFigures\(slots\)/);
  const js = readText('src/js/money-view.js');
  assert.match(js, /const FIT_SLOTS = \{ 'total-amount': 'box', 'money-free': 'screen' \}/);
  assert.match(js, /new ResizeObserver\(refit\)/);
  assert.match(js, /const refit = \(\) => \{ if \(moneyRendered\) requestAnimationFrame\(\(\) => fitFigures\(FIT_SLOTS\)\); \};/);
  assert.match(readText('sw.js'), /'\.\/src\/js\/fit-figures\.js'/);
});

test('Q2 the route caption is drawn right to left in Hebrew, so it is not marked .ltr', () => {
  assert.match(readText('index.html'), /<p class="stops-head" data-slot="stops-head" aria-hidden="true" hidden><\/p>/);
});

test('Q3 the headline font is a small woff2 subset (Hebrew, Latin, digits, currency); the full TTF stays only as its GPL source', () => {
  const woff = 'assets/fonts/FreeSerifBold-subset.woff2';
  assert.ok(existsSync(join(ROOT, woff)), 'subset exists');
  assert.ok(size(woff) < 120_000, `subset is small (${existsSync(join(ROOT, woff)) ? size(woff) : 0} bytes)`);
  assert.equal(readFileSync(join(ROOT, woff)).subarray(0, 4).toString('latin1'), 'wOF2');
  const css = readText('src/css/fonts.css');
  assert.match(css, /url\("\.\.\/\.\.\/assets\/fonts\/FreeSerifBold-subset\.woff2"\) format\("woff2"\)/);
  assert.doesNotMatch(css, /FreeSerifBold\.ttf/);
  const sw = readText('sw.js');
  assert.match(sw, /'\.\/assets\/fonts\/FreeSerifBold-subset\.woff2'/);
  assert.doesNotMatch(sw, /FreeSerifBold\.ttf/, 'the 2MB TTF is not precached');
  assert.ok(existsSync(join(ROOT, 'docs/brand-source/fonts/FreeSerifBold.ttf')), 'the unmodified source stays in the repository (GPL)');
  assert.ok(!existsSync(join(ROOT, 'assets/fonts/FreeSerifBold.ttf')), 'the 2MB TTF is no longer an app asset');
  assert.match(readText('assets/fonts/LICENSE-FreeFont.txt'), /FreeSerifBold-subset\.woff2/);
  assert.match(readText('CREDITS.md'), /FreeSerifBold-subset\.woff2/);
});

test('Q4 version 1.3.1 everywhere it appears', () => {
  assert.equal(JSON.parse(readText('package.json')).version, '1.3.1');
  assert.equal(JSON.parse(readText('config/app.config.json')).appVersion, '1.3.1');
  assert.match(readText('sw.js'), /VERSION = '1\.3\.1'/);
});
