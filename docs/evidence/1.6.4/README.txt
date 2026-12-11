1.6.4 (owner, 2026-12-11, plan v2 PR 5): partial repayments. Sample data only.

What changed
  core/split.js   repayCap(expenses, people, repayments, from, to): the smaller of what `from` owes and what `to` is
                  owed, never below 0 (two people who both owe: 0; the wrong way round: 0). parseRepay(text, cap):
                  { minor } or { error: repay.over (with max) | repay.positive | repay.agorot | repay.invalid }.
  money-view.js   "לרשום החזר" has an amount field holding the suggested move ("93.33"). On "לרשום" the cap is
                  worked out again from the trip as it is now (a sync may have changed it while the sheet was open);
                  an error stays in the sheet, marks the field invalid and focuses it. Less than the cap: toast
                  "ההחזר החלקי נרשם. שאר החוב נשאר ב"מי מעביר למי"."; the rest stays a suggested move.
                  "unrepay" is unchanged. The sheet text now says the suggestion closes the debt and part is allowed.
  No stored data changes: a repayment is still {id, from, to, minor, date}. Version 1.6.4 (rule 18).

Evidence
  red-node.txt          tests/repay-164.test.js before the code: 5 of 6 failed on AssertionError. R164-3 passed before
                        the code: it pins what balances()/settle() already do after a partial repayment.
  npm-test-run1..3.txt  npm test x3 (861 pass, 0 fail). R164-4: every allowed amount keeps both sides' direction.
  browser/              scripts/qa/repay-164-browser.cjs x3 (RP1-RP6), see browser-runs.txt.
  c5.txt                stage7-close C5: an installed copy gets the new version.
  regression/           every browser script once (74), see regression/README.txt.
  shots/                pair-repay-390-light.jpg: after (left), before on 1.6.3 (right); rp2-over: the over-the-debt
                        error; repay-*: 390 and 1440, light and dark.

Not checked
  - A real iPhone (the number keyboard over the sheet). docs/IPHONE_TEST_1.6.md.
