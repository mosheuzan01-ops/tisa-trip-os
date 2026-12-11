1.6.0 (owner, 2026-12-11, plan v2 PR 1): split correctness. Sample data only (rule 16).
Goals and criteria: docs/GOALS_1.6.0.md. Test depth by risk (owner decision 2026-12-11, rule 23 in PR 0): money and
sync code with TDD and npm test x3; new or changed browser checks x3; the full browser regression once.

What changed
  core/split.js      a participant with history is marked removed (people[i].removed), never deleted; restorePerson
                     brings back one that older data deleted, with the SAME id; splitIssue / repaymentIssue / splitStatus
                     put every split item in exactly one group (counted, planned, committed, issue with its reason);
                     balances() counts only what splitStatus counts.
  core/transfers.js  transferSplitConflict: a flight whose expense is split by amounts refuses a currency change.
  money-view.js      removed participants listed with a mark and "back to the trip"; "not counted in the balances" list
                     with the exact reason and a fix (bring back, edit, split again, delete an invalid repayment); a tag
                     on each expense in it; the remove dialog names the history and today's balance.
  transfers-view.js  the currency refusal on the currency field; after a price change, a toast when the split by
                     amounts no longer matches the price.
  Only new stored field: people[i].removed. Storage keys, backup and sync formats unchanged.

Evidence
  red-node.txt          tests/split-160.test.js before the code (stubs exported, so the red is an assertion):
                        16 of 18 failed on AssertionError; P160-11 and P160-15 passed already with the stubs (P160-11 compares
                        valid data with 1.5.1, P160-15 is a sync round trip of a field).
                        P160-19 (version) and P160-20 (backups, pins what already works) were added after.
  red-one-participant-*  owner's request before commit: "1 משתתפים" fixed. Red first: P160-24 failed on an assertion,
                        and the browser showed "1 משתתפים" (SP1-h). Then fixed.
                        P160-21..23 (whole flows of remove/repay/bring back, and price changes on a split by amounts)
                        were written after the code, as a check of what P160-1..14 test step by step.
  npm-test-run1..3.txt  npm test x3 (final: 839 pass, 0 fail).
  browser/              scripts/qa/split-160-browser.cjs x3 (SP1-SP5), see browser-runs.txt.
  c5.txt                stage7-close-browser C5: an installed copy (real service worker) gets the new version.
  regression/           every scripts/qa/*-browser.cjs and qa-live-060 once, and the re-runs, see regression/README.txt.
  shots/                before (origin/main c7d87b2) and after, 390 and 1440, light and dark.

Not checked
  - A real iPhone. Stays a manual check.
