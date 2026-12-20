/* Enhancement 5: importing the portal's pre-filled data JSON.
   The department does not publish this file as a stable spec, so the reader
   is tested on both key styles it has been seen in: camelCase, and the
   PascalCase of the ITR schema itself. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const P = require('../public/parse.js');
const fx = (f) => JSON.parse(readFileSync(new URL('./fixtures/' + f, import.meta.url), 'utf8'));

test('recognises pre-filled data, and not AIS or a saved draft', () => {
  assert.equal(P.looksLikePrefill(fx('prefill-camel.json')), true);
  assert.equal(P.looksLikePrefill(fx('prefill-schema.json')), true);
  assert.equal(P.looksLikePrefill({ assessmentYear:'2026-27', personal:{ pan:'X' }, taxesPaid:{} }), false);
  assert.equal(P.looksLikePrefill({ annualInformation:[{ infoDescription:'Interest from deposit', infoValue:1000 }] }), false);
});

test('camelCase file: personal details, refund bank, TDS per employer, challans, interest', () => {
  const r = P.parsePrefillJson(fx('prefill-camel.json'), 2025);
  assert.equal(r.personal.name, 'RAVI SHANKAR KUMAR');
  assert.equal(r.personal.pan, 'ABCPK1234F');          // not the employer's PAN
  assert.equal(r.personal.dob, '1990-05-14');
  assert.equal(r.personal.city, 'Bengaluru');
  assert.equal(r.personal.stateCode, '14');
  assert.equal(r.personal.pincode, '560001');
  assert.equal(r.personal.mobile, '9999999999');
  assert.equal(r.banks.length, 2);
  assert.equal(r.banks.find((b) => b.refund).ifsc, 'HDFC0000001');
  assert.equal(r.employers.length, 2);
  assert.equal(r.tdsSalary, 120000);
  assert.equal(r.tdsOther, 4200);
  // paid before 1 April 2026 counts as advance tax for FY 2025-26, after it as self-assessment
  assert.equal(r.advanceTax, 15000);
  assert.equal(r.selfAssessmentTax, 3000);
  assert.deepEqual(r.otherSources, { savingsInterest:8200, depositInterest:42000, dividend:3500, familyPension:0, other:0 });
});

test('ITR-schema file: PascalCase keys, DD/MM/YYYY date, TCS and assessment year', () => {
  const r = P.parsePrefillJson(fx('prefill-schema.json'), 2025);
  assert.equal(r.personal.name, 'ASHA RAO');
  assert.equal(r.personal.dob, '1988-05-14');
  assert.equal(r.personal.mobile, '9876543210');
  assert.equal(r.tdsSalary, 31200);
  assert.equal(r.tcs, 5000);
  assert.equal(r.banks[0].ifsc, 'SBIN0001234');
  assert.equal(r.assessmentYear, '2026-27');
});
