// 1.7.0: one empty-state look on every screen, an empty card for expenses, and the route opening on "you are here".
// Sample data only (rule 16): the shared blank trip (no dates, no stops, no expenses) and the shared sample trip.
// EB1 phone 320 and 390, light and dark, blank trip: each empty card on its screen is shown, with a 56px gold badge,
//     a heading, centred text inside the card, and no sideways scroll
// EB2 the expenses card (rich sample trip: one expense) shows with no expenses; with expenses and a search that finds nothing, the card hides and the
//     small line says "אין תוצאות"
// EB3 during the trip (clock fixed inside the sample trip), opening the route brings the stop you are at into view
// EB4 desktop 1440 light and dark: the cards are centred and inside the page
// EB5 no console errors; screenshots to QA_OUT
// Waits for UI state, not fixed sleeps (rule 6). Usage: QA_OUT=<dir> RUN=<n> node scripts/qa/empty-170-browser.cjs
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { blankTrip } = require('./lib/blank-trip.cjs');
const { sampleState } = require('./lib/sample-trip.cjs');
const { richState } = require('./lib/rich-trip.cjs');
const { startServer } = require('./lib/cloud-owner.cjs');
const { entered } = require('./lib/settle.cjs');

const OUT = process.env.QA_OUT || '/tmp/empty-170';
const RUN = process.env.RUN || '1';
const SHOTS = process.env.SHOTS !== '0';
const PORT = 8470 + Number(RUN);
fs.mkdirSync(OUT, { recursive: true });

const NOW = '2030-12-28T10:00:00+07:00'; // inside the sample trip (2030-12-20 .. 2031-01-20)
// route -> empty slots that a blank trip shows there
const SCREENS = {
  itinerary: ['itin-empty'], money: ['exp-empty-card'], transfers: ['transfers-empty', 'checkins-empty'],
  calendar: ['cal-empty'], photos: ['photo-empty'], places: ['place-empty'], luggage: ['luggage-empty'],
};

const results = [];
const check = (id, ok, detail) => { results.push({ id, ok: !!ok }); console.log(`${ok ? 'PASS' : 'FAIL'} ${id}: ${detail}`); };

async function go(page, route) {
  await page.evaluate((r) => { location.hash = `#/${r}`; }, route);
  await page.waitForFunction((r) => { const p = document.querySelector(`#panel-${r}`); return p && !p.hidden; }, route);
  await entered(page); // 1.7.2 screens slide in; measure after it
}

const measure = (page, slot) => page.evaluate((s) => {
  const card = document.querySelector(`[data-slot="${s}"]`);
  if (!card || card.hidden || !card.getClientRects().length) return { shown: false };
  const badge = card.querySelector('.empty-icon');
  const head = card.querySelector('h2, h3');
  const p = card.querySelector('p');
  const c = card.getBoundingClientRect(); const b = badge.getBoundingClientRect();
  const mid = (r) => r.left + r.width / 2;
  return {
    shown: true, badge: badge.offsetWidth, /* layout size: the entry animation scales it for a moment */ round: getComputedStyle(badge).borderRadius,
    centred: Math.abs(mid(b) - mid(c)) < 2 && getComputedStyle(p).textAlign === 'center',
    head: !!head && head.textContent.trim().length > 0,
    inside: [badge, head, p].every((x) => { const r = x.getBoundingClientRect(); return r.left >= c.left - 0.5 && r.right <= c.right + 0.5; }),
    sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth,
  };
}, slot);

async function newPage(browser, { width, height, scheme }, seed, errors) {
  const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: scheme, locale: 'he-IL', serviceWorkers: 'block' });
  if (seed) await ctx.addInitScript((x) => { if (!localStorage.getItem('tisa:v1')) localStorage.setItem('tisa:v1', x); }, seed);
  else await blankTrip(ctx);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  return { ctx, page };
}

(async () => {
  const { server, base } = await startServer(PORT);
  const browser = await chromium.launch();
  const errors = [];
  try {
    for (const scheme of ['light', 'dark']) {
      for (const width of [320, 390, 1440]) {
        const { ctx, page } = await newPage(browser, { width, height: width === 1440 ? 900 : 844, scheme }, null, errors);
        await page.goto(`${base}#/home`);
        await page.waitForFunction(() => document.querySelector('[data-slot="version-app"]')?.textContent.trim());
        await page.evaluate(() => document.fonts.ready);
        for (const [route, slots] of Object.entries(SCREENS)) {
          await go(page, route);
          for (const slot of slots) {
            await page.waitForFunction((s) => { const c = document.querySelector(`[data-slot="${s}"]`); return c && !c.hidden; }, slot, { timeout: 4000 }).catch(() => {});
            const m = await measure(page, slot);
            const id = width === 1440 ? `EB4 ${scheme} 1440 ${slot}` : `EB1 ${scheme} ${width} ${slot}`;
            check(id, m.shown && m.badge === 56 && m.round === '50%' && m.centred && m.head && m.inside && m.sw <= m.cw,
              m.shown ? `badge ${m.badge} ${m.round}, centred ${m.centred}, heading ${m.head}, inside ${m.inside}, scroll ${m.sw}/${m.cw}` : 'not shown');
            if (SHOTS && width !== 320) {
              await page.evaluate((s) => document.querySelector(`[data-slot="${s}"]`).scrollIntoView({ block: 'center' }), slot);
              // the badge's entry animation has ended
              await page.evaluate((s) => Promise.all(document.querySelector(`[data-slot="${s}"] .empty-icon`).getAnimations().map((a) => a.finished.catch(() => {}))), slot);
              await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
              await page.screenshot({ path: path.join(OUT, `empty-${slot}-${scheme}-${width}.png`) });
            }
          }
        }
        await ctx.close();
      }
    }
    // EB2: expenses with data and a search that finds nothing
    {
      const seed = JSON.stringify(await richState()); // the sample trip with one expense
      const { ctx, page } = await newPage(browser, { width: 390, height: 844, scheme: 'light' }, seed, errors);
      await page.goto(`${base}#/money`);
      await page.waitForFunction(() => document.querySelectorAll('#panel-money .exp').length > 0);
      const cardHidden = await page.locator('[data-slot="exp-empty-card"]').isHidden();
      await page.fill('[data-search="money"] [data-slot="search-input"]', 'EB2-none');
      await page.waitForFunction(() => document.querySelectorAll('#panel-money .exp').length === 0);
      const line = (await page.locator('[data-slot="exp-empty"]').textContent()).trim();
      const stillHidden = await page.locator('[data-slot="exp-empty-card"]').isHidden();
      check('EB2 expenses: card hidden with data, "no results" line on an empty search', cardHidden && stillHidden && line === 'אין תוצאות', `card hidden ${cardHidden}/${stillHidden}, line "${line}"`);
      await ctx.close();
    }
    // EB3: the route opens on the stop you are at
    for (const scheme of ['light', 'dark']) {
      const seed = JSON.stringify(await sampleState());
      const { ctx, page } = await newPage(browser, { width: 390, height: 844, scheme }, seed, errors);
      await page.clock.setFixedTime(new Date(NOW));
      await page.goto(`${base}#/home`);
      await page.waitForFunction(() => document.querySelector('[data-slot="version-app"]')?.textContent.trim());
      await go(page, 'itinerary');
      const ok = await page.waitForFunction(() => {
        const s = document.querySelector('#panel-itinerary .stop.is-today');
        if (!s) return false;
        const r = s.getBoundingClientRect();
        return r.top >= 0 && r.top < innerHeight / 2;
      }, null, { timeout: 4000 }).then(() => true).catch(() => false);
      const info = await page.evaluate(() => { const s = document.querySelector('#panel-itinerary .stop.is-today'); return s ? `${s.querySelector('.stop-name').textContent} top ${Math.round(s.getBoundingClientRect().top)}, scrollY ${Math.round(scrollY)}` : 'no current stop'; });
      check(`EB3 ${scheme} route opens on "you are here"`, ok, info);
      if (SHOTS) await page.screenshot({ path: path.join(OUT, `route-here-${scheme}-390.png`) });
      await ctx.close();
    }
    check('EB5 no console errors', errors.length === 0, errors.slice(0, 3).join(' | ') || 'none');
  } finally {
    await browser.close(); server.kill();
  }
  const failed = results.filter((r) => !r.ok).length;
  fs.writeFileSync(path.join(OUT, `run${RUN}.txt`), results.map((r) => `${r.ok ? 'PASS' : 'FAIL'} ${r.id}`).join('\n') + '\n');
  console.log(failed ? `FAIL ${failed}` : `PASS all ${results.length}`);
  process.exit(failed ? 1 : 0);
})();
