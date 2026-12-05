// 1.3.10 (QA gate 2026-12-05, owner: "fix"): the big image in the photo sheet and in the document sheet keeps its
// place while the file loads from IndexedDB, so the fields under it do not jump. Sample data and images only (rule 16).
// PHOTO  the photo sheet: image box height and the sheet's top and height are the same right after opening and after load
// DOC    the document sheet: the same for a document photo (icons/icon-512.png, attached through the app)
// CLOSE  closing a sheet clears the reserved size, so the next image never shows the previous one's shape first
// RUN    no page errors, no request outside the local server
// Waits for UI state, not fixed sleeps (rule 6). Run 3 times. QA_OUT (default docs/evidence/1.3.10/browser), PORT (8310), RUN.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { richState, putSamplePhoto, PHOTO_ID } = require('./lib/rich-trip.cjs');
const { ROOT, startServer } = require('./lib/cloud-owner.cjs');

const OUT = path.resolve(ROOT, process.env.QA_OUT ?? 'docs/evidence/1.3.10/browser');
fs.mkdirSync(OUT, { recursive: true });
const PORT = Number(process.env.PORT ?? 8310);
const RUN = process.env.RUN ?? '1';
const IMG = path.join(ROOT, 'icons/icon-512.png');
const results = {}; const errors = []; const outside = [];
const pass = (id, ok, detail = {}) => { results[id] = { result: ok ? 'PASS' : 'FAIL', ...detail }; };

// Records the image box and the next line right after showModal (before the file arrives).
const spy = () => {
  const orig = HTMLDialogElement.prototype.showModal;
  window.__atOpen = {};
  HTMLDialogElement.prototype.showModal = function showModal() {
    orig.call(this);
    const img = this.querySelector('img.photo-big');
    if (img) {
      const box = this.getBoundingClientRect();
      window.__atOpen[this.id] = { h: img.getBoundingClientRect().height, top: box.top, sheetH: box.height, loaded: img.complete && img.naturalWidth > 0 };
    }
  };
};
const after = (page, id) => page.evaluate((d) => {
  const img = document.querySelector(`#${d} img.photo-big`);
  const box = document.getElementById(d).getBoundingClientRect();
  return { h: img.getBoundingClientRect().height, top: box.top, sheetH: box.height };
}, id);
const loaded = (page, sel) => page.waitForFunction((s) => { const i = document.querySelector(s); return i && i.complete && i.naturalWidth > 0; }, sel, { timeout: 5000 }).then(() => true, () => false);
const cleared = (page, sel) => page.waitForFunction((s) => { const i = document.querySelector(s); return !i.hasAttribute('src') && !i.hasAttribute('width') && !i.hasAttribute('height'); }, sel, { timeout: 3000 }).then(() => true, () => false);
const same = (a, b) => !!a && !!b && !a.loaded && Math.abs(a.h - b.h) <= 1 && Math.abs(a.top - b.top) <= 1 && Math.abs(a.sheetH - b.sheetH) <= 1;

(async () => {
  const { server, base } = await startServer(PORT);
  const browser = await chromium.launch();
  try {
    const st = await richState();
    const trip = st.trips[st.activeTripId];
    trip.transfers = [{ id: 'f1', kind: 'flight', from: 'תל אביב', to: 'בנגקוק', date: trip.startDate, time: '23:30', company: '', booking: '', priceMinor: null, currency: 'ILS', link: '', status: 'planned', note: '', expenseId: null }];
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
    await ctx.addInitScript((x) => { if (!sessionStorage.getItem('qa-seeded')) { localStorage.setItem('tisa:v1', x); sessionStorage.setItem('qa-seeded', '1'); } }, JSON.stringify(st));
    await ctx.addInitScript(spy);
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('request', (r) => { const u = r.url(); if (!u.startsWith(base) && !u.startsWith('data:') && !u.startsWith('blob:')) outside.push(u); });
    await page.goto(`${base}index.html#/photos`);
    await page.waitForSelector('#panel-photos:not([hidden])');
    await putSamplePhoto(page);
    await page.reload();
    await page.waitForSelector(`#panel-photos [data-photo-id="${PHOTO_ID}"]`);

    // PHOTO
    await page.click(`#panel-photos [data-photo-id="${PHOTO_ID}"]`);
    await page.waitForSelector('#dlg-photo[open]');
    const okP = await loaded(page, '[data-slot="photo-big"]');
    const p0 = await page.evaluate(() => window.__atOpen['dlg-photo']);
    const p1 = await after(page, 'dlg-photo');
    pass('PHOTO', okP && same(p0, p1), { loaded: okP, atOpen: p0, afterLoad: p1 });
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('#dlg-photo').open);
    const c1 = await cleared(page, '[data-slot="photo-big"]');

    // DOC
    await page.goto(`${base}index.html#/transfers`);
    await page.waitForSelector('#panel-transfers:not([hidden])');
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-id="f1"] .doc-add')]);
    await chooser.setFiles(IMG);
    await page.waitForSelector('[data-id="f1"] .doc-open');
    await page.click('[data-id="f1"] .doc-open');
    await page.waitForSelector('#dlg-doc[open]');
    const okD = await loaded(page, '[data-slot="doc-big"]');
    const d0 = await page.evaluate(() => window.__atOpen['dlg-doc']);
    const d1 = await after(page, 'dlg-doc');
    pass('DOC', okD && same(d0, d1), { loaded: okD, atOpen: d0, afterLoad: d1 });
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('#dlg-doc').open);
    const c2 = await cleared(page, '[data-slot="doc-big"]');
    pass('CLOSE', c1 && c2, { photo: c1, doc: c2 });
    await ctx.close();
  } finally {
    pass('RUN', errors.length === 0 && outside.length === 0, { errors, outside });
    await browser.close();
    server.kill();
  }
  const fails = Object.values(results).filter((r) => r.result !== 'PASS').length;
  fs.writeFileSync(path.join(OUT, `results-run${RUN}.json`), JSON.stringify(results, null, 1));
  for (const [k, v] of Object.entries(results)) console.log(`${v.result.padEnd(5)} ${k}`, v.result === 'PASS' ? '' : JSON.stringify(v));
  console.log(`img-size-1310: ${Object.keys(results).length - fails} PASS, ${fails} FAIL`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
