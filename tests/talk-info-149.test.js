// 1.4.9 (owner, 2026-12-09, final plan): Travel Talk holds every Thai phrase and every conduct rule; "מידע וחירום" keeps
// only emergency and essential info, plus "הצילו!" next to the emergency numbers and a line that opens Travel Talk.
// 8 new phrases (taxi, hotel), each checked in at least two sources; 7 and 8 only word by word (shown as such).
// Written before the change (rule 12): every test here ran and failed on an assertion first.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readText, readJson } from './helpers.js';
import * as infoCore from '../src/js/core/info.js';

const { validateInfo, talkPhrasesByTopic } = infoCore;
const TODAY = '2026-12-08';
const DATA = readJson('data/info/th.json');
const items = () => Object.fromEntries(DATA.phrases.items.map((x) => [x.key, x]));
const clone = () => JSON.parse(JSON.stringify(DATA));
const NEW = {
  'chai-mito': { th: 'ใช้มิเตอร์', latin: 'chai mi-toe', he: 'צַ\'אי מִי-טֶר', topic: 'taxi' },
  'trong-pai': { th: 'ตรงไป', latin: 'trong pai', he: 'טְרוֹנְג פַּאי', topic: 'taxi' },
  'liao-sai': { th: 'เลี้ยวซ้าย', latin: 'liao sai', he: 'לִיאוֹ סַאי', topic: 'taxi' },
  'liao-khwa': { th: 'เลี้ยวขวา', latin: 'liao khwa', he: 'לִיאוֹ קְוָוא', topic: 'taxi' },
  'jot-thi-ni': { th: 'จอดที่นี่', latin: 'jot thi-ni', he: 'ג\'וֹט תִּי-נִי', topic: 'taxi' },
  'cha-cha': { th: 'ช้า ๆ', latin: 'cha cha', he: 'צָ\'א צָ\'א', topic: 'taxi' },
  'ro-sak-khru': { th: 'รอสักครู่', latin: 'ro sak-khru', he: 'רוֹ סַק-קְרוּ', topic: 'hotel', verify: 'words' },
  'ra-hat-phan': { th: 'รหัสผ่านคืออะไร', latin: 'ra-hat phan khue a-rai', he: 'רַה-הַט פָּאן קְהֶא אַ-רַאי', topic: 'hotel', verify: 'words' },
};

test('T149-1 Travel Talk has two new topics: taxi and hotel', () => {
  assert.deepEqual(infoCore.TALK_TOPICS, ['basic', 'food', 'greet', 'travel', 'taxi', 'hotel']);
});

test('T149-2 the 8 new phrases: exact Thai, sound, meaning, when, topic, dated, at least two sources', () => {
  const by = items();
  for (const [k, want] of Object.entries(NEW)) {
    const x = by[k];
    assert.ok(x, `${k} is in the file`);
    assert.equal(x.value.th, want.th, k);
    assert.equal(x.value.latin, want.latin, k);
    assert.equal(x.value.he, want.he, k);
    assert.equal(x.topic, want.topic, k);
    assert.equal(x.group, 'talk', k);
    assert.equal(x.status, 'verified-official', k);
    assert.equal(x.checkedAt, TODAY, k);
    assert.ok(x.meaning?.he && x.meaning?.en && x.when?.he && x.when?.en, `${k} meaning and when`);
    const all = new Set([x.source, x.useSource, ...x.langSources].filter(Boolean));
    assert.ok(all.size >= 2, `${k} has at least two sources`);
    assert.equal(x.verify, want.verify, `${k} verify`);
  }
  assert.deepEqual(validateInfo(DATA, '2026-12-19'), []);
});

test('T149-3 only phrases 7 and 8 are marked "word by word"; the screen says so next to them', () => {
  const words = DATA.phrases.items.filter((x) => x.verify !== undefined && x.verify !== 'phrase').map((x) => x.key);
  assert.deepEqual(words.sort(), ['ra-hat-phan', 'ro-sak-khru']);
  let d = clone(); d.phrases.items[0].verify = 'maybe';
  assert.ok(validateInfo(d, TODAY).includes(`phrases.${d.phrases.items[0].key}.verify`));
  assert.match(readText('src/js/talk-view.js'), /talk\.verify\.words/);
});

test('T149-4 every phrase and particle is in Travel Talk (25), none is lost', () => {
  const by = talkPhrasesByTopic(DATA);
  const shown = Object.values(by).flat().map((x) => x.key).sort();
  assert.deepEqual(shown, DATA.phrases.items.map((x) => x.key).sort());
  assert.equal(shown.length, 25);
  assert.deepEqual(by.taxi.map((x) => x.key), ['chai-mito', 'trong-pai', 'liao-sai', 'liao-khwa', 'jot-thi-ni', 'cha-cha']);
  assert.deepEqual(by.hotel.map((x) => x.key), ['ro-sak-khru', 'ra-hat-phan']);
});

test('T149-5 "הצילו!" stays in both places: in Travel Talk and next to the emergency numbers', () => {
  assert.equal(typeof infoCore.sosPhrases, 'function', 'info.js exports sosPhrases');
  assert.deepEqual(infoCore.sosPhrases(DATA).map((x) => x.key), ['chuai-duai']);
  assert.ok(items()['chuai-duai'].topic, 'chuai-duai has a Travel Talk topic');
  const html = readText('index.html');
  const sos = html.slice(html.indexOf('id="info-emergency"'), html.indexOf('</section>', html.indexOf('id="info-emergency"')));
  assert.match(sos, /data-slot="info-sos-phrase"/);
});

test('T149-6 sources: new kinds, and a dictionary with no https page is named as plain text (no link)', () => {
  for (const t of ['travel-media', 'reference-dictionary', 'education']) assert.ok(infoCore.SOURCE_TYPES.includes(t), t);
  const tlc = Object.entries(DATA.sources).find(([, s]) => s.site === 'thai-language.com');
  assert.ok(tlc, 'thai-language.com is a source');
  assert.equal(tlc[1].linkless, true);
  assert.equal(tlc[1].url, undefined, 'no http link is stored');
  let d = clone(); d.sources[tlc[0]].url = 'http://www.thai-language.com/';
  assert.ok(validateInfo(d, TODAY).includes(`sources.${tlc[0]}.url`), 'an http link is refused');
  d = clone(); delete d.sources[tlc[0]].site;
  assert.ok(validateInfo(d, TODAY).includes(`sources.${tlc[0]}.url`), 'a linkless source needs a site name');
  d = clone(); d.phrases.items.find((x) => x.key === 'chai-mito').useSource = 'nope';
  assert.ok(validateInfo(d, TODAY).includes('phrases.chai-mito.useSource'));
  assert.equal(typeof infoCore.sourceRefs, 'function', 'info.js exports sourceRefs');
  const refs = infoCore.sourceRefs(DATA, items()['ro-sak-khru']);
  assert.ok(refs.some((s) => s.linkless && s.site === 'thai-language.com' && !s.url));
  assert.ok(refs.filter((s) => !s.linkless).every((s) => s.url.startsWith('https://')));
});

test('T149-7 "מידע וחירום" keeps only emergency and essential info, plus a way to Travel Talk', () => {
  const html = readText('index.html');
  const info = html.slice(html.indexOf('id="panel-info"'), html.indexOf('id="panel-talk"'));
  assert.doesNotMatch(info, /data-slot="info-more"/);
  for (const slot of ['info-sos', 'info-contacts', 'info-hospitals', 'info-insurance']) assert.match(info, new RegExp(`data-slot="${slot}"`));
  assert.match(info, /href="#\/talk"[^>]*data-talk-open="thai"/);
  const view = readText('src/js/info-view.js');
  assert.doesNotMatch(view, /phraseItems|particleItems|conductByGroup|function guide/);
});

test('T149-8 Travel Talk: a third tab with the conduct rules by topic', () => {
  const html = readText('index.html');
  assert.equal((html.match(/role="tab"[^>]*data-talk-tab=/g) ?? []).length, 3);
  assert.match(html, /id="talk-tab-conduct"[^>]*data-talk-tab="conduct"[^>]*aria-controls="talk-conduct"/);
  assert.match(html, /<div class="talk-pane" id="talk-conduct" role="tabpanel" aria-labelledby="talk-tab-conduct" hidden>/);
  assert.match(html, /data-slot="talk-conduct"/);
  const view = readText('src/js/talk-view.js');
  assert.match(view, /conductByGroup/);
  assert.match(view, /data-talk-open|talkOpen/);
  assert.match(readText('src/css/main.css'), /\.talk-tabs \{[^}]*grid-template-columns: repeat\(3, 1fr\)/);
});

test('T149-9 recordings are kept: the Thai phrases keep their recording keys', () => {
  assert.match(readText('src/js/talk-view.js'), /recSlot\(`phrase:\$\{x\.key\}`/);
});

test('T149-10 texts in both languages', () => {
  for (const f of ['locales/he.json', 'locales/en.json']) {
    const l = readJson(f);
    for (const k of ['talk.tab.conduct', 'talk.topic.taxi', 'talk.topic.hotel', 'talk.verify.words', 'talk.src.dict', 'talk.copy', 'talk.copyLabel', 'info.talkLink.text', 'info.talkLink.open', 'info.sos.phrase']) assert.ok(l[k], `${f} ${k}`);
    assert.match(l['talk.thai.lead'], /คะ/, `${f} lead says how a woman asks`);
  }
  assert.equal(readJson('locales/he.json')['talk.topic.travel'], 'בדרך ובקניות');
});

test('T149-11 the sources are documented in INFO_SOURCES.md', () => {
  const md = readText('docs/INFO_SOURCES.md');
  for (const x of Object.values(NEW)) assert.ok(md.includes(x.th), x.th);
  assert.ok(md.includes('thai-language.com'));
});

test('T149-12 the version rose from 1.4.8 (now 1.7.12, pinned by R177-5) in all three places (rule 18)', () => {
  assert.equal(readJson('package.json').version, '1.7.12');
  assert.equal(readJson('config/app.config.json').appVersion, '1.7.12');
  assert.match(readText('sw.js'), /const VERSION = '1\.7\.12';/);
});
