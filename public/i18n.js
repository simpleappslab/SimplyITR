/* ============================================================
   i18n.js — Hindi for the app's shell, questions and headings.
   The app renders in English; when Hindi is on, a pass over the
   rendered page swaps every text that has a translation. Figures,
   section numbers and form names (ITR-2, AIS, PAN, TDS) stay as
   they are, since those are what the portal and documents show.
   Long help text is not translated yet and stays in English.
   ============================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.I18N = factory();
})(typeof self !== 'undefined' ? self : this, function () {
'use strict';

var HI = {
  /* shell */
  'See everything':'सब कुछ देखें', 'Back':'पीछे', 'Continue':'आगे', 'Continue \u2192':'आगे \u2192', '\u2190 Back':'\u2190 पीछे', '\u2190 Board':'\u2190 बोर्ड',
  'Done \u2014 back to the board':'हो गया \u2014 बोर्ड पर लौटें', 'Got it':'ठीक है', 'Cancel':'रद्द करें', 'OK':'ठीक है', 'Open':'खोलें',
  'Done':'हो गया', 'Remove':'हटाएँ', 'Yes':'हाँ', 'No':'नहीं', 'Select':'चुनें', 'Choose':'चुनें', 'Erase':'मिटाएँ', 'Keep it':'रहने दें',
  'Total income':'कुल आय', 'Refund':'रिफ़ंड', 'Payable':'देय',
  /* stages */
  'You':'आप', 'Documents':'दस्तावेज़', 'Income':'आय', 'Import P&L':'P&L आयात', 'Deductions':'कटौतियाँ', 'Taxes paid':'चुकाया गया कर', 'Review':'समीक्षा',
  /* board */
  'Where the return stands':'रिटर्न कहाँ तक पहुँचा', 'Blocking the filing':'फ़ाइलिंग में रुकावट', 'Nothing is blocking':'कोई रुकावट नहीं',
  'Clear these and the return can go. The rest can wait.':'इन्हें निपटा दें, फिर रिटर्न भेजा जा सकता है। बाकी बाद में।',
  'Every area is either done or has nothing outstanding.':'हर हिस्सा पूरा है या उसमें कुछ बाकी नहीं।',
  'On current figures':'अभी के आँकड़ों पर', 'Form':'फ़ॉर्म', 'Year':'वर्ष', 'Your draft':'आपका ड्राफ़्ट',
  'Kept in this browser only. Download it to move to another device.':'सिर्फ़ इसी ब्राउज़र में रखा है। दूसरे डिवाइस पर ले जाने के लिए डाउनलोड करें।',
  'Download draft':'ड्राफ़्ट डाउनलोड करें', 'Load a draft':'ड्राफ़्ट खोलें', 'What depends on what':'क्या किस पर निर्भर है',
  'Each area opens where you left it. Anything greyed out is waiting on something else, and says what.':'हर हिस्सा वहीं से खुलता है जहाँ आपने छोड़ा था। जो धूसर है, वह किसी और चीज़ का इंतज़ार कर रहा है, और बताता है किसका।',
  'Residential status':'निवास की स्थिति', 'Income sources':'आय के स्रोत', 'ITR form':'ITR फ़ॉर्म', 'Schedules opened':'खुली अनुसूचियाँ',
  'Regime choice':'व्यवस्था का चुनाव', 'Tax computed':'कर की गणना', 'Export JSON':'JSON निर्यात', 'done':'पूरा',
  'Answered in this stage':'इस चरण में दिए गए उत्तर', 'Everything here is answered':'यहाँ सब कुछ भर दिया गया है',
  'About a minute left in this stage':'इस चरण में लगभग एक मिनट बाकी',
  /* tools */
  'Tools':'टूल', 'Updated return (ITR-U)':'अद्यतन रिटर्न (ITR-U)', 'Plan next year':'अगले वर्ष की योजना', 'Notice helper':'नोटिस सहायक',
  'CA review pack':'CA समीक्षा पैक', 'Backup and family':'बैकअप और परिवार',
  'Left out income in an earlier year? The extra 25% to 70% tax, and the last date.':'पिछले वर्ष की कोई आय छूट गई? 25% से 70% अतिरिक्त कर, और अंतिम तारीख।',
  'Next year\u2019s tax under both regimes, advance-tax dates, and room left to save.':'दोनों व्यवस्थाओं में अगले वर्ष का कर, अग्रिम कर की तारीखें, और बचत की बची गुंजाइश।',
  'Read a notice or intimation: what it means, the deadline and how to reply.':'नोटिस या सूचना पढ़ें: इसका मतलब, अंतिम तारीख और जवाब कैसे दें।',
  'One PDF of the whole return to send to a chartered accountant or keep.':'पूरे रिटर्न की एक PDF, चार्टर्ड अकाउंटेंट को भेजने या रखने के लिए।',
  'A password-protected backup, and a separate return for each person.':'पासवर्ड से सुरक्षित बैकअप, और हर व्यक्ति का अलग रिटर्न।',
  'Fix an earlier year with an updated return':'अद्यतन रिटर्न से पिछला वर्ष सुधारें', 'Understand a notice and reply on time':'नोटिस समझें और समय पर जवाब दें',
  'Whose return':'किसका रिटर्न', 'Add a family member':'परिवार का सदस्य जोड़ें', 'Password-protected backup':'पासवर्ड से सुरक्षित बैकअप',
  'Save encrypted backup':'एन्क्रिप्टेड बैकअप सहेजें', 'Restore a backup':'बैकअप वापस लाएँ', 'Open now':'अभी खुला है', 'Saved in this browser':'इस ब्राउज़र में सहेजा गया',
  'Save review pack (PDF)':'समीक्षा पैक सहेजें (PDF)', 'Advance tax':'अग्रिम कर', 'Room left to save':'बचत की बची गुंजाइश', 'What you would pay':'आपको कितना देना होगा',
  /* panel headings */
  'Which year are you filing for?':'आप किस वर्ष का रिटर्न भर रहे हैं?', 'What kind of return is this?':'यह किस तरह का रिटर्न है?',
  'Who is filing':'रिटर्न कौन भर रहा है', 'Address':'पता', 'Where should a refund go?':'रिफ़ंड कहाँ जाए?', 'Your documents':'आपके दस्तावेज़',
  'A few disclosures':'कुछ घोषणाएँ', 'Salary and pension':'वेतन और पेंशन', 'House property':'मकान संपत्ति', 'Business or profession':'व्यापार या पेशा',
  'Virtual digital assets':'वर्चुअल डिजिटल एसेट (क्रिप्टो)', 'Other sources':'अन्य स्रोत', 'Losses from earlier years':'पिछले वर्षों के घाटे',
  'Assets and liabilities':'संपत्ति और देनदारियाँ', 'Foreign assets':'विदेशी संपत्ति', 'Capital gains':'पूंजीगत लाभ', 'Which regime?':'कौन-सी व्यवस्था?',
  'Tax already paid':'पहले से चुकाया गया कर', 'Computation':'गणना', 'Where you can still save':'आप अब भी कहाँ बचा सकते हैं',
  'Review before you file':'फ़ाइल करने से पहले जाँचें', 'Export':'निर्यात', 'Old regime against new':'पुरानी व्यवस्था बनाम नई',
  'Work out your HRA exemption':'अपनी HRA छूट निकालें', 'Section 80C, item by item':'धारा 80C, मद-दर-मद',
  'The return in summary':'रिटर्न का सार', 'What happens after this':'इसके बाद क्या होगा', 'Erase everything':'सब कुछ मिटाएँ',
  'Save ITR JSON':'ITR JSON सहेजें', 'Copy JSON':'JSON कॉपी करें', 'Save computation sheet (PDF)':'गणना पत्र सहेजें (PDF)', 'Copy sheet':'पत्र कॉपी करें', 'Save draft':'ड्राफ़्ट सहेजें',
  'Use whichever costs less':'जो सस्ती पड़े, वही चुनें', 'New regime (s.115BAC)':'नई व्यवस्था (धारा 115BAC)', 'Old regime':'पुरानी व्यवस्था',
  'Original':'मूल', 'Belated':'विलंबित', 'Revised':'संशोधित', 'On or before the due date':'नियत तारीख पर या उससे पहले', 'After the due date':'नियत तारीख के बाद',
  'Correcting a return already filed':'पहले से दायर रिटर्न में सुधार', 'Under s.139(8A)':'धारा 139(8A) के तहत',
  'Full name as per PAN':'PAN के अनुसार पूरा नाम', 'Date of birth':'जन्म तिथि', "Father's name":'पिता का नाम', 'Aadhaar number':'आधार नंबर',
  'Email':'ईमेल', 'Mobile':'मोबाइल', 'City or district':'शहर या ज़िला', 'PIN code':'पिन कोड', 'State':'राज्य',
  'Account number':'खाता संख्या', 'Bank name':'बैंक का नाम', 'Account type':'खाते का प्रकार', 'Employer category':'नियोक्ता की श्रेणी',
  'Gross salary':'सकल वेतन', 'Basic pay plus dearness allowance':'मूल वेतन और महँगाई भत्ता', 'Professional tax paid':'चुकाया गया व्यवसाय कर',
  'HRA received from your employer':'नियोक्ता से मिला HRA', 'Rent you paid':'आपके द्वारा दिया गया किराया', 'City you rented in':'किराये के मकान का शहर',
  'Savings bank interest':'बचत खाते का ब्याज', 'Dividend income':'लाभांश आय', 'Family pension':'पारिवारिक पेंशन', 'Any other income':'कोई अन्य आय',
  'Resident and ordinarily resident':'निवासी और सामान्य निवासी', 'Resident but not ordinarily resident':'निवासी पर सामान्य निवासी नहीं', 'Non-resident':'अनिवासी',
  /* questions */
  'What was your residential status for the year?':'वर्ष के दौरान आपकी निवास की स्थिति क्या थी?',
  'Did you have salary or pension income?':'क्या आपको वेतन या पेंशन की आय थी?',
  'How many house properties do you own and need to report?':'आपके कितने मकान हैं जिनकी जानकारी देनी है?',
  'None':'कोई नहीं', 'One':'एक', 'Two':'दो', 'Three or more':'तीन या अधिक',
  'Did you sell shares, mutual funds, property, gold, crypto or any other capital asset?':'क्या आपने शेयर, म्यूचुअल फ़ंड, संपत्ति, सोना, क्रिप्टो या कोई अन्य पूंजीगत संपत्ति बेची?',
  'Were those gains only long-term equity/equity-MF gains of \u20b91.25 lakh or less, with no capital loss to carry forward?':'क्या वे लाभ केवल \u20b91.25 लाख या उससे कम के दीर्घकालिक इक्विटी/इक्विटी-MF लाभ थे, और आगे ले जाने लायक कोई पूंजीगत घाटा नहीं है?',
  'Did you transfer any crypto or other virtual digital asset?':'क्या आपने कोई क्रिप्टो या अन्य वर्चुअल डिजिटल एसेट बेचा या ट्रांसफ़र किया?',
  'Did you have income from business or profession?':'क्या आपको व्यापार या पेशे से आय थी?',
  'Are you declaring that business income on a presumptive basis under s.44AD, 44ADA or 44AE?':'क्या आप वह व्यापारिक आय धारा 44AD, 44ADA या 44AE के तहत अनुमानित आधार पर घोषित कर रहे हैं?',
  'Did you trade futures and options, or do intraday equity trading?':'क्या आपने फ़्यूचर्स और ऑप्शंस, या इंट्राडे इक्विटी ट्रेडिंग की?',
  'Are you a partner in a firm, drawing salary, interest or share of profit?':'क्या आप किसी फ़र्म में साझेदार हैं, जिससे वेतन, ब्याज या मुनाफ़े का हिस्सा मिलता है?',
  'Did you earn bank/FD interest, dividends, family pension or any other income?':'क्या आपको बैंक/FD ब्याज, लाभांश, पारिवारिक पेंशन या कोई अन्य आय मिली?',
  'Did you win a lottery, game show, betting or horse-race prize?':'क्या आपने लॉटरी, गेम शो, सट्टे या घुड़दौड़ का इनाम जीता?',
  'Was your agricultural income more than \u20b95,000?':'क्या आपकी कृषि आय \u20b95,000 से अधिक थी?',
  'Will your total income exceed \u20b950 lakh?':'क्या आपकी कुल आय \u20b950 लाख से अधिक होगी?',
  'Were you a director in any company during the year?':'क्या आप वर्ष के दौरान किसी कंपनी में निदेशक थे?',
  'Did you hold any unlisted equity shares at any point in the year?':'क्या वर्ष में कभी आपके पास कोई गैर-सूचीबद्ध इक्विटी शेयर थे?',
  'Do you hold any foreign asset, foreign bank account, or have signing authority abroad?':'क्या आपके पास कोई विदेशी संपत्ति या विदेशी बैंक खाता है, या विदेश में हस्ताक्षर का अधिकार है?',
  'Did you earn any income from outside India, or claim foreign tax credit?':'क्या आपको भारत के बाहर से कोई आय मिली, या आप विदेशी कर क्रेडिट का दावा कर रहे हैं?',
  'Have you deferred tax on ESOPs from an eligible startup under s.192(1C)?':'क्या आपने धारा 192(1C) के तहत किसी पात्र स्टार्टअप के ESOP पर कर टाला है?',
  'Was TDS deducted on large cash withdrawals under s.194N?':'क्या बड़ी नकद निकासी पर धारा 194N के तहत TDS कटा?',
  'Do you have losses to carry forward, or brought-forward losses to set off?':'क्या आपके पास आगे ले जाने लायक घाटा है, या पिछले वर्षों का घाटा जिसे समायोजित करना है?',
  'Are your accounts subject to tax audit under s.44AB?':'क्या आपके खातों का धारा 44AB के तहत टैक्स ऑडिट होना है?',
  'Do you want to opt out of the new regime and file under the old regime?':'क्या आप नई व्यवस्था छोड़कर पुरानी व्यवस्था में रिटर्न भरना चाहते हैं?',
  /* chip labels */
  'Residence':'निवास', 'Salary':'वेतन', 'Crypto and VDAs':'क्रिप्टो और VDA', 'Business income':'व्यापारिक आय', 'Other income':'अन्य आय',
  'Foreign income':'विदेशी आय', 'Company director':'कंपनी निदेशक', 'Unlisted shares':'गैर-सूचीबद्ध शेयर', 'Loss carried forward':'आगे ले जाया गया घाटा'
};

/* Texts that carry figures or names. Each: [pattern, replacement]. */
var HI_PATTERNS = [
  [/^Continue with (.+) \u2192$/, function(m){ return tr(m[1]) + ' के साथ आगे बढ़ें \u2192'; }],
  [/^Start with (.+) \u2192$/, function(m){ return tr(m[1]) + ' से शुरू करें \u2192'; }],
  [/^Done \u2014 next: (.+) \u2192$/, function(m){ return 'हो गया \u2014 अगला: ' + tr(m[1]) + ' \u2192'; }],
  [/^(\d+) of (\d+) areas done \u00b7 work on them in any order$/, function(m){ return m[2] + ' में से ' + m[1] + ' हिस्से पूरे \u00b7 किसी भी क्रम में भरें'; }],
  [/^(\d+) of (\d+)$/, function(m){ return m[2] + ' में से ' + m[1]; }],
  [/^About (\d+) minutes left in this stage$/, function(m){ return 'इस चरण में लगभग ' + m[1] + ' मिनट बाकी'; }],
  [/^Stage (\d+) of (\d+) \u00b7 (.+?) (\d+\/\d+)$/, function(m){ return 'चरण ' + m[1] + '/' + m[2] + ' \u00b7 ' + tr(m[3]) + ' ' + m[4]; }],
  [/^(.+) \u00b7 (\d+) of (\d+)$/, function(m){ return tr(m[1]) + ' \u00b7 ' + m[3] + ' में से ' + m[2]; }],
  [/^(.+) done$/, function(m){ return HI[m[1]] ? HI[m[1]] + ' पूरा' : null; }],
  [/^Next up is (.+)\.$/, function(m){ return 'अगला: ' + tr(m[1]) + '।'; }],
  [/^(refund|payable), under the (new|old) regime$/, function(m){ return (m[1] === 'refund' ? 'रिफ़ंड' : 'देय') + ', ' + (m[2] === 'new' ? 'नई' : 'पुरानी') + ' व्यवस्था में'; }]
];

var lang = 'en';
function tr(s){
  if (lang !== 'hi') return s;
  var k = String(s);
  if (HI[k] != null) return HI[k];
  for (var i = 0; i < HI_PATTERNS.length; i++){
    var m = k.match(HI_PATTERNS[i][0]);
    if (m){ var r = HI_PATTERNS[i][1](m); if (r != null) return r; }
  }
  return null;
}
function setLang(l){ lang = l === 'hi' ? 'hi' : 'en'; }
function getLang(){ return lang; }

/* Swap each text node, and placeholders and labels, under root. */
function translate(root){
  if (lang !== 'hi' || !root) return 0;
  var count = 0, doc = root.ownerDocument || root;
  var walker = doc.createTreeWalker(root, 4 /* NodeFilter.SHOW_TEXT */, null);
  var nodes = [], node;
  while ((node = walker.nextNode())) nodes.push(node);
  nodes.forEach(function(t){
    var p = t.parentNode;
    if (!p || /^(SCRIPT|STYLE|PRE|TEXTAREA)$/.test(p.nodeName)) return;
    var raw = t.nodeValue, key = raw.trim();
    if (!key || /^[\d\s\u20b9.,%()\-+:\/]+$/.test(key)) return;
    var out = tr(key);
    if (out != null && out !== key){ t.nodeValue = raw.replace(key, out); count++; }
  });
  Array.prototype.forEach.call(root.querySelectorAll ? root.querySelectorAll('[aria-label],[title]') : [], function(el){
    ['aria-label', 'title'].forEach(function(a){ var v = el.getAttribute(a), o = v && tr(v); if (o) el.setAttribute(a, o); });
  });
  return count;
}

return { HI: HI, tr: tr, setLang: setLang, getLang: getLang, translate: translate };
});
