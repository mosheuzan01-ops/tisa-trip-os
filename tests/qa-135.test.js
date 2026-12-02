// 1.3.5: from the pre-publish QA of 2026-11-30. Heebo and Plex Mono load as WOFF2 instead of TTF.
// Same fonts, every glyph kept (no subset): only the file is compressed. Nothing on screen changes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const readText = (f) => readFileSync(join(ROOT, f), 'utf8');
const size = (f) => statSync(join(ROOT, f)).size;

const FONTS = [
  { woff: 'assets/fonts/Heebo-VF.woff2', ttf: 'Heebo-VF.ttf' },
  { woff: 'assets/fonts/IBMPlexMono-Medium.woff2', ttf: 'IBMPlexMono-Medium.ttf' },
];

for (const { woff, ttf } of FONTS) {
  test(`Q135 ${ttf} loads as WOFF2; the TTF stays only as the source`, () => {
    assert.ok(existsSync(join(ROOT, woff)), `${woff} exists`);
    assert.equal(readFileSync(join(ROOT, woff)).subarray(0, 4).toString('latin1'), 'wOF2');
    const source = `docs/brand-source/fonts/${ttf}`;
    assert.ok(existsSync(join(ROOT, source)), 'the original TTF stays in the repository as the source');
    assert.ok(size(woff) < size(source) * 0.7, `${woff} is at least 30% smaller (${size(woff)} vs ${size(source)})`);
    assert.ok(!existsSync(join(ROOT, `assets/fonts/${ttf}`)), 'the TTF is no longer an app asset');
    const name = woff.split('/').pop().replace('.', '\\.');
    assert.match(readText('src/css/fonts.css'), new RegExp(`url\\("\\.\\./\\.\\./assets/fonts/${name}"\\) format\\("woff2"\\)`));
    assert.match(readText('sw.js'), new RegExp(`'\\./assets/fonts/${name}'`));
    assert.doesNotMatch(readText('sw.js'), new RegExp(ttf.replace('.', '\\.')));
    assert.doesNotMatch(readText('src/css/fonts.css'), new RegExp(ttf.replace('.', '\\.')));
    assert.match(readText('CREDITS.md'), new RegExp(name));
  });
}

test('Q135 Heebo is still preloaded, now as WOFF2', () => {
  const html = readText('index.html');
  assert.match(html, /<link rel="preload" href="\.\/assets\/fonts\/Heebo-VF\.woff2" as="font" type="font\/woff2" crossorigin>/);
  assert.doesNotMatch(html, /\.ttf/);
});

test('Q135 the local server sends WOFF2 with its font type', () => {
  assert.match(readText('scripts/serve.js'), /'\.woff2': 'font\/woff2'/);
});

// 1.3.6: the exact version is pinned by tests/review-136.test.js (R136-V); here, the same version in all three places
test('Q135-V one version everywhere it appears', () => {
  const v = JSON.parse(readText('package.json')).version;
  assert.equal(JSON.parse(readText('config/app.config.json')).appVersion, v);
  assert.match(readText('sw.js'), new RegExp(`VERSION = '${v.replace(/\./g, '\\.')}'`));
});
