/* Regression tests for the bugs found in the December 2026 review.
   One test per bug; each fails on the code before the fix. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const T = require('../public/tax.js');
const G = require('../public/gains.js');

const base = (o) => Object.assign({ assessmentYear:'2026-27', age:35, residentialStatus:'RES' }, o);

test('1. crypto (VDA) income is taxed at a flat 30%', () => {
  const r = T.computeRegime(base({ salary:{ gross:1500000 }, vda:{ netIncome:1000000 } }), 'new');
  assert.equal(r.vdaIncome, 1000000);
  assert.equal(r.taxOnSpecial, 300000);
  // 93,750 on salary + 3,00,000 on VDA, plus 4% cess
  assert.equal(r.netTaxLiability, 409500);
  // a VDA loss is ignored, not set off
  const loss = T.computeRegime(base({ salary:{ gross:1500000 }, vda:{ netIncome:-500000 } }), 'new');
  assert.equal(loss.netTaxLiability, 97500);
});

test('2. old regime sets the unused basic exemption off against special-rate gains', () => {
  const r = T.computeRegime(base({ capitalGains:{ stcg111A_post23Jul2024:700000 } }), 'old');
  assert.equal(r.basicExemptionUsedAgainstCG, 250000);
  assert.equal(r.netTaxLiability, 93600);          // (7L - 2.5L) x 20% + cess
});

test('3. a short-term capital loss is set off against long-term gains', () => {
  const r = T.computeRegime(base({ salary:{ gross:2000000 },
    capitalGains:{ stcg111A_post23Jul2024:-200000, ltcg112A_post23Jul2024:500000 } }), 'new');
  // 5L - 2L = 3L, less the 1.25L exemption = 1.75L at 12.5%
  assert.equal(r.taxOnSpecial, 21875);
  assert.equal(r.capitalGains.setOff.shortTermLoss, 200000);
  // a long-term loss may not touch short-term gains
  const lt = T.computeRegime(base({ capitalGains:{ ltcg112A_post23Jul2024:-100000, stcg111A_post23Jul2024:300000 } }), 'new');
  assert.equal(lt.capitalGains.lossCarriedForward.longTerm, 100000);
});

test('4. a business loss is set off against capital gains, never against salary', () => {
  const r = T.computeRegime(base({ business:{ netProfit:-300000 },
    capitalGains:{ stcg111A_post23Jul2024:1000000 } }), 'old');
  assert.equal(r.grossTotalIncome, 700000);
  const sal = T.computeRegime(base({ salary:{ gross:1575000 }, business:{ netProfit:-300000 } }), 'old');
  assert.equal(sal.salary.net, 1525000);
  assert.equal(sal.grossTotalIncome, 1525000);     // s.71(2A): salary untouched
  assert.equal(sal.lossesCarriedForward.business, 300000);
});

test('5. new regime does not let a house-property loss reduce salary', () => {
  const input = base({ salary:{ gross:2000000 }, houseProperties:[{ type:'LOP', annualRent:0, interest:300000 }] });
  const r = T.computeRegime(input, 'new');
  assert.equal(r.houseProperty.net, 0);
  assert.equal(r.houseProperty.lossCarriedForward, 300000);
  assert.equal(r.netTaxLiability, 192400);
  // the old regime still allows up to 2L
  assert.equal(T.computeRegime(input, 'old').houseProperty.net, -200000);
});

test('6. due dates depend on the return: ITR-3/ITR-4 and audit cases are later', () => {
  assert.equal(T.dueDateFor('2026-27', 'ITR-1', false), '2026-07-31');
  assert.equal(T.dueDateFor('2026-27', 'ITR-2', false), '2026-07-31');
  assert.equal(T.dueDateFor('2026-27', 'ITR-3', false), '2026-08-31');
  assert.equal(T.dueDateFor('2026-27', 'ITR-4', false), '2026-08-31');
  assert.equal(T.dueDateFor('2026-27', 'ITR-3', true), '2026-11-21');
});

test('7. a resident but not ordinarily resident gets the 87A rebate', () => {
  const r = T.computeRegime(base({ residentialStatus:'RNOR', salary:{ gross:1275000 } }), 'new');
  assert.equal(r.netTaxLiability, 0);
});

test('8. government employees get the 14% 80CCD(2) ceiling under the old regime', () => {
  const input = (cat) => base({ personal:{ employerCategory:cat },
    salary:{ gross:2000000, basicPlusDA:1000000 }, deductions:{ s80CCD2:140000 } });
  assert.equal(T.computeRegime(input('CGOV'), 'old').deductions.items.s80CCD2, 140000);
  assert.equal(T.computeRegime(input('SGOV'), 'old').deductions.items.s80CCD2, 140000);
  assert.equal(T.computeRegime(input('OTH'), 'old').deductions.items.s80CCD2, 100000);
});

test('9. FIFO allocates buy charges once across partial sales', () => {
  const m = G.matchFIFO([
    { symbol:'X', side:'BUY',  date:'2025-05-01', qty:100, price:10, charges:100 },
    { symbol:'X', side:'SELL', date:'2025-06-01', qty:50,  price:10 },
    { symbol:'X', side:'SELL', date:'2025-07-01', qty:50,  price:10 }
  ]);
  assert.deepEqual(m.disposals.map((d) => d.charges), [50, 50]);
});

test('10. 80TTB is only for resident senior citizens, who lose 80TTA', () => {
  const young = T.computeRegime(base({ salary:{ gross:1000000 }, otherSources:{ depositInterest:60000 },
    deductions:{ s80TTB:50000 } }), 'old');
  assert.equal(young.deductions.items.s80TTB, undefined);
  assert.equal(young.deductions.notEligible.s80TTB, 50000);
  const senior = T.computeRegime(base({ age:67, otherSources:{ depositInterest:60000 },
    deductions:{ s80TTA:10000, s80TTB:50000 } }), 'old');
  assert.equal(senior.deductions.items.s80TTB, 50000);
  assert.equal(senior.deductions.items.s80TTA, undefined);
});

test('11. 234B runs from 1 April to the filing date, not one month', () => {
  const r = T.computeRegime(base({ salary:{ gross:3000000 }, computeInterest:true, monthsAfterDueDate:0 }), 'new');
  // 4,75,800 assessed tax x 1% x 4 months (April to July)
  assert.equal(r.interest.s234B, 19032);
  const late = T.computeRegime(base({ salary:{ gross:3000000 }, computeInterest:true, monthsAfterDueDate:2 }), 'new');
  assert.equal(late.interest.s234B, Math.floor(475800 * 0.01 * 6));
});

test('12. an intraday loss is not netted against F&O profit', () => {
  const r = T.computeRegime(base({ business:{ netProfit:500000, speculativeProfit:-200000 } }), 'new');
  assert.equal(r.businessIncome, 500000);
  assert.equal(r.lossesCarriedForward.speculative, 200000);
  // but an F&O loss may absorb intraday profit
  const s = T.computeRegime(base({ business:{ netProfit:-100000, speculativeProfit:300000 } }), 'new');
  assert.equal(s.businessIncome, 200000);
});

test('13. one losing trade inside an overall gain leaves nothing to carry forward', () => {
  const m = G.matchFIFO([
    { symbol:'A', side:'BUY',  date:'2025-05-01', qty:10, price:100 },
    { symbol:'A', side:'SELL', date:'2025-06-01', qty:5,  price:80 },
    { symbol:'A', side:'SELL', date:'2025-07-01', qty:5,  price:200 }
  ]);
  const sum = G.summarise(m, 2025);
  assert.ok(sum.losses.shortTerm > 0);             // a losing disposal exists
  const r = T.computeRegime({ assessmentYear:'2026-27', capitalGains:sum.totals }, 'new');
  assert.deepEqual(r.capitalGains.lossCarriedForward, { shortTerm:0, longTerm:0 });
});

test('14. non-residents do not get the senior-citizen exemption', () => {
  const r = T.computeRegime(base({ residentialStatus:'NR', age:65, otherSources:{ other:600000 } }), 'old');
  assert.equal(r.ageBand, 'normal');
  assert.equal(r.taxOnNormal, 32500);              // 2.5L exemption, not 3L
});
