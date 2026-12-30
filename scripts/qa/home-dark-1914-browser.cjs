// 1.9.14: the dark home, option 1 "gentle" (glass cards over the moving sea). Sample data only (rule 16).
// HD1 dark, 320 / 390 / 1440, before / during / after the trip, whole page scrolled: every text on the glass, the tools
//     title and the photo reads at 4.5:1 (3:1 large), on the real pixels, with the sea moving
// HD2 the cards are see-through glass; the emergency border is red as before; the pass and Travel Talk did not change
// HD3 dark: no box moved or changed size against BEFORE_DIR; no sideways scroll
// HD4 light: the computed look of every home element equals BEFORE_DIR, and no shade layer
// HD5 every visible button of the home does the same as in BEFORE_DIR (address, open dialog, pressed state)
// HD6 a phone that asks for less transparency gets solid cards; the other dark screens keep the layer they had
// HD7 no console errors
// Usage: BEFORE_DIR=<1.9.13 checkout> QA_OUT=<dir> RUN=<n> node scripts/qa/home-dark-1914-browser.cjs
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { chromium } = require('playwright');
const { richState } = require('./lib/rich-trip.cjs');
const { startServer } = require('./lib/cloud-owner.cjs');
const { measure } = require('./lib/con-img.cjs');

const OUT = process.env.QA_OUT || '/tmp/home-dark-1914';
const RUN = process.env.RUN || '1';
const BEFORE = process.env.BEFORE_DIR;
const PORT = 8700 + Number(RUN) * 2;
fs.mkdirSync(OUT, { recursive: true });
const results = [];
const check = (id, ok, detail) => { results.push({ id, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${id}: ${detail}`); };
const errors = [];

async function open(browser, base, seed, { width = 390, height = 844, theme = 'dark', now, motion = 'reduce', scale = 1 }) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, reducedMotion: motion, locale: 'he-IL', serviceWorkers: 'block', bypassCSP: true });
  const st = JSON.parse(seed); st.settings.theme = theme;
  await ctx.addInitScript((x) => { if (!localStorage.getItem('tisa:v1')) localStorage.setItem('tisa:v1', x); }, JSON.stringify(st));
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.clock.setFixedTime(now);
  await page.goto(`${base}#/home`);
  await home(page, theme);
  return { ctx, page };
}
async function home(page, theme) {
  await page.waitForFunction((t) => document.querySelector('[data-slot="version-app"]')?.textContent.trim() && document.documentElement.dataset.theme === t
    && !document.querySelector('#panel-home').hidden && !document.querySelector('#panel-home').hasAttribute('data-boot'), theme);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== 'running' || a.effect.getTiming().iterations === Infinity || !(a.timeline instanceof DocumentTimeline)));
}
const boxes = (page) => page.evaluate(() => [...document.querySelectorAll('#panel-home, #panel-home *')].map((e) => { const r = e.getBoundingClientRect(); return `${e.tagName}.${e.getAttribute('class') || ''} ${[r.x, r.y, r.width, r.height].map((v) => v.toFixed(1)).join(' ')}`; }));
const look = (page, sel) => page.evaluate((s) => [...document.querySelectorAll(s)].map((e) => { const c = getComputedStyle(e); return `${e.tagName}.${e.getAttribute('class') || ''} ${['color', 'backgroundColor', 'backgroundImage', 'borderTopColor', 'boxShadow', 'textShadow', 'backdropFilter', 'opacity', 'filter'].map((k) => c[k]).join('|')}`; }), sel);
// addresses hold the port of the server: leave it out of the comparison
const same = (a, b) => { const n = (x) => x.replace(/127\.0\.0\.1:\d+/g, 'HOST'); const d = a.map((x, i) => [n(x), n(b[i] ?? '')]).filter(([x, y]) => x !== y); return { ok: a.length > 0 && a.length === b.length && !d.length, detail: `${a.length} elements, ${d.length} differ${d[0] ? `: ${d[0].join(' <> ').slice(0, 300)}` : ''}` }; };
const after = (page) => page.evaluate(() => getComputedStyle(document.documentElement, '::after').content);

(async () => {
  if (!BEFORE) throw new Error('BEFORE_DIR is needed (a checkout of 1.9.13)');
  const { server, base } = await startServer(PORT);
  const old = spawn(process.execPath, [path.join(BEFORE, 'scripts/serve.js')], { cwd: BEFORE, env: { ...process.env, PORT: String(PORT + 1) }, stdio: 'ignore' });
  const oldBase = `http://127.0.0.1:${PORT + 1}/`;
  for (let i = 0; i < 50; i += 1) { try { await fetch(oldBase); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  const browser = await chromium.launch();
  const st = await richState(); const seed = JSON.stringify(st); const trip = st.trips[st.activeTripId];
  const at = (d) => new Date(`${d}T10:00:00+07:00`);
  const phases = { before: at('2029-01-01'), during: at(trip.startDate), after: at('2040-01-01') };
  const contrast = async (phase, width) => {
    const { ctx, page } = await open(browser, base, seed, { width, height: width > 1000 ? 900 : 844, now: phases[phase], motion: 'no-preference' });
    const rows = []; const max = await page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
    for (let y = 0; ; y += 420) { await page.evaluate((v) => scrollTo({ top: v, behavior: 'instant' }), Math.min(y, max)); rows.push(...await measure(page, 'home')); if (y >= max) break; }
    const seen = rows.filter((r) => !r.known && !r.clip); const bad = seen.filter((r) => r.worst < r.need); const low = [...seen].sort((a, b) => a.worst - b.worst)[0];
    check(`HD1-${phase}-${width}`, seen.length > 10 && !bad.length, `${seen.length} texts, lowest ${low?.worst} "${low?.text}"${bad.length ? `, under: ${[...new Set(bad.map((r) => `${r.text} ${r.worst}`))].join('; ')}` : ''}`);
    await ctx.close();
  };
  const compare = async (phase, width) => {
    const o = { width, height: width > 1000 ? 900 : 844, now: phases[phase] };
    for (const theme of ['dark', 'light']) {
      const [a, b] = await Promise.all([open(browser, base, seed, { ...o, theme }), open(browser, oldBase, seed, { ...o, theme })]);
      const g = same(await boxes(a.page), await boxes(b.page));
      const side = await a.page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      check(`HD3-${theme}-${phase}-${width}`, g.ok && side <= 0, `boxes: ${g.detail}; sideways ${side}px`);
      if (theme === 'light') { const l = same(await look(a.page, '#panel-home *'), await look(b.page, '#panel-home *')); check(`HD4-${phase}-${width}`, l.ok && (await after(a.page)) === (await after(b.page)), `look: ${l.detail}`); }
      else {
        const l = same(await look(a.page, '#panel-home .pass, #panel-home .pass *, #panel-home .talk-open, #panel-home .talk-open *'), await look(b.page, '#panel-home .pass, #panel-home .pass *, #panel-home .talk-open, #panel-home .talk-open *'));
        const v = await a.page.evaluate(() => { const t = (e) => getComputedStyle(e); return { glass: [...document.querySelectorAll('#panel-home :is(.home-sos, .card, .tile:not(.talk-open))')].filter((e) => e.offsetWidth).map((e) => [t(e).backgroundColor, t(e).backdropFilter]), sos: t(document.querySelector('#panel-home .home-sos')).borderTopColor, danger: t(document.querySelector('#panel-home .home-sos')).color }; });
        check(`HD2-${phase}-${width}`, l.ok && v.glass.length >= 6 && v.glass.every(([c, f]) => /, 0\.76\)$/.test(c) && /blur\(14px\)/.test(f)) && v.sos === v.danger, `${v.glass.length} glass boxes; border ${v.sos}; pass and talk: ${l.detail}`);
      }
      await Promise.all([a.ctx.close(), b.ctx.close()]);
    }
  };
  const press = async () => {
    const opts = { now: phases.during };
    const names = async (b) => { const { ctx, page } = await open(browser, b, seed, opts); const n = await page.evaluate(() => [...document.querySelectorAll('#panel-home :is(button, a[href], summary, input, select)')].map((e, i) => [i, e.checkVisibility({ visibilityProperty: true }) && !e.disabled && !e.closest('[inert]'), (e.getAttribute('aria-label') || e.textContent).trim().replace(/\s+/g, ' ').slice(0, 40)]).filter((x) => x[1])); await ctx.close(); return n; };
    const list = await names(base);
    const act = async (b, i) => {
      const { ctx, page } = await open(browser, b, seed, opts);
      let out;
      const el = page.locator('#panel-home :is(button, a[href], summary, input, select)').nth(i);
      const outside = await el.evaluate((e) => e.tagName === 'A' && new URL(e.href, location.href).origin !== location.origin);
      if (outside) out = `link ${await el.getAttribute('href')}`;
      else {
        try { await el.click({ timeout: 5000 }); } catch (e) { out = `click failed: ${e.message.split('\n')[0]}`; }
        await page.evaluate(() => new Promise((r) => setTimeout(r, 350)));
        out ??= await page.evaluate((n) => { const e = document.querySelectorAll('#panel-home :is(button, a[href], summary, input, select)')[n]; return JSON.stringify({ hash: location.hash, panel: [...document.querySelectorAll('main > section[id^="panel-"]')].filter((p) => !p.hidden).map((p) => p.id), dialog: [...document.querySelectorAll('dialog[open], [role="dialog"]:not([hidden])')].map((d) => d.id || d.className), pressed: e?.getAttribute('aria-pressed'), expanded: e?.getAttribute('aria-expanded'), checked: e?.checked }); }, i);
      }
      await ctx.close(); return out;
    };
    const rows = []; const queue = [...list];
    await Promise.all([1, 2, 3].map(async () => { for (let q = queue.shift(); q; q = queue.shift()) { const [x, y] = [await act(base, q[0]), await act(oldBase, q[0])]; rows.push({ name: q[2], now: x, ok: x === y && !x.startsWith('click failed') }); } }));
    const bad = rows.filter((r) => !r.ok);
    check('HD5', rows.length > 6 && !bad.length, `${rows.length} buttons pressed in 1.9.14 and 1.9.13${bad.length ? `, differ: ${JSON.stringify(bad).slice(0, 500)}` : ', same result'}`);
    fs.writeFileSync(path.join(OUT, `buttons-${RUN}.json`), JSON.stringify(rows, null, 1));
  };
  const other = async () => {
    const { ctx, page } = await open(browser, base, seed, { now: phases.during });
    const cdp = await ctx.newCDPSession(page); await cdp.send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }] });
    const solid = await page.evaluate(() => [...document.querySelectorAll('#panel-home :is(.home-sos, .card, .tile:not(.talk-open))')].filter((e) => e.offsetWidth).map((e) => `${getComputedStyle(e).backgroundColor} ${getComputedStyle(e).backdropFilter}`));
    check('HD6-less-transparency', solid.length >= 6 && solid.every((x) => x === 'rgb(17, 18, 20) none'), [...new Set(solid)].join(' | '));
    await ctx.close();
    const layer = async (b) => {
      const o = await open(browser, b, seed, { now: phases.during }); const rows = [];
      for (const r of ['itinerary', 'money', 'checklist', 'tools', 'settings']) {
        await o.page.evaluate((x) => { location.hash = `#/${x}`; }, r); await o.page.waitForFunction((x) => !document.querySelector(`#panel-${x}`).hidden, r);
        rows.push(`${r} ${await o.page.evaluate(() => { const c = getComputedStyle(document.documentElement, '::after'); return `${c.content} ${c.backgroundImage} ${c.opacity}`; })}`);
      }
      await o.ctx.close(); return rows;
    };
    const l = same(await layer(base), await layer(oldBase));
    check('HD6-other-screens', l.ok, `the layer over the photo, 5 other dark screens: ${l.detail}`);
  };
  const shots = async () => {
    for (const [tag, b] of [['before', oldBase], ['after', base]]) for (const width of [390, 1440]) {
      const { ctx, page } = await open(browser, b, seed, { width, height: width > 1000 ? 900 : 844, now: phases.during, scale: width > 1000 ? 1 : 2 });
      for (const [i, y] of [0, 520, 1100].entries()) { await page.evaluate((v) => scrollTo({ top: v, behavior: 'instant' }), y); await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await page.screenshot({ path: path.join(OUT, `${tag}-${width}-${i}.png`) }); }
      await ctx.close();
    }
  };
  const jobs = [];
  for (const p of Object.keys(phases)) for (const w of [320, 390, 1440]) { jobs.push(() => contrast(p, w)); if (p !== 'after' || w === 390) jobs.push(() => compare(p, w)); }
  jobs.push(press, other); if (process.env.SHOTS !== '0') jobs.push(shots);
  try {
    await Promise.all([1, 2, 3].map(async () => { for (let j = jobs.shift(); j; j = jobs.shift()) await j(); }));
    check('HD7', errors.length === 0, errors.length ? errors.slice(0, 3).join(' | ') : 'no console errors');
  } finally { await browser.close(); server.kill(); old.kill(); }
  fs.writeFileSync(path.join(OUT, `results-${RUN}.json`), JSON.stringify(results.sort((a, b) => a.id.localeCompare(b.id)), null, 1));
  process.exit(results.every((r) => r.ok) ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
