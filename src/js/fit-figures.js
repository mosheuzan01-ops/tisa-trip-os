// 1.3.1 (QA 2026-11-28): big figures keep their approved size; only a figure wider than the room it has (a very long
// amount on a narrow phone) is shrunk until it fits, so a screen never scrolls sideways. Font sizes only, never money.
const px = (value) => Number(String(value).replace('px', ''));

// slots: { slot: 'box' } shrinks to the room inside its parent (the total card); { slot: 'screen' } shrinks only what would
// leave the screen (the ring figure, which may cross its ring as approved in 1.3.0).
const EDGE = 8;
export function fitFigures(slots) {
  for (const [slot, mode] of Object.entries(slots)) {
    const n = document.querySelector(`[data-slot="${slot}"]`);
    if (!n) continue;
    n.style.fontSize = '';
    if (n.closest('[hidden]') || !n.clientWidth) continue;
    const range = document.createRange();
    range.selectNodeContents(n);
    const r = range.getBoundingClientRect();
    let room;
    if (mode === 'screen') {
      const mid = r.left + r.width / 2;
      room = 2 * Math.min(mid - EDGE, document.documentElement.clientWidth - EDGE - mid);
    } else {
      const box = getComputedStyle(n.parentElement);
      room = Math.min(n.clientWidth, n.parentElement.clientWidth - px(box.paddingLeft) - px(box.paddingRight));
    }
    if (r.width > room + 1) n.style.fontSize = `${Math.floor(px(getComputedStyle(n).fontSize) * room / r.width * 10) / 10}px`;
  }
}
