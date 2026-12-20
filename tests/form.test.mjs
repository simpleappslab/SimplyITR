/* The form chooser decides which ITR a return must go on. Its failure mode is
   silent — the wrong form still computes a number — so it is pinned here. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ITR = require('../public/itr.js');

const answers = (o = {}) => ({
  hasSalary: true, numHouseProperties: '1', hasCapitalGains: false,
  hasVDA: false, hasBusiness: false, hasFnO: false, isPartnerInFirm: false,
  hasOtherSources: true, hasLottery: false, agriIncomeOver5000: false,
  totalIncomeOver50L: false, isDirector: false, holdsUnlistedShares: false,
  hasForeignAssets: false, hasForeignIncome: false, hasBroughtForwardLoss: false,
  isAudit: false, residentialStatus: 'ROR', ...o,
});

test('salary and one property stays on ITR-1', () => {
  assert.equal(ITR.determineForm(answers()).form, 'ITR-1');
});

test('any capital gain forces ITR-2', () => {
  assert.equal(ITR.determineForm(answers({ hasCapitalGains: true })).form, 'ITR-2');
});

test('business income forces ITR-3', () => {
  assert.equal(ITR.determineForm(answers({ hasBusiness: true, hasFnO: true })).form, 'ITR-3');
});

test('foreign assets rule out ITR-1', () => {
  assert.notEqual(ITR.determineForm(answers({ hasForeignAssets: true })).form, 'ITR-1');
});

test('income over 50 lakh rules out ITR-1', () => {
  assert.notEqual(ITR.determineForm(answers({ totalIncomeOver50L: true })).form, 'ITR-1');
});

test('every question carries a chip label for the stage recap', () => {
  const missing = ITR.QUESTIONS.filter(q => !q.chip).map(q => q.id);
  assert.deepEqual(missing, [], 'questions without a chip label: ' + missing.join(', '));
});
