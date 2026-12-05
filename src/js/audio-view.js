// 1.3.9 PR 5 (owner, 2026-12-05): record and play the Travel Talk sentences and Thai phrases in the user's own voice.
// The microphone is asked for only when the user taps "record". Files: audio-store.js (IndexedDB 'tisa-audio').
// Playback uses an audio element (it plays on iPhone in silent mode); there is no browser speech here at all.
// The talk screen puts empty [data-rec-key] slots next to each sentence and phrase; fillRec() draws their buttons.
import { interpolate } from './core/i18n.js';
import { isAudioKey, audioExt, MAX_BYTES, buildAudioManifest, audioEntries, parseAudioBackup, audioBackupName, mergeClips, sequenceKeys } from './core/audio.js';
import { zipParts } from './core/zip.js';
import { audioSupported, putClip, getClip, deleteClip, clipKeys, clipList, clipUrl, forgetClipUrl } from './audio-store.js';

const $ = (sel, root = document) => root.querySelector(sel);
const ICONS = './assets/icons.svg#';
const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};
const MAX_MS = 30_000; // a sentence is a few seconds; a forgotten recording stops by itself
const MIME = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'];

const have = new Set(); // keys with a recording on this phone (loaded once, kept in step with every change)
let rec = null; // { key, recorder, stream, chunks, started, timer, tick }
let player = null; // { audio, keys, i, button }
let ready = false;

function button(ctx, action, icon, textKey, key, name, extra = '') {
  const b = el('button', `btn btn-ghost rec-btn ${extra}`.trim());
  b.type = 'button';
  b.dataset.action = action;
  b.dataset.recKey = key;
  b.innerHTML = `<svg class="icon" aria-hidden="true"><use href="${ICONS}${icon}"/></svg>`;
  // "again" and "delete" are icon buttons, so one row fits a phone; their full name is the aria-label (and the tooltip).
  const quiet = extra.includes('is-quiet');
  b.append(el('span', quiet ? 'sr-only' : null, ctx.t(textKey)));
  b.setAttribute('aria-label', interpolate(ctx.t(`${textKey}Label`), { name }));
  if (quiet) b.title = ctx.t(textKey);
  return b;
}

/** Draw the buttons of every recording slot under `root`: record / stop / play, re-record, delete. */
export function fillRec(ctx, root = document) {
  if (!ready) return;
  for (const slot of root.querySelectorAll('[data-rec-key]:not(button)')) {
    const key = slot.dataset.recKey;
    if (!isAudioKey(key)) continue;
    const name = slot.dataset.recName ?? '';
    const parts = [];
    if (rec?.key === key) {
      parts.push(button(ctx, 'rec-stop', 'i-pause', 'audio.stop', key, name, 'is-recording'));
      parts.push(el('span', 'rec-time', ctx.t('audio.recording')));
    } else if (have.has(key)) {
      const playing = player?.keys[player.i] === key && !player.audio.paused;
      parts.push(button(ctx, 'rec-play', playing ? 'i-pause' : 'i-play', playing ? 'audio.pause' : 'audio.play', key, name, 'is-play'));
      parts.push(button(ctx, 'rec-start', 'i-mic', 'audio.again', key, name, 'is-quiet'));
      parts.push(button(ctx, 'rec-delete', 'i-trash', 'audio.delete', key, name, 'is-quiet'));
    } else {
      parts.push(button(ctx, 'rec-start', 'i-mic', slot.dataset.recKind === 'phrase' ? 'audio.recordPhrase' : 'audio.record', key, name));
    }
    slot.replaceChildren(...parts);
  }
  renderSequence(ctx);
  renderAudioBackup(ctx);
}

function renderSequence(ctx) {
  const b = $('[data-action="rec-sequence"]');
  if (!b) return;
  const keys = sequenceKeys(ctx.trip(), ctx.info?.talk).filter((k) => have.has(k));
  const on = player?.sequence && !player.audio.paused;
  b.hidden = !keys.length && !on;
  b.querySelector('span').textContent = ctx.t(on ? 'audio.stopAll' : 'audio.playAll');
  b.querySelector('use').setAttribute('href', `${ICONS}${on ? 'i-pause' : 'i-play'}`);
  for (const li of document.querySelectorAll('.talk-say [data-play-key]')) li.classList.toggle('is-playing', !!on && player.keys[player.i] === li.dataset.playKey);
}

function renderAudioBackup(ctx) {
  const n = $('[data-slot="audio-count"]');
  if (!n) return;
  n.textContent = have.size ? interpolate(ctx.t('audio.count'), { n: have.size }) : ctx.t('audio.countNone');
  $('[data-action="audio-export"]').disabled = !have.size;
  $('[data-action="audio-delete-all"]').disabled = !have.size;
}

function stopPlayer(ctx) {
  if (!player) return;
  player.audio.pause();
  player = null;
  fillRec(ctx);
}

async function play(ctx, keys, { sequence = false } = {}) {
  stopPlayer(ctx);
  const audio = new Audio();
  player = { audio, keys, i: 0, sequence };
  const next = async () => {
    if (!player || player.audio !== audio) return;
    if (player.i >= keys.length) { player = null; fillRec(ctx); return; }
    const url = await clipUrl(keys[player.i]).catch(() => null);
    if (!url) { player.i += 1; next(); return; }
    audio.src = url;
    try { await audio.play(); } catch { ctx.toast('audio.err.play'); player = null; }
    fillRec(ctx);
  };
  audio.addEventListener('ended', () => { if (player?.audio === audio) { player.i += 1; next(); } });
  await next();
}

function pickMime() {
  if (typeof MediaRecorder === 'undefined') return null;
  return MIME.find((m) => MediaRecorder.isTypeSupported?.(m)) ?? '';
}

async function startRec(ctx, key) {
  stopPlayer(ctx);
  if (rec) await stopRec(ctx);
  const mime = pickMime();
  if (mime === null || !navigator.mediaDevices?.getUserMedia || !audioSupported()) { ctx.toast('audio.err.unsupported'); return; }
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); } catch (e) {
    ctx.toast(e?.name === 'NotAllowedError' ? 'audio.err.denied' : 'audio.err.mic');
    return;
  }
  const recorder = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
  const chunks = [];
  recorder.addEventListener('dataavailable', (e) => { if (e.data?.size) chunks.push(e.data); });
  rec = { key, recorder, stream, chunks, started: Date.now(), done: new Promise((r) => recorder.addEventListener('stop', r, { once: true })) };
  rec.timer = setTimeout(() => stopRec(ctx), MAX_MS);
  recorder.start();
  fillRec(ctx);
  document.querySelector(`button[data-action="rec-stop"][data-rec-key="${CSS.escape(key)}"]`)?.focus();
}

async function stopRec(ctx) {
  const r = rec;
  if (!r) return;
  rec = null;
  clearTimeout(r.timer);
  if (r.recorder.state !== 'inactive') r.recorder.stop();
  await r.done;
  for (const t of r.stream.getTracks()) t.stop();
  const type = r.recorder.mimeType || r.chunks[0]?.type || '';
  const blob = new Blob(r.chunks, { type });
  if (!blob.size || !audioExt(type)) { ctx.toast('audio.err.empty'); fillRec(ctx); return; }
  if (blob.size > MAX_BYTES) { ctx.toast('audio.err.big'); fillRec(ctx); return; }
  try {
    await putClip({ key: r.key, type, data: await blob.arrayBuffer(), bytes: blob.size, durationMs: Date.now() - r.started, recordedAt: new Date().toISOString() });
  } catch { ctx.toast('audio.err.store'); fillRec(ctx); return; }
  forgetClipUrl(r.key);
  have.add(r.key);
  ctx.toast('audio.saved');
  fillRec(ctx);
  document.querySelector(`button[data-action="rec-play"][data-rec-key="${CSS.escape(r.key)}"]`)?.focus();
}

export function setupAudio(ctx, { wireDialog }) {
  ctx.fillRec = (root) => fillRec(ctx, root);
  const dlg = $('#dlg-audio-delete');
  const input = $('#audio-import-file');
  let pending = null; // the key to delete, or '*' for all
  if (dlg) wireDialog(dlg, () => { pending = null; });

  document.addEventListener('click', async (e) => {
    const b = e.target.closest('button[data-action^="rec-"]');
    if (!b) return;
    const key = b.dataset.recKey;
    const a = b.dataset.action;
    if (a === 'rec-start') await startRec(ctx, key);
    else if (a === 'rec-stop') await stopRec(ctx);
    else if (a === 'rec-play') {
      if (player?.keys[player.i] === key && !player.audio.paused) stopPlayer(ctx); else await play(ctx, [key]);
    } else if (a === 'rec-delete') { pending = key; $('[data-slot="audio-delete-text"]').textContent = ctx.t('audio.deleteText'); dlg.showModal(); dlg.querySelector('[data-close]').focus(); }
    else if (a === 'rec-sequence') {
      if (player?.sequence) stopPlayer(ctx);
      else await play(ctx, sequenceKeys(ctx.trip(), ctx.info?.talk).filter((k) => have.has(k)), { sequence: true });
    }
  });

  $('[data-action="audio-delete-yes"]')?.addEventListener('click', async () => {
    const keys = pending === '*' ? [...have] : [pending];
    dlg.close();
    stopPlayer(ctx);
    try { for (const k of keys) { await deleteClip(k); forgetClipUrl(k); have.delete(k); } } catch { ctx.toast('audio.err.store'); }
    ctx.toast(keys.length > 1 ? 'audio.deletedAll' : 'audio.deleted');
    fillRec(ctx);
  });
  $('[data-action="audio-delete-all"]')?.addEventListener('click', () => {
    pending = '*';
    $('[data-slot="audio-delete-text"]').textContent = interpolate(ctx.t('audio.deleteAllText'), { n: have.size });
    dlg.showModal();
    dlg.querySelector('[data-close]').focus();
  });

  $('[data-action="audio-export"]')?.addEventListener('click', async () => {
    const list = await clipList().catch(() => []);
    const files = new Map();
    for (const c of list) {
      const r = await getClip(c.key).catch(() => null);
      if (r?.data) files.set(c.key, new Uint8Array(r.data));
    }
    if (!files.size) { ctx.toast('audio.err.emptyBackup'); return; }
    const now = new Date();
    const blob = new Blob(zipParts(audioEntries(buildAudioManifest(list, now), files), now), { type: 'application/zip' });
    const url = URL.createObjectURL(blob);
    const link = Object.assign(document.createElement('a'), { href: url, download: audioBackupName(now) });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    ctx.toast('audio.backupDone');
  });
  $('[data-action="audio-import"]')?.addEventListener('click', () => { input.value = ''; input.click(); });
  input?.addEventListener('change', async () => {
    const file = input.files?.[0];
    if (!file) return;
    let r;
    try { r = parseAudioBackup(new Uint8Array(await file.arrayBuffer())); } catch { r = { ok: false, error: 'read' }; }
    input.value = '';
    if (!r.ok) { ctx.toast(`audio.err.${r.error}`); return; }
    const { add } = mergeClips([...have], r.manifest.clips);
    let n = 0;
    try {
      for (const k of add) {
        const c = r.manifest.clips.find((x) => x.key === k);
        const d = r.files.get(k);
        await putClip({ ...c, data: d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength), bytes: d.byteLength });
        have.add(k);
        n += 1;
      }
    } catch { ctx.toast('audio.err.store'); }
    ctx.toast(n ? 'audio.restored' : 'audio.nothing', { n });
    fillRec(ctx);
  });

  // Leaving the screen stops a recording (it is saved) and any sound.
  addEventListener('hashchange', () => { if (rec) stopRec(ctx); else if (player) stopPlayer(ctx); });

  clipKeys().then((keys) => { for (const k of keys ?? []) have.add(k); }).catch(() => {}).finally(() => { ready = true; fillRec(ctx); });
}
