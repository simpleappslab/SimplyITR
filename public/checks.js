/* ============================================================
   checks.js — compare what the return says with what AIS says.
   Pure functions, no DOM. AIS is the department's view of your
   year; a gap between it and the return is the usual reason for
   an automated s.143(1)(a) adjustment notice.
   ============================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ITRChecks = factory();
})(typeof self !== 'undefined' ? self : this, function () {
'use strict';

function n(v){ v = parseFloat(v); return (isNaN(v) || !isFinite(v)) ? 0 : v; }
function fmt(x){
  x = Math.round(n(x));
  var neg = x < 0; x = Math.abs(x);
  var s = String(x), last3 = s.slice(-3), rest = s.slice(0, -3);
  if (rest) last3 = ',' + last3;
  return (neg ? '-' : '') + rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + last3;
}
/* A gap counts when it is over ₹1,000 and over 5% of the AIS figure. */
function differs(ais, mine){
  return Math.abs(ais - mine) > Math.max(1000, Math.abs(ais) * 0.05);
}

/* figures:
     salaryGross, dividend, savingsInterest, depositInterest,
     rentDeclared   — annual rent across let-out properties
     hasCapitalGains — the answer to "did you sell anything"
     cgDeclared     — sum of the capital gains fields entered
     saleProceeds   — gross sale value from imported statements, if any
   Returns [{ level:'ok'|'warn'|'bad', key, title, detail }]. */
function reconcileAIS(ais, figures){
  var out = [];
  if (!ais) return out;
  var f = figures || {};
  function add(level, key, title, detail){ out.push({ level:level, key:key, title:title, detail:detail || '' }); }

  var ai = n(ais.interestSavings) + n(ais.interestDeposits);
  var mine = n(f.savingsInterest) + n(f.depositInterest);
  if (ai && differs(ai, mine))
    add('warn', 'interest', 'Interest income differs from AIS',
        'AIS shows \u20b9' + fmt(ai) + ', you have entered \u20b9' + fmt(mine) + '. A gap this size usually triggers an automated adjustment notice.');
  else if (ai) add('ok', 'interest', 'Interest income matches AIS');

  var ad = n(ais.dividend), md = n(f.dividend);
  if (ad && differs(ad, md))
    add('warn', 'dividend', 'Dividend income differs from AIS',
        'AIS shows \u20b9' + fmt(ad) + ' of dividends, you have entered \u20b9' + fmt(md) + '. Every dividend is taxable at slab rates, however small.');
  else if (ad) add('ok', 'dividend', 'Dividend income matches AIS');

  var as = n(ais.salary), ms = n(f.salaryGross);
  if (as && !ms)
    add('warn', 'salary', 'AIS reports salary, but none is entered',
        'AIS shows \u20b9' + fmt(as) + ' of salary. Enter it under Income, or raise feedback on AIS if it is wrong.');
  else if (as && differs(as, ms))
    add('warn', 'salary', 'Salary differs from AIS',
        'AIS shows \u20b9' + fmt(as) + ', you have entered \u20b9' + fmt(ms) + ' gross. A small gap can be perquisites or arrears; a large one is usually a second employer left out.');
  else if (as) add('ok', 'salary', 'Salary matches AIS');

  var ar = n(ais.rent), mr = n(f.rentDeclared);
  if (ar && !mr)
    add('warn', 'rent', 'AIS reports rent received, but no let-out property is entered',
        'AIS shows \u20b9' + fmt(ar) + ' of rent, reported by a tenant who deducted TDS. Add the property under house property as let out.');
  else if (ar && differs(ar, mr))
    add('warn', 'rent', 'Rent differs from AIS',
        'AIS shows \u20b9' + fmt(ar) + ', you have entered \u20b9' + fmt(mr) + ' of annual rent.');
  else if (ar) add('ok', 'rent', 'Rent matches AIS');

  var sold = n(ais.securitiesSale) + n(ais.mutualFundSale);
  if (sold){
    if (f.hasCapitalGains === false || (!f.hasCapitalGains && !n(f.cgDeclared)))
      add('warn', 'sales', 'AIS shows shares or funds sold, but no capital gains are entered',
          'AIS reports \u20b9' + fmt(sold) + ' of sales. Even a sale at a loss has to be reported in Schedule CG. This is the most common cause of a notice.');
    else if (n(f.saleProceeds) && differs(sold, n(f.saleProceeds)))
      add('warn', 'sales', 'Sale value differs from AIS',
          'AIS reports \u20b9' + fmt(sold) + ' of sales; your imported statements show \u20b9' + fmt(f.saleProceeds) + '. A file may be missing, or a broker or fund house may be absent from the import.');
    else add('ok', 'sales', 'Sales reported in AIS are covered by capital gains');
  }
  return out;
}

return { reconcileAIS: reconcileAIS, _differs: differs };
});
