// Form 16 parsing. Text extraction uses pdf.js (browser); the field matching
// works on plain text lines so it can be tested in Node.

const AMT = /(?:₹|Rs\.?|INR)?\s*(-?\d{1,3}(?:,\d{2,3})*(?:\.\d{1,2})?|-?\d+(?:\.\d{1,2})?)(?=\s|$)/g;

function amountsIn(line) {
  const out = [];
  for (const m of line.matchAll(AMT)) {
    const raw = m[1].replace(/,/g, '');
    const v = Number(raw);
    if (Number.isFinite(v)) out.push(v);
  }
  return out;
}

// Strip section numbers and other non-amount numbers from a label line, so
// that "section 17(1)" or "80CCD(1B)" are not mistaken for amounts.
function cleanLine(line) {
  return line
    .replace(/\b(?:section|u\/s|sec\.?)\s*[0-9A-Z()]+(?:\([0-9a-zA-Z]+\))*/gi, ' ')
    .replace(/\b\d{1,3}[A-Z]{1,4}(?:\(\d*[A-Za-z]*\))*/g, ' ')
    .replace(/\(\s*[a-z0-9]{1,4}\s*\)/gi, ' ')
    .replace(/\b(?:19|20)\d{2}\s*-\s*\d{2,4}\b/g, ' ')
    .replace(/\b\d{1,2}[./-]\d{1,2}[./-]\d{2,4}\b/g, ' ')
    .replace(/\b\d+\s*%/g, ' ');
}

function lastAmount(lines, i, lookahead = 1) {
  for (let k = 0; k <= lookahead && i + k < lines.length; k++) {
    const a = amountsIn(cleanLine(lines[i + k]));
    if (a.length) return a[a.length - 1];
  }
  return null;
}

const FIELDS = [
  ['s17_1', /salary as per provisions contained in section 17\s*\(\s*1\s*\)/i],
  ['s17_2', /value of perquisites under section 17\s*\(\s*2\s*\)/i],
  ['s17_3', /profits in lieu of salary under section 17\s*\(\s*3\s*\)/i],
  ['ltaExempt', /travel concession or assistance under section 10\s*\(\s*5\s*\)/i],
  ['hraExempt', /house rent allowance under section 10\s*\(\s*13A\s*\)/i],
  ['gratuityExempt', /death-cum-retirement gratuity under section 10\s*\(\s*10\s*\)/i],
  ['leaveEncashExempt', /leave salary encashment under section 10\s*\(\s*10AA\s*\)/i],
  ['totalExempt10', /total amount of exemption claimed under section 10/i],
  ['stdDed', /standard deduction under section 16\s*\(\s*ia\s*\)/i],
  ['entertainment', /entertainment allowance under section 16\s*\(\s*ii\s*\)/i],
  ['profTax', /tax on employment under section 16\s*\(\s*iii\s*\)/i],
  ['salaryIncome', /income chargeable under the head\s*["“]?salaries/i],
  ['otherIncomeReported', /total amount of other income reported by the employee/i],
  ['hpIncomeReported', /income \(or admissible loss\) from house property reported/i],
  ['grossTotalIncome', /gross total income/i],
  ['c80', /deduction in respect of life insurance premia.*80C\b|section 80C\b(?!C)/i],
  ['c80ccc', /pension funds under section 80CCC/i],
  ['ccd1', /contribution by taxpayer to pension scheme under section 80CCD\s*\(\s*1\s*\)|section 80CCD\s*\(\s*1\s*\)(?!\s*B)/i],
  ['ccd1b', /80CCD\s*\(\s*1B\s*\)/i],
  ['ccd2', /80CCD\s*\(\s*2\s*\)/i],
  ['d80', /health insurance premia under section 80D|section 80D\b/i],
  ['e80', /interest on loan taken for higher education under section 80E|section 80E\b/i],
  ['g80', /donations? .*section 80G\b|section 80G\b/i],
  ['tta80', /interest on deposits in savings account under section 80TTA|80TTA/i],
  ['chapterVIA', /aggregate of deductible amount under chapter vi-?a/i],
  ['totalIncome', /^\s*\d*\.?\s*total taxable income/i],
  ['taxOnIncome', /^\s*\d*\.?\s*tax on total income/i],
  ['rebate87A', /rebate under section 87A/i],
  ['surcharge', /surcharge,? wherever applicable/i],
  ['cess', /health and education cess/i],
  ['relief89', /relief under section 89/i],
  ['netTaxPayable', /net tax payable/i],
];

export function parseForm16Text(text) {
  const rawLines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  const lines = rawLines.map((l) => l.replace(/\s+/g, ' '));
  const out = { fields: {}, found: [] };

  // Identity
  const pans = [...text.matchAll(/\b([A-Z]{5}\d{4}[A-Z])\b/g)].map((m) => m[1]);
  const tans = [...text.matchAll(/\b([A-Z]{4}\d{5}[A-Z])\b/g)].map((m) => m[1]);
  const tanIdx = text.search(/TAN of the Deductor/i);
  out.tan = tans[0] || '';
  // Employee PAN is labelled; fall back to a PAN that is not the deductor's.
  const empPanM = text.match(/PAN of the Employee(?:\/Specified senior citizen)?[^A-Z]*([A-Z]{5}\d{4}[A-Z])/i);
  const dedPanM = text.match(/PAN of the Deductor[^A-Z]*([A-Z]{5}\d{4}[A-Z])/i);
  out.employeePan = empPanM?.[1] || pans.find((p) => p !== dedPanM?.[1] && p[3] === 'P') || '';
  void tanIdx;
  const ay = text.match(/Assessment Year[^0-9]*(20\d{2}\s*-\s*\d{2,4})/i);
  out.assessmentYear = ay ? ay[1].replace(/\s/g, '') : '';
  const empIdx = lines.findIndex((l) => /name and address of the employer/i.test(l));
  if (empIdx >= 0) {
    const sameLine = lines[empIdx].replace(/.*name and address of the employer(?:\/specified bank)?/i, '').replace(/name and address of the employee.*/i, '').trim();
    out.employer = (sameLine || (rawLines[empIdx + 1] || '').split(/\s{2,}/)[0]).trim();
  }
  const regime = text.match(/opting out of taxation u\/s 115BAC(?:\s*\([^)]*\))?[^A-Za-z]*\b(Yes|No)\b/i);
  if (regime) out.regime = regime[1].toLowerCase() === 'yes' ? 'old' : 'new';

  // Part A: total tax deducted. TRACES shows a quarter table ending in "Total (Rs.)".
  const totalLine = lines.findIndex((l) => /^total\s*\(?rs\.?\)?/i.test(l));
  if (totalLine >= 0) {
    const a = amountsIn(lines[totalLine]);
    if (a.length >= 2) {
      out.fields.partAPaid = a[a.length - 3] ?? null;
      out.fields.tds = a[a.length - 2];
    } else if (a.length === 1) out.fields.tds = a[0];
  }

  for (const [key, re] of FIELDS) {
    if (out.fields[key] != null) continue;
    const i = lines.findIndex((l) => re.test(l));
    if (i < 0) continue;
    const v = lastAmount(lines, i);
    if (v != null) {
      out.fields[key] = v;
      out.found.push(key);
    }
  }
  if (out.fields.tds == null && out.fields.netTaxPayable != null) out.fields.tds = out.fields.netTaxPayable;
  return out;
}

// Turn pdf.js text content into lines, joining items with similar y.
export function itemsToLines(items) {
  const rows = [];
  for (const it of items) {
    if (!it.str || !it.str.trim()) continue;
    const y = Math.round(it.transform[5]);
    const x = it.transform[4];
    let row = rows.find((r) => Math.abs(r.y - y) <= 3);
    if (!row) { row = { y, parts: [] }; rows.push(row); }
    row.parts.push({ x, s: it.str });
  }
  rows.sort((a, b) => b.y - a.y);
  return rows.map((r) => r.parts.sort((a, b) => a.x - b.x).map((p) => p.s).join('  ')).join('\n');
}

export async function extractPdfText(pdfjs, data, password) {
  const doc = await pdfjs.getDocument({ data, password: password || undefined }).promise;
  let text = '';
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const tc = await page.getTextContent();
    text += itemsToLines(tc.items) + '\n';
  }
  return text;
}
