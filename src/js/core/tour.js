// The guided tour (owner, 2026-12-30, option 3): which feature each step lights, and where the bubble goes.
// Pure, no DOM; tests/guided-tour.test.js. The screen part is src/js/tour-view.js.

/** The steps in order. targets: the first one that is on the screen is lit; none = the step is passed over quietly. */
export const TOUR_STEPS = [
  { key: 'intro', route: 'home', tab: null, targets: [{ sel: '.topbar .brand' }] },
  { key: 'home', route: 'home', tab: 'home', targets: [{ sel: '#panel-home .pass' }] },
  { key: 'itinerary', route: 'itinerary', tab: 'itinerary', targets: [{ sel: '[data-slot="route-line-box"]' }, { sel: '[data-slot="itin-empty"]', text: 'tour.itinerary.empty' }] },
  { key: 'budget', route: 'money', tab: 'budget', targets: [{ sel: '[data-slot="money-ring"]', round: true }] },
  { key: 'lists', route: 'checklist', tab: 'lists', targets: [{ sel: '#panel-checklist .lists-progress' }] },
  { key: 'tools', route: 'tools', tab: 'tools', targets: [{ sel: '#panel-tools .tools-tab-list' }] },
];

const EDGE = 12; // the bubble's distance from the side of the screen
const GAP = 14; // between the lit frame and the bubble (the arrow sits in it)
const PAD = 5; // the lit frame around the feature
const MIN_LIT = 44; // a feature taller than the screen: at least this much of it stays lit
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/** The feature a step lights now, or null. has(sel) answers whether it can be shown. */
export function pickTarget(step, has) {
  return step.targets.find((x) => has(x.sel)) ?? null;
}

/** The next step that can be shown, from index `from` in direction dir (1 or -1); -1 when there is none. */
export function nextStep(available, from, dir) {
  for (let i = from + dir; i >= 0 && i < available.length; i += dir) if (available[i]) return i;
  return -1;
}

/** Where the feature's top should be scrolled to, so that it and the bubble under it sit in the free area. */
export function wantedTop(area, targetHeight, bubbleHeight) {
  const free = area.bottom - area.top - targetHeight - 2 * PAD - GAP - bubbleHeight;
  return area.top + PAD + clamp(free / 2, 0, 110);
}

/** The lit frame and the bubble inside the free area ({ top, bottom, width }): under the feature, or above it when only that
 *  fits. A feature that is too tall is lit only as far as the bubble leaves room, so nothing is ever covered. */
export function layoutStep({ area, target, bubbleWidth, bubbleHeight }) {
  const need = bubbleHeight + GAP;
  let top = clamp(target.top - PAD, area.top, area.bottom);
  let bottom = clamp(target.top + target.height + PAD, area.top, area.bottom);
  let side = 'below';
  if (area.bottom - bottom < need) {
    if (top - area.top >= need) side = 'above';
    else if (area.bottom - need - top >= MIN_LIT) bottom = area.bottom - need;
    else { side = 'above'; top = area.top + need; bottom = Math.max(bottom, Math.min(area.bottom, top + MIN_LIT)); }
  }
  const left = Math.max(4, target.left - PAD);
  const right = Math.min(area.width - 4, target.left + target.width + PAD);
  const middle = target.left + target.width / 2;
  const bubbleLeft = clamp(middle - bubbleWidth / 2, EDGE, Math.max(EDGE, area.width - EDGE - bubbleWidth));
  return {
    hole: { left, top, width: right - left, height: bottom - top },
    side,
    bubbleLeft,
    bubbleTop: side === 'below' ? bottom + GAP : top - GAP - bubbleHeight,
    arrow: clamp(middle - bubbleLeft, 26, bubbleWidth - 26),
  };
}
