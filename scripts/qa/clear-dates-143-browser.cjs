// 1.4.3 browser checks: "ניקוי התאריכים" in the Settings dates card (owner, 2026-12-07). The home dates sheet is gone.
// 1.4.4: the dialog text changed with the new "לנקות גם את המסלול" box (owner, 2026-12-07); see qa-144-browser D1-D4.
// SHOWN    a trip with dates: the clear button is in the Settings dates card, under "שמירה"
// CANCEL   it asks first; focus starts on "ביטול"; cancel and Esc keep the dates, and focus goes back to the button
// YES      yes: the dates are gone, and nothing else in the trip changed (stops, budget, expenses...); the inputs are
//          empty, the button hides, focus goes to the start date, a toast says so
// RELOAD   after a reload the dates are still empty and the button stays hidden
// NEW      a new user (flow skipped) has no dates and no clear button
// GONE     the old home dates sheet (#dlg-dates) is not in the page
// RUN      no page errors, no request outside the local server
// Shots: the dates card and the dialog, 390 light and dark, 1440 light. QA_OUT (default docs/evidence/1.4.3/browser),
// PORT (8343), RUN, SHOTS (default 1). Waits for UI state, not fixed sleeps (rule 6).
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { richState } = require('./lib/rich-trip.cjs');
const { ROOT, startServer } = require('./lib/cloud-owner.cjs');
const { skipOnboarding } = require('./lib/onboarding-done.cjs');

const OUT = path.resolve(ROOT, process.env.QA_OUT ?? 'docs/evidence/1.4.3/browser');
fs.mkdirSync(OUT, { recursive: true });
const PORT = Number(process.env.PORT ?? 8343);
const RUN = process.env.RUN ?? '1';
const SHOTS = process.env.SHOTS !== '0';
const results = {}; const errors = []; const outside = [];
const pass = (id, ok, detail = {}) => { results[id] = { result: ok ? 'PASS' : 'FAIL', ...detail }; };

async function open(browser, base, { seed = null, w = 390, h = 844, scheme = 'light' } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, serviceWorkers: 'block', reducedMotion: 'reduce' });
  if (seed) await ctx.addInitScript((x) => { if (!localStorage.getItem('tisa:v1')) localStorage.setItem('tisa:v1', x); }, JSON.stringify({ ...seed, settings: { ...seed.settings, theme: scheme } }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('request', (r) => { const u = r.url(); if (!u.startsWith(base) && !u.startsWith('data:') && !u.startsWith('blob:')) outside.push(u); });
  await page.goto(`${base}index.html#/settings`);
  await ready(page);
  return { ctx, page };
}
const ready = (page) => page.waitForFunction(() => document.querySelector('[data-slot="version-app"]')?.textContent.trim());
const settings = (page) => page.waitForSelector('#panel-settings:not([hidden])');
const trip = (page) => page.evaluate(() => { const s = JSON.parse(localStorage.getItem('tisa:v1')); return { all: s, t: s.trips[s.activeTripId], trips: Object.keys(s.trips).length }; });
const BTN = '[data-action="dates-clear-open"]';
const DLG = '#dlg-dates-clear';
const view = (page) => page.evaluate(([b, d]) => {
  const btn = document.querySelector(b); const form = document.querySelector('[data-form="settings-dates"]');
  return {
    btnShown: Boolean(btn && !btn.hidden && btn.offsetParent), inCard: btn?.closest('section')?.getAttribute('aria-labelledby') === 'set-dates-title',
    afterSave: btn?.previousElementSibling?.getAttribute('type') === 'submit', label: btn?.textContent.trim(),
    open: Boolean(document.querySelector(d)?.open), focus: document.activeElement?.dataset?.action ?? document.activeElement?.getAttribute('name') ?? (document.activeElement?.hasAttribute('data-close') ? 'cancel' : document.activeElement?.tagName),
    start: form.start.value, end: form.end.value, toast: document.querySelector('[data-slot="toast"], .toast')?.textContent.trim() ?? '',
  };
}, [BTN, DLG]);
const shot = (page, name) => (SHOTS ? page.screenshot({ path: path.join(OUT, `${name}-run${RUN}.png`) }) : null);
const toCard = (page) => page.$eval('[data-form="settings-dates"] [type="submit"]', (el) => el.scrollIntoView({ block: 'center' })); // the save and clear buttons clear of the tab bar

(async () => {
  const { server, base } = await startServer(PORT);
  const browser = await chromium.launch();
  try {
    const seed = await richState();
    seed.trips[seed.activeTripId].budget.totalMinor = 1500000; // a sample total, so the budget is checked too

    // SHOWN + CANCEL + YES + RELOAD (390 light)
    {
      const { ctx, page } = await open(browser, base, { seed });
      await settings(page); await toCard(page);
      const before = await trip(page);
      const v0 = await view(page);
      pass('SHOWN', Boolean(before.t.startDate && before.t.endDate) && v0.btnShown && v0.inCard && v0.afterSave && v0.label === 'ניקוי התאריכים' && v0.start === before.t.startDate, { v0, dates: [before.t.startDate, before.t.endDate] });
      await shot(page, 'card-light-390');

      await page.click(BTN); await page.waitForSelector(`${DLG}[open]`);
      const v1 = await view(page);
      const text = await page.$eval(DLG, (d) => [d.querySelector('h2').textContent.trim(), d.querySelector('p').textContent.trim()]);
      await shot(page, 'dialog-light-390');
      await page.click(`${DLG} [data-close]`); await page.waitForFunction((d) => !document.querySelector(d).open, DLG);
      const v2 = await view(page); const afterCancel = await trip(page);
      await page.click(BTN); await page.waitForSelector(`${DLG}[open]`);
      await page.keyboard.press('Escape'); await page.waitForFunction((d) => !document.querySelector(d).open, DLG);
      const v3 = await view(page); const afterEsc = await trip(page);
      pass('CANCEL', v1.open && v1.focus === 'cancel' && text[0] === 'לנקות את תאריכי הטיול?' && text[1] === 'התאריכים יימחקו מהטיול. התקציב, ההוצאות והטיסות נשארים.'
        && JSON.stringify(afterCancel.all) === JSON.stringify(before.all) && JSON.stringify(afterEsc.all) === JSON.stringify(before.all)
        && v2.focus === 'dates-clear-open' && v3.focus === 'dates-clear-open', { v1, text, v2, v3 });

      await page.click(BTN); await page.waitForSelector(`${DLG}[open]`);
      await page.click(`${DLG} [data-action="dates-clear-yes"]`);
      await page.waitForFunction((d) => !document.querySelector(d).open, DLG);
      await page.waitForFunction(() => { const s = JSON.parse(localStorage.getItem('tisa:v1')); return s.trips[s.activeTripId].startDate == null; });
      const after = await trip(page); const v4 = await view(page);
      const same = JSON.stringify({ ...after.t, startDate: before.t.startDate, endDate: before.t.endDate }) === JSON.stringify(before.t);
      const otherSame = JSON.stringify({ ...after.all, trips: null, updatedAt: null }) === JSON.stringify({ ...before.all, trips: null, updatedAt: null }); // updatedAt is the save stamp
      pass('YES', after.t.startDate == null && after.t.endDate == null && same && otherSame && after.trips === before.trips
        && after.t.destinations.length === before.t.destinations.length && after.t.budget?.totalMinor === before.t.budget?.totalMinor
        && v4.start === '' && v4.end === '' && !v4.btnShown && v4.focus === 'start' && /נמחק/.test(v4.toast),
      { v4, same, otherSame, changedTop: Object.keys(after.all).filter((k) => k !== 'trips' && JSON.stringify(after.all[k]) !== JSON.stringify(before.all[k])), stops: [before.t.destinations.length, after.t.destinations.length], budget: [before.t.budget?.totalMinor, after.t.budget?.totalMinor], expenses: [before.t.expenses?.length, after.t.expenses?.length] });
      await shot(page, 'card-after-clear-light-390');

      await page.reload(); await ready(page); await settings(page);
      const afterReload = await trip(page); const v5 = await view(page);
      pass('RELOAD', afterReload.t.startDate == null && afterReload.t.endDate == null && !v5.btnShown && v5.start === '' && afterReload.t.destinations.length === before.t.destinations.length, { v5 });
      const gone = await page.evaluate(() => ({ sheet: Boolean(document.querySelector('#dlg-dates')), form: Boolean(document.querySelector('[data-form="dates"]')), clear: Boolean(document.querySelector('[data-clear="dates"]')) }));
      pass('GONE', !gone.sheet && !gone.form && !gone.clear, gone);
      await ctx.close();
    }

    // Shots: dark 390 and light 1440, card and dialog
    for (const [scheme, w, h] of [['dark', 390, 844], ['light', 1440, 900]]) {
      const { ctx, page } = await open(browser, base, { seed, w, h, scheme });
      await settings(page); await toCard(page);
      await shot(page, `card-${scheme}-${w}`);
      await page.click(BTN); await page.waitForSelector(`${DLG}[open]`);
      await shot(page, `dialog-${scheme}-${w}`);
      await ctx.close();
    }

    // NEW: a fresh install, the flow skipped: no dates, no clear button
    {
      const { ctx, page } = await open(browser, base);
      await skipOnboarding(page, 'settings'); await settings(page);
      const t = await trip(page); const v = await view(page);
      pass('NEW', t.t.startDate == null && t.t.endDate == null && !v.btnShown && v.start === '', { v, dates: [t.t.startDate, t.t.endDate] });
      await ctx.close();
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
