// Screens slide in for 300 ms (panel-in-172, src/css/motion-172.css). Layout and contrast are measured on the screen the
// user reads, so the browser checks wait for the end of the entrance instead of measuring a frame in the middle of it.

/** Resolves when no app screen is still sliding in. Waits for the animation itself, not for a fixed time (rule 6). */
const entered = (page) => page.waitForFunction(() => document.getAnimations()
  .every((a) => a.playState === 'finished' || !a.effect?.target?.matches?.('main > section[id^="panel-"]')));

/** Ends every one-time (entrance) animation and stops every endless loop at i/n of its length. Scroll ones are left alone. */
const loopsAt = (page, i, n) => page.evaluate(([i, n]) => {
  for (const a of document.getAnimations()) {
    if (a.timeline !== document.timeline) continue;
    const { iterations, duration } = a.effect.getTiming();
    if (iterations !== Infinity) { a.finish(); continue; }
    a.pause(); a.currentTime = (duration * i) / n;
  }
}, [i, n]);

/** Resolves when every one-time animation (entrance, window shade, card sheen) has ended and only endless loops still run. */
const opened = (page) => page.waitForFunction(() => document.getAnimations()
  .every((a) => a.timeline !== document.timeline || a.playState === 'finished' || a.effect.getTiming().iterations === Infinity));

module.exports = { entered, loopsAt, opened };
