// 1.4.1 (design audit 2026-12-06, owner approved PR A and PR B): small visual and copy fixes, no logic or data change.
// Written before the change (TDD). The browser half is scripts/qa/design-141-browser.cjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readText, readJson } from './helpers.js';
// Namespace imports: a missing export fails as an assertion below, not as an import error (red = assertion).
import * as pb from '../src/js/core/photo-backup.js';
const { LARGE_BYTES } = pb;
const photoCountKey = (...a) => { assert.equal(typeof pb.photoCountKey, 'function', 'photoCountKey exists'); return pb.photoCountKey(...a); };

test('D141-1 home: no "documents in a future version" note (document photos exist since 1.3.9)', () => {
  assert.doesNotMatch(readText('index.html'), /data-i18n="tools\.note"/);
  for (const loc of ['he', 'en']) assert.equal(readJson(`locales/${loc}.json`)['tools.note'], undefined, loc);
});

test('D141-2 photo backup: one photo is "one photo", in both languages', () => {
  assert.equal(photoCountKey(0, 0), 'photoBackup.sizeNone');
  assert.equal(photoCountKey(1, 10), 'photoBackup.sizeOne');
  assert.equal(photoCountKey(2, 10), 'photoBackup.size');
  assert.equal(photoCountKey(1, LARGE_BYTES + 1), 'photoBackup.bigOne');
  assert.equal(photoCountKey(5, LARGE_BYTES + 1), 'photoBackup.big');
  const he = readJson('locales/he.json'); const en = readJson('locales/en.json');
  assert.match(he['photoBackup.sizeOne'], /^תמונה אחת, בערך \{size\}\.$/);
  assert.match(he['photoBackup.bigOne'], /^תמונה אחת, בערך \{size\}\./);
  assert.match(en['photoBackup.sizeOne'], /^1 photo, about \{size\}\.$/);
  assert.match(en['photoBackup.bigOne'], /^1 photo, about \{size\}\./);
  assert.match(readText('src/js/photos-view.js'), /photoCountKey\(photos\.length, bytes\)/);
});

test('D141-5 lists: the two bag links are paper, not dashed (dashed reads as an empty slot)', () => {
  const css = readText('src/css/design.css');
  for (const line of css.split('\n').filter((l) => l.includes('#panel-checklist .itin-transfers-link'))) {
    assert.doesNotMatch(line, /dashed/, line);
  }
});

test('D141-6 budget: the sticky search and filter bar has its own ground (content no longer shows through)', () => {
  assert.match(readText('index.html'), /<link rel="stylesheet" href="\.\/src\/css\/design-141\.css">/);
  assert.match(readText('sw.js'), /'\.\/src\/css\/design-141\.css'/);
  assert.match(readText('src/css/design-141.css'), /#panel-money \.filter-bar\s*\{[^}]*background:/);
});

test('D141-7 settings: "share with a friend" is gold only when no other gold button is in that row', () => {
  assert.match(readText('src/js/cloud-view.js'), /shareMain/);
});

test('D141-9 the version is 1.4.1 in all three places', () => {
  assert.equal(readJson('package.json').version, '1.4.1');
  assert.equal(readJson('config/app.config.json').appVersion, '1.4.1');
  assert.match(readText('sw.js'), /const VERSION = '1\.4\.1';/);
});
