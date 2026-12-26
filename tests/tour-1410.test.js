// 1.4.10 (owner, 2026-12-09, final plan section 3-4): the tour explains each card truly, adds "סיכום הטיול" as card 4 of 5,
// and the small progress plane flies in a gentle 4px arc between the gems and hovers 2px every 6 s at rest.
// The opening plane is unchanged. prefers-reduced-motion stops it all. No new plane or character.
// Written before the change (rule 12): every test here ran and failed on an assertion first.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readText, readJson } from './helpers.js';

const view = readText('src/js/onboarding-view.js');
const css = readText('src/css/onboarding-142.css');
const he = readJson('locales/he.json');
const en = readJson('locales/en.json');
const rule = (sel) => { const i = css.indexOf(`${sel} {`); assert.ok(i >= 0, `${sel} rule`); return css.slice(i, css.indexOf('}', i) + 1); };

test('T1410-1 the tour has 5 cards, "סיכום הטיול" is the 4th, with the summary icon', () => {
  const tour = view.slice(view.indexOf('const TOUR = ['), view.indexOf('];', view.indexOf('const TOUR = [')));
  const keys = [...tour.matchAll(/key: '([a-z]+)', icon: '([a-z-]+)'/g)].map((m) => `${m[1]}:${m[2]}`);
  assert.deepEqual(keys, ['intro:i-plane', 'transfers:i-plane', 'lists:i-list', 'info:i-sos', 'summary:i-summary', 'talk:i-mic']);
  assert.match(readText('assets/icons.svg'), /<symbol id="i-summary"/);
});

test('T1410-2 the approved Hebrew texts, word for word', () => {
  assert.equal(he['ob.tour.talk.text'], 'ביקורת גבולות: משפטים באנגלית והצגת הכרטיס, הזמנת המלון וה-TDAC. נימוס בתאית: ברכות, מסעדה, מונית ומלון, וגם כללי התנהגות. אפשר להקליט כל משפט בקול שלכם ולהשמיע אותו, גם בלי אינטרנט.');
  assert.equal(he['ob.tour.summary.title'], 'סיכום הטיול');
  assert.equal(he['ob.tour.summary.text'], 'הימים, היעדים שכבר הגעתם אליהם, ההוצאות מול התקציב, ומצגת מהתמונות שבחרתם. נמצא בכלים.');
  assert.equal(he['ob.tour.lists.text'], 'צ\'ק ליסט לפני הטיסה, מזוודה חכמה ומשקל התיקים, עם סימון של מה שכבר מוכן.');
  assert.equal(he['ob.tour.transfers.text'], 'טיסות, מעבורות, אוטובוסים ומוניות במקום אחד, עם צילום של הכרטיס או ההזמנה ותזכורת צ\'ק-אין בתוך האפליקציה.');
  assert.equal(he['ob.tour.info.text'], 'מספרי חירום מאומתים וחיוג בלחיצה, שגרירות, בית חב"ד ובתי חולים לפי יעד. עובד גם בלי אינטרנט.');
  for (const k of ['talk', 'lists', 'transfers', 'summary', 'info']) assert.ok(en[`ob.tour.${k}.title`] && en[`ob.tour.${k}.text`], `en ${k}`);
});

test('T1410-3 the plane flies in a 4px arc during the 560 ms flight, and only then', () => {
  assert.match(css, /@keyframes ob-arc \{ 0% \{ transform: translateY\(0\)[^\n]*50% \{ transform: translateY\(-4px\)[^\n]*100% \{ transform: translateY\(0\)/);
  assert.match(rule('.ob-fly.flying svg'), /animation: ob-arc 560ms/);
  assert.match(rule('.ob-fly'), /transition: transform 560ms/, 'the move between gems keeps its 560 ms');
});

test('T1410-4 at rest the plane hovers 2px every 6 s', () => {
  assert.match(css, /@keyframes ob-hover \{ 0%, 100% \{ transform: translateY\(0\)[^\n]*50% \{ transform: translateY\(-2px\)/);
  assert.match(rule('.ob-fly:not(.flying) svg'), /animation: ob-hover 6s ease-in-out infinite/);
});

test('T1410-5 reduced motion: the arc and the hover stop', () => {
  const red = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
  assert.match(red, /\.ob-fly svg[^{]*\{[^}]*animation: none !important/);
});

test('T1410-6 no new plane or character, the opening plane is unchanged', () => {
  assert.equal((view.match(/plane\(\)/g) ?? []).length, 2, 'plane() is used twice (opening + progress), as before');
  assert.match(css, /@keyframes ob-enter \{ from \{ transform: translate\(140px, -40px\) rotate\(-38deg\) scale\(\.6\); opacity: 0; \} to \{ transform: rotate\(-38deg\); opacity: 1; \} \}/);
  assert.match(css, /@keyframes ob-float \{ 0%, 100% \{ transform: translateY\(0\) rotate\(-38deg\) rotateX\(0deg\); \} 50% \{ transform: translateY\(-5px\) rotate\(-36deg\) rotateX\(14deg\); \} \}/);
});

test('T1410-7 the version rose from 1.4.9 (now 1.9.10, pinned by R177-5) in all three places (rule 18)', () => {
  assert.equal(readJson('package.json').version, '1.9.10');
  assert.equal(readJson('config/app.config.json').appVersion, '1.9.10');
  assert.match(readText('sw.js'), /const VERSION = '1\.9\.10';/);
});
