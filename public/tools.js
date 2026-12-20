/* ============================================================
   tools.js — the tools around the return: the next-year planner
   with its advance-tax schedule, and the notice helper.
   Pure functions; the tax engine is passed in where needed.
   ============================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ITRTools = factory();
})(typeof self !== 'undefined' ? self : this, function () {
'use strict';

function n(v){ v = parseFloat(v); return (isNaN(v) || !isFinite(v)) ? 0 : v; }

/* ---------- advance tax (s.208, 211; s.207 for senior citizens) ----------
   Due once the tax for the year, after TDS and TCS, is ₹10,000 or more.
   15% by 15 June, 45% by 15 September, 75% by 15 December, 100% by 15 March.
   Presumptive income under 44AD/44ADA: the whole amount by 15 March.
   A resident aged 60 or more with no business income pays none. */
function advanceTaxSchedule(taxAfterTds, o){
  o = o || {};
  var fy = o.fyStart || 2026;
  var t = Math.max(0, Math.round(n(taxAfterTds)));
  if (o.seniorNoBusiness) return { needed:false, reason:'senior', rows:[], tax:t };
  if (t < 10000) return { needed:false, reason:'under10k', rows:[], tax:t };
  var cuts = o.presumptiveOnly
    ? [[(fy + 1) + '-03-15', 1]]
    : [[fy + '-06-15', 0.15], [fy + '-09-15', 0.45], [fy + '-12-15', 0.75], [(fy + 1) + '-03-15', 1]];
  var prev = 0;
  var rows = cuts.map(function(c){
    var cum = Math.round(t * c[1]);
    var r = { date: c[0], percent: c[1], cumulative: cum, instalment: cum - prev };
    prev = cum; return r;
  });
  return { needed:true, rows: rows, tax: t };
}

/* ---------- next-year planner ----------
   Projects this year's return forward: salary grows, one-off capital gains
   drop out, and the extra savings you plan are added. Slabs for tax year
   2026-27 are the same as this year's (Budget 2026), so the engine's AY
   2027-28 rules apply. */
function projectNextYear(input, plan, TaxEngine){
  plan = plan || {};
  var g = 1 + n(plan.growth) / 100;
  var i = JSON.parse(JSON.stringify(input));
  var ay0 = parseInt(String(i.assessmentYear).slice(0, 4), 10);
  i.assessmentYear = (ay0 + 1) + '-' + String(ay0 + 2).slice(2);
  if (!TaxEngine.YEAR_RULES[i.assessmentYear]) i.assessmentYear = '2027-28';
  i.filingType = 'ORIGINAL';
  i.salary = i.salary || {};
  i.salary.gross = Math.round(n(i.salary.gross) * g);
  i.salary.basicPlusDA = Math.round(n(i.salary.basicPlusDA) * g);
  i.capitalGains = {};
  i.vda = {}; i.broughtForwardLosses = [];
  i.computeInterest = false;
  i.taxesPaid = { tdsSalary:0, tdsOther:0, tcs:0, advanceTax:0, selfAssessmentTax:0, lateFee234F:0 };
  var d = i.deductions = i.deductions || {};
  d.s80C = Math.min(150000, n(d.s80C) + n(plan.extra80C));
  d.s80CCD1B = Math.min(50000, n(d.s80CCD1B) + n(plan.extraNps));
  d.s80D = n(d.s80D) + n(plan.extra80D);
  if (n(plan.employerNps) > n(d.s80CCD2)) d.s80CCD2 = n(plan.employerNps);
  var cmp = TaxEngine.compare(i);
  var best = cmp[cmp.recommended];
  /* TDS from salary is assumed to cover the salary's share of the tax;
     what is left is what advance tax has to cover */
  var salaryOnly = JSON.parse(JSON.stringify(i));
  salaryOnly.otherSources = {}; salaryOnly.houseProperties = []; salaryOnly.business = {};
  var salTax = TaxEngine.computeRegime(salaryOnly, cmp.recommended).netTaxLiability;
  var otherTax = Math.max(0, best.netTaxLiability - salTax);
  var senior = (i.residentialStatus || 'RES') !== 'NR' && n(i.age) + 1 >= 60;
  var hasBiz = !!(n((i.business || {}).netProfit) || n((i.business || {}).speculativeProfit));
  var sched = advanceTaxSchedule(otherTax, { fyStart: ay0, seniorNoBusiness: senior && !hasBiz,
                                             presumptiveOnly: hasBiz && i.answers && i.answers.businessPresumptive && !i.salary.gross });
  return { input: i, comparison: cmp, recommended: cmp.recommended, best: best,
           salaryTax: salTax, taxBeyondSalary: otherTax, advanceTax: sched,
           gaps: savingsGaps(i.deductions, plan) };
}

function savingsGaps(d, plan){
  d = d || {}; plan = plan || {};
  var c80 = Math.min(150000, n(d.s80C) + n(d.s80CCC) + n(d.s80CCD1));
  var gaps = [];
  if (c80 < 150000) gaps.push({ key:'80C', room: 150000 - c80, how:'ELSS, PPF, EPF or VPF, life insurance, home-loan principal, children\u2019s tuition. Old regime only.' });
  if (n(d.s80CCD1B) < 50000) gaps.push({ key:'80CCD(1B)', room: 50000 - n(d.s80CCD1B), how:'Your own extra NPS contribution to Tier I. Old regime only.' });
  var dMax = plan.parentsSenior ? 75000 : 50000;
  if (n(d.s80D) < dMax) gaps.push({ key:'80D', room: dMax - n(d.s80D), how:'Health insurance for you and your family, and separately for your parents. Old regime only.' });
  gaps.push({ key:'80CCD(2)', room:null, how:'Ask your employer to pay part of your salary into NPS: up to 14% of basic plus DA. It counts under both regimes, and is the one large saving left under the new regime.' });
  return gaps;
}

/* ---------- notice helper ---------- */
var NOTICES = [
  { id:'143-1a', title:'Section 143(1)(a): proposed adjustment', what:'The return does not match Form 16, 26AS or AIS, or a deduction looks wrong. The department proposes to change your income before it processes the return.', days:'30 days', steps:['Open e-Proceedings on the portal and read the variance table.','If the department is right, agree. If not, disagree and explain, with proof such as Form 16 or AIS feedback.','If the mistake is yours, you can file a revised return instead, before 31 December.'] },
  { id:'143-1', title:'Section 143(1): intimation of the processed return', what:'Your return has been processed. The intimation puts the department\u2019s computation beside yours, with any demand or refund.', days:'No reply needed if it matches. A rectification under s.154 can be filed within four years.', steps:['Compare the column "As provided by taxpayer" with "As computed under 143(1)".','If there is a demand you agree with, pay it as regular assessment tax (minor head 400).','If it is wrong, file a rectification request, or respond under "Response to outstanding demand".'] },
  { id:'139-9', title:'Section 139(9): defective return', what:'Something essential is missing or inconsistent: the wrong ITR form, tax not paid, or TDS claimed on income the return does not show.', days:'15 days, or the return is treated as never filed', steps:['Read the error code in e-Proceedings.','Correct the return and submit it as the response to the notice, not as a new return.'] },
  { id:'245', title:'Section 245: refund set against an old demand', what:'The department proposes to use your refund to clear a demand from an earlier year.', days:'30 days', steps:['Check the old demand under "Response to outstanding demand".','Agree, disagree with reasons, or show it is already paid with the challan.'] },
  { id:'142-1', title:'Section 142(1): enquiry before assessment', what:'The assessing officer wants documents or explanations, or asks you to file a return you have not filed.', days:'As stated in the notice, usually 15 days', steps:['Collect the documents asked for.','Reply in e-Proceedings with PDFs attached. You can ask for more time there.','Consider a chartered accountant.'] },
  { id:'143-2', title:'Section 143(2): scrutiny assessment', what:'Your return has been picked for detailed scrutiny.', days:'As stated; the case runs for months', steps:['Do not ignore it. Engage a chartered accountant.','Answer every notice in the faceless assessment portal on time.'] },
  { id:'148', title:'Section 148 or 148A: income escaping assessment', what:'The department believes income in an earlier year was not taxed, often a high-value transaction it saw in AIS.', days:'Reply to the 148A show-cause notice within the time given, usually 7 to 30 days', steps:['Check AIS for that year for the transaction.','Reply to the 148A notice with evidence. If a s.148 notice follows, file the return it asks for.','Engage a chartered accountant.'] },
  { id:'compliance', title:'e-Campaign or compliance message', what:'Not a legal notice. The department saw a high-value transaction or a mismatch and is asking you to check it.', days:'No legal deadline', steps:['Open the Compliance Portal from AIS and give feedback on each item.','If income was left out, file a revised or updated return.'] }
];
function readNoticeText(text){
  var t = String(text || '').replace(/\s+/g, ' ');
  var out = {}, m;
  if ((m = t.match(/\bDIN\s*(?:No\.?|Number)?\s*[:\-]?\s*([A-Z0-9\/]{10,})/i))) out.din = m[1];
  if ((m = t.match(/(?:u\/s|under section|section|sec\.)\s*(143\s*\(\s*1\s*\)\s*\(\s*a\s*\)|143\s*\(\s*1\s*\)|139\s*\(\s*9\s*\)|142\s*\(\s*1\s*\)|143\s*\(\s*2\s*\)|148A?|245)/i)))
    out.section = m[1].replace(/\s+/g, '');
  if ((m = t.match(/(?:Assessment Year|A\.?\s?Y\.?)\s*[:\-]?\s*(20\d\d\s*-\s*\d{2,4})/i))) out.ay = m[1].replace(/\s+/g, '');
  if ((m = t.match(/\b[A-Z]{5}\d{4}[A-Z]\b/))) out.pan = m[0];
  function money(rx){ var x = t.match(rx); return x ? +x[1].replace(/,/g, '') : null; }
  out.demand = money(/(?:Net amount payable|Demand|Tax payable|Amount payable)[^0-9\u20b9]{0,40}\u20b9?\s*([\d,]+)/i);
  out.refund = money(/(?:Net amount refundable|Refund(?:able)?(?: amount)?)[^0-9\u20b9]{0,40}\u20b9?\s*([\d,]+)/i);
  if ((m = t.match(/(?:on or before|within)\s+(\d{1,2}[-\/.\s][A-Za-z0-9]{2,9}[-\/.\s]\d{2,4}|\d+\s+days)/i))) out.respondBy = m[1];
  var map = { '143(1)(a)':'143-1a', '143(1)':'143-1', '139(9)':'139-9', '142(1)':'142-1', '143(2)':'143-2', '148':'148', '148A':'148', '245':'245' };
  out.match = out.section ? (map[out.section] || null) : null;
  return out;
}

return { advanceTaxSchedule: advanceTaxSchedule, projectNextYear: projectNextYear, savingsGaps: savingsGaps,
         NOTICES: NOTICES, readNoticeText: readNoticeText };
});
