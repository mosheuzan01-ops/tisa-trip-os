// 1.3.0: capture the reference of the platinum pass from the base commit (run it on 199b694, before any 1.3.0 CSS).
// Light and dark, 390 and 1440, front and back. Writes <id>-card.png, <id>-shadow.png, styles.json, tokens.json, meta.json.
// QA_OUT (default docs/evidence/1.3.0/pass-baseline), PORT (default 8241). Sample trip only (rule 16).
const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');
const { execSync } = require('node:child_process');
const { ROOT, startServer } = require('./lib/cloud-owner.cjs');
const { STATES, openHome, flipTo, capture, sha } = require('./lib/pass-guard.cjs');

const OUT = path.resolve(ROOT, process.env.QA_OUT ?? 'docs/evidence/1.3.0/pass-baseline');
fs.mkdirSync(OUT, { recursive: true });
const PORT = Number(process.env.PORT ?? 8241);

(async () => {
  const { server, base } = await startServer(PORT);
  const browser = await chromium.launch();
  const ver = browser.version();
  const styles = {}; const tokens = {}; const files = {};
  try {
    for (const s of STATES) {
      const { ctx, page } = await openHome(browser, base, s);
      await flipTo(page, s.side);
      const c = await capture(page);
      for (const kind of ['card', 'shadow']) { const f = `${s.id}-${kind}.png`; fs.writeFileSync(path.join(OUT, f), c[kind]); files[f] = sha(c[kind]); }
      styles[s.id] = c.styles; tokens[`${s.theme}`] = c.tokens;
      await ctx.close();
    }
  } finally { await browser.close(); server.kill(); }
  fs.writeFileSync(path.join(OUT, 'styles.json'), `${JSON.stringify(styles, null, 1)}\n`);
  fs.writeFileSync(path.join(OUT, 'tokens.json'), `${JSON.stringify(tokens, null, 1)}\n`);
  const commit = execSync('git rev-parse HEAD', { cwd: ROOT }).toString().trim();
  fs.writeFileSync(path.join(OUT, 'meta.json'), `${JSON.stringify({ commit, chromium: ver, states: STATES.map((s) => s.id), files }, null, 1)}\n`);
  console.log('baseline from', commit, '->', Object.keys(files).length, 'images in', OUT);
})().catch((e) => { console.error(e); process.exit(1); });
