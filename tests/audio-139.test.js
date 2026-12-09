// 1.3.9 PR 5 (owner, 2026-12-05): self-recordings for Travel Talk. The user records the English sentences and the Thai
// phrases in their own voice; the app plays them back from the file (audio files play on iPhone in silent mode, browser
// speech does not, and Thai is never read by the browser). Files live in a separate IndexedDB store, tisa-audio, on this
// phone only, never in the main data and never uploaded. A separate ZIP backs them up (audio.json + audio/<key>.<ext>),
// and restoring adds what is missing and never deletes. "Play in order" plays the border sentences that are shown and
// recorded; it never includes Thai phrases, the work sentence, the extension question or the polite ending.
// Written before the change (rule 12): every test here ran and failed on an assertion first.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readText } from './helpers.js';
import { zipStore } from '../src/js/core/zip.js';

const readMaybe = (p) => { try { return readText(p); } catch { return ''; } };

const DATA = JSON.parse(readText('data/info/th.json'));
const TEXT = DATA.talk;
const NAMES = ['AUDIO_FORMAT', 'AUDIO_FORMAT_VERSION', 'isAudioKey', 'talkKey', 'phraseKey', 'audioExt', 'audioBackupName', 'buildAudioManifest', 'audioEntries', 'parseAudioBackup', 'sequenceKeys', 'mergeClips'];
const audio = async () => {
  const m = await import('../src/js/core/audio.js').catch(() => ({}));
  for (const k of NAMES) assert.ok(m[k] !== undefined, `src/js/core/audio.js exports ${k}`);
  return m;
};
const fl = (id, date, status = 'booked', extra = {}) => ({ id, kind: 'flight', from: 'X', to: 'Y', date, time: '', status, ticket: 'oneway', ...extra });
const trip = (over = {}) => ({ transfers: [fl('in', '2030-12-20'), fl('out', '2031-01-20')], checkins: [], photos: [],
  entry: { status: 'pending', visaValidUntil: null, admittedUntil: null, tdacConfirmed: false, docs: [] }, ...over });
const bytes = (n, seed = 1) => Uint8Array.from({ length: n }, (_, i) => (i * seed) % 251);
const clip = (key, type = 'audio/mp4', size = 10) => ({ key, type, bytes: size, durationMs: 1500, recordedAt: '2030-11-01T10:00:00.000Z' });

test('A139-1 keys: one per border sentence and per Thai phrase; nothing else', async () => {
  const { isAudioKey, talkKey, phraseKey } = await audio();
  assert.equal(talkKey('declaration'), 'talk:declaration');
  assert.equal(talkKey('returnTicket'), 'talk:returnTicket');
  assert.equal(phraseKey('karuna'), 'phrase:karuna');
  for (const k of ['talk:declaration', 'talk:screen', 'talk:oneMoment', 'talk:work', 'talk:extension', 'talk:polite-man', 'talk:polite-woman', 'phrase:khop-khun', 'phrase:chek-bin']) assert.ok(isAudioKey(k), k);
  for (const k of ['', 'talk:', 'talk:nope', 'phrase:', 'phrase:../x', 'phrase:a b', 'other:x', 'talk:declaration/', null, 5]) assert.ok(!isAudioKey(k), String(k));
});

test('A139-2 file type: mp4 (iPhone) or webm (others) or ogg; anything else is refused', async () => {
  const { audioExt } = await audio();
  assert.equal(audioExt('audio/mp4'), 'm4a');
  assert.equal(audioExt('audio/mp4;codecs=mp4a.40.2'), 'm4a');
  assert.equal(audioExt('audio/webm;codecs=opus'), 'webm');
  assert.equal(audioExt('audio/ogg'), 'ogg');
  assert.equal(audioExt('video/mp4'), null);
  assert.equal(audioExt('text/html'), null);
});

test('A139-3 backup ZIP: audio.json + audio/<key>.<ext>; read back exactly; name tisa-audio-<date>.zip', async () => {
  const { AUDIO_FORMAT, buildAudioManifest, audioEntries, parseAudioBackup, audioBackupName } = await audio();
  const now = new Date('2030-11-02T08:00:00Z');
  assert.equal(AUDIO_FORMAT, 'tisa-audio');
  assert.equal(audioBackupName(now), 'tisa-audio-2030-11-02.zip');
  const clips = [clip('talk:declaration', 'audio/mp4', 40), clip('phrase:karuna', 'audio/webm;codecs=opus', 30)];
  const files = new Map([['talk:declaration', bytes(40, 3)], ['phrase:karuna', bytes(30, 7)]]);
  const entries = audioEntries(buildAudioManifest(clips, now), files);
  assert.deepEqual(entries.map((e) => e.name), ['audio.json', 'audio/talk_declaration.m4a', 'audio/phrase_karuna.webm']);
  const r = parseAudioBackup(zipStore(entries, now));
  assert.equal(r.ok, true);
  assert.deepEqual(r.manifest.clips.map((c) => c.key), ['talk:declaration', 'phrase:karuna']);
  assert.deepEqual([...r.files.get('phrase:karuna')], [...bytes(30, 7)]);
});

test('A139-4 reading a backup: bad keys, unknown types and missing files are skipped; not a ZIP, wrong format, future version', async () => {
  const { buildAudioManifest, audioEntries, parseAudioBackup } = await audio();
  const now = new Date('2030-11-02T08:00:00Z');
  const m = buildAudioManifest([clip('talk:screen'), clip('phrase:../evil'), clip('talk:oneMoment', 'text/html'), clip('phrase:sawatdi')], now);
  const files = new Map([['talk:screen', bytes(10)], ['phrase:../evil', bytes(10)], ['talk:oneMoment', bytes(10)]]);
  const entries = audioEntries(m, files);
  assert.ok(entries.every((e) => !e.name.includes('..')), 'no path tricks in the ZIP');
  const r = parseAudioBackup(zipStore(entries, now));
  assert.deepEqual(r.manifest.clips.map((c) => c.key), ['talk:screen'], 'only a valid key, a known type and a file');
  assert.deepEqual(parseAudioBackup(new Uint8Array([1, 2, 3])), { ok: false, error: 'notZip' });
  const wrong = zipStore([{ name: 'audio.json', data: new TextEncoder().encode(JSON.stringify({ format: 'tisa-photos', version: 1, clips: [] })) }], now);
  assert.deepEqual(parseAudioBackup(wrong), { ok: false, error: 'format' });
  const future = zipStore([{ name: 'audio.json', data: new TextEncoder().encode(JSON.stringify({ format: 'tisa-audio', version: 99, clips: [] })) }], now);
  assert.deepEqual(parseAudioBackup(future), { ok: false, error: 'future' });
});

test('A139-5 restoring adds what is missing and never replaces a recording that is already here', async () => {
  const { mergeClips } = await audio();
  const r = mergeClips(['talk:screen'], [clip('talk:screen'), clip('phrase:sawatdi')]);
  assert.deepEqual(r, { add: ['phrase:sawatdi'], skipped: 1 });
});

test('A139-6 play in order: the declaration, then the shown ready sentences; never Thai, work, extension or the polite ending', async () => {
  const { sequenceKeys } = await audio();
  assert.deepEqual(sequenceKeys(trip(), TEXT), ['talk:declaration', 'talk:screen', 'talk:oneMoment']);
  const noExit = trip({ transfers: [fl('in', '2030-12-20')] });
  assert.deepEqual(sequenceKeys(noExit, TEXT), ['talk:screen', 'talk:oneMoment'], 'no declaration without a confirmed exit flight');
  const withTdac = trip({ photos: [{ id: 'p1', kind: 'doc', featured: false, width: 1, height: 1, bytes: 1, addedAt: '2030-11-01T10:00:00Z' }],
    entry: { status: 'exempt', visaValidUntil: null, admittedUntil: null, tdacConfirmed: true, docs: [{ kind: 'tdac', photoId: 'p1' }] } });
  assert.deepEqual(sequenceKeys(withTdac, TEXT), ['talk:declaration', 'talk:screen', 'talk:arrivalCard', 'talk:oneMoment']);
  for (const k of sequenceKeys(withTdac, TEXT)) assert.doesNotMatch(k, /^phrase:|work|extension|polite/);
});

test('A139-7 the audio store: tisa-audio in IndexedDB, nothing in localStorage, cached for offline; no browser speech anywhere', () => {
  const store = readMaybe('src/js/audio-store.js');
  assert.match(store, /'tisa-audio'/);
  assert.doesNotMatch(store, /localStorage/);
  const sw = readText('sw.js');
  for (const f of ['src/js/audio-store.js', 'src/js/core/audio.js', 'src/js/audio-view.js']) assert.ok(sw.includes(f), `sw.js precaches ${f}`);
  for (const f of ['src/js/audio-view.js', 'src/js/talk-view.js', 'src/js/audio-store.js']) assert.doesNotMatch(readMaybe(f), /speechSynthesis|SpeechSynthesisUtterance/, f);
});

test('A139-8 the microphone is asked for only on a tap, and the page allows recorded audio (media-src blob:)', () => {
  const view = readMaybe('src/js/audio-view.js');
  assert.equal((view.match(/getUserMedia\(/g) ?? []).length, 1, 'one place asks for the microphone');
  const fn = view.slice(view.indexOf('async function startRec'), view.indexOf('async function stopRec'));
  assert.match(fn, /getUserMedia\(/, 'it is startRec');
  const calls = view.split('\n').filter((l) => /startRec\(ctx/.test(l) && !/async function/.test(l));
  assert.equal(calls.length, 1, 'startRec has one caller');
  assert.match(calls[0], /'rec-start'/, 'the "record" button');
  assert.match(view, /document\.addEventListener\('click'/, 'the buttons work by click');
  assert.match(readText('index.html'), /media-src 'self' blob:/);
});

test('A139-9 the last PR of 1.3.9 raised the version (now 1.4.10, pinned by T1410-7) in all three places', () => {
  assert.equal(JSON.parse(readText('package.json')).version, '1.4.10');
  assert.equal(JSON.parse(readText('config/app.config.json')).appVersion, '1.4.10');
  assert.match(readText('sw.js'), /const VERSION = '1\.4\.10';/);
});
