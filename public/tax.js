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
    /* ITR-3/ITR-4 without audit moved to 31 Aug (Finance Act 2026); audit cases
       extended by CBDT from 31 Oct to 21 Nov 2026. */
    dueDateBusiness: '2026-08-31', dueDateAudit: '2026-11-21',
    newRegime: { slabs: NEW_SLABS, std: 75000, rebateLimit: 1200000, rebateMax: 60000,
                 surcharge: SUR_NEW, familyPensionDed: 25000 },
    oldRegime: { slabs: OLD_SLABS, std: 50000, rebateLimit: 500000, rebateMax: 12500,
                 surcharge: SUR_OLD, familyPensionDed: 15000 },
    cess: 0.04,
    cg: { stcg111A: 0.20, stcg111A_pre: 0.15, ltcg112A: 0.125, ltcg112A_pre: 0.10,
          ltcg112A_exempt: 125000, ltcg112: 0.125, ltcg112_indexed: 0.20, lottery115BB: 0.30, vda115BBH: 0.30 },
    nps80CCD2_new: 0.14, nps80CCD2_old: 0.10
  },
  '2027-28': {
    label: 'AY 2027-28 (FY 2026-27)',
    act: 'Income-tax Act, 2025',
    dueDate: '2027-07-31', belatedDate: '2027-12-31', revisedDate: '2028-03-31',
    dueDateBusiness: '2027-08-31', dueDateAudit: '2027-10-31',
    newRegime: { slabs: NEW_SLABS, std: 75000, rebateLimit: 1200000, rebateMax: 60000,
                 surcharge: SUR_NEW, familyPensionDed: 25000 },
    oldRegime: { slabs: OLD_SLABS, std: 50000, rebateLimit: 500000, rebateMax: 12500,
                 surcharge: SUR_OLD, familyPensionDed: 15000 },
    cess: 0.04,
    cg: { stcg111A: 0.20, stcg111A_pre: 0.15, ltcg112A: 0.125, ltcg112A_pre: 0.10,
          ltcg112A_exempt: 125000, ltcg112: 0.125, ltcg112_indexed: 0.20, lottery115BB: 0.30, vda115BBH: 0.30 },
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
  return rules.oldRegime.slabs[band][0][0];                           // 2.5L / 3L / 5L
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

/* Due date u/s 139(1) for this return: ITR-1/ITR-2 31 Jul, ITR-3/ITR-4
   without audit 31 Aug, audit cases later. */
function dueDateFor(ay, form, audit){
  var r = YEAR_RULES[ay] || YEAR_RULES['2026-27'];
  if (audit) return r.dueDateAudit || r.dueDate;
  if (form === 'ITR-3' || form === 'ITR-4') return r.dueDateBusiness || r.dueDate;
  return r.dueDate;
}

function isGovtEmployee(input){
  if (input.employerType === 'GOV') return true;
  var cat = (input.personal || {}).employerCategory;
  return cat === 'CGOV' || cat === 'SGOV';
}

/* ============================================================
   HRA exemption, s.10(13A) with rule 2A (s.14 / Schedule II of the
   Income-tax Act, 2025 from tax year 2026-27). Least of:
     a. HRA actually received;
     b. rent paid minus 10% of salary;
     c. 50% of salary in the listed cities, 40% elsewhere.
   "Salary" is basic pay plus dearness allowance that counts for
   retirement benefits (plus turnover commission, if any).
   The Income-tax Rules, 2026 add Bengaluru, Hyderabad, Pune and
   Ahmedabad to the 50% list from 1 April 2026, so from AY 2027-28.
   ============================================================ */
var HRA_CITIES = {
  '2026-27': ['Delhi','Mumbai','Kolkata','Chennai'],
  '2027-28': ['Delhi','Mumbai','Kolkata','Chennai','Bengaluru','Hyderabad','Pune','Ahmedabad']
};
var CITY_ALIASES = { 'new delhi':'Delhi', 'bombay':'Mumbai', 'calcutta':'Kolkata', 'madras':'Chennai',
                     'bangalore':'Bengaluru', 'bengaluru':'Bengaluru', 'delhi':'Delhi', 'mumbai':'Mumbai',
                     'kolkata':'Kolkata', 'chennai':'Chennai', 'hyderabad':'Hyderabad', 'pune':'Pune',
                     'ahmedabad':'Ahmedabad' };
function hraCities(ay){ return (HRA_CITIES[ay] || HRA_CITIES['2026-27']).slice(); }
function isHraMetro(city, ay){
  var c = CITY_ALIASES[String(city || '').trim().toLowerCase()];
  return !!c && hraCities(ay).indexOf(c) >= 0;
}
/* o: { received, salary (basic + DA), rentPaid, city, ay, months } — annual figures.
   If rent was paid for only part of the year, pass the figures for those months. */
function hraExemption(o){
  o = o || {};
  var received = Math.max(0, n(o.received)), salary = Math.max(0, n(o.salary)), rent = Math.max(0, n(o.rentPaid));
  var metro = isHraMetro(o.city, o.ay);
  var pct = metro ? 0.50 : 0.40;
  var a = received, b = Math.max(0, rent - 0.10 * salary), c = pct * salary;
  var exempt = rent > 0 ? Math.round(Math.min(a, b, c)) : 0;
  var which = !rent ? 'none' : exempt === Math.round(a) ? 'received' : exempt === Math.round(b) ? 'rent' : 'percent';
  return { exempt: exempt, taxable: Math.round(received - exempt), metro: metro, percent: pct,
           limbs: { received: Math.round(a), rentLessTenPercent: Math.round(b), percentOfSalary: Math.round(c) },
           limitedBy: which };
}

/* 80C is a basket. These are the usual items; their sum is what goes
   in s80C, and with 80CCC and 80CCD(1) it shares the 1.5 lakh ceiling. */
var ITEMS_80C = [
  ['epf','EPF and VPF (your own contribution)'],
  ['ppf','PPF'],
  ['elss','ELSS mutual funds'],
  ['lifeInsurance','Life insurance premium'],
  ['homeLoanPrincipal','Home loan principal and stamp duty'],
  ['tuition','Tuition fees, up to two children'],
  ['sukanya','Sukanya Samriddhi'],
  ['nsc','NSC'],
  ['taxSaverFD','Five-year tax-saver deposit'],
  ['scss','Senior Citizens Savings Scheme'],
  ['other80C','Other 80C items']
];
var CAP_80C = 150000;
function sum80C(items){
  var t = 0; items = items || {};
  ITEMS_80C.forEach(function(it){ t += Math.max(0, n(items[it[0]])); });
  return Math.round(t);
}
/* How much of the shared 1.5 lakh ceiling is used, and by what. */
function ceiling80C(d){
  d = d || {};
  var c80 = Math.max(0, n(d.s80C)), ccc = Math.max(0, n(d.s80CCC)), ccd1 = Math.max(0, n(d.s80CCD1));
  var claimed = c80 + ccc + ccd1;
  return { claimed: claimed, allowed: Math.min(claimed, CAP_80C), cap: CAP_80C,
           room: Math.max(0, CAP_80C - claimed), over: Math.max(0, claimed - CAP_80C),
           parts: { s80C: c80, s80CCC: ccc, s80CCD1: ccd1 } };
}

/* ============================================================
   Chapter VI-A
   ============================================================ */
function chapterVIA(input, regime, rules, gti, seniorResident){
  var d = input.deductions || {};
  var out = {}, total = 0, disallowed = {}, notEligible = {};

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
             : (isGovtEmployee(input) ? 0.14 : rules.nps80CCD2_old);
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
  // 80TTB is only for resident senior citizens, and they lose 80TTA in exchange
  if (seniorResident){
    if (n(d.s80TTA) > 0) notEligible.s80TTA = n(d.s80TTA);
    put('s80TTB', d.s80TTB, 50000);
  } else {
    put('s80TTA', d.s80TTA, 10000);
    if (n(d.s80TTB) > 0) notEligible.s80TTB = n(d.s80TTB);
  }
  put('s80U', d.s80U, 125000);
  put('s80CCH', d.s80CCH);
  put('s80JJAA', d.s80JJAA);

  // Chapter VI-A cannot exceed GTI excluding special-rate capital gains / lottery
  var gtiForVIA = Math.max(0, gti - n(input.__specialIncomeTotal));
  if (total > gtiForVIA){
    total = gtiForVIA;
    out.__cappedToGTI = true;
  }
  return { items: out, total: total, disallowedInNewRegime: disallowed, notEligible: notEligible };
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
  // Old regime: loss set off against other heads capped at 2,00,000 (s.71(3A)).
  // New regime: no set-off against any other head (s.115BAC(2)); the loss can
  // only be carried forward against future house-property income.
  var rawLoss = total < 0 ? -total : 0;
  var allowedLoss = regime === 'new' ? 0 : Math.min(rawLoss, 200000);
  var carriedForward = rawLoss - allowedLoss;
  var netAfterCap = total < 0 ? (allowedLoss ? -allowedLoss : 0) : total;
  return { rows: rows, gross: total, lossSetOff: allowedLoss,
           lossCarriedForward: carriedForward, net: netAfterCap };
}

/* Capital gains, after:
   1. intra-head set-off (s.70): short-term loss against any gain, long-term
      loss against long-term gain only;
   2. set-off of losses from other heads (s.71), passed in as otherHeadLoss;
   3. the s.112A exemption, applied to what is left of the 112A gains.
   Losses are absorbed by the highest-rate gains first, and by 112A gains last
   since those carry the annual exemption. */
function computeCapitalGains(input, rules, otherHeadLoss, bf){
  var cg = input.capitalGains || {};
  var c = rules.cg;
  var exemptions    = n(cg.exemptions54);               // 54/54F/54EC claimed

  var all = [
    { key:'stcg111A_post', src:'stcg111A_post23Jul2024', label:'STCG u/s 111A (on/after 23-Jul-2024)', rate: c.stcg111A, special:true, lt:false },
    { key:'stcg111A_pre',  src:'stcg111A_pre23Jul2024',  label:'STCG u/s 111A (before 23-Jul-2024)',   rate: c.stcg111A_pre, special:true, lt:false },
    { key:'ltcg112A_post', src:'ltcg112A_post23Jul2024', label:'LTCG u/s 112A (on/after 23-Jul-2024)', rate: c.ltcg112A, special:true, lt:true, s112A:true },
    { key:'ltcg112A_pre',  src:'ltcg112A_pre23Jul2024',  label:'LTCG u/s 112A (before 23-Jul-2024)',   rate: c.ltcg112A_pre, special:true, lt:true, s112A:true },
    { key:'ltcg112_flat',  src:'ltcg112_at125',          label:'LTCG u/s 112 @ 12.5% (no indexation)', rate: c.ltcg112, special:true, lt:true },
    { key:'ltcg112_index', src:'ltcg112_at20Indexed',    label:'LTCG u/s 112 @ 20% (with indexation)', rate: c.ltcg112_indexed, special:true, lt:true },
    { key:'stcgSlab',      src:'stcgOtherSlabRate',      label:'STCG taxed at slab rates',             rate: null, special:false, lt:false }
  ];
  var stLoss = 0, ltLoss = 0, grossGains = 0;
  all.forEach(function(b){
    b.amount = n(cg[b.src]);
    if (b.amount < 0){ if (b.lt) ltLoss += -b.amount; else stLoss += -b.amount; b.amount = 0; }
    grossGains += b.amount;
  });
  var stLossIn = stLoss, ltLossIn = ltLoss;

  function order(list){
    return list.slice().sort(function(x, y){
      return (x.s112A ? 1 : 0) - (y.s112A ? 1 : 0) ||
             (y.rate == null ? 0.30 : y.rate) - (x.rate == null ? 0.30 : x.rate);
    });
  }
  function absorb(list, loss){
    order(list).forEach(function(b){
      var u = Math.min(b.amount, loss); b.amount -= u; loss -= u;
    });
    return loss;
  }
  ltLoss = absorb(all.filter(function(b){ return b.lt; }), ltLoss);
  stLoss = absorb(all, stLoss);
  var otherIn = Math.max(0, n(otherHeadLoss));
  var otherLeft = absorb(all, otherIn);
  /* brought-forward capital losses (s.74), after this year's set-off:
     a long-term loss only against long-term gains, a short-term one against any */
  bf = bf || { shortTerm:0, longTerm:0 };
  var bfLtIn = Math.max(0, n(bf.longTerm)), bfStIn = Math.max(0, n(bf.shortTerm));
  var bfLtLeft = absorb(all.filter(function(b){ return b.lt; }), bfLtIn);
  var bfStLeft = absorb(all, bfStIn);

  /* 1.25L exemption applies across all 112A gains, post-cut-off first */
  var post = all[2], pre = all[3];
  var exempt112A = Math.min(post.amount + pre.amount, c.ltcg112A_exempt);
  var remain = exempt112A;
  var usePost = Math.min(post.amount, remain); post.amount -= usePost; remain -= usePost;
  pre.amount -= Math.min(pre.amount, remain);

  var buckets = all.filter(function(b){ return b.amount > 0; }).map(function(b){
    return { key:b.key, label:b.label, amount:b.amount, rate:b.rate, special:b.special };
  });
  var specialTotal = buckets.filter(function(b){ return b.special; })
                            .reduce(function(s, b){ return s + b.amount; }, 0);
  var slabTotal = all[6].amount;
  var afterSetOff = specialTotal + slabTotal;

  return { buckets: buckets, exempt112A: exempt112A, specialTotal: specialTotal,
           slabTotal: slabTotal, exemptions54: exemptions,
           setOff: { shortTermLoss: stLossIn - stLoss, longTermLoss: ltLossIn - ltLoss,
                     otherHeads: otherIn - otherLeft },
           otherHeadLossLeft: otherLeft,
           broughtForwardUsed: { shortTerm: bfStIn - bfStLeft, longTerm: bfLtIn - bfLtLeft },
           lossCarriedForward: { shortTerm: stLoss, longTerm: ltLoss },
           grossGains: grossGains,
           total: Math.max(0, afterSetOff - exemptions) };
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
   Losses brought forward from earlier years
   Each row: { ay:'2021-22', houseProperty, business, speculative,
               shortTermCapital, longTermCapital } — what is still
   unabsorbed from that year. A loss may be set off in the eight
   assessment years after the one it arose in (four for speculative).
   ============================================================ */
var BF_TYPES = [
  { key:'houseProperty',    label:'House property',          years:8 },
  { key:'business',         label:'Business (non-speculative)', years:8 },
  { key:'speculative',      label:'Speculative business',    years:4 },
  { key:'shortTermCapital', label:'Short-term capital loss', years:8 },
  { key:'longTermCapital',  label:'Long-term capital loss',  years:8 }
];
function ayStart(ay){ var y = parseInt(String(ay || '').slice(0, 4), 10); return isNaN(y) ? null : y; }
function nextAY(y){ return y + '-' + String(y + 1).slice(2); }
function broughtForwardPools(list, currentAY){
  var cur = ayStart(currentAY) || 2026;
  var pools = {}, total = {}, expired = [];
  BF_TYPES.forEach(function(t){ pools[t.key] = []; total[t.key] = 0; });
  (list || []).slice().sort(function(a, b){ return (ayStart(a.ay) || 0) - (ayStart(b.ay) || 0); })
  .forEach(function(row){
    var y = ayStart(row.ay);
    if (y == null || y >= cur) return;              /* only earlier years */
    BF_TYPES.forEach(function(t){
      var amt = Math.max(0, Math.round(n(row[t.key])));
      if (!amt) return;
      var lastAY = y + t.years;
      if (cur > lastAY){ expired.push({ ay: row.ay, type: t.key, label: t.label, amount: amt, lastAY: nextAY(lastAY) }); return; }
      pools[t.key].push({ ay: row.ay, amount: amt, lastAY: nextAY(lastAY) });
      total[t.key] += amt;
    });
  });
  return { pools: pools, total: total, expired: expired };
}
/* Spread what was used across the years, oldest first, since the oldest
   loss is the first to lapse. */
function allocateBroughtForward(bfp, used){
  var rows = [], setOff = 0, left = {};
  BF_TYPES.forEach(function(t){
    var u = Math.max(0, Math.round(n(used[t.key])));
    left[t.key] = 0;
    bfp.pools[t.key].forEach(function(p){
      var take = Math.min(p.amount, u); u -= take; setOff += take;
      rows.push({ ay: p.ay, type: t.key, label: t.label, amount: p.amount, setOff: take,
                  left: p.amount - take, lastAY: p.lastAY });
      left[t.key] += p.amount - take;
    });
  });
  return { rows: rows, setOff: setOff, left: left, expired: bfp.expired };
}

/* ============================================================
   Main computation for one regime
   ============================================================ */
function computeRegime(input, regime){
  var rules = YEAR_RULES[input.assessmentYear] || YEAR_RULES['2026-27'];
  var cfg = regime === 'new' ? rules.newRegime : rules.oldRegime;
  // RNOR is a resident too: 87A, the basic-exemption set-off and the senior
  // slabs are for residents (ordinarily resident or not), never non-residents.
  var isResident = (input.residentialStatus || 'RES') !== 'NR';
  var band = isResident ? ageBand(n(input.age)) : 'normal';

  var sal = computeSalary(input, regime, rules);
  var hp  = computeHouseProperty(input, regime);
  var os  = computeOtherSources(input, rules);

  // Business: speculative (intraday) loss can only be set off against
  // speculative profit (s.73), so it is carried forward, never netted with F&O.
  var bz = input.business || {};
  var nonSpec = n(bz.netProfit), spec = n(bz.speculativeProfit);
  var specLossCF = spec < 0 ? -spec : 0;
  var biz = nonSpec + Math.max(0, spec);

  // family pension deduction (1/3 or cap)
  var fpDed = 0;
  if (os.familyPension > 0) fpDed = Math.min(os.familyPension/3, cfg.familyPensionDed);

  /* Inter-head set-off (s.71). House-property loss may reduce any head;
     business loss any head except salary (s.71(2A)). What is left of either
     goes against capital gains, and only then is carried forward. */
  var salNet = sal.net, osNet = os.normalTotal - fpDed;
  var hpInc = Math.max(0, hp.net), hpLoss = Math.max(0, -hp.net);
  var bizInc = Math.max(0, biz), bizLoss = Math.max(0, -biz);
  var useSal = Math.min(salNet, hpLoss); salNet -= useSal; hpLoss -= useSal;
  var headLoss = hpLoss + bizLoss;
  var u;
  u = Math.min(osNet, headLoss);  osNet  -= u; headLoss -= u;
  u = Math.min(hpInc, headLoss);  hpInc  -= u; headLoss -= u;
  u = Math.min(bizInc, headLoss); bizInc -= u; headLoss -= u;

  /* Losses brought forward from earlier years, after this year's set-off.
     House property only against house property (s.71B), and not at all under
     the new regime; speculative only against speculative profit (s.73);
     other business loss against any business income, never salary (s.72). */
  var bfp = broughtForwardPools(input.broughtForwardLosses, input.assessmentYear);
  var bfUse = {};
  bfUse.houseProperty = regime === 'new' ? 0 : Math.min(hpInc, bfp.total.houseProperty); hpInc -= bfUse.houseProperty;
  var specInBiz = Math.min(bizInc, Math.max(0, spec));
  bfUse.speculative = Math.min(specInBiz, bfp.total.speculative); bizInc -= bfUse.speculative;
  bfUse.business = Math.min(bizInc, bfp.total.business); bizInc -= bfUse.business;
  var cg  = computeCapitalGains(input, rules, headLoss,
                                { shortTerm: bfp.total.shortTermCapital, longTerm: bfp.total.longTermCapital });
  bfUse.shortTermCapital = cg.broughtForwardUsed.shortTerm;
  bfUse.longTermCapital = cg.broughtForwardUsed.longTerm;
  var bfOut = allocateBroughtForward(bfp, bfUse);
  var unabsorbed = cg.otherHeadLossLeft;
  var hpCF = Math.min(hpLoss, unabsorbed);                // house-property loss absorbed last
  var bizCF = unabsorbed - hpCF;

  var vda = Math.max(0, n((input.vda||{}).netIncome));    // s.115BBH: losses are ignored

  var normalIncome0 = salNet + hpInc + bizInc + osNet + cg.slabTotal;
  var specialIncome = cg.specialTotal + os.specialTotal + vda;
  var gti = normalIncome0 + specialIncome;

  input.__specialIncomeTotal = specialIncome;
  var via = chapterVIA(input, regime, rules, gti, isResident && band !== 'normal');

  var totalIncome = round10(Math.max(0, gti - via.total));

  // Deductions reduce normal income first
  var normalTaxable = Math.max(0, normalIncome0 - via.total);
  var specialTaxable = specialIncome;

  // Resident: unexhausted basic exemption may be set off against special-rate CG.
  var be = basicExemption(regime, band, rules);
  var beUsedAgainstSpecial = 0;
  var specialBuckets = cg.buckets.filter(function(b){return b.special;})
    .map(function(b){ return { key:b.key, label:b.label, amount:b.amount, rate:b.rate }; });
  if (os.specialTotal > 0) specialBuckets.push({ key:'lottery', label:'Winnings u/s 115BB', amount: os.specialTotal, rate: rules.cg.lottery115BB, noBasicExemption:true, noSurchargeCap:true });
  if (vda > 0) specialBuckets.push({ key:'vda', label:'Income from virtual digital assets u/s 115BBH', amount: vda, rate: rules.cg.vda115BBH, noBasicExemption:true, noSurchargeCap:true });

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
    return { key: b.key, label: b.label, amount: b.amount, rate: b.rate, tax: b.amount * b.rate,
             noSurchargeCap: !!b.noSurchargeCap };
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
  // The 15% cap covers capital gains only; lottery and VDA take the full rate.
  var taxUncapped = taxSpecialDetail.filter(function(b){ return b.noSurchargeCap; })
                                    .reduce(function(a,b){ return a + b.tax; }, 0);
  var uncappedAfter = Math.min(taxUncapped, taxSpecialAfterRebate);
  var surcharge = taxNormalAfterRebate * surRate + uncappedAfter * surRate +
                  (taxSpecialAfterRebate - uncappedAfter) * surRateSpecial;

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
  var interest = computeInterest(netTaxLiability, tdsSalary + tdsOther + tcs, advance, input, rules);
  var totalInterest = interest.s234A + interest.s234B + interest.s234C;
  /* Updated return (s.139(8A)): additional tax under s.140B on the tax and
     interest still due, with any refund already received added back. */
  var updated = null;
  if (input.filingType === 'UPDATED'){
    var ur = itruRate(input.assessmentYear, input.filingDate);
    var refundBack = Math.max(0, n(input.updatedReturn && input.updatedReturn.refundReceived));
    var base = Math.max(0, netTaxLiability + totalInterest - (tdsSalary + tdsOther + tcs + advance) + refundBack);
    updated = { rate: ur ? ur.rate : null, months: ur ? ur.months : null, lastDate: ur ? ur.lastDate : null,
                base: base, refundAddedBack: refundBack,
                additionalTax: ur ? Math.round(base * ur.rate) : 0, outOfTime: !ur };
  }
  var payable = 0, refund = 0;
  var finalBalance = balance + totalInterest + n(tp.lateFee234F) + (updated ? updated.additionalTax + updated.refundAddedBack : 0);
  if (finalBalance > 0) payable = Math.round(finalBalance/10)*10; else refund = Math.round(-finalBalance/10)*10;

  return {
    regime: regime,
    regimeLabel: regime === 'new' ? 'New regime (115BAC)' : 'Old regime',
    ageBand: band,
    salary: sal, houseProperty: hp, capitalGains: cg, otherSources: os,
    familyPensionDeduction: fpDed, businessIncome: biz,
    vdaIncome: vda,
    lossesCarriedForward: {
      houseProperty: hp.lossCarriedForward + hpCF + bfOut.left.houseProperty,
      business: bizCF + bfOut.left.business,
      speculative: specLossCF + bfOut.left.speculative,
      shortTermCapital: cg.lossCarriedForward.shortTerm + bfOut.left.shortTermCapital,
      longTermCapital: cg.lossCarriedForward.longTerm + bfOut.left.longTermCapital
    },
    lossesOfThisYear: {
      houseProperty: hp.lossCarriedForward + hpCF, business: bizCF, speculative: specLossCF,
      shortTermCapital: cg.lossCarriedForward.shortTerm, longTermCapital: cg.lossCarriedForward.longTerm
    },
    broughtForward: bfOut,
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
    updatedReturn: updated,
    amountPayable: payable,
    refundDue: refund
  };
}

/* ---- Updated return: s.139(8A) window and s.140B additional tax ----
   Counted from the end of the assessment year (31 March): 25% of the tax
   and interest due if filed within 12 months, 50% within 24, 60% within 36,
   70% within 48 (Finance Act 2025). After 48 months no updated return. */
var ITRU_BANDS = [[12, 0.25], [24, 0.50], [36, 0.60], [48, 0.70]];
function todayISO(){ var d = new Date(); return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
function itruRate(ay, dateISO){
  var y = ayStart(ay); if (y == null) return null;
  var endYear = y + 1, date = String(dateISO || todayISO()).slice(0, 10);
  for (var i = 0; i < ITRU_BANDS.length; i++){
    var edge = (endYear + i + 1) + '-03-31';
    if (date <= edge){
      var dy = +date.slice(0, 4), dm = +date.slice(5, 7);
      var months = Math.max(0, (dy - endYear) * 12 + (dm - 3));
      return { rate: ITRU_BANDS[i][1], band: ITRU_BANDS[i][0], months: months,
               bandEnds: edge, lastDate: (endYear + 4) + '-03-31' };
    }
  }
  return null;
}
/* For a year whose return is already filed: tax and interest on the updated
   income, less taxes credited, plus refund received, times the rate. */
function itruCompute(o){
  o = o || {};
  var r = o.rate != null ? { rate: o.rate } : itruRate(o.ay, o.date);
  if (!r) return null;
  var aggregate = Math.max(0, Math.round(n(o.taxAndInterest) - n(o.paid) + n(o.refund)));
  var additional = Math.round(aggregate * r.rate);
  return { aggregate: aggregate, rate: r.rate, additional: additional, payable: aggregate + additional,
           lastDate: r.lastDate, bandEnds: r.bandEnds };
}

/* ---- s.234A / 234B / 234C (estimates) ---- */
function computeInterest(netTax, tdsTcs, advanceTax, input, rules){
  var out = { s234A:0, s234B:0, s234C:0, notes:[] };
  if (!input.computeInterest) return out;
  var assessed = Math.max(0, netTax - tdsTcs);
  var monthsLate = Math.max(0, n(input.monthsAfterDueDate));

  if (monthsLate > 0 && assessed - advanceTax > 0){
    out.s234A = Math.floor((assessed - advanceTax) * 0.01 * monthsLate);
    out.notes.push('234A: 1%/month on unpaid tax for ' + monthsLate + ' month(s) past the due date.');
  }
  if (assessed >= 10000 && advanceTax < assessed * 0.90){
    // 234B runs from 1 April of the assessment year to the date the tax is paid,
    // taken as the filing date: months up to the due date plus months late.
    var due = new Date((input.dueDate || (rules && rules.dueDate) || '') + 'T00:00:00Z');
    var monthsToDue = isNaN(due.getTime()) ? 4 : (due.getUTCMonth() - 3 + 1);
    var monthsB = Math.max(1, n(input.monthsFromAprilForAssessment) || (monthsToDue + monthsLate));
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
  dueDateFor: dueDateFor,
  hraExemption: hraExemption,
  itruRate: itruRate,
  itruCompute: itruCompute,
  BF_TYPES: BF_TYPES,
  broughtForwardPools: broughtForwardPools,
  hraCities: hraCities,
  isHraMetro: isHraMetro,
  ITEMS_80C: ITEMS_80C,
  sum80C: sum80C,
  ceiling80C: ceiling80C,
  slabTax: slabTax,
  ageBand: ageBand,
  _round10: round10
};
});
