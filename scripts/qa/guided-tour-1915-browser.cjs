// 1.9.15: the guided tour on the real screens (owner, 2026-12-30, option 3). Sample data only (rule 16).
// GT-STEPS   390, light and dark: 6 steps in order; on each the feature and its tab are lit (nothing dark over their middle), the rest
//            is dark, the arrow points at the feature, the count, dots and texts are right; Next to the end returns to Settings
// GT-SIZES   320, 375, 390, 390 text 130%, 844x390 and 1440: bubble and bar inside the screen, nothing covers the feature or the
//            tab, every button is at least 44px, the tour adds no sideways scroll
// GT-BACK    Back from every step; no Back on the first step
// GT-SKIP    Skip on every step closes it; GT-ESC Escape on every step closes it; both return to Settings, to the button
// GT-MISS    a feature that is not there (one, many, all, or gone in the middle) is passed over, the count follows, no error
// GT-EMPTY   a new trip without a route: the empty route card is explained instead
// GT-GUARD   a tap on the dark or on the lit feature does nothing; Tab stays inside; fast double taps; a second tour never opens
// GT-HISTORY the phone's Back button closes the tour; the tour adds nothing to the history
// GT-RESIZE  turning the phone in the middle keeps the light on the feature
// GT-FIRST   the end of the first setup offers it on home; Skip leaves it, tourSeen is saved, a second setup does not show it
// GT-WELCOME "קודם להכיר את האפליקציה" opens it; Settings then still offers it while the setup is a draft
// GT-DATA    the saved data is byte for byte the same after a full tour from Settings
// GT-TEXT    contrast of every text in the bubble and the bar: 4.5:1 or more, on the real pixels, light and dark
// GT-OFFLINE the tour runs offline from the service worker
// GT-RUN     no page errors, no console errors, no request outside the local server
// QA_OUT (default /tmp/guided-tour), RUN, PORT, SHOTS=1. Run 3 times.
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { richState } = require('./lib/rich-trip.cjs');
const { ROOT, startServer } = require('./lib/cloud-owner.cjs');

const OUT = process.env.QA_OUT || '/tmp/guided-tour';
const RUN = process.env.RUN || '1';
const PORT = Number(process.env.PORT || 8900 + Number(RUN));
fs.mkdirSync(OUT, { recursive: true });
const he = JSON.parse(fs.readFileSync(path.join(ROOT, 'locales/he.json'), 'utf8'));
const KEYS = ['intro', 'home', 'itinerary', 'budget', 'lists', 'tools'];
const ROUTES = { intro: 'home', home: 'home', itinerary: 'itinerary', budget: 'money', lists: 'checklist', tools: 'tools' };
const TABS = { intro: null, home: 'home', itinerary: 'itinerary', budget: 'budget', lists: 'lists', tools: 'tools' };
const results = {}; const errors = [];
const pass = (id, ok, detail = {}) => { results[id] = { result: ok ? 'PASS' : 'FAIL', ...detail }; console.log(`${ok ? 'PASS' : 'FAIL'} ${id}${ok ? '' : ` ${JSON.stringify(detail).slice(0, 900)}`}`); };

(async () => {
  const { server, base } = await startServer(PORT);
  const browser = await chromium.launch();
  const rich = await richState();
  const start = rich.trips[rich.activeTripId].startDate;

  async function open({ seed = rich, w = 390, h = 844, theme = 'light', route = 'settings', reduce = true, sw = false, zoom = null, touch = false } = {}) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: theme, reducedMotion: reduce ? 'reduce' : 'no-preference', locale: 'he-IL', serviceWorkers: sw ? 'allow' : 'block', hasTouch: touch });
    if (seed) { const s = structuredClone(seed); s.settings.theme = theme; await ctx.addInitScript((x) => { if (!localStorage.getItem('tisa:v1')) localStorage.setItem('tisa:v1', x); }, JSON.stringify(s)); }
    const page = await ctx.newPage();
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('request', (r) => { if (!/^(data|blob):/.test(r.url()) && !r.url().startsWith(base)) errors.push(`outside: ${r.url()}`); });
    if (!sw) await page.clock.setFixedTime(new Date(`${start}T10:00:00+07:00`));
    await page.goto(`${base}#/${route}`);
    await page.waitForFunction(() => document.querySelector('[data-slot="version-app"]')?.textContent.trim());
    await page.evaluate(() => document.fonts.ready);
    if (zoom) await page.evaluate((z) => { document.documentElement.style.fontSize = z; }, zoom);
    return { ctx, page };
  }
  const tour = async (page) => { await page.click('[data-action="ob-tour-again"]'); };
  const at = (page, key) => page.waitForSelector(`dialog.gt[open][data-ready="${key}"]`);
  const next = (page) => page.click('.gt-next');
  const gone = (page) => page.waitForFunction(() => !document.querySelector('dialog.gt'));
  const backInSettings = async (page) => {
    await gone(page);
    await page.waitForFunction(() => document.activeElement?.dataset.action === 'ob-tour-again', null, { timeout: 3000 }).catch(() => {});
    return page.evaluate(() => ({ hash: location.hash, open: !document.querySelector('#panel-settings').hidden, focus: document.activeElement?.dataset.action ?? null, seen: (() => { const r = document.querySelector('[data-action="ob-tour-again"]').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })() }));
  };
  const settingsOk = (x) => x.hash === '#/settings' && x.open && x.focus === 'ob-tour-again' && x.seen;
  const toStep = async (page, n) => { await tour(page); await at(page, KEYS[0]); for (let i = 0; i < n; i += 1) { await next(page); await at(page, KEYS[i + 1]); } };

  /** Everything about the step that is open, measured on the page. */
  const read = (page) => page.evaluate(() => {
    const R = (e) => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height }; };
    const q = (s) => document.querySelector(s);
    const dark = q('.gt-dark'); const frame = q('.gt-frame').getBBox();
    const lit = { l: frame.x, t: frame.y, r: frame.x + frame.width, b: frame.y + frame.height };
    const inFill = (x, y) => dark.isPointInFill(new DOMPoint(x, y));
    const tabSel = q('.tab[aria-selected="true"]'); const tb = R(tabSel);
    const bubble = R(q('.gt-bubble')); const bar = R(q('.gt-bar')); const arrow = R(q('.gt-arrow'));
    const cross = (a, b) => a.l < b.r - 0.5 && a.r > b.l + 0.5 && a.t < b.b - 0.5 && a.b > b.t + 0.5;
    const buttons = [...document.querySelectorAll('.gt-bar button')].filter((b) => !b.hidden).map((b) => ({ c: b.className, w: b.offsetWidth, h: b.offsetHeight, clip: b.scrollWidth > b.clientWidth + 1, ...R(b) }));
    const where = R(q('.gt-count'));
    const inside = (a) => a.l >= -0.5 && a.t >= -0.5 && a.r <= innerWidth + 0.5 && a.b <= innerHeight + 0.5;
    return {
      hash: location.hash, title: q('.gt-title').textContent, text: q('.gt-text').textContent, count: q('.gt-count').textContent,
      dots: [...document.querySelectorAll('.gt-dots i')].map((x) => (x.className === 'on' ? 1 : 0)).join(''), nextText: q('.gt-next').textContent,
      litMiddle: !inFill((lit.l + lit.r) / 2, (lit.t + lit.b) / 2), litW: lit.r - lit.l, litH: lit.b - lit.t,
      tab: tabSel.dataset.tab, tabLit: !inFill((tb.l + tb.r) / 2, (tb.t + tb.b) / 2),
      otherTabsDark: [...document.querySelectorAll('.tab[aria-selected="false"]')].every((x) => { const r = R(x); return inFill((r.l + r.r) / 2, (r.t + r.b) / 2); }), cornerDark: inFill(2, 2),
      arrowGap: q('.gt-bubble').dataset.side === 'below' ? arrow.t - lit.b : lit.t - arrow.b, arrowOver: (arrow.l + arrow.r) / 2 >= lit.l && (arrow.l + arrow.r) / 2 <= lit.r,
      inside: inside(bubble) && inside(bar) && inside(lit), covers: cross(bubble, lit) || cross(bubble, bar) || cross(bar, lit) || cross(bar, tb) || cross(bubble, tb),
      buttons, barClash: buttons.some((b) => cross(b, where)) || buttons.some((a, i) => buttons.some((b, j) => j > i && cross(a, b))), sideways: (() => { const e = document.documentElement; const d = q('dialog.gt'); const w = e.scrollWidth; d.style.display = 'none'; const without = e.scrollWidth; d.style.display = ''; return w - without; })(), // what the tour adds
      focus: document.activeElement?.className, moving: q('dialog.gt').getAnimations({ subtree: true }).length, // no fade: under load it left the tour half seen
    };
  });
  const FEATURE = { intro: '.topbar .brand', home: '#panel-home .pass', itinerary: '[data-slot="route-line-box"]', budget: '[data-slot="money-ring"]', lists: '#panel-checklist .lists-progress', tools: '#panel-tools .tools-tab-list' };
  const litIsFeature = (page, key) => page.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); const f = document.querySelector('.gt-frame').getBBox(); return Math.abs(f.y - (r.top - 5)) <= 1.5 && Math.abs(f.y + f.height - (r.bottom + 5)) <= 1.5 && f.x <= r.left + 1 && f.x + f.width >= r.right - 1; }, FEATURE[key]);

  const jobs = {
    async steps() {
      for (const theme of ['light', 'dark']) {
        const { ctx, page } = await open({ theme, reduce: false });
        const before = await page.evaluate(() => localStorage.getItem('tisa:v1'));
        const hist = await page.evaluate(() => history.length);
        await tour(page); const bad = [];
        for (let i = 0; i < 6; i += 1) {
          const k = KEYS[i]; await at(page, k); const s = await read(page);
          const ok = s.hash === `#/${ROUTES[k]}` && s.title === he[`tour.${k}.title`] && s.text === he[`tour.${k}.text`] && s.count === `צעד ${i + 1} מתוך 6`
            && s.dots === '000000'.split('').map((_, n) => (n === i ? 1 : 0)).join('') && s.litMiddle && s.cornerDark && s.otherTabsDark && (TABS[k] ? s.tabLit && s.tab === TABS[k] : !s.tabLit)
            && s.arrowOver && s.arrowGap >= -4 && s.arrowGap <= 12 && s.nextText === (i === 5 ? 'סיום' : 'הבא') && s.focus === 'gt-next' && s.moving === 0 && await litIsFeature(page, k) && s.inside && !s.covers;
          if (!ok) bad.push({ k, s });
          if (process.env.SHOTS) await page.screenshot({ path: `${OUT}/${theme}-${i + 1}-${k}.png` });
          await next(page);
        }
        const end = await backInSettings(page);
        pass(`GT-STEPS-${theme}`, !bad.length && settingsOk(end), { bad, end });
        await page.waitForTimeout(700); // longer than the autosave pause: anything the tour changed would be saved by now
        pass(`GT-DATA-${theme}`, before === await page.evaluate(() => localStorage.getItem('tisa:v1')));
        pass(`GT-HISTORY-length-${theme}`, hist === await page.evaluate(() => history.length));
        await ctx.close();
      }
    },
    async sizes() {
      await Promise.all([[320, 568], [375, 667], [390, 844, '130%'], [430, 932], [844, 390], [768, 1024], [1440, 900]].map(async ([w, h, zoom]) => {
        const { ctx, page } = await open({ w, h, zoom, theme: w % 20 ? 'light' : 'dark' });
        await tour(page); const bad = [];
        for (const k of KEYS) {
          await at(page, k); const s = await read(page);
          if (!(s.inside && !s.covers && !s.barClash && s.litMiddle && s.litH >= 40 && s.sideways <= 0 && s.buttons.every((b) => b.w >= 44 && b.h >= 44 && !b.clip) && s.buttons.some((b) => b.c === 'gt-skip'))) bad.push({ k, s });
          if (process.env.SHOTS) await page.screenshot({ path: `${OUT}/size-${w}${zoom ? '-big' : ''}-${k}.png` });
          await next(page);
        }
        await gone(page);
        pass(`GT-SIZES-${w}x${h}${zoom ? '-text130' : ''}`, !bad.length, { bad });
        await ctx.close();
      }));
    },
    async back() {
      const { ctx, page } = await open(); await toStep(page, 5); const seen = [];
      for (let i = 4; i >= 0; i -= 1) { await page.click('.gt-back'); await at(page, KEYS[i]); seen.push((await read(page)).title === he[`tour.${KEYS[i]}.title`]); }
      const none = await page.evaluate(() => document.querySelector('.gt-back').offsetWidth === 0 && document.activeElement.className === 'gt-next');
      pass('GT-BACK', seen.length === 5 && seen.every(Boolean) && none, { seen, none });
      await ctx.close();
    },
    async leave() {
      for (const [id, act] of [['GT-SKIP', (p) => p.click('.gt-skip')], ['GT-ESC', (p) => p.keyboard.press('Escape')]]) {
        const { ctx, page } = await open(); const bad = [];
        for (let n = 0; n < 6; n += 1) { await toStep(page, n); await act(page); const e = await backInSettings(page); if (!settingsOk(e)) bad.push({ n, e }); }
        pass(id, !bad.length, { bad }); await ctx.close();
      }
    },
    async missing() {
      const run = async (sels, want) => {
        const { ctx, page } = await open();
        await page.evaluate((s) => s.forEach((x) => document.querySelector(x).remove()), sels);
        await tour(page); const seen = [];
        for (const k of want) { await at(page, k); const s = await read(page); seen.push(s.count); await next(page); }
        const e = await backInSettings(page); await ctx.close();
        return { ok: settingsOk(e) && seen.every((c, i) => c === `צעד ${i + 1} מתוך ${want.length}`), seen, e };
      };
      const one = await run(['[data-slot="money-ring"]'].map(String), KEYS.filter((k) => k !== 'budget'));
      const first = await run(['.topbar .brand', '#panel-home .pass'], ['itinerary', 'budget', 'lists', 'tools']);
      const last = await run(['#panel-tools .tools-tab-list'], KEYS.slice(0, 5));
      pass('GT-MISS', one.ok && first.ok && last.ok, { one, first, last });
      const { ctx, page } = await open();
      await page.evaluate((s) => { for (const x of s) document.querySelector(x).hidden = true; }, Object.values(FEATURE).concat('[data-slot="itin-empty"]'));
      await tour(page);
      pass('GT-MISS-all', !(await page.$('dialog.gt')) && await page.evaluate(() => location.hash === '#/settings'));
      await ctx.close();
      const b = await open(); await toStep(b.page, 1); // hidden by CSS only: found out when its screen opens
      await b.page.evaluate(() => { document.querySelector('[data-slot="route-line-box"]').style.display = 'none'; });
      await next(b.page); await at(b.page, 'budget'); const s = await read(b.page);
      await b.page.click('.gt-back'); await at(b.page, 'home');
      pass('GT-MISS-midway', s.count === 'צעד 3 מתוך 5' && s.dots === '00100', { count: s.count, dots: s.dots });
      await b.ctx.close();
    },
    async guard() {
      const { ctx, page } = await open(); await toStep(page, 1);
      const pressed = () => page.evaluate(() => document.querySelector('.pass').getAttribute('aria-pressed'));
      const was = await pressed(); const y = await page.evaluate(() => scrollY);
      const f = await page.evaluate(() => { const r = document.querySelector('.gt-frame').getBBox(); return [r.x + r.width / 2, r.y + r.height / 2]; });
      await page.mouse.click(...f); await page.mouse.click(8, 8); await page.mouse.click(60, 800); await page.mouse.move(8, 300); await page.mouse.wheel(0, 500);
      await page.waitForTimeout(150);
      const still = await page.evaluate(() => ({ hash: location.hash, ready: document.querySelector('dialog.gt')?.dataset.ready, y: scrollY }));
      const tabbed = []; for (let i = 0; i < 7; i += 1) { await page.keyboard.press('Tab'); tabbed.push(await page.evaluate(() => document.activeElement === document.body || !!document.activeElement.closest('dialog.gt'))); }
      await page.evaluate(() => document.querySelector('[data-action="ob-tour-again"]').click());
      const count = await page.evaluate(() => document.querySelectorAll('dialog.gt').length);
      pass('GT-GUARD', was === await pressed() && still.hash === '#/home' && still.ready === 'home' && still.y === y && tabbed.every(Boolean) && count === 1, { still, y, tabbed, count });
      await page.evaluate(() => { const n = document.querySelector('.gt-next'); n.click(); n.click(); n.click(); });
      await at(page, 'lists'); const s = await read(page);
      pass('GT-FAST', s.count === 'צעד 5 מתוך 6' && s.hash === '#/checklist' && s.title === he['tour.lists.title'], { s: s.count });
      await page.evaluate(() => { const n = document.querySelector('.gt-next'); n.click(); n.click(); n.click(); }); // past the end
      pass('GT-FAST-end', settingsOk(await backInSettings(page)));
      await ctx.close();
    },
    async history() {
      const { ctx, page } = await open({ route: 'money' });
      await page.evaluate(() => { location.hash = '#/settings'; }); await page.waitForSelector('#panel-settings:not([hidden])');
      await toStep(page, 2); await page.goBack(); await gone(page);
      const h = await page.evaluate(() => [location.hash, document.querySelector('#panel-money').hidden]);
      await page.evaluate(() => { location.hash = '#/settings'; }); await page.waitForSelector('#panel-settings:not([hidden])');
      await tour(page); await at(page, 'intro');
      pass('GT-HISTORY', h[0] === '#/money' && h[1] === false, { h });
      await ctx.close();
    },
    async resize() {
      const { ctx, page } = await open(); await toStep(page, 3); const bad = [];
      for (const [w, h] of [[844, 390], [390, 844], [1100, 700], [390, 844]]) {
        await page.setViewportSize({ width: w, height: h });
        await page.waitForTimeout(700); const s = await read(page);
        if (!(s.inside && !s.covers && s.litMiddle && s.tabLit)) bad.push({ w, s });
      }
      pass('GT-RESIZE', !bad.length && await litIsFeature(page, 'budget'), { bad }); await ctx.close();
    },
    async first() {
      const ob = (page, a) => page.click(`#onboarding [data-ob="${a}"]`);
      const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('tisa:v1')).settings.onboarding);
      const { ctx, page } = await open({ seed: null, route: 'home' });
      await ob(page, 'start'); await ob(page, 'next'); await ob(page, 'dates-skip'); await ob(page, 'create'); await ob(page, 'budget-later');
      await at(page, 'intro');
      const s = await read(page); const flow = await page.evaluate(() => document.documentElement.hasAttribute('data-onboarding'));
      const early = await saved(page); await page.click('.gt-skip'); await gone(page);
      const o = await saved(page); const h = await page.evaluate(() => location.hash);
      pass('GT-FIRST', s.hash === '#/home' && !flow && s.count === 'צעד 1 מתוך 6' && early.tourSeen === false && o.tourSeen === true && o.status === 'done' && h === '#/home', { o, h, count: s.count });
      // GT-EMPTY: this new trip has no route
      await page.evaluate(() => { location.hash = '#/settings'; }); await page.waitForSelector('#panel-settings:not([hidden])');
      await tour(page); for (const k of ['intro', 'home']) { await at(page, k); await next(page); }
      await at(page, 'itinerary'); const e = await read(page);
      pass('GT-EMPTY', e.text === he['tour.itinerary.empty'] && e.litMiddle && e.inside && !e.covers, { text: e.text });
      if (process.env.SHOTS) await page.screenshot({ path: `${OUT}/empty-route.png` });
      await page.click('.gt-skip'); await backInSettings(page);
      await page.click('[data-action="ob-settings-go"]'); await ob(page, 'next');
      await page.waitForSelector('#onboarding [name="start"]'); await page.fill('#onboarding [name="start"]', '2030-02-01'); await page.fill('#onboarding [name="end"]', '2030-02-22'); await ob(page, 'dates-save');
      const dlg = await page.waitForSelector('#onboarding [data-ob="route-edit"], dialog[open]').then((x) => x.evaluate((n) => n.tagName));
      if (dlg !== 'DIALOG') { await ob(page, 'next'); await page.fill('#onboarding [name="amount"]', '20000'); await ob(page, 'budget-save'); await page.waitForFunction(() => !document.documentElement.hasAttribute('data-onboarding')); }
      pass('GT-FIRST-once', dlg !== 'DIALOG' && !(await page.$('dialog.gt')), { dlg }); await ctx.close();
      const b = await open({ seed: null, route: 'home', theme: 'dark' });
      await ob(b.page, 'tour-first'); for (const k of KEYS) { await at(b.page, k); await next(b.page); } await gone(b.page);
      const d = await saved(b.page); await b.page.evaluate(() => { location.hash = '#/settings'; }); await b.page.waitForSelector('#panel-settings:not([hidden])');
      const home = await b.page.isVisible('[data-action="ob-tour-again"]'); await tour(b.page); await at(b.page, 'intro');
      pass('GT-WELCOME', d.status === 'draft' && d.tourSeen === true && home, { d, home }); await b.ctx.close();
    },
    async text() {
      for (const theme of ['light', 'dark']) {
        const { ctx, page } = await open({ theme }); await toStep(page, 1);
        const rows = await page.evaluate(() => {
          const rgb = (s) => (s.match(/[\d.]+/g) ?? []).map(Number); const lum = ([r, g, b]) => { const f = (v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
          const con = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
          const stops = (n) => (getComputedStyle(n).backgroundImage.match(/rgba?\([^)]+\)/g) ?? []).map(rgb);
          const q = (s) => document.querySelector(s); const card = stops(q('.gt-bubble')); const soft = rgb(getComputedStyle(q('.gt-back')).backgroundColor);
          const mix = card.map((c) => c.slice(0, 3).map((v, i) => v * (1 - soft[3]) + soft[i] * soft[3]));
          const on = { '.gt-title': card, '.gt-text': card, '.gt-count': card, '.gt-skip': card, '.gt-back': mix, '.gt-next': stops(q('.gt-next')) };
          return Object.entries(on).map(([s, bg]) => [s, bg.length, Math.min(...bg.map((b) => con(rgb(getComputedStyle(q(s)).color), b)))]);
        });
        pass(`GT-TEXT-${theme}`, rows.every(([, n, c]) => n >= 2 && c >= 4.5), { rows: rows.map(([s, , c]) => `${s} ${c.toFixed(2)}`) }); await ctx.close();
      }
    },
    async offline() {
      const { ctx, page } = await open({ sw: true });
      await page.evaluate(() => navigator.serviceWorker.ready); await page.reload();
      await page.waitForFunction(() => navigator.serviceWorker.controller && document.querySelector('[data-slot="version-app"]')?.textContent.trim());
      await ctx.setOffline(true); await page.reload(); await page.waitForFunction(() => document.querySelector('[data-slot="version-app"]')?.textContent.trim());
      await tour(page); for (const k of KEYS) { await at(page, k); await next(page); }
      pass('GT-OFFLINE', settingsOk(await backInSettings(page))); await ctx.close();
    },
  };
  // two at a time: enough to finish in about a minute, few enough to keep the timing honest
  const queue = Object.entries(jobs);
  await Promise.all([0, 1].map(async () => { while (queue.length) { const [name, job] = queue.shift(); try { await job(); } catch (e) { pass(`GT-ERROR-${name}`, false, { error: String(e.stack ?? e).slice(0, 700) }); } } }));
  pass('GT-RUN', errors.length === 0, { errors });
  fs.writeFileSync(`${OUT}/results-${RUN}.json`, JSON.stringify(results, null, 2));
  await browser.close(); server.kill();
  process.exitCode = Object.values(results).every((r) => r.result === 'PASS') ? 0 : 1;
})();
