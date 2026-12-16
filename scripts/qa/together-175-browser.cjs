// 1.7.5: travelling together. Sample data only (rule 16): the shared rich sample trip (two people, one shared expense),
// and a FAKE Supabase behind Playwright routes for the account card (lib/fake-supabase.cjs): no network.
// TB1 phone 390 light and dark, and 1440: "שיתוף הסיכום" sits under who pays whom; a tap opens the share sheet (stubbed
//     here) with the title and exactly the moves shown on the screen; the status says "נשלח."
// TB2 no share sheet (most computers): the same text is copied, and the status says so
// TB3 cancelling the share sheet copies nothing and says "השיתוף בוטל."
// TB4 signed out, "לסנכרן עכשיו" is hidden; signed in and synced, it shows, and a tap runs a sync (new calls to the fake
//     cloud) and the pill comes back to "מסונכרן"
// TB5 no console errors and no outside requests; screenshots to QA_OUT
// Waits for UI state, not fixed sleeps (rule 6). Usage: QA_OUT=<dir> RUN=<n> node scripts/qa/together-175-browser.cjs
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { richState } = require('./lib/rich-trip.cjs');
const { createFakeSupabase, PROJECT } = require('./lib/fake-supabase.cjs');
const { PASS, startServer, newContext, openSettings, signInAndMove, waitPill } = require('./lib/cloud-owner.cjs');

const OUT = process.env.QA_OUT || '/tmp/together-175';
const RUN = process.env.RUN || '1';
const SHOTS = process.env.SHOTS !== '0';
const PORT = 8560 + Number(RUN);
fs.mkdirSync(OUT, { recursive: true });

const results = [];
const check = (id, ok, detail) => { results.push({ id, ok: !!ok }); console.log(`${ok ? 'PASS' : 'FAIL'} ${id}: ${detail}`); };
let BASE = '';

const stubs = (mode) => {
  window.__shared = []; window.__copied = [];
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (x) => { window.__copied.push(x); } }, configurable: true });
  if (mode === 'sheet') navigator.share = async (d) => { window.__shared.push(d); };
  if (mode === 'cancel') navigator.share = async () => { throw new DOMException('cancelled', 'AbortError'); };
  if (mode === 'none') delete Navigator.prototype.share;
};

async function openMoney(browser, { width, scheme, mode, errors, outside }) {
  const ctx = await browser.newContext({ viewport: { width, height: width > 1000 ? 900 : 844 }, colorScheme: scheme, locale: 'he-IL', serviceWorkers: 'block' });
  const seed = JSON.stringify(await richState());
  await ctx.addInitScript((x) => { if (!localStorage.getItem('tisa:v1')) localStorage.setItem('tisa:v1', x); }, seed);
  await ctx.addInitScript(stubs, mode);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => { const u = r.url(); if (!u.startsWith(BASE) && !/^(data|blob):/.test(u)) outside.push(u); });
  await page.goto(`${BASE}#/money`);
  await page.waitForFunction(() => document.querySelector('[data-slot="version-app"]')?.textContent.trim());
  await page.waitForSelector('#panel-money:not([hidden])');
  await page.evaluate(() => { document.querySelector('[data-slot="split-fold"]').open = true; });
  await page.waitForSelector('[data-slot="settle-share"]:not([hidden]) [data-action="settle-share"]');
  return { ctx, page };
}
const shownMoves = (page) => page.$$eval('[data-slot="settle"] .settle-item > span', (ss) => ss.map((s) => s.textContent));

(async () => {
  const { server, base } = await startServer(PORT);
  BASE = base;
  const browser = await chromium.launch();
  const errors = [];
  const outside = [];
  const st = await richState();
  const tripName = st.trips[st.activeTripId].name;
  try {
    for (const [scheme, width] of [['light', 390], ['dark', 390], ['light', 1440]]) {
      const { ctx, page } = await openMoney(browser, { width, scheme, mode: 'sheet', errors, outside });
      const moves = await shownMoves(page);
      await page.click('[data-action="settle-share"]');
      await page.waitForFunction(() => document.querySelector('[data-slot="settle-share-status"]').textContent.trim());
      const r = await page.evaluate(() => ({ shared: window.__shared, status: document.querySelector('[data-slot="settle-share-status"]').textContent, side: document.documentElement.scrollWidth - document.documentElement.clientWidth }));
      const want = [`מי מעביר למי, ${tripName}`, ...moves].join('\n');
      check(`TB1 ${scheme} ${width} share sheet with the moves on the screen`, moves.length >= 1 && r.shared.length === 1 && r.shared[0].text === want && r.status === 'נשלח.' && r.side <= 0,
        `moves ${JSON.stringify(moves)}, shared ${JSON.stringify(r.shared)}, status "${r.status}", sideways ${r.side}`);
      if (SHOTS) {
        await page.evaluate(() => document.querySelector('[data-slot="settle-share"]').scrollIntoView({ block: 'center' }));
        await page.screenshot({ path: path.join(OUT, `settle-share-${scheme}-${width}.png`) });
      }
      await ctx.close();
    }
    {
      const { ctx, page } = await openMoney(browser, { width: 390, scheme: 'light', mode: 'none', errors, outside });
      const moves = await shownMoves(page);
      await page.click('[data-action="settle-share"]');
      await page.waitForFunction(() => document.querySelector('[data-slot="settle-share-status"]').textContent.trim());
      const r = await page.evaluate(() => ({ copied: window.__copied, status: document.querySelector('[data-slot="settle-share-status"]').textContent }));
      check('TB2 no share sheet: copied, and said so', r.copied.length === 1 && r.copied[0] === [`מי מעביר למי, ${tripName}`, ...moves].join('\n') && r.status.startsWith('אין כאן חלון שיתוף'), JSON.stringify(r));
      await ctx.close();
    }
    {
      const { ctx, page } = await openMoney(browser, { width: 390, scheme: 'light', mode: 'cancel', errors, outside });
      await page.click('[data-action="settle-share"]');
      await page.waitForFunction(() => document.querySelector('[data-slot="settle-share-status"]').textContent.trim());
      const r = await page.evaluate(() => ({ copied: window.__copied.length, status: document.querySelector('[data-slot="settle-share-status"]').textContent }));
      check('TB3 cancel: nothing copied', r.copied === 0 && r.status === 'השיתוף בוטל.', JSON.stringify(r));
      await ctx.close();
    }
    {
      const sb = await createFakeSupabase();
      sb.fake.addUser({ email: 'owner-a@example.com', password: PASS, display_name: 'Sample A', status: 'approved' });
      const ctx = await newContext(browser, sb, { seed: await richState() });
      const page = await openSettings(ctx, base, (p) => {
        p.on('pageerror', (e) => errors.push(e.message));
        p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errors.push(m.text()); });
        p.on('request', (r) => { const u = r.url(); if (!u.startsWith(base) && !u.startsWith(PROJECT) && !/^(data|blob):/.test(u)) outside.push(u); });
      });
      const hiddenOut = await page.isHidden('[data-cloud="sync-now"]');
      await signInAndMove(page, 'owner-a@example.com');
      await page.waitForSelector('[data-cloud="sync-now"]:not([hidden])');
      const before = sb.log.length;
      await page.click('[data-cloud="sync-now"]');
      await page.waitForFunction(() => document.querySelector('[data-slot="cloud-pill-text"]').textContent === 'מסונכרן' && !document.querySelector('[data-cloud="sync-now"]').hidden, null, { timeout: 15000 });
      const after = sb.log.length;
      check('TB4 sync now: hidden signed out, shown when synced, runs a sync', hiddenOut && after > before, `hidden signed out ${hiddenOut}, calls ${before} -> ${after}`);
      if (SHOTS) {
        await page.evaluate(() => document.querySelector('[data-slot="cloud-card"]').scrollIntoView({ block: 'start' }));
        await page.screenshot({ path: path.join(OUT, 'sync-now-light-390.png') });
      }
      await ctx.close();
    }
    check('TB5 no console errors, nothing outside', errors.length === 0 && outside.length === 0, [...errors, ...outside].slice(0, 3).join(' | ') || 'none');
  } finally {
    await browser.close(); server.kill();
  }
  const failed = results.filter((r) => !r.ok).length;
  fs.writeFileSync(path.join(OUT, `run${RUN}.txt`), results.map((r) => `${r.ok ? 'PASS' : 'FAIL'} ${r.id}`).join('\n') + '\n');
  console.log(failed ? `FAIL ${failed}/${results.length}` : `PASS all ${results.length}`);
  process.exit(failed ? 1 : 0);
})();
