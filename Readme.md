# Financial eco system

Personal analysis of stocks, mutual funds and financial planning, built so it can later be hosted as a public website where anyone can upload their own data.

## Quick start

1. Open [app/index.html](app/index.html) in a browser (no install or build step).
2. Click **Load sample data**, or upload your Zerodha CSVs with **Upload CSV**.
3. Use the tabs: Charts · Fund analysis · MF portfolio · Stocks portfolio · Financial planning · Data & settings.

Your data is saved automatically **in this browser only** (IndexedDB). Use **Download backup** to move it to another device and **Restore backup** there, or link a sync file in your own cloud folder (Data & settings). The holdings and trades CSVs can be edited in Excel and uploaded again.

## Page layout

Refer [PageLayout.md](PageLayout.md). Implemented as:

| Area | What it shows |
| --- | --- |
| Top band | Portfolio value, invested, P&L; Equity / Debt-Liquid / Gold-Silver / International % with target markers and the ₹ gap to target |
| Advisor (default tab) | Market conditions (Nifty PE, Fed balance sheet, MOVE, live Market Mood Index and Fear & Greed) turned into a stance and "what to do"; asset-allocation actions; **one plan across stocks and MFs** (money freed by exits/trims → underweight gold / international sleeves, rest to the model equity funds, paced by the stance); MF recommendations (KEEP / START / STOP SIP / TRIM / EXIT, from the MF report); rule-based stock recommendations on current holdings (concentration, tiny positions, big losers/winners vs sentiment, duplicate and thematic ETFs) |
| Charts | Allocation, current vs target, top holdings, P&L by holding, stock sectors, tax status (free to sell vs locked by short-term tax or exit load), live Market Mood Index (Tickertape) and Fear & Greed (CNN) in their own colour zones, live TradingView market widget (Nifty 50 via the Nifty BeES ETF on BSE, Sensex, S&P 500, Nasdaq 100, VIX, US 10Y, gold, USD/INR), links to PE / Fed / MOVE |
| Fund analysis | Recommended funds per category from the MF report (ratios, overlap %, fund managers with recent changes highlighted), which ones you hold, and your funds that are not on the list (thematic ones flagged) |
| MF portfolio / Stocks portfolio | Holdings with lot-wise purchase dates, editable asset class, tax class, exit load and target %; **Apply MF report model targets** (adds recommended funds you don't hold yet as *planned* funds with 0 units; they stay until real units are uploaded); SIPs and STPs (MF tab); tax- and exit-load-aware rebalancing; SIP split with change vs current SIPs; LTCG/loss harvesting ideas; gains already booked this FY |
| Financial planning | The retirement calculator ([FinancialPlanning](FinancialPlanning/Readme.md)), with a button to use the portfolio value as the current corpus |
| Data & settings | Upload help, sample files, backup/restore, sync file, AMFI NAV refresh, CSV downloads, clear data, target allocation, your decisions, tax settings, upload history and data warnings |

## Data and privacy

- No server: files are read in the browser and stored in IndexedDB (database `hmsPortfolio`; older `localStorage` data under `hmsPortfolio.v1` is moved over automatically, and `localStorage` is the fallback). Nothing is uploaded anywhere. The only outside requests are the chart/Excel libraries (jsDelivr), the TradingView widget, the mood-index readings (Tickertape; goodreturns.in as a fallback when Tickertape fails; CNN) and AMFI's daily NAV file, none of which receive your data.
- **Sync file (Chrome/Edge):** Data & settings → *Create sync file* inside a OneDrive / Google Drive / Dropbox folder. Every change is written to it; on another computer choose *Open existing sync file*. The newer copy wins. Other browsers use Download / Restore backup.
- **AMFI refresh:** updates each fund's NAV and its official SEBI category (matched by ISIN) from amfiindia.com; the category improves auto-classification.
- Free TradingView widgets can't show NSE symbols, `NASDAQ:NDX`, `TVC:MOVE` or `TVC:US10Y`; the widget uses `BSE:NIFTYBEES`, `FOREXCOM:NSXUSD`, `CAPITALCOM:VIX` and `FRED:DGS10` instead (edit `marketTabs` in `funds-data.js`).
- Moving devices: **Download backup** (.json) → **Restore backup** on the other device.
- Editing: download the holdings CSV (includes your targets, asset/tax class and exit loads) or trades CSV, edit, and upload again.
- Clearing browser data deletes the saved portfolio, so keep a backup.

## Supported uploads

| File | Where to get it | Used for |
| --- | --- | --- |
| Console holdings Excel (`holdings-XXXX.xlsx`) | Console → Portfolio → Holdings → Download | Uploaded as is: Equity and Mutual Funds sheets are read (Combined is skipped); MF category (e.g. "Equity - Sectoral/Thematic") improves classification |
| Console equity holdings | Console → Portfolio → Holdings → Download | Current units, average price, last close, sector |
| Console MF holdings | Console → Portfolio → Holdings (Mutual funds) → Download | Current units, average NAV, NAV |
| Tradebook (equity and MF) | Console → Reports → Tradebook, one file per FY | Purchase dates → FIFO lots → exact tax and exit loads; gains already booked this FY |
| Kite holdings CSV | Kite → Holdings → Download | Basic holdings |
| Other-platform MF CSV | Fill in `samples/other-mf-holdings-template.csv` (Platform, Fund, ISIN, Category, Units, Average NAV, Current NAV) from Groww, the AMC or your CAMS/KFintech CAS | Funds held outside Zerodha; each platform is kept separately and tagged in the MF table |
| SIP / STP CSV | Coin has no export: fill in `samples/sip-stp-template.csv` from Coin → SIPs (STPs show under the source fund as "This SWP is part of STP"), or add them in the MF portfolio tab | Current SIP/STP per fund, monthly equivalent (weekly/15-day converted), stop/start/change vs the target SIP split, months left in STP source funds |
| App holdings / trades CSV | Downloaded from this app | Re-upload after editing |

Holdings uploads replace the previous snapshot for that type (stocks or MFs) **and platform** (Zerodha files never touch funds uploaded from another platform, and vice versa). Tradebook uploads are merged and duplicate trades skipped. A SIP/STP upload replaces the previous list. Header rows above the table are skipped automatically. Importing your own files removes the sample portfolio first (sample trades use real stock ISINs).

**The holdings file is the source of truth.** ETFs in the stock account other than gold and silver are treated as short-term trading positions and left out of every total, chart, allocation and recommendation (listed in a note; switch off in Data & settings → Target allocation). Tax, exit loads and tradebooks are off by default (Data & settings → *Show tax, exit loads and tradebook options*); the app then works from current holdings only and focuses on allocation, market conditions and recommendations. With tax on, only holdings are used by default: units, average cost and, for stocks, the long-term / short-term split from Console's *Quantity Long Term* column (a sale uses long-term units first, as the tax rules require). Console's MF holdings have no such split, so MF units are treated as long-term and outside the exit load. Gains already booked this FY are entered in Data & settings ("Exemption already used elsewhere").

Optional (Data & settings → *Use uploaded tradebooks*): tradebooks (and a manual CSV with the same `symbol,trade_date,trade_type,quantity,price` columns for IPOs, bonuses, splits and demergers) date each purchase as FIFO lots, giving exact exit loads, "long-term from" dates and gains booked this FY. Trades are matched by ISIN, then by symbol. Units the tradebooks don't explain are placed by a per-portfolio setting: *bought after the last tradebook* (short-term; default when the latest tradebook ends more than 14 days ago) or *bought before the first one* (long-term). Likely bonuses/splits are flagged. F&O, currency and commodity trades are skipped.

Sample files (made-up portfolio in Zerodha's column format) are in [samples/](samples). The ISINs of the sample mutual funds are placeholders. After changing a sample, run `tools/build-samples.ps1` to refresh `app/js/samples.js` (used by **Load sample data**, which also works when the page is opened from disk).

## Rebalancing, tax and exit load

- **Sales follow FIFO** (oldest units first), as Indian tax rules require for demat shares and MF units.
- **Holding periods:** equity shares, equity MFs and arbitrage funds are long-term after 12 months. Listed non-equity ETFs (e.g. Gold BeES) also use 12 months. Gold, silver and international FoFs use 24 months. Debt MFs bought from 1 Apr 2023 are always taxed at the slab rate.
- **Rates (FY 2026-27 defaults, editable):** equity STCG 20%, LTCG 12.5% above ₹1.25 L a year; other LTCG 12.5%; short-term non-equity at your slab; 4% cess. Surcharge and pre-2018 grandfathering are not modelled.
- **Loss set-off:** short-term losses offset any gain; long-term losses only long-term gains. Gains already booked this FY (from the tradebook) and exemption used elsewhere are counted, so the tax shown is the *extra* tax from the rebalance.
- **Exit load:** not available in Zerodha files. Defaults are typical (equity/international MF 1% within 365 days, gold FoF 1% within 15 days, arbitrage 0.25% within 30 days). Edit per fund from its factsheet. The load is deducted from the sale value before computing the gain.
- **Order of preference:** new money and SIP redirection (catch-up SIP split) first, then sales. Optionally defer units that are short-term or inside the exit-load period; the date they become free is shown.
- **Harvesting ideas:** equity LTCG that can be booked within the remaining exemption, and holdings at a loss.

## Project structure

```
app/                 Website (static)
  index.html
  css/app.css
  js/util.js         Formatting, CSV parse/write, dates
  js/store.js        Saved state (IndexedDB), backup/restore, sync file
  js/importers.js    Zerodha / Kite / other-platform / app CSV detection and parsing
  js/engine.js       Classification, FIFO lots, tax, XIRR, rebalancing, harvesting
  js/amfi.js         NAV and SEBI category refresh from AMFI
  js/cas.js          CAMS / KFintech CAS PDF reader
  js/advisor.js      Market stance and recommendations
  js/funds-data.js   Recommended funds (from the MF report; update monthly)
  js/samples.js      Generated from samples/*.csv
  js/ui.js           Tabs, tables, charts
samples/             Sample Zerodha CSVs
tools/               build-samples.ps1
index.html           Redirects to app/ (site root on GitHub Pages)
.github/workflows/   pages.yml publishes app/, FinancialPlanning/, MutualFunds/*.html, samples/ only
Holdings/            Your own files; git-ignored and never published
FinancialPlanning/   Retirement calculator (embedded in the app)
MutualFunds/         Monthly MF analysis report and guidance
Stocks/              Stock notes and sentiment links
```

## Plan

### Done (v1)

1. App shell with the top band and tabs per PageLayout.md.
2. Browser storage, backup/restore, holdings and trades CSV download and re-upload.
3. Zerodha Console holdings (equity, MF), tradebook and Kite holdings parsers with header auto-detection; sample files.
4. Asset-class and tax-class classification with per-holding overrides.
5. FIFO lots, gains booked this FY, tax estimate with loss set-off and the ₹1.25 L exemption, exit loads.
6. Rebalancing per portfolio with targets, new money, deferral of locked units, trade list CSV, SIP split, harvesting ideas.
7. Fund analysis tab from the MF report; charts tab with live market widget.
8. Retirement calculator embedded with corpus prefill.

### Done (v2)

1. GitHub Pages workflow (`.github/workflows/pages.yml`); `Holdings/` is git-ignored and excluded from the published site. To go live: `git init`, push to GitHub, then Settings → Pages → Source: *GitHub Actions*.
2. One plan across stocks and MFs at asset-class level (Advisor tab).
3. Other-platform MF holdings upload (CSV template, per-platform replace).
4. AMFI scheme category and NAV refresh by ISIN.
5. XIRR per holding from the tradebooks (only when every unit is dated).
6. Sync file in the user's own cloud folder.
7. Storage moved to IndexedDB with automatic migration.
8. CAMS / KFintech detailed CAS PDF upload (read in the browser with pdf.js; password asked, never stored; funds already in the Zerodha holdings are skipped). Built from the published CAS layout and checked on synthetic text only; NSDL/CDSL demat CAS is not supported.
9. Portfolio-level XIRR of current holdings (MF / Stocks tabs, when tradebooks are on and every unit is dated).
10. Import SIP/STP CSV and template download inside the SIPs and STPs section.

### Open

1. Exit-load table: no free machine-readable source exists; category defaults plus per-fund edits remain.
2. Verify the CAS PDF reader on a real statement.

## Financial Planning

See [FinancialPlanning/Readme.md](FinancialPlanning/Readme.md).

## Mutual Funds

See [MutualFunds/MutualFund.md](MutualFunds/MutualFund.md) and the monthly report.

## Stocks

See [Stocks/Readme.md](Stocks/Readme.md).

## Exceptions
- Quant Quantamental fund has decent returns, will keep that for a while.

## Decisions
- Continue with Helios Flexi cap instead of HDFC Flexi cap as the overlap with Parag Parikh Flexi cap the fund overlap is low.
- In Stocks exclude the ETFs (Excluding the GOLDCASE and SILVERCASE ETFs)

These are applied in the app under Data & settings → **Your decisions** (keep list, swap list, ETFs to include) and override the MF report everywhere (Advisor, Fund analysis, SIP/STP assessments, model targets).
