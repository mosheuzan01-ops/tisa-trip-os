// Runs before first paint (classic script in <head>) so the page never flashes the wrong theme.
// Reads settings.theme from the data key (config.storageKeyPrefix + 'v1'); falls back to the Stage 1 key 'tisa:theme'.
// 1.4.2 (owner 2026-12-07): a new install, or a flow still on its welcome screen ("delete all data"), opens the first-run
// setup BEFORE the home screen. data-onboarding hides the app (onboarding-142.css) until onboarding-view.js decides,
// so home never flashes first. Same rule as core/onboarding.js shouldShow. Not for an account e-mail return.
(function () {
  var theme = null;
  var onboarding = false;
  try {
    var raw = localStorage.getItem('tisa:v1');
    var data = JSON.parse(raw || 'null');
    theme = data && data.settings ? data.settings.theme : null;
    if (!theme && !data) theme = localStorage.getItem('tisa:theme');
    var ob = data && data.settings ? data.settings.onboarding : null;
    onboarding = raw === null ? !localStorage.getItem('tisa:trip') : !!(ob && ob.status === 'new');
    if (/access_token=|type=(recovery|signup|invite|magiclink)/.test(String(location.hash))) onboarding = false;
  } catch (e) { onboarding = false; /* storage blocked or unreadable: fall back to the device setting */ }
  // 1.6.5: and the welcome photo, so the static welcome in index.html paints with its own background from the start.
  if (onboarding) { document.documentElement.setAttribute('data-onboarding', 'open'); document.documentElement.setAttribute('data-ob-bg', 'home'); }
  if (theme !== 'light' && theme !== 'dark') {
    theme = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  document.documentElement.setAttribute('data-theme', theme);
})();
