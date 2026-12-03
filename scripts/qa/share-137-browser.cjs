// 1.3.7 browser checks (docs/GOALS_1.3.7.md): two separate actions, the real app in Chromium, a FAKE Supabase behind
// Playwright routes (lib/fake-supabase.cjs): no network, sample users and data only (rule 16).
// SA1 signed out: "שיתוף עם חבר" is shown; its window has the invite message with the app's own link, no email field
// SA2 "copy message" and "copy link" put exactly the preview / the link on the clipboard, and say so; nothing is sent
// SA3 the owner: "חברי הטיול" has the add-to-trip email form; an unknown address is refused, a friend is added with the
//     same server call as before (share_trip with the same arguments), and shows in the list
// SA4 the friend: shares the app too, but has no add-to-trip form (owner only; the server allows only the owner)
// SA5 390px: no sideways scroll in both windows; screenshots light and dark; no page error
// Waits for UI state (rule 6). QA_OUT (default docs/evidence/1.3.7/browser), PORT (default 8237), RUN.
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { richState } = require('./lib/rich-trip.cjs');
const { createFakeSupabase, PROJECT } = require('./lib/fake-supabase.cjs');
const { ROOT, PASS, startServer, newContext, openSettings, signIn, signInAndMove, waitPill } = require('./lib/cloud-owner.cjs');

const OUT = path.resolve(ROOT, process.env.QA_OUT ?? 'docs/evidence/1.3.7/browser');
const SHOTS = process.env.SHOTS !== '0';
const SHOT_DIR = path.join(OUT, 'shots');
fs.mkdirSync(SHOT_DIR, { recursive: true });
const PORT = Number(process.env.PORT ?? 8237);
const results = {};
const pass = (id, ok, detail = {}) => { results[id] = { result: ok ? 'PASS' : 'FAIL', ...detail }; };
const errors = [];
const outside = [];
const shot = async (page, name) => { if (!SHOTS) return; await page.waitForTimeout(450); await page.screenshot({ path: path.join(SHOT_DIR, `${name}.jpg`), type: 'jpeg', quality: 75 }); }; // after the opening animation
const hScroll = (page) => page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
/** A step that cannot run (a button missing before the change) is a FAIL with its reason, not a crash (TDD red). */
async function step(ids, fn) {
  try { await fn(); } catch (e) { for (const id of ids) if (!results[id]) pass(id, false, { error: String(e.message ?? e).split('\n')[0] }); }
}
const clipboard = () => {
  window.__copied = [];
  Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (x) => { window.__copied.push(x); } }, configurable: true });
};

(async () => {
  const { server, base } = await startServer(PORT);
  const browser = await chromium.launch();
  const sb = await createFakeSupabase();
  const { fake } = sb;
  fake.addUser({ email: 'owner-a@example.com', password: PASS, display_name: 'Sample A', status: 'approved' });
  const B = fake.addUser({ email: 'friend-b@example.com', password: PASS, display_name: 'Sample B', status: 'approved' });
  const watch = (name) => (page) => {
    page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
    page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) errors.push(`${name}: ${m.text()}`); });
    page.on('request', (r) => { const u = r.url(); if (!u.startsWith(base) && !u.startsWith(PROJECT) && !/^(data|blob):/.test(u)) outside.push(u); });
  };
  try {
    // ---------- SA1 / SA2: signed out ----------
    for (const scheme of ['light', 'dark']) await step(['SA1', 'SA2', 'SA5a'], async () => {
      const ctx = await newContext(browser, sb, { seed: await richState(), scheme });
      await ctx.addInitScript(clipboard);
      const page = await openSettings(ctx, base, watch(`out-${scheme}`));
      const calls = sb.log.length;
      const shown = await page.isVisible('[data-cloud="share"]');
      const label = (await page.textContent('[data-cloud="share"]')).trim();
      if (!shown) throw new Error('assert: "שיתוף עם חבר" is hidden when signed out');
      await page.click('[data-cloud="share"]');
      await page.waitForSelector('#dlg-cloud-share[open]');
      const text = await page.textContent('#dlg-cloud-share [data-slot="invite-text"]');
      const lines = text.split('\n');
      const email = await page.$('#dlg-cloud-share [name="email"]');
      await shot(page, `share-390-${scheme}`);
      if (scheme === 'light') {
        pass('SA1 signed out: "שיתוף עם חבר" is shown; its window has LATISA and the app\'s own link on its own line, and no email field',
          shown && label === 'שיתוף עם חבר' && /LATISA/.test(text) && lines.includes(base) && !email, { label, text });
        await page.click('#dlg-cloud-share [data-slot="invite-copy-text"]');
        await page.waitForFunction(() => window.__copied.length === 1);
        const s1 = await page.textContent('#dlg-cloud-share [data-slot="invite-status"]');
        await page.click('#dlg-cloud-share [data-slot="invite-copy-link"]');
        await page.waitForFunction(() => window.__copied.length === 2);
        const s2 = await page.textContent('#dlg-cloud-share [data-slot="invite-status"]');
        const copied = await page.evaluate(() => window.__copied);
        pass('SA2 "copy message" copies exactly the preview, "copy link" copies the link; the window says so; nothing sent to the server',
          copied[0] === text && copied[1] === base && /הועתק/.test(s1) && /הועתק/.test(s2) && sb.log.length === calls, { copied, s1, s2, calls: sb.log.slice(calls) });
        pass('SA5a 390px: no sideways scroll in the share window', !(await hScroll(page)));
        await page.setViewportSize({ width: 1440, height: 900 });
        await shot(page, 'share-1440-light');
      }
      await ctx.close();
    });

    // ---------- SA3: the owner adds a friend from "חברי הטיול" ----------
    let tripId; let ctxA;
    await step(['SA3', 'SA5b'], async () => {
    ctxA = await newContext(browser, sb, { seed: await richState() });
    const pageA = await openSettings(ctxA, base, watch('owner'));
    await signInAndMove(pageA, 'owner-a@example.com');
    tripId = await pageA.evaluate(() => JSON.parse(localStorage.getItem('tisa:v1')).activeTripId);
    await pageA.click('[data-cloud="members"]');
    await pageA.waitForSelector('#dlg-cloud-members[open]');
    if (!(await pageA.$('#dlg-cloud-members [data-slot="cloud-add-friend"]'))) throw new Error('assert: no add-to-trip form in "חברי הטיול"');
    await pageA.waitForSelector('#dlg-cloud-members[open] [data-slot="cloud-add-friend"]:not([hidden])');
    await shot(pageA, 'members-owner-390-light');
    await pageA.fill('#dlg-cloud-members [name="email"]', 'nobody@example.com');
    await pageA.click('#dlg-cloud-members [data-form="cloud-share"] [type="submit"]');
    await pageA.waitForFunction(() => document.querySelector('[data-slot="cloud-share-error"]').textContent.length > 0);
    const notFound = await pageA.textContent('[data-slot="cloud-share-error"]');
    const before = sb.log.length;
    await pageA.fill('#dlg-cloud-members [name="email"]', 'friend-b@example.com');
    await pageA.click('#dlg-cloud-members [data-form="cloud-share"] [type="submit"]');
    await pageA.waitForFunction(() => /נוסף|שותף|shared|added/.test(document.querySelector('[data-slot="toast"]').textContent), null, { timeout: 10000 });
    await pageA.waitForFunction(() => /friend-b|Sample B/.test(document.querySelector('[data-slot="cloud-members-list"]').textContent), null, { timeout: 10000 });
    const calls = sb.log.slice(before).filter((x) => x.fn === 'share_trip');
    const member = fake.members.get(tripId)?.get(B) === 'member';
    pass('SA3 the owner: "חברי הטיול" has the email form; an unknown address is refused; the friend is added with one share_trip call and shows in the list',
      /לא נמצא/.test(notFound) && calls.length === 1 && member, { notFound, calls, member });
    pass('SA5b 390px: no sideways scroll in "חברי הטיול"', !(await hScroll(pageA)));
    await pageA.keyboard.press('Escape');
    });

    // ---------- SA4: the friend ----------
    await step(['SA4'], async () => {
    if (!tripId) throw new Error('no shared trip (SA3 did not run)');
    const ctxB = await newContext(browser, sb, {});
    const pageB = await openSettings(ctxB, base, watch('friend'));
    await signIn(pageB, 'friend-b@example.com');
    await pageB.waitForSelector(`[data-slot="cloud-trip-list"] input[value="${tripId}"]`, { timeout: 15000 });
    await pageB.check(`[data-slot="cloud-trip-list"] input[value="${tripId}"]`);
    await pageB.waitForFunction((id) => JSON.parse(localStorage.getItem('tisa:v1')).activeTripId === id, tripId, { timeout: 15000 });
    await waitPill(pageB, 'מסונכרן');
    await pageB.click('[data-cloud="members"]');
    await pageB.waitForFunction(() => document.querySelector('[data-slot="cloud-members-list"]').children.length > 0, null, { timeout: 10000 });
    const formHidden = await pageB.isHidden('#dlg-cloud-members [data-slot="cloud-add-friend"]');
    await pageB.keyboard.press('Escape');
    const shareShown = await pageB.isVisible('[data-cloud="share"]');
    pass('SA4 the friend shares the app too, but has no add-to-trip form (owner only)', formHidden && shareShown, { formHidden, shareShown });
    await ctxB.close();
    });
    await ctxA?.close();
  } finally {
    await browser.close();
    server.kill();
  }
  pass('SA5c no page error and nothing loaded from outside', errors.length === 0 && outside.length === 0, { errors, outside });
  const fail = Object.values(results).filter((r) => r.result === 'FAIL').length;
  const out = { run: process.env.RUN ?? '1', total: Object.keys(results).length, fail, results };
  fs.writeFileSync(path.join(OUT, `share-137${process.env.RUN ? `-run${process.env.RUN}` : ''}.json`), JSON.stringify(out, null, 2));
  for (const [id, r] of Object.entries(results)) console.log(`${r.result} ${id}${r.result === 'FAIL' ? ` ${JSON.stringify(r).slice(0, 400)}` : ''}`);
  console.log(`${out.total - fail}/${out.total} pass`);
  process.exit(fail ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
