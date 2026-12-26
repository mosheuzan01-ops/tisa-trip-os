// 1.7.4 (plan 1.7, PR 5): the route at a glance and the way between stops. A line of the stops in order (drawn by the
// app, no map tiles, works offline) and, from the second stop on, a Google Maps directions link from the stop before.
// The link uses only the names the user entered and the country; no coordinates, times or distances are invented.
// It opens only on tap (rule 5). Browser check: scripts/qa/legs-174-browser.cjs. Written before the code (TDD).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readText, readJson } from './helpers.js';
import * as legs from '../src/js/core/route-legs.js';

const { legUrl, routeLegs } = legs;
const BASE = 'https://www.google.com/maps/dir/?api=1';
const html = readText('index.html');
const he = readJson('locales/he.json');
const en = readJson('locales/en.json');
const config = readJson('config/app.config.json');

test('L174-1: one directions link, from the names only, with the country after each name', () => {
  assert.equal(typeof legUrl, 'function', 'core/route-legs.js exports legUrl');
  assert.equal(legUrl('תחנה א', 'Stop B', { base: BASE, region: 'Thailand' }),
    `${BASE}&origin=${encodeURIComponent('תחנה א, Thailand')}&destination=${encodeURIComponent('Stop B, Thailand')}`);
  assert.equal(legUrl('  A  ', 'B', { base: BASE }), `${BASE}&origin=A&destination=B`, 'no region: the name alone, trimmed');
  assert.equal(legUrl('', 'B', { base: BASE }), null);
  assert.equal(legUrl('A', '   ', { base: BASE }), null);
  assert.equal(legUrl('A', 'B', { base: '' }), null);
  assert.equal(legUrl('A', 'A', { base: BASE }), null, 'same place twice: no way to show');
  assert.doesNotMatch(legUrl('A', 'B', { base: BASE }), /travelmode|key=/, 'Google picks the way (ferries too); no API key');
});

test('L174-2: one leg per pair of stops, in the route order; a stop without a name breaks no other leg', () => {
  assert.equal(typeof routeLegs, 'function', 'core/route-legs.js exports routeLegs');
  const stops = [{ id: 's1', name: 'A' }, { id: 's2', name: 'B' }, { id: 's3', name: ' ' }, { id: 's4', name: 'D' }];
  const out = routeLegs(stops, { base: BASE, region: 'Thailand' });
  assert.deepEqual(out.map((x) => [x.fromId, x.toId, x.from]), [['s1', 's2', 'A'], ['s2', 's3', 'B'], ['s3', 's4', '']]);
  assert.equal(out[0].url, legUrl('A', 'B', { base: BASE, region: 'Thailand' }));
  assert.equal(out[1].url, null, 'no name: the leg is there, without a link');
  assert.equal(out[2].url, null, 'no name before: no link, and D is still reached from C only');
  assert.deepEqual(routeLegs([{ id: 's1', name: 'A' }], { base: BASE }).length, 0);
  assert.deepEqual(routeLegs(undefined, { base: BASE }), []);
});

test('L174-3: the directions base is in the config, beside the search one', () => {
  assert.equal(config.mapsDirUrl, BASE);
  assert.match(config.mapsSearchUrl, /^https:\/\/www\.google\.com\/maps\/search\//);
});

test('L174-4: the route screen has the line of stops; the copy is in both locales, without arrows', () => {
  const start = html.indexOf('id="panel-itinerary"');
  const panel = html.slice(start, html.indexOf('id="panel-', start + 10));
  assert.match(panel, /data-slot="route-line"/, 'the line sits in the route screen');
  for (const key of ['itin.line.label', 'itin.line.jump', 'itin.leg', 'itin.leg.label']) {
    assert.ok(he[key], `he: ${key}`);
    assert.ok(en[key], `en: ${key}`);
    assert.doesNotMatch(he[key], /[←→⟵⟶]/, `he: ${key} has no arrow`);
  }
  assert.match(he['itin.leg'], /\{from\}/);
  assert.match(he['itin.leg.label'], /\{from\}.*\{to\}|\{to\}.*\{from\}/);
});

test('L174-5: the view draws the legs from core and opens them safely; the module is cached for offline', () => {
  const view = readText('src/js/itinerary-view.js');
  assert.match(view, /routeLegs\(/);
  assert.match(view, /noopener/);
  assert.match(view, /route-jump/);
  assert.match(readText('sw.js'), /core\/route-legs\.js/);
});

test('L174-6: version rose to 1.7.4 in all three places (now 1.9.12, pinned by R177-5)', () => {
  assert.equal(readJson('package.json').version, '1.9.12');
  assert.equal(config.appVersion, '1.9.12');
  assert.match(readText('sw.js'), /VERSION = '1\.9\.12'/);
});
