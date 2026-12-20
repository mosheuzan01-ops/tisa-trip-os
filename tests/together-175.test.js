// 1.7.5 (plan 1.7, PR 6): travelling together. "Sync now" in the account card, beside the sync status that is already
// there, and "share the summary" under "who pays whom": the moves as plain text through the phone's share sheet
// (WhatsApp is one of its targets) or the clipboard. Nothing is sent by the app itself; no direct WhatsApp link.
// Browser check: scripts/qa/together-175-browser.cjs. Written before the code (TDD).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readText, readJson } from './helpers.js';
import * as share from '../src/js/core/settle-share.js';

const { settleText } = share;
const html = readText('index.html');
const he = readJson('locales/he.json');
const en = readJson('locales/en.json');
const strings = { title: 'סיכום: {trip}', line: '{from} ל{to}: {amount}', none: 'הכול מאוזן.' };
const names = { a: 'משתתף א', b: 'משתתף ב', c: 'משתתף ג' };
const nameOf = (id) => names[id] ?? '?';
const fmt = (minor) => `${(minor / 100).toFixed(2)} ₪`;

test('T175-1: one line per move, in the given order, under a title with the trip name', () => {
  assert.equal(typeof settleText, 'function', 'core/settle-share.js exports settleText');
  const moves = [{ from: 'a', to: 'b', minor: 12345 }, { from: 'c', to: 'b', minor: 500 }];
  assert.equal(settleText(moves, { trip: 'טיול דוגמה', nameOf, fmt, strings }),
    'סיכום: טיול דוגמה\nמשתתף א למשתתף ב: 123.45 ₪\nמשתתף ג למשתתף ב: 5.00 ₪');
});

test('T175-2: nothing to move says so; broken moves are left out, never made up', () => {
  assert.equal(settleText([], { trip: 'ט', nameOf, fmt, strings }), 'סיכום: ט\nהכול מאוזן.');
  const out = settleText([null, { from: 'a', to: 'b', minor: 0 }, { from: 'a', to: 'b', minor: 1.5 }, { from: 'a', minor: 100 }, { from: 'a', to: 'b', minor: 100 }], { trip: 'ט', nameOf, fmt, strings });
  assert.equal(out, 'סיכום: ט\nמשתתף א למשתתף ב: 1.00 ₪');
  assert.equal(settleText(undefined, { trip: '', nameOf, fmt, strings }).split('\n')[1], 'הכול מאוזן.');
});

test('T175-3: the screens: "sync now" in the account card, "share the summary" under who pays whom', () => {
  const card = html.slice(html.indexOf('data-slot="cloud-card"'), html.indexOf('</section>', html.indexOf('data-slot="cloud-card"')));
  assert.match(card, /data-cloud="sync-now"[^>]*hidden/, 'sync-now button, hidden until signed in');
  assert.match(html, /data-slot="settle-share"[^>]*hidden/);
  assert.match(html, /data-action="settle-share"/);
  assert.match(html, /data-slot="settle-share-status"[^>]*role="status"/);
});

test('T175-4: the copy in both locales', () => {
  for (const key of ['cloud.syncNow', 'split.share', 'split.share.title', 'split.share.sent', 'split.share.copied', 'split.share.noSheetCopied', 'split.share.failed', 'split.share.cancelled']) {
    assert.ok(he[key], `he: ${key}`);
    assert.ok(en[key], `en: ${key}`);
  }
  assert.match(he['split.share.title'], /\{trip\}/);
});

test('T175-5: the code: sync-now runs the same sync; sharing uses the share sheet or the clipboard, no WhatsApp link', () => {
  const cloud = readText('src/js/cloud-view.js');
  assert.match(cloud, /a === 'sync-now'\) refresh\(\)/);
  const money = readText('src/js/money-view.js');
  assert.match(money, /settleText\(/);
  assert.match(money, /navigator\.share\(/);
  assert.match(money, /copyText\(/);
  assert.doesNotMatch(money, /wa\.me|whatsapp:\/\/|api\.whatsapp/i);
  assert.match(readText('sw.js'), /core\/settle-share\.js/);
});

test('T175-6: version rose to 1.7.5 in all three places (now 1.7.10, pinned by R177-5)', () => {
  assert.equal(readJson('package.json').version, '1.7.10');
  assert.equal(readJson('config/app.config.json').appVersion, '1.7.10');
  assert.match(readText('sw.js'), /VERSION = '1\.7\.10'/);
});
