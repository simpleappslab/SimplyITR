// Tax-saving suggestions. FY 2025-26 ended on 31 Mar 2026, so new investments
// cannot reduce this year's tax. Suggestions are split into:
//   - "claim": things you may have already paid for but not claimed
//   - "regime": choosing the cheaper regime (when the law still allows it)
//   - "next": planning for FY 2026-27
import { computeTax, compareRegimes } from './tax.js';

const inr = (v) => '₹' + Math.round(v).toLocaleString('en-IN');

function savingIf(input, regime, mutate) {
  const before = computeTax(input, regime).tax.netTax;
  const copy = structuredClone(input);
  mutate(copy);
  const after = computeTax(copy, regime).tax.netTax;
  return Math.max(0, before - after);
}

export function buildAdvice(input) {
  const out = [];
  const cmp = compareRegimes(input);
  const chosen = input.filing?.regime === 'old' && cmp.oldAllowed ? 'old' : 'new';
  const d = input.deductions || {};
  const s = input.salary || {};
  const age = input.profile?.ageGroup || 'normal';

  // ---- Regime ----
  if (cmp.oldAllowed) {
    if (cmp.better !== chosen && cmp.saving > 0) {
      out.push({ kind: 'regime', title: `Switch to the ${cmp.better} regime`, saving: cmp.saving,
        text: `The ${cmp.better} regime gives ${inr(cmp.saving)} less tax with the figures entered.` });
    } else {
      out.push({ kind: 'regime', title: `The ${chosen} regime is the better choice`, saving: 0,
        text: `It is ${inr(cmp.saving)} cheaper than the other regime with the figures entered.` });
    }
  } else if (cmp.better === 'old' && cmp.saving > 0) {
    out.push({ kind: 'regime', title: 'Old regime would have saved tax, but is no longer available', saving: 0,
      text: `With your deductions the old regime would have been ${inr(cmp.saving)} cheaper. A return filed after the due date (s.139(1)) must use the new regime. File on time next year if you want the old regime.` });
  }

  // Everything below in "claim" only helps in the old regime, except 80CCD(2).
  const oldOk = cmp.oldAllowed;
  if (oldOk) {
    const c80 = (+d.c80 || 0) + (+d.c80ccc || 0) + (+d.ccd1 || 0);
    if (c80 < 150000) {
      const gap = 150000 - c80;
      const sv = savingIf(input, 'old', (x) => { x.deductions.c80 = (+x.deductions.c80 || 0) + gap; });
      out.push({ kind: 'claim', title: `Check for unclaimed 80C items (room left: ${inr(gap)})`, saving: sv,
        text: 'Payments made between Apr 2025 and Mar 2026 count: your EPF share (on the payslip), PPF, ELSS, life insurance premium, home-loan principal, children\'s tuition fees (up to 2 kids), 5-year tax-saver FD, NSC, Sukanya Samriddhi, stamp duty on a house purchase.' });
    }
    if (!(+d.ccd1b > 0)) {
      out.push({ kind: 'claim', title: 'NPS own contribution (80CCD(1B), up to ₹50,000)', saving: savingIf(input, 'old', (x) => { x.deductions.ccd1b = 50000; }),
        text: 'If you contributed to NPS Tier-I yourself during FY 2025-26, claim it here over and above 80C. Use the actual amount from your NPS statement.' });
    }
    if (!(+d.d80Self > 0) || !(+d.d80Parents > 0)) {
      out.push({ kind: 'claim', title: 'Health insurance and check-ups (80D)', saving: savingIf(input, 'old', (x) => { x.deductions.d80Self = x.deductions.d80Self || 25000; x.deductions.d80Parents = x.deductions.d80Parents || 25000; }),
        text: 'Premiums paid for self, spouse, children and parents (not in cash), plus up to ₹5,000 for preventive health check-ups (cash allowed). Parents above 60 have a ₹50,000 limit. Your employer\'s group cover does not count unless you paid for it.' });
    }
    if (+s.hraReceived > 0 && !(+s.hraExempt > 0)) {
      out.push({ kind: 'claim', title: 'HRA exemption not claimed', saving: 0,
        text: 'Your Form 16 shows HRA received but no exemption. If you paid rent, enter rent, basic salary and city on the Income step to compute the exemption.' });
    }
    if (!(+s.hraReceived > 0) && !(+d.rentPaidNoHRA > 0)) {
      out.push({ kind: 'claim', title: 'Paid rent without HRA? Claim 80GG', saving: 0,
        text: 'If your salary has no HRA component and you (or your family) own no house where you live, up to ₹60,000 a year of rent is deductible. File Form 10BA on the portal.' });
    }
    if (!(input.houseProperties || []).length) {
      out.push({ kind: 'claim', title: 'Home loan interest (section 24(b))', saving: 0,
        text: 'Interest on a loan for a self-occupied home is deductible up to ₹2 lakh in the old regime. Add the house on the Income step with the interest certificate from your lender.' });
    }
    if (!(+d.e80 > 0)) {
      out.push({ kind: 'claim', title: 'Education loan interest (80E)', saving: 0, text: 'Interest (not principal) on a loan for higher studies of self, spouse or children has no upper limit.' });
    }
    if (!(+d.g80 > 0)) {
      out.push({ kind: 'claim', title: 'Donations (80G)', saving: 0, text: 'Donations to registered charities (above ₹2,000 not in cash). The donee files Form 10BD and you get Form 10BE: the 80G amount must match it.' });
    }
    if (age === 'normal' && (+input.otherSources?.savingsInterest || 0) > 0 && (+input.otherSources?.savingsInterest || 0) < 10000) {
      // Already automatic. Nothing to say.
    }
  }

  if (!(+d.ccd2 > 0) && (+s.s17_1 || 0) > 0) {
    out.push({ kind: 'next', title: 'Ask your employer about NPS (80CCD(2))', saving: 0,
      text: 'Employer contribution to NPS of up to 14% of basic salary is deductible even in the new regime. Restructuring your CTC this way cuts tax every year.' });
  }

  // ---- Next year ----
  out.push({ kind: 'next', title: 'Tax-free equity gains harvesting', saving: 0,
    text: 'Long-term gains on listed shares and equity funds up to ₹1.25 lakh a year are tax free. Booking such gains before 31 March each year and reinvesting resets your cost without tax.' });
  out.push({ kind: 'next', title: 'Decide the regime before you invest', saving: 0,
    text: 'From FY 2026-27 the new Income-tax Act 2025 applies. Under the new regime, income up to ₹12 lakh (₹12.75 lakh for salaried) is tax free and most deductions do not apply, so 80C-style investments only help if you will choose the old regime and file on time.' });

  return out.sort((a, b) => b.saving - a.saving);
}

// Compare Form 16 / user data with AIS / prefill data.
export function reconcile(input, ais) {
  const issues = [];
  if (!ais) return issues;
  const tol = 100;
  const tdsSalaryForm16 = (input.form16s || []).reduce((a, f) => a + (+f.tds || 0), 0);
  if (ais.tdsSalary != null && Math.abs(ais.tdsSalary - tdsSalaryForm16) > tol) {
    issues.push({ level: 'warn', text: `TDS on salary is ${inr(ais.tdsSalary)} in AIS / 26AS but ${inr(tdsSalaryForm16)} across your Form 16s. Claim only what appears in 26AS; ask your employer to correct their TDS return if it is short.` });
  }
  const grossF16 = (input.form16s || []).reduce((a, f) => a + (+f.s17_1 || 0) + (+f.s17_2 || 0) + (+f.s17_3 || 0), 0);
  if (ais.salary != null && Math.abs(ais.salary - grossF16) > 1000) {
    issues.push({ level: 'warn', text: `Salary in AIS is ${inr(ais.salary)} but your Form 16s add up to ${inr(grossF16)}. Check for a missing Form 16 (job change) or arrears.` });
  }
  const os = input.otherSources || {};
  const pairs = [
    ['savingsInterest', 'Savings bank interest'], ['fdInterest', 'Deposit interest'], ['dividend', 'Dividend'],
  ];
  for (const [k, label] of pairs) {
    if (ais[k] != null && ais[k] > (+os[k] || 0) + tol) {
      issues.push({ level: 'warn', text: `${label} in AIS is ${inr(ais[k])} but you have entered ${inr(+os[k] || 0)}. The department matches this, so report at least the AIS figure or give feedback on AIS if it is wrong.` });
    }
  }
  if (ais.securitiesSale > 0 && !Object.values(input.capitalGains || {}).some((v) => +v)) {
    issues.push({ level: 'warn', text: `AIS shows sale of shares / mutual funds worth ${inr(ais.securitiesSale)}, but no capital gains are entered. Download the capital gains statement from your broker / CAMS and enter the gains.` });
  }
  if (ais.tdsOther > 0 && Math.abs(ais.tdsOther - (+input.taxesPaid?.tdsOther || 0)) > tol) {
    issues.push({ level: 'info', text: `TDS on income other than salary in AIS is ${inr(ais.tdsOther)}. You have entered ${inr(+input.taxesPaid?.tdsOther || 0)}.` });
  }
  return issues;
}
