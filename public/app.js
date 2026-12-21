/* ============================================================
   ITR Assistant — Meridian shell.
   Home is the readiness board; each area opens as a guided
   chevron path. Engines (tax, gains, statements, export) are
   unchanged and carry their own tests.
   ============================================================ */
'use strict';
var T = window.TaxEngine, L = window.ITRLogic, P = window.DocParse,
    X = window.ITRExport, G = window.Gains, St = window.Statements,
    C = window.ITRChecks, PDF = window.SheetPDF, TL = window.ITRTools, V = window.Vault, VDA = window.VDA;
var fmt = L.fmt;
var KEY = 'itr-assistant-v2';

/* ---------------- state ---------------- */
function freshState(){ return {
  view: 'board', stage: null, step: 0, started: false,
  assessmentYear: '2026-27', filingType: 'ORIGINAL', residentialStatus: 'RES',
  personal: { name:'', pan:'', dob:'', fatherName:'', aadhaar:'', email:'', mobile:'',
              addressLine1:'', locality:'', city:'', stateCode:'', pincode:'', employerCategory:'OTH' },
  salary: { gross:0, basicPlusDA:0, professionalTax:0, entertainmentAllowance:0,
            exempt:{ hra:0, lta:0, childrenEducation:0, hostel:0, conveyanceDisabled:0, transferAllowance:0, tourTravel:0, other:0 } },
  houseProperties: [],
  capitalGains: { stcg111A_post23Jul2024:0, stcg111A_pre23Jul2024:0, stcgOtherSlabRate:0,
                  ltcg112A_post23Jul2024:0, ltcg112A_pre23Jul2024:0, ltcg112_at125:0, ltcg112_at20Indexed:0, exemptions54:0 },
  otherSources: { savingsInterest:0, depositInterest:0, dividend:0, familyPension:0, lottery115BB:0, other:0, agricultural:0 },
  business: { netProfit:0, speculativeProfit:0, section:'44AD', turnoverBanking:0, turnoverCash:0, grossReceipts:0, tradeName:'', natureCode:'' },
  vda: { netIncome:0, rows:[], imported:null },
  answers: {}, deductions: {}, relief: { s89:0, s90_91:0 },
  d80c: { active:false, items:{} },
  hra: { received:0, rentPaid:0, city:'' },
  taxesPaid: { tdsSalary:0, tdsOther:0, tcs:0, advanceTax:0, selfAssessmentTax:0, lateFee234F:0 },
  bank: { ifsc:'', bankName:'', accountNo:'', accountType:'SB' },
  regimeChoice: 'auto', computeInterest: false, monthsAfterDueDate: 0, deferredAdvanceTax: false,
  docs: [], ais: null, form16s: [], as26: null, prefill: null, provenance: {},
  pnl: { trades: [], computed: [], fmv: {}, sources: [], applied: false, pending: null, lastError: '' },
  broughtForwardLosses: [],
  updatedReturn: { refundReceived:0 },
  itru: { ay:'', taxAndInterest:0, paid:0, refund:0 },
  plan: { growth:8, extra80C:0, extraNps:0, extra80D:0, employerNps:0 },
  notice: { pick:'', read:null },
  al: { immovable: [], movable: {}, liabilities: 0 },
  fa: { accounts: [], holdings: [] },
  tool: null,
  visited: {}
}; }
var S = freshState();

/* ---------------- family profiles ----------------
   Each person's return is its own draft. "self" keeps the original key so
   an existing draft carries over untouched. */
var PROFILES_KEY = 'simplyitr-profiles';
function profiles(){
  try { var r = JSON.parse(localStorage.getItem(PROFILES_KEY) || 'null'); if (r && r.list && r.list.length) return r; } catch(e){}
  return { current:'self', list:[{ id:'self', label:'Me' }] };
}
function saveProfiles(r){ try{ localStorage.setItem(PROFILES_KEY, JSON.stringify(r)); }catch(e){} }
function storeKey(id){ id = id || profiles().current; return id === 'self' ? KEY : KEY + ':' + id; }
function currentProfile(){ var r = profiles(); return r.list.filter(function(p){ return p.id === r.current; })[0] || r.list[0]; }
function switchProfile(id){
  save();
  var r = profiles(); r.current = id; saveProfiles(r);
  S = freshState(); load();
  if (!hasDraft()){ S.view='stage'; S.stage='you'; S.step=0; }
  else { S.view='board'; S.stage=null; }
  render(); window.scrollTo(0,0);
}
function addProfile(label){
  var r = profiles(), id = 'p' + Date.now().toString(36);
  r.list.push({ id:id, label: String(label).slice(0,40) }); saveProfiles(r);
  switchProfile(id);
}
function removeProfile(id){
  if (id === 'self') return;
  var r = profiles();
  try { localStorage.removeItem(storeKey(id)); } catch(e){}
  r.list = r.list.filter(function(p){ return p.id !== id; });
  if (r.current === id) r.current = 'self';
  saveProfiles(r);
  S = freshState(); load(); render();
}

function save(){ try{ localStorage.setItem(storeKey(), JSON.stringify(S)); }catch(e){} }
function load(){ try{ var r = localStorage.getItem(storeKey()); if (r) deepMerge(S, JSON.parse(r)); }catch(e){} }
function hasDraft(){ try{ return !!localStorage.getItem(storeKey()); }catch(e){ return false; } }
function deepMerge(t, s){
  Object.keys(s||{}).forEach(function(k){
    if (s[k] && typeof s[k]==='object' && !Array.isArray(s[k]) && t[k] && typeof t[k]==='object' && !Array.isArray(t[k])) deepMerge(t[k], s[k]);
    else t[k] = s[k];
  });
}
function get(p){ return p.split('.').reduce(function(o,k){ return o==null?undefined:o[k]; }, S); }
function set(p, v){ var k=p.split('.'), o=S; for (var i=0;i<k.length-1;i++){ if (o[k[i]]==null) o[k[i]]={}; o=o[k[i]]; } o[k[k.length-1]]=v; save(); }

/* ---------------- DOM ---------------- */
function h(html){ var d=document.createElement('div'); d.innerHTML=html.trim(); return d; }
function esc(s){ return String(s==null?'':s).replace(/[&<>"']/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
function $(s,r){ return (r||document).querySelector(s); }
function $$(s,r){ return Array.prototype.slice.call((r||document).querySelectorAll(s)); }

function money(path, label, help, opts){
  opts = opts || {};
  var v = get(path) || 0, pr = S.provenance[path];
  return '<label class="f"><span>'+esc(label)+(pr?'<span class="tag '+pr.kind+'">'+esc(pr.label)+'</span>':'')+
    (opts.required?'<span class="tag req">required</span>':'')+'</span>'+
    (help?'<em>'+help+'</em>':'')+
    '<input type="number" inputmode="decimal" step="1" data-path="'+path+'" value="'+(v||'')+'" placeholder="0"'+
    (opts.err?' class="err"':'')+'></label>';
}
function text(path, label, help, ph, attrs){
  return '<label class="f"><span>'+esc(label)+'</span>'+(help?'<em>'+help+'</em>':'')+
    '<input type="text" data-path="'+path+'" value="'+esc(get(path)||'')+'" placeholder="'+esc(ph||'')+'" '+(attrs||'')+'></label>';
}
function selectF(path, label, options, help){
  var v = get(path);
  return '<label class="f"><span>'+esc(label)+'</span>'+(help?'<em>'+help+'</em>':'')+
    '<select data-path="'+path+'">'+options.map(function(o){
      return '<option value="'+esc(o[0])+'"'+(String(v)===String(o[0])?' selected':'')+'>'+esc(o[1])+'</option>'; }).join('')+'</select></label>';
}
function bindInputs(root){
  $$('[data-path]', root).forEach(function(el){
    el.addEventListener('change', function(){
      var p = el.getAttribute('data-path');
      var val = el.type==='number' ? (el.value===''?0:parseFloat(el.value)) : el.value;
      if (el.tagName==='SELECT' && (val==='true'||val==='false')) val = val==='true';
      set(p, val);
      if (el.type==='number' && S.provenance[p]){ delete S.provenance[p]; save(); }
      render();
    });
  });
}
function kvRows(pairs){
  return pairs.filter(function(p){ return p[1]!=null; }).map(function(p){
    return '<div class="kv"><span>'+esc(p[0])+'</span><b>&#8377;'+fmt(p[1])+'</b></div>'; }).join('');
}

/* ---------------- dialogs & files ---------------- */
function sheet(html, onOpen){
  var w = $('#sheetWrap'), body = $('#sheetBody'), done = $('#sheetDone');
  body.innerHTML = html;
  w.classList.remove('hide');
  applyLang(w);
  function close(){ w.classList.add('hide'); done.onclick = w.onclick = null; }
  done.onclick = close;
  w.onclick = function(e){ if (e.target === w) close(); };
  if (onOpen) onOpen(body, close);
  return close;
}

function dialog(o){
  return new Promise(function(res){
    var w=$('#modalWrap'), inp=$('#modalInput'), ok=$('#modalOk'), ca=$('#modalCancel');
    $('#modalTitle').textContent=o.title||''; $('#modalBody').textContent=o.body||'';
    if (o.input){ inp.classList.remove('hide'); inp.value=o.value||''; inp.type=o.password?'password':'text'; inp.placeholder=o.placeholder||''; }
    else inp.classList.add('hide');
    ok.textContent=o.okLabel||'OK'; ca.textContent=o.cancelLabel||'Cancel';
    ca.classList.toggle('hide', !!o.noCancel);
    ok.className = 'btn sm' + (o.danger?' danger':'');
    w.classList.remove('hide');
    applyLang(w);
    if (o.input) setTimeout(function(){ inp.focus(); }, 60);
    function done(v){ w.classList.add('hide'); ok.onclick=ca.onclick=inp.onkeydown=w.onclick=null; res(v); }
    ok.onclick=function(){ done(o.input?(inp.value||''):true); };
    ca.onclick=function(){ done(o.input?null:false); };
    inp.onkeydown=function(e){ if (e.key==='Enter') ok.click(); };
    w.onclick=function(e){ if (e.target===w && !o.input) ca.click(); };
  });
}
function say(t,b){ return dialog({title:t, body:b, noCancel:true, okLabel:'Got it'}); }

var _dl;
async function saveFile(name, content, mime){
  if (_dl === undefined){
    try { _dl = (window.claude && window.claude.use) ? await window.claude.use('downloads') : null; }
    catch(e){ _dl = null; }
  }
  if (_dl && _dl.save){ try { await _dl.save({filename:name, data:content}); return true; } catch(e){} }
  try {
    var b = new Blob([content], {type:mime||'application/octet-stream'});
    var a = document.createElement('a'); a.href = URL.createObjectURL(b); a.download = name;
    document.body.appendChild(a); a.click();
    setTimeout(function(){ URL.revokeObjectURL(a.href); a.remove(); }, 1500);
    return true;
  } catch(e){ return false; }
}
async function copyText(btn, s){
  try { await navigator.clipboard.writeText(s); var w=btn.textContent; btn.textContent='Copied';
        setTimeout(function(){ btn.textContent=w; }, 1600); }
  catch(e){ say('Could not copy','Your browser blocked the clipboard. Select the text and copy it by hand.'); }
}

/* ---------------- derived ---------------- */
function ageFromDob(dob){
  if (!dob) return 30;
  var d = new Date(dob); if (isNaN(d)) return 30;
  var ay = parseInt(S.assessmentYear.split('-')[0],10);
  var end = new Date(Date.UTC(ay,2,31));
  var a = end.getUTCFullYear()-d.getUTCFullYear(), m = end.getUTCMonth()-d.getUTCMonth();
  if (m<0 || (m===0 && end.getUTCDate()<d.getUTCDate())) a--;
  return a;
}
/* While the 80C breakdown is in use, its items are the 80C figure. */
function sync80C(){
  if (S.d80c && S.d80c.active) S.deductions.s80C = T.sum80C(S.d80c.items);
}
function buildInput(){
  sync80C();
  var i = JSON.parse(JSON.stringify(S));
  i.age = ageFromDob(S.personal.dob);
  i.cgDisposals = [];
  if (S.pnl.applied && S.pnl.trades.length){ try { var sm = pnlSummary(); if (sm && sm.fifo) i.cgDisposals = sm.fifo.disposals; } catch(e){} }
  i.dueDate = T.dueDateFor(S.assessmentYear, formResult().form, S.answers.isAudit === true);
  return i;
}
function comparison(){ return T.compare(buildInput()); }
function chosen(c){ return S.regimeChoice==='old'?c.old : S.regimeChoice==='new'?c.new : c[c.recommended]; }
function formResult(){
  return L.determineForm(Object.assign({}, S.answers, {
    residentialStatus: S.residentialStatus, filingType: S.filingType, regimeOptedOut: S.regimeChoice==='old' }));
}
function targetFyStart(){ return parseInt(S.assessmentYear.split('-')[0],10) - 1; }
function prov(p,k,l){ S.provenance[p] = {kind:k,label:l}; }
function fmtDate(iso){
  if (!iso) return '';
  var d = new Date(iso);
  return d.getUTCDate()+' '+['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][d.getUTCMonth()]+' '+d.getUTCFullYear();
}
function daysToBelated(){
  var r = T.YEAR_RULES[S.assessmentYear];
  return Math.ceil((new Date(r.belatedDate) - new Date())/(1000*60*60*24));
}

/* ============================================================
   Stages and panels
   ============================================================ */
var STAGES = [
  { id:'you',    label:'You' },
  { id:'docs',   label:'Documents' },
  { id:'income', label:'Income' },
  { id:'pnl',    label:'Import P&L' },
  { id:'ded',    label:'Deductions' },
  { id:'paid',   label:'Taxes paid' },
  { id:'review', label:'Review' }
];

function incomeQuestions(){
  return L.QUESTIONS.filter(function(q){
    if (q.section !== 'Income') return false;
    if (!q.showIf) return true;
    return Object.keys(q.showIf).every(function(k){ return S.answers[k] === q.showIf[k]; });
  });
}

function panelsFor(stage){
  var a = S.answers, out = [];
  if (stage === 'you'){
    out.push(P_start()); out.push(P_profile()); out.push(P_bank());
  } else if (stage === 'docs'){
    out.push(P_docs());
  } else if (stage === 'income'){
    incomeQuestions().forEach(function(q){ out.push(P_question(q)); });
    out.push(P_disclosures());
    if (a.hasSalary) out.push(P_salary());
    if (a.numHouseProperties && a.numHouseProperties !== '0') out.push(P_house());
    if (a.hasBusiness || a.hasFnO || a.isPartnerInFirm) out.push(P_business());
    if (a.hasVDA) out.push(P_vda());
    out.push(P_other());
    if (a.hasBroughtForwardLoss) out.push(P_losses());
    if (a.totalIncomeOver50L) out.push(P_al());
    if (a.hasForeignAssets) out.push(P_fa());
  } else if (stage === 'pnl'){
    out.push(P_pnl());
    if (a.hasCapitalGains) out.push(P_cg());
  } else if (stage === 'ded'){
    out.push(P_deductions()); out.push(P_regime());
  } else if (stage === 'paid'){
    out.push(P_paid());
  } else if (stage === 'review'){
    out.push(P_compute()); out.push(P_advice()); out.push(P_review()); out.push(P_export());
  }
  return out;
}

/* progress of a stage: 0..1, plus status and chips for the board */
function stageState(id){
  var panels = panelsFor(id), v = S.visited[id] || {};
  var blocked = [], doneCount = 0;
  panels.forEach(function(p){
    var b = p.blockers ? p.blockers() : [];
    if (b.length) blocked = blocked.concat(b);
    else if (v[p.id]) doneCount++;
  });
  var total = Math.max(1, panels.length);
  var pct = Math.min(1, doneCount/total);
  var status = blocked.length ? 'blocked' : (pct >= 1 ? 'done' : (doneCount ? 'active' : 'todo'));
  return { id:id, panels:panels, pct:pct, done:doneCount, total:panels.length, blockers:blocked, status:status };
}
function stageIndex(id){ for (var i=0;i<STAGES.length;i++) if (STAGES[i].id===id) return i; return 0; }
function allStageStates(){ return STAGES.map(function(s){ return Object.assign({label:s.label}, stageState(s.id)); }); }

/* ============================================================
   Panels
   ============================================================ */
function P_start(){
  return { id:'start', title:'Which year, and what kind of return',
    recap: function(){
      var out = [{q:'Year', a:'AY '+S.year}];
      if (S.filingType) out.push({q:'Return', a:S.filingType});
      return out;
    },
    blockers: function(){ return []; },
    html: function(){
      var rules = T.YEAR_RULES[S.assessmentYear], d = daysToBelated();
      return '<h1>Which year are you filing for?</h1>'+
        '<p class="sec" style="font-size:15px;line-height:24px;max-width:620px">Everything that follows &mdash; the slabs, the forms, the deadlines &mdash; comes from this one answer.</p>'+
        '<div class="stack" style="max-width:640px;margin-bottom:var(--space-6)">'+
        Object.keys(T.YEAR_RULES).map(function(k){
          var r = T.YEAR_RULES[k];
          return '<button class="opt'+(S.assessmentYear===k?' on':'')+'" data-ay="'+k+'" type="button">'+
            '<span class="ring"><i></i></span><span class="t"><b>'+esc(r.label)+'</b>'+
            '<span>Governed by the '+esc(r.act)+'. Due '+fmtDate(r.dueDate)+' ('+fmtDate(r.dueDateBusiness)+' for ITR-3 and ITR-4 without audit, '+fmtDate(r.dueDateAudit)+' for audit cases), belated until '+fmtDate(r.belatedDate)+'.</span></span></button>';
        }).join('')+'</div>'+
        (d >= 0 && d < 30
          ? '<div class="callout '+(d<12?'bad':'warn')+'" style="max-width:640px"><b>'+d+' day'+(d===1?'':'s')+' left to file a belated return</b>'+
            '<div>The window for '+esc(rules.label)+' closes on '+fmtDate(rules.belatedDate)+'.</div></div>'
          : (d < 0 ? '<div class="callout bad" style="max-width:640px"><b>The belated window has closed</b><div>Only an updated return under s.139(8A) remains, with additional tax.</div></div>' : ''))+
        '<h3 style="margin-top:var(--space-6)">What kind of return is this?</h3>'+
        '<div class="stack" style="max-width:640px">'+
        [['ORIGINAL','Original','On or before the due date'],
         ['BELATED','Belated','After the due date'],
         ['REVISED','Revised','Correcting a return already filed'],
         ['UPDATED','Updated return (ITR-U)','Under s.139(8A)']].map(function(o){
          return '<button class="opt'+(S.filingType===o[0]?' on':'')+'" data-ft="'+o[0]+'" type="button">'+
            '<span class="ring"><i></i></span><span class="t"><b>'+esc(o[1])+'</b><span>'+esc(o[2])+'</span></span></button>'; }).join('')+
        '</div>'+
        (S.filingType==='BELATED' ? '<div class="callout bad" style="max-width:640px;margin-top:var(--space-4)"><b>A belated return must use the new regime</b>'+
          '<div>Section 115BAC(6) does not permit opting for the old regime once the due date has passed. A late fee of &#8377;5,000 applies (&#8377;1,000 up to &#8377;5 lakh of total income), plus 1% a month under s.234A, and business and capital losses can no longer be carried forward.</div></div>' : '')+
        (S.filingType==='UPDATED' ? '<div class="callout bad" style="max-width:640px;margin-top:var(--space-4)"><b>ITR-U cannot create a refund</b>'+
          '<div>An updated return cannot reduce your tax, claim or increase a refund, or declare a loss. Additional tax of 25% to 70% applies depending on how late it is.</div></div>' : '');
    },
    wire: function(v){
      $$('[data-ay]', v).forEach(function(b){ b.onclick=function(){ S.assessmentYear=b.getAttribute('data-ay'); save(); render(); }; });
      $$('[data-ft]', v).forEach(function(b){ b.onclick=function(){
        S.filingType=b.getAttribute('data-ft');
        if (S.filingType==='BELATED'){ S.regimeChoice='new'; S.computeInterest=true; }
        save(); render(); }; });
    } };
}

var STATES = [['','Select'],['01','Andaman & Nicobar'],['02','Andhra Pradesh'],['03','Arunachal Pradesh'],['04','Assam'],
 ['05','Bihar'],['06','Chandigarh'],['07','Dadra & Nagar Haveli and Daman & Diu'],['08','Delhi'],['09','Goa'],
 ['10','Gujarat'],['11','Haryana'],['12','Himachal Pradesh'],['13','Jammu & Kashmir'],['14','Karnataka'],
 ['15','Kerala'],['16','Lakshadweep'],['17','Madhya Pradesh'],['18','Maharashtra'],['19','Manipur'],
 ['20','Meghalaya'],['21','Mizoram'],['22','Nagaland'],['23','Odisha'],['24','Puducherry'],['25','Punjab'],
 ['26','Rajasthan'],['27','Sikkim'],['28','Tamil Nadu'],['29','Telangana'],['30','Tripura'],
 ['31','Uttar Pradesh'],['32','Uttarakhand'],['33','West Bengal'],['34','Chhattisgarh'],['35','Jharkhand'],['36','Ladakh']];

function P_profile(){
  return { id:'profile', title:'Who is filing',
    recap: function(){
      var out = [];
      if (S.personal.name) out.push({q:'Name', a:S.personal.name});
      if (S.personal.pan) out.push({q:'PAN', a:S.personal.pan});
      if (S.personal.city) out.push({q:'City', a:S.personal.city});
      return out;
    },
    blockers: function(){
      var b = [], p = S.personal;
      if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(String(p.pan||'').toUpperCase())) b.push('Enter a valid PAN to continue');
      if (!p.name) b.push('Enter your name to continue');
      if (!p.dob) b.push('Enter your date of birth to continue');
      return b;
    },
    html: function(){
      var age = ageFromDob(S.personal.dob);
      return '<h1>Who is filing</h1>'+
        '<p class="sec" style="font-size:15px;max-width:620px">Name and PAN must match the PAN database character for character, or the utility rejects the return.</p>'+
        text('personal.name','Full name as per PAN', null, 'Ramakant Mahobia')+
        '<div class="grid2">'+
          text('personal.pan','PAN', null, 'ABCDE1234F','maxlength="10" style="text-transform:uppercase"')+
          '<label class="f"><span>Date of birth</span><input type="date" data-path="personal.dob" value="'+esc(S.personal.dob)+'"></label>'+
        '</div>'+
        (S.personal.dob ? '<div class="callout '+(age>=60?'good':'info')+'"><b>Age on 31 March: '+age+'</b><div>'+
          (age>=80?'Super-senior citizen &mdash; basic exemption of &#8377;5,00,000 under the old regime.'
           :age>=60?'Senior citizen &mdash; basic exemption of &#8377;3,00,000 under the old regime, &#8377;50,000 of interest deductible under s.80TTB, and no advance-tax liability without business income.'
           :'Under 60 &mdash; basic exemption of &#8377;2,50,000 under the old regime.')+'</div></div>' : '')+
        '<div class="grid2">'+
          text('personal.fatherName',"Father's name", null, 'For the verification block')+
          text('personal.aadhaar','Aadhaar number', null, '12 digits','maxlength="14" inputmode="numeric"')+
        '</div>'+
        '<div class="grid2">'+
          text('personal.email','Email', null, 'you@example.com')+
          text('personal.mobile','Mobile', null, '10 digits','inputmode="numeric" maxlength="10"')+
        '</div>'+
        '<h3 style="margin-top:var(--space-5)">Address</h3>'+
        text('personal.addressLine1','Flat, building, street', null, '')+
        text('personal.locality','Locality or area', null, '')+
        '<div class="grid2">'+
          text('personal.city','City or district', null, 'Bengaluru')+
          text('personal.pincode','PIN code', null, '560001','inputmode="numeric" maxlength="6"')+
        '</div>'+
        selectF('personal.stateCode','State', STATES)+
        '<h3 style="margin-top:var(--space-5)">Residential status</h3>'+
        '<p class="mut" style="font-size:12.5px;max-width:620px">Resident = 182 days or more in India during the financial year, or 60 days or more this year together with 365 days or more across the preceding four years.</p>'+
        '<div class="stack" style="max-width:620px">'+
        [['RES','Resident and ordinarily resident'],['RNOR','Resident but not ordinarily resident'],['NR','Non-resident']]
        .map(function(o){ return '<button class="opt'+(S.residentialStatus===o[0]?' on':'')+'" data-res="'+o[0]+'" type="button">'+
          '<span class="ring"><i></i></span><span class="t"><b>'+esc(o[1])+'</b></span></button>'; }).join('')+'</div>'+
        (S.residentialStatus!=='RES' ? '<div class="callout warn" style="margin-top:var(--space-4)"><b>Simplified forms are ruled out</b><div>Non-residents and RNORs cannot use ITR-1 or ITR-4, and cannot set unexhausted basic exemption against capital gains.</div></div>':'');
    },
    wire: function(v){
      bindInputs(v);
      $$('[data-res]', v).forEach(function(b){ b.onclick=function(){ S.residentialStatus=b.getAttribute('data-res'); save(); render(); }; });
    } };
}

function P_bank(){
  return { id:'bank', title:'Refund account',
    recap: function(){
      return S.bank && S.bank.bankName ? {q:'Refund to', a:S.bank.bankName} : null;
    },
    blockers: function(){ return []; },
    html: function(){
      return '<h1>Where should a refund go?</h1>'+
        '<div class="callout info" style="max-width:640px"><b>Pre-validate this account on the portal</b>'+
        '<div>Profile &rarr; My Bank Account. An unvalidated account, or one whose PAN does not match, is the usual reason a refund fails.</div></div>'+
        text('bank.accountNo','Account number', null, '')+
        '<div class="grid2">'+
          text('bank.ifsc','IFSC', null, 'HDFC0000123','style="text-transform:uppercase" maxlength="11"')+
          text('bank.bankName','Bank name', null, '')+
        '</div>'+
        selectF('bank.accountType','Account type', [['SB','Savings'],['CA','Current'],['CC','Cash credit'],['OD','Overdraft'],['NRO','NRO']])+
        selectF('personal.employerCategory','Employer category',
          [['OTH','Others'],['CGOV','Central government'],['SGOV','State government'],['PSU','Public sector undertaking'],['PE','Pensioners'],['NA','Not applicable']],
          'Pick a government option only if you work for one &mdash; it raises the 80CCD(2) ceiling to 14% under the old regime too.');
    },
    wire: bindInputs };
}

/* A short name for the chip, and the answer in the words the person chose. */
function questionChipLabel(q){
  return q.chip || (q.short ? q.short.replace(/^(whether|how many|which|what)\s+/,'')
    .replace(/^you (had|hold|are|traded|carry|deferred) ?/,'')
    .replace(/^your /,'').replace(/^the /,'') : q.text.replace(/\?$/,''));
}
function P_question(q){
  return { id:'q_'+q.id, title:q.text, question:true,
    recap: function(){
      var v = S.answers[q.id];
      if (v === undefined) return null;
      var label = q.type === 'bool' ? (v ? 'Yes' : 'No')
        : (q.options.filter(function(o){ return String(o[0])===String(v); })[0] || [,String(v)])[1];
      var name = questionChipLabel(q);
      return { q: name.charAt(0).toUpperCase()+name.slice(1), a: label };
    },
    blockers: function(){
      if (S.answers[q.id] !== undefined) return [];
      return ['Answer: '+(q.short || q.text.replace(/\?$/,''))];
    },
    html: function(){
      var val = S.answers[q.id];
      var opts = q.type === 'bool'
        ? [[true,'Yes',''],[false,'No','']]
        : q.options.map(function(o){ return [o[0], o[1], '']; });
      return '<h1>'+esc(q.text)+'</h1>'+
        '<p class="sec" style="font-size:15px;line-height:24px;max-width:640px">'+esc(q.help)+'</p>'+
        '<div class="stack" style="max-width:640px">'+
        opts.map(function(o){
          var on = String(val) === String(o[0]);
          return '<button class="opt'+(on?' on':'')+'" data-ans="'+esc(String(o[0]))+'" type="button">'+
            '<span class="ring"><i></i></span><span class="t"><b>'+esc(o[1])+'</b>'+(o[2]?'<span>'+esc(o[2])+'</span>':'')+'</span></button>';
        }).join('')+'</div>';
    },
    aside: function(){
      var impact = questionImpact(q);
      var tone = impact && impact.tone ? impact.tone : 'plain';
      var bg = tone==='warn' ? 'var(--caution-wash)' : tone==='info' ? 'var(--accent-wash)' : 'var(--surface-base)';
      var bd = tone==='warn' ? 'var(--caution)' : tone==='info' ? 'var(--accent-border)' : 'var(--border-default)';
      var ti = tone==='warn' ? 'var(--caution-ink)' : tone==='info' ? 'var(--chev-next-ink,var(--accent))' : 'var(--ink-muted)';
      return impact ? '<div class="card" style="background:'+bg+';border-color:'+bd+'"><div class="ov" style="margin-bottom:10px;color:'+ti+'">'+esc(impact.title)+'</div>'+
        impact.lines.map(function(l){
          return '<div style="display:flex;gap:9px;padding:5px 0;font-size:12.5px;line-height:19px;color:var(--ink-secondary)">'+
            '<span style="font-weight:800;color:'+l.ink+'">'+l.arrow+'</span><span>'+esc(l.text)+'</span></div>'; }).join('')+
        '</div>' : '';
    },
    wire: function(v){
      $$('[data-ans]', v).forEach(function(b){
        b.onclick = function(){
          var raw = b.getAttribute('data-ans');
          S.answers[q.id] = raw==='true'?true : raw==='false'?false : raw;
          save(); render();
        };
      });
    } };
}

function questionImpact(q){
  var a = S.answers, A = 'var(--accent)', W = 'var(--caution)';
  if (q.id === 'hasCapitalGains'){
    if (a.hasCapitalGains === false && S.ais && (S.ais.securitiesSale || S.ais.mutualFundSale))
      return { title:'Careful — this contradicts your AIS', tone:'warn', lines:[
        {arrow:'!', ink:W, text:'AIS reports \u20b9'+fmt((S.ais.securitiesSale||0)+(S.ais.mutualFundSale||0))+' of securities sold this year.'},
        {arrow:'!', ink:W, text:'Filing no against that is the most common cause of an s.143(1)(a) notice.'},
        {arrow:'\u2192', ink:A, text:'If the AIS entry is wrong, raise feedback on the AIS portal first.'}]};
    if (a.hasCapitalGains === true)
      return { title:'Choosing this adds', tone:'info', lines:[
        {arrow:'\u2192', ink:A, text:'Moves you from ITR-1 to ITR-2'},
        {arrow:'\u2192', ink:A, text:'Opens Schedule CG'},
        {arrow:'\u2192', ink:A, text:'Adds the import step, the 23-Jul-2024 split and 31-Jan-2018 prices'}]};
    return { title:'What your answer changes', lines:[
      {arrow:'\u2022', ink:'var(--ink-muted)', text:'Pick an answer and the consequences show here before you commit to them.'},
      {arrow:'\u2022', ink:'var(--ink-muted)', text:'Nothing is locked in \u2014 you can come back and change it.'}]};
  }
  if (q.id === 'hasFnO' && a.hasFnO === true)
    return { title:'This forces ITR-3', tone:'info', lines:[
      {arrow:'\u2192', ink:A, text:'F&O is non-speculative business income; intraday equity is speculative.'},
      {arrow:'\u2192', ink:A, text:'Turnover decides whether a tax audit under s.44AB applies.'},
      {arrow:'\u2192', ink:A, text:'Schedule BP, a P&L and a balance sheet open in the utility.'}]};
  if (q.id === 'hasVDA' && a.hasVDA === true)
    return { title:'Virtual digital assets', tone:'warn', lines:[
      {arrow:'!', ink:W, text:'Flat 30% under s.115BBH, with no deduction except cost.'},
      {arrow:'!', ink:W, text:'Losses cannot be set off against anything, not even other VDA gains.'},
      {arrow:'\u2192', ink:A, text:'1% TDS under s.194S should already appear in your AIS.'}]};
  return null;
}

function P_disclosures(){
  var qs = L.QUESTIONS.filter(function(q){ return q.section==='Thresholds' || q.section==='Disclosures'; });
  return { id:'disclosures', title:'Disclosures',
    blockers: function(){
      var missing = qs.filter(function(q){ return S.answers[q.id] === undefined; });
      return missing.length ? ['Answer all '+qs.length+' to continue \u2014 '+missing.length+' left'] : [];
    },
    html: function(){
      return '<h1>A few disclosures</h1>'+
        '<p class="sec" style="font-size:15px;max-width:680px">The department already knows most of this. An omitted disclosure is what turns a routine filing into a notice, so answer all of them.</p>'+
        qs.map(function(q){
          var v = S.answers[q.id];
          return '<div style="padding:14px 0;border-bottom:1px solid var(--border-subtle)">'+
            '<div style="display:flex;gap:var(--space-4);align-items:flex-start;flex-wrap:wrap">'+
            '<div style="flex:1 1 320px;min-width:0">'+
              '<div style="font-weight:600;font-size:14px">'+esc(q.text)+'</div>'+
              '<div class="mut" style="font-size:12.5px;line-height:18px;margin-top:3px">'+esc(q.help)+'</div></div>'+
            '<div style="display:inline-flex;border:1px solid var(--border-default);border-radius:var(--radius-pill);overflow:hidden;flex:0 0 auto">'+
              '<button type="button" data-dq="'+q.id+'" data-dv="true" style="font:inherit;font-size:13px;font-weight:650;padding:8px 20px;min-height:40px;border:0;cursor:pointer;background:'+(v===true?'var(--ink-primary)':'transparent')+';color:'+(v===true?'var(--surface-base)':'var(--ink-muted)')+'">Yes</button>'+
              '<button type="button" data-dq="'+q.id+'" data-dv="false" style="font:inherit;font-size:13px;font-weight:650;padding:8px 20px;min-height:40px;border:0;cursor:pointer;background:'+(v===false?'var(--ink-primary)':'transparent')+';color:'+(v===false?'var(--surface-base)':'var(--ink-muted)')+'">No</button>'+
            '</div></div></div>';
        }).join('');
    },
    wire: function(v){
      $$('[data-dq]', v).forEach(function(b){
        b.onclick = function(){ S.answers[b.getAttribute('data-dq')] = b.getAttribute('data-dv')==='true'; save(); render(); };
      });
    } };
}

/* ---------------- documents ---------------- */
function P_docs(){
  return { id:'docs', title:'Your documents',
    recap: function(){
      var n = (S.docs||[]).filter(function(d){ return d.status==='ok'; }).length;
      return n ? {q:'Documents read', a:n+(n>1?' files':' file')} : null;
    },
    blockers: function(){ return []; },
    html: function(){
      var out = '<h1>Your documents</h1>'+
        '<div class="callout good" style="max-width:700px"><b>Read on this device only</b>'+
        '<div>Files are parsed in the browser. Nothing is uploaded, and there is no server. Parsing is best-effort &mdash; Form 16 layouts differ between payroll providers &mdash; so every figure lands in an editable field tagged with where it came from.</div></div>'+
        '<div class="drop" id="drop"><b>Tap to choose files, or drop them here</b>'+
        '<span class="mut" style="font-size:12.5px">Pre-filled data (JSON) &middot; Form 16 (PDF) &middot; AIS and TIS (JSON or PDF) &middot; Form 26AS (PDF or text)</span>'+
        '<input type="file" id="fileInput" multiple accept=".pdf,.json,.csv,.txt" class="hide"></div>';
      if (S.docs.length) out += '<div style="margin-top:var(--space-4)" id="filelist"></div>';
      out += '<details class="acc" style="margin-top:var(--space-4)"><summary>How to get AIS, TIS and 26AS from the portal</summary><div>'+
        '<ol class="sec" style="font-size:13px;line-height:22px;padding-left:18px;margin:0">'+
        '<li><b>AIS and TIS</b> &mdash; e-File &rarr; Income Tax Return &rarr; View AIS. Download JSON if offered, otherwise PDF. The PDF password is your PAN in lower case followed by your date of birth as DDMMYYYY.</li>'+
        '<li><b>Form 26AS</b> &mdash; e-File &rarr; Income Tax Return &rarr; View Form 26AS, which hands you to TRACES. Export as text or PDF.</li>'+
        '<li><b>Form 16</b> &mdash; from your employer, not the portal. Parts A and B may arrive separately; add both.</li>'+
        '<li><b>Pre-filled data</b> &mdash; e-File &rarr; Income Tax Returns &rarr; Download Pre-filled Data, then pick the year. It fills your name, address, bank account, TDS, advance tax and interest in one go.</li>'+
        '</ol><p class="mut" style="font-size:12.5px;margin-top:10px">AIS is not gospel. Banks and registrars file it wrongly often enough that you should check every line against your own records.</p>'+
        '</div></details>';
      if (S.form16s.length || S.ais || S.as26 || S.prefill) out += '<div id="parsed"></div>';
      return out;
    },
    wire: function(v){
      var drop = $('#drop', v), inp = $('#fileInput', v);
      drop.onclick = function(){ inp.click(); };
      drop.ondragover = function(e){ e.preventDefault(); drop.classList.add('over'); };
      drop.ondragleave = function(){ drop.classList.remove('over'); };
      drop.ondrop = function(e){ e.preventDefault(); drop.classList.remove('over'); handleDocs(e.dataTransfer.files); };
      inp.onchange = function(){ handleDocs(inp.files); };
      var fl = $('#filelist', v);
      if (fl){
        fl.innerHTML = S.docs.map(function(d,i){
          var tone = d.status==='ok'?'good':d.status==='error'?'bad':'';
          return '<div class="callout '+tone+'"><b>'+esc(d.name)+'</b><div>'+esc(d.message||'')+
            (d.kind?' &middot; '+esc(d.kind):'')+'</div>'+
            '<button class="btn ghost sm" data-rmdoc="'+i+'" type="button" style="margin-top:8px">Remove</button></div>'; }).join('');
        $$('[data-rmdoc]', fl).forEach(function(b){
          b.onclick = function(){ S.docs.splice(+b.getAttribute('data-rmdoc'),1); save(); render(); }; });
      }
      var pv = $('#parsed', v);
      if (pv){
        var out = '';
        if (S.form16s.length) out += '<div class="card"><h3>From Form 16</h3>'+ S.form16s.map(function(f,i){
          return '<details class="acc"'+(i===0?' open':'')+'><summary>'+esc(f.employerName||('Employer '+(i+1)))+'</summary><div>'+
            kvRows([['Gross salary',f.grossSalary],['Exempt allowances u/s 10',f.exemptAllowances],['HRA exemption',f.hraExemption],
                    ['Standard deduction',f.standardDeduction],['Professional tax',f.professionalTax],
                    ['Chapter VI-A total',f.totalDeductionsVIA],['Total tax deducted',f.totalTaxDeducted]])+'</div></details>'; }).join('')+'</div>';
        if (S.ais){ var a=S.ais;
          out += '<div class="card"><h3>From AIS</h3>'+kvRows([['Salary',a.salary],['Savings interest',a.interestSavings],
            ['Deposit interest',a.interestDeposits],['Dividend',a.dividend],['Sale of securities',a.securitiesSale],
            ['Mutual fund transactions',a.mutualFundSale],['TDS reported',a.tdsTotal]].filter(function(r){return r[1];}))+
            '<p class="mut" style="font-size:12px;margin-top:8px">'+a.lines.length+' line items read. Sale values are gross proceeds, not gains.</p></div>'; }
        if (S.prefill){ var pf=S.prefill;
          out += '<div class="card"><h3>From the pre-filled data</h3>'+
            (pf.personal.name ? '<div class="kv"><span>Name</span><b style="font-family:inherit">'+esc(pf.personal.name)+'</b></div>' : '')+
            pf.employers.map(function(e){ return '<div class="kv"><span>'+esc(e.name||'Employer')+(e.tan?' ('+esc(e.tan)+')':'')+'</span><b>TDS &#8377;'+fmt(e.tds)+'</b></div>'; }).join('')+
            kvRows([['TDS on other income',pf.tdsOther],['TCS',pf.tcs],['Advance tax',pf.advanceTax],['Self-assessment tax',pf.selfAssessmentTax],
                    ['Savings interest',pf.otherSources.savingsInterest],['Deposit interest',pf.otherSources.depositInterest],['Dividend',pf.otherSources.dividend]]
                   .filter(function(r){ return r[1]; }))+
            (pf.banks.length>1 ? '<p class="mut" style="font-size:12px;margin-top:8px">'+pf.banks.length+' bank accounts in the file. The refund account is the first one marked for refunds.</p>' : '')+
            '<p class="mut" style="font-size:12px;margin-top:8px">Only empty fields were filled. Salary is not taken from this file because it reports salary after deductions; use Form 16 for the gross figure.</p></div>'; }
        if (S.as26) out += '<div class="card"><h3>From Form 26AS</h3>'+kvRows([['TDS on salary (s.192)',S.as26.tdsSalary],
          ['TDS other',S.as26.tdsOther],['TCS',S.as26.tcs],['Advance tax',S.as26.advanceTax],['Self-assessment tax',S.as26.selfAssessmentTax]])+'</div>';
        pv.innerHTML = out;
      }
    } };
}

async function handleDocs(files){
  for (var i=0;i<files.length;i++){
    var f = files[i], rec = { name:f.name, status:'reading', message:'reading…' };
    S.docs.push(rec); save(); render();
    try { await processDoc(f, rec); }
    catch(e){
      rec.status='error';
      var m = (e&&e.message)||'';
      rec.message = (e&&e.code==='PASSWORD_REQUIRED')||/password/i.test(m) ? 'wrong password' : (m?m.slice(0,120):'could not read');
    }
    save(); render();
  }
}
async function processDoc(file, rec){
  var ext = (file.name||'').toLowerCase().split('.').pop();
  if (ext==='json'){
    var o = JSON.parse(await file.text());
    if (o && o.assessmentYear && o.personal){ deepMerge(S,o); rec.kind='Saved draft'; rec.status='ok'; rec.message='draft loaded'; return; }
    if (P.looksLikePrefill(o)){
      var pf = P.parsePrefillJson(o, targetFyStart()); S.prefill = pf; var n2 = applyPrefill(pf);
      rec.kind='Pre-filled data'; rec.status='ok';
      rec.message = n2 ? n2+' field'+(n2===1?'':'s')+' filled: '+pf.found.join(', ') : 'read, but every field it holds was already filled';
      if (pf.assessmentYear && pf.assessmentYear !== S.assessmentYear)
        rec.message += '. This file is for AY '+pf.assessmentYear+', and you are filing for AY '+S.assessmentYear+'.';
      return;
    }
    S.ais = P.parseAISJson(o); applyAIS(S.ais);
    rec.kind='AIS / TIS'; rec.status='ok'; rec.message=S.ais.lines.length+' lines'; return;
  }
  if (ext==='csv'||ext==='txt'){
    var t = await file.text();
    if (/tax deducted at source|26AS|TRACES/i.test(t)){ S.as26=P.parse26ASText(t); applyAS26(S.as26);
      rec.kind='Form 26AS'; rec.status='ok'; rec.message=S.as26.rows.length+' rows'; return; }
    var a2 = P.parseAISText(t);
    if (a2.lines.length){ S.ais=a2; applyAIS(a2); rec.kind='AIS (text)'; rec.status='ok'; rec.message=a2.lines.length+' lines'; return; }
    rec.status='error'; rec.message='format not recognised'; return;
  }
  if (ext==='pdf'){
    var text2;
    try { text2 = await P.pdfToText(file); }
    catch(e){
      if (e.code==='PASSWORD_REQUIRED'){
        var pw = await dialog({ title:'Password needed',
          body: file.name+' is protected.\n\nAIS and 26AS use your PAN in lower case followed by your date of birth as DDMMYYYY — for example abcde1234f01011990.\n\nThe password is used here in the browser and is not stored.',
          input:true, password:true, okLabel:'Open' });
        if (!pw){ rec.status='error'; rec.message='needs a password'; return; }
        text2 = await P.pdfToText(file, pw);
      } else throw e;
    }
    if (/Annual Information Statement|Taxpayer Information Summary/i.test(text2) && !/FORM NO\. 16/i.test(text2)){
      var a3 = P.parseAISText(text2); S.ais=a3; applyAIS(a3);
      rec.kind='AIS / TIS'; rec.status='ok'; rec.message=a3.lines.length+' lines'; return; }
    if (/Form 26AS|Annual Tax Statement|TRACES/i.test(text2)){
      S.as26 = P.parse26ASText(text2); applyAS26(S.as26);
      rec.kind='Form 26AS'; rec.status='ok'; rec.message=S.as26.rows.length+' rows'; return; }
    var f16 = P.parseForm16Text(text2); S.form16s.push(f16); applyForm16();
    rec.kind='Form 16'; rec.status='ok';
    rec.message = f16.grossSalary ? '\u20b9'+fmt(f16.grossSalary)+' gross' : 'read, few fields found';
    return;
  }
  rec.status='error'; rec.message='unsupported file type';
}
function applyForm16(){
  var t = { gross:0, exempt:0, hra:0, lta:0, ptax:0, tds:0, ded:{} };
  S.form16s.forEach(function(f){
    t.gross += f.grossSalary||0; t.exempt += f.exemptAllowances||0; t.hra += f.hraExemption||0;
    t.lta += f.ltaExemption||0; t.ptax += f.professionalTax||0; t.tds += f.totalTaxDeducted||0;
    Object.keys(f.deductions||{}).forEach(function(k){ t.ded[k]=(t.ded[k]||0)+f.deductions[k]; });
  });
  if (t.gross){ S.salary.gross=t.gross; prov('salary.gross','parsed','Form 16'); S.answers.hasSalary = true; }
  if (t.hra){ S.salary.exempt.hra=t.hra; prov('salary.exempt.hra','parsed','Form 16'); }
  if (t.lta){ S.salary.exempt.lta=t.lta; prov('salary.exempt.lta','parsed','Form 16'); }
  var oth = Math.max(0, t.exempt - t.hra - t.lta);
  if (oth){ S.salary.exempt.other=oth; prov('salary.exempt.other','parsed','Form 16'); }
  if (t.ptax){ S.salary.professionalTax=t.ptax; prov('salary.professionalTax','parsed','Form 16'); }
  if (t.tds){ S.taxesPaid.tdsSalary=t.tds; prov('taxesPaid.tdsSalary','parsed','Form 16'); }
  Object.keys(t.ded).forEach(function(k){ S.deductions[k]=t.ded[k]; prov('deductions.'+k,'parsed','Form 16'); });
  var epf = 0; S.form16s.forEach(function(f){ epf += f.epf||0; });
  if (epf && !(+S.d80c.items.epf)){ S.d80c.items.epf = Math.round(epf); prov('d80c.items.epf','parsed','Form 16'); }
  if (!S.personal.pan && S.form16s[0] && S.form16s[0].employeePAN) S.personal.pan = S.form16s[0].employeePAN;
  save();
}
function applyAIS(a){
  if (a.interestSavings && !S.otherSources.savingsInterest){ S.otherSources.savingsInterest=Math.round(a.interestSavings); prov('otherSources.savingsInterest','ais','AIS'); }
  if (a.interestDeposits && !S.otherSources.depositInterest){ S.otherSources.depositInterest=Math.round(a.interestDeposits); prov('otherSources.depositInterest','ais','AIS'); }
  if (a.dividend && !S.otherSources.dividend){ S.otherSources.dividend=Math.round(a.dividend); prov('otherSources.dividend','ais','AIS'); }
  if (a.salary && !S.salary.gross){ S.salary.gross=Math.round(a.salary); prov('salary.gross','ais','AIS'); S.answers.hasSalary=true; }
  if (a.interestSavings || a.interestDeposits || a.dividend) S.answers.hasOtherSources = true;
  save();
}
/* Fill what is still empty from the pre-filled JSON. A figure already
   typed, or read from Form 16 or 26AS, is left alone. Returns the count. */
function applyPrefill(pf){
  var filled = 0;
  function fill(path, v, label){
    if (v == null || v === '' || v === 0) return;
    var cur = get(path);
    if (cur != null && cur !== '' && cur !== 0) return;
    set(path, v); prov(path, 'prefill', label || 'Pre-filled'); filled++;
  }
  var p = pf.personal || {};
  ['name','pan','dob','email','mobile','aadhaar','addressLine1','locality','city','stateCode','pincode'].forEach(function(k){
    fill('personal.'+k, p[k]); });
  var b = pf.banks.filter(function(x){ return x.refund; })[0] || pf.banks[0];
  if (b && !S.bank.accountNo){
    S.bank.ifsc = b.ifsc; S.bank.accountNo = b.accountNo; S.bank.bankName = b.bankName;
    S.bank.accountType = /^(SB|CA|CC|OD|NRO)$/.test(b.accountType) ? b.accountType : 'SB'; filled++;
  }
  if (!S.as26){
    fill('taxesPaid.tdsSalary', pf.tdsSalary); fill('taxesPaid.tdsOther', pf.tdsOther); fill('taxesPaid.tcs', pf.tcs);
    fill('taxesPaid.advanceTax', pf.advanceTax); fill('taxesPaid.selfAssessmentTax', pf.selfAssessmentTax);
  }
  var os = pf.otherSources;
  Object.keys(os).forEach(function(k){ fill('otherSources.'+k, Math.round(os[k])); });
  if (os.savingsInterest || os.depositInterest || os.dividend || os.familyPension) S.answers.hasOtherSources = true;
  if (pf.employers.length) S.answers.hasSalary = true;
  save();
  return filled;
}
function applyAS26(x){
  [['tdsSalary','tdsSalary'],['tdsOther','tdsOther'],['tcs','tcs'],['advanceTax','advanceTax'],['selfAssessmentTax','selfAssessmentTax']]
  .forEach(function(p){ if (x[p[0]]){ S.taxesPaid[p[1]]=Math.round(x[p[0]]); prov('taxesPaid.'+p[1],'parsed','26AS'); } });
  save();
}

/* ---------------- income figures ---------------- */
function P_salary(){
  return { id:'salary', title:'Salary',
    recap: function(){
      var out = [];
      if (S.salary.gross) out.push({q:'Salary', a:'\u20b9'+fmt(S.salary.gross)});
      var ex = 0; for (var k in S.salary.exempt) ex += (+S.salary.exempt[k]||0);
      if (ex) out.push({q:'Exempt allowances', a:'\u20b9'+fmt(ex)});
      return out;
    },
    blockers: function(){ return S.salary.gross>0 ? [] : ['Enter your gross salary to continue']; },
    html: function(){
      return '<h1>Salary and pension</h1>'+
        money('salary.gross','Gross salary','Section 17(1) salary plus 17(2) perquisites plus 17(3) profits in lieu, before any exemption. Add every employer together if you changed jobs.', {err: !S.salary.gross})+
        money('salary.basicPlusDA','Basic pay plus dearness allowance','Used only to cap the employer NPS deduction at 14% of salary. Leave blank if you have no employer NPS.')+
        money('salary.professionalTax','Professional tax paid','Old regime only, capped at \u20b95,000. Karnataka deducts \u20b9200 a month, so \u20b92,400 for a full year.')+
        '<details class="acc"><summary>Exempt allowances under section 10</summary><div>'+
          '<div class="callout" style="margin-top:10px"><b>Old regime only, except the last two</b><div>Under the new regime these are ignored automatically.</div></div>'+
          hraCalculator()+
          money('salary.exempt.hra','HRA exemption u/s 10(13A)','Least of: actual HRA; rent paid minus 10% of basic+DA; 50% of basic+DA in '+esc(hraCityText())+', 40% everywhere else. The calculator above works it out.')+
          money('salary.exempt.lta','Leave travel concession u/s 10(5)')+
          money('salary.exempt.childrenEducation','Children education and hostel allowance','\u20b9100 a month per child for education and \u20b9300 for hostel, up to two children.')+
          money('salary.exempt.conveyanceDisabled','Transport allowance for a disabled employee','Allowed in both regimes.')+
          money('salary.exempt.tourTravel','Travel, tour and daily allowance on duty','Allowed in both regimes.')+
          money('salary.exempt.other','Other exempt allowances')+
        '</div></details>';
    },
    wire: function(v){
      bindInputs(v);
      var b = $('#btnUseHra', v);
      if (b) b.onclick = function(){
        S.salary.exempt.hra = hraResult().exempt; prov('salary.exempt.hra','calc','HRA calculator'); save(); render(); };
      var d = $('#hraCalc', v); if (d && (S.hra.received || S.hra.rentPaid)) d.closest('details').open = true;
    } };
}

/* ---------------- HRA calculator ---------------- */
function hraCityText(){
  var c = T.hraCities(S.assessmentYear);
  return c.slice(0,-1).join(', ')+' or '+c[c.length-1];
}
function hraResult(){
  return T.hraExemption({ received:S.hra.received, salary:S.salary.basicPlusDA, rentPaid:S.hra.rentPaid,
                          city:S.hra.city || S.personal.city, ay:S.assessmentYear });
}
function hraCalculator(){
  var r = hraResult(), city = S.hra.city || S.personal.city || '';
  var out = '<div class="card flat" id="hraCalc" style="margin:10px 0 var(--space-4)"><h3>Work out your HRA exemption</h3>'+
    '<p class="mut" style="font-size:12.5px">Annual figures. If you paid rent for only part of the year, enter the HRA and rent for those months. '+
    (S.assessmentYear==='2027-28' ? 'From AY 2027-28 the 50% rate also covers Bengaluru, Hyderabad, Pune and Ahmedabad.' : 'For AY 2026-27 only Delhi, Mumbai, Kolkata and Chennai get 50%.')+'</p>'+
    '<div class="grid2">'+money('hra.received','HRA received from your employer')+money('hra.rentPaid','Rent you paid')+'</div>'+
    '<div class="grid2">'+text('hra.city','City you rented in', null, S.personal.city||'Bengaluru')+
      '<label class="f"><span>Basic pay plus DA</span><em>From the salary panel above.</em><input type="number" value="'+(S.salary.basicPlusDA||'')+'" disabled></label></div>';
  if (!S.salary.basicPlusDA) out += '<div class="callout warn"><b>Enter basic pay plus DA first</b><div>Two of the three limits are worked out from it.</div></div>';
  else if (S.hra.received && S.hra.rentPaid){
    var L3 = r.limbs;
    out += '<div class="scroll-x"><table class="t"><tbody>'+
      '<tr'+(r.limitedBy==='received'?' class="tot"':'')+'><td>HRA received</td><td class="num">&#8377;'+fmt(L3.received)+'</td></tr>'+
      '<tr'+(r.limitedBy==='rent'?' class="tot"':'')+'><td>Rent paid minus 10% of basic plus DA</td><td class="num">&#8377;'+fmt(L3.rentLessTenPercent)+'</td></tr>'+
      '<tr'+(r.limitedBy==='percent'?' class="tot"':'')+'><td>'+(r.metro?'50%':'40%')+' of basic plus DA'+(city?' ('+esc(city)+')':'')+'</td><td class="num">&#8377;'+fmt(L3.percentOfSalary)+'</td></tr>'+
      '</tbody></table></div>'+
      '<div class="callout good" style="margin-top:10px"><b>Exempt HRA: &#8377;'+fmt(r.exempt)+'</b><div>The lowest of the three. The other &#8377;'+fmt(r.taxable)+' of HRA is taxable. Rent above &#8377;1 lakh a year needs your landlord\u2019s PAN.</div></div>'+
      (r.exempt !== (+S.salary.exempt.hra||0) ? '<button class="btn sm" id="btnUseHra" type="button">Use &#8377;'+fmt(r.exempt)+' as the HRA exemption</button>' :
        '<span class="chip done">In use as the HRA exemption</span>');
  }
  return out + '</div>';
}

function P_house(){
  return { id:'house', title:'House property',
    recap: function(){
      var n = (S.houseProperties||[]).length;
      if (!n) return null;
      var let_ = S.houseProperties.filter(function(h){ return h.type!=='SOP'; }).length;
      return { q:'House property', a: n+(n>1?' properties':' property')+(let_? ', '+let_+' let out' : ', self-occupied') };
    },
    blockers: function(){ return []; },
    html: function(){
      var nhp = S.answers.numHouseProperties;
      var want = nhp==='3+' ? Math.max(3, S.houseProperties.length) : parseInt(nhp,10);
      while (S.houseProperties.length < want) S.houseProperties.push({ type: S.houseProperties.length?'LOP':'SOP', interest:0, annualRent:0, municipalTax:0 });
      while (S.houseProperties.length > want && nhp !== '3+') S.houseProperties.pop();
      return '<h1>House property</h1>'+ S.houseProperties.map(function(hp,i){
        return '<details class="acc"'+(i===0?' open':'')+'><summary>Property '+(i+1)+' &mdash; '+
          (hp.type==='SOP'?'self-occupied':hp.type==='LOP'?'let out':'deemed let out')+'</summary><div>'+
          selectF('houseProperties.'+i+'.type','Use',[['SOP','Self-occupied'],['LOP','Let out'],['DLOP','Deemed let out']])+
          text('houseProperties.'+i+'.address','Address','','')+
          (hp.type==='SOP'
            ? money('houseProperties.'+i+'.interest','Home loan interest paid','Deductible up to \u20b92,00,000 under s.24(b), and only under the old regime. The new regime allows nothing on a self-occupied property.')
            : money('houseProperties.'+i+'.annualRent','Annual rent received or receivable')+
              money('houseProperties.'+i+'.unrealisedRent','Rent that could not be realised','New field for AY 2026-27. Deducted before the 30% standard deduction.')+
              money('houseProperties.'+i+'.municipalTax','Municipal tax actually paid','Only if paid by you during the year, not merely charged.')+
              money('houseProperties.'+i+'.interest','Home loan interest paid','No cap for a let-out property. Under the old regime the loss set off against other income is limited to \u20b92,00,000 a year; under the new regime none of it can be set off, and it is carried forward.')+
              money('houseProperties.'+i+'.arrears35A','Arrears or unrealised rent received','30% of this is deducted automatically.'))+
          '</div></details>'; }).join('');
    },
    wire: bindInputs };
}

function P_business(){
  return { id:'business', title:'Business or profession',
    blockers: function(){ return []; },
    html: function(){
      var a = S.answers, out = '<h1>Business or profession</h1>';
      if (a.businessPresumptive){
        out += '<div class="callout info"><b>Presumptive basis</b><div>Under s.44AD income is presumed at 8% of turnover, or 6% where receipts came through banking channels. Under s.44ADA it is 50% of gross receipts.</div></div>'+
          selectF('business.section','Presumptive section',[['44AD','44AD — small business'],['44ADA','44ADA — specified profession'],['44AE','44AE — goods carriages']])+
          text('business.tradeName','Trade name','','')+
          (S.business.section==='44ADA' ? money('business.grossReceipts','Gross receipts')
            : money('business.turnoverBanking','Turnover received through banking channels','Presumed at 6%.')+
              money('business.turnoverCash','Turnover received in cash','Presumed at 8%.'));
        var auto = S.business.section==='44ADA' ? (S.business.grossReceipts||0)*0.5
                 : (S.business.turnoverBanking||0)*0.06 + (S.business.turnoverCash||0)*0.08;
        out += '<div class="callout good"><b>Presumptive income works out to &#8377;'+fmt(auto)+'</b><div>You may declare more, never less. Declaring less requires books and an audit.</div></div>'+
          money('business.netProfit','Income to declare','Raise it if your actual profit is higher.');
        if (!S.business.netProfit && auto){ S.business.netProfit = Math.round(auto); save(); }
      } else {
        out += money('business.netProfit','Net profit from business or profession','From your profit and loss account, after allowable expenses and depreciation. Includes F&O, which is non-speculative.');
        if (a.hasFnO) out += money('business.speculativeProfit','Intraday equity profit or loss (speculative)','Enter a loss as a negative figure. A speculative loss is set off only against speculative profit and is otherwise carried forward.');
        if (a.hasFnO) out += '<div class="callout warn"><b>F&amp;O and intraday</b><div>For AY 2026-27, ITR-3 asks for F&amp;O turnover and profit separately. F&amp;O turnover is the absolute sum of profits and losses, not contract value. Intraday equity is speculative business income and its losses can only be set off against speculative gains.</div></div>';
        if (S.business.fnoTurnover) out += kvRows([['F&O turnover (absolute profit basis)', S.business.fnoTurnover],['Intraday turnover', S.business.speculativeTurnover]]);
      }
      return out;
    },
    wire: bindInputs };
}

function P_vda(){
  return { id:'vda', title:'Virtual digital assets',
    blockers: function(){ return []; },
    html: function(){
      return '<h1>Virtual digital assets</h1>'+
        '<div class="callout bad"><b>Flat 30%, and losses go nowhere</b><div>Taxed under s.115BBH with no deduction except the cost of acquisition. Losses cannot be set off against anything, including other VDA gains. 1% TDS under s.194S should appear in your AIS.</div></div>'+
        '<div class="drop" id="vdaDrop" style="margin-bottom:var(--space-4)"><b>Import your exchange\u2019s trade history (CSV)</b>'+
        '<span class="mut" style="font-size:12.5px">WazirX, CoinDCX, CoinSwitch, Mudrex, ZebPay and others. Download the full history from your first trade, so every sale finds its purchase. Read on this device only.</span>'+
        '<input type="file" id="vdaFile" accept=".csv,.txt" multiple class="hide"></div>'+
        vdaResultCard()+
        money('vda.netIncome','Net income from VDA transfers','The total of gains on each sale. A sale at a loss counts as nil.');
    },
    wire: function(v){
      bindInputs(v);
      var d = $('#vdaDrop',v), f = $('#vdaFile',v);
      d.onclick = function(){ f.click(); };
      f.onchange = async function(){
        var out = [], warns = [], names = [];
        for (var i=0;i<f.files.length;i++){
          try { var r = VDA.parseExchangeCSV(await f.files[i].text(), f.files[i].name); out = out.concat(r.trades); warns = warns.concat(r.warnings);
                names.push((r.exchange?r.exchange+' \u2014 ':'')+f.files[i].name); }
          catch(e){ warns.push(f.files[i].name+': '+((e&&e.message)||'could not be read')); }
        }
        S.vda.imported = { trades: out.concat((S.vda.imported||{}).trades||[]), files: names.concat((S.vda.imported||{}).files||[]), warnings: warns };
        save(); render();
      };
      var u = $('#btnUseVda',v);
      if (u) u.onclick = function(){ var c = vdaComputed(); S.vda.netIncome = c.income; S.vda.rows = c.rows; S.vda.tds = c.tds;
        prov('vda.netIncome','parsed','imported'); save(); render(); };
      var cl = $('#btnClearVda',v);
      if (cl) cl.onclick = function(){ S.vda.imported = null; S.vda.rows = []; save(); render(); };
    } };
}

function vdaComputed(){
  var im = S.vda.imported; if (!im || !im.trades.length) return null;
  return VDA.computeVDA(im.trades.map(function(t){ return Object.assign({}, t); }), targetFyStart());
}
function vdaResultCard(){
  var im = S.vda.imported; if (!im) return '';
  var c = vdaComputed(), out = '<div class="card flat" style="margin-bottom:var(--space-4)"><h3>From '+im.files.length+' file'+(im.files.length===1?'':'s')+'</h3>'+
    '<p class="mut" style="font-size:12.5px">'+im.files.map(esc).join(' \u00b7 ')+'</p>'+
    im.warnings.map(function(w){ return '<div class="callout warn"><div>'+esc(w)+'</div></div>'; }).join('');
  if (!c){ return out + '<p class="sec">No trades with a rupee price were found.</p><button class="btn quiet sm" id="btnClearVda" type="button">Clear</button></div>'; }
  out += kvRows([['Sales this year: value',c.proceeds],['Income (gains only)',c.income],['Losses ignored under s.115BBH',c.lossIgnored],['TDS under s.194S in the file',c.tds]])+
    (c.unmatched ? '<div class="callout warn"><b>'+c.unmatched+' sale'+(c.unmatched===1?' has':'s have')+' no matching purchase</b><div>Their cost is taken as nil, which overstates the gain. Add the file with the earlier purchases.</div></div>' : '')+
    '<details class="acc"><summary>Sale by sale ('+c.rows.length+')</summary><div><div class="scroll-x"><table class="t"><thead><tr><th>Coin</th><th>Bought</th><th>Sold</th><th>Cost</th><th>Sale</th><th>Gain</th></tr></thead><tbody>'+
    c.rows.slice(0,200).map(function(r){ return '<tr><td>'+esc(r.coin)+'</td><td>'+esc(r.buyDate||'?')+'</td><td>'+esc(r.sellDate)+'</td><td class="num">&#8377;'+fmt(r.cost)+'</td><td class="num">&#8377;'+fmt(r.proceeds)+'</td><td class="num">&#8377;'+fmt(r.gain)+'</td></tr>'; }).join('')+
    '</tbody></table></div></div></details>'+
    '<div class="row">'+(c.income !== (+S.vda.netIncome||0) ? '<button class="btn sm" id="btnUseVda" type="button">Use &#8377;'+fmt(c.income)+'</button>' : '<span class="chip done">In use</span>')+
    '<button class="btn quiet sm" id="btnClearVda" type="button">Clear the import</button></div>'+
    (c.tds ? '<p class="mut" style="font-size:12px;margin-top:8px">Claim the TDS from Form 26AS under taxes paid; the figure in the file is only a check.</p>' : '');
  return out + '</div>';
}

function P_other(){
  return { id:'other', title:'Other sources',
    recap: function(){
      var o = S.otherSources, t = 0; for (var k in o) t += (+o[k]||0);
      return t ? { q:'Other income', a:'\u20b9'+fmt(t) } : null;
    },
    blockers: function(){ return []; },
    html: function(){
      var age = ageFromDob(S.personal.dob);
      return '<h1>Other sources</h1>'+
        money('otherSources.savingsInterest','Savings bank interest', age>=60
          ? 'Deductible up to \u20b950,000 under s.80TTB together with deposit interest \u2014 old regime only.'
          : 'Deductible up to \u20b910,000 under s.80TTA \u2014 old regime only.')+
        money('otherSources.depositInterest','Fixed deposit, recurring deposit and bond interest','Taxable in full. Interest accrues annually even if the deposit has not matured, and AIS reports it that way.')+
        money('otherSources.dividend','Dividend income','Taxable at slab rates since FY 2020-21. TDS at 10% applies above \u20b910,000 from one company.')+
        money('otherSources.familyPension','Family pension','A deduction of one-third, capped at \u20b925,000 under the new regime and \u20b915,000 under the old, applies automatically.')+
        money('otherSources.lottery115BB','Winnings from lottery, game shows or betting','Flat 30% with no deduction, no basic exemption and no rebate.')+
        money('otherSources.other','Any other income','Gifts over \u20b950,000 from non-relatives, interest on an income-tax refund, and so on.')+
        money('otherSources.agricultural','Agricultural income (exempt)','Exempt, but above \u20b95,000 it is aggregated for rate purposes.');
    },
    wire: bindInputs };
}

/* ---------------- Schedule AL and Schedule FA ---------------- */
var AL_MOVABLE = [['deposits','Bank deposits, including savings balances'],['shares','Shares and securities'],
  ['insurance','Insurance policies'],['loansGiven','Loans and advances given'],['cash','Cash in hand'],
  ['jewellery','Jewellery, bullion and the like'],['art','Archaeological collections, drawings, paintings, sculpture or art'],
  ['vehicles','Vehicles, yachts, boats and aircraft']];
function P_al(){
  return { id:'al', title:'Assets and liabilities',
    recap: function(){ var t = 0; AL_MOVABLE.forEach(function(m){ t += (+S.al.movable[m[0]]||0); });
      (S.al.immovable||[]).forEach(function(x){ t += (+x.amount||0); }); return t ? { q:'Assets disclosed', a:'\u20b9'+fmt(t) } : null; },
    blockers: function(){ return []; },
    html: function(){
      return '<h1>Assets and liabilities</h1>'+
        '<p class="sec" style="font-size:15px">Schedule AL is required once total income is over &#8377;50 lakh. Enter each asset at its cost to you, as on 31 March, not its market value.</p>'+
        '<h3>Land and buildings</h3>'+(S.al.immovable||[]).map(function(x,i){
          return '<div class="card flat"><div style="display:flex;justify-content:space-between"><b>Property '+(i+1)+'</b><button class="btn quiet sm" type="button" data-rmal="'+i+'">Remove</button></div>'+
            text('al.immovable.'+i+'.description','Description','', 'Flat, plot, house')+text('al.immovable.'+i+'.address','Address','','')+
            '<div class="grid2">'+text('al.immovable.'+i+'.city','City','','')+text('al.immovable.'+i+'.pincode','PIN code','','','inputmode="numeric" maxlength="6"')+'</div>'+
            money('al.immovable.'+i+'.amount','Cost')+'</div>'; }).join('')+
        '<button class="btn ghost sm" id="btnAddAl" type="button" style="margin-bottom:var(--space-4)">Add a property</button>'+
        '<h3>Other assets</h3><div class="cols2">'+AL_MOVABLE.map(function(m){ return money('al.movable.'+m[0], m[1]); }).join('')+'</div>'+
        money('al.liabilities','Liabilities against these assets','Home loans, loans against shares, and the like, outstanding on 31 March.');
    },
    wire: function(v){
      bindInputs(v);
      $('#btnAddAl',v).onclick = function(){ S.al.immovable.push({ description:'', amount:0 }); save(); render(); };
      $$('[data-rmal]',v).forEach(function(b){ b.onclick = function(){ S.al.immovable.splice(+b.getAttribute('data-rmal'),1); save(); render(); }; });
    } };
}
function P_fa(){
  return { id:'fa', title:'Foreign assets',
    recap: function(){ var n2 = (S.fa.accounts||[]).length + (S.fa.holdings||[]).length;
      return n2 ? { q:'Foreign assets listed', a:String(n2) } : null; },
    blockers: function(){
      return ((S.fa.accounts||[]).length + (S.fa.holdings||[]).length) ? [] : ['List at least one foreign account or holding, or answer no to foreign assets'];
    },
    html: function(){
      function acc(x,i){ return '<div class="card flat"><div style="display:flex;justify-content:space-between"><b>Account '+(i+1)+'</b><button class="btn quiet sm" type="button" data-rmfa="accounts.'+i+'">Remove</button></div>'+
        '<div class="grid2">'+text('fa.accounts.'+i+'.country','Country','','United States')+text('fa.accounts.'+i+'.bank','Bank or institution','','')+'</div>'+
        '<div class="grid2">'+text('fa.accounts.'+i+'.accountNo','Account number','','')+'<label class="f"><span>Opened on</span><input type="date" data-path="fa.accounts.'+i+'.opened" value="'+esc(x.opened||'')+'"></label></div>'+
        '<div class="grid2">'+money('fa.accounts.'+i+'.peak','Highest balance in the year')+money('fa.accounts.'+i+'.closing','Balance at year end')+'</div>'+
        money('fa.accounts.'+i+'.interest','Interest credited')+'</div>'; }
      function hold(x,i){ return '<div class="card flat"><div style="display:flex;justify-content:space-between"><b>Holding '+(i+1)+'</b><button class="btn quiet sm" type="button" data-rmfa="holdings.'+i+'">Remove</button></div>'+
        '<div class="grid2">'+text('fa.holdings.'+i+'.country','Country','','United States')+text('fa.holdings.'+i+'.entity','Company','','')+'</div>'+
        '<div class="grid2">'+text('fa.holdings.'+i+'.address','Company address','','')+'<label class="f"><span>Acquired on</span><input type="date" data-path="fa.holdings.'+i+'.acquired" value="'+esc(x.acquired||'')+'"></label></div>'+
        '<div class="grid2">'+money('fa.holdings.'+i+'.initial','Cost when acquired')+money('fa.holdings.'+i+'.peak','Highest value in the year')+'</div>'+
        '<div class="grid2">'+money('fa.holdings.'+i+'.closing','Value at year end')+money('fa.holdings.'+i+'.income','Dividends or other income credited')+'</div>'+
        money('fa.holdings.'+i+'.proceeds','Sale proceeds in the year')+'</div>'; }
      return '<h1>Foreign assets</h1>'+
        '<div class="callout warn"><b>Schedule FA uses the calendar year</b><div>For AY '+esc(S.assessmentYear)+' report what you held at any time from 1 January to 31 December '+(parseInt(S.assessmentYear.slice(0,4),10)-1)+', even with no income. Leaving out a foreign asset carries a &#8377;10 lakh penalty under the Black Money Act. Convert at the SBI telegraphic transfer buying rate on the relevant date.</div></div>'+
        '<h3>Foreign bank accounts</h3>'+(S.fa.accounts||[]).map(acc).join('')+
        '<button class="btn ghost sm" id="btnAddFaA" type="button" style="margin-bottom:var(--space-4)">Add an account</button>'+
        '<h3>Shares and other equity abroad, such as RSUs and ESPP</h3>'+(S.fa.holdings||[]).map(hold).join('')+
        '<button class="btn ghost sm" id="btnAddFaH" type="button">Add a holding</button>'+
        '<p class="mut" style="font-size:12.5px;margin-top:var(--space-4)">Custodial accounts, insurance, property and other foreign assets are added in the utility.</p>';
    },
    wire: function(v){
      bindInputs(v);
      $('#btnAddFaA',v).onclick = function(){ S.fa.accounts.push({}); save(); render(); };
      $('#btnAddFaH',v).onclick = function(){ S.fa.holdings.push({}); save(); render(); };
      $$('[data-rmfa]',v).forEach(function(b){ b.onclick = function(){ var p2=b.getAttribute('data-rmfa').split('.'); S.fa[p2[0]].splice(+p2[1],1); save(); render(); }; });
    } };
}

/* ---------------- losses from earlier years ---------------- */
function bfYears(){
  var y = parseInt(S.assessmentYear.slice(0,4),10), out = [];
  for (var k = 1; k <= 8; k++){ var a = y - k; out.push(a+'-'+String(a+1).slice(2)); }
  return out;
}
function P_losses(){
  return { id:'losses', title:'Losses from earlier years',
    recap: function(){
      var t = 0; (S.broughtForwardLosses||[]).forEach(function(r){ T.BF_TYPES.forEach(function(x){ t += (+r[x.key]||0); }); });
      return t ? { q:'Losses brought forward', a:'\u20b9'+fmt(t) } : null;
    },
    blockers: function(){
      var bad = (S.broughtForwardLosses||[]).filter(function(r){ return !r.ay; }).length;
      return bad ? ['Pick the year for every loss you entered'] : [];
    },
    html: function(){
      var cmp = comparison(), r = chosen(cmp), bf = r.broughtForward || { rows:[], expired:[] };
      var rows = S.broughtForwardLosses || [];
      var out = '<h1>Losses from earlier years</h1>'+
        '<p class="sec" style="font-size:15px;max-width:700px">Copy these from Schedule CFL of last year\u2019s return: the amount still unabsorbed from each year. They are set off against this year\u2019s income, oldest first, and whatever is left carries on.</p>'+
        '<div class="callout info" style="max-width:700px"><b>What each loss can be set against</b><div>House property: house-property income only, for 8 years. Business: business income, never salary, for 8 years. Speculative (intraday): speculative profit only, for 4 years. Short-term capital loss: any capital gain, for 8 years. Long-term capital loss: long-term gains only, for 8 years. Only house-property loss survives a late return; the others needed the original return filed on time.</div></div>';
      if (r.regime === 'new') out += '<div class="callout warn" style="max-width:700px"><b>House-property loss stays carried forward under the new regime</b><div>The department\u2019s guidance is that a taxpayer under s.115BAC cannot set off house-property losses, so any entered here is carried on, not used.</div></div>';
      out += rows.map(function(row, i){
        return '<div class="card flat"><div style="display:flex;justify-content:space-between;align-items:center;gap:10px"><h3 style="margin:0">Loss '+(i+1)+'</h3>'+
          '<button class="btn quiet sm" type="button" data-rmbf="'+i+'">Remove</button></div>'+
          selectF('broughtForwardLosses.'+i+'.ay','Assessment year the loss arose in',[['','Select']].concat(bfYears().map(function(y){ return [y,'AY '+y]; })))+
          '<div class="cols2">'+T.BF_TYPES.map(function(t){ return money('broughtForwardLosses.'+i+'.'+t.key, t.label); }).join('')+'</div></div>';
      }).join('')+
      '<button class="btn ghost sm" id="btnAddBf" type="button" style="margin:6px 0 var(--space-4)">Add a year</button>';
      if (bf.rows.length || bf.expired.length){
        out += '<div class="card"><h3>How they are used this year ('+(r.regime==='new'?'new':'old')+' regime)</h3><div class="scroll-x"><table class="t"><thead><tr><th>Year</th><th>Loss</th><th>Brought forward</th><th>Set off</th><th>Left</th></tr></thead><tbody>'+
          bf.rows.map(function(x){ return '<tr><td>AY '+esc(x.ay)+'</td><td>'+esc(x.label)+'</td><td class="num">&#8377;'+fmt(x.amount)+'</td><td class="num">&#8377;'+fmt(x.setOff)+'</td><td class="num">&#8377;'+fmt(x.left)+'<br><span class="mut" style="font-size:11px">last year AY '+esc(x.lastAY)+'</span></td></tr>'; }).join('')+
          bf.expired.map(function(x){ return '<tr class="sub"><td>AY '+esc(x.ay)+'</td><td>'+esc(x.label)+'</td><td class="num">&#8377;'+fmt(x.amount)+'</td><td colspan="2">Lapsed after AY '+esc(x.lastAY)+'</td></tr>'; }).join('')+
          '</tbody></table></div></div>';
      }
      return out;
    },
    wire: function(v){
      bindInputs(v);
      $('#btnAddBf',v).onclick = function(){ S.broughtForwardLosses.push({ ay:'' }); save(); render(); };
      $$('[data-rmbf]',v).forEach(function(b){ b.onclick = function(){ S.broughtForwardLosses.splice(+b.getAttribute('data-rmbf'),1); save(); render(); }; });
    } };
}

/* ---------------- import P&L ---------------- */
function pnlSummary(){
  var Pn = S.pnl;
  if (!Pn.trades.length && !Pn.computed.length) return null;
  var fyStart = targetFyStart();
  var out = { fyStart:fyStart, totals:{}, fifo:null, speculative:{netPnl:0,turnover:0}, fno:{netPnl:0,turnover:0},
              needsFMV:[], unmatched:[], warnings:[] };
  if (Pn.trades.length){
    var m = G.matchFIFO(Pn.trades, { fmv31Jan2018: Pn.fmv });
    var sm = G.summarise(m, fyStart);
    out.fifo = sm; out.totals = Object.assign({}, sm.totals);
    out.speculative = { netPnl:sm.speculative.netPnl, turnover:sm.speculative.turnover };
    out.fno = { netPnl:sm.fno.netPnl, turnover:sm.fno.turnover };
    out.needsFMV = sm.needsFMV; out.unmatched = sm.unmatched; out.warnings = sm.warnings.slice();
  }
  var from = Date.UTC(fyStart,3,1), to = Date.UTC(fyStart+1,2,31);
  Pn.computed.forEach(function(c){
    if (c.sellDate && (c.sellDate < from || c.sellDate > to)) return;
    if (c.bucket === '__speculative'){ out.speculative.netPnl += c.amount; out.speculative.turnover += Math.abs(c.amount); }
    else if (c.bucket === '__fno'){ out.fno.netPnl += c.amount; out.fno.turnover += Math.abs(c.amount); }
    else out.totals[c.bucket] = (out.totals[c.bucket]||0) + c.amount;
  });
  Object.keys(out.totals).forEach(function(k){ out.totals[k] = Math.round(out.totals[k]); });
  ['netPnl','turnover'].forEach(function(k){ out.speculative[k]=Math.round(out.speculative[k]); out.fno[k]=Math.round(out.fno[k]); });
  return out;
}
function wrongYearFiles(){ return S.pnl.sources.filter(function(s){ return s.validation && s.validation.status==='wrong-year' && !s.overridden; }); }
function duplicateWarnings(){
  var out=[], srcs = S.pnl.sources.filter(function(x){ return x.status==='ok'; }), byName={}, byBroker={};
  srcs.forEach(function(x){ var b=String(x.name).replace(/ \(trades\)$/,'').toLowerCase(); (byName[b]=byName[b]||[]).push(x); });
  Object.keys(byName).forEach(function(k){ if (byName[k].length>1) out.push('"'+byName[k][0].name+'" has been imported '+byName[k].length+' times. Remove the extras.'); });
  srcs.forEach(function(x){ if (x.source) (byBroker[x.source]=byBroker[x.source]||[]).push(x); });
  Object.keys(byBroker).forEach(function(b){
    var names={}; byBroker[b].forEach(function(x){ names[String(x.name).replace(/ \(trades\)$/,'')]=1; });
    if (Object.keys(names).length>1) out.push(Object.keys(names).length+' separate files from '+b+' are loaded. If one is a tradebook and another a Tax P&L covering the same trades, they are counted twice.');
  });
  return out;
}
var CG_LABELS = {
  stcg111A_post23Jul2024:'STCG u/s 111A (on/after 23-Jul-2024) @ 20%',
  stcg111A_pre23Jul2024:'STCG u/s 111A (before 23-Jul-2024) @ 15%',
  ltcg112A_post23Jul2024:'LTCG u/s 112A (on/after 23-Jul-2024) @ 12.5%',
  ltcg112A_pre23Jul2024:'LTCG u/s 112A (before 23-Jul-2024) @ 10%',
  stcgOtherSlabRate:'STCG at slab rates',
  ltcg112_at125:'LTCG u/s 112 @ 12.5%',
  ltcg112_at20Indexed:'LTCG u/s 112 @ 20% with indexation',
  vda115BBH:'Virtual digital assets @ 30%'
};

function P_pnl(){
  return { id:'pnl', title:'Import your P&L',
    blockers: function(){
      var b = [];
      if (wrongYearFiles().length) b.push('A file is for another financial year \u2014 remove it or keep it deliberately');
      var s = pnlSummary();
      if (s && s.needsFMV && s.needsFMV.length) b.push(s.needsFMV.length+' holding'+(s.needsFMV.length===1?'':'s')+' still need a 31-Jan-2018 price');
      if (s && !S.pnl.applied) b.push('Apply the imported figures to the return to continue');
      return b;
    },
    html: function(){
      var Pn = S.pnl, sum = pnlSummary(), fyS = targetFyStart();
      var out = '<h1>Import your P&amp;L</h1>'+
        '<div class="callout info" style="max-width:720px"><b>Filing for FY '+St.fyLabel(fyS)+'</b>'+
        '<div>Every file is checked against that year. Files that already carry worked-out gains are taken as they stand; raw tradebooks are matched lot by lot here, with holding periods, the 23-Jul-2024 split and 31-Jan-2018 grandfathering applied on your device.</div></div>'+
        '<div class="drop" id="pnlDrop"><b>Tap to choose files, or drop them here</b>'+
        '<span class="mut" style="font-size:12.5px">Broker tradebook or Tax P&amp;L &middot; CAMS, KFintech or MF Central &middot; detailed CAS &middot; CSV, Excel or PDF</span>'+
        '<input type="file" id="pnlFiles" multiple accept=".csv,.xlsx,.xls,.xlsm,.txt,.pdf" class="hide"></div>';
      if (Pn.sources.length) out += '<div style="margin-top:var(--space-4)" id="pnlList"></div>';
      out += '<details class="acc" style="margin-top:var(--space-4)"><summary>Which file to ask for, and where</summary><div>'+
        '<ul class="sec" style="font-size:13px;line-height:22px;padding-left:18px;margin:0">'+
        '<li><b>Shares and F&amp;O</b> &mdash; your broker\'s back office. Ask for the Tax P&amp;L if there is one, otherwise the tradebook.</li>'+
        '<li><b>Mutual funds</b> &mdash; MF Central, or CAMS and KFintech separately. Filing with only the CAMS file is the usual mistake: the KFintech-serviced houses are absent from it.</li>'+
        '<li><b>Earlier years</b> &mdash; import last year\'s tradebook too if you sold something bought before the period you have. Purchases are kept as cost basis and never counted as this year\'s gains.</li>'+
        '</ul></div></details>';

      if (sum){
        out += '<div class="card"><h3>What came in for FY '+St.fyLabel(sum.fyStart)+'</h3><div class="scroll-x"><table class="t"><tbody>';
        var any=false;
        Object.keys(CG_LABELS).forEach(function(k){ if (!sum.totals[k]) return; any=true;
          out += '<tr><td>'+esc(CG_LABELS[k])+'</td><td class="num">&#8377;'+fmt(sum.totals[k])+'</td></tr>'; });
        if (sum.speculative.netPnl){ any=true; out += '<tr><td>Intraday equity &mdash; speculative business<br><span class="mut" style="font-size:11.5px">turnover &#8377;'+fmt(sum.speculative.turnover)+'</span></td><td class="num">&#8377;'+fmt(sum.speculative.netPnl)+'</td></tr>'; }
        if (sum.fno.netPnl){ any=true; out += '<tr><td>Futures and options &mdash; business income<br><span class="mut" style="font-size:11.5px">turnover &#8377;'+fmt(sum.fno.turnover)+'</span></td><td class="num">&#8377;'+fmt(sum.fno.netPnl)+'</td></tr>'; }
        out += '</tbody></table></div>';
        if (!any) out += '<div class="callout warn" style="margin-top:12px"><b>Nothing fell inside FY '+St.fyLabel(sum.fyStart)+'</b><div>Either the files are for another year, or they hold purchases only.</div></div>';
        if (sum.fifo && sum.fifo.disposals.length)
          out += kvRows([['Disposals matched', sum.fifo.disposals.length],['Gross proceeds', sum.fifo.grossProceeds],
                         ['Charges deducted', sum.fifo.totalCharges]]) +
            (sum.fifo.grandfatheredCount ? kvRows([['Grandfathered at 31-Jan-2018 FMV', sum.fifo.grandfatheredCount]]) : '');
        var dups = duplicateWarnings();
        if (dups.length) out += '<div class="callout bad" style="margin-top:12px"><b>Possible double counting</b><div>'+dups.map(esc).join('<br>')+'</div></div>';
        out += '<div class="row" style="margin-top:14px"><button class="btn" id="btnApplyPnl" type="button"'+(wrongYearFiles().length?' disabled':'')+'>Use these figures</button>'+
          '<button class="btn ghost sm" id="btnClearPnl" type="button">Clear</button></div>';
        if (Pn.applied) out += '<div class="callout good" style="margin-top:12px"><b>Applied</b><div>The capital gains figures below carry these values. Apply again after any change here.</div></div>';
        out += '</div>';

        if (sum.needsFMV && sum.needsFMV.length){
          out += '<div class="card" style="border-color:var(--caution)"><h3>'+sum.needsFMV.length+' holding'+(sum.needsFMV.length===1?'':'s')+' need a 31-Jan-2018 price</h3>'+
            '<div class="callout warn"><b>Grandfathering under s.112A</b><div>Bought before 1 February 2018, so the cost steps up to the higher of what you paid and the lower of the 31-January-2018 fair market value and the sale price. Leave these blank and the gain is overstated, often heavily.</div></div>';
          var seen={};
          sum.needsFMV.forEach(function(d){
            var key=(d.isin||d.symbol).toUpperCase(); if (seen[key]) return; seen[key]=1;
            out += '<label class="f"><span>'+esc(d.symbol)+(d.isin?' <span class="mut" style="font-weight:400">'+esc(d.isin)+'</span>':'')+'</span>'+
              '<em>Bought '+St.fmtD(d.buyDate)+', sold '+St.fmtD(d.sellDate)+'. Gain as it stands: &#8377;'+fmt(d.gain)+'</em>'+
              '<input type="number" step="0.01" data-fmv="'+esc(key)+'" value="'+(Pn.fmv[key]||'')+'" placeholder="Price per unit on 31-Jan-2018" class="err"></label>';
          });
          out += '</div>';
        }
        if (sum.unmatched && sum.unmatched.length){
          out += '<div class="card" style="border-color:var(--critical)"><h3>'+sum.unmatched.length+' sale'+(sum.unmatched.length===1?'':'s')+' with no matching purchase</h3>'+
            '<div class="callout bad"><b>The whole sale value is being counted as gain</b><div>These were sold out of a holding bought before the period you imported. Import the earlier year\'s tradebook as well.</div></div>'+
            '<div class="scroll-x"><table class="t"><thead><tr><th>Scrip</th><th>Qty</th><th>Sold</th><th>Counted as gain</th></tr></thead><tbody>'+
            sum.unmatched.map(function(d){ return '<tr><td>'+esc(d.symbol)+'</td><td class="num">'+d.qty+'</td><td class="num">'+St.fmtD(d.sellDate)+'</td><td class="num">&#8377;'+fmt(d.gain)+'</td></tr>'; }).join('')+
            '</tbody></table></div></div>';
        }
        if (sum.fifo && sum.fifo.disposals.length){
          out += '<details class="acc"><summary>Every matched lot ('+sum.fifo.disposals.length+')</summary><div><div class="scroll-x"><table class="t">'+
            '<thead><tr><th>Scrip</th><th>Qty</th><th>Bought</th><th>Sold</th><th>Cost</th><th>Proceeds</th><th>Gain</th><th>Term</th></tr></thead><tbody>'+
            sum.fifo.disposals.slice(0,300).map(function(d){
              return '<tr><td>'+esc(String(d.symbol).slice(0,24))+(d.grandfathered?' <span class="mut">GF</span>':'')+'</td><td class="num">'+d.qty+'</td>'+
                '<td class="num">'+St.fmtD(d.buyDate)+'</td><td class="num">'+St.fmtD(d.sellDate)+'</td>'+
                '<td class="num">'+fmt(d.cost)+'</td><td class="num">'+fmt(d.proceeds)+'</td>'+
                '<td class="num" style="color:'+(d.gain<0?'var(--critical)':'inherit')+'">'+fmt(d.gain)+'</td><td>'+d.term+'</td></tr>'; }).join('')+
            '</tbody></table></div></div></details>';
        }
        if (sum.warnings && sum.warnings.length)
          out += '<div class="card"><h3>Worth checking</h3>'+sum.warnings.slice(0,12).map(function(w){
            return '<div class="chk warn"><span class="ic">!</span><span>'+esc(w)+'</span></div>'; }).join('')+'</div>';
      }
      if (Pn.pending) out += mappingCard(Pn.pending);
      return out;
    },
    wire: function(v){
      var drop=$('#pnlDrop',v), fi=$('#pnlFiles',v);
      drop.onclick=function(){ fi.click(); };
      drop.ondragover=function(e){ e.preventDefault(); drop.classList.add('over'); };
      drop.ondragleave=function(){ drop.classList.remove('over'); };
      drop.ondrop=function(e){ e.preventDefault(); drop.classList.remove('over'); handlePnlFiles(e.dataTransfer.files); };
      fi.onchange=function(){ handlePnlFiles(fi.files); };
      var list=$('#pnlList',v);
      if (list){
        list.innerHTML = S.pnl.sources.map(function(src,i){
          var vd=src.validation;
          var tone = src.status==='error' ? 'bad' : !vd ? '' :
            vd.status==='wrong-year' ? (src.overridden?'warn':'bad') : vd.status==='partial' ? 'warn' : vd.status==='ok' ? 'good' : '';
          var icon = src.status==='error' ? '&times;' : !vd ? '&hellip;' : vd.status==='ok' ? '&check;' : vd.status==='wrong-year' ? '&times;' : '!';
          return '<div class="callout '+tone+'"><b>'+icon+' '+esc(src.name)+'</b><div>'+esc(src.message)+
            (vd?'<br>'+esc(vd.message):'')+
            (src.blocks && src.blocks.length>1 ? '<br><span class="mut" style="font-size:12px">Blocks read: '+src.blocks.map(function(b){return esc(b.tag)+' ('+b.count+')';}).join(', ')+'</span>':'')+
            (vd && vd.declared ? '<br><span class="mut" style="font-size:12px">File states: '+esc(vd.declared)+'</span>':'')+'</div>'+
            '<div class="row" style="margin-top:8px">'+
            (vd && vd.status==='wrong-year' && !src.overridden ? '<button class="btn ghost sm" data-keep="'+i+'" type="button">Import it anyway</button>':'')+
            '<button class="btn ghost sm" data-rmpnl="'+i+'" type="button">Remove</button></div></div>'; }).join('');
        $$('[data-rmpnl]',list).forEach(function(b){ b.onclick=function(){
          var i=+b.getAttribute('data-rmpnl'), src=S.pnl.sources[i];
          S.pnl.trades = S.pnl.trades.filter(function(t){ return t.__src!==src.id; });
          S.pnl.computed = S.pnl.computed.filter(function(c){ return c.__src!==src.id; });
          S.pnl.sources.splice(i,1); S.pnl.applied=false; save(); render(); }; });
        $$('[data-keep]',list).forEach(function(b){ b.onclick=function(){
          S.pnl.sources[+b.getAttribute('data-keep')].overridden=true; S.pnl.applied=false; save(); render(); }; });
      }
      $$('[data-fmv]',v).forEach(function(el){ el.onchange=function(){
        var k=el.getAttribute('data-fmv'), n=parseFloat(el.value);
        if (n>0) S.pnl.fmv[k]=n; else delete S.pnl.fmv[k];
        S.pnl.applied=false; save(); render(); }; });
      var ap=$('#btnApplyPnl',v); if (ap) ap.onclick=function(){ applyPnl(pnlSummary()); };
      var cp=$('#btnClearPnl',v); if (cp) cp.onclick=async function(){
        var yes = await dialog({ title:'Clear imported P&L?', body:'Removes every imported file from this screen. Figures already applied stay in the capital gains fields.', okLabel:'Clear', danger:true });
        if (yes){ S.pnl={trades:[],computed:[],fmv:{},sources:[],applied:false,pending:null,lastError:''}; save(); render(); } };
      wireMapping(v);
    } };
}

var MAP_FIELDS = [['symbol','Scrip or scheme name'],['isin','ISIN'],['date','Transaction date'],['type','Buy or sell'],
  ['qty','Quantity or units'],['price','Price or NAV'],['amount','Amount'],['buyDate','Purchase date'],['sellDate','Sale date'],
  ['buyValue','Purchase value'],['sellValue','Sale value'],['stcg','Short-term gain'],['ltcg','Long-term gain'],
  ['pnl','Net profit or loss'],['charges','Charges']];
function mappingCard(p){
  var b = p.blocks[p.index] || p.blocks[0];
  var out = '<div class="card" style="border-color:var(--caution)"><h3>Map the columns</h3>'+
    '<div class="callout warn"><b>'+esc(p.fileName)+'</b><div>The columns were not recognised, so nothing has been imported from this file. Tell me which column is which. Leave anything that does not apply on &ldquo;not present&rdquo;.</div></div>';
  if (p.blocks.length>1) out += '<label class="f"><span>Table '+(p.index+1)+' of '+p.blocks.length+'</span><select id="mapBlock">'+
    p.blocks.map(function(x,i){ return '<option value="'+i+'"'+(i===p.index?' selected':'')+'>Table '+(i+1)+(x.tag?' — '+esc(x.tag):'')+'</option>'; }).join('')+'</select></label>';
  out += '<div class="scroll-x" style="margin-bottom:14px"><table class="t"><thead><tr>'+
    b.header.map(function(hd,i){ return '<th>'+(i+1)+'. '+esc(String(hd).slice(0,20)||'(blank)')+'</th>'; }).join('')+'</tr></thead><tbody>'+
    (b.sampleRows||[]).slice(0,3).map(function(r){ return '<tr>'+b.header.map(function(_,i){ return '<td>'+esc(String(r[i]==null?'':r[i]).slice(0,16))+'</td>'; }).join('')+'</tr>'; }).join('')+
    '</tbody></table></div>';
  var opts = '<option value="-1">not present</option>'+b.header.map(function(hd,i){ return '<option value="'+i+'">'+(i+1)+'. '+esc(String(hd).slice(0,26)||'(blank)')+'</option>'; }).join('');
  MAP_FIELDS.forEach(function(f){
    var cur = (p.mapping||{})[f[0]];
    out += '<label class="f"><span>'+esc(f[1])+'</span><select data-map="'+f[0]+'">'+
      opts.replace('value="'+(cur==null?-1:cur)+'"','value="'+(cur==null?-1:cur)+'" selected')+'</select></label>';
  });
  return out + '<div class="row"><button class="btn" id="btnApplyMap" type="button">Read this table</button>'+
    '<button class="btn ghost" id="btnSkipMap" type="button">Skip this file</button></div></div>';
}
function wireMapping(v){
  var Pn=S.pnl; if (!Pn.pending) return;
  var mb=$('#mapBlock',v);
  if (mb) mb.onchange=function(){ Pn.pending.index=+mb.value; Pn.pending.mapping={}; save(); render(); };
  $$('[data-map]',v).forEach(function(s){ s.onchange=function(){
    Pn.pending.mapping = Pn.pending.mapping||{}; Pn.pending.mapping[s.getAttribute('data-map')] = +s.value; save(); }; });
  var ok=$('#btnApplyMap',v);
  if (ok) ok.onclick=function(){
    var p=Pn.pending, b=p.blocks[p.index]||p.blocks[0], m=p.mapping||{};
    var want = (m.stcg>=0||m.ltcg>=0||m.pnl>=0||(m.buyDate>=0&&m.sellDate>=0)) ? 'computed' : 'tradebook';
    var res;
    try { res = St.importWithMapping({header:b.header, rows:b.allRows||b.sampleRows, section:null}, m, p.source, want); }
    catch(e){ Pn.lastError=e.message; save(); render(); return; }
    if (want==='computed' && res.rows && res.rows.length) addComputed(res.rows, p.fileName+' (mapped)', p.source, null);
    else if (res.trades && res.trades.length) addTrades(res.trades, p.fileName+' (mapped)', p.source, null, '');
    else { Pn.lastError='That mapping produced no usable rows.'; save(); render(); return; }
    Pn.pending=null; save(); render(); };
  var sk=$('#btnSkipMap',v); if (sk) sk.onclick=function(){ Pn.pending=null; save(); render(); };
}
var __srcId=0;
function addTrades(trades,label,source,validation,note,blocks){
  var id='src'+(++__srcId)+'-'+Date.now();
  trades.forEach(function(t){ t.__src=id; if (!t.assetClass) t.assetClass=G.guessAssetClass(t); });
  S.pnl.trades = S.pnl.trades.concat(trades);
  S.pnl.sources.push({id:id,name:label,status:'ok',source:source,
    message:trades.length+' trade row'+(trades.length===1?'':'s')+(note?' \u2014 '+note:''), validation:validation, blocks:blocks||[]});
  S.pnl.applied=false; save();
}
function addComputed(rows,label,source,validation,blocks){
  var id='src'+(++__srcId)+'-'+Date.now();
  rows.forEach(function(r){ r.__src=id; });
  S.pnl.computed = S.pnl.computed.concat(rows);
  S.pnl.sources.push({id:id,name:label,status:'ok',source:source,
    message:rows.length+' computed disposal'+(rows.length===1?'':'s'), validation:validation, blocks:blocks||[]});
  S.pnl.applied=false; save();
}
async function handlePnlFiles(files){
  for (var i=0;i<files.length;i++){
    var f=files[i], rec={id:'tmp'+Date.now()+i,name:f.name,status:'reading',message:'reading…'};
    S.pnl.sources.push(rec); save(); render();
    try {
      var opts={};
      if (/\.pdf$/i.test(f.name)){
        var got;
        try { got = await P.pdfToRows(f); }
        catch(e){
          if (e.code==='PASSWORD_REQUIRED'){
            var pw = await dialog({ title:'Password needed',
              body:f.name+' is protected.\n\nRTA and depository statements normally use your PAN in lower case followed by your date of birth as DDMMYYYY. Broker statements vary.',
              input:true, password:true, okLabel:'Open' });
            if (!pw) throw new Error('needs a password');
            got = await P.pdfToRows(f, pw);
          } else throw e;
        }
        opts.pdfRows=got.rows; opts.pdfText=got.text;
      }
      var res = await St.importFile(f, opts);
      var idx = S.pnl.sources.indexOf(rec); if (idx>=0) S.pnl.sources.splice(idx,1);
      var vd = St.validatePeriod(res, targetFyStart());
      var label = (res.source?res.source+' \u2014 ':'')+f.name;
      if (res.computed.length) addComputed(res.computed, label, res.source, vd, res.blocks);
      if (res.trades.length) addTrades(res.trades, label+(res.computed.length?' (trades)':''), res.source, vd, (res.warnings||[]).slice(0,2).join(' '), res.blocks);
    } catch(e){
      if (e.code==='NEEDS_MAPPING' && e.blocks && e.blocks.length){
        var k=S.pnl.sources.indexOf(rec); if (k>=0) S.pnl.sources.splice(k,1);
        S.pnl.pending = { fileName:f.name, source:e.source, index:0, mapping:{},
          blocks: e.blocks.map(function(b){ return {tag:b.tag,header:b.header,sampleRows:b.sampleRows,allRows:b.allRows||b.sampleRows}; }) };
      } else { rec.status='error'; rec.message=(e&&e.message)?String(e.message).slice(0,160):'could not read'; }
    }
    save(); render();
  }
}
function applyPnl(sum){
  if (!sum || wrongYearFiles().length) return;
  var keys=['stcg111A_post23Jul2024','stcg111A_pre23Jul2024','ltcg112A_post23Jul2024','ltcg112A_pre23Jul2024',
            'stcgOtherSlabRate','ltcg112_at125','ltcg112_at20Indexed'];
  keys.forEach(function(k){
    var val=Math.round(sum.totals[k]||0); S.capitalGains[k]=val;
    if (val) prov('capitalGains.'+k,'parsed','imported'); else delete S.provenance['capitalGains.'+k]; });
  if (sum.totals.vda115BBH){ S.vda.netIncome=Math.round(sum.totals.vda115BBH); S.answers.hasVDA=true; }
  if (keys.some(function(k){ return sum.totals[k]; })) S.answers.hasCapitalGains=true;
  /* intraday is speculative business income and is kept apart from F&O:
     a speculative loss may only be set off against speculative profit (s.73) */
  var biz = sum.speculative.netPnl || sum.fno.netPnl;
  if (sum.speculative.netPnl){ S.business.speculativeProfit=Math.round(sum.speculative.netPnl); S.answers.hasFnO=true;
                               prov('business.speculativeProfit','parsed','imported'); }
  if (sum.fno.netPnl){ S.business.netProfit=Math.round(sum.fno.netPnl); S.answers.hasFnO=true; S.answers.hasBusiness=true;
                       prov('business.netProfit','parsed','imported'); }
  if (biz){ S.business.fnoTurnover=sum.fno.turnover; S.business.speculativeTurnover=sum.speculative.turnover; }
  /* only a loss left after this year's set-off is carried forward; one losing
     trade inside an overall gain is not */
  var cgLeft = T.computeRegime({ assessmentYear:S.assessmentYear, capitalGains:S.capitalGains }, 'new').capitalGains.lossCarriedForward;
  var loss = cgLeft.shortTerm > 0 || cgLeft.longTerm > 0 || sum.speculative.netPnl < 0;
  if (loss) S.answers.hasBroughtForwardLoss=true;
  S.pnl.applied=true; save(); render();
  say('Applied','The capital gains figures now carry these values'+
    (biz?', and intraday and F&O P&L has gone to business income':'')+
    (loss?'. A loss is left after this year\u2019s set-off, so the return is marked as carrying losses forward — that needs ITR-2 or ITR-3 and a return filed on time.':'.'));
}

function P_cg(){
  return { id:'cg', title:'Capital gains',
    recap: function(){
      var c = S.capitalGains, t = 0; for (var k in c) if (k.indexOf('exempt')<0) t += (+c[k]||0);
      return t ? {q:'Capital gains', a:'\u20b9'+fmt(t)} : null;
    },
    blockers: function(){ return []; },
    html: function(){
      return '<h1>Capital gains</h1>'+
        (S.pnl.applied ? '<div class="callout good"><b>Filled from your imported P&amp;L</b><div>Change a figure here and it stops matching the import.</div></div>'
                       : '<div class="callout warn"><b>The 23 July 2024 cut-off</b><div>Equity sold before that date is taxed at 15% short-term and 10% long-term. Sold on or after it, 20% and 12.5%. Your broker statement should already split this.</div></div>')+
        '<div class="cols2">'+
        money('capitalGains.stcg111A_post23Jul2024','STCG on listed equity, sold on or after 23-Jul-2024','Taxed at 20% under s.111A.')+
        money('capitalGains.ltcg112A_post23Jul2024','LTCG on listed equity, sold on or after 23-Jul-2024','12.5% above the \u20b91.25 lakh annual exemption.')+
        money('capitalGains.stcg111A_pre23Jul2024','STCG on listed equity, sold before 23-Jul-2024','Taxed at 15%.')+
        money('capitalGains.ltcg112A_pre23Jul2024','LTCG on listed equity, sold before 23-Jul-2024','10% above the same shared exemption.')+
        money('capitalGains.stcgOtherSlabRate','STCG at slab rates','Debt funds bought after 1 April 2023, unlisted shares, property held 24 months or less.')+
        money('capitalGains.ltcg112_at125','LTCG at 12.5% without indexation','Property, gold and unlisted shares outside s.112A.')+
        money('capitalGains.ltcg112_at20Indexed','LTCG at 20% with indexation','Only for a resident on land or buildings acquired before 23 July 2024, where that works out cheaper.')+
        money('capitalGains.exemptions54','Exemption claimed u/s 54 / 54EC / 54F','Reinvestment in a house or in NHAI/REC bonds. Capped at \u20b910 crore for s.54 and 54F.')+'</div>';
    },
    wire: bindInputs };
}

/* ---------------- deductions and regime ---------------- */
var DEDUCTIONS = [
  ['s80C','Section 80C','EPF and VPF already deducted from salary, PPF, ELSS, life insurance premium, five-year tax-saving FD, Sukanya Samriddhi, NSC, home loan principal and tuition fees for up to two children. The \u20b91,50,000 ceiling is shared with 80CCC and 80CCD(1).'],
  ['s80CCC','Section 80CCC','Pension fund premium. Shares the \u20b91,50,000 ceiling.'],
  ['s80CCD1','Section 80CCD(1)','Your own NPS contribution within the \u20b91,50,000 ceiling.'],
  ['s80CCD1B','Section 80CCD(1B)','An extra \u20b950,000 for NPS Tier-I, over and above the \u20b91,50,000 ceiling.'],
  ['s80CCD2','Section 80CCD(2)','Employer contribution to NPS. The one large deduction the new regime still allows: up to 14% of basic+DA under the new regime, 10% under the old (14% for government employees).'],
  ['s80D','Section 80D','Health insurance: \u20b925,000 for self, spouse and children, \u20b950,000 if the insured is 60 or over, plus the same again for parents. A \u20b95,000 preventive check-up fits inside the limit and may be paid in cash; premiums may not.'],
  ['s80DD','Section 80DD','Maintenance of a dependant with a disability: \u20b975,000, or \u20b91,25,000 for a severe disability. Needs Form 10-IA.'],
  ['s80DDB','Section 80DDB','Treatment of specified diseases: \u20b940,000, or \u20b91,00,000 if the patient is 60 or over. Needs a specialist\u2019s prescription.'],
  ['s80E','Section 80E','Interest on an education loan. No cap, but only for eight years from the first repayment.'],
  ['s80EE','Section 80EE','\u20b950,000 of home loan interest for first-time buyers, loans sanctioned in FY 2016-17.'],
  ['s80EEA','Section 80EEA','\u20b91,50,000 of home loan interest for affordable housing, loans sanctioned up to 31 March 2022.'],
  ['s80EEB','Section 80EEB','\u20b91,50,000 of interest on an electric vehicle loan sanctioned between April 2019 and March 2023.'],
  ['s80G','Section 80G','Donations. Enter the amount that qualifies after the 50%/100% rate and any 10%-of-adjusted-GTI cap. Cash donations over \u20b92,000 do not qualify at all.'],
  ['s80GG','Section 80GG','Rent paid where your salary has no HRA component. Least of \u20b95,000 a month, 25% of total income, or rent minus 10% of total income. Needs Form 10BA.'],
  ['s80GGC','Section 80GGC','Contribution to a political party. Non-cash only, and heavily scrutinised \u2014 keep the receipt and the bank trail.'],
  ['s80TTA','Section 80TTA','\u20b910,000 of savings bank interest, for those under 60.'],
  ['s80TTB','Section 80TTB','\u20b950,000 of all bank interest for those 60 and over. Cannot be combined with 80TTA.'],
  ['s80U','Section 80U','\u20b975,000 for a person with a disability, \u20b91,25,000 for a severe disability.']
];
function comparePanel(cmp){
  var o=cmp.old, n=cmp.new, rec=cmp.recommended;
  function pane(k, label, r){
    var win = rec===k;
    return '<div style="flex:1 1 0;min-width:0;border:1.5px solid '+(win?'var(--positive)':'var(--border-default)')+';border-radius:var(--radius-lg);'+
      'padding:14px;text-align:center;background:'+(win?'var(--positive-wash)':'var(--surface-base)')+'">'+
      (win?'<div class="chip done" style="margin-bottom:6px">cheaper</div>':'')+
      '<div class="ov">'+label+'</div>'+
      '<div class="num" style="font-size:24px;line-height:30px;font-weight:700;margin-top:2px">&#8377;'+fmt(r.netTaxLiability)+'</div>'+
      '<div class="mut" style="font-size:12px;margin-top:2px">on total income &#8377;'+fmt(r.totalIncome)+'</div></div>';
  }
  return '<div class="card"><h3>Old regime against new</h3>'+
    '<div style="display:flex;gap:var(--space-3)">'+pane('old','Old',o)+pane('new','New',n)+'</div>'+
    '<div class="callout '+(cmp.saving>0?'good':'')+'" style="margin:14px 0 0"><b>The '+(rec==='new'?'new':'old')+' regime saves &#8377;'+fmt(cmp.saving)+'</b>'+
    '<div>On the figures entered so far.</div></div></div>';
}
function P_deductions(){
  return { id:'deductions', title:'Deductions',
    recap: function(){
      var t = 0; for (var k in S.deductions) t += (+S.deductions[k]||0);
      return t ? { q:'Deductions claimed', a:'\u20b9'+fmt(t) } : null;
    },
    blockers: function(){ return []; },
    html: function(){
      var cmp = comparison(), age = ageFromDob(S.personal.dob);
      var out = comparePanel(cmp) + '<div class="card"><h2>Deductions</h2>'+
        '<div class="callout '+(cmp.recommended==='new'?'warn':'info')+'">'+
        (cmp.recommended==='new'
          ? '<b>You are heading for the new regime</b><div>Only section 80CCD(2) \u2014 employer NPS \u2014 survives there. Everything below is shown so you can test whether the old regime would still win.</div>'
          : '<b>You are heading for the old regime</b><div>Every rupee here is worth roughly your marginal rate. Fill it in carefully.</div>')+'</div>';
      out += breakdown80C();
      out += '<div class="cols2">';
      DEDUCTIONS.forEach(function(d){
        if (d[0]==='s80C') return;
        if (d[0]==='s80TTA' && age>=60) return;
        if (d[0]==='s80TTB' && age<60) return;
        out += money('deductions.'+d[0], d[1], d[2]);
      });
      out += '</div></div><div class="card"><h3>Relief</h3>'+
        money('relief.s89','Relief u/s 89(1)','For salary arrears received this year relating to an earlier year. Form 10E must be filed on the portal before the return, or the relief is disallowed outright.')+
        money('relief.s90_91','Foreign tax credit u/s 90 / 91','Needs Form 67 filed before the return.')+'</div>';
      return out;
    },
    wire: function(v){
      bindInputs(v);
      $$('[data-80c]', v).forEach(function(el){
        el.addEventListener('change', function(){
          S.d80c.items[el.getAttribute('data-80c')] = el.value==='' ? 0 : parseFloat(el.value);
          if (!S.d80c.active){ S.d80c.active = true; }
          delete S.provenance['deductions.s80C'];
          sync80C(); save(); render();
        });
      });
      var off = $('#btn80cOff', v);
      if (off) off.onclick = function(){ S.d80c.active = false; save(); render(); };
      var on = $('#btn80cOn', v);
      if (on) on.onclick = function(){ S.d80c.active = true; sync80C(); save(); render(); };
    } };
}
/* 80C as its parts, with a bar for the shared 1.5 lakh ceiling. */
function breakdown80C(){
  sync80C();
  var c = T.ceiling80C(S.deductions), items = S.d80c.items || {}, active = S.d80c.active;
  var pct = function(x){ return Math.min(100, Math.round(x / c.cap * 1000)/10); };
  var p = c.parts;
  var bar = '<div style="display:flex;height:14px;border-radius:var(--radius-pill);overflow:hidden;background:var(--surface-inset);margin:8px 0 6px" role="img" aria-label="'+
    fmt(c.allowed)+' of '+fmt(c.cap)+' used">'+
    '<i style="width:'+pct(Math.min(p.s80C, c.cap))+'%;background:var(--accent)"></i>'+
    '<i style="width:'+pct(Math.min(p.s80CCC, Math.max(0,c.cap-p.s80C)))+'%;background:var(--positive)"></i>'+
    '<i style="width:'+pct(Math.min(p.s80CCD1, Math.max(0,c.cap-p.s80C-p.s80CCC)))+'%;background:var(--caution)"></i></div>';
  var out = '<div class="card flat" style="margin-bottom:var(--space-4)"><h3>Section 80C, item by item</h3>'+
    '<div style="display:flex;justify-content:space-between;gap:10px;font-size:13px"><span>&#8377;'+fmt(c.allowed)+' of &#8377;'+fmt(c.cap)+' used</span>'+
    '<span class="'+(c.over?'':'mut')+'" style="'+(c.over?'color:var(--caution-ink);font-weight:700':'')+'">'+
      (c.over ? '&#8377;'+fmt(c.over)+' over the ceiling, which gives no extra deduction' : '&#8377;'+fmt(c.room)+' of room left')+'</span></div>'+bar+
    '<div class="mut" style="font-size:12px;margin-bottom:12px"><span style="color:var(--accent)">&#9632;</span> 80C &#8377;'+fmt(p.s80C)+
      ' &nbsp; <span style="color:var(--positive)">&#9632;</span> 80CCC &#8377;'+fmt(p.s80CCC)+
      ' &nbsp; <span style="color:var(--caution)">&#9632;</span> 80CCD(1) &#8377;'+fmt(p.s80CCD1)+'</div>';
  if (!active){
    out += '<p class="sec" style="font-size:13px">80C is one figure today: <b>&#8377;'+fmt(S.deductions.s80C||0)+'</b>'+
      (S.provenance['deductions.s80C'] ? ' from '+esc(S.provenance['deductions.s80C'].label) : '')+
      '. Enter the items instead and the total is worked out for you.</p>'+
      (items.epf ? '<p class="mut" style="font-size:12.5px">Form 16 shows &#8377;'+fmt(items.epf)+' of your own provident fund contribution.</p>' : '')+
      '<button class="btn ghost sm" id="btn80cOn" type="button">Enter 80C item by item</button>'+
      money('deductions.s80C','Section 80C total', DEDUCTIONS[0][2]);
  } else {
    out += '<div class="cols2">'+T.ITEMS_80C.map(function(it){
      var v = items[it[0]] || '';
      return '<label class="f"><span>'+esc(it[1])+(it[0]==='epf' && S.provenance['d80c.items.epf']?'<span class="tag parsed">Form 16</span>':'')+'</span>'+
        '<input type="number" inputmode="decimal" step="1" data-80c="'+it[0]+'" value="'+v+'" placeholder="0"></label>';
    }).join('')+'</div>'+
    '<div class="kv"><span>80C total from these items</span><b>&#8377;'+fmt(T.sum80C(items))+'</b></div>'+
    '<button class="btn quiet sm" id="btn80cOff" type="button">Enter one 80C total instead</button>';
  }
  return out + '</div>';
}
function P_regime(){
  return { id:'regime', title:'Which regime',
    blockers: function(){
      return (S.regimeChoice==='old' && S.filingType==='BELATED') ? ['A belated return cannot use the old regime'] : [];
    },
    html: function(){
      var cmp = comparison();
      return '<h1>Which regime?</h1>'+ comparePanel(cmp)+
        '<div class="stack" style="max-width:660px">'+
        [['auto','Use whichever costs less','Currently the '+(cmp.recommended==='new'?'new':'old')+' regime'],
         ['new','New regime (s.115BAC)','The default since FY 2023-24'],
         ['old','Old regime','Requires an explicit opt-out']].map(function(o){
          return '<button class="opt'+(S.regimeChoice===o[0]?' on':'')+'" data-reg="'+o[0]+'" type="button">'+
            '<span class="ring"><i></i></span><span class="t"><b>'+esc(o[1])+'</b><span>'+esc(o[2])+'</span></span></button>'; }).join('')+'</div>'+
        (S.regimeChoice==='old' && S.filingType==='BELATED'
          ? '<div class="callout bad" style="margin-top:var(--space-4)"><b>Not available on a belated return</b><div>Section 115BAC(6) only permits the option in a return filed by the due date under s.139(1).</div></div>' : '')+
        (S.regimeChoice==='old' && (S.answers.hasBusiness||S.answers.hasFnO)
          ? '<div class="callout warn" style="margin-top:var(--space-4)"><b>Form 10-IEA is required first</b><div>With business income the old regime needs Form 10-IEA filed on the portal before the return. The option can be withdrawn only once in a lifetime, and once withdrawn you cannot return to the old regime while the business continues.</div></div>' : '');
    },
    wire: function(v){ $$('[data-reg]',v).forEach(function(b){ b.onclick=function(){ S.regimeChoice=b.getAttribute('data-reg'); save(); render(); }; }); } };
}

/* ---------------- taxes paid ---------------- */
function P_paid(){
  return { id:'paid', title:'Tax already paid',
    recap: function(){
      var p = S.taxesPaid, t = (+p.tdsSalary||0)+(+p.tdsOther||0)+(+p.tcs||0)+(+p.advanceTax||0)+(+p.selfAssessmentTax||0);
      return t ? { q:'Taxes already paid', a:'\u20b9'+fmt(t) } : null;
    },
    blockers: function(){ return []; },
    html: function(){
      var cmp=comparison(), r=chosen(cmp);
      return '<h1>Tax already paid</h1>'+
        '<div class="callout info" style="max-width:700px"><b>Take these from Form 26AS, not your payslips</b>'+
        '<div>Only tax that actually reached the government and appears in 26AS can be credited. If your employer deducted TDS but it is missing from 26AS, chase them before filing.</div></div>'+
        money('taxesPaid.tdsSalary','TDS on salary (s.192)')+
        money('taxesPaid.tdsOther','TDS on everything else','Bank interest under s.194A, dividends under s.194, rent under s.194I, professional fees under s.194J, property sale under s.194-IA.')+
        money('taxesPaid.tcs','TCS collected','Foreign remittances under LRS, overseas tour packages, car purchases above \u20b910 lakh.')+
        money('taxesPaid.advanceTax','Advance tax paid')+
        money('taxesPaid.selfAssessmentTax','Self-assessment tax already paid')+
        '<div class="card"><h3>Interest and late fee</h3>'+
        selectF('computeInterest','Estimate interest under s.234A, 234B and 234C',[['false','No'],['true','Yes']],
          'Rough estimates only. The portal computes the exact figures on upload, and its number is the one that counts.')+
        (S.computeInterest ? money('monthsAfterDueDate','Months past the due date','Part of a month counts as a whole month.')+
          selectF('deferredAdvanceTax','Advance tax was paid late or short',[['false','No'],['true','Yes']]) : '')+
        money('taxesPaid.lateFee234F','Late filing fee u/s 234F','\u20b95,000, or \u20b91,000 if total income is up to \u20b95 lakh. Nil if you are filing on time.')+
        '</div>'+
        (S.filingType==='UPDATED' ? updatedReturnCard(r) : '')+
        '<div class="card"><h3>Where that leaves you</h3>'+
        kvRows([['Net tax liability',r.netTaxLiability],['Total tax paid',r.taxesPaid.total],
                ['Interest u/s 234A',r.interest.s234A],['Interest u/s 234B',r.interest.s234B],
                ['Interest u/s 234C',r.interest.s234C],['Late fee u/s 234F',r.lateFee234F]])+
        '<div class="callout '+(r.refundDue>0?'good':r.amountPayable>0?'warn':'')+'" style="margin-top:12px">'+
        (r.refundDue>0 ? '<b>Refund due: &#8377;'+fmt(r.refundDue)+'</b><div>Credited to the pre-validated bank account, usually within weeks of e-verification.</div>'
         : r.amountPayable>0 ? '<b>Still payable: &#8377;'+fmt(r.amountPayable)+'</b><div>Pay this as self-assessment tax under challan 280, minor head 300, before filing. Enter the challan above afterwards, or the return goes in with a demand.</div>'
         : '<b>Nothing further to pay</b><div>Tax paid matches the liability.</div>')+'</div></div>';
    },
    wire: function(v){
      bindInputs(v);
      $$('select[data-path="computeInterest"],select[data-path="deferredAdvanceTax"]',v).forEach(function(s){
        s.onchange=function(){ set(s.getAttribute('data-path'), s.value==='true'); render(); }; });
    } };
}

/* An updated return carries additional tax under s.140B. */
function updatedReturnCard(r){
  var ur = r.updatedReturn || {};
  if (ur.outOfTime) return '<div class="card"><div class="callout bad"><b>Too late for an updated return</b><div>An updated return can be filed only within 48 months of the end of the assessment year. For AY '+esc(S.assessmentYear)+' that window has closed.</div></div></div>';
  return '<div class="card"><h3>Updated return: additional tax</h3>'+
    '<p class="sec" style="font-size:13px">Under s.140B you pay '+Math.round(ur.rate*100)+'% more on the tax and interest still due, because today falls in the window ending '+fmtDate(ur.bandEnds||ur.lastDate)+'. The rate is 25% within 12 months of the end of the assessment year, 50% within 24, 60% within 36 and 70% within 48.</p>'+
    money('updatedReturn.refundReceived','Refund already received for this year','A refund paid on the earlier return is added back, with its interest.')+
    kvRows([['Tax and interest still due',ur.base],['Additional tax at '+Math.round(ur.rate*100)+'%',ur.additionalTax]])+
    '<div class="callout warn" style="margin-top:10px"><b>Pay before you file</b><div>Pay the whole amount as self-assessment tax, enter the challan above, then file with section 139(8A) and fill Schedule ITR-U. The last date for this year is '+fmtDate(ur.lastDate)+'.</div></div></div>';
}

/* ---------------- review stage ---------------- */
function P_compute(){
  return { id:'compute', title:'Computation',
    blockers: function(){ return []; },
    html: function(){
      var cmp=comparison(), r=chosen(cmp);
      function row(l,a,cls){ return '<tr'+(cls?' class="'+cls+'"':'')+'><td>'+l+'</td><td class="num">'+
        (a==null?'':(a<0?'(':'')+'&#8377;'+fmt(Math.abs(a))+(a<0?')':''))+'</td></tr>'; }
      var out = comparePanel(cmp)+'<div class="card"><div style="display:flex;align-items:baseline;justify-content:space-between;gap:10px;margin-bottom:10px">'+
        '<h2 style="margin:0">Computation</h2><span class="mut" style="font-size:12.5px">'+esc(r.regimeLabel)+'</span></div>'+
        '<div class="scroll-x"><table class="t"><tbody>';
      var s=r.salary, bfUsed={ houseProperty:0, business:0, speculative:0, shortTermCapital:0, longTermCapital:0 };
      ((r.broughtForward||{}).rows||[]).forEach(function(x){ bfUsed[x.type] += x.setOff; });
      if (s.gross){
        out += row('<b>Salaries</b>',null);
        out += row('Gross salary',s.gross,'sub');
        if (s.exemptAllowances) out += row('Less: exempt allowances u/s 10',-s.exemptAllowances,'sub');
        out += row('Less: standard deduction u/s 16(ia)',-s.standardDeduction,'sub');
        if (s.professionalTax) out += row('Less: professional tax',-s.professionalTax,'sub');
        out += row('Income from salaries',s.net);
      }
      if (r.houseProperty.rows.length){
        out += row('<b>House property</b>',null);
        r.houseProperty.rows.forEach(function(x,i){ out += row('Property '+(i+1)+' ('+x.type+')',x.income,'sub'); });
        if (r.houseProperty.lossCarriedForward) out += row(r.regime==='new' ? 'Loss carried forward (no set-off under the new regime)' : 'Loss carried forward (set-off capped at \u20b92,00,000)',-r.houseProperty.lossCarriedForward,'sub');
        out += row('Income from house property',r.houseProperty.net);
        if (bfUsed.houseProperty) out += row('Less: house-property loss of earlier years',-bfUsed.houseProperty,'sub');
      }
      if (r.businessIncome) out += row('Profits and gains of business or profession',r.businessIncome);
      if (bfUsed.business || bfUsed.speculative) out += row('Less: business loss of earlier years',-(bfUsed.business+bfUsed.speculative),'sub');
      if (r.lossesCarriedForward && r.lossesCarriedForward.speculative) out += row('Intraday loss carried forward (speculative, s.73)',-r.lossesCarriedForward.speculative,'sub');
      if (r.capitalGains.buckets.length){
        out += row('<b>Capital gains</b>',null);
        r.capitalGains.buckets.forEach(function(b){ out += row(esc(b.label),b.amount,'sub'); });
        if (bfUsed.shortTermCapital || bfUsed.longTermCapital) out += row('<span class="mut">After capital losses of earlier years: &#8377;'+fmt(bfUsed.shortTermCapital+bfUsed.longTermCapital)+'</span>',null,'sub');
        if (r.capitalGains.exempt112A) out += row('Less: exemption u/s 112A',-r.capitalGains.exempt112A,'sub');
        if (r.capitalGains.exemptions54) out += row('Less: exemption u/s 54 / 54EC / 54F',-r.capitalGains.exemptions54,'sub');
        out += row('Income from capital gains',r.capitalGains.total);
      }
      if (r.vdaIncome) out += row('Income from virtual digital assets u/s 115BBH',r.vdaIncome);
      if (r.otherSources.normalTotal || r.otherSources.specialTotal){
        out += row('<b>Other sources</b>',null);
        [['Savings interest','savingsInterest'],['Deposit interest','depositInterest'],['Dividend','dividend'],
         ['Family pension','familyPension'],['Winnings u/s 115BB','lottery115BB'],['Other','other']].forEach(function(p){
          if (r.otherSources[p[1]]) out += row(p[0],r.otherSources[p[1]],'sub'); });
        if (r.familyPensionDeduction) out += row('Less: deduction u/s 57(iia)',-r.familyPensionDeduction,'sub');
        out += row('Income from other sources', r.otherSources.normalTotal - r.familyPensionDeduction + r.otherSources.specialTotal);
      }
      out += row('<b>Gross total income</b>',r.grossTotalIncome,'tot');
      var items=r.deductions.items||{};
      if (Object.keys(items).length){
        out += row('<b>Chapter VI-A</b>',null);
        Object.keys(items).forEach(function(k){ if (k.indexOf('__')===0) return;
          out += row(k.replace(/^s/,'Section ').replace('_group',' + 80CCC + 80CCD(1)'),-items[k],'sub'); });
      }
      out += row('<b>Total income (rounded)</b>',r.totalIncome,'tot')+'</tbody></table></div>';
      out += '<h3 style="margin-top:var(--space-5)">Tax</h3><div class="scroll-x"><table class="t"><tbody>';
      out += row('Tax on income at slab rates',r.taxOnNormal);
      r.taxSpecialDetail.forEach(function(b){ out += row(esc(b.label)+' @ '+(b.rate*100)+'%',b.tax,'sub'); });
      if (r.basicExemptionUsedAgainstCG) out += row('<span class="mut">Unexhausted basic exemption set against capital gains</span>',r.basicExemptionUsedAgainstCG,'sub');
      out += row('Tax before rebate',r.taxBeforeRebate);
      if (r.rebate87A) out += row('Less: rebate u/s 87A'+(r.rebateMarginalRelief?' (marginal relief)':''),-r.rebate87A);
      if (r.surcharge||r.surchargeRate) out += row('Surcharge @ '+(r.surchargeRate*100)+'%',r.surcharge);
      if (r.surchargeMarginalRelief) out += row('<span class="mut">Marginal relief on surcharge</span>',-r.surchargeMarginalRelief,'sub');
      out += row('Health and education cess @ 4%',r.cess);
      out += row('<b>Gross tax liability</b>',r.grossTaxLiability,'tot');
      if (r.relief) out += row('Less: relief u/s 89 / 90 / 91',-r.relief);
      out += row('<b>Net tax liability</b>',r.netTaxLiability,'tot');
      out += row('Less: TDS, TCS, advance and self-assessment tax',-r.taxesPaid.total);
      if (r.updatedReturn){
        var ur = r.updatedReturn;
        if (ur.refundAddedBack) out += row('Add: refund already received',ur.refundAddedBack);
        out += row('Additional tax u/s 140B'+(ur.rate!=null?' @ '+Math.round(ur.rate*100)+'% of &#8377;'+fmt(ur.base):''),ur.additionalTax);
      }
      if (r.interest.s234A) out += row('Interest u/s 234A',r.interest.s234A);
      if (r.interest.s234B) out += row('Interest u/s 234B',r.interest.s234B);
      if (r.interest.s234C) out += row('Interest u/s 234C',r.interest.s234C);
      if (r.lateFee234F) out += row('Late fee u/s 234F',r.lateFee234F);
      out += row(r.refundDue>0?'<b>Refund due</b>':'<b>Amount payable</b>', r.refundDue>0?r.refundDue:r.amountPayable,'tot');
      out += '</tbody></table></div></div>';
      var dis = r.deductions.disallowedInNewRegime;
      if (r.regime==='new' && dis && Object.keys(dis).length)
        out += '<div class="callout warn"><b>Given up by choosing the new regime</b><div>'+
          Object.keys(dis).map(function(k){ return k.replace(/^s/,'Section ').replace('_group','')+' \u2014 \u20b9'+fmt(dis[k]); }).join('; ')+
          '. The comparison above already accounts for this.</div></div>';
      return out;
    } };
}
function P_advice(){
  return { id:'advice', title:'Where you can save',
    blockers: function(){ return []; },
    html: function(){
      var cmp = comparison(), adv = L.advise(buildInput(), cmp, T);
      return '<h1>Where you can still save</h1>'+
        '<div class="callout info" style="max-width:700px"><b>Each additional rupee of deduction is worth about '+(adv.marginalRate*100).toFixed(1)+'% to you</b>'+
        '<div>That is your marginal rate, including surcharge and cess.</div></div>'+
        '<div class="callout warn" style="max-width:700px"><b>Timing matters</b><div>Most of this only works before 31 March of the financial year. At filing time your options are limited to claiming what you already did, and planning the year ahead. Nothing here is a scheme: every item is a deduction the Act provides for, claimed on real spending or real investment.</div></div>'+
        '<div class="card">'+adv.tips.map(function(t){
          return '<div style="padding:13px 0;border-bottom:1px solid var(--border-subtle)">'+
            '<div style="display:flex;justify-content:space-between;gap:12px;align-items:baseline;margin-bottom:4px">'+
            '<span style="font-weight:650;font-size:14px">'+esc(t.title)+'</span>'+
            (t.saving>0?'<span class="num" style="font-size:13px;font-weight:750;color:var(--positive);white-space:nowrap">~&#8377;'+fmt(t.saving)+'</span>':'')+
            '</div><div class="sec" style="font-size:13px;line-height:20px">'+esc(t.body)+'</div></div>'; }).join('')+'</div>'+
        '<div class="callout"><b>Not advice</b><div>This is a calculation of what the Income-tax Act allows on the figures you entered. It is not personalised investment or tax advice, and I am not a chartered accountant. For capital gains on property, foreign assets, business restructuring or a notice you have already received, get a CA to look at it.</div></div>';
    } };
}
/* What the return says, in the terms AIS reports. */
function aisFigures(){
  var rent = 0, cg = 0, proceeds = 0;
  (S.houseProperties||[]).forEach(function(hp){ if (hp.type !== 'SOP') rent += (+hp.annualRent||0); });
  Object.keys(S.capitalGains).forEach(function(k){ if (k !== 'exemptions54') cg += Math.abs(+S.capitalGains[k]||0); });
  try { var sm = pnlSummary(); if (sm && sm.fifo) proceeds = sm.fifo.grossProceeds || 0; } catch(e){}
  return { salaryGross:S.salary.gross, dividend:S.otherSources.dividend,
           savingsInterest:S.otherSources.savingsInterest, depositInterest:S.otherSources.depositInterest,
           rentDeclared:rent, hasCapitalGains:S.answers.hasCapitalGains, cgDeclared:cg, saleProceeds:proceeds };
}
function validate(r, fr, cmp){
  var c=[], p=S.personal;
  function add(l,t,d){ c.push({level:l,title:t,detail:d}); }
  if (!/^[A-Z]{5}[0-9]{4}[A-Z]$/.test(String(p.pan||'').toUpperCase())) add('bad','PAN is missing or malformed','Five letters, four digits and a letter.');
  else add('ok','PAN looks valid');
  if (!p.name) add('bad','Name is missing','Must match the PAN database character for character.');
  if (!p.dob) add('bad','Date of birth is missing','It decides your basic exemption and the 80TTB and 80D limits.');
  if (!p.email || !/@/.test(p.email)) add('warn','No email address','The department sends the s.143(1) intimation there.');
  if (!String(p.mobile||'').match(/^\d{10}$/)) add('warn','Mobile number is missing or not ten digits');
  if (!p.pincode) add('warn','PIN code is missing');
  if (r.refundDue>0){
    if (!S.bank.accountNo || !S.bank.ifsc) add('bad','A refund is due but no bank account is entered','Add a pre-validated account, or the refund will fail.');
    else if (!/^[A-Z]{4}0[A-Z0-9]{6}$/.test(String(S.bank.ifsc).toUpperCase())) add('warn','That IFSC does not look right','Four letters, a zero, then six characters.');
    else add('ok','Refund bank account entered','Confirm it is pre-validated on the portal.');
  }
  if (!r.grossTotalIncome) add('bad','Gross total income is zero','Nothing has been entered under any head.');
  if (S.salary.gross && !S.taxesPaid.tdsSalary) add('warn','Salary entered but no TDS claimed','Check Form 26AS — salary TDS is almost always present.');
  if (S.salary.gross>1000000 && !S.salary.basicPlusDA) add('warn','Basic plus DA not entered','Without it the 80CCD(2) employer-NPS ceiling cannot be checked.');
  if (S.ais){
    C.reconcileAIS(S.ais, aisFigures()).forEach(function(x){ add(x.level, x.title, x.detail); });
  } else add('warn','No AIS loaded','Filing without checking AIS is how most mismatch notices start.');
  if (S.as26){
    var t26=(S.as26.tdsSalary||0)+(S.as26.tdsOther||0)+(S.as26.tcs||0);
    var tm=S.taxesPaid.tdsSalary+S.taxesPaid.tdsOther+S.taxesPaid.tcs;
    if (t26 && Math.abs(t26-tm)>100) add('warn','TDS claimed differs from 26AS','26AS shows \u20b9'+fmt(t26)+', you are claiming \u20b9'+fmt(tm)+'. Only what is in 26AS can be credited.');
    else if (t26) add('ok','TDS matches Form 26AS');
  }
  duplicateWarnings().forEach(function(w){ add('bad','Possible double counting in the imported P&L', w); });
  S.pnl.sources.forEach(function(src){
    if (src.validation && src.validation.status==='wrong-year')
      add(src.overridden?'warn':'bad','Imported file is for another year', src.name+' \u2014 '+src.validation.message);
    else if (src.validation && src.validation.status==='partial')
      add('warn','Imported file spans more than one year', src.name+' \u2014 '+src.validation.message);
  });
  if ((S.pnl.trades.length||S.pnl.computed.length) && !S.pnl.applied)
    add('bad','Imported P&L has not been applied','Go back to Import P&L and press "Use these figures".');
  var fmvLeft = (function(){ try { var x=pnlSummary(); return x && x.needsFMV ? x.needsFMV.length : 0; } catch(e){ return 0; } })();
  if (fmvLeft) add('bad', fmvLeft+' holding'+(fmvLeft===1?'':'s')+' still need a 31-Jan-2018 price','Without the grandfathered cost the gain is overstated, often heavily.');
  if (S.business.fnoTurnover) add('warn','F&O turnover is \u20b9'+fmt(S.business.fnoTurnover)+' on the absolute-profit basis','That is the 2022 ICAI Guidance Note method. Turnover decides whether a tax audit under s.44AB applies, so check it against your broker\u2019s own figure.');
  if (S.filingType==='BELATED' && S.regimeChoice==='old') add('bad','Old regime chosen on a belated return','Section 115BAC(6) does not allow it.');
  if (S.filingType==='BELATED' && !S.taxesPaid.lateFee234F && r.totalIncome>500000) add('warn','No late fee entered on a belated return','\u20b95,000 under s.234F applies above \u20b95 lakh of total income.');
  if (r.amountPayable>0) add('warn','\u20b9'+fmt(r.amountPayable)+' still payable','Pay it as self-assessment tax before filing and enter the challan.');
  if (S.answers.hasForeignAssets) add('warn','Check Schedule FA in the utility','Bank accounts and foreign shares go into the export. Custodial accounts, insurance, property and other assets are added there. Omission carries a \u20b910 lakh penalty.');
  if (r.totalIncome>5000000 && !S.answers.totalIncomeOver50L) add('bad','Schedule AL is required','Total income is above \u20b950 lakh. Answer yes to that disclosure, then enter assets and liabilities.');
  if (S.answers.hasCapitalGains){
    var lots = 0; try { lots = buildInput().cgDisposals.filter(function(d){ return /^ltcg112A/.test(d.bucket); }).length; } catch(e){}
    if (lots) add('ok','Schedule 112A carries '+lots+' lot'+(lots===1?'':'s')+' sold','Check the ISIN on each row in the utility.');
    else if ((+S.capitalGains.ltcg112A_post23Jul2024||0) || (+S.capitalGains.ltcg112A_pre23Jul2024||0))
      add('warn','Long-term equity gains have no share-by-share rows','They come from a broker tradebook import. With a Tax P&L or figures typed in, fill Schedule 112A in the utility.');
  }
  if (S.deductions.s80G>0) add('warn','80G needs donee details','Name, address, PAN and the 80G registration number of each donee.');
  if (S.relief.s89>0) add('warn','Form 10E must be filed first','Relief under s.89 is disallowed outright if Form 10E is not on the portal before the return.');
  return c;
}
function P_review(){
  return { id:'review', title:'Review',
    blockers: function(){
      var cmp=comparison(), r=chosen(cmp);
      var bad = validate(r, formResult(), cmp).filter(function(c){ return c.level==='bad'; });
      return bad.length ? [bad.length+' thing'+(bad.length===1?'':'s')+' to fix before the return is ready'] : [];
    },
    html: function(){
      var cmp=comparison(), r=chosen(cmp), fr=formResult();
      var checks = validate(r, fr, cmp);
      var bad = checks.filter(function(c){return c.level==='bad';}).length;
      var warn = checks.filter(function(c){return c.level==='warn';}).length;
      return '<h1>Review before you file</h1>'+
        '<div class="callout '+(bad?'bad':warn?'warn':'good')+'">'+
        (bad ? '<b>'+bad+' thing'+(bad===1?'':'s')+' to fix</b><div>The return is not ready to upload yet.</div>'
         : warn ? '<b>'+warn+' thing'+(warn===1?'':'s')+' to check</b><div>Nothing blocking, but read these before you upload.</div>'
         : '<b>Everything checks out</b><div>Read the figures once more, then export.</div>')+'</div>'+
        '<div class="card">'+checks.map(function(c){
          return '<div class="chk '+c.level.replace('good','ok')+'"><span class="ic">'+
            (c.level==='bad'?'&times;':c.level==='warn'?'!':'&check;')+'</span><span><b>'+esc(c.title)+'</b>'+
            (c.detail?'<br><span class="mut">'+esc(c.detail)+'</span>':'')+'</span></div>'; }).join('')+'</div>'+
        (S.ais && S.ais.lines.length ? '<details class="acc"><summary>AIS line items ('+S.ais.lines.length+')</summary><div>'+
          '<div class="scroll-x"><table class="t"><thead><tr><th>Item</th><th>Amount</th></tr></thead><tbody>'+
          S.ais.lines.slice().sort(function(a,b){ return b.amount-a.amount; }).slice(0,25).map(function(l){
            return '<tr><td>'+esc(l.description.slice(0,70))+(l.source?'<br><span class="mut" style="font-size:11.5px">'+esc(l.source)+'</span>':'')+
              '</td><td class="num">&#8377;'+fmt(l.amount)+'</td></tr>'; }).join('')+'</tbody></table></div></div></details>' : '')+
        '<div class="card"><h2>The return in summary</h2>'+
        '<div class="kv"><span>Assessment year</span><b style="font-family:inherit">'+esc(T.YEAR_RULES[S.assessmentYear].label)+'</b></div>'+
        '<div class="kv"><span>Form</span><b style="font-family:inherit">'+esc(fr.form)+'</b></div>'+
        '<div class="kv"><span>Regime</span><b style="font-family:inherit">'+esc(r.regimeLabel)+'</b></div>'+
        '<div class="kv"><span>Return type</span><b style="font-family:inherit">'+esc(S.filingType)+'</b></div>'+
        '<div class="kv"><span>Name</span><b style="font-family:inherit">'+esc(S.personal.name||'\u2014')+'</b></div>'+
        '<div class="kv"><span>PAN</span><b>'+esc(S.personal.pan||'\u2014')+'</b></div>'+
        kvRows([['Gross total income',r.grossTotalIncome],['Total deductions',r.deductions.total],['Total income',r.totalIncome],
                ['Net tax liability',r.netTaxLiability],['Tax paid',r.taxesPaid.total]])+
        '<div class="kv"><span>'+(r.refundDue>0?'Refund due':'Amount payable')+'</span><b style="color:'+(r.refundDue>0?'var(--positive)':'var(--caution)')+'">&#8377;'+
          fmt(r.refundDue>0?r.refundDue:r.amountPayable)+'</b></div></div>'+
        '<div class="card"><h3>Which schedules the utility will still want</h3>'+
        (fr.schedules.length ? fr.schedules.map(function(s){
          return '<div style="padding:9px 0;border-bottom:1px solid var(--border-subtle)"><b style="font-size:13.5px">'+esc(s.label)+'</b>'+
            '<div class="mut" style="font-size:12.5px;line-height:18px;margin-top:2px">'+esc(s.note)+'</div></div>'; }).join('')
          : '<p class="mut" style="font-size:13px">None beyond the main form.</p>')+'</div>';
    } };
}
function computationSheet(r, cmp, fr){
  var L1=[], w=46;
  function line(a,b){ L1.push(a.padEnd(w)+String(b==null?'':'Rs. '+fmt(b)).padStart(18)); }
  function rule(){ L1.push('-'.repeat(w+18)); }
  L1.push('STATEMENT OF INCOME');
  L1.push(T.YEAR_RULES[S.assessmentYear].label+'   |   '+fr.form+'   |   '+r.regimeLabel);
  L1.push('Name: '+(S.personal.name||'')+'   PAN: '+(S.personal.pan||''));
  rule();
  if (r.salary.gross){
    line('Gross salary', r.salary.gross);
    if (r.salary.exemptAllowances) line('  Less: exempt allowances u/s 10', -r.salary.exemptAllowances);
    line('  Less: standard deduction u/s 16(ia)', -r.salary.standardDeduction);
    if (r.salary.professionalTax) line('  Less: professional tax', -r.salary.professionalTax);
    line('Income from salaries', r.salary.net);
  }
  if (r.houseProperty.rows.length) line('Income from house property', r.houseProperty.net);
  if (r.businessIncome) line('Profits and gains of business or profession', r.businessIncome);
  if (r.capitalGains.total) line('Capital gains', r.capitalGains.total);
  if (r.vdaIncome) line('Virtual digital assets u/s 115BBH', r.vdaIncome);
  if (r.otherSources.normalTotal) line('Income from other sources', r.otherSources.normalTotal - r.familyPensionDeduction);
  if (r.broughtForward && r.broughtForward.setOff) line('  (after losses of earlier years set off: Rs. '+fmt(r.broughtForward.setOff)+')', null);
  rule(); line('GROSS TOTAL INCOME', r.grossTotalIncome); rule();
  Object.keys(r.deductions.items||{}).forEach(function(k){ if (k.indexOf('__')===0) return;
    line('  '+k.replace(/^s/,'Section '), -r.deductions.items[k]); });
  line('Total Chapter VI-A deductions', -r.deductions.total);
  rule(); line('TOTAL INCOME', r.totalIncome); rule();
  line('Tax at slab rates', r.taxOnNormal);
  r.taxSpecialDetail.forEach(function(b){ line('  '+b.label+' @ '+(b.rate*100)+'%', b.tax); });
  if (r.rebate87A) line('Less: rebate u/s 87A', -r.rebate87A);
  if (r.surcharge) line('Surcharge @ '+(r.surchargeRate*100)+'%', r.surcharge);
  line('Health and education cess @ 4%', r.cess);
  rule(); line('GROSS TAX LIABILITY', r.grossTaxLiability);
  if (r.relief) line('Less: relief u/s 89 / 90 / 91', -r.relief);
  line('NET TAX LIABILITY', r.netTaxLiability);
  line('Less: taxes paid', -r.taxesPaid.total);
  if (r.interest.s234A) line('Interest u/s 234A', r.interest.s234A);
  if (r.interest.s234B) line('Interest u/s 234B', r.interest.s234B);
  if (r.interest.s234C) line('Interest u/s 234C', r.interest.s234C);
  if (r.lateFee234F) line('Late fee u/s 234F', r.lateFee234F);
  if (r.updatedReturn){
    if (r.updatedReturn.refundAddedBack) line('Add: refund already received', r.updatedReturn.refundAddedBack);
    line('Additional tax u/s 140B @ '+Math.round((r.updatedReturn.rate||0)*100)+'%', r.updatedReturn.additionalTax);
  }
  rule(); line(r.refundDue>0?'REFUND DUE':'AMOUNT PAYABLE', r.refundDue>0?r.refundDue:r.amountPayable); rule();
  L1.push(''); L1.push('Regime comparison');
  line('  Old regime net tax', cmp.old.netTaxLiability);
  line('  New regime net tax', cmp.new.netTaxLiability);
  L1.push('  Cheaper: '+(cmp.recommended==='new'?'new':'old')+' regime, by Rs. '+fmt(cmp.saving));
  L1.push('');
  L1.push('Generated '+new Date().toISOString().slice(0,10)+' by ITR Assistant, on the figures entered by the taxpayer.');
  L1.push('Not a certified computation. Verify against the ITD utility before filing.');
  return L1.join('\n');
}
/* A text sheet as a PDF: headings in capitals and rules print bold. */
function sheetPdf(txt, title){
  var lines = txt.split('\n').map(function(l){
    return { text:l, bold: /^[A-Z][A-Z0-9 \/().,-]{3,}(\s{2,}|$)/.test(l) && !/^Rs\./.test(l) };
  });
  return PDF.toBytes(PDF.build(lines, { title:title, footer:(S.personal.name||'')+' '+(S.personal.pan||'')+' - AY '+S.assessmentYear }));
}
function P_export(){
  return { id:'export', title:'Export',
    blockers: function(){ return []; },
    html: function(){
      var cmp=comparison(), r=chosen(cmp), fr=formResult();
      var json = X.clean(X.build(fr.form, buildInput(), r));
      var pretty = JSON.stringify(json, null, 2);
      var partial = fr.form==='ITR-2' || fr.form==='ITR-3';
      return '<h1>Export</h1>'+
        '<div class="callout '+(partial?'warn':'info')+'">'+
        (partial ? '<b>'+esc(fr.form)+' export is partial</b><div>Personal details, salary, house property, other sources, Chapter VI-A and the tax computation are filled, with Schedule 112A row by row from an imported tradebook, and Schedules AL, FA (bank accounts and shares), CFL and VDA where they apply. FSI and TR are not generated, and the names used for AL, FA, CFL and VDA could not be checked against the latest schema. Import this as a head start; the utility will flag anything it does not accept.</div>'
         : '<b>'+esc(fr.form)+' export</b><div>Built to the shape the offline utility expects. Import it, let the utility validate, and fix whatever it flags.</div>')+'</div>'+
        '<div class="callout bad"><b>Check every figure before you upload</b><div>This JSON is generated from what you entered and from best-effort parsing of your documents. The schema also changes between utility releases. You are the one signing the verification.</div></div>'+
        '<div class="row"><button class="btn" id="btnJson" type="button">Save ITR JSON</button>'+
        '<button class="btn ghost" id="btnCopyJson" type="button">Copy JSON</button></div>'+
        '<div class="row" style="margin-top:10px"><button class="btn ghost sm" id="btnSheet" type="button">Save computation sheet (PDF)</button>'+
        '<button class="btn ghost sm" id="btnCopySheet" type="button">Copy sheet</button>'+
        '<button class="btn ghost sm" id="btnDraft" type="button">Save draft</button></div>'+
        '<p class="mut" style="font-size:12.5px;margin-top:10px">If saving is blocked where you are viewing this, use Copy and paste into a file named <b>'+
        esc((S.personal.pan||'ITR')+'_'+fr.form.replace('-','')+'_'+S.assessmentYear+'.json')+'</b>.</p>'+
        '<div class="card"><h3>What happens after this</h3><ol class="sec" style="font-size:13.5px;line-height:23px;padding-left:18px;margin:0">'+
        '<li>Download the <b>ITR offline utility</b> for '+esc(T.YEAR_RULES[S.assessmentYear].label)+' from incometax.gov.in &rarr; Downloads.</li>'+
        '<li>Open it and choose <b>Import draft ITR filled in Online mode or import JSON</b>.</li>'+
        '<li>Fill in whatever the utility still asks for.</li>'+
        '<li>Run its validation, then <b>Proceed to verification</b> and upload.</li>'+
        '<li><b>E-verify within 30 days.</b> Aadhaar OTP is quickest. An unverified return is treated as never filed, which is the most common way people lose a refund.</li></ol></div>'+
        '<div class="card"><h3>The JSON</h3><pre class="json">'+esc(pretty.slice(0,16000))+
        (pretty.length>16000?'\n\u2026 '+(pretty.length-16000)+' more characters':'')+'</pre></div>'+
        '<div class="card"><h3>Erase everything</h3><p class="sec" style="font-size:13px">Once you have filed, clear the draft. It holds your PAN, income and bank details.</p>'+
        '<button class="btn danger" id="btnWipe" type="button">Erase all data from this device</button></div>';
    },
    wire: function(v){
      var cmp=comparison(), r=chosen(cmp), fr=formResult();
      var pretty = JSON.stringify(X.clean(X.build(fr.form, buildInput(), r)), null, 2);
      var nm = (S.personal.pan||'ITR')+'_'+fr.form.replace('-','')+'_'+S.assessmentYear+'.json';
      $('#btnJson',v).onclick=function(){ saveFile(nm, pretty, 'application/json'); };
      $('#btnCopyJson',v).onclick=function(){ copyText(this, pretty); };
      $('#btnSheet',v).onclick=function(){ saveFile('computation_'+S.assessmentYear+'.pdf', sheetPdf(computationSheet(r,cmp,fr), 'Statement of income'), 'application/pdf'); };
      $('#btnCopySheet',v).onclick=function(){ copyText(this, computationSheet(r,cmp,fr)); };
      $('#btnDraft',v).onclick=function(){ saveFile('itr-draft-'+S.assessmentYear+'.json', JSON.stringify(S,null,2), 'application/json'); };
      $('#btnWipe',v).onclick=async function(){
        var yes = await dialog({ title:'Erase everything?',
          body:'Your PAN, income figures, deductions and bank details are removed from this device. This cannot be undone.',
          okLabel:'Erase everything', cancelLabel:'Keep it', danger:true });
        if (yes){ localStorage.removeItem(storeKey()); location.reload(); } };
    } };
}

/* ============================================================
   Tools beside the return
   ============================================================ */
var TOOLS = [
  ['itru',    'Updated return (ITR-U)', 'Left out income in an earlier year? The extra 25% to 70% tax, and the last date.'],
  ['plan',    'Plan next year',         'Next year\u2019s tax under both regimes, advance-tax dates, and room left to save.'],
  ['notices', 'Notice helper',          'Read a notice or intimation: what it means, the deadline and how to reply.'],
  ['pack',    'CA review pack',         'One PDF of the whole return to send to a chartered accountant or keep.'],
  ['backup',  'Backup and family',      'A password-protected backup, and a separate return for each person.']
];
function openTool(id){ S.view='tool'; S.tool=id; save(); render(); window.scrollTo(0,0); }

function renderTool(){
  var v = h('<div class="narrow"></div>'), id = S.tool;
  var fn = { itru:T_itru, plan:T_plan, notices:T_notices, pack:T_pack, backup:T_backup }[id];
  if (!fn){ S.view='board'; return renderBoard(); }
  var t = fn();
  if (t.wide) v.className = '';
  v.innerHTML = t.html;
  if (t.wire) t.wire(v);
  return v;
}

/* ---- updated return for an earlier year ---- */
function itruYears(){
  var y = new Date().getFullYear(), out = [];
  for (var a = y - 5; a <= y; a++){
    var ay = a+'-'+String(a+1).slice(2), r = T.itruRate(ay);
    if (r) out.push({ ay:ay, rate:r.rate, lastDate:r.lastDate });
  }
  return out;
}
function T_itru(){
  var years = itruYears(), u = S.itru;
  if (!u.ay || !years.some(function(y){ return y.ay===u.ay; })) u.ay = years.length ? years[0].ay : '';
  var res = u.ay ? T.itruCompute({ ay:u.ay, taxAndInterest:u.taxAndInterest, paid:u.paid, refund:u.refund }) : null;
  var html = '<h1>Fix an earlier year with an updated return</h1>'+
    '<p class="sec" style="font-size:15px">If an earlier return left out income, or you never filed, an updated return under s.139(8A) lets you add it within 48 months of the end of that assessment year. You pay extra tax under s.140B for the delay.</p>'+
    selectF('itru.ay','Assessment year to update', years.map(function(y){ return [y.ay, 'AY '+y.ay+' \u00b7 '+Math.round(y.rate*100)+'% extra today']; }))+
    money('itru.taxAndInterest','Tax and interest on the updated income','Work out the tax for that year on the corrected income, with interest under s.234A, 234B and 234C. Leave out the late fee.')+
    money('itru.paid','Tax already credited for that year','TDS, TCS, advance tax and self-assessment tax already paid.')+
    money('itru.refund','Refund already received for that year','Added back, since an updated return cannot keep a refund.');
  if (res) html += '<div class="card"><h3>What you would pay</h3>'+
    kvRows([['Tax and interest still due', res.aggregate], ['Additional tax at '+Math.round(res.rate*100)+'%', res.additional], ['Pay before filing', res.payable]])+
    '<p class="mut" style="font-size:12.5px;margin-top:8px">This rate holds until '+fmtDate(res.bandEnds)+'. The last date to file for AY '+esc(u.ay)+' is '+fmtDate(res.lastDate)+'.</p></div>';
  html += '<div class="card"><h3>The rates</h3><div class="kv"><span>Within 12 months of the end of the assessment year</span><b>25%</b></div>'+
    '<div class="kv"><span>Within 24 months</span><b>50%</b></div><div class="kv"><span>Within 36 months</span><b>60%</b></div><div class="kv"><span>Within 48 months</span><b>70%</b></div></div>'+
    '<div class="card"><h3>When you cannot file one</h3><ul class="sec" style="font-size:13px;line-height:21px;padding-left:18px;margin:0">'+
    '<li>It would lower your tax or raise a refund.</li><li>It is a loss return, or it reduces a loss already claimed.</li>'+
    '<li>A search, survey or requisition has begun for that year.</li><li>An assessment or reassessment is pending or done for that year.</li>'+
    '<li>An updated return has already been filed for that year.</li></ul></div>'+
    '<div class="card"><h3>Steps</h3><ol class="sec" style="font-size:13px;line-height:21px;padding-left:18px;margin:0">'+
    '<li>Pay the amount above as self-assessment tax (minor head 300) for that assessment year.</li>'+
    '<li>File the return for that year under section 139(8A) and fill Schedule ITR-U with the reason and the challan.</li>'+
    '<li>E-verify within 30 days.</li></ol></div>';
  return { html: html, wire: bindInputs };
}

/* ---- next year ---- */
function T_plan(){
  var pr = TL.projectNextYear(buildInput(), S.plan, T), cmp = pr.comparison;
  var ay = pr.input.assessmentYear, fy0 = parseInt(ay.slice(0,4),10) - 1;
  var html = '<h1>Plan next year</h1>'+
    '<p class="sec" style="font-size:15px">Tax year '+fy0+'-'+String(fy0+1).slice(2)+' (AY '+esc(ay)+'), projected from this return: salary grows, this year\u2019s capital gains are left out, and the savings you plan are added. Budget 2026 kept the slabs unchanged.</p>'+
    '<div class="grid2">'+money('plan.growth','Expected salary increase, in %')+money('plan.extra80C','Extra 80C you could invest')+'</div>'+
    '<div class="grid2">'+money('plan.extraNps','Your extra NPS under 80CCD(1B)')+money('plan.extra80D','Extra health insurance under 80D')+'</div>'+
    money('plan.employerNps','Employer NPS under 80CCD(2)','Up to 14% of basic plus DA. It counts under both regimes.')+
    comparePanel(cmp)+
    '<p class="sec" style="font-size:13px">Tell your employer which regime you choose in April, so salary TDS is right from the start.'+(pr.recommended==='old'?' The old regime needs your investment proofs with your employer by January.':'')+'</p>';
  var at = pr.advanceTax;
  html += '<div class="card"><h3>Advance tax</h3>';
  if (at.needed){
    html += '<p class="sec" style="font-size:13px">About &#8377;'+fmt(pr.taxBeyondSalary)+' of tax is not covered by salary TDS: tax on interest, rent, business or gains. Pay it in instalments to avoid interest under s.234B and 234C.</p>'+
      '<div class="scroll-x"><table class="t"><thead><tr><th>By</th><th>Share</th><th>Cumulative</th><th>Pay</th></tr></thead><tbody>'+
      at.rows.map(function(r){ return '<tr><td>'+fmtDate(r.date)+'</td><td class="num">'+Math.round(r.percent*100)+'%</td><td class="num">&#8377;'+fmt(r.cumulative)+'</td><td class="num">&#8377;'+fmt(r.instalment)+'</td></tr>'; }).join('')+
      '</tbody></table></div>';
  } else if (at.reason === 'senior'){
    html += '<p class="sec" style="font-size:13px">None needed. A resident aged 60 or more with no business income does not pay advance tax; pay any balance as self-assessment tax before filing.</p>';
  } else {
    html += '<p class="sec" style="font-size:13px">None expected. Advance tax is due only when the tax left after TDS is &#8377;10,000 or more; here it is about &#8377;'+fmt(at.tax)+'.</p>';
  }
  html += '</div><div class="card"><h3>Room left to save</h3>'+pr.gaps.map(function(g){
    return '<div style="padding:9px 0;border-bottom:1px solid var(--border-subtle)"><div style="display:flex;justify-content:space-between;gap:10px"><b style="font-size:13.5px">'+esc(g.key)+'</b>'+
      (g.room!=null?'<span class="num" style="font-weight:700">&#8377;'+fmt(g.room)+' left</span>':'')+'</div><div class="mut" style="font-size:12.5px">'+esc(g.how)+'</div></div>'; }).join('')+'</div>';
  return { html: html, wire: bindInputs };
}

/* ---- notice helper ---- */
function T_notices(){
  var nt = S.notice, cur = TL.NOTICES.filter(function(x){ return x.id===nt.pick; })[0], rd = nt.read;
  var html = '<h1>Understand a notice and reply on time</h1>'+
    '<p class="sec" style="font-size:15px">Add the notice or intimation PDF to read its section, amounts and DIN, or pick the kind of notice yourself. The PDF is read on this device only.</p>'+
    '<div class="drop" id="noticeDrop"><b>Tap to choose the notice PDF</b><span class="mut" style="font-size:12.5px">An intimation is usually protected with your PAN in lower case followed by your date of birth as DDMMYYYY.</span>'+
    '<input type="file" id="noticeFile" accept=".pdf" class="hide"></div>';
  if (rd) html += '<div class="card" style="margin-top:var(--space-4)"><h3>Read from the PDF</h3>'+
    [['Section',rd.section],['Assessment year',rd.ay],['DIN',rd.din],['PAN',rd.pan],['Respond by',rd.respondBy]].filter(function(x){ return x[1]; })
      .map(function(x){ return '<div class="kv"><span>'+x[0]+'</span><b style="font-family:inherit">'+esc(x[1])+'</b></div>'; }).join('')+
    kvRows([['Demand',rd.demand],['Refund',rd.refund]].filter(function(x){ return x[1]!=null; }))+
    (!rd.section ? '<p class="mut" style="font-size:12.5px">The section could not be found. Pick the kind of notice below.</p>' : '')+'</div>';
  html += '<div style="margin-top:var(--space-4)">'+selectF('notice.pick','Kind of notice',[['','Choose']].concat(TL.NOTICES.map(function(x){ return [x.id, x.title]; })))+'</div>';
  if (cur) html += '<div class="card"><h2>'+esc(cur.title)+'</h2><p class="sec" style="font-size:13.5px">'+esc(cur.what)+'</p>'+
    '<div class="callout warn"><b>Deadline</b><div>'+esc(cur.days)+'</div></div>'+
    '<ol class="sec" style="font-size:13px;line-height:21px;padding-left:18px;margin:0">'+cur.steps.map(function(x){ return '<li>'+esc(x)+'</li>'; }).join('')+'</ol></div>';
  html += '<div class="callout info"><b>Check that the notice is genuine</b><div>Every real notice carries a DIN. Verify it on the portal under Authenticate notice or order issued by ITD before you act on it, and never pay through a link in an email or text.</div></div>';
  return { html: html, wire: function(v){
    bindInputs(v);
    var d = $('#noticeDrop',v), f = $('#noticeFile',v);
    d.onclick = function(){ f.click(); };
    f.onchange = async function(){
      var file = f.files[0]; if (!file) return;
      var txt;
      try { txt = await P.pdfToText(file); }
      catch(e){
        if (e.code !== 'PASSWORD_REQUIRED'){ say('Could not read that PDF', (e&&e.message)||''); return; }
        var pw = await dialog({ title:'Password needed', body:file.name+' is protected. The password is used here in the browser and is not stored.', input:true, password:true, okLabel:'Open' });
        if (!pw) return;
        try { txt = await P.pdfToText(file, pw); } catch(e2){ say('Could not open it','Check the password and try again.'); return; }
      }
      var r = TL.readNoticeText(txt); S.notice.read = r; if (r.match) S.notice.pick = r.match; save(); render();
    };
  } };
}

/* ---- CA review pack ---- */
function caPackLines(){
  var cmp = comparison(), r = chosen(cmp), fr = formResult(), L2 = [];
  function B(t){ L2.push({ text:t, bold:true }); }
  function line(a,b){ L2.push(String(a).padEnd(52)+(b==null?'':('Rs. '+fmt(b))).padStart(18)); }
  B('RETURN SUMMARY FOR REVIEW');
  L2.push(T.YEAR_RULES[S.assessmentYear].label+'  |  '+fr.form+'  |  '+r.regimeLabel+'  |  '+S.filingType);
  L2.push('Name: '+(S.personal.name||'-')+'   PAN: '+(S.personal.pan||'-')+'   DOB: '+(S.personal.dob||'-'));
  L2.push('Prepared '+new Date().toISOString().slice(0,10)+' from the taxpayer\u2019s own documents and entries.');
  L2.push('');
  B('WHY THIS FORM'); (fr.reasons||[]).forEach(function(x){ L2.push('  - '+x); });
  L2.push(''); B('REGIME COMPARISON');
  line('  Old regime net tax', cmp.old.netTaxLiability); line('  New regime net tax', cmp.new.netTaxLiability);
  L2.push('  Chosen: '+r.regimeLabel+'; the '+(cmp.recommended==='new'?'new':'old')+' regime is cheaper by Rs. '+fmt(cmp.saving));
  L2.push('');
  computationSheet(r, cmp, fr).split('\n').slice(4).forEach(function(l){ L2.push(l); });
  L2.push(''); B('TAXES PAID');
  line('  TDS on salary', S.taxesPaid.tdsSalary); line('  TDS other', S.taxesPaid.tdsOther); line('  TCS', S.taxesPaid.tcs);
  line('  Advance tax', S.taxesPaid.advanceTax); line('  Self-assessment tax', S.taxesPaid.selfAssessmentTax);
  if (S.form16s.length){ L2.push(''); B('EMPLOYERS (FORM 16)');
    S.form16s.forEach(function(f){ line('  '+(f.employerName||'Employer')+(f.deductorTAN?' ('+f.deductorTAN+')':''), f.grossSalary||0); }); }
  var sm = null; try { sm = pnlSummary(); } catch(e){}
  if (sm && sm.fifo && sm.fifo.disposals.length){
    L2.push(''); B('CAPITAL GAINS, SALE BY SALE ('+sm.fifo.disposals.length+')');
    L2.push('  '+'Security'.padEnd(22)+'Bought'.padEnd(12)+'Sold'.padEnd(12)+'Cost'.padStart(14)+'Sale'.padStart(14)+'Gain'.padStart(14));
    sm.fifo.disposals.forEach(function(d){
      var dt = function(x){ return x!=null ? new Date(x).toISOString().slice(0,10) : '?'; };
      L2.push('  '+String(d.symbol||d.isin||'').slice(0,21).padEnd(22)+dt(d.buyDate).padEnd(12)+dt(d.sellDate).padEnd(12)+
        fmt(d.cost).padStart(14)+fmt(d.proceeds).padStart(14)+fmt(d.gain).padStart(14));
    });
  }
  var bf = (r.broughtForward||{}).rows||[];
  if (bf.length){ L2.push(''); B('LOSSES OF EARLIER YEARS');
    bf.forEach(function(x){ line('  AY '+x.ay+' '+x.label+' (set off '+fmt(x.setOff)+')', x.left); }); }
  var checks = validate(r, fr, cmp).filter(function(c){ return c.level!=='ok'; });
  if (checks.length){ L2.push(''); B('POINTS TO CHECK');
    checks.forEach(function(c){ L2.push('  ['+(c.level==='bad'?'fix':'check')+'] '+c.title+(c.detail?': '+c.detail:'')); }); }
  var adv = []; try { adv = L.advise(buildInput(), cmp, T).tips; } catch(e){}
  if (adv.length){ L2.push(''); B('WHERE TAX COULD STILL BE SAVED');
    adv.forEach(function(t){ L2.push('  - '+t.title+(t.saving>0?' (about Rs. '+fmt(t.saving)+')':'')); }); }
  L2.push(''); L2.push('Not a certified computation. Figures must be checked against the ITD utility before filing.');
  return L2;
}
function T_pack(){
  var lines = caPackLines();
  return { wide:true, html: '<h1>CA review pack</h1>'+
    '<p class="sec" style="font-size:15px;max-width:700px">The whole return on a few pages: the form and why, both regimes, the computation, taxes paid, each employer, each sale, losses, and the points still to check. Made on this device as a PDF.</p>'+
    '<div class="row"><button class="btn" id="btnPack" type="button">Save review pack (PDF)</button></div>'+
    '<div class="card" style="margin-top:var(--space-4)"><pre class="json" style="max-height:520px">'+esc(lines.map(function(l){ return typeof l==='string'?l:l.text; }).join('\n'))+'</pre></div>',
    wire: function(v){ $('#btnPack',v).onclick = function(){
      saveFile('review-pack_'+(S.personal.pan||'ITR')+'_'+S.assessmentYear+'.pdf',
        PDF.toBytes(PDF.build(caPackLines(), { title:'Return summary for review', footer:(S.personal.name||'')+' - AY '+S.assessmentYear })), 'application/pdf'); }; } };
}

/* ---- backup and family profiles ---- */
function T_backup(){
  var r = profiles();
  var html = '<h1>Backup and family</h1>'+
    '<h3>Whose return</h3><p class="sec" style="font-size:13px">Each person has a separate draft in this browser. Switching saves the one you are on.</p>'+
    '<div class="stack" style="margin-bottom:var(--space-4)">'+r.list.map(function(p){
      var on = p.id===r.current;
      return '<div class="opt'+(on?' on':'')+'" style="cursor:default"><span class="ring"><i></i></span><span class="t" style="flex-grow:1"><b>'+esc(p.label)+'</b>'+
        '<span>'+(on?'Open now':'Saved in this browser')+'</span></span>'+
        (on?'':'<button class="btn ghost sm" type="button" data-prof="'+esc(p.id)+'">Open</button>')+
        (p.id!=='self'?'<button class="btn quiet sm" type="button" data-rmprof="'+esc(p.id)+'">Remove</button>':'')+'</div>';
    }).join('')+'</div>'+
    '<button class="btn ghost sm" id="btnAddProf" type="button">Add a family member</button>'+
    '<div class="card" style="margin-top:var(--space-5)"><h3>Password-protected backup</h3>'+
    '<p class="sec" style="font-size:13px">Saves every profile in one file, encrypted on this device with AES-256 and a key made from your password. Without the password the file cannot be opened, by anyone, including us, so keep the password somewhere safe.</p>'+
    '<div class="row"><button class="btn" id="btnBackup" type="button">Save encrypted backup</button>'+
    '<button class="btn ghost" id="btnRestore" type="button">Restore a backup</button></div></div>'+
    '<div class="callout warn"><b>The plain draft file is not encrypted</b><div>Download draft on the board saves an unprotected copy, with your PAN, income and bank details. Prefer the encrypted backup if the file will leave this device.</div></div>';
  return { html: html, wire: function(v){
    $$('[data-prof]',v).forEach(function(b){ b.onclick=function(){ switchProfile(b.getAttribute('data-prof')); S.view='tool'; S.tool='backup'; save(); render(); }; });
    $$('[data-rmprof]',v).forEach(function(b){ b.onclick=async function(){
      var id=b.getAttribute('data-rmprof'), p=profiles().list.filter(function(x){ return x.id===id; })[0];
      var yes = await dialog({ title:'Remove '+(p?p.label:'this profile')+'?', body:'Their draft is erased from this browser. This cannot be undone unless you have a backup.', okLabel:'Remove', danger:true });
      if (yes){ removeProfile(id); S.view='tool'; S.tool='backup'; save(); render(); } }; });
    $('#btnAddProf',v).onclick = async function(){
      var label = await dialog({ title:'Add a family member', body:'A name to tell their return apart, such as "Amma" or "Priya".', input:true, okLabel:'Add' });
      if (label && label.trim()){ addProfile(label.trim()); S.view='stage'; S.stage='you'; S.step=0; save(); render(); } };
    $('#btnBackup',v).onclick = async function(){
      var pw = await dialog({ title:'Choose a backup password', body:'At least 8 characters. It is not stored anywhere, and a forgotten password cannot be recovered.', input:true, password:true, okLabel:'Next' });
      if (!pw) return;
      var pw2 = await dialog({ title:'Type it again', body:'To make sure there is no typing mistake.', input:true, password:true, okLabel:'Save backup' });
      if (pw2 !== pw){ say('The passwords did not match','Nothing was saved. Try again.'); return; }
      try { save(); var file = await V.seal(backupPayload(), pw); saveFile('simplyitr-backup-'+new Date().toISOString().slice(0,10)+'.json', file, 'application/json'); }
      catch(e){ say('Backup not made', (e&&e.message)||''); } };
    $('#btnRestore',v).onclick = function(){ pickFile('.json', function(txt){ restoreBackup(txt); }); };
  } };
}
function backupPayload(){
  var r = profiles();
  return { kind:'simplyitr-profiles', current:r.current, profiles: r.list.map(function(p){
    var raw = null; try { raw = JSON.parse(localStorage.getItem(storeKey(p.id)) || 'null'); } catch(e){}
    return { id:p.id, label:p.label, state:raw }; }) };
}
function pickFile(accept, cb){
  var i=document.createElement('input'); i.type='file'; i.accept=accept;
  i.onchange=function(){ var f=i.files[0]; if (!f) return; var fr2=new FileReader(); fr2.onload=function(){ cb(fr2.result, f); }; fr2.readAsText(f); };
  i.click();
}
async function restoreBackup(txt){
  var obj; try { obj = JSON.parse(txt); } catch(e){ say('Not a backup file','That file could not be read.'); return; }
  if (!V.isBackup(obj)){ say('Not a backup file','That is not a SimplyITR backup.'); return; }
  var pw = await dialog({ title:'Backup password', body:'The password chosen when this backup was saved.', input:true, password:true, okLabel:'Open' });
  if (!pw) return;
  var data;
  try { data = await V.open(obj, pw); } catch(e){ say('Could not open the backup', (e&&e.message)||''); return; }
  var r = profiles(), names = data.profiles.map(function(p){ return p.label; }).join(', ');
  var yes = await dialog({ title:'Restore '+data.profiles.length+' profile'+(data.profiles.length===1?'':'s')+'?',
    body:names+'. A profile that already exists here is replaced by the copy in the backup.', okLabel:'Restore' });
  if (!yes) return;
  data.profiles.forEach(function(p){
    if (!r.list.some(function(x){ return x.id===p.id; })) r.list.push({ id:p.id, label:p.label });
    else r.list.forEach(function(x){ if (x.id===p.id) x.label = p.label; });
    if (p.state) try { localStorage.setItem(storeKey(p.id), JSON.stringify(p.state)); } catch(e){}
  });
  saveProfiles(r);
  S = freshState(); load(); S.view='board'; render();
  say('Restored', names+' restored to this browser.');
}

/* ============================================================
   The readiness board — home, and where every stage returns to
   ============================================================ */
function boardCardInfo(st){
  var a = S.answers, cmp, r;
  try { cmp = comparison(); r = chosen(cmp); } catch(e){ cmp = null; r = null; }
  var chips = [], body = '';
  switch (st.id){
    case 'you':
      body = S.personal.name ? esc(S.personal.name)+' \u00b7 '+esc(S.personal.pan||'PAN missing')+
             (S.personal.city?' \u00b7 '+esc(S.personal.city):'') : 'Name, PAN, date of birth, address and the refund account.';
      if (S.bank.accountNo) chips.push(['done','bank entered']);
      if (S.residentialStatus!=='RES') chips.push(['warn', S.residentialStatus==='NR'?'non-resident':'RNOR']);
      break;
    case 'docs':
      var ok = S.docs.filter(function(d){return d.status==='ok';}).length;
      body = ok ? ok+' file'+(ok===1?'':'s')+' read on this device.' : 'Form 16, AIS, TIS and 26AS, parsed in the browser.';
      if (S.ais) chips.push(['done','AIS loaded']); else chips.push(['warn','no AIS']);
      if (S.as26) chips.push(['done','26AS loaded']);
      break;
    case 'income':
      var parts = [];
      if (S.salary.gross) parts.push('salary \u20b9'+fmt(S.salary.gross));
      if (S.houseProperties.length) parts.push(S.houseProperties.length+' propert'+(S.houseProperties.length===1?'y':'ies'));
      if (S.otherSources.depositInterest||S.otherSources.savingsInterest) parts.push('interest \u20b9'+fmt((S.otherSources.depositInterest||0)+(S.otherSources.savingsInterest||0)));
      body = parts.length ? parts.join(' \u00b7 ') : 'Salary, house property, other sources, and the questions that settle your form.';
      if (a.hasForeignAssets) chips.push(['warn','Schedule FA']);
      if (a.hasCapitalGains) chips.push(['info','capital gains']);
      break;
    case 'pnl':
      var n = S.pnl.sources.filter(function(s){return s.status==='ok';}).length;
      body = n ? n+' statement'+(n===1?'':'s')+' imported'+(S.pnl.applied?' and applied.':', not yet applied.')
               : 'Broker and mutual fund capital gains statements, matched lot by lot.';
      var wy = wrongYearFiles().length; if (wy) chips.push(['bad', wy+' wrong year']);
      var sm = pnlSummary();
      if (sm && sm.needsFMV.length) chips.push(['bad', sm.needsFMV.length+' FMV missing']);
      if (S.pnl.applied) chips.push(['done','applied']);
      break;
    case 'ded':
      var tot = r ? r.deductions.total : 0;
      body = tot ? '\u20b9'+fmt(tot)+' claimed under the '+(r.regime==='new'?'new':'old')+' regime.'
                 : 'Chapter VI-A, and the choice between the two regimes.';
      if (cmp) chips.push([cmp.recommended==='new'?'info':'done', (cmp.recommended==='new'?'new':'old')+' regime ahead by \u20b9'+fmt(cmp.saving)]);
      break;
    case 'paid':
      var tp = r ? r.taxesPaid.total : 0;
      body = tp ? '\u20b9'+fmt(tp)+' of TDS, TCS and advance tax claimed.' : 'TDS, TCS, advance tax and self-assessment tax from Form 26AS.';
      if (!tp && S.as26){
        var av = (S.as26.tdsSalary||0)+(S.as26.tdsOther||0)+(S.as26.advanceTax||0);
        if (av) chips.push(['bad','\u20b9'+fmt(av)+' unclaimed']);
      }
      if (!tp && !S.as26) chips.push(['bad','nothing entered']);
      break;
    case 'review':
      if (r){
        var ck = validate(r, formResult(), cmp);
        var bad = ck.filter(function(c){return c.level==='bad';}).length;
        body = bad ? bad+' thing'+(bad===1?'':'s')+' to fix before this opens.' : 'Computation, savings, checks and the portal-ready JSON.';
        if (bad) chips.push(['wait','needs: '+bad+' fix'+(bad===1?'':'es')]);
        else chips.push(['done','ready to export']);
      } else body = 'Computation, savings, checks and the portal-ready JSON.';
      break;
  }
  return { body: body, chips: chips };
}

function themePicker(){
  if (typeof Themes === 'undefined') return;
  var cur = Themes.current || { id:'porcelain', mode:'system' };
  var modes = [['system','Match my device'],['light','Light'],['dark','Dark']];
  var mode = Themes.resolveMode(cur.mode);
  var html = '<h3 id="sheetTitle" style="margin:0 0 4px;font-size:19px">Appearance</h3>'+
    '<p class="sec" style="font-size:13.5px;margin:0 0 18px">Seven palettes. Every one is checked for contrast in both light and dark.</p>'+
    '<div class="ov" style="margin-bottom:9px">Palette</div><div class="thgrid">'+
    Themes.ORDER.map(function(id){
      var th = Themes.THEMES[id], t = Themes.expand(th, mode);
      return '<button class="thopt'+(id===cur.id?' on':'')+'" type="button" data-theme="'+id+'">'+
        '<span class="sw" style="background:'+t['surface-sunken']+'">'+
          '<i style="background:'+t['surface-base']+'"></i>'+
          '<i style="background:'+t['accent']+'"></i>'+
          '<i style="background:'+t['ink-primary']+'"></i></span>'+
        '<span class="tn"><b>'+esc(th.name)+'</b><span>'+esc(th.blurb)+'</span></span>'+
        (id===cur.id ? '<span class="tick">\u2713</span>' : '')+'</button>';
    }).join('')+'</div>'+
    '<div class="ov" style="margin:18px 0 9px">Light or dark</div>'+
    '<div class="seg">'+modes.map(function(m){
      return '<button type="button" class="'+(m[0]===cur.mode?'on':'')+'" data-mode="'+m[0]+'">'+esc(m[1])+'</button>';
    }).join('')+'</div>';

  sheet(html, function(body, close){
    body.querySelectorAll('[data-theme]').forEach(function(b){
      b.onclick = function(){
        Themes.apply(b.getAttribute('data-theme'), (Themes.current||{}).mode || 'system');
        close(); render(); themePicker();
      };
    });
    body.querySelectorAll('[data-mode]').forEach(function(b){
      b.onclick = function(){
        Themes.apply((Themes.current||{}).id || 'porcelain', b.getAttribute('data-mode'));
        close(); render(); themePicker();
      };
    });
  });
}

function renderBoard(){
  var states = allStageStates();
  var cmp, r;
  try { cmp = comparison(); r = chosen(cmp); } catch(e){}
  var doneCount = states.filter(function(s){ return s.status==='done'; }).length;
  var fr = formResult();
  var blockers = [];
  states.forEach(function(s){ s.blockers.forEach(function(b){ blockers.push({stage:s, text:b}); }); });

  var v = h('<div></div>');
  var out = '<div class="layout"><div>';

  if (S.justFinished){
    var fi = stageIndex(S.justFinished), nxt = STAGES[fi+1];
    out += '<div class="callout good"><b>'+esc(STAGES[fi].label)+' done</b><div>'+
      (nxt ? 'Next up is '+esc(nxt.label)+'.' : 'That was the last area.')+'</div></div>';
  }

  out += '<div style="display:flex;align-items:baseline;gap:12px;flex-wrap:wrap;margin-bottom:3px">'+
    '<h1 style="margin:0">Where the return stands</h1>'+
    '<span class="mut" style="font-size:13px">'+doneCount+' of '+states.length+' areas done \u00b7 work on them in any order</span></div>'+
    '<p class="mut" style="font-size:13px;margin-bottom:var(--space-5)">Each area opens where you left it. Anything greyed out is waiting on something else, and says what.</p>'+
    '<div class="board">';

  states.forEach(function(st, i){
    var info = boardCardInfo(st);
    var cls = st.status==='blocked' ? 'bad' : st.status==='done' ? 'ok' : st.status==='todo' && i>0 && states[i-1].status!=='done' ? '' : '';
    var pct = st.status==='done' ? 1 : st.pct;
    var ringCol = st.status==='blocked' ? 'var(--critical)' : st.status==='done' ? 'var(--positive)' : st.pct ? 'var(--accent)' : 'var(--border-strong)';
    var C = 2*Math.PI*15, dash = (C*pct).toFixed(1)+' '+C.toFixed(1);
    out += '<button class="bcard '+cls+'" data-stage="'+st.id+'" type="button">'+
      '<div style="display:flex;gap:10px;align-items:flex-start">'+
      '<svg width="30" height="30" viewBox="0 0 36 36" role="img" aria-label="'+st.status+'" style="flex:0 0 30px">'+
        '<circle cx="18" cy="18" r="15" fill="none" stroke="var(--surface-inset)" stroke-width="4"></circle>'+
        '<circle cx="18" cy="18" r="15" fill="none" stroke="'+ringCol+'" stroke-width="4" stroke-dasharray="'+dash+'" stroke-linecap="round" transform="rotate(-90 18 18)"></circle>'+
        (st.status==='done' ? '<text x="18" y="22" text-anchor="middle" font-size="11" font-weight="700" fill="var(--positive)">\u2713</text>' : '')+
      '</svg>'+
      '<div style="flex-grow:1;min-width:0"><h3>'+esc(st.label)+'</h3>'+
      '<div class="cnt">'+(st.status==='done'?'done':st.done+' of '+st.total)+'</div></div></div>'+
      '<div class="bod">'+info.body+'</div>'+
      (info.chips.length ? '<div class="bchips">'+info.chips.map(function(c){ return '<span class="chip '+c[0]+'">'+esc(c[1])+'</span>'; }).join('')+'</div>' : '')+
      '</button>';
  });
  out += '</div>';

  out += '<div class="card" style="margin-top:var(--space-4)"><div class="ov" style="margin-bottom:12px">What depends on what</div>'+
    '<div style="display:flex;align-items:center;flex-wrap:wrap;gap:0">'+
    [['Residential status', !!S.personal.dob],['Income sources', !!S.answers.hasSalary||!!S.answers.hasCapitalGains],
     ['ITR form', doneCount>=3],['Schedules opened', doneCount>=3],['Regime choice', doneCount>=5],
     ['Tax computed', doneCount>=6],['Export JSON', doneCount>=7]].map(function(k,i,arr){
      var on = k[1];
      return '<div style="display:flex;align-items:center"><span style="padding:7px 10px;border-radius:var(--radius-sm);'+
        'background:'+(on?'var(--positive-wash)':'var(--surface-inset)')+';border:1.5px solid '+(on?'var(--positive)':'var(--border-default)')+';'+
        'font-size:12px;font-weight:600;color:'+(on?'var(--positive-ink)':'var(--ink-muted)')+';white-space:nowrap">'+esc(k[0])+'</span>'+
        (i<arr.length-1?'<span class="mut" style="padding:0 6px">\u2192</span>':'')+'</div>'; }).join('')+
    '</div></div>';

  out += '</div><div>';
  out += '<div class="card"><div class="ov" style="margin-bottom:5px">'+(blockers.length?'Blocking the filing':'Nothing is blocking')+'</div>'+
    '<p class="mut" style="font-size:12.5px;margin-bottom:14px">'+
    (blockers.length ? 'Clear these and the return can go. The rest can wait.' : 'Every area is either done or has nothing outstanding.')+'</p>'+
    (blockers.length ? blockers.slice(0,5).map(function(b){
      return '<button class="bcard bad" data-stage="'+b.stage.id+'" type="button" style="min-height:0;padding:12px;margin-bottom:9px;width:100%">'+
        '<div style="display:flex;gap:8px;align-items:flex-start"><span style="font-weight:800;color:var(--critical)">&times;</span>'+
        '<span style="flex-grow:1"><b style="font-size:13.5px;display:block">'+esc(b.text)+'</b>'+
        '<span class="mut" style="font-size:12px">in '+esc(b.stage.label)+'</span></span></div></button>'; }).join('') : '')+
    (r ? '<div style="margin-top:14px;padding:13px;border-radius:var(--radius-md);background:'+(r.refundDue>0?'var(--positive-wash)':'var(--surface-inset)')+'">'+
      '<div class="ov" style="color:'+(r.refundDue>0?'var(--positive-ink)':'var(--ink-muted)')+'">On current figures</div>'+
      '<div class="num" style="font-size:24px;line-height:30px;font-weight:700;margin-top:3px">&#8377;'+fmt(r.refundDue>0?r.refundDue:r.amountPayable)+'</div>'+
      '<div class="mut" style="font-size:12px;margin-top:2px">'+(r.refundDue>0?'refund':'payable')+', under the '+(r.regime==='new'?'new':'old')+' regime</div></div>' : '')+
    '<div class="kv" style="margin-top:14px"><span>Form</span><b style="font-family:inherit">'+esc(fr.form)+'</b></div>'+
    '<div class="kv"><span>Year</span><b style="font-family:inherit">AY '+esc(S.assessmentYear)+'</b></div>'+
    '</div>';
  out += '<div class="card"><div class="ov" style="margin-bottom:10px">Tools</div>'+
    TOOLS.map(function(t){ return '<button class="bcard" data-tool="'+t[0]+'" type="button" style="min-height:0;padding:12px;margin-bottom:9px;width:100%">'+
      '<b style="font-size:13.5px;display:block">'+esc(t[1])+'</b><span class="mut" style="font-size:12px">'+esc(t[2])+'</span></button>'; }).join('')+'</div>';
  out += '<div class="card"><div class="ov" style="margin-bottom:10px">Your draft'+(profiles().list.length>1?' \u00b7 '+esc(currentProfile().label):'')+'</div>'+
    '<p class="mut" style="font-size:12.5px">Kept in this browser only. Download it to move to another device.</p>'+
    '<div class="row"><button class="btn ghost sm" id="bDraft" type="button">Download draft</button>'+
    '<button class="btn ghost sm" id="bLoad" type="button">Load a draft</button>'+
    '<button class="btn ghost sm" id="bWipe" type="button">Erase</button></div></div>';
  out += '</div></div>';

  v.innerHTML = out;
  $$('[data-stage]', v).forEach(function(b){ b.onclick=function(){ goStage(b.getAttribute('data-stage')); }; });
  $$('[data-tool]', v).forEach(function(b){ b.onclick=function(){ openTool(b.getAttribute('data-tool')); }; });
  $('#bDraft',v).onclick=function(){ saveFile('itr-draft-'+S.assessmentYear+'.json', JSON.stringify(S,null,2),'application/json'); };
  $('#bLoad',v).onclick=function(){
    var i=document.createElement('input'); i.type='file'; i.accept='.json';
    i.onchange=function(){ var f=i.files[0]; if (!f) return;
      var fr2=new FileReader(); fr2.onload=function(){ try{ var o=JSON.parse(fr2.result);
          if (V.isBackup(o)){ restoreBackup(fr2.result); return; }
          deepMerge(S, o); save(); render(); }
        catch(e){ say('Not a draft file','That file could not be read as a saved draft.'); } }; fr2.readAsText(f); };
    i.click(); };
  $('#bWipe',v).onclick=async function(){
    var yes = await dialog({ title:'Erase this draft?', body:'Everything you have entered is removed from this device. This cannot be undone.',
      okLabel:'Erase', cancelLabel:'Keep it', danger:true });
    if (yes){ localStorage.removeItem(storeKey()); location.reload(); } };
  return v;
}

/* ============================================================
   Stage view
   ============================================================ */
var WIDE_PANELS = { vda:1, losses:1, al:1, fa:1, compute:1, review:1, export:1, pnl:1, docs:1, advice:1, deductions:1, disclosures:1, cg:1 };
/* Every answer this stage already holds, as chips you can click to go back to. */
function stageRecap(){
  var panels = panelsFor(S.stage), cur = panels[S.step], out = [];
  panels.forEach(function(p, i){
    if (i === S.step || !p.recap) return;
    var r = p.recap();
    if (r) (Array.isArray(r) ? r : [r]).forEach(function(x){
      if (x && x.a !== undefined && x.a !== null && x.a !== '') out.push({q:x.q, a:x.a, step:i});
    });
  });
  var seen = {};
  out.forEach(function(x, i){ seen[x.q] = i; });            // last wins: the figure beats the yes/no
  out = out.filter(function(x, i){ return seen[x.q] === i; });
  if (!out.length) return '';
  return '<div class="recap"><div class="rt">Answered in this stage</div><div class="chips">'+
    out.map(function(x){
      return '<button class="rchip" type="button" data-step="'+x.step+'">'+
        '<span class="tk">\u2713</span><span class="q">'+esc(x.q)+'</span>'+
        '<span class="a">'+esc(String(x.a))+'</span></button>';
    }).join('')+'</div></div>';
}

function renderStage(){
  var panels = panelsFor(S.stage);
  if (!panels.length){ S.view='board'; return renderBoard(); }
  if (S.step >= panels.length) S.step = panels.length-1;
  var p = panels[S.step];
  var v = h('<div></div>');
  var aside = p.aside ? p.aside() : '';
  var recap = stageRecap();
  if (aside) v.innerHTML = '<div class="qlayout"><div>'+p.html()+recap+'</div><div>'+aside+'</div></div>';
  else if (WIDE_PANELS[p.id]) v.innerHTML = p.html()+recap;
  else v.innerHTML = '<div class="narrow">'+p.html()+recap+'</div>';
  if (p.wire) p.wire(v);
  v.querySelectorAll('.rchip').forEach(function(b){
    b.onclick = function(){ S.step = +b.getAttribute('data-step'); save(); render(); };
  });
  return v;
}

function stageNote(panels){
  var left = 0;
  for (var i = S.step; i < panels.length; i++){
    var p = panels[i];
    if (S.visited[S.stage] && S.visited[S.stage][p.id] && !p.blockers().length) continue;
    left += p.question ? 20 : 90;
  }
  if (!left) return 'Everything here is answered';
  var m = Math.round(left/60);
  return m <= 1 ? 'About a minute left in this stage' : 'About '+m+' minutes left in this stage';
}

function renderChevrons(){
  var bar = $('#chevbar');
  if (S.view !== 'stage'){ bar.classList.add('hide'); return; }
  bar.classList.remove('hide');
  var cur = stageIndex(S.stage), states = allStageStates();
  $('#chevs').innerHTML = STAGES.map(function(s,i){
    var st = states[i];
    var cls = i===cur ? 'here' : st.status==='done' ? 'done' : i===cur+1 ? 'next' : 'later';
    var P2 = 15;
    var clip = i===0 ? 'polygon(0 0,calc(100% - '+P2+'px) 0,100% 50%,calc(100% - '+P2+'px) 100%,0 100%)'
             : i===STAGES.length-1 ? 'polygon(0 0,100% 0,100% 100%,0 100%,'+P2+'px 50%)'
             : 'polygon(0 0,calc(100% - '+P2+'px) 0,100% 50%,calc(100% - '+P2+'px) 100%,0 100%,'+P2+'px 50%)';
    return '<button class="chev '+cls+'" data-go="'+s.id+'" type="button" style="clip-path:'+clip+';padding-left:'+(i===0?'14px':'26px')+'">'+
      '<span class="n">'+String(i+1).padStart(2,'0')+'</span>'+
      '<span class="l">'+esc(s.label)+'</span>'+
      (st.status==='done' && i!==cur ? '<span class="m">\u2713</span>' : '')+'</button>';
  }).join('');
  $$('#chevs [data-go]').forEach(function(b){ b.onclick=function(){ goStage(b.getAttribute('data-go')); }; });

  var panels = panelsFor(S.stage);
  $('#substep').innerHTML = '<span class="ov">'+esc(STAGES[cur].label)+' \u00b7 '+(S.step+1)+' of '+panels.length+'</span>'+
    '<span class="dots">'+panels.map(function(_,i){
      return '<i class="'+(i<S.step?'d':i===S.step?'c':'')+'"></i>'; }).join('')+'</span>'+
    '<span style="flex-grow:1"></span>'+
    '<span class="mut" style="font-size:11.5px">'+esc(stageNote(panels))+'</span>';
  $('#moFill').style.width = Math.round(((cur + (S.step+1)/panels.length) / STAGES.length)*100)+'%';
  $('#moLabel').textContent = 'Stage '+(cur+1)+' of '+STAGES.length+' \u00b7 '+STAGES[cur].label+' '+(S.step+1)+'/'+panels.length;
}

function renderFooter(){
  var fb = $('#footbar');
  var cmp, r;
  try { cmp = comparison(); r = chosen(cmp); } catch(e){}
  if (S.view === 'board'){
    fb.classList.remove('hide');
    var states = allStageStates();
    var nextStage = states.filter(function(s){ return s.status!=='done'; })[0] || states[states.length-1];
    $('#btnBack').classList.add('hide');
    $('#gate').classList.add('hide');
    $('#figs').innerHTML = r ? '<div><span>Total income</span><b class="num">\u20b9'+fmt(r.totalIncome)+'</b></div>'+
      '<div><span>'+(r.refundDue>0?'Refund':'Payable')+'</span><b class="num" style="color:'+(r.refundDue>0?'var(--positive)':'inherit')+'">\u20b9'+
      fmt(r.refundDue>0?r.refundDue:r.amountPayable)+'</b></div>' : '';
    var bn = $('#btnNext');
    bn.disabled = false;
    bn.textContent = (S.started ? 'Continue with ' : 'Start with ') + nextStage.label + ' \u2192';
    bn.onclick = function(){ goStage(nextStage.id); };
    return;
  }
  fb.classList.remove('hide');
  if (S.view === 'tool'){
    $('#btnBack').classList.remove('hide'); $('#btnBack').textContent = '\u2190 Board';
    $('#btnBack').onclick = function(){ S.view='board'; S.tool=null; save(); render(); window.scrollTo(0,0); };
    $('#gate').classList.add('hide'); $('#figs').innerHTML = '';
    var tn = $('#btnNext'); tn.disabled = false; tn.textContent = 'Done \u2014 back to the board';
    tn.onclick = function(){ S.view='board'; S.tool=null; save(); render(); window.scrollTo(0,0); };
    return;
  }
  var panels = panelsFor(S.stage), p = panels[Math.min(S.step, panels.length-1)];
  var blockers = p.blockers ? p.blockers() : [];
  $('#btnBack').classList.remove('hide');
  $('#btnBack').textContent = S.step>0 ? '\u2190 Back' : '\u2190 Board';
  $('#btnBack').onclick = function(){
    if (S.step>0){ S.step--; save(); render(); window.scrollTo(0,0); }
    else { S.view='board'; S.justFinished=null; save(); render(); window.scrollTo(0,0); }
  };
  $('#figs').innerHTML = r ? '<div><span>Total income</span><b class="num">\u20b9'+fmt(r.totalIncome)+'</b></div>'+
    '<div><span>'+(r.refundDue>0?'Refund':'Payable')+'</span><b class="num" style="color:'+(r.refundDue>0?'var(--positive)':'inherit')+'">\u20b9'+
    fmt(r.refundDue>0?r.refundDue:r.amountPayable)+'</b></div>' : '';
  var g = $('#gate');
  if (blockers.length){ g.classList.remove('hide'); g.textContent = blockers[0]; }
  else g.classList.add('hide');
  var n = $('#btnNext');
  n.disabled = blockers.length>0;
  var last = S.step === panels.length-1;
  var ci = stageIndex(S.stage), nx = STAGES[ci+1];
  n.textContent = last ? (nx ? 'Done \u2014 next: '+nx.label+' \u2192' : 'Done \u2014 back to the board') : 'Continue \u2192';
  n.onclick = function(){
    if (blockers.length) return;
    S.visited[S.stage] = S.visited[S.stage] || {};
    S.visited[S.stage][p.id] = true;
    S.started = true;
    if (!last){ S.step++; }
    else { S.justFinished = S.stage; S.view='board'; S.stage=null; S.step=0; }
    save(); render(); window.scrollTo(0,0);
  };
}

function goStage(id){
  S.view='stage'; S.stage=id; S.justFinished=null;
  var panels = panelsFor(id), v = S.visited[id]||{};
  var first = 0;
  for (var i=0;i<panels.length;i++){
    var b = panels[i].blockers ? panels[i].blockers() : [];
    if (b.length){ first = i; break; }
    if (!v[panels[i].id]){ first = i; break; }
    first = i;
  }
  S.step = first; save(); render(); window.scrollTo(0,0);
}

/* ============================================================
   Shell
   ============================================================ */
function render(){
  var view = $('#view');
  view.innerHTML = '';
  view.appendChild(S.view === 'stage' ? renderStage() : S.view === 'tool' ? renderTool() : renderBoard());
  renderChevrons();
  renderFooter();

  $('#ayPill').textContent = 'AY ' + S.assessmentYear;
  var fr = formResult();
  var fc = $('#formChip');
  fc.textContent = fr.form; fc.classList.toggle('hide', !S.started && !S.personal.pan);
  var d = daysToBelated(), dl = $('#deadline');
  if (d >= 0 && d < 45){ dl.classList.remove('hide'); dl.textContent = d+' day'+(d===1?'':'s')+' left'; }
  else dl.classList.add('hide');
  var bb = $('#btnBoard');
  bb.classList.toggle('hide', S.view==='board');
  bb.onclick = function(){ S.view='board'; S.stage=null; S.justFinished=null; save(); render(); window.scrollTo(0,0); };
  applyLang();
}

/* ---------------- language ---------------- */
var LANG_KEY = 'simplyitr-lang';
function lang(){ try { return localStorage.getItem(LANG_KEY) === 'hi' ? 'hi' : 'en'; } catch(e){ return 'en'; } }
function applyLang(root){
  if (!window.I18N) return;
  var l = lang(); I18N.setLang(l);
  document.documentElement.lang = l;
  var b = $('#btnLang');
  if (b){ b.textContent = l === 'hi' ? 'English' : '\u0939\u093f\u0928\u094d\u0926\u0940';
          b.setAttribute('lang', l === 'hi' ? 'en' : 'hi');
          b.title = l === 'hi' ? 'View in English' : '\u0939\u093f\u0928\u094d\u0926\u0940 \u092e\u0947\u0902 \u0926\u0947\u0916\u0947\u0902'; }
  if (l === 'hi') I18N.translate(root || document.body);
}

$('#ayPill').onclick = function(){ goStage('you'); };
$('#btnTheme').onclick = function(){ themePicker(); };
$('#btnLang').onclick = function(){
  var to = lang()==='hi' ? 'en' : 'hi';
  try { localStorage.setItem(LANG_KEY, to); } catch(e){}
  if (to === 'en') location.reload(); else render();     /* fixed labels were translated in place */
};
load();
if (!hasDraft()){ S.view='stage'; S.stage='you'; S.step=0; }
render();
