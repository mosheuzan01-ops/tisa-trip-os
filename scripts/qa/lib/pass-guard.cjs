// 1.3.0: the platinum pass on home must stay visually identical. Shared by pass-baseline-130.cjs (captures the
// reference from the base commit) and design-130-browser.cjs (compares against it). Sample trip only (rule 16).
// Four captures per state (theme x width x side):
//   card    the card in place, cropped to its own box (round corners and a 2px edge masked, they blend with the page)
//   shadow  the card alone on a flat grey page (everything else hidden), with 56px around it: its shadow and corners
//   styles  computed style of every element of the card and its ::before/::after (a curated list in full + a digest
//           of every property), so a change that happens to give the same pixels is still caught. Custom properties
//           are left out of the digest: a new token elsewhere is inherited but paints nothing; every value the card
//           paints with is already in the resolved properties, and its own tokens are compared one by one below
//           The transition of the button itself is left out too: the motion system (motion-172.css) turns it off under
//           reduced motion on purpose, and design-130-browser checks that value by itself
//   tokens  the card's tokens as the card resolves them (--m-*, --metal-*, --pass-*, --gold-*)
const crypto = require('node:crypto');
const { sampleState } = require('./sample-trip.cjs');

const STATES = [];
for (const theme of ['light', 'dark']) for (const [w, h] of [[390, 844], [1440, 900]]) for (const side of ['front', 'back']) STATES.push({ theme, w, h, side, id: `${theme}-${w}-${side}` });
const TIME = '2030-12-26T05:00:00Z';
const PAD = 56;
const PROPS = ['display', 'position', 'visibility', 'opacity', 'width', 'height', 'inset', 'margin', 'padding', 'transform', 'transform-style', 'perspective',
  'backface-visibility', 'filter', 'backdrop-filter', 'mix-blend-mode', 'isolation', 'z-index', 'background-color', 'background-image', 'background-size',
  'background-position', 'background-blend-mode', 'background-clip', 'border-top', 'border-right', 'border-bottom', 'border-left', 'border-radius', 'box-shadow',
  'outline', 'color', '-webkit-text-fill-color', 'text-shadow', 'font-family', 'font-size', 'font-weight', 'font-style', 'line-height', 'letter-spacing',
  'text-transform', 'text-align', 'direction', 'clip-path', 'mask-image', '-webkit-mask-image', 'content', 'fill', 'stroke'];

async function openHome(browser, base, { theme, w, h }, sample = sampleState) { // an older build needs its own sample trip (older schema)
  const seed = await sample();
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: theme, serviceWorkers: 'block', reducedMotion: 'reduce', deviceScaleFactor: 1, bypassCSP: true });
  await ctx.addInitScript((x) => { if (!localStorage.getItem('tisa:v1')) localStorage.setItem('tisa:v1', x); }, JSON.stringify({ ...seed, settings: { ...seed.settings, theme } }));
  const page = await ctx.newPage();
  await page.clock.setFixedTime(new Date(TIME));
  await page.goto(`${base}index.html#/home`);
  await page.waitForSelector('#panel-home:not([hidden]) .pass');
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() => !document.querySelector('.home[data-boot]'));
  await page.mouse.move(0, 0);
  return { ctx, page };
}

async function settle(page) { await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))); await page.waitForTimeout(120); }

async function flipTo(page, side) {
  const want = side === 'back' ? 'true' : 'false';
  if (await page.getAttribute('.pass', 'aria-pressed') !== want) {
    await page.click('.pass', { position: { x: 30, y: 30 } });
    await page.waitForFunction((v) => document.querySelector('.pass').getAttribute('aria-pressed') === v, want);
  }
  await page.mouse.move(0, 0);
  await settle(page);
}

async function capture(page) {
  await page.evaluate(() => { document.querySelector('.pass').scrollIntoView({ block: 'center' }); });
  await settle(page);
  const box = await page.evaluate(() => { const r = document.querySelector('.pass').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height, radius: parseFloat(getComputedStyle(document.querySelector('.pass .face')).borderTopLeftRadius) || 0 }; });
  const clip = { x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.width), height: Math.round(box.height) };
  // 1.3.3: the link to the budget screen (design-133.css) lies over the back's title with its own small arrow. It is
  // not part of the pass, so it is set aside for the pass's own pixels; scripts/qa/design-133-browser.cjs checks it.
  await page.evaluate(() => { const a = document.querySelector('.budget-title-link'); if (a) a.style.visibility = 'hidden'; });
  await settle(page); // 1.9.14: without it a loaded machine could still catch the arrow of that link
  const card = await page.screenshot({ clip });
  const styles = await page.evaluate(async (props) => {
    const out = [];
    const nodes = [document.querySelector('.pass'), ...document.querySelectorAll('.pass *')];
    for (const [i, el] of nodes.entries()) {
      for (const pseudo of [null, '::before', '::after']) {
        const cs = getComputedStyle(el, pseudo);
        if (pseudo && (cs.content === 'none' || cs.content === 'normal')) continue;
        const all = []; for (let k = 0; k < cs.length; k += 1) if (!cs[k].startsWith('--') && !(i === 0 && !pseudo && cs[k].startsWith('transition'))) all.push(`${cs[k]}:${cs.getPropertyValue(cs[k])}`);
        const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(all.sort().join(';'))))).map((b) => b.toString(16).padStart(2, '0')).join('');
        const picked = {}; for (const p of props) picked[p] = cs.getPropertyValue(p);
        out.push({ key: `${i}:${el.tagName.toLowerCase()}.${[...el.classList].join('.')}${pseudo ?? ''}`, digest, picked });
      }
    }
    return out;
  }, PROPS);
  const tokens = await page.evaluate(() => {
    const names = new Set();
    for (const sheet of document.styleSheets) { let rules; try { rules = sheet.cssRules; } catch { continue; }
      const walk = (list) => { for (const r of list) { if (r.cssRules) walk(r.cssRules); if (r.style) for (const p of r.style) if (/^--(m|metal|pass|gold)-/.test(p)) names.add(p); } }; walk(rules); }
    const cs = getComputedStyle(document.querySelector('.pass'));
    return Object.fromEntries([...names].sort().map((n) => [n, cs.getPropertyValue(n).trim()]));
  });
  // the card alone on a flat page: hidden ancestors paint nothing, so only the card and its own shadow remain
  // 1.4.8: the light home window frame lives on html::after; it is page, not card, so it goes too
  // 1.9.14: the glass cards of the dark home are layers of their own, and one could still show for a frame after
  // visibility: hidden (gold tile text at the edge of the picture); opacity: 0 takes the whole layer out at once
  await page.addStyleTag({ content: 'html{background:#808080 !important}html::before,html::after{content:none !important}body{visibility:hidden !important}.pass{visibility:visible !important}#panel-home :is(.home-sos,.card,.tile){opacity:0 !important}', }).then((h) => h.evaluate((n) => n.setAttribute('data-qa-isolate', '')));
  await settle(page);
  const vp = page.viewportSize();
  const sx = Math.max(0, clip.x - PAD); const sy = Math.max(0, clip.y - PAD);
  const shadowClip = { x: sx, y: sy, width: Math.min(vp.width, clip.x + clip.width + PAD) - sx, height: Math.min(vp.height, clip.y + clip.height + PAD) - sy };
  const shadow = await page.screenshot({ clip: shadowClip });
  await page.evaluate(() => document.querySelector('style[data-qa-isolate]')?.remove());
  await page.evaluate(() => document.querySelector('.budget-title-link')?.style.removeProperty('visibility'));
  await settle(page);
  return { card, shadow, styles, tokens, box, clip };
}

// pixel compare in the page (no dependencies): counts pixels that differ; `corner` masks the round corners and the edge
async function diffPng(page, a, b, { corner = 0, edge = 0 } = {}) {
  return page.evaluate(async ({ a, b, corner, edge }) => {
    const load = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = `data:image/png;base64,${src}`; });
    const [ia, ib] = await Promise.all([load(a), load(b)]);
    if (ia.width !== ib.width || ia.height !== ib.height) return { sameSize: false, a: [ia.width, ia.height], b: [ib.width, ib.height], diff: -1 };
    const px = (img) => { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0); return g.getImageData(0, 0, img.width, img.height).data; };
    const da = px(ia); const db = px(ib); const W = ia.width; const H = ia.height;
    let diff = 0; let checked = 0; let maxDelta = 0;
    for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) {
      if (edge && (x < edge || y < edge || x >= W - edge || y >= H - edge)) continue;
      if (corner) { const cx = x < corner ? corner : (x >= W - corner ? W - corner - 1 : -1); const cy = y < corner ? corner : (y >= H - corner ? H - corner - 1 : -1); if (cx >= 0 && cy >= 0) continue; }
      checked += 1; const i = (y * W + x) * 4; const d = Math.max(Math.abs(da[i] - db[i]), Math.abs(da[i + 1] - db[i + 1]), Math.abs(da[i + 2] - db[i + 2]));
      if (d > 0) { diff += 1; if (d > maxDelta) maxDelta = d; }
    }
    return { sameSize: true, diff, checked, maxDelta };
  }, { a: a.toString('base64'), b: b.toString('base64'), corner, edge });
}

const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
module.exports = { STATES, PAD, openHome, flipTo, capture, diffPng, sha };
