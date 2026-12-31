// 1.9.16: the FAQ rows are 44px tall, and the small texts of the dark budget get the soft plate (the plane passes behind them).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readText } from './helpers.js';

test('RD1916-1 the FAQ rows of the settings screen have room for a finger', () => {
  const rule = readText('src/css/main.css').match(/\[aria-labelledby="faq-title"\] summary \{([^}]*)\}/)?.[1] ?? '';
  assert.match(rule, /min-height: var\(--tap\)/);
  assert.match(rule, /padding-block: 10px/);
});

test('RD1916-2 the explanation, the rows and the estimate of the dark budget sit on the soft plate the owner approved in 1.4.7', () => {
  const css = readText('src/css/bg-147.css');
  const plate = css.split('\n').find((l) => l.startsWith('html[data-theme="dark"]') && l.includes('.money-base') && l.includes('var(--plate-soft)')) ?? '';
  for (const c of ['.money-explain', '.money-split', '.money-estimate', '.money-base', '.money-counts']) assert.ok(plate.includes(c), c);
});
