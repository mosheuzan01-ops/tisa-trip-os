// 1.4.2 (owner decision): a new install opens the onboarding flow before the home screen. Older browser scripts were
// written for a fresh install that lands on the app at once. They pass through the flow the way a user can:
// "דילוג, ישר לאפליקציה" (skip all). That keeps the new trip as a fresh install leaves it: no dates, no stops,
// no budget. Scripts that seed tisa:v1 before the app loads never see the flow (an existing user), so they don't
// need this. Waits for UI state, not fixed sleeps (rule 6).

/** If the onboarding flow is open, skip it and wait for the app behind it. Skipping lands on home, so pass the screen
 *  the script opened (route, e.g. 'money') to go back to it. Returns true when the flow was open. */
async function skipOnboarding(page, route = null) {
  await page.waitForFunction(() => document.querySelector('[data-slot="version-app"]')?.textContent.trim());
  const open = await page.evaluate(() => document.documentElement.dataset.onboarding === 'open');
  if (!open) return false;
  await page.click('#onboarding [data-ob="skip-all"]');
  await page.waitForFunction(() => !document.documentElement.dataset.onboarding && document.querySelector('#onboarding').hidden);
  if (route && route !== 'home') {
    await page.evaluate((r) => { location.hash = `#/${r}`; }, route);
    await page.waitForFunction((r) => document.querySelector(`#panel-${r}`) && !document.querySelector(`#panel-${r}`).hidden, route);
  }
  return true;
}

/** For scripts that open many pages in one browser context: every time the flow opens in this context (a fresh start,
 *  or "מחיקת כל הנתונים"), tap "דילוג, ישר לאפליקציה" for the user and go back to the screen the address asked for. */
async function autoSkipOnboarding(ctx) {
  await ctx.addInitScript(() => {
    const asked = location.hash;
    const skip = () => {
      const html = document.documentElement;
      const btn = document.querySelector('#onboarding:not([hidden]) [data-ob="skip-all"]');
      if (html.dataset.onboarding !== 'open' || !btn) return;
      const want = /^#\/[a-z-]+$/.test(asked) ? asked : null;
      btn.click();
      if (want && location.hash !== want) location.hash = want;
    };
    new MutationObserver(skip).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['hidden', 'data-onboarding'] });
  });
}

module.exports = { skipOnboarding, autoSkipOnboarding };
