/* ============================================================
   tax.js — Indian income-tax computation engine
   Pure functions. No DOM, no network. Works in browser + node.
   Rules verified for AY 2026-27 (FY 2025-26) and AY 2027-28 (FY 2026-27).
   ============================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TaxEngine = factory();
})(typeof self !== 'undefined' ? self : this, function () {
'use strict';

var INF = Infinity;

/* ---------- Statutory rule sets ---------- */
/* Slab = [upperLimit, rate] evaluated cumulatively. */
var NEW_SLABS = [
  [400000,  0.00],
  [800000,  0.05],
  [1200000, 0.10],
  [1600000, 0.15],
  [2000000, 0.20],
  [2400000, 0.25],
  [INF,     0.30]
];

var OLD_SLABS = {
  normal:      [[250000,0.00],[500000,0.05],[1000000,0.20],[INF,0.30]],
  senior:      [[300000,0.00],[500000,0.05],[1000000,0.20],[INF,0.30]],
  superSenior: [[500000,0.00],[1000000,0.20],[INF,0.30]]
};

/* Surcharge = [totalIncomeUpTo, rate] */
var SUR_NEW = [[5000000,0],[10000000,0.10],[20000000,0.15],[INF,0.25]];
var SUR_OLD = [[5000000,0],[10000000,0.10],[20000000,0.15],[50000000,0.25],[INF,0.37]];
/* Surcharge on special-rate income (111A/112A/112/dividend) is capped at 15%. */
var SUR_SPECIAL_CAP = 0.15;

var YEAR_RULES = {
  '2026-27': {
    label: 'AY 2026-27 (FY 2025-26)',
    act: 'Income-tax Act, 1961',
    dueDate: '2026-07-31', belatedDate: '2026-12-31', revisedDate: '2027-03-31',
    newRegime: { slabs: NEW_SLABS, std: 75000, rebateLimit: 1200000, rebateMax: 60000,
                 surcharge: SUR_NEW, familyPensionDed: 25000 },
    oldRegime: { slabs: OLD_SLABS, std: 50000, rebateLimit: 500000, rebateMax: 12500,
                 surcharge: SUR_OLD, familyPensionDed: 15000 },
    cess: 0.04,
    cg: { stcg111A: 0.20, stcg111A_pre: 0.15, ltcg112A: 0.125, ltcg112A_pre: 0.10,
          ltcg112A_exempt: 125000, ltcg112: 0.125, ltcg112_indexed: 0.20, lottery115BB: 0.30 },
    nps80CCD2_new: 0.14, nps80CCD2_old: 0.10
  },
  '2027-28': {
    label: 'AY 2027-28 (FY 2026-27)',
    act: 'Income-tax Act, 2025',
    dueDate: '2027-07-31', belatedDate: '2027-12-31', revisedDate: '2028-03-31',
    newRegime: { slabs: NEW_SLABS, std: 75000, rebateLimit: 1200000, rebateMax: 60000,
                 surcharge: SUR_NEW, familyPensionDed: 25000 },
    oldRegime: { slabs: OLD_SLABS, std: 50000, rebateLimit: 500000, rebateMax: 12500,
                 surcharge: SUR_OLD, familyPensionDed: 15000 },
    cess: 0.04,
    cg: { stcg111A: 0.20, stcg111A_pre: 0.15, ltcg112A: 0.125, ltcg112A_pre: 0.10,
          ltcg112A_exempt: 125000, ltcg112: 0.125, ltcg112_indexed: 0.20, lottery115BB: 0.30 },
    nps80CCD2_new: 0.14, nps80CCD2_old: 0.10
  }
};

/* Chapter VI-A deductions allowed under the NEW regime (115BAC) */
var NEW_REGIME_ALLOWED = ['s80CCD2', 's80CCH', 's80JJAA'];

/* ---------- helpers ---------- */
function n(v){ v = parseFloat(v); return (isNaN(v) || !isFinite(v)) ? 0 : v; }
function round10(x){ return Math.round(x/10)*10; }
function r2(x){ return Math.round(x*100)/100; }

function slabTax(income, slabs){
  var tax = 0, prev = 0;
  for (var i=0;i<slabs.length;i++){
    var cap = slabs[i][0], rate = slabs[i][1];
    if (income > prev){
      var band = Math.min(income, cap) - prev;
      tax += band * rate;
      prev = cap;
    } else break;
  }
  return tax;
}

function ageBand(age){
  if (age >= 80) return 'superSenior';
  if (age >= 60) return 'senior';
  return 'normal';
}

function basicExemption(regime, band, rules){
  if (regime === 'new') return rules.newRegime.slabs[0][0];           // 4,00,000 for everyone
  return rules.oldRegime.slabs[band][0];                              // 2.5L / 3L / 5L
}

function surchargeRate(totalIncome, table){
  for (var i=0;i<table.length;i++) if (totalIncome <= table[i][0]) return table[i][1];
  return table[table.length-1][1];
}
function surchargeThresholdBelow(totalIncome, table){
  var th = 0;
  for (var i=0;i<table.length;i++){ if (totalIncome > table[i][0]) th = table[i][0]; else break; }
  return th;
}

/* ============================================================
   Chapter VI-A
   ============================================================ */
function chapterVIA(input, regime, rules, gti){
  var d = input.deductions || {};
  var out = {}, total = 0, disallowed = {};

  function put(key, amount, cap){
    var amt = Math.max(0, n(amount));
    if (cap != null) amt = Math.min(amt, cap);
    if (regime === 'new' && NEW_REGIME_ALLOWED.indexOf(key) === -1){
      if (amt > 0) disallowed[key] = amt;
      return;
    }
    if (amt > 0){ out[key] = amt; total += amt; }
  }

  // 80C + 80CCC + 80CCD(1) combined ceiling 1.5L (s80CCE)
  var c80 = Math.min(n(d.s80C) + n(d.s80CCC) + n(d.s80CCD1), 150000);
  put('s80C_group', c80);

  put('s80CCD1B', d.s80CCD1B, 50000);                 // additional NPS 50k (old only)

  // 80CCD(2) employer NPS: 14% of salary (new regime) / 10% (old), govt employees 14% both
  var salaryForNps = n(input.salary && input.salary.basicPlusDA);
  var npsPct = (regime === 'new') ? rules.nps80CCD2_new
             : (input.employerType === 'GOV' ? 0.14 : rules.nps80CCD2_old);
  var npsCap = salaryForNps > 0 ? salaryForNps * npsPct : n(d.s80CCD2);
  put('s80CCD2', d.s80CCD2, npsCap);

  put('s80D', d.s80D, 100000);
  put('s80DD', d.s80DD, 125000);
  put('s80DDB', d.s80DDB, 100000);
  put('s80E', d.s80E);                                 // education loan interest, no cap
  put('s80EE', d.s80EE, 50000);
  put('s80EEA', d.s80EEA, 150000);
  put('s80EEB', d.s80EEB, 150000);
  put('s80G', d.s80G);                                 // user enters qualifying amount
  put('s80GG', d.s80GG, 60000);
  put('s80GGA', d.s80GGA);
  put('s80GGC', d.s80GGC);
  put('s80TTA', d.s80TTA, 10000);
  put('s80TTB', d.s80TTB, 50000);
  put('s80U', d.s80U, 125000);
  put('s80CCH', d.s80CCH);
  put('s80JJAA', d.s80JJAA);

  // Chapter VI-A cannot exceed GTI excluding special-rate capital gains / lottery
  var gtiForVIA = Math.max(0, gti - n(input.__specialIncomeTotal));
  if (total > gtiForVIA){
    total = gtiForVIA;
    out.__cappedToGTI = true;
  }
  return { items: out, total: total, disallowedInNewRegime: disallowed };
}

/* ============================================================
   Heads of income
   ============================================================ */
function computeSalary(input, regime, rules){
  var s = input.salary || {};
  var gross = n(s.gross);
  var exemptAllow = 0, exemptDetail = {};
  var exempt = s.exempt || {};
  if (regime === 'old'){
    // HRA, LTA, children education etc. only under old regime
    ['hra','lta','childrenEducation','hostel','conveyanceDisabled','transferAllowance','other'].forEach(function(k){
      if (n(exempt[k]) > 0){ exemptDetail[k] = n(exempt[k]); exemptAllow += n(exempt[k]); }
    });
  } else {
    // New regime retains: transport allowance for disabled, conveyance, tour/travel, daily allowance
    ['conveyanceDisabled','transferAllowance','tourTravel'].forEach(function(k){
      if (n(exempt[k]) > 0){ exemptDetail[k] = n(exempt[k]); exemptAllow += n(exempt[k]); }
    });
  }
  var cfg = regime === 'new' ? rules.newRegime : rules.oldRegime;
  var afterExempt = Math.max(0, gross - exemptAllow);
  var std = Math.min(cfg.std, afterExempt);
  var profTax = regime === 'old' ? Math.min(n(s.professionalTax), 5000) : 0;
  var entertainment = regime === 'old' ? Math.min(n(s.entertainmentAllowance), 5000) : 0;
  var net = Math.max(0, afterExempt - std - profTax - entertainment);
  return { gross: gross, exemptAllowances: exemptAllow, exemptDetail: exemptDetail,
           standardDeduction: std, professionalTax: profTax,
           entertainmentAllowance: entertainment, net: net };
}

function computeHouseProperty(input, regime){
  var list = (input.houseProperties || []);
  var rows = [], total = 0, selfOccupiedInterest = 0, letOutLoss = 0;
  list.forEach(function(hp, i){
    var type = hp.type || 'SOP';          // SOP | LOP | DLOP
    var gav = 0, municipal = 0, sd = 0, interest = n(hp.interest), arrears = n(hp.arrears35A);
    var unrealised = n(hp.unrealisedRent);
    if (type === 'SOP'){
      gav = 0; municipal = 0; sd = 0;
      // Interest on self-occupied: 2L cap (old regime). New regime: NOT allowed at all on SOP.
      var cap = 200000;
      if (hp.loanPreApr1999) cap = 30000;
      interest = regime === 'old' ? Math.min(interest, cap) : 0;
      selfOccupiedInterest += interest;
      var income = -interest;
      rows.push({ index:i, type:type, gav:0, municipalTax:0, netAnnualValue:0,
                  standardDeduction30:0, interest:interest, arrears:0, income:income });
      total += income;
    } else {
      var rent = Math.max(0, n(hp.annualRent) - unrealised);
      gav = rent;
      municipal = n(hp.municipalTax);
      var nav = Math.max(0, gav - municipal);
      sd = nav * 0.30;
      var inc = nav - sd - interest + (arrears * 0.70);
      rows.push({ index:i, type:type, gav:gav, municipalTax:municipal, netAnnualValue:nav,
                  standardDeduction30:sd, interest:interest, arrears:arrears*0.70, income:inc });
      total += inc;
      if (inc < 0) letOutLoss += -inc;
    }
  });
  // Loss from house property set off against other heads capped at 2,00,000 (both regimes).
  // Under the new regime, SOP interest is nil, so typically only let-out loss remains.
  var rawLoss = total < 0 ? -total : 0;
  var allowedLoss = Math.min(rawLoss, 200000);
  var carriedForward = rawLoss - allowedLoss;
  var netAfterCap = total < 0 ? -allowedLoss : total;
  return { rows: rows, gross: total, lossSetOff: allowedLoss,
           lossCarriedForward: carriedForward, net: netAfterCap };
}

function computeCapitalGains(input, rules){
  var cg = input.capitalGains || {};
  var c = rules.cg;
  var stcg111A_post = n(cg.stcg111A_post23Jul2024);
  var stcg111A_pre  = n(cg.stcg111A_pre23Jul2024);
  var stcgSlab      = n(cg.stcgOtherSlabRate);          // debt MF, property <24m, unlisted etc.
  var ltcg112A_post = n(cg.ltcg112A_post23Jul2024);
  var ltcg112A_pre  = n(cg.ltcg112A_pre23Jul2024);
  var ltcg112_flat  = n(cg.ltcg112_at125);              // property/other @12.5% no indexation
  var ltcg112_index = n(cg.ltcg112_at20Indexed);        // resident property pre-23Jul24 option
  var exemptions    = n(cg.exemptions54);               // 54/54F/54EC claimed

  // 1.25L exemption applies across all 112A gains
  var ltcg112A_gross = ltcg112A_post + ltcg112A_pre;
  var exempt112A = Math.min(ltcg112A_gross, c.ltcg112A_exempt);
  var remain = exempt112A;
  var t112A_post = ltcg112A_post, t112A_pre = ltcg112A_pre;
  var usePost = Math.min(t112A_post, remain); t112A_post -= usePost; remain -= usePost;
  var usePre  = Math.min(t112A_pre, remain);  t112A_pre  -= usePre;

  var buckets = [
    { key:'stcg111A_post', label:'STCG u/s 111A (on/after 23-Jul-2024)', amount: stcg111A_post, rate: c.stcg111A, special:true },
    { key:'stcg111A_pre',  label:'STCG u/s 111A (before 23-Jul-2024)',   amount: stcg111A_pre,  rate: c.stcg111A_pre, special:true },
    { key:'ltcg112A_post', label:'LTCG u/s 112A (on/after 23-Jul-2024)', amount: t112A_post,    rate: c.ltcg112A, special:true },
    { key:'ltcg112A_pre',  label:'LTCG u/s 112A (before 23-Jul-2024)',   amount: t112A_pre,     rate: c.ltcg112A_pre, special:true },
    { key:'ltcg112_flat',  label:'LTCG u/s 112 @ 12.5% (no indexation)', amount: ltcg112_flat,  rate: c.ltcg112, special:true },
    { key:'ltcg112_index', label:'LTCG u/s 112 @ 20% (with indexation)', amount: ltcg112_index, rate: c.ltcg112_indexed, special:true },
    { key:'stcgSlab',      label:'STCG taxed at slab rates',             amount: stcgSlab,      rate: null, special:false }
  ].filter(function(b){ return b.amount > 0; });

  var specialTotal = buckets.filter(function(b){return b.special;})
                            .reduce(function(a,b){return a + b.amount;},0);
  var slabTotal = stcgSlab;
  var grossCG = stcg111A_post + stcg111A_pre + stcgSlab + ltcg112A_gross + ltcg112_flat + ltcg112_index;

  return { buckets: buckets, exempt112A: exempt112A, specialTotal: specialTotal,
           slabTotal: slabTotal, exemptions54: exemptions,
           total: Math.max(0, grossCG - exempt112A - exemptions) };
}

function computeOtherSources(input, rules){
  var o = input.otherSources || {};
  var interestSavings = n(o.savingsInterest);
  var interestDeposits = n(o.depositInterest);
  var dividend = n(o.dividend);
  var familyPension = n(o.familyPension);
  var lottery = n(o.lottery115BB);
  var other = n(o.other);
  var agriExempt = n(o.agricultural);
  return {
    savingsInterest: interestSavings, depositInterest: interestDeposits,
    dividend: dividend, familyPension: familyPension,
    lottery115BB: lottery, other: other, agricultural: agriExempt,
    normalTotal: interestSavings + interestDeposits + dividend + familyPension + other,
    specialTotal: lottery
  };
}

/* ============================================================
   Main computation for one regime
   ============================================================ */
function computeRegime(input, regime){
  var rules = YEAR_RULES[input.assessmentYear] || YEAR_RULES['2026-27'];
  var cfg = regime === 'new' ? rules.newRegime : rules.oldRegime;
  var band = ageBand(n(input.age));
  var isResident = (input.residentialStatus || 'RES') === 'RES';

  var sal = computeSalary(input, regime, rules);
  var hp  = computeHouseProperty(input, regime);
  var cg  = computeCapitalGains(input, rules);
  var os  = computeOtherSources(input, rules);
  var biz = n((input.business||{}).netProfit);

  // family pension deduction (1/3 or cap)
  var fpDed = 0;
  if (os.familyPension > 0) fpDed = Math.min(os.familyPension/3, cfg.familyPensionDed);

  var normalIncome0 = sal.net + hp.net + biz + (os.normalTotal - fpDed) + cg.slabTotal;
  var specialIncome = cg.specialTotal + os.specialTotal;
  var gti = Math.max(0, normalIncome0) + specialIncome;

  input.__specialIncomeTotal = specialIncome;
  var via = chapterVIA(input, regime, rules, gti);

  var totalIncome = round10(Math.max(0, gti - via.total));

  // Deductions reduce normal income first
  var normalTaxable = Math.max(0, normalIncome0 - via.total);
  var specialTaxable = specialIncome;

  // Resident: unexhausted basic exemption may be set off against special-rate CG.
  var be = basicExemption(regime, band, rules);
  var beUsedAgainstSpecial = 0;
  var specialBuckets = cg.buckets.filter(function(b){return b.special;})
    .map(function(b){ return { key:b.key, label:b.label, amount:b.amount, rate:b.rate }; });
  if (os.specialTotal > 0) specialBuckets.push({ key:'lottery', label:'Winnings u/s 115BB', amount: os.specialTotal, rate: rules.cg.lottery115BB, noBasicExemption:true });

  if (isResident && normalTaxable < be && specialTaxable > 0){
    var shortfall = be - normalTaxable;
    // set off against highest-rate buckets first (most beneficial), excluding lottery
    specialBuckets.sort(function(a,b){ return (b.rate||0) - (a.rate||0); });
    specialBuckets.forEach(function(b){
      if (b.noBasicExemption || shortfall <= 0) return;
      var use = Math.min(b.amount, shortfall);
      b.amount -= use; shortfall -= use; beUsedAgainstSpecial += use;
    });
  }

  var taxNormal = slabTax(normalTaxable, regime === 'new' ? cfg.slabs : cfg.slabs[band]);
  var taxSpecialDetail = specialBuckets.filter(function(b){return b.amount>0;}).map(function(b){
    return { label: b.label, amount: b.amount, rate: b.rate, tax: b.amount * b.rate };
  });
  var taxSpecial = taxSpecialDetail.reduce(function(a,b){ return a + b.tax; }, 0);
  var taxBeforeRebate = taxNormal + taxSpecial;

  /* ---- 87A rebate ---- */
  var rebate = 0, rebateMarginalRelief = 0, rebateBase = 0;
  if (isResident){
    if (regime === 'new'){
      rebateBase = taxNormal;                        // special-rate income excluded (FA 2025)
    } else {
      // old regime: rebate not available against 112A LTCG
      var tax112A = taxSpecialDetail.filter(function(b){ return /112A/.test(b.label); })
                                    .reduce(function(a,b){ return a+b.tax; }, 0);
      rebateBase = taxBeforeRebate - tax112A;
    }
    if (totalIncome <= cfg.rebateLimit){
      rebate = Math.min(cfg.rebateMax, Math.max(0, rebateBase));
    } else if (regime === 'new'){
      // Marginal relief: tax (on non-special income) cannot exceed income over 12,00,000
      var excess = totalIncome - cfg.rebateLimit;
      if (rebateBase > excess){
        rebateMarginalRelief = rebateBase - excess;
        rebate = rebateMarginalRelief;
      }
    }
  }
  var taxAfterRebate = Math.max(0, taxBeforeRebate - rebate);

  /* ---- Surcharge with special-rate cap and marginal relief ---- */
  var surRate = surchargeRate(totalIncome, cfg.surcharge);
  var surRateSpecial = Math.min(surRate, SUR_SPECIAL_CAP);
  var taxNormalAfterRebate = Math.max(0, taxNormal - Math.min(rebate, taxNormal));
  var taxSpecialAfterRebate = Math.max(0, taxAfterRebate - taxNormalAfterRebate);
  var surcharge = taxNormalAfterRebate * surRate + taxSpecialAfterRebate * surRateSpecial;

  var surMarginalRelief = 0;
  if (surRate > 0){
    var th = surchargeThresholdBelow(totalIncome, cfg.surcharge);
    var prevRate = surchargeRate(th, cfg.surcharge);
    // tax at threshold with previous surcharge rate
    var taxAtTh = slabTax(Math.max(0, th - specialTaxable), regime==='new'?cfg.slabs:cfg.slabs[band]) + taxSpecial;
    var surAtTh = taxAtTh * prevRate;
    var ceiling = (taxAtTh + surAtTh) + (totalIncome - th);
    if (taxAfterRebate + surcharge > ceiling){
      surMarginalRelief = (taxAfterRebate + surcharge) - ceiling;
      surcharge = Math.max(0, surcharge - surMarginalRelief);
    }
  }

  var cess = (taxAfterRebate + surcharge) * rules.cess;
  var grossTaxLiability = round10(taxAfterRebate + surcharge + cess);

  var relief = n(input.relief && input.relief.s89) + n(input.relief && input.relief.s90_91);
  var netTaxLiability = round10(Math.max(0, grossTaxLiability - relief));

  var tp = input.taxesPaid || {};
  var tdsSalary = n(tp.tdsSalary), tdsOther = n(tp.tdsOther),
      tcs = n(tp.tcs), advance = n(tp.advanceTax), selfAssessment = n(tp.selfAssessmentTax);
  var totalPaid = tdsSalary + tdsOther + tcs + advance + selfAssessment;

  var balance = netTaxLiability - totalPaid;
  var interest = computeInterest(netTaxLiability, tdsSalary + tdsOther + tcs, advance, input);
  var totalInterest = interest.s234A + interest.s234B + interest.s234C;
  var payable = 0, refund = 0;
  var finalBalance = balance + totalInterest + n(tp.lateFee234F);
  if (finalBalance > 0) payable = Math.round(finalBalance/10)*10; else refund = Math.round(-finalBalance/10)*10;

  return {
    regime: regime,
    regimeLabel: regime === 'new' ? 'New regime (115BAC)' : 'Old regime',
    ageBand: band,
    salary: sal, houseProperty: hp, capitalGains: cg, otherSources: os,
    familyPensionDeduction: fpDed, businessIncome: biz,
    grossTotalIncome: gti,
    deductions: via,
    totalIncome: totalIncome,
    normalTaxable: normalTaxable,
    specialTaxable: specialTaxable,
    basicExemptionUsedAgainstCG: beUsedAgainstSpecial,
    taxOnNormal: taxNormal,
    taxOnSpecial: taxSpecial,
    taxSpecialDetail: taxSpecialDetail,
    taxBeforeRebate: taxBeforeRebate,
    rebate87A: rebate,
    rebateMarginalRelief: rebateMarginalRelief,
    taxAfterRebate: taxAfterRebate,
    surchargeRate: surRate,
    surcharge: surcharge,
    surchargeMarginalRelief: surMarginalRelief,
    cess: cess,
    grossTaxLiability: grossTaxLiability,
    relief: relief,
    netTaxLiability: netTaxLiability,
    taxesPaid: { tdsSalary: tdsSalary, tdsOther: tdsOther, tcs: tcs,
                 advanceTax: advance, selfAssessmentTax: selfAssessment, total: totalPaid },
    interest: interest,
    lateFee234F: n(tp.lateFee234F),
    amountPayable: payable,
    refundDue: refund
  };
}

/* ---- s.234A / 234B / 234C (estimates) ---- */
function computeInterest(netTax, tdsTcs, advanceTax, input){
  var out = { s234A:0, s234B:0, s234C:0, notes:[] };
  if (!input.computeInterest) return out;
  var assessed = Math.max(0, netTax - tdsTcs);
  var monthsLate = Math.max(0, n(input.monthsAfterDueDate));

  if (monthsLate > 0 && assessed - advanceTax > 0){
    out.s234A = Math.floor((assessed - advanceTax) * 0.01 * monthsLate);
    out.notes.push('234A: 1%/month on unpaid tax for ' + monthsLate + ' month(s) past the due date.');
  }
  if (assessed >= 10000 && advanceTax < assessed * 0.90){
    var monthsB = Math.max(1, n(input.monthsFromAprilForAssessment) || monthsLate || 1);
    out.s234B = Math.floor((assessed - advanceTax) * 0.01 * monthsB);
    out.notes.push('234B: 1%/month because advance tax paid was under 90% of assessed tax.');
  }
  if (input.deferredAdvanceTax && assessed >= 10000){
    out.s234C = Math.floor(assessed * 0.01 * 3);
    out.notes.push('234C: estimated deferment interest. Enter instalment-wise figures for an exact number.');
  }
  return out;
}

/* ============================================================
   Compare both regimes
   ============================================================ */
function compare(input){
  var oldR = computeRegime(JSON.parse(JSON.stringify(input)), 'old');
  var newR = computeRegime(JSON.parse(JSON.stringify(input)), 'new');
  var better = newR.netTaxLiability <= oldR.netTaxLiability ? 'new' : 'old';
  return {
    old: oldR, new: newR, recommended: better,
    saving: Math.abs(oldR.netTaxLiability - newR.netTaxLiability),
    rules: YEAR_RULES[input.assessmentYear] || YEAR_RULES['2026-27']
  };
}

/* ============================================================
   Break-even deduction: how much old-regime deduction is needed
   to beat the new regime
   ============================================================ */
function breakEvenDeduction(input){
  var base = JSON.parse(JSON.stringify(input));
  base.deductions = {};
  var newTax = computeRegime(JSON.parse(JSON.stringify(base)), 'new').netTaxLiability;
  var lo = 0, hi = 1500000;
  for (var i=0;i<40;i++){
    var mid = (lo+hi)/2;
    var t = JSON.parse(JSON.stringify(base));
    t.deductions = { s80C: Math.min(mid,150000), s80D: Math.max(0, Math.min(mid-150000,100000)),
                     s80CCD1B: Math.max(0, Math.min(mid-250000,50000)),
                     s80G: Math.max(0, mid-300000) };
    var oldTax = computeRegime(t, 'old').netTaxLiability;
    if (oldTax > newTax) lo = mid; else hi = mid;
  }
  return Math.round(hi);
}

return {
  YEAR_RULES: YEAR_RULES,
  NEW_REGIME_ALLOWED: NEW_REGIME_ALLOWED,
  computeRegime: computeRegime,
  compare: compare,
  breakEvenDeduction: breakEvenDeduction,
  slabTax: slabTax,
  ageBand: ageBand,
  _round10: round10
};
});
