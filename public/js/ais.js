// Best-effort reader for files downloaded from the income-tax portal:
//   - Pre-filled data JSON (e-File > Income Tax Returns > Download Pre-Filled Data)
//   - AIS JSON (AIS > Annual Information Statement > Download JSON)
// The formats are not published as a stable spec, so this walks the JSON and
// matches on key names and descriptions. Everything it finds is shown to the
// user for review before it is used.

const num = (v) => {
  if (v == null || v === '') return null;
  const x = Number(String(v).replace(/[,₹\s]/g, ''));
  return Number.isFinite(x) ? x : null;
};

const AMOUNT_KEYS = /^(amount|amt|amountpaid|amountcredited|amountpaidcredited|totalamount|totalvalue|value|incomeamount|interestamount|dividendamount|salesconsideration|saleconsideration|totalsaleprice|grossamount|reportedvalue|processedvalue|amountofincome)$/i;
const TDS_KEYS = /^(taxdeducted|tdsamount|tds|taxdeductedamount|amountoftaxdeducted|totaltaxdeducted|taxdeposited|tdsdeposited)$/i;

function classify(text) {
  const t = text.toLowerCase();
  if (/tds-?192\b|\bsalary\b/.test(t) && !/arrear relief/.test(t)) return 'salary';
  if (/savings? (bank|account)|interest from savings|sft-?016\(?sb|80tta/.test(t)) return 'savingsInterest';
  if (/interest from deposit|time deposit|term deposit|fixed deposit|recurring deposit|sft-?005|tds-?194a\b|interest (other than|on) (securities|deposit)|interest income/.test(t)) return 'fdInterest';
  if (/dividend|sft-?015|tds-?194\b(?!a)/.test(t)) return 'dividend';
  if (/sale of securities|units of mutual fund|mutual fund|sft-?017|sale of (listed )?shares|redemption/.test(t)) return 'securitiesSale';
  if (/rent received|tds-?194-?i\b|rent on/.test(t)) return 'rent';
  if (/immovable property|sft-?012|sft-?018/.test(t)) return 'property';
  if (/refund/.test(t)) return 'refundInterest';
  return null;
}

function stringsOf(obj, depth = 0) {
  if (depth > 1) return '';
  let s = '';
  for (const [k, v] of Object.entries(obj)) {
    if (typeof v === 'string') s += ` ${k}:${v}`;
    else if (v && typeof v === 'object' && !Array.isArray(v) && depth === 0) s += stringsOf(v, depth + 1);
  }
  return s;
}

export function parsePortalJson(json) {
  const r = {
    pan: '', name: '', dob: '', email: '', mobile: '', address: '', aadhaar: '',
    banks: [], employers: [], entries: [],
    salary: null, tdsSalary: null, tdsOther: null,
    savingsInterest: null, fdInterest: null, dividend: null, securitiesSale: null, rent: null,
    source: '',
  };
  const totals = { sft: {}, tds: {}, tdsTax: {} };
  const name = {};
  let structuredTdsSal = 0; let structuredSal = 0; let structuredTdsOther = 0; let sawStructured = false;

  const visit = (node, path) => {
    if (Array.isArray(node)) { node.forEach((x, i) => visit(x, path.concat(i))); return; }
    if (!node || typeof node !== 'object') return;
    const keys = Object.keys(node);
    const lower = Object.fromEntries(keys.map((k) => [k.toLowerCase(), k]));
    const get = (k) => (lower[k] != null ? node[lower[k]] : undefined);

    // ---- Identity ----
    if (!r.pan && typeof get('pan') === 'string' && /^[A-Z]{5}\d{4}[A-Z]$/.test(get('pan')) && !/deductor|employer/i.test(path.join('.'))) r.pan = get('pan');
    for (const k of ['firstname', 'middlename', 'surnameororgname', 'lastname']) if (typeof get(k) === 'string' && !name[k]) name[k] = get(k);
    if (!r.dob && (get('dob') || get('dateofbirth'))) r.dob = String(get('dob') || get('dateofbirth'));
    if (!r.email && (get('emailaddress') || get('email'))) r.email = String(get('emailaddress') || get('email'));
    if (!r.mobile && (get('mobileno') || get('mobile'))) r.mobile = String(get('mobileno') || get('mobile'));
    if (!r.aadhaar && (get('aadhaarcardno') || get('aadhaarno'))) r.aadhaar = String(get('aadhaarcardno') || get('aadhaarno'));
    if (!r.address && (get('residenceno') || get('cityortownordistrict'))) {
      r.address = ['residenceno', 'residencename', 'roadorstreet', 'localityorarea', 'cityortownordistrict', 'pincode']
        .map((k) => get(k)).filter(Boolean).join(', ');
    }
    if (get('ifsccode') || get('ifsc')) {
      const ifsc = String(get('ifsccode') || get('ifsc'));
      const acc = String(get('bankaccountno') || get('accountnumber') || get('accno') || '');
      if (!r.banks.some((b) => b.ifsc === ifsc && b.account === acc)) {
        r.banks.push({ ifsc, account: acc, bank: String(get('bankname') || ''), type: String(get('accounttype') || '') });
      }
    }

    // ---- Structured (ITR-schema style) TDS blocks ----
    if (get('totaltdssal') != null) {
      sawStructured = true;
      structuredTdsSal += num(get('totaltdssal')) || 0;
      structuredSal += num(get('incchrgsal')) || 0;
      const emp = get('employerordeductororcollectdetl') || {};
      const empLower = Object.fromEntries(Object.entries(emp).map(([k, v]) => [k.toLowerCase(), v]));
      r.employers.push({ tan: empLower.tan || '', name: empLower.employerordeductororcollectername || '', salary: num(get('incchrgsal')), tds: num(get('totaltdssal')) });
    }
    const claimOther = get('claimouttottdsonamtpaid') ?? get('tottdsonamtpaid');
    if (claimOther != null && get('totaltdssal') == null) {
      sawStructured = true;
      structuredTdsOther += num(claimOther) || 0;
    }

    // ---- AIS-style information rows ----
    const amtKey = keys.find((k) => AMOUNT_KEYS.test(k));
    const tdsKey = keys.find((k) => TDS_KEYS.test(k));
    if (amtKey || tdsKey) {
      const desc = stringsOf(node) + ' ' + path.filter((p) => typeof p === 'string').join(' ');
      const cat = classify(desc);
      if (cat) {
        const amount = amtKey ? num(node[amtKey]) : null;
        const tds = tdsKey ? num(node[tdsKey]) : null;
        const isTds = /tds-?\d{3}|tds|tax deducted/i.test(desc) || tds != null;
        const bucket = isTds ? 'tds' : 'sft';
        if (amount != null) totals[bucket][cat] = (totals[bucket][cat] || 0) + amount;
        if (tds != null) totals.tdsTax[cat] = (totals.tdsTax[cat] || 0) + tds;
        r.entries.push({ category: cat, amount, tds, description: desc.trim().slice(0, 160) });
        return; // do not double count children
      }
    }
    for (const k of keys) visit(node[k], path.concat(k));
  };
  visit(json, []);

  r.name = [name.firstname, name.middlename, name.surnameororgname || name.lastname].filter(Boolean).join(' ');
  const pick = (cat) => {
    const a = totals.sft[cat]; const b = totals.tds[cat];
    if (a == null && b == null) return null;
    return Math.max(a || 0, b || 0); // AIS reports the same income under SFT and TDS; use the larger
  };
  r.salary = sawStructured && structuredSal ? structuredSal : pick('salary');
  r.tdsSalary = sawStructured ? structuredTdsSal : (totals.tdsTax.salary ?? null);
  const otherTds = Object.entries(totals.tdsTax).filter(([k]) => k !== 'salary').reduce((a, [, v]) => a + v, 0);
  r.tdsOther = sawStructured ? structuredTdsOther : (otherTds || null);
  for (const k of ['savingsInterest', 'fdInterest', 'dividend', 'securitiesSale', 'rent']) r[k] = pick(k);
  r.source = sawStructured ? 'prefill' : 'ais';
  return r;
}

// Merge several parsed files (e.g. prefill + AIS) preferring non-empty values.
export function mergePortal(list) {
  const out = {};
  for (const r of list) {
    for (const [k, v] of Object.entries(r)) {
      if (Array.isArray(v)) out[k] = [...(out[k] || []), ...v];
      else if (v != null && v !== '' && (out[k] == null || out[k] === '')) out[k] = v;
      else if (typeof v === 'number' && typeof out[k] === 'number') out[k] = Math.max(out[k], v);
    }
  }
  return out;
}
