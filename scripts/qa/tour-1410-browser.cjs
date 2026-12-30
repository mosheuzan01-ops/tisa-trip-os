// 1.4.10 browser checks (owner, 2026-12-09, final plan sections 3-4). Fresh install, sample data only. Waits for UI state (rule 6).
// 1.9.15: the card tour (TOUR5, WIDTH) was replaced by the tour on the real screens: guided-tour-1915-browser.cjs
// ARC      with motion on, a step change runs one 560 ms "ob-arc" on the progress plane; its midpoint lifts the plane 4px
// HOVER    at rest the plane runs "ob-hover": 6 s, endless; its midpoint lifts it 2px; the move between gems still ends on the gem
// OPENING  the welcome plane still runs its own animations (ob-enter, ob-float), nothing new
// REDUCED  reduced motion: no animation on the progress plane at all
// RUN      no page errors, no request outside the local server
// QA_OUT (default docs/evidence/1.4.10/browser), PORT (8410), RUN. Run 3 times.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { ROOT, startServer } = require('./lib/cloud-owner.cjs');

const OUT = path.resolve(ROOT, process.env.QA_OUT ?? 'docs/evidence/1.4.10/browser');
fs.mkdirSync(OUT, { recursive: true });
const PORT = Number(process.env.PORT ?? 8410);
const RUN = process.env.RUN ?? '1';
const results = {}; const errors = []; const outside = [];
const pass = (id, ok, detail = {}) => { results[id] = { result: ok ? 'PASS' : 'FAIL', ...detail }; };

async function open(browser, base, { w = 390, h = 844, scheme = 'light', reduce = false } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, serviceWorkers: 'block', reducedMotion: reduce ? 'reduce' : 'no-preference', deviceScaleFactor: w === 390 ? 2 : 1 });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('request', (r) => { const u = r.url(); if (!u.startsWith(base) && !u.startsWith('data:') && !u.startsWith('blob:')) outside.push(u); });
  await page.goto(`${base}index.html`);
  await page.waitForSelector('#onboarding [data-ob="start"]');
  return { ctx, page };
}
const ob = (page, action) => page.click(`#onboarding [data-ob="${action}"]`);
const waitTitle = (page, text) => page.waitForFunction((x) => document.querySelector('#ob-title')?.textContent.trim() === x, text);
// The plane's lift at the middle of a named animation: pause it there and read the computed transform (CSS px, up is negative).
const liftAt = (page, name, at) => page.evaluate(([n, t]) => {
  const svg = document.querySelector('.ob-fly svg');
  const a = svg.getAnimations().find((x) => x.animationName === n);
  if (!a) return null;
  const timing = a.effect.getComputedTiming();
  a.pause(); a.currentTime = t;
  const m = new DOMMatrix(getComputedStyle(svg).transform);
  const out = { y: Math.round(m.m42 * 10) / 10, duration: timing.duration, iterations: timing.iterations };
  a.play();
  return out;
}, [name, at]);

(async () => {
  const { server, base } = await startServer(PORT);
  const browser = await chromium.launch();
  try {
    // ARC + HOVER + OPENING
    {
      const { ctx, page } = await open(browser, base);
      const opening = await page.evaluate(() => [...new Set(document.querySelector('#onboarding').getAnimations({ subtree: true }).map((a) => a.animationName))].sort());
      pass('OPENING', ['ob-enter', 'ob-float'].every((n) => opening.includes(n)) && !opening.some((n) => /ob-arc|ob-hover/.test(n)), { opening });
      await ob(page, 'start'); await waitTitle(page, 'לאן טסים?');
      await page.waitForFunction(() => document.querySelector('.ob-fly svg')?.getAnimations().some((a) => a.animationName === 'ob-hover'));
      const hover = await liftAt(page, 'ob-hover', 3000);
      await ob(page, 'next');
      await page.waitForFunction(() => document.querySelector('.ob-fly svg')?.getAnimations().some((a) => a.animationName === 'ob-arc'));
      const arc = await liftAt(page, 'ob-arc', 280);
      await page.waitForFunction(() => {
        const fly = document.querySelector('.ob-fly'); const g = document.querySelector('.ob-gem.is-now');
        const f = fly.getBoundingClientRect(); const r = g.getBoundingClientRect();
        return g.dataset.i === '1' && !fly.classList.contains('flying') && Math.abs((f.left + f.width / 2) - (r.left + r.width / 2)) <= 3;
      });
      const after = await page.evaluate(() => document.querySelector('.ob-fly svg').getAnimations().map((a) => a.animationName));
      pass('ARC', arc && arc.duration === 560 && arc.iterations === 1 && arc.y === -4, { arc });
      pass('HOVER', hover && hover.duration === 6000 && hover.iterations === Infinity && hover.y === -2 && JSON.stringify(after) === '["ob-hover"]', { hover: { ...hover, iterations: String(hover?.iterations) }, after });
      await ctx.close();
    }
    // REDUCED
    {
      const { ctx, page } = await open(browser, base, { reduce: true });
      await ob(page, 'start'); await waitTitle(page, 'לאן טסים?');
      await ob(page, 'next'); await waitTitle(page, 'מתי טסים?');
      const anims = await page.evaluate(() => document.querySelector('.ob-fly').getAnimations({ subtree: true }).map((a) => a.animationName ?? a.transitionProperty));
      pass('REDUCED', anims.length === 0, { anims });
      await ctx.close();
    }
  } catch (e) {
    pass('RUN-ERROR', false, { error: String(e.stack ?? e) });
  } finally {
    pass('RUN', errors.length === 0 && outside.length === 0, { errors, outside });
    fs.writeFileSync(`${OUT}/results-run${RUN}.json`, JSON.stringify(results, null, 2));
    for (const [id, r] of Object.entries(results)) console.log(`${r.result} ${id}`);
    await browser.close(); server.kill();
    process.exitCode = Object.values(results).every((r) => r.result === 'PASS') ? 0 : 1;
  }
})();
