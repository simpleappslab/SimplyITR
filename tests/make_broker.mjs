// Writes a synthetic Zerodha-style tax P&L workbook (fictional data).
import { createRequire } from 'node:module';
const XLSX = createRequire(import.meta.url)('xlsx');
const wb = XLSX.utils.book_new();
const eq = [
  ['Client ID', 'AB1234'], [], ['Tradewise Exits from 2025-04-01 to 2026-03-31'], [],
  ['Symbol', 'ISIN', 'Entry Date', 'Exit Date', 'Quantity', 'Buy Value', 'Sell Value', 'Profit', 'Period of Holding', 'Fair Market Value', 'Taxable Profit', 'Turnover'],
  ['INFY', 'INE009A01021', '2024-01-10', '2025-06-12', 10, 15000, 16000, 1000, 519, '', 1000, ''],
  ['TCS', 'INE467B01029', '2025-05-02', '2025-11-20', 5, 18000, 16500, -1500, 202, '', -1500, ''],
  ['HDFCBANK', 'INE040A01034', '2016-12-01', '2025-09-01', 20, 12000, 36000, 24000, 3196, 18000, 18000, ''],
  ['ITC', 'INE154A01025', '2024-12-15', '2026-01-05', 100, 47000, 41000, -6000, 386, '', -6000, ''],
];
XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(eq), 'Equity');
XLSX.writeFile(wb, new URL('./fixtures/broker-pnl-sample.xlsx', import.meta.url).pathname);
