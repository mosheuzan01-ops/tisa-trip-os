// 1.7.6: "who brings what", a list on the lists screen shared with the trip members. Sample data only (rule 16): the
// rich sample trip (two people), and a FAKE Supabase behind Playwright routes for the two-phone check
// (lib/fake-supabase.cjs): no network.
// BR1 phone 390 light and dark, and 1440: the empty card says what the list is; "הוספה" opens the dialog, whose "who"
//     list is "עוד לא נקבע" plus the active participants; saving draws the item with "עוד לא נקבע"; editing to a
//     participant shows their name; a tick marks it packed and the count says so; the personal checklist is unchanged;
//     nothing scrolls sideways
// BR2 an empty name is refused with a message, and the field is marked
// BR3 delete asks first (focus on cancel), and deletes only after yes
// BR4 two phones: owner A (signed in, trip moved to the account) adds an item and adds friend B to the trip; B opens the
//     trip and sees the item; B takes it and packs it, syncs; A syncs and sees B's name and the tick. A's personal
//     checklist never reaches B.
// BR5 no console errors and no outside requests; screenshots to QA_OUT
// Waits for UI state, not fixed sleeps (rule 6). Usage: QA_OUT=<dir> RUN=<n> node scripts/qa/bring-176-browser.cjs
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { richState } = require('./lib/rich-trip.cjs');
const { createFakeSupabase, PROJECT } = require('./lib/fake-supabase.cjs');
const { PASS, startServer, newContext, openSettings, signIn, signInAndMove, waitPill } = require('./lib/cloud-owner.cjs');
const { autoSkipOnboarding } = require('./lib/onboarding-done.cjs');

const OUT = process.env.QA_OUT || '/tmp/bring-176';
const RUN = process.env.RUN || '1';
const SHOTS = process.env.SHOTS !== '0';
const PORT = 8600 + Number(RUN);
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

(async () => {
  const { server, base } = await startServer(PORT);
  BASE = base;
  const browser = await chromium.launch();
  const errors = [];
  const outside = [];
  try {
    for (const [scheme, width] of [['light', 390], ['dark', 390], ['light', 1440]]) {
      const ctx = await browser.newContext({ viewport: { width, height: width > 1000 ? 900 : 844 }, colorScheme: scheme, locale: 'he-IL', serviceWorkers: 'block' });
      await autoSkipOnboarding(ctx);
      const seed = JSON.stringify(await richState());
      await ctx.addInitScript((x) => { if (!localStorage.getItem('tisa:v1')) localStorage.setItem('tisa:v1', x); }, seed);
      const page = await ctx.newPage();
      watch(errors, outside)(page);
      await page.goto(`${BASE}#/checklist`);
      await page.waitForFunction(() => document.querySelector('[data-slot="version-app"]')?.textContent.trim());
      await page.waitForSelector('#panel-checklist:not([hidden])');
      const before = (await tripOf(page)).checklist;
      const empty = await page.isVisible('[data-slot="bring-empty"]') && await page.isHidden('[data-slot="bring-box"]');
      if (SHOTS) {
        await page.evaluate(() => document.querySelector('[data-slot="bring-card"]').scrollIntoView({ block: 'start' }));
        await page.screenshot({ path: path.join(OUT, `bring-empty-${scheme}-${width}.png`) });
      }
      await page.click('[data-action="bring-add"]');
      await page.waitForSelector('#dlg-bring[open]');
      const opts = await page.$$eval('#dlg-bring [name="who"] option', (os) => os.map((o) => o.textContent));
      await page.click('#dlg-bring [data-close]');
      await page.waitForFunction(() => !document.querySelector('#dlg-bring').open);
      await addItem(page, 'רמקול לדוגמה');
      const r1 = await rows(page);
      await page.click('[data-action="bring-edit"]');
      await page.waitForSelector('#dlg-bring[open]');
      await page.selectOption('#dlg-bring [name="who"]', { label: 'חבר ב' });
      await page.click('#dlg-bring [type="submit"]');
      await page.waitForFunction(() => !document.querySelector('#dlg-bring').open);
      await page.check('[data-slot="bring-list"] input[data-action="bring-toggle"]');
      await page.waitForFunction(() => document.querySelector('[data-slot="bring-list"] li.is-done'));
      const r2 = await rows(page);
      const count = await page.textContent('[data-slot="bring-count"]');
      const trip = await tripOf(page);
      const side = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      check(`BR1 ${scheme} ${width} add, assign, pack`, empty && JSON.stringify(opts) === '["עוד לא נקבע","חבר א","חבר ב"]'
        && JSON.stringify(r1) === JSON.stringify([{ name: 'רמקול לדוגמה', who: 'עוד לא נקבע', done: false }])
        && JSON.stringify(r2) === JSON.stringify([{ name: 'רמקול לדוגמה', who: 'חבר ב', done: true }])
        && count === '1 מתוך 1 ארוזים' && trip.bring.length === 1 && trip.bring[0].who === 'rich-p2' && trip.bring[0].done === true
        && JSON.stringify(trip.checklist) === JSON.stringify(before) && side <= 0,
      `empty ${empty}, options ${JSON.stringify(opts)}, ${JSON.stringify(r1)} -> ${JSON.stringify(r2)}, "${count}", sideways ${side}`);
      if (SHOTS) {
        await addItem(page, 'מטען נייד לדוגמה');
        await page.evaluate(() => document.querySelector('[data-slot="bring-card"]').scrollIntoView({ block: 'start' }));
        await page.screenshot({ path: path.join(OUT, `bring-list-${scheme}-${width}.png`) });
      }
      if (scheme === 'light' && width === 390) {
        await page.click('[data-action="bring-add"]');
        await page.waitForSelector('#dlg-bring[open]');
        await page.click('#dlg-bring [type="submit"]');
        await page.waitForFunction(() => document.querySelector('#bring-error').textContent.trim());
        const err = await page.evaluate(() => ({ text: document.querySelector('#bring-error').textContent, invalid: document.querySelector('#dlg-bring [name="name"]').getAttribute('aria-invalid'), open: document.querySelector('#dlg-bring').open }));
        if (SHOTS) await page.screenshot({ path: path.join(OUT, 'bring-dialog-error-light-390.png') });
        check('BR2 empty name refused', err.text === 'כתבו מה צריך להביא.' && err.invalid === 'true' && err.open, JSON.stringify(err));
        await page.click('#dlg-bring [data-close]');
        await page.waitForFunction(() => !document.querySelector('#dlg-bring').open);
        const n0 = (await tripOf(page)).bring.length;
        await page.click('[data-action="bring-delete"]');
        await page.waitForSelector('#dlg-list-confirm[open]');
        const safe = await page.evaluate(() => document.activeElement?.hasAttribute('data-close'));
        const n1 = (await tripOf(page)).bring.length;
        await page.click('[data-action="list-confirm-yes"]');
        await page.waitForFunction(() => !document.querySelector('#dlg-list-confirm').open);
        const n2 = (await tripOf(page)).bring.length;
        check('BR3 delete asks first, deletes after yes', safe && n1 === n0 && n2 === n0 - 1, `focus on cancel ${safe}, ${n0} -> ${n1} -> ${n2}`);
      }
      await ctx.close();
    }

    // ---------------- BR4 two phones ----------------
    const sb = await createFakeSupabase();
    sb.fake.addUser({ email: 'owner-a@example.com', password: PASS, display_name: 'Sample A', status: 'approved' });
    sb.fake.addUser({ email: 'friend-b@example.com', password: PASS, display_name: 'Sample B', status: 'approved' });
    const ctxA = await newContext(browser, sb, { seed: await richState() });
    const pageA = await openSettings(ctxA, base, watch(errors, outside));
    await signInAndMove(pageA, 'owner-a@example.com');
    const tripId = await pageA.evaluate(() => JSON.parse(localStorage.getItem('tisa:v1')).activeTripId);
    await goLists(pageA);
    await addItem(pageA, 'ערכת עזרה ראשונה לדוגמה');
    await goSettings(pageA);
    await pageA.click('[data-cloud="sync-now"]');
    await waitPill(pageA, 'מסונכרן');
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
    await pageB.waitForSelector('[data-slot="bring-list"] li');
    const seenB = await rows(pageB);
    const tB = await tripOf(pageB);
    await pageB.click('[data-action="bring-edit"]');
    await pageB.waitForSelector('#dlg-bring[open]');
    await pageB.selectOption('#dlg-bring [name="who"]', { label: 'חבר ב' });
    await pageB.click('#dlg-bring [type="submit"]');
    await pageB.waitForFunction(() => !document.querySelector('#dlg-bring').open);
    await pageB.check('[data-slot="bring-list"] input[data-action="bring-toggle"]');
    await pageB.waitForFunction(() => document.querySelector('[data-slot="bring-list"] li.is-done'));
    if (SHOTS) {
      await pageB.evaluate(() => document.querySelector('[data-slot="bring-card"]').scrollIntoView({ block: 'start' }));
      await pageB.screenshot({ path: path.join(OUT, 'bring-friend-b-light-390.png') });
    }
    await goSettings(pageB);
    await pageB.click('[data-cloud="sync-now"]');
    await waitPill(pageB, 'מסונכרן');
    await pageA.click('[data-cloud="sync-now"]');
    await waitPill(pageA, 'מסונכרן');
    await pageA.waitForFunction(() => { const s = JSON.parse(localStorage.getItem('tisa:v1')); return s.trips[s.activeTripId].bring?.[0]?.done === true; }, null, { timeout: 15000 });
    await goLists(pageA);
    const seenA = await rows(pageA);
    const tA = await tripOf(pageA);
    if (SHOTS) {
      await pageA.evaluate(() => document.querySelector('[data-slot="bring-card"]').scrollIntoView({ block: 'start' }));
      await pageA.screenshot({ path: path.join(OUT, 'bring-owner-a-after-sync-light-390.png') });
    }
    check('BR4 two phones share one list; the checklist stays personal',
      JSON.stringify(seenB) === JSON.stringify([{ name: 'ערכת עזרה ראשונה לדוגמה', who: 'עוד לא נקבע', done: false }])
      && JSON.stringify(seenA) === JSON.stringify([{ name: 'ערכת עזרה ראשונה לדוגמה', who: 'חבר ב', done: true }])
      && tA.checklist.length > 0 && tB.checklist.length === 0,
    `B saw ${JSON.stringify(seenB)}, A now ${JSON.stringify(seenA)}, checklist A ${tA.checklist.length} B ${tB.checklist.length}`);
    await ctxA.close(); await ctxB.close();

    check('BR5 no console errors, nothing outside', errors.length === 0 && outside.length === 0, [...errors, ...outside].slice(0, 3).join(' | ') || 'none');
  } finally {
    await browser.close(); server.kill();
  }
  const failed = results.filter((r) => !r.ok).length;
  fs.writeFileSync(path.join(OUT, `run${RUN}.txt`), results.map((r) => `${r.ok ? 'PASS' : 'FAIL'} ${r.id}`).join('\n') + '\n');
  console.log(failed ? `FAIL ${failed}/${results.length}` : `PASS all ${results.length}`);
  process.exit(failed ? 1 : 0);
})();
