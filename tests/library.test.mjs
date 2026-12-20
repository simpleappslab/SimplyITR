import test from 'node:test';
import assert from 'node:assert/strict';
import { OFFICIAL, searchOfficial, guessKind, filterLocker, webSearchUrl } from '../public/js/library.js';

test('every official link is on a department domain', () => {
  for (const d of OFFICIAL) assert.match(new URL(d.url).hostname, /(^|\.)incometax(india)?\.gov\.in$/, d.url);
});
test('search matches all terms across title, description and tags', () => {
  assert.ok(searchOfficial('refund').some((d) => d.title === 'Check refund status'));
  assert.equal(searchOfficial('refund status manual').length, 1);
  assert.equal(searchOfficial('', 'regime').length, 3);
  assert.equal(searchOfficial('zzz').length, 0);
});
test('guesses document type from file name', () => {
  assert.equal(guessKind('Form16_PartB.pdf'), 'Form 16');
  assert.equal(guessKind('ABCDE1234F_26AS.pdf'), 'Form 26AS');
  assert.equal(guessKind('AIS_2025.json'), 'AIS / TIS');
  assert.equal(guessKind('ITR-V_ack.pdf'), 'Filed ITR / ITR-V');
  assert.equal(guessKind('holiday.jpg'), 'Other');
});
test('locker filter and web search url', () => {
  const list = [{ name: 'a.pdf', kind: 'Form 16', fy: '2025-26', note: 'Acme' }, { name: 'b.json', kind: 'AIS / TIS', fy: '2024-25', note: '' }];
  assert.equal(filterLocker(list, 'acme').length, 1);
  assert.equal(filterLocker(list, '', 'AIS / TIS').length, 1);
  assert.match(webSearchUrl('form 16'), /site%3Aincometax\.gov\.in/);
});
