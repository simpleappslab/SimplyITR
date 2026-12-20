# ITR filing assistant (AY 2026-27)

A Progressive Web App that prepares an Indian income tax return for FY 2025-26 / AY 2026-27.
Everything runs in the browser: uploaded files and figures never leave the device.

## What it does
1. Reads Form 16 PDFs (Part A + Part B, several employers, password-protected PDFs) with pdf.js.
2. Reads the pre-filled JSON and AIS JSON downloaded from the e-filing portal.
3. Asks eligibility questions and picks ITR-1 / ITR-2 (flags ITR-3 / ITR-4 cases).
4. Computes tax under both regimes (slabs, 87A rebate with marginal relief, surcharge, cess,
   111A / 112A capital gains, HRA, 80C/80D/80CCD/80GG etc., 234A / 234B / 234F).
5. Suggests savings: unclaimed deductions, regime choice, AIS mismatches, next-year planning.
6. Shows the filled ITR schedule by schedule, a review checklist, filing steps, JSON backup.
7. Library tab: searchable index of official Income Tax Department documents (forms, user manuals,
   AIS, e-verify, refunds, notices, circulars) and "My documents", a private locker that keeps the
   user's own tax files in this browser (IndexedDB).

8. Capital gains import: CAMS / KFintech / MF Central CAS PDF (FIFO lots, stamp duty, 31 Jan 2018
   grandfathering with an mfapi.in NAV lookup, fund category override) and broker tax P&L in Excel or
   CSV (Zerodha, Groww and others, auto-detected columns), with loss set-off and carry-forward.
9. Tools: updated return (ITR-U) calculator, next-year planner (advance tax, savings room), notice
   helper (reads section, DIN and amounts from the PDF) and a printable CA review pack.
10. Dashboard with progress, live return summary, sidebar on desktop and tab bar on mobile.

## Why files instead of live MF / CAMS / KFintech / MF Central / ITD connections
MF Central stopped sharing investor data with third-party apps in September 2025 at AMFI's request;
CAMS, KFintech and the income-tax portal give API access only to registered intermediaries (ERIs,
distributors, account-aggregator FIUs). The statements users download themselves carry the same data.

## Why there is no direct portal login
The income-tax portal gives API access only to registered e-Return Intermediaries (ERIs).
Users download the AIS and pre-filled JSON themselves (the app shows the steps) and drop them in.

## Run locally
    cd public && python3 -m http.server 8080   # open http://localhost:8080

## Host
`public/` is a static site. Deploy it to any HTTPS host (GitHub Pages, Netlify, Cloudflare Pages,
Vercel). HTTPS is needed for the service worker / install prompt.

## Tests
    npm install && npm test            # tax engine, Form 16 parser, AIS parser
    node tests/e2e.mjs /tmp/shots      # browser run-through with Playwright

## Limits
- Interest u/s 234C is not computed (the portal computes it).
- The JSON export is the app's own format, not the department's offline-utility schema.
- Form 16 and AIS layouts vary; every extracted figure is shown for review and can be edited.
