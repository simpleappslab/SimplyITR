import test from 'node:test';
import assert from 'node:assert/strict';
import { computeTax, compareRegimes, hraExemption, oldRegimeAllowed } from '../public/js/tax.js';

const base = (o = {}) => ({
  profile: { ageGroup: 'normal', resident: true },
  salary: {}, deductions: {}, otherSources: {}, capitalGains: {}, houseProperties: [],
  taxesPaid: {}, filing: { dueDate: '2026-07-31', filingDate: '2026-07-15' }, ...o,
});

test('new regime: 12.75L salary is tax free', () => {
  const r = computeTax(base({ salary: { s17_1: 1275000 } }), 'new');
  assert.equal(r.totalIncome, 1200000);
  assert.equal(r.tax.netTax, 0);
});

test('new regime: 16L taxable', () => {
  const r = computeTax(base({ salary: { s17_1: 1675000 } }), 'new');
  assert.equal(r.totalIncome, 1600000);
  assert.equal(r.tax.netTax, 124800);
});

test('new regime marginal relief just above 12L', () => {
  const r = computeTax(base({ salary: { s17_1: 1285000 } }), 'new');
  assert.equal(r.totalIncome, 1210000);
  assert.equal(r.tax.taxAfterRebate, 10000);
  assert.equal(r.tax.netTax, 10400);
});

test('old regime with deductions', () => {
  const r = computeTax(base({
    salary: { s17_1: 1300000, hraExempt: 50000, profTax: 2500 },
    deductions: { c80: 200000, d80Self: 20000 },
  }), 'old');
  // 13L - 50k HRA - 50k std - 2.5k PT = 11,97,500 ; - 1.5L - 20k = 10,27,500
  assert.equal(r.totalIncome, 1027500);
  // 12,500 + 1,00,000 + 27,500*30% = 1,20,750 ; cess 4,830
  assert.equal(r.tax.netTax, 125580);
});

test('old regime rebate under 5L', () => {
  const r = computeTax(base({ salary: { s17_1: 550000 } }), 'old');
  assert.equal(r.totalIncome, 500000);
  assert.equal(r.tax.netTax, 0);
});

test('LTCG 112A exemption of 1.25L and 12.5% rate', () => {
  const r = computeTax(base({ salary: { s17_1: 2075000 }, capitalGains: { ltcg112A: 225000 } }), 'new');
  assert.equal(r.tax.tax112A, 12500);
});

test('late filing: 234F and 234A', () => {
  const r = computeTax(base({
    salary: { s17_1: 1675000 }, taxesPaid: { tdsSalary: 100000 },
    filing: { dueDate: '2026-07-31', filingDate: '2026-12-20' },
  }), 'new');
  assert.equal(r.interest.fee234F, 5000);
  assert.equal(r.interest.int234A, Math.round(24800 * 0.01 * 5));
  assert.ok(r.payable > 0);
});

test('HRA exemption', () => {
  assert.equal(hraExemption({ hraReceived: 240000, basicDA: 600000, rentPaid: 300000, metro: true }), 240000);
  assert.equal(hraExemption({ hraReceived: 240000, basicDA: 600000, rentPaid: 200000, metro: false }), 140000);
});

test('old regime not allowed for belated return', () => {
  assert.equal(oldRegimeAllowed({ filing: { dueDate: '2026-07-31', filingDate: '2026-12-20' } }), false);
  assert.equal(oldRegimeAllowed({ filing: { returnType: 'revised', originalOnTime: true, filingDate: '2026-12-20' } }), true);
});

test('surcharge marginal relief at 50L', () => {
  const r = computeTax(base({ salary: { s17_1: 5085000 } }), 'new');
  assert.equal(r.totalIncome, 5010000);
  const at50 = computeTax(base({ salary: { s17_1: 5075000 } }), 'new');
  // extra tax+surcharge should not exceed extra income (10,000) (before cess)
  const diff = (r.tax.taxAfterRebate + r.tax.surcharge) - (at50.tax.taxAfterRebate + at50.tax.surcharge);
  assert.ok(diff <= 10000 + 1, `diff ${diff}`);
});
