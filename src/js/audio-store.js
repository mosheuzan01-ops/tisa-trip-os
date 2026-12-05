// 1.3.9 PR 5: the Travel Talk recordings, kept in IndexedDB on this phone ('tisa-audio'; never in the main data key,
// never on a server). One record per recording: { key, type, data: ArrayBuffer, bytes, durationMs, recordedAt }.
// ArrayBuffers rather than Blobs, as in photo-store.js (older iPhone Safari failed to store Blobs in IndexedDB).
const DB = 'tisa-audio';
const STORE = 'clips';
let opening = null;

export const audioSupported = () => typeof indexedDB !== 'undefined';

function db() {
  if (!opening) {
    opening = new Promise((resolve, reject) => {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE, { keyPath: 'key' }); };
      r.onsuccess = () => {
        const d = r.result;
        d.onversionchange = () => { d.close(); opening = null; };
        resolve(d);
      };
      r.onerror = () => { opening = null; reject(r.error); };
      r.onblocked = () => { opening = null; reject(new Error('blocked')); };
    });
  }
  return opening;
}

async function run(mode, fn) {
  const d = await db();
  return new Promise((resolve, reject) => {
    const tx = d.transaction(STORE, mode);
    const out = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(out?.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export const putClip = (rec) => run('readwrite', (s) => s.put(rec));
export const getClip = (key) => run('readonly', (s) => s.get(key));
export const deleteClip = (key) => run('readwrite', (s) => s.delete(key));
export const clipKeys = () => run('readonly', (s) => s.getAllKeys());

/** Every recording's details, without the sound data (for the backup manifest and the count). */
export async function clipList() {
  const all = await run('readonly', (s) => s.getAll());
  return (all ?? []).map(({ data, ...rest }) => rest);
}

// ---------- one object URL per recording, made on first play and dropped when the recording changes ----------
const urls = new Map();
export async function clipUrl(key) {
  if (urls.has(key)) return urls.get(key);
  const rec = await getClip(key);
  if (!rec?.data) return null;
  const url = URL.createObjectURL(new Blob([rec.data], { type: rec.type }));
  urls.set(key, url);
  return url;
}
export function forgetClipUrl(key) {
  const url = urls.get(key);
  if (url) URL.revokeObjectURL(url);
  urls.delete(key);
}
