const G = require('../public/gains.js');
let pass=0, fail=0;
function eq(name, got, want, tol){ tol=tol==null?1:tol;
  const ok = (typeof want==='string') ? got===want : Math.abs(got-want)<=tol;
  if(ok){pass++; console.log('  PASS', name, '=', got);} else {fail++; console.log('  FAIL', name, 'got', got, 'want', want);} }

function run(trades, opts){ return G.matchFIFO(trades, opts||{}); }

console.log('\n1. FIFO across two lots, one long one short');
let r = run([
  {symbol:'INFY', isin:'INE009A01021', side:'BUY',  date:'2020-05-10', qty:100, price:100},
  {symbol:'INFY', isin:'INE009A01021', side:'BUY',  date:'2025-03-01', qty:100, price:150},
  {symbol:'INFY', isin:'INE009A01021', side:'SELL', date:'2025-10-15', qty:150, price:200}
]);
eq('two disposals', r.disposals.length, 2);
eq('first is LTCG', r.disposals[0].term, 'LTCG');
eq('first gain 100x(200-100)', r.disposals[0].gain, 10000);
eq('second is STCG (7 months)', r.disposals[1].term, 'STCG');
eq('second gain 50x(200-150)', r.disposals[1].gain, 2500);
eq('second bucket', r.disposals[1].bucket, 'stcg111A_post23Jul2024');
eq('first bucket', r.disposals[0].bucket, 'ltcg112A_post23Jul2024');

console.log('\n2. Grandfathering: FMV between cost and sale price');
r = run([
  {symbol:'RELIANCE', isin:'INE002A01018', side:'BUY',  date:'2015-06-01', qty:100, price:50},
  {symbol:'RELIANCE', isin:'INE002A01018', side:'SELL', date:'2025-08-01', qty:100, price:200}
], {fmv31Jan2018:{'INE002A01018':120}});
eq('grandfathered', r.disposals[0].grandfathered, true);
eq('cost stepped up to FMV', r.disposals[0].cost, 12000);
eq('gain', r.disposals[0].gain, 8000);

console.log('\n3. Grandfathering: FMV above sale price — cost capped at sale value, gain nil');
r = run([
  {symbol:'X', isin:'INE111A01011', side:'BUY',  date:'2015-06-01', qty:100, price:50},
  {symbol:'X', isin:'INE111A01011', side:'SELL', date:'2025-08-01', qty:100, price:200}
], {fmv31Jan2018:{'INE111A01011':250}});
eq('cost = sale value', r.disposals[0].cost, 20000);
eq('gain nil', r.disposals[0].gain, 0);

console.log('\n4. Grandfathering: actual cost above FMV — actual cost wins, real loss preserved');
r = run([
  {symbol:'Y', isin:'INE222A01012', side:'BUY',  date:'2015-06-01', qty:100, price:300},
  {symbol:'Y', isin:'INE222A01012', side:'SELL', date:'2025-08-01', qty:100, price:200}
], {fmv31Jan2018:{'INE222A01012':120}});
eq('cost = actual', r.disposals[0].cost, 30000);
eq('loss', r.disposals[0].gain, -10000);

console.log('\n5. Holding period boundary: exactly 12 months is long-term, one day short is not');
r = run([
  {symbol:'A', isin:'INE1', side:'BUY',  date:'2024-08-01', qty:10, price:100},
  {symbol:'A', isin:'INE1', side:'SELL', date:'2025-08-01', qty:10, price:120},
  {symbol:'B', isin:'INE2', side:'BUY',  date:'2024-08-02', qty:10, price:100},
  {symbol:'B', isin:'INE2', side:'SELL', date:'2025-08-01', qty:10, price:120}
]);
eq('12 months exactly -> LTCG', r.disposals[0].term, 'LTCG');
eq('one day short -> STCG', r.disposals[1].term, 'STCG');

console.log('\n6. Debt MF bought after Apr 2023 is always slab-rate, however long held');
r = run([
  {symbol:'HDFC LIQUID FUND', isin:'INF179K01YV8', assetClass:'DEBT_MF_NEW', side:'BUY',  date:'2023-06-01', qty:1000, price:100},
  {symbol:'HDFC LIQUID FUND', isin:'INF179K01YV8', assetClass:'DEBT_MF_NEW', side:'SELL', date:'2025-12-01', qty:1000, price:118}
]);
eq('term', r.disposals[0].term, 'STCG');
eq('bucket is slab', r.disposals[0].bucket, 'stcgOtherSlabRate');
eq('gain', r.disposals[0].gain, 18000);

console.log('\n7. Unlisted share needs 24 months');
r = run([
  {symbol:'STARTUP', isin:'INE999A01019', assetClass:'UNLISTED_SHARE', side:'BUY',  date:'2023-06-01', qty:100, price:100},
  {symbol:'STARTUP', isin:'INE999A01019', assetClass:'UNLISTED_SHARE', side:'SELL', date:'2025-07-01', qty:100, price:300}
]);
eq('25 months -> LTCG', r.disposals[0].term, 'LTCG');
eq('bucket is s112 at 12.5%', r.disposals[0].bucket, 'ltcg112_at125');

console.log('\n8. Charges reduce the gain on both legs');
r = run([
  {symbol:'C', isin:'INE3', side:'BUY',  date:'2025-01-01', qty:100, price:100, charges:50},
  {symbol:'C', isin:'INE3', side:'SELL', date:'2025-06-01', qty:100, price:120, charges:70}
]);
eq('gain net of 120 charges', r.disposals[0].gain, 2000-120);

console.log('\n9. Sell with no matching buy is flagged, not silently zero-costed');
r = run([{symbol:'GHOST', isin:'INE4', side:'SELL', date:'2025-06-01', qty:10, price:500}]);
eq('flagged unmatched', r.disposals[0].unmatched, true);
eq('warning raised', r.warnings.length, 1);

console.log('\n10. Opening lots carried in from last year');
r = run([{symbol:'D', isin:'INE5', side:'SELL', date:'2025-09-01', qty:50, price:200}],
  {openingLots:[{symbol:'D', isin:'INE5', date:'2019-01-01', qty:80, price:60}]});
eq('matched against opening lot', r.disposals[0].unmatched, false);
eq('LTCG', r.disposals[0].term, 'LTCG');
eq('gain', r.disposals[0].gain, 50*(200-60));
eq('30 units still open', r.closingLots[0].qty, 30);

console.log('\n11. Intraday is speculative business, not capital gains');
r = run([
  {symbol:'E', isin:'INE6', side:'BUY',  date:'2025-07-01', qty:100, price:100, intraday:true, charges:20},
  {symbol:'E', isin:'INE6', side:'SELL', date:'2025-07-01', qty:100, price:105, intraday:true, charges:20}
]);
eq('no capital gains disposal', r.disposals.length, 0);
eq('two speculative legs', r.speculative.length, 2);
let spec = G.netIntraday(r.speculative, {perDay:true});
eq('speculative net P&L', spec.netPnl, 500-40);
eq('speculative turnover (absolute profit)', spec.turnover, 460);

console.log('\n12. Year summary buckets and FY filtering');
r = run([
  {symbol:'F', isin:'INE7', side:'BUY',  date:'2019-01-01', qty:100, price:100},
  {symbol:'F', isin:'INE7', side:'SELL', date:'2025-06-01', qty:50,  price:300},   // FY2025-26 LTCG 10000
  {symbol:'F', isin:'INE7', side:'SELL', date:'2026-06-01', qty:50,  price:400},   // FY2026-27, excluded
  {symbol:'G', isin:'INE8', side:'BUY',  date:'2025-05-01', qty:10,  price:1000},
  {symbol:'G', isin:'INE8', side:'SELL', date:'2025-09-01', qty:10,  price:800}    // FY2025-26 STCL -2000
]);
let s = G.summarise(r, 2025);
eq('AY label', s.assessmentYear, '2026-27');
eq('LTCG 112A post', s.totals.ltcg112A_post23Jul2024, 10000);
eq('STCG 111A post (net of loss)', s.totals.stcg111A_post23Jul2024, -2000);
eq('short-term loss tracked', s.losses.shortTerm, 2000);
eq('only this FY', s.disposals.length, 2);
eq('gross proceeds', s.grossProceeds, 50*300 + 10*800);

console.log('\n13. Pre-2018 long-term sale with no FMV supplied is flagged for input');
r = run([
  {symbol:'H', isin:'INE9', side:'BUY',  date:'2016-01-01', qty:100, price:50},
  {symbol:'H', isin:'INE9', side:'SELL', date:'2025-09-01', qty:100, price:400}
]);
s = G.summarise(r, 2025);
eq('needs FMV', s.needsFMV.length, 1);
eq('not grandfathered yet', r.disposals[0].grandfathered, false);

console.log('\n14. Asset class guesser');
eq('equity ISIN', G.guessAssetClass({isin:'INE009A01021', symbol:'INFY'}), 'EQUITY_LISTED');
eq('liquid fund', G.guessAssetClass({isin:'INF179K01YV8', symbol:'HDFC Liquid Fund Growth'}), 'DEBT_MF_NEW');
eq('equity fund', G.guessAssetClass({isin:'INF179K01BC2', symbol:'HDFC Flexi Cap Fund'}), 'EQUITY_MF');

console.log('\n15. Fractional mutual fund units survive FIFO');
r = run([
  {symbol:'MF', isin:'INF100', assetClass:'EQUITY_MF', side:'BUY',  date:'2021-04-15', qty:123.456, price:81.23},
  {symbol:'MF', isin:'INF100', assetClass:'EQUITY_MF', side:'BUY',  date:'2024-04-15', qty:77.111, price:140.5},
  {symbol:'MF', isin:'INF100', assetClass:'EQUITY_MF', side:'SELL', date:'2025-11-20', qty:150,     price:190}
]);
eq('two lots consumed', r.disposals.length, 2);
eq('qty adds back to 150', Math.round((r.disposals[0].qty+r.disposals[1].qty)*1000)/1000, 150);
eq('both long-term', r.disposals[0].term+'/'+r.disposals[1].term, 'LTCG/LTCG');


console.log('\n16. F&O carried across days is matched per contract, not per day');
r = run([
  {symbol:'NIFTY25D2426000CE', isin:'', segment:'FO', side:'BUY',  date:'2025-12-11', qty:150, price:88},
  {symbol:'NIFTY25D2426000CE', isin:'', segment:'FO', side:'SELL', date:'2025-12-18', qty:150, price:142},
  {symbol:'BANKNIFTY25D2455000PE', isin:'', segment:'FO', side:'SELL', date:'2025-11-04', qty:30, price:300},
  {symbol:'BANKNIFTY25D2455000PE', isin:'', segment:'FO', side:'BUY',  date:'2025-11-20', qty:30, price:420}
]);
s = G.summarise(r, 2025);
eq('F&O net P&L', s.fno.netPnl, 150*(142-88) + 30*(300-420));
eq('F&O turnover (absolute profit both legs)', s.fno.turnover, 150*54 + 30*120);
eq('no capital gains from F&O', s.disposals.length, 0);

console.log('\n17. Intraday still matches only within the same day');
r = run([
  {symbol:'Z', isin:'INEZ', side:'BUY',  date:'2025-07-01', qty:10, price:100, intraday:true},
  {symbol:'Z', isin:'INEZ', side:'SELL', date:'2025-07-02', qty:10, price:130, intraday:true}
]);
s = G.summarise(r, 2025);
eq('unsquared legs on different days net to nil', s.speculative.netPnl, 0);

console.log('\n'+pass+' passed, '+fail+' failed');
process.exit(fail?1:0);
