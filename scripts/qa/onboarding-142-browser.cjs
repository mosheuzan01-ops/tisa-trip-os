// 1.4.2 browser checks: the first-run setup opens BEFORE the home screen (owner decisions 2026-12-07, FIX-PLAN v2).
// Sample data only (rule 16): dates in 2030, the sample rich trip for an existing user.
// FIRST     fresh install, 390 light: the welcome screen is the first thing shown; the home screen (#main, top bar, tab
//           bar) is never painted while the flow is open (sampled every frame from the first one)
// FLOW      start -> Thailand -> dates (2030-02-01..22) -> route (7 example stops) -> create -> budget 25,000 -> tour ->
//           home: status done, one trip, 7 stops, budget 2,500,000 agorot, flow closed
// PLANE     with motion on: after each step change the plane ends over the gem of the current step
// HOME      after the flow: no setup card and no onboarding slot on the home screen
// EXIT      "שמירה ויציאה" at step 2: normal home, draft kept; a reload opens home again (not the flow); Settings, right after the
//           account card, says "המשך הכנת טיול" and its button goes back to step 2
// EDITBAR   "עריכת המסלול": the trip is created once, the route screen opens with one bar back to the budget step
// SKIP      "דילוג, ישר לאפליקציה": home; Settings shows "עריכת הטיול"
// TOUR      "קודם להכיר את האפליקציה": the tour, then home; Settings offers "המשך הכנת טיול"
// EXISTING  a saved trip (existing user): no flow, home shown, the saved trips are unchanged; Settings "עריכת הטיול"
//           reopens the steps with the trip's dates and creates no second trip
// RESET     "מחיקת כל הנתונים" opens the welcome screen again
// AUTH      a sign-in return link (#access_token=...) on a fresh phone does not open the flow
// OFFLINE   with the service worker: the flow's files are cached, and a fresh start offline shows the welcome screen
// REDUCED   reduced motion: no transition on the plane, the bar or the gems
// WIDTH     320, 390 and 1440, light and dark: no sideways scroll on any flow screen
// RUN       no page errors, no request outside the local server
// Waits for UI state, not fixed sleeps (rule 6). Run 3 times. QA_OUT (default docs/evidence/1.4.2/browser), PORT (8342), RUN.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { richState } = require('./lib/rich-trip.cjs');
const { ROOT, startServer } = require('./lib/cloud-owner.cjs');

const OUT = path.resolve(ROOT, process.env.QA_OUT ?? 'docs/evidence/1.4.2/browser');
fs.mkdirSync(OUT, { recursive: true });
const PORT = Number(process.env.PORT ?? 8342);
const RUN = process.env.RUN ?? '1';
const results = {}; const errors = []; const outside = [];
const pass = (id, ok, detail = {}) => { results[id] = { result: ok ? 'PASS' : 'FAIL', ...detail }; };

// Records, from the very first frame, whether the home screen was ever painted while the flow was open.
const PAINT_PROBE = () => {
  window.__homeSeen = []; window.__frames = 0;
  const look = () => {
    window.__frames += 1;
    const html = document.documentElement;
    const parts = ['#main', '.topbar', '.tabbar'].map((s) => document.querySelector(s)).filter(Boolean);
    const flowOpen = html.dataset.onboarding === 'open';
    if (window.__frames < 400 && (flowOpen || !document.querySelector('#onboarding'))) {
      for (const p of parts) {
        const r = p.getBoundingClientRect(); const s = getComputedStyle(p);
        if (s.display !== 'none' && s.visibility !== 'hidden' && r.width > 0 && r.height > 0) window.__homeSeen.push(`${p.id || p.className.split(' ')[0]}@${window.__frames}`);
      }
      requestAnimationFrame(look);
    }
  };
  requestAnimationFrame(look);
};

async function open(browser, base, { seed = null, route = '', w = 390, h = 844, scheme = 'light', reduce = true, hash = null, sw = false, probe = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, serviceWorkers: sw ? 'allow' : 'block', reducedMotion: reduce ? 'reduce' : 'no-preference' });
  if (seed) await ctx.addInitScript((x) => { if (!sessionStorage.getItem('qa-seeded') && !localStorage.getItem('tisa:v1')) localStorage.setItem('tisa:v1', x); sessionStorage.setItem('qa-seeded', '1'); }, JSON.stringify({ ...seed, settings: { ...seed.settings, theme: scheme } }));
  if (probe) await ctx.addInitScript(PAINT_PROBE);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('request', (r) => { const u = r.url(); if (!u.startsWith(base) && !u.startsWith('data:') && !u.startsWith('blob:')) outside.push(u); });
  await page.goto(`${base}index.html${hash ?? (route ? `#/${route}` : '')}`);
  await ready(page);
  return { ctx, page };
}
const ready = (page) => page.waitForFunction(() => document.querySelector('[data-slot="version-app"]')?.textContent.trim());
const flowOpen = (page) => page.evaluate(() => document.documentElement.dataset.onboarding === 'open' && !document.querySelector('#onboarding').hidden);
const title = (page) => page.$eval('#ob-title', (e) => e.textContent.trim());
const ob = (page, action) => page.click(`#onboarding [data-ob="${action}"]`);
const waitTitle = (page, text) => page.waitForFunction((x) => document.querySelector('#ob-title')?.textContent.trim() === x, text);
const waitClosed = (page) => page.waitForFunction(() => !document.documentElement.dataset.onboarding && document.querySelector('#onboarding').hidden && !document.querySelector('#panel-home').hidden);
const state = (page) => page.evaluate(() => { const s = JSON.parse(localStorage.getItem('tisa:v1')); const t = s.trips[s.activeTripId]; return { ob: s.settings.onboarding ?? null, trips: Object.keys(s.trips).length, start: t.startDate, end: t.endDate, stops: t.destinations.length, budget: t.budget?.totalMinor ?? null }; });
const hScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const go = async (page, route) => { await page.evaluate((r) => { location.hash = `#/${r}`; }, route); await page.waitForSelector(`#panel-${route}:not([hidden])`); };
const settingsCard = (page) => page.evaluate(() => { const c = document.querySelector('[data-slot="ob-settings"]'); const cards = [...document.querySelectorAll('#panel-settings .settings-card')]; const i = cards.indexOf(c); return { shown: Boolean(c && !c.hidden), afterAccount: i === 1 && cards[0]?.dataset.slot === 'cloud-card', title: c?.querySelector('h2')?.textContent.trim(), go: c?.querySelector('[data-action="ob-settings-go"]')?.textContent.trim() }; });
const homeClean = (page) => page.evaluate(() => ({ setupCard: Boolean(document.querySelector('#panel-home .card.setup')), obSlots: document.querySelectorAll('#panel-home [data-slot^="ob-"]').length }));

async function fillDates(page, start, end) {
  await page.fill('#onboarding input[name="start"]', start);
  await page.fill('#onboarding input[name="end"]', end);
  await ob(page, 'dates-save');
}

/** The plane's centre against the current gem's centre once the flight has settled (it starts two frames after the
 *  step is drawn, so wait for the gap to close, then for no running transition). Returns the last gap in px. */
async function planeOnGem(page, step) {
  const gap = () => page.evaluate(() => {
    const f = document.querySelector('.ob-fly').getBoundingClientRect(); const g = document.querySelector('.ob-gem.is-now').getBoundingClientRect();
    return Math.abs((f.left + f.width / 2) - (g.left + g.width / 2));
  });
  await page.waitForFunction((i) => document.querySelector('.ob-gem.is-now')?.dataset.i === String(i), step - 1);
  await page.waitForFunction(() => {
    const fly = document.querySelector('.ob-fly'); const g = document.querySelector('.ob-gem.is-now');
    if (!fly || !g) return false;
    const f = fly.getBoundingClientRect(); const r = g.getBoundingClientRect();
    return Math.abs((f.left + f.width / 2) - (r.left + r.width / 2)) <= 3 && fly.getAnimations({ subtree: true }).filter((a) => a.animationName !== 'ob-hover').length === 0; // 1.4.10: the rest hover loops
  }, null, { timeout: 4000 }).catch(() => {});
  return gap();
}

(async () => {
  const { server, base } = await startServer(PORT);
  const browser = await chromium.launch();
  try {
    const seed = await richState();

    // FIRST + FLOW + PLANE + HOME
    {
      const { ctx, page } = await open(browser, base, { reduce: false, probe: true });
      await page.waitForSelector('#onboarding:not([hidden]) #ob-title');
      const first = { open: await flowOpen(page), title: await title(page), homeSeen: await page.evaluate(() => window.__homeSeen), frames: await page.evaluate(() => window.__frames) };
      pass('FIRST', first.open && first.title === 'הטיול שלכם, במקום אחד' && first.homeSeen.length === 0 && first.frames > 0, first);
      await page.screenshot({ path: path.join(OUT, `welcome-light-390-run${RUN}.png`) });
      const plane = [];
      await ob(page, 'start'); await waitTitle(page, 'לאן טסים?'); plane.push(await planeOnGem(page, 1));
      await ob(page, 'next'); await waitTitle(page, 'מתי טסים?'); plane.push(await planeOnGem(page, 2));
      await fillDates(page, '2030-02-01', '2030-02-22'); await waitTitle(page, 'המסלול שלכם'); plane.push(await planeOnGem(page, 3));
      const chips = await page.$$eval('#onboarding .ob-chip', (els) => els.length);
      await ob(page, 'create'); await waitTitle(page, 'כמה תקציב מתכננים להביא?'); plane.push(await planeOnGem(page, 4));
      await page.fill('#onboarding input[name="amount"]', '25000');
      await ob(page, 'budget-save');
      await page.waitForSelector('#onboarding [data-ob="tour-next"], #onboarding [data-ob="tour-end"]');
      for (let i = 0; i < 4; i += 1) await ob(page, 'tour-next'); // 1.4.10: 5 cards
      await ob(page, 'tour-end'); await waitClosed(page);
      const st = await state(page);
      pass('FLOW', st.ob?.status === 'done' && st.ob.tourSeen === true && st.trips === 1 && st.start === '2030-02-01' && st.end === '2030-02-22' && st.stops === 7 && st.budget === 2500000 && chips === 7 && !(await flowOpen(page)), { ...st, chips });
      pass('PLANE', plane.length === 4 && plane.every((d) => d <= 3), { offsets: plane });
      const home = await homeClean(page);
      pass('HOME', !home.setupCard && home.obSlots === 0, home);
      await ctx.close();
    }

    // EXIT + EDITBAR
    {
      const { ctx, page } = await open(browser, base, { scheme: 'dark' });
      await ob(page, 'start'); await waitTitle(page, 'לאן טסים?'); await ob(page, 'next'); await waitTitle(page, 'מתי טסים?');
      await ob(page, 'exit'); await waitClosed(page);
      const afterExit = await state(page);
      const homeAfter = await homeClean(page);
      await page.reload(); await ready(page);
      const reopened = await flowOpen(page);
      await go(page, 'settings');
      const card = await settingsCard(page);
      await page.screenshot({ path: path.join(OUT, `settings-resume-dark-390-run${RUN}.png`) });
      await page.click('[data-action="ob-settings-go"]'); await waitTitle(page, 'מתי טסים?');
      pass('EXIT', afterExit.ob?.status === 'draft' && afterExit.ob.step === 2 && !reopened && !homeAfter.setupCard && homeAfter.obSlots === 0
        && card.shown && card.afterAccount && card.title === 'המשך הכנת טיול' && card.go === 'להמשיך משלב 2', { afterExit: afterExit.ob, reopened, card });
      await fillDates(page, '2030-02-01', '2030-02-22'); await waitTitle(page, 'המסלול שלכם');
      await ob(page, 'route-edit');
      await page.waitForSelector('#panel-itinerary:not([hidden])');
      await page.waitForSelector('[data-slot="ob-return"]:not([hidden])');
      const created = await state(page);
      const bar = await page.evaluate(() => { const b = document.querySelector('[data-slot="ob-return"]').getBoundingClientRect(); return { h: Math.round(b.height), inView: b.bottom <= innerHeight && b.top >= 0 }; });
      await page.screenshot({ path: path.join(OUT, `route-bar-dark-390-run${RUN}.png`) });
      await page.click('[data-action="ob-to-budget"]'); await waitTitle(page, 'כמה תקציב מתכננים להביא?');
      await ob(page, 'budget-later');
      await page.waitForSelector('#onboarding [data-ob="tour-end"], #onboarding [data-ob="tour-next"]');
      for (let i = 0; i < 4; i += 1) await ob(page, 'tour-next'); // 1.4.10: 5 cards
      await ob(page, 'tour-end');
      await waitClosed(page);
      const end = await state(page);
      pass('EDITBAR', created.trips === 1 && created.stops === 7 && bar.inView && bar.h <= 90 && end.trips === 1 && end.stops === 7 && end.ob?.status === 'done', { created, bar, end: end.ob });
      await ctx.close();
    }

    // SKIP
    {
      const { ctx, page } = await open(browser, base);
      await ob(page, 'skip-all'); await waitClosed(page);
      const st = await state(page);
      await go(page, 'settings');
      const card = await settingsCard(page);
      pass('SKIP', st.ob?.status === 'done' && st.stops === 0 && card.shown && card.afterAccount && card.title === 'עריכת הטיול', { ob: st.ob, card });
      await ctx.close();
    }

    // TOUR
    {
      const { ctx, page } = await open(browser, base);
      await ob(page, 'tour-first');
      await page.waitForSelector('#onboarding .ob-tourcard');
      const talkTile = await page.evaluate(() => Boolean(document.querySelector('#onboarding .ob-tourshot .talk-tile')));
      for (let i = 0; i < 4; i += 1) await ob(page, 'tour-next'); // 1.4.10: 5 cards
      await ob(page, 'tour-end'); await waitClosed(page);
      const st = await state(page);
      await go(page, 'settings');
      const card = await settingsCard(page);
      pass('TOUR', talkTile && st.ob?.status === 'draft' && st.ob.tourSeen === true && card.shown && card.title === 'המשך הכנת טיול', { talkTile, ob: st.ob, card });
      await ctx.close();
    }

    // EXISTING
    {
      const { ctx, page } = await open(browser, base, { seed, route: 'home' });
      await page.waitForSelector('#panel-home:not([hidden])');
      const shown = await flowOpen(page);
      const trips = await page.evaluate(() => JSON.stringify(JSON.parse(localStorage.getItem('tisa:v1')).trips));
      const seeded = JSON.stringify(seed.trips);
      const home = await homeClean(page);
      await go(page, 'settings');
      const card = await settingsCard(page);
      const before = await state(page);
      await page.click('[data-action="ob-settings-go"]');
      await page.waitForSelector('#onboarding:not([hidden]) #ob-title');
      const editTitle = await title(page);
      await ob(page, 'next'); await waitTitle(page, 'מתי טסים?');
      const dates = await page.evaluate(() => [document.querySelector('#onboarding input[name="start"]')?.value ?? null, document.querySelector('#onboarding input[name="end"]')?.value ?? null]);
      await ob(page, 'exit'); await waitClosed(page);
      const after = await state(page);
      pass('EXISTING', !shown && trips === seeded && !home.setupCard && home.obSlots === 0 && card.shown && card.title === 'עריכת הטיול' && editTitle === 'לאן טסים?'
        && dates[0] === before.start && dates[1] === before.end && after.trips === before.trips && after.stops === before.stops && after.ob?.status === 'done',
      { shown, sameTrips: trips === seeded, card, editTitle, dates, before: { trips: before.trips, stops: before.stops }, after: { trips: after.trips, stops: after.stops, ob: after.ob } });
      await ctx.close();
    }

    // RESET
    {
      const { ctx, page } = await open(browser, base, { seed, route: 'settings' });
      await page.click('[data-action="reset-open"]');
      await page.fill('[data-slot="reset-input"]', 'איפוס');
      await page.click('[data-action="reset-confirm"]');
      await page.waitForSelector('#onboarding:not([hidden]) #ob-title');
      pass('RESET', (await flowOpen(page)) && (await title(page)) === 'הטיול שלכם, במקום אחד', { open: await flowOpen(page) });
      await ctx.close();
    }

    // AUTH
    {
      const { ctx, page } = await open(browser, base, { hash: '#access_token=sample&type=magiclink' });
      const attr = await page.evaluate(() => document.documentElement.dataset.onboarding ?? null);
      pass('AUTH', attr === null, { attr });
      await ctx.close();
    }

    // OFFLINE
    {
      const { ctx, page } = await open(browser, base, { sw: true });
      await page.evaluate(() => navigator.serviceWorker.ready);
      await page.waitForFunction(async () => { const keys = await caches.keys(); for (const k of keys) { const c = await caches.open(k); if (await c.match('./src/js/onboarding-view.js') && await c.match('./src/css/onboarding-142.css')) return true; } return false; }, null, { polling: 250, timeout: 30000 });
      await ctx.setOffline(true);
      await page.evaluate(() => localStorage.clear());
      await page.reload(); await ready(page);
      await page.waitForSelector('#onboarding:not([hidden]) #ob-title');
      const ok = (await flowOpen(page)) && (await title(page)) === 'הטיול שלכם, במקום אחד';
      const styled = await page.evaluate(() => getComputedStyle(document.querySelector('#main')).display === 'none');
      pass('OFFLINE', ok && styled, { ok, mainHidden: styled });
      await ctx.close();
    }

    // REDUCED
    {
      const { ctx, page } = await open(browser, base, { reduce: true });
      await ob(page, 'start'); await waitTitle(page, 'לאן טסים?');
      const tr = await page.evaluate(() => ['.ob-fly', '.ob-fill', '.ob-gem i'].map((s) => { const e = document.querySelector(s); return e ? getComputedStyle(e).transitionDuration : 'missing'; }));
      pass('REDUCED', tr.every((d) => d.split(',').every((x) => parseFloat(x) === 0)), { tr });
      await ctx.close();
    }

    // WIDTH
    {
      const widths = {};
      for (const scheme of ['light', 'dark']) {
        for (const [w, h] of [[320, 640], [390, 844], [1440, 900]]) {
          const { ctx, page } = await open(browser, base, { w, h, scheme });
          const seen = [];
          seen.push(['welcome', await hScroll(page)]);
          await ob(page, 'start'); await waitTitle(page, 'לאן טסים?'); seen.push(['dest', await hScroll(page)]);
          await ob(page, 'info'); seen.push(['info', await hScroll(page)]);
          await ob(page, 'next'); await waitTitle(page, 'מתי טסים?'); seen.push(['dates', await hScroll(page)]);
          await fillDates(page, '2030-02-01', '2030-02-22'); await waitTitle(page, 'המסלול שלכם'); seen.push(['route', await hScroll(page)]);
          await ob(page, 'create'); await waitTitle(page, 'כמה תקציב מתכננים להביא?'); seen.push(['budget', await hScroll(page)]);
          if (w !== 390 || scheme === 'dark') await page.screenshot({ path: path.join(OUT, `budget-${scheme}-${w}-run${RUN}.png`) });
          await ob(page, 'budget-later'); await page.waitForSelector('#onboarding .ob-tourcard'); seen.push(['tour', await hScroll(page)]);
          widths[`${scheme}-${w}`] = seen.filter(([, x]) => x > 0);
          await ctx.close();
        }
      }
      pass('WIDTH', Object.values(widths).every((v) => v.length === 0), { widths });
    }

    pass('RUN', errors.length === 0 && outside.length === 0, { errors, outside });
  } finally {
    await browser.close();
    server.kill();
  }
  const all = Object.values(results).every((r) => r.result === 'PASS');
  fs.writeFileSync(path.join(OUT, `results-run${RUN}.json`), JSON.stringify({ run: RUN, all: all ? 'PASS' : 'FAIL', results }, null, 2));
  for (const [k, v] of Object.entries(results)) console.log(k, v.result, v.result === 'FAIL' ? JSON.stringify(v) : '');
  console.log(all ? 'ALL PASS' : 'SOME FAIL');
  process.exit(all ? 0 : 1);
})();
