1.6.5 (owner, 2026-12-11): the welcome screen paints with the page. Sample data only.

Why
  PageSpeed mobile on 1.6.4: Performance 81, LCP 5.1 s in two fresh runs (1.3.9 had 97 / 1.4 s). The LCP element is the
  welcome lead text (p.ob-lead). Since 1.4.2 a new install hides home before the first paint (theme-boot.js, owner
  decision) and the welcome existed only in JS, so the screen stayed empty until every module and data file had loaded
  and boot() ran. The boot chain itself did not grow (1.3.9 draws its home heading at the same time); 1.3.9 just had
  static home text to show meanwhile. Details and numbers: measurements.txt.

What changed (design, texts, motion, behaviour unchanged)
  index.html            the welcome markup onboarding-view.js builds, inside .ob-wrap (data-ob-static), texts keyed with
                        data-i18n to he.json; the onboarding section no longer starts with [hidden].
  onboarding-142.css    html:not([data-onboarding]) .ob { display: none; } so only theme-boot's mark shows it.
  theme-boot.js         with the mark it also sets data-ob-bg="home", so the welcome photo is right from the first paint.
  onboarding-view.js    the first welcome draw keeps the static mascot node (its entrance is not restarted) and rebuilds
                        the rest exactly as before; the marker is removed, later draws are unchanged.
  Version 1.6.5 (rule 18). Old version pins moved from R164-5 to F165-5. No stored data changes.
  Not done: preload of modules or data (0.2 s at best, and preloading everything delayed the first paint); images untouched.

Evidence
  red-node.txt                tests/first-paint-165.test.js on 1.6.4: 5 of 5 failed on AssertionError.
  npm-test-run1.txt           npm test once: 866 pass, 0 fail. first-paint-165-node-x3.txt: the new test x3.
  browser/red-on-1.6.4.json   scripts/qa/first-paint-165-browser.cjs on 1.6.4: FP1, FP3, FP5 fail (FP2, FP4 pass: same behaviour).
  browser/, browser-runs.txt  the same script on 1.6.5 x3: FP1-FP7 all PASS.
  regression/run1.txt         every browser script once (75): 74 exit 0. sea-151 PERF failed by 0.73 layouts/s over its
                              bar at 390 (sea-151-run1-fail.json); alone right after it passed (sea-151-rerun-alone.json).
                              stage7-close C5 (an installed copy gets the new version) PASS inside the run.
  shots/pair-390-at-2.5s.jpg  slow phone, 2.5 s after opening: 1.6.5 (left) shows the welcome, 1.6.4 (right) is empty.
  shots/pair-390-at-4.5s.jpg  the same at 4.5 s. shots/pair-1440-at-0.7s.jpg: desktop at 0.7 s.
  shots/fp6-*.jpg             reduced motion, 390 and 1440, light and dark: first paint with the app's JS blocked (left)
                              and the started app (right); FP6 measured 0 differing pixels (dark 1440: max delta 2).

Not checked
  - PageSpeed on 1.6.5: the live site serves main only, so it can be measured after the owner merges.
  - A real iPhone. Between the first paint and the app start (about 4 s on the slow-phone model, 1.7 s to 5.9 s) the welcome buttons are visible but do nothing yet;
    on 1.6.4 nothing was visible during that time.
