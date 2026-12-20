/* ============================================================
   gains.js — turn a raw tradebook into tax-ready capital gains.

   FIFO lot matching (which is what the Act requires for demat
   shares and mutual fund units), holding-period classification
   on the post-Finance(No.2)Act-2024 rules, the 23-Jul-2024
   rate cut-off, s.112A grandfathering against the 31-Jan-2018
   fair market value, and separation of speculative (intraday)
   business income from capital gains.

   Pure functions. Browser + node.
   ============================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Gains = factory();
})(typeof self !== 'undefined' ? self : this, function () {
'use strict';

var CUTOFF   = Date.UTC(2024, 6, 23);   // 23 Jul 2024 — new CG rates
var GRANDFAT = Date.UTC(2018, 0, 31);   // 31 Jan 2018 — s.112A FMV date
var GF_ACQ   = Date.UTC(2018, 1, 1);    // acquired before 1 Feb 2018 qualifies

/* Asset classes and their long-term thresholds, in months,
   as they stand from 23 July 2024. */
var ASSET = {
  EQUITY_LISTED:  { months:12, s112A:true,  label:'Listed equity share (STT paid)' },
  EQUITY_MF:      { months:12, s112A:true,  label:'Equity-oriented mutual fund' },
  BUSINESS_TRUST: { months:12, s112A:true,  label:'Units of a business trust' },
  LISTED_BOND:    { months:12, s112A:false, label:'Listed bond or debenture' },
  UNLISTED_SHARE: { months:24, s112A:false, label:'Unlisted share' },
  PROPERTY:       { months:24, s112A:false, label:'Land or building' },
  DEBT_MF_NEW:    { months:null, s112A:false, label:'Specified debt mutual fund (bought on/after 1 Apr 2023)' },
  DEBT_MF_OLD:    { months:24, s112A:false, label:'Debt mutual fund (bought before 1 Apr 2023)' },
  GOLD_OTHER:     { months:24, s112A:false, label:'Gold, art or other capital asset' },
  VDA:            { months:null, s112A:false, label:'Virtual digital asset' }
};

function n(v){ v = parseFloat(v); return (isNaN(v)||!isFinite(v)) ? 0 : v; }
function toUTC(d){
  if (d == null || d === '') return null;
  if (d instanceof Date) return isNaN(d.getTime()) ? null : Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  if (typeof d === 'number') { var x = new Date(d); return Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), x.getUTCDate()); }
  var s = String(d).trim(), m;
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/)))              return Date.UTC(+m[1], +m[2]-1, +m[3]);
  if ((m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/)))  return Date.UTC(+m[3], +m[2]-1, +m[1]);
  if ((m = s.match(/^(\d{1,2})[\-\s]([A-Za-z]{3,})[\-\s](\d{2,4})/))){
    var mon = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec']
              .indexOf(m[2].slice(0,3).toLowerCase());
    var yr = +m[3]; if (yr < 100) yr += 2000;
    if (mon >= 0) return Date.UTC(yr, mon, +m[1]);
  }
  var p = new Date(s);
  return isNaN(p.getTime()) ? null : Date.UTC(p.getUTCFullYear(), p.getUTCMonth(), p.getUTCDate());
}
function monthsBetween(a, b){
  var A = new Date(a), B = new Date(b);
  var m = (B.getUTCFullYear()-A.getUTCFullYear())*12 + (B.getUTCMonth()-A.getUTCMonth());
  if (B.getUTCDate() < A.getUTCDate()) m--;
  return m;
}
function fy(dateUTC){
  var d = new Date(dateUTC);
  var y = d.getUTCFullYear();
  return d.getUTCMonth() >= 3 ? y : y-1;         // FY starting year
}
function fyBounds(startYear){
  return { from: Date.UTC(startYear, 3, 1), to: Date.UTC(startYear+1, 2, 31) };
}

/* ============================================================
   FIFO matching
   trades: [{ symbol, isin, assetClass, side:'BUY'|'SELL', date,
              qty, price, amount?, charges?, intraday?, segment? }]
   fmv31Jan2018: { 'ISIN or SYMBOL': price per unit }
   ============================================================ */
function matchFIFO(trades, opts){
  opts = opts || {};
  var fmv = opts.fmv31Jan2018 || {};
  var warnings = [], openingLots = opts.openingLots || [];

  /* normalise and sort: by date, buys before sells on the same day */
  var rows = trades.map(function(t, i){
    var date = toUTC(t.date);
    var qty = Math.abs(n(t.qty));
    var price = n(t.price);
    var amount = t.amount != null ? Math.abs(n(t.amount)) : qty * price;
    if (!price && qty) price = amount / qty;
    return {
      i: i,
      key: String(t.isin || t.symbol || '').toUpperCase().trim(),
      symbol: t.symbol || t.isin || '',
      isin: t.isin || '',
      assetClass: t.assetClass || 'EQUITY_LISTED',
      side: String(t.side||'').toUpperCase().indexOf('S') === 0 ? 'SELL' : 'BUY',
      date: date, qty: qty, price: price, amount: amount,
      charges: n(t.charges), intraday: !!t.intraday, segment: t.segment || 'EQ'
    };
  }).filter(function(t){
    if (!t.date){ warnings.push('A trade in ' + (t.symbol||'an unnamed scrip') + ' has no usable date and was skipped.'); return false; }
    if (!t.qty){ return false; }
    return true;
  });
  rows.sort(function(a,b){ return a.date - b.date || (a.side === 'BUY' ? -1 : 1) || a.i - b.i; });

  /* opening lots carried in from a previous year */
  var book = {};
  openingLots.forEach(function(l){
    var k = String(l.isin || l.symbol || '').toUpperCase().trim();
    (book[k] = book[k] || []).push({
      date: toUTC(l.date), qty: Math.abs(n(l.qty)), price: n(l.price),
      charges: n(l.charges), chargesPerUnit: Math.abs(n(l.qty)) ? n(l.charges) / Math.abs(n(l.qty)) : 0,
      assetClass: l.assetClass || 'EQUITY_LISTED',
      symbol: l.symbol || k, isin: l.isin || ''
    });
  });

  var disposals = [], speculative = [], fno = [];

  rows.forEach(function(t){
    /* F&O and intraday are business income, not capital gains */
    if (t.segment === 'FO' || t.segment === 'FNO'){ fno.push(t); return; }
    if (t.intraday){ speculative.push(t); return; }

    var lots = book[t.key] = book[t.key] || [];
    if (t.side === 'BUY'){
      lots.push({ date:t.date, qty:t.qty, price:t.price, charges:t.charges,
                  chargesPerUnit: t.qty ? t.charges / t.qty : 0,
                  assetClass:t.assetClass, symbol:t.symbol, isin:t.isin });
      return;
    }

    /* SELL — consume lots oldest first */
    var remaining = t.qty;
    var sellChargePerUnit = t.qty ? t.charges / t.qty : 0;

    while (remaining > 0.0000001){
      if (!lots.length){
        warnings.push('Sold ' + round4(remaining) + ' of ' + t.symbol +
          ' with no matching purchase. Add the opening holding, or the gain is overstated.');
        disposals.push(makeDisposal(t, null, remaining, sellChargePerUnit, fmv, true));
        remaining = 0;
        break;
      }
      var lot = lots[0];
      var take = Math.min(lot.qty, remaining);
      disposals.push(makeDisposal(t, lot, take, sellChargePerUnit, fmv, false));
      lot.qty -= take; remaining -= take;
      if (lot.qty <= 0.0000001) lots.shift();
    }
  });

  var closing = [];
  Object.keys(book).forEach(function(k){
    book[k].forEach(function(l){ if (l.qty > 0.0000001) closing.push(l); });
  });

  return { disposals: disposals, speculative: speculative, fno: fno,
           closingLots: closing, warnings: warnings };
}

function makeDisposal(sell, lot, qty, sellChargePerUnit, fmv, unmatched){
  var cls = (lot && lot.assetClass) || sell.assetClass || 'EQUITY_LISTED';
  var spec = ASSET[cls] || ASSET.EQUITY_LISTED;
  var buyDate = lot ? lot.date : null;
  var buyPrice = lot ? lot.price : 0;
  /* per-unit charge fixed at purchase: lot.qty shrinks as the lot is sold off,
     so dividing the original charges by it would over-count them */
  var buyChargePerUnit = lot ? n(lot.chargesPerUnit) : 0;

  var proceeds = qty * sell.price;
  var actualCost = qty * buyPrice;
  var charges = qty * (sellChargePerUnit + buyChargePerUnit);

  /* holding period */
  var months = buyDate != null ? monthsBetween(buyDate, sell.date) : null;
  var isLong;
  if (spec.months == null) isLong = false;                 /* always short-term */
  else if (months == null) isLong = false;
  else isLong = months >= spec.months;

  /* s.112A grandfathering */
  var gfCost = null, gfApplied = false, fmvUsed = null;
  if (spec.s112A && isLong && buyDate != null && buyDate < GF_ACQ){
    var key = (lot && (lot.isin || lot.symbol) || '').toUpperCase().trim();
    var f = fmv[key];
    if (f == null && lot && lot.symbol) f = fmv[String(lot.symbol).toUpperCase().trim()];
    if (f != null){
      fmvUsed = n(f);
      var step1 = Math.min(fmvUsed * qty, proceeds);       /* lower of FMV and sale value */
      gfCost = Math.max(actualCost, step1);                /* higher of that and actual cost */
      gfApplied = true;
    }
  }
  var cost = gfApplied ? gfCost : actualCost;
  var gain = proceeds - cost - charges;

  var post = sell.date >= CUTOFF;
  var bucket = classify(cls, isLong, post, spec);

  return {
    symbol: sell.symbol, isin: sell.isin || (lot && lot.isin) || '',
    assetClass: cls, assetLabel: spec.label,
    qty: round4(qty),
    buyDate: buyDate, sellDate: sell.date,
    holdingMonths: months,
    buyPrice: round2(buyPrice), sellPrice: round2(sell.price),
    proceeds: round2(proceeds),
    actualCost: round2(actualCost),
    cost: round2(cost),
    fmv31Jan2018: fmvUsed, grandfathered: gfApplied,
    charges: round2(charges),
    gain: round2(gain),
    term: isLong ? 'LTCG' : 'STCG',
    postCutoff: post,
    bucket: bucket,
    unmatched: !!unmatched
  };
}

/* which line of Schedule CG this disposal lands on */
function classify(cls, isLong, post, spec){
  if (cls === 'VDA') return 'vda115BBH';
  if (cls === 'DEBT_MF_NEW') return 'stcgOtherSlabRate';
  if (spec.s112A){
    if (isLong) return post ? 'ltcg112A_post23Jul2024' : 'ltcg112A_pre23Jul2024';
    return post ? 'stcg111A_post23Jul2024' : 'stcg111A_pre23Jul2024';
  }
  if (isLong) return 'ltcg112_at125';
  return 'stcgOtherSlabRate';
}

function round2(x){ return Math.round(x*100)/100; }
function round4(x){ return Math.round(x*10000)/10000; }

/* ============================================================
   Summarise disposals for one financial year
   ============================================================ */
var _addPremium = false;
function setOptionPremiumInTurnover(on){ _addPremium = !!on; }
function opts_addPremium(){ return _addPremium; }

function summarise(result, fyStartYear){
  var b = fyBounds(fyStartYear);
  var inYear = result.disposals.filter(function(d){ return d.sellDate >= b.from && d.sellDate <= b.to; });

  var totals = {
    stcg111A_post23Jul2024:0, stcg111A_pre23Jul2024:0,
    ltcg112A_post23Jul2024:0, ltcg112A_pre23Jul2024:0,
    stcgOtherSlabRate:0, ltcg112_at125:0, ltcg112_at20Indexed:0, vda115BBH:0
  };
  var losses = { stcl:0, ltcl:0 };
  inYear.forEach(function(d){
    if (totals[d.bucket] == null) totals[d.bucket] = 0;
    totals[d.bucket] += d.gain;
    if (d.gain < 0){ if (d.term === 'LTCG') losses.ltcl += -d.gain; else losses.stcl += -d.gain; }
  });
  Object.keys(totals).forEach(function(k){ totals[k] = Math.round(totals[k]); });

  /* speculative (intraday equity) business income — squared off within the day */
  var specIn = result.speculative.filter(function(t){ return t.date >= b.from && t.date <= b.to; });
  var specPnl = netIntraday(specIn, { perDay: true });

  /* F&O — non-speculative business income. Positions are carried across days,
     so legs are matched per contract over the whole year, not day by day. */
  var fnoIn = result.fno.filter(function(t){ return t.date >= b.from && t.date <= b.to; });
  var fnoPnl = netIntraday(fnoIn, { perDay: false, addOptionPremium: opts_addPremium() });

  return {
    fy: fyStartYear + '-' + String(fyStartYear+1).slice(2),
    assessmentYear: (fyStartYear+1) + '-' + String(fyStartYear+2).slice(2),
    disposals: inYear,
    totals: totals,
    losses: { shortTerm: Math.round(losses.stcl), longTerm: Math.round(losses.ltcl) },
    grossProceeds: Math.round(inYear.reduce(function(a,d){ return a + d.proceeds; }, 0)),
    totalCharges: Math.round(inYear.reduce(function(a,d){ return a + d.charges; }, 0)),
    grandfatheredCount: inYear.filter(function(d){ return d.grandfathered; }).length,
    needsFMV: inYear.filter(function(d){
      return d.term === 'LTCG' && d.buyDate != null && d.buyDate < GF_ACQ && !d.grandfathered;
    }),
    unmatched: inYear.filter(function(d){ return d.unmatched; }),
    speculative: specPnl,
    fno: fnoPnl,
    warnings: result.warnings
  };
}

/* Net P&L and ICAI-style turnover for intraday / F&O legs.
   Turnover on the absolute-profit basis, which is the 2022 ICAI
   Guidance Note position; set addOptionPremium for the older
   treatment that also counts premium received on options sold. */
function netIntraday(trades, opts){
  opts = opts || {};
  var perDay = opts.perDay !== false;            /* intraday: match within a day */
  var addOptionPremium = !!opts.addOptionPremium;
  var byKey = {};
  trades.forEach(function(t){
    var k = perDay ? (t.key + '|' + t.date) : t.key;
    var g = byKey[k] = byKey[k] || { buyQty:0, buyVal:0, sellQty:0, sellVal:0, charges:0,
                                     symbol:t.symbol, date:t.date, segment:t.segment };
    if (t.side === 'BUY'){ g.buyQty += t.qty; g.buyVal += t.amount; }
    else { g.sellQty += t.qty; g.sellVal += t.amount; }
    g.charges += t.charges;
  });
  var net = 0, turnover = 0, legs = [];
  Object.keys(byKey).forEach(function(k){
    var g = byKey[k];
    var q = Math.min(g.buyQty, g.sellQty);
    if (!q) return;
    var avgBuy = g.buyQty ? g.buyVal/g.buyQty : 0;
    var avgSell = g.sellQty ? g.sellVal/g.sellQty : 0;
    var pnl = q * (avgSell - avgBuy) - g.charges;
    net += pnl;
    turnover += Math.abs(pnl);
    if (addOptionPremium && /OPT|CE$|PE$/i.test(g.symbol)) turnover += avgSell * q;
    legs.push({ symbol:g.symbol, date:g.date, qty:round4(q), pnl:round2(pnl) });
  });
  return { netPnl: Math.round(net), turnover: Math.round(turnover), legs: legs };
}

/* ============================================================
   Asset-class guesser — a starting point the user can override
   ============================================================ */
function guessAssetClass(row){
  var s = String(row.symbol || row.name || '').toUpperCase();
  var isin = String(row.isin || '').toUpperCase();
  var seg = String(row.segment || '').toUpperCase();
  if (seg === 'FO' || seg === 'FNO' || /\d{2}[A-Z]{3}\d*(CE|PE|FUT)$/.test(s)) return 'EQUITY_LISTED';
  if (/^INF/.test(isin)) {                      /* INF prefix = mutual fund */
    if (/LIQUID|DEBT|BOND|GILT|CORPORATE|CREDIT|MONEY|OVERNIGHT|DURATION|INCOME|PSU|BANKING ?& ?PSU|FLOATER/i.test(s))
      return 'DEBT_MF_NEW';
    return 'EQUITY_MF';
  }
  if (/^INE/.test(isin)) return 'EQUITY_LISTED';
  if (/GOLD|SILVER/.test(s) && !/BEES|ETF/.test(s)) return 'GOLD_OTHER';
  if (/BTC|ETH|CRYPTO|USDT/.test(s)) return 'VDA';
  return 'EQUITY_LISTED';
}

return {
  ASSET: ASSET, CUTOFF: CUTOFF, GRANDFATHER_DATE: GRANDFAT,
  matchFIFO: matchFIFO, summarise: summarise, guessAssetClass: guessAssetClass,
  netIntraday: netIntraday, setOptionPremiumInTurnover: setOptionPremiumInTurnover, toUTC: toUTC, monthsBetween: monthsBetween, fy: fy, fyBounds: fyBounds
};
});
