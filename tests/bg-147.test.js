// 1.4.7 (owner, 2026-12-08, design round 3, decisions 3, 4, 5): new backgrounds, as approved on the board.
// Dark budget: the owner's night sky (sharpened x2) under a lighter veil, a slow drift of the sky and a mist layer
// that crosses the screen (decision 3: "must be animated"). Light settings and Travel Talk: the contour lines, redrawn
// as SVG (decision 4, with the scroll motion of 1.4.5). Dark settings and Travel Talk: the gold "wood" texture
// (home-dark-gold.webp, decision 5). Reduced motion: still. Onboarding: untouched.
// The browser half is scripts/qa/bg-147-browser.cjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { ROOT, readText, readJson } from './helpers.js';
import { parseThemes } from '../src/js/core/contrast.js';

const CSS = 'src/css/bg-147.css';
const css = () => (existsSync(join(ROOT, CSS)) ? readText(CSS).replace(/\/\*[\s\S]*?\*\//g, '') : '');
const sha = (f) => createHash('sha256').update(readFileSync(join(ROOT, f))).digest('hex');
// the new files, pinned: night = the owner's image (docs/brand-source/bg/budget-dark-night.original.webp) blurred 0.9,
// Lanczos x2, unsharp, light grain; mist and contour = made in the project by code (docs/brand-source/bg/generators)
const NEW = {
  'assets/bg/budget-dark-night.webp': '7ec1717910242a7c2c7713226391be0b32971e65cdd7b71fe6185bce48db0304',
  'assets/bg/budget-dark-mist.webp': '06ea6d7cf5e47c759a3cfe42c9cbc8ec542b8c6878129ec126ddbd331788d349',
  'assets/bg/settings-light-contour.svg': '479215976fecb758339735fb20fabc83a049b3ea8e43b42e00e02ef58a5b5860',
};
const ORIGINAL = ['docs/brand-source/bg/budget-dark-night.original.webp', '38b672f386634743f3792dcdeebcb09b0a13898e59b24ab03d8685a3d12b30ca'];
const rules = () => [...css().matchAll(/([^{}@]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2] }));
const ruleFor = (re) => rules().filter((r) => re.test(r.sel) && /background/.test(r.body)); // the rule that paints (the motion rules are B-6)

test('B-1: the three new files are the approved ones (pinned), small, precached and credited; the source is kept', () => {
  const sw = readText('sw.js'); const credits = readText('CREDITS.md');
  for (const [file, hash] of Object.entries(NEW)) {
    assert.ok(existsSync(join(ROOT, file)), `${file} exists`);
    assert.equal(sha(file), hash, `${file} is the approved file`);
    assert.ok(readFileSync(join(ROOT, file)).length < 450 * 1024, `${file} stays small`);
    assert.match(sw, new RegExp(`'\\./${file.replace(/[./]/g, (c) => `\\${c}`)}'`), `${file} is precached`);
    assert.ok(credits.includes(file), `${file} is in CREDITS.md`);
  }
  assert.equal(sha(ORIGINAL[0]), ORIGINAL[1], 'the owner image, byte for byte');
  assert.ok(credits.includes(ORIGINAL[0]));
  for (const g of ['mist.py', 'contour_svg.py']) assert.ok(existsSync(join(ROOT, 'docs/brand-source/bg/generators', g)), g);
  const svg = readText('assets/bg/settings-light-contour.svg');
  assert.doesNotMatch(svg, /<script|<foreignObject|on\w+=|href="http/i, 'the SVG is a plain drawing');
});

test('B-2: the stylesheet loads after purple-146.css, is precached, colours only through tokens, no outside address', () => {
  const html = readText('index.html'); const at = html.indexOf('src/css/bg-147.css');
  assert.ok(at > 0 && html.indexOf('src/css/purple-146.css') < at);
  assert.match(readText('sw.js'), /'\.\/src\/css\/bg-147\.css'/);
  const c = css(); assert.ok(c.length > 0);
  assert.doesNotMatch(c, /#[0-9A-Fa-f]{3,8}\b|rgba?\(|hsla?\(/);
  assert.doesNotMatch(c, /https?:\/\//);
});

test('B-3: tokens: --veil-night in dark only, --bg-contour in light only, with the approved values', () => {
  const t = parseThemes(readText('src/css/tokens.css'));
  assert.equal(t.dark['--veil-night'], 'linear-gradient(180deg, rgba(7, 7, 8, .5) 0%, rgba(7, 7, 8, .3) 30%, rgba(7, 7, 8, .25) 60%, rgba(7, 7, 8, .45) 100%)');
  assert.equal(t.light['--bg-contour'], '#F7F2E9');
  assert.equal(t.light['--veil-night'], undefined); assert.equal(t.dark['--bg-contour'], undefined);
});

test('B-4: dark budget: the night sky under the lighter veil, and the mist layer; light budget unchanged', () => {
  const sky = ruleFor(/^html\[data-theme="dark"\][^ ]*:not\(\[data-onboarding\]\):has\(#panel-money:not\(\[hidden\]\)\) body::before$/);
  assert.equal(sky.length, 1);
  assert.match(sky[0].body, /background:\s*var\(--veil-night\),\s*url\("\.\.\/\.\.\/assets\/bg\/budget-dark-night\.webp"\) center 62% \/ cover no-repeat,\s*var\(--bg\);/);
  const mist = ruleFor(/^html\[data-theme="dark"\][^ ]*:not\(\[data-onboarding\]\):has\(#panel-money:not\(\[hidden\]\)\)::after$/);
  assert.equal(mist.length, 1);
  assert.match(mist[0].body, /url\("\.\.\/\.\.\/assets\/bg\/budget-dark-mist\.webp"\) left top \/ 200vh 100vh repeat-x/);
  assert.match(mist[0].body, /position:\s*fixed;/); assert.match(mist[0].body, /pointer-events:\s*none;/); assert.match(mist[0].body, /z-index:\s*-1;/);
  assert.equal(ruleFor(/data-theme="light"[^ ]*#panel-money/).length, 0);
});

test('B-5: settings and Travel Talk: contour (light), gold wood (dark)', () => {
  for (const p of ['settings', 'talk']) {
    const l = ruleFor(new RegExp(`^html\\[data-theme="light"\\][^ ]*:not\\(\\[data-onboarding\\]\\):has\\(#panel-${p}:not\\(\\[hidden\\]\\)\\) body::before$`));
    assert.equal(l.length, 1, `light ${p}`);
    assert.match(l[0].body, /background:\s*url\("\.\.\/\.\.\/assets\/bg\/settings-light-contour\.svg"\) center 40% \/ cover no-repeat,\s*var\(--bg-contour\);/);
    const d = ruleFor(new RegExp(`^html\\[data-theme="dark"\\][^ ]*:not\\(\\[data-onboarding\\]\\):has\\(#panel-${p}:not\\(\\[hidden\\]\\)\\) body::before$`));
    assert.equal(d.length, 1, `dark ${p}`);
    assert.match(d[0].body, /background:\s*var\(--veil-money\),\s*url\("\.\.\/\.\.\/assets\/bg\/home-dark-gold\.webp"\) center 40% \/ cover no-repeat,\s*var\(--bg\);/);
  }
});

test('B-6: the budget sky moves only with motion allowed: drift and mist inside prefers-reduced-motion: no-preference', () => {
  const c = css();
  const outside = c.replace(/@media \(prefers-reduced-motion: no-preference\)\s*\{(?:[^{}]*\{[^{}]*\}|\s*@supports[^{]*\{(?:[^{}]*\{[^{}]*\})*\s*\})*\s*\}/g, '');
  assert.doesNotMatch(outside.replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*\s*\}/g, ''), /animation/, 'no animation outside the reduced-motion guard');
  assert.match(c, /@keyframes bg-drift-147\s*\{\s*from\s*\{\s*translate: 0 0; scale: 1;\s*\}\s*to\s*\{\s*translate: -3vw 1\.5vh; scale: 1\.07;\s*\}\s*\}/);
  assert.match(c, /@keyframes bg-mist-147\s*\{\s*from\s*\{\s*translate: 0 0;\s*\}\s*to\s*\{\s*translate: -200vh 0;\s*\}\s*\}/);
  assert.match(c, /animation:\s*bg-move-145 linear both, bg-drift-147 36s ease-in-out infinite alternate;\s*animation-timeline:\s*scroll\(root block\), auto;\s*animation-range:\s*0 900px, normal;/);
  assert.match(c, /animation:\s*bg-mist-147 70s linear infinite;/);
});

test('B-7: images only where allowed; every selector skips onboarding', () => {
  for (const r of rules()) if (/^html/.test(r.sel)) assert.match(r.sel, /:not\(\[data-onboarding\]\)/, r.sel);
});

test('B-8: the version rose from 1.4.6 (now 1.9.16, pinned by R177-5) in all three places (rule 18)', () => {
  assert.equal(readJson('package.json').version, '1.9.16');
  assert.equal(readJson('config/app.config.json').appVersion, '1.9.16');
  assert.match(readText('sw.js'), /const VERSION = '1\.9\.16';/);
});

test('B-9: a soft plate behind the lines the new backgrounds made hard to read (owner, 2026-12-08, option A)', () => {
  const t = parseThemes(readText('src/css/tokens.css'));
  assert.equal(t.light['--plate-soft'], 'rgba(247, 242, 233, .86)');
  assert.equal(t.dark['--plate-soft'], 'rgba(7, 7, 8, .62)');
  const c = css();
  assert.match(c, /\[data-theme="dark"\][^{]*#panel-money:not\(\[hidden\]\)\) #panel-money :is\([^)]*\.money-base, \.money-counts\)\s*\{[^}]*background:\s*var\(--plate-soft\);/);
  assert.match(c, /#panel-talk:not\(\[hidden\]\)\) #panel-talk > \.itin-head > p\s*\{[^}]*background:\s*var\(--plate-soft\);/);
});
