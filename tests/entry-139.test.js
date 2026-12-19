// 1.3.9 PR 1 (owner, 2026-12-05): entry rules for Israelis as data, with an official source and a check date for each.
// Written before the data and the validator change (rule 12). No screen shows this yet: later PRs read it.
// Owner conditions: never present an unofficial source as verified; lines from the Thai embassy in Washington (not on
// the Tel Aviv embassy page) say so; the 20,000 / 40,000 THB funds line is documented in INFO_SOURCES.md only, since
// project rule G16 keeps amounts out of data/info; nothing about the user's own trip
// (dates, length) is stored here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readText, readJson } from './helpers.js';
import { validateInfo, SOURCE_TYPES } from '../src/js/core/info.js';

const DATA = readJson('data/info/th.json');
const TODAY = new Date().toISOString().slice(0, 10);
const CHECKED = '2026-12-05';
const OFFICIAL_HOSTS = /^https:\/\/([a-z-]+\.thaiembassy\.org|www\.tatnews\.org)\//;
const item = (key) => DATA.entry?.items?.find((x) => x.key === key);

test('E139-1 the 30-day visa exemption threshold is data, with an official source and the check date', () => {
  const s = DATA.entry?.stayLimit;
  assert.ok(s, 'entry.stayLimit exists');
  assert.equal(s.days, 30);
  assert.equal(s.nationality, 'IL');
  assert.equal(s.purpose, 'tourism');
  assert.equal(s.effectiveFrom, '2026-09-15');
  assert.equal(s.status, 'verified-official');
  assert.equal(s.checkedAt, CHECKED);
  assert.ok(Array.isArray(s.sources) && s.sources.length >= 1);
  for (const k of s.sources) {
    const src = DATA.sources[k];
    assert.ok(src, `source ${k}`);
    assert.match(src.url, OFFICIAL_HOSTS, `${k} is an official Thai page`);
    assert.equal(src.checkedAt, CHECKED, `${k} checked`);
    assert.ok(['government', 'tourism-authority'].includes(src.type), `${k} official type`);
  }
});

test('E139-2 the entry rules: each verified line has an official source, the check date and Hebrew text', () => {
  const want = ['exemption-30', 'effective-date', 'conditions', 'over-30-visa', 'extension',
    'tdac-required', 'tdac-window', 'tdac-free', 'tdac-single-entry', 'tdac-children'];
  for (const key of want) {
    const x = item(key);
    assert.ok(x, key);
    assert.equal(x.status, 'verified-official', key);
    assert.equal(x.checkedAt, CHECKED, key);
    assert.ok(DATA.sources[x.source], `${key} source`);
    assert.match(DATA.sources[x.source].url, OFFICIAL_HOSTS, `${key} official`);
    assert.ok(x.value?.he?.trim() && x.value?.en?.trim(), `${key} text`);
  }
  assert.match(item('exemption-30').value.he, /30/);
  assert.match(item('over-30-visa').value.he, /ויזה/);
  assert.match(item('extension').value.he, /שיקול דעת/);
  assert.equal(item('funds'), undefined, 'the funds amount stays out of the data file (G16: no amounts in data/info), only in INFO_SOURCES.md');
  assert.match(item('extension').note.he, /וושינגטון/, 'the extension line says where it comes from');
  assert.match(item('extension').note.he, /תל אביב/, 'and that it is not on the Tel Aviv page');
  assert.match(DATA.sources[item('extension').source].url, /washingtondc\.thaiembassy\.org/);
  assert.match(item('tdac-window').value.he, /3 ימים/);
});

test('E139-3 not verified stays not verified: whether the arrival day counts has no value', () => {
  const x = item('tdac-arrival-day');
  assert.ok(x, 'the open question is listed');
  assert.equal(x.status, 'unverified');
  assert.equal(x.value ?? null, null);
  assert.ok(x.how?.he?.trim(), 'how to check');
});

test('E139-4 the validator checks entry lines: unknown source, missing date and a bad threshold are refused', () => {
  assert.ok(DATA.entry?.items?.length && DATA.entry?.stayLimit, 'the file has entry rules to break');
  assert.deepEqual(validateInfo(DATA, '2026-12-19'), [], 'the real file is valid (the info screen loads only a valid file)');
  const clone = () => JSON.parse(JSON.stringify(DATA));
  let d = clone(); d.entry.items[0].source = 'nope';
  assert.ok(validateInfo(d, TODAY).includes(`entry.${d.entry.items[0].key}.source`), 'unknown source');
  d = clone(); delete d.entry.items[0].checkedAt;
  assert.ok(validateInfo(d, TODAY).includes(`entry.${d.entry.items[0].key}.checkedAt`), 'no date');
  d = clone(); d.entry.stayLimit.days = '30';
  assert.ok(validateInfo(d, TODAY).includes('entry.stayLimit.days'), 'days is a whole number');
  d = clone(); d.entry.stayLimit.sources = ['nope'];
  assert.ok(validateInfo(d, TODAY).includes('entry.stayLimit.sources'), 'threshold source');
  d = clone(); d.entry.items.push(null);
  let errs = [];
  assert.doesNotThrow(() => { errs = validateInfo(d, TODAY); }, 'a null rule does not crash the info screen');
  assert.ok(errs.includes('entry.items'), 'a null rule is refused');
  d = clone(); delete d.entry;
  assert.deepEqual(validateInfo(d, TODAY), [], 'an info file without entry rules is still valid');
});

test('E139-5 no community or unofficial source is used for entry rules', () => {
  const keys = new Set([...(DATA.entry?.stayLimit?.sources ?? []), ...(DATA.entry?.items ?? []).map((x) => x.source).filter(Boolean)]);
  assert.ok(keys.size >= 3);
  for (const k of keys) assert.notEqual(DATA.sources[k].type, 'community-dictionary', k);
  for (const k of keys) assert.ok(SOURCE_TYPES.includes(DATA.sources[k].type), k);
});

test('E139-6 INFO_SOURCES.md has the entry rules table with source, check date and status', () => {
  const doc = readText('docs/INFO_SOURCES.md');
  assert.match(doc, /## כללי כניסה לישראלים/);
  const part = doc.split('## כללי כניסה לישראלים')[1].split('\n## ')[0];
  assert.match(part, /\| נושא \| כלל \| קישור \| תאריך בדיקה \| סטטוס \|/);
  for (const k of ['telaviv.thaiembassy.org', 'washingtondc.thaiembassy.org', 'tatnews.org', 'tdac.immigration.go.th']) assert.ok(part.includes(k), k);
  assert.match(part, /2026-12-05 \| מאומת ממקור רשמי/);
  assert.match(part, /טרם אומת/);
  assert.match(part, /לא מופיע בדף השגרירות בתל אביב/);
  assert.match(part, /20,000 באט לאדם או 40,000 באט למשפחה/);
});

test('E139-7 no trip data in the entry rules: the only dates are the rule date and the check date', () => {
  const dates = new Set(JSON.stringify(DATA.entry ?? {}).match(/\d{4}-\d{2}-\d{2}/g) ?? []);
  assert.deepEqual([...dates].sort(), ['2026-09-15', CHECKED]);
});
