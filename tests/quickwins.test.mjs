/* Enhancements, batch 1: the full AIS check, the HRA calculator, the 80C
   breakdown and the computation sheet as a PDF. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const T = require('../public/tax.js');
const C = require('../public/checks.js');
const P = require('../public/parse.js');
const PDF = require('../public/sheetpdf.js');

/* ---------- AIS check ---------- */
const ais = (o) => Object.assign({ salary:0, interestSavings:0, interestDeposits:0, dividend:0, rent:0,
                                   securitiesSale:0, mutualFundSale:0 }, o);
const byKey = (list, key) => list.find((x) => x.key === key);

test('AIS check flags dividends that are missing from the return', () => {
  const r = C.reconcileAIS(ais({ dividend:42000 }), { dividend:0 });
  assert.equal(byKey(r, 'dividend').level, 'warn');
  assert.match(byKey(r, 'dividend').detail, /42,000/);
  assert.equal(byKey(C.reconcileAIS(ais({ dividend:42000 }), { dividend:41800 }), 'dividend').level, 'ok');
});

test('AIS check flags salary that is missing or short', () => {
  assert.equal(byKey(C.reconcileAIS(ais({ salary:1800000 }), {}), 'salary').level, 'warn');
  const short = byKey(C.reconcileAIS(ais({ salary:2400000 }), { salaryGross:1800000 }), 'salary');
  assert.match(short.title, /differs/);
  assert.equal(byKey(C.reconcileAIS(ais({ salary:1800000 }), { salaryGross:1810000 }), 'salary').level, 'ok');
});

test('AIS check flags rent received with no let-out property', () => {
  const r = byKey(C.reconcileAIS(ais({ rent:300000 }), { rentDeclared:0 }), 'rent');
  assert.match(r.title, /no let-out property/);
  assert.equal(byKey(C.reconcileAIS(ais({ rent:300000 }), { rentDeclared:300000 }), 'rent').level, 'ok');
});

test('AIS check flags shares sold with no capital gains entered', () => {
  const r = byKey(C.reconcileAIS(ais({ securitiesSale:500000 }), { hasCapitalGains:false }), 'sales');
  assert.equal(r.level, 'warn');
  assert.match(r.detail, /5,00,000/);
  const ok = byKey(C.reconcileAIS(ais({ securitiesSale:500000 }), { hasCapitalGains:true, cgDeclared:40000 }), 'sales');
  assert.equal(ok.level, 'ok');
  const gap = byKey(C.reconcileAIS(ais({ securitiesSale:500000, mutualFundSale:300000 }),
    { hasCapitalGains:true, cgDeclared:40000, saleProceeds:500000 }), 'sales');
  assert.match(gap.title, /Sale value differs/);
});

test('AIS check still compares interest, and says nothing without AIS', () => {
  assert.equal(byKey(C.reconcileAIS(ais({ interestDeposits:80000 }), { depositInterest:20000 }), 'interest').level, 'warn');
  assert.deepEqual(C.reconcileAIS(null, {}), []);
});

/* ---------- HRA ---------- */
test('HRA is the least of the three limits (rent limit binds)', () => {
  // basic+DA 6L, HRA 3L, rent 2.4L, non-metro: 3L, 2.4L - 60k = 1.8L, 40% = 2.4L
  const r = T.hraExemption({ received:300000, salary:600000, rentPaid:240000, city:'Indore', ay:'2026-27' });
  assert.equal(r.exempt, 180000);
  assert.equal(r.limitedBy, 'rent');
  assert.equal(r.taxable, 120000);
});

test('HRA in a 50% city', () => {
  const r = T.hraExemption({ received:200000, salary:600000, rentPaid:480000, city:'Mumbai', ay:'2026-27' });
  assert.equal(r.metro, true);
  assert.equal(r.exempt, 200000);            // received is lowest: 2L vs 4.2L vs 3L
  assert.equal(r.limitedBy, 'received');
});

test('Bengaluru gets 50% only from AY 2027-28 (Income-tax Rules, 2026)', () => {
  const args = { received:400000, salary:600000, rentPaid:600000, city:'Bangalore' };
  assert.equal(T.hraExemption({ ...args, ay:'2026-27' }).exempt, 240000);   // 40%
  assert.equal(T.hraExemption({ ...args, ay:'2027-28' }).exempt, 300000);   // 50%
  assert.ok(T.hraCities('2027-28').includes('Hyderabad'));
});

test('no rent paid means no HRA exemption', () => {
  assert.equal(T.hraExemption({ received:300000, salary:600000, rentPaid:0, city:'Delhi', ay:'2026-27' }).exempt, 0);
});

/* ---------- 80C ---------- */
test('80C items add up, and share the 1.5 lakh ceiling with 80CCC and 80CCD(1)', () => {
  assert.equal(T.sum80C({ epf:86400, ppf:50000, elss:30000, lifeInsurance:12000 }), 178400);
  const c = T.ceiling80C({ s80C:120000, s80CCC:10000, s80CCD1:40000 });
  assert.equal(c.allowed, 150000);
  assert.equal(c.over, 20000);
  assert.equal(c.room, 0);
  const r = T.computeRegime({ assessmentYear:'2026-27', age:35, salary:{ gross:1500000 },
    deductions:{ s80C:T.sum80C({ epf:86400, ppf:150000 }) } }, 'old');
  assert.equal(r.deductions.items.s80C_group, 150000);
});

test('Form 16 reader picks up the employee PF contribution, not the employer one', () => {
  const text = [
    "Employer's contribution to provident fund 86,400.00",
    "Employee's contribution to Provident Fund 86,400.00",
    'Section 80C 1,50,000.00 1,50,000.00'
  ].join('\n');
  assert.equal(P.parseForm16Text(text).epf, 86400);
  assert.equal(P.parseForm16Text('Gross Salary 12,00,000.00').epf, null);
});

/* ---------- PDF ---------- */
test('the computation sheet PDF is well formed', () => {
  const lines = ['STATEMENT OF INCOME', 'Gross salary'.padEnd(46) + 'Rs. 12,00,000', 'Rupee sign \u20b9 and dash \u2014 fold to ASCII'];
  for (let i = 0; i < 100; i++) lines.push('line ' + i);
  const pdf = PDF.build(lines, { title:'Statement of income' });
  assert.match(pdf, /^%PDF-1\.4/);
  assert.match(pdf, /\/Count 2 /);                              // 61 lines a page, so 103 lines span two
  assert.ok(pdf.includes('(Rupee sign Rs. and dash - fold to ASCII)'));
  // every xref offset points at its object
  const start = +pdf.match(/startxref\n(\d+)/)[1];
  const table = pdf.slice(start).split('\n').slice(3).filter((l) => / 00000 n $/.test(l));
  table.forEach((l, i) => assert.equal(pdf.slice(+l.slice(0, 10)).indexOf((i + 1) + ' 0 obj'), 0));
  assert.equal(PDF.toBytes(pdf).length, pdf.length);
});
