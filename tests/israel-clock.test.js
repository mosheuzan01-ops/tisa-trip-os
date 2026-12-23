import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const app = readFileSync(new URL('../src/js/app.js', import.meta.url), 'utf8');
const he = JSON.parse(readFileSync(new URL('../locales/he.json', import.meta.url), 'utf8'));
const en = JSON.parse(readFileSync(new URL('../locales/en.json', import.meta.url), 'utf8'));
test('home today card shows Israel time and the hour difference', () => {
  assert.match(html, /data-slot="israel-clock"/);
  assert.match(html, /data-slot="israel-clock-label"/);
  assert.match(app, /Asia\/Jerusalem/);
  assert.match(app, /import \{ zoneOffsetMinutes \} from '.\/core\/timezones\.js';/);
  for (const k of ['today.israel','today.israelSame','today.israelBehind','today.israelAhead']) {
    assert.ok(he[k], k); assert.ok(en[k], k);
  }
});
