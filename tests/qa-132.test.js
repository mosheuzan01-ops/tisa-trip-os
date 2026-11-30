// 1.3.2 (owner, 2026-11-29): the light home background is the owner's beach image, and the route, lists and tools
// titles sit on the background without their plate. Logic and data unchanged; the platinum pass is guarded by
// scripts/qa/design-130-browser.cjs (PASS-PX, PASS-STY).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readText } from './helpers.js';

// 1.3.3: the exact version is pinned by tests/qa-133.test.js (Q133-1); here, the same version in all three places
test('Q132-1 one version everywhere it appears', () => {
  const v = JSON.parse(readText('package.json')).version;
  assert.equal(JSON.parse(readText('config/app.config.json')).appVersion, v);
  assert.ok(readText('sw.js').includes(`VERSION = '${v}'`));
});

test('Q132-2 the change touches the stylesheet only: no script reads the new image', () => {
  for (const f of ['src/js/app.js']) assert.doesNotMatch(readText(f), /home-light-beach/);
  assert.match(readText('src/css/design-130.css'), /home-light-beach\.webp"\) center \/ cover no-repeat/);
});
