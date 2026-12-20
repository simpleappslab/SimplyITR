// Library: a searchable index of official income-tax documents and pages,
// plus "My documents", a private locker that keeps the user's own files in
// this browser (IndexedDB). Nothing here is sent to any server.

const P = 'https://www.incometax.gov.in/iec/foportal/';
const D = 'https://www.incometaxindia.gov.in/';

export const CATEGORIES = [
  ['forms', 'ITR forms & how to file'],
  ['ais', 'AIS, TIS & tax credit'],
  ['after', 'After filing: verify, refund, notices'],
  ['regime', 'Tax regime & statutory forms'],
  ['account', 'Your e-filing account'],
  ['law', 'Law, circulars & calculators'],
];

// Every link points to the Income Tax Department's own sites.
export const OFFICIAL = [
  { cat: 'forms', title: 'Which ITR applies to salaried individuals (AY 2026-27)', url: P + 'help/individual/return-applicable-1', tags: 'itr-1 itr-2 itr-3 itr-4 sahaj sugam eligibility which form salaried', desc: 'Department page on the ITR forms a salaried person can use for AY 2026-27.' },
  { cat: 'forms', title: 'Identify and generate the applicable ITR (user manual)', url: P + 'help/identification-and-generation-of-applicable-itr-individual', tags: 'which itr form select guided questions', desc: 'How the portal asks questions and picks the ITR form for you.' },
  { cat: 'forms', title: 'File ITR-1 (Sahaj) online: user manual', url: P + 'help/how-to-file-itr1-form-sahaj', tags: 'itr-1 sahaj how to file step by step salary', desc: 'Screen-by-screen steps for filing ITR-1 on the portal.' },
  { cat: 'forms', title: 'File ITR-2 online: user manual', url: P + 'help/how-to-file-itr2-form', tags: 'itr-2 capital gains foreign assets how to file', desc: 'Screen-by-screen steps for filing ITR-2 on the portal.' },
  { cat: 'forms', title: 'ITR forms, utilities and schemas (downloads)', url: P + 'newdownloads/itr', tags: 'download itr form pdf offline utility json schema excel', desc: 'Notified ITR forms, offline utilities and JSON schemas by assessment year.' },
  { cat: 'forms', title: 'All downloads', url: P + 'downloads', tags: 'download utility offline common offline utility', desc: 'The portal\'s downloads page: offline utilities, forms and schemas.' },
  { cat: 'forms', title: 'News and e-campaigns', url: P + 'latest-news', tags: 'news due date extension announcement update', desc: 'Latest announcements from the portal, including due-date extensions.' },

  { cat: 'ais', title: 'AIS: Annual Information Statement', url: P + 'help/all-topics/e-filing-services/ais-annual-information-statement', tags: 'ais tis annual information statement download json feedback', desc: 'What the AIS shows, how to download it and how to give feedback.' },
  { cat: 'ais', title: 'FAQs on AIS', url: P + 'ais-faq', tags: 'ais faq mismatch feedback tis', desc: 'Common questions on AIS figures, mismatches and feedback.' },
  { cat: 'ais', title: 'View and submit compliance (user manual)', url: P + 'help/all-topics/e-filing-services/compliance-insight-portal-UM', tags: 'compliance portal e-campaign high value transaction response', desc: 'Respond to e-campaigns and compliance issues raised on your PAN.' },

  { cat: 'after', title: 'How to e-verify your return', url: P + 'help/how-to-e-verify-your-e-filing-return', tags: 'e-verify everify aadhaar otp net banking itr-v 30 days', desc: 'Ways to e-verify, and the time limit after which the return is invalid.' },
  { cat: 'after', title: 'Check refund status', url: P + 'help/all-topics/e-filing-services/check-refund-status', tags: 'refund status not received', desc: 'Where to see the status of your income-tax refund.' },
  { cat: 'after', title: 'Refund status: user manual', url: P + 'help/refund_status_user_manual', tags: 'refund status failed reissue bank account', desc: 'Steps to track a refund and what each status means.' },
  { cat: 'after', title: 'Raise a rectification request (user manual)', url: P + 'help/how-to-perform-rectification', tags: 'rectification 154 intimation 143(1) mistake correction', desc: 'Correct a mistake in an intimation or order under section 154.' },
  { cat: 'after', title: 'Rectification FAQs', url: P + 'help/perform-rectification-faq', tags: 'rectification faq 154', desc: 'Common questions about rectification requests.' },
  { cat: 'after', title: 'e-Proceedings: respond to a notice (user manual)', url: P + 'help/respond-to-e-proceedings', tags: 'notice e-proceedings 142(1) 143(2) 139(9) respond reply', desc: 'View and reply to notices and proceedings online.' },
  { cat: 'after', title: 'e-Proceedings FAQs', url: P + 'help/respond-to-e-proceedings-faq', tags: 'notice e-proceedings faq', desc: 'Common questions about notices and online proceedings.' },
  { cat: 'after', title: 'Defective notice against an updated return: FAQs', url: P + 'help/response-to-defective-notice%20-against-updated-return/faqs', tags: 'itr-u updated return defective 139(9) notice', desc: 'How to answer a defective-return notice on an updated return (ITR-U).' },

  { cat: 'regime', title: 'Form 10-IEA (opt out of the new regime)', url: P + 'newformpage/forms/form10-iea', tags: 'form 10-iea old regime new regime 115bac business opt', desc: 'The form people with business income file to choose the old regime.' },
  { cat: 'regime', title: 'Form 10-IEA: user manual', url: P + 'newformpage/forms/form10-iea-UM', tags: 'form 10-iea how to file old regime', desc: 'Steps to file Form 10-IEA.' },
  { cat: 'regime', title: 'All statutory forms', url: P + 'newformpage/forms', tags: 'forms 10e 10ba 10f 15g 15h statutory', desc: 'Every income-tax form you can file online (10E, 10BA, 10F and more).' },

  { cat: 'account', title: 'Link Aadhaar with PAN (user manual)', url: P + 'help/how-to-link-aadhaar', tags: 'link aadhaar pan inoperative', desc: 'Link Aadhaar so your PAN stays operative and refunds are not held.' },
  { cat: 'account', title: 'First-time registration: quick guide', url: P + 'help/all-topics/e-filing-services/quick-glance-first-time-registration-users/quick-glance-first-time-UM', tags: 'register login password new user', desc: 'Register on the e-filing portal and set up your profile.' },
  { cat: 'account', title: 'e-Filing portal home', url: P, tags: 'login portal home e-filing', desc: 'The official e-filing portal, where you file and verify your return.' },

  { cat: 'law', title: 'Income Tax Department (incometaxindia.gov.in)', url: D, tags: 'department home law', desc: 'The department\'s site for acts, rules, circulars and tools.' },
  { cat: 'law', title: 'Income-tax Act', url: D + 'income-tax-act/', tags: 'act 1961 2025 section law', desc: 'Full text of the Income-tax Act with section search.' },
  { cat: 'law', title: 'Circulars', url: 'https://incometaxindia.gov.in/pages/communications/circulars.aspx', tags: 'circular cbdt clarification due date', desc: 'CBDT circulars, including due-date extensions and clarifications.' },
  { cat: 'law', title: 'Notifications', url: 'https://incometaxindia.gov.in/Pages/communications/notifications.aspx', tags: 'notification cbdt itr forms notified rules', desc: 'CBDT notifications, including the ones that notify each year\'s ITR forms.' },
  { cat: 'law', title: 'Official tax calculator (AY 2026-27)', url: D + 'income-tax-calculator', tags: 'calculator tax old new regime compare', desc: 'The department\'s own calculator, to cross-check the figures here.' },
  { cat: 'law', title: 'Interest calculator u/s 234A, 234B, 234C', url: 'https://incometaxindia.gov.in/Pages/tools/income-tax-calculator-234ABC.aspx', tags: 'interest 234a 234b 234c advance tax late', desc: 'Works out interest for late filing and short advance tax.' },
  { cat: 'law', title: 'CBDT', url: D + 'cbdt', tags: 'cbdt board', desc: 'Central Board of Direct Taxes: press releases and orders.' },
];

const norm = (s) => String(s || '').toLowerCase();
export function searchOfficial(q, cat = '') {
  const terms = norm(q).split(/\s+/).filter(Boolean);
  return OFFICIAL.filter((d) => (!cat || d.cat === cat) && terms.every((t) => norm(`${d.title} ${d.desc} ${d.tags}`).includes(t)));
}
export function webSearchUrl(q) {
  return 'https://www.google.com/search?q=' + encodeURIComponent(`${q} site:incometax.gov.in OR site:incometaxindia.gov.in`);
}

// ---------- My documents (IndexedDB) ----------
export const KINDS = ['Form 16', 'AIS / TIS', 'Form 26AS', 'Pre-filled JSON', 'Filed ITR / ITR-V', 'Investment proof', 'Rent receipt', 'Capital gains statement', 'Notice / intimation', 'Other'];

export function guessKind(name) {
  const n = norm(name);
  if (/form.?16|f16/.test(n)) return 'Form 16';
  if (/26as/.test(n)) return 'Form 26AS';
  if (/\bais\b|\btis\b|ais_|_ais/.test(n)) return 'AIS / TIS';
  if (/prefill|pre-fill/.test(n)) return 'Pre-filled JSON';
  if (/itr.?v|acknowledg|itr[-_ ]?[1-7]/.test(n)) return 'Filed ITR / ITR-V';
  if (/rent/.test(n)) return 'Rent receipt';
  if (/capital|p&l|pnl|tax.?p.?l/.test(n)) return 'Capital gains statement';
  if (/notice|intimation|143|139/.test(n)) return 'Notice / intimation';
  if (/80c|80d|lic|elss|ppf|premium|proof/.test(n)) return 'Investment proof';
  return 'Other';
}

const DB = 'itr-assistant-locker';
function open() {
  return new Promise((res, rej) => {
    if (!('indexedDB' in globalThis)) return rej(new Error('Storage is not available in this browser.'));
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('files', { keyPath: 'id' });
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function tx(mode, fn) {
  const db = await open();
  return new Promise((res, rej) => {
    const t = db.transaction('files', mode); const s = t.objectStore('files');
    const out = fn(s);
    t.oncomplete = () => { db.close(); res(out?.result ?? out); };
    t.onerror = () => { db.close(); rej(t.error); };
  });
}
export const lockerList = () => tx('readonly', (s) => s.getAll()).then((a) => (a || []).sort((x, y) => y.added - x.added));
export const lockerGet = (id) => tx('readonly', (s) => s.get(id));
export const lockerPut = (rec) => tx('readwrite', (s) => { s.put(rec); });
export const lockerDelete = (id) => tx('readwrite', (s) => { s.delete(id); });
export const lockerClear = () => tx('readwrite', (s) => { s.clear(); }).catch(() => {});

export async function lockerAdd(file, kind, fy, note = '') {
  const id = (crypto.randomUUID?.() || String(Date.now() + Math.random()));
  const blob = new Blob([await file.arrayBuffer()], { type: file.type || 'application/octet-stream' });
  await lockerPut({ id, name: file.name, type: file.type, size: file.size, kind: kind || guessKind(file.name), fy, note, added: Date.now(), blob });
  return id;
}

export function filterLocker(list, q, kind = '') {
  const terms = norm(q).split(/\s+/).filter(Boolean);
  return list.filter((d) => (!kind || d.kind === kind) && terms.every((t) => norm(`${d.name} ${d.kind} ${d.fy} ${d.note}`).includes(t)));
}
