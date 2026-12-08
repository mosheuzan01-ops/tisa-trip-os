// 1.3.3 browser checks (owner, 2026-11-30; sample trip only, rule 16; no network beyond the local server).
// BG        dark home = home-dark-sunset, dark tools = tools-dark-lagoon; light home (beach), light tools (mist) and dark
//           budget (gold) unchanged; each image really loads (390, 430x932 = iPhone 16 Plus, 1440)
// FRONT     pass on its front side: the budget link is invisible, out of Tab order and out of the accessibility tree
// BACK      pass on its budget side: the link is visible, lies over the title "תקציב הטיול", the arrow sits right after the
//           title text (RTL: to its left), the touch target is 44px high, light and dark, 390 / 430 / 1440
// GO        tapping the title opens #/money (panel-money shown); the pass stays on its budget side
// OTHER     tapping elsewhere on the pass (the figures) still flips it back, and the address stays #/home
// KEY       keyboard: Enter on the pass flips it, Tab reaches the link (focus ring shown), Enter opens #/money
// NAME      the link is a button named "פתיחת מסך התקציב" (the English string is checked in tests/qa-133.test.js)
// HISTORY   the phone's Back returns from the budget screen to home
// DATA      none of this writes the saved data: tisa:v1 is byte for byte the same
// OFFLINE   the two new images are precached; offline, the dark home and dark tools still show them
// RUN       no page errors, no request outside the local server
// QA_OUT (default docs/evidence/1.3.3/browser), PORT (default 8253), RUN.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { sampleState } = require('./lib/sample-trip.cjs');
const { ROOT, startServer } = require('./lib/cloud-owner.cjs');

const OUT = path.resolve(ROOT, process.env.QA_OUT ?? 'docs/evidence/1.3.3/browser');
fs.mkdirSync(OUT, { recursive: true });
const PORT = Number(process.env.PORT ?? 8253);
const RUN = process.env.RUN ?? '1';
const TIME = '2030-12-26T05:00:00Z';
const SIZES = [{ n: '390', w: 390, h: 844 }, { n: '430', w: 430, h: 932 }, { n: '1440', w: 1440, h: 900 }];
const WANT = {
  light: { home: 'home-light-clouds-far.webp', /* 1.4.8: plane window (window-148) */ tools: 'home-light-mist.webp', money: 'home-light-mist.webp' },
  dark: { home: 'home-dark-sunset.webp', tools: 'tools-dark-lagoon.webp', money: 'budget-dark-night.webp' }, // 1.4.7: night sky (bg-147)
};
const results = {}; const errors = []; const outside = [];
const pass = (id, ok, detail = {}) => { results[id] = { result: ok ? 'PASS' : 'FAIL', ...detail }; };

async function open(browser, base, { theme, w, h, sw = false, motion = 'reduce' }) {
  const seed = await sampleState();
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: theme, serviceWorkers: sw ? 'allow' : 'block', reducedMotion: motion, deviceScaleFactor: 1 });
  await ctx.addInitScript((x) => { if (!localStorage.getItem('tisa:v1')) localStorage.setItem('tisa:v1', x); },
    JSON.stringify({ ...seed, settings: { ...seed.settings, theme } }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('request', (r) => { const u = r.url(); if (!u.startsWith(base) && !u.startsWith('data:') && !u.startsWith('blob:')) outside.push(u); });
  await page.clock.setFixedTime(new Date(TIME));
  await page.goto(`${base}index.html#/home`);
  await page.waitForSelector('#panel-home:not([hidden]) .pass');
  await page.evaluate(() => document.fonts.ready);
  return { ctx, page };
}
const frames = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
async function goTab(page, tab) {
  await page.click(`.tabbar [aria-controls="panel-${tab}"]`);
  await page.waitForSelector(`#panel-${tab}:not([hidden])`);
  await frames(page);
}
async function flip(page, want) {
  if (await page.getAttribute('.pass', 'aria-pressed') !== want) {
    await page.click('.pass', { position: { x: 30, y: 150 } });
    await page.waitForFunction((v) => document.querySelector('.pass').getAttribute('aria-pressed') === v, want);
  }
  await page.mouse.move(0, 0);
  await page.waitForTimeout(200);
  await frames(page);
}
const bgOf = (page) => page.evaluate(() => getComputedStyle(document.body, '::before').backgroundImage);
const imageLoads = (page, file) => page.evaluate(async (f) => { const i = new Image(); i.src = `./assets/bg/${f}`; try { await i.decode(); return i.naturalWidth > 0; } catch { return false; } }, file);
const linkState = (page) => page.evaluate(() => {
  const a = document.querySelector('.budget-title-link'); const cs = getComputedStyle(a);
  const t = document.querySelector('.back-title'); const r = a.getBoundingClientRect(); const tr = t.getBoundingClientRect();
  const icon = a.querySelector('.icon').getBoundingClientRect(); const copy = a.querySelector('.budget-title-copy').getBoundingClientRect();
  return { visibility: cs.visibility, opacity: cs.opacity, color: cs.color, height: Math.round(r.height), label: a.getAttribute('aria-label'),
    overTitle: r.left <= tr.right && r.right >= tr.left && r.top <= tr.bottom && r.bottom >= tr.top,
    // the copy of the title sits where the title is (within 2px), so the arrow lands right after the visible text
    copyOnTitle: Math.abs(copy.top - tr.top) <= 8 && Math.abs(copy.right - tr.right) <= 2,
    arrowAfter: document.dir === 'rtl' || document.documentElement.dir === 'rtl' ? icon.right <= copy.left + 1 : icon.left >= copy.right - 1 };
});
const saved = (page) => page.evaluate(() => localStorage.getItem('tisa:v1'));

(async () => {
  const { server, base } = await startServer(PORT);
  const browser = await chromium.launch();
  try {
    // ---------- BG ----------
    const bg = {};
    for (const theme of ['light', 'dark']) for (const s of SIZES) {
      const { ctx, page } = await open(browser, base, { theme, w: s.w, h: s.h });
      for (const tab of ['home', 'tools', 'money']) {
        if (tab !== 'home') await goTab(page, tab);
        const img = await bgOf(page); const want = WANT[theme][tab];
        bg[`${theme}-${s.n}-${tab}`] = { ok: img.includes(want) && await imageLoads(page, want), want };
        await page.screenshot({ path: path.join(OUT, `${tab}-${theme}-${s.n}.png`) });
      }
      await ctx.close();
    }
    pass('BG', Object.values(bg).every((x) => x.ok), { bad: Object.entries(bg).filter(([, x]) => !x.ok) });

    // ---------- FRONT / BACK / GO / OTHER / HISTORY / DATA ----------
    const front = {}; const back = {}; const go = {}; const other = {}; const hist = {}; const data = {};
    for (const theme of ['light', 'dark']) for (const s of SIZES) {
      const k = `${theme}-${s.n}`;
      const { ctx, page } = await open(browser, base, { theme, w: s.w, h: s.h });
      const before = await saved(page);
      await flip(page, 'false');
      const f = await linkState(page);
      const inTree = await page.getByRole('button', { name: 'פתיחת מסך התקציב' }).count();
      front[k] = { ok: f.visibility === 'hidden' && inTree === 0, f, inTree };
      await flip(page, 'true');
      const b = await linkState(page);
      back[k] = { ok: b.visibility === 'visible' && b.opacity === '1' && b.overTitle && b.copyOnTitle && b.arrowAfter && b.height >= 44 && b.color === 'rgba(0, 0, 0, 0)', b };
      await page.locator('.pass').screenshot({ path: path.join(OUT, `pass-back-${k}.png`) });
      // the figures: still a flip, still home
      await page.click('.kpis', { position: { x: 10, y: 10 } });
      await page.waitForFunction(() => document.querySelector('.pass').getAttribute('aria-pressed') === 'false');
      other[k] = { ok: (await page.evaluate(() => location.hash)) === '#/home' };
      await flip(page, 'true');
      await page.click('.budget-title-link');
      await page.waitForSelector('#panel-money:not([hidden])');
      go[k] = { ok: (await page.evaluate(() => location.hash)) === '#/money' && (await page.getAttribute('.pass', 'aria-pressed')) === 'true' };
      await page.goBack();
      await page.waitForSelector('#panel-home:not([hidden])');
      hist[k] = { ok: (await page.evaluate(() => location.hash)) === '#/home' };
      data[k] = { ok: (await saved(page)) === before };
      await ctx.close();
    }
    const all = (o) => Object.values(o).every((x) => x.ok);
    const bad = (o) => Object.fromEntries(Object.entries(o).filter(([, x]) => !x.ok));
    pass('FRONT', all(front), { bad: bad(front) });
    pass('BACK', all(back), { bad: bad(back), sample: back['light-390']?.b });
    pass('GO', all(go), { bad: bad(go) });
    pass('OTHER', all(other), { bad: bad(other) });
    pass('HISTORY', all(hist), { bad: bad(hist) });
    pass('DATA', all(data), { bad: bad(data) });

    // ---------- KEY ----------
    {
      const { ctx, page } = await open(browser, base, { theme: 'dark', w: 390, h: 844 });
      await page.focus('.pass');
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => document.querySelector('.pass').getAttribute('aria-pressed') === 'true');
      await page.waitForTimeout(100);
      await page.keyboard.press('Tab');
      const focus = await page.evaluate(() => { const a = document.activeElement; return { link: a.classList.contains('budget-title-link'), ring: getComputedStyle(a).outlineStyle !== 'none' && parseFloat(getComputedStyle(a).outlineWidth) >= 2 }; });
      await page.screenshot({ path: path.join(OUT, 'key-focus-dark-390.png'), clip: await page.locator('.home-pass-slot').boundingBox() });
      await page.keyboard.press('Enter');
      await page.waitForSelector('#panel-money:not([hidden])');
      const hash = await page.evaluate(() => location.hash);
      await ctx.close();
      pass('KEY', focus.link && focus.ring && hash === '#/money', { focus, hash });
    }

    // ---------- NAME ----------
    {
      const { ctx, page } = await open(browser, base, { theme: 'light', w: 390, h: 844 });
      await flip(page, 'true');
      const he = await page.getByRole('button', { name: 'פתיחת מסך התקציב' }).count();
      await ctx.close();
      pass('NAME', he === 1, { he });
    }

    // ---------- OFFLINE ----------
    {
      const { ctx, page } = await open(browser, base, { theme: 'dark', w: 390, h: 844, sw: true });
      await page.evaluate(async () => { await navigator.serviceWorker.ready; });
      await page.waitForFunction(async () => { for (const k of await caches.keys()) if (await (await caches.open(k)).match('./assets/bg/tools-dark-lagoon.webp')) return true; return false; }, null, { timeout: 30000 }).catch(() => {});
      const cached = await page.evaluate(async () => { const out = {}; for (const f of ['home-dark-sunset', 'tools-dark-lagoon']) { out[f] = false; for (const k of await caches.keys()) if (await (await caches.open(k)).match(`./assets/bg/${f}.webp`)) out[f] = true; } return out; });
      await ctx.setOffline(true);
      await page.reload(); await page.waitForSelector('#panel-home:not([hidden])');
      const offHome = await imageLoads(page, 'home-dark-sunset.webp');
      await goTab(page, 'tools');
      const offTools = await imageLoads(page, 'tools-dark-lagoon.webp') && (await bgOf(page)).includes('tools-dark-lagoon');
      await ctx.close();
      pass('OFFLINE', Object.values(cached).every(Boolean) && offHome && offTools, { cached, offHome, offTools });
    }
  } catch (e) { errors.push(String(e.stack ?? e)); } finally { await browser.close(); server.kill(); }

  pass('RUN', errors.length === 0 && outside.length === 0, { errors: errors.slice(0, 5), outside: outside.slice(0, 5) });
  fs.writeFileSync(path.join(OUT, `results-run${RUN}.json`), `${JSON.stringify(results, null, 1)}\n`);
  const ids = Object.keys(results); const failed = ids.filter((i) => results[i].result !== 'PASS');
  for (const i of ids) console.log(results[i].result, i);
  console.log(`${ids.length - failed.length}/${failed.length}`);
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
