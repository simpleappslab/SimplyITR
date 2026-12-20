import test from 'node:test';
import assert from 'node:assert/strict';
import { itruRate, itruAssessmentYears, itruCompute, advanceTaxSchedule, readNoticeText, savingsGaps } from '../public/js/tools.js';

test('updated return rate by time since end of AY', () => {
  assert.equal(itruRate('2025-26', '2026-12-20').rate, 0.25);
  assert.equal(itruRate('2024-25', '2026-12-20').rate, 0.5);
  assert.equal(itruRate('2023-24', '2026-12-20').rate, 0.6);
  assert.equal(itruRate('2022-23', '2026-12-20').rate, 0.7);
  assert.equal(itruRate('2021-22', '2026-12-20'), null);
  assert.deepEqual(itruAssessmentYears('2026-12-20').map((x) => x.ay), ['2026-27', '2025-26', '2024-25', '2023-24', '2022-23']);
  assert.deepEqual(itruCompute({ taxAndInterest: 50000, paid: 10000, rate: 0.5 }), { aggregate: 40000, additional: 20000, payable: 60000 });
});
test('advance tax schedule', () => {
  assert.equal(advanceTaxSchedule(9000).needed, false);
  const s = advanceTaxSchedule(100000);
  assert.deepEqual(s.rows.map((r) => r.instalment), [15000, 30000, 30000, 25000]);
});
test('reads a notice', () => {
  const n = readNoticeText('Intimation under section 143(1) of the Income-tax Act, 1961 PAN ABCDE1234F Assessment Year: 2025-26 DIN: CPC/2526/A1/123456789 Net amount payable 12,340');
  assert.equal(n.section, '143(1)'); assert.equal(n.match, '143-1'); assert.equal(n.ay, '2025-26'); assert.equal(n.demand, 12340); assert.equal(n.pan, 'ABCDE1234F');
});
test('savings gaps', () => {
  const g = savingsGaps({ c80: 100000, ccd1b: 50000, d80Self: 25000 });
  assert.deepEqual(g.map((x) => x.key), ['80C', '80D parents', '80CCD(2)']);
});
