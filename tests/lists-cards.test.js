import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const view = readFileSync(new URL('../src/js/checklist-view.js', import.meta.url), 'utf8');
test('stage3: tasks section sits above the checklist', () => {
  assert.ok(html.indexOf('id="tasks-title"') < html.indexOf('id="list-title"'));
});
test('stage3: group cards are open by default with a close toggle', () => {
  assert.match(view, /closedGroups: new Set\(\)/);
  assert.match(view, /group-toggle/);
  assert.match(view, /ul\.hidden = closed/);
});
