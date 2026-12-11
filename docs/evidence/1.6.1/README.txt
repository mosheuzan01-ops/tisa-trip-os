1.6.1 (owner, 2026-12-11, plan v2 PR 2): balance by participant, and "how it is worked out". Sample data only.

What changed
  core/split.js   splitReport(expenses, people, repayments): for each participant what they paid, their share,
                  repayments paid and got, the balance and one line per expense or repayment. Built only from what
                  balances() counts (splitStatus), so the balance shown is always the one the moves use.
  money-view.js   "יתרות לפי משתתף" before "מי מעביר למי": the balance in words on a badge ("מגיע לו", "חייב",
                  "מאוזן"; colour only adds to the words), a line (paid, share, repayments) and a fold
                  "איך זה חושב" with a table: one row per expense and repayment, and the sum row
                  (paid − share + repayments paid − repayments got = the balance). An open fold stays open on a redraw.
  main.css        tokens only. locales: split.acct.*.
  No stored data changes. "מי מעביר למי" is unchanged.

Evidence
  red-node.txt          tests/split-161.test.js before the code (a placeholder export): 5 of 5 failed on AssertionError.
  npm-test-run1..3.txt  npm test x3 (845 pass, 0 fail).
  browser/              scripts/qa/split-161-browser.cjs x3 (AC1-AC7), see browser-runs.txt. The worked example of the
                        plan comes out exactly: מגיע לו 266.66, חייב 93.33, חייב 173.33; the sum row of א' reads
                        900 ₪ − 433.34 ₪ − 200 ₪ = מגיע לו 266.66 ₪.
  c5.txt                stage7-close C5: an installed copy gets the new version.
  regression/           every browser script once, see regression/README.txt.
  shots/                before (origin/main 1.6.0) and after, 390 and 1440, light and dark.

Not checked
  - A real iPhone. Stays a manual check.
