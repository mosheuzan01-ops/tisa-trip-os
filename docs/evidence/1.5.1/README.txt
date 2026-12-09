1.5.1 (owner, 2026-12-09, final plan PR 4): the sea of the dark home moves. Not a faint glint: see-through layers that
move at their own speed, like the clouds of the light home. CSS and three small local images only, no script, no dependency.

What moves (sea-151.css, one empty div.sea before the app, hidden from screen readers)
  far crests   thin crests near the horizon roll toward the shore, one tile in 26s
  near crests  bigger crests lower down roll toward the shore, one tile in 15s
  sparkles     two sets of sun sparkles in the path of the sun, 9s and 13s, at different sizes
  sunlight     a soft warm patch on the water drifts left and right and breathes, 16s, ease in and out (no blink)
Each band fades in and out at its top and bottom edge, so a crest appears, travels and fades: no hard edge, no jump at
the end of a loop (every tile wraps). The layer box copies the background box and its scroll motion (motion-145), and
inside it the layers use the photo's own cover box (centre 40%), so they stay on the water on a phone and on a wide screen.
Reduced motion: shown, all still. Light theme, every other screen, onboarding and the boot moment: not there at all.

Evidence
  red-node.txt       tests/sea-151.test.js on the 1.5.0 tree: 9 of 9 failed on an assertion.
  npm-test-run1..3   npm test x3: 815 pass, 0 fail.
  browser/           scripts/qa/sea-151-browser.cjs x3 (BEFORE_DIR = git archive of origin/main 1.4.8), see browser-runs.txt.
  shots/             before (origin/main) and after, 390 and desktop, loops paused at 4s (a still cannot show motion);
                     sea-390/desktop-before-after.mp4 = 6.5s of the motion side by side; unchanged-home-light = pixel-identical.

Measured (browser/results-run*.json)
  MOVE   change in the sea strip between two moments 1s apart: about 12.7 (390) and 13 (1440) levels of 255; main: 0.
         Between frames 1/30 s apart: at most about 1.2 levels, and the mean light of the strip moves by under 0.1: no flicker.
         For scale, the clouds of the light home change about 8 (390) to 10 (1440) a second over the whole screen.
  PERF   the same build with the sea and with it hidden: no extra layout and about 1 extra style recalculation a second
         (a layer moved on the main thread would add about 60). Only transform and opacity move, on the compositor.
         Frame rate with a 4x slower CPU (headless Chromium): 63 with and without the sea.
  CON    every text on the background: no fail, nothing worse than main, at rest and at 12 moments of the loops at
         scroll 0, 300, 450 and 600 (CON-MOVE). The hero title "תאילנד" and "הטיול שלכם:" sit on the water with a halo
         and no plate (approved look): median contrast of the letters at 12 moments, 390: 3.31 to 4.63 (main 3.89);
         1440: 3.36 to 5.2 (main 4.01). Bar for large text: 3:1. It dips a little when a bright crest passes behind it.

Limits (said plainly)
  - These are not simulated waves. A real wave changes shape; here see-through crest layers slide over a still photo.
    From the shore, at this size, it reads as rolling water, but the surf and the foam in the photo stay still.
  - On a phone the pass card covers most of the water; the motion shows between the horizon and the card, and at the
    sides. On a wide screen far more water shows.
  - Safari before 26 has no scroll timelines: the layers still move in time, but do not follow the page scroll zoom;
    there the background does not zoom either, so they stay aligned (both still).
  - Not yet checked on a real iPhone (battery, smoothness on iOS 26). The plan keeps that as a manual check.

Alternatives (not done, for a later choice)
  - A short looping video of real water: the most real look, but a few MB, a decoder running all the time (battery),
    and iOS rules for autoplay. Not offline-light.
  - A canvas or WebGL water shader: real moving light, but script running every frame (battery) and a lot more code.
  - SVG turbulence filter (feTurbulence + feDisplacementMap) on the photo: real distortion, but it repaints the whole
    background every frame on the main thread; too heavy for a phone.
