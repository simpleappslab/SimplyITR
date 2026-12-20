import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { extractPdfText } from '../public/js/form16.js';
import { parseCas, fifoGains, summarise, classifyScheme, heldLong, parseBrokerSheet, tradesToRows, parseCsv, isoDate } from '../public/js/capgains.js';

test('classifies schemes', () => {
  assert.equal(classifyScheme('HDFC Flexi Cap Fund - Direct Growth'), 'equity');
  assert.equal(classifyScheme('Parag Parikh ELSS Tax Saver Fund'), 'equity');
  assert.equal(classifyScheme('UTI Nifty 50 Index Fund'), 'equity');
  assert.equal(classifyScheme('ICICI Prudential Liquid Fund'), 'debt');
  assert.equal(classifyScheme('SBI Magnum Gilt Fund'), 'debt');
  assert.equal(classifyScheme('Nippon India Gold Savings Fund'), 'other');
  assert.equal(classifyScheme('Motilal Oswal Nasdaq 100 Fund of Fund'), 'other');
  assert.equal(classifyScheme('Kotak Equity Arbitrage Fund'), 'equity');
});
test('holding period is strictly more than N months', () => {
  assert.equal(heldLong('2024-04-01', '2025-04-01', 12), false);
  assert.equal(heldLong('2024-04-01', '2025-04-02', 12), true);
  assert.equal(heldLong('2024-04-20', '2025-04-15', 12), false);
  assert.equal(isoDate('05-Nov-2025'), '2025-11-05');
});
test('parses a CAS PDF and computes FIFO gains with grandfathering', async () => {
  const data = new Uint8Array(readFileSync(new URL('./fixtures/cas-sample.pdf', import.meta.url)));
  const cas = parseCas(await extractPdfText(pdfjs, data, 'ABCDE1234F'));
  assert.equal(cas.investor.pan, 'ABCDE1234F');
  assert.equal(cas.schemes.length, 2);
  assert.deepEqual(cas.warnings, []);
  const [eq, liquid] = cas.schemes;
  assert.equal(eq.isin, 'INF179K01UT0'); assert.equal(eq.type, 'equity'); assert.equal(eq.rta, 'CAMS');
  const rows = cas.schemes.flatMap((s) => fifoGains(s, { fmv: { INF179K01UT0: 600 } }));
  assert.equal(rows.length, 4);
  assert.equal(Math.round(rows[0].costForTax), 60000); // FMV 600 > cost 500, sale 1800
  assert.equal(Math.round(rows[1].gain), 0); // FMV 600, sale 550: cost = 550
  assert.equal(rows[2].bucket, 'ltcg112A'); // bought Jun 2024, sold Feb 2026
  assert.equal(rows[3].bucket, 'stcgOther'); // debt fund bought after 1 Apr 2023: always short-term
  const s = summarise(rows);
  assert.equal(s.fields.ltcg112A, 97665);
  assert.equal(s.fields.stcgOther, 30000);
  assert.ok(liquid.txns.length === 2);
});
test('set-off: short-term loss absorbs gains, long-term loss only long-term', () => {
  const s = summarise([{ bucket: 'stcg111A', gain: -10000 }, { bucket: 'stcgOther', gain: 4000 }, { bucket: 'ltcg112A', gain: 20000 }, { bucket: 'ltcgOther', gain: -30000 }]);
  assert.equal(s.fields.stcgOther, 0);
  assert.equal(s.fields.ltcg112A, 0);
  assert.equal(s.carryForward.shortTerm, 6000);
  assert.equal(s.carryForward.longTerm, 10000);
});
test('reads a broker tax P&L workbook', () => {
  const XLSX = createRequire(import.meta.url)('xlsx');
  const wb = XLSX.read(readFileSync(new URL('./fixtures/broker-pnl-sample.xlsx', import.meta.url)));
  const rows = XLSX.utils.sheet_to_json(wb.Sheets.Equity, { header: 1, raw: true, defval: '' });
  const { trades } = parseBrokerSheet(rows, { sheetName: 'Equity' });
  assert.equal(trades.length, 4);
  const r = tradesToRows(trades);
  assert.deepEqual(r.map((x) => x.bucket), ['ltcg112A', 'stcg111A', 'ltcg112A', 'ltcg112A']);
  assert.equal(r[2].costForTax, 18000); // grandfathered FMV
  const s = summarise(r);
  assert.equal(s.fields.ltcg112A, 1000 + 18000 - 6000 - 1500);
});
test('reads a CSV', () => {
  const rows = parseCsv('Stock name,ISIN,Quantity,Buy date,Buy value,Sell date,Sell value\n"ABC, Ltd",INE000000001,2,01-02-2025,100,03-03-2026,150\n');
  const { trades } = parseBrokerSheet(rows);
  assert.equal(trades[0].name, 'ABC, Ltd');
  assert.equal(tradesToRows(trades)[0].bucket, 'ltcg112A');
});
