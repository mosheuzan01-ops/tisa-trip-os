// 1.6.4 PR 5: partial repayments, in the real app (Chromium). Sample data only (rule 16).
// RP1 "לרשום החזר" opens with the amount field holding the suggested move (93.33) and the text naming both people
// RP2 more than the debt: "הסכום גדול מהחוב (93.33 ₪)", the field is marked invalid, the sheet stays, nothing stored
// RP3 0 and 10.555: their own messages, nothing stored
// RP4 50: recorded as 50; the toast says partial; ב' now owes 43.33 and the move is 43.33; no debt turned around
// RP5 the suggested amount as is: closes ג''s debt (as before 1.6.4)
// RP6 no console errors; screenshots (QA_OUT) at 390 and 1440, light and dark
// Usage: QA_OUT=<dir> RUN=<n> node scripts/qa/repay-164-browser.cjs
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { sampleState } = require('./lib/sample-trip.cjs');
const { startServer } = require('./lib/cloud-owner.cjs');

const OUT = process.env.QA_OUT || '/tmp/repay-164';
const RUN = process.env.RUN || '1';
const SHOTS = process.env.SHOTS !== '0';
const PORT = 8340 + Number(RUN);
fs.mkdirSync(OUT, { recursive: true });

const ex = (id, description, minor, paidBy, more = {}) => ({ id, amountMinor: minor, currency: 'ILS', rate: 1, baseMinor: minor, category: 'food', date: '2030-12-22', destinationId: null, description, note: '', method: 'card', status: 'paid', paidBy, ...more });
async function seed() {
  const state = await sampleState();
  const trip = state.trips[state.activeTripId];
  trip.people = [{ id: 'pa', name: "משתתף א'" }, { id: 'pb', name: "משתתף ב'" }, { id: 'pc', name: "משתתף ג'" }];
  trip.expenses = [
    ex('e1', 'מלון לדוגמה', 90000, 'pa', { sharedBy: ['pa', 'pb', 'pc'] }),
    ex('e2', 'ארוחה לדוגמה', 10000, 'pb', { sharedBy: ['pa', 'pb', 'pc'] }),
    ex('e3', 'מונית לדוגמה', 20000, 'pc', { split: { mode: 'percent', shares: { pa: 5000, pb: 3000, pc: 2000 } } }),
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
const moves = (page) => page.$$eval('[data-slot="settle"] [data-action="repay"]', (bs) => bs.map((b) => `${b.dataset.from}>${b.dataset.to}:${b.dataset.minor}`).join(' '));
const stored = (page) => page.evaluate(() => { const s = JSON.parse(localStorage.getItem('tisa:v1')); return s.trips[s.activeTripId].repayments.map((r) => `${r.from}>${r.to}:${r.minor}`); });
const badges = (page) => page.$$eval('.acct-list .acct', (ls) => ls.map((l) => `${l.dataset.id}:${l.querySelector('.acct-bal').textContent}`));
const sheet = (page) => page.evaluate(() => {
  const d = document.querySelector('#dlg-confirm');
  const i = d.querySelector('[name="repay-amount"]');
  return { open: d.open, text: d.querySelector('[data-slot="confirm-text"]').textContent, field: !d.querySelector('[data-slot="repay-field"]').hidden, value: i.value, invalid: i.getAttribute('aria-invalid'), error: d.querySelector('[data-slot="repay-error"]').textContent, focus: document.activeElement === i };
});
const tryAmount = async (page, v) => { await page.fill('#dlg-confirm [name="repay-amount"]', v); await page.click('[data-action="confirm-yes"]'); await page.waitForTimeout(100); return sheet(page); };

(async () => {
  const srv = await startServer(PORT);
  BASE = srv.base;
  const browser = await chromium.launch();
  const errors = [];
  try {
    const { ctx, page } = await open(browser, { errors });
    const m0 = await moves(page);
    await page.click('[data-slot="settle"] [data-action="repay"][data-from="pb"]');
    await page.waitForSelector('#dlg-confirm[open]');
    const s1 = await sheet(page);
    check('RP1', m0 === 'pc>pa:17333 pb>pa:9333' && s1.field && s1.value === '93.33' && clean(s1.text) === "משתתף ב' מעביר/ה ל-משתתף א'. ההצעה סוגרת את החוב: 93.33 ₪. אפשר לרשום גם חלק ממנו.", JSON.stringify({ m0, ...s1 }));
    const s2 = await tryAmount(page, '100');
    check('RP2', s2.open && clean(s2.error) === 'הסכום גדול מהחוב (93.33 ₪)' && s2.invalid === 'true' && s2.focus && JSON.stringify(await stored(page)) === '["pb>pa:20000"]', JSON.stringify(s2));
    if (SHOTS) await page.screenshot({ path: path.join(OUT, `rp2-over-390-run${RUN}.png`) });
    const s3a = await tryAmount(page, '0');
    const s3b = await tryAmount(page, '10.555');
    check('RP3', s3a.open && s3a.error === 'מזינים סכום גדול מ-0' && s3b.open && s3b.error === 'עד שתי ספרות אחרי הנקודה (אגורות שלמות)' && (await stored(page)).length === 1, JSON.stringify([s3a.error, s3b.error]));
    await page.fill('#dlg-confirm [name="repay-amount"]', '50');
    await page.click('[data-action="confirm-yes"]');
    await page.waitForFunction(() => !document.querySelector('#dlg-confirm').open);
    await page.waitForFunction(() => document.querySelector('[data-slot="toast"]')?.textContent.includes('החלקי'), null, { timeout: 3000 }).catch(() => {});
    const said = await page.$eval('[data-slot="toast"]', (n) => n.textContent.trim());
    const b4 = (await badges(page)).map(clean);
    const m4 = await moves(page);
    check('RP4', JSON.stringify(await stored(page)) === '["pb>pa:20000","pb>pa:5000"]' && /ההחזר החלקי נרשם/.test(said) && m4 === 'pc>pa:17333 pb>pa:4333'
      && JSON.stringify(b4) === JSON.stringify(['pa:מגיע לו 216.66 ₪', 'pb:חייב 43.33 ₪', 'pc:חייב 173.33 ₪']), JSON.stringify({ said, m4, b4 }));
    await page.click('[data-slot="settle"] [data-action="repay"][data-from="pc"]');
    await page.waitForSelector('#dlg-confirm[open]');
    const v5 = (await sheet(page)).value;
    await page.click('[data-action="confirm-yes"]');
    await page.waitForFunction(() => !document.querySelector('#dlg-confirm').open);
    const m5 = await moves(page);
    check('RP5', v5 === '173.33' && m5 === 'pb>pa:4333' && (await stored(page)).at(-1) === 'pc>pa:17333', JSON.stringify({ v5, m5 }));
    await ctx.close();
    if (SHOTS) {
      for (const [w, h] of [[390, 844], [1440, 900]]) for (const scheme of ['light', 'dark']) {
        const s = await open(browser, { viewport: { width: w, height: h }, scheme, errors });
        await s.page.click('[data-slot="settle"] [data-action="repay"][data-from="pb"]');
        await s.page.waitForSelector('#dlg-confirm[open]');
        await s.page.fill('#dlg-confirm [name="repay-amount"]', '50');
        await s.page.waitForTimeout(400);
        await s.page.screenshot({ path: path.join(OUT, `repay-${w}-${scheme}-run${RUN}.png`) });
        await s.ctx.close();
      }
    }
    check('RP6', errors.length === 0, errors.length ? errors.join(' | ') : 'no console errors');
  } catch (e) {
    check('SCRIPT', false, e.stack);
  } finally {
    await browser.close();
    srv.server.kill();
    fs.writeFileSync(path.join(OUT, `repay-164-run${RUN}.json`), JSON.stringify(results, null, 2));
    const failed = results.filter((r) => !r.ok).length;
    console.log(`${results.length - failed}/${results.length} PASS`);
    process.exit(failed ? 1 : 0);
  }
})();
