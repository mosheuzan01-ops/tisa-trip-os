// 1.3.9 PR 2 (owner, 2026-12-05): the Travel Talk tile, variation 2 "Velvet" (dark: purple + gold, light: purple +
// platinum, microphone icon). It sits on home by default, above the four shortcuts; a pin button moves it to the Tools
// tab and back. Nothing moves it on its own. Where it sits is a per-device setting, settings.travelTalkPlace, added by a
// schema migration (8 -> 9) that only adds that field (FREEZE.md: storage changes need a migration and tests).
// The Travel Talk screen itself comes in PR 4; until then the tile opens the standard "coming soon" screen.
// Written before the change (rule 12): every test here ran and failed on an assertion first.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readText, readJson } from './helpers.js';
import { SCHEMA_VERSION, createDefaultState, migrate, validateState } from '../src/js/core/schema.js';
import { exportBackup, parseBackup } from '../src/js/core/backup.js';
import { parseThemes, contrastRatio } from '../src/js/core/contrast.js';

const opts = { now: () => new Date('2030-11-01T10:00:00Z'), appVersion: '1.3.7', makeId: () => 'trip-1', countryCode: 'TH', tripName: 'תאילנד' };
const talk = () => import('../src/js/core/talk-place.js').catch(() => ({}));
const readMaybe = (p) => { try { return readText(p); } catch { return ''; } };

test('T139-1 talkPlace: home by default; only "home" or "tools" is ever returned; the pin toggles between them', async () => {
  const { TALK_PLACES, talkPlace, otherTalkPlace } = await talk();
  assert.equal(typeof talkPlace, 'function', 'src/js/core/talk-place.js exports talkPlace');
  assert.deepEqual(TALK_PLACES, ['home', 'tools']);
  assert.equal(talkPlace(undefined), 'home');
  assert.equal(talkPlace({}), 'home');
  assert.equal(talkPlace({ settings: {} }), 'home');
  assert.equal(talkPlace({ settings: { travelTalkPlace: 'tools' } }), 'tools');
  assert.equal(talkPlace({ settings: { travelTalkPlace: 'home' } }), 'home');
  for (const bad of ['garage', '', null, 3, {}]) assert.equal(talkPlace({ settings: { travelTalkPlace: bad } }), 'home', String(bad));
  assert.equal(otherTalkPlace('home'), 'tools');
  assert.equal(otherTalkPlace('tools'), 'home');
  assert.equal(otherTalkPlace('garage'), 'tools', 'an unknown place counts as home');
});

test('T139-2 a new install keeps Travel Talk on home (settings.travelTalkPlace = "home") at schema 9 and later', () => {
  assert.ok(SCHEMA_VERSION >= 9, 'PR 3 (1.3.9) added 9 -> 10');
  const s = createDefaultState(opts);
  assert.equal(s.schemaVersion, SCHEMA_VERSION);
  assert.equal(s.settings.travelTalkPlace, 'home');
  assert.deepEqual(validateState(s), []);
});

test('T139-3 validateState refuses a place that is not home or tools; a missing field is refused at schema 9', () => {
  const s = createDefaultState(opts);
  s.settings.travelTalkPlace = 'tools';
  assert.deepEqual(validateState(s), []);
  s.settings.travelTalkPlace = 'garage';
  assert.ok(validateState(s).includes('settings.travelTalkPlace'));
  delete s.settings.travelTalkPlace;
  assert.ok(validateState(s).includes('settings.travelTalkPlace'));
});

test('T139-4 migration 8 -> 9 only adds settings.travelTalkPlace = "home"; every trip and every other setting stays exactly', () => {
  const old = createDefaultState(opts);
  old.schemaVersion = 8;
  delete old.settings.travelTalkPlace;
  Object.assign(old.settings, { theme: 'dark', lastBackupAt: '2030-10-30T08:00:00.000Z', assistantQuestionLimit: 12, futureFlag: 'kept' });
  const t = old.trips[old.activeTripId];
  t.expenses = [{ id: 'e1', amountMinor: 5000, currency: 'ILS', description: 'הוצאת דוגמה' }];
  t.photos = [{ id: 'ph1', kind: 'photo' }];
  t.places = [{ id: 'p1', name: 'מקום דוגמה' }];
  t.smartBag = { activities: ['trek'] };
  const snap = structuredClone(old);
  const next = migrate(structuredClone(old), opts);
  assert.equal(next.schemaVersion, SCHEMA_VERSION); // 1.3.9 PR 3 goes on to 10, which adds trip.entry only
  assert.deepEqual(validateState(next), []);
  assert.equal(next.settings.travelTalkPlace, 'home');
  for (const trip of Object.values(next.trips)) assert.equal(trip.entry?.status, 'pending');
  const { travelTalkPlace, ...restSettings } = next.settings;
  assert.deepEqual(restSettings, snap.settings, 'other settings, including unknown ones, are untouched');
  assert.deepEqual(next.trips, snap.trips, 'trips are untouched');
  for (const k of ['activeTripId', 'createdAt', 'updatedAt', 'appVersion']) assert.equal(next[k], snap[k], k);
});

test('T139-5 migration keeps a valid place that is already there, and repairs an invalid one to home', () => {
  const old = createDefaultState(opts);
  old.schemaVersion = 8;
  old.settings.travelTalkPlace = 'tools';
  assert.equal(migrate(structuredClone(old), opts).settings.travelTalkPlace, 'tools');
  old.settings.travelTalkPlace = 'garage';
  assert.equal(migrate(structuredClone(old), opts).settings.travelTalkPlace, 'home');
});

test('T139-6 an old backup (schema 8, written by 1.3.8) still imports; a new backup keeps the place', () => {
  const old = createDefaultState(opts);
  old.schemaVersion = 8;
  delete old.settings.travelTalkPlace;
  const file = JSON.stringify({ format: 'tisa-backup', schemaVersion: 8, exportedAt: '2030-11-01T10:00:00.000Z', data: old });
  const r = parseBackup(file, opts);
  assert.equal(r.ok, true, r.error);
  assert.equal(r.state.settings.travelTalkPlace, 'home');
  assert.deepEqual(r.state.trips, old.trips);
  const now = createDefaultState(opts);
  now.settings.travelTalkPlace = 'tools';
  const back = parseBackup(JSON.stringify(exportBackup(now, new Date('2030-11-02T10:00:00Z'))), opts);
  assert.equal(back.ok, true);
  assert.equal(back.state.settings.travelTalkPlace, 'tools');
});

test('T139-7 the place is not synced to the account: it belongs to this phone', () => {
  const src = readText('src/js/core/sync-engine.js');
  const fields = /const SETTINGS_FIELDS = \[([^\]]*)\]/.exec(src)?.[1] ?? '';
  assert.doesNotMatch(fields, /travelTalkPlace/);
});

const html = readText('index.html');
const section = (open, close) => html.slice(html.indexOf(open), html.indexOf(close, html.indexOf(open)));

test('T139-8 index.html: one Travel Talk tile, opening #/talk, with its own pin button next to it (never nested in it)', () => {
  const tiles = html.match(/class="talk-tile[ "]/g) ?? [];
  assert.equal(tiles.length, 1, 'exactly one tile; the app moves it between the two places');
  const tile = section('class="talk-tile', '<!-- /talk-tile -->');
  assert.match(tile, /<button[^>]*class="talk-open"[^>]*data-go="talk"/);
  assert.match(tile, /<button[^>]*class="talk-pin"[^>]*data-action="talk-pin"/);
  assert.match(tile, /href="\.\/assets\/icons\.svg#i-mic"/);
  assert.match(tile, /lang="en"[^>]*>Travel Talk</);
  const open = tile.slice(tile.indexOf('class="talk-open"'), tile.indexOf('</button>', tile.indexOf('class="talk-open"')));
  assert.doesNotMatch(open, /talk-pin/, 'the pin is a sibling button, not inside the open button');
});

test('T139-9 index.html: a home slot right under "קיצורי דרך" (above the four tiles), and a tools slot above the tools list', () => {
  const home = section('<section class="tools"', '</section>');
  const slotAt = home.indexOf('data-slot="talk-home"');
  assert.ok(slotAt > home.indexOf('id="tools-title"'), 'after the heading');
  assert.ok(slotAt < home.indexOf('class="tiles"'), 'before the four tiles');
  assert.ok(home.indexOf('class="talk-tile') > slotAt, 'the tile starts in the home slot');
  const tools = section('id="panel-tools"', '<!-- MONEY');
  const tSlot = tools.indexOf('data-slot="talk-tools"');
  assert.ok(tSlot > 0 && tSlot < tools.indexOf('class="tools-tab-list"'), 'the tools slot is above the list (so the list colours keep their order)');
  assert.doesNotMatch(section('class="tools-tab-list"', '</div>'), /talk/, 'nothing is added inside the tools list');
});

test('T139-10 a microphone icon is added to the icon set; the gear icon is exactly as on main', () => {
  const svg = readText('assets/icons.svg');
  assert.match(svg, /<symbol id="i-mic" viewBox="0 0 24 24">/);
  const gear = /<symbol id="i-gear"[\s\S]*?<\/symbol>/.exec(svg)?.[0];
  assert.equal(gear, '<symbol id="i-gear" viewBox="0 0 24 24"><path d="M10.4 5.4 10.7 2.8h2.6l.3 2.6A6.8 6.8 0 0 1 15.5 6.2l2.1-1.6 1.8 1.8-1.6 2.1A6.8 6.8 0 0 1 18.6 10.4l2.6.3v2.6l-2.6.3A6.8 6.8 0 0 1 17.8 15.5l1.6 2.1-1.8 1.8-2.1-1.6A6.8 6.8 0 0 1 13.6 18.6l-.3 2.6h-2.6l-.3-2.6A6.8 6.8 0 0 1 8.5 17.8l-2.1 1.6-1.8-1.8 1.6-2.1A6.8 6.8 0 0 1 5.4 13.6l-2.6-.3v-2.6l2.6-.3A6.8 6.8 0 0 1 6.2 8.5L4.6 6.4l1.8-1.8 2.1 1.6A6.8 6.8 0 0 1 10.4 5.4Z"/><circle cx="12" cy="12" r="3"/></symbol>');
});

test('T139-11 copy: Hebrew and English keys for the tile, the pin (both directions) and the screen title', () => {
  const keys = ['talk.desc', 'talk.toTools', 'talk.toHome', 'talk.movedTools', 'talk.movedHome', 'screen.talk'];
  for (const loc of ['he', 'en']) {
    const d = readJson(`locales/${loc}.json`);
    for (const k of keys) assert.ok(typeof d[k] === 'string' && d[k].trim(), `${loc} ${k}`);
  }
  const he = readJson('locales/he.json');
  assert.equal(he['talk.desc'], 'הסבר מוכן לביקורת הגבולות, באנגלית');
  assert.match(he['talk.toTools'], /כלים/);
  assert.match(he['talk.toHome'], /בית/);
  assert.match(he['screen.talk'], /Travel Talk/);
});

test('T139-12 the router knows #/talk; it lights the tab of the place the tile is in', () => {
  const app = readText('src/js/app.js');
  const screens = app.slice(app.indexOf('const SCREENS = {'), app.indexOf('};', app.indexOf('const SCREENS = {')));
  assert.match(screens, /\btalk: \{[^}]*title: 'screen\.talk'[^}]*icon: 'i-mic'/);
  // PR 4 (2026-12-05): #/talk is a real screen now, no longer "coming soon" (tests/talk-screen-139.test.js).
  assert.doesNotMatch(screens.split('\n').find((l) => /^\s*talk:/.test(l)), /soon: true/);
  assert.match(readMaybe('src/js/talk-view.js'), /SCREENS|screen\.tab|tab =/);
});

test('T139-13 Velvet colours are tokens, in both themes, and every text pair passes WCAG AA', () => {
  const themes = parseThemes(readText('src/css/tokens.css'));
  const pairs = [
    ['--talk-ink', '--talk-bg-1', 4.5], ['--talk-ink', '--talk-bg-2', 4.5],
    ['--talk-muted', '--talk-bg-1', 4.5], ['--talk-muted', '--talk-bg-2', 4.5],
    ['--talk-coin-ink', '--talk-coin-1', 3], ['--talk-coin-ink', '--talk-coin-2', 3],
    ['--talk-pin-ink', '--talk-pin-bg', 3], ['--talk-line', '--talk-bg-1', 1.4],
  ];
  const failures = [];
  for (const name of ['light', 'dark']) {
    for (const [fg, bg, min] of pairs) {
      assert.ok(themes[name][fg] && themes[name][bg], `${name} has ${fg} and ${bg}`);
      const r = contrastRatio(themes[name][fg], themes[name][bg]);
      if (r < min) failures.push(`${name}: ${fg} on ${bg} = ${r.toFixed(2)} (< ${min})`);
    }
  }
  assert.deepEqual(failures, []);
});

test('T139-14 the new files work offline: the service worker precaches them', () => {
  const sw = readText('sw.js');
  for (const f of ['./src/js/talk-view.js', './src/js/core/talk-place.js']) assert.ok(sw.includes(`'${f}'`), f);
});

test('T139-15 the version did not change in PR 2; it rose to 1.3.9 in the last PR (pinned by A139-9)', () => {
  assert.equal(readJson('package.json').version, '1.4.10');
  assert.equal(readJson('config/app.config.json').appVersion, '1.4.10');
  assert.match(readText('sw.js'), /const VERSION = '1\.4\.10';/);
});
