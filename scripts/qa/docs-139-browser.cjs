// 1.3.9 PR 3 browser checks: a document photo on a flight and on a hotel check-in (owner, 2026-12-05), and the entry
// status arriving by migration (schema 9 -> 10). Sample data and a sample image (icons/icon-512.png) only (rule 16).
// LINE     a flight and a hotel show "צירוף צילום מסמך"; a bus and a flight check-in do not
// ADD      picking an image stores it in IndexedDB, saves docPhotoId and a kind "doc" record, and shows a thumbnail
// VIEW     the thumbnail opens the document sheet with the full image; closing it returns the keyboard to the thumbnail
// GALLERY  the photos screen, its count and the place photo picker do not show the document
// REPLACE  replacing gives a new id; the old file leaves IndexedDB and the old record leaves the data
// HOTEL    a hotel check-in takes a document the same way; editing the check-in keeps it
// BACKUP   the photo backup ZIP lists the documents (kind "doc") with their files
// RESTORE  on a clean phone: the JSON backup, then the photo ZIP, bring the documents back on their flight and hotel
// REMOVE   removing (after a yes) deletes the file and the link; the line offers "attach" again
// DELETE   deleting a flight that has a document deletes its file and record too
// OLD      1.3.8 data (schema 9, no trip.entry) opens; it is saved as schema 10 with entry "pending", everything else
//          as it was, and the pre-migration copy (tisa:premigration:v9) is kept
// SHOTS    the transfers screen with a document, 390 and 1440, light and dark (in QA_OUT)
// RUN      no page errors, no request outside the local server
// QA_OUT (default docs/evidence/1.3.9-pr3/browser), PORT (default 8392), RUN.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { sampleState } = require('./lib/sample-trip.cjs');
const { ROOT, startServer } = require('./lib/cloud-owner.cjs');

const OUT = path.resolve(ROOT, process.env.QA_OUT ?? 'docs/evidence/1.3.9-pr3/browser');
fs.mkdirSync(OUT, { recursive: true });
const PORT = Number(process.env.PORT ?? 8392);
const RUN = process.env.RUN ?? '1';
const IMG = path.join(ROOT, 'icons/icon-512.png');
const results = {}; const errors = []; const outside = [];
const pass = (id, ok, detail = {}) => { results[id] = { result: ok ? 'PASS' : 'FAIL', ...detail }; };

async function seedState() {
  const s = await sampleState();
  const trip = s.trips[s.activeTripId];
  trip.transfers = [
    { id: 'f1', kind: 'flight', from: 'תל אביב', to: 'בנגקוק', date: '2030-12-20', time: '23:30', company: '', booking: '', priceMinor: null, currency: 'ILS', link: '', status: 'planned', note: '', expenseId: null, flightNo: 'XX 101', seat: '', seatPriceMinor: null, ticket: 'oneway' },
    { id: 'b1', kind: 'bus', from: 'בנגקוק', to: 'דוגמה', date: '2030-12-24', time: '', company: '', booking: '', priceMinor: null, currency: 'ILS', link: '', status: 'planned', note: '', expenseId: null, flightNo: '', seat: '', seatPriceMinor: null, ticket: 'oneway' },
  ];
  trip.checkins = [
    { id: 'h1', kind: 'hotel', title: 'מלון דוגמה', transferId: null, stopId: null, date: '2030-12-21', time: '14:00', zone: 'Asia/Bangkok', booking: '', link: '', note: '', done: false },
    { id: 'c1', kind: 'flight', title: "צ'ק-אין לטיסה", transferId: 'f1', stopId: null, date: '2030-12-19', time: '', zone: 'Asia/Jerusalem', booking: '', link: '', note: '', done: false },
  ];
  return s;
}

async function open(browser, base, { seed, route = 'transfers', w = 390, h = 844, scheme = 'light', ctx: given } = {}) {
  const ctx = given ?? await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, serviceWorkers: 'block', reducedMotion: 'reduce', deviceScaleFactor: 1, acceptDownloads: true });
  if (seed) {
    await ctx.addInitScript((x) => { if (!sessionStorage.getItem('qa-seeded') && !localStorage.getItem('tisa:v1')) localStorage.setItem('tisa:v1', x); sessionStorage.setItem('qa-seeded', '1'); },
      JSON.stringify({ ...seed, settings: { ...seed.settings, theme: scheme } }));
  }
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('request', (r) => { const u = r.url(); if (!u.startsWith(base) && !u.startsWith('data:') && !u.startsWith('blob:')) outside.push(u); });
  await page.goto(`${base}index.html#/${route}`);
  await page.waitForSelector(`#panel-${route}:not([hidden])`);
  await page.evaluate(() => document.fonts.ready);
  return { ctx, page };
}

const data = (page) => page.evaluate(() => { const s = JSON.parse(localStorage.getItem('tisa:v1')); return s.trips[s.activeTripId]; });
const idbHas = (page, id) => page.evaluate((x) => new Promise((resolve) => {
  const r = indexedDB.open('tisa-photos');
  r.onsuccess = () => { const q = r.result.transaction('photos').objectStore('photos').count(x); q.onsuccess = () => { r.result.close(); resolve(q.result > 0); }; };
  r.onerror = () => resolve(null);
}), id);
async function attach(page, selector) {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click(selector)]);
  await chooser.setFiles(IMG);
}
const thumbLoaded = (page, sel) => page.waitForFunction((s) => { const i = document.querySelector(s); return i && i.complete && i.naturalWidth > 0; }, sel, { timeout: 5000 }).then(() => true).catch(() => false);

(async () => {
  const { server, base } = await startServer(PORT);
  const browser = await chromium.launch();
  const seed = await seedState();
  const zipMod = await import(pathToFileURL(path.join(ROOT, 'src/js/core/zip.js')).href);
  try {
    const { ctx, page } = await open(browser, base, { seed });
    // LINE
    const line = await page.evaluate(() => ({
      flight: !!document.querySelector('[data-slot="transfer-list"] [data-id="f1"] .doc-add'),
      bus: !!document.querySelector('[data-slot="transfer-list"] [data-id="b1"] .doc-line'),
      hotel: !!document.querySelector('[data-slot="checkin-list"] [data-id="h1"] .doc-add'),
      flightCheckin: !!document.querySelector('[data-slot="checkin-list"] [data-id="c1"] .doc-line'),
      label: document.querySelector('[data-id="f1"] .doc-add')?.getAttribute('aria-label'),
    }));
    pass('LINE', line.flight && !line.bus && line.hotel && !line.flightCheckin && /צירוף צילום מסמך/.test(line.label ?? '') && /בנגקוק/.test(line.label ?? ''), line);

    // ADD
    await attach(page, '[data-id="f1"] .doc-add');
    await page.waitForSelector('[data-id="f1"] .doc-open');
    const t1 = await data(page);
    const d1 = t1.transfers.find((x) => x.id === 'f1').docPhotoId;
    const rec1 = t1.photos.find((p) => p.id === d1);
    const addToast = await page.textContent('[data-slot="toast"]');
    const thumb1 = await thumbLoaded(page, '[data-id="f1"] .doc-thumb');
    pass('ADD', !!d1 && rec1?.kind === 'doc' && (await idbHas(page, d1)) === true && thumb1 && /נשמר/.test(addToast), { d1, kind: rec1?.kind, thumb1, addToast });

    // VIEW
    await page.click('[data-id="f1"] .doc-open');
    await page.waitForSelector('#dlg-doc[open]');
    const big = await thumbLoaded(page, '[data-slot="doc-big"]');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('#dlg-doc').open);
    const back = await page.evaluate(() => document.activeElement?.matches('[data-id="f1"] .doc-open'));
    pass('VIEW', big && back, { big, back });

    // HOTEL (+ edit keeps it)
    await attach(page, '[data-id="h1"] .doc-add');
    await page.waitForSelector('[data-id="h1"] .doc-open');
    const h1doc = (await data(page)).checkins.find((x) => x.id === 'h1').docPhotoId;
    await page.click('[data-action="checkin-edit"][data-id="h1"]');
    await page.waitForSelector('#dlg-checkin[open]');
    await page.fill('[data-form="checkin"] [name="title"]', 'מלון דוגמה 2');
    await page.click('[data-form="checkin"] [type="submit"]');
    await page.waitForFunction(() => !document.querySelector('#dlg-checkin').open);
    const h1after = (await data(page)).checkins.find((x) => x.id === 'h1');
    pass('HOTEL', !!h1doc && h1after.docPhotoId === h1doc && h1after.title === 'מלון דוגמה 2' && (await idbHas(page, h1doc)) === true, { h1doc, kept: h1after.docPhotoId });

    // GALLERY
    await page.goto(`${base}index.html#/photos`);
    await page.waitForSelector('#panel-photos:not([hidden])');
    const gal = await page.evaluate(() => ({ thumbs: document.querySelectorAll('#panel-photos [data-photo-id]').length, empty: !document.querySelector('[data-slot="photo-empty"]').hidden }));
    await page.goto(`${base}index.html#/places`);
    await page.waitForSelector('#panel-places:not([hidden])');
    const placesSrc = fs.readFileSync(path.join(ROOT, 'src/js/places-view.js'), 'utf8');
    pass('GALLERY', gal.thumbs === 0 && gal.empty && !/cleanPhotos\(trip\.photos\)/.test(placesSrc), gal);

    // REPLACE
    await page.goto(`${base}index.html#/transfers`);
    await page.waitForSelector('#panel-transfers:not([hidden])');
    await page.click('[data-id="f1"] .doc-open');
    await page.waitForSelector('#dlg-doc[open]');
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click('[data-action="doc-replace"]')]);
    await chooser.setFiles(IMG);
    await page.waitForFunction((old) => { const s = JSON.parse(localStorage.getItem('tisa:v1')); const f = s.trips[s.activeTripId].transfers.find((x) => x.id === 'f1'); return f.docPhotoId && f.docPhotoId !== old; }, d1);
    const t2 = await data(page);
    const d2 = t2.transfers.find((x) => x.id === 'f1').docPhotoId;
    await page.waitForTimeout(200);
    pass('REPLACE', d2 !== d1 && !t2.photos.some((p) => p.id === d1) && (await idbHas(page, d1)) === false && (await idbHas(page, d2)) === true, { d1, d2 });

    // BACKUP: JSON (settings) and the photo ZIP
    await page.goto(`${base}index.html#/settings`);
    await page.waitForSelector('#panel-settings:not([hidden])');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-action="photos-export"]')]);
    const zipPath = path.join(OUT, `photos-run${RUN}.zip`);
    await dl.saveAs(zipPath);
    const entries = zipMod.unzipStore(new Uint8Array(fs.readFileSync(zipPath))) ?? [];
    const manifest = JSON.parse(new TextDecoder().decode(entries.find((e) => e.name === 'photos.json').data));
    const docsInZip = manifest.photos.filter((p) => p.kind === 'doc').map((p) => p.id);
    const filesOk = docsInZip.every((id) => entries.some((e) => e.name === `photos/${id}.jpg`));
    pass('BACKUP', docsInZip.includes(d2) && docsInZip.includes(h1doc) && filesOk, { docsInZip, filesOk });
    const jsonState = await page.evaluate(() => localStorage.getItem('tisa:v1'));
    fs.unlinkSync(zipPath);

    // RESTORE on a clean phone (new context): the JSON data first, then the photo ZIP
    {
      const fresh = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
      await fresh.addInitScript((x) => { if (!localStorage.getItem('tisa:v1')) localStorage.setItem('tisa:v1', x); }, jsonState);
      const p2 = await fresh.newPage();
      p2.on('pageerror', (e) => errors.push(String(e)));
      await p2.goto(`${base}index.html#/transfers`);
      await p2.waitForSelector('#panel-transfers:not([hidden])');
      const missingBefore = await p2.waitForSelector('[data-id="f1"] .doc-open.is-missing', { timeout: 5000 }).then(() => true).catch(() => false);
      await p2.goto(`${base}index.html#/settings`);
      await p2.waitForSelector('#panel-settings:not([hidden])');
      const zip2 = path.join(OUT, `restore-run${RUN}.zip`);
      // rebuild the same ZIP from the first phone (the download above), so the restore is the real file format
      const [dl2] = await Promise.all([page.waitForEvent('download'), page.click('[data-action="photos-export"]')]);
      await dl2.saveAs(zip2);
      await p2.setInputFiles('#photos-import-file', zip2);
      await p2.waitForFunction(() => /שוחזר|הוחזר|נוספ/.test(document.querySelector('[data-slot="toast"]')?.textContent ?? ''), null, { timeout: 5000 }).catch(() => {});
      await p2.goto(`${base}index.html#/transfers`);
      await p2.waitForSelector('#panel-transfers:not([hidden])');
      const f = await thumbLoaded(p2, '[data-id="f1"] .doc-thumb');
      const h = await thumbLoaded(p2, '[data-id="h1"] .doc-thumb');
      fs.unlinkSync(zip2);
      pass('RESTORE', missingBefore && f && h, { missingBefore, flight: f, hotel: h });
      await fresh.close();
    }

    // SHOTS with documents attached
    await page.goto(`${base}index.html#/transfers`);
    await page.waitForSelector('#panel-transfers:not([hidden])');
    await thumbLoaded(page, '[data-id="f1"] .doc-thumb');
    await page.locator('li[data-id="f1"]').scrollIntoViewIfNeeded();
    await page.screenshot({ path: path.join(OUT, `transfers-light-390-run${RUN}.png`), fullPage: true });

    // REMOVE
    await page.click('[data-id="h1"] .doc-open');
    await page.waitForSelector('#dlg-doc[open]');
    await page.click('[data-action="doc-remove"]');
    await page.waitForSelector('#dlg-doc-delete[open]');
    await page.click('[data-action="doc-remove-yes"]');
    await page.waitForSelector('[data-id="h1"] .doc-add');
    const t3 = await data(page);
    pass('REMOVE', !('docPhotoId' in t3.checkins.find((x) => x.id === 'h1')) && !t3.photos.some((p) => p.id === h1doc) && (await idbHas(page, h1doc)) === false, { h1doc });

    // DELETE the flight that has a document
    await page.click('[data-action="transfer-delete"][data-id="f1"]');
    await page.waitForSelector('#dlg-transfer-delete[open]');
    await page.click('[data-action="transfer-delete-confirm"]');
    await page.waitForFunction(() => !document.querySelector('[data-slot="transfer-list"] [data-id="f1"]'));
    await page.waitForTimeout(200);
    const t4 = await data(page);
    pass('DELETE', !t4.photos.some((p) => p.id === d2) && (await idbHas(page, d2)) === false, { d2, photos: t4.photos.length });
    await ctx.close();

    // SHOTS: the other three
    for (const [scheme, w, h] of [['dark', 390, 844], ['light', 1440, 900], ['dark', 1440, 900]]) {
      const o = await open(browser, base, { seed, scheme, w, h });
      await attach(o.page, '[data-id="f1"] .doc-add');
      await o.page.waitForSelector('[data-id="f1"] .doc-open');
      await thumbLoaded(o.page, '[data-id="f1"] .doc-thumb');
      await o.page.screenshot({ path: path.join(OUT, `transfers-${scheme}-${w}-run${RUN}.png`), fullPage: true });
      await o.ctx.close();
    }
    pass('SHOTS', true);

    // OLD: 1.3.8 data, schema 9 without trip.entry
    {
      const old = structuredClone(seed);
      old.schemaVersion = 9;
      old.appVersion = '1.3.8';
      for (const t of Object.values(old.trips)) delete t.entry;
      const o = await open(browser, base, { seed: old });
      const st = await o.page.evaluate(() => ({ now: JSON.parse(localStorage.getItem('tisa:v1')), copy: localStorage.getItem('tisa:premigration:v9') }));
      const strip = (trips) => Object.fromEntries(Object.entries(trips).map(([id, t]) => { const { entry, ...rest } = t; return [id, rest]; }));
      const same = JSON.stringify(strip(st.now.trips)) === JSON.stringify(old.trips);
      const pending = Object.values(st.now.trips).every((t) => t.entry?.status === 'pending' && Array.isArray(t.entry.docs));
      pass('OLD', st.now.schemaVersion === 10 && same && pending && !!st.copy, { schemaVersion: st.now.schemaVersion, same, pending, copy: !!st.copy });
      await o.ctx.close();
    }

    pass('RUN', errors.length === 0 && outside.length === 0, { errors, outside });
  } finally {
    await browser.close();
    server.kill();
  }
  fs.writeFileSync(path.join(OUT, `results-run${RUN}.json`), JSON.stringify(results, null, 2));
  const failed = Object.entries(results).filter(([, r]) => r.result !== 'PASS');
  for (const [id, r] of Object.entries(results)) console.log(`${id}: ${r.result}`);
  if (failed.length) { console.log(JSON.stringify(Object.fromEntries(failed), null, 2)); process.exit(1); }
})();
