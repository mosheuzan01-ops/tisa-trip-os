// 1.6.6 (owner, 2026-12-15, after the full QA of 1.6.5): during the trip, the home line for a due check-in
// ("צ'ק-אין שעבר המועד: <title>") kept the button rule `white-space: nowrap`. A long title made the line wider than a
// phone, so the whole home screen scrolled sideways at 390px. The line must wrap inside its card.
// The browser check is scripts/qa/home-checkin-166-browser.cjs. Written before the code (TDD).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readText } from './helpers.js';

const css = readText('src/css/main.css');
const rule = () => {
  const m = /\n\.home-checkin \{([^}]*)\}/.exec(css);
  assert.ok(m, 'main.css has a .home-checkin rule');
  return m[1];
};

test('H166-1: the home check-in line wraps (white-space: normal) instead of the button nowrap', () => {
  assert.match(rule(), /white-space:\s*normal/);
});

test('H166-2: the home check-in line can shrink to its card (min-width: 0; max-width: 100%) and its text starts at the start', () => {
  const r = rule();
  assert.match(r, /min-width:\s*0/);
  assert.match(r, /max-width:\s*100%/);
  assert.match(r, /text-align:\s*start/);
});

test('H166-3: the version rose to 1.6.6 in all three places (now 1.7.15, pinned by R177-5) (rule 18)', () => {
  assert.equal(JSON.parse(readText('package.json')).version, '1.7.15');
  assert.equal(JSON.parse(readText('config/app.config.json')).appVersion, '1.7.15');
  assert.match(readText('sw.js'), /const VERSION = '1\.7\.15';/);
});
