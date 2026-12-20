import { computeTax, compareRegimes, hraExemption, DEFAULT_DUE_DATE, BELATED_LAST_DATE, REVISED_LAST_DATE } from './tax.js';
import { QUESTIONS, decideForm } from './itrform.js';
import { buildAdvice, reconcile } from './advice.js';
import { parseForm16Text, extractPdfText } from './form16.js';
import { parsePortalJson, mergePortal } from './ais.js';
import { buildItr } from './itr.js';
import { installPremium, icon, TOOLS } from './premium.js';
import { CATEGORIES, OFFICIAL, searchOfficial, webSearchUrl, KINDS, guessKind, lockerList, lockerGet, lockerAdd, lockerDelete, lockerPut, lockerClear, filterLocker } from './library.js';

const KEY = 'itr-assistant-ay2026-27';
const PREMIUM = {};
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const inr = (v) => (v < 0 ? '−' : '') + '₹' + Math.abs(Math.round(+v || 0)).toLocaleString('en-IN');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const daysBetween = (a, b) => Math.round((new Date(b + 'T00:00:00') - new Date(a + 'T00:00:00')) / 86400000);

const STEPS = [
  ['start', 'Start'], ['documents', 'Documents'], ['questions', 'Which ITR'], ['income', 'Income & deductions'],
  ['savings', 'Tax & savings'], ['itr', 'Your ITR'], ['review', 'Review & file'],
];

function fresh() {
  return {
    profile: { name: '', pan: '', dob: '', aadhaar: '', mobile: '', email: '', address: '', ageGroup: 'normal', resident: true, employerType: 'Private' },
    filing: { returnType: 'original', originalOnTime: false, originalAck: '', originalDate: '', dueDate: DEFAULT_DUE_DATE, filingDate: today(), regime: 'new' },
    form16s: [], portal: null, portalFiles: [],
    answers: Object.fromEntries(QUESTIONS.map((q) => [q.id, q.def])),
    salary: { s17_1: 0, s17_2: 0, s17_3: 0, hraExempt: 0, ltaExempt: 0, otherExempt: 0, profTax: 0, entertainment: 0, hraReceived: 0 },
    hra: { basicDA: 0, rentPaid: 0, metro: false },
    houseProperties: [],
    otherSources: { savingsInterest: 0, fdInterest: 0, otherInterest: 0, dividend: 0, familyPension: 0, other: 0 },
    capitalGains: { stcg111A: 0, ltcg112A: 0, ltcgOther: 0, stcgOther: 0 },
    deductions: { c80: 0, c80ccc: 0, ccd1: 0, ccd1b: 0, ccd2: 0, d80Self: 0, d80Parents: 0, selfSenior: false, parentsSenior: false, e80: 0, g80: 0, eeb80: 0, disability: 0, rentPaidNoHRA: 0, other: 0 },
    taxesPaid: { tdsSalary: 0, tdsOther: 0, tcs: 0, advanceTax: 0, selfAssessment: 0, relief89: 0 },
    banks: [],
    reviewed: {},
    visited: {},
    cg: { cas: [], trades: [], fmv: {}, types: {}, applied: false },
    itru: { ay: '2025-26', taxAndInterest: 0, paid: 0, refund: 0 },
    plan: { growth: 10, extra80C: 0, extraNps: 0, extra80D: 0, ccd2: 0 },
    notice: { pick: '', read: null },
    step: 'start',
  };
}

let state = load();
function load() {
  const hot = window.claude?.hot?.data;
  if (hot && hot.profile) return { ...fresh(), ...hot };
  try { const s = JSON.parse(localStorage.getItem(KEY) || 'null'); if (s) return { ...fresh(), ...s }; } catch { /* storage blocked */ }
  return fresh();
}
let saveT;
function save() {
  clearTimeout(saveT);
  saveT = setTimeout(() => { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* ignore */ } PREMIUM.renderSummary?.(); }, 200);
}
window.claude?.hot?.snapshot?.(() => state);

function toast(msg) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2600);
}

function getPath(path) { return path.split('.').reduce((o, k) => (o == null ? o : o[k]), state); }
function setPath(path, val) {
  const ks = path.split('.'); let o = state;
  for (let i = 0; i < ks.length - 1; i++) o = o[ks[i]];
  o[ks[ks.length - 1]] = val;
}

// ---------- derived ----------
function taxInput() {
  const s = { ...state.salary };
  return { ...state, salary: s };
}
function chosenRegime() {
  const cmp = compareRegimes(taxInput());
  if (!cmp.oldAllowed) return 'new';
  return state.filing.regime === 'old' ? 'old' : 'new';
}
function result() { return computeTax(taxInput(), chosenRegime()); }
function formChoice() { return decideForm(state.answers); }

// ---------- form fields ----------
function num(path, label, help = '', attrs = '') {
  const v = getPath(path);
  return `<div class="field"><label for="f-${path}">${label}</label><input id="f-${path}" data-path="${path}" type="number" inputmode="decimal" min="0" step="1" value="${esc(v || '')}" placeholder="0" ${attrs}>${help ? `<small>${help}</small>` : ''}</div>`;
}
function text(path, label, help = '', type = 'text') {
  const v = getPath(path);
  return `<div class="field"><label for="f-${path}">${label}</label><input id="f-${path}" data-path="${path}" type="${type}" value="${esc(v || '')}">${help ? `<small>${help}</small>` : ''}</div>`;
}
function select(path, label, opts, help = '') {
  const v = String(getPath(path));
  return `<div class="field"><label for="f-${path}">${label}</label><select id="f-${path}" data-path="${path}">${opts.map(([k, l]) => `<option value="${esc(k)}" ${String(k) === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>${help ? `<small>${help}</small>` : ''}</div>`;
}
function check(path, label) {
  return `<div class="field checks"><label><input type="checkbox" id="f-${path}" data-path="${path}" ${getPath(path) ? 'checked' : ''}> ${label}</label></div>`;
}

function bindFields(root, onChange) {
  root.addEventListener('input', (e) => {
    const el = e.target; const path = el.dataset.path; if (!path) return;
    let v;
    if (el.type === 'checkbox') v = el.checked;
    else if (el.type === 'number') v = el.value === '' ? 0 : Number(el.value);
    else if (el.tagName === 'SELECT' && (el.value === 'true' || el.value === 'false')) v = el.value === 'true';
    else v = el.value;
    setPath(path, v); save(); onChange?.(path);
  });
}

// ---------- shell ----------
const STEP_ICON = { start: 'user', documents: 'doc', questions: 'check', income: 'chart', savings: 'chart', itr: 'doc', review: 'check' };
const EXTRA = ['home', 'library', 'tools', 'gains', 'itru', 'plan', 'notices', 'pack'];
function renderNav(page) {
  const idx = STEPS.findIndex(([k]) => k === state.step);
  const prog = PREMIUM.progress?.();
  const ok = Object.fromEntries((prog?.items || []).map(([k, , v]) => [k, v]));
  const link = (k, label, ic, extra = '') => `<a href="#${k}" class="${extra}" ${k === page ? 'aria-current="page"' : ''}>${ic}<span>${label}</span></a>`;
  $('#side').innerHTML = `
    <a class="brand" href="#home"><span class="logo">₹</span><span>ITR assistant<small>AY 2026-27</small></span></a>
    <nav aria-label="Main">
      ${link('home', 'Dashboard', icon('home'))}
      <p class="navh">Your return</p>
      ${STEPS.map(([k, l], i) => link(k, l, `<span class="num ${ok[k] ? 'ok' : ''}">${ok[k] ? icon('check') : i + 1}</span>`, i < idx ? 'done' : '')).join('')}
      <p class="navh">Tools</p>
      ${TOOLS.map(([k, l, ic]) => link(k, l, icon(ic))).join('')}
      ${link('library', 'Library', icon('book'))}
    </nav>
    <div class="side-foot small"><p>Your data stays in this browser. Nothing is uploaded.</p><button class="ghost" data-reset>Clear my data</button></div>`;
  const tabs = [['home', 'Home', 'home'], [STEPS.some(([k]) => k === page) ? page : state.step || 'start', 'Return', 'doc'], ['gains', 'Gains', 'chart'], ['tools', 'Tools', 'tools'], ['library', 'Library', 'book']];
  $('#tabbar').innerHTML = tabs.map(([k, l, ic]) => `<a href="#${k}" ${k === page || (l === 'Return' && STEPS.some(([s]) => s === page)) || (l === 'Tools' && ['itru', 'plan', 'notices', 'pack'].includes(page)) ? 'aria-current="page"' : ''}>${icon(ic)}<span>${l}</span></a>`).join('');
  const stepIdx = STEPS.findIndex(([k]) => k === page);
  $('#crumb').innerHTML = stepIdx >= 0 ? `<span class="small mute">Step ${stepIdx + 1} of ${STEPS.length}</span><div class="stepbar">${STEPS.map(([k], i) => `<i class="${i <= stepIdx ? 'on' : ''}"></i>`).join('')}</div>` : '';
  document.body.classList.remove('nav-open');
}
function renderDeadline() {
  const t = today(); const el = $('#deadline');
  let msg = '';
  if (t <= BELATED_LAST_DATE) {
    const d = daysBetween(t, BELATED_LAST_DATE);
    msg = `Last date for a belated or revised return without the revision fee is <strong>31 Dec 2026</strong>: ${d} day${d === 1 ? '' : 's'} left. A belated return must use the new tax regime and carries a late fee of up to ₹5,000.`;
  } else if (t <= REVISED_LAST_DATE) {
    msg = 'The belated-return window closed on 31 Dec 2026. A return filed on time can still be revised until <strong>31 Mar 2027</strong> (fee under s.234I). Otherwise only an updated return (ITR-U) is possible.';
  }
  el.hidden = !msg; el.innerHTML = msg ? `<div class="wrap">${msg}</div>` : '';
}
function nav(step) { if (location.hash !== '#' + step) location.hash = step; else go(); }
function go() {
  const h = location.hash.slice(1);
  const page = EXTRA.includes(h) ? h : STEPS.some(([k]) => k === h) ? h : 'home';
  if (STEPS.some(([k]) => k === page)) state.step = page;
  state.visited = { ...state.visited, [page]: true };
  save(); renderNav(page);
  const main = $('#main');
  main.innerHTML = VIEWS[page]();
  const fresh = main.cloneNode(true); main.replaceWith(fresh); // drop old listeners
  bindFields(fresh, () => LIVE[page]?.());
  BIND[page]?.(fresh);
  LIVE[page]?.();
  PREMIUM.renderSummary?.();
  document.body.dataset.page = page;
  window.scrollTo({ top: 0 });
}
function footerNav(prev, next, nextLabel = 'Continue') {
  return `<div class="row end noprint" style="margin-top:24px">${prev ? `<button class="ghost" data-go="${prev}">Back</button>` : ''}${next ? `<button data-go="${next}">${nextLabel}</button>` : ''}</div>`;
}

// ---------- views ----------
const VIEWS = {
  start() {
    const p = state.profile;
    return `
    <p class="eyebrow">Step 1</p>
    <h1>About you and this return</h1>
    <p>These details fill in automatically from your Form 16, AIS and pre-filled JSON. Check them, or type them in.</p>
    <h2>About this return</h2>
    <div class="grid">
      ${select('filing.returnType', 'Type of return', [['original', 'First return for this year'], ['revised', 'Revising a return already filed']])}
      ${text('filing.filingDate', 'Date you will file', 'Used for late fee and interest.', 'date')}
      ${text('filing.dueDate', 'Due date u/s 139(1)', 'Change only if CBDT extended it.', 'date')}
      ${select('profile.ageGroup', 'Your age during FY 2025-26', [['normal', 'Below 60'], ['senior', '60 to 79'], ['super', '80 or above']])}
      ${select('profile.employerType', 'Employer category', [['Private', 'Private / others'], ['Central Government', 'Central Government'], ['State Government', 'State Government'], ['PSU', 'Public sector undertaking'], ['Pensioners', 'Pensioner'], ['Not Applicable', 'Not applicable']])}
    </div>
    <div id="revisedBox" ${state.filing.returnType === 'revised' ? '' : 'hidden'}>
      <div class="grid" style="margin-top:14px">
        ${text('filing.originalAck', 'Acknowledgement number of the original return')}
        ${text('filing.originalDate', 'Date of the original return', '', 'date')}
        ${check('filing.originalOnTime', 'The original return was filed on or before the due date')}
      </div>
    </div>
    <h2>Your details</h2>
    <p class="mute small">These fill in automatically from your Form 16 and the portal's pre-filled JSON. You can also type them.</p>
    <div class="grid">
      ${text('profile.name', 'Full name (as per PAN)')}
      ${text('profile.pan', 'PAN')}
      ${text('profile.dob', 'Date of birth')}
      ${text('profile.aadhaar', 'Aadhaar number', '12-digit number; enrolment ID is no longer accepted.')}
      ${text('profile.mobile', 'Mobile')}
      ${text('profile.email', 'Email', '', 'email')}
      ${text('profile.address', 'Address')}
    </div>
    ${footerNav(null, 'documents')}`;
  },

  documents() {
    const f16 = state.form16s;
    const portal = state.portal;
    return `
    <h1>Upload your documents</h1>
    <p>Add every Form 16 you received for FY 2025-26 (one per employer), then the AIS and pre-filled JSON from the portal.</p>
    <div class="grid" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,360px),1fr))">
      <label class="drop" id="dropF16"><input type="file" id="f16Input" accept="application/pdf,.pdf" multiple>
        <strong>Form 16 (PDF)</strong><span class="mute small">Drop files here or tap to choose. Part A and Part B, any number of employers.</span></label>
      <label class="drop" id="dropJson"><input type="file" id="jsonInput" accept="application/json,.json" multiple>
        <strong>AIS / pre-filled data (JSON)</strong><span class="mute small">Drop the JSON files downloaded from the e-filing portal.</span></label>
    </div>
    <div id="pwBox"></div>
    <details class="card soft"><summary>How do I get the AIS and pre-filled JSON?</summary>
      <p>The income-tax portal does not allow third-party apps to log in on your behalf (only registered e-Return Intermediaries get API access). Downloading the files yourself takes two minutes:</p>
      <ol class="howto">
        <li>Log in at <a href="https://www.incometax.gov.in/iec/foportal/" target="_blank" rel="noopener">incometax.gov.in</a> with your PAN.</li>
        <li><b>Pre-filled JSON:</b> e-File → Income Tax Returns → Download Pre-Filled Data → choose AY 2026-27 → Download JSON.</li>
        <li><b>AIS JSON:</b> Services → Annual Information Statement (AIS) → Proceed → AIS tab → FY 2025-26 → Download AIS as JSON. Also look at the TIS tab for the summary.</li>
        <li>Drop both files above. They are read only in this browser.</li>
      </ol>
      <p class="small mute">The AIS PDF is password-protected with your PAN in lower case followed by your date of birth (ddmmyyyy). Use the JSON here; it has the same data.</p>
    </details>

    <h2>Form 16 found ${f16.length ? `<span class="tag">${f16.length}</span>` : ''}</h2>
    ${f16.length ? f16.map((f, i) => form16Card(f, i)).join('') : '<p class="mute">No Form 16 yet. If you had no salary, skip this.</p>'}
    ${f16.length ? '' : `<button class="ghost" id="addF16Manual">Enter a Form 16 by hand</button>`}

    <h2>From the portal</h2>
    ${portal ? portalCard(portal) : '<p class="mute">No AIS or pre-filled JSON yet. You can continue and enter other income by hand, but AIS is what the department will match your return against.</p>'}
    ${footerNav('start', 'questions')}`;
  },

  questions() {
    const res = formChoice();
    return `
    <h1>Which ITR form should you file?</h1>
    <p>Answer these and the form updates as you go. Hints from your documents are marked.</p>
    <div class="hero" style="margin-top:8px">
      <div class="l" id="qList">${QUESTIONS.map((q) => questionRow(q)).join('')}</div>
      <div class="r" id="formResult">${formResultHtml(res)}</div>
    </div>
    ${footerNav('documents', 'income')}`;
  },

  income() {
    const hp = state.houseProperties;
    return `
    <h1>Income and deductions</h1>
    <p>Figures from your Form 16 and AIS are already filled in. Check each one against your documents.</p>
    <div class="card ok" id="liveTax"></div>
    <h2>Salary</h2>
    <div class="grid">
      ${num('salary.s17_1', 'Salary u/s 17(1)')}
      ${num('salary.s17_2', 'Perquisites u/s 17(2)')}
      ${num('salary.s17_3', 'Profits in lieu of salary u/s 17(3)')}
      ${num('salary.ltaExempt', 'LTA exemption u/s 10(5)', 'Old regime only.')}
      ${num('salary.hraExempt', 'HRA exemption u/s 10(13A)', 'Old regime only. Use the calculator below if your Form 16 shows 0.')}
      ${num('salary.otherExempt', 'Other exempt allowances u/s 10', 'Gratuity, leave encashment on retirement etc.')}
      ${num('salary.profTax', 'Professional tax paid', 'Old regime only, max ₹2,500.')}
    </div>
    <details class="card soft"><summary>HRA calculator</summary>
      <div class="grid">
        ${num('salary.hraReceived', 'HRA received in the year')}
        ${num('hra.basicDA', 'Basic + DA for the year')}
        ${num('hra.rentPaid', 'Rent paid in the year')}
        ${check('hra.metro', 'Lived in Delhi, Mumbai, Kolkata or Chennai')}
      </div>
      <div class="between"><p id="hraOut" class="small"></p><button class="ghost" id="hraApply">Use this HRA exemption</button></div>
      <p class="small mute">If rent is above ₹1 lakh a year, the landlord's PAN is needed. Keep rent receipts.</p>
    </details>

    <h2>House property</h2>
    <div id="hpList">${hp.map((h, i) => hpRow(h, i)).join('')}</div>
    <div class="row"><button class="ghost" id="addSelf">Add self-occupied house</button><button class="ghost" id="addLet">Add let-out house</button></div>

    <h2>Other income</h2>
    <div class="grid">
      ${num('otherSources.savingsInterest', 'Savings bank interest')}
      ${num('otherSources.fdInterest', 'FD / RD / post office interest')}
      ${num('otherSources.dividend', 'Dividends')}
      ${num('otherSources.otherInterest', 'Interest on IT refund / other')}
      ${num('otherSources.familyPension', 'Family pension')}
      ${num('otherSources.other', 'Any other income')}
    </div>

    <h2>Capital gains</h2>
    <p class="small mute">Take these from your broker's or CAMS / KFintech capital gains statement for 1 Apr 2025 to 31 Mar 2026.</p>
    <div class="grid">
      ${num('capitalGains.ltcg112A', 'Long-term gains: listed shares, equity funds (112A)', 'Up to ₹1.25 lakh is tax free.')}
      ${num('capitalGains.stcg111A', 'Short-term gains: listed shares, equity funds (111A)', 'Taxed at 20%. Needs ITR-2.')}
      ${num('capitalGains.ltcgOther', 'Other long-term gains (property, gold, etc.)', 'Taxed at 12.5%. Needs ITR-2.')}
      ${num('capitalGains.stcgOther', 'Other short-term gains (debt funds etc.)', 'Taxed at slab rate. Needs ITR-2.')}
    </div>

    <h2>Deductions</h2>
    <p class="small mute">Only payments made between 1 Apr 2025 and 31 Mar 2026 count. Most apply only in the old regime; employer NPS (80CCD(2)) counts in both.</p>
    <div class="grid">
      ${num('deductions.c80', '80C: EPF, PPF, ELSS, LIC, tuition, home-loan principal', 'Max ₹1.5 lakh together with 80CCC and 80CCD(1).')}
      ${num('deductions.ccd1', '80CCD(1): your NPS contribution within 80C')}
      ${num('deductions.ccd1b', '80CCD(1B): extra NPS', 'Max ₹50,000.')}
      ${num('deductions.ccd2', '80CCD(2): employer NPS', 'Both regimes.')}
      ${num('deductions.d80Self', '80D: health insurance, self & family')}
      ${num('deductions.d80Parents', '80D: health insurance, parents')}
      ${check('deductions.parentsSenior', 'Parents are 60 or older')}
      ${num('deductions.e80', '80E: education loan interest')}
      ${num('deductions.g80', '80G: eligible donation amount', 'After the 50% / 100% rule, as per Form 10BE.')}
      ${num('deductions.eeb80', '80EEA / 80EEB: housing / EV loan interest')}
      ${num('deductions.disability', '80DD / 80DDB / 80U')}
      ${num('deductions.rentPaidNoHRA', '80GG: rent paid (no HRA in salary)')}
    </div>

    <h2>Taxes already paid</h2>
    <div class="grid">
      ${num('taxesPaid.tdsSalary', 'TDS on salary (all Form 16s)')}
      ${num('taxesPaid.tdsOther', 'TDS on other income (26AS / AIS)')}
      ${num('taxesPaid.tcs', 'TCS')}
      ${num('taxesPaid.advanceTax', 'Advance tax paid')}
      ${num('taxesPaid.selfAssessment', 'Self-assessment tax paid')}
      ${num('taxesPaid.relief89', 'Relief u/s 89 (salary arrears)', 'Needs Form 10E filed on the portal.')}
    </div>

    <h2>Bank accounts</h2>
    <div id="bankList">${state.banks.map((b, i) => bankRow(b, i)).join('') || '<p class="mute small">Add at least one pre-validated account for the refund.</p>'}</div>
    <button class="ghost" id="addBank">Add bank account</button>
    ${footerNav('questions', 'savings')}`;
  },

  savings() {
    const input = taxInput();
    const cmp = compareRegimes(input);
    const chosen = chosenRegime();
    const max = Math.max(cmp.old.tax.netTax, cmp.new.tax.netTax, 1);
    const advice = buildAdvice({ ...input, filing: { ...input.filing, regime: chosen } });
    const issues = reconcile(input, state.portal);
    const res = cmp[chosen];
    return `
    <h1>${res.refund ? `You get a refund of ${inr(res.refund)}` : res.payable ? `You need to pay ${inr(res.payable)}` : 'Nothing to pay, no refund'}</h1>
    <p>Under the <b>${chosen}</b> regime, on a total income of ${inr(res.totalIncome)}, after ${inr(res.paid.total)} already paid.</p>
    <section class="hero">
      <div class="l">
        <h2 style="margin-top:0">Old vs new regime</h2>
        <div class="bars">
          ${['new', 'old'].map((k) => `<div class="bar ${cmp.better === k ? 'best' : ''}"><span>${k === 'new' ? 'New regime' : 'Old regime'}</span><div class="t"><i style="width:${(cmp[k].tax.netTax / max) * 100}%"></i></div><b>${inr(cmp[k].tax.netTax)}</b></div>`).join('')}
        </div>
        <p class="small mute">Tax including cess, before interest and late fee.</p>
        <div class="field" style="max-width:340px">
          <label for="regimeSel">Regime for this return</label>
          <select id="regimeSel" ${cmp.oldAllowed ? '' : 'disabled'}>
            <option value="new" ${chosen === 'new' ? 'selected' : ''}>New regime (default)</option>
            <option value="old" ${chosen === 'old' ? 'selected' : ''}>Old regime</option>
          </select>
          ${cmp.oldAllowed ? '' : '<small>A return filed after the due date must use the new regime (s.115BAC(6)).</small>'}
        </div>
      </div>
      <div class="r">
        <p class="small">${cmp.better === chosen ? `You save this by using the ${chosen} regime` : 'Extra tax compared with the other regime'}</p>
        <p class="big">${inr(cmp.saving)}</p>
        <p>${cmp.better === 'new' ? 'The new regime is cheaper for you.' : cmp.oldAllowed ? 'The old regime is cheaper for you.' : 'The old regime would be cheaper, but cannot be chosen for a late return.'}</p>
      </div>
    </section>
    ${issues.length ? `<h2>Check these against AIS</h2>${issues.map((x) => `<div class="card ${x.level === 'warn' ? 'warn' : 'soft'}">${esc(x.text)}</div>`).join('')}` : ''}
    ${res.interest.late && (res.interest.fee234F || res.interest.int234A || res.interest.int234B) ? `<div class="card warn">Filing after ${esc(res.interest.dueDate)}: late fee u/s 234F ${inr(res.interest.fee234F)}, interest u/s 234A ${inr(res.interest.int234A)}${res.interest.int234B ? `, u/s 234B ${inr(res.interest.int234B)}` : ''}.</div>` : ''}
    <h2>Ways to cut your tax</h2>
    <h3>Claim what you already paid for</h3>
    ${advice.filter((a) => a.kind !== 'next').map(suggHtml).join('') || '<p class="mute">Nothing missing that we can see.</p>'}
    <h3>Plan for next year</h3>
    ${advice.filter((a) => a.kind === 'next').map(suggHtml).join('')}
    ${footerNav('income', 'itr', 'See my filled ITR')}`;
  },

  itr() {
    const fc = formChoice();
    if (!fc.supported) {
      return `<h1>You need ${fc.form}</h1><div class="card warn">${fc.reasons.map(esc).join(' ')} This assistant fills ITR-1 and ITR-2. Your tax computation on the previous step is still valid, but file ${fc.form} on the portal (or with a CA), since business schedules such as P&amp;L and balance sheet are needed.</div>${footerNav('savings', 'review')}`;
    }
    const res = result();
    const secs = buildItr(taxInput(), res, fc.form);
    return `
    <div class="between"><h1>${fc.form} for AY 2026-27</h1><div class="row noprint"><button class="ghost" id="printBtn">Print / save PDF</button></div></div>
    <p>${esc(fc.reasons.join(' '))} Every figure below is what goes into the matching field on the portal.</p>
    <div class="itr">${secs.map((s) => `<section><h3>${esc(s.title)}</h3>
      ${s.rows.length ? `<table><tbody>${s.rows.map(([l, v]) => `<tr><td>${esc(l)}</td><td class="n">${typeof v === 'number' ? inr(v) : esc(v)}</td></tr>`).join('')}</tbody></table>` : ''}
      ${s.note ? `<p class="note">${esc(s.note)}</p>` : ''}</section>`).join('')}</div>
    ${footerNav('savings', 'review', 'Review and file')}`;
  },

  review() {
    const fc = formChoice();
    const res = result();
    const items = [
      ['pan', 'My PAN, name, date of birth and Aadhaar are correct and PAN is linked with Aadhaar.'],
      ['salary', 'Salary matches every Form 16 and the salary in AIS.'],
      ['tds', 'TDS claimed matches Form 26AS / AIS (not just Form 16).'],
      ['other', 'All interest, dividends and capital gains shown in AIS are included.'],
      ['deductions', 'I have proofs for every deduction (receipts, premium certificates, Form 10BE).'],
      ['regime', `I am filing under the ${res.regime} regime.`],
      ['bank', 'My refund bank account is pre-validated on the portal.'],
      ['form', `I will file ${fc.form}.`],
    ];
    const done = items.every(([k]) => state.reviewed[k]);
    return `
    <h1>Review before you file</h1>
    <p>Tick each item after you have checked it. The export unlocks when everything is ticked.</p>
    <div class="hero">
      <div class="l checks" id="reviewList">${items.map(([k, l]) => `<label><input type="checkbox" data-path="reviewed.${k}" ${state.reviewed[k] ? 'checked' : ''}> ${esc(l)}</label>`).join('')}</div>
      <div class="r">
        <p class="small">${fc.form} · ${res.regime} regime</p>
        <p class="big">${res.refund ? inr(res.refund) : inr(res.payable)}</p>
        <p>${res.refund ? 'refund due' : res.payable ? 'to pay before filing' : 'nothing to pay'}</p>
      </div>
    </div>
    <div class="row noprint">
      <button id="exportBtn" ${done ? '' : 'disabled'}>Download my return data (JSON)</button>
      <button class="ghost" id="copyBtn" ${done ? '' : 'disabled'}>Copy summary</button>
      <label class="btn ghost" style="border:1px solid var(--line);background:transparent;color:var(--ink)">Restore from file<input type="file" id="importInput" accept=".json" hidden></label>
    </div>
    <p class="small mute">The download is a backup of everything you entered and the computed return, for your records or to continue later. The portal's offline utility uses its own JSON format, so file using the online form with the figures from the previous step.</p>
    <h2>How to file on the portal</h2>
    <ol class="howto">
      ${res.payable ? `<li>Pay ${inr(res.payable)} first: e-File → e-Pay Tax → New payment → Income Tax → AY 2026-27 → Self-Assessment Tax (300). Enter the challan in "Taxes paid" and come back here to recheck.</li>` : ''}
      <li>Log in at incometax.gov.in → e-File → Income Tax Returns → File Income Tax Return.</li>
      <li>Choose AY 2026-27, mode Online, status Individual, then ${esc(fc.form)}.</li>
      <li>Filing type: ${state.filing.returnType === 'revised' ? 'Revised return u/s 139(5) with the original acknowledgement number' : res.interest.late ? 'Belated return u/s 139(4)' : 'On or before due date u/s 139(1)'}.</li>
      <li>On the regime question, answer ${res.regime === 'new' ? '"Yes" to the new regime' : '"No" to opt out of the new regime'}.</li>
      <li>Go through each schedule and match the pre-filled numbers with the "Your ITR" page. Edit where they differ.</li>
      <li>Check the tax summary shows ${res.refund ? `a refund of ${inr(res.refund)}` : res.payable ? 'nil payable after your challan' : 'nil payable'}. Small differences in interest u/s 234C are normal.</li>
      <li>Submit and e-verify within 30 days with Aadhaar OTP or net banking.</li>
    </ol>
    ${footerNav('itr', null)}`;
  },
};

// ---------- view parts ----------
const F16_FIELDS = [
  ['s17_1', 'Salary 17(1)'], ['s17_2', 'Perquisites 17(2)'], ['s17_3', 'Profits 17(3)'],
  ['hraExempt', 'HRA exempt'], ['ltaExempt', 'LTA exempt'], ['profTax', 'Professional tax'],
  ['c80', '80C'], ['ccd1b', '80CCD(1B)'], ['ccd2', '80CCD(2)'], ['d80', '80D'], ['tds', 'TDS deducted'],
];
function form16Card(f, i) {
  return `<div class="card" data-f16="${i}">
    <div class="between"><div><b>${esc(f.employer || 'Employer')}</b> <span class="mute small">TAN ${esc(f.tan || '-')} · ${esc(f.file || 'entered by hand')}${f.assessmentYear && f.assessmentYear !== '2026-27' ? ` · <b>AY ${esc(f.assessmentYear)}: wrong year?</b>` : ''}</span></div>
    <button class="ghost" data-del16="${i}">Remove</button></div>
    <div class="scroll"><table><tbody>
      <tr><td>Employer name</td><td><input data-path="form16s.${i}.employer" value="${esc(f.employer || '')}" style="text-align:left"></td></tr>
      <tr><td>TAN</td><td><input data-path="form16s.${i}.tan" value="${esc(f.tan || '')}" style="text-align:left"></td></tr>
      ${F16_FIELDS.map(([k, l]) => `<tr><td>${l}${f.found && !f.found.includes(k) && k !== 'tds' ? ' <span class="tag grey">not found</span>' : ''}</td><td><input type="number" inputmode="decimal" data-path="form16s.${i}.${k}" value="${esc(f[k] ?? '')}" placeholder="0"></td></tr>`).join('')}
    </tbody></table></div>
    ${f.regime ? `<p class="small mute">Employer deducted TDS under the ${f.regime} regime.</p>` : ''}
  </div>`;
}
function portalCard(p) {
  const rows = [
    ['Name', p.name], ['PAN', p.pan], ['Salary (AIS / prefill)', p.salary], ['TDS on salary', p.tdsSalary], ['TDS on other income', p.tdsOther],
    ['Savings interest', p.savingsInterest], ['Deposit interest', p.fdInterest], ['Dividends', p.dividend],
    ['Sale of shares / MF (sale value)', p.securitiesSale], ['Rent received', p.rent],
  ].filter(([, v]) => v != null && v !== '');
  return `<div class="card">
    <p class="small mute">Read from: ${esc(state.portalFiles.join(', '))}</p>
    <div class="scroll"><table><tbody>${rows.map(([l, v]) => `<tr><td>${l}</td><td class="n">${typeof v === 'number' ? inr(v) : esc(v)}</td></tr>`).join('')}
    ${(p.banks || []).map((b) => `<tr><td>Bank</td><td class="n">${esc(b.bank)} ${esc(b.ifsc)} ${esc(b.account)}</td></tr>`).join('')}</tbody></table></div>
    ${p.entries?.length ? `<details><summary>${p.entries.length} AIS entries</summary><div class="scroll"><table><thead><tr><th>Type</th><th class="n">Amount</th><th class="n">TDS</th><th>Details</th></tr></thead><tbody>${p.entries.map((e) => `<tr><td>${esc(e.category)}</td><td class="n">${e.amount != null ? inr(e.amount) : ''}</td><td class="n">${e.tds != null ? inr(e.tds) : ''}</td><td class="small">${esc(e.description)}</td></tr>`).join('')}</tbody></table></div></details>` : ''}
    <div class="row"><button class="ghost" id="reapplyPortal">Apply these figures again</button><button class="ghost" id="clearPortal">Remove portal data</button></div>
  </div>`;
}
function questionRow(q) {
  const v = !!state.answers[q.id];
  const hint = hintFor(q.id);
  const hidden = q.dependsOn && !state.answers[q.dependsOn];
  return `<div class="q" ${hidden ? 'hidden' : ''} data-q="${q.id}"><div><p>${esc(q.q)}</p>${q.help ? `<small>${esc(q.help)}</small>` : ''}${hint ? `<small><span class="tag">From your documents</span> ${esc(hint)}</small>` : ''}</div>
    <div class="seg" role="group" aria-label="${esc(q.q)}"><button data-ans="${q.id}" data-v="1" aria-pressed="${v}">Yes</button><button data-ans="${q.id}" data-v="0" aria-pressed="${!v}">No</button></div></div>`;
}
function hintFor(id) {
  const p = state.portal || {};
  const total = result().gti;
  if (id === 'above50L' && total > 5000000) return `Your income adds up to ${inr(total)}.`;
  if (id === 'stcg' && p.securitiesSale) return `AIS shows sale of securities worth ${inr(p.securitiesSale)}. Check your capital gains statement.`;
  if (id === 'ltcgBig' && (+state.capitalGains.ltcg112A > 125000)) return `You entered LTCG of ${inr(state.capitalGains.ltcg112A)}.`;
  if (id === 'resident' && state.profile.resident === false) return 'Marked non-resident.';
  return '';
}
function formResultHtml(r) {
  return `<p class="small">Your form</p><p class="big">${r.form}</p><p>${r.reasons.map(esc).join(' ')}</p>${r.supported ? '' : '<p class="small">This assistant computes tax for you but fills only ITR-1 and ITR-2.</p>'}`;
}
function hpRow(h, i) {
  return `<div class="card" data-hp="${i}"><div class="between"><b>House ${i + 1}: ${h.type === 'let' ? 'let out' : 'self-occupied'}</b><button class="ghost" data-delhp="${i}">Remove</button></div>
    <div class="grid">
      ${h.type === 'let' ? num(`houseProperties.${i}.rent`, 'Rent received in the year') + num(`houseProperties.${i}.municipalTax`, 'Municipal tax paid') : ''}
      ${num(`houseProperties.${i}.interest`, 'Home-loan interest for the year', h.type === 'let' ? 'No limit for let-out, but loss set-off is capped at ₹2 lakh.' : 'Old regime only, max ₹2 lakh.')}
      ${text(`houseProperties.${i}.address`, 'Address')}
    </div></div>`;
}
function bankRow(b, i) {
  return `<div class="card"><div class="grid">
    ${text(`banks.${i}.bank`, 'Bank name')}${text(`banks.${i}.ifsc`, 'IFSC')}${text(`banks.${i}.account`, 'Account number')}
    ${check(`banks.${i}.refund`, 'Use for refund')}</div>
    <button class="ghost" data-delbank="${i}">Remove</button></div>`;
}
function suggHtml(a) {
  return `<div class="sugg"><h3>${esc(a.title)}</h3><span class="amt">${a.saving ? 'up to ' + inr(a.saving) : ''}</span><p>${esc(a.text)}</p></div>`;
}

// ---------- live updates ----------
const LIVE = {
  start() { $('#revisedBox').hidden = state.filing.returnType !== 'revised'; },
  income() {
    const cmp = compareRegimes(taxInput());
    const r = cmp[chosenRegime()];
    $('#liveTax').innerHTML = `<div class="between"><span>Total income ${inr(r.totalIncome)} · tax ${inr(r.tax.netTax)} (${r.regime} regime)</span><b>${r.refund ? 'Refund ' + inr(r.refund) : r.payable ? 'Payable ' + inr(r.payable) : 'Nil'}</b></div>`;
    const h = hraExemption({ hraReceived: state.salary.hraReceived, basicDA: state.hra.basicDA, rentPaid: state.hra.rentPaid, metro: state.hra.metro });
    $('#hraOut').textContent = `Exempt HRA works out to ${inr(h)}.`;
  },
  documents() {},
};

// ---------- event binding per view ----------
const BIND = {
  start() {},
  documents(root) {
    setupDrop($('#dropF16', root), $('#f16Input', root), handleForm16Files);
    setupDrop($('#dropJson', root), $('#jsonInput', root), handleJsonFiles);
    root.addEventListener('click', (e) => {
      const d = e.target.closest('[data-del16]');
      if (d) { state.form16s.splice(+d.dataset.del16, 1); applyForm16(); save(); go(); }
    });
    $('#addF16Manual', root)?.addEventListener('click', () => { state.form16s.push({ employer: '', tan: '', file: '' }); save(); go(); });
    $('#reapplyPortal', root)?.addEventListener('click', () => { applyPortal(true); toast('Portal figures applied.'); });
    $('#clearPortal', root)?.addEventListener('click', () => { state.portal = null; state.portalFiles = []; save(); go(); });
    root.addEventListener('change', (e) => { if (e.target.dataset.path?.startsWith('form16s.')) { applyForm16(); save(); } });
  },
  questions(root) {
    root.addEventListener('click', (e) => {
      const b = e.target.closest('[data-ans]'); if (!b) return;
      state.answers[b.dataset.ans] = b.dataset.v === '1';
      if (b.dataset.ans === 'resident') state.profile.resident = state.answers.resident;
      save();
      $$('[data-q]', root).forEach((row) => {
        const q = QUESTIONS.find((x) => x.id === row.dataset.q);
        row.hidden = !!(q.dependsOn && !state.answers[q.dependsOn]);
        row.querySelectorAll('[data-ans]').forEach((btn) => btn.setAttribute('aria-pressed', String((btn.dataset.v === '1') === !!state.answers[q.id])));
      });
      $('#formResult', root).innerHTML = formResultHtml(formChoice());
    });
  },
  income(root) {
    $('#hraApply', root).addEventListener('click', () => {
      state.salary.hraExempt = hraExemption({ hraReceived: state.salary.hraReceived, basicDA: state.hra.basicDA, rentPaid: state.hra.rentPaid, metro: state.hra.metro });
      save(); go(); toast('HRA exemption updated.');
    });
    $('#addSelf', root).addEventListener('click', () => { state.houseProperties.push({ type: 'self', interest: 0, address: '' }); save(); go(); });
    $('#addLet', root).addEventListener('click', () => { state.houseProperties.push({ type: 'let', rent: 0, municipalTax: 0, interest: 0, address: '' }); save(); go(); });
    $('#addBank', root).addEventListener('click', () => { state.banks.push({ bank: '', ifsc: '', account: '', refund: !state.banks.length }); save(); go(); });
    root.addEventListener('click', (e) => {
      const h = e.target.closest('[data-delhp]'); if (h) { state.houseProperties.splice(+h.dataset.delhp, 1); save(); go(); }
      const b = e.target.closest('[data-delbank]'); if (b) { state.banks.splice(+b.dataset.delbank, 1); save(); go(); }
    });
  },
  savings(root) {
    $('#regimeSel', root).addEventListener('change', (e) => { state.filing.regime = e.target.value; save(); go(); });
  },
  itr(root) {
    $('#printBtn', root)?.addEventListener('click', () => { try { window.print(); } catch { toast('Printing is blocked here. Open the app in its own tab.'); } });
  },
  review(root) {
    root.addEventListener('change', () => {
      const all = $$('#reviewList input', root).every((x) => x.checked);
      $('#exportBtn', root).disabled = !all; $('#copyBtn', root).disabled = !all;
    });
    $('#exportBtn', root).addEventListener('click', exportJson);
    $('#copyBtn', root).addEventListener('click', copySummary);
    $('#importInput', root).addEventListener('change', async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try { const d = JSON.parse(await f.text()); state = { ...fresh(), ...(d.data || d) }; save(); toast('Restored.'); nav('start'); }
      catch { toast('That file could not be read.'); }
    });
  },
};

function setupDrop(zone, input, handler) {
  input.addEventListener('change', () => { handler([...input.files]); input.value = ''; });
  zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('over'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('over'));
  zone.addEventListener('drop', (e) => { e.preventDefault(); zone.classList.remove('over'); handler([...e.dataTransfer.files]); });
}

// ---------- file handling ----------
let pdfjsP;
function pdfjs() {
  pdfjsP ||= import('../vendor/pdf.min.mjs').then((m) => {
    m.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdf.worker.min.mjs', import.meta.url).href;
    return m;
  });
  return pdfjsP;
}

async function handleForm16Files(files, password) {
  const lib = await pdfjs();
  const needPw = [];
  for (const file of files) {
    try {
      const data = new Uint8Array(await file.arrayBuffer());
      const text = await extractPdfText(lib, data, password);
      const r = parseForm16Text(text);
      if (!r.found.length && !r.tan) { toast(`${file.name}: no Form 16 fields found. Enter it by hand.`); }
      mergeForm16({ file: file.name, employer: r.employer, tan: r.tan, assessmentYear: r.assessmentYear, regime: r.regime, found: r.found, ...r.fields, pan: r.employeePan });
    } catch (err) {
      if (err?.name === 'PasswordException') needPw.push(file);
      else { console.error(err); toast(`${file.name}: could not read this PDF.`); }
    }
  }
  applyForm16(); save(); go();
  if (needPw.length) askPassword(needPw);
}
function mergeForm16(f) {
  // Part A and Part B may come as separate PDFs from the same employer: merge by TAN.
  const ex = f.tan && state.form16s.find((x) => x.tan === f.tan);
  if (ex) {
    for (const [k, v] of Object.entries(f)) if (v != null && v !== '' && (ex[k] == null || ex[k] === '' || ex[k] === 0)) ex[k] = v;
    ex.found = [...new Set([...(ex.found || []), ...(f.found || [])])];
  } else state.form16s.push(f);
}
function askPassword(files) {
  const box = $('#pwBox');
  box.innerHTML = `<div class="card warn"><p><b>${files.map((f) => esc(f.name)).join(', ')}</b> ${files.length > 1 ? 'are' : 'is'} password-protected. Employers usually use your PAN (in capitals or lower case), sometimes with your date of birth.</p>
    <div class="row"><input type="password" id="pdfPw" autocomplete="off" style="max-width:260px" aria-label="PDF password"><button id="pwGo">Open</button></div></div>`;
  $('#pwGo').addEventListener('click', () => handleForm16Files(files, $('#pdfPw').value));
}

function applyForm16() {
  const L = state.form16s;
  if (!L.length) return;
  const sum = (k) => L.reduce((a, f) => a + (+f[k] || 0), 0);
  const max = (k) => L.reduce((a, f) => Math.max(a, +f[k] || 0), 0);
  Object.assign(state.salary, {
    s17_1: sum('s17_1'), s17_2: sum('s17_2'), s17_3: sum('s17_3'),
    hraExempt: sum('hraExempt'), ltaExempt: sum('ltaExempt'),
    otherExempt: sum('gratuityExempt') + sum('leaveEncashExempt'),
    profTax: sum('profTax'), entertainment: sum('entertainment'),
  });
  Object.assign(state.deductions, { c80: max('c80'), ccd1b: max('ccd1b'), ccd2: sum('ccd2'), d80Self: max('d80') || state.deductions.d80Self, e80: max('e80') || state.deductions.e80, g80: max('g80') || state.deductions.g80 });
  state.taxesPaid.tdsSalary = sum('tds');
  state.taxesPaid.relief89 = sum('relief89') || state.taxesPaid.relief89;
  if (!state.profile.pan) state.profile.pan = L.find((f) => f.pan)?.pan || '';
  const reg = L.find((f) => f.regime)?.regime;
  if (reg) state.filing.regime = reg;
}

async function handleJsonFiles(files) {
  const parsed = [];
  for (const file of files) {
    try {
      const json = JSON.parse(await file.text());
      parsed.push(parsePortalJson(json));
      state.portalFiles.push(file.name);
    } catch { toast(`${file.name}: not a readable JSON file. Some AIS downloads are encrypted; use the pre-filled JSON or enter figures by hand.`); }
  }
  if (!parsed.length) return;
  state.portal = mergePortal([...(state.portal ? [state.portal] : []), ...parsed]);
  applyPortal(false); save(); go();
  toast('Portal data read. Check the figures below.');
}
function applyPortal(force) {
  const p = state.portal; if (!p) return;
  const pr = state.profile;
  for (const k of ['name', 'pan', 'dob', 'email', 'mobile', 'address', 'aadhaar']) if (p[k] && (force || !pr[k])) pr[k] = p[k];
  const os = state.otherSources;
  for (const k of ['savingsInterest', 'fdInterest', 'dividend']) if (p[k] != null && (force || !os[k])) os[k] = p[k];
  if (p.tdsOther != null && (force || !state.taxesPaid.tdsOther)) state.taxesPaid.tdsOther = p.tdsOther;
  if (!state.form16s.length && p.tdsSalary != null) state.taxesPaid.tdsSalary = p.tdsSalary;
  if (!state.form16s.length && p.salary && !state.salary.s17_1) state.salary.s17_1 = p.salary;
  for (const b of p.banks || []) if (!state.banks.some((x) => x.account === b.account)) state.banks.push({ bank: b.bank, ifsc: b.ifsc, account: b.account, refund: !state.banks.length });
  save();
}

// ---------- export ----------
function download(name, text) {
  try {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  } catch { /* blocked */ }
}
function exportJson() {
  const res = result(); const fc = formChoice();
  const payload = { app: 'itr-assistant', assessmentYear: '2026-27', exportedAt: new Date().toISOString(), form: fc.form, computation: res, itr: buildItr(taxInput(), res, fc.form), data: state };
  download(`ITR-${state.profile.pan || 'draft'}-AY2026-27.json`, JSON.stringify(payload, null, 2));
  toast('Downloaded. If nothing downloaded, use Copy summary.');
}
async function copySummary() {
  const res = result(); const fc = formChoice();
  const lines = buildItr(taxInput(), res, fc.form).flatMap((s) => [`\n## ${s.title}`, ...s.rows.map(([l, v]) => `${l}: ${typeof v === 'number' ? inr(v) : v}`)]);
  try { await navigator.clipboard.writeText(`${fc.form} AY 2026-27\n${lines.join('\n')}`); toast('Summary copied.'); }
  catch { toast('Copy was blocked by the browser.'); }
}

// ---------- premium ----------
// ---------- library ----------
VIEWS.library = () => `
  <h1>ITR library</h1>
  <p>Search official income-tax documents and keep your own tax papers in one place. Official links open the Income Tax Department's own sites. Your files stay in this browser.</p>
  <div class="tabs row" role="tablist">
    <button role="tab" class="ghost" data-libtab="official" aria-selected="true">Official documents</button>
    <button role="tab" class="ghost" data-libtab="mine" aria-selected="false">My documents</button>
  </div>
  <section id="libOfficial">
    <div class="grid" style="grid-template-columns:minmax(0,2fr) minmax(0,1fr)">
      <div class="field"><label for="libQ">Search official documents</label><input id="libQ" type="search" placeholder="e.g. refund, e-verify, ITR-2, notice, 10-IEA" autocomplete="off"></div>
      <div class="field"><label for="libCat">Topic</label><select id="libCat"><option value="">All topics</option>${CATEGORIES.map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('')}</select></div>
    </div>
    <p class="small mute" id="libCount"></p>
    <div id="libResults"></div>
    <div class="card soft" id="libWeb">
      <p class="small" style="margin:0 0 8px">Not here? Search the department's websites directly.</p>
      <div class="row"><a class="btn ghost" id="libWebBtn" target="_blank" rel="noopener" href="${webSearchUrl('ITR AY 2026-27')}">Search incometax.gov.in</a>
      <a class="btn ghost" target="_blank" rel="noopener" href="https://www.incometax.gov.in/iec/foportal/">Open the e-filing portal</a></div>
    </div>
  </section>
  <section id="libMine" hidden>
    <label class="drop" id="dropLocker"><input type="file" id="lockerInput" multiple>
      <strong>Add your documents</strong><span class="mute small">Form 16, AIS, 26AS, filed ITR, ITR-V, investment proofs, rent receipts, notices. Any file type. Stored only on this device.</span></label>
    <div class="grid" style="grid-template-columns:minmax(0,2fr) minmax(0,1fr);margin-top:14px">
      <div class="field"><label for="lockQ">Search my documents</label><input id="lockQ" type="search" placeholder="Name, type, year or note" autocomplete="off"></div>
      <div class="field"><label for="lockKind">Type</label><select id="lockKind"><option value="">All types</option>${KINDS.map((k) => `<option>${esc(k)}</option>`).join('')}</select></div>
    </div>
    <div id="lockList"><p class="mute">Loading…</p></div>
  </section>
  ${footerNav(null, state.step, 'Back to my return')}`;

function officialCard(d) {
  const cat = CATEGORIES.find(([k]) => k === d.cat)?.[1] || '';
  const host = new URL(d.url).hostname.replace(/^www\./, '');
  return `<a class="card doc" href="${esc(d.url)}" target="_blank" rel="noopener"><span class="small mute">${esc(cat)} · ${esc(host)}</span><b>${esc(d.title)}</b><span class="small">${esc(d.desc)}</span></a>`;
}
const fmtSize = (n) => (n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
const FY_OPTS = ['2025-26', '2024-25', '2023-24', '2022-23', '2026-27'];
function lockerRow(d) {
  return `<div class="card" data-lock="${esc(d.id)}">
    <div class="between"><div><b>${esc(d.name)}</b><br><span class="small mute">${esc(d.kind)} · FY ${esc(d.fy)} · ${fmtSize(d.size)} · added ${new Date(d.added).toLocaleDateString('en-IN')}</span></div>
    <div class="row"><button class="ghost" data-lockopen="${esc(d.id)}">Open</button><button class="ghost" data-lockdel="${esc(d.id)}">Delete</button></div></div>
    <div class="grid" style="margin-top:10px">
      <div class="field"><label>Type</label><select data-lockkind="${esc(d.id)}">${KINDS.map((k) => `<option ${k === d.kind ? 'selected' : ''}>${esc(k)}</option>`).join('')}</select></div>
      <div class="field"><label>Financial year</label><select data-lockfy="${esc(d.id)}">${FY_OPTS.map((k) => `<option ${k === d.fy ? 'selected' : ''}>${k}</option>`).join('')}</select></div>
      <div class="field"><label>Note</label><input data-locknote="${esc(d.id)}" value="${esc(d.note)}" placeholder="e.g. employer, policy no."></div>
    </div></div>`;
}

BIND.library = (root) => {
  const showTab = (t) => {
    $$('[data-libtab]', root).forEach((b) => b.setAttribute('aria-selected', String(b.dataset.libtab === t)));
    $('#libOfficial', root).hidden = t !== 'official'; $('#libMine', root).hidden = t !== 'mine';
    sessionStorage.setItem('libtab', t);
  };
  root.addEventListener('click', (e) => { const b = e.target.closest('[data-libtab]'); if (b) showTab(b.dataset.libtab); });
  showTab(sessionStorage.getItem('libtab') || 'official');

  const q = $('#libQ', root); const cat = $('#libCat', root);
  const run = () => {
    const list = searchOfficial(q.value, cat.value);
    $('#libResults', root).innerHTML = list.length ? `<div class="docs">${list.map(officialCard).join('')}</div>` : '<p class="mute">No official document in this list matches. Try the website search below.</p>';
    $('#libCount', root).textContent = q.value || cat.value ? `${list.length} of ${OFFICIAL.length} documents` : `${OFFICIAL.length} official documents and pages`;
    $('#libWebBtn', root).href = webSearchUrl(q.value.trim() || 'ITR AY 2026-27');
  };
  q.addEventListener('input', run); cat.addEventListener('change', run); run();

  let all = [];
  const lq = $('#lockQ', root); const lk = $('#lockKind', root); const box = $('#lockList', root);
  const draw = () => {
    const list = filterLocker(all, lq.value, lk.value);
    box.innerHTML = !all.length ? '<p class="mute">No documents yet. Add your Form 16, AIS, filed returns and proofs here to find them quickly next year.</p>'
      : list.length ? list.map(lockerRow).join('') : '<p class="mute">Nothing matches.</p>';
  };
  const reload = () => lockerList().then((a) => { all = a; draw(); }).catch((err) => { box.innerHTML = `<p class="card warn">${esc(err.message || 'This browser blocks local storage, so My documents is not available here.')}</p>`; });
  lq.addEventListener('input', draw); lk.addEventListener('change', draw);
  setupDrop($('#dropLocker', root), $('#lockerInput', root), async (files) => {
    try { for (const f of files) await lockerAdd(f, guessKind(f.name), '2025-26'); toast(`${files.length} file${files.length === 1 ? '' : 's'} saved on this device.`); } catch (err) { toast(err.message || 'Could not save the file.'); }
    reload();
  });
  box.addEventListener('click', async (e) => {
    const o = e.target.closest('[data-lockopen]'); const d = e.target.closest('[data-lockdel]');
    if (o) { const r = await lockerGet(o.dataset.lockopen); if (!r) return; const url = URL.createObjectURL(r.blob); const a = document.createElement('a'); a.href = url; if (!/pdf|image|text|json/.test(r.type || '')) a.download = r.name; a.target = '_blank'; a.rel = 'noopener'; a.click(); setTimeout(() => URL.revokeObjectURL(url), 60000); }
    if (d) { if (d.dataset.armed) { await lockerDelete(d.dataset.lockdel); toast('Deleted.'); reload(); } else { d.dataset.armed = '1'; d.textContent = 'Tap to confirm'; setTimeout(() => { delete d.dataset.armed; d.textContent = 'Delete'; }, 3000); } }
  });
  const upd = async (id, patch) => { const r = await lockerGet(id); if (r) { await lockerPut({ ...r, ...patch }); const i = all.findIndex((x) => x.id === id); if (i >= 0) all[i] = { ...all[i], ...patch }; } };
  box.addEventListener('change', (e) => { const t = e.target; if (t.dataset.lockkind) upd(t.dataset.lockkind, { kind: t.value }); if (t.dataset.lockfy) upd(t.dataset.lockfy, { fy: t.value }); });
  box.addEventListener('input', (e) => { const t = e.target; if (t.dataset.locknote) { clearTimeout(t._t); t._t = setTimeout(() => upd(t.dataset.locknote, { note: t.value }), 300); } });
  reload();
};

Object.assign(PREMIUM, { VIEWS, BIND, LIVE, esc, inr, toast, save, go, nav, pdfjs, taxInput, chosenRegime, formChoice, setupDrop, num, today, exportJson, state: () => state });
installPremium(PREMIUM);
$('#menuBtn').addEventListener('click', () => document.body.classList.toggle('nav-open'));
$('#scrim').addEventListener('click', () => document.body.classList.remove('nav-open'));

// ---------- boot ----------
document.addEventListener('click', (e) => {
  const g = e.target.closest('[data-go]'); if (g) { e.preventDefault(); nav(g.dataset.go); }
});
function resetClick(b) {
  if (b.dataset.armed) { try { localStorage.removeItem(KEY); } catch { /* ignore */ } state = fresh(); lockerClear(); delete b.dataset.armed; b.textContent = 'Clear my data'; nav('home'); toast('All data and saved documents cleared from this device.'); return; }
  b.dataset.armed = '1'; b.textContent = 'Tap again to clear'; setTimeout(() => { delete b.dataset.armed; b.textContent = 'Clear my data'; }, 4000);
}
$('#resetBtn').addEventListener('click', (e) => resetClick(e.currentTarget));
$('#side').addEventListener('click', (e) => { const b = e.target.closest('[data-reset]'); if (b) resetClick(b); });
let deferredInstall;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredInstall = e; $('#installBtn').hidden = false; });
$('#installBtn').addEventListener('click', async () => { if (!deferredInstall) return; deferredInstall.prompt(); deferredInstall = null; $('#installBtn').hidden = true; });
if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('sw.js').catch(() => { /* not available here (e.g. sandboxed preview) */ });
}
window.addEventListener('hashchange', go);
renderDeadline();
go();
