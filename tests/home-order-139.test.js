// 1.3.9 (owner, 2026-12-05): on a phone the whole "shortcuts" section (Travel Talk + the four tiles) sits above
// the countdown card ("today") and the tasks card ("home-lists"). Setup, while not done, stays above everything
// except the pass. Written before the change (rule 12): ran and failed on an assertion first.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readText } from './helpers.js';

function phoneOrders() {
  const css = readText('src/css/main.css');
  const i = css.indexOf('@media (max-width: 1023.98px) {\n  .home-grid > .col { display: contents; }');
  assert.ok(i >= 0, 'phone flow block exists in main.css');
  const block = css.slice(i, css.indexOf('\n}', i));
  const order = (sel) => {
    const m = new RegExp(sel.replace(/[.[\]="]/g, '\\$&') + '\\s*\\{\\s*order:\\s*(\\d+)').exec(block);
    assert.ok(m, `order set for ${sel}`);
    return Number(m[1]);
  };
  return { pass: order('.home .pass'), setup: order('.home .setup'), today: order('.home .today'), lists: order('.home .home-lists'), tools: order('.home .tools'), setupDone: order('.home[data-setup="done"] .setup') };
}

test('HO-1 phone: shortcuts come right after the pass/setup and before "today" and the tasks card', () => {
  const o = phoneOrders();
  assert.ok(o.pass < o.tools, 'pass above shortcuts');
  assert.ok(o.setup <= o.tools, 'unfinished setup stays above shortcuts');
  assert.ok(o.tools < o.today, 'shortcuts above the countdown card');
  assert.ok(o.tools < o.lists, 'shortcuts above the tasks card');
  assert.ok(o.today <= o.lists, 'today still above the tasks card');
  assert.ok(o.setupDone > o.lists, 'finished setup still goes to the bottom');
});
