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
  // Preloaded like Heebo: without it, the small file can arrive just after the home is shown and swap the font there
  // (stage13-release R21, CLS 0.355 on home in 3 of 6 runs).
  assert.match(readText('index.html'), /<link rel="preload" href="\.\/assets\/fonts\/FreeSerifBold-subset\.woff2" as="font" type="font\/woff2" crossorigin>/);
});

test('Q5 reduced motion: the setup card never transitions its place when the home appears (stage13-release R21, CLS 0.355)', () => {
  // The reduced-motion rule gives every property a 1ms transition. If the styles were computed once during start-up (a font
  // that loads quickly does that), "setup" kept its old place for a frame when the first render moved it down.
  assert.match(readText('src/css/main.css'), /@media \(prefers-reduced-motion: reduce\) \{\n  \.card\.surface, \.setup, /);
});

// 1.3.2: the exact version is pinned by tests/qa-132.test.js; here, the same version in all three places
test('Q4 version 1.3.1 or later, the same everywhere it appears', () => {
  const v = JSON.parse(readText('package.json')).version;
  assert.match(v, /^1\.3\.([1-9]|\d{2,})$|^1\.([4-9]|\d{2,})\.\d+$|^([2-9]|\d{2,})\.\d+\.\d+$/);
  assert.equal(JSON.parse(readText('config/app.config.json')).appVersion, v);
  assert.ok(readText('sw.js').includes(`VERSION = '${v}'`));
});

// Owner, 2026-11-28 (00:29 IL): the home hero has no card. "הטיול שלכם:" and the country under it sit straight on the
// background, readable by the same halo as the budget title. Logic and data unchanged.
test('Q6 home hero: "הטיול שלכם:" and the country straight on the background, no plate', () => {
  assert.equal(JSON.parse(readText('locales/he.json'))['home.eyebrow'], 'הטיול שלכם:');
  assert.equal(JSON.parse(readText('locales/en.json'))['home.eyebrow'], 'Your trip:');
  assert.match(readText('index.html'), /<p class="eyebrow" data-i18n="home.eyebrow">הטיול שלכם:<\/p>\s*<h1 class="display" data-slot="country"><\/h1>/);
  const css = readText('src/css/design-130.css');
  assert.doesNotMatch(css, /:is\(#panel-home \.hero, /, 'the home hero is not in the glass list');
  assert.match(css, /#panel-home \.hero :is\(\.eyebrow, \.display\) \{ filter: var\(--halo-title\); \}/);
  // no shade either (owner, 2026-11-28: the middle picture, halo only): nothing is drawn behind the hero
  assert.doesNotMatch(css, /#panel-home \.hero::before/);
  assert.doesNotMatch(readText('src/css/tokens.css'), /--hero-shade/);
  // the contrast guard reports the hero as KNOWN instead of failing on it
  const guard = readText('scripts/qa/design-130-browser.cjs');
  assert.match(guard, /known: !!el\.closest\('#panel-home \.hero'\)/);
  assert.match(guard, /!r\.known && r\.worst < r\.need/);
});
