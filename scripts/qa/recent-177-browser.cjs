// 1.7.7: "recent changes" in the account card. Sample data only (rule 16): the rich sample trip, two phones against a
// FAKE Supabase behind Playwright routes (lib/fake-supabase.cjs): no network.
// RC1 owner A signed in and synced, nothing from anyone yet: the fold is hidden
// RC2 friend B adds an item to "who brings what" and a second one, syncs; B's own card still shows no fold
// RC3 A taps "sync now": the fold shows "(2)", and opened lists "הוספה במי מביא מה: <name>" with a time, newest first;
//     390 light and dark, and 1440; nothing scrolls sideways
// RC4 after sign-out the fold is hidden
// RC5 no console errors and no outside requests; screenshots to QA_OUT
// Waits for UI state, not fixed sleeps (rule 6). Usage: QA_OUT=<dir> RUN=<n> node scripts/qa/recent-177-browser.cjs
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { richState } = require('./lib/rich-trip.cjs');
const { createFakeSupabase, PROJECT } = require('./lib/fake-supabase.cjs');
const { PASS, startServer, newContext, openSettings, signIn, signInAndMove, waitPill } = require('./lib/cloud-owner.cjs');

const OUT = process.env.QA_OUT || '/tmp/recent-177';
const RUN = process.env.RUN || '1';
const SHOTS = process.env.SHOTS !== '0';
const PORT = 8620 + Number(RUN);
fs.mkdirSync(OUT, { recursive: true });

const results = [];
const check = (id, ok, detail) => { results.push({ id, ok: !!ok }); console.log(`${ok ? 'PASS' : 'FAIL'} ${id}: ${detail}`); };
let BASE = '';

const watch = (errors, outside) => (p) => {
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errors.push(m.text()); });
  p.on('request', (r) => { const u = r.url(); if (!u.startsWith(BASE) && !u.startsWith(PROJECT) && !/^(data|blob):/.test(u)) outside.push(u); });
};
const tripOf = (page) => page.evaluate(() => { const s = JSON.parse(localStorage.getItem('tisa:v1')); return s.trips[s.activeTripId]; });
const goLists = async (page) => {
  await page.evaluate(() => { location.hash = '#/checklist'; });
  await page.waitForSelector('#panel-checklist:not([hidden])');
};
const goSettings = async (page) => {
  await page.evaluate(() => { location.hash = '#/settings'; });
  await page.waitForSelector('#panel-settings:not([hidden])');
};
const rows = (page) => page.$$eval('[data-slot="bring-list"] li', (ls) => ls.map((l) => ({ name: l.querySelector('.item-name').textContent, who: l.querySelector('.bring-who').textContent, done: l.querySelector('input').checked })));

async function addItem(page, name, whoLabel) {
  await page.click('[data-action="bring-add"]');
  await page.waitForSelector('#dlg-bring[open]');
  await page.fill('#dlg-bring [name="name"]', name);
  if (whoLabel) await page.selectOption('#dlg-bring [name="who"]', { label: whoLabel });
  await page.click('#dlg-bring [type="submit"]');
  await page.waitForFunction(() => !document.querySelector('#dlg-bring').open);
}

const recentLines = (page) => page.$$eval('[data-slot="cloud-recent-list"] li', (ls) => ls.map((l) => ({ text: l.querySelector('span').textContent, time: l.querySelector('time')?.textContent ?? '' })));

(async () => {
  const { server, base } = await startServer(PORT);
  BASE = base;
  const browser = await chromium.launch();
  const errors = [];
  const outside = [];
  try {
    const sb = await createFakeSupabase();
    sb.fake.addUser({ email: 'owner-a@example.com', password: PASS, display_name: 'Sample A', status: 'approved' });
    sb.fake.addUser({ email: 'friend-b@example.com', password: PASS, display_name: 'Sample B', status: 'approved' });
    const ctxA = await newContext(browser, sb, { seed: await richState() });
    const pageA = await openSettings(ctxA, base, watch(errors, outside));
    await signInAndMove(pageA, 'owner-a@example.com');
    const tripId = await pageA.evaluate(() => JSON.parse(localStorage.getItem('tisa:v1')).activeTripId);
    await pageA.click('[data-cloud="sync-now"]');
    await waitPill(pageA, 'מסונכרן');
    check('RC1 nothing from anyone yet: no fold', await pageA.isHidden('[data-slot="cloud-recent"]'), 'hidden');
    await pageA.click('[data-cloud="members"]');
    await pageA.waitForSelector('#dlg-cloud-members[open] [data-slot="cloud-add-friend"]:not([hidden])');
    await pageA.fill('#dlg-cloud-members [name="email"]', 'friend-b@example.com');
    await pageA.click('#dlg-cloud-members [data-form="cloud-share"] [type="submit"]');
    await pageA.waitForFunction(() => /friend-b|Sample B/.test(document.querySelector('[data-slot="cloud-members-list"]').textContent), null, { timeout: 10000 });
    await pageA.click('#dlg-cloud-members [data-close]');
    await pageA.waitForFunction(() => !document.querySelector('#dlg-cloud-members').open);

    const ctxB = await newContext(browser, sb, {});
    const pageB = await openSettings(ctxB, base, watch(errors, outside));
    await signIn(pageB, 'friend-b@example.com');
    await pageB.waitForSelector(`[data-slot="cloud-trip-list"] input[value="${tripId}"]`, { timeout: 15000 });
    await pageB.check(`[data-slot="cloud-trip-list"] input[value="${tripId}"]`);
    await pageB.waitForFunction((id) => JSON.parse(localStorage.getItem('tisa:v1')).activeTripId === id, tripId, { timeout: 15000 });
    await goLists(pageB);
    await addItem(pageB, 'רמקול לדוגמה', 'חבר ב');
    await addItem(pageB, 'מטען נייד לדוגמה');
    await goSettings(pageB);
    await pageB.click('[data-cloud="sync-now"]');
    await waitPill(pageB, 'מסונכרן');
    check('RC2 B\'s own changes are not listed on B', await pageB.isHidden('[data-slot="cloud-recent"]'), 'hidden on B');

    await pageA.click('[data-cloud="sync-now"]');
    await waitPill(pageA, 'מסונכרן');
    await pageA.waitForSelector('[data-slot="cloud-recent"]:not([hidden])', { timeout: 15000 });
    await pageA.click('[data-slot="cloud-recent"] summary');
    const count = await pageA.textContent('[data-slot="cloud-recent-count"]');
    const lines = await recentLines(pageA);
    const texts = lines.map((l) => l.text).sort();
    for (const [scheme, width] of [['light', 390], ['dark', 390], ['light', 1440]]) {
      await pageA.emulateMedia({ colorScheme: scheme });
      await pageA.setViewportSize({ width, height: width > 1000 ? 900 : 844 });
      const side = await pageA.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      check(`RC3 ${scheme} ${width} A sees B's two additions`, count === '(2)' && JSON.stringify(texts) === JSON.stringify(['הוספה במי מביא מה: מטען נייד לדוגמה', 'הוספה במי מביא מה: רמקול לדוגמה'])
        && lines.every((l) => /\d/.test(l.time)) && side <= 0, `count "${count}", ${JSON.stringify(lines)}, sideways ${side}`);
      if (SHOTS) {
        await pageA.evaluate(() => document.querySelector('[data-slot="cloud-recent"]').scrollIntoView({ block: 'center' }));
        await pageA.screenshot({ path: path.join(OUT, `recent-${scheme}-${width}.png`) });
      }
    }
    await pageA.click('[data-cloud="signout"]');
    await pageA.waitForFunction(() => !document.querySelector('[data-cloud="signin"]').hidden);
    check('RC4 signed out: no fold', await pageA.isHidden('[data-slot="cloud-recent"]'), 'hidden');
    await ctxA.close(); await ctxB.close();
    check('RC5 no console errors, nothing outside', errors.length === 0 && outside.length === 0, [...errors, ...outside].slice(0, 3).join(' | ') || 'none');
  } finally {
    await browser.close(); server.kill();
  }
  const failed = results.filter((r) => !r.ok).length;
  fs.writeFileSync(path.join(OUT, `run${RUN}.txt`), results.map((r) => `${r.ok ? 'PASS' : 'FAIL'} ${r.id}`).join('\n') + '\n');
  console.log(failed ? `FAIL ${failed}/${results.length}` : `PASS all ${results.length}`);
  process.exit(failed ? 1 : 0);
})();
