// landing.html: the moving background (owner, 2026-12-30). No app data is read or written.
// V1 320 / 390 / 768 / 1440, dark and light: the still is there first, one clip only (the one on screen) is asked for and
//    only after the page has loaded, it plays, loops and fades in; nothing jumps (layout shift 0), nothing scrolls sideways,
//    the background stays in place while the page scrolls, no console errors, no request to another site
// V2 the button changes still and clip for this visit; nothing is stored; a reload goes back to the device setting
// V3 less motion, less data, or a phone that refuses to play: the still only
// V4 all the text of the page reads at 4.5:1 along the whole loop (8 moments), phone and computer, both themes
// V7 the first screen holds the warning, the heading and the one button without scrolling, on small and large screens
// V8 no text sits in a box: no background, border, round corner, shadow or blur on any element around text but the button
// V5 without JavaScript: the still of the device setting
// V6 the first frame of the clip is the still (no jump when it fades in)
// Usage: QA_OUT=<dir> RUN=<n> node scripts/qa/landing-video-browser.cjs   (SHOTS=1 saves pictures)
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { startServer } = require('./lib/cloud-owner.cjs');

const OUT = process.env.QA_OUT || '/tmp/landing-video';
const RUN = process.env.RUN || '1';
fs.mkdirSync(OUT, { recursive: true });
const results = [];
const check = (id, ok, detail) => { results.push({ id, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${id}: ${detail}`); };
const SIZES = { 320: 640, 390: 844, 768: 1024, 1440: 900 };
let BASE = '';

async function open(browser, { width = 390, theme = 'dark', motion = 'no-preference', init = null, js = true, scale = 1 } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height: SIZES[width] }, colorScheme: theme, reducedMotion: motion, javaScriptEnabled: js, deviceScaleFactor: scale, serviceWorkers: 'block' });
  const page = await ctx.newPage(); const log = { errors: [], clips: [], outside: [], early: 0 }; let loaded = false;
  page.on('load', () => { loaded = true; });
  page.on('console', (m) => { if (m.type() === 'error') log.errors.push(m.text()); });
  page.on('pageerror', (e) => log.errors.push(e.message));
  page.on('request', (r) => { const u = r.url(); if (u.endsWith('.mp4')) { log.clips.push(path.basename(u)); if (!loaded) log.early += 1; } if (!u.startsWith(BASE) && !u.startsWith('data:')) log.outside.push(u); });
  if (init) await page.addInitScript(init);
  if (js) await page.addInitScript(() => { window.shift = 0; new PerformanceObserver((l) => { for (const e of l.getEntries()) window.shift += e.value; }).observe({ type: 'layout-shift', buffered: true }); });
  await page.goto(`${BASE}landing.html`, { waitUntil: 'load' });
  return { ctx, page, log };
}
const plays = (page, theme) => page.waitForFunction((t) => { const v = document.querySelector('.bg video'); return v.currentSrc.endsWith(`bg-${t}.mp4`) && v.classList.contains('on') && !v.paused && v.currentTime > 0.05 && getComputedStyle(v).opacity === '1'; }, theme, { timeout: 15000 });
const still = (page) => page.evaluate(() => getComputedStyle(document.querySelector('.bg')).backgroundImage.match(/bg-(\w+)\.webp/)?.[1]);

async function basics(browser, width, theme) {
  const { ctx, page, log } = await open(browser, { width, theme });
  const first = await still(page); await plays(page, theme);
  const box = () => page.evaluate(() => { const r = document.querySelector('.bg').getBoundingClientRect(); return [r.x, r.y, r.width, r.height].join(); });
  const a = await box(); await page.evaluate(() => scrollTo(0, 900)); await page.waitForFunction(() => scrollY > 100); const b = await box();
  await page.evaluate(() => { const v = document.querySelector('.bg video'); window.wraps = 0; let last = v.currentTime; v.addEventListener('timeupdate', () => { if (v.currentTime < last) window.wraps += 1; last = v.currentTime; }); });
  await page.waitForFunction(() => window.wraps > 0, null, { timeout: 15000 });
  const s = await page.evaluate(() => ({ side: document.documentElement.scrollWidth - document.documentElement.clientWidth, shift: window.shift, covers: (() => { const r = document.querySelector('.bg').getBoundingClientRect(); return r.width >= innerWidth && r.height >= innerHeight; })() }));
  const ok = first === theme && a === b && s.covers && s.side <= 0 && s.shift < 0.001 && log.early === 0 && new Set(log.clips).size === 1 && log.clips[0] === `bg-${theme}.mp4` && !log.errors.length && !log.outside.length;
  check(`V1-${theme}-${width}`, ok, `still ${first}, clips ${[...new Set(log.clips)]}, before load ${log.early}, looped, shift ${s.shift.toFixed(4)}, sideways ${s.side}, fixed ${a === b}, errors ${log.errors.length}, outside ${log.outside.length}`);
  await ctx.close();
}
async function button(browser) {
  const { ctx, page, log } = await open(browser, { theme: 'dark' }); await plays(page, 'dark');
  await page.click('.theme'); const now = await still(page); await plays(page, 'light');
  const kept = await page.evaluate(() => localStorage.length + sessionStorage.length + document.cookie.length);
  await page.reload({ waitUntil: 'load' }); await plays(page, 'dark');
  check('V2', now === 'light' && kept === 0 && !log.errors.length, `still ${now}, light clip plays, stored ${kept}, dark again after a reload, errors ${log.errors.length}`);
  await ctx.close();
}
async function calm(browser) {
  const cases = { 'less-motion': { motion: 'reduce' }, 'save-data': { init: () => Object.defineProperty(navigator, 'connection', { value: { saveData: true } }) } };
  for (const [name, o] of Object.entries(cases)) {
    const { ctx, page, log } = await open(browser, o); await page.waitForTimeout(1500); await page.click('.theme'); await page.waitForTimeout(500);
    check(`V3-${name}`, log.clips.length === 0 && (await still(page)) === 'light' && !log.errors.length, `clips asked ${log.clips.length}, still ${await still(page)}, errors ${log.errors.length}`); await ctx.close();
  }
  const { ctx, page, log } = await open(browser, { init: () => { HTMLMediaElement.prototype.play = () => Promise.reject(new DOMException('no', 'NotAllowedError')); Object.defineProperty(HTMLMediaElement.prototype, 'autoplay', { set() {}, get: () => false }); document.addEventListener('DOMContentLoaded', () => document.querySelector('.bg video').removeAttribute('autoplay')); } });
  await page.waitForTimeout(1500);
  const o = await page.evaluate(() => getComputedStyle(document.querySelector('.bg video')).opacity);
  check('V3-refused', o === '0' && !log.errors.length, `video opacity ${o}: the still shows, errors ${log.errors.length}`); await ctx.close();
}
// The local server gives no byte ranges, so a clip from it cannot be moved to another moment (currentTime stays 0).
// The same file from memory can. at() fails loudly when the picture is not of the moment that was asked for.
const seekable = (page) => page.evaluate(async () => { const v = document.querySelector('.bg video'); const blob = await (await fetch(v.currentSrc)).blob(); v.loop = false; v.src = URL.createObjectURL(blob); await new Promise((r) => v.addEventListener('loadeddata', r, { once: true })); v.pause(); v.classList.add('on'); });
const at = (page, s) => page.evaluate(async (s) => { const v = document.querySelector('.bg video'); await new Promise((r) => { v.addEventListener('seeked', r, { once: true }); v.currentTime = s; }); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); if (Math.abs(v.currentTime - s) > 0.05) throw new Error(`clip is at ${v.currentTime}, not ${s}`); }, s);
async function readable(browser, width, theme) {
  const { ctx, page } = await open(browser, { width, theme }); await plays(page, theme);
  await seekable(page);
  await page.evaluate(() => { for (const d of document.querySelectorAll('details')) d.open = true; });
  await page.addStyleTag({ content: '.bg video.on{transition:none!important}' });
  let low = { c: 99 }; let n = 0; const moments = new Set(); let step = 0; const H = SIZES[width]; const total = await page.evaluate(() => document.documentElement.scrollHeight);
  const helper = await ctx.newPage();
  // each run starts the scroll at another height, so the same words meet other parts of the picture
  for (let y = Math.round(((Number(RUN) - 1) % 3) * (H / 3)); ; y += H - 60) {
    await page.evaluate((v) => scrollTo(0, v), y);
    const items = await page.evaluate(() => { const o = []; const w = document.createTreeWalker(document.querySelector('main'), 4); let t; while ((t = w.nextNode())) { const e = t.parentElement; if (!t.data.trim() || e.closest('.sr-only')) continue; const g = document.createRange(); g.selectNodeContents(t); const col = getComputedStyle(e).color.match(/[\d.]+/g).map(Number); for (const q of g.getClientRects()) if (q.top >= 0 && q.bottom <= innerHeight && q.width > 3) o.push({ x: q.left, y: q.top, w: q.width, h: q.height, col, t: t.data.trim().slice(0, 24) }); } return o; });
    const hide = await page.addStyleTag({ content: 'main *{color:transparent!important}' });
    for (let k = 0; k < 8; k += 1) {
      await at(page, k + 0.02);
      const png = (await page.screenshot()).toString('base64'); if (!step) moments.add(png);
      const r = await helper.evaluate(async ({ png, items }) => {
        const i = new Image(); i.src = `data:image/png;base64,${png}`; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(i, 0, 0);
        const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; const L = (a) => 0.2126 * f(a[0]) + 0.7152 * f(a[1]) + 0.0722 * f(a[2]);
        let low = { c: 99 }; for (const e of items) { const d = g.getImageData(e.x, e.y, Math.max(1, e.w), Math.max(1, e.h)).data; const l = L(e.col); for (let p = 0; p < d.length; p += 12) { const q = L([d[p], d[p + 1], d[p + 2]]); const v = (Math.max(l, q) + 0.05) / (Math.min(l, q) + 0.05); if (v < low.c) low = { c: v, t: e.t }; } } return low;
      }, { png, items });
      n += items.length; if (r.c < low.c) low = { ...r, at: k };
    }
    await hide.evaluate((e) => e.remove()); step += 1;
    if (y + H >= total) break;
  }
  check(`V4-${theme}-${width}`, n > 100 && moments.size === 8 && low.c >= 4.5, `${n} readings at 8 moments (${moments.size} different pictures), lowest ${low.c.toFixed(2)} "${low.t}" at ${low.at}s`);
  await ctx.close();
}
async function firstScreen(browser) {
  for (const [w, h] of [[320, 568], [375, 553], [390, 664], [390, 844], [768, 1024], [1366, 650], [1440, 900]]) {
    const { ctx, page } = await open(browser, { motion: 'reduce' }); await page.setViewportSize({ width: w, height: h });
    const r = await page.evaluate(() => { const b = (q) => document.querySelector(q).getBoundingClientRect(); const c = b('.cta'); const g = b('h1'); const l = b('.beta'); return { ok: [l, g, c].every((x) => x.top >= 0 && x.bottom <= innerHeight), bottom: Math.round(c.bottom), h1: getComputedStyle(document.querySelector('h1')).fontSize, side: document.documentElement.scrollWidth - innerWidth }; });
    check(`V7-${w}x${h}`, r.ok && r.side <= 0, `button ends at ${r.bottom} of ${h}, heading ${r.h1}`); await ctx.close();
  }
}
async function noBoxes(browser) {
  for (const theme of ['dark', 'light']) {
    const { ctx, page } = await open(browser, { theme, motion: 'reduce' });
    const r = await page.evaluate(() => { const bad = []; let n = 0; for (const e of document.querySelectorAll('main, main *')) { if (e.closest('svg') || e.matches('.say .cta') || !e.textContent.trim()) continue; n += 1; const c = getComputedStyle(e); if (c.backgroundColor !== 'rgba(0, 0, 0, 0)' || c.backgroundImage !== 'none' || c.boxShadow !== 'none' || c.borderRadius !== '0px' || (c.backdropFilter ?? 'none') !== 'none' || ['Left', 'Right', 'Bottom'].some((s) => parseFloat(c[`border${s}Width`]) > 0)) bad.push(e.className || e.tagName); } return { n, bad }; });
    check(`V8-${theme}`, r.n > 40 && !r.bad.length, `${r.n} elements, boxes: ${r.bad.join() || 'none'}`); await ctx.close();
  }
}
async function noScript(browser) {
  for (const theme of ['dark', 'light']) { const { ctx, page, log } = await open(browser, { theme, js: false }); const png = await page.screenshot(); fs.writeFileSync(path.join(OUT, `nojs-${theme}.png`), png);
    check(`V5-${theme}`, log.clips.length === 0 && !log.outside.length, 'no clip asked, page shown (picture saved)'); await ctx.close(); }
}
async function seam(browser, theme) {
  const { ctx, page } = await open(browser, { theme }); await plays(page, theme);
  await page.addStyleTag({ content: 'main{visibility:hidden}.bg video.on{transition:none!important}' });
  await page.evaluate(() => new Promise((r) => { const v = document.querySelector('.bg video'); v.pause(); v.addEventListener('seeked', () => requestAnimationFrame(() => requestAnimationFrame(r)), { once: true }); v.currentTime = 0; }));
  const a = (await page.screenshot()).toString('base64'); await page.addStyleTag({ content: '.bg video{display:none!important}' }); const b = (await page.screenshot()).toString('base64');
  const d = await page.evaluate(async ([a, b]) => { const px = async (x) => { const i = new Image(); i.src = `data:image/png;base64,${x}`; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, c.width, c.height).data; }; const [p, q] = [await px(a), await px(b)]; let s = 0; for (let i = 0; i < p.length; i += 4) s += Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2]); return s / (p.length / 4 * 3); }, [a, b]);
  check(`V6-${theme}`, d < 3, `mean difference still / first frame ${d.toFixed(2)} of 255`); await ctx.close();
}
async function shots(browser) {
  for (const width of [390, 1440]) for (const theme of ['dark', 'light']) { const { ctx, page } = await open(browser, { width, theme, scale: width === 390 ? 2 : 1 }); await plays(page, theme);
    for (const [i, y] of [0, 900].entries()) { await page.evaluate((v) => scrollTo(0, v), y); await page.waitForTimeout(200); await page.screenshot({ path: path.join(OUT, `${theme}-${width}-${i}.png`) }); } await ctx.close(); }
}
(async () => {
  const { server, base } = await startServer(8740 + Number(RUN)); BASE = base; const browser = await chromium.launch();
  const jobs = [];
  for (const theme of ['dark', 'light']) { for (const w of [320, 390, 768, 1440]) jobs.push(() => basics(browser, w, theme)); for (const w of [320, 390, 768, 1440]) jobs.push(() => readable(browser, w, theme)); jobs.push(() => seam(browser, theme)); }
  jobs.push(() => button(browser), () => calm(browser), () => noScript(browser), () => firstScreen(browser), () => noBoxes(browser)); if (process.env.SHOTS === '1') jobs.push(() => shots(browser));
  try { await Promise.all([1, 2, 3].map(async () => { for (let j = jobs.shift(); j; j = jobs.shift()) await j(); })); } finally { await browser.close(); server.kill(); }
  fs.writeFileSync(path.join(OUT, `results-${RUN}.json`), JSON.stringify(results.sort((a, b) => a.id.localeCompare(b.id)), null, 1));
  process.exit(results.every((r) => r.ok) ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
