// 1.3.9 PR 4 browser checks: the Travel Talk screen (#/talk), owner 2026-12-05. Sample data and a sample image only.
// OPEN     the tile opens #/talk on "ביקורת גבולות"; the bottom tab bar keeps the tile's tab lit (home)
// NOEXIT   no confirmed exit flight: no English declaration, a Hebrew task with a button to the flights screen
// DECLARE  two confirmed flights: the exact declaration with "20 January 2031", English, left to right
// WARN     status "pending": the pending warning; "exempt" with 31 nights: the 30-day warning with source and date
// STATUS   choosing a status, typing dates and ticking TDAC save to trip.entry and survive a reload
// TDAC     "arrival card" shows only after TDAC is ticked AND its photo is attached; its button opens the photo
// TICKET   a document on the exit flight adds "return ticket" first; its button opens that document
// WORK     the work sentence shows only after "המשפט נכון עבורי"; the extension sentence sits in its own fold
// THAI     the second tab: 6 topics (1.4.9: + taxi, hotel), all 25 phrases, Thai script and Hebrew sound; a topic opens by keyboard
// INFO     1.4.9: "מידע וחירום" lists no phrase but "הצילו!" (next to the numbers), and its link opens the Thai tab
// TABS     arrow keys move between the two tabs; the bottom tab bar is not affected
// OFFLINE  with the service worker, the screen opens with the network off
// SHOTS    390 and 1440, light and dark (in QA_OUT)
// RUN      no page errors, no request outside the local server, no speech synthesis
// QA_OUT (default docs/evidence/1.3.9-pr4/browser), PORT (default 8394), RUN.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { sampleState } = require('./lib/sample-trip.cjs');
const { ROOT, startServer } = require('./lib/cloud-owner.cjs');

const OUT = path.resolve(ROOT, process.env.QA_OUT ?? 'docs/evidence/1.3.9-pr4/browser');
fs.mkdirSync(OUT, { recursive: true });
const PORT = Number(process.env.PORT ?? 8394);
const RUN = process.env.RUN ?? '1';
const IMG = path.join(ROOT, 'icons/icon-512.png');
const results = {}; const errors = []; const outside = [];
const pass = (id, ok, detail = {}) => { results[id] = { result: ok ? 'PASS' : 'FAIL', ...detail }; };
const DECL = 'We are here on holiday. We will travel in southern Thailand, on Koh Samui and Koh Phangan, finish in Bangkok, and fly home on 20 January 2031.';

const flight = (id, from, to, date, status) => ({ id, kind: 'flight', from, to, date, time: '', company: '', booking: '', priceMinor: null, currency: 'ILS', link: '', status, note: '', expenseId: null, flightNo: id === 'f1' ? 'XX 101' : 'XX 102', seat: '', seatPriceMinor: null, ticket: 'oneway' });
async function seedState({ confirmed = true, status = 'pending' } = {}) {
  const s = await sampleState();
  const trip = s.trips[s.activeTripId];
  trip.transfers = [flight('f1', 'TLV', 'BKK', '2030-12-20', 'booked'), flight('f2', 'BKK', 'TLV', '2031-01-20', confirmed ? 'paid' : 'planned')];
  trip.checkins = [];
  trip.entry = { status, visaValidUntil: null, admittedUntil: null, tdacConfirmed: false, docs: [] };
  return s;
}

async function open(browser, base, { seed, route = 'talk', w = 390, h = 844, scheme = 'light', sw = 'block' } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, serviceWorkers: sw, reducedMotion: 'reduce', deviceScaleFactor: 1 });
  await ctx.addInitScript(() => { window.__spoke = 0; if ('speechSynthesis' in window) { const s = window.speechSynthesis.speak.bind(window.speechSynthesis); window.speechSynthesis.speak = (u) => { window.__spoke += 1; return s(u); }; } });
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
const lines = (page) => page.$$eval('.talk-line', (ls) => ls.map((l) => l.dataset.line));
async function attach(page, selector) {
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.click(selector)]);
  await chooser.setFiles(IMG);
}

(async () => {
  const { server, base } = await startServer(PORT);
  const browser = await chromium.launch();
  try {
    // OPEN (from the home tile)
    {
      const o = await open(browser, base, { seed: await seedState(), route: 'home' });
      await o.page.click('.talk-open');
      await o.page.waitForSelector('#panel-talk:not([hidden])');
      const st = await o.page.evaluate(() => ({ hash: location.hash, tab: document.querySelector('.tabbar-list [aria-selected="true"]')?.dataset.tab,
        border: !document.querySelector('#talk-border').hidden, sel: document.querySelector('[data-talk-tab][aria-selected="true"]')?.dataset.talkTab }));
      pass('OPEN', st.hash === '#/talk' && st.tab === 'home' && st.border && st.sel === 'border', st);
      await o.ctx.close();
    }

    // NOEXIT
    {
      const o = await open(browser, base, { seed: await seedState({ confirmed: false }) });
      const st = await o.page.evaluate(() => ({ declare: !!document.querySelector('.talk-declare'), task: document.querySelector('.talk-task')?.textContent ?? '' }));
      await o.page.click('[data-action="talk-go-flights"]');
      await o.page.waitForSelector('#panel-transfers:not([hidden])');
      pass('NOEXIT', !st.declare && /טיסת יציאה מאושרת/.test(st.task), st);
      await o.ctx.close();
    }

    const { ctx, page } = await open(browser, base, { seed: await seedState() });
    // DECLARE
    {
      const st = await page.evaluate(() => { const d = document.querySelector('.talk-declare'); return { text: d?.textContent, lang: d?.lang, dir: getComputedStyle(d).direction }; });
      pass('DECLARE', st.text === DECL && st.lang === 'en' && st.dir === 'ltr', st);
    }
    // WARN
    {
      const before = await page.$$eval('.talk-warn', (w) => w.map((x) => x.dataset.warn));
      await page.check('input[name="talk-status"][value="exempt"]');
      await page.waitForSelector('.talk-warn[data-warn="overExemption"]');
      const w = await page.evaluate(() => { const c = document.querySelector('.talk-warn[data-warn="overExemption"]'); return { text: c.textContent, link: c.querySelector('a')?.href ?? '' }; });
      pass('WARN', before.includes('pending') && /31 לילות/.test(w.text) && /30 יום/.test(w.text) && /נבדק ב-/.test(w.text) && /thaiembassy\.org/.test(w.link), { before, ...w });
    }
    // STATUS
    {
      await page.check('input[name="talk-status"][value="visa"]');
      await page.waitForSelector('[data-slot="talk-visa"]:not([hidden])');
      await page.fill('input[name="talk-visa-until"]', '2031-01-10');
      await page.locator('input[name="talk-visa-until"]').blur();
      await page.waitForSelector('.talk-warn[data-warn="afterVisa"]');
      await page.fill('input[name="talk-admitted"]', '2031-01-15');
      await page.locator('input[name="talk-admitted"]').blur();
      await page.waitForSelector('.talk-warn[data-warn="afterStamp"]');
      await page.check('input[name="talk-tdac"]');
      const saved = (await data(page)).entry;
      await page.reload();
      await page.waitForSelector('#panel-talk:not([hidden])');
      const after = await page.evaluate(() => ({ visa: document.querySelector('input[name="talk-status"][value="visa"]').checked, until: document.querySelector('input[name="talk-visa-until"]').value,
        admitted: document.querySelector('input[name="talk-admitted"]').value, tdac: document.querySelector('input[name="talk-tdac"]').checked }));
      pass('STATUS', saved.status === 'visa' && saved.visaValidUntil === '2031-01-10' && saved.admittedUntil === '2031-01-15' && saved.tdacConfirmed === true
        && after.visa && after.until === '2031-01-10' && after.admitted === '2031-01-15' && after.tdac, { saved, after });
    }
    // TDAC
    {
      const before = await lines(page);
      await attach(page, '[data-doc-entry="tdac"]');
      await page.waitForSelector('.talk-line[data-line="arrivalCard"]');
      const withDoc = await lines(page);
      await page.click('.talk-line[data-line="arrivalCard"] [data-action="talk-show-doc"]');
      await page.waitForSelector('#dlg-doc[open]');
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => !document.querySelector('#dlg-doc').open);
      await page.uncheck('input[name="talk-tdac"]');
      await page.waitForFunction(() => !document.querySelector('.talk-line[data-line="arrivalCard"]'));
      const unticked = await lines(page);
      pass('TDAC', !before.includes('arrivalCard') && withDoc.includes('arrivalCard') && withDoc.at(-1) === 'oneMoment' && !unticked.includes('arrivalCard'), { before, withDoc, unticked });
    }
    // TICKET (the exit flight's document, attached on the flights screen)
    {
      await page.evaluate(() => { location.hash = '#/transfers'; });
      await page.waitForSelector('#panel-transfers:not([hidden])');
      await attach(page, '[data-slot="transfer-list"] [data-id="f2"] .doc-add');
      await page.waitForSelector('[data-id="f2"] .doc-open');
      await page.evaluate(() => { location.hash = '#/talk'; });
      await page.waitForSelector('#panel-talk:not([hidden])');
      const l = await lines(page);
      await page.click('.talk-line[data-line="returnTicket"] [data-action="talk-show-doc"]');
      await page.waitForSelector('#dlg-doc[open]');
      const img = await page.waitForFunction(() => { const i = document.querySelector('[data-slot="doc-big"]'); return i && i.complete && i.naturalWidth > 0; }, null, { timeout: 5000 }).then(() => true).catch(() => false);
      await page.keyboard.press('Escape');
      pass('TICKET', l[0] === 'returnTicket' && img, { lines: l, img });
    }
    // WORK
    {
      await page.click('[data-slot="talk-work"] summary');
      const hiddenBefore = await page.isHidden('[data-slot="talk-work-text"]');
      await page.check('input[name="talk-work-ok"]');
      const text = await page.textContent('[data-slot="talk-work-text"]');
      const shown = await page.isVisible('[data-slot="talk-work-text"]');
      const ext = await page.textContent('[data-slot="talk-ext-text"]');
      const inSay = await page.evaluate(() => /work in Thailand/.test(document.querySelector('.talk-say').textContent));
      pass('WORK', hiddenBefore && shown && /do not intend to work/.test(text) && /extension of stay/.test(ext) && !inSay, { hiddenBefore, shown, inSay });
    }
    // TABS + THAI
    {
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.focus('#talk-tab-border');
      await page.keyboard.press('ArrowLeft'); // RTL: left is the next tab
      const st = await page.evaluate(() => ({ focus: document.activeElement?.id, thai: !document.querySelector('#talk-thai').hidden, border: document.querySelector('#talk-border').hidden,
        bottom: document.querySelector('.tabbar-list [aria-selected="true"]')?.dataset.tab, hash: location.hash }));
      pass('TABS', st.focus === 'talk-tab-thai' && st.thai && st.border && st.bottom === 'home' && st.hash === '#/talk', st);
      const topics = await page.$$eval('.talk-topic', (ds) => ds.map((d) => [d.dataset.topic, d.querySelectorAll('.talk-phrase').length]));
      await page.focus('.talk-topic[data-topic="food"] summary');
      await page.keyboard.press('Enter');
      const opened = await page.evaluate(() => document.querySelector('.talk-topic[data-topic="food"]').open);
      const card = await page.evaluate(() => { const c = document.querySelector('[data-phrase-key="chek-bin"]'); return { th: c.querySelector('.talk-thai').textContent, sound: c.querySelector('.talk-sound').textContent, src: c.querySelector('.talk-src').textContent }; });
      const total = topics.reduce((n, [, c]) => n + c, 0);
      pass('THAI', JSON.stringify(topics.map((x) => x[0])) === '["basic","food","greet","travel","taxi","hotel"]' && total === 25 && opened && card.th === 'เช็กบิล' && card.sound.length > 0 && /Wiktionary/.test(card.src), { topics, opened, card });
    }
    // INFO
    {
      await page.evaluate(() => { location.hash = '#/info'; });
      await page.waitForSelector('#panel-info:not([hidden])');
      await page.waitForSelector('#panel-info [data-list="sos-phrases"] .info-phrase');
      const st = await page.evaluate(() => ({ phrases: [...document.querySelectorAll('#panel-info .info-phrase')].map((c) => c.dataset.phraseKey),
        inSos: !!document.querySelector('#info-emergency [data-phrase-key="chuai-duai"]') }));
      // the select-tab state is set to border first, so the link has to switch it to the Thai tab
      await page.evaluate(() => { document.querySelector('#talk-tab-border').click(); });
      await page.click('#panel-info [data-talk-open="thai"]');
      await page.waitForFunction(() => location.hash === '#/talk' && !document.querySelector('#panel-talk').hidden);
      const link = await page.evaluate(() => ({ thai: !document.querySelector('#talk-thai').hidden, border: document.querySelector('#talk-border').hidden }));
      pass('INFO', JSON.stringify(st.phrases) === '["chuai-duai"]' && st.inSos && link.thai && link.border, { ...st, link });
    }
    const spoke = await page.evaluate(() => window.__spoke);
    await ctx.close();

    // OFFLINE
    {
      const o = await open(browser, base, { seed: await seedState(), sw: 'allow' });
      await o.page.waitForFunction(() => navigator.serviceWorker?.controller, null, { timeout: 10000 }).catch(() => null);
      if (!(await o.page.evaluate(() => !!navigator.serviceWorker?.controller))) { await o.page.reload(); await o.page.waitForFunction(() => navigator.serviceWorker?.controller, null, { timeout: 10000 }).catch(() => null); }
      await o.ctx.setOffline(true);
      await o.page.reload();
      const ok = await o.page.waitForSelector('#panel-talk:not([hidden]) .talk-declare', { timeout: 8000 }).then(() => true).catch(() => false);
      const thai = await o.page.evaluate(() => document.querySelectorAll('.talk-phrase').length);
      pass('OFFLINE', ok && thai === 25, { ok, thai });
      await o.ctx.close();
    }

    // SHOTS
    for (const [w, h] of [[390, 844], [1440, 900]]) for (const scheme of ['light', 'dark']) {
      const o = await open(browser, base, { seed: await seedState({ status: 'exempt' }), w, h, scheme });
      await o.page.waitForTimeout(250);
      await o.page.screenshot({ path: path.join(OUT, `talk-border-${scheme}-${w}-run${RUN}.png`) });
      await o.page.click('#talk-tab-thai');
      await o.page.click('.talk-topic[data-topic="basic"] summary');
      await o.page.waitForTimeout(150);
      await o.page.screenshot({ path: path.join(OUT, `talk-thai-${scheme}-${w}-run${RUN}.png`) });
      await o.ctx.close();
    }
    pass('SHOTS', true);

    pass('RUN', errors.length === 0 && outside.length === 0 && spoke === 0, { errors, outside, spoke });
  } finally {
    await browser.close();
    server.kill();
  }
  fs.writeFileSync(path.join(OUT, `results-run${RUN}.json`), JSON.stringify(results, null, 2));
  const failed = Object.entries(results).filter(([, r]) => r.result !== 'PASS');
  for (const [id, r] of Object.entries(results)) console.log(`${id}: ${r.result}`);
  if (failed.length) { console.log(JSON.stringify(Object.fromEntries(failed), null, 2)); process.exit(1); }
})();
