// 1.4.1 browser checks (design audit 2026-12-06, owner approved PR A and PR B). Sample data only (rule 16).
// FILTER   budget, light and dark, scrolled: the sticky search and filter bar has a ground of its own, and the point
//          between its fields belongs to the bar, not to the pie or an expense under it
// NOTE     home, light and dark: no "documents: future version" line next to the shortcuts
// PHOTO1   settings with one photo: the photo backup line says "תמונה אחת", not "1 תמונות"
// BAG      lists, light and dark: the two bag links have a solid paper edge, not a dashed one
// GOLD     settings signed out: one gold (primary) button in the account row ("כניסה"); "שיתוף עם חבר" is quiet
// EMPTY    budget on a fresh install: the split list (שולם, מתוכנן, ...) is hidden; it shows once a budget is saved
// AMOUNT   budget, light and dark: every left-to-right figure has a visible gap between the last digit and ₪
// WIDTH    320, 390 and 1440, light and dark: no sideways scroll on home, budget, lists and settings
// RUN      no page errors, no request outside the local server
// Waits for UI state, not fixed sleeps (rule 6). Run 3 times. QA_OUT (default docs/evidence/1.4.1/browser), PORT (8341), RUN.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { richState } = require('./lib/rich-trip.cjs');
const { ROOT, startServer } = require('./lib/cloud-owner.cjs');
const { skipOnboarding } = require('./lib/onboarding-done.cjs'); // 1.4.2: a fresh start opens the setup flow first

const OUT = path.resolve(ROOT, process.env.QA_OUT ?? 'docs/evidence/1.4.1/browser');
fs.mkdirSync(OUT, { recursive: true });
const PORT = Number(process.env.PORT ?? 8341);
const RUN = process.env.RUN ?? '1';
const results = {}; const errors = []; const outside = [];
const pass = (id, ok, detail = {}) => { results[id] = { result: ok ? 'PASS' : 'FAIL', ...detail }; };

async function open(browser, base, { seed = null, route = 'home', w = 390, h = 844, scheme = 'light' } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, serviceWorkers: 'block', reducedMotion: 'reduce' });
  if (seed) await ctx.addInitScript((x) => { if (!localStorage.getItem('tisa:v1')) localStorage.setItem('tisa:v1', x); }, JSON.stringify({ ...seed, settings: { ...seed.settings, theme: scheme } }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('request', (r) => { const u = r.url(); if (!u.startsWith(base) && !u.startsWith('data:') && !u.startsWith('blob:')) outside.push(u); });
  await page.goto(`${base}index.html#/${route}`);
  await skipOnboarding(page, route);
  await page.waitForSelector(`#panel-${route}:not([hidden])`);
  await page.waitForFunction(() => document.querySelector('[data-slot="version-app"]')?.textContent.trim());
  await page.evaluate(() => document.fonts.ready);
  return { ctx, page };
}
const go = async (page, route) => { await page.evaluate((r) => { location.hash = `#/${r}`; }, route); await page.waitForSelector(`#panel-${route}:not([hidden])`); };

(async () => {
  const { server, base } = await startServer(PORT);
  const browser = await chromium.launch();
  try {
    const seed = await richState();
    const filter = {}; const note = {}; const bag = {}; const amount = {};
    for (const scheme of ['light', 'dark']) {
      const { ctx, page } = await open(browser, base, { seed, route: 'money', scheme });
      // FILTER: scroll until the bar sticks with the pie under it
      await page.evaluate(() => { const pie = document.querySelector('.money-pie-card'); const bar = document.querySelector('[data-slot="money-filter-bar"]'); scrollTo(0, pie.getBoundingClientRect().top + scrollY - bar.offsetHeight / 2); });
      await page.waitForFunction(() => { const b = document.querySelector('[data-slot="money-filter-bar"]').getBoundingClientRect(); const p = document.querySelector('.money-pie-card').getBoundingClientRect(); return p.top < b.bottom; });
      filter[scheme] = await page.evaluate(() => {
        const bar = document.querySelector('[data-slot="money-filter-bar"]'); const s = getComputedStyle(bar); const b = bar.getBoundingClientRect();
        const f = document.querySelector('[data-slot="money-filters"]').getBoundingClientRect();
        const x = b.left + b.width / 2; const y = (f.top + b.bottom) / 2 + 0; // between the labels and the bar's lower edge
        const hit = document.elementFromPoint(x, Math.min(y, b.bottom - 2));
        const transparent = (s.backgroundImage === 'none' && /rgba\(0, 0, 0, 0\)|transparent/.test(s.backgroundColor));
        return { position: s.position, bg: s.backgroundColor, bgImage: s.backgroundImage.slice(0, 40), transparent, hitInBar: Boolean(hit && bar.contains(hit)), hit: hit && `${hit.tagName}.${hit.className?.baseVal ?? hit.className}` };
      });
      await page.screenshot({ path: path.join(OUT, `money-filter-${scheme}-390-run${RUN}.png`) });
      // AMOUNT: digit-to-symbol gap in every LTR figure with ₪
      await page.evaluate(() => scrollTo(0, 0));
      amount[scheme] = await page.evaluate(() => {
        const bad = []; let n = 0;
        for (const e of document.querySelectorAll('#panel-money .ltr')) {
          if (!e.getClientRects().length) continue;
          const tn = [...e.childNodes].find((x) => x.nodeType === 3 && x.textContent.includes('₪'));
          if (!tn) continue;
          const s = tn.textContent; const i = s.indexOf('₪'); let d = -1; for (let k = 0; k < s.length; k++) if (/\d/.test(s[k])) d = k;
          if (d < 0) continue;
          const r = document.createRange(); r.setStart(tn, i); r.setEnd(tn, i + 1); const sh = r.getBoundingClientRect();
          r.setStart(tn, d); r.setEnd(tn, d + 1); const dg = r.getBoundingClientRect(); n += 1;
          const gap = Math.min(Math.abs(sh.left - dg.right), Math.abs(dg.left - sh.right));
          if (gap < 2) bad.push(`${e.dataset.slot || e.className}: "${s}" gap ${gap.toFixed(1)}`);
        }
        return { checked: n, bad };
      });
      await go(page, 'home');
      note[scheme] = await page.evaluate(() => ({ text: document.querySelector('#panel-home').innerText.includes('בגרסה עתידית'), el: Boolean(document.querySelector('#panel-home .tools-note')) }));
      await go(page, 'checklist');
      bag[scheme] = await page.$$eval('#panel-checklist .itin-transfers-link', (els) => els.filter((e) => e.getClientRects().length).map((e) => getComputedStyle(e).borderTopStyle));
      await ctx.close();
    }
    pass('FILTER', ['light', 'dark'].every((k) => filter[k].position === 'sticky' && !filter[k].transparent && filter[k].hitInBar), filter);
    pass('NOTE', ['light', 'dark'].every((k) => !note[k].text && !note[k].el), note);
    pass('BAG', ['light', 'dark'].every((k) => bag[k].length === 2 && bag[k].every((s) => s === 'solid')), bag);
    pass('AMOUNT', ['light', 'dark'].every((k) => amount[k].checked >= 8 && amount[k].bad.length === 0), amount);

    // PHOTO1 + GOLD (settings, the sample trip has one photo record; signed out)
    {
      const { ctx, page } = await open(browser, base, { seed, route: 'settings' });
      await page.waitForFunction(() => document.querySelector('[data-slot="photos-size"]')?.textContent.trim());
      const line = (await page.textContent('[data-slot="photos-size"]')).trim();
      pass('PHOTO1', /^תמונה אחת, בערך /.test(line) && !/1 תמונות/.test(line), { line });
      const gold = await page.$$eval('[data-slot="cloud-actions"] .btn', (bs) => bs.filter((b) => !b.hidden && b.getClientRects().length).map((b) => ({ a: b.dataset.cloud, primary: b.classList.contains('btn-primary') })));
      const primaries = gold.filter((b) => b.primary).map((b) => b.a);
      pass('GOLD', primaries.length === 1 && primaries[0] === 'signin' && gold.some((b) => b.a === 'share'), { buttons: gold });
      await page.screenshot({ path: path.join(OUT, `settings-light-390-run${RUN}.png`) });
      await ctx.close();
    }

    // EMPTY: fresh install, then save a budget
    {
      const { ctx, page } = await open(browser, base, { route: 'money' });
      const before = await page.$eval('.money-split', (e) => !e.getClientRects().length);
      await page.screenshot({ path: path.join(OUT, `money-empty-light-390-run${RUN}.png`) });
      await page.fill('[data-form="total"] [name="total"]', '15000');
      await page.click('[data-form="total"] [type="submit"]');
      await page.waitForSelector('[data-slot="total-show"]:not([hidden])');
      const after = await page.$eval('.money-split', (e) => e.getClientRects().length > 0);
      pass('EMPTY', before && after, { hiddenWhenEmpty: before, shownWithBudget: after });
      await ctx.close();
    }

    // WIDTH
    const wide = [];
    for (const scheme of ['light', 'dark']) for (const w of [320, 390, 1440]) {
      const { ctx, page } = await open(browser, base, { seed, route: 'home', w, h: w === 1440 ? 900 : 760, scheme });
      for (const r of ['home', 'money', 'checklist', 'settings']) {
        await go(page, r);
        const over = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        if (over > 0) wide.push(`${scheme} ${w} ${r}: +${over}px`);
      }
      await ctx.close();
    }
    pass('WIDTH', wide.length === 0, { wide });
  } finally {
    pass('RUN', errors.length === 0 && outside.length === 0, { errors, outside });
    await browser.close();
    server.kill();
  }
  const fails = Object.values(results).filter((r) => r.result !== 'PASS').length;
  fs.writeFileSync(path.join(OUT, `results-run${RUN}.json`), JSON.stringify(results, null, 1));
  for (const [k, v] of Object.entries(results)) console.log(`${v.result.padEnd(5)} ${k}`, v.result === 'PASS' ? '' : JSON.stringify(v));
  console.log(`design-141: ${Object.keys(results).length - fails} PASS, ${fails} FAIL`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
