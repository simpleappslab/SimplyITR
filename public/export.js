/* ============================================================
   export.js — build an ITD-utility-shaped ITR JSON.
   ITR-1 and ITR-4 follow the published schema closely.
   ITR-2 and ITR-3 are emitted with their core schedules and are
   explicitly marked partial: the utility will ask for more.
   ============================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ITRExport = factory();
})(typeof self !== 'undefined' ? self : this, function () {
'use strict';

function n(v){ v=parseFloat(v); return (isNaN(v)||!isFinite(v))?0:Math.round(v); }
function today(){ var d=new Date(); return d.getFullYear()+'-'+p2(d.getMonth()+1)+'-'+p2(d.getDate()); }
function p2(x){ return (x<10?'0':'')+x; }

var RETURN_SEC = { ORIGINAL:11, BELATED:12, REVISED:13, UPDATED:14, DEFECTIVE:17 };

function creationInfo(){
  return { SWVersionNo:'1.0', SWCreatedBy:'SW00000000', JSONCreatedBy:'SW00000000',
           JSONCreationDate: today(), IntermediaryCity:'NA', Digest:'-' };
}

function formHeader(name, ay){
  var descr = {
    'ITR-1':'For individuals being a resident (other than not ordinarily resident) having total income upto Rs.50 lakh',
    'ITR-2':'For Individuals and HUFs not having income from profits and gains of business or profession',
    'ITR-3':'For individuals and HUFs having income from profits and gains of business or profession',
    'ITR-4':'For Individuals, HUFs and Firms (other than LLP) being a resident having total income upto Rs.50 lakh'
  }[name];
  return { FormName: name.replace('-',''), Description: descr,
           AssessmentYear: String(ay).split('-')[0], SchemaVer:'Ver1.0', FormVer:'Ver1.0' };
}

function personalInfo(p, formName){
  var nameParts = String(p.name||'').trim().split(/\s+/);
  var pi = {
    AssesseeName: {
      FirstName: nameParts.length>1 ? nameParts[0] : '',
      MiddleName: nameParts.length>2 ? nameParts.slice(1,-1).join(' ') : '',
      SurNameOrOrgName: nameParts.length>1 ? nameParts[nameParts.length-1] : (nameParts[0]||'')
    },
    PAN: String(p.pan||'').toUpperCase(),
    Address: {
      ResidenceNo: p.addressLine1 || '', ResidenceName: p.addressLine2 || '',
      LocalityOrArea: p.locality || '', CityOrTownOrDistrict: p.city || '',
      StateCode: p.stateCode || '', CountryCode: '91',
      PinCode: n(p.pincode) || undefined,
      CountryCodeMobile: 91, MobileNo: n(p.mobile) || undefined,
      EmailAddress: p.email || ''
    },
    DOB: p.dob || '',
    EmployerCategory: p.employerCategory || 'OTH',
    AadhaarCardNo: String(p.aadhaar||'').replace(/\s/g,'') || undefined
  };
  if (formName === 'ITR-2' || formName === 'ITR-3'){
    pi.Status = p.status || 'I';
    pi.ResidentialStatus = p.residentialStatus === 'NR' ? 'NRI'
                         : p.residentialStatus === 'RNOR' ? 'NOR' : 'RES';
  }
  return pi;
}

function filingStatus(input, result){
  return {
    ReturnFileSec: RETURN_SEC[input.filingType || 'ORIGINAL'] || 11,
    SeventhProvisio139: 'N',
    NewTaxRegime: result.regime === 'new' ? 'Y' : 'N',
    OptOutNewTaxRegime: result.regime === 'old' ? 'Y' : 'N',
    ItrFilingDueDate: (input.dueDate || ''),
    ReturnFileDate: today()
  };
}

function chapterVIABlock(result){
  var it = result.deductions.items || {};
  var out = {};
  var map = { s80C_group:'Section80C', s80CCC:'Section80CCC', s80CCD1B:'Section80CCDEmployeeOrSE',
              s80CCD2:'Section80CCDEmployer', s80D:'Section80D', s80DD:'Section80DD',
              s80DDB:'Section80DDB', s80E:'Section80E', s80EE:'Section80EE', s80EEA:'Section80EEA',
              s80EEB:'Section80EEB', s80G:'Section80G', s80GG:'Section80GG', s80GGA:'Section80GGA',
              s80GGC:'Section80GGC', s80TTA:'Section80TTA', s80TTB:'Section80TTB', s80U:'Section80U' };
  Object.keys(map).forEach(function(k){ if (it[k]) out[map[k]] = n(it[k]); });
  out.TotalChapVIADeductions = n(result.deductions.total);
  return out;
}

function taxComputationBlock(result){
  return {
    TotalTaxPayable: n(result.taxBeforeRebate),
    Rebate87A: n(result.rebate87A),
    TaxPayableOnRebate: n(result.taxAfterRebate),
    Surcharge: n(result.surcharge),
    EducationCess: n(result.cess),
    GrossTaxLiability: n(result.grossTaxLiability),
    Section89: n(result.relief),
    NetTaxLiability: n(result.netTaxLiability),
    TotalIntrstPay: n(result.interest.s234A + result.interest.s234B + result.interest.s234C),
    IntrstPay: {
      IntrstPayUs234A: n(result.interest.s234A),
      IntrstPayUs234B: n(result.interest.s234B),
      IntrstPayUs234C: n(result.interest.s234C),
      LateFilingFee234F: n(result.lateFee234F)
    },
    TotTaxPlusIntrstPay: n(result.netTaxLiability + result.interest.s234A +
                           result.interest.s234B + result.interest.s234C + result.lateFee234F)
  };
}

function taxPaidBlock(result){
  var tp = result.taxesPaid;
  return {
    TaxesPaid: {
      TDS: n(tp.tdsSalary + tp.tdsOther), TCS: n(tp.tcs),
      AdvanceTax: n(tp.advanceTax), SelfAssessmentTax: n(tp.selfAssessmentTax),
      TotalTaxesPaid: n(tp.total)
    },
    BalTaxPayable: n(result.amountPayable)
  };
}

function refundBlock(input, result){
  var b = input.bank || {};
  return {
    RefundDue: n(result.refundDue),
    BankAccountDtls: {
      AddtnlBankDetails: [{
        IFSCCode: String(b.ifsc||'').toUpperCase(),
        BankName: b.bankName || '',
        BankAccountNo: String(b.accountNo||''),
        AccountType: b.accountType || 'SB',
        UseForRefund: 'true'
      }]
    }
  };
}

function verificationBlock(input){
  var p = input.personal || {};
  return {
    Declaration: {
      AssesseeVerName: p.name || '',
      FatherName: p.fatherName || '',
      AssesseeVerPAN: String(p.pan||'').toUpperCase()
    },
    Capacity: 'S', Place: p.city || '', Date: today()
  };
}

function hpBlock(result){
  var hp = result.houseProperty;
  var first = hp.rows[0];
  if (!first) return { TypeOfHP: undefined, TotalIncomeOfHP: 0 };
  return {
    TypeOfHP: first.type === 'SOP' ? 'S' : (first.type === 'LOP' ? 'L' : 'D'),
    GrossRentReceived: n(first.gav),
    TaxPaidlocalAuth: n(first.municipalTax),
    AnnualValue: n(first.netAnnualValue),
    StandardDeduction: n(first.standardDeduction30),
    ArrearsUnrealizedRentRcvd: n(first.arrears),
    InterestPayable: n(first.interest),
    TotalIncomeOfHP: n(hp.net)
  };
}

/* ---------------- ITR-1 ---------------- */
function buildITR1(input, result){
  var sal = result.salary, os = result.otherSources;
  var body = {
    CreationInfo: creationInfo(),
    Form_ITR1: formHeader('ITR-1', input.assessmentYear),
    PersonalInfo: personalInfo(input.personal||{}, 'ITR-1'),
    FilingStatus: filingStatus(input, result),
    ITR1_IncomeDeductions: Object.assign({
      GrossSalary: n(sal.gross),
      Salary: n(sal.gross - sal.exemptAllowances),
      AllwncExemptUs10: n(sal.exemptAllowances),
      NetSalary: n(sal.gross - sal.exemptAllowances),
      DeductionUs16: n(sal.standardDeduction + sal.professionalTax + sal.entertainmentAllowance),
      DeductionUs16ia: n(sal.standardDeduction),
      DeductionUs16ii: n(sal.entertainmentAllowance),
      DeductionUs16iii: n(sal.professionalTax),
      IncomeFromSal: n(sal.net)
    }, hpBlock(result), {
      IncomeOthSrc: n(os.normalTotal - result.familyPensionDeduction),
      GrossTotIncome: n(result.grossTotalIncome),
      UsrDeductUndChapVIA: chapterVIABlock(result),
      DeductUndChapVIA: chapterVIABlock(result),
      TotalIncome: n(result.totalIncome)
    }),
    ITR1_TaxComputation: taxComputationBlock(result),
    TaxPaid: taxPaidBlock(result),
    Refund: refundBlock(input, result),
    Verification: verificationBlock(input)
  };
  return { ITR: { ITR1: body } };
}

/* ---------------- ITR-4 ---------------- */
function buildITR4(input, result){
  var sal = result.salary, os = result.otherSources, b = input.business || {};
  var body = {
    CreationInfo: creationInfo(),
    Form_ITR4: formHeader('ITR-4', input.assessmentYear),
    PersonalInfo: personalInfo(input.personal||{}, 'ITR-4'),
    FilingStatus: filingStatus(input, result),
    IncomeDeductions: Object.assign({
      GrossSalary: n(sal.gross),
      AllwncExemptUs10: n(sal.exemptAllowances),
      NetSalary: n(sal.gross - sal.exemptAllowances),
      DeductionUs16: n(sal.standardDeduction + sal.professionalTax),
      DeductionUs16ia: n(sal.standardDeduction),
      IncomeFromSal: n(sal.net)
    }, hpBlock(result), {
      IncomeOthSrc: n(os.normalTotal - result.familyPensionDeduction),
      IncomeFromBusinessProf: n(result.businessIncome),
      GrossTotIncome: n(result.grossTotalIncome),
      DeductUndChapVIA: chapterVIABlock(result),
      TotalIncome: n(result.totalIncome)
    }),
    IncomeFromBP: {
      BusinessIncOthThanSpec: {
        NatureOfBusiness: b.natureCode || '',
        TradeName: b.tradeName || '',
        GrossTurnoverBank: n(b.turnoverBanking),
        GrossTurnoverCash: n(b.turnoverCash),
        PresumptiveIncBank: n(b.turnoverBanking) * 0.06,
        PresumptiveIncCash: n(b.turnoverCash) * 0.08,
        TotPresumptiveInc44AD: n(result.businessIncome)
      },
      ProfessionalInc44ADA: b.section === '44ADA' ? {
        GrossReceipts: n(b.grossReceipts),
        PresumptiveInc: n(result.businessIncome)
      } : undefined
    },
    TaxComputation: taxComputationBlock(result),
    TaxPaid: taxPaidBlock(result),
    Refund: refundBlock(input, result),
    Verification: verificationBlock(input)
  };
  return { ITR: { ITR4: body } };
}

/* ---------------- ITR-2 / ITR-3 (core schedules) ---------------- */
function scheduleCG(input, result){
  var cg = result.capitalGains, src = input.capitalGains || {};
  return {
    ShortTermCapGainFor23: {
      EquityMFonSTT: [
        { MFSectionCode:'5A1a', FullConsideration: n(src.sale111A_pre) || undefined,
          CapgainonAssets: n(src.stcg111A_pre23Jul2024) },
        { MFSectionCode:'5A1e', FullConsideration: n(src.sale111A_post) || undefined,
          CapgainonAssets: n(src.stcg111A_post23Jul2024) }
      ],
      TotalSTCG: n(src.stcg111A_pre23Jul2024) + n(src.stcg111A_post23Jul2024) + n(src.stcgOtherSlabRate),
      STCGatAppRate: { TotalAmtAppRate: n(src.stcgOtherSlabRate) }
    },
    LongTermCapGain23: {
      SaleOfEquityShareUs112A: {
        LTCGBeforeExemp: n(src.ltcg112A_pre23Jul2024) + n(src.ltcg112A_post23Jul2024),
        DeductionUs54F: 0,
        BalanceCG: Math.max(0, n(src.ltcg112A_pre23Jul2024) + n(src.ltcg112A_post23Jul2024) - n(cg.exempt112A))
      },
      TotalLTCG: n(src.ltcg112A_pre23Jul2024) + n(src.ltcg112A_post23Jul2024) +
                 n(src.ltcg112_at125) + n(src.ltcg112_at20Indexed)
    },
    CurrYrLosses: { InStcg15Per:{}, InStcg30Per:{}, InLtcg125Per:{} },
    IncmFromVDATrnsf: n((input.vda||{}).netIncome),
    TotalCapGains: n(cg.total),
    __note: 'Schedule CG needs scrip-wise detail in the utility (ISIN, sale and purchase dates, FMV as on 31-Jan-2018 for grandfathering). The totals here are a starting point, not a complete schedule.'
  };
}

/* ---------------- scrip-wise and disclosure schedules ----------------
   Element names follow the ITR-2/3 schema as far as it could be checked:
   the Schedule 112A row names come from the department's published schema
   change log. AL, FA, CFL and VDA names could not be checked against the
   current release from where this was built, so each block carries a note.
   The utility validates on import and names anything it does not accept. */
var GF_ACQ = Date.UTC(2018, 1, 1);
function isoDay(t){ return t == null ? undefined : new Date(t).toISOString().slice(0, 10); }

/* rows: lot-level disposals from gains.js (bucket ltcg112A_*) */
function schedule112A(rows){
  rows = (rows || []).filter(function(d){ return /^ltcg112A/.test(d.bucket || ''); });
  if (!rows.length) return undefined;
  var tot = { sale:0, cost:0, acq:0, lower:0, fmv:0, exp:0, ded:0, bal:0 };
  var dtls = rows.map(function(d){
    var before = d.buyDate != null && d.buyDate < GF_ACQ;
    var fmvTotal = before && d.fmv31Jan2018 != null ? d.fmv31Jan2018 * d.qty : 0;
    var lower = before ? Math.min(d.proceeds, fmvTotal) : 0;
    var ded = d.cost + d.charges;
    var row = {
      ShareOnOrBefore: before ? 'BE' : 'AE',
      ISINCode: d.isin || undefined,
      ShareUnitName: d.symbol || undefined,
      NumSharesUnits: d.qty,
      SalePricePerShareUnit: d.sellPrice,
      TotSaleValue: n(d.proceeds),
      CostAcqWithoutIndx: n(d.cost),
      AcquisitionCost: n(d.actualCost),
      LTCGBeforelowerB1B2: n(lower),
      FairMktValuePerShareunit: before && d.fmv31Jan2018 != null ? d.fmv31Jan2018 : 0,
      TotFairMktValueCapAst: n(fmvTotal),
      ExpExclCnctTransfer: n(d.charges),
      TotalDeductions: n(ded),
      Balance: n(d.proceeds - ded),
      __saleDate: isoDay(d.sellDate), __purchaseDate: isoDay(d.buyDate)
    };
    tot.sale += row.TotSaleValue; tot.cost += row.CostAcqWithoutIndx; tot.acq += row.AcquisitionCost;
    tot.lower += row.LTCGBeforelowerB1B2; tot.fmv += row.TotFairMktValueCapAst; tot.exp += row.ExpExclCnctTransfer;
    tot.ded += row.TotalDeductions; tot.bal += row.Balance;
    return row;
  });
  return { Schedule112ADtls: dtls, SaleValue112A: tot.sale, CostAcqWithoutIndx112A: tot.cost, AcquisitionCost112A: tot.acq,
           LTCGBeforelowerB1B2112A: tot.lower, FairMktValueCapAst112A: tot.fmv, ExpExclCnctTransfer112A: tot.exp,
           Deductions112A: tot.ded, Balance112A: tot.bal,
           __note: 'One row per lot sold. __saleDate and __purchaseDate are for your checking and are dropped by the utility; the utility may also ask whether each sale was before or after 23-Jul-2024.' };
}

function scheduleAL(al){
  al = al || {};
  var m = al.movable || {};
  var imm = (al.immovable || []).filter(function(x){ return n(x.amount) > 0; }).map(function(x){
    return { Description: x.description || '', AddressAL: { ResidenceNo: x.address || '', CityOrTownOrDistrict: x.city || '',
             StateCode: x.stateCode || undefined, CountryCode: '91', PinCode: n(x.pincode) || undefined }, Amount: n(x.amount) }; });
  var mv = { DepositsInBank: n(m.deposits), SharesAndSecurities: n(m.shares), InsurancePolicies: n(m.insurance),
             LoansAndAdvancesGiven: n(m.loansGiven), CashInHand: n(m.cash), JewelleryBullionEtc: n(m.jewellery),
             ArchCollDrawPaintSulpArt: n(m.art), VehiclYachtsBoatsAircrafts: n(m.vehicles) };
  var any = imm.length || Object.keys(mv).some(function(k){ return mv[k]; }) || n(al.liabilities);
  if (!any) return undefined;
  return { ImmovableDetails: imm.length ? imm : undefined, MovableAsset: mv, LiabilityInRelatAssets: n(al.liabilities),
           __note: 'Assets at cost, as on 31 March. Element names not checked against the current schema.' };
}

function scheduleFA(fa){
  fa = fa || {};
  var bank = (fa.accounts || []).map(function(a){ return {
    CountryName: a.country || '', CountryCodeExcludingIndia: a.countryCode || undefined,
    NameOfBankInstitution: a.bank || '', AddressOfBankInstitution: a.address || '', ZipCode: a.zip || undefined,
    ForeignAccountNumber: a.accountNo || '', OwnerStatus: a.status || 'Owner', AccOpenDate: a.opened || undefined,
    PeakBalanceDuringPeriod: n(a.peak), ClosingBalance: n(a.closing), InterestAccrued: n(a.interest) }; });
  var eq = (fa.holdings || []).map(function(h){ return {
    CountryName: h.country || '', CountryCodeExcludingIndia: h.countryCode || undefined,
    NameOfEntity: h.entity || '', AddressOfEntity: h.address || '', ZipCode: h.zip || undefined,
    NatureOfEntity: h.nature || 'Company', DateOfAcquiringInterest: h.acquired || undefined,
    InitialValueOfInvestment: n(h.initial), PeakBalanceDuringPeriod: n(h.peak), ClosingBalance: n(h.closing),
    TotGrossAmtPaidCredited: n(h.income), TotGrossProceeds: n(h.proceeds) }; });
  if (!bank.length && !eq.length) return undefined;
  return { DetailsForiegnBank: bank.length ? bank : undefined, DtlsForeignEquityDebtInterest: eq.length ? eq : undefined,
           __note: 'Schedule FA runs on the calendar year ending in the financial year (January to December). Tables A1 and A3 only; custodial accounts, insurance, property and other assets are added in the utility. Element names not checked against the current schema.' };
}

/* rows: result.broughtForward.rows; thisYear: result.lossesOfThisYear */
function scheduleCFL(bf, thisYear, ay){
  var byYear = {};
  ((bf || {}).rows || []).forEach(function(r){
    var y = byYear[r.ay] = byYear[r.ay] || { AssessmentYear: r.ay, HPLossCF:0, BusLossOthThanSpecLossCF:0, LossFrmSpecBusCF:0, STCGLossCF:0, LTCGLossCF:0 };
    var k = { houseProperty:'HPLossCF', business:'BusLossOthThanSpecLossCF', speculative:'LossFrmSpecBusCF',
              shortTermCapital:'STCGLossCF', longTermCapital:'LTCGLossCF' }[r.type];
    y[k] += n(r.left);
  });
  var cur = thisYear || {};
  var current = { AssessmentYear: ay, HPLossCF: n(cur.houseProperty), BusLossOthThanSpecLossCF: n(cur.business),
                  LossFrmSpecBusCF: n(cur.speculative), STCGLossCF: n(cur.shortTermCapital), LTCGLossCF: n(cur.longTermCapital) };
  var rows = Object.keys(byYear).sort().map(function(k){ return byYear[k]; });
  var anyCur = Object.keys(current).some(function(k){ return k !== 'AssessmentYear' && current[k]; });
  if (!rows.length && !anyCur) return undefined;
  var total = { HPLossCF:0, BusLossOthThanSpecLossCF:0, LossFrmSpecBusCF:0, STCGLossCF:0, LTCGLossCF:0 };
  rows.concat(anyCur ? [current] : []).forEach(function(r){ Object.keys(total).forEach(function(k){ total[k] += r[k]; }); });
  return { CarryFwdLossDetail: rows.length ? rows : undefined, CurrentAYloss: anyCur ? current : undefined, TotalLossCFSummary: total,
           AdjTotBFLossInBFLA: n((bf || {}).setOff),
           __note: 'Year by year: what is left of each earlier loss after this year\u2019s set-off, then this year\u2019s own loss. Element names not checked against the current schema.' };
}

function scheduleVDA(rows){
  if (!rows || !rows.length) return undefined;
  var dtls = rows.map(function(r){ return { DateofAcquisition: r.buyDate || undefined, DateofTransfer: r.sellDate,
    HeadUnderIncTaxed: 'CG', AcquisitionCost: n(r.cost), ConsidReceived: n(r.proceeds), IncomeFromVDA: n(Math.max(0, r.gain)) }; });
  return { ScheduleVDADtls: dtls, TotIncCapGain: dtls.reduce(function(a, d){ return a + d.IncomeFromVDA; }, 0),
           __note: 'One row per sale. A loss shows as nil: s.115BBH ignores it. Element names not checked against the current schema.' };
}

function buildITR2or3(input, result, which){
  var sal = result.salary, os = result.otherSources;
  var key = which === 'ITR-3' ? 'ITR3' : 'ITR2';
  var body = {
    CreationInfo: creationInfo(),
    ['Form_' + key]: formHeader(which, input.assessmentYear),
    PartA_GEN1: { PersonalInfo: personalInfo(input.personal||{}, which), FilingStatus: filingStatus(input, result) },
    ScheduleS: {
      TotalGrossSalary: n(sal.gross),
      AllwncExemptUs10: n(sal.exemptAllowances),
      NetSalary: n(sal.gross - sal.exemptAllowances),
      DeductionUnderSection16: n(sal.standardDeduction + sal.professionalTax + sal.entertainmentAllowance),
      DeductionUs16ia: n(sal.standardDeduction),
      TotIncUnderHeadSalaries: n(sal.net)
    },
    ScheduleHP: {
      PropertyDetails: result.houseProperty.rows.map(function(r, i){
        return {
          AddressDetailWithZipCode: ((input.houseProperties||[])[i]||{}).address || '',
          PropertyOwnerAs: 'SE',
          ifLetOut: r.type === 'SOP' ? 'S' : 'L',
          Rentdetails: { AnnualLetableValue: n(r.gav), LocalTaxes: n(r.municipalTax),
                         AnnualValue: n(r.netAnnualValue), ThirtyPercentOfAnnualValue: n(r.standardDeduction30),
                         InterestPayable: n(r.interest), IncomeOfHP: n(r.income) }
        };
      }),
      TotalIncomeChargeableUnHP: n(result.houseProperty.net)
    },
    ScheduleCGFor23: scheduleCG(input, result),
    Schedule112A: schedule112A(input.cgDisposals),
    ScheduleVDA: scheduleVDA((input.vda || {}).rows),
    ScheduleCFL: scheduleCFL(result.broughtForward, result.lossesOfThisYear, input.assessmentYear),
    ScheduleAL: result.totalIncome > 5000000 || (input.answers || {}).totalIncomeOver50L ? scheduleAL(input.al) : undefined,
    ScheduleFA: (input.answers || {}).hasForeignAssets ? scheduleFA(input.fa) : undefined,
    ScheduleOS: {
      IncOthThanOwnRaceHorse: {
        InterestGross: n(os.savingsInterest + os.depositInterest),
        DividendGross: n(os.dividend),
        FamilyPension: n(os.familyPension),
        AnyOtherIncome: n(os.other),
        GrossIncChrgblTaxAtAppRate: n(os.normalTotal),
        DeductionUs57iia: n(result.familyPensionDeduction),
        BalanceNoDednAllowed: n(os.normalTotal - result.familyPensionDeduction)
      },
      IncChargeableSpecialRates: n(os.specialTotal),
      TotIncChargeableUnOS: n(os.normalTotal - result.familyPensionDeduction + os.specialTotal)
    },
    ScheduleVIA: chapterVIABlock(result),
    PartB_TI: {
      Salaries: n(sal.net),
      IncomeFromHP: n(result.houseProperty.net),
      CapGain: { TotalCapGains: n(result.capitalGains.total) },
      IncFromOS: { TotIncFromOS: n(os.normalTotal - result.familyPensionDeduction + os.specialTotal) },
      GrossTotalIncome: n(result.grossTotalIncome),
      DeductionsUnderScheduleVIA: n(result.deductions.total),
      TotalIncome: n(result.totalIncome)
    },
    PartB_TTI: Object.assign(taxComputationBlock(result), {
      TaxPaid: taxPaidBlock(result).TaxesPaid,
      Refund: refundBlock(input, result)
    }),
    Verification: verificationBlock(input)
  };
  if (which === 'ITR-3'){
    var b = input.business || {};
    body.ScheduleBP = {
      BusinessIncOthThanSpec: { ProfBeforeTax: n(b.netProfit) },
      TotBusinessIncome: n(result.businessIncome),
      __note: 'Schedule BP, P&L and Balance Sheet must be completed in the utility. F&O turnover and profit are separately reportable for AY 2026-27.'
    };
  }
  return { ITR: { [key]: body }, __partial: true };
}

function build(formName, input, result){
  switch (formName){
    case 'ITR-1': return buildITR1(input, result);
    case 'ITR-4': return buildITR4(input, result);
    case 'ITR-2': return buildITR2or3(input, result, 'ITR-2');
    case 'ITR-3': return buildITR2or3(input, result, 'ITR-3');
    default:      return buildITR1(input, result);
  }
}

/* strip undefined so the JSON stays clean for the utility */
function clean(o){
  if (Array.isArray(o)) return o.map(clean).filter(function(x){return x!==undefined;});
  if (o && typeof o === 'object'){
    var out = {};
    Object.keys(o).forEach(function(k){
      var v = clean(o[k]);
      if (v !== undefined && v !== null && !(typeof v==='object' && !Array.isArray(v) && Object.keys(v).length===0)) out[k]=v;
    });
    return out;
  }
  return o;
}

return { build: build, clean: clean, RETURN_SEC: RETURN_SEC,
         schedule112A: schedule112A, scheduleAL: scheduleAL, scheduleFA: scheduleFA, scheduleCFL: scheduleCFL, scheduleVDA: scheduleVDA };
});
