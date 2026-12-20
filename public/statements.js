/* ============================================================
   statements.js — read a P&L or capital gains statement from
   whatever shape it arrives in: CSV, Excel (every sheet) or PDF
   (tables recovered from column positions).

   Three things make real broker files awkward, and all three are
   handled here:

   1. One file holds several tables. A Tax P&L carries separate
      blocks for equity intraday, short term, long term, F&O and
      currency, each with its own header row. Each block is read
      on its own and tagged with the section it came from.
   2. Column names differ by broker. A synonym table covers the
      common ones; anything unrecognised falls through to manual
      mapping in the UI rather than being silently dropped.
   3. The file may be for the wrong year. The period is read from
      the header where the issuer states it, and otherwise from
      the dates in the rows, so a mismatch is caught before the
      figures reach the return.
   ============================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Statements = factory();
})(typeof self !== 'undefined' ? self : this, function () {
'use strict';

/* ---------------- primitives ---------------- */
function num(s){
  if (s == null) return 0;
  if (typeof s === 'number') return isFinite(s) ? s : 0;
  var t = String(s).replace(/[₹$,\s]/g,'').replace(/^\((.+)\)$/,'-$1').replace(/(Cr|Dr)$/i,'');
  if (!/^-?\.?\d/.test(t)) return 0;
  var v = parseFloat(t);
  return (isNaN(v)||!isFinite(v)) ? 0 : v;
}
function norm(s){ return String(s==null?'':s).trim().toLowerCase().replace(/[^a-z0-9]+/g,' ').trim(); }
function isMoneyish(s){
  var t = String(s==null?'':s).trim();
  return /^[-(]?[₹\s]*[\d,]+(\.\d+)?\)?$/.test(t) && /\d/.test(t);
}

function toDate(v){
  if (v == null || v === '') return null;
  if (v instanceof Date) return isNaN(v.getTime()) ? null : Date.UTC(v.getUTCFullYear(), v.getUTCMonth(), v.getUTCDate());
  if (typeof v === 'number' && v > 20000 && v < 60000){      /* Excel serial */
    var ms = Math.round((v - 25569) * 86400000);
    var d0 = new Date(ms); return Date.UTC(d0.getUTCFullYear(), d0.getUTCMonth(), d0.getUTCDate());
  }
  var s = String(v).trim(), m;
  if ((m = s.match(/^(\d{4})[-\/](\d{1,2})[-\/](\d{1,2})/)))      return Date.UTC(+m[1], +m[2]-1, +m[3]);
  if ((m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/))){
    var y = +m[3]; if (y < 100) y += 2000;
    return Date.UTC(y, +m[2]-1, +m[1]);                          /* Indian files are DD/MM/YYYY */
  }
  if ((m = s.match(/^(\d{1,2})[\-\s]([A-Za-z]{3,})[\-\s,]*(\d{2,4})/))){
    var mon = monIdx(m[2]); var y2 = +m[3]; if (y2 < 100) y2 += 2000;
    if (mon >= 0) return Date.UTC(y2, mon, +m[1]);
  }
  if ((m = s.match(/^([A-Za-z]{3,})\s+(\d{1,2}),?\s+(\d{4})/))){
    var mo = monIdx(m[1]); if (mo >= 0) return Date.UTC(+m[3], mo, +m[2]);
  }
  var d = new Date(s);
  return isNaN(d.getTime()) ? null : Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
}
function monIdx(x){
  return ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec']
    .indexOf(String(x).slice(0,3).toLowerCase());
}
function fmtD(ms){
  if (ms == null) return '';
  var d = new Date(ms);
  return String(d.getUTCDate()).padStart(2,'0') + '-' +
    ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][d.getUTCMonth()] + '-' +
    d.getUTCFullYear();
}

/* ---------------- CSV ---------------- */
function parseCSV(text, delim){
  delim = delim || sniffDelim(text);
  var rows=[], cur=[], field='', inQ=false;
  for (var i=0;i<text.length;i++){
    var c = text[i];
    if (inQ){
      if (c === '"' && text[i+1] === '"'){ field += '"'; i++; }
      else if (c === '"') inQ = false;
      else field += c;
    } else if (c === '"') inQ = true;
    else if (c === delim){ cur.push(field); field=''; }
    else if (c === '\n'){ cur.push(field); rows.push(cur); cur=[]; field=''; }
    else if (c !== '\r') field += c;
  }
  if (field || cur.length){ cur.push(field); rows.push(cur); }
  return rows.filter(function(r){ return r.some(function(c){ return String(c).trim() !== ''; }); });
}
function sniffDelim(text){
  var head = text.slice(0, 5000), counts = {',':0, ';':0, '\t':0, '|':0};
  Object.keys(counts).forEach(function(d){ counts[d] = head.split(d).length-1; });
  return Object.keys(counts).sort(function(a,b){ return counts[b]-counts[a]; })[0] || ',';
}

/* ---------------- Excel ---------------- */
var xlsxReady = null;
function loadXLSX(){
  if (xlsxReady) return xlsxReady;
  xlsxReady = new Promise(function(resolve, reject){
    if (window.XLSX) return resolve(window.XLSX);
    var s = document.createElement('script');
    s.src = 'vendor/xlsx.min.js';
    s.onload = function(){ window.XLSX ? resolve(window.XLSX) : reject(new Error('The Excel reader failed to start.')); };
    s.onerror = function(){ reject(new Error('The Excel reader could not load. Save the file as CSV and try again.')); };
    document.head.appendChild(s);
  });
  return xlsxReady;
}
async function excelSheets(file){
  var XLSX = await loadXLSX();
  var buf = await file.arrayBuffer();
  var wb;
  try { wb = XLSX.read(buf, { type:'array', cellDates:true }); }
  catch(e){
    var msg = String(e && e.message || '');
    if (/password|encrypt/i.test(msg)){
      var err = new Error('That workbook is password protected. Open it, use Save As to store a copy without the password, then import that.');
      err.code = 'XLSX_ENCRYPTED'; throw err;
    }
    if (/CFB|BIFF|unsupported/i.test(msg)){
      var e2 = new Error('That looks like an old .xls file. Open it and save as .xlsx or CSV.');
      e2.code = 'XLSX_OLD'; throw e2;
    }
    throw e;
  }
  return wb.SheetNames.map(function(nm){
    return { sheet: nm, rows: XLSX.utils.sheet_to_json(wb.Sheets[nm], { header:1, raw:false, defval:'' }) };
  }).filter(function(s){ return s.rows.length; });
}

/* ============================================================
   Column synonyms
   ============================================================ */
var SYN = {
  symbol:  ['symbol','tradingsymbol','trading symbol','security','security name','scrip','scrip name','scrip code',
            'instrument','instrument name','stock name','company','company name','name','particulars','description',
            'scheme name','scheme','fund name','contract','stock symbol','share name','isin description'],
  isin:    ['isin','isin code','isin no'],
  date:    ['trade date','trade dt','transaction date','txn date','trxn date','date','order date','date of transaction',
            'execution date','order execution time','settlement date','value date'],
  buyDate: ['purchase date','date of purchase','acquisition date','date of acquisition','buy date','entry date',
            'purchase trxn date','buy dt','date of buy','opening date'],
  sellDate:['redemption date','date of redemption','sale date','date of sale','sell date','date of transfer','exit date',
            'sell dt','date of sell','closing date','date of sell transaction'],
  type:    ['trade type','transaction type','buy sell','side','type','order type','transaction','b s','buy or sell',
            'txn type','nature of transaction','trans type','action'],
  qty:     ['quantity','qty','units','no of units','no of shares','shares','filled qty','traded qty','net qty',
            'quantity units','no of share units','units redeemed','closing balance units'],
  price:   ['price','rate','trade price','traded price','nav','avg price','average price','purchase nav','unit price',
            'price per unit','rate per unit'],
  amount:  ['amount','value','turnover','trade value','net amount','consideration','gross amount','total value'],
  buyValue:['purchase value','purchase amount','cost of acquisition','acquisition value','buy value','buy amount',
            'original cost','cost','total cost','cost of purchase','purchase cost','invested amount','buy avg',
            'acquisition cost','grandfathered cost'],
  sellValue:['redemption value','redemption amount','sale value','sale amount','sell value','sale consideration',
            'consideration','redemption amt','sell amount','gross sale value','sale proceeds','realised value'],
  stcg:    ['short term capital gain','short term capital gains','short term','stcg','short term gain','short term profit',
            'short term gain loss','st gain','short term capital gain loss'],
  ltcg:    ['long term capital gain','long term capital gains','long term','ltcg','long term gain','long term profit',
            'long term gain loss','lt gain','long term capital gain loss'],
  pnl:     ['realized p l','realised p l','realized profit','realised profit','net profit','profit','gain loss',
            'p l','pnl','profit loss','net p l','realized gain','realised gain','net realised p l','booked p l'],
  charges: ['charges','brokerage','total charges','taxes and charges','stt','total taxes','expenses','transaction charges'],
  segment: ['segment','exchange segment','exchange','market','instrument type','series'],
  product: ['product','product type','order product','trade product'],
  folio:   ['folio','folio no','folio number'],
  fmv:     ['fmv as on 31 01 2018','nav as on 31 01 2018','fair market value','31 jan 2018','grandfathered nav',
            'fmv','grandfathered value','fair value as on 31 01 2018'],
  indexed: ['indexed cost','indexed cost of acquisition']
};

function colFinder(header){
  var h = header.map(norm);
  return function(field){
    var list = SYN[field] || [field];
    for (var a=0;a<list.length;a++){
      var want = norm(list[a]);
      for (var j=0;j<h.length;j++) if (h[j] === want) return j;
    }
    for (var b=0;b<list.length;b++){
      var w = norm(list[b]);
      if (w.length < 4) continue;
      for (var k=0;k<h.length;k++) if (h[k] && h[k].indexOf(w) >= 0) return k;
    }
    return -1;
  };
}

/* ============================================================
   Source and section detection
   ============================================================ */
var SOURCES = [
  ['MF Central',       /mf\s*central|mfcentral/i],
  ['CAMS',             /\bcams\b|computer age management|camsonline/i],
  ['KFintech',         /kfintech|kfin technologies|\bkarvy\b/i],
  ['NSDL',             /national securities depository|\bnsdl\b/i],
  ['CDSL',             /central depository services|\bcdsl\b/i],
  ['Zerodha',          /zerodha|console\.zerodha|\bkite\b/i],
  ['Upstox',           /upstox|\brksv\b/i],
  ['Angel One',        /angel\s*(one|broking)/i],
  ['Groww',            /groww/i],
  ['Dhan',             /\bdhan(hq)?\b/i],
  ['Fyers',            /fyers/i],
  ['ICICI Direct',     /icici\s*direct|icicidirect/i],
  ['HDFC Securities',  /hdfc\s*securities|hdfcsec/i],
  ['Kotak Securities', /kotak\s*securities|kotak\s*neo/i],
  ['5paisa',           /5\s*paisa|5paisa/i],
  ['Sharekhan',        /sharekhan/i],
  ['Motilal Oswal',    /motilal\s*oswal/i],
  ['Paytm Money',      /paytm\s*money/i],
  ['IIFL',             /\biifl\b/i],
  ['Axis Direct',      /axis\s*direct/i],
  ['SBI Securities',   /sbi\s*securities|sbicap/i]
];
function detectSource(text){
  var t = text.slice(0, 30000);
  for (var i=0;i<SOURCES.length;i++) if (SOURCES[i][1].test(t)) return SOURCES[i][0];
  return null;
}

/* A section header is a short row, usually one or two cells, naming
   the block that follows. Broker Tax P&L files are built this way. */
var SECTIONS = [
  ['EQ_INTRADAY',  /intra\s*-?\s*day|speculative|speculation/i,                 { intraday:true, segment:'EQ' }],
  ['FNO',          /\bf\s*&?\s*o\b|futures?\s*(and|&)?\s*options?|derivativ/i,  { segment:'FO' }],
  ['FUTURES',      /\bfutures?\b/i,                                             { segment:'FO' }],
  ['OPTIONS',      /\boptions?\b/i,                                             { segment:'FO' }],
  ['CURRENCY',     /currency|\bcds\b|forex/i,                                   { segment:'FO', currency:true }],
  ['COMMODITY',    /commodit|\bmcx\b/i,                                         { segment:'FO', commodity:true }],
  ['EQ_SHORT',     /short\s*term/i,                                             { term:'STCG', segment:'EQ' }],
  ['EQ_LONG',      /long\s*term/i,                                              { term:'LTCG', segment:'EQ' }],
  ['DEBT_MF',      /debt\s*(fund|mutual|scheme)|liquid\s*fund/i,                { assetClass:'DEBT_MF_NEW' }],
  ['EQUITY_MF',    /equity\s*(fund|mutual|scheme)|mutual\s*fund/i,              { assetClass:'EQUITY_MF' }],
  ['EQ_DELIVERY',  /delivery|equity|cash\s*segment|\bcnc\b/i,                   { segment:'EQ' }]
];
function detectSection(cells){
  var filled = cells.filter(function(c){ return String(c).trim() !== ''; });
  if (!filled.length || filled.length > 3) return null;
  var text = filled.join(' ').trim();
  if (text.length > 70 || isMoneyish(text)) return null;
  if (!/[a-z]/i.test(text)) return null;
  for (var i=0;i<SECTIONS.length;i++){
    if (SECTIONS[i][1].test(text)) return { code: SECTIONS[i][0], label: text, hints: SECTIONS[i][2] };
  }
  return null;
}

/* ============================================================
   Header detection and block splitting
   ============================================================ */
var HEADER_HINTS = ['date','amount','units','quantity','qty','price','isin','scheme','symbol','folio','purchase',
                    'redemption','sale','sell','buy','gain','nav','trade','cost','value','segment','type','profit',
                    'security','scrip','term','charges','turnover'];

function headerScore(cells){
  var c = cells.map(norm).filter(Boolean);
  if (c.length < 3) return 0;
  var hits = c.filter(function(x){ return HEADER_HINTS.some(function(w){ return x.indexOf(w) >= 0; }); }).length;
  var moneyCells = cells.filter(isMoneyish).length;
  if (moneyCells > c.length / 2) return 0;          /* a data row, not a header */
  return hits;
}

/* Split a sheet into blocks: each header row starts a block that runs
   until the next header or section heading. */
function splitBlocks(rows){
  var blocks = [], section = null, cur = null;
  for (var i=0;i<rows.length;i++){
    var cells = rows[i];
    var sec = detectSection(cells);
    if (sec){ section = sec; cur = null; continue; }
    var score = headerScore(cells);
    if (score >= 3){
      cur = { headerIdx: i, header: cells, section: section, rows: [] };
      blocks.push(cur);
      continue;
    }
    if (cur) cur.rows.push(cells);
  }
  if (!blocks.length){
    var st = structuralBlock(rows);
    if (st) blocks.push(st);
  }
  return blocks;
}

/* Fallback for a file whose column names we have never seen. Find the
   table by shape rather than by wording: the widest consistent run of
   rows, with the last mostly-text row above it taken as the header.
   Nothing is guessed about what the columns mean — the caller sends
   this to manual mapping. */
function structuralBlock(rows){
  var widths = {};
  rows.forEach(function(r){
    var n2 = r.filter(function(c){ return String(c).trim() !== ''; }).length;
    if (n2 >= 3) widths[n2] = (widths[n2]||0) + 1;
  });
  var keys = Object.keys(widths);
  if (!keys.length) return null;
  var modal = +keys.sort(function(a,b){ return widths[b]-widths[a] || b-a; })[0];
  if (widths[modal] < 2) return null;

  var firstData = -1;
  for (var i=0;i<rows.length;i++){
    var cells = rows[i];
    var filled = cells.filter(function(c){ return String(c).trim() !== ''; });
    if (filled.length !== modal) continue;
    var numeric = filled.filter(isMoneyish).length;
    var dated = filled.filter(function(c){ return toDate(c) != null && /\d/.test(String(c)); }).length;
    if (numeric >= 1 && (numeric + dated) >= 2){ firstData = i; break; }
  }
  if (firstData <= 0) return null;

  /* walk back to the nearest row of the same width that is mostly text */
  var headerIdx = -1;
  for (var j = firstData-1; j >= 0 && j >= firstData-6; j--){
    var c2 = rows[j].filter(function(c){ return String(c).trim() !== ''; });
    if (c2.length !== modal) continue;
    if (c2.filter(isMoneyish).length <= 1){ headerIdx = j; break; }
  }
  if (headerIdx < 0) return null;

  var body = [];
  for (var k = firstData; k < rows.length; k++){
    var f = rows[k].filter(function(c){ return String(c).trim() !== ''; });
    if (f.length >= Math.max(3, modal-1)) body.push(rows[k]);
  }
  if (!body.length) return null;
  return { headerIdx: headerIdx, header: rows[headerIdx], section: null, rows: body, unrecognised: true };
}

/* ============================================================
   Period detection
   ============================================================ */
function detectPeriod(text){
  var t = text.slice(0, 8000).replace(/\s+/g,' ');
  var m;
  /* "FY 2025-26" / "Financial Year 2025-2026" / "F.Y. 2025-26" */
  if ((m = t.match(/\b(?:f\.?\s*y\.?|financial\s*year|fiscal\s*year)\s*[:\-]?\s*(\d{4})\s*[-\/]\s*(\d{2,4})/i))){
    var y1 = +m[1];
    return { fyStart: y1, from: Date.UTC(y1,3,1), to: Date.UTC(y1+1,2,31), stated: m[0].trim(), how:'declared' };
  }
  /* "AY 2026-27" */
  if ((m = t.match(/\b(?:a\.?\s*y\.?|assessment\s*year)\s*[:\-]?\s*(\d{4})\s*[-\/]\s*(\d{2,4})/i))){
    var ay = +m[1];
    return { fyStart: ay-1, from: Date.UTC(ay-1,3,1), to: Date.UTC(ay,2,31), stated: m[0].trim(), how:'declared' };
  }
  /* "01-Apr-2025 to 31-Mar-2026" / "from 01/04/2025 to 31/03/2026" */
  var dre = '(\\d{1,2}[\\-\\/\\s][A-Za-z0-9]{2,9}[\\-\\/\\s]\\d{2,4})';
  if ((m = t.match(new RegExp(dre + '\\s*(?:to|-|–|through|till|and)\\s*' + dre, 'i')))){
    var a = toDate(m[1]), b = toDate(m[2]);
    if (a && b && b > a){
      return { fyStart: fyOf(a), from: a, to: b, stated: m[0].trim(), how:'declared' };
    }
  }
  return null;
}
function fyOf(ms){ var d = new Date(ms); return d.getUTCMonth() >= 3 ? d.getUTCFullYear() : d.getUTCFullYear()-1; }
function fyLabel(y){ return y + '-' + String(y+1).slice(2); }

/* ============================================================
   Block importers
   ============================================================ */
function importComputedBlock(block, source){
  var col = colFinder(block.header);
  var iName = col('symbol'), iISIN = col('isin'), iFolio = col('folio');
  var iBuyD = col('buyDate'), iSellD = col('sellDate'), iAnyD = col('date');
  var iUnits = col('qty'), iBuyV = col('buyValue'), iSellV = col('sellValue');
  var iSTCG = col('stcg'), iLTCG = col('ltcg'), iPnl = col('pnl');
  var iFMV = col('fmv'), iIdx = col('indexed');
  var hints = (block.section && block.section.hints) || {};
  var CUT = Date.UTC(2024,6,23);

  var out = [], dates = [], unknownTerm = 0;
  block.rows.forEach(function(row){
    if (!row || row.length < 2) return;
    var name = iName>=0 ? String(row[iName]||'').trim() : '';
    if (/^(total|grand total|sub ?total|net)\b/i.test(name)) return;
    var stcg = iSTCG>=0 ? num(row[iSTCG]) : 0;
    var ltcg = iLTCG>=0 ? num(row[iLTCG]) : 0;
    var pnl  = iPnl>=0  ? num(row[iPnl])  : 0;
    var sellV = iSellV>=0 ? num(row[iSellV]) : 0;
    var buyV  = iBuyV>=0 ? num(row[iBuyV]) : 0;
    if (!name && !stcg && !ltcg && !pnl && !sellV) return;

    var sellDate = iSellD>=0 ? toDate(row[iSellD]) : (iAnyD>=0 ? toDate(row[iAnyD]) : null);
    var buyDate  = iBuyD>=0 ? toDate(row[iBuyD]) : null;
    if (sellDate) dates.push(sellDate);
    var isin = iISIN>=0 ? String(row[iISIN]||'').trim().toUpperCase() : '';
    var isDebt = hints.assetClass === 'DEBT_MF_NEW' ||
      /liquid|debt|bond|gilt|corporate bond|credit risk|money market|overnight|low duration|short duration|medium duration|ultra short|income fund|banking (and|&) psu|psu debt|floater|dynamic bond/i.test(name);

    /* term: from the column that carried the figure, else the section, else the holding period */
    var term = null;
    if (stcg && !ltcg) term = 'STCG';
    else if (ltcg && !stcg) term = 'LTCG';
    else if (hints.term) term = hints.term;
    var amount = stcg || ltcg || pnl;
    if (!amount && (sellV || buyV)) amount = sellV - buyV;
    if (!amount) return;

    /* no term column: work it out from the holding period, which is the
       only thing that decides it anyway */
    if (!term){
      if (buyDate && sellDate){
        var bd = new Date(buyDate), sd = new Date(sellDate);
        var mo = (sd.getUTCFullYear()-bd.getUTCFullYear())*12 + (sd.getUTCMonth()-bd.getUTCMonth());
        if (sd.getUTCDate() < bd.getUTCDate()) mo--;
        term = mo >= (isDebt ? 24 : 12) ? 'LTCG' : 'STCG';
      } else {
        term = 'STCG';
        unknownTerm++;
      }
    }

    var post = sellDate ? sellDate >= CUT : true;
    var bucket;
    if (hints.intraday) bucket = '__speculative';
    else if (hints.segment === 'FO') bucket = '__fno';
    else if (isDebt) bucket = term === 'LTCG' ? 'ltcg112_at125' : 'stcgOtherSlabRate';
    else if (term === 'LTCG') bucket = post ? 'ltcg112A_post23Jul2024' : 'ltcg112A_pre23Jul2024';
    else bucket = post ? 'stcg111A_post23Jul2024' : 'stcg111A_pre23Jul2024';

    out.push({
      name: name, isin: isin, folio: iFolio>=0 ? String(row[iFolio]||'').trim() : '',
      units: iUnits>=0 ? num(row[iUnits]) : 0,
      buyDate: buyDate, sellDate: sellDate,
      buyValue: buyV, sellValue: sellV,
      amount: amount, term: term, bucket: bucket,
      fmv: iFMV>=0 ? num(row[iFMV]) : 0,
      indexedCost: iIdx>=0 ? num(row[iIdx]) : 0,
      section: block.section ? block.section.label : '', source: source
    });
  });
  return { rows: out, dates: dates, unknownTerm: unknownTerm };
}

function importTradeBlock(block, source){
  var col = colFinder(block.header);
  var iSym = col('symbol'), iISIN = col('isin'), iDate = col('date');
  var iType = col('type'), iQty = col('qty'), iPrice = col('price'), iAmt = col('amount');
  var iSeg = col('segment'), iProd = col('product'), iChg = col('charges');
  var hints = (block.section && block.section.hints) || {};

  var trades = [], dates = [], skipped = 0;
  block.rows.forEach(function(row){
    if (!row || row.length < 3) return;
    var sym = iSym>=0 ? String(row[iSym]||'').trim() : '';
    if (!sym || /^(total|grand total|sub ?total)\b/i.test(sym)) return;
    var qty = iQty>=0 ? num(row[iQty]) : 0;
    if (!qty){ skipped++; return; }
    var d = iDate>=0 ? toDate(row[iDate]) : null;
    if (!d){ skipped++; return; }
    dates.push(d);

    var typeRaw = iType>=0 ? String(row[iType]||'').trim().toLowerCase() : '';
    var side;
    if (/sell|sale|\bsl\b|redeem|redemption|debit|^s$|short/.test(typeRaw)) side = 'SELL';
    else if (/buy|purchase|^b$|credit|subscri|sip|long/.test(typeRaw)) side = 'BUY';
    else side = qty < 0 ? 'SELL' : 'BUY';

    var price = iPrice>=0 ? num(row[iPrice]) : 0;
    var amt = iAmt>=0 ? Math.abs(num(row[iAmt])) : 0;
    if (!price && amt && qty) price = amt/Math.abs(qty);

    var segRaw = iSeg>=0 ? String(row[iSeg]||'').toUpperCase() : '';
    var prodRaw = iProd>=0 ? String(row[iProd]||'').toUpperCase() : '';
    var segment = hints.segment || (/FO|FUT|OPT|DERIV|NFO|BFO|CDS|MCX/.test(segRaw) ||
                   /\d{2}[A-Z]{3}\d*(CE|PE|FUT)$/i.test(sym) ? 'FO' : 'EQ');
    var intraday = hints.intraday || /MIS|INTRADAY|BO\b|CO\b/.test(prodRaw);

    trades.push({
      symbol: sym,
      isin: iISIN>=0 ? String(row[iISIN]||'').trim().toUpperCase() : '',
      date: d, side: side, qty: Math.abs(qty), price: price,
      amount: amt || Math.abs(qty)*price,
      charges: iChg>=0 ? Math.abs(num(row[iChg])) : 0,
      segment: segment, intraday: !!intraday,
      assetClass: hints.assetClass || null,
      section: block.section ? block.section.label : '', source: source
    });
  });
  return { trades: trades, dates: dates, skipped: skipped, noCharges: iChg < 0, noISIN: iISIN < 0 };
}

function blockKind(block){
  if (block.unrecognised) return 'unknown';
  var col = colFinder(block.header);
  var hasGain = col('stcg') >= 0 || col('ltcg') >= 0 || col('pnl') >= 0;
  var hasPair = col('buyDate') >= 0 && col('sellDate') >= 0;
  var hasSide = col('type') >= 0;
  var hasDate = col('date') >= 0;
  if (hasGain || hasPair) return 'computed';
  if (hasSide && hasDate) return 'tradebook';
  if (hasDate && col('qty') >= 0 && col('price') >= 0) return 'tradebook';
  return 'unknown';
}

/* ============================================================
   Entry point
   ============================================================ */
async function importFile(file, opts){
  opts = opts || {};
  var name = (file.name||'').toLowerCase();
  var ext = name.split('.').pop();
  var sheets = [], text = '';

  if (ext === 'xlsx' || ext === 'xlsm' || ext === 'xls'){
    sheets = await excelSheets(file);
    text = sheets.map(function(s){
      return s.sheet + '\n' + s.rows.slice(0,40).map(function(r){ return r.join(' '); }).join('\n');
    }).join('\n');
  } else if (ext === 'csv' || ext === 'txt'){
    text = await file.text();
    sheets = [{ sheet:'', rows: parseCSV(text) }];
  } else if (ext === 'pdf'){
    if (!opts.pdfRows) throw new Error('PDF rows were not supplied.');
    sheets = [{ sheet:'', rows: opts.pdfRows }];
    text = opts.pdfText || opts.pdfRows.slice(0,80).map(function(r){ return r.join(' '); }).join('\n');
  } else {
    throw new Error('Unsupported file type: .' + ext + '. Use CSV, Excel or PDF.');
  }

  var source = detectSource(text) || opts.source || null;
  var period = detectPeriod(text);

  var allTrades = [], allComputed = [], allDates = [], warnings = [], blocksSeen = [], unknownBlocks = [];

  sheets.forEach(function(sh){
    var blocks = splitBlocks(sh.rows);
    if (!blocks.length) return;
    blocks.forEach(function(b){
      var kind = blockKind(b);
      var tag = (sh.sheet ? sh.sheet + ' · ' : '') + (b.section ? b.section.label : 'table');
      if (kind === 'computed'){
        var c = importComputedBlock(b, source);
        if (c.rows.length){
          allComputed = allComputed.concat(c.rows);
          allDates = allDates.concat(c.dates);
          blocksSeen.push({ tag: tag, kind: 'computed', count: c.rows.length });
          if (c.unknownTerm)
            warnings.push(tag + ': ' + c.unknownTerm + ' row(s) had neither a term column nor both dates, so they were treated as short-term. Check them.');
          return;
        }
      }
      if (kind === 'tradebook' || kind === 'computed'){
        var t = importTradeBlock(b, source);
        if (t.trades.length){
          allTrades = allTrades.concat(t.trades);
          allDates = allDates.concat(t.dates);
          blocksSeen.push({ tag: tag, kind: 'tradebook', count: t.trades.length });
          if (t.noCharges) warnings.push(tag + ': no charges column, so brokerage and STT are not deducted.');
          if (t.noISIN) warnings.push(tag + ': no ISIN column, so scrips are matched by symbol.');
          if (t.skipped) warnings.push(tag + ': ' + t.skipped + ' row(s) had no usable date or quantity.');
          return;
        }
      }
      unknownBlocks.push({ tag: tag, header: b.header, sampleRows: b.rows.slice(0, 4),
                           allRows: b.rows, rowCount: b.rows.length });
    });
  });

  /* period from the rows when the issuer did not state one */
  if (!period && allDates.length){
    var lo = Math.min.apply(null, allDates), hi = Math.max.apply(null, allDates);
    period = { fyStart: fyOf(hi), from: lo, to: hi, how: 'inferred' };
  }

  if (!allTrades.length && !allComputed.length){
    var e = new Error(unknownBlocks.length
      ? 'Found ' + unknownBlocks.length + ' table(s) but could not tell which columns are which. Map them by hand.'
      : 'No table was found in that file. If it came from an RTA, use the detailed or transaction-wise version.');
    e.code = 'NEEDS_MAPPING';
    e.blocks = unknownBlocks;
    e.source = source;
    throw e;
  }

  return {
    source: source, period: period, blocks: blocksSeen, unknownBlocks: unknownBlocks,
    trades: allTrades, computed: allComputed, warnings: warnings,
    dateRange: allDates.length ? { from: Math.min.apply(null, allDates), to: Math.max.apply(null, allDates) } : null
  };
}

/* ============================================================
   Financial-year validation
   ============================================================ */
function validatePeriod(result, targetFyStart){
  var want = { from: Date.UTC(targetFyStart,3,1), to: Date.UTC(targetFyStart+1,2,31) };
  var out = {
    targetFy: fyLabel(targetFyStart), status: 'ok', message: '',
    declared: null, inFy: 0, outOfFy: 0, costBasisRows: 0, otherFys: []
  };

  if (result.period && result.period.how === 'declared'){
    out.declared = result.period.stated;
    if (result.period.fyStart !== targetFyStart){
      out.status = 'wrong-year';
      out.message = 'This file states ' + result.period.stated + ', which is FY ' +
        fyLabel(result.period.fyStart) + '. You are filing for FY ' + fyLabel(targetFyStart) + '.';
      return out;
    }
  }

  /* disposals decide the year. For a tradebook, earlier buys are the cost
     basis and must be kept, so only sells are tested. */
  var disposalDates = [];
  (result.computed||[]).forEach(function(c){ if (c.sellDate) disposalDates.push(c.sellDate); });
  (result.trades||[]).forEach(function(t){
    if (t.side === 'SELL') disposalDates.push(t.date);
    else out.costBasisRows++;
  });

  if (!disposalDates.length){
    out.status = result.trades.length ? 'cost-only' : 'unknown';
    out.message = result.trades.length
      ? 'No sales in this file — only purchases. Kept as cost basis for matching, which is exactly what an earlier year\'s tradebook is for.'
      : 'No dates found, so the year could not be checked. Look at the figures before you apply them.';
    return out;
  }

  var tally = {};
  disposalDates.forEach(function(d){
    if (d >= want.from && d <= want.to) out.inFy++;
    else { out.outOfFy++; var f = fyOf(d); tally[f] = (tally[f]||0)+1; }
  });
  out.otherFys = Object.keys(tally).map(function(k){ return { fy: fyLabel(+k), count: tally[k] }; })
                        .sort(function(a,b){ return b.count-a.count; });

  if (out.inFy === 0){
    out.status = 'wrong-year';
    out.message = 'Every sale in this file falls outside FY ' + fyLabel(targetFyStart) +
      '. The sales are in ' + out.otherFys.map(function(f){ return 'FY ' + f.fy + ' (' + f.count + ')'; }).join(', ') + '.';
  } else if (out.outOfFy > 0){
    out.status = 'partial';
    out.message = out.inFy + ' sale' + (out.inFy===1?'':'s') + ' fall in FY ' + fyLabel(targetFyStart) +
      ' and ' + out.outOfFy + ' outside it (' +
      out.otherFys.map(function(f){ return 'FY ' + f.fy + ': ' + f.count; }).join(', ') +
      '). Only this year\'s are counted; the rest still serve as cost basis.';
  } else {
    out.status = 'ok';
    out.message = 'All ' + out.inFy + ' sale' + (out.inFy===1?'':'s') + ' fall in FY ' + fyLabel(targetFyStart) + '.' +
      (out.costBasisRows ? ' ' + out.costBasisRows + ' purchase row(s) kept as cost basis.' : '');
  }
  return out;
}

/* Apply a manual column mapping to a block the parser could not read. */
function importWithMapping(block, mapping, source, kindWanted){
  var header = block.header.slice();
  /* rewrite the header so the normal synonym path finds the chosen columns */
  Object.keys(mapping).forEach(function(field){
    var idx = mapping[field];
    if (idx >= 0 && idx < header.length) header[idx] = (SYN[field] && SYN[field][0]) || field;
  });
  var b = { header: header, rows: block.sampleRowsAll || block.rows, section: block.section || null };
  return kindWanted === 'computed' ? importComputedBlock(b, source) : importTradeBlock(b, source);
}

return {
  importFile: importFile, validatePeriod: validatePeriod, importWithMapping: importWithMapping,
  splitBlocks: splitBlocks, blockKind: blockKind, detectSource: detectSource, detectSection: detectSection,
  detectPeriod: detectPeriod, parseCSV: parseCSV, excelSheets: excelSheets, loadXLSX: loadXLSX,
  colFinder: colFinder, SYN: SYN, num: num, toDate: toDate, fmtD: fmtD, fyLabel: fyLabel, fyOf: fyOf
};
});
