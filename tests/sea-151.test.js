// 1.5.1 (owner, 2026-12-09, final plan, PR 4): the sea of the dark home moves. Not a faint glint: see-through layers that
// move at their own speed, like the clouds of the light home (far crests, near crests, sun sparkles, soft sunlight),
// made in the project by code (docs/brand-source/bg/generators/sea_waves.py). CSS and local files only, no script.
// Only transform and opacity move; reduced motion keeps it still; nothing on any other screen, in light, in onboarding
// or while the app boots. The browser half is scripts/qa/sea-151-browser.cjs.
// Written before the change (rule 12): every test here ran and failed on an assertion first.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, readText, readJson } from './helpers.js';
import { parseThemes } from '../src/js/core/contrast.js';

const CSS = 'src/css/sea-151.css';
const css = () => (existsSync(join(ROOT, CSS)) ? readText(CSS).replace(/\/\*[\s\S]*?\*\//g, '') : '');
const rules = () => [...css().matchAll(/([^{}@]+)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2] }));
const ASSETS = ['assets/bg/home-dark-waves-far.webp', 'assets/bg/home-dark-waves-near.webp', 'assets/bg/home-dark-glints.webp'];
const SHOW = /^html\[data-theme="dark"\](?:\[data-theme\])*:not\(\[data-onboarding\]\):has\(#panel-home:not\(\[hidden\]\):not\(\[data-boot\]\)\) \.sea$/;
// width and height of a WebP (VP8X canvas, or a lossy / lossless frame), and whether it has an alpha channel
function webp(file) {
  const b = readFileSync(join(ROOT, file)); assert.equal(b.toString('latin1', 0, 4), 'RIFF'); assert.equal(b.toString('latin1', 8, 12), 'WEBP');
  const kind = b.toString('latin1', 12, 16);
  if (kind === 'VP8X') return { w: 1 + b.readUIntLE(24, 3), h: 1 + b.readUIntLE(27, 3), alpha: (b[20] & 0x10) !== 0 };
  if (kind === 'VP8L') { const v = b.readUInt32LE(21); return { w: 1 + (v & 0x3fff), h: 1 + ((v >> 14) & 0x3fff), alpha: ((v >> 28) & 1) === 1 }; }
  return { w: b.readUInt16LE(26) & 0x3fff, h: b.readUInt16LE(28) & 0x3fff, alpha: false };
}

test('S151-1 the three sea layers are local, see-through, small, precached and credited; the generator is kept', () => {
  const sw = readText('sw.js'); const credits = readText('CREDITS.md');
  for (const f of ASSETS) {
    assert.ok(existsSync(join(ROOT, f)), f);
    assert.ok(readFileSync(join(ROOT, f)).length < 200 * 1024, `${f} stays small`);
    assert.ok(webp(f).alpha, `${f} is see-through (alpha)`);
    assert.match(sw, new RegExp(`'\\./${f.replace(/[./]/g, (c) => `\\${c}`)}'`), `${f} is precached`);
    assert.ok(credits.includes(f), `${f} is in CREDITS.md`);
  }
  // the crest tiles are as wide as the photo's own box, and every tile wraps (the CSS loops them one tile down)
  assert.deepEqual([webp(ASSETS[0]).w, webp(ASSETS[1]).w], [1024, 1024]);
  assert.ok(existsSync(join(ROOT, 'docs/brand-source/bg/generators/sea_waves.py')));
});

test('S151-2 the stylesheet loads after tools-150.css, is precached, colours only through tokens, no outside address', () => {
  assert.ok(css().length > 0, CSS);
  const html = readText('index.html');
  assert.ok(html.indexOf('href="./src/css/sea-151.css"') > html.indexOf('href="./src/css/tools-150.css"'));
  assert.match(readText('sw.js'), /'\.\/src\/css\/sea-151\.css'/);
  assert.doesNotMatch(css(), /#[0-9A-Fa-f]{3,8}\b|rgba?\(|hsla?\(|https?:\/\//);
});

test('S151-3 the layers are one empty, hidden-from-reading element before the app, far to near', () => {
  const html = readText('index.html');
  const m = html.match(/<div class="sea" aria-hidden="true">([\s\S]*?)<\/div><\/div>/);
  assert.ok(m, 'div.sea[aria-hidden]');
  assert.ok(html.indexOf('<div class="sea"') < html.indexOf('<div class="app">'));
  assert.equal(m[1].replace(/<[^>]+>/g, '').trim(), '', 'no text inside');
  const order = ['sea-img', 'sea-far', 'sea-near', 'sea-sun', 'sea-glint'].map((c) => m[1].indexOf(c));
  assert.ok(order.every((v, i) => v > -1 && (i === 0 || v > order[i - 1])), `order ${order}`);
  assert.equal((m[1].match(/<i><\/i>/g) || []).length, 4, 'far, near and two sets of sparkles');
});

test('S151-4 shown only on the dark home, after boot, outside onboarding; hidden everywhere else', () => {
  const r = rules();
  assert.ok(r.some((x) => x.sel === '.sea' && /display:\s*none/.test(x.body)), 'hidden by default');
  const shows = r.filter((x) => /display:\s*block/.test(x.body));
  assert.ok(shows.length === 1 && SHOW.test(shows[0].sel), shows.map((x) => x.sel).join(' | '));
  assert.match(shows[0].body, /position:\s*fixed/); assert.match(shows[0].body, /z-index:\s*-1/); assert.match(shows[0].body, /pointer-events:\s*none/);
});

test('S151-5 layers at different speeds, toward the shore, only transform and opacity, all still with reduced motion', () => {
  const c = css();
  const motion = c.slice(c.indexOf('@media (prefers-reduced-motion: no-preference)'));
  assert.ok(c.indexOf('@media (prefers-reduced-motion: no-preference)') > 0);
  assert.doesNotMatch(c.slice(0, c.indexOf('@media (prefers-reduced-motion: no-preference)')), /animation/, 'no animation outside the motion block');
  const time = (sel) => Number((motion.match(new RegExp(`\\${sel} > i \\{[^}]*--sea-time:\\s*([\\d.]+)s`)) || [])[1]);
  assert.ok(time('.sea-far') > time('.sea-near'), 'far crests slower than near ones');
  assert.ok(time('.sea-near') > 0 && time('.sea-glint') >= 6, 'nothing fast');
  const kf = [...c.matchAll(/@keyframes (sea-[\w-]+) \{([\s\S]*?\})\s*\}/g)];
  assert.deepEqual(kf.map((k) => k[1]).sort(), ['sea-roll-151', 'sea-sun-151']);
  for (const k of kf) for (const p of k[2].matchAll(/([a-z-]+)\s*:/g)) assert.ok(['transform', 'opacity'].includes(p[1]), `${k[1]} moves ${p[1]}`);
  assert.match(kf.find((k) => k[1] === 'sea-roll-151')[2], /from \{ transform: translateY\(0\); \} to \{ transform: translateY\(var\(--sea-tile\)\); \}/, 'one tile down, seamless');
  assert.match(motion, /\.sea-sun \{[^}]*animation: sea-sun-151 (\d+)s ease-in-out infinite alternate/);
  assert.ok(Number(motion.match(/sea-sun-151 (\d+)s/)[1]) >= 12, 'the sunlight drifts slowly: no flicker');
});

test('S151-6 the box follows the background: the same scroll motion and the same box as body::before (motion-145)', () => {
  const m145 = readText('src/css/motion-145.css');
  const box = m145.match(/body::before \{ (top: [^;]+; bottom: [^;]+;)/)[1];
  const c = css(); const sup = c.slice(c.indexOf('@supports (animation-timeline: scroll())'));
  assert.ok(c.indexOf('@supports (animation-timeline: scroll())') > c.indexOf('@media (prefers-reduced-motion: no-preference)'));
  assert.ok(sup.includes(box), `same box: ${box}`);
  assert.match(sup, /animation: bg-move-145 linear both; animation-timeline: scroll\(root block\); animation-range: 0 900px;/);
});

test('S151-7 the photo box: cover at centre 40%, from the real size of the dark home photo', () => {
  const photo = webp('assets/bg/home-dark-sunset.webp');
  assert.match(readText('src/css/design-130.css'), /home-dark-sunset\.webp"\) center 40% \/ cover/);
  const img = rules().find((r) => r.sel === '.sea-img');
  assert.ok(img, '.sea-img');
  assert.match(img.body, new RegExp(`width: max\\(100cqw, 100cqh \\* ${photo.w} / ${photo.h}\\)`));
  assert.match(img.body, new RegExp(`height: max\\(100cqh, 100cqw \\* ${photo.h} / ${photo.w}\\)`));
  assert.match(img.body, /top: calc\(\(100cqh - max\(100cqh, 100cqw \* \d+ \/ \d+\)\) \* \.4\)/);
  // the bands sit on the water of the photo: from the horizon (34% of its height) down to the surf (about 52%)
  const top = (sel) => Number((rules().find((r) => r.sel === sel)?.body.match(/top:\s*([\d.]+)%/) || [])[1]);
  assert.ok(top('.sea-far') >= 33 && top('.sea-far') <= 36, `far ${top('.sea-far')}`);
  assert.ok(top('.sea-near') > top('.sea-far') && top('.sea-near') < 45, `near ${top('.sea-near')}`);
});

test('S151-8 the new tokens are in dark only', () => {
  const t = parseThemes(readText('src/css/tokens.css'));
  for (const k of ['--sea-sun', '--sea-band-fade', '--sea-glint-fade']) {
    assert.ok(t.dark[k], `${k} in dark`); assert.equal(t.light[k], undefined, `${k} not in light`);
    assert.match(css(), new RegExp(`var\\(${k}\\)`), `${k} used`);
  }
});

test('S151-9 the version rose from 1.5.0 (now 1.7.14, pinned by R177-5) in all three places (rule 18)', () => {
  assert.equal(readJson('package.json').version, '1.7.14');
  assert.equal(readJson('config/app.config.json').appVersion, '1.7.14');
  assert.match(readText('sw.js'), /const VERSION = '1\.7\.14';/);
});
