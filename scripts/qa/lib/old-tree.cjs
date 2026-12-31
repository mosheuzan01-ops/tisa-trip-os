// The app as it was at an older commit, for checks that compare "now" with "then" in the same browser. The files come
// from git (git archive) and go to a temporary folder outside the repo; nothing is checked out and nothing is installed.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', '..', '..');

/** Returns { dir, remove }. Fails with a clear message in a shallow clone that does not hold the commit. */
function oldTree(commit) {
  try { execFileSync('git', ['cat-file', '-e', `${commit}^{commit}`], { cwd: ROOT, stdio: 'ignore' }); } catch {
    throw new Error(`commit ${commit} is not in this clone; run: git fetch --unshallow origin`);
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `tisa-${commit}-`));
  const tar = path.join(dir, 'tree.tar');
  execFileSync('git', ['archive', '--format=tar', '-o', tar, commit], { cwd: ROOT });
  execFileSync('tar', ['-xf', tar, '-C', dir]);
  fs.rmSync(tar);
  return { dir, remove: () => fs.rmSync(dir, { recursive: true, force: true }) };
}

module.exports = { oldTree };
