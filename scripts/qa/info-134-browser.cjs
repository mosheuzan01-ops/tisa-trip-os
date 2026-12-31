// 1.3.4 (owner, 2026-11-30): the Thailand guide: phrases, polite particles, conduct by topic, "when to use" for every
// emergency number, clickable source links (tap only), offline. 1.4.9 (owner, 2026-12-09): the phrases and the conduct rules
// moved to Travel Talk (#/talk, tabs "נימוס בתאית" and "כללי התנהגות"); "מידע וחירום" keeps the numbers, "הצילו!" and a
// line that opens Travel Talk. The same facts are checked where they are now, none is dropped. Waits for UI state (rule 6). Run 3 times.
// QA_OUT (default docs/evidence/1.3.4/browser), PORT (default 8164), SHOTS=0 skips screenshots.
const { chromium } = require('playwright');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { skipOnboarding } = require('./lib/onboarding-done.cjs'); // 1.4.2: a fresh start opens the setup flow first

const ROOT = path.join(__dirname, '..', '..');
const OUT = path.resolve(ROOT, process.env.QA_OUT ?? 'docs/evidence/1.3.4/browser');
fs.mkdirSync(OUT, { recursive: true });
const SHOTS = process.env.SHOTS !== '0';
const PORT = Number(process.env.PORT ?? 8164);
const BASE = `http://127.0.0.1:${PORT}/`;
const MOBILE = { width: 390, height: 844 };
const DESKTOP = { width: 1280, height: 900 };
const DATA = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/info/th.json'), 'utf8'));
const VERSION = JSON.parse(fs.readFileSync(path.join(ROOT, 'config/app.config.json'), 'utf8')).appVersion;
const results = {};
const pass = (id, ok, detail = {}) => { results[id] = { result: ok ? 'PASS' : 'FAIL', ...detail }; };
const errors = [];
const outside = [];

function watch(page) {
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/Service Worker registration blocked/.test(m.text())) errors.push(`console: ${m.text()}`); });
  page.on('request', (r) => { if (!r.url().startsWith(BASE) && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) outside.push(r.url()); });
}
const ready = async (page) => { await page.waitForFunction(() => document.querySelector('[data-slot="version-app"]')?.textContent.length > 0); await page.evaluate(() => document.fonts.ready); };
const guideReady = (page) => page.waitForFunction(() => document.querySelectorAll('#panel-talk .talk-phrase').length > 0 && document.querySelectorAll('#panel-talk .talk-rule-row').length > 0);
const infoReady = (page) => page.waitForFunction(() => document.querySelectorAll('#panel-info [data-slot="info-sos"] .info-row').length > 0);
const hScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);

async function open(browser, { route = 'info', viewport = MOBILE, extra = {}, sw = false } = {}) {
  const ctx = await browser.newContext({ viewport, locale: 'he-IL', reducedMotion: 'reduce', timezoneId: 'Asia/Bangkok', ...(sw ? {} : { serviceWorkers: 'block' }), ...extra });
  const page = await ctx.newPage();
  watch(page);
  await page.goto(`${BASE}#/${route}`);
  await skipOnboarding(page, route);
  await ready(page);
  return { ctx, page };
}

(async () => {
  const server = spawn(process.execPath, [path.join(ROOT, 'scripts/serve.js')], { cwd: ROOT, env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
  await new Promise((r) => setTimeout(r, 700));
  const browser = await chromium.launch();
  try {
    const a = await open(browser, { route: 'talk', extra: { permissions: ['clipboard-read', 'clipboard-write'] } });
    await guideReady(a.page);
    await a.page.click('#talk-tab-thai');

    // ---------- K1: every phrase and particle (25) in Travel Talk: Thai (lang=th), Latin, Hebrew sound, meaning, when, source ----------
    const cards = await a.page.evaluate(() => [...document.querySelectorAll('#panel-talk .talk-phrase')].map((c) => {
      const th = c.querySelector('.talk-thai');
      return { key: c.dataset.phraseKey, th: th?.textContent, lang: th?.lang, latin: c.querySelector('.talk-latin')?.textContent ?? '',
        sound: c.querySelector('.talk-sound')?.textContent ?? '', meaning: c.querySelector('.talk-meaning')?.textContent ?? '',
        use: c.querySelector('.talk-use')?.textContent ?? '', src: c.querySelector('.talk-src')?.textContent ?? '' };
    }));
    const infoPhrases = await a.page.evaluate(() => [...document.querySelectorAll('#panel-info .info-phrase')].map((c) => c.dataset.phraseKey));
    const full = (c) => c.lang === 'th' && c.latin && /[\u0590-\u05FF]/.test(c.sound) && c.meaning && c.use && /נבדק ב-/.test(c.src);
    pass('K1 guide (1.4.9: in Travel Talk): all 25 phrases and particles, each with Thai (lang=th), Latin, Hebrew sound, meaning, when to use and a dated source; in "מידע וחירום" only "הצילו!"',
      cards.length === DATA.phrases.items.length && cards.every(full)
      && JSON.stringify(cards.map((c) => c.key).sort()) === JSON.stringify(DATA.phrases.items.map((x) => x.key).sort())
      && JSON.stringify(infoPhrases) === '["chuai-duai"]', { cards, infoPhrases });
    if (SHOTS) {
      await a.page.locator('[data-topic="basic"] summary').click();
      await a.page.locator('[data-topic="basic"]').scrollIntoViewIfNeeded();
      await a.page.screenshot({ path: `${OUT}/after-talk-mobile-phrases.png` });
    }

    // ---------- K2: copy puts the Thai text on the clipboard ----------
    await a.page.locator('[data-topic="travel"] summary').click();
    await a.page.locator('[data-phrase-key="hong-nam"] [data-action="talk-copy"]').click();
    await a.page.waitForFunction(() => document.querySelector('[data-slot="toast"]').textContent === 'הועתק.');
    const clip = await a.page.evaluate(() => navigator.clipboard.readText());
    const copyLabels = await a.page.locator('#panel-talk .talk-phrase [data-action="talk-copy"]').evaluateAll((bs) => bs.map((b) => b.getAttribute('aria-label') ?? ''));
    pass('K2 copy: the "where is the toilet" button copies the Thai text; every phrase copy button has its own name',
      clip === 'ห้องน้ำอยู่ที่ไหน' && copyLabels.length === DATA.phrases.items.length && copyLabels.every((l) => l.trim()) && new Set(copyLabels).size === copyLabels.length, { clip, copyLabels });

    // ---------- K3: conduct by topic with type badges; royal "not legal advice"; banknote = foreign government warning ----------
    await a.page.click('#talk-tab-conduct');
    const conduct = await a.page.evaluate(() => ({
      groups: [...document.querySelectorAll('#panel-talk [data-conduct-group]')].map((g) => ({ g: g.dataset.conductGroup, n: g.querySelectorAll('.talk-rule-row').length })),
      badgeless: [...document.querySelectorAll('#panel-talk .talk-rule-row')].filter((r) => !r.querySelector('.info-type')?.textContent.trim()).length,
      royal: document.querySelector('#panel-talk [data-conduct-key="royal-law"]')?.textContent ?? '',
      banknote: [...document.querySelectorAll('#panel-talk .talk-rule-row')].filter((r) => /שטר/.test(r.querySelector('.talk-rule-text')?.textContent ?? '')).map((r) => r.dataset.type),
      bargain: document.querySelector('#panel-talk [data-conduct-key="bargain"]')?.dataset.type,
      noSource: [...document.querySelectorAll('#panel-talk .talk-rule-row')].filter((r) => !/https:\/\//.test(r.querySelector('.info-src')?.textContent ?? '')).length,
      inInfo: document.querySelectorAll('#panel-info [data-conduct-key]').length,
    }));
    pass('K3 conduct (1.4.9: Travel Talk tab): temple, people, shopping, law in order; every rule has a type badge and source; royal law says "not legal advice"; banknotes only as a foreign government warning; bargaining is advice; none left in "מידע וחירום"',
      conduct.groups.map((x) => x.g).join() === 'temple,people,shopping,law' && conduct.groups.every((x) => x.n > 0) && conduct.badgeless === 0 && conduct.noSource === 0
      && /אינו ייעוץ משפטי/.test(conduct.royal) && JSON.stringify(conduct.banknote) === '["gov-warning"]' && conduct.bargain === 'advice' && conduct.inInfo === 0, conduct);
    if (SHOTS) await a.page.screenshot({ path: `${OUT}/after-talk-mobile-conduct.png` });
    await a.page.evaluate(() => { location.hash = '#/info'; });
    await infoReady(a.page);

    // ---------- K4: emergency: the tel: links (1.7.8: five local ones, then the two PassportCard ones), each with a "when to use" line; no 1155 near fire; no 1672 hours ----------
    const sos = await a.page.locator('#panel-info [data-slot="info-sos"] .info-row').evaluateAll((els) => els.map((li) => ({
      key: li.dataset.infoKey, href: li.querySelector('a.info-call')?.getAttribute('href'), use: li.querySelector('.info-use')?.textContent ?? '', text: li.textContent,
    })));
    const fire = sos.find((r) => r.href === 'tel:199')?.text ?? '';
    const info1672 = sos.find((r) => r.href === 'tel:1672')?.text ?? '';
    pass('K4 emergency: the seven tel: links are in order (1.7.8 added PassportCard), each with a "when to use" line; the fire row never shows 1155; 1672 shows no hours',
      JSON.stringify(sos.map((r) => r.href)) === JSON.stringify(['tel:1669', 'tel:191', 'tel:199', 'tel:1155', 'tel:1672', 'tel:+97298920930', 'tel:+972506708544']) && sos.every((r) => r.use.trim())
      && !/1155/.test(fire) && !/\d{1,2}:\d{2}|24\/7|24 שעות/.test(info1672), { sos });

    // ---------- K5: source links: <a href=https> target=_blank rel=noopener noreferrer; nothing loaded from them before a tap ----------
    const links = await a.page.locator('#panel-info a.info-src-url, #panel-talk a.info-src-url').evaluateAll((as) => as.map((x) => ({ href: x.getAttribute('href'), target: x.target, rel: x.rel })));
    const badLinks = links.filter((l) => !/^https:\/\//.test(l.href) || l.target !== '_blank' || l.rel.split(' ').sort().join(' ') !== 'noopener noreferrer');
    const wikiLinks = links.filter((l) => l.href.startsWith('https://en.wiktionary.org/wiki/')).length;
    pass('K5 source links (info and Travel Talk): every https source is a link (https, new tab, rel="noopener noreferrer"); Wiktionary links are there; no outside request before a tap',
      links.length >= 30 && badLinks.length === 0 && wikiLinks >= 13 && outside.length === 0, { count: links.length, wikiLinks, badLinks, outside: [...outside] });
    await a.ctx.close();

    // ---------- K6: 390px and desktop, light and dark: RTL, no sideways scroll, Thai stays LTR inside RTL ----------
    const layout = {};
    for (const [vp, name] of [[MOBILE, 'mobile'], [DESKTOP, 'desktop']]) {
      for (const scheme of ['light', 'dark']) {
        for (const route of ['info', 'talk']) {
        const o = await open(browser, { route, viewport: vp, extra: { colorScheme: scheme } });
        await guideReady(o.page);
        if (route === 'talk') for (const t of ['thai', 'conduct']) { await o.page.click(`#talk-tab-${t}`); }
        if (route === 'talk') await o.page.evaluate(() => document.querySelectorAll('#panel-talk details.talk-topic').forEach((d) => { d.open = true; }));
        layout[`${name}-${scheme}-${route}`] = await o.page.evaluate(() => ({
          rtl: document.documentElement.dir === 'rtl',
          noScroll: document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
          overflow: [...document.querySelectorAll('#panel-info .info-phrase, #panel-info .info-src-url, #panel-talk .talk-phrase, #panel-talk .talk-rule-row, #panel-talk .info-src-url')]
            .filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.left < -1 || r.right > document.documentElement.clientWidth + 1); }).length,
        }));
        if (SHOTS) await o.page.screenshot({ path: `${OUT}/after-${route}-${name}-${scheme}.png`, fullPage: true });
        await o.ctx.close();
        }
      }
    }
    pass('K6 390px and desktop, light and dark: page is RTL, no sideways scroll, no card or link sticks out of the screen',
      Object.values(layout).every((x) => x.rtl && x.noScroll && x.overflow === 0), layout);

    // ---------- K7: tools screen unchanged: one link to "מידע וחירום", no phrase shortcut ----------
    {
      const o = await open(browser, { route: 'tools' });
      const tools = await o.page.evaluate(() => {
        const p = document.querySelector('#panel-tools');
        return { info: p.querySelectorAll('a[href="#/info"]').length, phrase: /ביטוי|תאילנדית/.test(p.textContent) };
      });
      await o.page.click('#panel-tools a[href="#/info"]');
      await o.page.waitForFunction(() => location.hash === '#/info' && !document.querySelector('#panel-info').hidden);
      pass('K7 tools screen: still one link to "מידע וחירום" and it opens the screen; no new phrase shortcut', tools.info === 1 && !tools.phrase, tools);
      await o.ctx.close();
    }

    // ---------- K8: airplane mode: cached, close and reopen offline, the guide and numbers are all there ----------
    {
      const o = await open(browser, { route: 'home', sw: true });
      await o.page.evaluate(() => navigator.serviceWorker.ready);
      await o.page.reload();
      await o.page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15000 });
      const cached = await o.page.evaluate(async (v) => {
        const c = await caches.open(`tisa-${v}`);
        const out = {};
        for (const f of ['./data/info/th.json', './src/js/info-view.js', './src/js/talk-view.js', './src/js/core/info.js', './src/css/main.css']) out[f] = !!(await c.match(f));
        return out;
      }, VERSION);
      await o.ctx.setOffline(true);
      await o.page.close();
      const p2 = await o.ctx.newPage();
      watch(p2);
      await p2.goto(`${BASE}#/info`);
      await ready(p2);
      await guideReady(p2);
      await infoReady(p2);
      const again = await p2.evaluate(() => ({
        phrases: document.querySelectorAll('#panel-talk .talk-phrase').length,
        sosPhrase: document.querySelectorAll('#panel-info [data-list="sos-phrases"] .info-phrase').length,
        rules: document.querySelectorAll('#panel-talk .talk-rule-row').length,
        sos: document.querySelectorAll('[data-slot="info-sos"] .info-row').length,
        uses: document.querySelectorAll('[data-slot="info-sos"] .info-use').length,
        offline: navigator.onLine === false,
      }));
      if (SHOTS) await p2.screenshot({ path: `${OUT}/after-info-airplane-reopen-mobile.png`, fullPage: true });
      pass('K8 airplane mode: the files are cached; closed and opened again offline, phrases, particles, conduct and the seven numbers with "when to use" are all there',
        Object.values(cached).every(Boolean) && again.phrases === DATA.phrases.items.length && again.sosPhrase === 1 && again.rules === DATA.conduct.items.length && again.sos === 7 && again.uses === 7 && again.offline,
        { cached, version: VERSION, again });
      await o.ctx.close();
    }
  } catch (error) {
    pass('run', false, { error: String(error.stack ?? error) });
  } finally {
    pass('no JS errors, no outside requests', errors.length === 0 && outside.length === 0, { errors, outside });
    fs.writeFileSync(`${OUT}/info-134-browser.json`, JSON.stringify(results, null, 2));
    for (const [id, r] of Object.entries(results)) console.log(`${r.result}  ${id}`);
    const ok = Object.values(results).every((r) => r.result === 'PASS');
    console.log(ok ? 'ALL PASS' : 'SOME FAIL');
    await browser.close();
    server.kill();
    process.exitCode = ok ? 0 : 1;
  }
})();
