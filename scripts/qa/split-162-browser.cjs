// 1.6.2 PR 3: what is not in the balances, and the warning before deleting, in the real app (Chromium). Sample data only (rule 16).
// EX1 "not in the balances" lists the planned and the committed split expenses, each with its reason
// EX2 its "edit" button opens that expense
// EX3 marking the committed one "paid" moves it out of the list and into the balances (the badges change)
// EX4 deleting a counted split expense that a recorded repayment was based on: the warning shows, and the dialog names it
// EX5 deleting a split expense with no repayment based on it (planned): no warning
// EX6 no console errors; screenshots (QA_OUT) at 390 and 1440, light and dark
// Usage: QA_OUT=<dir> RUN=<n> node scripts/qa/split-162-browser.cjs
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { sampleState } = require('./lib/sample-trip.cjs');
const { startServer } = require('./lib/cloud-owner.cjs');

const OUT = process.env.QA_OUT || '/tmp/split-162';
const RUN = process.env.RUN || '1';
const SHOTS = process.env.SHOTS !== '0';
const PORT = 8320 + Number(RUN);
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
const excluded = (page) => page.$$eval('[data-slot="split-excluded"]:not([hidden]) .split-excluded-item', (ls) => ls.map((l) => ({ kind: l.dataset.kind, text: l.querySelector('span').textContent, id: l.querySelector('button')?.dataset.id })));
const badges = (page) => page.$$eval('.acct-list .acct', (ls) => ls.map((l) => `${l.dataset.id}:${l.querySelector('.acct-bal').textContent}`));

(async () => {
  const srv = await startServer(PORT);
  BASE = srv.base;
  const browser = await chromium.launch();
  const errors = [];
  try {
    const { ctx, page } = await open(browser, { errors });
    const ex1 = (await excluded(page)).map((x) => ({ ...x, text: clean(x.text) }));
    const want = [
      { kind: 'planned', text: 'סיור לדוגמה 300 ₪: מתוכנן. הוצאה מתוכננת לא נכנסת לחלוקה.', id: 'e4' },
      { kind: 'committed', text: 'טיסה לדוגמה 1,500 ₪: התחייבות עתידית. תיכנס ליתרות כשתסמנו אותה "שולם".', id: 'e5' },
    ];
    const title = await page.$eval('[data-slot="split-excluded"] h3', (h) => h.textContent).catch(() => '');
    check('EX1', title === 'לא נכלל ביתרות' && JSON.stringify(ex1) === JSON.stringify(want), `${title} ${JSON.stringify(ex1)}`);
    if (SHOTS) {
      await page.evaluate(() => document.querySelector('[data-slot="split-excluded"]').scrollIntoView({ block: 'center' }));
      await page.screenshot({ path: path.join(OUT, `ex1-390-run${RUN}.png`) });
    }
    const before = (await badges(page)).map(clean);
    // EX2 + EX3: open the committed one from the list, mark it paid
    await page.click('[data-slot="split-excluded"] button[data-id="e5"]');
    await page.waitForSelector('#dlg-expense[open]');
    const desc = await page.$eval('#dlg-expense [name="description"]', (i) => i.value).catch(() => '');
    check('EX2', desc === 'טיסה לדוגמה', `the edit form opened on "${desc}"`);
    await page.selectOption('#dlg-expense [name="status"]', 'paid');
    await page.click('#dlg-expense button[type="submit"]');
    await page.waitForFunction(() => !document.querySelector('#dlg-expense').open);
    await page.waitForFunction(() => document.querySelectorAll('[data-slot="split-excluded"] .split-excluded-item').length === 1);
    const ex3 = await excluded(page);
    const after = (await badges(page)).map(clean);
    const wantAfter = ['pa:מגיע לו 1,266.66 ₪', 'pb:חייב 593.33 ₪', 'pc:חייב 673.33 ₪'];
    check('EX3', ex3.length === 1 && ex3[0].id === 'e4' && JSON.stringify(after) === JSON.stringify(wantAfter) && JSON.stringify(before) !== JSON.stringify(after), `list=${ex3.map((x) => x.id)} before=${JSON.stringify(before)} after=${JSON.stringify(after)}`);
    // EX4: delete the hotel (counted, pb repaid pa) -> the warning
    await page.click('#panel-money [data-action="expense-delete"][data-id="e1"]');
    await page.waitForSelector('#dlg-expense-delete[open]');
    const w4 = await page.evaluate(() => { const w = document.querySelector('[data-slot="expense-delete-warn"]'); return { shown: !w.hidden && w.offsetHeight > 0, text: w.textContent.trim(), described: document.querySelector('#dlg-expense-delete').getAttribute('aria-describedby') }; });
    check('EX4', w4.shown && w4.text === 'ההחזרים שנרשמו נשארים, והיתרות ישתנו.' && w4.described.includes('dlg-expense-delete-warn'), JSON.stringify(w4));
    if (SHOTS) await page.screenshot({ path: path.join(OUT, `ex4-delete-warn-390-run${RUN}.png`) });
    await page.click('#dlg-expense-delete [data-close]');
    await page.waitForFunction(() => !document.querySelector('#dlg-expense-delete').open);
    // EX5: delete the planned tour -> no warning
    await page.click('#panel-money [data-action="expense-delete"][data-id="e4"]');
    await page.waitForSelector('#dlg-expense-delete[open]');
    const w5 = await page.evaluate(() => document.querySelector('[data-slot="expense-delete-warn"]').hidden);
    check('EX5', w5 === true, `warning hidden=${w5}`);
    await page.click('#dlg-expense-delete [data-close]');
    await ctx.close();
    if (SHOTS) {
      for (const [w, h] of [[390, 844], [1440, 900]]) for (const scheme of ['light', 'dark']) {
        const s = await open(browser, { viewport: { width: w, height: h }, scheme, errors });
        await s.page.evaluate(() => document.querySelector('[data-slot="split-excluded"]').scrollIntoView({ block: 'center' }));
        await s.page.waitForTimeout(300);
        await s.page.screenshot({ path: path.join(OUT, `excluded-${w}-${scheme}-run${RUN}.png`) });
        await s.ctx.close();
      }
    }
    check('EX6', errors.length === 0, errors.length ? errors.join(' | ') : 'no console errors');
  } catch (e) {
    check('SCRIPT', false, e.stack);
  } finally {
    await browser.close();
    srv.server.kill();
    fs.writeFileSync(path.join(OUT, `split-162-run${RUN}.json`), JSON.stringify(results, null, 2));
    const failed = results.filter((r) => !r.ok).length;
    console.log(`${results.length - failed}/${results.length} PASS`);
    process.exit(failed ? 1 : 0);
  }
})();
