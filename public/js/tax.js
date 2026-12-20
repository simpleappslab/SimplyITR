// Tax engine for FY 2025-26 (AY 2026-27), Income-tax Act 1961.
// Pure functions, no DOM. Amounts are in rupees.

export const AY = '2026-27';
export const FY = '2025-26';
export const DEFAULT_DUE_DATE = '2026-07-31';      // s.139(1) for ITR-1 / ITR-2
export const BELATED_LAST_DATE = '2026-12-31';     // s.139(4)
export const REVISED_LAST_DATE = '2027-03-31';     // s.139(5), extended by Budget 2026

const n = (v) => {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
};
const pos = (v) => Math.max(0, n(v));
export const round10 = (v) => Math.round(v / 10) * 10; // s.288A / 288B rounding

export function slabTax(income, slabs) {
  let tax = 0;
  let prev = 0;
  for (const [upto, rate] of slabs) {
    if (income <= prev) break;
    const top = Math.min(income, upto);
    tax += (top - prev) * rate;
    prev = upto;
  }
  return tax;
}

export const NEW_SLABS = [
  [400000, 0], [800000, 0.05], [1200000, 0.10], [1600000, 0.15],
  [2000000, 0.20], [2400000, 0.25], [Infinity, 0.30],
];

export function oldSlabs(ageGroup) {
  const exempt = ageGroup === 'super' ? 500000 : ageGroup === 'senior' ? 300000 : 250000;
  const rows = [[exempt, 0]];
  if (exempt < 500000) rows.push([500000, 0.05]);
  rows.push([1000000, 0.20], [Infinity, 0.30]);
  return rows;
}

export function basicExemption(regime, ageGroup) {
  if (regime === 'new') return 400000;
  return ageGroup === 'super' ? 500000 : ageGroup === 'senior' ? 300000 : 250000;
}

// HRA exemption u/s 10(13A): least of actual HRA, rent - 10% of salary, 50%/40% of salary
export function hraExemption({ hraReceived, basicDA, rentPaid, metro }) {
  const a = pos(hraReceived);
  const b = pos(pos(rentPaid) - 0.1 * pos(basicDA));
  const c = pos(basicDA) * (metro ? 0.5 : 0.4);
  return Math.round(Math.min(a, b, c));
}

// 80GG: least of 5,000/month, 25% of adjusted total income, rent - 10% of ATI
export function deduction80GG({ rentPaid, adjustedTotalIncome }) {
  const ati = pos(adjustedTotalIncome);
  return Math.round(pos(Math.min(60000, 0.25 * ati, pos(rentPaid) - 0.1 * ati)));
}

function houseIncome(props, regime) {
  // Returns { total, rows }. Self-occupied loss capped at 2L (old regime only);
  // overall HP loss set-off against other heads capped at 2L; under new regime
  // HP loss cannot be set off against other heads.
  const rows = [];
  let total = 0;
  for (const p of props || []) {
    if (p.type === 'let') {
      const gav = pos(p.rent);
      const nav = pos(gav - pos(p.municipalTax));
      const std = Math.round(nav * 0.3);
      const interest = pos(p.interest);
      const inc = nav - std - interest;
      rows.push({ ...p, gav, nav, std, interest, income: inc });
      total += inc;
    } else {
      const interest = regime === 'old' ? Math.min(200000, pos(p.interest)) : 0;
      rows.push({ ...p, gav: 0, nav: 0, std: 0, interest, income: -interest });
      total += -interest;
    }
  }
  let lossCarriedForward = 0;
  if (total < 0) {
    const allowed = regime === 'old' ? -200000 : 0;
    if (total < allowed) {
      lossCarriedForward = allowed - total;
      total = allowed;
    }
  }
  return { total, rows, lossCarriedForward };
}

function surchargeRate(ti, regime) {
  if (ti > 50000000) return regime === 'new' ? 0.25 : 0.37;
  if (ti > 20000000) return 0.25;
  if (ti > 10000000) return 0.15;
  if (ti > 5000000) return 0.10;
  return 0;
}

const SURCHARGE_THRESHOLDS = [5000000, 10000000, 20000000, 50000000];

function monthsBetween(fromISO, toISO) {
  // Number of months or part of a month from `from` (inclusive) to `to`.
  const f = new Date(fromISO + 'T00:00:00');
  const t = new Date(toISO + 'T00:00:00');
  if (t < f) return 0;
  let m = (t.getFullYear() - f.getFullYear()) * 12 + (t.getMonth() - f.getMonth()) + 1;
  return Math.max(0, m);
}

/**
 * Compute tax for one regime.
 * input: see defaultInput() in state.js for the full shape.
 */
export function computeTax(input, regime) {
  const age = input.profile?.ageGroup || 'normal';
  const sal = input.salary || {};
  const ded = input.deductions || {};
  const os = input.otherSources || {};
  const cg = input.capitalGains || {};

  // ---- Salary ----
  const grossSalary = pos(sal.s17_1) + pos(sal.s17_2) + pos(sal.s17_3);
  const exemptHRA = regime === 'old' ? pos(sal.hraExempt) : 0;
  const exemptLTA = regime === 'old' ? pos(sal.ltaExempt) : 0;
  const exemptOther = pos(sal.otherExempt); // e.g. 10(10) gratuity, 10(10AA) leave encashment: allowed in both
  const exempt10 = exemptHRA + exemptLTA + exemptOther;
  const netSalary = pos(grossSalary - exempt10);
  const stdDed = grossSalary > 0 ? Math.min(regime === 'new' ? 75000 : 50000, netSalary) : 0;
  const profTax = regime === 'old' ? Math.min(2500, pos(sal.profTax)) : 0;
  const entertainment = regime === 'old' ? pos(sal.entertainment) : 0;
  const salaryIncome = pos(netSalary - stdDed - profTax - entertainment);

  // ---- House property ----
  const hp = houseIncome(input.houseProperties, regime);

  // ---- Other sources ----
  const famPension = pos(os.familyPension);
  const famPensionDed = Math.min(regime === 'new' ? 25000 : 15000, Math.round(famPension / 3));
  const otherSources =
    pos(os.savingsInterest) + pos(os.fdInterest) + pos(os.otherInterest) + pos(os.dividend) +
    pos(os.other) + famPension - famPensionDed;

  // ---- Capital gains ----
  const stcg111A = pos(cg.stcg111A);
  const ltcg112A = pos(cg.ltcg112A);
  const ltcg112 = pos(cg.ltcgOther); // property, debt (pre-2023), gold etc. @12.5%
  const stcgSlab = pos(cg.stcgOther); // taxed at slab rates
  const ltcg112ATaxable = pos(ltcg112A - 125000);
  const cgTotal = stcg111A + ltcg112A + ltcg112 + stcgSlab;

  const gti = salaryIncome + hp.total + otherSources + cgTotal;
  const specialIncome = stcg111A + ltcg112A + ltcg112;
  const normalGross = pos(gti - specialIncome);

  // ---- Chapter VI-A ----
  const d = {};
  if (regime === 'old') {
    d['80C'] = Math.min(150000, pos(ded.c80) + pos(ded.c80ccc) + pos(ded.ccd1));
    d['80CCD(1B)'] = Math.min(50000, pos(ded.ccd1b));
    const selfCap = ded.selfSenior || age !== 'normal' ? 50000 : 25000;
    const parentCap = ded.parentsSenior ? 50000 : 25000;
    d['80D'] = Math.min(selfCap, pos(ded.d80Self)) + Math.min(parentCap, pos(ded.d80Parents));
    d['80E'] = pos(ded.e80);
    d['80G'] = pos(ded.g80);
    d['80EEA/80EEB'] = pos(ded.eeb80);
    d['80DD/80U/80DDB'] = pos(ded.disability);
    if (age === 'normal') {
      d['80TTA'] = Math.min(10000, pos(os.savingsInterest));
    } else {
      d['80TTB'] = Math.min(50000, pos(os.savingsInterest) + pos(os.fdInterest));
    }
    if (pos(ded.rentPaidNoHRA) > 0 && pos(sal.hraReceived) === 0) {
      const partial = Object.values(d).reduce((a, b) => a + b, 0);
      d['80GG'] = deduction80GG({
        rentPaid: ded.rentPaidNoHRA,
        adjustedTotalIncome: normalGross - partial,
      });
    }
  }
  d['80CCD(2)'] = pos(ded.ccd2); // employer NPS: allowed in both regimes
  if (regime === 'old') d['other'] = pos(ded.other);
  let chapterVIA = Object.values(d).reduce((a, b) => a + b, 0);
  chapterVIA = Math.min(chapterVIA, normalGross); // cannot reduce special-rate CG

  const totalIncome = round10(pos(gti - chapterVIA));
  const normalIncome = pos(totalIncome - specialIncome);

  // ---- Tax ----
  const slabs = regime === 'new' ? NEW_SLABS : oldSlabs(age);
  const exemptLimit = basicExemption(regime, age);
  let taxNormal = slabTax(normalIncome, slabs);

  // Unused basic exemption is adjusted against special-rate gains (residents only)
  let shortfall = input.profile?.resident === false ? 0 : pos(exemptLimit - normalIncome);
  let s111A = stcg111A; let s112A = ltcg112ATaxable; let s112 = ltcg112;
  const take = (amt) => { const t = Math.min(shortfall, amt); shortfall -= t; return amt - t; };
  s111A = take(s111A); s112 = take(s112); s112A = take(s112A);
  const tax111A = s111A * 0.20;
  const tax112A = s112A * 0.125;
  const tax112 = s112 * 0.125;
  const taxSpecial = tax111A + tax112A + tax112;

  // ---- Rebate 87A ----
  let rebate = 0;
  let marginalRelief87A = 0;
  if (input.profile?.resident !== false) {
    if (regime === 'new') {
      if (totalIncome <= 1200000) {
        rebate = Math.min(60000, taxNormal);
      } else if (specialIncome === 0) {
        const excess = totalIncome - 1200000;
        if (taxNormal > excess) marginalRelief87A = taxNormal - excess;
      }
    } else if (totalIncome <= 500000) {
      rebate = Math.min(12500, taxNormal + tax111A);
    }
  }
  const taxAfterRebate = pos(taxNormal + taxSpecial - rebate - marginalRelief87A);

  // ---- Surcharge with marginal relief ----
  const rate = surchargeRate(totalIncome, regime);
  const specialShare = taxNormal + taxSpecial > 0 ? taxSpecial / (taxNormal + taxSpecial) : 0;
  const specialTaxPart = taxAfterRebate * specialShare;
  const normalTaxPart = taxAfterRebate - specialTaxPart;
  let surcharge = normalTaxPart * rate + specialTaxPart * Math.min(rate, 0.15);
  let surchargeRelief = 0;
  const taxPlusSurcharge = taxAfterRebate + surcharge;
  const relief = surchargeMarginalRelief(totalIncome, regime, slabs, taxPlusSurcharge, specialIncome);
  surchargeRelief = relief;
  surcharge = pos(surcharge - surchargeRelief);

  const cess = (taxAfterRebate + surcharge) * 0.04;
  const grossTax = taxAfterRebate + surcharge + cess;
  const relief89 = pos(input.taxesPaid?.relief89);
  const netTax = pos(grossTax - relief89);

  // ---- Taxes paid ----
  const tp = input.taxesPaid || {};
  const tdsSalary = pos(tp.tdsSalary);
  const tdsOther = pos(tp.tdsOther);
  const tcs = pos(tp.tcs);
  const advanceTax = pos(tp.advanceTax);
  const selfAssessment = pos(tp.selfAssessment);
  const prepaid = tdsSalary + tdsOther + tcs + advanceTax;

  // ---- Interest & fee ----
  const dueDate = input.filing?.dueDate || DEFAULT_DUE_DATE;
  const filingDate = input.filing?.filingDate || new Date().toISOString().slice(0, 10);
  const late = filingDate > dueDate;
  const unpaid = pos(Math.floor((netTax - prepaid) / 100) * 100);
  const int234A = late ? Math.round(unpaid * 0.01 * monthsBetween(nextDay(dueDate), filingDate)) : 0;
  const assessed = pos(netTax - tdsSalary - tdsOther - tcs);
  let int234B = 0;
  if (assessed >= 10000 && advanceTax < 0.9 * assessed) {
    const short = Math.floor((assessed - advanceTax) / 100) * 100;
    int234B = Math.round(short * 0.01 * monthsBetween('2026-04-01', filingDate));
  }
  let fee234F = 0;
  if (late && totalIncome > exemptLimit) fee234F = totalIncome <= 500000 ? 1000 : 5000;

  const totalLiability = netTax + int234A + int234B + fee234F;
  const balance = Math.round(totalLiability - prepaid - selfAssessment);

  return {
    regime,
    salary: { grossSalary, exemptHRA, exemptLTA, exemptOther, exempt10, netSalary, stdDed, profTax, entertainment, salaryIncome },
    houseProperty: hp,
    otherSources: { total: otherSources, famPensionDed },
    capitalGains: { stcg111A, ltcg112A, ltcg112ATaxable, ltcg112, stcgSlab, total: cgTotal },
    gti, chapterVIA, deductions: d, totalIncome, normalIncome, specialIncome,
    tax: {
      taxNormal: Math.round(taxNormal), tax111A: Math.round(tax111A), tax112A: Math.round(tax112A), tax112: Math.round(tax112),
      rebate: Math.round(rebate), marginalRelief87A: Math.round(marginalRelief87A),
      taxAfterRebate: Math.round(taxAfterRebate), surcharge: Math.round(surcharge), surchargeRelief: Math.round(surchargeRelief),
      cess: Math.round(cess), grossTax: Math.round(grossTax), relief89, netTax: Math.round(netTax),
    },
    paid: { tdsSalary, tdsOther, tcs, advanceTax, selfAssessment, total: prepaid + selfAssessment },
    interest: { int234A, int234B, fee234F, late, dueDate, filingDate },
    totalLiability: Math.round(totalLiability),
    balance, // > 0 payable, < 0 refund
    payable: balance > 0 ? round10(balance) : 0,
    refund: balance < 0 ? round10(-balance) : 0,
  };
}

function nextDay(iso) {
  const d = new Date(iso + 'T00:00:00');
  d.setDate(d.getDate() + 1);
  return d.toISOString().slice(0, 10);
}

// Marginal relief: the extra (tax + surcharge) over the tax at the threshold
// must not exceed the income above the threshold. Approximation: computed on
// slab tax of normal income (exact when there is no special-rate income).
function surchargeMarginalRelief(ti, regime, slabs, taxPlusSurcharge, specialIncome) {
  const rate = surchargeRate(ti, regime);
  if (rate === 0) return 0;
  const threshold = [...SURCHARGE_THRESHOLDS].reverse().find((t) => ti > t);
  const rateAtThreshold = surchargeRate(threshold, regime);
  const taxAtThreshold = slabTax(threshold - specialIncome, slabs) * (1 + rateAtThreshold);
  const allowed = taxAtThreshold + (ti - threshold);
  return pos(taxPlusSurcharge - allowed);
}

export function compareRegimes(input) {
  const oldR = computeTax(input, 'old');
  const newR = computeTax(input, 'new');
  const oldAllowed = oldRegimeAllowed(input);
  const better = oldR.tax.netTax < newR.tax.netTax ? 'old' : 'new';
  return { old: oldR, new: newR, better, oldAllowed, saving: Math.abs(oldR.tax.netTax - newR.tax.netTax) };
}

// For individuals without business income the old regime can be chosen only in a
// return filed by the s.139(1) due date (s.115BAC(6)). A revised return keeps
// the choice made in the original return.
export function oldRegimeAllowed(input) {
  const f = input.filing || {};
  if (f.returnType === 'revised') return !!f.originalOnTime;
  const due = f.dueDate || DEFAULT_DUE_DATE;
  const date = f.filingDate || new Date().toISOString().slice(0, 10);
  return date <= due;
}
