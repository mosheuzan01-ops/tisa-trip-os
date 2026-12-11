// 1.6.5: the welcome screen paints with the page (index.html), not after the whole app loaded. Sample data only (rule 16).
// FP1 a new install with the app's JS blocked still shows the welcome: title, lead, question and the three buttons, on its photo
// FP2 an existing user with the app's JS blocked does NOT see it: home shows as before
// FP3 after the app starts: the static marker is gone, the mascot is the same node (its entrance is not restarted), and the
//     welcome markup is exactly what onboarding-view.js builds (rebuilt by going to step 1 and back)
// FP4 the buttons work after start: theme, "המשך להכנת הטיול" (step 1), "דילוג, ישר לאפליקציה" (home)
// FP5 slow phone (150 ms, 1.6 Mbps, CPU x4): the largest paint is the lead text and comes before the app reads its config
// FP6 reduced motion, 390 and 1440, light and dark: the first paint (JS blocked) and the started app look the same, pixel by pixel
// FP7 no console errors; screenshots (QA_OUT)
// Usage: QA_OUT=<dir> RUN=<n> node scripts/qa/first-paint-165-browser.cjs
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { sampleState } = require('./lib/sample-trip.cjs');
const { startServer } = require('./lib/cloud-owner.cjs');

const OUT = process.env.QA_OUT || '/tmp/first-paint-165';
const RUN = process.env.RUN || '1';
const SHOTS = process.env.SHOTS !== '0';
const PORT = 8360 + Number(RUN);
fs.mkdirSync(OUT, { recursive: true });

let BASE;
const results = [];
const check = (id, ok, detail) => { results.push({ id, ok: !!ok, detail }); console.log(`${ok ? 'PASS' : 'FAIL'} ${id}: ${detail}`); };
const WELCOME = {
  title: 'הטיול שלכם, במקום אחד',
  q: 'רוצים שנכין יחד את הטיול?',
  buttons: ['מצב כהה', 'המשך להכנת הטיול', 'קודם להכיר את האפליקציה', 'דילוג, ישר לאפליקציה'],
};
const blockApp = (ctx) => ctx.route(/\/src\/js\/app\.js$/, (r) => r.abort());
const watch = (page, errors) => {
  page.on('console', (m) => { if (m.type() === 'error' && !/app\.js|ERR_FAILED/.test(m.text())) errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
};
const welcomeState = (page) => page.evaluate(() => {
  const vis = (n) => !!n && n.getClientRects().length > 0 && getComputedStyle(n).visibility !== 'hidden';
  const ob = document.querySelector('#onboarding');
  return {
    ob: vis(ob), home: vis(document.querySelector('#panel-home')), main: vis(document.querySelector('#main')),
    title: document.querySelector('.ob-title')?.textContent, lead: vis(document.querySelector('.ob-lead')),
    q: document.querySelector('.ob-q')?.textContent,
    buttons: [...document.querySelectorAll('[data-slot="ob-wrap"] button')].filter(vis).map((b) => b.getAttribute('aria-label') || b.textContent.trim()),
    bg: document.documentElement.dataset.obBg ?? null, photo: getComputedStyle(document.body, '::before').backgroundImage,
    marker: document.querySelector('[data-slot="ob-wrap"]')?.hasAttribute('data-ob-static') ?? null,
  };
});
const norm = (s) => s.replace(/ tabindex="-1"/g, '').replace(/\s+</g, '<').trim();
const started = (page) => page.waitForFunction(() => document.querySelector('[data-slot="version-app"]')?.textContent.trim() && !document.querySelector('[data-ob-static]'));

async function samePixels(browser, a, b) {
  const page = await browser.newPage();
  const res = await page.evaluate(async ([x, y]) => {
    const load = (src) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = src; });
    const [i1, i2] = await Promise.all([load(x), load(y)]);
    const c = (img) => { const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height; const g = cv.getContext('2d'); g.drawImage(img, 0, 0); return g.getImageData(0, 0, img.width, img.height).data; };
    const d1 = c(i1); const d2 = c(i2); let diff = 0; let max = 0;
    for (let k = 0; k < d1.length; k += 4) { const m = Math.max(Math.abs(d1[k] - d2[k]), Math.abs(d1[k + 1] - d2[k + 1]), Math.abs(d1[k + 2] - d2[k + 2])); if (m > 8) diff += 1; max = Math.max(max, m); }
    return { diff, max, size: [i1.width, i1.height, i2.width, i2.height].join('x') };
  }, [`data:image/png;base64,${a.toString('base64')}`, `data:image/png;base64,${b.toString('base64')}`]);
  await page.close();
  return res;
}

(async () => {
  const srv = await startServer(PORT);
  BASE = srv.base;
  const browser = await chromium.launch();
  const errors = [];
  try {
    // FP1: new install, no app JS
    {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
      await blockApp(ctx);
      const page = await ctx.newPage();
      await page.goto(BASE, { waitUntil: 'load' });
      await page.waitForFunction(() => document.fonts.status === 'loaded');
      const s = await welcomeState(page);
      check('FP1', s.ob && s.lead && !s.main && s.title === WELCOME.title && s.q === WELCOME.q && JSON.stringify(s.buttons) === JSON.stringify(WELCOME.buttons)
        && s.bg === 'home' && /home-light-beach\.webp/.test(s.photo) && s.marker === true, JSON.stringify(s));
      if (SHOTS) await page.screenshot({ path: path.join(OUT, `fp1-static-390-run${RUN}.png`) });
      await ctx.close();
    }
    // FP2: existing user, no app JS
    {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
      await blockApp(ctx);
      await ctx.addInitScript((x) => localStorage.setItem('tisa:v1', x), JSON.stringify(await sampleState()));
      const page = await ctx.newPage();
      await page.goto(BASE, { waitUntil: 'load' });
      const s = await welcomeState(page);
      check('FP2', !s.ob && s.main && s.home && s.bg === null, JSON.stringify({ ob: s.ob, main: s.main, home: s.home, bg: s.bg }));
      await ctx.close();
    }
    // FP3 + FP4: the app starts on top of the static welcome
    {
      const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
      await ctx.addInitScript(() => {
        document.addEventListener('readystatechange', () => {
          if (document.readyState !== 'interactive') return;
          window.qaStaticHtml = document.querySelector('[data-slot="ob-wrap"]')?.innerHTML ?? '';
          const m = document.querySelector('.ob-mascot');
          if (m) m.dataset.qaFirst = '1';
        });
      });
      const page = await ctx.newPage();
      watch(page, errors);
      await page.goto(BASE);
      await started(page);
      const booted = await page.evaluate(() => ({ html: document.querySelector('[data-slot="ob-wrap"]').innerHTML, same: document.querySelector('.ob-mascot')?.dataset.qaFirst === '1', staticHtml: window.qaStaticHtml, focus: document.activeElement?.id }));
      await page.click('[data-ob="start"]');
      await page.waitForSelector('.ob-h#ob-title');
      await page.click('[data-ob="back"]');
      await page.waitForSelector('.ob-lead');
      const rebuilt = await page.evaluate(() => ({ html: document.querySelector('[data-slot="ob-wrap"]').innerHTML, fresh: document.querySelector('.ob-mascot')?.dataset.qaFirst !== '1' }));
      const staticSame = norm(booted.staticHtml.replace(/ data-i18n(-label)?="[^"]*"/g, '')) === norm(rebuilt.html);
      if (!staticSame) { const A = norm(booted.staticHtml.replace(/ data-i18n(-label)?="[^"]*"/g, '')); const C = norm(rebuilt.html); let i = 0; while (i < A.length && A[i] === C[i]) i += 1; console.log('static:', A.slice(Math.max(0, i - 60), i + 60), '\nbuilt: ', C.slice(Math.max(0, i - 60), i + 60)); }
      check('FP3', booted.same && rebuilt.fresh && norm(booted.html.replace(/ data-qa-first="1"/, '')) === norm(rebuilt.html) && staticSame && booted.focus === 'ob-title',
        JSON.stringify({ mascotKept: booted.same, rebuiltFresh: rebuilt.fresh, bootEqualsBuild: norm(booted.html.replace(/ data-qa-first="1"/, '')) === norm(rebuilt.html), staticEqualsBuild: staticSame, focus: booted.focus }));
      const theme0 = await page.evaluate(() => document.documentElement.dataset.theme);
      await page.click('[data-ob="theme"]');
      const theme1 = await page.evaluate(() => document.documentElement.dataset.theme);
      await page.click('[data-ob="theme"]');
      await page.click('[data-ob="start"]');
      const step1 = await page.waitForSelector('.ob-h#ob-title', { timeout: 5000 }).then(() => true).catch(() => false);
      await ctx.close();
      const ctx2 = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: 'block' });
      const p2 = await ctx2.newPage();
      watch(p2, errors);
      await p2.goto(BASE);
      await started(p2);
      await p2.click('[data-ob="skip-all"]');
      const home = await p2.waitForSelector('#panel-home:not([hidden])', { timeout: 5000 }).then(() => p2.evaluate(() => !document.documentElement.hasAttribute('data-onboarding') && getComputedStyle(document.querySelector('#onboarding')).display === 'none')).catch(() => false);
      await ctx2.close();
      check('FP4', theme0 !== theme1 && step1 && home, JSON.stringify({ theme: [theme0, theme1], step1, home }));
    }
    // FP5: slow phone
    {
      const ctx = await browser.newContext({ viewport: { width: 412, height: 823 }, isMobile: true, hasTouch: true, serviceWorkers: 'block' });
      const page = await ctx.newPage();
      const cdp = await ctx.newCDPSession(page);
      await cdp.send('Network.enable');
      await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: (1638.4 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
      await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
      await page.addInitScript(() => {
        window.qaLcp = [];
        new PerformanceObserver((l) => { for (const e of l.getEntries()) window.qaLcp.push({ t: Math.round(e.startTime), el: e.element?.className ?? '' }); }).observe({ type: 'largest-contentful-paint', buffered: true });
      });
      await page.goto(BASE);
      await started(page);
      const r = await page.evaluate(() => {
        const cfg = performance.getEntriesByType('resource').find((e) => e.name.includes('app.config.json'));
        return { lcp: window.qaLcp.at(-1), config: Math.round(cfg?.responseEnd ?? 0) };
      });
      check('FP5', r.lcp?.el === 'ob-lead' && r.config > 0 && r.lcp.t < r.config, JSON.stringify(r));
      await ctx.close();
    }
    // FP6: first paint (JS blocked) and the started app look the same (reduced motion: no mascot motion)
    {
      const out = [];
      for (const [w, h] of [[390, 844], [1440, 900]]) for (const scheme of ['light', 'dark']) {
        const shot = async (block) => {
          const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, reducedMotion: 'reduce', serviceWorkers: 'block' });
          if (block) await blockApp(ctx);
          const page = await ctx.newPage();
          if (!block) watch(page, errors);
          await page.goto(BASE, { waitUntil: 'load' });
          if (!block) { await started(page); await page.evaluate(() => document.activeElement?.blur()); }
          await page.waitForFunction(() => document.fonts.status === 'loaded');
          await page.evaluate(() => Promise.race([new Promise((r) => setTimeout(r, 3000)), Promise.all([...document.images].filter((i) => i.loading !== 'lazy').map((i) => (i.complete ? null : new Promise((r) => { i.onload = r; i.onerror = r; }))))]));
          await page.waitForTimeout(600);
          const png = await page.screenshot();
          await ctx.close();
          return png;
        };
        const a = await shot(true);
        const b = await shot(false);
        if (SHOTS) { fs.writeFileSync(path.join(OUT, `fp6-${w}-${scheme}-static-run${RUN}.png`), a); fs.writeFileSync(path.join(OUT, `fp6-${w}-${scheme}-app-run${RUN}.png`), b); }
        out.push({ w, scheme, ...(await samePixels(browser, a, b)) });
      }
      check('FP6', out.every((x) => x.diff <= 200), JSON.stringify(out));
    }
    check('FP7', errors.length === 0, errors.length ? errors.join(' | ') : 'no console errors');
  } catch (e) {
    check('SCRIPT', false, e.stack);
  } finally {
    await browser.close();
    srv.server.kill();
    fs.writeFileSync(path.join(OUT, `first-paint-165-run${RUN}.json`), JSON.stringify(results, null, 2));
    const failed = results.filter((r) => !r.ok).length;
    console.log(`${results.length - failed}/${results.length} PASS`);
    process.exit(failed ? 1 : 0);
  }
})();
