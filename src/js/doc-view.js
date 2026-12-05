// 1.3.9 PR 3: a photo of a document (ticket, hotel booking) on a flight or a hotel check-in. The file goes to the
// existing IndexedDB store (photo-store.js), the data keeps only its id (core/trip-docs.js). Nothing is uploaded and
// nothing is read from the image. The entry documents (TDAC, visa) use the same functions from the Travel Talk screen.
import { interpolate } from './core/i18n.js';
import { boxSize, makePhoto } from './core/photos.js';
import { attachDoc, detachDoc, docOf } from './core/trip-docs.js';
import { compress, deletePhoto, forgetUrls, photoUrl, putPhoto, reserveBox, supported } from './photo-store.js';
import { makeId } from './core/ids.js';

const $ = (sel, root = document) => root.querySelector(sel);
const ICONS = './assets/icons.svg#';
const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

/** Delete document files from the device. A file that is already gone is fine. */
export async function deleteDocFiles(ids) {
  for (const id of ids ?? []) {
    try { await deletePhoto(id); } catch { /* an orphan file is harmless */ }
    forgetUrls(id);
  }
}

/**
 * The document line of a flight or hotel row: "attach a document photo", or a small thumbnail that opens it.
 * `name` is what the row is called (route or hotel), for the button's accessible name.
 */
export function docLine(ctx, target, name) {
  const { t } = ctx;
  const doc = docOf(ctx.trip(), target);
  const line = el('div', 'doc-line');
  const b = el('button', doc ? 'doc-open' : 'doc-add');
  b.type = 'button';
  b.dataset.action = doc ? 'doc-open' : 'doc-attach';
  if (target.entry) b.dataset.docEntry = target.entry; // 1.3.9 PR 4: TDAC or visa, on the Travel Talk screen
  else {
    b.dataset.docList = target.list;
    b.dataset.docId = target.id;
  }
  b.setAttribute('aria-label', interpolate(t(doc ? 'doc.openLabel' : 'doc.addLabel'), { name }));
  if (doc) {
    const img = el('img', 'doc-thumb');
    img.alt = '';
    img.dataset.thumbId = doc.id;
    img.width = 40;
    img.height = 40;
    b.append(img, el('span', 'doc-text', t('doc.attached')));
  } else {
    b.innerHTML = `<svg class="icon" aria-hidden="true"><use href="${ICONS}i-image"/></svg>`;
    b.append(el('span', 'doc-text', t('doc.add')));
  }
  line.append(b);
  return line;
}

/** Load the document thumbnails under `root`. A file that is not on this phone says so. */
export async function fillDocThumbs(ctx, root) {
  for (const img of root.querySelectorAll('img.doc-thumb[data-thumb-id]:not([src])')) {
    const url = await photoUrl(img.dataset.thumbId).catch(() => null);
    if (!img.isConnected) continue;
    if (url) { img.src = url; continue; }
    const btn = img.closest('button');
    img.remove();
    btn?.classList.add('is-missing');
    const text = btn?.querySelector('.doc-text');
    if (text) text.textContent = ctx.t('doc.missing');
  }
}

export function setupDocs(ctx, { wireDialog }) {
  const input = $('#doc-file');
  const dlg = $('#dlg-doc');
  const dlgDel = $('#dlg-doc-delete');
  if (!input || !dlg || !dlgDel) return;
  const { t } = ctx;
  const big = $('[data-slot="doc-big"]');
  let target = null;
  let opener = null;
  const button = () => {
    if (target?.entry) return document.querySelector(`[data-doc-entry="${CSS.escape(target.entry)}"]`);
    return target?.list ? document.querySelector(`[data-doc-list="${target.list}"][data-doc-id="${CSS.escape(String(target.id))}"]`) : null;
  };
  const restore = () => { (button() ?? (opener?.isConnected ? opener : null))?.focus(); };
  wireDialog(dlg, () => { if (!dlgDel.open && !input.dataset.picking) restore(); big.removeAttribute('src'); reserveBox(big, null); });
  wireDialog(dlgDel, () => restore());

  /** Pick a file for `to` (also used by the Travel Talk screen for TDAC and visa). */
  const pick = (to, from) => {
    if (!supported()) { ctx.toast('photo.err.unsupported'); return; }
    target = to;
    opener = from;
    input.value = '';
    input.click();
  };
  ctx.pickDoc = pick;

  input.addEventListener('change', async () => {
    const file = input.files?.[0];
    delete input.dataset.picking;
    if (!file || !target) return;
    // The item and the trip are fixed now: a second tap or a trip switch while the image is being made must not move
    // this document to another item (Graphify review, PR #71).
    const to = target;
    const tripId = ctx.trip()?.id;
    let out;
    try { out = await compress(file); } catch { ctx.toast('photo.err.read'); return; }
    const id = makeId();
    try {
      await putPhoto({ id, type: 'image/jpeg', full: await out.full.arrayBuffer(), thumb: await out.thumb.arrayBuffer() });
    } catch { ctx.toast('photo.err.store'); return; }
    const photo = makePhoto({ id, width: out.width, height: out.height, bytes: out.full.size, addedAt: new Date().toISOString() });
    let replaced = null;
    let ok = false;
    const result = ctx.change((s) => {
      const trip = s.trips[tripId];
      if (!trip) return;
      const r = attachDoc(trip, to, photo);
      if (!r.ok) return;
      ok = true;
      replaced = r.replaced;
      s.trips[tripId] = r.trip;
    }, { now: true });
    input.value = '';
    if (!ok || !result?.ok) { await deleteDocFiles([id]); ctx.toast('form.saveFailed'); return; }
    if (replaced) await deleteDocFiles([replaced]);
    ctx.toast(replaced ? 'doc.replaced' : 'doc.saved');
    restore();
  });

  async function open(to, from) {
    const doc = docOf(ctx.trip(), to);
    if (!doc) return;
    target = to;
    opener = from;
    big.alt = t('doc.bigAlt');
    big.removeAttribute('src');
    reserveBox(big, boxSize(doc));
    $('[data-slot="doc-missing"]').hidden = true;
    dlg.showModal();
    const url = await photoUrl(doc.id, 'full').catch(() => null);
    if (!dlg.open) return;
    big.hidden = !url;
    if (!url) reserveBox(big, null);
    $('[data-slot="doc-missing"]').hidden = Boolean(url);
    if (url) big.src = url;
  }
  ctx.openDoc = open;

  $('[data-action="doc-replace"]').addEventListener('click', () => {
    input.dataset.picking = '1';
    dlg.close();
    pick(target, opener);
  });
  $('[data-action="doc-remove"]').addEventListener('click', () => { dlg.close(); dlgDel.showModal(); dlgDel.querySelector('[data-close]').focus(); });
  $('[data-action="doc-remove-yes"]').addEventListener('click', async () => {
    let removed = null;
    const result = ctx.change((s) => {
      const r = detachDoc(s.trips[s.activeTripId], target);
      removed = r.removed;
      s.trips[s.activeTripId] = r.trip;
    }, { now: true });
    dlgDel.close();
    if (!result?.ok) { ctx.toast('form.saveFailed'); return; }
    await deleteDocFiles([removed]);
    ctx.toast('doc.removed');
  });

  document.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-action^="doc-"]:is([data-doc-list], [data-doc-entry])');
    if (!b) return;
    const to = b.dataset.docEntry ? { entry: b.dataset.docEntry } : { list: b.dataset.docList, id: b.dataset.docId };
    if (b.dataset.action === 'doc-attach') pick(to, b);
    if (b.dataset.action === 'doc-open') open(to, b);
  });
}
