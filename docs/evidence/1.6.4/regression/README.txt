Full browser regression, once (rule 23): every scripts/qa/*-browser.cjs and qa-live-060.cjs on the 1.6.4 tree
(74 scripts, 1.6.2 + 1.6.3 + 1.6.4). BEFORE_DIR = git archive of origin/main 1.6.0 (sea-151: 1.4.8);
BEFORE_BASE = a server on that copy (fonts-135).
run1.txt: exit code, script, seconds. 73 of 74 exit 0.
The one failure: stage4-polish S4-22 (stage4-polish-S4-22-run1-fail.json). The behaviour was right (the move
"דנה למשה 10", the repayment recorded, "הכול מאוזן", undo back to one move); only its text check failed: it looked
for "משה " followed by a space, and the 1.6.4 sheet says "...ל-משה. ההצעה סוגרת את החוב: 10 ₪". The check now
reads /דנה .*משה.*10/. A changed script runs x3 (rule 23): stage4-polish-after-fix-x3.txt, 9/9 each time.
No other re-runs.
