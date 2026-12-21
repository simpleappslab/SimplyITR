/* ============================================================
   vda.js — crypto exchange trade history to s.115BBH income.
   Reads a trade-history CSV from an Indian exchange, matches each
   sale to the earliest purchase of the same coin (first in, first
   out), and applies the rules for virtual digital assets:
   - only the cost of acquisition is deductible, so fees are not;
   - a loss is ignored, not set off, even against another VDA gain;
   - 1% TDS under s.194S on sales is read where the file has it.
   Exchange layouts are not published, so columns are matched by
   name; an unrecognised file asks for its columns to be checked.
   ============================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.VDA = factory();
})(typeof self !== 'undefined' ? self : this, function () {
'use strict';

function num(s){
  if (s == null) return 0;
  var v = parseFloat(String(s).replace(/[₹,\s]/g, '').replace(/^\((.*)\)$/, '-$1'));
  return isNaN(v) || !isFinite(v) ? 0 : v;
}
function parseCSV(text){
  var rows = [], cur = [], f = '', q = false;
  for (var i = 0; i < text.length; i++){
    var c = text[i];
    if (q){ if (c === '"' && text[i+1] === '"'){ f += '"'; i++; } else if (c === '"') q = false; else f += c; }
    else if (c === '"') q = true;
    else if (c === ',' || c === '\t'){ cur.push(f); f = ''; }
    else if (c === '\n'){ cur.push(f); rows.push(cur); cur = []; f = ''; }
    else if (c !== '\r') f += c;
  }
  if (f || cur.length){ cur.push(f); rows.push(cur); }
  return rows.filter(function(r){ return r.some(function(x){ return String(x).trim(); }); });
}
var MON = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
function parseDate(s){
  s = String(s || '').trim(); var m;
  if ((m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/))) return Date.UTC(+m[1], +m[2]-1, +m[3]);
  if ((m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})/))) return Date.UTC(+m[3], +m[2]-1, +m[1]);   /* Indian exchanges: day first */
  if ((m = s.match(/^(\d{1,2})[\s\-]([A-Za-z]{3})[a-z]*[\s\-,]+(\d{4})/))){ var mo = MON.indexOf(m[2].toLowerCase()); if (mo >= 0) return Date.UTC(+m[3], mo, +m[1]); }
  if ((m = s.match(/^([A-Za-z]{3})[a-z]*\s+(\d{1,2}),?\s+(\d{4})/))){ var mo2 = MON.indexOf(m[1].toLowerCase()); if (mo2 >= 0) return Date.UTC(+m[3], mo2, +m[2]); }
  return null;
}
function iso(t){ return t == null ? null : new Date(t).toISOString().slice(0, 10); }

var COLS = {
  date:  /^(date|time|date ?time|trade ?date|created ?at|executed ?at|order ?date|timestamp)( ?\(.*\))?$/,
  side:  /^(side|buy\/sell|direction|trade ?type|transaction ?type)$/,
  pair:  /^(market|pair|symbol|trading ?pair|instrument)$/,
  coin:  /^(coin|asset|currency|crypto|token|base ?currency)$/,
  quote: /^(quote ?currency|quote ?asset|counter ?currency)$/,
  qty:   /^(quantity|qty|volume|executed ?qty|amount ?\(?coin\)?|units|filled|executed)$/,
  price: /^(price|rate|avg\.? ?price|average ?price|execution ?price|price ?per ?unit)/,
  total: /^(total|value|amount|net ?amount|total ?(value|amount)|gross ?amount|order ?value|inr ?(value|amount))/,
  fee:   /^(fee|fees|trading ?fee|commission|brokerage)/,
  tds:   /^(tds|tds ?\(194s\)|tds ?amount|tds ?deducted)/
};
var EXCHANGES = ['WazirX','CoinDCX','CoinSwitch','Mudrex','ZebPay','Giottus','Bitbns','Binance','Unocoin','Bitget'];

function findHeader(rows){
  for (var i = 0; i < Math.min(rows.length, 30); i++){
    var h = rows[i].map(function(x){ return String(x).trim().toLowerCase().replace(/[_]+/g, ' '); });
    var map = {};
    Object.keys(COLS).forEach(function(k){
      for (var j = 0; j < h.length; j++) if (COLS[k].test(h[j]) && !Object.values(map).includes(j)){ map[k] = j; break; }
    });
    if (map.side == null) for (var j2 = 0; j2 < h.length; j2++) if (/^(type|order ?type)$/.test(h[j2])){ map.side = j2; break; }
    if (map.date != null && map.side != null && (map.pair != null || map.coin != null) && (map.qty != null) &&
        (map.price != null || map.total != null)) return { index: i, map: map, header: rows[i] };
  }
  return null;
}
/* "BTCINR", "BTC/INR", "BTC-INR", "btc_inr" -> { coin:'BTC', quote:'INR' } */
function splitPair(p){
  var s = String(p || '').toUpperCase().replace(/\s+/g, '');
  var m = s.match(/^([A-Z0-9]+)[\/\-_]([A-Z0-9]+)$/);
  if (m) return { coin: m[1], quote: m[2] };
  var q = ['INR', 'USDT', 'USDC', 'BTC', 'ETH'].filter(function(x){ return s.length > x.length && s.slice(-x.length) === x; })[0];
  return q ? { coin: s.slice(0, -q.length), quote: q } : { coin: s, quote: '' };
}

function parseExchangeCSV(text, fileName){
  var rows = parseCSV(String(text || ''));
  var hd = findHeader(rows);
  if (!hd){ var e = new Error('The columns of this file were not recognised. It needs a date, buy or sell, the coin, the quantity and the price or value.'); e.code = 'NEEDS_MAPPING'; throw e; }
  var m = hd.map, trades = [], warnings = [], skipped = 0;
  var blob = (fileName || '') + ' ' + rows.slice(0, hd.index + 1).map(function(r){ return r.join(' '); }).join(' ');
  var exchange = EXCHANGES.filter(function(x){ return new RegExp(x, 'i').test(blob); })[0] || '';
  rows.slice(hd.index + 1).forEach(function(r){
    var date = parseDate(r[m.date]);
    var side = String(r[m.side] || '').toLowerCase();
    side = /buy|bid|purchase|credit/.test(side) ? 'BUY' : /sell|ask|sale|debit/.test(side) ? 'SELL' : '';
    var pr = m.pair != null ? splitPair(r[m.pair]) : { coin: String(r[m.coin] || '').toUpperCase().trim(), quote: m.quote != null ? String(r[m.quote]).toUpperCase().trim() : 'INR' };
    var qty = Math.abs(num(r[m.qty])), price = m.price != null ? num(r[m.price]) : 0;
    var total = m.total != null ? Math.abs(num(r[m.total])) : 0;
    if (!total && price) total = qty * price;
    if (!price && total && qty) price = total / qty;
    if (date == null || !side || !pr.coin || !qty){ skipped++; return; }
    if (pr.quote && pr.quote !== 'INR'){ skipped++; return; }
    trades.push({ date: date, side: side, coin: pr.coin, qty: qty, price: price, value: total,
                  fee: m.fee != null ? Math.abs(num(r[m.fee])) : 0, tds: m.tds != null ? Math.abs(num(r[m.tds])) : 0 });
  });
  var cross = rows.slice(hd.index + 1).filter(function(r){ return m.pair != null && (function(p){ return p.quote && p.quote !== 'INR'; })(splitPair(r[m.pair])); }).length;
  if (cross) warnings.push(cross + ' coin-to-coin trade' + (cross === 1 ? ' was' : 's were') + ' left out. Each is a transfer of a VDA too, taxed on its rupee value on that day; add those by hand.');
  if (skipped > cross) warnings.push((skipped - cross) + ' row' + (skipped - cross === 1 ? '' : 's') + ' could not be read and were left out.');
  return { exchange: exchange, trades: trades, warnings: warnings };
}

/* FIFO per coin over the whole history; returns the sales in the financial year. */
function computeVDA(trades, fyStartYear){
  var from = Date.UTC(fyStartYear, 3, 1), to = Date.UTC(fyStartYear + 1, 2, 31);
  var t = trades.slice().sort(function(a, b){ return a.date - b.date || (a.side === 'BUY' ? -1 : 1); });
  var lots = {}, rows = [], tds = 0, unmatchedQty = 0;
  t.forEach(function(x){
    var L = lots[x.coin] = lots[x.coin] || [];
    if (x.side === 'BUY'){ L.push({ date: x.date, qty: x.qty, unitCost: x.price }); return; }
    var left = x.qty, cost = 0, firstBuy = null, unitSale = x.value && x.qty ? x.value / x.qty : x.price;
    while (left > 1e-12 && L.length){
      var lot = L[0], take = Math.min(lot.qty, left);
      cost += take * lot.unitCost; if (firstBuy == null) firstBuy = lot.date;
      lot.qty -= take; left -= take;
      if (lot.qty <= 1e-12) L.shift();
    }
    if (left > 1e-12) unmatchedQty += left;
    if (x.date >= from && x.date <= to){
      var proceeds = x.qty * unitSale;
      rows.push({ coin: x.coin, qty: x.qty, buyDate: iso(firstBuy), sellDate: iso(x.date),
                  cost: Math.round(cost), proceeds: Math.round(proceeds), gain: Math.round(proceeds - cost),
                  unmatched: left > 1e-12 });
      tds += x.tds;
    }
  });
  var income = rows.reduce(function(a, r){ return a + Math.max(0, r.gain); }, 0);
  var lossIgnored = rows.reduce(function(a, r){ return a + Math.max(0, -r.gain); }, 0);
  return { rows: rows, income: Math.round(income), lossIgnored: Math.round(lossIgnored), tds: Math.round(tds),
           unmatched: rows.filter(function(r){ return r.unmatched; }).length,
           proceeds: Math.round(rows.reduce(function(a, r){ return a + r.proceeds; }, 0)) };
}

return { parseExchangeCSV: parseExchangeCSV, computeVDA: computeVDA, splitPair: splitPair, _parseDate: parseDate };
});
