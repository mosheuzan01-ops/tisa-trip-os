// 1.4.5 browser checks: the screen background moves with the page scroll (owner, 2026-12-08, design round 3, decision 1).
// Sample trip only (rule 16); no network beyond the local server; waits for UI state, not fixed sleeps (rule 6).
// MOVE     7 screens (home, route, budget, lists, tools, settings, Travel Talk), light and dark, 390: at scroll 0, 450
//          and 900 the background layer is where the keyframes put it: light scale 1.16 -> 1 and up 0 -> 120px,
//          dark 1.09 -> 1 and up 0 -> 60px; the wash over it 0 -> .18 (light) / .30 (dark); past 900px it stays put
// EDGE     the layer is 18vh (at least 140px) taller at each end, so at every scroll point it still covers the whole screen;
//          also on short screens (a phone on its side 844x390, a short window 390x560), where 18vh alone is less than the 120px move
// REDUCE   reduced motion: no animation, no transform, no wash, and the layer is the same box as before 1.4.5
// ONB      the onboarding flow (a fresh install) does not move its photo
// SCROLL   no sideways scroll: 7 screens, light and dark, 390 and 1440, at the top and after scrolling
// CON-IMG  text straight on the background (design-130 method: its own letters hidden, worst pixel, 4.5:1 or 3:1 large),
//          7 screens, light and dark, 390, at scroll 0, 450 and 900: with the motion it fails nowhere it passed still;
//          the dark home hero and the dark tools title stay KNOWN (RULES.md rule 7) and are reported, not failed
// RUN      no page errors, no request outside the local server
// QA_OUT (default docs/evidence/1.4.5/browser), PORT (default 8145), RUN.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { sampleState } = require('./lib/sample-trip.cjs');
const { ROOT, startServer } = require('./lib/cloud-owner.cjs');
const { entered } = require('./lib/settle.cjs');

const OUT = path.resolve(ROOT, process.env.QA_OUT ?? 'docs/evidence/1.4.5/browser');
fs.mkdirSync(OUT, { recursive: true });
const PORT = Number(process.env.PORT ?? 8145);
const RUN = process.env.RUN ?? '1';
const PANELS = ['home', 'itinerary', 'money', 'checklist', 'tools', 'settings', 'talk'];
const STOPS = [0, 450, 900];
const MOTION = { light: { y: -120, zoom: 1.16, veil: 0.18 }, dark: { y: -60, zoom: 1.09, veil: 0.3 } };
const TIME = '2030-12-26T05:00:00Z';
const results = {}; const errors = []; const outside = [];
const pass = (id, ok, detail = {}) => { results[id] = { result: ok ? 'PASS' : 'FAIL', ...detail }; };
const frames = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

async function open(browser, base, { theme, w = 390, h = 844, panel = 'home', reduce = false, seed = true }) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: theme, serviceWorkers: 'block', reducedMotion: reduce ? 'reduce' : 'no-preference', deviceScaleFactor: 1, bypassCSP: true });
  if (seed) { const s = await sampleState(); await ctx.addInitScript((x) => { if (!localStorage.getItem('tisa:v1')) localStorage.setItem('tisa:v1', x); }, JSON.stringify({ ...s, settings: { ...s.settings, theme } })); }
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('request', (r) => { const u = r.url(); if (!u.startsWith(base) && !u.startsWith('data:') && !u.startsWith('blob:')) outside.push(u); });
  await page.clock.setFixedTime(new Date(TIME));
  await page.goto(`${base}index.html#/${panel}`);
  await page.waitForFunction(() => document.querySelector('[data-slot="version-app"]')?.textContent.trim());
  if (seed) await page.waitForFunction((p) => { const el = document.querySelector(`#panel-${p}`); return el && !el.hidden; }, panel);
  await page.evaluate(() => document.fonts.ready);
  await frames(page);
  return { ctx, page };
}
async function scrollTo(page, y) {
  await page.evaluate((y) => window.scrollTo(0, y), y);
  await page.waitForFunction((y) => Math.abs(window.scrollY - Math.min(y, document.documentElement.scrollHeight - innerHeight)) < 1, y);
  await frames(page);
}
// the layer and its wash as the browser paints them now
const layer = (page) => page.evaluate(() => {
  const b = getComputedStyle(document.body, '::before'); const a = getComputedStyle(document.body, '::after');
  const m = b.transform === 'none' ? [1, 0, 0, 1, 0, 0] : b.transform.match(/-?[\d.e]+/g).map(Number);
  return { scrollY: Math.round(scrollY), transform: b.transform, scale: m[0], ty: m[5], anim: b.animationName, top: b.top, bottom: b.bottom,
    washContent: a.content, washOpacity: Number(a.opacity), washBg: a.backgroundColor, washAnim: a.animationName, vh: innerHeight };
});
const near = (a, b, tol) => Math.abs(a - b) <= tol;
// the painted box (the layer's box, scaled about its centre, then moved) covers the screen, 0..vh
async function cover(page, L) {
  const box = await page.evaluate(() => { const b = getComputedStyle(document.body, '::before'); return { top: parseFloat(b.top), bottom: parseFloat(b.bottom), pos: b.position }; });
  const h = L.vh - box.top - box.bottom; const c = box.top + h / 2; const top = c - (h / 2) * L.scale + L.ty; const bottom = c + (h / 2) * L.scale + L.ty;
  return { top: Math.round(top), bottom: Math.round(bottom), vh: L.vh, ok: box.pos === 'fixed' && top <= 0 && bottom >= L.vh };
}

// ---- CON-IMG: the design-130 measure (text on the image, its own letters hidden) ----
async function textOnImage(page, panel) {
  return page.evaluate((panel) => {
    const painted = (el) => { const bg = getComputedStyle(el).backgroundColor; const a = bg.startsWith('rgba') ? Number(bg.match(/[\d.]+/g)[3]) : (bg === 'transparent' ? 0 : 1); return a >= 0.95; };
    const roots = [document.querySelector(`#panel-${panel}`), document.querySelector('.topbar, header')].filter(Boolean);
    const out = [];
    for (const root of roots) for (const el of root.querySelectorAll('*')) {
      if (el.closest('.pass')) continue;
      if (![...el.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim())) continue;
      const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.top > innerHeight) continue;
      const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
      const px = (v) => parseFloat(v) || 0;
      const cb = { x: r.x + px(cs.paddingLeft) + px(cs.borderLeftWidth), y: r.y + px(cs.paddingTop) + px(cs.borderTopWidth) };
      cb.w = r.width - px(cs.paddingLeft) - px(cs.paddingRight) - px(cs.borderLeftWidth) - px(cs.borderRightWidth);
      cb.h = r.height - px(cs.paddingTop) - px(cs.paddingBottom) - px(cs.borderTopWidth) - px(cs.borderBottomWidth);
      const rg = document.createRange(); let gx1 = Infinity; let gy1 = Infinity; let gx2 = -Infinity; let gy2 = -Infinity;
      for (const c of el.childNodes) if (c.nodeType === 3 && c.textContent.trim()) { rg.selectNodeContents(c); for (const q of rg.getClientRects()) { gx1 = Math.min(gx1, q.left); gy1 = Math.min(gy1, q.top); gx2 = Math.max(gx2, q.right); gy2 = Math.max(gy2, q.bottom); } }
      if (gx2 > gx1) { const x1 = Math.max(cb.x, gx1); const y1 = Math.max(cb.y, gy1); cb.w = Math.min(cb.x + cb.w, gx2) - x1; cb.h = Math.min(cb.y + cb.h, gy2) - y1; cb.x = x1; cb.y = y1; }
      if (cb.y < 0 || cb.y + cb.h > innerHeight) continue; // only text wholly on screen
      const hit = document.elementFromPoint(cb.x + cb.w / 2, cb.y + cb.h / 2);
      if (!hit || !(el.contains(hit) || hit.contains(el))) continue;
      let p = el; let onImage = true; while (p && p !== document.body) { if (painted(p) && !(p === el && cs.backgroundClip === 'text')) { onImage = false; break; } p = p.parentElement; }
      if (!onImage) continue;
      const clipText = cs.backgroundClip === 'text' || cs.webkitBackgroundClip === 'text';
      el.setAttribute('data-qa-con', clipText ? 'clip' : 'text');
      const colors = clipText ? (cs.backgroundImage.match(/rgba?\([^)]*\)/g) ?? []) : [cs.color];
      const size = parseFloat(cs.fontSize); const bold = Number(cs.fontWeight) >= 700;
      out.push({ text: el.textContent.trim().slice(0, 24), known: !!el.closest('#panel-home .hero') || (document.documentElement.dataset.theme === 'dark' && !!el.closest('#panel-tools > .itin-head')), colors, large: size >= 24 || (bold && size >= 18.66), box: { x: Math.max(0, cb.x), y: cb.y, width: Math.min(cb.w, innerWidth - Math.max(0, cb.x)), height: cb.h } });
    }
    return out;
  }, panel);
}
async function worstContrast(page, png, colors) {
  return page.evaluate(async ({ b64, colors }) => {
    const img = await new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.src = `data:image/png;base64,${b64}`; });
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, img.width, img.height).data;
    const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    const L = (r, gg, b) => 0.2126 * lin(r) + 0.7152 * lin(gg) + 0.0722 * lin(b);
    let worst = 99;
    for (const col of colors) { const m = col.match(/[\d.]+/g).map(Number); const a = m[3] ?? 1;
      for (let i = 0; i < d.length; i += 4) {
        const r = m[0] * a + d[i] * (1 - a); const gg = m[1] * a + d[i + 1] * (1 - a); const b = m[2] * a + d[i + 2] * (1 - a);
        const l1 = L(r, gg, b); const l2 = L(d[i], d[i + 1], d[i + 2]); const cr = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); if (cr < worst) worst = cr; } }
    return worst;
  }, { b64: png.toString('base64'), colors });
}
const HIDE = '[data-qa-con]{color:transparent !important;-webkit-text-fill-color:transparent !important;text-shadow:none !important;text-decoration-color:transparent !important}[data-qa-con] *:not([data-qa-con]){visibility:hidden !important}[data-qa-con]{visibility:visible !important}[data-qa-con="clip"]{background:none !important}';
async function measure(page, panel) {
  await page.evaluate(() => document.querySelectorAll('[data-qa-con]').forEach((e) => e.removeAttribute('data-qa-con')));
  const texts = await textOnImage(page, panel);
  const tag = await page.addStyleTag({ content: HIDE });
  await frames(page);
  const rows = [];
  for (const t of texts) {
    if (t.box.width < 1 || t.box.height < 1 || !t.colors.length) continue;
    const worst = await worstContrast(page, await page.screenshot({ clip: t.box }), t.colors);
    rows.push({ text: t.text, worst: Number(worst.toFixed(2)), need: t.large ? 3 : 4.5, ...(t.known ? { known: true } : {}) });
  }
  await tag.evaluate((n) => n.remove());
  await frames(page);
  return rows;
}

(async () => {
  const { server, base } = await startServer(PORT);
  const browser = await chromium.launch();
  try {
    // ---------- MOVE / EDGE / REDUCE / CON-IMG ----------
    const move = {}; const edge = {}; const reduce = {}; const con = {}; const conFails = []; const knownMoving = [];
    for (const theme of ['light', 'dark']) for (const panel of PANELS) {
      // 1.4.8 (owner, decision 2): the light home is the plane window, with its own layers and motion (window-148-browser)
      if (theme === 'light' && panel === 'home') continue;
      const id = `${panel}-${theme}`; const M = MOTION[theme];
      // a tall page, so every screen can reach the 900px end of the range (only for this measure; the CSS is untouched)
      const still = await open(browser, base, { theme, panel, reduce: true });
      const live = await open(browser, base, { theme, panel });
      for (const p of [still.page, live.page]) await p.addStyleTag({ content: `#panel-${panel}{min-height:2600px !important}` });
      move[id] = []; edge[id] = []; con[id] = {};
      const r0 = await layer(still.page);
      reduce[id] = { transform: r0.transform, anim: r0.anim, wash: r0.washContent, top: r0.top, bottom: r0.bottom };
      for (const y of [...STOPS, 1600]) {
        await scrollTo(live.page, y); await scrollTo(still.page, y);
        const L = await layer(live.page); const S = await layer(still.page);
        const p = Math.min(L.scrollY, 900) / 900;
        const want = { scale: M.zoom - (M.zoom - 1) * p, ty: M.y * p, wash: M.veil * p };
        // 1.4.7 (owner, decision 3): the dark budget sky also drifts (bg-drift-147, checked in bg-147-browser)
        const ok = (L.anim === 'bg-move-145' || (id === 'money-dark' && L.anim === 'bg-move-145, bg-drift-147')) && near(L.scale, want.scale, 0.006) && near(L.ty, want.ty, 1.5) && near(L.washOpacity, want.wash, 0.01) && L.washAnim === 'bg-wash-145'
          && S.transform === 'none' && S.anim === 'none';
        move[id].push({ scrollY: L.scrollY, scale: Number(L.scale.toFixed(4)), ty: Number(L.ty.toFixed(1)), wash: Number(L.washOpacity.toFixed(3)), want: { scale: Number(want.scale.toFixed(4)), ty: Number(want.ty.toFixed(1)), wash: Number(want.wash.toFixed(3)) }, ok });
        edge[id].push({ scrollY: L.scrollY, ...await cover(live.page, L) });
        if (STOPS.includes(y)) {
          const a = await measure(live.page, panel); const b = await measure(still.page, panel);
          con[id][y] = { moving: a, still: b };
          for (const row of a) {
            if (row.known || row.worst >= row.need) continue;
            const twin = b.find((x) => x.text === row.text);
            if (!twin || twin.worst >= twin.need) {
              // 1.4.7 KNOWN (owner, 2026-12-08, RULES.md rule 7): in the dark budget the drifting plane passes behind the money rows
              const isSplit = id === 'money-dark' && await live.page.evaluate((t) => [...document.querySelectorAll('#panel-money .money-split *')].some((e) => e.children.length === 0 && e.textContent.trim().slice(0, 24) === t), row.text);
              (isSplit ? knownMoving : conFails).push({ id, scroll: y, ...row, still: twin?.worst ?? null });
            }
          }
          if (y === 450) await live.page.screenshot({ path: path.join(OUT, `move-${id}-450.png`) });
        }
      }
      await still.ctx.close(); await live.ctx.close();
    }
    pass('MOVE', Object.values(move).every((v) => v.every((x) => x.ok)), { screens: move });
    // short screens: the move is in px, the spare edge in vh
    for (const theme of ['light', 'dark']) for (const [w, h] of [[844, 390], [390, 560]]) for (const panel of ['home', 'money']) {
      if (theme === 'light' && panel === 'home') continue; // 1.4.8: window-148-browser EDGE
      const id = `${panel}-${theme}-${w}x${h}`; edge[id] = [];
      const { ctx, page } = await open(browser, base, { theme, w, h, panel });
      await page.addStyleTag({ content: `#panel-${panel}{min-height:2600px !important}` });
      for (const y of [0, 450, 900, 1600]) { await scrollTo(page, y); const L = await layer(page); edge[id].push({ scrollY: L.scrollY, ...await cover(page, L) }); }
      await ctx.close();
    }
    pass('EDGE', Object.values(edge).every((v) => v.every((x) => x.ok)), { screens: edge });
    pass('REDUCE', Object.values(reduce).every((v) => v.transform === 'none' && v.anim === 'none' && v.wash === 'none' && v.top === '0px' && v.bottom === '0px'), { screens: reduce });
    const known = []; for (const [id, s] of Object.entries(con)) for (const [y, v] of Object.entries(s)) for (const r of v.moving) if (r.known) known.push({ id, scroll: Number(y), text: r.text, worst: r.worst });
    const lowest = {}; for (const [id, s] of Object.entries(con)) { const all = Object.values(s).flatMap((v) => v.moving.filter((r) => !r.known)); if (all.length) { const m = all.reduce((a, b) => (b.worst / b.need < a.worst / a.need ? b : a)); lowest[id] = { text: m.text, worst: m.worst, need: m.need }; } }
    pass('CON-IMG', conFails.length === 0 && Object.keys(lowest).length > 0, { newFails: conFails, lowest, knownHero: known, knownMoving });
    fs.writeFileSync(path.join(OUT, `con-img-run${RUN}.json`), JSON.stringify(con, null, 1));

    // ---------- ONB ----------
    {
      const { ctx, page } = await open(browser, base, { theme: 'light', seed: false });
      await page.waitForFunction(() => document.documentElement.dataset.onboarding === 'open');
      const L = await layer(page);
      pass('ONB', L.transform === 'none' && L.anim === 'none' && L.washContent === 'none', { layer: { transform: L.transform, anim: L.anim, wash: L.washContent } });
      await ctx.close();
    }

    // ---------- SCROLL ----------
    const side = {};
    for (const theme of ['light', 'dark']) for (const w of [390, 1440]) {
      const { ctx, page } = await open(browser, base, { theme, w, h: w === 390 ? 844 : 900 });
      for (const panel of PANELS) {
        await page.evaluate((p) => { location.hash = `#/${p}`; }, panel);
        await page.waitForFunction((p) => !document.querySelector(`#panel-${p}`).hidden, panel);
        await entered(page); // 1.7.2 screens slide in; measure after it
        for (const y of [0, 900]) { await scrollTo(page, y); side[`${panel}-${theme}-${w}-${y}`] = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); }
        await scrollTo(page, 0);
      }
      await ctx.close();
    }
    pass('SCROLL', Object.values(side).every((v) => v <= 0), { overflow: side });

    pass('RUN', errors.length === 0 && outside.length === 0, { errors, outside });
  } finally {
    await browser.close(); server.kill();
  }
  fs.writeFileSync(path.join(OUT, `results-run${RUN}.json`), JSON.stringify(results, null, 1));
  const fails = Object.entries(results).filter(([, v]) => v.result !== 'PASS').map(([k]) => k);
  console.log(Object.entries(results).map(([k, v]) => `${v.result} ${k}`).join('\n'));
  process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
