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
