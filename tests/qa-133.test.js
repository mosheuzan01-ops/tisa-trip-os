// 1.3.3 (owner, 2026-11-30): two new backgrounds and one link.
//   Design: the dark home shows the owner's sea-and-rocks sunset; the dark tools screen shows the owner's lagoon.
//           The light home, the light tools screen and the dark budget screen keep their images.
//   Navigation: the title "תקציב הטיול" on the back of the pass opens the budget screen, through the existing
//           data-go mechanism (app.js), with a small arrow. The link sits next to the pass, never inside it (a button
//           cannot hold a button), and the pass's own rules stay byte for byte (tests/design-130.test.js D13-4).
// No swipe navigation (owner decision). Logic, data, storage keys and budget figures are unchanged.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { ROOT, readText, readJson } from './helpers.js';

const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '');
const sha = (f) => createHash('sha256').update(readFileSync(join(ROOT, f))).digest('hex');
const bgRule = (theme, panel) => {
  const m = strip(readText('src/css/design-130.css')).match(new RegExp(`html\\[data-theme="${theme}"\\][^{]*#panel-${panel}:not\\(\\[hidden\\]\\)\\) body::before\\s*\\{([^}]*)\\}`));
  return m ? m[1] : '';
};

// The owner's own Meta AI images. They arrived at 764KB and 473KB, over the 450KB cap of D13-6, so each is re-encoded
// once (WebP q88, XMP kept) and its original is kept byte for byte in docs/brand-source/bg/.
const NEW_BG = {
  'assets/bg/home-dark-sunset.webp': '0b449c4c40fd9d572c8c23a039e7d50872b46bcd30d770e3bd76ce54fe4dec50',
  'assets/bg/tools-dark-lagoon.webp': '131eeed158f91320a743e8e35987ea34ffda5b0e652edd27e0847da5f2619311',
};

// 1.3.4: the exact version is pinned by tests/info-134.test.js (Q134-1); here, the same version in all three places
test('Q133-1 one version everywhere it appears', () => {
  const v = JSON.parse(readText('package.json')).version;
  assert.equal(readJson('config/app.config.json').appVersion, v);
  assert.ok(readText('sw.js').includes(`VERSION = '${v}'`));
});

test('Q133-2 the two new backgrounds are the owner images, credited and precached; the originals are kept', () => {
  assert.equal(sha('docs/brand-source/bg/home-dark-sunset.original.webp'), '04c3615a2d5345cc26874061309911c4938aa46824208dd44e2ce1fef2dfe27b', 'the original, byte for byte');
  assert.equal(sha('docs/brand-source/bg/tools-dark-lagoon.original.webp'), 'c1038208f3bca3657b1d6d16b286de00b0619cac04968727cf64e3f5824dd0a8', 'the original, byte for byte');
  const sw = readText('sw.js'); const credits = readText('CREDITS.md');
  for (const [f, hash] of Object.entries(NEW_BG)) {
    assert.ok(existsSync(join(ROOT, f)), `${f} exists`);
    assert.equal(sha(f), hash, `${f} is the owner's file`);
    assert.ok(sw.includes(`'./${f}'`), `${f} is precached for offline`);
    assert.ok(credits.includes(hash), `${f} is in CREDITS.md`);
  }
});

test('Q133-3 dark home and dark tools use the new images; light home, light tools and dark budget do not change', () => {
  assert.match(bgRule('dark', 'home'), /home-dark-sunset\.webp/);
  assert.match(bgRule('dark', 'tools'), /tools-dark-lagoon\.webp/);
  // exactly the 1.3.2 rules
  assert.equal(bgRule('light', 'home').trim(), 'background: var(--veil-home), url("../../assets/bg/home-light-beach.webp") center / cover no-repeat, var(--bg);');
  assert.equal(bgRule('light', 'tools').trim(), 'background: var(--veil-route), url("../../assets/bg/home-light-mist.webp") center 60% / cover no-repeat, var(--bg);');
  assert.equal(bgRule('dark', 'money').trim(), 'background: var(--veil-money), url("../../assets/bg/home-dark-gold.webp") center 40% / cover no-repeat, var(--bg);');
  assert.equal(sha('assets/bg/home-dark-gold.webp'), '5af42e84f31d52d53b662f31bbef00a3202cb54d1ccad25add0ad9012d061d72', 'the gold image itself is not replaced');
});

test('Q133-4 the budget title link: one real button next to the pass, existing data-go="money", named for screen readers', () => {
  const html = readText('index.html');
  const passOpen = html.indexOf('<button class="pass"');
  const passClose = html.indexOf('</button>', html.indexOf('data-slot="kpi-left"'));
  const link = html.indexOf('class="budget-title-link"');
  assert.ok(passOpen > 0 && link > passClose, 'the link comes after the pass button closes, not inside it');
  const tag = html.slice(html.lastIndexOf('<button', link), html.indexOf('>', link) + 1);
  assert.match(tag, /type="button"/);
  assert.match(tag, /data-go="money"/, 'the same navigation as the tab and the shortcut tile');
  assert.match(tag, /data-i18n-label="budget\.openScreen"/);
  const he = readJson('locales/he.json'); const en = readJson('locales/en.json');
  assert.equal(he['budget.openScreen'], 'פתיחת מסך התקציב');
  assert.ok(en['budget.openScreen'], 'English label');
  // the arrow is the drawn arrow used by the tools rows, never a typed glyph
  const inner = html.slice(html.indexOf('>', link) + 1, html.indexOf('</button>', link));
  assert.doesNotMatch(inner.replace(/<[^>]*>/g, ''), /[‹›<>←→]/, 'no typed arrow glyph');
  assert.match(inner, /<use href="\.\/assets\/icons\.svg#i-prev"\/>/, 'the drawn chevron from the icon set');
});

test('Q133-5 no new script and no new route: the link is wired by the existing [data-go] loop', () => {
  const app = readText('src/js/app.js');
  assert.match(app, /for \(const el of \$\$\('\[data-go\]'\)\) el\.addEventListener\('click', \(\) => go\(el\.dataset\.go\)\);/);
  assert.doesNotMatch(app, /budget-title-link|openScreen/);
  for (const f of ['src/js/app.js', 'src/js/swipe.js']) if (existsSync(join(ROOT, f))) assert.doesNotMatch(readText(f), /touchstart|swipe/i, `${f}: no swipe navigation`);
});

test('Q133-6 the link is shown only while the budget side is up, and its stylesheet never names the pass', () => {
  const f = 'src/css/design-133.css';
  assert.ok(existsSync(join(ROOT, f)), `${f} exists`);
  const c = strip(readText(f));
  assert.doesNotMatch(c, /\.pass\b|pass-inner|\.face\b|\.metal\b/, 'the pass is out of reach');
  assert.match(c, /\[aria-pressed="true"\]\s*\+\s*\.budget-title-link/, 'visible only after the flip');
  assert.match(c, /\.budget-title-link\s*\{[^}]*visibility:\s*hidden/, 'hidden (also from Tab and screen readers) on the front side');
  assert.doesNotMatch(c, /#[0-9a-f]{3,8}\b|rgba?\(/i, 'no colour here: colours come from tokens.css');
  assert.ok(readText('index.html').includes('<link rel="stylesheet" href="./src/css/design-133.css">'));
  assert.ok(readText('sw.js').includes("'./src/css/design-133.css'"), 'precached');
});
