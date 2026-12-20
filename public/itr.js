/* ============================================================
   itr.js — ITR form determination, questionnaire, tax-saving advisor
   Rules as notified for AY 2026-27 (carried to AY 2027-28).
   ============================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ITRLogic = factory();
})(typeof self !== 'undefined' ? self : this, function () {
'use strict';

function n(v){ v=parseFloat(v); return (isNaN(v)||!isFinite(v))?0:v; }

/* ------------------------------------------------------------
   QUESTIONNAIRE
   Each question: id, text, help, type, options, section
   `showIf` gates follow-ups.
   ------------------------------------------------------------ */
var QUESTIONS = [
  { id:'residentialStatus', chip:'Residence', short:'your residential status', section:'You', type:'choice', text:'What was your residential status for the year?',
    help:'Resident = in India 182+ days in the FY, or 60+ days this year and 365+ days in the preceding 4 years.',
    options:[['RES','Resident and ordinarily resident'],['RNOR','Resident but not ordinarily resident'],['NR','Non-resident']] },

  { id:'hasSalary', chip:'Salary', short:'whether you had salary', section:'Income', type:'bool', text:'Did you have salary or pension income?',
    help:'Includes pension from a former employer. Family pension is counted under Other Sources instead.' },

  { id:'numHouseProperties', chip:'House property', short:'how many house properties', section:'Income', type:'choice', text:'How many house properties do you own and need to report?',
    help:'From AY 2026-27, ITR-1 and ITR-4 allow up to two house properties. Three or more pushes you to ITR-2.',
    options:[['0','None'],['1','One'],['2','Two'],['3+','Three or more']] },

  { id:'hasCapitalGains', chip:'Capital gains', short:'whether you sold any capital asset', section:'Income', type:'bool', text:'Did you sell shares, mutual funds, property, gold, crypto or any other capital asset?',
    help:'Any sale counts, even at a loss.' },

  { id:'cgOnlyEquityUnder125k', chip:'Small equity gains only', short:'whether gains are only small equity gains', section:'Income', type:'bool', text:'Were those gains only long-term equity/equity-MF gains of ₹1.25 lakh or less, with no capital loss to carry forward?',
    help:'If yes, ITR-1 or ITR-4 is still permitted. Anything else needs ITR-2 or ITR-3.', showIf:{hasCapitalGains:true} },

  { id:'hasVDA', chip:'Crypto and VDAs', short:'whether you traded crypto or other VDAs', section:'Income', type:'bool', text:'Did you transfer any crypto or other virtual digital asset?',
    help:'VDA income is taxed at 30% under s.115BBH and must be reported in Schedule VDA — ITR-2 or ITR-3.' },

  { id:'hasBusiness', chip:'Business income', short:'whether you had business or professional income', section:'Income', type:'bool', text:'Did you have income from business or profession?',
    help:'Includes freelancing and consulting. Not share trading done as an investor.' },

  { id:'businessPresumptive', chip:'Presumptive scheme', section:'Income', type:'bool', text:'Are you declaring that business income on a presumptive basis under s.44AD, 44ADA or 44AE?',
    help:'44AD: small business, turnover within limits. 44ADA: specified professions. 44AE: goods carriages.', showIf:{hasBusiness:true} },

  { id:'hasFnO', chip:'F&O and intraday', short:'whether you traded F&O or intraday', section:'Income', type:'bool', text:'Did you trade futures and options, or do intraday equity trading?',
    help:'F&O is non-speculative business income; intraday equity is speculative business income. Both need ITR-3.' },

  { id:'isPartnerInFirm', chip:'Partner in a firm', short:'whether you are a partner in a firm', section:'Income', type:'bool', text:'Are you a partner in a firm, drawing salary, interest or share of profit?',
    help:'A partner must file ITR-3 even with no other business income.' },

  { id:'hasOtherSources', chip:'Other income', short:'whether you had interest, dividend or other income', section:'Income', type:'bool', text:'Did you earn bank/FD interest, dividends, family pension or any other income?',
    help:'Check your AIS. Savings interest and FD interest are almost always present.' },

  { id:'hasLottery', chip:'Lottery winnings', short:'whether you had lottery or betting winnings', section:'Income', type:'bool', text:'Did you win a lottery, game show, betting or horse-race prize?',
    help:'Taxed at a flat 30% with no deduction and no rebate. Not allowed in ITR-1.' },

  { id:'agriIncomeOver5000', chip:'Agricultural income', short:'whether agricultural income crossed ₹5,000', section:'Income', type:'bool', text:'Was your agricultural income more than ₹5,000?',
    help:'Agricultural income is exempt but over ₹5,000 it is aggregated for rate purposes and blocks ITR-1.' },

  { id:'totalIncomeOver50L', chip:'Income over ₹50 lakh', short:'whether total income crosses ₹50 lakh', section:'Thresholds', type:'bool', text:'Will your total income exceed ₹50 lakh?',
    help:'Over ₹50 lakh you must also fill Schedule AL (assets and liabilities), and ITR-1/ITR-4 are not available.' },

  { id:'isDirector', chip:'Company director', short:'whether you are a company director', section:'Disclosures', type:'bool', text:'Were you a director in any company during the year?',
    help:'Directors cannot use ITR-1 or ITR-4 regardless of income.' },

  { id:'holdsUnlistedShares', chip:'Unlisted shares', short:'whether you hold unlisted shares', section:'Disclosures', type:'bool', text:'Did you hold any unlisted equity shares at any point in the year?',
    help:'Includes ESOPs in an unlisted company and startup shareholdings.' },

  { id:'hasForeignAssets', chip:'Foreign assets', short:'whether you hold foreign assets', section:'Disclosures', type:'bool', text:'Do you hold any foreign asset, foreign bank account, or have signing authority abroad?',
    help:'Includes RSUs/ESPP of a foreign parent, foreign brokerage accounts and overseas property. Schedule FA is mandatory — non-disclosure carries a ₹10 lakh penalty under the Black Money Act.' },

  { id:'hasForeignIncome', chip:'Foreign income', short:'whether you had foreign income', section:'Disclosures', type:'bool', text:'Did you earn any income from outside India, or claim foreign tax credit?',
    help:'Needs Schedule FSI/TR and Form 67 filed before you file the return.' },

  { id:'esopDeferredTax', chip:'Deferred ESOP tax', short:'whether you deferred ESOP tax', section:'Disclosures', type:'bool', text:'Have you deferred tax on ESOPs from an eligible startup under s.192(1C)?',
    help:'Blocks ITR-1 and ITR-4.' },

  { id:'tdsUnder194N', chip:'TDS u/s 194N', short:'whether TDS was deducted u/s 194N', section:'Disclosures', type:'bool', text:'Was TDS deducted on large cash withdrawals under s.194N?',
    help:'Shows in 26AS. Blocks ITR-1 and ITR-4.' },

  { id:'hasBroughtForwardLoss', chip:'Loss carried forward', short:'whether you carry forward a loss', section:'Disclosures', type:'bool', text:'Do you have losses to carry forward, or brought-forward losses to set off?',
    help:'Any loss carry-forward blocks ITR-1 and ITR-4 and needs Schedule CFL.' },

  { id:'isAudit', chip:'Audit required', short:'whether your accounts need an audit', section:'Disclosures', type:'bool', text:'Are your accounts subject to tax audit under s.44AB?',
    help:'Changes your due date and requires a separate audit report.' },

  { id:'filingType', chip:'Filing type', section:'Filing', type:'choice', text:'What kind of return is this?',
    help:'Belated and updated returns carry a late fee under s.234F and may restrict regime choice.',
    options:[['ORIGINAL','Original — on or before the due date'],['BELATED','Belated — after the due date'],
             ['REVISED','Revised — correcting a return already filed'],['UPDATED','Updated return (ITR-U)']] },

  { id:'regimeOptedOut', chip:'Regime opted out', section:'Filing', type:'bool', text:'Do you want to opt out of the new regime and file under the old regime?',
    help:'The new regime is the default. Opting out needs Form 10-IEA if you have business income, and a belated return cannot use the old regime at all.' }
];

/* ------------------------------------------------------------
   FORM DETERMINATION
   ------------------------------------------------------------ */
function determineForm(a){
  a = a || {};
  var reasons = [], blocks = { ITR1:[], ITR4:[], ITR2:[] };
  var yes = function(k){ return a[k] === true || a[k] === 'true'; };

  function blockSimple(msg){ blocks.ITR1.push(msg); blocks.ITR4.push(msg); }

  // ---- things that force ITR-3 ----
  var needsITR3 = false, itr3Reasons = [];
  if (yes('hasFnO')){ needsITR3 = true; itr3Reasons.push('Futures & options / intraday trading is business income (speculative or non-speculative).'); }
  if (yes('isPartnerInFirm')){ needsITR3 = true; itr3Reasons.push('Income as a partner in a firm.'); }
  if (yes('hasBusiness') && !yes('businessPresumptive')){ needsITR3 = true; itr3Reasons.push('Business or professional income not declared on a presumptive basis.'); }
  if (yes('isAudit')){ needsITR3 = true; itr3Reasons.push('Accounts subject to tax audit under s.44AB.'); }

  // ---- things that force at least ITR-2 ----
  var needsITR2 = false;
  function bump2(msg){ needsITR2 = true; blockSimple(msg); }

  if (a.residentialStatus === 'NR') bump2('Non-residents cannot use ITR-1 or ITR-4.');
  if (a.residentialStatus === 'RNOR') bump2('Resident but not ordinarily resident — ITR-1 and ITR-4 are not available.');
  if (yes('totalIncomeOver50L')) bump2('Total income exceeds ₹50 lakh.');
  if (a.numHouseProperties === '3+') bump2('Three or more house properties (ITR-1 and ITR-4 allow up to two from AY 2026-27).');
  if (yes('isDirector')) bump2('Director in a company.');
  if (yes('holdsUnlistedShares')) bump2('Held unlisted equity shares during the year.');
  if (yes('hasForeignAssets')) bump2('Holds foreign assets or signing authority abroad — Schedule FA applies.');
  if (yes('hasForeignIncome')) bump2('Income from outside India or a foreign tax credit claim.');
  if (yes('esopDeferredTax')) bump2('Deferred ESOP tax under s.192(1C).');
  if (yes('tdsUnder194N')) bump2('TDS deducted under s.194N on cash withdrawals.');
  if (yes('hasBroughtForwardLoss')) bump2('Losses to carry forward or brought forward.');
  if (yes('agriIncomeOver5000')) bump2('Agricultural income above ₹5,000.');
  if (yes('hasLottery')) bump2('Winnings from lottery, betting or racehorses.');
  if (yes('hasVDA')) bump2('Transfer of virtual digital assets — Schedule VDA applies.');
  if (yes('hasCapitalGains') && !yes('cgOnlyEquityUnder125k'))
    bump2('Capital gains beyond long-term equity gains of ₹1.25 lakh.');

  // ---- choose ----
  var form, title, why = [];
  if (needsITR3){
    form = 'ITR-3'; title = 'Income from business or profession';
    why = itr3Reasons;
  } else if (yes('hasBusiness') && yes('businessPresumptive')){
    if (needsITR2){
      form = 'ITR-3'; title = 'Presumptive income but ITR-4 is blocked';
      why = ['Presumptive business income, but something rules out the simplified ITR-4:'].concat(blocks.ITR4);
    } else {
      form = 'ITR-4'; title = 'Sugam — presumptive business income';
      why = ['Presumptive income under s.44AD / 44ADA / 44AE, total income within ₹50 lakh, up to two house properties.'];
    }
  } else if (needsITR2){
    form = 'ITR-2'; title = 'Individual/HUF with no business income';
    why = blocks.ITR1.slice();
  } else {
    form = 'ITR-1'; title = 'Sahaj — simple resident salaried return';
    why = ['Resident, total income within ₹50 lakh, salary/pension, up to two house properties and ordinary other-sources income.'];
  }

  // ---- extra schedules ----
  var schedules = [];
  if (yes('totalIncomeOver50L')) schedules.push({ code:'AL', label:'Schedule AL — assets and liabilities', note:'Mandatory once total income exceeds ₹50 lakh.' });
  if (yes('hasForeignAssets')) schedules.push({ code:'FA', label:'Schedule FA — foreign assets', note:'Report every foreign account and holding. Omission is penalised at ₹10 lakh per year under the Black Money Act.' });
  if (yes('hasForeignIncome')) schedules.push({ code:'FSI/TR', label:'Schedule FSI and TR — foreign income and tax relief', note:'File Form 67 before the return to claim foreign tax credit.' });
  if (yes('hasCapitalGains')) schedules.push({ code:'CG', label:'Schedule CG — capital gains', note:'Split every equity transaction at the 23-Jul-2024 cut-off: before it STCG 15% / LTCG 10%, on or after it STCG 20% / LTCG 12.5%.' });
  if (yes('hasVDA')) schedules.push({ code:'VDA', label:'Schedule VDA — virtual digital assets', note:'Flat 30%, no deductions, no set-off of losses.' });
  if (yes('hasBroughtForwardLoss')) schedules.push({ code:'CFL', label:'Schedule CFL — carry-forward of losses', note:'Carry-forward is lost entirely if the return is belated.' });
  if (yes('hasFnO')) schedules.push({ code:'BP', label:'Schedule BP and P&L — business income', note:'F&O turnover and profit must be reported separately for AY 2026-27.' });
  if (yes('holdsUnlistedShares')) schedules.push({ code:'SH', label:'Unlisted shares disclosure', note:'Opening/closing holdings, cost and face value for each company.' });

  // ---- warnings ----
  var warnings = [];
  if (a.filingType === 'BELATED'){
    warnings.push({ level:'high', text:'A belated return must be filed under the new regime — s.115BAC(6) does not allow opting for the old regime in a belated return. A late fee under s.234F applies (₹5,000, or ₹1,000 if total income is up to ₹5 lakh), plus 1% a month under s.234A.' });
    if (yes('hasBroughtForwardLoss'))
      warnings.push({ level:'high', text:'Filing late forfeits the carry-forward of business and capital losses. Only house-property loss survives.' });
  }
  if (a.filingType === 'UPDATED')
    warnings.push({ level:'high', text:'An updated return (ITR-U) cannot reduce your tax, claim or increase a refund, or declare a loss. Additional tax of 25–70% applies depending on how late it is.' });
  if (yes('regimeOptedOut') && yes('hasBusiness'))
    warnings.push({ level:'high', text:'Opting for the old regime with business income requires Form 10-IEA to be filed before the return. Once withdrawn, you cannot re-enter the old regime while the business continues.' });
  if (yes('hasForeignAssets'))
    warnings.push({ level:'high', text:'Foreign assets: Schedule FA is required even if the asset produced no income and even if your total income is below the taxable limit.' });
  if (yes('hasCapitalGains') && yes('cgOnlyEquityUnder125k'))
    warnings.push({ level:'info', text:'Confirm the ₹1.25 lakh is your total 112A gain for the whole year across every scheme and broker — the exemption is annual, not per transaction.' });

  return { form: form, title: title, reasons: why, schedules: schedules,
           warnings: warnings, blocked: blocks };
}

/* ------------------------------------------------------------
   TAX-SAVING ADVISOR
   Produces concrete, quantified suggestions from the filled return.
   ------------------------------------------------------------ */
function advise(input, comparison, TaxEngine){
  var tips = [];
  var best = comparison[comparison.recommended];
  var marginal = marginalRate(best, comparison.recommended);
  var d = input.deductions || {};
  var isOld = comparison.recommended === 'old';
  var salary = (input.salary||{});
  var basicDA = n(salary.basicPlusDA);

  function tip(t){ tips.push(t); }

  // 1. Regime
  tip({
    priority: 1, kind:'regime',
    title: 'File under the ' + (isOld ? 'old' : 'new') + ' regime',
    saving: comparison.saving,
    body: 'On the figures entered, the ' + (isOld?'old':'new') + ' regime costs ₹' + fmt(best.netTaxLiability) +
          ' against ₹' + fmt(comparison[isOld?'new':'old'].netTaxLiability) + ' under the other — a difference of ₹' +
          fmt(comparison.saving) + '.' + (isOld ? ' Remember the old regime is no longer the default: you must opt out of s.115BAC explicitly.' : '')
  });

  // 2. Break-even
  if (!isOld){
    var be = TaxEngine.breakEvenDeduction(input);
    var have = (comparison.old.deductions||{}).total || 0;
    tip({ priority: 2, kind:'breakeven', title:'Break-even for the old regime', saving:0,
      body:'At your income level the old regime only wins once total Chapter VI-A deductions plus exemptions reach about ₹' +
           fmt(be) + '. You currently have ₹' + fmt(have) + '. Closing that gap of ₹' + fmt(Math.max(0, be-have)) +
           ' is usually not worth locking up the capital unless you were going to spend it anyway.' });
  }

  // 3. Employer NPS — the big one, works in BOTH regimes
  var npsCap = basicDA * 0.14;
  var npsUsed = n(d.s80CCD2);
  if (basicDA > 0 && npsUsed < npsCap){
    var head = npsCap - npsUsed;
    tip({ priority: 3, kind:'nps', title:'Employer NPS contribution u/s 80CCD(2) — the only big deduction the new regime still allows',
      saving: Math.round(head * marginal),
      body:'Your employer can route up to 14% of basic + DA (₹' + fmt(npsCap) + ') into NPS. You have claimed ₹' +
           fmt(npsUsed) + ', leaving ₹' + fmt(head) + ' of headroom worth about ₹' + fmt(Math.round(head*marginal)) +
           ' in tax. This needs a salary-restructuring request to payroll before the year ends — it cannot be claimed retrospectively at filing.' });
  }

  if (isOld){
    var c80 = Math.min(n(d.s80C)+n(d.s80CCC)+n(d.s80CCD1), 150000);
    if (c80 < 150000){
      var gap = 150000 - c80;
      tip({ priority:4, kind:'80c', title:'Section 80C headroom of ₹' + fmt(gap),
        saving: Math.round(gap*marginal),
        body:'EPF already deducted from your salary counts here, as does principal repayment on a home loan, children\'s tuition fees, ELSS, PPF and life insurance premium. Add up what you already pay before buying anything new — most salaried people are closer to the ₹1.5 lakh ceiling than they think.' });
    }
    if (n(d.s80CCD1B) < 50000){
      var g2 = 50000 - n(d.s80CCD1B);
      tip({ priority:5, kind:'80ccd1b', title:'Additional NPS deduction u/s 80CCD(1B) — ₹' + fmt(g2) + ' unused',
        saving: Math.round(g2*marginal),
        body:'A self-contribution of up to ₹50,000 to NPS Tier-I, over and above the ₹1.5 lakh 80C ceiling. The lock-in runs to age 60 and 40% of the corpus must buy an annuity, so treat it as retirement money rather than a tax trick.' });
    }
    if (n(d.s80D) === 0){
      tip({ priority:6, kind:'80d', title:'Health insurance premium u/s 80D not claimed',
        saving: Math.round(25000*marginal),
        body:'Up to ₹25,000 for yourself, spouse and children (₹50,000 if you are 60+), plus a further ₹25,000 (₹50,000) for parents. A preventive health check-up of ₹5,000 fits inside these limits and can be paid in cash; premiums cannot.' });
    }
    if (n(salary.exempt && salary.exempt.hra) === 0 && n(salary.gross) > 0){
      tip({ priority:7, kind:'hra', title:'No HRA exemption claimed',
        saving: 0,
        body:'If you pay rent and your salary has an HRA component, the exemption is the least of: actual HRA, rent paid minus 10% of basic+DA, and 50% of basic+DA (40% outside the metros — Bengaluru counts as non-metro for this, at 40%). If your salary has no HRA component but you pay rent, s.80GG allows up to ₹60,000 a year instead.' });
    }
  }

  // 4. Capital gains harvesting
  var cg = input.capitalGains || {};
  var ltcgTotal = n(cg.ltcg112A_post23Jul2024) + n(cg.ltcg112A_pre23Jul2024);
  if (ltcgTotal < 125000){
    tip({ priority:8, kind:'harvest', title:'₹' + fmt(125000 - ltcgTotal) + ' of the annual LTCG exemption is unused',
      saving: Math.round((125000-ltcgTotal)*0.125),
      body:'The ₹1.25 lakh exemption under s.112A resets every financial year and cannot be carried forward. Selling long-held equity or equity mutual funds up to that gain and buying back resets your cost base at no tax cost. Do it before 31 March, and watch out that the repurchase does not restart the 12-month clock on units you may need to sell soon.' });
  }
  if (n(cg.stcg111A_post23Jul2024) > 0){
    tip({ priority:9, kind:'stcg', title:'Short-term equity gains are taxed at 20%',
      saving: 0,
      body:'₹' + fmt(n(cg.stcg111A_post23Jul2024)) + ' of STCG at 20% against 12.5% if held past 12 months. Where a holding is close to the one-year mark, waiting is worth 7.5% of the gain. Short-term capital losses can be set off against both short-term and long-term gains — check whether you are sitting on any.' });
  }

  // 5. House property
  if (isOld){
    var hasSOP = (input.houseProperties||[]).some(function(h){return h.type==='SOP' && n(h.interest)>0;});
    if (hasSOP) tip({ priority:10, kind:'hp', title:'Home-loan interest is only deductible in the old regime',
      saving:0, body:'Self-occupied interest up to ₹2 lakh under s.24(b) is lost entirely if you move to the new regime. For a let-out property the interest deduction is unlimited, though the resulting loss that can be set off against other income is capped at ₹2 lakh a year, with the rest carried forward for 8 years.' });
  }

  // 6. Advance tax / interest
  if (best.netTaxLiability - (best.taxesPaid.total) > 10000){
    tip({ priority:11, kind:'advance', title:'Shortfall above ₹10,000 attracts interest under s.234B and 234C',
      saving:0, body:'Pay the balance as self-assessment tax before you file. Interest runs at 1% a month and keeps accruing, so paying now and filing immediately costs less than waiting.' });
  }

  // 7. Filing hygiene
  tip({ priority:12, kind:'hygiene', title:'Before you submit',
    saving:0, body:'Reconcile every line against AIS and 26AS — a mismatch is the single most common trigger for an s.143(1)(a) adjustment notice. Pre-validate the bank account you want the refund in, and e-verify within 30 days of filing or the return is treated as never filed.' });

  tips.sort(function(x,y){ return (y.saving||0) - (x.saving||0) || x.priority - y.priority; });
  return { marginalRate: marginal, tips: tips };
}

function marginalRate(result, regime){
  var ti = result.totalIncome;
  var base;
  if (regime === 'new'){
    base = ti<=400000?0: ti<=800000?0.05: ti<=1200000?0.10: ti<=1600000?0.15:
           ti<=2000000?0.20: ti<=2400000?0.25:0.30;
  } else {
    base = ti<=250000?0: ti<=500000?0.05: ti<=1000000?0.20:0.30;
  }
  return base * (1 + (result.surchargeRate||0)) * 1.04;
}

function fmt(x){
  x = Math.round(n(x));
  var s = String(Math.abs(x)), out='', last3 = s.slice(-3), rest = s.slice(0,-3);
  if (rest) out = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + last3; else out = last3;
  return (x<0?'-':'') + out;
}

return { QUESTIONS: QUESTIONS, determineForm: determineForm, advise: advise, fmt: fmt };
});
