// 1.3.2 (owner, 2026-11-29): the light home background is the owner's beach image, and the route, lists and tools
// titles sit on the background without their plate. Logic and data unchanged; the platinum pass is guarded by
// scripts/qa/design-130-browser.cjs (PASS-PX, PASS-STY).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readText } from './helpers.js';

test('Q132-1 version 1.3.2 everywhere it appears', () => {
  assert.equal(JSON.parse(readText('package.json')).version, '1.3.2');
  assert.equal(JSON.parse(readText('config/app.config.json')).appVersion, '1.3.2');
  assert.match(readText('sw.js'), /VERSION = '1\.3\.2'/);
});

test('Q132-2 the change touches the stylesheet only: no script reads the new image', () => {
  for (const f of ['src/js/app.js']) assert.doesNotMatch(readText(f), /home-light-beach/);
  assert.match(readText('src/css/design-130.css'), /home-light-beach\.webp"\) center \/ cover no-repeat/);
});
