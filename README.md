# ITR Assistant

[Live](https://simpleappslab.github.io/SimplyITR/) · nothing you upload leaves your device.

An offline-first assistant for filing an Indian income-tax return. Everything runs in the
browser: no server, no account, no upload. Documents are parsed on the device and the draft
lives in that browser's local storage.

**Seven palettes**, switchable from the header and remembered in the browser. Porcelain & Ink
is the default; Obsidian & Brass, Navy & Cream, Teal & Sand, Ivory Press, Graphite and
Oxblood & Slate are the others. Each has a light and a dark mode, or follows the device.

Each palette is generated in `themes.js` from a twelve-value seed. Washes, borders and label
inks are *computed* rather than hand-picked: a label colour is pushed toward ink or paper until
it clears 4.5:1 against the surface it actually sits on. All fourteen theme-and-mode
combinations are verified against seventeen contrast pairs, so adding a palette means adding a
seed and running the check, not auditing it by eye.

## How it is shaped

**The readiness board is home.** You land there, and you return there at the end of every
area. Each card shows a completion ring, what is in that area, and chips naming anything
outstanding. A panel lists what is blocking the filing, and the dependency chain is drawn
across the bottom.

**A chevron path carries you through each area.** Four states — done, here, next, later —
told apart by fill as well as colour, with the current stage widest. Under it a dot row gives
your position within the stage and an estimate of what is left. On a phone the chevrons are
replaced by a bar and "Stage 3 of 7" — a progress indicator that scrolls sideways is worse
than none.

**Each stage shows what it already knows.** Under the question, every answer given so far in
that stage sits as a ticked chip — "Salary ₹36,00,000", "House property 1 property,
self-occupied". Click one to go back to it. Where a figure is known the yes/no that opened it
drops out, so the row stays short.

**Questions come one at a time**, with a panel beside them that reacts to the answer. Say no
to capital gains when your AIS reports securities sold, and it turns amber and tells you so
before you commit.

**Nothing advances on an unmet dependency.** Continue is disabled and states what is missing:
"Enter a valid PAN to continue", "3 holdings still need a 31-Jan-2018 price". The board shows
the same blockers from the outside.

## What it does

1. Reads Form 16 (password-protected PDFs too), AIS, TIS and 26AS on the device.
2. Imports P&L from broker and RTA statements — CSV, Excel or PDF, with section-aware parsing
   for Tax P&L files that split equity, intraday and F&O into separate blocks. Every file is
   checked against the year you are filing.
3. Matches lots FIFO, applies holding periods, the 23-Jul-2024 split and s.112A grandfathering
   against the 31-Jan-2018 fair market value, and separates speculative and F&O business income.
4. Picks the ITR form from a 24-question rule set and names the schedules you must still fill.
5. Computes both regimes: slabs, 87A rebate with marginal relief, surcharge with its own
   marginal relief and the 15% special-rate cap, cess, 234A/B/C.
6. Suggests where to save, quantified at your marginal rate.
7. Checks the return against AIS and 26AS, then exports a portal-ready JSON and a computation
   sheet.

## What it cannot do

- **Fetch AIS or 26AS automatically.** No public API exists; only registered e-Return
  Intermediaries get one.
- **Connect to a broker, AMC or registrar.** Deliberately not attempted.
- **File the return.** Submission and e-verification happen on incometax.gov.in.
- **Fill every schedule.** AL, FA, FSI, TR and CFL are not generated, and Schedule CG carries
  totals but not scrip-wise rows.

## Running it

Everything under `public/` is the app; there is no build step. A landing page that
explains the app lives at `public/welcome/` and is served at `/welcome/`; it links into the app at `../`. Any static host will
do, and HTTPS or localhost is needed for the service worker and the install prompt.

```
npm run serve      # http://localhost:8080
npm test           # 54 tests: engines, form chooser, review fixes, every palette, landing page
```

Pushing to `main` runs the tests and, if they pass, deploys `public/` to GitHub Pages.

## Files

| File | What it is |
|---|---|
| `themes.js` | Seven palettes, generated from seeds with contrast solved. |
| `tokens.css` | Fallback tokens, used before the theme engine runs. |
| `public/package.json` | One line, scoping this folder to CommonJS so the tests can require the same engine files the browser loads. |
| `tax.js` | Tax engine. Pure functions, runs in Node. 26 assertions. |
| `gains.js` | FIFO matching, grandfathering, F&O turnover. 50 assertions. |
| `statements.js` | Statement importers: sections, synonyms, periods, manual mapping. |
| `parse.js` | Form 16 / AIS / 26AS parsers and PDF table extraction. |
| `itr.js` | Form determination, questionnaire, savings advisor. |
| `export.js` | ITR JSON builders. |
| `app.js` | Board, chevron path, panels, gating. |
| `welcome/index.html` | Landing page. One file, no scripts or web fonts, and nothing loaded from other sites. |

`npm test`

## Statutory basis

AY 2026-27 (FY 2025-26) and AY 2027-28 (FY 2026-27): same new-regime slabs, ₹75,000 standard
deduction, ₹60,000 rebate u/s 87A up to ₹12 lakh, 25% surcharge cap. Capital gains follow the
Finance (No. 2) Act 2024 cut-off of 23 July 2024.

Verify against the ITD utility before filing. A calculation tool, not tax advice.


## Tests

`npm test` runs 54 tests under `tests/`:

- **engines.test.mjs** runs the two assertion suites (`tax-suite.cjs`, `gains-suite.cjs`)
  and fails if either reports a failure or shrinks. 76 assertions between them, checked
  against published worked examples.
- **form.test.mjs** pins the ITR form chooser, whose failure mode is silent: the wrong
  form still produces a number.
- **fixes.test.mjs** pins the fourteen bugs found in the December 2026 review, one
  test each: VDA tax, loss set-off, regime and residency rules, due dates, 234B, FIFO charges.
- **themes.test.mjs** asserts fifteen contrast pairs across all seven palettes in both
  modes. Adding a palette means adding a seed and running this, not auditing by eye.
- **landing.test.mjs** checks that the landing page loads nothing from another site and
  that its links into the app resolve.

## Licence

MIT.
