// 1.6.3 PR 4: on a member's phone, adding a price to a flight whose expense is already shared does not add a second
// expense, and says why. In the real app (Chromium). Sample data only (rule 16). Two-phone sync is in Node
// (tests/flight-dup-163.test.js); here the phone holds what a member gets from the cloud: the flight without its
// price (personal) and the shared expense under its transferId.
// FD1 the flight is saved with the price; the toast says the budget already has a shared expense
// FD2 still one expense for the flight; the balances do not move
// FD3 the flight card keeps the price this member entered
// FD4 no console errors; screenshot (QA_OUT) at 390
// Usage: QA_OUT=<dir> RUN=<n> node scripts/qa/flight-dup-163-browser.cjs
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { sampleState } = require('./lib/sample-trip.cjs');
const { startServer } = require('./lib/cloud-owner.cjs');

const OUT = process.env.QA_OUT || '/tmp/flight-dup-163';
const RUN = process.env.RUN || '1';
const SHOTS = process.env.SHOTS !== '0';
const PORT = 8330 + Number(RUN);
fs.mkdirSync(OUT, { recursive: true });

async function seed() {
  const state = await sampleState();
  const trip = state.trips[state.activeTripId];
  trip.people = [{ id: 'pa', name: "משתתף א'" }, { id: 'pb', name: "משתתף ב'" }];
  trip.transfers = [{ id: 'f1', kind: 'flight', from: 'נקודה א', to: 'נקודה ב', date: '2030-12-20', time: '10:00', company: '', link: '', flightNo: 'XX1', ticket: 'oneway' }];
  trip.expenses = [{ id: 'e1', amountMinor: 100000, currency: 'ILS', rate: 1, baseMinor: 100000, category: 'flight', date: '2030-12-20', destinationId: null, description: 'נקודה א – נקודה ב', note: '', method: 'card', status: 'paid', paidBy: 'pa', sharedBy: ['pa', 'pb'], transferId: 'f1' }];
  trip.repayments = [];
  return state;
}

const results = [];
const check = (id, ok, detail) => { results.push({ id, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${id}: ${detail}`); };
const stored = (page) => page.evaluate(() => { const s = JSON.parse(localStorage.getItem('tisa:v1')); const t = s.trips[s.activeTripId]; return { expenses: t.expenses.filter((e) => e.transferId === 'f1').map((e) => e.id), flight: t.transfers.find((x) => x.id === 'f1') }; });

(async () => {
  const srv = await startServer(PORT);
  const browser = await chromium.launch();
  const errors = [];
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
    const s = JSON.stringify(await seed());
    await ctx.addInitScript((x) => { if (!sessionStorage.getItem('qa-seeded')) localStorage.setItem('tisa:v1', x); sessionStorage.setItem('qa-seeded', '1'); }, s);
    const page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(e.message));
    await page.goto(`${srv.base}#/money`);
    await page.waitForFunction(() => document.querySelector('[data-slot="version-app"]')?.textContent.trim());
    await page.waitForSelector('#panel-money:not([hidden])');
    await page.evaluate(() => { document.querySelector('[data-slot="split-fold"]').open = true; });
    const settle = () => page.$$eval('[data-slot="settle"] [data-action="repay"]', (bs) => bs.map((b) => `${b.dataset.from}>${b.dataset.to}:${b.dataset.minor}`).join(' '));
    const before = await settle();
    await page.goto(`${srv.base}#/transfers`);
    await page.waitForSelector('#panel-transfers:not([hidden])');
    await page.click('#panel-transfers [data-action="transfer-edit"][data-id="f1"]');
    const form = 'dialog[open] [data-form="transfer"]';
    await page.waitForSelector(form);
    await page.fill(`${form} [name="price"]`, '1000');
    await page.selectOption(`${form} [name="currency"]`, 'ILS'); // the currency is personal too: this member picks it
    await page.selectOption(`${form} [name="status"]`, 'paid');
    await page.click(`${form} [type="submit"]`);
    await page.waitForFunction(() => !document.querySelector('dialog[open] [data-form="transfer"]'), null, { timeout: 5000 })
      .catch(async () => { throw new Error(`form stayed open: ${await page.$eval(`${form} .form-error`, (n) => n.textContent).catch(() => '?')} ${JSON.stringify(await page.$$eval(`${form} [aria-invalid="true"]`, (ns) => ns.map((n) => n.name)))}`); });
    await page.waitForFunction(() => document.querySelector('[data-slot="toast"]')?.textContent.includes('הוצאה משותפת'), null, { timeout: 3000 }).catch(() => {});
    const said = await page.$eval('[data-slot="toast"]', (n) => n.textContent.trim());
    check('FD1', said === 'נשמר. כבר יש בתקציב הוצאה משותפת על זה, אז המחיר לא נוסף שוב.', `toast: "${said}"`);
    if (SHOTS) await page.screenshot({ path: path.join(OUT, `fd1-toast-390-run${RUN}.png`) });
    const st = await stored(page);
    await page.goto(`${srv.base}#/money`);
    await page.waitForSelector('#panel-money:not([hidden])');
    await page.evaluate(() => { document.querySelector('[data-slot="split-fold"]').open = true; });
    const after = await settle();
    check('FD2', JSON.stringify(st.expenses) === '["e1"]' && before === 'pb>pa:50000' && after === before, `expenses for the flight ${JSON.stringify(st.expenses)}, moves ${before} -> ${after}`);
    check('FD3', st.flight.priceMinor === 100000 && (st.flight.expenseId ?? null) === null, `flight price ${st.flight.priceMinor}, linked ${st.flight.expenseId ?? null}`);
    await ctx.close();
    check('FD4', errors.length === 0, errors.length ? errors.join(' | ') : 'no console errors');
  } catch (e) {
    check('SCRIPT', false, e.stack);
  } finally {
    await browser.close();
    srv.server.kill();
    fs.writeFileSync(path.join(OUT, `flight-dup-163-run${RUN}.json`), JSON.stringify(results, null, 2));
    const failed = results.filter((r) => !r.ok).length;
    console.log(`${results.length - failed}/${results.length} PASS`);
    process.exit(failed ? 1 : 0);
  }
})();
