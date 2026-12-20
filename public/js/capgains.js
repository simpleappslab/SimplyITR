// Capital gains for FY 2025-26 from mutual fund statements (CAMS / KFintech /
// MF Central consolidated account statement, CAS) and broker tax P&L files.
// All parsing runs in the browser.

export const FY_START = '2025-04-01';
export const FY_END = '2026-03-31';
const GF_DATE = '2018-01-31'; // grandfathering date for 112A
const DEBT_CUTOFF = '2023-04-01'; // specified mutual funds (s.50AA)

const MON = { jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12' };
export function isoDate(s) {
  if (!s) return '';
  s = String(s).trim();
  let m = s.match(/^(\d{1,2})[-\s/]*([A-Za-z]{3})[A-Za-z]*[-\s/,]*(\d{4})/);
  if (m) return `${m[3]}-${MON[m[2].toLowerCase()] || '01'}-${m[1].padStart(2, '0')}`;
  m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/); if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return '';
}
// Excel serial date → ISO
export function excelDate(n) {
  const d = new Date(Math.round((n - 25569) * 86400000));
  return d.toISOString().slice(0, 10);
}
const num = (s) => {
  if (s == null || s === '') return null;
  if (typeof s === 'number') return s;
  const t = String(s).trim(); const neg = /^\(.*\)$/.test(t) || /^-/.test(t);
  const v = parseFloat(t.replace(/[(),₹\s-]/g, ''));
  return Number.isFinite(v) ? (neg ? -v : v) : null;
};
// "More than N months": held strictly longer than N calendar months.
export function heldLong(buy, sell, months) {
  if (!buy) return true;
  const m = monthsBetween(buy, sell);
  return m > months || (m === months && sell.slice(8) !== buy.slice(8));
}
const monthsBetween = (a, b) => {
  const [ya, ma, da] = a.split('-').map(Number); const [yb, mb, db] = b.split('-').map(Number);
  return (yb - ya) * 12 + (mb - ma) - (db < da ? 1 : 0);
};

// ---------- classification ----------
const EQUITY_RX = /\b(equity|elss|tax ?saver|flexi ?cap|multi ?cap|large ?(?:&|and)? ?mid ?cap|large ?cap|mid ?cap|small ?cap|focused|bluechip|value|contra|dividend yield|index|nifty|sensex|bse|etf|arbitrage|balanced advantage|dynamic asset allocation|aggressive hybrid|equity savings|infrastructure|banking (?:&|and) financial services|pharma|healthcare|technology|consumption|psu equity|manufacturing|thematic|sectoral|business cycle|special opportunities|opportunities)\b/i;
const DEBT_RX = /\b(liquid|overnight|debt|bond|gilt|money market|corporate|credit risk|duration|banking (?:&|and) psu|floater|floating rate|treasury|ultra short|low duration|short term|medium term|long term|income|savings fund|target maturity|g-sec|sdl|constant maturity|fixed maturity|fmp)\b/i;
const OTHER_RX = /\b(gold|silver|fund of funds?|fof|international|global|overseas|us |nasdaq|s&p|world|conservative hybrid|multi asset|asset allocator|feeder)\b/i;
// equity: >65% Indian equity (111A/112A). debt: specified MF (>65% debt), s.50AA. other: everything else.
export function classifyScheme(name) {
  const n = ` ${name || ''} `;
  if (OTHER_RX.test(n) && !/\b(index|nifty|sensex)\b/i.test(n) || /\b(gold|silver)\b/i.test(n)) return 'other';
  if (/\b(equity savings|arbitrage)\b/i.test(n)) return 'equity';
  if (DEBT_RX.test(n) && !/\b(equity|elss|tax ?saver|cap)\b/i.test(n)) return 'debt';
  if (EQUITY_RX.test(n)) return 'equity';
  return 'other';
}
export const TYPE_LABEL = { equity: 'Equity-oriented', debt: 'Debt (specified fund)', other: 'Other (hybrid, gold, FoF, international)' };

// ---------- CAS (CAMS / KFintech / MF Central) ----------
const FOLIO_RX = /Folio\s*No\s*:\s*([\d]+(?:\s*\/\s*\d+)?)(?:.*?PAN\s*:\s*([A-Z]{5}\d{4}[A-Z]))?/i;
const ISIN_RX = /\bINF[0-9A-Z]{8}\d\b/;
const AMT = String.raw`\(?-?[\d,]+\.\d+\)?`;
const TXN_RX = new RegExp(String.raw`^(\d{1,2}-[A-Za-z]{3}-\d{4})\s+(.+?)\s+(${AMT})\s+(${AMT})\s+([\d,]+\.\d+)\s+(${AMT})\s*$`);
const TAX_RX = new RegExp(String.raw`^(\d{1,2}-[A-Za-z]{3}-\d{4})\s+(\*{2,}.*?\*{2,}|.*?(?:stamp duty|stt paid|tds|tax deducted).*?)\s+(${AMT})\s*$`, 'i');

export function looksLikeCas(text) {
  return /Consolidated Account Statement|CAMS|KFINTECH|KFin|MF Central/i.test(text) && /Folio\s*No/i.test(text);
}

export function parseCas(text) {
  const out = { investor: {}, period: null, schemes: [], warnings: [] };
  const per = text.match(/(\d{2}-[A-Za-z]{3}-\d{4})\s+To\s+(\d{2}-[A-Za-z]{3}-\d{4})/i);
  if (per) out.period = { from: isoDate(per[1]), to: isoDate(per[2]) };
  let folio = null; let pan = null; let cur = null; let pendingName = '';
  const lines = text.split(/\n/).map((l) => l.replace(/\s{2,}/g, '  ').trim()).filter(Boolean);
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i]; const line = raw.replace(/\s+/g, ' ');
    const fm = line.match(FOLIO_RX);
    if (fm && !/^\d{1,2}-[A-Za-z]{3}-\d{4}/.test(line)) { folio = fm[1].replace(/\s+/g, ''); if (fm[2]) pan = out.investor.pan = fm[2]; cur = null; continue; }
    if (/ISIN\s*:/i.test(line) || (ISIN_RX.test(line) && /Registrar|Advisor/i.test(line))) {
      let head = line; let j = i;
      while (!ISIN_RX.test(head) && j + 1 < lines.length && j < i + 2) head += ' ' + lines[++j].replace(/\s+/g, ' ');
      const isin = (head.match(ISIN_RX) || [])[0] || '';
      let name = (pendingName ? pendingName + ' ' : '') + head.split(/\s*-?\s*ISIN\s*:/i)[0];
      name = name.replace(/^[A-Z0-9]{2,12}\s*-\s*/, '').replace(/\(Advisor.*$/i, '').replace(/\s*-\s*$/, '').trim();
      const rta = (head.match(/\b(CAMS|KFINTECH|KFIN|KARVY)\b/i) || [])[1] || '';
      cur = { name, isin, folio, pan, rta: rta.toUpperCase().replace('KARVY', 'KFINTECH').replace(/^KFIN$/, 'KFINTECH'), type: classifyScheme(name), txns: [], open: 0, close: null };
      out.schemes.push(cur); pendingName = ''; i = j; continue;
    }
    if (!cur) { if (/Mutual Fund|\bMF\b/.test(line) && line.length < 80) pendingName = ''; continue; }
    let m = line.match(/Opening Unit Balance\s*:?\s*([\d,.]+)/i);
    if (m) { cur.open = num(m[1]) || 0; continue; }
    m = line.match(/Closing Unit Balance\s*:?\s*([\d,.]+)/i);
    if (m) { cur.close = num(m[1]); const nav = line.match(/NAV on (\d{2}-[A-Za-z]{3}-\d{4})\s*:\s*INR\s*([\d,.]+)/i); if (nav) cur.nav = { date: isoDate(nav[1]), value: num(nav[2]) }; continue; }
    m = line.match(TXN_RX);
    if (m) {
      cur.txns.push({ date: isoDate(m[1]), desc: m[2].trim(), amount: num(m[3]), units: num(m[4]), nav: num(m[5]), balance: num(m[6]) });
      continue;
    }
    m = line.match(TAX_RX);
    if (m) {
      const desc = m[2].replace(/\*/g, '').trim();
      const kind = /stamp/i.test(desc) ? 'stamp' : /stt/i.test(desc) ? 'stt' : /tds|tax deducted/i.test(desc) ? 'tds' : 'other';
      cur.txns.push({ date: isoDate(m[1]), desc, amount: Math.abs(num(m[3]) || 0), units: 0, kind });
    }
  }
  // sanity: units add up to the closing balance
  for (const s of out.schemes) {
    const sum = s.open + s.txns.reduce((a, t) => a + (t.units || 0), 0);
    if (s.close != null && Math.abs(sum - s.close) > 0.01) out.warnings.push(`${s.name}: transactions add up to ${sum.toFixed(3)} units but the statement closes at ${s.close}. Some lines may not have been read; check this fund.`);
    if (s.open > 0.001) out.warnings.push(`${s.name}: the statement starts with ${s.open} units already held, so their purchase dates and cost are not in it. Download a CAS from the first transaction (choose "Specific period" from your first investment) for exact gains.`);
  }
  return out;
}

// ---------- FIFO gains ----------
// lots: purchases; sales consume FIFO. Returns per-sale rows within FY.
export function fifoGains(scheme, { from = FY_START, to = FY_END, fmv = {} } = {}) {
  const lots = []; const rows = []; const type = scheme.type || classifyScheme(scheme.name);
  if (scheme.open > 0.001) lots.push({ date: '', units: scheme.open, cost: 0, unknown: true });
  const txns = [...scheme.txns].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  for (const t of txns) {
    if (t.kind === 'stamp') { const l = [...lots].reverse().find((x) => x.date === t.date); if (l) l.cost += t.amount; continue; }
    if (t.kind) continue;
    if (t.units > 0) { lots.push({ date: t.date, units: t.units, cost: Math.abs(t.amount || 0), nav: t.nav }); continue; }
    if (t.units < 0) {
      let left = -t.units; const saleTotal = Math.abs(t.amount || 0); const perUnit = saleTotal / -t.units;
      while (left > 1e-6 && lots.length) {
        const l = lots[0]; const take = Math.min(left, l.units);
        const cost = l.cost * (take / l.units);
        if (t.date >= from && t.date <= to) {
          const sale = perUnit * take;
          const long = heldLong(l.date, t.date, type === 'equity' ? 12 : 24);
          const isLong = type === 'debt' && l.date >= DEBT_CUTOFF ? false : long;
          let costForTax = cost; let fmvValue = null;
          if (type === 'equity' && isLong && l.date && l.date <= GF_DATE) {
            const nav = fmv[scheme.isin];
            if (nav) { fmvValue = nav * take; costForTax = Math.max(cost, Math.min(fmvValue, sale)); }
          }
          const bucket = type === 'equity' ? (isLong ? 'ltcg112A' : 'stcg111A') : (isLong ? 'ltcgOther' : 'stcgOther');
          rows.push({ scheme: scheme.name, isin: scheme.isin, folio: scheme.folio, type, units: take, buyDate: l.date, sellDate: t.date, cost, costForTax, fmv: fmvValue, sale, gain: sale - costForTax, bucket, long: isLong, unknownCost: !!l.unknown, needsFmv: type === 'equity' && isLong && l.date && l.date <= GF_DATE && !fmv[scheme.isin] });
        }
        l.cost -= cost; l.units -= take; left -= take;
        if (l.units <= 1e-6) lots.shift();
      }
    }
  }
  return rows;
}

// ---------- set-off (s.70 / s.74) ----------
export function summarise(rows) {
  const g = { stcg111A: 0, stcgOther: 0, ltcg112A: 0, ltcgOther: 0 };
  for (const r of rows) g[r.bucket] += r.gain;
  // Short-term losses set off against any gain; long-term losses only against long-term gains.
  const st = ['stcg111A', 'stcgOther']; const lt = ['ltcg112A', 'ltcgOther'];
  const net = { ...g };
  const absorb = (lossKey, targets) => {
    for (const k of targets) {
      if (net[lossKey] >= 0) return;
      if (net[k] > 0) { const use = Math.min(net[k], -net[lossKey]); net[k] -= use; net[lossKey] += use; }
    }
  };
  // order: losses offset higher-taxed / non-exempt gains first
  // long-term losses first (they can only go against long-term gains), then short-term losses
  for (const k of lt) absorb(k, ['ltcgOther', 'ltcg112A'].filter((x) => x !== k));
  for (const k of st) absorb(k, ['stcgOther', 'stcg111A', 'ltcgOther', 'ltcg112A'].filter((x) => x !== k));
  const carryForward = { shortTerm: Math.round(-Math.min(0, net.stcg111A) - Math.min(0, net.stcgOther)) + 0, longTerm: Math.round(-Math.min(0, net.ltcg112A) - Math.min(0, net.ltcgOther)) + 0 };
  const fields = Object.fromEntries(Object.entries(net).map(([k, v]) => [k, Math.max(0, Math.round(v))]));
  return { gross: g, net, fields, carryForward, count: rows.length, sale: rows.reduce((a, r) => a + r.sale, 0), cost: rows.reduce((a, r) => a + r.costForTax, 0) };
}

// ---------- broker tax P&L (Zerodha, Groww, Upstox, Angel, ICICI, HDFC, any CSV/XLSX) ----------
const COLS = {
  name: [/^(symbol|scrip|stock ?name|security|instrument|scheme|name|company|stock)$/i, /symbol|scrip|stock|security|scheme name|instrument/i],
  isin: [/^isin$/i, /isin/i],
  qty: [/^(qty|quantity|units|sell ?qty|sold ?qty)$/i, /quantity|qty|units/i],
  buyDate: [/^(buy|entry|purchase|acquisition) ?date$/i, /(buy|entry|purchase|acqui).*date|date.*(buy|purchase|acqui)/i],
  sellDate: [/^(sell|exit|sale|redemption|transfer) ?date$/i, /(sell|exit|sale|redemp|transfer).*date|date.*(sell|sale|redemp)/i],
  buyValue: [/^(buy|purchase|entry) ?(value|amount|cost)$/i, /(buy|purchase|entry|acqui).*(value|amount|cost)|cost of acq/i],
  sellValue: [/^(sell|sale|exit|redemption) ?(value|amount|consideration)$/i, /(sell|sale|exit|redemp).*(value|amount|consideration)|full value/i],
  fmv: [/^(fmv|fair market value).*$/i, /fair market value|fmv|31.?jan.?2018/i],
  pnl: [/^(realised ?p&?l|profit|p&?l|gain|realized ?p&?l)$/i, /realis|realiz|profit|p&l|gain/i],
  term: [/^(term|type|period of holding|holding)$/i, /period of holding|short|long|term/i],
};
export function detectColumns(header) {
  const h = header.map((c) => String(c ?? '').trim());
  const map = {};
  for (const [k, [exact, loose]] of Object.entries(COLS)) {
    let i = h.findIndex((c) => exact.test(c));
    if (i < 0) i = h.findIndex((c, j) => loose.test(c) && !Object.values(map).includes(j));
    if (i >= 0 && !Object.values(map).includes(i)) map[k] = i;
  }
  return map;
}
export function findHeaderRow(rows) {
  let best = -1; let score = 0;
  rows.slice(0, 60).forEach((r, i) => { const m = detectColumns(r || []); const s = Object.keys(m).length + (m.sellDate != null) + (m.sellValue != null); if (s > score) { score = s; best = i; } });
  return score >= 5 ? best : -1;
}
export function parseBrokerSheet(rows, { sheetName = '', defaultType = 'equity' } = {}) {
  const hi = findHeaderRow(rows);
  if (hi < 0) return { trades: [], skipped: 0, error: 'No header row with buy date, sell date, quantity and values was found.' };
  const map = detectColumns(rows[hi]);
  const sheetType = /mutual|mf\b|fund/i.test(sheetName) ? null : /debt|bond|gold|etf.?other|non.?equity/i.test(sheetName) ? 'other' : null;
  const trades = []; let skipped = 0;
  for (const r of rows.slice(hi + 1)) {
    if (!r || r.every((c) => c == null || c === '')) continue;
    const get = (k) => (map[k] != null ? r[map[k]] : null);
    const d = (v) => (typeof v === 'number' ? excelDate(v) : isoDate(v));
    const name = String(get('name') ?? '').trim();
    const sellDate = d(get('sellDate')); const buyDate = d(get('buyDate'));
    const qty = Math.abs(num(get('qty')) ?? 0); const buy = Math.abs(num(get('buyValue')) ?? NaN); const sell = Math.abs(num(get('sellValue')) ?? NaN);
    if (!sellDate || !Number.isFinite(buy) || !Number.isFinite(sell) || /^total/i.test(name)) { skipped++; continue; }
    const fmvRaw = num(get('fmv'));
    const type = sheetType || (/^INF/.test(String(get('isin') || '')) ? classifyScheme(name) : defaultType);
    trades.push({ name, isin: String(get('isin') ?? '').trim(), qty, buyDate, sellDate, cost: buy, sale: sell, fmv: fmvRaw && fmvRaw > 0 ? fmvRaw : null, type });
  }
  return { trades, skipped, columns: map };
}
export function tradesToRows(trades, { from = FY_START, to = FY_END } = {}) {
  return trades.filter((t) => t.sellDate >= from && t.sellDate <= to).map((t) => {
    const long = heldLong(t.buyDate, t.sellDate, t.type === 'equity' ? 12 : 24);
    const isLong = t.type === 'debt' && t.buyDate >= DEBT_CUTOFF ? false : long;
    let costForTax = t.cost;
    if (t.type === 'equity' && isLong && t.buyDate && t.buyDate <= GF_DATE && t.fmv) costForTax = Math.max(t.cost, Math.min(t.fmv, t.sale));
    const bucket = t.type === 'equity' ? (isLong ? 'ltcg112A' : 'stcg111A') : (isLong ? 'ltcgOther' : 'stcgOther');
    return { scheme: t.name, isin: t.isin, type: t.type, units: t.qty, buyDate: t.buyDate, sellDate: t.sellDate, cost: t.cost, costForTax, fmv: t.fmv, sale: t.sale, gain: t.sale - costForTax, bucket, long: isLong, needsFmv: t.type === 'equity' && isLong && t.buyDate && t.buyDate <= GF_DATE && !t.fmv };
  });
}

// Simple CSV reader (quoted fields, commas or semicolons)
export function parseCsv(text) {
  const sep = (text.split('\n')[0].match(/;/g) || []).length > (text.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
  const rows = []; let row = []; let f = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { f += '"'; i++; } else if (c === '"') q = false; else f += c; continue; }
    if (c === '"') q = true; else if (c === sep) { row.push(f); f = ''; } else if (c === '\n') { row.push(f); rows.push(row); row = []; f = ''; } else if (c !== '\r') f += c;
  }
  if (f || row.length) { row.push(f); rows.push(row); }
  return rows;
}

// 31-Jan-2018 NAV for grandfathering, from the free mfapi.in service (looked up by ISIN, best effort).
export async function lookupGrandfatherNav(isin, fetchFn = fetch) {
  const list = await (await fetchFn('https://api.mfapi.in/mf')).json();
  const hit = list.find((s) => s.isinGrowth === isin || s.isinDivReinvestment === isin);
  if (!hit) return null;
  const hist = await (await fetchFn(`https://api.mfapi.in/mf/${hit.schemeCode}`)).json();
  // highest NAV on 31-01-2018; if not a trading day, the last NAV before it
  const data = hist.data || [];
  const row = data.find((d) => d.date === '31-01-2018') || data.find((d) => { const [dd, mm, yy] = d.date.split('-'); return `${yy}-${mm}-${dd}` < '2018-01-31'; });
  return row ? +row.nav : null;
}
