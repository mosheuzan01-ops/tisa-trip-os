// 1.3.0: design refresh (owner decisions, 2026-11-28). Platinum and gold stay the brand; a second colour per theme
// (light: sea teal #2BB3A3 as a fill under dark text, #1A6F65 for text, icons and lines; dark: orange #E8833A);
// home: platinum mist (light) / gold texture (dark); route: Flight Board with Hebrew column heads; budget: gold ring,
// Swiss Quiet, the screen is called "תקציב"; lists: travel journal (no new font); tools: the same language.
// The platinum pass must stay visually identical (pixels, styles, tokens: scripts/qa/design-130-browser.cjs; the
// static half is here). No change to stored data, ids or keys.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { ROOT, readText, readJson, listFiles } from './helpers.js';
import { contrastRatio, parseThemes } from '../src/js/core/contrast.js';

const CSS = 'src/css/design-130.css';
const css = () => (existsSync(join(ROOT, CSS)) ? readText(CSS) : '');
const themes = () => parseThemes(readText('src/css/tokens.css'));
const strip = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '');
const rulesOf = (text) => [...strip(text).matchAll(/([^{}]*)\{([^{}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2] }));

// The four backgrounds: the owner's own Meta AI images, kept byte for byte (their metadata says how they were made).
const BG = {
  'assets/bg/home-light-mist.webp': '83c89dce11dd7ac806bf8097c761e0c4810b6aaa2f569bdad90531bc350bcbbc',
  'assets/bg/home-dark-gold.webp': '5af42e84f31d52d53b662f31bbef00a3202cb54d1ccad25add0ad9012d061d72',
  'assets/bg/route-light-sea.webp': '0349b8c88c5111d675a59fca3730532475c1aaeae36416e3b4fe59a3e87109f2',
  'assets/bg/route-dark-storm.webp': '1c28757153bfddde610cfe38ac97d3df1d79d99ed0598f150ef1275ff27d82a4',
  // 1.3.2 (owner, 2026-11-29): the light home background, the owner's own image, byte for byte
  'assets/bg/home-light-beach.webp': 'd0b0fc1cc72919632004d35534d943249d5d695a7cce75a7d68b4594c0aa7603',
  // 1.3.3 (owner, 2026-11-30): dark home and dark tools, the owner's own images, byte for byte
  'assets/bg/home-dark-sunset.webp': '0b449c4c40fd9d572c8c23a039e7d50872b46bcd30d770e3bd76ce54fe4dec50',
  'assets/bg/tools-dark-lagoon.webp': '131eeed158f91320a743e8e35987ea34ffda5b0e652edd27e0847da5f2619311',
};

test('D13-1: the second colour is a token in both themes, with the owner values', () => {
  const { light, dark } = themes();
  assert.equal(light['--accent-2'], '#2BB3A3');
  assert.equal(light['--accent-2-ink'], '#1A6F65');
  assert.equal(dark['--accent-2'], '#E8833A');
  assert.ok(light['--on-accent-2'] && dark['--on-accent-2'] && dark['--accent-2-ink'], 'on-accent-2 and accent-2-ink in both themes');
});

test('D13-2: contrast of the second colour: text colour on every page surface, and the ink on the fill (AA)', () => {
  for (const [name, t] of Object.entries(themes())) {
    assert.ok(t['--accent-2'] && t['--accent-2-ink'] && t['--on-accent-2'], `${name}: --accent-2, --accent-2-ink, --on-accent-2 defined`);
    for (const bg of ['--bg', '--surface', '--surface-2']) {
      assert.ok(contrastRatio(t['--accent-2-ink'], t[bg]) >= 4.5, `${name} --accent-2-ink on ${bg}: ${contrastRatio(t['--accent-2-ink'], t[bg]).toFixed(2)}`);
    }
    assert.ok(contrastRatio(t['--on-accent-2'], t['--accent-2']) >= 4.5, `${name} --on-accent-2 on --accent-2`);
    // white fails on both fills (2.60 and 2.71), so the ink on a fill is always the dark token
    assert.ok(contrastRatio('#FFFFFF', t['--accent-2']) < 4.5, `${name}: white on the fill would fail; keep --on-accent-2 dark`);
  }
  const { light } = themes();
  assert.ok(contrastRatio(light['--accent-2'], light['--bg']) < 3, 'light teal itself is a fill only (2.31 on the page)');
});

test('D13-3: every rule that fills with the second colour sets the dark ink, never white', () => {
  const bad = [];
  for (const { sel, body } of rulesOf(css())) {
    if (/background(-color)?\s*:[^;]*var\(--accent-2\)/.test(body) && !/(^|;)\s*color\s*:\s*var\(--on-accent-2\)/.test(body)) bad.push(sel);
    if (/(^|;)\s*color\s*:\s*var\(--accent-2\)/.test(body) && /\[data-theme="light"\]/.test(sel)) bad.push(`${sel} (light teal as text)`);
  }
  assert.ok(css().length > 0, `${CSS} exists`);
  assert.deepEqual(bad, []);
});

test('D13-4: the pass is out of reach of the new CSS, and its own rules and tokens are byte for byte the base ones', () => {
  const base = JSON.parse(readFileSync(join(ROOT, 'docs/evidence/1.3.0/pass-baseline/static.json'), 'utf8'));
  assert.ok(css().length > 0, `${CSS} exists`);
  assert.doesNotMatch(strip(css()), /\.pass\b|pass-inner|\.face\b|\.metal\b/, 'design-130.css never names the pass or its parts');
  const now = [];
  for (const f of ['src/css/tokens.css', 'src/css/main.css', 'src/css/design.css']) {
    for (const r of rulesOf(readText(f))) if (/\.pass\b/.test(r.sel)) now.push({ file: f, rule: (`${r.sel} {${r.body}}`).replace(/\s+/g, ' ') });
  }
  assert.deepEqual(now, base.rules, 'rules that select the pass are unchanged');
  const t = themes(); const pick = (o) => Object.fromEntries(Object.entries(o).filter(([k]) => /^--(m|metal|pass|gold)-/.test(k)));
  assert.deepEqual({ light: pick(t.light), dark: pick(t.dark) }, base.tokens, '--m-*, --metal-*, --pass-*, --gold-* unchanged');
});

test('D13-5: "כסף" becomes "תקציב" only in the approved strings; ids, route and keys stay', () => {
  const he = readJson('locales/he.json'); const en = readJson('locales/en.json'); const html = readText('index.html');
  assert.equal(he['screen.money'], 'תקציב');
  assert.equal(he['money.title'], 'תקציב');
  assert.equal(he['ast.money.title'], 'התקציב');
  assert.equal(en['money.title'], 'Budget');
  assert.equal(en['screen.money'], 'Budget');
  for (const [where, text] of [['he.json', JSON.stringify(he)], ['index.html', html]]) assert.doesNotMatch(text, /מסך הכסף/, `${where}: "מסך הכסף" is now "מסך התקציב"`);
  assert.match(html, /<h2 class="display" data-i18n="money\.title">תקציב<\/h2>/);
  // kept on purpose: here "money" is the right word
  assert.equal(he['list.group.money'], 'כסף ותשלום');
  assert.match(html, /כמה כסף יש לך לחופשה\?/);
  assert.match(html, /id="panel-money"/);
  assert.match(html, /aria-controls="panel-money"/);
  assert.match(readText('src/js/app.js'), /money/);
  for (const k of ['money.title', 'screen.money', 'ast.money.title']) assert.ok(k in he && k in en, `key ${k} kept`);
});

test('D13-17: page headings use one home H1 while screen H2 titles retain display styling', () => {
  const html = readText('index.html');
  assert.equal([...html.matchAll(/<h1\b/g)].length, 1);
  assert.match(html, /<h1 class="display" data-slot="country"><\/h1>/);
  assert.match(html, /<h2 class="display" id="info-title"/);
  assert.match(html, /<h2 class="display" data-i18n="money\.title"/);
  assert.match(html, /<h2 class="soon-title"/);
  assert.match(html, /<h2 class="ob-title"/);
  const design = readText('src/css/design.css');
  const displayRule = rulesOf(design).find(({ sel, body }) => sel.includes('.panel h2') && /font-size\s*:/.test(body));
  assert.ok(displayRule);
  assert.match(displayRule.sel, /:not\([^)]*\.display/);
  assert.match(displayRule.sel, /:not\([^)]*\.soon-title/);
  const soonTitleRule = rulesOf(design).find(({ sel }) => sel === 'html[data-theme] .panel .soon-title');
  assert.ok(soonTitleRule);
  assert.match(soonTitleRule.body, /font-family:\s*var\(--font-sans\)/);
  assert.match(soonTitleRule.body, /font-size:\s*var\(--text-h2\)/);
  assert.match(soonTitleRule.body, /font-weight:\s*800/);
  assert.match(soonTitleRule.body, /line-height:\s*1\.6/);
});

test('D13-6: the four backgrounds are local files, byte for byte the owner originals (metadata kept), precached, credited', () => {
  const sw = readText('sw.js'); const credits = readText('CREDITS.md'); const all = css();
  for (const [file, hash] of Object.entries(BG)) {
    assert.ok(existsSync(join(ROOT, file)), `${file} exists`);
    const buf = readFileSync(join(ROOT, file));
    assert.equal(createHash('sha256').update(buf).digest('hex'), hash, `${file} is the original, not re-encoded`);
    assert.match(buf.toString('latin1'), /trainedAlgorithmicMedia/, `${file} keeps its XMP (made with AI)`);
    assert.ok(buf.length < 450 * 1024, `${file} stays small`);
    assert.match(sw, new RegExp(`'\\./${file.replace(/[./]/g, (c) => `\\${c}`)}'`), `${file} is precached`);
    assert.ok(credits.includes(file.split('/').pop()), `${file} is in CREDITS.md`);
    assert.ok(all.includes(`../../${file}`), `${file} is used by design-130.css`);
  }
  assert.match(credits, /Meta AI/);
  // nothing else: no other image file in any stylesheet, no outside address
  for (const file of listFiles('src', ['.css'])) {
    const urls = [...readText(file).matchAll(/url\("?([^")]+\.(?:webp|jpe?g|png|avif))/gi)].map((m) => m[1]);
    // 1.4.7 (owner, 2026-12-08): plus the night sky and the mist of the dark budget (pinned in tests/bg-147.test.js B-1)
    const NEW_147 = ['assets/bg/budget-dark-night.webp', 'assets/bg/budget-dark-mist.webp'];
    // 1.4.8 (owner, 2026-12-08): plus the two cloud layers of the light home window (pinned in tests/window-148.test.js W-1)
    NEW_147.push('assets/bg/home-light-clouds-far.webp', 'assets/bg/home-light-clouds-near.webp');
    // 1.5.1 (owner, 2026-12-09): plus the three see-through layers of the dark home sea (pinned in tests/sea-151.test.js S151-1)
    NEW_147.push('assets/bg/home-dark-waves-far.webp', 'assets/bg/home-dark-waves-near.webp', 'assets/bg/home-dark-glints.webp');
    for (const u of urls) assert.ok([...Object.keys(BG), ...NEW_147].some((b) => u === `../../${b}`), `${file}: ${u} is not one of the approved backgrounds`);
  }
  assert.doesNotMatch(all, /https?:\/\//);
});

test('D13-7: route: the Flight Board column heads are Hebrew (English only when the app is in English)', () => {
  const c = strip(css());
  assert.match(c, /\.stops-head::before\s*\{[^}]*content:\s*"מס׳ · יעד · תאריכים · סטטוס"/);
  assert.match(c, /:lang\(en\)[^{]*\.stops-head::before\s*\{[^}]*content:\s*"NO\. · DESTINATION · DATES · STATUS"/);
  assert.match(c, /\.stops-head\s*\{[^}]*direction:\s*rtl/);
});

test('D13-8: design-130.css loads last, is precached, and has no text under 14px', () => {
  const html = readText('index.html');
  assert.ok(html.indexOf('src/css/design-130.css') > html.indexOf('src/css/design.css'), 'design-130.css after design.css');
  assert.match(readText('sw.js'), /'\.\/src\/css\/design-130\.css'/);
  const small = [];
  for (const { sel, body } of rulesOf(css())) for (const d of body.split(';').filter((x) => /\bfont(-size)?\s*:/.test(x))) {
    const size = d.replace(/\/[^\s;]+/, '').match(/(?<![\w.-])(\.\d+|\d+(?:\.\d+)?)(rem|px)\b/);
    if (size && (size[2] === 'rem' ? Number(size[1]) * 16 : Number(size[1])) < 14) small.push(`${sel.slice(-60)}: ${d.trim()}`);
  }
  assert.deepEqual(small, []);
});

// 1.3.1: the exact version is pinned by tests/qa-fix-131.test.js (Q4); here, 1.3.0 or later, the same in all three places
test('D13-9: version 1.3.0 or later in package.json, config and the service worker', () => {
  const v = readJson('package.json').version;
  assert.match(v, /^1\.(3\.\d+|[4-9]\d*\.\d+)$|^[2-9]\d*\.\d+\.\d+$/);
  assert.equal(readJson('config/app.config.json').appVersion, v);
  assert.match(readText('sw.js'), new RegExp(`const VERSION = '${v.replaceAll('.', '\\.')}';`));
});

test('D13-10: storage keys and the data layer are untouched by the redesign', () => {
  const storage = readText('src/js/core/storage.js');
  assert.match(storage, /tisa:v1/);
  assert.ok(css().length > 0, `${CSS} exists`);
  for (const text of [css(), readText('src/css/tokens.css')]) assert.doesNotMatch(text, /localStorage|tisa:v1/);
});

test('D13-11: every one of the five screens has its background image (owner decision, 2026-11-28)', () => {
  const c = strip(css());
  const want = { home: 'home-light-beach', itinerary: 'route-light-sea', money: 'home-light-mist', checklist: 'route-light-sea', tools: 'home-light-mist' };
  // 1.3.3 (owner, 2026-11-30): dark home = home-dark-sunset, dark tools = tools-dark-lagoon (tests/qa-133.test.js)
  const dark = { home: 'home-dark-sunset', itinerary: 'route-dark-storm', money: 'home-dark-gold', checklist: 'route-dark-storm', tools: 'tools-dark-lagoon' };
  for (const [panel, img] of Object.entries(want)) {
    for (const [theme, file] of [['light', img], ['dark', dark[panel]]]) {
      const re = new RegExp(`\\[data-theme="${theme}"\\][^{]*#panel-${panel}:not\\(\\[hidden\\]\\)\\) body::before\\s*\\{[^}]*${file}\\.webp`);
      assert.match(c, re, `${panel} ${theme}: ${file}`);
    }
  }
});


// ---------- round 3 (owner, 2026-11-28 19:32 and 20:02): the budget total as a display card, no cards on the budget
// screen, the title without a plate, a slightly stronger ring, and the four approved frontend-design items ----------
const tokensOf = (name) => {
  const t = readText('src/css/tokens.css');
  const block = (theme) => [...strip(t).matchAll(new RegExp(`html\\[data-theme=['"]${theme}['"]\\][^{]*\\{([^}]*)\\}`, 'g'))].map((m) => m[1]).join(';');
  const pick = (body) => { const m = body.match(new RegExp(`${name}\\s*:\\s*([^;]+)`)); return m ? m[1].trim() : undefined; };
  return { light: pick(block('light')), dark: pick(block('dark')) };
};

test('D13-12: the budget total is shown as a card with a round pencil; the form opens from it; label "תקציב לחופשה"', () => {
  const html = readText('index.html');
  const card = html.slice(html.indexOf('money-total-card'), html.indexOf('</section>', html.indexOf('money-total-card')));
  assert.match(card, /data-slot="total-show"/, 'a display block');
  assert.match(card, /data-slot="total-amount"/, 'the amount slot');
  assert.match(card, /data-i18n="total\.card"/, 'the label');
  assert.match(card, /<button[^>]*data-action="total-edit"[^>]*data-i18n-label="total\.edit"/, 'the pencil button has an accessible name');
  assert.match(card, /data-form="total"/, 'the edit form stays, with the same handlers');
  const he = readJson('locales/he.json'); const en = readJson('locales/en.json');
  assert.equal(he['total.card'], 'תקציב לחופשה');
  assert.ok(he['total.edit'] && en['total.card'] && en['total.edit']);
  const js = readText('src/js/money-view.js');
  assert.match(js, /total-edit/, 'money-view wires the pencil');
  assert.match(js, /total-show/, 'money-view fills the display');
});

test('D13-13: the total card colours: dark black with a thin gold line, light platinum with dark teal; amount readable', () => {
  const edge = tokensOf('--bt-edge'); const ink = tokensOf('--bt-ink'); const base = tokensOf('--bt-base'); const label = tokensOf('--bt-label');
  assert.equal(edge.light, '#1A6F65');
  assert.ok(edge.dark && /^#C9A24A$/i.test(edge.dark), `dark edge gold: ${edge.dark}`);
  for (const th of ['light', 'dark']) {
    assert.ok(contrastRatio(ink[th], base[th]) >= 4.5, `${th} amount on card ${contrastRatio(ink[th], base[th])}`);
    assert.ok(contrastRatio(label[th], base[th]) >= 4.5, `${th} label on card ${contrastRatio(label[th], base[th])}`);
  }
  assert.match(strip(css()), /\.total-edit\s*\{[^}]*border-radius:\s*50%/, 'the pencil is round');
});

test('D13-14: the budget screen has no card plates and its title no plate (both themes); the ring is stronger in light only', () => {
  const c = strip(css());
  const bare = rulesOf(c).filter(({ sel, body }) => /#panel-money[^,]*\.surface:not\(\.tabbar\):not\(\.money-total-card\)/.test(sel) && /background:\s*none/.test(body));
  assert.ok(bare.length > 0 && bare.every(({ sel }) => !/data-theme="(light|dark)"/.test(sel)), 'cards on the budget screen are bare in both themes');
  const glass = rulesOf(c).filter(({ body }) => /var\(--glass-plate\)/.test(body)).map(({ sel }) => sel).join(' | ');
  assert.doesNotMatch(glass, /#panel-money/, 'no plate behind the budget title');
  assert.match(c, /\[data-theme="light"\][^{]*#panel-money[^{]*\.ring-track\s*\{[^}]*stroke:\s*var\(--ring-track\)/);
  assert.ok(tokensOf('--ring-track').light, 'light ring track token');
  assert.equal(tokensOf('--ring-track').dark, undefined, 'dark ring unchanged');
});

test('D13-15: glass only behind screen titles; the brand and the home tools head keep a plate in dark only (bright gold image)', () => {
  const rules = rulesOf(strip(css())).filter(({ body }) => /background:\s*var\(--glass-plate\)/.test(body));
  const glass = rules.map(({ sel }) => sel).join(' | ');
  assert.ok(!glass.includes('.stops-head'), 'the route heads have no glass');
  for (const part of ['.topbar .brand', '#panel-home .tools-head']) {
    const with_ = rules.filter(({ sel }) => sel.includes(part));
    // 1.3.2 (owner, 2026-11-29): the brand also keeps the plate on the light home, over the palm leaves of the beach image
    const ok = ({ sel }) => /\[data-theme="dark"\]/.test(sel) || (part === '.topbar .brand' && /\[data-theme="light"\][^{]*:has\(#panel-home:not\(\[hidden\]\)\)/.test(sel));
    assert.ok(with_.every(ok), `${part}: glass in dark only (the brand also on the light home)`);
  }
  // 1.3.2 (owner, 2026-11-29): the route, lists and tools titles have no plate
  const titles = rulesOf(strip(css())).filter(({ sel }) => sel.includes('#panel-tools > .itin-head') && !/\.(display|muted)/.test(sel));
  assert.ok(titles.some(({ body }) => /background:\s*none/.test(body) && /backdrop-filter:\s*none/.test(body)), 'the three screen titles lose their plate');
});

test('D13-16: dark save button on the budget is quiet; labels are not widely tracked; light list cards are four distinct shades', () => {
  const c = strip(css());
  const darkBtn = rulesOf(c).filter(({ sel }) => /\[data-theme="dark"\][^{]*#panel-money \.btn-primary$/.test(sel));
  assert.ok(darkBtn.some(({ body }) => /background:\s*var\(--surface-2\)/.test(body)), 'dark budget button on --surface-2');
  assert.match(c, /:is\(\.today \.card-head h2, #panel-itinerary \.itin-now-label\)\s*\{[^}]*letter-spacing:\s*0/);
  const t = strip(readText('src/css/tokens.css'));
  const last = [...t.matchAll(/html\[data-theme='light'\][^{]*#panel-checklist\s*\{([^}]*)\}/g)].pop()[1];
  const base = [1, 2, 3, 4].map((i) => last.match(new RegExp(`--wc-${i}:[^;]*linear-gradient\\((#[0-9A-F]{6})`, 'i'))[1].toUpperCase());
  assert.equal(new Set(base).size, 4, `four shades: ${base}`);
  assert.deepEqual(base, ['#B9E6DF', '#EADBBE', '#C3DDEB', '#D6D9CC']);
});
