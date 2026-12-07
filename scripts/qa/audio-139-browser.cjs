// 1.3.9 PR 5 browser checks: recording the Travel Talk sentences and Thai phrases in the user's own voice.
// Chromium gets a fake microphone (--use-fake-device-for-media-stream); sample data only, no real voice.
// LAZY      opening #/talk never asks for the microphone; only the "record" tap does
// RECORD    record -> stop saves a clip in IndexedDB 'tisa-audio' under talk:declaration; play / again / delete appear
// PLAY      play uses an audio element (not speech) and the button turns into "stop"
// SEQUENCE  "play in order" shows once a border sentence is recorded and plays the recorded ones in order
// PHRASE    a Thai phrase (phrase:khop-khun) records on the second tab
// RELOAD    after a reload the recordings are still there; nothing is written to localStorage
// DELETE    delete asks first (dialog), then removes only that clip
// BACKUP    "recordings backup" downloads tisa-audio-<date>.zip with audio.json and one file per clip
// RESTORE   a clean phone restores from that ZIP; restoring again adds nothing; a non-ZIP is refused
// DENIED    a refused microphone shows the Hebrew permission message and records nothing
// OFFLINE   with the service worker and the network off, the screen opens and a recording plays
// SHOTS     390x844 and 1440, light and dark, viewport only (in QA_OUT)
// RUN       no page errors, no request outside the local server, no speech synthesis
// QA_OUT (default docs/evidence/1.3.9-pr5/browser), PORT (default 8397), RUN.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { sampleState } = require('./lib/sample-trip.cjs');
const { ROOT, startServer } = require('./lib/cloud-owner.cjs');

const OUT = path.resolve(ROOT, process.env.QA_OUT ?? 'docs/evidence/1.3.9-pr5/browser');
fs.mkdirSync(OUT, { recursive: true });
const PORT = Number(process.env.PORT ?? 8397);
const RUN = process.env.RUN ?? '1';
const results = {}; const errors = []; const outside = [];
const pass = (id, ok, detail = {}) => { results[id] = { result: ok ? 'PASS' : 'FAIL', ...detail }; };
const he = JSON.parse(fs.readFileSync(path.join(ROOT, 'locales/he.json'), 'utf8'));

const flight = (id, from, to, date) => ({ id, kind: 'flight', from, to, date, time: '', company: '', booking: '', priceMinor: null, currency: 'ILS', link: '', status: 'paid', note: '', expenseId: null, flightNo: id === 'f1' ? 'XX 101' : 'XX 102', seat: '', seatPriceMinor: null, ticket: 'oneway' });
async function seedState() {
  const s = await sampleState();
  const trip = s.trips[s.activeTripId];
  trip.transfers = [flight('f1', 'TLV', 'BKK', '2030-12-20'), flight('f2', 'BKK', 'TLV', '2031-01-20')];
  trip.checkins = [];
  trip.entry = { status: 'exempt', visaValidUntil: null, admittedUntil: null, tdacConfirmed: false, docs: [] };
  return s;
}

async function open(browser, base, { seed, w = 390, h = 844, scheme = 'light', sw = 'block', mic = true, deny = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, serviceWorkers: sw, reducedMotion: 'reduce', deviceScaleFactor: 1, acceptDownloads: true });
  if (mic) await ctx.grantPermissions(['microphone'], { origin: base.replace(/\/$/, '') });
  await ctx.addInitScript((deny) => {
    window.__spoke = 0; window.__mic = 0; window.__plays = [];
    if ('speechSynthesis' in window) { const s = window.speechSynthesis.speak.bind(window.speechSynthesis); window.speechSynthesis.speak = (u) => { window.__spoke += 1; return s(u); }; }
    const gum = navigator.mediaDevices?.getUserMedia?.bind(navigator.mediaDevices);
    if (gum) navigator.mediaDevices.getUserMedia = (c) => { window.__mic += 1; if (deny) return Promise.reject(new DOMException('no', 'NotAllowedError')); return gum(c); };
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () { window.__plays.push(this.src.slice(0, 5)); return play.call(this); };
  }, deny);
  if (seed) {
    await ctx.addInitScript((x) => { if (!sessionStorage.getItem('qa-seeded') && !localStorage.getItem('tisa:v1')) localStorage.setItem('tisa:v1', x); sessionStorage.setItem('qa-seeded', '1'); },
      JSON.stringify({ ...seed, settings: { ...seed.settings, theme: scheme } }));
  }
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('request', (r) => { const u = r.url(); if (!u.startsWith(base) && !u.startsWith('data:') && !u.startsWith('blob:')) outside.push(u); });
  await page.goto(`${base}index.html#/talk`);
  await page.waitForSelector('#panel-talk:not([hidden])');
  await page.evaluate(() => document.fonts.ready);
  await page.waitForSelector('[data-rec-key="talk:declaration"] button');
  return { ctx, page };
}
const keys = (page) => page.evaluate(() => new Promise((res) => {
  const r = indexedDB.open('tisa-audio');
  r.onsuccess = () => { const db = r.result; if (!db.objectStoreNames.contains('clips')) { db.close(); res([]); return; } const q = db.transaction('clips').objectStore('clips').getAllKeys(); q.onsuccess = () => { db.close(); res(q.result.sort()); }; };
  r.onerror = () => res(null);
}));
const slotActions = (page, key) => page.$$eval(`[data-rec-key="${key}"]:not(button) button`, (bs) => bs.map((b) => b.dataset.action));
const toast = (page) => page.$eval('[data-slot="toast"]', (n) => n.textContent.trim());
async function record(page, key, ms = 1200) {
  await page.click(`[data-rec-key="${key}"]:not(button) [data-action="rec-start"]`);
  await page.waitForSelector(`[data-rec-key="${key}"]:not(button) [data-action="rec-stop"]`);
  await page.waitForTimeout(ms);
  await page.click(`[data-rec-key="${key}"]:not(button) [data-action="rec-stop"]`);
  await page.waitForSelector(`[data-rec-key="${key}"]:not(button) [data-action="rec-play"]`);
}
async function openFold(page) {
  await page.evaluate(() => { const d = document.querySelector('.talk-audio'); d.open = true; });
}

(async () => {
  const { server, base } = await startServer(PORT);
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  const zipPath = path.join(OUT, `audio-backup-run${RUN}.zip`);
  try {
    const o = await open(browser, base, { seed: await seedState() });
    const { page } = o;

    // LAZY
    {
      const st = await page.evaluate(() => ({ mic: window.__mic, slots: document.querySelectorAll('#panel-talk [data-rec-key]:not(button)').length }));
      pass('LAZY', st.mic === 0 && st.slots >= 6 && (await keys(page)).length === 0, st);
    }

    // RECORD
    {
      await record(page, 'talk:declaration');
      const st = { mic: await page.evaluate(() => window.__mic), keys: await keys(page), actions: await slotActions(page, 'talk:declaration'), toast: await toast(page) };
      pass('RECORD', st.mic === 1 && st.keys.join() === 'talk:declaration' && st.actions.join() === 'rec-play,rec-start,rec-delete' && st.toast === he['audio.saved'], st);
    }

    // PLAY
    {
      // 1.4.4: the clip is short and may end before a single read sees "pause" (failed under load). Watch the label
      // from before the tap and keep the first change, instead of reading it once after the play call.
      await page.evaluate(() => { // the row is redrawn (new buttons), so watch the page and read the current button
        const sel = '[data-rec-key="talk:declaration"]:not(button) [data-action="rec-play"]';
        window.__firstLabel = null;
        const start = document.querySelector(sel).getAttribute('aria-label');
        new MutationObserver((_, o) => { const l = document.querySelector(sel)?.getAttribute('aria-label'); if (l && l !== start) { window.__firstLabel = l; o.disconnect(); } })
          .observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['aria-label'] });
      });
      await page.click('[data-rec-key="talk:declaration"]:not(button) [data-action="rec-play"]');
      await page.waitForFunction(() => window.__plays.length >= 1 && window.__firstLabel !== null, null, { timeout: 10000 });
      const label = await page.evaluate(() => window.__firstLabel);
      const st = { plays: await page.evaluate(() => window.__plays), label, spoke: await page.evaluate(() => window.__spoke) };
      pass('PLAY', st.plays[0] === 'blob:' && label.startsWith(he['audio.pauseLabel'].split('{')[0]) && st.spoke === 0, st);
      await page.waitForFunction(() => document.querySelector('[data-rec-key="talk:declaration"]:not(button) [data-action="rec-play"] use').getAttribute('href').endsWith('i-play'), null, { timeout: 10000 });
    }

    // SEQUENCE
    {
      const before = await page.$eval('[data-action="rec-sequence"]', (b) => !b.hidden);
      await record(page, 'talk:screen');
      const n0 = await page.evaluate(() => window.__plays.length);
      await page.click('[data-action="rec-sequence"]');
      await page.waitForFunction((n) => window.__plays.length >= n + 2, n0, { timeout: 15000 });
      const st = { before, plays: await page.evaluate((n) => window.__plays.length - n, n0), text: await page.$eval('[data-action="rec-sequence"]', (b) => b.textContent.trim()) };
      pass('SEQUENCE', before === true && st.plays >= 2, st);
      await page.waitForFunction(() => document.querySelector('[data-action="rec-sequence"] use').getAttribute('href').endsWith('i-play'), null, { timeout: 15000 });
    }

    // PHRASE
    {
      await page.click('#talk-tab-thai');
      await page.evaluate(() => { for (const d of document.querySelectorAll('#talk-thai details')) d.open = true; });
      await record(page, 'phrase:khop-khun');
      const k = await keys(page);
      pass('PHRASE', k.includes('phrase:khop-khun') && k.length === 3, { keys: k });
      await page.click('#talk-tab-border');
    }

    // RELOAD
    {
      await page.reload();
      await page.waitForSelector('[data-rec-key="talk:declaration"] [data-action="rec-play"]');
      const ls = await page.evaluate(() => Object.keys(localStorage).join() + JSON.stringify(localStorage).length);
      const st = { actions: await slotActions(page, 'talk:screen'), noAudioInLs: !(await page.evaluate(() => JSON.stringify(localStorage).includes('talk:declaration'))), ls };
      pass('RELOAD', st.actions.includes('rec-play') && st.noAudioInLs, st);
    }

    // BACKUP
    {
      await openFold(page);
      const count = await page.$eval('[data-slot="audio-count"]', (n) => n.textContent.trim());
      const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-action="audio-export"]')]);
      await dl.saveAs(zipPath);
      const buf = fs.readFileSync(zipPath);
      const names = []; for (let i = 0; i + 30 < buf.length; i++) if (buf.readUInt32LE(i) === 0x04034b50) { const n = buf.readUInt16LE(i + 26); names.push(buf.slice(i + 30, i + 30 + n).toString()); }
      const st = { name: dl.suggestedFilename(), names, count };
      pass('BACKUP', /^tisa-audio-\d{4}-\d{2}-\d{2}\.zip$/.test(st.name) && names.includes('audio.json') && names.filter((n) => n.startsWith('audio/')).length === 3 && count === he['audio.count'].replace('{n}', '3'), st);
    }

    // DELETE
    {
      await page.click('[data-rec-key="talk:screen"]:not(button) [data-action="rec-delete"]');
      await page.waitForSelector('#dlg-audio-delete[open]');
      const k0 = await keys(page);
      await page.click('[data-action="audio-delete-yes"]');
      await page.waitForSelector('[data-rec-key="talk:screen"]:not(button) [data-action="rec-start"]');
      const k1 = await keys(page);
      pass('DELETE', k0.length === 3 && k1.join() === 'phrase:khop-khun,talk:declaration' && (await toast(page)) === he['audio.deleted'], { k0, k1 });
    }
    await o.ctx.close();

    // RESTORE (clean phone)
    {
      const c = await open(browser, base, { seed: await seedState() });
      await openFold(c.page);
      const k0 = await keys(c.page);
      const up = async (file) => { const [ch] = await Promise.all([c.page.waitForEvent('filechooser'), c.page.click('[data-action="audio-import"]')]); await ch.setFiles(file); await c.page.waitForTimeout(600); return toast(c.page); };
      const t1 = await up(zipPath);
      const k1 = await keys(c.page);
      const t2 = await up(zipPath);
      const bad = path.join(OUT, `not-a-zip-run${RUN}.zip`); fs.writeFileSync(bad, 'sample text, not a zip');
      const t3 = await up(bad);
      const st = { k0, k1, t1, t2, t3, actions: await slotActions(c.page, 'talk:screen') };
      pass('RESTORE', k0.length === 0 && k1.length === 3 && t1 === he['audio.restored'].replace('{n}', '3') && t2 === he['audio.nothing'] && t3 === he['audio.err.notZip'] && st.actions[0] === 'rec-play', st);
      await c.ctx.close();
    }

    // DENIED
    {
      const d = await open(browser, base, { seed: await seedState(), deny: true });
      await d.page.click('[data-rec-key="talk:declaration"]:not(button) [data-action="rec-start"]');
      await d.page.waitForTimeout(400);
      const st = { toast: await toast(d.page), keys: await keys(d.page), actions: await slotActions(d.page, 'talk:declaration') };
      pass('DENIED', st.toast === he['audio.err.denied'] && st.keys.length === 0 && st.actions.join() === 'rec-start', st);
      await d.ctx.close();
    }

    // OFFLINE
    {
      const f = await open(browser, base, { seed: await seedState(), sw: 'allow' });
      await f.page.evaluate(() => navigator.serviceWorker.ready);
      await f.page.reload();
      await f.page.waitForFunction(() => !!navigator.serviceWorker.controller);
      await record(f.page, 'talk:declaration');
      await f.ctx.setOffline(true);
      await f.page.reload();
      await f.page.waitForSelector('[data-rec-key="talk:declaration"] [data-action="rec-play"]');
      await f.page.click('[data-rec-key="talk:declaration"]:not(button) [data-action="rec-play"]');
      await f.page.waitForFunction(() => window.__plays.length >= 1);
      pass('OFFLINE', true, { plays: await f.page.evaluate(() => window.__plays) });
      await f.ctx.setOffline(false);
      await f.ctx.close();
    }

    // SHOTS (viewport only, with two recordings)
    for (const scheme of ['light', 'dark']) {
      for (const [w, h] of [[390, 844], [1440, 900]]) {
        const s = await open(browser, base, { seed: await seedState(), scheme, w, h });
        await record(s.page, 'talk:declaration', 500);
        await record(s.page, 'talk:screen', 500);
        await s.page.evaluate(() => document.querySelector('.talk-say').scrollIntoView({ block: 'start' }));
        await s.page.evaluate(() => scrollBy(0, -70));
        await s.page.waitForTimeout(3000);
        await s.page.screenshot({ path: path.join(OUT, `talk-rec-${scheme}-${w}-run${RUN}.png`) });
        await s.ctx.close();
      }
    }

    pass('RUN', errors.length === 0 && outside.length === 0, { errors, outside });
  } catch (e) {
    pass('CRASH', false, { error: String(e?.stack ?? e) });
  } finally {
    await browser.close();
    server.kill();
  }
  fs.writeFileSync(path.join(OUT, `results-run${RUN}.json`), JSON.stringify(results, null, 2));
  let fail = 0;
  for (const [id, r] of Object.entries(results)) { console.log(`${r.result} ${id}`); if (r.result !== 'PASS') { fail += 1; console.log('  ', JSON.stringify(r).slice(0, 600)); } }
  console.log(fail ? `FAIL ${fail}` : 'ALL PASS');
  process.exit(fail ? 1 : 0);
})();
