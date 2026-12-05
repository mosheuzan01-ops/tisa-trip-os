// 1.3.9 PR 2 (owner, 2026-12-05): the Travel Talk tile (variation 2, "Velvet"). One tile in the page; this view puts it
// in the home slot (the default, above the four shortcuts) or in the Tools tab, by settings.travelTalkPlace. Only the
// pin button moves it; nothing moves it on its own. The Travel Talk screen comes in a later PR (#/talk is "coming soon").
import { talkPlace, otherTalkPlace } from './core/talk-place.js';

const $ = (sel, root = document) => root.querySelector(sel);

/** Put the tile where it belongs and label its pin for the move it will make. The #/talk screen lights the tab the
 *  tile lives in (SCREENS.talk.tab), so Back and the tab bar agree with what the user sees. */
export function renderTalk(ctx) {
  const tile = $('[data-slot="talk-tile"]');
  if (!tile) return;
  const place = talkPlace(ctx.state);
  const slot = $(`[data-slot="talk-${place}"]`);
  if (slot && tile.parentElement !== slot) slot.append(tile);
  tile.dataset.place = place;
  const key = place === 'home' ? 'talk.toTools' : 'talk.toHome';
  const pin = $('[data-action="talk-pin"]', tile);
  const label = ctx.t(key);
  if (pin.getAttribute('aria-label') !== label) {
    pin.dataset.i18nLabel = key;
    pin.setAttribute('aria-label', label);
    pin.title = label;
  }
  if (ctx.screens?.talk) ctx.screens.talk.tab = place;
}

export function setupTalk(ctx) {
  const tile = $('[data-slot="talk-tile"]');
  if (!tile) return;
  $('[data-action="talk-pin"]', tile).addEventListener('click', () => {
    const next = otherTalkPlace(talkPlace(ctx.state));
    ctx.change((s) => { s.settings.travelTalkPlace = next; }, { now: true });
    // The tile has left this screen: keep the keyboard on this screen's heading, and say where the tile went.
    const heading = $(next === 'tools' ? '#tools-title' : '#tools-tab-title');
    if (heading) { heading.tabIndex = -1; heading.focus({ preventScroll: true }); }
    ctx.toast(next === 'tools' ? 'talk.movedTools' : 'talk.movedHome');
  });
  renderTalk(ctx);
}
