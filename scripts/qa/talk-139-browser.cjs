// 1.3.9 PR 2 browser checks: the Travel Talk tile, variation 2 "Velvet" (owner, 2026-12-05). Sample data only (rule 16);
// no network beyond the local server.
// PLACE   light and dark, 390 and 1440: on home the tile sits right under "קיצורי דרך", above the four tiles, as wide
//         as the tiles grid; the Tools slot is empty and takes no room
// FIT     at 320, 390 and 1440 nothing in the tile is cut: the name, the line under it and the pin fit; pin >= 44px
// OPEN    tapping the tile opens #/talk, the Travel Talk screen (since PR 4; it was the "coming soon" screen in PR 2),
//         with the home tab lit
// PIN     the pin moves the tile to the Tools tab (above the list, whose colours keep their order), says so, keeps the
//         keyboard on the home heading, and saves travelTalkPlace = "tools"; a reload keeps it there; #/talk then lights
//         the Tools tab; the pin there brings it back home and saves "home"
// KEYS    the pin is reached with Tab and works with Enter; its name says where it will move the tile
// OLD     data from 1.3.8 (schema 8, no travelTalkPlace) opens with the tile on home; the saved data is schema 9, the
//         trips are exactly as before (1.3.9 PR 3: plus trip.entry, pending; the data is then schema 10), and the pre-migration copy (tisa:premigration:v8) is kept
// RUN     no page errors, no request outside the local server
// QA_OUT (default docs/evidence/1.3.9-pr2/browser), PORT (default 8391), RUN.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { sampleState } = require('./lib/sample-trip.cjs');
const { ROOT, startServer } = require('./lib/cloud-owner.cjs');

const OUT = path.resolve(ROOT, process.env.QA_OUT ?? 'docs/evidence/1.3.9-pr2/browser');
fs.mkdirSync(OUT, { recursive: true });
const PORT = Number(process.env.PORT ?? 8391);
const SCHEMA = Number(/SCHEMA_VERSION = (\d+)/.exec(fs.readFileSync(path.join(ROOT, 'src/js/core/schema.js'), 'utf8'))[1]);
const RUN = process.env.RUN ?? '1';
const results = {}; const errors = []; const outside = [];
const pass = (id, ok, detail = {}) => { results[id] = { result: ok ? 'PASS' : 'FAIL', ...detail }; };
const all = (arr) => arr.every(Boolean);

async function open(browser, base, { seed, route = 'home', w = 390, h = 844, scheme = 'light' } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme, serviceWorkers: 'block', reducedMotion: 'reduce', deviceScaleFactor: 1 });
  await ctx.addInitScript((x) => { if (!sessionStorage.getItem('qa-seeded') && !localStorage.getItem('tisa:v1')) localStorage.setItem('tisa:v1', x); sessionStorage.setItem('qa-seeded', '1'); },
    JSON.stringify({ ...seed, settings: { ...seed.settings, theme: scheme } }));
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('request', (r) => { const u = r.url(); if (!u.startsWith(base) && !u.startsWith('data:') && !u.startsWith('blob:')) outside.push(u); });
  await page.goto(`${base}index.html#/${route}`);
  await page.waitForSelector(`#panel-${route}:not([hidden])`);
  await page.evaluate(() => document.fonts.ready);
  return { ctx, page };
}

const where = (page) => page.evaluate(() => document.querySelector('[data-slot="talk-tile"]')?.parentElement?.dataset.slot ?? null);
const saved = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('tisa:v1')).settings.travelTalkPlace);
const fit = (page) => page.evaluate(() => {
  const tile = document.querySelector('[data-slot="talk-tile"]');
  const r = tile.getBoundingClientRect();
  const parts = ['.talk-name', '.talk-desc', '.talk-pin', '.talk-coin'].map((s) => tile.querySelector(s));
  const inside = parts.every((el) => { const b = el.getBoundingClientRect(); return b.left >= r.left - 0.5 && b.right <= r.right + 0.5 && b.top >= r.top - 0.5 && b.bottom <= r.bottom + 0.5; });
  const clipped = parts.some((el) => el.scrollWidth > el.clientWidth + 1);
  const pin = tile.querySelector('.talk-pin').getBoundingClientRect();
  const overlap = (() => { const a = tile.querySelector('.talk-text').getBoundingClientRect(); return !(a.right <= pin.left || a.left >= pin.right); })();
  return { inside, clipped, overlap, pinW: pin.width, pinH: pin.height, pageScroll: document.documentElement.scrollWidth > innerWidth };
});

(async () => {
  const { server, base } = await startServer(PORT);
  const browser = await chromium.launch();
  const seed = await sampleState();
  try {
    // PLACE + FIT, light and dark, 390 and 1440 (and FIT at 320)
    const place = []; const fits = [];
    for (const scheme of ['light', 'dark']) {
      for (const [w, h] of [[320, 700], [390, 844], [1440, 900]]) {
        const { ctx, page } = await open(browser, base, { seed, w, h, scheme });
        const p = await page.evaluate(() => {
          const tile = document.querySelector('[data-slot="talk-tile"]');
          const tiles = document.querySelector('#panel-home .tiles');
          const head = document.querySelector('#tools-title').getBoundingClientRect();
          const t = tile.getBoundingClientRect(); const g = tiles.getBoundingClientRect();
          const toolsSlot = document.querySelector('[data-slot="talk-tools"]');
          return { slot: tile.parentElement.dataset.slot, below: t.top > head.bottom, above: t.bottom <= g.top, width: Math.abs(t.width - g.width) < 1,
            visible: t.height > 60, toolsEmpty: toolsSlot.children.length === 0 && getComputedStyle(toolsSlot).display === 'none' };
        });
        const f = await fit(page);
        place.push({ scheme, w, ...p });
        fits.push({ scheme, w, ...f });
        if (w !== 320) {
          await page.locator('[data-slot="talk-tile"]').scrollIntoViewIfNeeded();
          await page.evaluate(() => window.scrollBy(0, -140));
          await page.screenshot({ path: path.join(OUT, `home-${scheme}-${w}-run${RUN}.png`) });
        }
        await ctx.close();
      }
    }
    pass('PLACE', all(place.map((x) => x.slot === 'talk-home' && x.below && x.above && x.width && x.visible && x.toolsEmpty)), { place });
    pass('FIT', all(fits.map((x) => x.inside && !x.clipped && !x.overlap && x.pinW >= 44 && x.pinH >= 44 && !x.pageScroll)), { fits });

    // OPEN + PIN + reload, light
    {
      const { ctx, page } = await open(browser, base, { seed });
      await page.click('.talk-open');
      await page.waitForSelector('#panel-talk:not([hidden])');
      const openOk = await page.evaluate(() => ({ hash: location.hash, title: document.querySelector('#panel-talk h1').textContent.trim(),
        tab: document.querySelector('.tabbar-list [role="tab"][aria-selected="true"]')?.dataset.tab, soonHidden: document.querySelector('#panel-soon').hidden }));
      pass('OPEN', openOk.hash === '#/talk' && openOk.title === 'Travel Talk' && openOk.tab === 'home' && openOk.soonHidden, openOk);

      await page.goBack();
      await page.waitForSelector('#panel-home:not([hidden])');
      const before = await page.evaluate(() => [...document.querySelectorAll('#panel-tools .tools-tab-tile .icon')].map((x) => getComputedStyle(x).backgroundImage + getComputedStyle(x).backgroundColor));
      const label1 = await page.getAttribute('.talk-pin', 'aria-label');
      await page.click('.talk-pin');
      await page.waitForFunction(() => document.querySelector('[data-slot="talk-tile"]').parentElement.dataset.slot === 'talk-tools');
      const toast = await page.textContent('[data-slot="toast"]');
      const focus = await page.evaluate(() => document.activeElement?.id);
      const homeSlotHidden = await page.evaluate(() => getComputedStyle(document.querySelector('[data-slot="talk-home"]')).display === 'none');
      const s1 = await saved(page);
      await page.reload();
      await page.waitForSelector('#panel-home:not([hidden])');
      // 1.3.10: #panel-home is visible in the static HTML, so also wait for the app to finish booting (the version is
      // filled in at the end of boot). Before, under load the tile was sometimes read before boot had placed it.
      await page.waitForFunction(() => document.querySelector('[data-slot="version-app"]')?.textContent.length > 0);
      const afterReload = await where(page);
      await page.click('.tabbar-list [role="tab"][data-tab="tools"]');
      await page.waitForSelector('#panel-tools:not([hidden])');
      const tools = await page.evaluate(() => {
        const t = document.querySelector('[data-slot="talk-tile"]').getBoundingClientRect();
        const l = document.querySelector('#panel-tools .tools-tab-list').getBoundingClientRect();
        return { above: t.bottom <= l.top, colours: [...document.querySelectorAll('#panel-tools .tools-tab-tile .icon')].map((x) => getComputedStyle(x).backgroundImage + getComputedStyle(x).backgroundColor) };
      });
      await page.screenshot({ path: path.join(OUT, `tools-pinned-light-390-run${RUN}.png`) });
      const label2 = await page.getAttribute('.talk-pin', 'aria-label');
      await page.click('.talk-open');
      await page.waitForSelector('#panel-talk:not([hidden])');
      const tab2 = await page.evaluate(() => document.querySelector('.tabbar-list [role="tab"][aria-selected="true"]')?.dataset.tab);
      await page.goBack();
      await page.waitForSelector('#panel-tools:not([hidden])');
      await page.click('.talk-pin');
      await page.waitForFunction(() => document.querySelector('[data-slot="talk-tile"]').parentElement.dataset.slot === 'talk-home');
      const toast2 = await page.textContent('[data-slot="toast"]');
      const focus2 = await page.evaluate(() => document.activeElement?.id);
      const s2 = await saved(page);
      pass('PIN', s1 === 'tools' && s2 === 'home' && afterReload === 'talk-tools' && homeSlotHidden && tools.above
        && JSON.stringify(tools.colours) === JSON.stringify(before) && tab2 === 'tools' && /כלים/.test(toast) && /בית/.test(toast2)
        && focus === 'tools-title' && focus2 === 'tools-tab-title' && /כלים/.test(label1) && /בית/.test(label2),
      { s1, s2, afterReload, homeSlotHidden, toolsAbove: tools.above, coloursKept: JSON.stringify(tools.colours) === JSON.stringify(before), tab2, toast, toast2, focus, focus2, label1, label2 });
      await ctx.close();
    }

    // KEYS: Tab to the pin, Enter moves the tile
    {
      const { ctx, page } = await open(browser, base, { seed });
      await page.focus('.talk-open');
      await page.keyboard.press('Tab');
      const onPin = await page.evaluate(() => document.activeElement?.classList.contains('talk-pin'));
      const ring = await page.evaluate(() => getComputedStyle(document.activeElement).outlineStyle !== 'none');
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => document.querySelector('[data-slot="talk-tile"]').parentElement.dataset.slot === 'talk-tools', null, { timeout: 3000 }).catch(() => {});
      const moved = await where(page);
      pass('KEYS', onPin && ring && moved === 'talk-tools', { onPin, ring, moved });
      await ctx.close();
    }

    // OLD: 1.3.8 data (schema 8, no travelTalkPlace)
    {
      const old = structuredClone(seed);
      old.schemaVersion = 8;
      old.appVersion = '1.3.8';
      delete old.settings.travelTalkPlace;
      const { ctx, page } = await open(browser, base, { seed: old });
      const slot = await where(page);
      const st = await page.evaluate(() => ({ now: JSON.parse(localStorage.getItem('tisa:v1')), copy: localStorage.getItem('tisa:premigration:v8') }));
      // 1.3.9 PR 3: the chain goes on to 10, which adds trip.entry ("pending") only; every other trip field is as before
      const strip = (trips) => Object.fromEntries(Object.entries(trips).map(([id, t]) => { const { entry, ...rest } = t; return [id, rest]; }));
      const tripsSame = JSON.stringify(strip(st.now.trips)) === JSON.stringify(strip(old.trips)) && Object.values(st.now.trips).every((t) => t.entry?.status === 'pending');
      pass('OLD', slot === 'talk-home' && st.now.schemaVersion === SCHEMA && st.now.settings.travelTalkPlace === 'home' && tripsSame && !!st.copy,
        { slot, schemaVersion: st.now.schemaVersion, place: st.now.settings.travelTalkPlace, tripsSame, premigrationCopy: !!st.copy });
      await ctx.close();
    }

    pass('RUN', errors.length === 0 && outside.length === 0, { errors, outside });
  } finally {
    await browser.close();
    server.kill();
  }
  fs.writeFileSync(path.join(OUT, `results-run${RUN}.json`), JSON.stringify(results, null, 2));
  const failed = Object.entries(results).filter(([, r]) => r.result !== 'PASS');
  for (const [id, r] of Object.entries(results)) console.log(`${id}: ${r.result}`);
  if (failed.length) { console.log(JSON.stringify(Object.fromEntries(failed), null, 2)); process.exit(1); }
})();
