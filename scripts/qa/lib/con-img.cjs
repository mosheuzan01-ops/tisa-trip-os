// Shared CON-IMG measure (the design-130 method): text that sits straight on a background image, measured on the real
// pixels behind it (its own letters hidden, text-shadow removed), worst pixel; 4.5:1, or 3:1 for large text.
// Used by motion-145, bg-147 and window-148 browser checks. clip: gradient-filled text (background-clip: text), whose
// colours are read from its gradient stops: this method cannot judge it well, so callers report it apart.
const frames = (page) => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
async function textOnImage(page, panel) {
  return page.evaluate((panel) => {
    const painted = (el) => { const bg = getComputedStyle(el).backgroundColor; const a = bg.startsWith('rgba') ? Number(bg.match(/[\d.]+/g)[3]) : (bg === 'transparent' ? 0 : 1); return a >= 0.95; };
    const roots = [document.querySelector(`#panel-${panel}`), document.querySelector('.topbar, header')].filter(Boolean);
    const out = [];
    for (const root of roots) for (const el of root.querySelectorAll('*')) {
      if (el.closest('.pass')) continue;
      if (![...el.childNodes].some((c) => c.nodeType === 3 && c.textContent.trim())) continue;
      const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2 || r.bottom < 0 || r.top > innerHeight) continue;
      const cs = getComputedStyle(el); if (cs.visibility === 'hidden' || Number(cs.opacity) === 0) continue;
      const px = (v) => parseFloat(v) || 0;
      const cb = { x: r.x + px(cs.paddingLeft) + px(cs.borderLeftWidth), y: r.y + px(cs.paddingTop) + px(cs.borderTopWidth) };
      cb.w = r.width - px(cs.paddingLeft) - px(cs.paddingRight) - px(cs.borderLeftWidth) - px(cs.borderRightWidth);
      cb.h = r.height - px(cs.paddingTop) - px(cs.paddingBottom) - px(cs.borderTopWidth) - px(cs.borderBottomWidth);
      const rg = document.createRange(); let gx1 = Infinity; let gy1 = Infinity; let gx2 = -Infinity; let gy2 = -Infinity;
      for (const c of el.childNodes) if (c.nodeType === 3 && c.textContent.trim()) { rg.selectNodeContents(c); for (const q of rg.getClientRects()) { gx1 = Math.min(gx1, q.left); gy1 = Math.min(gy1, q.top); gx2 = Math.max(gx2, q.right); gy2 = Math.max(gy2, q.bottom); } }
      if (gx2 > gx1) { const x1 = Math.max(cb.x, gx1); const y1 = Math.max(cb.y, gy1); cb.w = Math.min(cb.x + cb.w, gx2) - x1; cb.h = Math.min(cb.y + cb.h, gy2) - y1; cb.x = x1; cb.y = y1; }
      // only text wholly on screen, and wholly above the fixed bottom tab bar (1.7.0: text half under the bar was
      // measured against the bar's own icons and labels, a contrast of 1 that nobody sees)
      const bar = document.querySelector('.tabbar'); const barTop = bar && getComputedStyle(bar).position === 'fixed' ? bar.getBoundingClientRect().top : innerHeight;
      if (cb.y < 0 || cb.y + cb.h > Math.min(innerHeight, barTop)) continue;
      const hit = document.elementFromPoint(cb.x + cb.w / 2, cb.y + cb.h / 2);
      if (!hit || !(el.contains(hit) || hit.contains(el))) continue;
      let p = el; let onImage = true; while (p && p !== document.body) { if (painted(p) && !(p === el && cs.backgroundClip === 'text')) { onImage = false; break; } p = p.parentElement; }
      if (!onImage) continue;
      // gradient-filled text: its own background-clip: text, or a transparent fill inside a parent that clips a gradient to its text
      const clipHost = (cs.backgroundClip === 'text' || cs.webkitBackgroundClip === 'text') ? el
        : (/rgba\(0, 0, 0, 0\)|transparent/.test(cs.webkitTextFillColor) ? el.parentElement?.closest('*') : null);
      const hostCs = clipHost && clipHost !== el ? getComputedStyle(clipHost) : null;
      const clipText = clipHost === el || !!(hostCs && (hostCs.backgroundClip === 'text' || hostCs.webkitBackgroundClip === 'text'));
      el.setAttribute('data-qa-con', clipText ? 'clip' : 'text');
      const colors = clipText ? ((hostCs ?? cs).backgroundImage.match(/rgba?\([^)]*\)/g) ?? []) : [cs.color];
      const size = parseFloat(cs.fontSize); const bold = Number(cs.fontWeight) >= 700;
      out.push({ text: el.textContent.trim().slice(0, 24), clip: clipText, known: !!el.closest('#panel-home .hero') || (document.documentElement.dataset.theme === 'dark' && !!el.closest('#panel-tools > .itin-head')), colors, large: size >= 24 || (bold && size >= 18.66), box: { x: Math.max(0, cb.x), y: cb.y, width: Math.min(cb.w, innerWidth - Math.max(0, cb.x)), height: cb.h } });
    }
    return out;
  }, panel);
}
async function worstContrast(page, png, colors) {
  return page.evaluate(async ({ b64, colors }) => {
    const img = await new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.src = `data:image/png;base64,${b64}`; });
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const g = c.getContext('2d'); g.drawImage(img, 0, 0);
    const d = g.getImageData(0, 0, img.width, img.height).data;
    const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    const L = (r, gg, b) => 0.2126 * lin(r) + 0.7152 * lin(gg) + 0.0722 * lin(b);
    let worst = 99;
    for (const col of colors) { const m = col.match(/[\d.]+/g).map(Number); const a = m[3] ?? 1;
      for (let i = 0; i < d.length; i += 4) {
        const r = m[0] * a + d[i] * (1 - a); const gg = m[1] * a + d[i + 1] * (1 - a); const b = m[2] * a + d[i + 2] * (1 - a);
        const l1 = L(r, gg, b); const l2 = L(d[i], d[i + 1], d[i + 2]); const cr = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); if (cr < worst) worst = cr; } }
    return worst;
  }, { b64: png.toString('base64'), colors });
}
const HIDE = '[data-qa-con]{color:transparent !important;-webkit-text-fill-color:transparent !important;text-shadow:none !important;text-decoration-color:transparent !important}[data-qa-con] *:not([data-qa-con]){visibility:hidden !important}[data-qa-con]{visibility:visible !important}[data-qa-con="clip"]{background:none !important}';
async function measure(page, panel) {
  await page.evaluate(() => document.querySelectorAll('[data-qa-con]').forEach((e) => e.removeAttribute('data-qa-con')));
  const texts = await textOnImage(page, panel);
  const tag = await page.addStyleTag({ content: HIDE });
  await frames(page);
  const rows = [];
  for (const t of texts) {
    if (t.box.width < 1 || t.box.height < 1 || !t.colors.length) continue;
    const worst = await worstContrast(page, await page.screenshot({ clip: t.box }), t.colors);
    rows.push({ text: t.text, worst: Number(worst.toFixed(2)), need: t.large ? 3 : 4.5, ...(t.known ? { known: true } : {}), ...(t.clip ? { clip: true } : {}) });
  }
  await tag.evaluate((n) => n.remove());
  await frames(page);
  return rows;
}


module.exports = { textOnImage, worstContrast, measure };
