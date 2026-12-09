Full browser regression x3 on the top of the stack (1.5.1, branch claude/1.5.1-sea-*), cloud, headless Chromium.
Every scripts/qa/*-browser.cjs plus qa-live-060, BEFORE_DIR = git archive of origin/main 1.4.8 (for tools-150 and sea-151).
fonts-135 skipped every run (it needs BEFORE_BASE, a server on main; unchanged since 1.3.5).
run1: 67 of 68 exit 0. stage13-upgrade could not start: it builds the real 0.7.1 app with `git archive b64c21d`, and this
      cloud copy was a shallow clone without that commit (log: run1-stage13-upgrade-first-try.log). Not a product fail.
      After `git fetch --unshallow` it was re-run alone: ALL PASS (run1-stage13-upgrade-rerun.log).
run2: 68 of 68 exit 0.   run3: 68 of 68 exit 0.
