// 1.6.4 PR 5 (owner, 2026-12-11): partial repayments. The amount is capped at the smaller of what the payer owes and
// what the receiver is owed, so a repayment never turns a debt around. Written before the code. Sample data only.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { balances, settle, repayCap, parseRepay } from '../src/js/core/split.js';

const P = [{ id: 'pa', name: "משתתף א'" }, { id: 'pb', name: "משתתף ב'" }, { id: 'pc', name: "משתתף ג'" }];
const ex = (id, minor, paidBy, more = {}) => ({ id, amountMinor: minor, currency: 'ILS', rate: 1, baseMinor: minor, category: 'food', date: '2030-12-22', destinationId: null, description: id, note: '', method: 'card', status: 'paid', paidBy, ...more });
// the plan's worked example: א' is owed 266.66, ב' owes 93.33, ג' owes 173.33
const E = [
  ex('e1', 90000, 'pa', { sharedBy: ['pa', 'pb', 'pc'] }),
  ex('e2', 10000, 'pb', { sharedBy: ['pa', 'pb', 'pc'] }),
  ex('e3', 20000, 'pc', { split: { mode: 'percent', shares: { pa: 5000, pb: 3000, pc: 2000 } } }),
];
const R = [{ id: 'r1', from: 'pb', to: 'pa', minor: 20000, date: '2030-12-23' }];

test('R164-1: the cap is the smaller of the debt and the credit', () => {
  assert.deepEqual(balances(E, P, R), { pa: 26666, pb: -9333, pc: -17333 });
  assert.equal(repayCap(E, P, R, 'pb', 'pa'), 9333);
  assert.equal(repayCap(E, P, R, 'pc', 'pa'), 17333);
  // two people who both owe: nothing can go between them
  assert.equal(repayCap(E, P, R, 'pc', 'pb'), 0);
  // the wrong way round: the one who is owed does not pay
  assert.equal(repayCap(E, P, R, 'pa', 'pb'), 0);
  // the cap never goes below a suggested move
  for (const m of settle(balances(E, P, R))) assert.ok(m.minor <= repayCap(E, P, R, m.from, m.to), JSON.stringify(m));
});

test('R164-2: the amount: whole agorot, more than 0, not more than the cap', () => {
  assert.deepEqual(parseRepay('50', 9333), { minor: 5000 });
  assert.deepEqual(parseRepay(' 93.33 ', 9333), { minor: 9333 });
  assert.deepEqual(parseRepay('93,33', 9333), { minor: 9333 });
  assert.deepEqual(parseRepay('93.34', 9333), { error: 'repay.over', max: 9333 });
  assert.deepEqual(parseRepay('500', 9333), { error: 'repay.over', max: 9333 });
  assert.deepEqual(parseRepay('0', 9333), { error: 'repay.positive' });
  assert.deepEqual(parseRepay('0.00', 9333), { error: 'repay.positive' });
  assert.deepEqual(parseRepay('-5', 9333), { error: 'repay.positive' });
  assert.deepEqual(parseRepay('10.555', 9333), { error: 'repay.agorot' });
  assert.deepEqual(parseRepay('', 9333), { error: 'repay.invalid' });
  assert.deepEqual(parseRepay('abc', 9333), { error: 'repay.invalid' });
  // nothing left to repay: any amount is over
  assert.deepEqual(parseRepay('1', 0), { error: 'repay.over', max: 0 });
});

test('R164-3: a partial repayment lowers the debt and keeps its direction; the rest stays suggested', () => {
  const after = balances(E, P, [...R, { id: 'r2', from: 'pb', to: 'pa', minor: 5000, date: '2030-12-24' }]);
  assert.deepEqual(after, { pa: 21666, pb: -4333, pc: -17333 });
  assert.deepEqual(settle(after), [{ from: 'pc', to: 'pa', minor: 17333 }, { from: 'pb', to: 'pa', minor: 4333 }]);
});

test('R164-4: no amount the cap allows turns a debt around', () => {
  for (const [from, to] of [['pb', 'pa'], ['pc', 'pa']]) {
    const cap = repayCap(E, P, R, from, to);
    for (const minor of [1, 2, Math.floor(cap / 3), cap - 1, cap]) {
      const ok = parseRepay((minor / 100).toFixed(2), cap);
      assert.equal(ok.minor, minor);
      const b = balances(E, P, [...R, { id: 'x', from, to, minor, date: '2030-12-24' }]);
      assert.ok(b[from] <= 0 && b[to] >= 0, `${from}>${to} ${minor}: ${JSON.stringify(b)}`);
    }
  }
});

test('R164-5: the version rose to 1.6.4 in all three places (now 1.7.13, pinned by R177-5) (rule 18)', async () => {
  const fs = await import('node:fs');
  const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
  assert.equal(JSON.parse(read('package.json')).version, '1.7.13');
  assert.equal(JSON.parse(read('config/app.config.json')).appVersion, '1.7.13');
  assert.match(read('sw.js'), /const VERSION = '1\.7\.13';/);
});

test('R164-6: the texts exist in Hebrew and English, and the confirm sheet has the amount field', async () => {
  const fs = await import('node:fs');
  const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
  for (const lang of ['he', 'en']) {
    const d = JSON.parse(read(`locales/${lang}.json`));
    for (const k of ['repay.amount', 'repay.over', 'repay.positive', 'repay.agorot', 'repay.invalid', 'split.repaidPart']) assert.ok(d[k], `${lang} ${k}`);
    assert.match(d['repay.over'], /\{max\}/, lang);
  }
  const html = read('index.html');
  assert.match(html, /<dialog[^>]*id="dlg-confirm"[\s\S]*?name="repay-amount"[\s\S]*?<\/dialog>/);
});
