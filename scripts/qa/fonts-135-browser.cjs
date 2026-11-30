// 1.3.5: Heebo and Plex Mono as WOFF2. Screens before (BEFORE_BASE, main) and after (this checkout) must be the
// same pixels: home, route, budget, lists, tools and info, 390 and 1440, light and dark (rule: before/after shots).
// Also checks the fonts load from the .woff2 files, no .ttf is requested, and no request leaves the machine.
// Waits for UI state and fonts, not fixed sleeps. Writes only to QA_OUT (default docs/evidence/1.3.5/browser).
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { sampleState } = require('./lib/sample-trip.cjs');
const { diffPng } = require('./lib/pass-guard.cjs');

const ROOT = path.join(__dirname, '..', '..');
const OUT = path.resolve(ROOT, process.env.QA_OUT ?? 'docs/evidence/1.3.5/browser');
fs.mkdirSync(OUT, { recursive: true });
const PORT = Number(process.env.PORT ?? 8351);
const BASE = `http://127.0.0.1:${PORT}/`;
const BEFORE = process.env.BEFORE_BASE; // e.g. a server on a worktree of origin/main; without it only the "after" checks run
const RUN = process.env.RUN ?? '1';
const TIME = '2030-12-26T05:00:00Z';
const TABS = ['home', 'itinerary', 'money', 'checklist', 'tools', 'info'];
const results = {}; const errors = []; const outside = []; const fontReqs = [];
const pass = (id, ok, detail = {}) => { results[id] = { result: ok ? 'PASS' : 'FAIL', ...detail }; };

async function shot(browser, base, theme, w, tab, tag) {
  const seed = await sampleState();
  const ctx = await browser.newContext({ viewport: { width: w, height: 900 }, colorScheme: theme, serviceWorkers: 'block', reducedMotion: 'reduce', deviceScaleFactor: 1, bypassCSP: true });
  await ctx.addInitScript((x) => { if (!localStorage.getItem('tisa:v1')) localStorage.setItem('tisa:v1', x); }, JSON.stringify({ ...seed, settings: { ...seed.settings, theme } }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(`${tag}: ${e}`));
  page.on('request', (r) => { const u = r.url(); if (!u.startsWith(base) && !u.startsWith('data:') && !u.startsWith('blob:')) outside.push(u);
    if (/\.(ttf|woff2)$/.test(u)) fontReqs.push(`${tag} ${u.replace(base, '')}`); });
  await page.clock.setFixedTime(new Date(TIME));
  await page.goto(`${base}index.html#/home`);
  await page.waitForSelector('#panel-home:not([hidden])');
  if (tab !== 'home') {
    if (tab === 'info') await page.evaluate(() => { location.hash = '#/info'; });
    else await page.click(`.tabbar [aria-controls="panel-${tab}"]`);
    await page.waitForSelector(`#panel-${tab}:not([hidden])`);
  }
  await page.evaluate(() => document.fonts.ready);
  // every background and <img> fully decoded before the shot (else the same build differs from itself)
  await page.evaluate(async () => {
    const urls = new Set();
    for (const el of document.querySelectorAll('*')) for (const v of [getComputedStyle(el).backgroundImage, getComputedStyle(el, '::before').backgroundImage, getComputedStyle(el, '::after').backgroundImage])
      for (const m of v.matchAll(/url\("?([^")]+)"?\)/g)) urls.add(m[1]);
    for (const img of document.images) if (img.currentSrc) urls.add(img.currentSrc);
    await Promise.all([...urls].map((u) => { const i = new Image(); i.src = u; return i.decode().catch(() => {}); }));
  });
  await page.waitForLoadState('networkidle');
  await page.mouse.move(0, 0); // no hover state left on the tab that was clicked
  // Glass blur (backdrop-filter) is rasterized differently from shot to shot in headless Chromium: the same build
  // against itself moved up to 54 pixels (channel delta up to 30) under the tab bar and on card edges over the photo.
  // It is switched off in BOTH shots, so the comparison sees only text, layout and images, and must be exactly 0.
  await page.addStyleTag({ content: '*, *::before, *::after { backdrop-filter: none !important; -webkit-backdrop-filter: none !important; }' });
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const fonts = await page.evaluate(() => [...document.fonts].filter((f) => f.status === 'loaded').map((f) => f.family.replace(/"/g, '')).sort());
  const file = path.join(OUT, `${tab}-${theme}-${w}-${tag}.png`);
  await page.screenshot({ path: file, fullPage: true });
  await ctx.close();
  return { file, fonts };
}

(async () => {
  const server = spawn(process.execPath, [path.join(ROOT, 'scripts/serve.js')], { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
  // Software raster, one color profile, no partial raster: the same build then gives the same pixels every time.
  const browser = await chromium.launch({ args: ['--disable-gpu', '--disable-gpu-compositing', '--force-color-profile=srgb', '--disable-partial-raster', '--disable-skia-runtime-opts'] });
  try {
    for (let i = 0; i < 50; i++) { try { await fetch(BASE); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
    const px = {}; const loaded = {}; const dpage = await browser.newPage();
    for (const theme of ['light', 'dark']) for (const w of [390, 1440]) for (const tab of TABS) {
      const key = `${tab}-${theme}-${w}`;
      const after = await shot(browser, BASE, theme, w, tab, 'after');
      loaded[key] = after.fonts;
      if (BEFORE) {
        const before = await shot(browser, BEFORE, theme, w, tab, 'before');
        px[key] = await diffPng(dpage, fs.readFileSync(before.file), fs.readFileSync(after.file));
        if (process.env.SHOTS !== '1') fs.rmSync(before.file);
      }
      if (process.env.SHOTS !== '1') fs.rmSync(after.file); // full-page shots are ~3MB each; SHOTS=1 keeps them
    }
    pass('F135-1 fonts load', Object.values(loaded).every((f) => f.includes('Heebo')), { loaded });
    const afterFonts = fontReqs.filter((r) => r.startsWith('after'));
    pass('F135-2 woff2 only', afterFonts.length > 0 && afterFonts.every((r) => r.endsWith('.woff2')) && afterFonts.some((r) => r.includes('Heebo-VF.woff2')), { requests: [...new Set(afterFonts.map((r) => r.split(' ')[1]))] });
    if (BEFORE) pass('F135-3 same pixels before and after', Object.values(px).every((d) => d.sameSize && d.diff === 0), { screens: px });
    pass('F135-4 no errors, nothing leaves the machine', errors.length === 0 && outside.length === 0, { errors, outside });
  } finally { await browser.close(); server.kill(); }
  const failed = Object.entries(results).filter(([, v]) => v.result !== 'PASS');
  fs.writeFileSync(path.join(OUT, `fonts-135-run${RUN}.json`), JSON.stringify(results, null, 1));
  for (const [id, v] of Object.entries(results)) console.log(`${v.result} ${id}`);
  console.log(failed.length ? 'FAIL RUN' : 'PASS RUN'); console.log(`${Object.keys(results).length - failed.length}/${failed.length}`);
  process.exit(failed.length ? 1 : 0);
})();
