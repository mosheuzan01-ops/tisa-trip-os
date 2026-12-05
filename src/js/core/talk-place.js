// 1.3.9 PR 2 (owner, 2026-12-05): where the Travel Talk tile sits on this phone. Home by default; the pin button moves it
// to the Tools tab and back. Nothing moves it on its own. Pure functions, no DOM.
export const TALK_PLACES = ['home', 'tools'];

/** The tile's place for this state: the saved one when it is valid, else home. */
export function talkPlace(state) {
  const p = state?.settings?.travelTalkPlace;
  return TALK_PLACES.includes(p) ? p : 'home';
}

/** Where the pin sends the tile from here. An unknown place counts as home. */
export function otherTalkPlace(place) {
  return place === 'tools' ? 'home' : 'tools';
}
