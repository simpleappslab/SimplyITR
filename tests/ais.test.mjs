import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parsePortalJson } from '../public/js/ais.js';
const load = (f) => JSON.parse(readFileSync(new URL('./fixtures/' + f, import.meta.url)));
test('prefill json', () => {
  const r = parsePortalJson(load('prefill-sample.json'));
  assert.equal(r.pan, 'ABCPK1234F'); assert.equal(r.name, 'RAVI KUMAR');
  assert.equal(r.tdsSalary, 108000); assert.equal(r.salary, 1800000); assert.equal(r.tdsOther, 4200);
  assert.equal(r.banks[0].ifsc, 'HDFC0000001'); assert.equal(r.employers[0].tan, 'BLRA12345C');
});
test('ais json', () => {
  const r = parsePortalJson(load('ais-sample.json'));
  assert.equal(r.savingsInterest, 8450); assert.equal(r.fdInterest, 42000); assert.equal(r.dividend, 3200);
  assert.equal(r.securitiesSale, 250000); assert.equal(r.salary, 1800000); assert.equal(r.tdsSalary, 108000); assert.equal(r.tdsOther, 4200);
});
