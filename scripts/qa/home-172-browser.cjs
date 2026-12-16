// 1.7.2: home follows the phase of the trip. Sample data only (rule 16): the shared rich sample trip, its place
// planned for the first stop's first day (where the sample check-in is).
// HB1 phone 320 and 390, light and dark, and 1440: during the trip the home today card shows today's plan right after
//     the stop of the day (check-in with its time, the planned place), inside the card, one heading id, no summary
//     button, no sideways scroll
// HB2 before the trip: no plan and no summary button
// HB3 after the trip: no plan; the summary button shows and opens the summary
// HB4 no console errors; screenshots to QA_OUT
// Waits for UI state, not fixed sleeps (rule 6). Usage: QA_OUT=<dir> RUN=<n> node scripts/qa/home-172-browser.cjs
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { richState } = require('./lib/rich-trip.cjs');
const { startServer } = require('./lib/cloud-owner.cjs');

const OUT = process.env.QA_OUT || '/tmp/home-172';
const RUN = process.env.RUN || '1';
const SHOTS = process.env.SHOTS !== '0';
const PORT = 8490 + Number(RUN);
fs.mkdirSync(OUT, { recursive: true });

const results = [];
const check = (id, ok, detail) => { results.push({ id, ok: !!ok }); console.log(`${ok ? 'PASS' : 'FAIL'} ${id}: ${detail}`); };

async function seedAndDates() {
  const st = await richState();
  const trip = st.trips[st.activeTripId];
  const stop = trip.destinations[0];
  trip.places[0].plannedDate = stop.startDate;
  return { seed: JSON.stringify(st), first: stop.startDate, second: trip.destinations[0].endDate > stop.startDate ? addDay(stop.startDate) : null, start: trip.startDate };
}
const addDay = (d) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); };
const at = (day, hh = '10:00') => new Date(`${day}T${hh}:00+07:00`); // Bangkok clock

async function open(browser, { width, height, scheme, seed, now, route, errors }) {
  const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: scheme, locale: 'he-IL', serviceWorkers: 'block' });
  await ctx.addInitScript((x) => { if (!localStorage.getItem('tisa:v1')) localStorage.setItem('tisa:v1', x); }, seed);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.clock.setFixedTime(now);
  await page.goto(`${BASE}#/home`);
  await page.waitForFunction(() => document.querySelector('[data-slot="version-app"]')?.textContent.trim());
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate((r) => { location.hash = `#/${r}`; }, route);
  await page.waitForFunction((r) => { const p = document.querySelector(`#panel-${r}`); return p && !p.hidden; }, route);
  return { ctx, page };
}
let BASE = '';

(async () => {
  const { server, base } = await startServer(PORT);
  BASE = base;
  const browser = await chromium.launch();
  const errors = [];
  const { seed, first, start } = await seedAndDates();
  const st = JSON.parse(seed); const end = st.trips[st.activeTripId].endDate;
  try {
    for (const scheme of ['light', 'dark']) {
      for (const width of [320, 390, 1440]) {
        const { ctx, page } = await open(browser, { width, height: width === 1440 ? 900 : 844, scheme, seed, now: at(first), route: 'home', errors });
        await page.waitForSelector('[data-slot="home-today-plan"]:not([hidden]) .itin-today-item', { timeout: 5000 }).catch(() => null);
        const m = await page.evaluate(() => {
          const box = document.querySelector('[data-slot="home-today-plan"]');
          const card = box?.closest('.today');
          if (!box || box.hidden || !card) return { shown: false };
          const c = card.getBoundingClientRect();
          const items = [...box.querySelectorAll('.itin-today-item')].map((li) => li.textContent.replace(/\s+/g, ' ').trim());
          const inside = [...box.querySelectorAll('li')].every((li) => { const r = li.getBoundingClientRect(); return r.left >= c.left - 0.5 && r.right <= c.right + 0.5; });
          const stop = document.querySelector('[data-slot="today-stop"]');
          return { shown: true, items, inside, title: box.querySelector('h3')?.textContent.trim(), afterStop: stop && stop.nextElementSibling === box,
            summary: document.querySelector('[data-slot="home-summary"]').hidden, ids: document.querySelectorAll('#home-today-title').length,
            side: document.documentElement.scrollWidth - document.documentElement.clientWidth };
        });
        const has = (txt) => (m.items ?? []).some((x) => x.includes(txt));
        check(`HB1 ${scheme} ${width} home shows today's plan`, m.shown && m.title === 'התוכנית להיום' && m.afterStop && has("צ'ק-אין: מלון דוגמה") && has('14:00') && has('מקום מתוכנן: מקום דוגמה') && m.inside && m.summary && m.ids === 1 && m.side <= 0,
          `items ${JSON.stringify(m.items)}, inside ${m.inside}, summary hidden ${m.summary}, sideways ${m.side}`);
        if (SHOTS && width !== 320) {
          await page.evaluate(() => document.querySelector('[data-slot="home-today-plan"]')?.scrollIntoView({ block: 'center' }));
          await page.screenshot({ path: path.join(OUT, `home-today-${scheme}-${width}.png`) });
        }
        await ctx.close();
      }
    }
    {
      const before = addDay(start).replace(/^(\d+)/, (y) => String(Number(y) - 1));
      const { ctx, page } = await open(browser, { width: 390, height: 844, scheme: 'light', seed, now: at(before), route: 'home', errors });
      await page.waitForSelector('[data-slot="today-status"]:not([hidden])');
      const m = await page.evaluate(() => ({ plan: document.querySelector('[data-slot="home-today-plan"]').hidden, summary: document.querySelector('[data-slot="home-summary"]').hidden }));
      check('HB2 before the trip: no plan, no summary button', m.plan && m.summary, JSON.stringify(m));
      await ctx.close();
    }
    {
      const after = addDay(addDay(end));
      const { ctx, page } = await open(browser, { width: 390, height: 844, scheme: 'light', seed, now: at(after), route: 'home', errors });
      const btn = await page.waitForSelector('[data-slot="home-summary"]:not([hidden])', { timeout: 5000 }).catch(() => null);
      const plan = await page.evaluate(() => document.querySelector('[data-slot="home-today-plan"]').hidden);
      if (SHOTS && btn) { await btn.scrollIntoViewIfNeeded(); await page.screenshot({ path: path.join(OUT, 'home-after-light-390.png') }); }
      let opened = false;
      if (btn) { await btn.click(); opened = await page.waitForFunction(() => !document.querySelector('#panel-summary').hidden, null, { timeout: 4000 }).then(() => true).catch(() => false); }
      check('HB3 after the trip: the summary button opens the summary', !!btn && plan && opened, `button ${!!btn}, plan hidden ${plan}, opened ${opened} on ${after}`);
      await ctx.close();
    }
    check('HB4 no console errors', errors.length === 0, errors.slice(0, 3).join(' | ') || 'none');
  } finally {
    await browser.close(); server.kill();
  }
  const failed = results.filter((r) => !r.ok).length;
  fs.writeFileSync(path.join(OUT, `run${RUN}.txt`), results.map((r) => `${r.ok ? 'PASS' : 'FAIL'} ${r.id}`).join('\n') + '\n');
  console.log(failed ? `FAIL ${failed}/${results.length}` : `PASS all ${results.length}`);
  process.exit(failed ? 1 : 0);
})();
