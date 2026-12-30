// The public landing page (landing.html): what a search engine and a share preview read, and claims that match the app.
// From the Rankify report of 2026-12-30 (docs/evidence/landing-2026-12-30/).
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, PAGES_ORIGIN, readText } from './helpers.js';
import { TH } from '../data/packs/th.js';

const html = readText('landing.html');
const main = html.split('<main')[1].split('</main>')[0];
const text = main.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const meta = (key) => html.match(new RegExp(`<meta (?:name|property)="${key}" content="([^"]*)"`))?.[1] ?? null;
const schemas = [...html.matchAll(/<script type="application\/ld\+json">\s*([\s\S]*?)\s*<\/script>/g)].map((m) => JSON.parse(m[1]));
const WARNING = 'גרסה ניסיונית, המידע לא מאומת';

test('LP-1 title 50-60, description 140-160 characters, both with the keyword', () => {
  const title = html.match(/<title>([^<]*)<\/title>/)[1];
  assert.ok(title.length >= 50 && title.length <= 60, `title ${title.length}`);
  const description = meta('description');
  assert.ok(description.length >= 140 && description.length <= 160, `description ${description.length}`);
  for (const x of [title, description]) assert.match(x, /אפליקציית טיול/);
});

test('LP-2 the experimental warning stays: top badge, descriptions, body, FAQ and footer', () => {
  for (const key of ['description', 'og:description', 'twitter:description']) assert.ok(meta(key)?.includes(WARNING), key);
  assert.match(main, /class="beta">גרסה ניסיונית · המידע לא מאומת</);
  assert.match(main, /<p class="meta">[^<]*גרסה ניסיונית, המידע לא מאומת/);
  assert.match(main, /האם המידע באפליקציה מאומת\?<\/summary><p>לא\./);
});

test('LP-3 a shared link has a title, a text and a real picture', () => {
  for (const key of ['og:title', 'og:description', 'og:image', 'og:image:alt', 'og:locale', 'og:site_name', 'twitter:card', 'twitter:title', 'twitter:description', 'twitter:image']) assert.ok(meta(key), `${key} is there`);
  assert.equal(meta('twitter:image'), meta('og:image'));
  const file = join(ROOT, meta('og:image').replace(PAGES_ORIGIN, ''));
  assert.ok(existsSync(file), file);
  const png = readFileSync(file);
  assert.deepEqual([String(png.readUInt32BE(16)), String(png.readUInt32BE(20))], [meta('og:image:width'), meta('og:image:height')]);
});

test('LP-4 at least 300 words, one h1, and a real list of steps', () => {
  assert.ok(text.split(' ').length >= 300, `${text.split(' ').length} words`);
  assert.equal([...main.matchAll(/<h1/g)].length, 1);
  assert.ok([...(main.match(/<ol[\s\S]*?<\/ol>/)?.[0] ?? '').matchAll(/<li>/g)].length >= 3);
});

test('LP-5 the page ends with a way into the app, inside the project folder and not the domain root', () => {
  const links = [...main.matchAll(/<a class="cta" href="([^"]*)"/g)];
  assert.deepEqual(links.map((m) => m[1]), ['./', './']);
  assert.ok(links[1].index > main.indexOf('שאלות נפוצות'), 'the second one comes after the questions');
});

test('LP-6 claims match the app: its currencies, and Thailand as the one country with information', () => {
  assert.ok(!/(בכל|כל) מטבע/.test(html), 'not "any currency"');
  const codes = new Set(Object.keys(TH.planningRates).flatMap((k) => k.split('_')));
  assert.deepEqual([...codes].sort(), ['ILS', 'THB', 'USD']);
  assert.match(text, /שקל, באט ודולר/);
  assert.deepEqual(readdirSync(join(ROOT, 'data/info')), ['th.json']);
  assert.match(text, /תאילנד/);
});

test('LP-7 structured data: same questions as the page, a page address and date, and no invented ratings', () => {
  const app = schemas.find((x) => x['@type'] === 'SoftwareApplication');
  assert.equal(app.url, `${PAGES_ORIGIN}landing.html`);
  assert.equal(app.image, meta('og:image'));
  const [, d, m, y] = main.match(/עודכן (\d+)\.(\d+)\.(\d+)/);
  assert.equal(app.dateModified, `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`);
  assert.ok(!('aggregateRating' in app) && !('review' in app));
  const page = [...main.matchAll(/<summary>([^<]*)<\/summary><p>([^<]*)<\/p>/g)].map((x) => [x[1], x[2]]);
  assert.deepEqual(schemas.find((x) => x['@type'] === 'FAQPage').mainEntity.map((q) => [q.name, q.acceptedAnswer.text]), page);
});

test('LP-8 the dark page uses the logo made for a dark background', () => {
  assert.match(main, /<img src="assets\/brand\/latisa-logo-dark\.png"/);
});

test('LP-9 the search phrase is also in a section heading', () => {
  const h2 = [...html.matchAll(/<h2>([^<]+)<\/h2>/g)].map((m) => m[1]);
  assert.ok(h2.some((x) => x.includes('אפליקציית טיול')), h2.join(' | '));
});

// Light and dark (owner, 2026-12-30): the device setting, and a button for this visit.
const css = html.match(/<style>([\s\S]*?)<\/style>/)[1];
const vars = (block) => Object.fromEntries([...(block ?? '').matchAll(/(--l-[a-z-]+):([^;}]+)/g)].map((m) => [m[1], m[2].trim()]));
const darkVars = () => vars(css.match(/\n:root\{([^}]*)\}/)?.[1]);
const lightVars = () => vars(css.match(/\nhtml\[data-theme="light"\]\{([^}]*)\}/)?.[1]);

test('LP-10 every colour of the page has a dark and a light value, also without JavaScript', () => {
  const dark = darkVars();
  const light = lightVars();
  assert.ok(Object.keys(dark).length >= 12, `${Object.keys(dark).length} colours`);
  assert.deepEqual(Object.keys(light).sort(), Object.keys(dark).sort());
  assert.deepEqual(vars(css.match(/html:not\(\[data-theme\]\)\{([^}]*)\}/)?.[1]), light, 'the device setting alone gives the same light page');
});

test('LP-11 the theme is chosen before the first paint, and a labelled button changes it', () => {
  const boot = html.indexOf("setAttribute('data-theme'");
  assert.ok(boot > 0 && boot < html.indexOf('<style>'), 'before the styles');
  assert.match(main, /<button class="theme" type="button" hidden aria-label="מצב כהה" aria-pressed="false">/);
});

test('LP-12 a light logo for the light page, and nothing is stored (rule 3)', () => {
  assert.match(main, /<source id="logo-light" media="\(prefers-color-scheme: light\)" srcset="assets\/brand\/latisa-logo-light\.png">/);
  assert.ok(!/localStorage|sessionStorage|document\.cookie/.test(html));
});

// The moving background (owner, 2026-12-30): his own two clips. A still first, then the clip of the theme on screen.
const SCENE = ['bg-dark.mp4', 'bg-light.mp4', 'bg-dark.webp', 'bg-light.webp'].map((f) => `assets/landing/${f}`);

test('LP-13 two clips and two stills: local, small, credited, and not in the app (sw.js)', () => {
  const credits = readText('CREDITS.md');
  for (const f of SCENE) {
    assert.ok(existsSync(join(ROOT, f)), f);
    assert.ok(readFileSync(join(ROOT, f)).length <= (f.endsWith('.mp4') ? 300 : 40) * 1024, `${f} is small`);
    assert.ok(credits.includes(f), `${f} is in CREDITS.md`);
    assert.ok(!readText('sw.js').includes(f), `${f} is not kept by the app`);
  }
});

test('LP-14 one silent, inline, looping clip behind the page, with no address of its own in the HTML', () => {
  const videos = [...html.matchAll(/<video\b([^>]*)>/g)].map((m) => m[1]);
  assert.equal(videos.length, 1);
  for (const word of ['autoplay', 'muted', 'loop', 'playsinline', 'preload="none"']) assert.ok(videos[0].includes(word), word);
  assert.ok(!/\bsrc=|<source[^>]*mp4/.test(html.match(/<video[\s\S]*?<\/video>/)[0]), 'the script gives the address of one clip only');
  assert.match(html, /<div class="bg" aria-hidden="true">/);
  assert.match(css, /\.bg\{[^}]*position:fixed/);
  assert.match(css, /\.bg video\{[^}]*object-fit:cover/);
});

test('LP-15 the still of the theme shows first; the clip waits for the page, and for a phone that wants motion and data', () => {
  assert.match(darkVars()['--l-still'] ?? '', /assets\/landing\/bg-dark\.webp/);
  assert.match(lightVars()['--l-still'] ?? '', /assets\/landing\/bg-light\.webp/);
  for (const word of ["'load'", 'prefers-reduced-motion: reduce', 'prefers-reduced-data: reduce', 'saveData']) assert.ok(html.includes(word), word);
  assert.match(css, /@media\(prefers-reduced-motion:reduce\)\{\.bg video\{display:none\}/);
});

// Text straight on the moving background (owner, 2026-12-30): no cards, one button, a big heading.
const rules = [...css.replace(/@media[^{]*\{/g, '\n').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => [m[1].trim(), m[2]]);
const BOX = /(?:^|;)(?:background(?:-color|-image)?|border(?:-top|-bottom)?|border-radius|box-shadow|(?:-webkit-)?backdrop-filter):(?!0|none)/;

test('LP-16 no card, frame or round corner behind any text; only the main button is a shape', () => {
  assert.ok(!/backdrop-filter/.test(css), 'no glass');
  assert.ok(!/class="[^"]*\b(glass|card)\b/.test(main), 'no card classes');
  const boxed = rules.filter(([sel, body]) => BOX.test(body) && !/focus-visible/.test(sel)).map(([sel]) => sel);
  assert.deepEqual(boxed.sort(), ['.bg', '.block::before,.say::before', '.cta', 'body', 'details+details'].sort());
});

test('LP-17 the help behind the text is one soft, very transparent veil that fades out at its edges', () => {
  for (const v of [darkVars(), lightVars()]) assert.ok(Number(v['--l-veil']?.match(/,\s*([.\d]+)\)$/)?.[1]) <= 0.45, v['--l-veil']);
  const veil = rules.find(([sel]) => sel === '.block::before,.say::before')?.[1] ?? '';
  assert.match(veil, /mask-image:var\(--fade-y\)/);
  assert.ok(!/\.bg::after/.test(css), 'nothing over the whole picture');
});

test('LP-18 one strong button; the second way in is a quiet link; the warning is large', () => {
  assert.match(rules.find(([sel]) => sel === '.closing .cta')?.[1] ?? '', /background:none/);
  assert.ok(Number(rules.find(([sel]) => sel === '.beta')?.[1].match(/font-size:(\d+)px/)?.[1]) >= 19);
});
