// 1.3.9 PR 5 (owner, 2026-12-05): self-recordings for Travel Talk. Pure functions, no DOM; tests/audio-139.test.js.
// A recording is the user's own voice for one border sentence or one Thai phrase. Its file lives in IndexedDB (tisa-audio,
// audio-store.js) on this phone only; the main data never holds it and nothing is uploaded. The app plays files only:
// no browser speech (it is silent on iPhone in silent mode, and Thai is never read by the browser).
// Backup: a separate ZIP (audio.json + audio/<key>.<ext>), like the photo backup. Restoring adds, never replaces.
import { unzipStore } from './zip.js';
import { declaration, readySentences } from './talk.js';
import { todayIn } from './trip.js';

export const AUDIO_FORMAT = 'tisa-audio';
export const AUDIO_FORMAT_VERSION = 1;
/** The border sentences that can be recorded (the ready sentences, the declaration, the side sentences, the ending). */
const TALK_KEYS = ['declaration', 'returnTicket', 'hotelBooking', 'screen', 'arrivalCard', 'oneMoment', 'work', 'extension', 'polite-man', 'polite-woman'];
const TYPES = { 'audio/mp4': 'm4a', 'audio/aac': 'm4a', 'audio/webm': 'webm', 'audio/ogg': 'ogg' };
export const MAX_BYTES = 5 * 1024 * 1024; // one recording; a sentence is a few seconds (about 50-200 KB)

export const talkKey = (k) => `talk:${k}`;
export const phraseKey = (k) => `phrase:${k}`;

export function isAudioKey(key) {
  if (typeof key !== 'string') return false;
  const m = /^(talk|phrase):([A-Za-z0-9-]+)$/.exec(key);
  if (!m) return false;
  return m[1] === 'talk' ? TALK_KEYS.includes(m[2]) : /^[a-z0-9][a-z0-9-]{0,40}$/.test(m[2]);
}

/** File extension for a recorded type ("audio/mp4;codecs=..." -> "m4a"); null for anything that is not audio we know. */
export function audioExt(type) {
  const base = String(type ?? '').split(';')[0].trim().toLowerCase();
  return TYPES[base] ?? null;
}

export const audioBackupName = (now, timeZone) => `tisa-audio-${todayIn(timeZone, now)}.zip`; // 1.4.4: the device clock, not UTC
const fileName = (c) => `audio/${c.key.replace(':', '_')}.${audioExt(c.type)}`;

/** A clean clip record, or null. */
function cleanClip(c) {
  if (!c || typeof c !== 'object' || !isAudioKey(c.key) || !audioExt(c.type)) return null;
  const bytes = Number.isInteger(c.bytes) && c.bytes > 0 && c.bytes <= MAX_BYTES ? c.bytes : null;
  return {
    key: c.key,
    type: String(c.type),
    bytes,
    durationMs: Number.isFinite(c.durationMs) && c.durationMs > 0 ? Math.round(c.durationMs) : null,
    recordedAt: typeof c.recordedAt === 'string' ? c.recordedAt : null,
  };
}

export function buildAudioManifest(clips, now) {
  return { format: AUDIO_FORMAT, version: AUDIO_FORMAT_VERSION, exportedAt: now.toISOString(), clips: (clips ?? []).map(cleanClip).filter(Boolean) };
}

/** ZIP entries for the manifest and the files. A clip without a file is left out of the manifest. */
export function audioEntries(manifest, files) {
  const clips = manifest.clips.filter((c) => files.has(c.key));
  const entries = [{ name: 'audio.json', data: new TextEncoder().encode(JSON.stringify({ ...manifest, clips }, null, 2)) }];
  for (const c of clips) entries.push({ name: fileName(c), data: files.get(c.key) });
  return entries;
}

/** Read an audio backup. Never throws. { ok, manifest, files: Map(key -> Uint8Array) } or { ok: false, error }. */
export function parseAudioBackup(bytes) {
  const entries = unzipStore(bytes);
  if (!entries) return { ok: false, error: 'notZip' };
  const byName = new Map(entries.map((e) => [e.name, e.data]));
  let manifest;
  try { manifest = JSON.parse(new TextDecoder().decode(byName.get('audio.json'))); } catch { return { ok: false, error: 'format' }; }
  if (!manifest || manifest.format !== AUDIO_FORMAT || !Array.isArray(manifest.clips)) return { ok: false, error: 'format' };
  if (!(Number.isInteger(manifest.version) && manifest.version <= AUDIO_FORMAT_VERSION)) return { ok: false, error: 'future' };
  const files = new Map();
  const clips = [];
  for (const c of manifest.clips.map(cleanClip).filter(Boolean)) {
    const data = byName.get(fileName(c));
    if (!data || !data.length || data.length > MAX_BYTES) continue; // listed but no file: skipped, not invented
    files.set(c.key, data);
    clips.push(c);
  }
  return { ok: true, manifest: { ...manifest, clips }, files };
}

/** Which incoming clips to add: only keys this phone has no recording for. */
export function mergeClips(haveKeys, incoming) {
  const have = new Set(haveKeys);
  const add = incoming.map((c) => c.key).filter((k) => !have.has(k));
  return { add, skipped: incoming.length - add.length };
}

/** "Play in order": the declaration (when it is built), then the ready sentences that are shown, in their order. */
export function sequenceKeys(trip, text) {
  const out = [];
  if (declaration(trip, text).ok) out.push(talkKey('declaration'));
  for (const s of readySentences(trip, text)) out.push(talkKey(s.key));
  return out;
}
