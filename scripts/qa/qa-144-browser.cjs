// 1.4.4 browser checks (QA gate 2026-12-07): the home "להגדרת תקציב" button keeps keyboard focus across redraws.
// F1 a fresh install (flow skipped, no budget): focus the button, let the 60 s redraw run: focus is still on it
// F2 three redraws in a row (3 minutes): focus is still on it
// F3 after both redraws, Enter on the button still opens the budget sheet
// F5 after a budget is saved there, the row holds its text only (no hidden button inside it)
// F4 with a budget, the row shows its text and the button is hidden, and the row has the text only once
// D1 Settings, "ניקוי התאריכים": the dialog has "לנקות גם את המסלול", unticked, focus on cancel
// D2 not ticked: only the dates go, the stops stay (the 1.4.3 behaviour)
// D3 ticked: dates and stops go, the stops are in the archive, the itinerary and calendar say there is nothing yet
// D4 the box is unticked again the next time the dialog opens; 390px has no sideways scroll
// Waits for UI state, not fixed sleeps (rule 6). QA_OUT (default docs/evidence/1.4.4/browser), RUN=<n>.
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { skipOnboarding } = require('./lib/onboarding-done.cjs');
const { sampleState } = require('./lib/sample-trip.cjs');

const ROOT = path.join(__dirname, '..', '..');
const OUT = path.resolve(ROOT, process.env.QA_OUT ?? 'docs/evidence/1.4.4/browser');
const RUN = process.env.RUN ?? '1';
fs.mkdirSync(OUT, { recursive: true });
const PORT = 8144;
const BASE = `http://127.0.0.1:${PORT}/`;
const BTN = '[data-slot="today-set-budget"]';
const results = {};
const errors = [];
const pass = (name, ok, details = {}) => { results[name] = { result: ok ? 'PASS' : 'FAIL', ...details }; console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok ? '' : ` ${JSON.stringify(details)}`}`); };
const ready = (page) => page.waitForFunction(() => document.querySelector('[data-slot="version-app"]')?.textContent.trim().length > 0);
const focused = (page) => page.evaluate((b) => document.activeElement === document.querySelector(b), BTN);

async function main() {
  const server = spawn('node', ['scripts/serve.js'], { cwd: ROOT, env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
  const browser = await chromium.launch();
  try {
    await new Promise((r) => setTimeout(r, 600));
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    await page.clock.install({ time: new Date('2030-11-01T10:00:00+07:00') });
    await page.goto(BASE);
    await ready(page);
    await skipOnboarding(page);
    await page.waitForSelector(`${BTN}:not([hidden])`, { state: 'attached' });
    await page.$eval(BTN, (b) => b.scrollIntoView({ block: 'center' }));
    await page.focus(BTN);
    const f0 = await focused(page);
    await page.clock.runFor(61_000);
    const f1 = await focused(page);
    pass('F1 the 60 s redraw keeps keyboard focus on "להגדרת תקציב"', f0 && f1, { before: f0, after: f1 });

    // Several redraws in a row (3 minutes on the clock): focus must still be there
    await page.focus(BTN);
    await page.clock.runFor(180_000);
    const f2 = await focused(page);
    pass('F2 three redraws in a row keep focus on the button', f2, { after: f2 });

    await page.keyboard.press('Enter');
    const opened = await page.waitForSelector('#dlg-budget[open]', { timeout: 5000 }).then(() => true).catch(() => false);
    pass('F3 Enter on the button still opens the budget sheet', opened);
    // F5: once a budget is saved, the row holds its text only (the hidden button is back outside it)
    await page.fill('#dlg-budget [name="amount"]', '15000');
    await page.click('#dlg-budget [type="submit"]');
    await page.waitForSelector('#dlg-budget:not([open])', { state: 'attached' });
    await page.waitForFunction((b) => document.querySelector(b).hidden, BTN);
    const r5 = await page.evaluate((b) => { const home = document.querySelector('[data-slot="today-money"]'); return { text: home.textContent.trim(), inRow: home.contains(document.querySelector(b)) }; }, BTN);
    pass('F5 after saving a budget the row has no button inside and no button text', !r5.inRow && !r5.text.includes('להגדרת תקציב') && r5.text.length > 0, r5);
    await ctx.close();

    const st = await sampleState();
    const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
    await ctx2.addInitScript((s) => { if (!localStorage.getItem('tisa:v1')) localStorage.setItem('tisa:v1', s); }, JSON.stringify(st));
    const p2 = await ctx2.newPage();
    p2.on('pageerror', (e) => errors.push(e.message));
    await p2.goto(BASE);
    await ready(p2);
    const row = await p2.evaluate((b) => {
      const home = document.querySelector('[data-slot="today-money"]');
      const btn = document.querySelector(b);
      return { text: home.textContent.trim(), btnHidden: btn.hidden, btnInRow: home.contains(btn), kind: home.dataset.kind };
    }, BTN);
    const hasBudget = st.trips[st.activeTripId].budget?.totalMinor > 0;
    pass('F4 with a budget: the row has its text and no visible button', !hasBudget || (row.text.length > 0 && row.btnHidden && !row.btnInRow && !row.text.includes('להגדרת תקציב')), { hasBudget, ...row });
    if (process.env.SHOTS !== '0') await p2.screenshot({ path: path.join(OUT, `home-with-budget-390-run${RUN}.png`) });
    await ctx2.close();

    // ---------- D: clearing the dates, with and without the route ----------
    const trip = (pg) => pg.evaluate(() => { const x = JSON.parse(localStorage.getItem('tisa:v1')); return x.trips[x.activeTripId]; });
    const openClear = async (pg) => {
      await pg.evaluate(() => { location.hash = '#/settings'; });
      await pg.waitForFunction(() => !document.querySelector('#panel-settings').hidden);
      await pg.$eval('[data-action="dates-clear-open"]', (el) => el.scrollIntoView({ block: 'center' }));
      await pg.click('[data-action="dates-clear-open"]');
      await pg.waitForSelector('#dlg-dates-clear[open]');
    };
    for (const scheme of ['light', 'dark']) for (const [w, h] of [[390, 844], [1440, 900]]) {
      if (scheme === 'dark' && w === 1440) continue;
      const c = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, serviceWorkers: 'block', reducedMotion: 'reduce' });
      await c.addInitScript((x) => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('tisa:v1', x); sessionStorage.setItem('seeded', '1'); } }, JSON.stringify(st));
      const pg = await c.newPage();
      pg.on('pageerror', (e) => errors.push(e.message));
      await pg.goto(BASE);
      await ready(pg);
      const before = await trip(pg);
      await openClear(pg);
      const d1 = await pg.evaluate(() => { const box = document.querySelector('#dlg-dates-clear [name="clearRoute"]'); return { box: !!box, ticked: box?.checked, label: box?.closest('label')?.textContent.trim(), focus: document.activeElement?.hasAttribute('data-close') }; });
      if (process.env.SHOTS !== '0') await pg.screenshot({ path: path.join(OUT, `dialog-${scheme}-${w}-run${RUN}.png`) });
      if (w === 390 && scheme === 'light') {
        pass('D1 the dialog asks about the route: a box, unticked, focus on cancel', d1.box && d1.ticked === false && d1.focus && /המסלול/.test(d1.label ?? ''), d1);
        await pg.click('#dlg-dates-clear [data-action="dates-clear-yes"]');
        await pg.waitForSelector('#dlg-dates-clear:not([open])', { state: 'attached' });
        const t2 = await trip(pg);
        pass('D2 not ticked: only the dates go, the stops stay', t2.startDate == null && t2.endDate == null && JSON.stringify(t2.destinations) === JSON.stringify(before.destinations) && before.destinations.length > 0, { stops: t2.destinations.length });
        await c.close();
        // D3 on a fresh copy of the dated trip
        const c3 = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block', reducedMotion: 'reduce' });
        await c3.addInitScript((x) => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('tisa:v1', x); sessionStorage.setItem('seeded', '1'); } }, JSON.stringify(st));
        const p3 = await c3.newPage();
        p3.on('pageerror', (e) => errors.push(e.message));
        await p3.goto(BASE);
        await ready(p3);
        const b3 = await trip(p3);
        const archived = b3.archive?.routes?.length ?? 0;
        await openClear(p3);
        await p3.check('#dlg-dates-clear [name="clearRoute"]');
        await p3.click('#dlg-dates-clear [data-action="dates-clear-yes"]');
        await p3.waitForSelector('#dlg-dates-clear:not([open])', { state: 'attached' });
        const t3 = await trip(p3);
        await p3.evaluate(() => { location.hash = '#/calendar'; });
        await p3.waitForFunction(() => !document.querySelector('#panel-calendar').hidden);
        const calEmpty = await p3.isVisible('[data-slot="cal-empty"]');
        await p3.evaluate(() => { location.hash = '#/itinerary'; });
        await p3.waitForFunction(() => !document.querySelector('#panel-itinerary').hidden);
        const itinStops = await p3.evaluate(() => document.querySelectorAll('#panel-itinerary .stop:not([hidden]), #panel-itinerary [data-stop-id]').length);
        if (process.env.SHOTS !== '0') await p3.screenshot({ path: path.join(OUT, `itinerary-after-clear-route-390-run${RUN}.png`) });
        pass('D3 ticked: dates and stops go, the stops are in the archive, the calendar and itinerary show none',
          t3.startDate == null && t3.destinations.length === 0 && (t3.archive?.routes?.length ?? 0) === archived + 1
          && JSON.stringify(t3.archive.routes.at(-1).destinations) === JSON.stringify(b3.destinations)
          && JSON.stringify(t3.expenses) === JSON.stringify(b3.expenses) && calEmpty && itinStops === 0,
          { stops: t3.destinations.length, calEmpty, itinStops });
        // D4: set dates again so the button shows, reopen: unticked
        await p3.evaluate(() => { location.hash = '#/settings'; });
        await p3.waitForFunction(() => !document.querySelector('#panel-settings').hidden);
        await p3.fill('[data-form="settings-dates"] [name="start"]', '2030-12-20');
        await p3.fill('[data-form="settings-dates"] [name="end"]', '2031-01-20');
        await p3.click('[data-form="settings-dates"] [type="submit"]');
        await p3.waitForSelector('[data-action="dates-clear-open"]:not([hidden])');
        await openClear(p3);
        const again = await p3.isChecked('#dlg-dates-clear [name="clearRoute"]');
        const side = await p3.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
        pass('D4 the box starts unticked again; no sideways scroll at 390px', !again && !side, { again, side });
        await c3.close();
        continue;
      }
      await c.close();
    }
  } catch (e) {
    pass('run', false, { error: String(e.stack ?? e) });
  } finally {
    pass('no JS errors', errors.length === 0, { errors });
    await browser.close();
    server.kill();
    fs.writeFileSync(path.join(OUT, `browser-check-run${RUN}.json`), JSON.stringify(results, null, 2));
    const failed = Object.values(results).filter((r) => r.result !== 'PASS').length;
    console.log(failed ? `FAIL ${failed}` : 'ALL PASS');
    process.exitCode = failed ? 1 : 0;
  }
}
main();
