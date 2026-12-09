// 1.5.0 browser checks: backgrounds for the tool screens (owner, 2026-12-09, final plan section 5, as mocked).
// Sample trip only (rule 16); no network beyond the local server; waits for UI state, not fixed sleeps (rule 6).
// BG      transfers, calendar, photos, saved places, luggage weight, smart bag, light and dark: the approved image (or the
//         plain page with the gold contour lines, dark places), and every image loads
// STILL   with motion allowed: no animation on body::before or body::after on any of these screens (no time motion,
//         no scroll motion), and html::after has nothing (no mist, no window frame)
// SAME    light home, dark budget, "מידע וחירום" (light and dark): the same layers as before (compared with BEFORE_DIR,
//         a copy of main, when given; else the known 1.4.8 values)
// ONB     the onboarding flow (a fresh install, dark and light) does not show any of these backgrounds
// SCROLL  no sideways scroll on the six screens, light and dark, 390 and 1440
// CON-IMG every text straight on the new backgrounds (design-130 method), 390 and 1440, top and scrolled: 4.5:1 (3:1 large);
//         gradient-filled titles are reported apart; with BEFORE_DIR nothing may get worse past the bar
// RUN     no page errors, no request outside the local server
// QA_OUT (default docs/evidence/1.5.0/browser), PORT (default 8150), RUN, BEFORE_DIR (optional).
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { sampleState } = require('./lib/sample-trip.cjs');
const { ROOT, startServer } = require('./lib/cloud-owner.cjs');
const { measure } = require('./lib/con-img.cjs');

const OUT = path.resolve(ROOT, process.env.QA_OUT ?? 'docs/evidence/1.5.0/browser');
fs.mkdirSync(OUT, { recursive: true });
const PORT = Number(process.env.PORT ?? 8150);
const RUN = process.env.RUN ?? '1';
const BEFORE_DIR = process.env.BEFORE_DIR;
const TIME = '2030-12-26T05:00:00Z';
const results = {}; const errors = []; const outside = [];
const pass = (id, ok, detail = {}) => { results[id] = { result: ok ? 'PASS' : 'FAIL', ...detail }; };
const frames = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
const PANELS = ['transfers', 'calendar', 'photos', 'places', 'luggage', 'smart-bag'];
const WANT = {
  'transfers-light': 'home-light-mist.webp', 'transfers-dark': 'tools-dark-lagoon.webp',
  'calendar-light': 'settings-light-contour.svg', 'calendar-dark': 'home-dark-gold.webp',
  'photos-light': 'home-light-mist.webp', 'photos-dark': 'tools-dark-lagoon.webp',
  'places-light': 'settings-light-contour.svg', 'places-dark': null,
  'luggage-light': 'route-light-sea.webp', 'luggage-dark': 'route-dark-storm.webp',
  'smart-bag-light': 'route-light-sea.webp', 'smart-bag-dark': 'route-dark-storm.webp',
};

async function open(browser, base, { theme, w = 390, h = 844, panel, reduce = true, seed = true, watch = true }) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: theme, serviceWorkers: 'block', reducedMotion: reduce ? 'reduce' : 'no-preference', deviceScaleFactor: 1, bypassCSP: true });
  if (seed) { const s = await sampleState(); await ctx.addInitScript((x) => { if (!localStorage.getItem('tisa:v1')) localStorage.setItem('tisa:v1', x); }, JSON.stringify({ ...s, settings: { ...s.settings, theme } })); }
  const page = await ctx.newPage();
  if (watch) {
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('request', (r) => { const u = r.url(); if (!u.startsWith(base) && !u.startsWith('data:') && !u.startsWith('blob:')) outside.push(u); });
  }
  await page.clock.setFixedTime(new Date(TIME));
  await page.goto(`${base}index.html#/${panel ?? ''}`);
  await page.waitForFunction(() => document.querySelector('[data-slot="version-app"]')?.textContent.trim());
  if (seed) await page.waitForFunction((p) => { const el = document.querySelector(`#panel-${p}`); return el && !el.hidden; }, panel);
  await page.evaluate(() => Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 3000))]));
  await frames(page);
  return { ctx, page };
}
const layers = (page) => page.evaluate(() => {
  const b = getComputedStyle(document.body, '::before'); const a = getComputedStyle(document.body, '::after'); const h = getComputedStyle(document.documentElement, '::after');
  return { bg: b.backgroundImage, bgColor: b.backgroundColor, bgAnim: b.animationName, after: a.content !== 'none' ? { bg: a.backgroundColor, mask: a.maskImage || a.webkitMaskImage, opacity: a.opacity, anim: a.animationName } : null,
    htmlAfter: h.content !== 'none' ? h.backgroundImage : null };
});
async function scrollTo(page, y) {
  await page.evaluate((y) => window.scrollTo(0, y), y);
  await page.waitForFunction((y) => Math.abs(window.scrollY - Math.min(y, document.documentElement.scrollHeight - innerHeight)) < 1, y);
  await frames(page);
}
async function serve(dir, port) {
  const s = spawn(process.execPath, [path.join(dir, 'scripts/serve.js')], { cwd: dir, env: { ...process.env, PORT: String(port) }, stdio: 'ignore' });
  for (let i = 0; i < 50; i += 1) { try { await fetch(`http://127.0.0.1:${port}/`); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  return { server: s, base: `http://127.0.0.1:${port}/` };
}

(async () => {
  const { server, base } = await startServer(PORT);
  const before = BEFORE_DIR ? await serve(BEFORE_DIR, PORT + 1000) : null;
  const browser = await chromium.launch();
  try {
    // ---------- BG ----------
    const bg = {};
    for (const [id, img] of Object.entries(WANT)) {
      const theme = id.endsWith('dark') ? 'dark' : 'light'; const panel = id.slice(0, -(theme.length + 1));
      const { ctx, page } = await open(browser, base, { theme, panel });
      const L = await layers(page);
      const loaded = await page.evaluate(async (f) => { const r = await fetch(`./assets/bg/${f}`); return r.ok && (await r.blob()).size > 1000; }, img ?? 'settings-light-contour.svg');
      const ok = img ? L.bg.includes(img) && L.after === null : L.bg === 'none' && !!L.after && /settings-light-contour\.svg/.test(L.after.mask) && L.after.opacity === '0.5';
      bg[id] = { image: img, layer: L, loaded, ok: ok && loaded };
      await page.screenshot({ path: path.join(OUT, `bg-${id}.jpg`), quality: 82 });
      await ctx.close();
    }
    pass('BG', Object.values(bg).every((v) => v.ok), { screens: bg });

    // ---------- STILL ----------
    {
      const still = {};
      for (const theme of ['light', 'dark']) {
        const { ctx, page } = await open(browser, base, { theme, panel: 'transfers', reduce: false });
        for (const p of PANELS) {
          await page.evaluate((x) => { location.hash = `#/${x}`; }, p);
          await page.waitForFunction((x) => !document.querySelector(`#panel-${x}`).hidden, p); await frames(page);
          await scrollTo(page, 300);
          const L = await layers(page);
          still[`${p}-${theme}`] = { bgAnim: L.bgAnim, afterAnim: L.after?.anim ?? 'none', htmlAfter: L.htmlAfter, anims: await page.evaluate(() => document.getAnimations().filter((a) => /body|html/i.test(a.effect?.target?.tagName ?? '') || a.effect?.pseudoElement).map((a) => a.animationName ?? '')) };
          await scrollTo(page, 0);
        }
        await ctx.close();
      }
      pass('STILL', Object.values(still).every((s) => s.bgAnim === 'none' && s.afterAnim === 'none' && s.htmlAfter === null && s.anims.length === 0), { still });
    }

    // ---------- SAME ----------
    {
      const same = {};
      for (const [panel, theme] of [['home', 'light'], ['money', 'dark'], ['info', 'light'], ['info', 'dark']]) {
        // the theme colour can still be settling on the first frames: read when two reads 300 ms apart agree; hosts differ
        const settled = async (pg) => { let x = await layers(pg); for (let i = 0; i < 10; i += 1) { await pg.waitForTimeout(300); const y = await layers(pg); if (JSON.stringify(x) === JSON.stringify(y)) break; x = y; } return JSON.parse(JSON.stringify(x).replace(/http:\/\/127\.0\.0\.1:\d+\//g, '/')); };
        const now = await open(browser, base, { theme, panel });
        const a = await settled(now.page); await now.ctx.close();
        let b = null;
        if (before) { const was = await open(browser, before.base, { theme, panel, watch: false }); b = await settled(was.page); await was.ctx.close(); }
        same[`${panel}-${theme}`] = { now: a, before: b, ok: b ? JSON.stringify(a) === JSON.stringify(b) : true };
      }
      pass('SAME', Object.values(same).every((s) => s.ok) && !!before, { same, comparedWithBefore: !!before });
    }

    // ---------- ONB ----------
    {
      const onb = {};
      for (const theme of ['light', 'dark']) {
        const { ctx, page } = await open(browser, base, { theme, seed: false });
        await page.waitForFunction(() => document.documentElement.dataset.onboarding === 'open');
        const L = await layers(page);
        onb[theme] = { layer: L, ok: !/tools-dark-lagoon|route-light-sea|route-dark-storm/.test(L.bg) && L.after === null };
        await ctx.close();
      }
      pass('ONB', Object.values(onb).every((o) => o.ok), onb);
    }

    // ---------- SCROLL ----------
    const side = {};
    for (const theme of ['light', 'dark']) for (const w of [390, 1440]) {
      const { ctx, page } = await open(browser, base, { theme, w, h: w === 390 ? 844 : 900, panel: 'transfers' });
      for (const p of PANELS) {
        await page.evaluate((x) => { location.hash = `#/${x}`; }, p);
        await page.waitForFunction((x) => !document.querySelector(`#panel-${x}`).hidden, p); await frames(page);
        side[`${p}-${theme}-${w}`] = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      }
      await ctx.close();
    }
    pass('SCROLL', Object.values(side).every((v) => v <= 0), { overflow: side });

    // ---------- CON-IMG ----------
    const con = {}; const fails = []; const worse = []; const clip = [];
    for (const id of Object.keys(WANT)) for (const [w, h] of [[390, 844], [1440, 900]]) {
      const theme = id.endsWith('dark') ? 'dark' : 'light'; const panel = id.slice(0, -(theme.length + 1));
      const key = `${id}-${w}`; con[key] = {};
      const now = await open(browser, base, { theme, w, h, panel });
      const was = before ? await open(browser, before.base, { theme, w, h, panel, watch: false }) : null;
      for (const y of [0, 450]) {
        await scrollTo(now.page, y); const a = await measure(now.page, panel);
        let b = null; if (was) { await scrollTo(was.page, y); b = await measure(was.page, panel); }
        con[key][y] = { now: a, ...(b ? { before: b } : {}) };
        for (const r of a) {
          if (r.clip) { clip.push({ key, scroll: y, text: r.text, worst: r.worst, before: b?.find((x) => x.text === r.text)?.worst ?? null }); continue; }
          if (r.known) continue;
          const old = b?.find((x) => x.text === r.text);
          if (r.worst < r.need) fails.push({ key, scroll: y, ...r, before: old?.worst ?? null });
          if (old && old.worst >= old.need && r.worst < old.need) worse.push({ key, scroll: y, ...r, before: old.worst });
        }
        if (y === 0 && RUN === '1') await now.page.screenshot({ path: path.join(OUT, `con-${id}-${w}.jpg`), quality: 82 });
      }
      await now.ctx.close(); if (was) await was.ctx.close();
    }
    const lowest = {}; for (const [k, s] of Object.entries(con)) { const all = Object.values(s).flatMap((v) => v.now.filter((r) => !r.known && !r.clip)); if (all.length) { const m = all.reduce((p, q) => (q.worst / q.need < p.worst / p.need ? q : p)); lowest[k] = { text: m.text, worst: m.worst, need: m.need }; } }
    pass('CON-IMG', fails.length === 0 && worse.length === 0, { fails, worse, lowest, gradientTitles: clip, comparedWithBefore: !!before });
    fs.writeFileSync(path.join(OUT, `con-img-run${RUN}.json`), JSON.stringify(con, null, 1));

    pass('RUN', errors.length === 0 && outside.length === 0, { errors, outside });
  } finally {
    await browser.close(); server.kill(); if (before) before.server.kill();
  }
  fs.writeFileSync(path.join(OUT, `results-run${RUN}.json`), JSON.stringify(results, null, 1));
  const failed = Object.entries(results).filter(([, v]) => v.result !== 'PASS').map(([k]) => k);
  console.log(Object.entries(results).map(([k, v]) => `${v.result} ${k}`).join('\n'));
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
