// 1.4.6 browser checks: purple in exactly two places, light only (owner, 2026-12-08, design round 3, decision 6).
// Sample trip only (rule 16); no network beyond the local server; waits for UI state, not fixed sleeps (rule 6).
// FOLDER  light lists: the "הכנות" folder is lilac (#DCCBF2 with a #F4EDFC glow) and its tape lilac; the other three
//         folders and the list group heads have no purple
// LABEL   light route: the label over the first stop is #5A2A9E, before the trip ("התחנה הראשונה") and during it
// DARK    dark: the same folder and label carry no purple; the route label stays orange
// SCAN    16 screens, light and dark, 390: every element with purple text, background or tape is one of the two places
//         (light) or part of the Travel Talk tile (approved 2026-12-05); both places are found in light
// CON     contrast, measured on the real pixels behind the text (its letters hidden, worst pixel): the label 4.5:1,
//         the folder name and count 4.5:1, at 390 and 1440
// RUN     no page errors, no request outside the local server
// QA_OUT (default docs/evidence/1.4.6/browser), PORT (default 8146), RUN.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { sampleState } = require('./lib/sample-trip.cjs');
const { ROOT, startServer } = require('./lib/cloud-owner.cjs');

const OUT = path.resolve(ROOT, process.env.QA_OUT ?? 'docs/evidence/1.4.6/browser');
fs.mkdirSync(OUT, { recursive: true });
const PORT = Number(process.env.PORT ?? 8146);
const RUN = process.env.RUN ?? '1';
const BEFORE = '2030-12-10T05:00:00Z'; // before the sample trip (2030-12-20): "התחנה הראשונה"
const DURING = '2030-12-26T05:00:00Z';
const SCREENS = ['home', 'itinerary', 'money', 'checklist', 'tools', 'settings', 'talk', 'calendar', 'photos', 'places', 'summary', 'luggage', 'info', 'smart-bag', 'transfers', 'assistant'];
const results = {}; const errors = []; const outside = [];
const pass = (id, ok, detail = {}) => { results[id] = { result: ok ? 'PASS' : 'FAIL', ...detail }; };
const frames = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

async function open(browser, base, { theme, w = 390, h = 844, panel = 'home', time = BEFORE }) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: theme, serviceWorkers: 'block', reducedMotion: 'reduce', deviceScaleFactor: 1, bypassCSP: true });
  const s = await sampleState();
  await ctx.addInitScript((x) => { if (!localStorage.getItem('tisa:v1')) localStorage.setItem('tisa:v1', x); }, JSON.stringify({ ...s, settings: { ...s.settings, theme } }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('request', (r) => { const u = r.url(); if (!u.startsWith(base) && !u.startsWith('data:') && !u.startsWith('blob:')) outside.push(u); });
  await page.clock.setFixedTime(new Date(time));
  await page.goto(`${base}index.html#/${panel}`);
  await page.waitForFunction(() => document.querySelector('[data-slot="version-app"]')?.textContent.trim());
  await page.waitForFunction((p) => { const el = document.querySelector(`#panel-${p}`); return el && !el.hidden; }, panel);
  await page.evaluate(() => document.fonts.ready);
  await frames(page);
  return { ctx, page };
}
async function go(page, panel) {
  await page.evaluate((p) => { location.hash = `#/${p}`; }, panel);
  await page.waitForFunction((p) => { const el = document.querySelector(`#panel-${p}`); return el && !el.hidden; }, panel);
  await frames(page);
}
// the colours an element paints (text, background, background image, ::before tape), as rgb() strings
const paint = (page, sel) => page.evaluate((sel) => { const el = document.querySelector(sel); const cs = getComputedStyle(el); const b = getComputedStyle(el, '::before');
  return { text: el.textContent.trim().slice(0, 30), color: cs.color, bg: cs.backgroundColor, bgimg: cs.backgroundImage.replace(/url\([^)]*\)/g, 'url()'), tape: `${b.backgroundColor} ${b.backgroundImage}` }; }, sel);
const PURPLE_FN = `(s) => (s.match(/rgba?\\([^)]*\\)/g) ?? []).some((c) => { const m = c.match(/[\\d.]+/g).map(Number); if ((m[3] ?? 1) < 0.2) return false; const [r, g, b] = m.map((v) => v / 255); const mx = Math.max(r, g, b); const mn = Math.min(r, g, b); const d = mx - mn; if (d < 0.08) return false;
  let h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; h = (h * 60 + 360) % 360; return h >= 250 && h <= 345; })`;
const purple = eval(PURPLE_FN); // eslint-disable-line no-eval
const hueOf = (rgb) => { const [r, g, b] = rgb.match(/[\d.]+/g).slice(0, 3).map((v) => Number(v) / 255); const mx = Math.max(r, g, b); const mn = Math.min(r, g, b); const d = mx - mn; if (!d) return null;
  const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4; return (h * 60 + 360) % 360; };

async function scan(page, panel) {
  return page.evaluate(([panel, fn]) => {
    const purple = eval(fn); // eslint-disable-line no-eval
    const hits = [];
    for (const el of document.querySelectorAll(`#panel-${panel}, #panel-${panel} *, .topbar *, .tabbar *`)) {
      const r = el.getBoundingClientRect(); if (!r.width || !r.height || el.closest('[hidden]')) continue;
      const cs = getComputedStyle(el); const parts = [];
      if ([...el.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim()) && purple(cs.color)) parts.push('color');
      if (purple(cs.backgroundColor)) parts.push('bg'); if (purple(cs.backgroundImage)) parts.push('bgimg');
      if (purple(cs.borderTopColor) && parseFloat(cs.borderTopWidth) > 0) parts.push('border');
      for (const pe of ['::before', '::after']) { const ps = getComputedStyle(el, pe); if (ps.content !== 'none' && (purple(ps.backgroundColor) || purple(ps.backgroundImage))) parts.push(pe); }
      if (!parts.length) continue;
      const where = el.closest('[data-slot="talk-tile"]') ? 'talk-tile'
        : el.matches('#panel-checklist .lists-progress > :nth-child(2)') ? 'prep-folder'
          : el.matches('#panel-itinerary .itin-now-label') ? 'first-stop-label' : 'OTHER';
      hits.push({ where, el: `${el.tagName.toLowerCase()}.${[...el.classList].join('.')}`, parts: parts.join('+') });
    }
    return hits;
  }, [panel, PURPLE_FN]);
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
// the worst pixel behind the element's own letters (letters hidden, the box of the text nodes)
async function contrastOf(page, sel) {
  const t = await page.evaluate((sel) => {
    const el = document.querySelector(sel); el.scrollIntoView({ block: 'center' });
    const rg = document.createRange(); let x1 = Infinity; let y1 = Infinity; let x2 = -Infinity; let y2 = -Infinity;
    for (const c of el.childNodes) if (c.nodeType === 3 && c.textContent.trim()) { rg.selectNodeContents(c); for (const q of rg.getClientRects()) { x1 = Math.min(x1, q.left); y1 = Math.min(y1, q.top); x2 = Math.max(x2, q.right); y2 = Math.max(y2, q.bottom); } }
    const cs = getComputedStyle(el);
    return { color: cs.color, box: { x: Math.max(0, x1), y: Math.max(0, y1), width: x2 - Math.max(0, x1), height: y2 - Math.max(0, y1) }, large: parseFloat(cs.fontSize) >= 24 || (Number(cs.fontWeight) >= 700 && parseFloat(cs.fontSize) >= 18.66) };
  }, sel);
  await page.evaluate((sel) => { const el = document.querySelector(sel); el.dataset.qaHide = '1'; el.style.setProperty('color', 'transparent', 'important'); el.style.setProperty('-webkit-text-fill-color', 'transparent', 'important'); el.style.setProperty('text-shadow', 'none', 'important'); }, sel);
  await frames(page);
  const worst = await worstContrast(page, await page.screenshot({ clip: t.box }), [t.color]);
  await page.evaluate((sel) => { const el = document.querySelector(sel); for (const p of ['color', '-webkit-text-fill-color', 'text-shadow']) el.style.removeProperty(p); }, sel);
  return { worst: Number(worst.toFixed(2)), need: t.large ? 3 : 4.5, color: t.color };
}

(async () => {
  const { server, base } = await startServer(PORT);
  const browser = await chromium.launch();
  try {
    // ---------- FOLDER / LABEL / DARK / CON ----------
    const folder = {}; const label = {}; const dark = {}; const con = {};
    for (const theme of ['light', 'dark']) for (const [w, h] of [[390, 844], [1440, 900]]) {
      const id = `${theme}-${w}`;
      const { ctx, page } = await open(browser, base, { theme, w, h, panel: 'checklist' });
      const f = [];
      for (const n of [2, 5, 8, 11]) f.push({ n, ...await paint(page, `#panel-checklist .lists-progress > :nth-child(${n})`) });
      const heads = await page.evaluate(() => [...document.querySelectorAll('#panel-checklist .list-group-head')].map((e) => getComputedStyle(e).backgroundImage.replace(/url\([^)]*\)/g, 'url()')));
      con[`folder-${id}`] = { name: await contrastOf(page, '#panel-checklist .lists-progress > :nth-child(2) .bar-label'), count: await contrastOf(page, '#panel-checklist .lists-progress > :nth-child(2) .bar-num') };
      await page.screenshot({ path: path.join(OUT, `lists-${id}.png`) });
      await go(page, 'itinerary');
      const before = await paint(page, '#panel-itinerary .itin-now-label');
      con[`label-${id}`] = await contrastOf(page, '#panel-itinerary .itin-now-label');
      await page.evaluate(() => document.querySelector('#panel-itinerary .itin-now-label').scrollIntoView({ block: 'center' }));
      await page.screenshot({ path: path.join(OUT, `route-${id}.png`) });
      await ctx.close();
      const d = await open(browser, base, { theme, w, h, panel: 'itinerary', time: DURING });
      const during = await paint(d.page, '#panel-itinerary .itin-now-label');
      await d.ctx.close();
      if (theme === 'light') {
        folder[id] = { prep: f[0], others: f.slice(1), heads,
          ok: f[0].bgimg.includes('rgb(220, 203, 242)') && f[0].bgimg.includes('rgb(244, 237, 252)') && f[0].tape.includes('rgba(214, 196, 240, 0.92)')
            && f.slice(1).every((x) => !purple(`${x.color} ${x.bg} ${x.bgimg} ${x.tape}`)) && heads.every((x) => !purple(x)) };
        label[id] = { before, during, ok: before.text === 'התחנה הראשונה' && before.color === 'rgb(90, 42, 158)' && during.color === 'rgb(90, 42, 158)' };
      } else {
        const hue = hueOf(before.color);
        dark[id] = { folder: f[0], label: before, labelDuring: during, labelHue: hue && Math.round(hue),
          ok: f.every((x) => !purple(`${x.color} ${x.bg} ${x.bgimg} ${x.tape}`)) && !purple(before.color) && !purple(during.color) && hue !== null && hue >= 15 && hue <= 45 };
      }
    }
    pass('FOLDER', Object.values(folder).every((v) => v.ok), { screens: folder });
    pass('LABEL', Object.values(label).every((v) => v.ok), { screens: label });
    pass('DARK', Object.values(dark).every((v) => v.ok), { screens: dark });
    const conRows = Object.entries(con).flatMap(([k, v]) => (v.worst ? [[k, v]] : Object.entries(v).map(([n, x]) => [`${k}-${n}`, x])));
    // only the light places changed; dark is measured and reported for the record
    pass('CON', conRows.filter(([k]) => k.includes('light')).every(([, x]) => x.worst >= x.need), { rows: Object.fromEntries(conRows) });

    // ---------- SCAN ----------
    const found = {}; const other = [];
    for (const theme of ['light', 'dark']) {
      const { ctx, page } = await open(browser, base, { theme });
      for (const p of SCREENS) {
        await go(page, p);
        const hits = await scan(page, p);
        found[`${theme}-${p}`] = hits;
        for (const x of hits) if (x.where === 'OTHER' || (theme === 'dark' && x.where !== 'talk-tile')) other.push({ screen: `${theme}-${p}`, ...x });
      }
      await ctx.close();
    }
    const light = Object.entries(found).filter(([k]) => k.startsWith('light-')).flatMap(([, v]) => v.map((x) => x.where));
    pass('SCAN', other.length === 0 && light.includes('prep-folder') && light.includes('first-stop-label'), { other, found });

    pass('RUN', errors.length === 0 && outside.length === 0, { errors, outside });
  } finally {
    await browser.close(); server.kill();
  }
  fs.writeFileSync(path.join(OUT, `results-run${RUN}.json`), JSON.stringify(results, null, 1));
  const fails = Object.entries(results).filter(([, v]) => v.result !== 'PASS').map(([k]) => k);
  console.log(Object.entries(results).map(([k, v]) => `${v.result} ${k}`).join('\n'));
  process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
