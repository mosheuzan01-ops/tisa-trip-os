// 1.4.7 browser checks: new backgrounds (owner, 2026-12-08, design round 3, decisions 3, 4, 5).
// Sample trip only (rule 16); no network beyond the local server; waits for UI state, not fixed sleeps (rule 6).
// BG      dark budget: the night sky under --veil-night and the mist layer; light budget: unchanged (mist image);
//         settings and Travel Talk: the contour SVG (light), the gold texture (dark); every image loads
// MOVE    dark budget with motion allowed: the sky has the scroll motion and the 36s drift, the mist crosses the screen
//         (its position changes over time); the other screens have no new animation
// REDUCE  reduced motion: the sky and the mist stand still (no animation), the mist is still there
// ONB     the onboarding flow (a fresh install, dark) shows no mist
// SCROLL  no sideways scroll: budget, settings, Travel Talk, light and dark, 390 and 1440 (the mist layer is wide)
// CON-IMG text straight on the new backgrounds (design-130 method), 390 and 1440, reduced motion, top and scrolled:
//         4.5:1 (3:1 large); gradient-filled titles are reported apart (the method cannot judge them); with
//         BEFORE_DIR (a copy of main) each screen is also measured before, and nothing may get worse past the bar
// CON-MOVE the dark budget with motion allowed, 390 and 1440, at scroll 0, 300, 450 and 600: the sky drift and the mist
//         are stopped at 12 moments of their loops and every text straight on the sky is measured (the plane drifts
//         behind the rows): 4.5:1 (3:1 large); the budget rows (.money-split) are KNOWN by the owner (RULES.md rule 7)
//         and reported under knownMoving; a text partly under the bottom tab bar is left out (it is not meant to be read)
// RUN     no page errors, no request outside the local server
// QA_OUT (default docs/evidence/1.4.7/browser), PORT (default 8147), RUN, BEFORE_DIR (optional).
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { sampleState } = require('./lib/sample-trip.cjs');
const { ROOT, startServer } = require('./lib/cloud-owner.cjs');
const { measure } = require('./lib/con-img.cjs');

const OUT = path.resolve(ROOT, process.env.QA_OUT ?? 'docs/evidence/1.4.7/browser');
fs.mkdirSync(OUT, { recursive: true });
const PORT = Number(process.env.PORT ?? 8147);
const RUN = process.env.RUN ?? '1';
const BEFORE_DIR = process.env.BEFORE_DIR;
const TIME = '2030-12-26T05:00:00Z';
const results = {}; const errors = []; const outside = [];
const pass = (id, ok, detail = {}) => { results[id] = { result: ok ? 'PASS' : 'FAIL', ...detail }; };
const frames = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
const WANT = {
  'money-dark': { img: 'budget-dark-night.webp', veil: 'rgba(7, 7, 8, 0.5) 0%', mist: true },
  'money-light': { img: 'home-light-mist.webp' },
  'settings-light': { img: 'settings-light-contour.svg' }, 'talk-light': { img: 'settings-light-contour.svg' },
  'settings-dark': { img: 'home-dark-gold.webp' }, 'talk-dark': { img: 'home-dark-gold.webp' },
};

async function open(browser, base, { theme, w = 390, h = 844, panel = 'money', reduce = true, seed = true, watch = true }) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: theme, serviceWorkers: 'block', reducedMotion: reduce ? 'reduce' : 'no-preference', deviceScaleFactor: 1, bypassCSP: true });
  if (seed) { const s = await sampleState(); await ctx.addInitScript((x) => { if (!localStorage.getItem('tisa:v1')) localStorage.setItem('tisa:v1', x); }, JSON.stringify({ ...s, settings: { ...s.settings, theme } })); }
  const page = await ctx.newPage();
  if (watch) {
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('request', (r) => { const u = r.url(); if (!u.startsWith(base) && !u.startsWith('data:') && !u.startsWith('blob:')) outside.push(u); });
  }
  await page.clock.setFixedTime(new Date(TIME));
  await page.goto(`${base}index.html#/${panel}`);
  await page.waitForFunction(() => document.querySelector('[data-slot="version-app"]')?.textContent.trim());
  if (seed) await page.waitForFunction((p) => { const el = document.querySelector(`#panel-${p}`); return el && !el.hidden; }, panel);
  await page.evaluate(() => Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 3000))]));
  await frames(page);
  return { ctx, page };
}
const layers = (page) => page.evaluate(() => {
  const b = getComputedStyle(document.body, '::before'); const m = getComputedStyle(document.documentElement, '::after');
  return { bg: b.backgroundImage, bgAnim: b.animationName, mist: m.content !== 'none' ? m.backgroundImage : null, mistAnim: m.animationName, mistTranslate: m.translate, mistOpacity: m.opacity };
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
    for (const [id, want] of Object.entries(WANT)) {
      const [panel, theme] = id.split('-');
      const { ctx, page } = await open(browser, base, { theme, panel });
      const L = await layers(page);
      const loaded = await page.evaluate(async (f) => { const r = await fetch(`./assets/bg/${f}`); return r.ok && (await r.blob()).size > 10000; }, want.img);
      bg[id] = { image: want.img, usesImage: L.bg.includes(want.img), veil: want.veil ? L.bg.includes(want.veil) : null, mist: L.mist, loaded,
        ok: L.bg.includes(want.img) && loaded && (!want.veil || L.bg.includes(want.veil)) && (want.mist ? !!L.mist && L.mist.includes('budget-dark-mist.webp') : L.mist === null) };
      await page.screenshot({ path: path.join(OUT, `bg-${id}.jpg`), quality: 82 });
      await ctx.close();
    }
    pass('BG', Object.values(bg).every((v) => v.ok), { screens: bg });

    // ---------- MOVE / REDUCE ----------
    {
      const { ctx, page } = await open(browser, base, { theme: 'dark', panel: 'money', reduce: false });
      const a = await layers(page);
      const t0 = a.mistTranslate;
      await page.waitForFunction((t) => getComputedStyle(document.documentElement, '::after').translate !== t, t0, { timeout: 5000 });
      const b = await layers(page);
      const others = {};
      for (const p of ['home', 'itinerary', 'checklist', 'tools', 'settings', 'talk']) {
        await page.evaluate((x) => { location.hash = `#/${x}`; }, p);
        await page.waitForFunction((x) => !document.querySelector(`#panel-${x}`).hidden, p); await frames(page);
        const L = await layers(page); others[p] = { bgAnim: L.bgAnim, mist: L.mist };
      }
      pass('MOVE', a.bgAnim === 'bg-move-145, bg-drift-147' && a.mistAnim === 'bg-mist-147' && b.mistTranslate !== t0
        && Object.values(others).every((o) => o.bgAnim === 'bg-move-145' && !/budget-dark-mist/.test(o.mist ?? '')) // 1.9.14: the dark home has its own still shade there
        && Object.entries(others).every(([p, o]) => p === 'home' || o.mist === null), { start: a, later: b, others });
      await ctx.close();
      const r = await open(browser, base, { theme: 'dark', panel: 'money', reduce: true });
      const R = await layers(r.page);
      pass('REDUCE', R.bgAnim === 'none' && R.mistAnim === 'none' && !!R.mist && R.mistTranslate === 'none', { layer: R });
      await r.ctx.close();
    }

    // ---------- ONB ----------
    {
      const { ctx, page } = await open(browser, base, { theme: 'dark', seed: false });
      await page.waitForFunction(() => document.documentElement.dataset.onboarding === 'open');
      const L = await layers(page);
      pass('ONB', L.mist === null && !L.bg.includes('budget-dark-night'), { layer: L });
      await ctx.close();
    }

    // ---------- SCROLL ----------
    const side = {};
    for (const theme of ['light', 'dark']) for (const w of [390, 1440]) for (const panel of ['money', 'settings', 'talk']) {
      const { ctx, page } = await open(browser, base, { theme, w, h: w === 390 ? 844 : 900, panel, reduce: false });
      for (const y of [0, 900]) { await scrollTo(page, y); side[`${panel}-${theme}-${w}-${y}`] = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); }
      await ctx.close();
    }
    pass('SCROLL', Object.values(side).every((v) => v <= 0), { overflow: side });

    // ---------- CON-IMG ----------
    const con = {}; const fails = []; const worse = []; const clip = [];
    for (const id of ['money-dark', 'settings-light', 'talk-light', 'settings-dark', 'talk-dark']) for (const [w, h] of [[390, 844], [1440, 900]]) {
      const [panel, theme] = id.split('-');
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
        if (y === 0 && w === 390) await now.page.screenshot({ path: path.join(OUT, `con-${id}.jpg`), quality: 82 });
      }
      await now.ctx.close(); if (was) await was.ctx.close();
    }
    const lowest = {}; for (const [k, s] of Object.entries(con)) { const all = Object.values(s).flatMap((v) => v.now.filter((r) => !r.known && !r.clip)); if (all.length) { const m = all.reduce((p, q) => (q.worst / q.need < p.worst / p.need ? q : p)); lowest[k] = { text: m.text, worst: m.worst, need: m.need }; } }
    pass('CON-IMG', fails.length === 0 && worse.length === 0 && Object.keys(lowest).length === 10, { fails, worse, lowest, gradientTitles: clip, comparedWithBefore: !!before });
    fs.writeFileSync(path.join(OUT, `con-img-run${RUN}.json`), JSON.stringify(con, null, 1));

    // ---------- CON-MOVE ----------
    {
      // KNOWN (owner, 2026-12-08, RULES.md rule 7): the plane passes behind the budget rows while the sky drifts
      const moving = []; const knownMoving = []; let samples = 0;
      for (const [w, h] of [[390, 844], [1440, 900]]) {
        const { ctx, page } = await open(browser, base, { theme: 'dark', w, h, reduce: false });
        const barTop = await page.evaluate(() => document.querySelector('.tabbar')?.getBoundingClientRect().top ?? innerHeight);
        const split = await page.evaluate(() => [...document.querySelectorAll('#panel-money .money-split *')].filter((e) => e.children.length === 0 && e.textContent.trim()).map((e) => e.textContent.trim().slice(0, 24)));
        for (const y of [0, 300, 450, 600]) {
          await scrollTo(page, y);
          for (let i = 0; i < 12; i += 1) {
            await page.evaluate((i) => { for (const a of document.getAnimations()) if (a.timeline === document.timeline) { a.pause(); a.currentTime = (a.effect.getTiming().duration * i) / 12; } }, i);
            await frames(page);
            const tops = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#panel-money *')].filter((e) => e.children.length === 0 && e.textContent.trim()).map((e) => [e.textContent.trim().slice(0, 24), e.getBoundingClientRect().bottom])));
            for (const r of await measure(page, 'money')) {
              samples += 1;
              if (r.known || r.clip || (tops[r.text] ?? 0) > barTop) continue;
              if (r.worst < r.need) (split.includes(r.text) ? knownMoving : moving).push({ w, scroll: y, moment: `${i}/12`, text: r.text, worst: r.worst, need: r.need });
            }
          }
        }
        await ctx.close();
      }
      const worstBy = {}; for (const m of moving) if (!worstBy[m.text] || m.worst < worstBy[m.text].worst) worstBy[m.text] = m;
      const knownBy = {}; for (const m of knownMoving) if (!knownBy[m.text] || m.worst < knownBy[m.text].worst) knownBy[m.text] = m;
      pass('CON-MOVE', moving.length === 0 && samples > 100, { samples, fails: Object.values(worstBy), knownMoving: Object.values(knownBy) });
    }

    pass('RUN', errors.length === 0 && outside.length === 0, { errors, outside });
  } finally {
    await browser.close(); server.kill(); if (before) before.server.kill();
  }
  fs.writeFileSync(path.join(OUT, `results-run${RUN}.json`), JSON.stringify(results, null, 1));
  const failed = Object.entries(results).filter(([, v]) => v.result !== 'PASS').map(([k]) => k);
  console.log(Object.entries(results).map(([k, v]) => `${v.result} ${k}`).join('\n'));
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
