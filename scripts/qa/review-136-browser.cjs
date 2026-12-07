// 1.3.6 browser checks: the five fixes of the 2026-12-02 product review (sample data only, rule 16; no network beyond
// the local server). Fresh install = the app as a new phone sees it (1.4.2: no dates and no budget yet).
// SETUP     home "הקמת הטיול": the gold (primary) button is the next step still open. 1.4.2: a new install has no dates
//           and no budget, so the dates button is gold and the budget one is quiet; after a budget, dates stays gold
// NOBUDGET  home today card without a budget: no "בבית" (we are on home), and a button "להגדרת תקציב" opens the budget
//           sheet. The budget screen's line points to the card above it, also without "בבית"
// EXPENSE   a new expense starts with the category and currency of the last expense added (not always "טיסה" and ₪);
//           the very first expense still starts with the first category and ₪
// JUMP      lists: each of the four section notes (הכנות, תיק יד, מזוודה, אחרי הנחיתה) is a button; tapping it scrolls
//           to that section's first group; its heading lands in view, not behind the sticky search bar, and gets focus
// MISSING   a photo whose file is not on the phone: the tile's text fits inside the tile (no clipped words) at 390 in
//           the calendar, summary and photos screens; the full sentence stays in the tile's name and title
// BUDGET    (round 2) light and dark: the ring and the list both say "נשאר להוציא", with the same amount; "לפני מה
//           שמתוכנן" shows only once something is planned (it then differs); no "פנוי אחרי/לפני התכנון" on the screen
// ROUTE     (round 2) light and dark, mid-trip: done, today and ahead tags each show one Hebrew word, nothing drawn before it
// RUN       no page errors, no request outside the local server
// QA_OUT (default docs/evidence/1.3.6/browser), PORT (default 8261), RUN.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { sampleState } = require('./lib/sample-trip.cjs');
const { richState } = require('./lib/rich-trip.cjs');
const { ROOT, startServer } = require('./lib/cloud-owner.cjs');

const OUT = path.resolve(ROOT, process.env.QA_OUT ?? 'docs/evidence/1.3.6/browser');
fs.mkdirSync(OUT, { recursive: true });
const PORT = Number(process.env.PORT ?? 8261);
const RUN = process.env.RUN ?? '1';
const results = {}; const errors = []; const outside = [];
const pass = (id, ok, detail = {}) => { results[id] = { result: ok ? 'PASS' : 'FAIL', ...detail }; };

async function open(browser, base, { seed = null, route = 'home', w = 390, h = 844, scheme = 'light', time = null } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, serviceWorkers: 'block', reducedMotion: 'reduce', deviceScaleFactor: 1 });
  if (seed) await ctx.addInitScript((x) => { if (!localStorage.getItem('tisa:v1')) localStorage.setItem('tisa:v1', x); }, JSON.stringify({ ...seed, settings: { ...seed.settings, theme: scheme } }));
  const page = await ctx.newPage();
  if (time) await page.clock.setFixedTime(new Date(time));
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('request', (r) => { const u = r.url(); if (!u.startsWith(base) && !u.startsWith('data:') && !u.startsWith('blob:')) outside.push(u); });
  await page.goto(`${base}index.html#/${route}`);
  await page.waitForSelector(`#panel-${route}:not([hidden])`);
  await page.evaluate(() => document.fonts.ready);
  return { ctx, page };
}
const isGold = (page, step) => page.$eval(`[data-step="${step}"]`, (b) => b.classList.contains('metal-btn') && !b.classList.contains('btn-ghost'));

(async () => {
  const { server, base } = await startServer(PORT);
  const browser = await chromium.launch();
  try {
    // SETUP + NOBUDGET (home), on a fresh install
    {
      const { ctx, page } = await open(browser, base);
      const budgetGold = await isGold(page, 'budget');
      const datesGold = await isGold(page, 'dates');
      const homeText = await page.textContent('[data-slot="today-money"]');
      const btn = page.locator('[data-slot="today-set-budget"]');
      const btnShown = await btn.isVisible().catch(() => false);
      let opened = false;
      if (btnShown) { await btn.click(); opened = await page.waitForSelector('#dlg-budget[open]', { timeout: 3000 }).then(() => true, () => false); }
      if (opened) {
        await page.fill('#dlg-budget input[name="amount"]', '15000');
        await page.click('#dlg-budget [type="submit"]');
        await page.waitForSelector('#dlg-budget[open]', { state: 'detached' });
      }
      const afterDatesGold = await isGold(page, 'dates');
      const afterBtnShown = await btn.isVisible().catch(() => false);
      pass('SETUP', datesGold && !budgetGold && afterDatesGold, // 1.4.2: a new install has no dates, so dates is the first open step
        { budgetGold, datesGold, afterBothDoneDatesGold: afterDatesGold });
      await ctx.close();
      const m = await open(browser, base, { route: 'money' });
      const moneyText = await m.page.textContent('[data-slot="money-today"]');
      await m.ctx.close();
      pass('NOBUDGET', !homeText.includes('בבית') && btnShown && opened && !afterBtnShown && !moneyText.includes('בבית'),
        { homeText, btnShown, opened, hiddenOnceSet: !afterBtnShown, moneyText });
    }
    // EXPENSE: first one starts with flight + ILS; after a food expense in THB, the next starts with food + THB
    {
      const seed = await sampleState();
      const { ctx, page } = await open(browser, base, { seed, route: 'money' });
      const openNew = async () => { await page.click('#panel-money [data-action="expense-add"]'); await page.waitForSelector('#dlg-expense[open]'); };
      const values = () => page.$eval('#dlg-expense form', (f) => ({ category: f.category.value, currency: f.currency.value }));
      await openNew();
      const first = await values();
      await page.fill('#dlg-expense input[name="amount"]', '120');
      await page.selectOption('#dlg-expense select[name="currency"]', 'THB');
      await page.selectOption('#dlg-expense select[name="category"]', 'food');
      await page.click('#dlg-expense [type="submit"]');
      await page.waitForSelector('#dlg-expense[open]', { state: 'detached' });
      await openNew();
      const second = await values();
      await page.click('#dlg-expense [data-close]');
      await ctx.close();
      pass('EXPENSE', first.category === 'flight' && first.currency === 'ILS' && second.category === 'food' && second.currency === 'THB', { first, second });
    }
    // JUMP: lists, 390
    {
      const seed = await sampleState();
      const { ctx, page } = await open(browser, base, { seed, route: 'checklist' });
      const out = {};
      for (const sec of ['prep', 'carry', 'bag', 'arrival']) {
        const b = page.locator(`#panel-checklist [data-jump="${sec}"]`);
        if (!(await b.count())) { out[sec] = { button: false }; continue; }
        const tag = await b.evaluate((x) => x.tagName);
        await b.click();
        await page.waitForFunction((s) => document.activeElement?.closest?.(`.list-group[data-section="${s}"]`), sec, { timeout: 3000 }).catch(() => {});
        out[sec] = await page.evaluate((s) => {
          const g = document.querySelector(`#panel-checklist .list-group[data-section="${s}"]`);
          if (!g) return { group: false };
          const h = g.querySelector('h3').getBoundingClientRect();
          const hit = document.elementFromPoint(h.left + h.width / 2, h.top + h.height / 2);
          // seen = the heading itself is on top at its centre (not behind the sticky search bar or the tab bar)
          return { focused: g.contains(document.activeElement), top: Math.round(h.top), inView: h.top >= 0 && h.bottom <= innerHeight, seen: Boolean(hit && g.querySelector('h3').contains(hit)) };
        }, sec);
        out[sec].tag = tag;
      }
      await ctx.close();
      pass('JUMP', Object.values(out).every((x) => x.tag === 'BUTTON' && x.focused && x.inView && x.seen), out);
    }
    // MISSING: the sample photo is in the trip, its file is not in IndexedDB
    {
      const seed = await richState();
      const out = {};
      for (const route of ['calendar', 'summary', 'photos']) {
        const { ctx, page } = await open(browser, base, { seed, route });
        await page.waitForSelector(`#panel-${route} .is-missing .photo-missing`, { timeout: 5000 }).catch(() => {});
        out[route] = await page.$$eval(`#panel-${route} .is-missing`, (tiles) => tiles.filter((t) => t.offsetParent).map((t) => {
          const s = t.querySelector('.photo-missing');
          const tb = t.getBoundingClientRect(); const sb = s.getBoundingClientRect();
          const name = t.getAttribute('aria-label') ?? '';
          return { fits: s.scrollHeight <= s.clientHeight + 1 && s.scrollWidth <= s.clientWidth + 1 && sb.top >= tb.top - 1 && sb.bottom <= tb.bottom + 1,
            named: name.includes('לא נמצאת'), title: (t.getAttribute('title') ?? '').includes('לא נמצאת'), w: Math.round(tb.width), h: Math.round(tb.height) };
        }));
        await page.screenshot({ path: path.join(OUT, `missing-${route}-390-run${RUN}.png`) });
        await ctx.close();
      }
      const all = Object.values(out).flat();
      pass('MISSING', all.length >= 3 && all.every((x) => x.fits && x.named && x.title), out);
    }
    // BUDGET (round 2): one name for what is left ("נשאר להוציא") in the ring and in the list; the "before what is
    // planned" line only when it differs; no "פנוי אחרי/לפני התכנון" left on the screen; the figures themselves unchanged
    for (const scheme of ['light', 'dark']) {
      const seed = await sampleState();
      const { ctx, page } = await open(browser, base, { seed, route: 'money', scheme });
      const read = () => page.evaluate(() => {
        const vis = (s) => { const n = document.querySelector(s); return Boolean(n && !n.hidden && n.offsetParent); };
        const hero = document.querySelector('#panel-money .money-hero').innerText;
        return { ring: document.querySelector('#money-free-label').textContent.trim(), free: document.querySelector('[data-slot="money-free"]').textContent.trim(),
          row: document.querySelector('[data-i18n="money.freeShort"]').textContent.trim(), rowAmount: document.querySelector('[data-slot="money-free-small"]').textContent.trim(),
          beforeShown: vis('[data-slot="money-free-before"]'), before: document.querySelector('[data-slot="money-free-before"]').textContent.trim(),
          oldWords: /פנוי (אחרי|לפני) התכנון/.test(hero), today: document.querySelector('[data-slot="money-today"]').textContent.trim() };
      });
      const a = await read();
      await page.click('#panel-money [data-action="expense-add"]'); await page.waitForSelector('#dlg-expense[open]');
      await page.fill('#dlg-expense input[name="amount"]', '1000'); await page.selectOption('#dlg-expense select[name="status"]', 'planned'); await page.selectOption('#dlg-expense select[name="category"]', 'food');
      await page.click('#dlg-expense [type="submit"]'); await page.waitForSelector('#dlg-expense[open]', { state: 'detached' });
      const b = await read();
      await page.screenshot({ path: path.join(OUT, `budget-390-${scheme}-run${RUN}.png`) });
      await ctx.close();
      pass(`BUDGET-${scheme}`, a.ring === 'נשאר להוציא' && a.row === a.ring && a.rowAmount === a.free && !a.beforeShown && !a.oldWords
        && b.beforeShown && /^לפני מה שמתוכנן: /.test(b.before) && b.free !== b.before.replace(/^[^:]*: /, '') && !b.oldWords && /^פנוי היום/.test(b.today), { a, b });
    }
    // ROUTE (round 2): each status tag shows one word, in Hebrew; nothing drawn before it (no DONE / AHEAD / NOW)
    for (const scheme of ['light', 'dark']) {
      const seed = await sampleState();
      const { ctx, page } = await open(browser, base, { seed, route: 'itinerary', scheme, time: '2030-12-26T05:00:00Z' });
      const tags = await page.$$eval('#panel-itinerary :is(.stop-status, .stop-badge-today)', (l) => l.filter((n) => n.offsetParent).map((n) => {
        const c = getComputedStyle(n, '::before').content;
        return { kind: n.className, text: n.textContent.trim(), before: c === 'none' || c === 'normal' ? '' : c };
      }));
      await page.screenshot({ path: path.join(OUT, `route-390-${scheme}-run${RUN}.png`) });
      await ctx.close();
      const kinds = new Set(tags.map((x) => x.kind));
      pass(`ROUTE-${scheme}`, kinds.size === 3 && tags.every((x) => x.before === '' && /^[֐-׿ ]+$/.test(x.text)), { kinds: [...kinds], tags: tags.slice(0, 4) });
    }
    pass('RUN', errors.length === 0 && outside.length === 0, { errors, outside });
  } finally {
    await browser.close();
    server.kill();
  }
  const fail = Object.values(results).filter((r) => r.result === 'FAIL').length;
  fs.writeFileSync(path.join(OUT, `review-136-run${RUN}.json`), JSON.stringify({ run: RUN, pass: Object.keys(results).length - fail, fail, results }, null, 1));
  for (const [id, r] of Object.entries(results)) console.log(r.result, id);
  console.log(`review-136: ${Object.keys(results).length - fail} PASS, ${fail} FAIL`);
  process.exit(fail ? 1 : 0);
})();
