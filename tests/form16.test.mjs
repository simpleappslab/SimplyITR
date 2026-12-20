import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { extractPdfText, parseForm16Text } from '../public/js/form16.js';

test('parses synthetic Form 16', async () => {
  const data = new Uint8Array(readFileSync(new URL('./fixtures/form16-sample.pdf', import.meta.url)));
  const text = await extractPdfText(pdfjs, data);
  const r = parseForm16Text(text);
  console.log(JSON.stringify(r, null, 1));
  assert.equal(r.tan, 'BLRA12345C');
  assert.equal(r.employeePan, 'ABCPK1234F');
  assert.equal(r.assessmentYear, '2026-27');
  assert.equal(r.regime, 'new');
  assert.equal(r.fields.s17_1, 1750000);
  assert.equal(r.fields.s17_2, 50000);
  assert.equal(r.fields.tds, 108000);
  assert.equal(r.fields.stdDed, 75000);
  assert.equal(r.fields.ccd2, 70000);
  assert.equal(r.fields.c80, 0);
  assert.equal(r.fields.totalIncome, 1655000);
  assert.match(r.employer, /ACME/);
});
