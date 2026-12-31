// 1.5.1 browser checks: the sea of the dark home moves (owner, 2026-12-09, final plan PR 4).
// Sample trip only (rule 16); no network beyond the local server; waits for UI state, not fixed sleeps (rule 6).
// ON      dark home, motion allowed, 390 and 1440: the sea layer is shown, its four wave/sparkle loops and the sunlight
//         run, and its three images load
// ALIGN   the layer box is the background box (same top, bottom and scroll transform as body::before at scroll 0, 300
//         and 900), and .sea-img is the photo's own cover box at centre 40% (within 1px)
// MOVE    noticeable: the water changes between two moments 1s apart (mean change in the sea strip, the app hidden),
//         more than 4x the change on main (BEFORE_DIR); no flicker: between frames 1/30 s apart the mean light of the
//         strip changes by less than 1 level and no frame changes more than 2 levels on average
// STILL   reduced motion: no animation in the sea, and two shots 2s apart are the same
// ONLY    nothing on light home, on the other dark screens, in onboarding (dark) or while home boots
// CON-IMG every text straight on the background, dark home, 390 and 1440, top and scrolled (design-130 method);
//         the hero title is reported apart (known, gradient); with BEFORE_DIR nothing may get worse past the bar
// CON-MOVE the same with motion allowed, at scroll 0, 300, 450 and 600, at 12 moments of the loops
// HERO    the hero title "תאילנד" and the eyebrow sit on the water (approved look, halo, no plate): median contrast of
//         the letters against the pixels under them, at 12 moments, 390 and 1440: at least 3:1 (large text) at every
//         moment, or no more than 10% under main (BEFORE_DIR)
// PERF    with the sea moving for 4s, the same build with the sea and with it hidden: at most 1 extra layout and 5 extra
//         style recalculations a second (a main-thread animation would add about 60); main (BEFORE_DIR), main-thread
//         time and the frame rate on a 4x slower CPU are reported
// SCROLL  no sideways scroll on dark home, 390 and 1440
// RUN     no page errors, no request outside the local server
// QA_OUT (default docs/evidence/1.5.1/browser), PORT (default 8151), RUN, BEFORE_DIR (optional).
// "main" above is the build before the sea, 1.4.8 (112a9d9). Without BEFORE_DIR it is taken from git, so the comparison
// always runs. A copy of a newer main already has the sea and cannot be the reference.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { sampleState } = require('./lib/sample-trip.cjs');
const { ROOT, startServer } = require('./lib/cloud-owner.cjs');
const { measure } = require('./lib/con-img.cjs');
const { loopsAt, opened } = require('./lib/settle.cjs');

const OUT = path.resolve(ROOT, process.env.QA_OUT ?? 'docs/evidence/1.5.1/browser');
fs.mkdirSync(OUT, { recursive: true });
const PORT = Number(process.env.PORT ?? 8151);
const RUN = process.env.RUN ?? '1';
const { oldTree } = require('./lib/old-tree.cjs');
const BEFORE_COMMIT = '112a9d9';
const TIME = '2030-12-26T05:00:00Z';
const results = {}; const errors = []; const outside = [];
const pass = (id, ok, detail = {}) => { results[id] = { result: ok ? 'PASS' : 'FAIL', ...detail }; };
const frames = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
const SIZES = [[390, 844], [1440, 900]];

async function open(browser, base, { theme = 'dark', w = 390, h = 844, panel = 'home', reduce = true, seed = true, watch = true }) {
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
  if (seed) await page.waitForFunction((p) => { const el = document.querySelector(`#panel-${p}`); return el && !el.hidden && !el.hasAttribute('data-boot'); }, panel);
  await page.evaluate(() => Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, 3000))]));
  await page.evaluate(() => Promise.race([Promise.all([...document.images].filter((i) => i.loading !== 'lazy').map((i) => i.decode().catch(() => null))), new Promise((r) => setTimeout(r, 3000))]));
  await frames(page);
  return { ctx, page };
}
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
// pause every time animation (not the scroll ones) at t ms
const at = (page, t) => page.evaluate((t) => { for (const a of document.getAnimations()) if (a.timeline === document.timeline) { a.pause(); a.currentTime = t; } }, t);
// the sea strip on screen: from the top of the far band to the bottom of the near band (the whole width)
const strip = (page) => page.evaluate(() => {
  const f = document.querySelector('.sea-far')?.getBoundingClientRect(); const n = document.querySelector('.sea-near')?.getBoundingClientRect();
  // main has no .sea: use the same share of the photo (34% to 52% of its cover box), computed the same way
  let top; let bottom;
  if (f && f.height) { top = f.top; bottom = n.bottom; } else {
    const W = innerWidth; const H = innerHeight; const iw = Math.max(W, H * 1152 / 2048); const ih = Math.max(H, W * 2048 / 1152); const y0 = (H - ih) * 0.4; top = y0 + ih * 0.343; bottom = y0 + ih * 0.52;
  }
  top = Math.max(0, Math.round(top)); bottom = Math.min(innerHeight, Math.round(bottom));
  return { x: 0, y: top, width: innerWidth, height: Math.max(1, bottom - top) };
});
// mean absolute change (0..255) and mean light of two shots of the same clip
const compare = (page, a, b) => page.evaluate(async ([a, b]) => {
  const load = (s) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = `data:image/png;base64,${s}`; });
  const [i1, i2] = [await load(a), await load(b)]; const c = new OffscreenCanvas(i1.width, i1.height); const g = c.getContext('2d');
  g.drawImage(i1, 0, 0); const d1 = g.getImageData(0, 0, c.width, c.height).data; g.drawImage(i2, 0, 0); const d2 = g.getImageData(0, 0, c.width, c.height).data;
  let s = 0; let l1 = 0; let l2 = 0; const n = d1.length / 4;
  for (let k = 0; k < d1.length; k += 4) { s += (Math.abs(d1[k] - d2[k]) + Math.abs(d1[k + 1] - d2[k + 1]) + Math.abs(d1[k + 2] - d2[k + 2])) / 3; l1 += (d1[k] + d1[k + 1] + d1[k + 2]) / 3; l2 += (d2[k] + d2[k + 1] + d2[k + 2]) / 3; }
  return { change: s / n, light: Math.abs(l1 - l2) / n };
}, [a.toString('base64'), b.toString('base64')]);
const r2 = (v) => Math.round(v * 100) / 100;
// the sea images are CSS backgrounds: wait until all three are decoded (from the cache) before a shot is compared
const seaReady = (page) => page.evaluate(() => Promise.all(['home-dark-waves-far.webp', 'home-dark-waves-near.webp', 'home-dark-glints.webp'].map((f) => { const i = new Image(); i.src = `./assets/bg/${f}`; return i.decode().catch(() => null); })).then(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))));
// the hero title and eyebrow sit on the water (approved look, a halo and no plate): the worst-pixel method cannot judge a
// gradient title with a halo, so this reads the median contrast of the letters against the pixels right under them
// (three shots: as shown; letters hidden; letters filled with a marker colour to find them)
async function heroMedian(page) {
  const els = ['#panel-home .hero .display', '#panel-home .hero .eyebrow'];
  const clip = await page.evaluate((els) => { const rs = els.map((q) => document.querySelector(q)?.getBoundingClientRect()).filter(Boolean); const x = Math.max(0, Math.min(...rs.map((r) => r.left)) - 4); const y = Math.max(0, Math.min(...rs.map((r) => r.top)) - 4); return { x, y, width: Math.min(innerWidth, Math.max(...rs.map((r) => r.right)) + 4) - x, height: Math.max(...rs.map((r) => r.bottom)) + 4 - y }; }, els);
  const shot = async (css) => { const h = await page.addStyleTag({ content: css }); await frames(page); const b = await page.screenshot({ clip }); await h.evaluate((n) => n.remove()); await frames(page); return b.toString('base64'); };
  const A = await shot('/* as shown */');
  const B = await shot(`${els.join(', ')} { color: transparent !important; -webkit-text-fill-color: transparent !important; filter: none !important; text-shadow: none !important; background: none !important; }`);
  const M = await shot(`${els.join(', ')} { color: rgb(255, 0, 255) !important; -webkit-text-fill-color: rgb(255, 0, 255) !important; filter: none !important; text-shadow: none !important; background: none !important; }`);
  return page.evaluate(async ([A, B, M, n]) => {
    const load = (s) => new Promise((r) => { const i = new Image(); i.onload = () => r(i); i.src = `data:image/png;base64,${s}`; });
    const px = async (s) => { const i = await load(s); const c = new OffscreenCanvas(i.width, i.height); const g = c.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height); };
    const [a, b, m] = [await px(A), await px(B), await px(M)];
    const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    const L = (d, k) => 0.2126 * lin(d[k]) + 0.7152 * lin(d[k + 1]) + 0.0722 * lin(d[k + 2]);
    const out = [];
    for (let k = 0; k < m.data.length; k += 4) {
      if (!(m.data[k] > 235 && m.data[k + 1] < 30 && m.data[k + 2] > 235)) continue; // a letter pixel
      const l1 = L(a.data, k); const l2 = L(b.data, k); out.push((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05));
    }
    out.sort((x, y) => x - y);
    return { pixels: out.length, median: out.length ? Math.round(out[Math.floor(out.length / 2)] * 100) / 100 : null };
  }, [A, B, M]);
}

(async () => {
  const { server, base } = await startServer(PORT);
  const old = process.env.BEFORE_DIR ? null : oldTree(BEFORE_COMMIT);
  const before = await serve(process.env.BEFORE_DIR ?? old.dir, PORT + 1000);
  const browser = await chromium.launch();
  try {
    // ---------- ON ----------
    {
      const on = {};
      for (const [w, h] of SIZES) {
        const { ctx, page } = await open(browser, base, { w, h, reduce: false });
        on[w] = await page.evaluate(async () => {
          const sea = document.querySelector('.sea'); const cs = getComputedStyle(sea);
          const anims = document.getAnimations().filter((a) => sea.contains(a.effect?.target)).map((a) => ({ name: a.animationName, state: a.playState, time: a.timeline === document.timeline }));
          const imgs = {}; for (const f of ['home-dark-waves-far.webp', 'home-dark-waves-near.webp', 'home-dark-glints.webp']) { const r = await fetch(`./assets/bg/${f}`); imgs[f] = r.ok && (await r.blob()).size > 1000; }
          const used = [...sea.querySelectorAll('i')].map((i) => getComputedStyle(i).backgroundImage.match(/[\w-]+\.webp/)?.[0]);
          return { display: cs.display, position: cs.position, zIndex: cs.zIndex, anims, imgs, used };
        });
        const o = on[w]; const timeLoops = o.anims.filter((a) => a.time);
        o.ok = o.display === 'block' && o.position === 'fixed' && o.zIndex === '-1' && timeLoops.filter((a) => a.name === 'sea-roll-151').length === 4 && timeLoops.filter((a) => a.name === 'sea-sun-151').length === 1
          && timeLoops.every((a) => a.state === 'running') && Object.values(o.imgs).every(Boolean) && o.used.filter(Boolean).length === 4;
        await page.screenshot({ path: path.join(OUT, `on-${w}.jpg`), quality: 82 });
        await ctx.close();
      }
      pass('ON', Object.values(on).every((o) => o.ok), on);
    }

    // ---------- ALIGN ----------
    {
      const align = {};
      for (const [w, h] of SIZES) {
        const { ctx, page } = await open(browser, base, { w, h, reduce: false });
        const rows = [];
        for (const y of [0, 300, 900]) {
          await scrollTo(page, y);
          rows.push(await page.evaluate(() => {
            const b = getComputedStyle(document.body, '::before'); const s = getComputedStyle(document.querySelector('.sea'));
            const sea = document.querySelector('.sea'); const img = document.querySelector('.sea-img');
            const W = sea.offsetWidth; const H = sea.offsetHeight; const iw = Math.max(W, H * 1152 / 2048); const ih = Math.max(H, W * 2048 / 1152);
            const want = { left: (W - iw) / 2, top: (H - ih) * 0.4, width: iw, height: ih };
            const got = { left: img.offsetLeft, top: img.offsetTop, width: img.offsetWidth, height: img.offsetHeight };
            const off = Math.max(...Object.keys(want).map((k) => Math.abs(want[k] - got[k])));
            return { scroll: Math.round(scrollY), box: { before: [b.top, b.bottom], sea: [s.top, s.bottom] }, transform: { before: b.transform, sea: s.transform }, photoBoxOff: Math.round(off * 100) / 100 };
          }));
        }
        align[w] = { rows, ok: rows.every((r) => r.box.before.join() === r.box.sea.join() && r.transform.before === r.transform.sea && r.photoBoxOff <= 1) && rows.some((r) => r.transform.sea !== 'none') };
        await ctx.close();
      }
      pass('ALIGN', Object.values(align).every((a) => a.ok), align);
    }

    // ---------- MOVE ----------
    {
      const move = {};
      for (const [w, h] of SIZES) {
        const one = async (b) => {
          const { ctx, page } = await open(browser, b, { w, h, reduce: false, watch: b === base });
          await page.addStyleTag({ content: '.app { visibility: hidden !important; }' });
          const clip = await strip(page); if (b === base) await seaReady(page);
          await at(page, 2000); await frames(page); const s1 = await page.screenshot({ clip });
          await at(page, 3000); await frames(page); const s2 = await page.screenshot({ clip });
          const second = await compare(page, s1, s2);
          let worstFrame = 0; let worstLight = 0; let prev = null;
          for (let i = 0; i <= 30; i += 1) { await at(page, 5000 + (i * 1000) / 30); await frames(page); const s = await page.screenshot({ clip }); if (prev) { const c = await compare(page, prev, s); worstFrame = Math.max(worstFrame, c.change); worstLight = Math.max(worstLight, c.light); } prev = s; }
          if (b === base && w === 390) { await at(page, 2000); await frames(page); await page.screenshot({ path: path.join(OUT, 'move-390-t2.png'), clip }); await at(page, 3000); await frames(page); await page.screenshot({ path: path.join(OUT, 'move-390-t3.png'), clip }); }
          await ctx.close();
          return { strip: clip, perSecond: r2(second.change), worstFrame: r2(worstFrame), worstLightStep: r2(worstLight) };
        };
        const now = await one(base); const was = before ? await one(before.base) : null;
        move[w] = { now, before: was, ok: now.perSecond >= 2 && (!was || now.perSecond >= 4 * Math.max(was.perSecond, 0.25)) && now.worstLightStep < 1 && now.worstFrame < 2 };
      }
      pass('MOVE', Object.values(move).every((m) => m.ok) && !!before, { move, comparedWithBefore: !!before });
    }

    // ---------- STILL ----------
    {
      const still = {};
      for (const [w, h] of SIZES) {
        const { ctx, page } = await open(browser, base, { w, h, reduce: true });
        await page.addStyleTag({ content: '.app { visibility: hidden !important; }' });
        const clip = await strip(page); await seaReady(page);
        // the app's own entry fades (element.animate) settle first; then the sea must not change at all
        await page.waitForFunction(() => document.getAnimations().length === 0); await page.waitForTimeout(500);
        const anims = await page.evaluate(() => { const sea = document.querySelector('.sea'); return { display: getComputedStyle(sea).display, n: document.getAnimations().filter((a) => sea.contains(a.effect?.target) || a.effect?.target === sea).length }; });
        const s1 = await page.screenshot({ clip }); await page.waitForTimeout(2000); const s2 = await page.screenshot({ clip });
        const c = await compare(page, s1, s2);
        still[w] = { ...anims, change: r2(c.change), ok: anims.display === 'block' && anims.n === 0 && c.change === 0 };
        await ctx.close();
      }
      pass('STILL', Object.values(still).every((s) => s.ok), still);
    }

    // ---------- ONLY ----------
    {
      const only = {};
      const show = (page) => page.evaluate(() => getComputedStyle(document.querySelector('.sea')).display);
      { const { ctx, page } = await open(browser, base, { theme: 'light', reduce: false }); only['home-light'] = await show(page); await ctx.close(); }
      { const { ctx, page } = await open(browser, base, { reduce: false });
        for (const p of ['itinerary', 'money', 'checklist', 'tools', 'settings', 'talk', 'info', 'transfers', 'calendar', 'photos', 'places', 'luggage', 'smart-bag']) {
          await page.evaluate((x) => { location.hash = `#/${x}`; }, p);
          await page.waitForFunction((x) => !document.querySelector(`#panel-${x}`).hidden, p); await frames(page);
          only[`${p}-dark`] = await show(page);
        }
        await page.evaluate(() => { location.hash = '#/home'; }); await page.waitForFunction(() => !document.querySelector('#panel-home').hidden); await frames(page);
        only['home-dark (control)'] = await show(page);
        await page.evaluate(() => document.querySelector('#panel-home').setAttribute('data-boot', '')); await frames(page);
        only['home-dark-booting'] = await show(page);
        await ctx.close(); }
      { const { ctx, page } = await open(browser, base, { seed: false, reduce: false });
        await page.waitForFunction(() => document.documentElement.dataset.onboarding === 'open');
        only['onboarding-dark'] = await show(page); await ctx.close(); }
      pass('ONLY', Object.entries(only).every(([k, v]) => (k === 'home-dark (control)' ? v === 'block' : v === 'none')), only);
    }

    // ---------- CON-IMG ----------
    {
      const con = {}; const fails = []; const worse = []; const clip = [];
      for (const [w, h] of SIZES) {
        const now = await open(browser, base, { w, h });
        const was = before ? await open(browser, before.base, { w, h, watch: false }) : null;
        con[w] = {};
        for (const y of [0, 450]) {
          await scrollTo(now.page, y); const a = await measure(now.page, 'home');
          let b = null; if (was) { await scrollTo(was.page, y); b = await measure(was.page, 'home'); }
          con[w][y] = { now: a, ...(b ? { before: b } : {}) };
          for (const r of a) {
            const old = b?.find((x) => x.text === r.text);
            if (r.clip || r.known) { clip.push({ w, scroll: y, text: r.text, worst: r.worst, before: old?.worst ?? null, known: !!r.known }); continue; }
            if (r.worst < r.need) fails.push({ w, scroll: y, ...r, before: old?.worst ?? null });
            if (old && old.worst >= old.need && r.worst < old.need) worse.push({ w, scroll: y, ...r, before: old.worst });
          }
          if (y === 0) await now.page.screenshot({ path: path.join(OUT, `con-${w}.jpg`), quality: 82 });
        }
        await now.ctx.close(); if (was) await was.ctx.close();
      }
      const all = Object.values(con).flatMap((s) => Object.values(s).flatMap((v) => v.now.filter((r) => !r.known && !r.clip)));
      const lowest = all.length ? all.reduce((p, q) => (q.worst / q.need < p.worst / p.need ? q : p)) : null;
      pass('CON-IMG', fails.length === 0 && worse.length === 0 && all.length > 0 && !!before, { fails, worse, lowest: lowest && { text: lowest.text, worst: lowest.worst, need: lowest.need }, heroAndGradient: clip, comparedWithBefore: !!before });
      fs.writeFileSync(path.join(OUT, `con-img-run${RUN}.json`), JSON.stringify(con, null, 1));
    }

    // ---------- CON-MOVE ----------
    {
      const moving = []; const hero = []; let samples = 0;
      for (const [w, h] of SIZES) {
        const { ctx, page } = await open(browser, base, { w, h, reduce: false });
        const barTop = await page.evaluate(() => document.querySelector('.tabbar')?.getBoundingClientRect().top ?? innerHeight);
        for (const y of [0, 300, 450, 600]) {
          await scrollTo(page, y);
          for (let i = 0; i < 12; i += 1) {
            await loopsAt(page, i, 12); // the entrance is over; only the endless loops move
            await frames(page);
            const tops = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('#panel-home *, .topbar *')].filter((e) => e.children.length === 0 && e.textContent.trim()).map((e) => [e.textContent.trim().slice(0, 24), e.getBoundingClientRect().bottom])));
            for (const r of await measure(page, 'home')) {
              samples += 1;
              if ((tops[r.text] ?? 0) > barTop) continue;
              if (r.known || r.clip) { hero.push({ w, scroll: y, moment: `${i}/12`, text: r.text, worst: r.worst }); continue; }
              if (r.worst < r.need) moving.push({ w, scroll: y, moment: `${i}/12`, text: r.text, worst: r.worst, need: r.need });
            }
          }
        }
        await ctx.close();
      }
      const worstBy = {}; for (const m of moving) if (!worstBy[m.text] || m.worst < worstBy[m.text].worst) worstBy[m.text] = m;
      const heroBy = {}; for (const m of hero) if (!heroBy[m.text] || m.worst < heroBy[m.text].worst) heroBy[m.text] = m;
      pass('CON-MOVE', moving.length === 0 && samples > 100, { samples, fails: Object.values(worstBy), heroAndGradientWorst: Object.values(heroBy) });
    }

    // ---------- HERO ----------
    {
      const hero = {};
      for (const [w, h] of SIZES) {
        const one = async (b) => {
          const { ctx, page } = await open(browser, b, { w, h, reduce: false, watch: b === base }); if (b === base) await seaReady(page);
          const rows = [];
          for (let i = 0; i < 12; i += 1) {
            await loopsAt(page, i, 12); // the entrance is over; only the endless loops move
            await frames(page); rows.push((await heroMedian(page)).median);
          }
          await ctx.close(); return { lowest: Math.min(...rows), highest: Math.max(...rows), moments: rows };
        };
        const now = await one(base); const was = before ? await one(before.base) : null;
        hero[w] = { now, before: was, ok: !!was && (now.lowest >= 3 || now.lowest >= was.lowest * 0.9) };
      }
      pass('HERO', Object.values(hero).every((x) => x.ok), { bar: 'median >= 3:1 (large text) at every moment, or not more than 10% under main', hero });
    }

    // ---------- PERF ----------
    {
      const perf = {};
      const sample = async (b, w, h, hideSea = false) => {
        const { ctx, page } = await open(browser, b, { w, h, reduce: false, watch: b === base });
        if (hideSea) await page.addStyleTag({ content: '.sea { display: none !important; }' });
        const cdp = await ctx.newCDPSession(page); await cdp.send('Performance.enable');
        const get = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]));
        await page.clock.resume?.();
        await opened(page); // the opening animations alone make 60 layouts in the first 2.5 s, sea or no sea
        const m1 = await get(); await page.waitForTimeout(4000); const m2 = await get();
        const per = (k) => r2((m2[k] - m1[k]) / ((m2.Timestamp - m1.Timestamp) || 4));
        const out = { layoutsPerSecond: per('LayoutCount'), styleRecalcsPerSecond: per('RecalcStyleCount'), taskMsPerSecond: r2(per('TaskDuration') * 1000), scriptMsPerSecond: r2(per('ScriptDuration') * 1000) };
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
        out.fps4xSlowerCpu = await page.evaluate(() => new Promise((r) => { let n = 0; const t0 = performance.now(); const f = () => { n += 1; if (performance.now() - t0 < 3000) requestAnimationFrame(f); else r(Math.round((n / (performance.now() - t0)) * 1000)); }; requestAnimationFrame(f); }));
        await ctx.close(); return out;
      };
      for (const [w, h] of SIZES) {
        // the same build with and without the sea: a layer that moved on the main thread would add about 60 style
        // recalculations (and paints) a second; one the compositor moves adds none
        const now = await sample(base, w, h); const noSea = await sample(base, w, h, true); const was = before ? await sample(before.base, w, h) : null;
        perf[w] = { now, noSea, before: was, ok: !!was && now.layoutsPerSecond - noSea.layoutsPerSecond <= 1 && now.styleRecalcsPerSecond - noSea.styleRecalcsPerSecond <= 5 };
      }
      pass('PERF', Object.values(perf).every((p) => p.ok), perf);
    }

    // ---------- SCROLL ----------
    {
      const side = {};
      for (const [w, h] of SIZES) { const { ctx, page } = await open(browser, base, { w, h, reduce: false }); side[w] = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth); await ctx.close(); }
      pass('SCROLL', Object.values(side).every((v) => v <= 0), side);
    }

    pass('RUN', errors.length === 0 && outside.length === 0, { errors, outside });
  } finally {
    await browser.close(); server.kill(); before.server.kill(); old?.remove();
  }
  fs.writeFileSync(path.join(OUT, `results-run${RUN}.json`), JSON.stringify(results, null, 1));
  const failed = Object.entries(results).filter(([, v]) => v.result !== 'PASS').map(([k]) => k);
  console.log(Object.entries(results).map(([k, v]) => `${v.result} ${k}`).join('\n'));
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
