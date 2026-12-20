// Decide which ITR form applies (AY 2026-27 rules).

export const QUESTIONS = [
  { id: 'resident', q: 'Were you a Resident (not NRI / RNOR) in India during FY 2025-26?', help: 'Resident means 182+ days in India, or 60+ days this year and 365+ days in the previous 4 years.', def: true },
  { id: 'business', q: 'Did you have any business or professional income (freelancing, consulting, shop, F&O / intraday trading)?', help: 'F&O and intraday are business income. Salary is not business income.', def: false },
  { id: 'presumptive', q: 'If yes, are you declaring it on a presumptive basis (44AD / 44ADA / 44AE) with total income up to ₹50 lakh?', help: 'Only matters if the previous answer is yes.', def: false, dependsOn: 'business' },
  { id: 'above50L', q: 'Is your total income (all sources) above ₹50 lakh?', def: false },
  { id: 'stcg', q: 'Did you sell shares, mutual funds or any asset within the short-term holding period (any short-term capital gain or loss)?', def: false },
  { id: 'ltcgBig', q: 'Was your long-term gain on listed shares / equity mutual funds above ₹1.25 lakh, or do you have long-term gains from property, gold, debt funds etc.?', def: false },
  { id: 'housesMore2', q: 'Do you own more than two house properties?', def: false },
  { id: 'foreign', q: 'Do you have any foreign income, foreign assets (incl. foreign shares / ESOPs / RSUs of a foreign company) or signing authority on a foreign account?', help: 'RSUs or ESPP of a US parent company count as foreign assets.', def: false },
  { id: 'director', q: 'Were you a director of any company at any time during the year?', def: false },
  { id: 'unlisted', q: 'Did you hold unlisted equity shares at any time during the year?', def: false },
  { id: 'agri', q: 'Was your agricultural income above ₹5,000?', def: false },
  { id: 'losses', q: 'Do you have losses brought forward from earlier years, or a loss (other than house-property up to ₹2 lakh) to carry forward?', def: false },
  { id: 'vda', q: 'Did you sell or transfer crypto or other virtual digital assets (VDA)?', help: 'Schedule VDA exists only in ITR-2 and ITR-3.', def: false },
  { id: 'lottery', q: 'Did you have winnings from lottery, online games, horse races or similar?', def: false },
  { id: 'tds194N', q: 'Was TDS deducted under section 194N (cash withdrawal), or is tax deferred on ESOP?', def: false },
];

export function decideForm(a) {
  const reasons = [];
  if (a.business) {
    if (a.presumptive && !a.above50L && a.resident && !a.director && !a.unlisted && !a.foreign && !a.stcg && !a.ltcgBig && !a.losses && !a.vda && !a.housesMore2 && !a.tds194N) {
      return { form: 'ITR-4', supported: false, reasons: ['Business / professional income declared on a presumptive basis.'] };
    }
    return { form: 'ITR-3', supported: false, reasons: ['Business or professional income (including F&O / intraday) needs ITR-3.'] };
  }
  if (!a.resident) reasons.push('You are not a Resident (NRI / RNOR).');
  if (a.above50L) reasons.push('Total income is above ₹50 lakh.');
  if (a.stcg) reasons.push('You have short-term capital gains or losses.');
  if (a.ltcgBig) reasons.push('Long-term gains are above ₹1.25 lakh or come from assets other than listed equity.');
  if (a.housesMore2) reasons.push('You own more than two house properties.');
  if (a.foreign) reasons.push('You have foreign income or foreign assets.');
  if (a.director) reasons.push('You were a company director.');
  if (a.unlisted) reasons.push('You held unlisted equity shares.');
  if (a.agri) reasons.push('Agricultural income is above ₹5,000.');
  if (a.losses) reasons.push('You have losses to bring forward or carry forward.');
  if (a.vda) reasons.push('You have crypto / virtual digital asset (VDA) transactions.');
  if (a.lottery) reasons.push('You have lottery / gaming winnings (special-rate income).');
  if (a.tds194N) reasons.push('TDS under 194N or deferred ESOP tax.');
  if (reasons.length) return { form: 'ITR-2', supported: true, reasons };
  return {
    form: 'ITR-1',
    supported: true,
    reasons: ['Resident, income up to ₹50 lakh from salary, up to two houses, interest / dividend and LTCG (112A) up to ₹1.25 lakh.'],
  };
}
