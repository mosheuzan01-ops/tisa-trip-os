// 1.3.0 browser checks (sample trip only, rule 16; no network beyond the local server).
// PASS-PX   the platinum pass, 16 states (light/dark x 390/1440 x front/back): 0 changed pixels inside the card
//           (round corners masked) and 0 changed pixels of the card + its shadow alone on a flat page
// PASS-STY  computed styles of every part of the card (digest of every property + a readable list) and its tokens
//           (--m-*, --metal-*, --pass-*, --gold-*) equal the base commit 199b694: its styles are read again in the same browser, its tokens
//           come from the base capture (docs/evidence/1.3.0/pass-baseline)
// BG        home shows the mist (light) / gold (dark) image, the route the sea (light) / storm (dark); the image loads
// CON-IMG   text that sits straight on a background image, measured on the real pixels behind it (text hidden):
//           4.5:1 (3:1 for large text) at its worst pixel; home and route, light and dark, 390 and 1440
//           KNOWN (owner, 2026-11-28, 1.3.1): the home hero title sits on the image with its halo only, by the owner's choice;
//           it is still measured and reported under knownHero, but does not fail the check (docs/RULES.md, rule 7)
//           KNOWN (owner, 2026-11-29, 1.3.2): the tools title in dark, gold on the gold image with its halo only, the same way
// FILL      the second colour as a fill (NOW tag) carries dark ink, 4.5:1 or more; light teal is never text
// MIX       dark theme: no component shows gold and orange together (the pass excluded)
// NAME      the budget tab and screen say "תקציב"; the route is still #/money and the panel #panel-money
// CAP       the route column heads are Hebrew, right to left, whole (not cut) at 360, 390 and 1440
// SCROLL    no sideways scroll: five tabs, light and dark, 360, 390 and 1440
// OFFLINE   the service worker precaches the four backgrounds; offline, home and route open with their image
// DATA      visiting the five tabs in both themes writes nothing: the saved data is byte for byte the same
// TOTAL     the budget total is a card (amount, $ and baht), a round pencil (named, 44px) opens the same form;
//           saving returns to the card with the new amount, and only the total changes in the saved data
// BARE      the budget screen has no card plates and its title no plate, light and dark; the ring track is the
//           stronger token in light, unchanged in dark (owner, 2026-11-28 20:08)
// RUN       no page errors, no request outside the local server
// QA_OUT (default docs/evidence/1.3.0/browser), PORT (default 8250), RUN.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { sampleState } = require('./lib/sample-trip.cjs');
const { ROOT, startServer } = require('./lib/cloud-owner.cjs');
const { oldTree } = require('./lib/old-tree.cjs');
const { STATES, openHome, flipTo, capture, diffPng } = require('./lib/pass-guard.cjs');

const OUT = path.resolve(ROOT, process.env.QA_OUT ?? 'docs/evidence/1.3.0/browser');
fs.mkdirSync(OUT, { recursive: true });
const PORT = Number(process.env.PORT ?? 8250);
const RUN = process.env.RUN ?? '1';
const PASS_COMMIT = '199b694'; // the pass before 1.3.0, the commit the recorded baseline came from
const BASE_DIR = path.join(ROOT, 'docs/evidence/1.3.0/pass-baseline');
const TABS = ['home', 'itinerary', 'money', 'checklist', 'tools'];
const TIME = '2030-12-26T05:00:00Z';
const results = {}; const errors = []; const outside = [];
const pass = (id, ok, detail = {}) => { results[id] = { result: ok ? 'PASS' : 'FAIL', ...detail }; };
// owner decision 2026-11-28: a background on all five screens (mist/gold: home, budget, tools; sea/storm: route, lists)
const MIST = { light: 'home-light-mist.webp', dark: 'home-dark-gold.webp' }; const BEACH = { light: 'home-light-beach.webp', dark: 'home-dark-sunset.webp' }; const TOOLS = { light: 'home-light-mist.webp', dark: 'tools-dark-lagoon.webp' }; /* 1.3.3 (owner, 2026-11-30) */ const SEA = { light: 'route-light-sea.webp', dark: 'route-dark-storm.webp' };
// 1.4.7 (owner, 2026-12-08, decision 3): the dark budget has the night sky (bg-147.css; checked in bg-147-browser)
// 1.4.8 (owner, decision 2): the light home is the plane window; its far cloud layer is the image (window-148-browser)
const HOME = { light: 'home-light-clouds-far.webp', dark: 'home-dark-sunset.webp' };
const BUDGET = { light: 'home-light-mist.webp', dark: 'budget-dark-night.webp' };
const IMG = { home: HOME, itinerary: SEA, money: BUDGET, checklist: SEA, tools: TOOLS };

async function open(browser, base, { theme, w, h = 900, tab = 'home', sw = false }) {
  const seed = await sampleState();
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: theme, serviceWorkers: sw ? 'allow' : 'block', reducedMotion: 'reduce', deviceScaleFactor: 1, bypassCSP: true });
  await ctx.addInitScript((x) => { if (!localStorage.getItem('tisa:v1')) localStorage.setItem('tisa:v1', x); }, JSON.stringify({ ...seed, settings: { ...seed.settings, theme } }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('request', (r) => { const u = r.url(); if (!u.startsWith(base) && !u.startsWith('data:') && !u.startsWith('blob:')) outside.push(u); });
  await page.clock.setFixedTime(new Date(TIME));
  await page.goto(`${base}index.html#/${tab === 'itinerary' ? 'itinerary' : 'home'}`);
  await page.waitForSelector(`#panel-${tab === 'itinerary' ? 'itinerary' : 'home'}:not([hidden])`);
  await page.evaluate(() => document.fonts.ready);
  if (!['home', 'itinerary'].includes(tab)) await goTab(page, tab);
  return { ctx, page };
}
async function goTab(page, tab) {
  await page.click(`.tabbar [aria-controls="panel-${tab}"]`);
  await page.waitForSelector(`#panel-${tab}:not([hidden])`);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

// text with no opaque surface behind it up to the page: the image shows through (bare, or under glass or a veil).
// It is measured on the real pixels behind it (its own letters made transparent, its glass kept).
async function textOnImage(page, panel) {
  return page.evaluate((panel) => {
    const painted = (el) => { const bg = getComputedStyle(el).backgroundColor; const a = bg.startsWith('rgba') ? Number(bg.match(/[\d.]+/g)[3]) : (bg === 'transparent' ? 0 : 1);
      return a >= 0.95; };
    const roots = [document.querySelector(`#panel-${panel}`), document.querySelector('.topbar, header')].filter(Boolean);
    const out = []; let n = 0;
    for (const root of roots) for (const el of root.querySelectorAll('*')) {
      if (el.closest('.pass')) continue;
      const own = [...el.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim());
      if (!own) continue;
      const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.top > innerHeight) continue;
      const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
      // the glyphs sit in the content box (inside padding and border, away from round corners); text under the tab bar is covered
      const px = (v) => parseFloat(v) || 0;
      const cb = { x: r.x + px(cs.paddingLeft) + px(cs.borderLeftWidth), y: r.y + px(cs.paddingTop) + px(cs.borderTopWidth) };
      cb.w = r.width - px(cs.paddingLeft) - px(cs.paddingRight) - px(cs.borderLeftWidth) - px(cs.borderRightWidth);
      cb.h = r.height - px(cs.paddingTop) - px(cs.paddingBottom) - px(cs.borderTopWidth) - px(cs.borderBottomWidth);
      // tighter still: the box of the element's own letters (its text nodes), clipped to the content box
      const rg = document.createRange(); let gx1 = Infinity; let gy1 = Infinity; let gx2 = -Infinity; let gy2 = -Infinity;
      for (const c of el.childNodes) if (c.nodeType === 3 && c.textContent.trim()) { rg.selectNodeContents(c); for (const q of rg.getClientRects()) { gx1 = Math.min(gx1, q.left); gy1 = Math.min(gy1, q.top); gx2 = Math.max(gx2, q.right); gy2 = Math.max(gy2, q.bottom); } }
      if (gx2 > gx1) { const x1 = Math.max(cb.x, gx1); const y1 = Math.max(cb.y, gy1); cb.w = Math.min(cb.x + cb.w, gx2) - x1; cb.h = Math.min(cb.y + cb.h, gy2) - y1; cb.x = x1; cb.y = y1; }
      // 1.7.0 (as in lib/con-img.cjs): text partly under the fixed bottom tab bar was measured against the bar itself
      const bar = document.querySelector('.tabbar'); const barTop = bar && getComputedStyle(bar).position === 'fixed' ? bar.getBoundingClientRect().top : innerHeight;
      if (cb.y + cb.h > Math.min(innerHeight, barTop)) continue;
      const hit = document.elementFromPoint(cb.x + cb.w / 2, cb.y + cb.h / 2);
      if (!hit || !(el.contains(hit) || hit.contains(el))) continue;
      let p = el; let onImage = true; while (p && p !== document.body) { if (painted(p) && !(p === el && cs.backgroundClip === 'text')) { onImage = false; break; } p = p.parentElement; }
      if (!onImage) continue;
      const clipText = cs.backgroundClip === 'text' || cs.webkitBackgroundClip === 'text';
      el.setAttribute('data-qa-con', clipText ? 'clip' : 'text');
      const colors = clipText ? (cs.backgroundImage.match(/rgba?\([^)]*\)/g) ?? []) : [cs.color];
      const size = parseFloat(cs.fontSize); const bold = Number(cs.fontWeight) >= 700;
      out.push({ n, text: el.textContent.trim().slice(0, 24), known: !!el.closest('#panel-home .hero') || (document.documentElement.dataset.theme === 'dark' && !!el.closest('#panel-tools > .itin-head')), colors, large: size >= 24 || (bold && size >= 18.66), box: { x: Math.max(0, cb.x), y: Math.max(0, cb.y), width: Math.min(cb.w, innerWidth - Math.max(0, cb.x)), height: Math.min(cb.h, innerHeight - Math.max(0, cb.y)) } });
      n += 1;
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

const hue = (rgb) => { const [r, g, b] = rgb.map((v) => v / 255); const mx = Math.max(r, g, b); const mn = Math.min(r, g, b); const l = (mx + mn) / 2; const dd = mx - mn;
  if (dd === 0) return { h: 0, s: 0, l }; const s = dd / (1 - Math.abs(2 * l - 1)); let h;
  if (mx === r) h = ((g - b) / dd) % 6; else if (mx === g) h = (b - r) / dd + 2; else h = (r - g) / dd + 4; h *= 60; if (h < 0) h += 360; return { h, s, l }; };
const kind = (rgb, a = 1) => { if (a < 0.35) return null; const { h, s, l } = hue(rgb); if (s < 0.45 || l < 0.25 || l > 0.86) return null;
  if (h >= 36 && h <= 56) return 'gold'; if (h >= 12 && h < 34) return 'orange'; return null; };

(async () => {
  const { server, base } = await startServer(PORT);
  const browser = await chromium.launch();
  try {
    // ---------- PASS-PX / PASS-STY ----------
    const baseTokens = JSON.parse(fs.readFileSync(path.join(BASE_DIR, 'tokens.json'), 'utf8'));
    // Computed styles are written differently by each Chromium version (159 turned "rgb(..) none 3px" into "3px none
    // rgb(..)"), so a stored recording fails with no change in the app. The same old commit is read in this browser.
    const baseStyles = {}; const motion = {};
    const old = oldTree(PASS_COMMIT);
    const oldServer = spawn(process.execPath, [path.join(old.dir, 'scripts/serve.js')], { cwd: old.dir, env: { ...process.env, PORT: String(PORT + 1000) }, stdio: 'ignore' });
    try {
      const oldBase = `http://127.0.0.1:${PORT + 1000}/`;
      for (let i = 0; i < 50; i += 1) { try { await fetch(oldBase); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
      const { sampleState: oldSample } = require(path.join(old.dir, 'scripts/qa/lib/sample-trip.cjs'));
      for (const s of STATES) { const { ctx, page } = await openHome(browser, oldBase, s, oldSample); await flipTo(page, s.side); baseStyles[s.id] = (await capture(page)).styles; await ctx.close(); }
    } finally { oldServer.kill(); old.remove(); }
    const px = {}; const sty = {}; const tok = {};
    for (const s of STATES) {
      const { ctx, page } = await openHome(browser, base, s);
      page.on('pageerror', (e) => errors.push(String(e)));
      await flipTo(page, s.side);
      const c = await capture(page);
      motion[s.id] = await page.evaluate(() => getComputedStyle(document.querySelector('.pass')).transitionProperty);
      fs.writeFileSync(path.join(OUT, `pass-${s.id}-card.png`), c.card); fs.writeFileSync(path.join(OUT, `pass-${s.id}-shadow.png`), c.shadow);
      const radius = Math.ceil(c.box.radius) + 2;
      const card = await diffPng(page, fs.readFileSync(path.join(BASE_DIR, `${s.id}-card.png`)), c.card, { corner: radius, edge: 2 });
      const shadow = await diffPng(page, fs.readFileSync(path.join(BASE_DIR, `${s.id}-shadow.png`)), c.shadow);
      px[s.id] = { card, shadow };
      const b = baseStyles[s.id]; const changed = [];
      if (b.length !== c.styles.length) changed.push(`parts ${b.length} -> ${c.styles.length}`);
      b.forEach((e, i) => { const n = c.styles[i]; if (!n || n.key !== e.key) { changed.push(`part ${i} ${e.key} -> ${n?.key}`); return; }
        for (const p of Object.keys(e.picked)) if (e.picked[p] !== n.picked[p]) changed.push(`${e.key} ${p}: ${e.picked[p]} -> ${n.picked[p]}`);
        if (e.digest !== n.digest) changed.push(`${e.key}: some property changed`); });
      sty[s.id] = changed.slice(0, 8);
      const tb = baseTokens[s.theme]; tok[s.id] = Object.keys(tb).filter((k) => tb[k] !== c.tokens[k]).concat(Object.keys(c.tokens).filter((k) => !(k in tb)));
      await ctx.close();
    }
    pass('PASS-PX', Object.values(px).every((v) => v.card.sameSize && v.card.diff === 0 && v.shadow.sameSize && v.shadow.diff === 0), { states: px });
    pass('PASS-STY', Object.values(sty).every((v) => v.length === 0) && Object.values(tok).every((v) => v.length === 0)
      && Object.values(motion).every((v) => v === 'none'), { styles: sty, tokens: tok, reducedMotionTransition: motion });

    // ---------- BG / CON-IMG ----------
    const bg = {}; const con = {};
    for (const theme of ['light', 'dark']) for (const [w, h] of [[390, 844], [1440, 900]]) for (const tab of TABS) {
      const { ctx, page } = await open(browser, base, { theme, w, h, tab });
      const id = `${tab}-${theme}-${w}`;
      const layer = await page.evaluate(() => getComputedStyle(document.body, '::before').backgroundImage);
      const file = IMG[tab][theme];
      const loaded = await page.evaluate(async (f) => { const r = await fetch(`./assets/bg/${f}`); return r.ok && (await r.blob()).size > 10000; }, file);
      bg[id] = { usesImage: layer.includes(file), loaded };
      await page.screenshot({ path: path.join(OUT, `bg-${id}.png`) });
      const texts = await textOnImage(page, tab);
      await page.addStyleTag({ content: '[data-qa-con]{color:transparent !important;-webkit-text-fill-color:transparent !important;text-shadow:none !important;text-decoration-color:transparent !important}[data-qa-con] *:not([data-qa-con]){visibility:hidden !important}[data-qa-con]{visibility:visible !important}[data-qa-con="clip"]{background:none !important}' });
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
      const rows = [];
      for (const t of texts) {
        if (t.box.width < 1 || t.box.height < 1 || !t.colors.length) continue;
        const shot = await page.screenshot({ clip: t.box });
        const worst = await worstContrast(page, shot, t.colors);
        rows.push({ text: t.text, worst: Number(worst.toFixed(2)), need: t.large ? 3 : 4.5, ...(t.known ? { known: true } : {}) });
      }
      con[id] = rows;
      await ctx.close();
    }
    pass('BG', Object.values(bg).every((v) => v.usesImage && v.loaded), bg);
    const conFails = Object.entries(con).flatMap(([id, rows]) => rows.filter((r) => !r.known && r.worst < r.need).map((r) => `${id} "${r.text}" ${r.worst} < ${r.need}`));
    const knownHero = Object.entries(con).flatMap(([id, rows]) => rows.filter((r) => r.known).map((r) => `${id} "${r.text}" ${r.worst}`));
    pass('CON-IMG', conFails.length === 0 && Object.values(con).every((r) => r.some((x) => !x.known)), { fails: conFails, knownHero, measured: con });

    // ---------- FILL / MIX / NAME / CAP / SCROLL / DATA ----------
    const fill = {}; const mix = {}; const cap = {}; const scroll = {}; const data = {}; let name = null;
    for (const theme of ['light', 'dark']) for (const [w, h] of [[360, 780], [390, 844], [1440, 900]]) {
      const { ctx, page } = await open(browser, base, { theme, w, h });
      const before = await page.evaluate(() => localStorage.getItem('tisa:v1'));
      for (const tab of TABS) {
        await goTab(page, tab);
        const sc = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        if (sc > 0) scroll[`${tab}-${theme}-${w}`] = sc;
        if (tab === 'itinerary') {
          cap[`${theme}-${w}`] = await page.evaluate(() => { const el = document.querySelector('#panel-itinerary .stops-head'); const cs = getComputedStyle(el, '::before');
            return { text: cs.content, dir: getComputedStyle(el).direction, whole: el.scrollWidth <= el.clientWidth + 1, hidden: el.hidden }; });
          fill[`${theme}-${w}`] = await page.evaluate(() => { const el = document.querySelector('#panel-itinerary .stop-badge-today'); if (!el) return null; const cs = getComputedStyle(el); return { bg: cs.backgroundColor, color: cs.color }; });
        }
        if (tab === 'money' && theme === 'light' && w === 390) {
          name = await page.evaluate(() => ({ h1: document.querySelector('#panel-money .display') /* 1.8.3: h2 */?.textContent.trim(), tab: document.querySelector('.tabbar [aria-controls="panel-money"]')?.textContent.trim(), hash: location.hash, panel: !!document.querySelector('#panel-money') }));
        }
        if (theme === 'dark' && w === 390) {
          await page.evaluate(() => window.scrollTo(0, 0));
          const found = await page.evaluate((tab) => {
            const parse = (v) => (v.match(/rgba?\([^)]*\)/g) ?? []).map((c) => c.match(/[\d.]+/g).map(Number));
            const comps = document.querySelectorAll(`#panel-${tab} :is(.card, .surface, .stop, .tile, .tools-tab-tile, .tools-chip, .list-group, .task, .bar-row, .itin-now, .route-note, .money-ring, .filter-bar), .tabbar`);
            const out = [];
            for (const comp of comps) {
              if (comp.closest('.pass') || comp.offsetParent === null) continue;
              const cols = [];
              for (const el of [comp, ...comp.querySelectorAll('*')]) {
                if (el.closest('.pass') || (el !== comp && el.offsetParent === null && el.tagName !== 'svg' && !el.closest('svg'))) continue;
                for (const pseudo of [null, '::before', '::after']) {
                  const cs = getComputedStyle(el, pseudo);
                  if (pseudo && (cs.content === 'none' || cs.content === 'normal')) continue;
                  const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) || (pseudo && cs.content.length > 2);
                  const props = [cs.backgroundColor, cs.backgroundImage, cs.borderTopColor, cs.borderBottomColor, cs.borderInlineStartColor, cs.boxShadow, el.closest('svg') ? `${cs.fill} ${cs.stroke}` : ''];
                  if (hasText || el.closest('svg')) props.push(cs.color);
                  for (const v of props) if (v) cols.push(...parse(v));
                }
              }
              out.push({ comp: `${comp.className}`.slice(0, 40), cols });
            }
            return out;
          }, tab);
          for (const f of found) {
            const kinds = new Set(f.cols.map((c) => kind(c.slice(0, 3), c[3] ?? 1)).filter(Boolean));
            if (kinds.has('gold') && kinds.has('orange')) (mix[tab] ??= []).push(f.comp);
          }
        }
      }
      const after = await page.evaluate(() => localStorage.getItem('tisa:v1'));
      data[`${theme}-${w}`] = before === after;
      await ctx.close();
    }
    const lumOf = (c) => { const m = c.match(/[\d.]+/g).map(Number); const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
    const ratio = (a, b) => { const x = lumOf(a); const y = lumOf(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
    const fillOk = Object.values(fill).every((f) => f && ratio(f.color, f.bg) >= 4.5);
    const fillSecond = Object.entries(fill).every(([k, f]) => f && (k.startsWith('light') ? f.bg === 'rgb(43, 179, 163)' : f.bg === 'rgb(232, 131, 58)'));
    pass('FILL', fillOk && fillSecond, { fill: Object.fromEntries(Object.entries(fill).map(([k, f]) => [k, f && { ...f, ratio: Number(ratio(f.color, f.bg).toFixed(2)) }])) });
    pass('MIX', Object.keys(mix).length === 0, { mix });
    pass('NAME', name && name.h1 === 'תקציב' && name.tab === 'תקציב' && name.hash === '#/money' && name.panel, name ?? {});
    pass('CAP', Object.values(cap).every((c) => c.text === '"מס׳ · יעד · תאריכים · סטטוס"' && c.dir === 'rtl' && c.whole && !c.hidden), cap);
    pass('SCROLL', Object.keys(scroll).length === 0, scroll);
    pass('DATA', Object.values(data).every(Boolean), data);

    // ---------- TOTAL / BARE ----------
    const total = {}; const bare = {};
    for (const theme of ['light', 'dark']) {
      const { ctx, page } = await open(browser, base, { theme, w: 390, h: 844, tab: 'money' });
      const read = () => page.evaluate(() => { const st = JSON.parse(localStorage.getItem('tisa:v1')); const tr = st.trips[st.activeTripId]; return { totalMinor: tr.budget.totalMinor ?? null, cats: JSON.stringify(tr.budget.categoriesMinor), anchor: tr.budget.anchor ?? null }; });
      const before = await read();
      const view = await page.evaluate(() => {
        const show = document.querySelector('[data-slot="total-show"]'); const form = document.querySelector('[data-form="total"]'); const pen = document.querySelector('[data-action="total-edit"]');
        const r = pen.getBoundingClientRect(); const cs = getComputedStyle(pen);
        return { showVisible: !!show.offsetParent, formHidden: form.offsetParent === null, amount: document.querySelector('[data-slot="total-amount"]').textContent, fx: document.querySelector('[data-slot="total-show-fx"]').textContent,
          label: document.querySelector('.total-show-label').textContent.trim(), penName: pen.getAttribute('aria-label'), penW: r.width, penH: r.height, round: cs.borderRadius === '50%' || parseFloat(cs.borderRadius) >= r.width / 2 - 1 };
      });
      await page.click('[data-action="total-edit"]');
      const opened = await page.evaluate(() => ({ formVisible: !!document.querySelector('[data-form="total"]').offsetParent, focused: document.activeElement?.name === 'total', showHidden: document.querySelector('[data-slot="total-show"]').hidden }));
      await page.fill('[data-form="total"] [name="total"]', '21,000');
      await page.click('[data-form="total"] [type="submit"]');
      await page.waitForFunction(() => !document.querySelector('[data-slot="total-show"]').hidden, null, { timeout: 3000 }).catch(() => {});
      const back = await page.evaluate(() => ({ showVisible: !!document.querySelector('[data-slot="total-show"]').offsetParent, amount: document.querySelector('[data-slot="total-amount"]').textContent, focusPen: document.activeElement?.dataset?.action === 'total-edit' }));
      const after = await read();
      total[theme] = { view, opened, back, before, after,
        ok: view.showVisible && view.formHidden && /20,?000/.test(view.amount) && /\$/.test(view.fx) && view.label === 'תקציב לחופשה' && view.penName === 'עריכת התקציב' && view.penW >= 44 && view.penH >= 44 && view.round
          && opened.formVisible && opened.focused && opened.showHidden && back.showVisible && /21,?000/.test(back.amount) && back.focusPen
          && after.totalMinor === 2100000 && after.cats === before.cats };
      bare[theme] = await page.evaluate(() => {
        const bg = (sel) => { const el = document.querySelector(sel); const cs = getComputedStyle(el); return { color: cs.backgroundColor, image: cs.backgroundImage }; };
        const clear = (b) => b.color === 'rgba(0, 0, 0, 0)' && b.image === 'none';
        return { hero: clear(bg('#panel-money .money-hero')), rates: clear(bg('#panel-money .money-rates, #panel-money section.settings-card:last-of-type')), head: clear(bg('#panel-money > .itin-head')),
          track: getComputedStyle(document.querySelector('#panel-money .ring-track')).stroke };
      });
      await ctx.close();
    }
    pass('TOTAL', total.light.ok && total.dark.ok, total);
    pass('BARE', bare.light.hero && bare.light.rates && bare.light.head && bare.light.track === 'rgb(217, 199, 162)'
      && bare.dark.hero && bare.dark.rates && bare.dark.head && bare.dark.track !== 'rgb(217, 199, 162)', bare);

    // ---------- OFFLINE ----------
    const { ctx, page } = await open(browser, base, { theme: 'light', w: 390, h: 844, sw: true });
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await page.waitForFunction(async () => { const keys = await caches.keys(); for (const k of keys) { const c = await caches.open(k); if (await c.match('./assets/bg/route-dark-storm.webp')) return true; } return false; }, null, { timeout: 30000 }).catch(() => {});
    const cached = await page.evaluate(async () => { const out = {}; for (const f of ['home-light-mist', 'home-dark-gold', 'route-light-sea', 'route-dark-storm']) { out[f] = false; for (const k of await caches.keys()) if (await (await caches.open(k)).match(`./assets/bg/${f}.webp`)) out[f] = true; } return out; });
    await ctx.setOffline(true);
    await page.reload(); await page.waitForSelector('#panel-home:not([hidden])');
    const offHome = await page.evaluate(async () => { try { const r = await fetch('./assets/bg/home-light-mist.webp'); return r.ok; } catch { return false; } });
    await goTab(page, 'itinerary');
    const offRoute = await page.evaluate(async () => { try { const r = await fetch('./assets/bg/route-light-sea.webp'); return r.ok && !!document.querySelector('#panel-itinerary .stop'); } catch { return false; } });
    await ctx.close();
    pass('OFFLINE', Object.values(cached).every(Boolean) && offHome && offRoute, { cached, offHome, offRoute });
  } catch (e) { errors.push(String(e.stack ?? e)); } finally { await browser.close(); server.kill(); }

  pass('RUN', errors.length === 0 && outside.length === 0, { errors: errors.slice(0, 5), outside: outside.slice(0, 5) });
  fs.writeFileSync(path.join(OUT, `results-run${RUN}.json`), `${JSON.stringify(results, null, 1)}\n`);
  const ids = Object.keys(results); const failed = ids.filter((i) => results[i].result !== 'PASS');
  for (const i of ids) console.log(results[i].result, i);
  console.log(`${ids.length - failed.length}/${failed.length}`);
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
