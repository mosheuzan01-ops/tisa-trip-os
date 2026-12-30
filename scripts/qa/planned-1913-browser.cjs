// 1.9.13 in a real browser: "הוצאה מתוכננת לתקופה" through the real form, plus the delete button of a sub-budget.
// PL1 baht plan stays right, PL2 overpay and delete, PL3 split is kept, PL4 second use still offers the categories,
// PL5 edit moves the plan, PL6 sub-budget button text, PL7 no sideways scroll and no page errors (390 and 1440).
// Sample data only, from scripts/qa/lib (rule 22). Waits for UI state (rule 6). Writes only to QA_OUT (rule 10).
// APP_DIR = another checkout to serve (used for the "before" run). SHOTS=0 skips the pictures.
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { richState } = require('./lib/rich-trip.cjs');

const ROOT = path.join(__dirname, '..', '..');
const APP = path.resolve(process.env.APP_DIR ?? ROOT);
const OUT = path.resolve(ROOT, process.env.QA_OUT ?? 'docs/evidence/1.9.13/browser');
const PORT = Number(process.env.PORT_QA ?? 8191);
const SHOTS = process.env.SHOTS !== '0';
const base = `http://127.0.0.1:${PORT}/`;
fs.mkdirSync(OUT, { recursive: true });
const results = {};
const errors = [];
const D = '#dlg-expense ';

(async () => {
  const money = await import(path.join(ROOT, 'src/js/core/money.js'));
  const { TH } = await import(path.join(ROOT, 'data/packs/th.js'));
  const rates = money.effectiveRates({}, TH.planningRates);
  const server = spawn(process.execPath, [path.join(APP, 'scripts/serve.js')], { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
  for (let i = 0; i < 100; i += 1) { try { if ((await fetch(base)).ok) break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  const browser = await chromium.launch();

  async function open(plans, viewport = { width: 390, height: 844 }, extra = {}) {
    const st = await richState();
    const trip = st.trips[st.activeTripId];
    const cats = Object.keys(trip.budget.categoriesMinor).filter((c) => c !== 'emergency');
    trip.expenses = plans.map(([c, amount, currency], i) => money.makeExpense({
      amount: String(amount), currency, category: cats[c], date: trip.startDate, destinationId: '', description: 'תוכנית לדוגמה', method: 'card', status: 'planned', note: '',
    }, rates, () => `plan-${i}`));
    Object.assign(trip, extra);
    const ctx = await browser.newContext({ viewport, deviceScaleFactor: 2, locale: 'he-IL', serviceWorkers: 'block' });
    await ctx.addInitScript((x) => { if (!localStorage.getItem('tisa:v1')) localStorage.setItem('tisa:v1', x); }, JSON.stringify(st));
    const page = await ctx.newPage();
    page.setDefaultTimeout(8000);
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(`${base}#/money`);
    await page.waitForFunction(() => document.querySelector('[data-slot="version-app"]')?.textContent.trim());
    const expenses = () => page.evaluate(() => { const s = JSON.parse(localStorage.getItem('tisa:v1')); return s.trips[s.activeTripId].expenses; });
    const saved = () => page.waitForSelector('#dlg-expense:not([open])', { state: 'attached' });
    const row = (id, action) => page.evaluate(([i, a]) => document.querySelector(`[data-slot="exp-list"] [data-id="${i}"] [data-action="${a}"]`).click(), [id, action]);
    return {
      page, ctx, cats, expenses,
      plan: async (id) => (await expenses()).find((e) => e.id === id),
      paid: async () => (await expenses()).filter((e) => e.status === 'paid').at(-1),
      async pay(amount, { allocate = 'category', paidBy = null, look = null } = {}) {
        await page.evaluate(() => document.querySelector('#panel-money [data-action="expense-add"]').click());
        await page.waitForSelector('#dlg-expense[open]');
        await page.check(`${D}[name=plannedPeriod]`);
        await page.selectOption(`${D}[name=category]`, cats[0]);
        await page.selectOption(`${D}[name=currency]`, 'ILS');
        await page.selectOption(`${D}[name=allocate]`, allocate);
        await page.fill(`${D}[name=amount]`, String(amount));
        if (paidBy) await page.selectOption(`${D}[name=paidBy]`, paidBy);
        if (look) await look(page);
        await page.click(`${D}button[type=submit]`);
        await saved();
      },
      async edit(id, amount) {
        await row(id, 'expense-edit');
        await page.waitForSelector('#dlg-expense[open]');
        await page.fill(`${D}[name=amount]`, String(amount));
        await page.click(`${D}button[type=submit]`);
        await saved();
      },
      async remove(id) {
        await row(id, 'expense-delete');
        await page.waitForSelector('#dlg-expense-delete[open]');
        await page.click('[data-action="expense-delete-confirm"]');
        await page.waitForSelector('#dlg-expense-delete:not([open])', { state: 'attached' });
      },
      async shot(name, selector) {
        if (!SHOTS) return;
        await page.evaluate((s) => { for (let d = document.querySelector(s); d; d = d.parentElement) if (d.tagName === 'DETAILS') d.open = true; document.querySelector(s)?.scrollIntoView({ block: 'center' }); }, selector);
        await page.waitForTimeout(500);
        await page.screenshot({ path: path.join(OUT, `${name}.png`) });
      },
    };
  }
  const check = async (id, fn) => {
    try { const detail = await fn(); results[id] = { result: detail.ok ? 'PASS' : 'FAIL', ...detail }; } catch (e) { results[id] = { result: 'FAIL', error: e.message.split('\n')[0] }; }
    delete results[id].ok;
  };
  const list = '[data-slot="exp-list"]';

  await Promise.all([
    check('PL1 baht plan minus 20 ILS', async () => {
      const a = await open([[0, 1000, 'THB']]);
      const before = await a.plan('plan-0');
      await a.pay(20);
      const p = await a.plan('plan-0');
      await a.shot('baht-plan-390', list);
      const want = Math.round((before.baseMinor - 2000) / before.rate);
      await a.ctx.close();
      return { ok: p.baseMinor === before.baseMinor - 2000 && p.amountMinor === want, bahtBefore: before.amountMinor / 100, bahtNow: p.amountMinor / 100, bahtExpected: want / 100 };
    }),
    check('PL2 overpaid 300 on a plan of 100, then deleted', async () => {
      const a = await open([[0, 100, 'ILS']]);
      const start = await a.expenses();
      await a.pay(300);
      const gone = !(await a.plan('plan-0'));
      await a.remove((await a.paid()).id);
      const end = await a.expenses();
      await a.shot('overpaid-deleted-390', list);
      await a.ctx.close();
      return { ok: gone && JSON.stringify(end) === JSON.stringify(start), planned: end.reduce((s, e) => s + e.baseMinor, 0) / 100 };
    }),
    check('PL3 who paid and who shares are kept', async () => {
      const a = await open([[0, 100, 'ILS']]);
      await a.pay(60, { paidBy: 'rich-p1' });
      const e = await a.paid();
      const p = await a.plan('plan-0');
      await a.ctx.close();
      return { ok: e.paidBy === 'rich-p1' && e.sharedBy?.length >= 2 && p.baseMinor === 4000, paidBy: e.paidBy ?? null, sharedBy: e.sharedBy?.length ?? 0 };
    }),
    check('PL4 by plan, three times in a row', async () => {
      const a = await open([[0, 100, 'ILS'], [1, 200, 'ILS']]);
      const ticks = [];
      const left = [];
      for (let i = 0; i < 3; i += 1) {
        await a.pay(30, { allocate: 'plan', look: async (p) => { ticks.push(await p.locator(`${D}[name=allocCat]:checked`).count()); if (i === 1) await a.shot('second-use-390', '[data-slot="exp-alloc-cats"]'); } });
        left.push((await a.expenses()).filter((e) => e.status === 'planned').reduce((s, e) => s + e.baseMinor, 0) / 100);
      }
      await a.ctx.close();
      return { ok: ticks.join() === '2,2,2' && left.join() === '270,240,210', ticks, left };
    }),
    check('PL5 edit 30 to 80, reload, back to 10, delete', async () => {
      const a = await open([[0, 100, 'ILS']]);
      const left = [];
      const note = async () => left.push(((await a.plan('plan-0'))?.baseMinor ?? 0) / 100);
      await a.pay(30); await note();
      const { id } = await a.paid();
      await a.edit(id, 80); await note();
      await a.shot('edited-390', list);
      await a.page.reload();
      await a.page.waitForFunction(() => document.querySelector('[data-slot="version-app"]')?.textContent.trim());
      await a.edit(id, 10); await note();
      await a.remove(id); await note();
      await a.ctx.close();
      return { ok: left.join() === '70,20,90,100', left };
    }),
    ...[[390, 844], [1440, 900]].map(([width, height]) => check(`PL6 sub-budget button and PL7 layout at ${width}`, async () => {
      const a = await open([[0, 100, 'ILS']], { width, height }, { subBudgets: [{ id: 's1', name: 'שוק לדוגמה', amountMinor: 50000, kind: 'inside', from: '', to: '' }] });
      const sel = '[data-action="sub-delete"]';
      const text = await a.page.textContent(sel);
      await a.shot(`sub-budget-${width}`, sel);
      // The screen slides in for a moment: measure after the entrance has ended, not while it runs.
      const early = await a.page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      await a.page.evaluate(() => Promise.all(document.getAnimations().filter((x) => Number.isFinite(x.effect?.getComputedTiming().endTime)).map((x) => x.finished.catch(() => {}))));
      const scroll = await a.page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      await a.ctx.close();
      return { ok: text.trim() === 'מחיקה' && scroll <= 0, text, scrollDuringEntrance: early, scroll };
    })),
  ]);
  results['PL7 no page errors'] = { result: errors.length ? 'FAIL' : 'PASS', errors };
  await browser.close();
  server.kill();
  fs.writeFileSync(path.join(OUT, `results${process.env.RUN ? `-${process.env.RUN}` : ''}.json`), `${JSON.stringify(results, null, 2)}\n`);
  console.log(JSON.stringify(results, null, 1));
  process.exitCode = Object.values(results).every((r) => r.result === 'PASS') ? 0 : 1;
})();
