import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
test('stage4: kosher section in lists with copy tags and warning', () => {
  assert.ok(html.includes('kosher-block'));
  assert.ok((html.match(/data-action="kosher-copy"/g) ?? []).length >= 12);
  assert.ok(html.includes('kosher.warn'));
});
