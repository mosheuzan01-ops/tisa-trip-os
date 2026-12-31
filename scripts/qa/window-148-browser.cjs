// 1.4.8 browser checks: the plane window of the light home (owner, 2026-12-08, design round 3, decision 2).
// Sample trip only (rule 16); no network beyond the local server; waits for UI state, not fixed sleeps (rule 6).
// WIN     light home: far clouds on body::before, near clouds on body::after, the frame on html::after, the eyebrow
//         "הטיול שלכם:" in #4A3B2E; both cloud files load; dark home: still today's sunset, no window, eyebrow as before
// MOVE    light home with motion allowed: both layers move DOWN over time, the near one faster than the far one;
//         the other screens keep 1.4.5-1.4.7 as they were (bg-move-145, no clouds, no frame)
// REDUCE  reduced motion: both layers stand still (no animation, no translate), the window is still there
// ONB     the onboarding flow (a fresh install, light) shows no window and no clouds
// SHARP   the cloud files are drawn at or below 1:1 on an iPhone (390 css px x 3): no upscaling blur
// EDGE    over a full loop and at the bottom of the page the layers still cover the window (no edge comes into view)
// SCROLL  no sideways scroll on home, light and dark, 390 and 1440, top and bottom
// CON-IMG text straight on the home background (design-130 method), light and dark, 390 and 1440, top and scrolled,
//         reduced motion: 4.5:1 (3:1 large); the hero (KNOWN, RULES.md rule 7) and gradient titles reported apart;
//         with BEFORE_DIR (a copy of the base) nothing may get worse past the bar
// CON-MOVE light home with motion allowed, 390 and 1440, at scroll 0, 300 and 450: both cloud loops are stopped at 12
//         moments and every text straight on the window is measured: 4.5:1 (3:1 large); hero and gradient titles apart;
//         a text partly under the bottom tab bar is left out
// BOOT    a saved trip opened straight on home, route or budget (light, reduced motion and motion): layout shift (CLS)
//         under 0.1; the static page shows home for a moment while the app boots, and the window must not jump then
// RUN     no page errors, no request outside the local server
// QA_OUT (default docs/evidence/1.4.8/browser), PORT (default 8148), RUN, BEFORE_DIR (optional).
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { sampleState } = require('./lib/sample-trip.cjs');
const { ROOT, startServer } = require('./lib/cloud-owner.cjs');
const { measure } = require('./lib/con-img.cjs');
const { loopsAt } = require('./lib/settle.cjs');

const OUT = path.resolve(ROOT, process.env.QA_OUT ?? 'docs/evidence/1.4.8/browser');
fs.mkdirSync(OUT, { recursive: true });
const PORT = Number(process.env.PORT ?? 8148);
const RUN = process.env.RUN ?? '1';
const BEFORE_DIR = process.env.BEFORE_DIR;
const TIME = '2030-12-26T05:00:00Z';
const results = {}; const errors = []; const outside = [];
const pass = (id, ok, detail = {}) => { results[id] = { result: ok ? 'PASS' : 'FAIL', ...detail }; };
const frames = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

async function open(browser, base, { theme, w = 390, h = 844, panel = 'home', reduce = true, seed = true, watch = true }) {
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
  const st = (el, p) => { const s = getComputedStyle(el, p); const box = { top: s.top, height: s.height, left: s.left, width: s.width };
    return { content: s.content, bg: s.backgroundImage, anim: s.animationName, translate: s.translate, transform: s.transform, ...box }; };
  const eb = document.querySelector('#panel-home .eyebrow');
  const fr = getComputedStyle(document.documentElement, '::after');
  return { far: st(document.body, '::before'), near: st(document.body, '::after'), frame: { content: fr.content, border: fr.borderTopStyle !== 'none' ? `${fr.borderTopWidth} ${fr.borderTopColor}` : null, radius: fr.borderTopLeftRadius },
    eyebrow: eb ? getComputedStyle(eb).color : null, vh: innerHeight, vw: innerWidth };
});
const ty = (t) => (t === 'none' ? 0 : Number(String(t).split(' ')[1]?.replace('px', '') ?? 0));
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
    // ---------- WIN ----------
    {
      const l = await open(browser, base, { theme: 'light' });
      const L = await layers(l.page);
      const loaded = await l.page.evaluate(async () => { const out = {}; for (const f of ['home-light-clouds-far.webp', 'home-light-clouds-near.webp']) { const r = await fetch(`./assets/bg/${f}`); out[f] = r.ok && (await r.blob()).size > 10000; } return out; });
      await l.page.screenshot({ path: path.join(OUT, 'win-light-390.jpg'), quality: 82 });
      await l.ctx.close();
      const d = await open(browser, base, { theme: 'dark' });
      const D = await layers(d.page);
      await d.page.screenshot({ path: path.join(OUT, 'win-dark-390.jpg'), quality: 82 });
      await d.ctx.close();
      pass('WIN', L.far.bg.includes('home-light-clouds-far.webp') && L.near.bg.includes('home-light-clouds-near.webp') && L.frame.border === '9px rgb(246, 241, 234)'
        && L.eyebrow === 'rgb(74, 59, 46)' && Object.values(loaded).every(Boolean)
        && D.far.bg.includes('home-dark-sunset.webp') && !D.near.bg.includes('clouds')
        && !D.frame.border && D.frame.radius === '0px' /* 1.9.14: the dark home has a plain shade there, not the window frame */ && D.eyebrow !== 'rgb(74, 59, 46)',
      { light: L, dark: D, loaded });
    }

    // ---------- MOVE / REDUCE ----------
    {
      const { ctx, page } = await open(browser, base, { theme: 'light', reduce: false });
      const a = await layers(page); const t0 = Date.now();
      await page.waitForFunction((t) => getComputedStyle(document.body, '::after').translate !== t, a.near.translate, { timeout: 5000 });
      await page.waitForFunction(() => document.getAnimations().length > 0);
      // sample both layers at the same moment, twice, about a second apart (a loop is 12-17s, so no wrap in between)
      const sample = () => page.evaluate(() => ({ far: getComputedStyle(document.body, '::before').translate, near: getComputedStyle(document.body, '::after').translate, t: performance.now() }));
      const s1 = await sample(); await page.waitForFunction((t) => performance.now() - t > 900, s1.t); const s2 = await sample();
      const dFar = ty(s2.far) - ty(s1.far); const dNear = ty(s2.near) - ty(s1.near);
      const others = {};
      for (const p of ['itinerary', 'money', 'checklist', 'tools', 'settings', 'talk']) {
        await page.evaluate((x) => { location.hash = `#/${x}`; }, p);
        await page.waitForFunction((x) => !document.querySelector(`#panel-${x}`).hidden, p); await frames(page);
        const L = await layers(page); others[p] = { anim: L.far.anim, clouds: L.far.bg.includes('clouds') || L.near.bg.includes('clouds'), frame: L.frame.content };
      }
      pass('MOVE', a.far.anim.startsWith('win-far-148') && a.near.anim.startsWith('win-near-148') && dFar > 0 && dNear > dFar
        && Object.values(others).every((o) => o.anim.startsWith('bg-move-145') && !o.clouds && (o.frame === 'none' || o.frame === '""')),
      { start: a, s1, s2, downFarPx: dFar, downNearPx: dNear, ms: Math.round(s2.t - s1.t), others, waitedMs: Date.now() - t0 });
      await ctx.close();
      const r = await open(browser, base, { theme: 'light', reduce: true });
      const R = await layers(r.page);
      pass('REDUCE', R.far.anim === 'none' && R.near.anim === 'none' && R.far.translate === 'none' && R.near.translate === 'none' && R.far.bg.includes('clouds-far') && !!R.frame.border, { layer: R });
      await r.ctx.close();
    }

    // ---------- ONB ----------
    {
      const { ctx, page } = await open(browser, base, { theme: 'light', seed: false });
      await page.waitForFunction(() => document.documentElement.dataset.onboarding === 'open');
      const L = await layers(page);
      pass('ONB', !L.far.bg.includes('clouds') && !L.near.bg.includes('clouds') && !L.frame.border, { layer: L });
      await ctx.close();
    }

    // ---------- SHARP ----------
    {
      const nat = { far: 1500, near: 2300 }; const css = { far: 1.2 * 390, near: 1.9 * 390 };
      const scale = Object.fromEntries(Object.keys(nat).map((k) => [k, Number(((css[k] * 3) / nat[k]).toFixed(2))]));
      const { ctx, page } = await open(browser, base, { theme: 'light' });
      const got = await page.evaluate(() => ({ far: getComputedStyle(document.body, '::before').backgroundSize, near: getComputedStyle(document.body, '::after').backgroundSize }));
      await ctx.close();
      pass('SHARP', scale.far <= 1 && scale.near <= 1 && parseFloat(got.far) === css.far && parseFloat(got.near) === css.near, { iphoneUpscale: scale, backgroundSize: got, note: 'device px drawn / file px, iPhone 390 css px at 3x; at or below 1 = no upscaling' });
    }

    // ---------- EDGE / SCROLL ----------
    {
      const edge = {}; const side = {};
      for (const theme of ['light', 'dark']) for (const [w, h] of [[390, 844], [1440, 900], [844, 390]]) {
        const { ctx, page } = await open(browser, base, { theme, w, h, reduce: false });
        for (const y of [0, 99999]) {
          await scrollTo(page, y);
          side[`${theme}-${w}x${h}-${y ? 'bottom' : 'top'}`] = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
          if (theme === 'light') {
            // the worst moment of the loop: pause every animation at its end and at its start, and read the layer boxes
            for (const at of ['start', 'end']) {
              const box = await page.evaluate((at) => {
                for (const a of document.getAnimations()) { if (a.timeline === document.timeline || !a.timeline?.source) { a.pause(); a.currentTime = at === 'start' ? 0 : (a.effect.getTiming().duration - 1); } }
                const r = (p) => { const s = getComputedStyle(document.body, p); const t = s.translate === 'none' ? 0 : Number(s.translate.split(' ')[1]?.replace('px', '') ?? 0);
                  const m = new DOMMatrix(s.transform === 'none' ? undefined : s.transform); const top = parseFloat(s.top) + t + m.m42; return { top, bottom: top + parseFloat(s.height) }; };
                return { far: r('::before'), near: r('::after'), vh: innerHeight };
              }, at);
              edge[`${w}x${h}-${y ? 'bottom' : 'top'}-${at}`] = { ...box, ok: box.far.top <= 0 && box.far.bottom >= box.vh && box.near.top <= 0 && box.near.bottom >= box.vh };
            }
          }
        }
        await ctx.close();
      }
      pass('EDGE', Object.values(edge).every((v) => v.ok), { edge });
      pass('SCROLL', Object.values(side).every((v) => v <= 0), { overflow: side });
    }

    // ---------- CON-IMG ----------
    const con = {}; const fails = []; const worse = []; const clip = []; const known = [];
    for (const theme of ['light', 'dark']) for (const [w, h] of [[390, 844], [1440, 900]]) {
      const key = `home-${theme}-${w}`; con[key] = {};
      const now = await open(browser, base, { theme, w, h });
      const was = before ? await open(browser, before.base, { theme, w, h, watch: false }) : null;
      for (const y of [0, 450]) {
        await scrollTo(now.page, y); const a = await measure(now.page, 'home');
        let b = null; if (was) { await scrollTo(was.page, y); b = await measure(was.page, 'home'); }
        con[key][y] = { now: a, ...(b ? { before: b } : {}) };
        for (const r of a) {
          const old = b?.find((x) => x.text === r.text);
          if (r.clip) { clip.push({ key, scroll: y, text: r.text, worst: r.worst, before: old?.worst ?? null }); continue; }
          if (r.known) { known.push({ key, scroll: y, text: r.text, worst: r.worst, need: r.need, before: old?.worst ?? null }); continue; }
          if (r.worst < r.need) fails.push({ key, scroll: y, ...r, before: old?.worst ?? null });
          if (old && old.worst >= old.need && r.worst < old.need) worse.push({ key, scroll: y, ...r, before: old.worst });
        }
        if (y === 0) await now.page.screenshot({ path: path.join(OUT, `con-${theme}-${w}.jpg`), quality: 82 });
      }
      await now.ctx.close(); if (was) await was.ctx.close();
    }
    const lowest = {}; for (const [k, s] of Object.entries(con)) { const all = Object.values(s).flatMap((v) => v.now.filter((r) => !r.known && !r.clip)); if (all.length) { const m = all.reduce((p, q) => (q.worst / q.need < p.worst / p.need ? q : p)); lowest[k] = { text: m.text, worst: m.worst, need: m.need }; } }
    pass('CON-IMG', fails.length === 0 && worse.length === 0 && Object.keys(lowest).length === 4, { fails, worse, lowest, heroKnown: known, gradientTitles: clip, comparedWithBefore: !!before });
    fs.writeFileSync(path.join(OUT, `con-img-run${RUN}.json`), JSON.stringify(con, null, 1));

    // ---------- CON-MOVE ----------
    {
      const moving = []; const heroMoving = []; let samples = 0;
      for (const [w, h] of [[390, 844], [1440, 900]]) {
        const { ctx, page } = await open(browser, base, { theme: 'light', w, h, reduce: false });
        const barTop = await page.evaluate(() => document.querySelector('.tabbar')?.getBoundingClientRect().top ?? innerHeight);
        for (const y of [0, 300, 450]) {
          await scrollTo(page, y);
          for (let i = 0; i < 12; i += 1) {
            await loopsAt(page, i, 12); // the entrance is over; only the endless loops move
            await frames(page);
            const tops = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#panel-home *')].filter((e) => e.children.length === 0 && e.textContent.trim()).map((e) => [e.textContent.trim().slice(0, 24), e.getBoundingClientRect().bottom])));
            for (const r of await measure(page, 'home')) {
              samples += 1;
              if ((tops[r.text] ?? 0) > barTop) continue;
              if (r.known || r.clip) { heroMoving.push({ w, scroll: y, moment: `${i}/12`, text: r.text, worst: r.worst }); continue; }
              if (r.worst < r.need) moving.push({ w, scroll: y, moment: `${i}/12`, text: r.text, worst: r.worst, need: r.need });
            }
          }
        }
        await ctx.close();
      }
      const lowBy = (list) => { const o = {}; for (const m of list) if (!o[m.text] || m.worst < o[m.text].worst) o[m.text] = m; return Object.values(o); };
      pass('CON-MOVE', moving.length === 0 && samples > 100, { samples, fails: lowBy(moving), heroLowest: lowBy(heroMoving) });
    }

    // ---------- BOOT ----------
    {
      const cls = {};
      for (const reduce of [true, false]) for (const panel of ['home', 'itinerary', 'money']) {
        const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, colorScheme: 'light', serviceWorkers: 'block', reducedMotion: reduce ? 'reduce' : 'no-preference', deviceScaleFactor: 1, bypassCSP: true });
        const st = await sampleState(); await ctx.addInitScript((x) => { if (!localStorage.getItem('tisa:v1')) localStorage.setItem('tisa:v1', x); }, JSON.stringify({ ...st, settings: { ...st.settings, theme: 'light' } }));
        const page = await ctx.newPage();
        await page.addInitScript(() => { window.__cls = 0; new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true }); });
        await page.goto(`${base}index.html#/${panel}`);
        await page.waitForFunction((p) => !document.querySelector(`#panel-${p}`).hidden && !document.querySelector('#panel-home').hasAttribute('data-boot'), panel);
        await page.waitForFunction(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(true)))));
        await page.evaluate(() => document.fonts.ready);
        await frames(page);
        cls[`${panel}-${reduce ? 'reduce' : 'motion'}`] = await page.evaluate(() => Math.round(window.__cls * 1000) / 1000);
        await ctx.close();
      }
      pass('BOOT', Object.values(cls).every((v) => v < 0.1), { cls });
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
