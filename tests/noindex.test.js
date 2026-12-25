import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
test('app is noindex until public launch (owner decision 2026-12-25)', () => {
  assert.match(html, /<meta name="robots" content="noindex, nofollow">/);
});
