// 1.3.4 (owner, 2026-11-30): the Thailand guide in "מידע וחירום" (#/info) is completed: 10 Thai phrases and the polite
// particles, conduct rules by topic, and a short "when to use" line for every emergency number. Written before the code
// (rule 12). Every fact comes from data/info/th.json with its source and check date; nothing is shown unverified.
// Owner conditions (2026-11-30): 1155 is never shown as the fire number; no hours for 1672; Wiktionary is the language
// check and is never shown as an official source; law / site rule / custom / advice are kept apart; the banknote item is a
// foreign government warning, not law; bargaining is general advice; source links open only on an explicit tap.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readText, readJson } from './helpers.js';
import { validateInfo, CONDUCT_TYPES, CONDUCT_GROUPS, SOURCE_TYPES, phraseItems, particleItems, conductByGroup, sourceLinks } from '../src/js/core/info.js';

const DATA = readJson('data/info/th.json');
const TODAY = new Date().toISOString().slice(0, 10);
const he = (v) => (v && typeof v === 'object' ? v.he ?? '' : v ?? '');
const THAI = /^[฀-๿\s/]+$/;

const PHRASES = {
  sawatdi: 'สวัสดี',
  'khop-khun': 'ขอบคุณ',
  'mai-pen-rai': 'ไม่เป็นไร',
  'chai-mai-chai': 'ใช่ / ไม่ใช่',
  'thao-rai': 'เท่าไร',
  'hong-nam': 'ห้องน้ำอยู่ที่ไหน',
  'chuai-duai': 'ช่วยด้วย',
  'a-roi-mak': 'อร่อยมาก',
  'ao-an-ni': 'เอาอันนี้',
  'kho-thot': 'ขอโทษ',
};
const PARTICLES = { khrap: 'ครับ', 'kha-falling': 'ค่ะ', 'kha-high': 'คะ' };

// 1.3.5: the exact version is pinned by tests/qa-135.test.js (Q135-V); here, the same version in all three places
test('Q134-1 one version everywhere it appears', () => {
  const v = JSON.parse(readText('package.json')).version;
  assert.equal(readJson('config/app.config.json').appVersion, v);
  assert.match(readText('sw.js'), new RegExp(`VERSION = '${v.replace(/\./g, '\\.')}'`));
});

test('Q134-2 the info file still passes every rule, and the guide parts are shown', () => {
  assert.deepEqual(validateInfo(DATA, '2026-12-19'), []);
  assert.equal(DATA.phrases.status, 'verified-official');
  assert.equal(DATA.conduct.status, 'verified-official');
});

test('Q134-3 exactly the 10 TAT phrases, each with Thai script, Latin, Hebrew sound, meaning and when to use it', () => {
  const items = phraseItems(DATA);
  assert.deepEqual(Object.fromEntries(items.map((x) => [x.key, x.value.th])), PHRASES);
  for (const x of items) {
    assert.match(x.value.th, THAI, `${x.key} Thai script`);
    assert.match(x.value.latin, /^[a-z][a-z /-]*$/, `${x.key} Latin`);
    assert.match(x.value.he, /[֐-׿]/, `${x.key} Hebrew sound`);
    assert.ok(he(x.meaning).trim() && x.meaning.en?.trim(), `${x.key} meaning`);
    assert.ok(he(x.when).trim() && x.when.en?.trim(), `${x.key} when to use`);
    assert.equal(x.source, 'tat-phrases', `${x.key} phrase and meaning from TAT`);
    assert.ok(['2026-11-30', '2026-12-19'].includes(x.checkedAt), `${x.key} checkedAt`);
  }
});

test('Q134-4 every phrase and particle has a language check on Wiktionary, typed as a community dictionary (not official)', () => {
  for (const x of [...phraseItems(DATA), ...particleItems(DATA)]) {
    assert.ok(Array.isArray(x.langSources) && x.langSources.length > 0, `${x.key} language sources`);
    for (const k of x.langSources) {
      const s = DATA.sources[k];
      assert.ok(s, `${x.key}: ${k} exists`);
      assert.equal(s.type, 'community-dictionary', `${k} is not official`);
      assert.match(s.url, /^https:\/\/en\.wiktionary\.org\/wiki\//, k);
      assert.doesNotMatch(he(s.title), /ממשל|רשמי/, `${k} title does not claim to be official`);
    }
  }
  assert.ok(SOURCE_TYPES.includes('community-dictionary') && SOURCE_TYPES.includes('government'));
});

test('Q134-5 the three polite particles: who says them and when', () => {
  const items = particleItems(DATA);
  assert.deepEqual(Object.fromEntries(items.map((x) => [x.key, x.value.th])), PARTICLES);
  const by = Object.fromEntries(items.map((x) => [x.key, he(x.when)]));
  assert.match(by.khrap, /גבר/);
  assert.match(by['kha-falling'], /אישה/);
  assert.match(by['kha-high'], /אישה/);
  assert.match(by['kha-high'], /שאלה/);
  assert.match(he(DATA.phrases.lead), /מקורב/, 'the screen says the Latin and Hebrew sounds are approximate');
});

test('Q134-6 conduct: four topics, each rule labelled law, site rule, custom, advice or foreign government warning', () => {
  assert.deepEqual(CONDUCT_GROUPS, ['temple', 'people', 'shopping', 'law']);
  assert.deepEqual(CONDUCT_TYPES, ['law', 'site-rule', 'custom', 'advice', 'gov-warning']);
  const groups = conductByGroup(DATA);
  for (const g of CONDUCT_GROUPS) assert.ok(groups[g]?.length > 0, `${g} has rules`);
  for (const x of DATA.conduct.items) {
    assert.ok(CONDUCT_TYPES.includes(x.type), `${x.key} type`);
    assert.ok(CONDUCT_GROUPS.includes(x.group), `${x.key} group`);
    assert.equal(x.status, 'verified-official', x.key);
  }
  for (const x of groups.temple) assert.equal(x.source, 'thgov-temples', `${x.key}: the Thai government temple guide is the main source`);
  assert.ok(groups.temple.length >= 6);
});

test('Q134-7 royal family: law with a "not legal advice" note; banknotes only as a foreign government warning; bargaining is advice', () => {
  const all = DATA.conduct.items;
  const royal = all.find((x) => x.key === 'royal-law') ?? {};
  assert.equal(royal.type, 'law');
  assert.match(he(royal.value), /ברשת/);
  assert.match(he(royal.note), /אינו ייעוץ משפטי/);
  const notes = all.filter((x) => /שטר/.test(he(x.value)));
  assert.equal(notes.length, 1);
  assert.equal(notes[0]?.type, 'gov-warning', 'banknotes are not labelled law without a primary source');
  assert.equal(notes[0]?.source, 'au-smartraveller');
  const bargain = all.find((x) => x.key === 'bargain') ?? {};
  assert.equal(bargain.type, 'advice');
  assert.equal(bargain.group, 'shopping');
});

test('Q134-8 emergency: the five numbers, each with when to use it; 1155 never as fire; 1672 without hours', () => {
  const by = Object.fromEntries(DATA.emergency.map((x) => [x.key, x]));
  assert.deepEqual(DATA.emergency.map((x) => x.value), ['1669', '191', '199', '1155', '1672', '+972-9-8920930', '+972-50-670-8544']);
  for (const x of DATA.emergency) {
    assert.ok(he(x.use).trim() && x.use.en?.trim(), `${x.key} when to use`);
    assert.ok(DATA.sources[x.useSource ?? x.source], `${x.key} the use line has a source`);
    assert.ok(['2026-11-30', '2026-12-19'].includes(x.checkedAt), `${x.key} checkedAt`);
  }
  const fireText = JSON.stringify([by.fire.label, by.fire.use, by.fire.note ?? '']);
  assert.doesNotMatch(fireText, /1155/, '1155 is never shown with fire');
  assert.doesNotMatch(JSON.stringify([by['tourist-police'].label, by['tourist-police'].use, by['tourist-police'].note ?? '']), /אש|fire/i);
  const info = JSON.stringify([by['tourist-info'].label, by['tourist-info'].use, by['tourist-info'].note ?? '']);
  assert.doesNotMatch(info, /\d{1,2}[:.]\d{2}|24|שעות פעילות[^ ]* \d|hours: \d/i, 'no opening hours for 1672');
});

test('Q134-9 validator: a phrase without Thai, an unknown language source or an unknown conduct type is refused', () => {
  const clone = () => JSON.parse(JSON.stringify(DATA));
  assert.ok(DATA.phrases.items.length > 0 && DATA.conduct.items.length > 0, 'the guide has content to break');
  let d = clone(); d.phrases.items[0].value.th = '';
  assert.ok(validateInfo(d, TODAY).length > 0, 'no Thai');
  d = clone(); d.phrases.items[0].langSources = ['nope'];
  assert.ok(validateInfo(d, TODAY).length > 0, 'unknown language source');
  d = clone(); d.conduct.items[0].type = 'rule';
  assert.ok(validateInfo(d, TODAY).length > 0, 'unknown type');
  d = clone(); d.sources['tat-phrases'].type = 'blog';
  assert.ok(validateInfo(d, TODAY).length > 0, 'unknown source type');
  d = clone(); d.emergency[0].useSource = 'nope';
  assert.ok(validateInfo(d, TODAY).length > 0, 'unknown use source');
});

test('Q134-10 source links: https only, from the sources table, opened on tap (rule 5 exception written down)', () => {
  const links = sourceLinks(DATA, DATA.phrases.items[0]);
  assert.ok(links.length >= 2);
  for (const l of links) assert.match(l.url, /^https:\/\//);
  const rules = readText('docs/RULES.md');
  assert.match(rules, /קישורי מקור/);
  assert.match(rules, /רק בלחיצה/);
  const view = readText('src/js/info-view.js');
  assert.match(view, /rel = 'noopener noreferrer'/);
  assert.doesNotMatch(view, /fetch\(|new Image|iframe/, 'nothing loads from a source in the background');
});

test('Q134-11 INFO_SOURCES.md: Wiktionary limits, the fire conflict, and the Thai government page that cites a hotel', () => {
  const doc = readText('docs/INFO_SOURCES.md');
  assert.match(doc, /Wiktionary/);
  assert.match(doc, /לא מקור רשמי/);
  assert.match(doc, /Holiday Inn Pattaya/);
  assert.match(doc, /1155 for a fire/);
  assert.match(doc, /2026-11-30/);
});

test('Q134-12 no shortcut was added to the tools screen (owner, 2026-11-30)', () => {
  const html = readText('index.html');
  const tools = html.slice(html.indexOf('id="panel-tools"'), html.indexOf('id="panel-money"'));
  assert.equal((tools.match(/href="#\/info/g) ?? []).length, 1, 'only the existing "מידע וחירום" link');
  assert.doesNotMatch(tools, /phrase|ביטוי|תאילנדית/);
});
