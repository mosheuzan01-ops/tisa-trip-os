1.6.2 (owner, 2026-12-11, plan v2 PR 3): what is not in the balances, and a warning before deleting. Sample data only.

What changed
  core/split.js   deleteMovesRepaid(expense, people, repayments): true only for a counted split expense (paid, split,
                  no problem) when a recorded, valid repayment has the payer or a sharer of that expense on either side.
  money-view.js   "לא נכלל ביתרות" in the split card: planned split expenses ("מתוכנן. הוצאה מתוכננת לא נכנסת
                  לחלוקה.") and committed ones ("התחייבות עתידית. תיכנס ליתרות כשתסמנו אותה "שולם"."), each with
                  "עריכה". Built from splitStatus planned/committed, so it lists exactly what the balances leave out
                  by design. The delete dialog adds "ההחזרים שנרשמו נשארים, והיתרות ישתנו." only when
                  deleteMovesRepaid is true; the dialog's aria-describedby includes it.
  main.css        tokens only. locales: split.excluded.*, exp.delete.repaid.
  No stored data changes. Version 1.6.2 (rule 18); the older version pins now point to R162-4.

Evidence
  red-node.txt          tests/split-162.test.js before the code: R162-1 and R162-2 failed on AssertionError
                        (deleteMovesRepaid was a placeholder); R162-4 and R162-5 failed on AssertionError with the
                        version, locales and index.html put back. R162-3 passed before the code: it pins what
                        splitStatus already did (marking paid moves an expense into the balances).
  npm-test-run1..3.txt  npm test x3 (850 pass, 0 fail).
  browser/              scripts/qa/split-162-browser.cjs x3 (EX1-EX6), see browser-runs.txt. EX3: marking the
                        committed flight "paid" from the list moves it into the balances: מגיע לו 266.66 -> 1,266.66.
  c5.txt                stage7-close C5: an installed copy gets the new version.
  regression/           every browser script once (72), see regression/README.txt.
  shots/                before (origin claude/1.6.1-split-report, the base of this stacked PR, now merged to main as
                        PR #92) and after, 390 and 1440, light and dark; pair-*.jpg = after (left) and before (right).

Not checked
  - A real iPhone. Stays a manual check.
