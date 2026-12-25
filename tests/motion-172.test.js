import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const css = readFileSync(new URL('../src/css/motion-172.css', import.meta.url), 'utf8');
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
test('motion system loads last and is precached', () => {
  assert.ok(html.indexOf('motion-172.css') > html.indexOf('day-171.css'));
  assert.match(sw, /motion-172\.css/);
});
test('motion respects reduced motion and uses transform/opacity only', () => {
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.doesNotMatch(css, /transition:[^;]*(width|height|top|left|margin|padding)/);
});
