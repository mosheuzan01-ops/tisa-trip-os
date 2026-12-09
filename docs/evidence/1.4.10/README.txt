1.4.10 (owner, 2026-12-09): tour texts, new card "סיכום הטיול" (4 of 5), progress plane 4px arc + 2px hover every 6 s.
red-node.txt                tests/tour-1410.test.js before the change: 6 of 7 failed on an assertion (T1410-6 guards the opening plane, which stays unchanged).
red-node-css-recheck.txt    the fixed CSS regexes re-run against the old CSS: T1410-3, 4, 5 fail on assertions.
npm-test-run1..3            npm test, 3 runs: 800 pass, 0 fail.
browser-runs.txt            tour-1410 (new) and onboarding-142 browser scripts, 3 runs each, all PASS.
shots/                      BEFORE = origin/main 1.4.8, AFTER = this branch. plane-before-after.mp4: the progress bar at 3x.
