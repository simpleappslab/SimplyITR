// Premium screens: dashboard, capital gains import, updated return, planner,
// notice guide, CA review pack, plus the live summary panel.
import { parseCas, looksLikeCas, fifoGains, summarise, parseBrokerSheet, tradesToRows, parseCsv, classifyScheme, TYPE_LABEL, lookupGrandfatherNav, FY_START, FY_END } from './capgains.js';
import { itruAssessmentYears, itruRate, itruCompute, ITRU_NOT_ALLOWED, advanceTaxSchedule, savingsGaps, NOTICES, readNoticeText } from './tools.js';
import { computeTax, compareRegimes } from './tax.js';
import { buildAdvice, reconcile } from './advice.js';
import { extractPdfText } from './form16.js';

export const ICONS = {
  home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>',
  doc: '<path d="M6 2h9l5 5v14a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1z"/><path d="M14 2v6h6"/>',
  chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  tools: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.6 2.6-2.4-.6-.6-2.4z"/>',
  book: '<path d="M4 4h6a3 3 0 0 1 3 3v14a2 2 0 0 0-2-2H4zM20 4h-6a3 3 0 0 0-3 3v14a2 2 0 0 1 2-2h7z"/>',
  check: '<path d="M5 12l5 5L20 7"/>',
  up: '<path d="M12 16V4M6 10l6-6 6 6M4 20h16"/>',
  bell: '<path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 20a2 2 0 0 0 4 0"/>',
  cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  redo: '<path d="M20 7v5h-5"/><path d="M20 12a8 8 0 1 1-2.3-5.7L20 9"/>',
  pack: '<path d="M3 7l9-4 9 4-9 4zM3 7v10l9 4 9-4V7M12 11v10"/>',
  menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
};
export const icon = (k, cls = '') => `<svg class="ic ${cls}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[k] || ''}</svg>`;

export const TOOLS = [
  ['gains', 'Capital gains import', 'chart', 'Mutual fund statement (CAMS, KFintech, MF Central) and broker tax P&L, with FIFO, grandfathering and loss set-off.'],
  ['itru', 'Updated return (ITR-U)', 'redo', 'Missed income in an earlier year? Work out the extra 25% to 70% tax and the last date.'],
  ['plan', 'Plan next year', 'cal', 'Tax year 2026-27: advance-tax dates, regime choice and where you still have room to save.'],
  ['notices', 'Notice helper', 'bell', 'Got a notice or intimation? Read it, see what it means, the deadline and how to reply.'],
  ['pack', 'CA review pack', 'pack', 'One printable summary of your return to send to a chartered accountant or keep.'],
];

export function installPremium(ctx) {
  const { VIEWS, BIND, esc, inr, toast, save, go, nav, pdfjs, taxInput, chosenRegime, formChoice } = ctx;
  const S = () => ctx.state();

  // ---------- completeness ----------
  function progress() {
    const s = S();
    const items = [
      ['start', 'Your details', !!(s.profile.pan && s.profile.name)],
      ['documents', 'Form 16 and AIS', !!(s.form16s.length || s.portal)],
      ['questions', 'Which ITR', !!s.visited?.questions],
      ['income', 'Income & deductions', !!s.visited?.income],
      ['gains', 'Capital gains', !!(s.cg?.applied || s.visited?.gains)],
      ['savings', 'Tax & savings', !!s.visited?.savings],
      ['review', 'Review', ['pan', 'salary', 'tds', 'other', 'deductions', 'regime', 'bank', 'form'].every((k) => s.reviewed?.[k])],
    ];
    return { items, done: items.filter((x) => x[2]).length, total: items.length, next: items.find((x) => !x[2]) };
  }
  ctx.progress = progress;

  // ---------- summary panel ----------
  ctx.renderSummary = () => {
    const el = document.getElementById('summary'); if (!el) return;
    let res; let cmp;
    try { cmp = compareRegimes(taxInput()); res = cmp[chosenRegime()]; } catch { return; }
    const fc = formChoice(); const p = progress();
    const amt = res.refund ? inr(res.refund) : inr(res.payable);
    const lbl = res.refund ? 'Refund due' : res.payable ? 'Tax to pay' : 'Nothing due';
    el.innerHTML = `
      <p class="eyebrow">Your return · AY 2026-27</p>
      <div class="sum-big ${res.refund ? 'good' : res.payable ? 'due' : ''}"><span>${lbl}</span><b>${amt}</b></div>
      <dl class="sum-list">
        <div><dt>Form</dt><dd>${esc(fc.form)}</dd></div>
        <div><dt>Regime</dt><dd>${res.regime === 'new' ? 'New' : 'Old'}${cmp.better === res.regime ? ' <span class="pill ok">best</span>' : ' <span class="pill warn">costs more</span>'}</dd></div>
        <div><dt>Total income</dt><dd>${inr(res.totalIncome)}</dd></div>
        <div><dt>Tax + cess</dt><dd>${inr(res.tax.netTax)}</dd></div>
        <div><dt>Already paid</dt><dd>${inr(res.paid.total)}</dd></div>
      </dl>
      <div class="meter" role="progressbar" aria-valuemin="0" aria-valuemax="${p.total}" aria-valuenow="${p.done}" aria-label="Return progress"><i style="width:${(p.done / p.total) * 100}%"></i></div>
      <p class="small mute">${p.done} of ${p.total} steps done${p.next ? ` · next: <a href="#${p.next[0]}">${esc(p.next[1])}</a>` : ''}</p>`;
    const chip = document.getElementById('sumChip');
    if (chip) chip.innerHTML = `<span>${lbl}</span><b>${amt}</b>`;
  };

  // ---------- home / dashboard ----------
  VIEWS.home = () => {
    const s = S(); const p = progress();
    let res; let cmp; try { cmp = compareRegimes(taxInput()); res = cmp[chosenRegime()]; } catch { /* empty */ }
    const advice = res ? buildAdvice({ ...taxInput(), filing: { ...s.filing, regime: res.regime } }).filter((a) => a.saving > 0).slice(0, 3) : [];
    const issues = reconcile(taxInput(), s.portal);
    const ring = Math.round((p.done / p.total) * 100);
    const name = (s.profile.name || '').trim().split(/\s+/)[0].toLowerCase().replace(/^./, (c) => c.toUpperCase());
    return `
    <section class="dash-hero">
      <div>
        <p class="eyebrow">AY 2026-27 · FY 2025-26</p>
        <h1>${name ? `Hi ${esc(name)}, ` : ''}${res?.refund ? `you're due a refund of <span class="hl">${inr(res.refund)}</span>` : res?.payable ? `you have <span class="hl">${inr(res.payable)}</span> left to pay` : 'let\'s prepare your return'}</h1>
        <p class="lead">${p.next ? `Next: <b>${esc(p.next[1])}</b>. Everything stays on this device.` : 'Everything is ready. Review the filled return and file it on the portal.'}</p>
        <div class="row"><button class="mint" data-go="${p.next ? p.next[0] : 'itr'}">${p.next ? 'Continue' : 'See my ITR'}</button><button class="ghost" data-go="documents">${icon('up')} Upload documents</button></div>
      </div>
      <div class="ring" style="--p:${ring}"><div><b>${ring}%</b><span>${p.done}/${p.total} done</span></div></div>
    </section>
    <div class="tiles">
      ${res ? `<div class="tile"><span>Total income</span><b>${inr(res.totalIncome)}</b></div>
      <div class="tile"><span>Tax (${res.regime} regime)</span><b>${inr(res.tax.netTax)}</b></div>
      <div class="tile"><span>Already paid</span><b>${inr(res.paid.total)}</b></div>
      <div class="tile ${cmp.better === res.regime ? 'good' : 'warn'}"><span>${cmp.better === res.regime ? 'Saved by regime choice' : 'Switch regime to save'}</span><b>${inr(cmp.saving)}</b></div>` : ''}
    </div>
    <div class="dash-grid">
      <section class="panel">
        <h2>Your steps</h2>
        <ol class="steplist">${p.items.map(([k, l, ok], i) => `<li class="${ok ? 'ok' : ''}"><a href="#${k}"><span class="dot">${ok ? icon('check') : i + 1}</span>${esc(l)}</a></li>`).join('')}</ol>
      </section>
      <section class="panel">
        <h2>Bring in your data</h2>
        <div class="actions">
          <a class="act" href="#documents">${icon('doc')}<span><b>Form 16</b><small>PDF from each employer, password-protected is fine</small></span></a>
          <a class="act" href="#documents">${icon('up')}<span><b>AIS and pre-filled JSON</b><small>Downloaded from the e-filing portal</small></span></a>
          <a class="act" href="#gains">${icon('chart')}<span><b>Mutual fund statement</b><small>CAS from CAMS, KFintech or MF Central</small></span></a>
          <a class="act" href="#gains">${icon('chart')}<span><b>Broker tax P&amp;L</b><small>Zerodha, Groww, Upstox, Angel and others</small></span></a>
        </div>
      </section>
      ${advice.length ? `<section class="panel"><h2>Biggest savings</h2>${advice.map((a) => `<div class="mini"><b>${esc(a.title)}</b><span class="amt">up to ${inr(a.saving)}</span></div>`).join('')}<a href="#savings" class="more">All suggestions →</a></section>` : ''}
      ${issues.length ? `<section class="panel"><h2>Check against AIS</h2>${issues.slice(0, 3).map((x) => `<p class="small">${esc(x.text)}</p>`).join('')}<a href="#savings" class="more">See all →</a></section>` : ''}
      <section class="panel span2">
        <h2>Tools</h2>
        <div class="toolgrid">${TOOLS.map(([k, t, ic, d]) => `<a class="toolcard" href="#${k}">${icon(ic)}<b>${esc(t)}</b><small>${esc(d)}</small></a>`).join('')}
          <a class="toolcard" href="#library">${icon('book')}<b>Library</b><small>Official documents and your own tax papers, searchable.</small></a></div>
      </section>
    </div>`;
  };

  VIEWS.tools = () => `
    <p class="eyebrow">Tools</p><h1>Everything beyond the basic return</h1>
    <div class="toolgrid big">${TOOLS.map(([k, t, ic, d]) => `<a class="toolcard" href="#${k}">${icon(ic)}<b>${esc(t)}</b><small>${esc(d)}</small></a>`).join('')}
    <a class="toolcard" href="#library">${icon('book')}<b>Library</b><small>Official documents and your own tax papers, searchable.</small></a></div>`;

  // ---------- capital gains ----------
  const cg = () => (S().cg ||= { cas: [], trades: [], fmv: {}, types: {}, applied: false });
  function allRows() {
    const c = cg(); const rows = [];
    for (const src of c.cas) for (const sch of src.schemes) rows.push(...fifoGains({ ...sch, type: c.types[sch.isin || sch.name] || sch.type }, { fmv: c.fmv }));
    for (const src of c.trades) rows.push(...tradesToRows(src.list.map((t) => ({ ...t, type: c.types[t.isin || t.name] || t.type, fmv: t.fmv || (c.fmv[t.isin] ? c.fmv[t.isin] * t.qty : null) }))));
    return rows;
  }
  const BUCKET = { stcg111A: 'Short-term, equity (111A, 20%)', ltcg112A: 'Long-term, equity (112A, 12.5% above ₹1.25 lakh)', stcgOther: 'Short-term, other (slab rate)', ltcgOther: 'Long-term, other (112, 12.5%)' };
  VIEWS.gains = () => {
    const c = cg(); const rows = allRows(); const sum = summarise(rows);
    const needFmv = [...new Map(rows.filter((r) => r.needsFmv).map((r) => [r.isin || r.scheme, r])).values()];
    const funds = [...new Map([...c.cas.flatMap((s) => s.schemes.map((x) => [x.isin || x.name, { key: x.isin || x.name, name: x.name, type: c.types[x.isin || x.name] || x.type }])), ...c.trades.flatMap((s) => s.list.filter((t) => /^INF/.test(t.isin)).map((t) => [t.isin || t.name, { key: t.isin || t.name, name: t.name, type: c.types[t.isin || t.name] || t.type }]))]).values()];
    const warnings = c.cas.flatMap((s) => s.warnings || []);
    return `
    <p class="eyebrow">Capital gains · 1 Apr 2025 to 31 Mar 2026</p>
    <h1>Import your mutual funds and shares</h1>
    <p>Add your mutual fund statement and your broker's tax P&amp;L. Gains are worked out lot by lot (first in, first out), with the 31 Jan 2018 grandfathering and loss set-off. Nothing leaves this device.</p>
    <div class="grid two">
      <label class="drop" id="dropCas"><input type="file" id="casInput" accept="application/pdf,.pdf" multiple>
        ${icon('chart', 'lg')}<strong>Mutual fund statement (CAS PDF)</strong><span class="mute small">CAMS + KFintech detailed CAS or MF Central CAS. Password is the one you set when you asked for it.</span></label>
      <label class="drop" id="dropBroker"><input type="file" id="brokerInput" accept=".xlsx,.xls,.csv" multiple>
        ${icon('up', 'lg')}<strong>Broker tax P&amp;L (Excel or CSV)</strong><span class="mute small">Zerodha Console, Groww, Upstox, Angel One, ICICI Direct, HDFC Securities, Kotak and others.</span></label>
    </div>
    <div id="casPw"></div>
    <details class="card soft"><summary>Where do I get these?</summary>
      <ul class="small">
        <li><b>CAMS</b>: camsonline.com → Investors → Statements → CAS – CAMS+KFintech. Choose <i>Detailed</i>, <i>Specific period</i> from your first investment to 31 Mar 2026, include zero-balance folios, set a password. It arrives by email in minutes.</li>
        <li><b>KFintech</b>: mfs.kfintech.com → Investor services → Consolidated Account Statement, same options.</li>
        <li><b>MF Central</b>: mfcentral.com → Reports → CAS (Detailed). It covers funds serviced by both CAMS and KFintech.</li>
        <li><b>Zerodha</b>: console.zerodha.com → Reports → Tax P&amp;L → FY 2025-26 → Download (Excel). <b>Groww</b>: Profile → Reports → Capital gains report. Other brokers have a "Tax P&amp;L" or "Capital gains" report.</li>
        <li>Depository CAS from NSDL or CDSL (demat holdings) is not read here yet; use your broker's P&amp;L for demat shares and ETFs.</li>
      </ul>
      <p class="small mute">Why files and not a live link? Since September 2025 MF Central has stopped sharing investor data with third-party apps, and CAMS, KFintech and the income-tax portal give API access only to registered intermediaries. Your own statements give the same data without anyone else holding it.</p>
    </details>
    ${c.cas.length || c.trades.length ? `
    <h2>Sources</h2>
    <div class="srcs">${[...c.cas.map((s, i) => `<span class="chip">${esc(s.file)} · ${s.schemes.length} funds<button class="x" data-delsrc="cas:${i}" aria-label="Remove">×</button></span>`), ...c.trades.map((s, i) => `<span class="chip">${esc(s.file)} · ${s.list.length} trades<button class="x" data-delsrc="tr:${i}" aria-label="Remove">×</button></span>`)].join('')}</div>
    ${warnings.map((w) => `<div class="card warn small">${esc(w)}</div>`).join('')}
    <div class="tiles">${Object.entries(BUCKET).map(([k, l]) => `<div class="tile ${sum.net[k] < 0 ? 'warn' : ''}"><span>${l}</span><b>${inr(sum.net[k])}</b>${Math.round(sum.gross[k]) !== Math.round(sum.net[k]) ? `<small>before set-off ${inr(sum.gross[k])}</small>` : ''}</div>`).join('')}</div>
    ${sum.carryForward.shortTerm || sum.carryForward.longTerm ? `<div class="card warn">Loss to carry forward: short-term ${inr(sum.carryForward.shortTerm)}, long-term ${inr(sum.carryForward.longTerm)}. Carrying a loss forward needs ITR-2 filed by the due date.</div>` : ''}
    ${needFmv.length ? `<h2>Grandfathering: value on 31 Jan 2018</h2><p class="small">Units bought before 1 Feb 2018 use the higher of cost and the 31 Jan 2018 value (capped at the sale value). Enter the NAV or price on 31 Jan 2018, or look it up.</p>
      ${needFmv.map((r) => `<div class="row fmvrow"><span class="grow"><b>${esc(r.scheme)}</b><br><span class="small mute">${esc(r.isin || '')}</span></span><input type="number" step="0.0001" min="0" placeholder="NAV on 31 Jan 2018" data-fmv="${esc(r.isin || r.scheme)}" value="${esc(c.fmv[r.isin || r.scheme] || '')}" style="max-width:200px">${/^INF/.test(r.isin || '') ? `<button class="ghost" data-lookup="${esc(r.isin)}">Look up</button>` : ''}</div>`).join('')}` : ''}
    ${funds.length ? `<details class="card soft"><summary>Fund categories (${funds.length})</summary><p class="small mute">The category decides the tax rate. It is guessed from the fund name; change it if a fund is classified wrongly (check the fund's factsheet).</p>
      ${funds.map((f) => `<div class="row fmvrow"><span class="grow small">${esc(f.name)}</span><select data-ftype="${esc(f.key)}" style="max-width:280px">${Object.entries(TYPE_LABEL).map(([k, l]) => `<option value="${k}" ${f.type === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>`).join('')}</details>` : ''}
    <h2>Sales in FY 2025-26 (${rows.length})</h2>
    <div class="scroll"><table class="data"><thead><tr><th>Fund / share</th><th>Bought</th><th>Sold</th><th class="n">Units</th><th class="n">Cost</th><th class="n">Sale</th><th class="n">Gain</th><th>Type</th></tr></thead><tbody>
      ${rows.map((r) => `<tr><td>${esc(r.scheme)}${r.unknownCost ? ' <span class="pill warn">cost unknown</span>' : ''}${r.needsFmv ? ' <span class="pill warn">needs 2018 value</span>' : ''}</td><td class="nw">${esc(r.buyDate || '?')}</td><td class="nw">${esc(r.sellDate)}</td><td class="n">${(+r.units).toFixed(3)}</td><td class="n">${inr(r.costForTax)}</td><td class="n">${inr(r.sale)}</td><td class="n ${r.gain < 0 ? 'neg' : ''}">${inr(r.gain)}</td><td class="small">${r.long ? 'Long' : 'Short'} · ${r.type}</td></tr>`).join('') || '<tr><td colspan="8" class="mute">No sales between 1 Apr 2025 and 31 Mar 2026.</td></tr>'}
    </tbody></table></div>
    <div class="row end" style="margin-top:18px"><button class="ghost" id="cgClear">Clear imports</button><button class="mint" id="cgApply">Use these in my return</button></div>
    ${c.applied ? '<p class="small mute" style="text-align:right">Applied to your return. Re-apply after any change.</p>' : ''}` : `<div class="empty">${icon('chart', 'xl')}<p>No statements yet. Add a CAS PDF or a broker P&amp;L file above.</p><p class="small mute">No capital gains this year? Skip this: <a href="#savings">go to Tax &amp; savings</a>.</p></div>`}`;
  };
  BIND.gains = (root) => {
    const c = cg();
    ctx.setupDrop(root.querySelector('#dropCas'), root.querySelector('#casInput'), (files) => handleCas(files));
    ctx.setupDrop(root.querySelector('#dropBroker'), root.querySelector('#brokerInput'), (files) => handleBroker(files));
    root.addEventListener('click', async (e) => {
      const d = e.target.closest('[data-delsrc]');
      if (d) { const [k, i] = d.dataset.delsrc.split(':'); (k === 'cas' ? c.cas : c.trades).splice(+i, 1); c.applied = false; save(); go(); return; }
      const l = e.target.closest('[data-lookup]');
      if (l) {
        l.disabled = true; l.textContent = 'Looking up…';
        try { const nav = await lookupGrandfatherNav(l.dataset.lookup); if (nav) { c.fmv[l.dataset.lookup] = nav; c.applied = false; save(); toast(`NAV on 31 Jan 2018: ${nav}`); go(); } else { toast('Not found. Enter it from the fund house website.'); l.disabled = false; l.textContent = 'Look up'; } } catch { toast('Lookup failed (offline or blocked). Enter it by hand.'); l.disabled = false; l.textContent = 'Look up'; }
        return;
      }
      if (e.target.id === 'cgClear') { S().cg = { cas: [], trades: [], fmv: {}, types: {}, applied: false }; save(); go(); return; }
      if (e.target.id === 'cgApply') {
        const sum = summarise(allRows()); const s = S();
        Object.assign(s.capitalGains, sum.fields);
        s.answers.stcg = sum.gross.stcg111A !== 0 || sum.gross.stcgOther !== 0;
        s.answers.ltcgBig = sum.gross.ltcgOther !== 0 || sum.fields.ltcg112A > 125000;
        if (sum.carryForward.shortTerm || sum.carryForward.longTerm) s.answers.losses = true;
        c.applied = true; s.visited = { ...s.visited, gains: true }; save(); toast('Capital gains added to your return.'); nav('income');
      }
    });
    root.addEventListener('change', (e) => {
      const t = e.target;
      if (t.dataset.fmv != null) { const v = +t.value; if (v > 0) c.fmv[t.dataset.fmv] = v; else delete c.fmv[t.dataset.fmv]; c.applied = false; save(); go(); }
      if (t.dataset.ftype != null) { c.types[t.dataset.ftype] = t.value; c.applied = false; save(); go(); }
    });
  };
  async function handleCas(files, password) {
    const lib = await pdfjs(); const need = []; const c = cg();
    for (const f of files) {
      try {
        const text = await extractPdfText(lib, new Uint8Array(await f.arrayBuffer()), password);
        if (!looksLikeCas(text)) { toast(`${f.name}: this does not look like a CAMS / KFintech / MF Central statement.`); continue; }
        const cas = parseCas(text);
        if (!cas.schemes.length) { toast(`${f.name}: no funds found in this statement.`); continue; }
        const s = S(); if (cas.investor.pan && !s.profile.pan) s.profile.pan = cas.investor.pan;
        if (cas.investor.pan && s.profile.pan && cas.investor.pan !== s.profile.pan) toast(`${f.name} belongs to PAN ${cas.investor.pan}, not ${s.profile.pan}.`);
        c.cas.push({ file: f.name, period: cas.period, schemes: cas.schemes, warnings: cas.warnings }); c.applied = false;
      } catch (err) { if (err?.name === 'PasswordException') need.push(f); else { console.error(err); toast(`${f.name}: could not read this PDF.`); } }
    }
    save(); go();
    if (need.length) {
      const box = document.getElementById('casPw');
      box.innerHTML = `<div class="card warn"><p><b>${need.map((f) => esc(f.name)).join(', ')}</b> is password-protected. Use the password you set when you requested the statement (MF Central uses your PAN in capitals unless you chose one).</p><div class="row"><input type="password" id="casPwIn" autocomplete="off" style="max-width:260px" aria-label="Statement password"><button id="casPwGo">Open</button></div></div>`;
      box.querySelector('#casPwGo').addEventListener('click', () => handleCas(need, box.querySelector('#casPwIn').value));
    }
  }
  let xlsxP;
  const loadXlsx = () => (xlsxP ||= new Promise((res, rej) => { if (window.XLSX) return res(window.XLSX); const sc = document.createElement('script'); sc.src = 'vendor/xlsx.mini.min.js'; sc.onload = () => res(window.XLSX); sc.onerror = rej; document.head.appendChild(sc); }));
  async function handleBroker(files) {
    const c = cg();
    for (const f of files) {
      try {
        let sheets;
        if (/\.csv$/i.test(f.name)) sheets = [[f.name, parseCsv(await f.text())]];
        else { const X = await loadXlsx(); const wb = X.read(new Uint8Array(await f.arrayBuffer()), { type: 'array', cellDates: false }); sheets = wb.SheetNames.map((n) => [n, X.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: '' })]); }
        const list = []; let skipped = 0;
        for (const [n, rows] of sheets) { if (/f&o|fno|futures|options|intraday|speculat/i.test(n)) continue; const r = parseBrokerSheet(rows, { sheetName: n }); list.push(...r.trades); skipped += r.skipped; }
        if (!list.length) { toast(`${f.name}: no sell trades with dates and values found.`); continue; }
        c.trades.push({ file: f.name, list }); c.applied = false;
        if (sheets.some(([n]) => /f&o|fno|futures|options|intraday|speculat/i.test(n))) toast('F&O and intraday sheets were skipped: they are business income and need ITR-3.');
      } catch (err) { console.error(err); toast(`${f.name}: could not read this file.`); }
    }
    save(); go();
  }

  // ---------- updated return ----------
  VIEWS.itru = () => {
    const s = S(); const u = (s.itru ||= { ay: '2025-26', taxAndInterest: 0, paid: 0, refund: 0 });
    const t = ctx.today(); const years = itruAssessmentYears(t);
    const r = itruRate(u.ay, t) || { rate: 0.25, months: 0, deadline: '' };
    const out = itruCompute({ ...u, rate: r.rate });
    return `
    <p class="eyebrow">Updated return · section 139(8A)</p>
    <h1>Fix an earlier year with ITR-U</h1>
    <p>If you left out income in an earlier return (or did not file), an updated return lets you add it within 48 months of the end of that assessment year, by paying extra tax on top.</p>
    <div class="grid">
      <div class="field"><label for="itruAy">Assessment year to update</label><select id="itruAy" data-path="itru.ay">${years.map((y) => `<option value="${y.ay}" ${y.ay === u.ay ? 'selected' : ''}>AY ${y.ay} (FY ${y.fy}) · ${Math.round(y.rate * 100)}% extra</option>`).join('')}</select></div>
      ${ctx.num('itru.taxAndInterest', 'Tax + interest on the updated income', 'Compute it with the tax calculator for that year, including 234A/B/C interest.')}
      ${ctx.num('itru.paid', 'Taxes already paid for that year', 'TDS, TCS, advance and self-assessment tax.')}
      ${ctx.num('itru.refund', 'Refund already received for that year')}
    </div>
    <div class="tiles" id="itruOut">${itruTiles(out, r)}</div>
    <div class="grid two">
      <div class="panel"><h3>Bands (time since the end of the assessment year)</h3><table class="data"><tbody><tr><td>Up to 12 months</td><td class="n">25%</td></tr><tr><td>12 to 24 months</td><td class="n">50%</td></tr><tr><td>24 to 36 months</td><td class="n">60%</td></tr><tr><td>36 to 48 months</td><td class="n">70%</td></tr></tbody></table><p class="small mute">Of the tax and interest due on the updated return.</p></div>
      <div class="panel"><h3>You cannot file ITR-U if</h3><ul class="small">${ITRU_NOT_ALLOWED.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>
    </div>
    <h2>Steps</h2><ol class="howto"><li>Pay the full amount above under e-Pay Tax → Self-Assessment Tax (300) for that assessment year.</li><li>File the ITR for that year with filing section 139(8A), and fill Schedule ITR-U (reason, amounts, challan).</li><li>E-verify within 30 days.</li></ol>`;
  };
  function itruTiles(out, r) {
    return `<div class="tile"><span>Tax + interest due</span><b>${inr(out.aggregate)}</b></div><div class="tile warn"><span>Extra tax (${Math.round(r.rate * 100)}%)</span><b>${inr(out.additional)}</b></div><div class="tile due"><span>Pay before filing</span><b>${inr(out.payable)}</b></div><div class="tile"><span>Last date</span><b>${r.deadline ? new Date(r.deadline).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '-'}</b></div>`;
  }
  ctx.LIVE.itru = () => { const u = S().itru; const r = itruRate(u.ay, ctx.today()) || { rate: 0.25 }; const el = document.getElementById('itruOut'); if (el) el.innerHTML = itruTiles(itruCompute({ ...u, rate: r.rate }), r); };

  // ---------- next-year planner ----------
  VIEWS.plan = () => {
    const s = S(); const base = taxInput();
    const pl = (s.plan ||= { growth: 10, extra80C: 0, extraNps: 0, extra80D: 0, ccd2: 0 });
    return `
    <p class="eyebrow">Plan · tax year 2026-27 (1 Apr 2026 to 31 Mar 2027)</p>
    <h1>Pay less tax next year</h1>
    <p>From 1 April 2026 the Income-tax Act, 2025 applies and "previous year" becomes "tax year". Budget 2026 kept the slab rates unchanged, so the numbers below use this year's rates on your projected income.</p>
    <div class="grid">
      ${ctx.num('plan.growth', 'Expected salary increase (%)')}
      ${ctx.num('plan.extra80C', 'Extra 80C you could invest (₹)')}
      ${ctx.num('plan.extraNps', 'Your extra NPS, 80CCD(1B) (₹)')}
      ${ctx.num('plan.extra80D', 'Extra health insurance, 80D (₹)')}
      ${ctx.num('plan.ccd2', 'Employer NPS, 80CCD(2) (₹)', 'Up to 14% of basic + DA. Counts in both regimes.')}
    </div>
    <div id="planOut">${planOut(base, pl, s)}</div>`;
  };
  function planOut(base, pl, s) {
    const g = 1 + (+pl.growth || 0) / 100;
    const sal = Object.fromEntries(Object.entries(base.salary).map(([k, v]) => [k, typeof v === 'number' && /^s17|hraReceived/.test(k) ? Math.round(v * g) : v]));
    const d = { ...base.deductions, c80: Math.min(150000, (+base.deductions.c80 || 0) + (+pl.extra80C || 0)), ccd1b: Math.min(50000, (+base.deductions.ccd1b || 0) + (+pl.extraNps || 0)), d80Self: (+base.deductions.d80Self || 0) + (+pl.extra80D || 0), ccd2: Math.max(+base.deductions.ccd2 || 0, +pl.ccd2 || 0) };
    const inp = { ...base, salary: sal, deductions: d, capitalGains: { stcg111A: 0, ltcg112A: 0, ltcgOther: 0, stcgOther: 0 }, taxesPaid: { tdsSalary: 0, tdsOther: 0, tcs: 0, advanceTax: 0, selfAssessment: 0, relief89: 0 }, filing: { ...base.filing, returnType: 'original', filingDate: '2027-07-15', dueDate: '2027-07-31' } };
    const cmp = compareRegimes(inp);
    const best = cmp.better;
    const tdsGuess = (+base.taxesPaid.tdsSalary || 0) * g;
    const other = Math.max(0, cmp[best].tax.netTax - tdsGuess);
    const sched = advanceTaxSchedule(other);
    const gaps = savingsGaps(d, { parentsSenior: base.deductions.parentsSenior });
    const fmt = (x) => new Date(x).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
    return `
      <div class="tiles"><div class="tile"><span>Projected income</span><b>${inr(cmp[best].gti)}</b></div><div class="tile"><span>New regime tax</span><b>${inr(cmp.new.tax.netTax)}</b></div><div class="tile"><span>Old regime tax</span><b>${inr(cmp.old.tax.netTax)}</b></div><div class="tile good"><span>Pick the ${best} regime, save</span><b>${inr(cmp.saving)}</b></div></div>
      <p class="small">Salaried? Tell your employer your regime choice in April so TDS is right. ${best === 'old' ? 'The old regime needs proofs submitted to your employer by January.' : ''}</p>
      <div class="grid two">
        <div class="panel"><h3>Room left to save</h3>${gaps.map((x) => `<div class="mini"><b>${esc(x.key)}</b><span class="amt">${x.room != null ? inr(x.room) + ' left' : ''}</span><p class="small">${esc(x.how)}</p></div>`).join('')}</div>
        <div class="panel"><h3>Advance tax</h3>${sched.needed ? `<p class="small">About ${inr(other)} of tax is not covered by salary TDS (for example on interest, gains or rent). Pay it in four instalments to avoid interest u/s 234B and 234C.</p><table class="data"><thead><tr><th>By</th><th class="n">Cumulative</th><th class="n">Pay</th></tr></thead><tbody>${sched.rows.map((r) => `<tr><td>${fmt(r.date)}</td><td class="n">${Math.round(r.pct * 100)}% · ${inr(r.cumulative)}</td><td class="n">${inr(r.instalment)}</td></tr>`).join('')}</tbody></table>` : '<p class="small">Your salary TDS should cover the tax, so no advance tax is expected (it is needed only when tax after TDS is ₹10,000 or more). Add other income on the Income page to re-check.</p>'}</div>
      </div>`;
  }
  ctx.LIVE.plan = () => { const el = document.getElementById('planOut'); if (el) el.innerHTML = planOut(taxInput(), S().plan, S()); };

  // ---------- notices ----------
  VIEWS.notices = () => {
    const s = S(); const n = (s.notice ||= { pick: '', read: null });
    const cur = NOTICES.find((x) => x.id === n.pick);
    return `
    <p class="eyebrow">Notice helper</p>
    <h1>Understand a notice and reply on time</h1>
    <p>Drop the notice or intimation PDF to read its section, amounts and DIN, or pick the type yourself. The PDF is read on this device only.</p>
    <label class="drop" id="dropNotice"><input type="file" id="noticeInput" accept="application/pdf,.pdf">${icon('bell', 'lg')}<strong>Notice or intimation (PDF)</strong><span class="mute small">143(1) intimations are usually protected with PAN in lower case + date of birth (ddmmyyyy).</span></label>
    <div id="noticePw"></div>
    ${n.read ? `<div class="tiles">${[['Section', n.read.section], ['Assessment year', n.read.ay], ['DIN', n.read.din], ['Demand', n.read.demand != null ? inr(n.read.demand) : null], ['Refund', n.read.refund != null ? inr(n.read.refund) : null], ['Respond by', n.read.respondBy]].filter(([, v]) => v).map(([k, v]) => `<div class="tile"><span>${k}</span><b class="sm">${esc(v)}</b></div>`).join('')}</div>` : ''}
    <div class="field" style="max-width:520px;margin-top:16px"><label for="noticePick">Type of notice</label><select id="noticePick" data-path="notice.pick"><option value="">Choose…</option>${NOTICES.map((x) => `<option value="${x.id}" ${x.id === n.pick ? 'selected' : ''}>${esc(x.title)}</option>`).join('')}</select></div>
    <div id="noticeOut">${noticeCard(cur)}</div>
    <p class="small mute">Always check a notice is genuine: every real notice has a DIN you can verify on the portal under "Authenticate notice/order issued by ITD".</p>`;
  };
  function noticeCard(cur) {
    if (!cur) return '';
    return `<div class="panel"><h2 style="margin-top:0">${esc(cur.title)}</h2><p>${esc(cur.what)}</p><p><span class="pill warn">Deadline</span> ${esc(cur.days)}</p><ol>${cur.steps.map((x) => `<li>${esc(x)}</li>`).join('')}</ol><a class="btn ghost" target="_blank" rel="noopener" href="${esc(cur.link)}">Official guide</a></div>`;
  }
  ctx.LIVE.notices = () => { const el = document.getElementById('noticeOut'); if (el) el.innerHTML = noticeCard(NOTICES.find((x) => x.id === S().notice.pick)); };
  BIND.notices = (root) => {
    const run = async (files, password) => {
      const lib = await pdfjs(); const f = files[0];
      try {
        const text = await extractPdfText(lib, new Uint8Array(await f.arrayBuffer()), password);
        const r = readNoticeText(text); const s = S();
        s.notice.read = r; if (r.match) s.notice.pick = r.match; save(); go();
        if (!r.section) toast('Could not find the section. Pick the notice type below.');
      } catch (err) {
        if (err?.name === 'PasswordException') { const box = document.getElementById('noticePw'); box.innerHTML = `<div class="card warn"><p>This PDF is password-protected.</p><div class="row"><input type="password" id="nPw" autocomplete="off" style="max-width:260px" aria-label="PDF password"><button id="nPwGo">Open</button></div></div>`; box.querySelector('#nPwGo').addEventListener('click', () => run(files, box.querySelector('#nPw').value)); } else toast('Could not read this PDF.');
      }
    };
    ctx.setupDrop(root.querySelector('#dropNotice'), root.querySelector('#noticeInput'), (files) => files.length && run(files));
  };

  // ---------- CA review pack ----------
  VIEWS.pack = () => {
    const s = S(); const inp = taxInput(); const cmp = compareRegimes(inp); const reg = chosenRegime(); const res = cmp[reg]; const fc = formChoice();
    const rows = allRows();
    const advice = buildAdvice({ ...inp, filing: { ...inp.filing, regime: reg } });
    const issues = reconcile(inp, s.portal);
    const t = (pairs) => `<table class="data"><tbody>${pairs.filter(Boolean).map(([l, v]) => `<tr><td>${esc(l)}</td><td class="n">${typeof v === 'number' ? inr(v) : esc(v)}</td></tr>`).join('')}</tbody></table>`;
    return `
    <div class="between noprint"><div><p class="eyebrow">CA review pack</p><h1>Return summary for review</h1></div><div class="row"><button id="packPrint">Print / save PDF</button><button class="ghost" id="packJson">Download data (JSON)</button></div></div>
    <article class="pack">
      <header><h2>${esc(s.profile.name || 'Taxpayer')} · PAN ${esc(s.profile.pan || '-')}</h2><p>AY 2026-27 · ${esc(fc.form)} · ${reg} regime · prepared ${new Date().toLocaleDateString('en-IN')}</p></header>
      <div class="tiles"><div class="tile"><span>Total income</span><b>${inr(res.totalIncome)}</b></div><div class="tile"><span>Tax + cess</span><b>${inr(res.tax.netTax)}</b></div><div class="tile"><span>Paid</span><b>${inr(res.paid.total)}</b></div><div class="tile ${res.refund ? 'good' : 'due'}"><span>${res.refund ? 'Refund' : 'Payable'}</span><b>${inr(res.refund || res.payable)}</b></div></div>
      <h3>Form choice</h3><p>${esc(fc.reasons.join(' '))}</p>
      <h3>Regime comparison</h3>${t([['New regime tax', cmp.new.tax.netTax], ['Old regime tax', cmp.old.tax.netTax], ['Chosen', reg], ['Difference', cmp.saving]])}
      <h3>Income</h3>${t([['Salary (net of standard deduction)', res.salary.salaryIncome], ['House property', res.houseProperty.total], ['Other sources', res.otherSources.total], ['Capital gains', res.capitalGains.total], ['Gross total income', res.gti], ['Chapter VI-A deductions', res.chapterVIA], ['Total income', res.totalIncome]])}
      <h3>Taxes paid</h3>${t([['TDS on salary', +s.taxesPaid.tdsSalary || 0], ['TDS other', +s.taxesPaid.tdsOther || 0], ['TCS', +s.taxesPaid.tcs || 0], ['Advance tax', +s.taxesPaid.advanceTax || 0], ['Self-assessment tax', +s.taxesPaid.selfAssessment || 0]])}
      ${s.form16s.length ? `<h3>Employers</h3>${t(s.form16s.map((f) => [`${f.employer || 'Employer'} (TAN ${f.tan || '-'})`, (+f.s17_1 || 0) + (+f.s17_2 || 0) + (+f.s17_3 || 0)]))}` : ''}
      ${rows.length ? `<h3>Capital gains detail (${rows.length} sales)</h3><table class="data"><thead><tr><th>Asset</th><th>Bought</th><th>Sold</th><th class="n">Cost</th><th class="n">Sale</th><th class="n">Gain</th></tr></thead><tbody>${rows.map((r) => `<tr><td>${esc(r.scheme)}</td><td>${esc(r.buyDate || '?')}</td><td>${esc(r.sellDate)}</td><td class="n">${inr(r.costForTax)}</td><td class="n">${inr(r.sale)}</td><td class="n">${inr(r.gain)}</td></tr>`).join('')}</tbody></table>` : ''}
      ${issues.length ? `<h3>Points to check against AIS</h3><ul>${issues.map((x) => `<li>${esc(x.text)}</li>`).join('')}</ul>` : ''}
      ${advice.length ? `<h3>Suggestions</h3><ul>${advice.map((a) => `<li><b>${esc(a.title)}</b>${a.saving ? ` (up to ${inr(a.saving)})` : ''}: ${esc(a.text)}</li>`).join('')}</ul>` : ''}
      <p class="small mute">Prepared with ITR assistant from the taxpayer's own documents. Figures are for review and must be checked before filing.</p>
    </article>`;
  };
  BIND.pack = (root) => {
    root.querySelector('#packPrint')?.addEventListener('click', () => { try { window.print(); } catch { toast('Printing is blocked here.'); } });
    root.querySelector('#packJson')?.addEventListener('click', () => ctx.exportJson());
  };
}

export { FY_START, FY_END, classifyScheme, computeTax };
