// 1.3.1 QA fixes (site-qa-before-publish, 2026-11-28). The budget total card must never push the budget screen
// sideways on a phone, and must look exactly as approved in 1.3.0 wherever it already fitted.
// F1: long totals at 360/375/390, light and dark: no sideways scroll, the amount stays inside the card, clear of the pencil.
// F2: where the amount fitted in 1.3.0 (15,000 at 390; every total at 768 and 1280), size and spacing are unchanged.
// F3: no JS errors, no requests outside the app. Waits for UI state (rule 6). Run 3 times.
// QA_OUT (default docs/evidence/1.3.1/browser), PORT (default 8263).
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { sampleState } = require('./lib/sample-trip.cjs');

const ROOT = path.join(__dirname, '..', '..');
const OUT = path.resolve(ROOT, process.env.QA_OUT ?? 'docs/evidence/1.3.1/browser');
fs.mkdirSync(OUT, { recursive: true });
const SHOTS = process.env.SHOTS !== '0';
const RUN = process.env.RUN ?? '1';
const PORT = Number(process.env.PORT ?? 8263);
const BASE = `http://127.0.0.1:${PORT}/`;
const results = {};
const pass = (id, ok, detail = {}) => { results[id] = { result: ok ? 'PASS' : 'FAIL', ...detail }; };
const errors = [];
const outside = [];
// 1.3.0 values of the approved card where the amount fits (measured on main 975de45).
const APPROVED = { fontSize: '48px', paddingLeft: '64px', paddingRight: '64px' };

async function measure(browser, totalShekels, width, theme) {
  const state = await sampleState();
  const trip = state.trips[state.activeTripId];
  trip.budget = { ...trip.budget, totalMinor: Math.round(totalShekels * 100), currency: 'ILS', anchor: 'total' };
  const ctx = await browser.newContext({ viewport: { width, height: 844 }, locale: 'he-IL', reducedMotion: 'reduce', serviceWorkers: 'block', colorScheme: theme });
  await ctx.addInitScript((x) => { localStorage.setItem('tisa:v1', x); }, JSON.stringify(state));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/Service Worker registration blocked/.test(m.text())) errors.push(`console: ${m.text()}`); });
  page.on('request', (r) => { if (!r.url().startsWith(BASE) && !/^(data|blob):/.test(r.url())) outside.push(r.url()); });
  await page.goto(`${BASE}#/money`);
  await page.waitForFunction(() => document.querySelector('[data-slot="version-app"]')?.textContent.length > 0 && !document.querySelector('#panel-money').hidden
    && !document.querySelector('[data-slot="total-show"]').hidden && document.querySelector('[data-slot="total-amount"]').textContent.length > 0);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true)))));
  const m = await page.evaluate(() => {
    const card = document.querySelector('[data-slot="total-show"]');
    const amt = document.querySelector('[data-slot="total-amount"]');
    const pen = document.querySelector('[data-action="total-edit"]');
    const c = card.getBoundingClientRect(); const a = amt.getBoundingClientRect(); const p = pen.getBoundingClientRect();
    const range = document.createRange(); range.selectNodeContents(amt); const t = range.getBoundingClientRect();
    const cs = getComputedStyle(card);
    return {
      text: amt.textContent, sideways: document.documentElement.scrollWidth - innerWidth,
      cardInView: c.left >= -0.5 && c.right <= innerWidth + 0.5,
      textInCard: t.left >= c.left - 0.5 && t.right <= c.right + 0.5,
      clearOfPencil: t.right <= p.left + 0.5 || t.left >= p.right - 0.5 || t.bottom <= p.top || t.top >= p.bottom,
      fontSize: getComputedStyle(amt).fontSize, paddingLeft: cs.paddingLeft, paddingRight: cs.paddingRight,
      freeInView: (() => { const f = document.querySelector('[data-slot="money-free"]'); const q = document.createRange(); q.selectNodeContents(f); const r = q.getBoundingClientRect(); return r.left >= -0.5 && r.right <= innerWidth + 0.5; })(),
      textW: Math.round(t.width), cardW: Math.round(c.width), aW: Math.round(a.width),
    };
  });
  if (SHOTS && (width === 360 || width === 390 || width === 1280)) await page.screenshot({ path: path.join(OUT, `total-${totalShekels}-${theme}-${width}.png`), clip: { x: 0, y: 0, width, height: 640 } });
  await ctx.close();
  return { totalShekels, width, theme, ...m };
}

(async () => {
  const server = spawn(process.execPath, [path.join(ROOT, 'scripts/serve.js')], { cwd: ROOT, env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 700));
  const browser = await chromium.launch();
  try {
    const f1 = [];
    for (const theme of ['light', 'dark']) for (const width of [360, 375, 390]) for (const total of [15670.5, 150000, 1234567.89]) f1.push(await measure(browser, total, width, theme));
    const bad1 = f1.filter((x) => x.sideways > 0 || !x.freeInView || !x.cardInView || !x.textInCard || !x.clearOfPencil);
    pass('F1 long totals on a phone: no sideways scroll, the amount stays inside the card and clear of the pencil, the free figure stays on screen', bad1.length === 0, { bad: bad1, checked: f1.length });

    const f2 = [];
    for (const theme of ['light', 'dark']) {
      f2.push(await measure(browser, 15000, 390, theme));
      for (const width of [768, 1280]) for (const total of [15000, 15670.5, 150000, 1234567.89]) f2.push(await measure(browser, total, width, theme));
    }
    const bad2 = f2.filter((x) => x.fontSize !== APPROVED.fontSize || x.paddingLeft !== APPROVED.paddingLeft || x.paddingRight !== APPROVED.paddingRight || x.sideways > 0);
    pass('F2 where the amount fitted in 1.3.0, the approved card is unchanged (48px amount, 64px sides)', bad2.length === 0, { bad: bad2, checked: f2.length });
    pass('F3 no JS errors, no requests outside the app', errors.length === 0 && outside.length === 0, { errors, outside });
  } catch (e) {
    pass('CRASH', false, { error: String(e?.stack ?? e) });
  } finally {
    await browser.close();
    server.kill();
    fs.writeFileSync(path.join(OUT, `qa-fix-131-run${RUN}.json`), JSON.stringify(results, null, 2));
    for (const [k, v] of Object.entries(results)) console.log(`${v.result}  ${k}`);
    const failed = Object.values(results).filter((v) => v.result !== 'PASS').length;
    console.log(failed ? `FAIL ${failed}` : 'ALL PASS');
    process.exit(failed ? 1 : 0);
  }
})();
