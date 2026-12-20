import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const view = readFileSync(new URL('../src/js/info-view.js', import.meta.url), 'utf8');
test('stage1: my contacts section sits above the Thai SOS phrase', () => {
  assert.ok(html.indexOf('info-my-contacts') < html.indexOf('info-sos-phrase'));
  assert.ok(html.indexOf('info-contact-add') < html.indexOf('info-sos-phrase'));
});
test('stage1: contact renders as its own card with gold call button', () => {
  assert.match(view, /card surface info-card info-my-contact/);
  assert.match(view, /h3', 'info-card-title'/);
  assert.match(view, /btn btn-primary info-call/);
  assert.match(view, /i-phone/);
});
test('stage1: every data-slot referenced in info-view exists in index.html', () => {
  const slots = [...view.matchAll(/data-slot="([a-z-]+)"/g)].map((m) => m[1]);
  for (const s of new Set(slots)) assert.ok(html.includes(`data-slot="${s}"`), s);
});
test('stage2: insurance is out of the emergency screen, no dangling references', () => {
  assert.ok(!html.includes('info-insurance'));
  assert.ok(!view.includes('info-insurance'));
});
