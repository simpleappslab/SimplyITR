/* The engines carry their own assertion suites, which run standalone with
   `node tests/tax-suite.cjs`. Rather than restate 76 assertions here, run each
   suite and require a clean exit and a zero failure count — so CI fails for the
   same reason the suite does, and there is one place to add a case. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));

function run(suite){
  return execFileSync(process.execPath, [join(here, suite)], { encoding:'utf8' });
}

test('tax engine: slabs, rebate, surcharge, cess and interest', () => {
  const out = run('tax-suite.cjs');
  assert.match(out, /0 failed/, out.slice(-1500));
  assert.match(out, /(\d+) passed/);
  assert.ok(Number(out.match(/(\d+) passed/)[1]) >= 26, 'suite shrank unexpectedly');
});

test('capital gains: FIFO, grandfathering, the 23-Jul-2024 split, F&O turnover', () => {
  const out = run('gains-suite.cjs');
  assert.match(out, /0 failed/, out.slice(-1500));
  assert.ok(Number(out.match(/(\d+) passed/)[1]) >= 50, 'suite shrank unexpectedly');
});
