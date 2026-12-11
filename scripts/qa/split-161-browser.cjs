// 1.6.1 PR 2: balance by participant and "how it is worked out", in the real app (Chromium). Sample data only (rule 16).
// AC1 each participant: the balance in words on the badge (the plan's worked example, exactly)
// AC2 the line under it: paid, their share, repayments
// AC3 "how it is worked out" opens from the keyboard: one row per expense and repayment, and the sum row
// AC4 the moves are the same as before (pc>pa 173.33, pb>pa 93.33)
// AC5 after a repayment is recorded the fold stays open and the numbers follow
// AC6 the table has a caption and header cells; the fold has a name per participant
// AC7 no console errors; screenshots (QA_OUT) at 390 and 1440, light and dark
// Usage: QA_OUT=<dir> RUN=<n> node scripts/qa/split-161-browser.cjs
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { sampleState } = require('./lib/sample-trip.cjs');
const { startServer } = require('./lib/cloud-owner.cjs');

const OUT = process.env.QA_OUT || '/tmp/split-161';
const RUN = process.env.RUN || '1';
const SHOTS = process.env.SHOTS !== '0';
const PORT = 8310 + Number(RUN);
fs.mkdirSync(OUT, { recursive: true });

const ex = (id, description, minor, status, paidBy, more = {}) => ({ id, amountMinor: minor, currency: 'ILS', rate: 1, baseMinor: minor, category: 'food', date: '2030-12-22', destinationId: null, description, note: '', method: 'card', status, paidBy, ...more });
async function seed() {
  const state = await sampleState();
  const trip = state.trips[state.activeTripId];
  trip.people = [{ id: 'pa', name: "משתתף א'" }, { id: 'pb', name: "משתתף ב'" }, { id: 'pc', name: "משתתף ג'" }];
  trip.expenses = [
    ex('e1', 'מלון לדוגמה', 90000, 'paid', 'pa', { sharedBy: ['pa', 'pb', 'pc'] }),
    ex('e2', 'ארוחה לדוגמה', 10000, 'paid', 'pb', { sharedBy: ['pa', 'pb', 'pc'] }),
    ex('e3', 'מונית לדוגמה', 20000, 'paid', 'pc', { split: { mode: 'percent', shares: { pa: 5000, pb: 3000, pc: 2000 } } }),
    ex('e4', 'סיור לדוגמה', 30000, 'planned', 'pa', { sharedBy: ['pa', 'pb', 'pc'] }),
    ex('e5', 'טיסה לדוגמה', 150000, 'committed', 'pa', { sharedBy: ['pa', 'pb', 'pc'] }),
  ];
  trip.repayments = [{ id: 'r1', from: 'pb', to: 'pa', minor: 20000, date: '2030-12-23' }];
  return state;
}

let BASE;
const results = [];
const check = (id, ok, detail) => { results.push({ id, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${id}: ${detail}`); };
const clean = (s) => s.replace(/[‎‏⁦-⁩]/g, '').replace(/\s+/g, ' ').trim();

async function open(browser, { viewport = { width: 390, height: 844 }, scheme = 'light', errors }) {
  const ctx = await browser.newContext({ viewport, colorScheme: scheme, serviceWorkers: 'block' });
  const s = JSON.stringify(await seed());
  await ctx.addInitScript((x) => { if (!sessionStorage.getItem('qa-seeded')) localStorage.setItem('tisa:v1', x); sessionStorage.setItem('qa-seeded', '1'); }, s);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${BASE}#/money`);
  await page.waitForFunction(() => document.querySelector('[data-slot="version-app"]')?.textContent.trim());
  await page.waitForSelector('#panel-money:not([hidden])');
  await page.evaluate(() => { document.querySelector('[data-slot="split-fold"]').open = true; });
  await page.waitForSelector('.acct-list .acct');
  return { ctx, page };
}
const accounts = (page) => page.$$eval('.acct-list .acct', (ls) => ls.map((l) => ({ id: l.dataset.id, badge: l.querySelector('.acct-bal').textContent, line: l.querySelector('.acct-line').textContent })));
const moves = (page) => page.$$eval('[data-slot="settle"] [data-action="repay"]', (bs) => bs.map((b) => `${b.dataset.from}>${b.dataset.to}:${b.dataset.minor}`).join(' '));

(async () => {
  const srv = await startServer(PORT);
  BASE = srv.base;
  const browser = await chromium.launch();
  const errors = [];
  try {
    const { ctx, page } = await open(browser, { errors });
    const acc = (await accounts(page)).map((a) => ({ ...a, badge: clean(a.badge), line: clean(a.line) }));
    const want = { pa: 'מגיע לו 266.66 ₪', pb: 'חייב 93.33 ₪', pc: 'חייב 173.33 ₪' };
    check('AC1', acc.length === 3 && acc.every((a) => a.badge === want[a.id]), JSON.stringify(acc.map((a) => [a.id, a.badge]), null, 0));
    const lines = Object.fromEntries(acc.map((a) => [a.id, a.line]));
    check('AC2', lines.pa === 'שילם 900 ₪, החלק שלו 433.34 ₪, קיבל החזר 200 ₪' && lines.pb === 'שילם 100 ₪, החלק שלו 393.33 ₪, שילם החזר 200 ₪' && lines.pc === 'שילם 200 ₪, החלק שלו 373.33 ₪', JSON.stringify(lines));
    await page.focus('.acct[data-id="pa"] .acct-how > summary');
    await page.keyboard.press('Enter');
    await page.waitForSelector('.acct[data-id="pa"] .acct-how[open]');
    const rows = (await page.$$eval('.acct[data-id="pa"] .acct-table tbody tr', (trs) => trs.map((tr) => [...tr.children].map((c) => c.textContent)))).map((r) => r.map(clean));
    const wantRows = [['מלון לדוגמה', '900 ₪', '300 ₪'], ['ארוחה לדוגמה', '–', '33.34 ₪'], ['מונית לדוגמה', '–', '100 ₪'], ["החזר ממשתתף ב'", 'קיבל החזר 200 ₪'], ['יתרה', '900 ₪ − 433.34 ₪ − 200 ₪ = מגיע לו 266.66 ₪']];
    check('AC3', JSON.stringify(rows) === JSON.stringify(wantRows), JSON.stringify(rows));
    if (SHOTS) await page.screenshot({ path: path.join(OUT, `ac3-open-390-run${RUN}.png`) });
    check('AC4', (await moves(page)) === 'pc>pa:17333 pb>pa:9333', await moves(page));
    // record "pc pays pa 173.33" from the moves; the open fold stays open and the numbers follow
    await page.click('[data-slot="settle"] [data-action="repay"][data-from="pc"]');
    await page.waitForSelector('#dlg-confirm[open]');
    await page.click('[data-action="confirm-yes"]');
    await page.waitForFunction(() => document.querySelector('.acct[data-id="pc"] .acct-bal')?.textContent.includes('מאוזן'));
    const after = (await accounts(page)).map((a) => [a.id, clean(a.badge)]);
    const stillOpen = await page.$('.acct[data-id="pa"] .acct-how[open]');
    check('AC5', !!stillOpen && JSON.stringify(after) === JSON.stringify([['pa', 'מגיע לו 93.33 ₪'], ['pb', 'חייב 93.33 ₪'], ['pc', 'מאוזן']]) && (await moves(page)) === 'pb>pa:9333', `open=${!!stillOpen} ${JSON.stringify(after)} moves=${await moves(page)}`);
    const a11y = await page.evaluate(() => {
      const t = document.querySelector('.acct[data-id="pa"] .acct-table');
      return { caption: t.querySelector('caption')?.textContent, cols: [...t.querySelectorAll('thead th[scope="col"]')].length, rowHeads: [...t.querySelectorAll('tbody th[scope="row"]')].length,
        names: [...document.querySelectorAll('.acct-how > summary')].map((s) => s.getAttribute('aria-label')) };
    });
    check('AC6', a11y.caption === "החשבון של משתתף א'" && a11y.cols === 3 && a11y.rowHeads === 6 && a11y.names.length === 3 && new Set(a11y.names).size === 3, JSON.stringify(a11y));
    await ctx.close();
    if (SHOTS) {
      for (const [w, h] of [[390, 844], [1440, 900]]) for (const scheme of ['light', 'dark']) {
        const s = await open(browser, { viewport: { width: w, height: h }, scheme, errors });
        await s.page.evaluate(() => { document.querySelector('.acct[data-id="pa"] .acct-how').open = true; document.querySelector('.acct-list').previousElementSibling.scrollIntoView({ block: 'start' }); });
        await s.page.waitForTimeout(300);
        await s.page.screenshot({ path: path.join(OUT, `acct-${w}-${scheme}-run${RUN}.png`) });
        await s.ctx.close();
      }
    }
    check('AC7', errors.length === 0, errors.length ? errors.join(' | ') : 'no console errors');
  } catch (e) {
    check('SCRIPT', false, e.stack);
  } finally {
    await browser.close();
    srv.server.kill();
    fs.writeFileSync(path.join(OUT, `split-161-run${RUN}.json`), JSON.stringify(results, null, 2));
    const failed = results.filter((r) => !r.ok).length;
    console.log(`${results.length - failed}/${results.length} PASS`);
    process.exit(failed ? 1 : 0);
  }
})();
