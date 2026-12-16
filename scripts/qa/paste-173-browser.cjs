// 1.7.3: flights from a pasted booking confirmation, and the trip as an .ics file. Sample data only (rule 16): the
// shared rich sample trip and a made-up confirmation (airline ZZ).
// PB1 phone 390 light and dark, and 1440: the paste sheet lists what was found (a missing year is shown as missing and
//     not added), "להוסיף" is the only save, and afterwards the flight is in the list once; nothing scrolls sideways
// PB2 the same text again: shown as already here, nothing to add
// PB3 cancel after "בדיקה": nothing is saved
// PB4 calendar: "ייצוא ליומן בטלפון" downloads latisa-trip.ics with the stops and the flight; no request leaves the app
// PB5 no console errors; screenshots to QA_OUT
// Waits for UI state, not fixed sleeps (rule 6). Usage: QA_OUT=<dir> RUN=<n> node scripts/qa/paste-173-browser.cjs
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { richState } = require('./lib/rich-trip.cjs');
const { startServer } = require('./lib/cloud-owner.cjs');

const OUT = process.env.QA_OUT || '/tmp/paste-173';
const RUN = process.env.RUN || '1';
const SHOTS = process.env.SHOTS !== '0';
const PORT = 8500 + Number(RUN);
fs.mkdirSync(OUT, { recursive: true });

const TEXT = `Booking reference: SAMPLE
Flight ZZ 101  TLV → BKK
Departure: 22 Dec 2030, 08:05
Flight ZZ 102 BKK - TLV
On 15 January, 23:40`;

const results = [];
const check = (id, ok, detail) => { results.push({ id, ok: !!ok }); console.log(`${ok ? 'PASS' : 'FAIL'} ${id}: ${detail}`); };
let BASE = '';

async function open(browser, { width, height, scheme, seed, route, errors, outside }) {
  const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: scheme, locale: 'he-IL', serviceWorkers: 'block', acceptDownloads: true });
  await ctx.addInitScript((x) => { if (!localStorage.getItem('tisa:v1')) localStorage.setItem('tisa:v1', x); }, seed);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => { if (!r.url().startsWith(BASE) && !r.url().startsWith('blob:') && !r.url().startsWith('data:')) outside.push(r.url()); });
  await page.clock.setFixedTime(new Date('2030-12-01T10:00:00+07:00'));
  await page.goto(`${BASE}#/home`);
  await page.waitForFunction(() => document.querySelector('[data-slot="version-app"]')?.textContent.trim());
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate((r) => { location.hash = `#/${r}`; }, route);
  await page.waitForFunction((r) => { const p = document.querySelector(`#panel-${r}`); return p && !p.hidden; }, route);
  return { ctx, page };
}
const flightsIn = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('tisa:v1')).trips[JSON.parse(localStorage.getItem('tisa:v1')).activeTripId].transfers.filter((x) => x.kind === 'flight').map((x) => `${x.flightNo}|${x.date}|${x.from}|${x.to}|${x.time}`));

async function pasteAndCheck(page, text) {
  await page.click('[data-action="flights-paste"]');
  await page.waitForSelector('#dlg-flights-paste[open]');
  await page.fill('#dlg-flights-paste textarea[name="booking-text"]', text);
  await page.click('[data-action="flights-paste-check"]');
  await page.waitForSelector('[data-slot="flights-paste-result"] p');
  return page.evaluate(() => ({
    rows: [...document.querySelectorAll('[data-slot="flights-paste-result"] li')].map((li) => ({ cls: li.className, text: li.textContent.replace(/\s+/g, ' ').trim() })),
    summary: document.querySelector('[data-slot="flights-paste-result"] p').textContent.trim(),
    yes: !document.querySelector('[data-action="flights-paste-confirm"]').disabled,
    side: document.documentElement.scrollWidth - document.documentElement.clientWidth,
  }));
}

(async () => {
  const { server, base } = await startServer(PORT);
  BASE = base;
  const browser = await chromium.launch();
  const errors = []; const outside = [];
  const seed = JSON.stringify(await richState());
  try {
    for (const [scheme, width] of [['light', 390], ['dark', 390], ['light', 1440]]) {
      const { ctx, page } = await open(browser, { width, height: width === 1440 ? 900 : 844, scheme, seed, route: 'transfers', errors, outside });
      const before = await flightsIn(page);
      const m = await pasteAndCheck(page, TEXT);
      const stillBefore = await flightsIn(page);
      if (SHOTS) await page.screenshot({ path: path.join(OUT, `paste-${scheme}-${width}.png`) });
      await page.click('[data-action="flights-paste-confirm"]');
      await page.waitForFunction(() => !document.querySelector('#dlg-flights-paste').open);
      const after = await flightsIn(page);
      const ok = m.rows.length === 2 && m.rows[0].cls === '' && /ZZ 101: TLV → BKK, 22\.12\.2030 08:05/.test(m.rows[0].text) && m.rows[1].cls === 'paste-missing' && /חסר: תאריך עם שנה/.test(m.rows[1].text)
        && /חדשות שייכנסו: 1\./.test(m.summary) && m.yes && stillBefore.length === before.length
        && after.length === before.length + 1 && after.includes('ZZ 101|2030-12-22|TLV|BKK|08:05') && m.side <= 0;
      check(`PB1 ${scheme} ${width} paste, check, add`, ok, `rows ${JSON.stringify(m.rows)}, summary "${m.summary}", saved before yes ${stillBefore.length - before.length}, after ${after.length - before.length}`);
      if (width === 390 && scheme === 'light') {
        const again = await pasteAndCheck(page, TEXT);
        check('PB2 the same text again: already here, nothing to add', again.rows[0].cls === 'paste-dup' && !again.yes && /חדשות שייכנסו: 0\./.test(again.summary), `${JSON.stringify(again.rows[0])} yes ${again.yes}`);
        await page.click('#dlg-flights-paste [data-close]');
        await page.waitForFunction(() => !document.querySelector('#dlg-flights-paste').open);
        const n0 = (await flightsIn(page)).length;
        await pasteAndCheck(page, 'Flight ZZ 303 TLV → BKK 23 Dec 2030 10:00');
        await page.click('#dlg-flights-paste [data-close]');
        await page.waitForFunction(() => !document.querySelector('#dlg-flights-paste').open);
        const n1 = (await flightsIn(page)).length;
        check('PB3 cancel after "בדיקה" saves nothing', n0 === n1, `${n0} -> ${n1}`);
        await page.evaluate(() => { location.hash = '#/calendar'; });
        await page.waitForSelector('[data-slot="cal-ics"]:not([hidden])');
        const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-action="cal-ics"]')]);
        const file = path.join(OUT, `trip-run${RUN}.ics`);
        await dl.saveAs(file);
        const ics = fs.readFileSync(file, 'utf8');
        const unfolded = ics.replace(/\r\n /g, '');
        check('PB4 calendar file', dl.suggestedFilename() === 'latisa-trip.ics' && ics.startsWith('BEGIN:VCALENDAR\r\n') && /SUMMARY:בנגקוק\r\n/.test(unfolded) && /SUMMARY:08:05 ZZ 101 TLV → BKK\r\n/.test(unfolded) && outside.length === 0,
          `${dl.suggestedFilename()}, ${(ics.match(/BEGIN:VEVENT/g) || []).length} events, outside requests ${outside.length}`);
        if (SHOTS) await page.screenshot({ path: path.join(OUT, 'calendar-ics-light-390.png') });
      }
      await ctx.close();
    }
    check('PB5 no console errors', errors.length === 0, errors.slice(0, 3).join(' | ') || 'none');
  } finally {
    await browser.close(); server.kill();
  }
  const failed = results.filter((r) => !r.ok).length;
  fs.writeFileSync(path.join(OUT, `run${RUN}.txt`), results.map((r) => `${r.ok ? 'PASS' : 'FAIL'} ${r.id}`).join('\n') + '\n');
  console.log(failed ? `FAIL ${failed}/${results.length}` : `PASS all ${results.length}`);
  process.exit(failed ? 1 : 0);
})();
