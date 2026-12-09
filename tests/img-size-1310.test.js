// 1.3.10 (QA gate 2026-12-05): the big image in the photo and document sheets keeps its place while loading.
// boxSize gives the stored size to reserve, or null when it is missing or not a sane whole number.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { boxSize, MAX_SIDE } from '../src/js/core/photos.js';

test('I1310-1 boxSize returns the stored size of a photo record', () => {
  assert.deepEqual(boxSize({ width: 1280, height: 960 }), { width: 1280, height: 960 });
  assert.deepEqual(boxSize({ width: 40, height: 30, id: 'x' }), { width: 40, height: 30 });
});

test('I1310-2 boxSize returns null for missing, zero, negative, fractional, huge or non-number sizes', () => {
  for (const p of [null, undefined, {}, { width: 0, height: 10 }, { width: 10, height: -1 }, { width: 1.5, height: 2 },
    { width: '40', height: '30' }, { width: NaN, height: 3 }, { width: MAX_SIDE * 20, height: 10 }]) {
    assert.equal(boxSize(p), null, JSON.stringify(p));
  }
});

test('I1310-3 the photo and document sheets reserve the size before opening and clear it on close', () => {
  for (const f of ['src/js/photos-view.js', 'src/js/doc-view.js']) {
    const s = readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
    assert.match(s, /reserveBox\(big, /, `${f} reserves the box`);
    assert.match(s, /reserveBox\(big, null\)/, `${f} clears it`);
  }
});

test('I1310-4 the version rose from 1.3.10 (now 1.4.10, pinned by T1410-7) in all three places', () => {
  const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
  assert.equal(JSON.parse(read('package.json')).version, '1.4.10');
  assert.equal(JSON.parse(read('config/app.config.json')).appVersion, '1.4.10');
  assert.match(read('sw.js'), /const VERSION = '1\.4\.10';/);
});
