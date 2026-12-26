// 1.6.5 (owner, 2026-12-11): the welcome screen paints with the page, not after the whole app has loaded.
// PageSpeed mobile on 1.6.4: LCP 5.1 s, the LCP element is the welcome lead text (.ob-lead), built only by
// onboarding-view.js after every module and data file arrived. 1.3.9 had no welcome screen and its static home showed at once.
// Fix: the same welcome markup ships in index.html; theme-boot.js already decides before the first paint; the app adopts it.
// Design, texts, motion and behaviour stay the same. Written before the code (TDD).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readText } from './helpers.js';

const html = readText('index.html');
const he = JSON.parse(readText('locales/he.json'));
const section = () => {
  const m = /<section class="ob" id="onboarding"[^>]*>[\s\S]*?<\/section>/.exec(html);
  assert.ok(m, 'the onboarding section is in index.html');
  return m[0];
};

test('F165-1: index.html carries the welcome screen inside the onboarding section, with every text keyed to he.json', () => {
  const s = section();
  const onboardingView = readText('src/js/onboarding-view.js');
  assert.match(s, /<div class="ob-wrap" data-slot="ob-wrap" data-ob-static>/);
  const keys = ['title', 'lead', 'q', 'start', 'tour', 'skip'];
  for (const k of keys) {
    const key = `ob.welcome.${k}`;
    const m = new RegExp(`data-i18n="${key.replace(/\./g, '\\.')}"[^>]*>([^<]*)<`).exec(s);
    assert.ok(m, `${key} is in the static welcome`);
    assert.equal(m[1], he[key], `${key} matches he.json`);
  }
  for (const a of ['start', 'tour-first', 'skip-all', 'theme']) assert.match(s, new RegExp(`data-ob="${a}"`), `button ${a}`);
  assert.match(s, /<p class="ob-lead"/);
  assert.match(s, /<h2 class="ob-title" id="ob-title"/);
  assert.match(onboardingView, /el\('h2', \{ class: 'ob-title'/);
  assert.doesNotMatch(onboardingView, /el\('h1', \{ class: 'ob-title'/);
  assert.match(s, /<div class="ob-mascot" aria-hidden="true">/);
});

test('F165-2: the section is no longer hidden by the attribute; CSS hides it for anyone theme-boot did not mark', () => {
  const open = /<section class="ob" id="onboarding"[^>]*>/.exec(html)[0];
  assert.doesNotMatch(open, /\shidden[\s>]/);
  const css = readText('src/css/onboarding-142.css');
  assert.match(css, /html:not\(\[data-onboarding\]\) \.ob \{ display: none; \}/);
  assert.match(css, /\.ob\[hidden\] \{ display: none; \}/, 'the hidden attribute still closes it');
});

test('F165-3: theme-boot.js marks the welcome photo before the first paint, only for a new install', () => {
  const boot = readText('src/js/theme-boot.js');
  assert.match(boot, /if \(onboarding\) \{[^}]*setAttribute\('data-onboarding', 'open'\);[^}]*setAttribute\('data-ob-bg', 'home'\);[^}]*\}/);
});

test('F165-4: onboarding-view.js adopts the static mascot once (its entrance is not restarted) and rebuilds the rest', () => {
  const v = readText('src/js/onboarding-view.js');
  assert.match(v, /wrap\.hasAttribute\('data-ob-static'\)/);
  assert.match(v, /wrap\.removeAttribute\('data-ob-static'\)/);
  assert.match(v, /if \(staticMascot && screen === 'welcome'\)/);
});

test('F165-5: the version rose to 1.6.5 in all three places (now 1.9.12, pinned by R177-5) (rule 18)', () => {
  assert.equal(JSON.parse(readText('package.json')).version, '1.9.12');
  assert.equal(JSON.parse(readText('config/app.config.json')).appVersion, '1.9.12');
  assert.match(readText('sw.js'), /const VERSION = '1\.9\.12';/);
});
