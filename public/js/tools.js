// Premium tools: updated return (ITR-U), next-year planner, notice guide.

// ---------- Updated return (s.139(8A) / 140B) ----------
// Additional tax on (tax + interest) of the updated income, by time since the end of the
// assessment year (Finance Act 2025: window extended to 48 months).
export const ITRU_BANDS = [[12, 0.25], [24, 0.5], [36, 0.6], [48, 0.7]];
export function itruAssessmentYears(today) {
  const y = +today.slice(0, 4); const m = +today.slice(5, 7);
  const lastEnded = m >= 4 ? y : y - 1; // AY ending 31 Mar of this year has ended
  const out = [];
  for (let endYear = lastEnded + 1; endYear >= lastEnded - 3; endYear--) {
    const ay = `${endYear - 1}-${String(endYear).slice(2)}`;
    const r = itruRate(ay, today);
    if (r) out.push({ ay, fy: `${endYear - 2}-${String(endYear - 1).slice(2)}`, ...r });
  }
  return out;
}
export function itruRate(ay, date) {
  const endYear = +ay.slice(0, 4) + 1; const end = `${endYear}-03-31`;
  if (date <= end) return { months: 0, rate: 0.25, deadline: `${endYear + 4}-03-31` };
  const [y, m] = date.split('-').map(Number);
  const months = (y - endYear) * 12 + (m - 3);
  const band = ITRU_BANDS.find(([mm]) => months <= mm);
  return band ? { months, rate: band[1], deadline: `${endYear + 4}-03-31` } : null;
}
// taxAndInterest: tax + interest (234A/B/C) on the updated total income.
// paid: TDS, TCS, advance and self-assessment tax already credited. refund: refund already received for that year.
export function itruCompute({ taxAndInterest = 0, paid = 0, refund = 0, rate = 0.25 }) {
  const aggregate = Math.max(0, Math.round((+taxAndInterest || 0) - (+paid || 0) + (+refund || 0)));
  const additional = Math.round(aggregate * rate);
  return { aggregate, additional, payable: aggregate + additional };
}
export const ITRU_NOT_ALLOWED = [
  'It reduces tax or increases the refund compared with the earlier return.',
  'It is a loss return, or it lowers a loss already claimed.',
  'A search, survey or requisition has started for that year.',
  'An assessment, reassessment or recomputation is pending or complete for that year.',
  'An updated return was already filed for that year.',
];

// ---------- Next-year planner (tax year 2026-27, Income-tax Act 2025) ----------
// Budget 2026 kept the slabs unchanged, so the FY 2025-26 engine applies.
export function advanceTaxSchedule(taxAfterTds) {
  const t = Math.max(0, Math.round(taxAfterTds));
  if (t < 10000) return { needed: false, rows: [] };
  const cuts = [['2026-06-15', 0.15], ['2026-09-15', 0.45], ['2026-12-15', 0.75], ['2027-03-15', 1]];
  let prev = 0;
  const rows = cuts.map(([date, pct]) => { const cum = Math.round(t * pct); const r = { date, pct, cumulative: cum, instalment: cum - prev }; prev = cum; return r; });
  return { needed: true, rows };
}
export function savingsGaps(d = {}, { parentsSenior = false } = {}) {
  const c80 = Math.min(150000, (+d.c80 || 0) + (+d.c80ccc || 0) + (+d.ccd1 || 0));
  const gaps = [];
  if (c80 < 150000) gaps.push({ key: '80C', room: 150000 - c80, how: 'ELSS, PPF, EPF/VPF, life insurance, home-loan principal, children\'s tuition. Old regime only.' });
  if ((+d.ccd1b || 0) < 50000) gaps.push({ key: '80CCD(1B)', room: 50000 - (+d.ccd1b || 0), how: 'Your own extra NPS contribution (Tier I). Old regime only.' });
  if ((+d.d80Self || 0) < 25000) gaps.push({ key: '80D self', room: 25000 - (+d.d80Self || 0), how: 'Health insurance for you, spouse and children; ₹5,000 of it can be preventive check-ups. Old regime only.' });
  const pmax = parentsSenior ? 50000 : 25000;
  if ((+d.d80Parents || 0) < pmax) gaps.push({ key: '80D parents', room: pmax - (+d.d80Parents || 0), how: 'Health insurance for parents. Old regime only.' });
  gaps.push({ key: '80CCD(2)', room: null, how: 'Ask your employer to pay up to 14% of basic + DA into NPS. Deductible in BOTH regimes, the one big saving left in the new regime.' });
  return gaps;
}

// ---------- Notice guide ----------
export const NOTICES = [
  { id: '143-1a', title: 'Section 143(1)(a): proposed adjustment', what: 'The return does not match Form 16, 26AS or AIS, or a deduction looks wrong. The department proposes to change your income before processing.', days: '30 days', steps: ['Open e-Proceedings on the portal and read the variance table.', 'If the department is right, agree; if not, disagree and explain with proof (Form 16, AIS feedback).', 'If the mistake is yours, file a revised return before 31 Dec instead.'], link: 'https://www.incometax.gov.in/iec/foportal/help/respond-to-e-proceedings' },
  { id: '143-1', title: 'Section 143(1): intimation (processed return)', what: 'Your return has been processed. The intimation shows the tax computed by the department next to yours, and any demand or refund.', days: 'No reply needed if it matches. To correct it: rectification u/s 154 within 4 years.', steps: ['Compare the "As provided by taxpayer" and "As computed under 143(1)" columns.', 'If there is a demand you agree with, pay it under "Pay tax" (type 400).', 'If it is wrong, raise a rectification request, or reply under "Response to outstanding demand".'], link: 'https://www.incometax.gov.in/iec/foportal/help/how-to-perform-rectification' },
  { id: '139-9', title: 'Section 139(9): defective return', what: 'Something essential is missing or inconsistent (wrong ITR form, tax not paid, income not shown that TDS was claimed on).', days: '15 days, or the return is treated as never filed', steps: ['Read the error code in e-Proceedings.', 'Fix the return and submit the corrected one as the response (not as a new return).'], link: 'https://www.incometax.gov.in/iec/foportal/help/respond-to-e-proceedings' },
  { id: '245', title: 'Section 245: refund adjusted against old demand', what: 'The department plans to use your refund to clear a demand from an earlier year.', days: '30 days', steps: ['Check the old demand under "Response to outstanding demand".', 'Agree, disagree (with reasons), or say it is already paid with the challan.'], link: 'https://www.incometax.gov.in/iec/foportal/help/respond-to-e-proceedings' },
  { id: '142-1', title: 'Section 142(1): enquiry before assessment', what: 'The assessing officer wants documents or explanations, or asks you to file a return you did not file.', days: 'As stated in the notice, usually 15 days', steps: ['Collect the documents asked for.', 'Reply in e-Proceedings, attaching PDFs. Ask for more time there if needed.', 'Consider a chartered accountant.'], link: 'https://www.incometax.gov.in/iec/foportal/help/respond-to-e-proceedings' },
  { id: '143-2', title: 'Section 143(2): scrutiny assessment', what: 'Your return has been selected for detailed scrutiny.', days: 'As stated; the case runs for months', steps: ['Do not ignore it. Engage a chartered accountant.', 'Answer every notice in the faceless assessment portal on time.'], link: 'https://www.incometax.gov.in/iec/foportal/help/respond-to-e-proceedings' },
  { id: '148', title: 'Section 148 / 148A: income escaping assessment', what: 'The department believes income was not taxed in an earlier year (often a high-value transaction seen in AIS).', days: 'Reply to the 148A show-cause notice within the time given (7 to 30 days)', steps: ['Check AIS for that year for the transaction.', 'Reply to the 148A notice with evidence; if a 148 notice follows, file the return it asks for.', 'Engage a chartered accountant.'], link: 'https://www.incometax.gov.in/iec/foportal/help/respond-to-e-proceedings' },
  { id: 'compliance', title: 'e-Campaign / compliance SMS or email', what: 'Not a legal notice. The department noticed a high-value transaction or a mismatch and nudges you to check it.', days: 'No legal deadline', steps: ['Open Compliance Portal (AIS → Compliance) and give feedback on each item.', 'If income was missed, file a revised or updated return.'], link: 'https://www.incometax.gov.in/iec/foportal/help/all-topics/e-filing-services/compliance-insight-portal-UM' },
];
export function readNoticeText(text) {
  const t = text.replace(/\s+/g, ' ');
  const out = {};
  const din = t.match(/\bDIN\s*(?:No\.?|Number)?\s*[:\-]?\s*([A-Z0-9/]{10,})/i); if (din) out.din = din[1];
  const sec = t.match(/(?:u\/s|under section|section)\s*(143\s*\(\s*1\s*\)\s*\(\s*a\s*\)|143\s*\(\s*1\s*\)|139\s*\(\s*9\s*\)|142\s*\(\s*1\s*\)|143\s*\(\s*2\s*\)|148A?|245)/i);
  if (sec) out.section = sec[1].replace(/\s+/g, '');
  const ay = t.match(/(?:Assessment Year|A\.?Y\.?)\s*[:\-]?\s*(20\d\d\s*-\s*\d{2,4})/i); if (ay) out.ay = ay[1].replace(/\s+/g, '');
  const pan = t.match(/\b[A-Z]{5}\d{4}[A-Z]\b/); if (pan) out.pan = pan[0];
  const money = (rx) => { const m = t.match(rx); return m ? +m[1].replace(/,/g, '') : null; };
  out.demand = money(/(?:Net amount payable|Demand|Tax payable|Amount payable)[^0-9₹]{0,40}₹?\s*([\d,]+)/i);
  out.refund = money(/(?:Net amount refundable|Refund(?:able)?(?: amount)?)[^0-9₹]{0,40}₹?\s*([\d,]+)/i);
  const due = t.match(/(?:on or before|within)\s+(\d{1,2}[-/.\s][A-Za-z0-9]{2,9}[-/.\s]\d{2,4}|\d+\s+days)/i); if (due) out.respondBy = due[1];
  const map = { '143(1)(a)': '143-1a', '143(1)': '143-1', '139(9)': '139-9', '142(1)': '142-1', '143(2)': '143-2', '148': '148', '148A': '148', '245': '245' };
  out.match = out.section ? map[out.section] || null : null;
  return out;
}
