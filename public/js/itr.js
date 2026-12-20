// Builds the filled ITR (schedule by schedule) from the input and the tax result.
// Labels follow the order and wording of the portal's ITR-1 / ITR-2 so the
// figures can be checked or keyed in field by field.

export function buildItr(input, res, form) {
  const p = input.profile || {};
  const f = input.filing || {};
  const S = [];
  const sec = (title, rows, note) => S.push({ title, rows: rows.filter(Boolean), note });

  sec('Part A: General information', [
    ['Name', p.name], ['PAN', p.pan], ['Date of birth', p.dob], ['Aadhaar number', p.aadhaar ? 'XXXX XXXX ' + String(p.aadhaar).slice(-4) : ''],
    ['Mobile', p.mobile], ['Email', p.email], ['Address', p.address],
    ['Residential status', p.resident === false ? 'Non-resident' : 'Resident'],
    ['Assessment year', '2026-27'],
    ['Filed under section', f.returnType === 'revised' ? '139(5) Revised' : res.interest.late ? '139(4) Belated' : '139(1) On or before due date'],
    f.returnType === 'revised' ? ['Original acknowledgement no. / date', `${f.originalAck || ''} ${f.originalDate || ''}`.trim()] : null,
    ['Opting for new tax regime u/s 115BAC', res.regime === 'new' ? 'Yes' : 'No (old regime, Form 10-IEA not needed for salaried)'],
    ['Nature of employment', p.employerType || 'Others'],
  ]);

  const s = res.salary;
  sec(form === 'ITR-1' ? 'Part B-TI: Income from salary (B1)' : 'Schedule S: Salary', [
    ...(input.form16s || []).map((x) => [`Employer: ${x.employer || 'Employer'} (TAN ${x.tan || '-'})`, (+x.s17_1 || 0) + (+x.s17_2 || 0) + (+x.s17_3 || 0)]),
    ['Salary u/s 17(1)', +input.salary?.s17_1 || 0],
    ['Perquisites u/s 17(2)', +input.salary?.s17_2 || 0],
    ['Profits in lieu of salary u/s 17(3)', +input.salary?.s17_3 || 0],
    ['Gross salary', s.grossSalary],
    ['Less: exempt allowances u/s 10 (HRA ' + s.exemptHRA + ', LTA ' + s.exemptLTA + ', other ' + s.exemptOther + ')', s.exempt10],
    ['Net salary', s.netSalary],
    ['Standard deduction u/s 16(ia)', s.stdDed],
    ['Entertainment allowance u/s 16(ii)', s.entertainment],
    ['Professional tax u/s 16(iii)', s.profTax],
    ['Income chargeable under the head Salaries', s.salaryIncome],
  ]);

  const hp = res.houseProperty;
  sec(form === 'ITR-1' ? 'Part B-TI: House property (B2)' : 'Schedule HP: House property', [
    ...hp.rows.map((r, i) => [
      `House ${i + 1} (${r.type === 'let' ? 'let out' : 'self-occupied'}): rent ${r.gav}, municipal tax ${r.nav ? r.gav - r.nav : 0}, 30% ${r.std}, interest u/s 24(b) ${r.interest}`,
      r.income,
    ]),
    ['Income / (loss) from house property', hp.total],
    hp.lossCarriedForward ? ['Loss to carry forward (needs ITR-2)', hp.lossCarriedForward] : null,
  ], hp.rows.length ? '' : 'No house property declared.');

  const os = input.otherSources || {};
  sec(form === 'ITR-1' ? 'Part B-TI: Other sources (B3)' : 'Schedule OS: Other sources', [
    ['Interest from savings account', +os.savingsInterest || 0],
    ['Interest from deposits (bank / post office / co-op)', +os.fdInterest || 0],
    ['Interest from income-tax refund / others', +os.otherInterest || 0],
    ['Dividend', +os.dividend || 0],
    ['Family pension (net of deduction u/s 57(iia) ' + res.otherSources.famPensionDed + ')', (+os.familyPension || 0) - res.otherSources.famPensionDed],
    ['Any other income', +os.other || 0],
    ['Total income from other sources', res.otherSources.total],
  ]);

  const cg = res.capitalGains;
  if (cg.total || form === 'ITR-2') {
    sec(form === 'ITR-1' ? 'Schedule LTCG 112A (within ITR-1)' : 'Schedule CG: Capital gains', [
      ['Short-term gains u/s 111A (listed equity, 20%)', cg.stcg111A],
      ['Other short-term gains (slab rate)', cg.stcgSlab],
      ['Long-term gains u/s 112A (listed equity)', cg.ltcg112A],
      ['  of which exempt up to ₹1.25 lakh', Math.min(125000, cg.ltcg112A)],
      ['Other long-term gains u/s 112 (12.5%)', cg.ltcg112],
      ['Total capital gains', cg.total],
    ]);
  }

  sec('Part B-TI: Total income', [
    ['Gross total income', res.gti],
    ...Object.entries(res.deductions).filter(([, v]) => v).map(([k, v]) => [`Deduction u/s ${k}`, v]),
    ['Total deductions under Chapter VI-A', res.chapterVIA],
    ['Total income (rounded off u/s 288A)', res.totalIncome],
    res.specialIncome ? ['  of which income at special rates', res.specialIncome] : null,
  ]);

  const t = res.tax;
  sec('Part B-TTI: Tax computation', [
    ['Tax on income at slab rates', t.taxNormal],
    t.tax111A ? ['Tax on STCG u/s 111A @20%', t.tax111A] : null,
    t.tax112A ? ['Tax on LTCG u/s 112A @12.5%', t.tax112A] : null,
    t.tax112 ? ['Tax on LTCG u/s 112 @12.5%', t.tax112] : null,
    ['Rebate u/s 87A', t.rebate + t.marginalRelief87A],
    ['Tax after rebate', t.taxAfterRebate],
    ['Surcharge', t.surcharge],
    ['Health and education cess @4%', t.cess],
    ['Total tax and cess', t.grossTax],
    ['Relief u/s 89', t.relief89],
    ['Net tax liability', t.netTax],
    ['Interest u/s 234A (late filing)', res.interest.int234A],
    ['Interest u/s 234B (advance tax shortfall)', res.interest.int234B],
    ['Interest u/s 234C (deferment)', 0],
    ['Fee u/s 234F (late filing)', res.interest.fee234F],
    ['Total tax, interest and fee', res.totalLiability],
  ], 'Interest u/s 234C is not computed here; the portal computes it when you file.');

  sec('Taxes paid', [
    ...(input.form16s || []).map((x) => [`TDS on salary: ${x.employer || 'Employer'} (${x.tan || '-'})`, +x.tds || 0]),
    ['Total TDS on salary', res.paid.tdsSalary],
    ['TDS on other income (Form 16A / 26AS)', res.paid.tdsOther],
    ['TCS', res.paid.tcs],
    ['Advance tax', res.paid.advanceTax],
    ['Self-assessment tax', res.paid.selfAssessment],
    ['Total taxes paid', res.paid.total],
  ]);

  sec('Result', [
    res.payable ? ['Amount payable (pay via e-Pay Tax, challan 280, minor head 300)', res.payable] : null,
    res.refund ? ['Refund due', res.refund] : null,
    !res.payable && !res.refund ? ['Nothing payable, no refund', 0] : null,
    ...(input.banks || []).map((b, i) => [`Bank ${i + 1}: ${b.bank || ''} ${b.ifsc || ''} A/c ${b.account || ''}${b.refund ? ' (refund)' : ''}`, '']),
  ]);
  return S;
}
