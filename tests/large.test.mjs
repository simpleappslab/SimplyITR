/* Enhancements 9 to 11: share-by-share capital gains, Schedules AL, FA and
   CFL in the export, crypto exchange import, and Hindi. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const T = require('../public/tax.js');
const G = require('../public/gains.js');
const X = require('../public/export.js');
const VDA = require('../public/vda.js');
const I = require('../public/i18n.js');

const base = (o) => Object.assign({ assessmentYear:'2026-27', age:35, residentialStatus:'RES',
  personal:{ name:'Asha Rao', pan:'ABCDE1234F' }, answers:{} }, o);

/* ---------- 9. Schedule 112A row by row ---------- */
test('Schedule 112A has one row per lot, with grandfathering for shares bought before 1 Feb 2018', () => {
  const d = Date.UTC;
  const trades = [
    { symbol:'INFY', isin:'INE009A01021', date:d(2017,5,1), side:'BUY', qty:10, price:1000 },
    { symbol:'INFY', isin:'INE009A01021', date:d(2020,5,1), side:'BUY', qty:10, price:800 },
    { symbol:'INFY', isin:'INE009A01021', date:d(2025,8,1), side:'SELL', qty:20, price:1500 }
  ].map((t) => ({ ...t, assetClass:'EQUITY_LISTED' }));
  const sm = G.summarise(G.matchFIFO(trades, { fmv31Jan2018:{ INE009A01021:1150 } }), 2025);
  const s = X.schedule112A(sm.disposals);
  assert.equal(s.Schedule112ADtls.length, 2);
  const [before, after] = s.Schedule112ADtls;
  assert.equal(before.ShareOnOrBefore, 'BE');
  assert.equal(before.ISINCode, 'INE009A01021');
  assert.equal(before.AcquisitionCost, 10000);
  assert.equal(before.TotFairMktValueCapAst, 11500);
  assert.equal(before.CostAcqWithoutIndx, 11500);        // higher of cost and lower(FMV, sale)
  assert.equal(after.ShareOnOrBefore, 'AE');
  assert.equal(after.CostAcqWithoutIndx, 8000);
  assert.equal(s.SaleValue112A, 30000);
  assert.equal(s.Balance112A, 30000 - 11500 - 8000);
  assert.equal(X.schedule112A([]), undefined);
});

/* ---------- 10. AL, FA, CFL in the export ---------- */
test('ITR-2 export carries Schedules AL, FA and CFL when they apply', () => {
  const input = base({ assessmentYear:'2026-27', answers:{ totalIncomeOver50L:true, hasForeignAssets:true },
    salary:{ gross:6000000 }, capitalGains:{ ltcg112A_post23Jul2024:300000 },
    broughtForwardLosses:[{ ay:'2023-24', longTermCapital:500000 }],
    al:{ immovable:[{ description:'Flat', address:'12 MG Road', city:'Bengaluru', amount:9000000 }],
         movable:{ deposits:1200000, shares:3000000 }, liabilities:4000000 },
    fa:{ accounts:[{ country:'United States', bank:'Chase', accountNo:'123', peak:500000, closing:200000, interest:3000 }],
         holdings:[{ country:'United States', entity:'Acme Inc', initial:800000, peak:1500000, closing:1400000, income:9000 }] } });
  const r = T.computeRegime(input, 'new');
  const j = X.clean(X.build('ITR-2', input, r)).ITR.ITR2;
  assert.equal(j.ScheduleAL.ImmovableDetails[0].Amount, 9000000);
  assert.equal(j.ScheduleAL.MovableAsset.SharesAndSecurities, 3000000);
  assert.equal(j.ScheduleAL.LiabilityInRelatAssets, 4000000);
  assert.equal(j.ScheduleFA.DetailsForiegnBank[0].PeakBalanceDuringPeriod, 500000);
  assert.equal(j.ScheduleFA.DtlsForeignEquityDebtInterest[0].NameOfEntity, 'Acme Inc');
  // 3L of LTCG absorbs 3L of the 5L brought forward; 2L is carried on
  assert.equal(j.ScheduleCFL.CarryFwdLossDetail[0].AssessmentYear, '2023-24');
  assert.equal(j.ScheduleCFL.CarryFwdLossDetail[0].LTCGLossCF, 200000);
  assert.equal(j.ScheduleCFL.AdjTotBFLossInBFLA, 300000);
});

test('schedules that do not apply are left out of the export', () => {
  const input = base({ salary:{ gross:1200000 } });
  const j = X.clean(X.build('ITR-2', input, T.computeRegime(input, 'new'))).ITR.ITR2;
  assert.equal(j.ScheduleAL, undefined);
  assert.equal(j.ScheduleFA, undefined);
  assert.equal(j.ScheduleCFL, undefined);
  assert.equal(j.Schedule112A, undefined);
});

/* ---------- 11a. crypto exchange import ---------- */
const csv = [
  'Exported from CoinDCX',
  'Date,Market,Side,Quantity,Price,Total,Fee,TDS',
  '05-04-2024,BTCINR,buy,0.1,4000000,400000,800,0',
  '10-05-2025,ETH/INR,buy,2,200000,400000,800,0',
  '15-06-2025,BTCINR,sell,0.05,6000000,300000,600,3000',
  '20-07-2025,ETH/INR,sell,1,150000,150000,300,1500',
  '21-07-2025,ETHBTC,sell,0.5,0.05,0.025,0,0'
].join('\n');

test('crypto CSV: columns found by name, coin-to-coin trades left out with a warning', () => {
  const r = VDA.parseExchangeCSV(csv, 'trades.csv');
  assert.equal(r.exchange, 'CoinDCX');
  assert.equal(r.trades.length, 4);
  assert.deepEqual(VDA.splitPair('BTCINR'), { coin:'BTC', quote:'INR' });
  assert.match(r.warnings.join(' '), /coin-to-coin/);
});

test('crypto gains: FIFO cost, fees not deducted, losses ignored, TDS read', () => {
  const c = VDA.computeVDA(VDA.parseExchangeCSV(csv).trades, 2025);
  assert.equal(c.rows.length, 2);
  const btc = c.rows.find((x) => x.coin === 'BTC'), eth = c.rows.find((x) => x.coin === 'ETH');
  assert.equal(btc.cost, 200000);          // half of 0.1 BTC bought at 40 lakh
  assert.equal(btc.gain, 100000);
  assert.equal(eth.gain, -50000);
  assert.equal(c.income, 100000);          // the ETH loss is not set off
  assert.equal(c.lossIgnored, 50000);
  assert.equal(c.tds, 4500);
  const r = T.computeRegime(base({ vda:{ netIncome:c.income } }), 'new');
  assert.equal(r.vdaIncome, 100000);
});

test('an unrecognised crypto file asks for its columns', () => {
  assert.throws(() => VDA.parseExchangeCSV('a,b,c\n1,2,3'), (e) => e.code === 'NEEDS_MAPPING');
});

/* ---------- 11b. Hindi ---------- */
test('Hindi: questions, stages and patterns with figures', () => {
  I.setLang('hi');
  assert.equal(I.tr('Did you have salary or pension income?'), 'क्या आपको वेतन या पेंशन की आय थी?');
  assert.equal(I.tr('Continue with Income \u2192'), 'आय के साथ आगे बढ़ें \u2192');
  assert.equal(I.tr('3 of 7 areas done \u00b7 work on them in any order'), '7 में से 3 हिस्से पूरे \u00b7 किसी भी क्रम में भरें');
  assert.equal(I.tr('an untranslated help sentence'), null);
  I.setLang('en');
  assert.equal(I.tr('Income'), 'Income');
});

test('every question in the questionnaire has a Hindi translation', () => {
  const Q = require('../public/itr.js').QUESTIONS;
  const missing = Q.filter((q) => !I.HI[q.text]).map((q) => q.id);
  assert.deepEqual(missing, []);
});
