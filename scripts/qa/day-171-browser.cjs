// 1.7.1: the day view. During the trip the stop you are at (the route opens on it) lists today's plan; places planned
// for a day appear in that day of the calendar. Sample data only (rule 16): the shared rich sample trip, with its place
// planned for the first stop's first day (where the sample check-in is).
// DB1 phone 320 and 390, light and dark, and 1440: today's plan is inside the current stop, lists the check-in (with
//     its time) and the planned place, sits in view when the route opens, and nothing scrolls sideways
// DB2 the calendar's today card lists the planned place with the pin icon
// DB3 a trip day with nothing entered says "אין משהו מתוכנן להיום."
// DB4 before the trip there is no today's plan
// DB5 no console errors; screenshots to QA_OUT
// Waits for UI state, not fixed sleeps (rule 6). Usage: QA_OUT=<dir> RUN=<n> node scripts/qa/day-171-browser.cjs
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { richState } = require('./lib/rich-trip.cjs');
const { startServer } = require('./lib/cloud-owner.cjs');
const { entered } = require('./lib/settle.cjs');

const OUT = process.env.QA_OUT || '/tmp/day-171';
const RUN = process.env.RUN || '1';
const SHOTS = process.env.SHOTS !== '0';
const PORT = 8480 + Number(RUN);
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
  await entered(page); // 1.7.2 screens slide in; measure after it
  return { ctx, page };
}
let BASE = '';

(async () => {
  const { server, base } = await startServer(PORT);
  BASE = base;
  const browser = await chromium.launch();
  const errors = [];
  const { seed, first, second, start } = await seedAndDates();
  try {
    for (const scheme of ['light', 'dark']) {
      for (const width of [320, 390, 1440]) {
        const { ctx, page } = await open(browser, { width, height: width === 1440 ? 900 : 844, scheme, seed, now: at(first), route: 'itinerary', errors });
        const ok = await page.waitForFunction(() => {
          const box = document.querySelector('#panel-itinerary .stop.is-today [data-slot="itin-today"]');
          if (!box) return false;
          const r = box.getBoundingClientRect();
          return r.top >= 0 && r.bottom <= innerHeight;
        }, null, { timeout: 4000 }).then(() => true).catch(() => false);
        const m = await page.evaluate(() => {
          const stop = document.querySelector('#panel-itinerary .stop.is-today');
          const box = stop?.querySelector('[data-slot="itin-today"]');
          if (!box) return { found: false };
          const items = [...box.querySelectorAll('.itin-today-item')].map((li) => li.textContent.replace(/\s+/g, ' ').trim());
          const s = stop.getBoundingClientRect();
          const inside = [...box.querySelectorAll('li')].every((li) => { const r = li.getBoundingClientRect(); return r.left >= s.left - 0.5 && r.right <= s.right + 0.5; });
          return { found: true, items, inside, title: box.querySelector('h4')?.textContent.trim(), side: document.documentElement.scrollWidth - document.documentElement.clientWidth };
        });
        const has = (txt) => (m.items ?? []).some((x) => x.includes(txt));
        check(`DB1 ${scheme} ${width} today's plan in the current stop`, ok && m.found && m.title === 'התוכנית להיום' && has("צ'ק-אין: מלון דוגמה") && has('14:00') && has('מקום מתוכנן: מקום דוגמה') && m.inside && m.side <= 0,
          `in view ${ok}, items ${JSON.stringify(m.items)}, inside ${m.inside}, sideways ${m.side}`);
        if (SHOTS && width !== 320) {
          await page.evaluate(() => document.querySelector('#panel-itinerary .stop.is-today [data-slot="itin-today"]')?.scrollIntoView({ block: 'center' }));
          await page.screenshot({ path: path.join(OUT, `route-today-${scheme}-${width}.png`) });
        }
        await ctx.close();
      }
    }
    {
      const { ctx, page } = await open(browser, { width: 390, height: 844, scheme: 'light', seed, now: at(first), route: 'calendar', errors });
      await page.waitForSelector('#panel-calendar .cal-day.is-today');
      const m = await page.evaluate(() => {
        const p = document.querySelector('#panel-calendar .cal-day.is-today .cal-place');
        return p ? { text: p.textContent.trim(), pin: !!p.querySelector('use[href$="#i-pin"]') } : null;
      });
      check('DB2 calendar today lists the planned place', m && m.text === 'מקום מתוכנן: מקום דוגמה' && m.pin, JSON.stringify(m));
      if (SHOTS) { await page.evaluate(() => document.querySelector('#panel-calendar .cal-day.is-today .cal-place').scrollIntoView({ block: 'center' })); await page.screenshot({ path: path.join(OUT, 'calendar-place-light-390.png') }); }
      await ctx.close();
    }
    {
      const { ctx, page } = await open(browser, { width: 390, height: 844, scheme: 'light', seed, now: at(second), route: 'itinerary', errors });
      const txt = await page.waitForSelector('#panel-itinerary .stop.is-today .itin-today-none').then((h) => h.textContent()).catch(() => null);
      check('DB3 a day with nothing entered', txt?.trim() === 'אין משהו מתוכנן להיום.', `"${txt}" on ${second}`);
      await ctx.close();
    }
    {
      const before = addDay(start).replace(/^(\d+)/, (y) => String(Number(y) - 1)); // a year before the trip
      const { ctx, page } = await open(browser, { width: 390, height: 844, scheme: 'light', seed, now: at(before), route: 'itinerary', errors });
      await page.waitForSelector('#panel-itinerary .stop');
      const n = await page.locator('[data-slot="itin-today"]').count();
      check('DB4 no today\'s plan before the trip', n === 0, `${n} on ${before}`);
      await ctx.close();
    }
    check('DB5 no console errors', errors.length === 0, errors.slice(0, 3).join(' | ') || 'none');
  } finally {
    await browser.close(); server.kill();
  }
  const failed = results.filter((r) => !r.ok).length;
  fs.writeFileSync(path.join(OUT, `run${RUN}.txt`), results.map((r) => `${r.ok ? 'PASS' : 'FAIL'} ${r.id}`).join('\n') + '\n');
  console.log(failed ? `FAIL ${failed}/${results.length}` : `PASS all ${results.length}`);
  process.exit(failed ? 1 : 0);
})();
