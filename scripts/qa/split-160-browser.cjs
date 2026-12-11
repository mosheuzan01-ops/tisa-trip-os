// 1.6.0 PR 1: split correctness in the real app (Chromium, 390px phone). Sample data only (rule 16).
// SP1 removing a participant with history keeps the balances and marks them removed; "back to the trip" undoes it.
// SP2 a participant deleted by older data: the items are listed with a reason, restored with the SAME id, no duplicate.
// SP3 an amount split that no longer matches the price is listed, tagged on the expense, and "split again" opens it.
// SP4 a flight whose expense is split by amounts refuses a currency change, with a message on the currency field.
// SP5 no console errors; screenshots (QA_OUT) at 390 and 1440, light and dark.
// Usage: QA_OUT=<dir> RUN=<n> node scripts/qa/split-160-browser.cjs
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const { sampleState } = require('./lib/sample-trip.cjs');
const { startServer, ROOT } = require('./lib/cloud-owner.cjs');

const OUT = process.env.QA_OUT || '/tmp/split-160';
const RUN = process.env.RUN || '1';
const SHOTS = process.env.SHOTS !== '0';
const PORT = 8300 + Number(RUN);
const mod = (p) => import(pathToFileURL(path.join(ROOT, p)).href);
fs.mkdirSync(OUT, { recursive: true });

const A = { id: 'pa', name: "משתתף א'" };
const B = { id: 'pb', name: "משתתף ב'" };
const C = { id: 'pc', name: "משתתף ג'" };
const ex = (id, minor, paidBy, more = {}) => ({ id, amountMinor: minor, currency: 'ILS', rate: 1, baseMinor: minor, category: 'food', date: '2030-12-22', destinationId: null, description: id, note: '', method: 'card', status: 'paid', paidBy, ...more });

async function seed(kind) {
  const state = await sampleState();
  const trip = state.trips[state.activeTripId];
  trip.people = [A, B, C].map((p) => ({ ...p }));
  trip.expenses = [
    ex('מלון לדוגמה', 90000, 'pa', { sharedBy: ['pa', 'pb', 'pc'] }),
    ex('ארוחה לדוגמה', 10000, 'pb', { sharedBy: ['pa', 'pb', 'pc'] }),
    ex('מונית לדוגמה', 20000, 'pc', { split: { mode: 'percent', shares: { pa: 5000, pb: 3000, pc: 2000 } } }),
  ];
  trip.repayments = [{ id: 'r1', from: 'pb', to: 'pa', minor: 20000, date: '2030-12-23' }];
  if (kind === 'legacy') trip.people = trip.people.filter((p) => p.id !== 'pc'); // what 1.5.1 left after a delete
  if (kind === 'gap') trip.expenses.push(ex('סיור לדוגמה', 100000, 'pa', { split: { mode: 'amount', shares: { pa: 70000, pb: 20000 } } }));
  if (kind === 'flight') {
    const { saveTransfer } = await mod('src/js/core/transfers.js');
    const input = { kind: 'flight', from: 'נקודה א', to: 'נקודה ב', date: '2030-12-21', time: '', arrDate: '', arrTime: '', company: '', flightNo: '', ref: '', link: '', note: '', status: 'booked', ticket: 'oneway', seat: '', seatPrice: '', price: '1000', currency: 'ILS' };
    let n = 0;
    const next = saveTransfer(trip, input, null, trip.rates ?? {}, () => `f-${++n}`);
    trip.transfers = next.transfers;
    trip.expenses = next.expenses;
    const fx = trip.expenses.find((e) => e.id === trip.transfers[0].expenseId);
    Object.assign(fx, { status: 'paid', paidBy: 'pa', split: { mode: 'amount', shares: { pa: 70000, pb: 30000 } } });
    delete fx.sharedBy;
  }
  return state;
}

async function open(browser, kind, { viewport = { width: 390, height: 844 }, scheme = 'light', errors }) {
  const ctx = await browser.newContext({ viewport, colorScheme: scheme, serviceWorkers: 'block' });
  const s = JSON.stringify(await seed(kind));
  await ctx.addInitScript((x) => { if (!sessionStorage.getItem('qa-seeded')) localStorage.setItem('tisa:v1', x); sessionStorage.setItem('qa-seeded', '1'); }, s);
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${kind}: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`${kind}: ${e.message}`));
  await page.goto(`${BASE}#/money`);
  await page.waitForFunction(() => document.querySelector('[data-slot="version-app"]')?.textContent.trim());
  await page.waitForSelector('#panel-money:not([hidden])');
  await page.evaluate(() => { document.querySelector('[data-slot="split-fold"]').open = true; });
  return { ctx, page };
}

// The amounts of each move (who pays whom by id, and how much), so a name marked "(removed)" is not a change.
const settleText = (page) => page.$$eval('[data-slot="settle"] [data-action="repay"]', (bs) => bs.map((b) => `${b.dataset.from}>${b.dataset.to}:${b.dataset.minor}`).join(' '));
const peopleRows = (page) => page.$$eval('[data-slot="people"] li', (ls) => ls.map((l) => ({ id: l.querySelector('[data-id]')?.dataset.id, removed: l.classList.contains('is-removed'), text: l.textContent.trim() })));
const toast = (page) => page.waitForFunction(() => document.querySelector('.toast, [data-slot="toast"]')?.textContent.trim()).then(() => page.$eval('.toast, [data-slot="toast"]', (n) => n.textContent.trim())).catch(() => '');

let BASE;
const results = [];
const check = (id, ok, detail) => { results.push({ id, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${id}: ${detail}`); };

(async () => {
  const srv = await startServer(PORT);
  BASE = srv.base;
  const browser = await chromium.launch();
  const errors = [];
  try {
    // SP1
    {
      const { ctx, page } = await open(browser, 'base', { errors });
      const before = await settleText(page);
      await page.click('[data-slot="people"] [data-action="person-delete"][data-id="pc"]');
      await page.waitForSelector('#dlg-person-delete[open]');
      const text = await page.$eval('[data-slot="person-delete-text"]', (n) => n.textContent);
      await page.click('[data-action="person-delete-confirm"]');
      await page.waitForFunction(() => document.querySelector('[data-slot="people"] li.is-removed'));
      const rows = await peopleRows(page);
      const after = await settleText(page);
      check('SP1-a', /3 הוצאות/.test(text) && /חייב/.test(text), `confirm text names the history and balance: "${text}"`);
      check('SP1-b', rows.length === 3 && rows.find((r) => r.id === 'pc')?.removed, `3 rows, ג' marked removed: ${JSON.stringify(rows.map((r) => [r.id, r.removed]))}`);
      check('SP1-c', before === after, `settle unchanged: "${after}"`);
      const sub = await page.$eval('[data-slot="split-sub"]', (n) => n.textContent);
      check('SP1-d', /2/.test(sub), `active count: "${sub}"`);
      if (SHOTS) await page.screenshot({ path: path.join(OUT, `sp1-removed-390-light-run${RUN}.png`) });
      // Editing an expense that a removed participant is on keeps them on it (criterion 9), and adds no one.
      const stored = () => page.evaluate(() => { const s = JSON.parse(localStorage.getItem('tisa:v1')); return s.trips[s.activeTripId].expenses.find((e) => e.id === 'מלון לדוגמה').sharedBy; });
      await page.click('[data-slot="exp-list"] [data-action="expense-edit"][data-id="מלון לדוגמה"], [data-slot="exp-list"] [data-id="מלון לדוגמה"] [data-action="expense-edit"]');
      await page.waitForSelector('#dlg-expense[open]');
      await page.click('#dlg-expense [data-form="expense"] [type="submit"]');
      await page.waitForFunction(() => !document.querySelector('#dlg-expense').open);
      const kept = await stored();
      check('SP1-f', JSON.stringify(kept) === JSON.stringify(['pa', 'pb', 'pc']), `editing keeps the removed participant on the expense: ${JSON.stringify(kept)}`);
      const fresh = await page.evaluate(() => { document.querySelector('#panel-money [data-action="expense-add"]').click(); return [...document.querySelectorAll('#dlg-expense .split-check input')].map((i) => [i.value, i.checked]); });
      await page.keyboard.press('Escape');
      check('SP1-g', fresh.length === 2 && !fresh.some(([v]) => v === 'pc'), `a new expense offers only active people: ${JSON.stringify(fresh)}`);
      await page.click('[data-slot="people"] [data-action="person-unremove"][data-id="pc"]');
      await page.waitForFunction(() => !document.querySelector('[data-slot="people"] li.is-removed'));
      check('SP1-e', (await settleText(page)) === before, 'back to the trip: no removed mark, settle unchanged');
      // One active participant reads "משתתף אחד", never "1 משתתפים" (owner, 2026-12-11).
      for (const id of ['pb', 'pc']) {
        await page.click(`[data-slot="people"] [data-action="person-delete"][data-id="${id}"]`);
        await page.waitForSelector('#dlg-person-delete[open]');
        await page.click('[data-action="person-delete-confirm"]');
        await page.waitForFunction((x) => document.querySelector(`[data-slot="people"] [data-action="person-unremove"][data-id="${x}"]`), id);
      }
      const one = await page.$eval('[data-slot="split-sub"]', (n) => n.textContent.trim());
      await page.click('[data-slot="people"] [data-action="person-unremove"][data-id="pb"]');
      await page.waitForFunction(() => document.querySelector('[data-slot="split-sub"]').textContent.trim() !== '');
      const two = await page.$eval('[data-slot="split-sub"]', (n) => n.textContent.trim());
      check('SP1-h', one === 'משתתף אחד' && two === '2 משתתפים', `one active: "${one}", two active: "${two}"`);
      await ctx.close();
    }
    // SP2
    {
      const { ctx, page } = await open(browser, 'legacy', { errors });
      await page.waitForSelector('[data-slot="split-issues"]:not([hidden])');
      const items = await page.$$eval('[data-slot="split-issues"] li', (ls) => ls.map((l) => l.textContent.replace(/\s+/g, ' ').trim()));
      check('SP2-a', items.length >= 4 && items.some((x) => /משתתף שנמחק: מופיע ב-3 הוצאות וב-0 החזרים/.test(x)), `listed with reasons: ${JSON.stringify(items)}`);
      const tags = await page.$$eval('[data-slot="exp-list"] .exp-issue', (b) => b.length);
      check('SP2-b', tags === 3, `3 expenses tagged "not counted": ${tags}`);
      if (SHOTS) await page.screenshot({ path: path.join(OUT, `sp2-issues-390-light-run${RUN}.png`) });
      await page.click('[data-slot="split-issues"] [data-action="person-restore"][data-id="pc"]');
      await page.waitForSelector('#dlg-person-restore[open]');
      await page.fill('[data-form="person-restore"] [name="name"]', "משתתף א'");
      await page.click('[data-form="person-restore"] [type="submit"]');
      const err = await page.$eval('#person-restore-error', (n) => n.textContent);
      check('SP2-c', /כבר/.test(err) || err.length > 0, `a taken name is refused: "${err}"`);
      await page.fill('[data-form="person-restore"] [name="name"]', "משתתף ג'");
      await page.click('[data-form="person-restore"] [type="submit"]');
      await page.waitForFunction(() => !document.querySelector('#dlg-person-restore').open);
      await page.waitForFunction(() => document.querySelector('[data-slot="split-issues"]').hidden);
      const rows = await peopleRows(page);
      const ids = rows.map((r) => r.id);
      check('SP2-d', ids.length === 3 && new Set(ids).size === 3 && ids.includes('pc'), `restored with the same id, no duplicate: ${JSON.stringify(ids)}`);
      const stored = await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('tisa:v1')); return s.trips[s.activeTripId].people.map((p) => p.id); });
      check('SP2-e', JSON.stringify(stored) === JSON.stringify(['pa', 'pb', 'pc']), `stored: ${JSON.stringify(stored)}`);
      await ctx.close();
    }
    // SP3
    {
      const { ctx, page } = await open(browser, 'gap', { errors });
      await page.waitForSelector('[data-slot="split-issues"]:not([hidden])');
      const item = await page.$eval('[data-slot="split-issues"] li[data-reason="amountMismatch"]', (l) => l.textContent.replace(/\s+/g, ' ').trim());
      check('SP3-a', /חסרים/.test(item), `reason with the gap: "${item}"`);
      await page.click('[data-slot="exp-list"] .exp-issue');
      await page.waitForFunction(() => document.activeElement?.id === 'split-issues-title');
      check('SP3-b', true, 'the tag moves focus to the list');
      await page.click('[data-slot="split-issues"] li[data-reason="amountMismatch"] [data-action="expense-edit"]');
      await page.waitForSelector('#dlg-expense[open], dialog[open] [data-form="expense"]');
      const mode = await page.evaluate(() => document.querySelector('dialog[open] [data-form="expense"]')?.querySelector('.split-box')?.dataset.mode ?? '');
      check('SP3-c', mode === 'amount', `"split again" opens the expense with its amount split: mode=${mode}`);
      await ctx.close();
    }
    // SP4
    {
      const { ctx, page } = await open(browser, 'flight', { errors });
      const movesWithFlight = await settleText(page); // the flight split 700 / 300 counts before the change
      await page.goto(`${BASE}#/transfers`);
      await page.waitForSelector('#panel-transfers:not([hidden])');
      await page.click('#panel-transfers [data-action="transfer-edit"]');
      await page.waitForSelector('dialog[open] [data-form="transfer"]');
      const form = 'dialog[open] [data-form="transfer"]';
      const other = await page.$eval(`${form} [name="currency"]`, (s) => [...s.options].map((o) => o.value).find((v) => v !== s.value));
      await page.selectOption(`${form} [name="currency"]`, other);
      await page.click(`${form} [type="submit"]`);
      const err = await page.$eval(`${form} .form-error`, (n) => n.textContent);
      const inv = await page.$eval(`${form} [name="currency"]`, (n) => n.getAttribute('aria-invalid'));
      const stillOpen = await page.$(`${form}`);
      check('SP4-a', /חלוקה לפי סכומים/.test(err) && inv === 'true' && stillOpen, `refused: "${err}", currency aria-invalid=${inv}`);
      const cur = await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('tisa:v1')); const t = s.trips[s.activeTripId]; return t.expenses.find((e) => e.id === t.transfers[0].expenseId).currency; });
      check('SP4-b', cur === 'ILS', `stored currency unchanged: ${cur}`);
      if (SHOTS) await page.screenshot({ path: path.join(OUT, `sp4-flight-390-light-run${RUN}.png`) });
      // A price change alone is saved; the split by amounts keeps its amounts, says so, and is listed with the gap.
      await page.selectOption(`${form} [name="currency"]`, 'ILS');
      await page.fill(`${form} [name="price"]`, '1200');
      await page.click(`${form} [type="submit"]`);
      await page.waitForFunction(() => !document.querySelector('dialog[open] [data-form="transfer"]'));
      await page.waitForFunction(() => document.querySelector('[data-slot="toast"]')?.textContent.includes('החלוקה לפי סכומים'), null, { timeout: 3000 }).catch(() => {});
      const said = await page.$eval('[data-slot="toast"]', (n) => n.textContent.trim());
      const savedExp = await page.evaluate(() => { const s = JSON.parse(localStorage.getItem('tisa:v1')); const t = s.trips[s.activeTripId]; return t.expenses.find((e) => e.id === t.transfers[0].expenseId); });
      check('SP4-c', /כבר לא תואמת למחיר/.test(said) && savedExp.amountMinor === 120000 && savedExp.split.shares.pa === 70000 && savedExp.split.shares.pb === 30000,
        `price saved, amounts kept (${JSON.stringify(savedExp.split.shares)}, ${savedExp.amountMinor}), toast: "${said}"`);
      await page.goto(`${BASE}#/money`);
      await page.waitForSelector('#panel-money:not([hidden])');
      await page.evaluate(() => { document.querySelector('[data-slot="split-fold"]').open = true; });
      await page.waitForSelector('[data-slot="split-issues"] li[data-reason="amountMismatch"]');
      const gapLine = await page.$eval('[data-slot="split-issues"] li[data-reason="amountMismatch"]', (l) => l.textContent.replace(/\s+/g, ' ').trim());
      const movesNow = await settleText(page);
      // Without the flight the sample gives pc>pa 173.33 and pb>pa 93.33 (SP1); with it pb owes 300 more.
      check('SP4-d', /חסרים 200/.test(gapLine) && movesWithFlight === 'pb>pa:39333 pc>pa:17333' && movesNow === 'pc>pa:17333 pb>pa:9333',
        `listed with the gap ("${gapLine}"); moves before "${movesWithFlight}", after "${movesNow}" (the flight no longer counted)`);
      await ctx.close();
    }
    // SP5 screenshots
    if (SHOTS) {
      for (const [w, h] of [[390, 844], [1440, 900]]) for (const scheme of ['light', 'dark']) {
        const { ctx, page } = await open(browser, 'legacy', { viewport: { width: w, height: h }, scheme, errors });
        await page.click('[data-slot="people"] [data-action="person-delete"][data-id="pb"]').catch(() => {});
        await page.waitForSelector('#dlg-person-delete[open]');
        await page.click('[data-action="person-delete-confirm"]');
        await page.waitForFunction(() => document.querySelector('[data-slot="people"] li.is-removed'));
        await page.$eval('[data-slot="split-fold"]', (n) => n.scrollIntoView({ block: 'start' }));
        await page.waitForTimeout(300);
        await page.screenshot({ path: path.join(OUT, `split-${w}-${scheme}-run${RUN}.png`) });
        await page.$eval('[data-slot="split-issues"]', (n) => n.scrollIntoView({ block: 'center' }));
        await page.waitForTimeout(300);
        await page.screenshot({ path: path.join(OUT, `issues-${w}-${scheme}-run${RUN}.png`) });
        await ctx.close();
      }
    }
    check('SP5', errors.length === 0, `console errors: ${errors.length ? errors.join(' | ') : 'none'}`);
  } catch (e) {
    check('SCRIPT', false, e.stack);
  } finally {
    await browser.close();
    srv.server.kill();
    fs.writeFileSync(path.join(OUT, `split-160-run${RUN}.json`), JSON.stringify(results, null, 2));
    const failed = results.filter((r) => !r.ok).length;
    console.log(`${results.length - failed}/${results.length} PASS`);
    process.exit(failed ? 1 : 0);
  }
})();
