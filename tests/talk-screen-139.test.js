// 1.3.9 PR 4 (owner, 2026-12-05): the Travel Talk screen. Two tabs: "ביקורת גבולות" (border control) and "נימוס בתאית".
// Border control: the main declaration in English, built only from the confirmed exit flight; ready sentences that show
// only when their document is attached; stay warnings in Hebrew for the user only (from 30 nights, never a promise).
// Thai politeness: the 1.3.4 phrases (no copy) plus 4 new ones, in 4 topics; the "מידע וחירום" screen shows exactly what
// it showed before. Plan: Claude Docs "Travel Talk: תוכנית סופית ל-1.3.9" and "תוכנית 1.3.9, כולל נימוס בתאית".
// Written before the change (rule 12): every test here ran and failed on an assertion first.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readText } from './helpers.js';
import { validateInfo, phraseItems, particleItems } from '../src/js/core/info.js';

const TODAY = '2026-12-08'; // 1.4.9: the 8 new phrases were checked on 2026-12-08
const DATA = JSON.parse(readText('data/info/th.json'));
const NAMES = ['confirmedFlights', 'entryFlights', 'exitDateText', 'declaration', 'readySentences', 'stayNights', 'stayWarnings'];
const TEXT = DATA.talk; // the fixed English sentences live with the country facts (G11), not in code
const talk = async () => {
  const m = await import('../src/js/core/talk.js').catch(() => ({}));
  for (const k of NAMES) assert.ok(m[k] !== undefined, `src/js/core/talk.js exports ${k}`);
  return m;
};
const info = async () => {
  const m = await import('../src/js/core/info.js');
  assert.ok(m.TALK_TOPICS !== undefined, 'info.js exports TALK_TOPICS');
  assert.ok(m.talkPhrasesByTopic !== undefined, 'info.js exports talkPhrasesByTopic');
  return m;
};

const fl = (id, date, status = 'booked', extra = {}) => ({ id, kind: 'flight', from: 'X', to: 'Y', date, time: '', status, ticket: 'oneway', ...extra });
const pic = (id) => ({ id, kind: 'doc', featured: false, width: 800, height: 600, bytes: 1000, addedAt: '2026-12-01T10:00:00Z' });
const entry = (over = {}) => ({ status: 'pending', visaValidUntil: null, admittedUntil: null, tdacConfirmed: false, docs: [], ...over });
const trip = (over = {}) => ({ transfers: [fl('in', '2030-12-20'), fl('out', '2031-01-20')], checkins: [], photos: [], entry: entry(), ...over });
const LIMIT = DATA.entry.stayLimit;

test('TS139-1 confirmed flights: flights marked booked or paid only, in date and time order', async () => {
  const { confirmedFlights } = await talk();
  const t = trip({ transfers: [fl('c', '2031-01-20', 'paid'), fl('a', '2030-12-20', 'booked', { time: '09:00' }), fl('p', '2030-12-25', 'planned'),
    { ...fl('bus', '2030-12-22'), kind: 'bus' }, fl('b', '2030-12-20', 'booked', { time: '07:00' })] });
  assert.deepEqual(confirmedFlights(t).map((f) => f.id), ['b', 'a', 'c']);
  assert.deepEqual(confirmedFlights({}), []);
});

test('TS139-2 entry flights: arrival = first confirmed flight, exit = last; one confirmed flight is not an exit', async () => {
  const { entryFlights } = await talk();
  assert.deepEqual(Object.values(entryFlights(trip())).map((f) => f?.id), ['in', 'out']);
  const one = entryFlights(trip({ transfers: [fl('in', '2030-12-20'), fl('out', '2031-01-20', 'planned')] }));
  assert.equal(one.arrival?.id, 'in');
  assert.equal(one.exit, null, 'a planned exit flight is not used');
  assert.deepEqual(entryFlights({}), { arrival: null, exit: null });
});

test('TS139-3 the declaration: exact text, exit date "20 January 2031", built only from a confirmed exit flight', async () => {
  const { declaration, exitDateText } = await talk();
  assert.equal(exitDateText('2031-01-20'), '20 January 2031');
  assert.equal(exitDateText('2027-02-03'), '3 February 2027');
  const d = declaration(trip(), TEXT);
  assert.equal(d.ok, true);
  assert.equal(d.text, 'We are here on holiday. We will travel in southern Thailand, on Koh Samui and Koh Phangan, finish in Bangkok, and fly home on 20 January 2031.');
  assert.equal(d.flightId, 'out');
  assert.deepEqual(declaration(trip({ transfers: [fl('in', '2030-12-20'), fl('out', '2031-01-20', 'planned')] }), TEXT), { ok: false, reason: 'noExitFlight' });
  assert.deepEqual(declaration({}, TEXT), { ok: false, reason: 'noExitFlight' });
});

test('TS139-4 the declaration never states a length of stay or that the stay is approved', async () => {
  const { declaration } = await talk();
  const { text } = declaration(trip(), TEXT);
  assert.doesNotMatch(text, /\bdays?\b|\bnights?\b|\bweeks?\b|approved|allowed|permitted|visa/i);
});

test('TS139-5 ready sentences: each only when its document is there; "screen" always; "one moment" always last', async () => {
  const { readySentences } = await talk();
  const keys = (t) => readySentences(t, TEXT).map((s) => s.key);
  assert.deepEqual(keys(trip()), ['screen', 'oneMoment']);
  const full = trip({
    transfers: [fl('in', '2030-12-20'), fl('out', '2031-01-20', 'booked', { docPhotoId: 'p1' })],
    checkins: [{ id: 'h1', kind: 'hotel', title: 'Hotel', date: '2030-12-20', docPhotoId: 'p2' }],
    photos: [pic('p1'), pic('p2'), pic('p3')],
    entry: entry({ tdacConfirmed: true, docs: [{ kind: 'tdac', photoId: 'p3' }] }),
  });
  const all = readySentences(full, TEXT);
  assert.deepEqual(all.map((s) => s.key), ['returnTicket', 'hotelBooking', 'screen', 'arrivalCard', 'oneMoment']);
  assert.deepEqual(Object.fromEntries(all.map((s) => [s.key, s.text])), {
    returnTicket: 'Here is our return ticket.', hotelBooking: 'Here is our hotel booking.', screen: 'Please see the details on my screen.',
    arrivalCard: 'Here is our arrival card.', oneMoment: 'One moment, please. I will show you.',
  });
  assert.deepEqual(all[0].doc, { list: 'transfers', id: 'out' });
  assert.deepEqual(all[1].doc, { list: 'checkins', id: 'h1' });
  assert.deepEqual(all[3].doc, { entry: 'tdac' });
  // TDAC: confirmed AND a photo, never one of them alone.
  assert.ok(!keys({ ...full, entry: entry({ tdacConfirmed: true }) }).includes('arrivalCard'), 'confirmed without a photo');
  assert.ok(!keys({ ...full, entry: entry({ docs: [{ kind: 'tdac', photoId: 'p3' }] }) }).includes('arrivalCard'), 'a photo without the confirmation');
  // A document whose record is gone does not count.
  assert.ok(!keys({ ...full, photos: [] }).includes('returnTicket'));
});

test('TS139-6 nights between the arrival and exit flights (31 for 20.12 to 20.1); null without both', async () => {
  const { stayNights } = await talk();
  assert.equal(stayNights(trip()), 31);
  assert.equal(stayNights(trip({ transfers: [fl('in', '2030-12-20')] })), null);
});

test('TS139-7 stay warnings: pending, from 30 nights on exemption, after the visa date, after the stamp date, missing flight', async () => {
  const { stayWarnings } = await talk();
  const keys = (t) => stayWarnings(t, LIMIT).map((w) => w.key);
  assert.equal(LIMIT.days, 30);
  assert.deepEqual(keys(trip()), ['pending']);
  assert.deepEqual(stayWarnings(trip({ entry: entry({ status: 'exempt' }) }), LIMIT), [{ key: 'overExemption', nights: 31, days: 30 }]);
  const nights = (out) => keys(trip({ transfers: [fl('in', '2030-12-20'), fl('out', out)], entry: entry({ status: 'exempt' }) }));
  assert.deepEqual(nights('2031-01-19'), ['overExemption'], '30 nights already warns');
  assert.deepEqual(nights('2031-01-18'), [], '29 nights does not');
  assert.deepEqual(keys(trip({ entry: entry({ status: 'visa', visaValidUntil: '2031-01-19' }) })), ['afterVisa']);
  assert.deepEqual(keys(trip({ entry: entry({ status: 'visa', visaValidUntil: '2031-01-20' }) })), []);
  assert.deepEqual(keys(trip({ entry: entry({ status: 'visa', visaValidUntil: '2031-02-01', admittedUntil: '2031-01-18' }) })), ['afterStamp']);
  assert.deepEqual(keys(trip({ transfers: [], entry: entry({ status: 'exempt' }) })), ['missingFlight']);
  assert.deepEqual(keys(trip({ transfers: [] })), ['pending', 'missingFlight']);
  assert.deepEqual(stayWarnings(trip({ entry: entry({ status: 'exempt' }) }), null), [], 'no limit in the data: no number is made up');
});

test('TS139-8 warning texts: Hebrew, as approved, with no promise; the limit is read from the data file', () => {
  const he = JSON.parse(readText('locales/he.json'));
  assert.equal(he['talk.warn.pending'], 'עוד לא סימנתם איך אתם נכנסים לתאילנד. בדקו לפני הטיסה.');
  assert.equal(he['talk.warn.overExemption'], 'השהייה המתוכננת: {nights} לילות. הפטור לישראלים הוא עד {days} יום, לפי שגרירות תאילנד בתל אביב. בדקו לפני הטיסה.');
  assert.equal(he['talk.warn.afterVisa'], 'תאריך היציאה אחרי תוקף הוויזה שהזנתם. בדקו את תנאי הוויזה.');
  assert.equal(he['talk.warn.afterStamp'], 'טיסת היציאה אחרי התאריך שבחותמת.');
  assert.equal(he['talk.warn.missingFlight'], 'חסר תאריך טיסת הגעה או יציאה. אי אפשר לבדוק את משך השהייה.');
  for (const [k, v] of Object.entries(he)) if (k.startsWith('talk.')) assert.doesNotMatch(v, /מובטח(?!ת)|בטוח שמותר|מאושרת לכם/, k);
  const en = JSON.parse(readText('locales/en.json'));
  for (const k of Object.keys(he).filter((x) => x.startsWith('talk.'))) assert.ok(en[k], `en has ${k}`);
});

test('TS139-9 work and extension sentences, and the polite ending in both forms (data file, checked by validateInfo)', async () => {
  const { validateTalkText } = await import('../src/js/core/info.js');
  assert.equal(typeof validateTalkText, 'function', 'info.js exports validateTalkText');
  const { work: WORK_SENTENCE, extension: EXTENSION_SENTENCE, politeEnd: POLITE_END } = TEXT ?? {};
  assert.equal(WORK_SENTENCE, 'We are here purely for tourism and to enjoy our holiday. We do not intend to work in Thailand.');
  assert.equal(EXTENSION_SENTENCE, 'If necessary, could you please tell me how to apply for an extension of stay?');
  assert.deepEqual(POLITE_END.map((x) => x.th), ['ขอบคุณครับ', 'ขอบคุณค่ะ']);
  assert.deepEqual(validateTalkText(TEXT), []);
  assert.ok(validateTalkText({ ...TEXT, declaration: 'no date' }).includes('talk.declaration'));
  assert.ok(validateTalkText({ ...TEXT, sentences: {} }).includes('talk.sentences.screen'));
});

test('TS139-10 the 4 new phrases: Thai, sound, meaning, note, topic, a dated Wiktionary source (community, not official)', () => {
  const NEW = { karuna: 'กรุณา', 'chek-bin': 'เช็กบิล', 'chon-kaeo': 'ชนแก้ว', 'la-kon': 'ลาก่อน' };
  const items = Object.fromEntries(DATA.phrases.items.map((x) => [x.key, x]));
  for (const [k, th] of Object.entries(NEW)) {
    const x = items[k];
    assert.ok(x, `${k} is in the file`);
    assert.equal(x.value.th, th);
    assert.equal(x.group, 'talk', `${k} shows only in Travel Talk`);
    assert.ok(x.value.latin && x.value.he && x.meaning?.he && x.meaning?.en && x.when?.he && x.when?.en, `${k} sound and meaning`);
    assert.ok(x.note?.he && x.note?.en, `${k} note`);
    assert.equal(x.checkedAt, '2026-12-05');
    const src = DATA.sources[x.source];
    assert.equal(src?.type, 'community-dictionary', `${k} source is a community dictionary`);
    assert.match(src.url, /^https:\/\/en\.wiktionary\.org\/wiki\//);
    assert.deepEqual(x.langSources, [x.source]);
  }
  assert.deepEqual(validateInfo(DATA, '2026-12-19'), []);
});

test('TS139-11 the 1.3.4 groups are unchanged (10 phrases, 3 particles); 1.4.9: both show in Travel Talk, not in "מידע וחירום"', () => {
  assert.deepEqual(phraseItems(DATA).map((x) => x.key).sort(),
    ['a-roi-mak', 'ao-an-ni', 'chai-mai-chai', 'chuai-duai', 'hong-nam', 'kho-thot', 'khop-khun', 'mai-pen-rai', 'sawatdi', 'thao-rai']);
  assert.deepEqual(particleItems(DATA).map((x) => x.key), ['khrap', 'kha-falling', 'kha-high']);
});

test('TS139-12 Thai politeness: every phrase by topic, existing ones reused (no copy). 1.4.9: + taxi, hotel; all phrases here', async () => {
  const { TALK_TOPICS, talkPhrasesByTopic } = await info();
  assert.deepEqual(TALK_TOPICS, ['basic', 'food', 'greet', 'travel', 'taxi', 'hotel']);
  const by = talkPhrasesByTopic(DATA);
  assert.deepEqual(Object.fromEntries(Object.entries(by).map(([k, v]) => [k, v.map((x) => x.key)])), {
    basic: ['khop-khun', 'mai-pen-rai', 'chai-mai-chai', 'chuai-duai', 'kho-thot', 'karuna', 'khrap', 'kha-falling', 'kha-high'],
    food: ['a-roi-mak', 'chek-bin', 'chon-kaeo'],
    greet: ['sawatdi', 'la-kon'],
    travel: ['thao-rai', 'hong-nam', 'ao-an-ni'],
    taxi: ['chai-mito', 'trong-pai', 'liao-sai', 'liao-khwa', 'jot-thi-ni', 'cha-cha'],
    hotel: ['ro-sak-khru', 'ra-hat-phan'],
  });
  const keys = DATA.phrases.items.map((x) => x.key);
  assert.equal(new Set(keys).size, keys.length, 'one record per phrase');
});

test('TS139-13 validateInfo: a topic must be known, and a Travel Talk-only phrase needs one', async () => {
  await info();
  const clone = () => JSON.parse(JSON.stringify(DATA));
  let d = clone(); d.phrases.items.find((x) => x.key === 'khop-khun').topic = 'party';
  assert.ok(validateInfo(d, TODAY).includes('phrases.khop-khun.topic'));
  d = clone(); delete d.phrases.items.find((x) => x.key === 'karuna').topic;
  assert.ok(validateInfo(d, TODAY).includes('phrases.karuna.topic'));
  d = clone(); d.phrases.items.find((x) => x.key === 'karuna').note = 5;
  assert.ok(validateInfo(d, TODAY).includes('phrases.karuna.note'));
});

test('TS139-14 nothing Thai or Thai-audio goes into the border sentences', async () => {
  const { declaration, readySentences } = await talk();
  const all = [declaration(trip(), TEXT).text, ...readySentences(trip(), TEXT).map((s) => s.text), TEXT.work, TEXT.extension].join(' ');
  assert.doesNotMatch(all, /[฀-๿]/);
});

test('TS139-15 the new phrases are documented in INFO_SOURCES.md', () => {
  const md = readText('docs/INFO_SOURCES.md');
  for (const th of ['กรุณา', 'เช็กบิล', 'ชนแก้ว', 'ลาก่อน']) assert.ok(md.includes(th), th);
});

test('TS139-16 the screen: #/talk is a real screen with three tabs (1.4.9: + conduct), works offline, no browser speech for Thai', () => {
  const html = readText('index.html');
  assert.match(html, /<section class="panel talk" id="panel-talk"/);
  assert.equal((html.match(/role="tab"[^>]*data-talk-tab=/g) ?? []).length, 3);
  const app = readText('src/js/app.js');
  assert.doesNotMatch(app.split('\n').find((l) => /^\s*talk:/.test(l)) ?? 'talk: soon: true', /soon: true/);
  const sw = readText('sw.js');
  for (const f of ['src/js/core/talk.js', 'src/js/talk-view.js']) assert.ok(sw.includes(f), `sw.js precaches ${f}`);
  assert.doesNotMatch(readText('src/js/talk-view.js'), /speechSynthesis|SpeechSynthesisUtterance/);
});
