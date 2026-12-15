// 1.6.6: the home line for a due check-in wraps inside its card. Before, a long title kept the button rule
// `white-space: nowrap` and widened the whole home screen on a phone (found by the full QA of 1.6.5, 2026-12-15).
// Sample data only (rule 16): the sample trip, "today" fixed inside it with the browser clock.
// HC1 phone 320 and 390, light and dark, an overdue check-in with a long title (and one more): no sideways scroll, the
//     line sits inside its card, its text is not cut, it wraps to more lines, it is at least 44px tall, red as before
// HC2 a check-in due today with a short title: one line, as before; a tap opens "טיסות ומעברים"
// HC3 desktop 1440, light and dark, the long title: no sideways scroll, the line inside its card, text not cut
// HC4 no console errors; viewport screenshots (QA_OUT)
// Waits for UI state, not fixed sleeps (rule 6). Usage: QA_OUT=<dir> RUN=<n> node scripts/qa/home-checkin-166-browser.cjs
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const { sampleState } = require('./lib/sample-trip.cjs');
const { startServer } = require('./lib/cloud-owner.cjs');

const ROOT = path.join(__dirname, '..', '..');
const OUT = process.env.QA_OUT || '/tmp/home-checkin-166';
const RUN = process.env.RUN || '1';
const SHOTS = process.env.SHOTS !== '0';
const PORT = 8460 + Number(RUN);
fs.mkdirSync(OUT, { recursive: true });

const NOW = '2030-12-25T09:00:00+07:00'; // inside the sample trip (2030-12-20 .. 2031-01-20)
const LONG = 'צ\'ק-אין לטיסה הביתה מבנגקוק דרך איסטנבול עם מזוודה נוספת';
const SHORT = 'מלון דוגמה';

const results = [];
const check = (id, ok, detail) => { results.push({ id, ok: !!ok }); console.log(`${ok ? 'PASS' : 'FAIL'} ${id}: ${detail}`); };

async function seed(kind) {
  const { makeCheckin } = await import(pathToFileURL(path.join(ROOT, 'src/js/core/checkins.js')).href);
  const st = await sampleState();
  const trip = st.trips[st.activeTripId];
  let n = 0;
  const makeId = () => `hc-${++n}`;
  const base = { stopId: null, booking: '', link: '', note: '', zone: 'Asia/Bangkok', time: '10:00' };
  trip.checkins = kind === 'long'
    ? [makeCheckin({ ...base, kind: 'hotel', title: LONG, date: '2030-12-23' }, makeId), makeCheckin({ ...base, kind: 'hotel', title: SHORT, date: '2030-12-24' }, makeId)]
    : [makeCheckin({ ...base, kind: 'hotel', title: SHORT, date: '2030-12-25' }, makeId)];
  return JSON.stringify(st);
}

async function open(browser, base, { width, height, scheme, kind }, errors) {
  const ctx = await browser.newContext({ viewport: { width, height }, colorScheme: scheme, locale: 'he-IL', reducedMotion: 'reduce', serviceWorkers: 'block' });
  await ctx.addInitScript((x) => { if (!localStorage.getItem('tisa:v1')) localStorage.setItem('tisa:v1', x); }, await seed(kind));
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date(NOW));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`${base}#/home`);
  await page.waitForFunction(() => document.querySelector('[data-slot="version-app"]')?.textContent.trim());
  await page.waitForFunction(() => { const b = document.querySelector('[data-slot="home-checkin"]'); return b && !b.hidden && b.textContent.trim(); });
  await page.evaluate(() => document.fonts.ready);
  return { ctx, page };
}

const measure = (page) => page.evaluate(() => {
  const b = document.querySelector('[data-slot="home-checkin"]');
  const card = b.closest('.card');
  const span = b.querySelector('span');
  const r = b.getBoundingClientRect(); const c = card.getBoundingClientRect();
  const lh = parseFloat(getComputedStyle(span).lineHeight) || parseFloat(getComputedStyle(span).fontSize) * 1.4;
  return {
    sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth,
    inside: r.left >= c.left - 0.5 && r.right <= c.right + 0.5,
    cut: span.scrollWidth > span.clientWidth + 1 || b.scrollWidth > b.clientWidth + 1,
    lines: Math.round(span.getBoundingClientRect().height / lh),
    h: Math.round(r.height), w: Math.round(r.width), card: Math.round(c.width),
    red: b.classList.contains('is-overdue'), text: b.textContent.trim(),
  };
});

(async () => {
  const { server, base } = await startServer(PORT);
  const browser = await chromium.launch();
  const errors = [];
  try {
    for (const scheme of ['light', 'dark']) {
      for (const width of [320, 390]) {
        const { ctx, page } = await open(browser, base, { width, height: 844, scheme, kind: 'long' }, errors);
        const m = await measure(page);
        check(`HC1 ${scheme} ${width}`, m.sw <= m.cw && m.inside && !m.cut && m.lines >= 2 && m.h >= 44 && m.red && m.text.includes(LONG),
          `scroll ${m.sw}/${m.cw}, inside ${m.inside}, cut ${m.cut}, lines ${m.lines}, h ${m.h}, w ${m.w}/${m.card}, red ${m.red}`);
        if (SHOTS && width === 390) {
          await page.evaluate(() => document.querySelector('[data-slot="home-checkin"]').scrollIntoView({ block: 'center' }));
          await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
          await page.screenshot({ path: path.join(OUT, `home-checkin-${scheme}-390.png`) });
        }
        await ctx.close();
      }
      const { ctx, page } = await open(browser, base, { width: 1440, height: 900, scheme, kind: 'long' }, errors);
      const m = await measure(page);
      check(`HC3 ${scheme} 1440`, m.sw <= m.cw && m.inside && !m.cut && m.h >= 44, `scroll ${m.sw}/${m.cw}, inside ${m.inside}, cut ${m.cut}, lines ${m.lines}, h ${m.h}`);
      if (SHOTS) {
        await page.evaluate(() => document.querySelector('[data-slot="home-checkin"]').scrollIntoView({ block: 'center' }));
          await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        await page.screenshot({ path: path.join(OUT, `home-checkin-${scheme}-1440.png`) });
      }
      await ctx.close();
    }
    {
      const { ctx, page } = await open(browser, base, { width: 390, height: 844, scheme: 'light', kind: 'short' }, errors);
      const m = await measure(page);
      await page.click('[data-slot="home-checkin"]');
      const went = await page.waitForFunction(() => !document.querySelector('#panel-transfers').hidden, null, { timeout: 4000 }).then(() => true).catch(() => false);
      check('HC2 today, short title', m.lines === 1 && !m.red && m.inside && m.h >= 44 && went, `lines ${m.lines}, red ${m.red}, inside ${m.inside}, h ${m.h}, opens transfers ${went}`);
      await ctx.close();
    }
    check('HC4 no console errors', errors.length === 0, errors.slice(0, 3).join(' | ') || 'none');
  } finally {
    await browser.close(); server.kill();
  }
  const failed = results.filter((r) => !r.ok).length;
  fs.writeFileSync(path.join(OUT, `run${RUN}.txt`), results.map((r) => `${r.ok ? 'PASS' : 'FAIL'} ${r.id}`).join('\n') + '\n');
  console.log(failed ? `FAIL ${failed}` : `PASS all ${results.length}`);
  process.exit(failed ? 1 : 0);
})();
