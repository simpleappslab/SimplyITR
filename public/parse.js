/* ============================================================
   parse.js — best-effort document extraction, entirely in-browser.
   Nothing is uploaded anywhere. Every extracted value is marked
   with a confidence and stays editable in the review screen.
   ============================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DocParse = factory();
})(typeof self !== 'undefined' ? self : this, function () {
'use strict';

/* pdf.js is vendored locally so the app works with no network at all and no
   third-party request is ever made while reading your documents. */
var PDFJS_SRC = 'vendor/pdf.min.js';
var PDFJS_WORKER = 'vendor/pdf.worker.min.js';
var pdfjsReady = null;

function loadPdfJs(){
  if (pdfjsReady) return pdfjsReady;
  pdfjsReady = new Promise(function(resolve, reject){
    if (window.pdfjsLib){ window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER; return resolve(window.pdfjsLib); }
    var s = document.createElement('script');
    s.src = PDFJS_SRC;
    s.onload = function(){
      if (!window.pdfjsLib) return reject(new Error('pdf.js failed to initialise'));
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS_WORKER;
      resolve(window.pdfjsLib);
    };
    s.onerror = function(){ reject(new Error('The PDF reader could not start. Reload the app, or enter the figures by hand.')); };
    document.head.appendChild(s);
  });
  return pdfjsReady;
}

/* ---------- numeric helpers ---------- */
function num(s){
  if (s == null) return 0;
  var t = String(s).replace(/[₹,\s]/g,'').replace(/\(([\d.]+)\)/,'-$1');
  var v = parseFloat(t);
  return (isNaN(v)||!isFinite(v)) ? 0 : v;
}
/* Indian-format money token */
var MONEY = '([\\d,]+(?:\\.\\d{1,2})?)';

/* A money token is: has 2 decimals, or has a thousands comma, or is 4+ digits.
   That rules out section numbers like 80C, 17(1) and 16(ia) being read as amounts. */
var MONEY_TOKEN = /(?:\d{1,3}(?:,\d{2,3})+(?:\.\d{1,2})?|\d+\.\d{1,2}|\d{4,})/g;

function moneyTokens(line){
  var out = [], m;
  MONEY_TOKEN.lastIndex = 0;
  while ((m = MONEY_TOKEN.exec(line))) out.push(num(m[0]));
  return out;
}

/* Find the line matching `label`, then take a money token from it.
   `which` is 'last' (default) or 'first'. If the line carries none, look at the
   next non-empty line, which is how several payroll layouts wrap. */
function lineAmount(lines, label, which, lookahead){
  for (var i=0;i<lines.length;i++){
    if (!label.test(lines[i])) continue;
    var after = lines[i].slice(lines[i].search(label) + (lines[i].match(label)||[''])[0].length);
    var toks = moneyTokens(after);
    if (!toks.length) toks = moneyTokens(lines[i]);
    if (toks.length) return which === 'first' ? toks[0] : toks[toks.length-1];
    if (lookahead !== false){
      for (var j=i+1; j<Math.min(i+3, lines.length); j++){
        var t2 = moneyTokens(lines[j]);
        if (t2.length) return which === 'first' ? t2[0] : t2[t2.length-1];
      }
    }
  }
  return null;
}

function findAmount(text, patterns){
  for (var i=0;i<patterns.length;i++){
    var m = text.match(patterns[i]);
    if (m){ for (var g=1; g<m.length; g++){ if (m[g] != null && /\d/.test(m[g])) return num(m[g]); } }
  }
  return null;
}

/* ============================================================
   PDF → text
   ============================================================ */
async function pdfToText(file, password){
  var pdfjsLib = await loadPdfJs();
  var buf = await file.arrayBuffer();
  var task = pdfjsLib.getDocument({ data: buf, password: password || undefined });
  var doc;
  try { doc = await task.promise; }
  catch (e){
    if (e && (e.name === 'PasswordException' || /password/i.test(e.message||''))){
      var err = new Error('PASSWORD_REQUIRED'); err.code = 'PASSWORD_REQUIRED'; throw err;
    }
    throw e;
  }
  var out = [];
  for (var p=1; p<=doc.numPages; p++){
    var page = await doc.getPage(p);
    var tc = await page.getTextContent();
    // Reconstruct lines using the y coordinate so labels stay with their amounts
    var lines = {};
    tc.items.forEach(function(it){
      var y = Math.round(it.transform[5]);
      (lines[y] = lines[y] || []).push({ x: it.transform[4], s: it.str });
    });
    Object.keys(lines).sort(function(a,b){ return b-a; }).forEach(function(y){
      out.push(lines[y].sort(function(a,b){return a.x-b.x;}).map(function(o){return o.s;}).join(' '));
    });
  }
  return out.join('\n');
}

/* ------------------------------------------------------------
   pdfToRows — column-aware table extraction.

   pdfToText is fine for Form 16, where labels and values sit on
   one line. Broker and RTA statements are tables, and joining a
   line with single spaces destroys the column boundaries. Here
   each page is grouped into lines by y, and each line is split
   into cells wherever the horizontal gap between two text runs
   is wider than the text's own character width. That recovers
   the columns for almost any machine-generated PDF.
   ------------------------------------------------------------ */
async function pdfToRows(file, password){
  var pdfjsLib = await loadPdfJs();
  var buf = await file.arrayBuffer();
  var task = pdfjsLib.getDocument({ data: buf, password: password || undefined });
  var doc;
  try { doc = await task.promise; }
  catch (e){
    if (e && (e.name === 'PasswordException' || /password/i.test(e.message||''))){
      var err = new Error('PASSWORD_REQUIRED'); err.code = 'PASSWORD_REQUIRED'; throw err;
    }
    throw e;
  }

  var rows = [], plain = [];
  for (var p = 1; p <= doc.numPages; p++){
    var page = await doc.getPage(p);
    var tc = await page.getTextContent();
    var items = tc.items.filter(function(it){ return String(it.str).trim() !== ''; })
      .map(function(it){
        return { s: it.str, x: it.transform[4], y: it.transform[5],
                 w: it.width || (String(it.str).length * 4),
                 h: Math.abs(it.transform[3]) || 10 };
      });
    if (!items.length) continue;

    /* group into lines: same y within half a line height */
    items.sort(function(a,b){ return b.y - a.y || a.x - b.x; });
    var lines = [], cur = null;
    items.forEach(function(it){
      var tol = Math.max(2, it.h * 0.5);
      if (!cur || Math.abs(cur.y - it.y) > tol){ cur = { y: it.y, items: [it] }; lines.push(cur); }
      else cur.items.push(it);
    });

    lines.forEach(function(ln){
      ln.items.sort(function(a,b){ return a.x - b.x; });
      /* a gap wider than roughly one character of the surrounding text
         separates columns; anything narrower is a word space */
      var cells = [], buf2 = '', prevEnd = null, prevH = 10;
      ln.items.forEach(function(it){
        var charW = it.w / Math.max(1, String(it.s).length);
        var gapLimit = Math.max(charW * 1.6, prevH * 0.55, 4);
        if (prevEnd != null && (it.x - prevEnd) > gapLimit){
          cells.push(buf2.trim()); buf2 = '';
        } else if (buf2 && prevEnd != null && (it.x - prevEnd) > charW * 0.25){
          buf2 += ' ';
        }
        buf2 += it.s;
        prevEnd = it.x + it.w; prevH = it.h;
      });
      if (buf2.trim()) cells.push(buf2.trim());
      if (cells.length){
        rows.push(cells);
        plain.push(cells.join(' '));
      }
    });
  }
  return { rows: rows, text: plain.join('\n'), pages: doc.numPages };
}

/* ============================================================
   FORM 16
   ============================================================ */
function parseForm16Text(text){
  var t = text.replace(/\u00a0/g,' ').replace(/[ \t]+/g,' ');
  var lines = t.split('\n').map(function(x){ return x.trim(); }).filter(Boolean);
  var f = { source:'Form 16', confidence:{}, deductions:{} };
  var A = function(label, which){ return lineAmount(lines, label, which); };

  /* identifiers */
  var panM = t.match(/\b[A-Z]{5}\d{4}[A-Z]\b/g) || [];
  var tanM = t.match(/\b[A-Z]{4}\d{5}[A-Z]\b/g) || [];
  var panEmp = t.match(/PAN of the (?:Employee|Deductee)[^A-Z]{0,20}([A-Z]{5}\d{4}[A-Z])/i);
  f.employeePAN  = panEmp ? panEmp[1] : (panM.length ? panM[panM.length-1] : '');
  f.deductorTAN  = tanM.length ? tanM[0] : '';
  var empRe = /Name and address of the (?:Employer|Deductor)\s*[:\-]?\s*/i;
  var empIdx = lines.findIndex(function(l){ return empRe.test(l); });
  f.employerName = '';
  if (empIdx >= 0){
    var rest = lines[empIdx].replace(empRe, '').trim();
    /* the name sits either on the same line after the label, or on the next one */
    f.employerName = (rest.length > 3 ? rest : (lines[empIdx+1] || '')).slice(0,80).trim();
  }
  if (!f.employerName){
    var em = t.match(/Employer[^\n]{0,20}Name[^\n]{0,10}[:\-]?\s*([A-Za-z0-9&.,\- ]{4,60})/i);
    f.employerName = em ? em[1].trim() : '';
  }

  /* salary */
  f.salary17_1       = A(/section 17\s*\(1\)/i);
  f.perquisites17_2  = A(/section 17\s*\(2\)/i);
  f.profitsInLieu17_3= A(/section 17\s*\(3\)/i);
  f.grossSalary      = A(/\(d\)\s*Total\b/i) || A(/Gross Salary/i) ||
                       ((f.salary17_1||0) + (f.perquisites17_2||0) + (f.profitsInLieu17_3||0)) || null;

  /* exemptions u/s 10 */
  f.hraExemption = A(/House rent allowance under section 10\s*\(13A\)/i);
  f.ltaExemption = A(/(?:Travel concession or assistance|section 10\s*\(5\))/i);
  f.exemptAllowances = A(/Total amount of exemption claimed under section 10/i) ||
                       A(/exemption claimed under section 10/i);

  /* section 16 */
  f.standardDeduction      = A(/Standard deduction under section 16\s*\(ia\)/i);
  f.entertainmentAllowance = A(/Entertainment allowance under section 16\s*\(ii\)/i);
  f.professionalTax        = A(/Tax on employment under section 16\s*\(iii\)/i);

  /* totals */
  f.incomeChargeableSalaries = A(/Income chargeable under the head/i);
  f.otherIncomeReported      = A(/Total amount of other income reported/i);
  f.houseLossReported        = A(/Income \(or admissible loss\) from house property/i);
  f.grossTotalIncome         = A(/Gross total income/i);
  f.totalDeductionsVIA       = A(/Aggregate of deductible amount under Chapter VI/i);
  f.totalIncome              = A(/Total taxable income/i);
  f.taxOnTotalIncome         = A(/Tax on total income/i);
  f.rebate87A                = A(/Rebate under section 87A/i);
  f.cess                     = A(/Health and education cess/i);
  f.totalTaxDeducted         = A(/Total amount of tax deducted at source/i) ||
                               A(/Net tax payable/i);

  /* Chapter VI-A: match the section label at the end of the text part of a line */
  var viaPatterns = {
    s80CCD1B: /80\s*CCD\s*\(?\s*1B\s*\)?/i,
    s80CCD2:  /80\s*CCD\s*\(?\s*2\s*\)?/i,
    s80CCD1:  /80\s*CCD\s*\(?\s*1\s*\)?(?!\s*B)/i,
    s80CCC:   /\b80\s*CCC\b/i,
    s80C:     /\b80\s*C\b(?!\s*C)/i,
    s80DDB:   /\b80\s*DDB\b/i,
    s80DD:    /\b80\s*DD\b(?!B)/i,
    s80D:     /\b80\s*D\b(?!D)/i,
    s80EEB:   /\b80\s*EEB\b/i,
    s80EEA:   /\b80\s*EEA\b/i,
    s80EE:    /\b80\s*EE\b(?![AB])/i,
    s80E:     /\b80\s*E\b(?!E)/i,
    s80GGC:   /\b80\s*GGC\b/i,
    s80GGA:   /\b80\s*GGA\b/i,
    s80GG:    /\b80\s*GG\b(?![AC])/i,
    s80G:     /\b80\s*G\b(?!G)/i,
    s80TTB:   /\b80\s*TTB\b/i,
    s80TTA:   /\b80\s*TTA\b/i,
    s80U:     /\b80\s*U\b/i
  };
  lines.forEach(function(line){
    if (!/\b80\s*[A-Z]/i.test(line)) return;
    var toks = moneyTokens(line);
    if (!toks.length) return;
    /* the Form 16 Part B layout prints "gross amount" then "deductible amount";
       the deductible amount is the one that counts, and it is the last token */
    var amt = toks[toks.length-1];
    if (!amt) return;
    for (var k in viaPatterns){
      if (viaPatterns[k].test(line)){
        f.deductions[k] = Math.max(f.deductions[k]||0, amt);
        break;                                   /* most specific pattern wins */
      }
    }
  });

  /* Employee's provident fund contribution, which payroll annexures and some
     Part B layouts print on its own line. The employer's share is not 80C. */
  f.epf = null;
  for (var li = 0; li < lines.length; li++){
    var L1 = lines[li];
    if (!/provident\s+fund|\b(?:E|V)?PF\b/i.test(L1)) continue;
    if (/employer|admin|EDLI|pension fund|80\s*CCD|interest/i.test(L1)) continue;
    var pt = moneyTokens(L1);
    if (pt.length && pt[pt.length-1] > 0){ f.epf = Math.max(f.epf || 0, pt[pt.length-1]); }  /* a total line repeats the monthly ones */
  }

  if (/115BAC/i.test(t)) f.regimeHint = /opt(?:ing|ed)?\s+out|old\s+tax\s+regime/i.test(t) ? 'old' : 'new';

  f.tdsQuarters = [];
  var qre = /\b(Q[1-4])\b[^\n]{0,140}/gi, qm;
  while ((qm = qre.exec(t))){
    var tk = moneyTokens(qm[0]);
    if (tk.length >= 2) f.tdsQuarters.push({ quarter:qm[1], amountPaid:tk[0], taxDeposited:tk[tk.length-1] });
  }

  Object.keys(f).forEach(function(k){ if (typeof f[k] === 'number') f.confidence[k] = 'parsed'; });
  f.textLength = t.length;
  return f;
}

/* ============================================================
   AIS / TIS
   The portal offers AIS as PDF (password = PAN in lower case + DDMMYYYY
   date of birth) and as JSON. Both handled; CSV too.
   ============================================================ */
function parseAISJson(obj){
  var out = { source:'AIS (JSON)', salary:0, interestSavings:0, interestDeposits:0,
              dividend:0, rent:0, tdsTotal:0, tcsTotal:0, advanceTax:0, selfAssessmentTax:0,
              securitiesSale:0, mutualFundSale:0, propertySale:0, foreignRemittance:0,
              gstTurnover:0, lines:[] };

  function walk(node){
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) return node.forEach(walk);
    var desc = node.infoDescription || node.INFO_DESC || node.description ||
               node.informationDescription || node.infoDesc || node.head || '';
    var val  = node.infoValue != null ? node.infoValue :
               node.amount != null ? node.amount :
               node.INFO_VALUE != null ? node.INFO_VALUE :
               node.value != null ? node.value :
               node.amtValue != null ? node.amtValue : null;
    if (desc && val != null && !isNaN(num(val))){
      var amt = num(val);
      out.lines.push({ description: String(desc), amount: amt,
                       source: node.sourceName || node.deductorName || node.payerName || '' });
      classifyAISLine(out, String(desc), amt);
    }
    Object.keys(node).forEach(function(k){ walk(node[k]); });
  }
  walk(obj);
  return out;
}

function classifyAISLine(out, desc, amt){
  var d = desc.toLowerCase();
  if (/salary/.test(d))                                   out.salary += amt;
  else if (/savings\s*(bank)?\s*(account)?\s*interest|interest from savings/.test(d)) out.interestSavings += amt;
  else if (/interest from (deposit|term deposit)|interest on (deposit|fd)|time deposit/.test(d)) out.interestDeposits += amt;
  else if (/interest/.test(d) && !/tds|tax/.test(d))      out.interestDeposits += amt;
  else if (/dividend/.test(d))                            out.dividend += amt;
  else if (/rent/.test(d))                                out.rent += amt;
  else if (/sale of securities|off market|sale of equity|purchase and sale of securit/.test(d)) out.securitiesSale += amt;
  else if (/mutual fund/.test(d))                         out.mutualFundSale += amt;
  else if (/immovable property/.test(d))                  out.propertySale += amt;
  else if (/outward foreign remittance/.test(d))          out.foreignRemittance += amt;
  else if (/gst turnover|turnover.*gstr/.test(d))         out.gstTurnover += amt;
  if (/tax deducted|tds/.test(d))                         out.tdsTotal += amt;
  if (/tax collected|tcs/.test(d))                        out.tcsTotal += amt;
  if (/advance tax/.test(d))                              out.advanceTax += amt;
  if (/self[- ]assessment/.test(d))                       out.selfAssessmentTax += amt;
}

function parseAISText(text){
  var out = { source:'AIS (PDF)', salary:0, interestSavings:0, interestDeposits:0, dividend:0,
              rent:0, tdsTotal:0, tcsTotal:0, advanceTax:0, selfAssessmentTax:0,
              securitiesSale:0, mutualFundSale:0, propertySale:0, lines:[] };
  text.split('\n').forEach(function(line){
    var m = line.match(new RegExp('^(.{6,90}?)\\s+'+MONEY+'\\s*$'));
    if (!m) return;
    var desc = m[1].trim(), amt = num(m[2]);
    if (!amt) return;
    out.lines.push({ description: desc, amount: amt, source:'' });
    classifyAISLine(out, desc, amt);
  });
  return out;
}

/* ============================================================
   PRE-FILLED DATA (e-File > Income Tax Returns > Download Pre-filled
   Data, the JSON the offline utility imports).
   The department does not publish this file's layout as a stable
   spec, and its key names follow the ITR schema in either case
   (PersonalInfo or personalInfo). So the reader walks the whole
   object and matches keys case-insensitively. Everything it finds
   lands in editable fields tagged "Pre-filled".
   ============================================================ */
var OS_NATURE = { SAV:'savingsInterest', IFD:'depositInterest', TAX:'other', FAP:'familyPension',
                  DIV:'dividend', '10(11)(iP)':'other', '10(11)(iiP)':'other', '10(12)(iP)':'other',
                  '10(12)(iiP)':'other', OTH:'other' };

function lowerKeys(o){
  var m = {};
  Object.keys(o).forEach(function(k){ m[k.toLowerCase()] = k; });
  return function(k){ return m[k] != null ? o[m[k]] : undefined; };
}
function isoDate(v){
  if (!v) return '';
  var s = String(v).trim(), m;
  if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})/))) return m[1]+'-'+m[2]+'-'+m[3];
  if ((m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{4})$/))) return m[3]+'-'+('0'+m[2]).slice(-2)+'-'+('0'+m[1]).slice(-2);
  return '';
}

function looksLikePrefill(obj){
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
  var keys = JSON.stringify(Object.keys(obj)).toLowerCase();
  if (/assessmentyear/.test(keys) && obj.personal) return false;              /* our own saved draft */
  var deep = JSON.stringify(obj).slice(0, 400000).toLowerCase();
  var hasPerson = /"personalinfo"|"assesseename"/.test(deep);
  var hasPortal = /"tdsonsalar|"tdsonoththansal|"bankaccountdtls"|"addtnlbankdetails"|"taxpayment|"scheduletcs|"othersinc"/.test(deep);
  return hasPerson && hasPortal;
}

function parsePrefillJson(obj, fyStartYear){
  var out = { source:'Pre-filled data', personal:{}, banks:[], employers:[], deductors:[], challans:[],
              tdsSalary:0, tdsOther:0, tcs:0, advanceTax:0, selfAssessmentTax:0,
              otherSources:{ savingsInterest:0, depositInterest:0, dividend:0, familyPension:0, other:0 },
              assessmentYear:'', found:[] };
  var name = {};
  function seen(k){ if (out.found.indexOf(k) < 0) out.found.push(k); }

  function walk(node, path){
    if (Array.isArray(node)) return node.forEach(function(x){ walk(x, path); });
    if (!node || typeof node !== 'object') return;
    var g = lowerKeys(node), p = path.join('.');
    var inDeductor = /employer|deductor|collect|tds|tcs/.test(p);

    /* identity */
    var pan = g('pan');
    if (!out.personal.pan && typeof pan === 'string' && /^[A-Z]{5}\d{4}[A-Z]$/.test(pan) && !inDeductor){ out.personal.pan = pan; seen('PAN'); }
    ['firstname','middlename','surnameororgname'].forEach(function(k){
      if (typeof g(k) === 'string' && !name[k] && !inDeductor) name[k] = g(k).trim();
    });
    var dob = g('dob') || g('dateofbirth');
    if (!out.personal.dob && dob && isoDate(dob)){ out.personal.dob = isoDate(dob); seen('date of birth'); }
    var email = g('emailaddress') || g('emailid');
    if (!out.personal.email && typeof email === 'string' && /@/.test(email)){ out.personal.email = email; seen('email'); }
    var mob = g('mobileno') || g('mobilenumber');
    if (!out.personal.mobile && mob != null && /^\d{10}$/.test(String(mob))){ out.personal.mobile = String(mob); seen('mobile'); }
    var aad = g('aadhaarcardno') || g('aadhaarno');
    if (!out.personal.aadhaar && aad != null && /^\d{12}$/.test(String(aad).replace(/\s/g,''))) out.personal.aadhaar = String(aad).replace(/\s/g,'');
    if (!out.personal.city && (g('cityortownordistrict') || g('residenceno')) && !inDeductor){
      var line1 = [g('residenceno'), g('residencename'), g('roadorstreet')].filter(Boolean).join(', ');
      out.personal.addressLine1 = line1;
      out.personal.locality = g('localityorarea') || '';
      out.personal.city = g('cityortownordistrict') || '';
      var sc = g('statecode'); if (sc != null) out.personal.stateCode = ('0' + String(sc)).slice(-2);
      var pin = g('pincode'); if (pin != null) out.personal.pincode = String(pin);
      seen('address');
    }
    var ay = g('assessmentyear');
    if (!out.assessmentYear && ay != null && /^\d{4}$/.test(String(ay))){
      var y = +ay; out.assessmentYear = y + '-' + String(y + 1).slice(2);
    }

    /* bank accounts */
    var ifsc = g('ifsccode') || g('ifsc');
    if (typeof ifsc === 'string' && /^[A-Z]{4}0[A-Z0-9]{6}$/i.test(ifsc)){
      var acc = String(g('bankaccountno') || g('accountno') || '');
      if (!out.banks.some(function(b){ return b.ifsc === ifsc && b.accountNo === acc; })){
        out.banks.push({ ifsc: ifsc.toUpperCase(), accountNo: acc, bankName: String(g('bankname') || ''),
                         accountType: String(g('accounttype') || 'SB'), refund: /true|y/i.test(String(g('useforrefund') || '')) });
        seen('bank account');
      }
    }

    /* TDS on salary: one entry per employer */
    if (g('totaltdssal') != null){
      var emp = g('employerordeductororcollectdetl') || {}, ge = lowerKeys(emp);
      var tds = num(g('totaltdssal'));
      out.employers.push({ tan: ge('tan') || '', name: ge('employerordeductororcollectername') || '',
                           salary: num(g('incchrgsal')), tds: tds });
      out.tdsSalary += tds; seen('TDS on salary');
      return;
    }
    /* TDS on other income: count what is claimed this year */
    var claim = g('claimouttottdsonamtpaid'), tot = g('tottdsonamtpaid');
    if ((claim != null || tot != null) && g('totaltdssal') == null){
      var t2 = num(claim != null ? claim : tot);
      out.tdsOther += t2;
      out.deductors.push({ tan: g('tanofdeductor') || (lowerKeys(g('employerordeductororcollectdetl') || {})('tan')) || '',
                           amountPaid: num(g('amtpaid') || g('grossamount')), tds: t2 });
      seen('TDS on other income');
      return;
    }
    /* TCS */
    var tcs = g('amttcsclaimedthisyear') != null ? g('amttcsclaimedthisyear') : g('totaltcs');
    if (tcs != null && /tcs/.test(p + ' ' + Object.keys(node).join(' ').toLowerCase())){
      out.tcs += num(tcs); seen('TCS'); return;
    }
    /* challans: advance tax before 1 April of the assessment year, self-assessment after */
    if (g('bsrcode') != null && (g('amt') != null || g('amount') != null)){
      var d = isoDate(g('datedep') || g('dateofdeposit')), amt = num(g('amt') != null ? g('amt') : g('amount'));
      var aprilAY = fyStartYear != null ? (fyStartYear + 1) + '-04-01' : null;
      var kind = (aprilAY && d && d >= aprilAY) ? 'self-assessment' : 'advance';
      out.challans.push({ bsr: String(g('bsrcode')), date: d, serial: String(g('srlnoofchaln') || ''), amount: amt, kind: kind });
      if (kind === 'advance') out.advanceTax += amt; else out.selfAssessmentTax += amt;
      seen('tax paid by challan');
      return;
    }
    /* other sources, as ITR-1 codes them: SAV, IFD, DIV, FAP, TAX ... */
    var nature = g('othsrcnaturedesc');
    if (nature != null){
      var key = OS_NATURE[String(nature)] || 'other';
      out.otherSources[key] += num(g('othsrcothamount') != null ? g('othsrcothamount') : g('amount'));
      seen('interest and other income');
      return;
    }
    Object.keys(node).forEach(function(k){ walk(node[k], path.concat(k.toLowerCase())); });
  }
  walk(obj, []);
  var nm = [name.firstname, name.middlename, name.surnameororgname].filter(Boolean);
  if (nm.length){ out.personal.name = nm.join(' '); seen('name'); }
  ['tdsSalary','tdsOther','tcs','advanceTax','selfAssessmentTax'].forEach(function(k){ out[k] = Math.round(out[k]); });
  return out;
}

/* ============================================================
   26AS (text / CSV)
   ============================================================ */
function parse26ASText(text){
  var out = { source:'Form 26AS', tdsSalary:0, tdsOther:0, tcs:0, advanceTax:0,
              selfAssessmentTax:0, rows:[] };
  var lines = text.split('\n');
  var section = '';
  lines.forEach(function(line){
    var l = line.trim();
    if (/^PART\s*[-\s]*I\b|Details of Tax Deducted at Source\s*$/i.test(l)) section = 'TDS';
    else if (/^PART\s*[-\s]*II|194N/i.test(l)) section = 'TDS_OTHER';
    else if (/Tax Collected at Source/i.test(l)) section = 'TCS';
    else if (/Details of Tax Paid \(other than TDS/i.test(l)) section = 'CHALLAN';
    var tan = l.match(/\b([A-Z]{4}\d{5}[A-Z])\b/);
    var amts = l.match(/[\d,]+\.\d{2}/g);
    if (amts && amts.length >= 2){
      var deposited = num(amts[amts.length-1]);
      var paid = num(amts[0]);
      var sec = (l.match(/\b19[2-9][A-Z]{0,2}\b|\b206C[A-Z]?\b/) || [''])[0];
      out.rows.push({ section: section, tan: tan?tan[1]:'', taxSection: sec,
                      amountPaid: paid, taxDeposited: deposited, line: l.slice(0,140) });
      if (section === 'CHALLAN'){
        if (/advance/i.test(l)) out.advanceTax += deposited;
        else out.selfAssessmentTax += deposited;
      } else if (section === 'TCS' || /206C/.test(sec)) out.tcs += deposited;
      else if (/^192/.test(sec)) out.tdsSalary += deposited;
      else out.tdsOther += deposited;
    }
  });
  return out;
}

/* ============================================================
   Capital gains CSV (broker statements — generic column mapping)
   ============================================================ */
function parseCSV(text){
  var rows = [], cur = [], field = '', inQ = false;
  for (var i=0;i<text.length;i++){
    var c = text[i];
    if (inQ){
      if (c === '"' && text[i+1] === '"'){ field += '"'; i++; }
      else if (c === '"') inQ = false;
      else field += c;
    } else if (c === '"') inQ = true;
    else if (c === ','){ cur.push(field); field=''; }
    else if (c === '\n'){ cur.push(field); rows.push(cur); cur=[]; field=''; }
    else if (c !== '\r') field += c;
  }
  if (field || cur.length){ cur.push(field); rows.push(cur); }
  return rows.filter(function(r){ return r.some(function(c){ return String(c).trim() !== ''; }); });
}

var CUTOFF = new Date('2024-07-23T00:00:00Z');

function parseCapitalGainsCSV(text){
  var rows = parseCSV(text);
  if (!rows.length) return null;
  // find the header row — the first row with 3+ recognisable column names
  var hdrIdx = -1, hdr = null;
  for (var i=0;i<Math.min(rows.length, 25);i++){
    var joined = rows[i].join('|').toLowerCase();
    var hits = ['sale','sell','buy','purchase','quantity','qty','isin','symbol','gain','profit','date','acquisition','proceeds']
               .filter(function(k){ return joined.indexOf(k) >= 0; }).length;
    if (hits >= 3){ hdrIdx = i; hdr = rows[i].map(function(h){return String(h).trim().toLowerCase();}); break; }
  }
  if (hdrIdx === -1) return null;

  function col(){ for (var a=0;a<arguments.length;a++){
      var want = arguments[a];
      for (var j=0;j<hdr.length;j++) if (hdr[j].indexOf(want) >= 0) return j;
    } return -1; }

  var iName  = col('security','scrip','symbol','name','instrument','fund');
  var iISIN  = col('isin');
  var iQty   = col('quantity','qty','units');
  var iBuyD  = col('buy date','purchase date','acquisition date','date of acquisition','buy_date');
  var iSellD = col('sell date','sale date','date of sale','exit date','sell_date','date of transfer');
  var iBuyV  = col('buy value','purchase value','cost','acquisition value','buy amount');
  var iSellV = col('sell value','sale value','proceeds','sale amount','consideration');
  var iGain  = col('gain','profit','p&l','pnl');
  var iType  = col('type','term','holding','stcg','ltcg','category');

  var txns = [], totals = {
    stcg111A_post23Jul2024:0, stcg111A_pre23Jul2024:0,
    ltcg112A_post23Jul2024:0, ltcg112A_pre23Jul2024:0,
    stcgOtherSlabRate:0, ltcg112_at125:0, unclassified:0
  };

  for (var r=hdrIdx+1; r<rows.length; r++){
    var row = rows[r];
    if (!row || row.length < 2) continue;
    var sellDStr = iSellD>=0 ? row[iSellD] : '';
    var buyDStr  = iBuyD>=0 ? row[iBuyD] : '';
    var sellD = parseDate(sellDStr), buyD = parseDate(buyDStr);
    var sellV = iSellV>=0 ? num(row[iSellV]) : 0;
    var buyV  = iBuyV>=0 ? num(row[iBuyV]) : 0;
    var gain  = iGain>=0 ? num(row[iGain]) : (sellV - buyV);
    if (!gain && !sellV) continue;

    var typeStr = iType>=0 ? String(row[iType]).toLowerCase() : '';
    var isLong = /long|ltcg/.test(typeStr);
    if (!typeStr && buyD && sellD){
      var months = (sellD - buyD) / (1000*60*60*24*30.44);
      isLong = months > 12;
    }
    var post = sellD ? (sellD >= CUTOFF) : true;
    var t = { name: iName>=0?row[iName]:'', isin: iISIN>=0?row[iISIN]:'',
              qty: iQty>=0?num(row[iQty]):0, buyDate: buyDStr, sellDate: sellDStr,
              buyValue: buyV, sellValue: sellV, gain: gain,
              term: isLong?'LTCG':'STCG', postCutoff: post, bucket:'' };

    if (isLong) t.bucket = post ? 'ltcg112A_post23Jul2024' : 'ltcg112A_pre23Jul2024';
    else        t.bucket = post ? 'stcg111A_post23Jul2024' : 'stcg111A_pre23Jul2024';
    totals[t.bucket] += gain;
    txns.push(t);
  }
  Object.keys(totals).forEach(function(k){ totals[k] = Math.round(totals[k]*100)/100; });
  return { source:'Capital gains CSV', transactions: txns, totals: totals,
           note:'Gains are bucketed by sale date against the 23-Jul-2024 cut-off and by holding period. Debt mutual funds, unlisted shares and property are NOT auto-detected — move those to the slab-rate or s.112 rows yourself.' };
}

function parseDate(s){
  if (!s) return null;
  s = String(s).trim();
  var m;
  if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})/)))       return new Date(Date.UTC(+m[1], +m[2]-1, +m[3]));
  if ((m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/))) return new Date(Date.UTC(+m[3], +m[2]-1, +m[1]));
  if ((m = s.match(/^(\d{1,2})[\-\s]([A-Za-z]{3})[\-\s](\d{2,4})/))){
    var mon = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec']
              .indexOf(m[2].toLowerCase());
    var yr = +m[3]; if (yr < 100) yr += 2000;
    if (mon >= 0) return new Date(Date.UTC(yr, mon, +m[1]));
  }
  var d = new Date(s);
  return isNaN(d.getTime()) ? null : d;
}

return {
  loadPdfJs: loadPdfJs,
  pdfToText: pdfToText,
  pdfToRows: pdfToRows,
  parseForm16Text: parseForm16Text,
  parseAISJson: parseAISJson,
  parseAISText: parseAISText,
  parsePrefillJson: parsePrefillJson,
  looksLikePrefill: looksLikePrefill,
  parse26ASText: parse26ASText,
  parseCapitalGainsCSV: parseCapitalGainsCSV,
  parseCSV: parseCSV,
  num: num
};
});
