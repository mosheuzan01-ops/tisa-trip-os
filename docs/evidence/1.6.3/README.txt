1.6.3 (owner, 2026-12-11, plan v2 PR 4): no second expense when a member prices a shared flight. Sample data only.

The finding (hypothesis 5, confirmed in Node on main 1.6.0 and now in the real app on 1.6.2)
  A flight's price, currency and linked expense are personal (sync-map TRANSFER_PERSONAL). Member B sees the flight
  without a price, and the split expense A shared under its transferId. When B added a price, saveTransfer made a
  second, personal expense for the same flight: the balances were right, but B's budget counted the flight twice.
  red-browser-on-1.6.2.txt: the new browser script on the 1.6.2 tree: a second expense, toast "המחיר עודכן בתקציב".
  Hypothesis 6 (an un-split expense leaving B) was not confirmed: that is the expected behaviour; no change.

What changed
  core/transfers.js   sharedTransferExpense(trip, t): the shared (split) expense another member keeps for this
                      transfer, or null. saveTransfer keeps B's price on B's flight card only when one exists.
  transfers-view.js   toast "נשמר. כבר יש בתקציב הוצאה משותפת על זה, אז המחיר לא נוסף שוב."
  No stored data or sync format changes. A personal flight expense, and a flight without a shared expense, work as
  before (R163-3, transfers-browser). Version 1.6.3 (rule 18); older pins now point to R163-4.

Evidence
  red-node.txt          tests/flight-dup-163.test.js before the code: 5 of 5 failed on AssertionError.
  npm-test-run1..3.txt  npm test x3 (855 pass, 0 fail). R163-1 runs two phones on the fake cloud and syncs B, A, B:
                        one expense for the flight on both, balances {a: 500, b: -500} on both.
  browser/              scripts/qa/flight-dup-163-browser.cjs x3 (FD1-FD4), see browser-runs.txt.
  stage14/runs.txt      stage14-browser, -delete, -move-two-trips, -account-layout, x3 (sync, rule 23): all exit 0.
  related-once.txt      transfers-browser and split-160-browser (they save flights), and stage7-close: once, exit 0.
  c5.txt                stage7-close C5: an installed copy gets the new version.
  shots/                the toast, after (left) and before on 1.6.2 (right), 390.
  The full regression runs once on the last app PR (1.6.4) in PR 6.

Not checked
  - Two real phones with real accounts (stage14-real-* need the live project). A real iPhone.
