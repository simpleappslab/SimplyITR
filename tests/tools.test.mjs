/* Enhancements 6 to 8: the updated-return calculator and s.140B tax, the
   next-year planner with advance tax, the notice reader, losses brought
   forward from earlier years, and the password-protected backup. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const T = require('../public/tax.js');
const TL = require('../public/tools.js');
const V = require('../public/vault.js');

const base = (o) => Object.assign({ assessmentYear:'2026-27', age:35, residentialStatus:'RES' }, o);

/* ---------- updated return ---------- */
test('ITR-U rate steps from 25% to 70% at each anniversary of the end of the assessment year', () => {
  // AY 2024-25 ends 31 March 2025
  assert.equal(T.itruRate('2024-25', '2025-12-01').rate, 0.25);
  assert.equal(T.itruRate('2024-25', '2026-03-31').rate, 0.25);
  assert.equal(T.itruRate('2024-25', '2026-04-01').rate, 0.50);
  assert.equal(T.itruRate('2024-25', '2027-06-30').rate, 0.60);
  assert.equal(T.itruRate('2024-25', '2029-03-31').rate, 0.70);
  assert.equal(T.itruRate('2024-25', '2029-04-01'), null);       // past 48 months
  assert.equal(T.itruRate('2024-25', '2026-01-01').lastDate, '2029-03-31');
});

test('ITR-U additional tax is on tax and interest less taxes paid, with refunds added back', () => {
  const r = T.itruCompute({ rate:0.5, taxAndInterest:120000, paid:20000, refund:10000 });
  assert.equal(r.aggregate, 110000);
  assert.equal(r.additional, 55000);
  assert.equal(r.payable, 165000);
});

test('an updated return in the app adds s.140B tax to what is payable', () => {
  const r = T.computeRegime(base({ filingType:'UPDATED', filingDate:'2027-06-01', salary:{ gross:2000000 },
    taxesPaid:{ tdsSalary:100000 }, updatedReturn:{ refundReceived:5000 } }), 'new');
  assert.equal(r.netTaxLiability, 192400);
  assert.equal(r.updatedReturn.rate, 0.25);
  assert.equal(r.updatedReturn.base, 97400);         // 1,92,400 - 1,00,000 + 5,000
  assert.equal(r.updatedReturn.additionalTax, 24350);
  assert.equal(r.amountPayable, 121750);             // 92,400 + 24,350 + refund repaid
  assert.equal(T.computeRegime(base({ salary:{ gross:2000000 } }), 'new').updatedReturn, null);
});

/* ---------- advance tax and the planner ---------- */
test('advance tax: four instalments, 15/45/75/100%', () => {
  const s = TL.advanceTaxSchedule(100000, { fyStart:2026 });
  assert.deepEqual(s.rows.map((r) => [r.date, r.cumulative, r.instalment]), [
    ['2026-06-15', 15000, 15000], ['2026-09-15', 45000, 30000],
    ['2026-12-15', 75000, 30000], ['2027-03-15', 100000, 25000]]);
});

test('advance tax: none under 10,000, none for a senior without business, one date for presumptive', () => {
  assert.equal(TL.advanceTaxSchedule(9999, { fyStart:2026 }).needed, false);
  assert.equal(TL.advanceTaxSchedule(50000, { fyStart:2026, seniorNoBusiness:true }).reason, 'senior');
  const p = TL.advanceTaxSchedule(50000, { fyStart:2026, presumptiveOnly:true });
  assert.deepEqual(p.rows.map((r) => [r.date, r.instalment]), [['2027-03-15', 50000]]);
});

test('planner projects next year and finds the tax salary TDS will not cover', () => {
  const pr = TL.projectNextYear(base({ salary:{ gross:1500000 }, otherSources:{ depositInterest:400000 },
    capitalGains:{ stcg111A_post23Jul2024:200000 }, answers:{} }), { growth:10 }, T);
  assert.equal(pr.input.assessmentYear, '2027-28');
  assert.equal(pr.input.salary.gross, 1650000);
  assert.deepEqual(pr.input.capitalGains, {});
  assert.ok(pr.taxBeyondSalary > 10000);
  assert.equal(pr.advanceTax.needed, true);
  assert.equal(pr.advanceTax.rows[0].date, '2026-06-15');
});

/* ---------- notices ---------- */
test('notice reader finds the section, year, DIN and demand', () => {
  const r = TL.readNoticeText('Intimation u/s 143(1)(a) for Assessment Year 2025-26. DIN: ITBA/AST/S/143(1)/2025-26/1234567890(1) PAN ABCDE1234F Net amount payable  \u20b9 12,340 respond within 30 days');
  assert.equal(r.section, '143(1)(a)');
  assert.equal(r.match, '143-1a');
  assert.equal(r.ay, '2025-26');
  assert.equal(r.pan, 'ABCDE1234F');
  assert.equal(r.demand, 12340);
  assert.equal(r.respondBy, '30 days');
});

/* ---------- losses brought forward ---------- */
test('brought-forward capital losses: long-term only against long-term, short-term against any', () => {
  const r = T.computeRegime(base({ capitalGains:{ ltcg112A_post23Jul2024:400000, stcg111A_post23Jul2024:100000 },
    broughtForwardLosses:[{ ay:'2023-24', shortTermCapital:150000, longTermCapital:100000 }] }), 'new');
  // LT 4L - 1L = 3L; ST 1.5L clears STCG 1L then 0.5L of LTCG: 2.5L, less 1.25L exemption
  assert.deepEqual(r.capitalGains.buckets.map((b) => [b.key, b.amount]), [['ltcg112A_post', 125000]]);
  assert.equal(r.broughtForward.setOff, 250000);
});

test('brought-forward business loss never touches salary; speculative only speculative', () => {
  const r = T.computeRegime(base({ salary:{ gross:1500000 }, business:{ netProfit:200000, speculativeProfit:50000 },
    broughtForwardLosses:[{ ay:'2022-23', business:500000, speculative:80000 }] }), 'old');
  assert.equal(r.grossTotalIncome, 1450000);               // salary only; business wiped out
  const left = Object.fromEntries(r.broughtForward.rows.map((x) => [x.type, x.left]));
  assert.deepEqual(left, { business:300000, speculative:30000 });
  assert.equal(r.lossesCarriedForward.business, 300000);
});

test('brought-forward house-property loss: against house property only, and not under the new regime', () => {
  const input = base({ houseProperties:[{ type:'LOP', annualRent:300000 }],
    broughtForwardLosses:[{ ay:'2022-23', houseProperty:100000 }] });
  assert.equal(T.computeRegime(input, 'old').grossTotalIncome, 110000);   // 2.1L - 1L
  const nw = T.computeRegime(input, 'new');
  assert.equal(nw.grossTotalIncome, 210000);
  assert.equal(nw.lossesCarriedForward.houseProperty, 100000);
});

test('losses lapse after eight years, speculative after four, and set off oldest first', () => {
  const p = T.broughtForwardPools([
    { ay:'2017-18', business:1000 }, { ay:'2018-19', business:2000 },
    { ay:'2021-22', speculative:3000 }, { ay:'2022-23', speculative:4000 }], '2026-27');
  assert.equal(p.total.business, 2000);                       // 2017-18 lapsed after AY 2025-26
  assert.equal(p.total.speculative, 4000);                    // 2021-22 lapsed after AY 2025-26
  assert.deepEqual(p.expired.map((x) => x.ay), ['2017-18', '2021-22']);
  const r = T.computeRegime(base({ business:{ netProfit:2500 },
    broughtForwardLosses:[{ ay:'2020-21', business:2000 }, { ay:'2019-20', business:1000 }] }), 'old');
  assert.deepEqual(r.broughtForward.rows.map((x) => [x.ay, x.setOff]), [['2019-20', 1000], ['2020-21', 1500]]);
});

/* ---------- encrypted backup ---------- */
test('backup round-trips with the right password and refuses a wrong one', async () => {
  const payload = { profiles:[{ id:'self', label:'Me', state:{ personal:{ pan:'ABCDE1234F' } } }] };
  const file = await V.seal(payload, 'correct horse', { iterations:1000 });
  assert.equal(JSON.parse(file).format, 'simplyitr-backup');
  assert.ok(!file.includes('ABCDE1234F'));
  assert.deepEqual(await V.open(file, 'correct horse'), payload);
  await assert.rejects(V.open(file, 'wrong horse'), /Wrong password/);
  await assert.rejects(V.seal(payload, 'short'), /at least 8/);
});
