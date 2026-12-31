// 1.7.4: the route at a glance and the way between stops. Sample data only (rule 16): the shared rich sample trip.
// LB1 phone 320 and 390, light and dark, and 1440: the line shows every stop in order, today's stop is marked, the page
//     does not scroll sideways (the line may scroll inside its own box), and from the second stop on there is a
//     "הדרך מ..." link to Google Maps directions built from the two stop names
// LB2 nothing is asked of any outside address while the route is open (rule 5: the link opens only on a tap)
// LB3 a tap on a stop in the line brings that stop into view and gives it focus
// LB4 a tap on the way link opens a new window at the directions address (the outside answer is faked here, nothing leaves)
// LB5 no console errors; screenshots to QA_OUT
// Waits for UI state, not fixed sleeps (rule 6). Usage: QA_OUT=<dir> RUN=<n> node scripts/qa/legs-174-browser.cjs
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { richState } = require('./lib/rich-trip.cjs');
const { startServer } = require('./lib/cloud-owner.cjs');
const { entered } = require('./lib/settle.cjs');

const OUT = process.env.QA_OUT || '/tmp/legs-174';
const RUN = process.env.RUN || '1';
const SHOTS = process.env.SHOTS !== '0';
const PORT = 8510 + Number(RUN);
const DIR = 'https://www.google.com/maps/dir/?api=1';
fs.mkdirSync(OUT, { recursive: true });

const results = [];
const check = (id, ok, detail) => { results.push({ id, ok: !!ok }); console.log(`${ok ? 'PASS' : 'FAIL'} ${id}: ${detail}`); };
const at = (day, hh = '10:00') => new Date(`${day}T${hh}:00+07:00`); // Bangkok clock
let BASE = '';

async function open(browser, { width, height, scheme, seed, now, errors, outside }) {
  const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: scheme, locale: 'he-IL', serviceWorkers: 'block' });
  await ctx.addInitScript((x) => { if (!localStorage.getItem('tisa:v1')) localStorage.setItem('tisa:v1', x); }, seed);
  await ctx.route('https://www.google.com/**', (r) => r.fulfill({ status: 200, contentType: 'text/plain', body: 'blocked in the test' }));
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => { if (!r.url().startsWith(BASE) && !r.url().startsWith('data:')) outside.push(r.url()); });
  await page.clock.setFixedTime(now);
  await page.goto(`${BASE}#/home`);
  await page.waitForFunction(() => document.querySelector('[data-slot="version-app"]')?.textContent.trim());
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => { location.hash = '#/itinerary'; });
  await page.waitForFunction(() => { const p = document.querySelector('#panel-itinerary'); return p && !p.hidden && document.querySelector('[data-slot="route-line-box"]:not([hidden])'); });
  await entered(page); // 1.7.2 screens slide in at 99.5% size; measure after it
  return { ctx, page };
}

(async () => {
  const { server, base } = await startServer(PORT);
  BASE = base;
  const browser = await chromium.launch();
  const errors = [];
  const st = await richState();
  const trip = st.trips[st.activeTripId];
  const stops = [...trip.destinations].sort((a, b) => a.startDate.localeCompare(b.startDate));
  const seed = JSON.stringify(st);
  const now = at(stops[0].startDate);
  try {
    for (const scheme of ['light', 'dark']) {
      for (const width of [320, 390, 1440]) {
        const outside = [];
        const { ctx, page } = await open(browser, { width, height: width === 1440 ? 900 : 844, scheme, seed, now, errors, outside });
        const m = await page.evaluate(() => {
          const btns = [...document.querySelectorAll('[data-slot="route-line"] .route-line-btn')];
          const legs = [...document.querySelectorAll('#panel-itinerary .stop')].map((s) => {
            const a = s.querySelector('.stop-leg');
            return a ? { href: a.href, target: a.target, rel: a.rel, text: a.textContent.trim(), h: a.getBoundingClientRect().height } : null;
          });
          return {
            names: btns.map((b) => b.querySelector('.route-line-name').textContent.trim()),
            current: btns.filter((b) => b.getAttribute('aria-current') === 'location').length,
            legs,
            side: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          };
        });
        const names = stops.map((s) => s.name);
        const legOk = m.legs[0] === null && m.legs.slice(1).every((l, i) => l && l.href.startsWith(DIR)
          && new URL(l.href).searchParams.get('origin') === `${names[i]}, Thailand`
          && new URL(l.href).searchParams.get('destination') === `${names[i + 1]}, Thailand`
          && l.target === '_blank' && /noopener/.test(l.rel) && l.text === `הדרך מ${names[i]} במפות Google` && l.h >= 44);
        check(`LB1 ${scheme} ${width} line and ways`, JSON.stringify(m.names) === JSON.stringify(names) && m.current === 1 && m.side <= 0 && legOk,
          `line ${JSON.stringify(m.names)}, current ${m.current}, sideways ${m.side}, legs ${JSON.stringify(m.legs.map((l) => l && l.text))}`);
        check(`LB2 ${scheme} ${width} nothing outside`, outside.length === 0, outside.slice(0, 2).join(' ') || 'none');
        if (SHOTS && width !== 320) {
          await page.evaluate(() => document.querySelector('[data-slot="route-line-box"]').scrollIntoView({ block: 'start' }));
          await page.screenshot({ path: path.join(OUT, `route-line-${scheme}-${width}.png`) });
        }
        if (scheme === 'light' && width === 390) {
          const last = stops[stops.length - 1].id;
          await page.click(`[data-action="route-jump"][data-id="${last}"]`);
          const ok = await page.waitForFunction((id) => {
            const s = document.querySelector(`#panel-itinerary .stop[data-id="${id}"]`);
            const r = s.getBoundingClientRect();
            return document.activeElement === s && r.top >= 0 && r.top < innerHeight / 2;
          }, last, { timeout: 4000 }).then(() => true).catch(() => false);
          check('LB3 a tap on the line brings the stop into view, with focus', ok, `stop ${last}`);
          if (SHOTS) await page.screenshot({ path: path.join(OUT, 'route-jump-light-390.png') });
          const [popup] = await Promise.all([
            ctx.waitForEvent('page', { timeout: 5000 }).catch(() => null),
            page.click(`#panel-itinerary .stop[data-id="${last}"] .stop-leg`),
          ]);
          const url = popup ? popup.url() : '';
          check('LB4 the way link opens the directions in a new window', url.startsWith(DIR) && new URL(url).searchParams.get('destination') === `${names[names.length - 1]}, Thailand`, url || 'no window');
        }
        await ctx.close();
      }
    }
    check('LB5 no console errors', errors.length === 0, errors.slice(0, 3).join(' | ') || 'none');
  } finally {
    await browser.close(); server.kill();
  }
  const failed = results.filter((r) => !r.ok).length;
  fs.writeFileSync(path.join(OUT, `run${RUN}.txt`), results.map((r) => `${r.ok ? 'PASS' : 'FAIL'} ${r.id}`).join('\n') + '\n');
  console.log(failed ? `FAIL ${failed}/${results.length}` : `PASS all ${results.length}`);
  process.exit(failed ? 1 : 0);
})();
