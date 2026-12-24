import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const view = readFileSync(new URL('../src/js/tour-view.js', import.meta.url), 'utf8');
const ob = readFileSync(new URL('../src/js/onboarding-view.js', import.meta.url), 'utf8');
const he = JSON.parse(readFileSync(new URL('../locales/he.json', import.meta.url), 'utf8'));
const en = JSON.parse(readFileSync(new URL('../locales/en.json', import.meta.url), 'utf8'));
test('guided tour: every step targets a real tab, keys exist in both locales', () => {
  for (const tab of ['home','itinerary','budget','lists','tools']) {
    assert.ok(html.includes(`data-tab="${tab}"`), tab);
    assert.ok(he[`tour.${tab}.title`] && he[`tour.${tab}.text`], tab);
    assert.ok(en[`tour.${tab}.title`] && en[`tour.${tab}.text`], tab);
  }
  for (const k of ['tour.count','tour.next','tour.back','tour.skip','tour.done']) {
    assert.ok(he[k] && en[k], k);
  }
  assert.match(ob, /import \{ startGuidedTour \} from '\.\/tour-view\.js';/);
  assert.match(view, /import \{ interpolate \} from '\.\/core\/i18n\.js';/);
});
