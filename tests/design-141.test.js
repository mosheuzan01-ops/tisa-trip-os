// 1.4.1 (design audit 2026-12-06, owner approved PR A and PR B): small visual and copy fixes, no logic or data change.
// Written before the change (TDD). The browser half is scripts/qa/design-141-browser.cjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readText, readJson } from './helpers.js';
// Namespace imports: a missing export fails as an assertion below, not as an import error (red = assertion).
import * as pb from '../src/js/core/photo-backup.js';
import * as money from '../src/js/core/money.js';
const { LARGE_BYTES } = pb;
const photoCountKey = (...a) => { assert.equal(typeof pb.photoCountKey, 'function', 'photoCountKey exists'); return pb.photoCountKey(...a); };
const ltrAmount = (x) => { assert.equal(typeof money.ltrAmount, 'function', 'ltrAmount exists'); return money.ltrAmount(x); };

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

test('D141-3 ltrAmount drops the right-to-left marks, so a left-to-right figure keeps its space before the symbol', () => {
  const he = new Intl.NumberFormat('he-IL', { style: 'currency', currency: 'ILS', minimumFractionDigits: 0 }).format(20000);
  assert.ok(he.includes('‏'), 'Intl he-IL adds the marks (the cause)');
  assert.equal(ltrAmount(he), '20,000 ₪');
  assert.equal(ltrAmount('⁦20,000⁩'), '⁦20,000⁩', 'the minus isolate stays');
  assert.equal(ltrAmount('1 ILS = 10 THB'), '1 ILS = 10 THB');
});

test('D141-4 budget: every left-to-right figure goes through ltrAmount', () => {
  const s = readText('src/js/money-view.js');
  assert.match(s, /const fmLtr = \(minor\) => ltrAmount\(fm\(minor\)\)/);
  for (const slot of ['money-free', 'money-paid', 'money-planned', 'money-committed', 'money-reserved', 'money-emheld', 'money-free-small', 'money-total', 'total-amount']) {
    assert.doesNotMatch(s, new RegExp(`slot="${slot}"\\]'\\)\\.textContent = [^;]*\\bfm\\(`), `${slot} uses fmLtr`);
  }
  assert.match(s, /'exp-amount ltr', ltrAmount\(formatMinor\(/);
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

test('D141-8 budget, nothing yet: the split list hides until there is a budget or an amount', () => {
  assert.match(readText('src/js/money-view.js'), /\.money-split'\)\.hidden = /);
});

test('D141-9 the version rose from 1.4.1 (now 1.4.10, pinned by T1410-7) in all three places', () => {
  assert.equal(readJson('package.json').version, '1.4.10');
  assert.equal(readJson('config/app.config.json').appVersion, '1.4.10');
  assert.match(readText('sw.js'), /const VERSION = '1\.4\.10';/);
});
