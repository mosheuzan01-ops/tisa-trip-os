Full browser regression, once (rule 23): every scripts/qa/*-browser.cjs and qa-live-060.cjs on the 1.6.0 tree.
run1.txt: exit code, script, seconds. fonts-135 skipped there (needs BEFORE_BASE); run on its own after, see reruns.txt.
Run 1: 70 scripts. 63 exit 0, 6 exit 1, fonts-135 skipped. final.txt: every script, run 1 and its final result (all PASS).
Each failure, its cause and what was done:
  stage4-tools      S4-16 and "backup (people + split)" expected the 1.5.1 hard delete (people 3 -> 2). The owner's
                    decision changes that: a participant with history is marked removed. The script now checks the
                    new behaviour (the remove text names the history, 3 stored with one removed, the moves stay).
                    Changed test: run x3, all pass (changed-runs.txt).
  stage13-keyboard  K3: the new dialog "החזרת משתתף" was not reached (it shows only with older data). The script now
                    seeds such data and opens it from the keyboard. Changed test: run x3, K1-K3 pass (changed-runs.txt).
  stage13-upgrade   the clone was shallow, so the old commit it needs (b64c21d) was missing. After a fetch: passes.
  motion-145        MOVE at scroll 900 on the itinerary: the background lagged one step behind the scroll (a timing
                    miss; nothing in 1.6.0 touches it). Re-run once: passes.
  tools-150, sea-151 compare with a copy of main (BEFORE_DIR); run 1 gave none. With origin/main: tools-150 passes;
                    sea-151 passes all but MOVE, which by design compares with a main before the moving sea (1.4.8).
                    With 1.4.8 (112a9d9, as in the 1.5.1 evidence): all pass, the same numbers as in 1.5.1.
reruns.txt: the re-run lines.
