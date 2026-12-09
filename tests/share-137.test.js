// 1.3.7: two separate actions (owner decision 2026-12-03).
//   1. "שיתוף עם חבר" in settings shares the app LATISA: a ready invite message with the app's own link, to copy and
//      paste into WhatsApp. Same button, same place, same name. The link gives no access to any trip.
//   2. Adding an approved friend to a trip by email moves, unchanged, into the existing "חברי הטיול" window, for the
//      trip owner only. Same form, same check, same server call (share_trip). No server or permission change.
//   3. WhatsApp link preview: a light share image (the same logo) under 300KB, with its size tags.
// Browser side: scripts/qa/share-137-browser.cjs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import { join } from 'node:path';
import { readText, readJson, ROOT } from './helpers.js';

const HE = readJson('locales/he.json');
const EN = readJson('locales/en.json');
const HTML = readText('index.html');
const dialog = (id) => {
  const start = HTML.indexOf(`<dialog class="sheet dmetal" id="${id}"`);
  assert.ok(start >= 0, `${id} missing`);
  return HTML.slice(start, HTML.indexOf('</dialog>', start));
};
const loadInvite = () => import('../src/js/core/app-invite.js').catch(() => null);

test('S137-V one version everywhere it appears (1.3.7 here; since 1.3.9 pinned by A139-9)', () => {
  assert.equal(readJson('package.json').version, '1.4.10');
  assert.equal(readJson('config/app.config.json').appVersion, '1.4.10');
  assert.match(readText('sw.js'), /VERSION = '1\.4\.10'/);
});

test('S137-1 the invite link is the app\'s own address, without the screen, query or file name', async () => {
  const m = await loadInvite();
  assert.ok(m && typeof m.inviteUrl === 'function', 'inviteUrl');
  assert.equal(m.inviteUrl('https://example.github.io/app/#/settings'), 'https://example.github.io/app/');
  assert.equal(m.inviteUrl('https://example.github.io/app/index.html?code=abc#/settings'), 'https://example.github.io/app/');
  assert.equal(m.inviteUrl('http://127.0.0.1:8080/'), 'http://127.0.0.1:8080/');
});

test('S137-2 the invite message: the app name, a short why, the link on its own line, and that the admin approves', async () => {
  const m = await loadInvite();
  assert.ok(m && typeof m.inviteText === 'function', 'inviteText');
  for (const L of [HE, EN]) {
    const t = (k) => L[k] ?? k;
    const url = 'https://example.github.io/app/';
    const text = m.inviteText({ t, url });
    assert.match(text, /LATISA/);
    assert.ok(text.split('\n').includes(url), 'the link alone on a line, so WhatsApp makes it a link with a preview');
    assert.ok(L['invite.text'] && L['invite.approve'], 'texts in locales');
    assert.ok(text.includes(L['invite.approve']));
    assert.doesNotMatch(text, /\{url\}/);
  }
});

test('S137-3 "שיתוף עם חבר" keeps its name and place; its window shares the app and has no email field', () => {
  assert.equal(HE['cloud.share'], 'שיתוף עם חבר');
  assert.match(HTML, /data-cloud="share"[^>]*>.*data-i18n="cloud\.share">שיתוף עם חבר</);
  const d = dialog('dlg-cloud-share');
  assert.doesNotMatch(d, /name="email"/, 'no email field in the app share window');
  for (const slot of ['invite-text', 'invite-copy-text', 'invite-copy-link', 'invite-status']) assert.match(d, new RegExp(`data-slot="${slot}"`), slot);
  assert.match(d, /data-i18n="invite\.noTrip"/, 'says the link does not add anyone to a trip');
  for (const k of ['invite.lead', 'invite.noTrip', 'invite.copyText', 'invite.copyLink', 'invite.copied', 'invite.linkCopied', 'invite.copyFailed']) {
    assert.ok(HE[k] && EN[k], k);
  }
});

test('S137-4 the add-to-trip email form is in "חברי הטיול", unchanged: same field, hints, error slot and server call', () => {
  const d = dialog('dlg-cloud-members');
  assert.match(d, /data-form="cloud-share"/);
  assert.match(d, /data-slot="cloud-add-friend"[^>]*hidden/, 'hidden until the owner opens it');
  assert.match(d, /<input class="ltr" type="email" name="email" autocomplete="off" inputmode="email" maxlength="254" aria-describedby="cloud-share-error">/);
  for (const k of ['cloud.share.hint', 'cloud.share.hintAccount', 'cloud.f.friendEmail']) assert.match(d, new RegExp(`data-i18n="${k.replace(/\./g, '\\.')}"`), k);
  assert.match(d, /data-slot="cloud-share-error"/);
  const js = readText('src/js/cloud-view.js');
  assert.match(js, /cloud\.api\.share\(ctx\.trip\(\)\.id, email\)/, 'the same server call');
  assert.match(readText('src/js/core/cloud-api.js'), /share: \(id, email\) => rpc\('share_trip', \{ t: id, friend_email: String\(email \?\? ''\)\.trim\(\) \}\)/);
  assert.match(js, /cloud-add-friend[\s\S]{0,200}owner/, 'shown for the owner only');
});

test('S137-5 the share button shows for everyone (no account needed); add-to-trip stays owner only', () => {
  const js = readText('src/js/cloud-view.js');
  assert.match(js, /show\('share', configured\)/);
  assert.doesNotMatch(js, /show\('share', signedIn/);
  assert.doesNotMatch(readText('src/js/admin-view.js'), /invite/, 'the admin screen is not touched');
});

test('S137-6 WhatsApp preview: a light square share image (the same logo) with its size tags', () => {
  const m = HTML.match(/<meta property="og:image" content="https:\/\/mosheuzan01-ops\.github\.io\/tisa-trip-os\/(icons\/[\w-]+\.png)">/);
  assert.ok(m, 'og:image');
  assert.equal(m[1], 'icons/share-512.png');
  const size = statSync(join(ROOT, m[1])).size;
  assert.ok(size < 300 * 1024, `share image ${size} bytes`);
  assert.match(HTML, /<meta property="og:image:width" content="512">/);
  assert.match(HTML, /<meta property="og:image:height" content="512">/);
  assert.match(HTML, /<meta property="og:image:type" content="image\/png">/);
  assert.match(HTML, /<meta property="og:image:alt" content="[^"]+">/);
});
