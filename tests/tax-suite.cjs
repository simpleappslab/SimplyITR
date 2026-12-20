const T = require('../public/tax.js');
let pass=0, fail=0;
function eq(name, got, want, tol){
  tol = tol==null?1:tol;
  const ok = Math.abs(got-want) <= tol;
  if(ok){pass++; console.log('  PASS', name, '=', Math.round(got));}
  else {fail++; console.log('  FAIL', name, 'got', Math.round(got), 'want', want);}
}
const base = (o)=>Object.assign({assessmentYear:'2026-27', age:35, residentialStatus:'RES'}, o);

console.log('\n1. Salary 15,00,000 — new regime (ClearTax worked example: 97,500)');
let r = T.computeRegime(base({salary:{gross:1500000}}), 'new');
eq('total income', r.totalIncome, 1425000);
eq('tax incl cess', r.netTaxLiability, 97500);

console.log('\n2. Salary 12,75,000 — new regime, rebate makes it nil');
r = T.computeRegime(base({salary:{gross:1275000}}), 'new');
eq('total income', r.totalIncome, 1200000);
eq('rebate 87A', r.rebate87A, 60000);
eq('tax', r.netTaxLiability, 0);

console.log('\n3. Anban: salary 25L, HRA 4L, 80C 1.5L, 80D 25k (ClearTax: new 3,19,800 / old 3,90,000)');
const anban = base({ salary:{gross:2500000, exempt:{hra:400000}},
                     deductions:{s80C:150000, s80D:25000} });
let cmp = T.compare(anban);
eq('new regime', cmp.new.netTaxLiability, 319800);
eq('old regime', cmp.old.netTaxLiability, 390000);
eq('recommended is new', cmp.recommended==='new'?1:0, 1);

console.log('\n4. LTCG 112A 3,07,000 only (TaxGuru: 23,660 incl cess) — non-resident so no basic-exemption set-off');
r = T.computeRegime(base({residentialStatus:'NR', capitalGains:{ltcg112A_post23Jul2024:307000}}), 'new');
eq('112A exemption', r.capitalGains.exempt112A, 125000);
eq('tax incl cess', r.netTaxLiability, 23660);

console.log('\n5. Marginal relief at 12,10,000 (new regime)');
r = T.computeRegime(base({salary:{gross:1285000}}), 'new');
eq('total income', r.totalIncome, 1210000);
eq('tax capped at excess over 12L + cess', r.netTaxLiability, 10400);

console.log('\n6. Salary 60L — surcharge 10% (new regime)');
r = T.computeRegime(base({salary:{gross:6000000}}), 'new');
eq('surcharge rate', r.surchargeRate, 0.10, 0.001);
// 59.25L taxable: 0+20k+40k+60k+80k+100k+ (59.25-24)*0.30 = 300000+1057500 = 1357500
eq('tax before rebate', r.taxBeforeRebate, 1357500);
eq('surcharge', r.surcharge, 135750);
eq('net', r.netTaxLiability, Math.round((1357500+135750)*1.04));

console.log('\n7. Old regime senior citizen, 6,00,000 pension, 80TTB 50k');
r = T.computeRegime(base({age:67, salary:{gross:600000}, otherSources:{depositInterest:60000},
                          deductions:{s80TTB:50000}}), 'old');
// 600000-50000 std = 550000 + 60000 = 610000 - 50000 = 560000
eq('total income', r.totalIncome, 560000);
// 3L nil; 3-5L @5% = 10000; 5-5.6L @20% = 12000 => 22000 + cess
eq('tax', r.netTaxLiability, Math.round(22000*1.04));

console.log('\n8. New regime disallows 80C');
r = T.computeRegime(base({salary:{gross:1000000}, deductions:{s80C:150000}}), 'new');
eq('deductions allowed', r.deductions.total, 0);
eq('80C flagged as disallowed', r.deductions.disallowedInNewRegime.s80C_group, 150000);

console.log('\n9. House property loss capped at 2L');
r = T.computeRegime(base({salary:{gross:1500000},
    houseProperties:[{type:'SOP', interest:350000}]}), 'old');
eq('SOP interest capped at 2L', -r.houseProperty.gross, 200000);
eq('loss set off', r.houseProperty.lossSetOff, 200000);

console.log('\n10. Employer NPS 80CCD(2) allowed in new regime at 14% of basic+DA');
r = T.computeRegime(base({salary:{gross:2000000, basicPlusDA:1000000},
    deductions:{s80CCD2:200000}}), 'new');
eq('80CCD(2) capped at 14%', r.deductions.items.s80CCD2, 140000);

console.log('\n11. STCG 111A 20% post 23-Jul-2024, with salary');
r = T.computeRegime(base({salary:{gross:1000000}, capitalGains:{stcg111A_post23Jul2024:500000}}), 'new');
eq('STCG tax @20%', r.taxOnSpecial, 100000);

console.log('\n12. Break-even deduction for 15L salary');
const be = T.breakEvenDeduction(base({salary:{gross:1500000}}));
console.log('   break-even old-regime deduction needed:', be);
eq('break-even is plausible', be>200000 && be<700000 ?1:0, 1);

console.log('\n13. AY 2027-28 mirrors AY 2026-27 slabs');
let a=T.computeRegime(base({salary:{gross:1500000}}),'new');
let b=T.computeRegime(base({assessmentYear:'2027-28',age:35,residentialStatus:'RES',salary:{gross:1500000}}),'new');
eq('same tax both years', b.netTaxLiability, a.netTaxLiability);

console.log('\n'+pass+' passed, '+fail+' failed');
process.exit(fail?1:0);
