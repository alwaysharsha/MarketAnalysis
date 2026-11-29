// Recommended funds from MutualFunds/MutualFund_Report_Nov2026.html (Rev. 4). Update monthly with the report.
window.MarketAnalysis = window.MarketAnalysis || {};
MarketAnalysis.FUNDS = {
  asOf: '13 Nov 2026',
  source: '../MutualFunds/MutualFund_Report_Nov2026.html',
  metricsNote: 'Ratios over 3 years (fewer months for funds under 3 years) vs category TRI; risk-free 6.5%. Source: mfanalyser.com, AMFI NAVs to 11–12 Nov 2026.',
  categories: [
    {
      name: 'Large cap (value-style flexi cap)', sleeve: 'equity', overlap: 30.9,
      funds: [
        { name: 'HDFC Flexi Cap', role: 'Pick 1', match: /HDFC FLEXI ?CAP/, r1: 5.0, r3: 17.9, sd: 13.6, sortino: 1.24, alpha: 5.48, up: 100, down: 69,
          managers: 'Amit Ganatra (0.7 yrs, sole manager since ~Feb 2026)', mgrFlag: 'lead changed < 12 m', why: 'Best mix of alpha, Sortino and down capture; value/bank tilt. On watch: deploy by STP.' },
        { name: 'Parag Parikh Flexi Cap', role: 'Pick 2', match: /PARAG PARIKH FLEXI/, r1: 0.7, r3: 13.4, sd: 10.1, sortino: 1.09, alpha: 3.01, up: 73, down: 45,
          managers: 'Rajeev Thakkar (13.5), Raj Mehta (10.8), Rukun Tarachandani (4.5) + 3', mgrFlag: '', why: 'Lowest SD and down capture: the defensive anchor. Oct filing shows 13.3% cash.' },
      ],
    },
    {
      name: 'Mid cap', sleeve: 'equity', overlap: 22.2,
      funds: [
        { name: 'HSBC Midcap', role: 'Pick 1', match: /HSBC MID ?CAP/, r1: 17.4, r3: 22.5, sd: 20.4, sortino: 1.19, alpha: 5.80, up: 117, down: 96,
          managers: 'Cheenu Gupta (3.9), Dipan S. Parikh (0.2, ~Sep 2026)', mgrFlag: 'co-manager added last quarter', why: 'Momentum/growth; high alpha and up capture, worst rolling year −6%.' },
        { name: 'WhiteOak Capital Mid Cap', role: 'Pick 2', match: /WHITEOAK CAPITAL MID ?CAP/, r1: 9.7, r3: 21.3, sd: 17.0, sortino: 1.35, alpha: 5.31, up: 107, down: 88,
          managers: 'Piyush Baranwal (4.2), Ramesh Mantri (4.2), Trupti Agrawal (4.2) + 2', mgrFlag: '', why: 'Broad quality-growth; no rolling 1-year loss; max drawdown −19.3%.' },
      ],
    },
    {
      name: 'Small cap', sleeve: 'equity', overlap: 8.6,
      funds: [
        { name: 'Bandhan Small Cap', role: 'Pick 1', match: /BANDHAN SMALL ?CAP/, r1: 9.6, r3: 23.2, sd: 20.8, sortino: 1.38, alpha: 6.87, up: 108, down: 85,
          managers: 'Manish Gunwani (3.8), Kirthi Jain (3.4)', mgrFlag: '', why: 'Very broad (264 stocks); leads ≥3-year funds on alpha, Sortino and IR.' },
        { name: 'Motilal Oswal Small Cap', role: 'Pick 2', match: /MOTILAL OSWAL SMALL ?CAP/, r1: 20.2, r3: null, sd: 20.9, sortino: 1.22, alpha: 9.10, up: 110, down: 76,
          managers: 'Not verified — check the factsheet before the first SIP', mgrFlag: 'verify', why: 'Highest alpha, lowest down capture (2.9-year record). Fallback: Invesco India Small Cap.' },
      ],
    },
    {
      name: 'Gold', sleeve: 'gold', overlap: 100,
      funds: [
        { name: 'Nippon India ETF Gold BeES', role: 'Route 1 (demat)', match: /GOLDBEES|GOLD BEES|NIPPON INDIA ETF GOLD/, r1: null, r3: null, sd: null, sortino: null, alpha: null, up: null, down: null,
          managers: 'Vikram Dhawan (4.7)', mgrFlag: '', why: 'Lowest cost. All gold products hold the same metal: use one route.' },
        { name: 'UTI Gold ETF FoF', role: 'Route 2 (MF account)', match: /UTI GOLD/, r1: 16.4, r3: 31.3, sd: null, sortino: null, alpha: null, up: null, down: null,
          managers: 'Ayush Jain (4.0), Sharwan Kumar Goyal (4.0), Lokesh Kulthia (0.4)', mgrFlag: '', why: 'For SIP/STP from the MF account.' },
      ],
    },
    {
      name: 'International / US', sleeve: 'intl', overlap: 15,
      funds: [
        { name: 'Motilal Oswal S&P 500 Index', role: 'Pick 1', match: /MOTILAL OSWAL S&P 500/, r1: null, r3: null, sd: null, sortino: null, alpha: null, up: null, down: null,
          managers: 'Rakesh Shetty (3.9), Swapnil P Mayekar (1.0), Dishant Mehta (1.0)', mgrFlag: '', why: 'Broad US large cap (guidance prefers S&P 500 over Nasdaq today).' },
        { name: 'Invesco Global Equity Income FoF', role: 'Pick 2', match: /INVESCO.*GLOBAL EQUITY INCOME/, r1: 21.4, r3: 23.6, sd: null, sortino: null, alpha: null, up: null, down: null,
          managers: 'Sagar Gandhi (1.7)', mgrFlag: '', why: 'Global dividend/value; little Magnificent-7 exposure (overlap est. 10–20%).' },
      ],
    },
    {
      name: 'Multi asset (goals 3–5 years away)', sleeve: 'equity', overlap: 17.0,
      funds: [
        { name: 'WhiteOak Capital Multi Asset Allocation', role: 'Pick 1', match: /WHITEOAK CAPITAL MULTI ASSET/, r1: 8.8, r3: 16.7, sd: 5.5, sortino: 3.05, alpha: 7.69, up: 63, down: 0.7,
          managers: 'Piyush Baranwal (3.5), Ramesh Mantri (3.5) + 3', mgrFlag: '', why: 'Best Sortino, lowest SD; no rolling 1-year loss.' },
        { name: 'Nippon India Multi Asset Allocation', role: 'Pick 2', match: /NIPPON INDIA MULTI ASSET/, r1: 7.9, r3: 18.6, sd: 9.9, sortino: 1.89, alpha: 8.76, up: 87, down: 28,
          managers: 'Vikram Dhawan (6.2), Sushil Budhia (5.6), Vinay Sharma (0.8)', mgrFlag: '', why: 'Shallowest drawdown among leaders; holds gold and silver.' },
      ],
    },
    {
      name: 'Hybrid (goals 1–3 years away)', sleeve: 'equity', overlap: 33.6,
      funds: [
        { name: 'Bandhan Aggressive Hybrid', role: 'Pick 1', match: /BANDHAN AGGRESSIVE HYBRID/, r1: 9.3, r3: 16.4, sd: 12.9, sortino: 1.11, alpha: 5.74, up: 99, down: 64,
          managers: 'Harshal Joshi (5.3), Prateek Poddar (2.4)', mgrFlag: '', why: 'Best alpha, Sortino and IR of the measured hybrids.' },
        { name: 'ICICI Pru Aggressive Hybrid', role: 'Pick 2', match: /ICICI PRU.*(AGGRESSIVE HYBRID|EQUITY & DEBT|EQUITY AND DEBT)/, r1: 1.8, r3: 14.0, sd: 10.8, sortino: 1.04, alpha: 3.90, up: 88, down: 59,
          managers: 'Manish Banthia (13.1), Sankaran Naren (10.9) + 4', mgrFlag: '', why: 'Lowest volatility and down capture; 13.8-year record.' },
      ],
    },
  ],
  alternates: [
    { name: 'Invesco India Small Cap', match: /INVESCO INDIA SMALL ?CAP/, note: 'Small-cap alternate (Taher Badshah 8.1 yrs, stable)' },
    { name: 'HDFC Mid Cap', match: /HDFC MID ?CAP/, note: 'Mid-cap alternate (Chirag Setalvad 13.8 yrs)' },
    { name: 'Invesco India Mid Cap', match: /INVESCO INDIA MID ?CAP/, note: 'Mid-cap alternate' },
    { name: 'ICICI Pru Value Fund', match: /ICICI PRU.*VALUE/, note: 'Fallback for HDFC Flexi Cap' },
    { name: 'ICICI Pru Multi Asset', match: /ICICI PRU.*MULTI ASSET/, note: 'Multi-asset alternate' },
    { name: 'Invesco EQQQ Nasdaq-100 FoF', match: /NASDAQ/, note: 'Long-term US core once AI valuations cool' },
  ],
  exits: [
    { match: /AXIS SMALL ?CAP/, note: 'Run down: 3-year alpha 0.46, negative information ratio' },
    { match: /NIPPON INDIA LARGE ?CAP/, note: 'Switch to HDFC Flexi Cap: weaker on every parameter, higher overlap' },
    { match: /QUANT QUANTAMENTAL/, note: 'Exit: thematic' },
    { match: /DEFENCE/, note: 'Exit: thematic' },
    { match: /HELIOS FLEXI ?CAP/, note: 'Stop SIP; exit in Phase 2 (third flexi cap without a clear role)' },
    { match: /KOTAK LARGE (&|AND) MID/, note: 'Stop SIP; exit in Phase 2' },
  ],
  // Live TradingView widget tabs: [symbol, label]. Free widgets block NSE symbols, NASDAQ:NDX, TVC:MOVE and TVC:US10Y.
  marketTabs: [
    { title: 'India', symbols: [['BSE:SENSEX', 'Sensex'], ['BSE:NIFTYBEES', 'Nifty 50 (Nippon Nifty BeES ETF)'], ['BSE:BSE500', 'BSE 500'], ['AMEX:SMIN', 'MSCI India Small Cap ETF (US$)']] },
    { title: 'Global', symbols: [['FOREXCOM:SPXUSD', 'S&P 500'], ['FOREXCOM:NSXUSD', 'Nasdaq 100'], ['CAPITALCOM:VIX', 'VIX (US equity volatility)'], ['FRED:DGS10', 'US 10Y yield % (daily)']] },
    { title: 'Gold & FX', symbols: [['TVC:GOLDSILVER', 'Gold / Silver ratio'], ['TVC:GOLD', 'Gold'], ['TVC:SILVER', 'Silver'], ['FX_IDC:USDINR', 'USD/INR'], ['TVC:UKOIL', 'Brent crude']] },
  ],
  // Live sentiment gauges (both APIs allow browser requests). Colours follow each source's own gauge.
  sentiment: [
    { id: 'mmi', name: 'Market Mood Index (India)', url: 'https://www.tickertape.in/market-mood-index', api: 'https://api.tickertape.in/mmi/now',
      zones: [[30, 'Extreme Fear', '#1b9e4b'], [50, 'Fear', '#7cb342'], [70, 'Greed', '#f59e0b'], [101, 'Extreme Greed', '#dc2626']] },
    { id: 'fg', name: 'Fear & Greed (US)', url: 'https://feargreedtracker.com/fear-greed-index-stock-market', api: 'https://production.dataviz.cnn.io/index/fearandgreed/graphdata',
      zones: [[25, 'Extreme Fear', '#dc2626'], [45, 'Fear', '#f05454'], [55, 'Neutral', '#eab308'], [75, 'Greed', '#65a30d'], [101, 'Extreme Greed', '#16a34a']] },
  ],
  // MF report Section 9 model portfolio (% of the MF portfolio); every other fund gets 0%.
  model: [
    ['HDFC Flexi Cap', 11.67], ['Parag Parikh Flexi Cap', 11.67], ['HSBC Midcap', 11.67], ['WhiteOak Capital Mid Cap', 11.67],
    ['Bandhan Small Cap', 11.66], ['Motilal Oswal Small Cap', 11.66], ['Motilal Oswal S&P 500 Index', 9],
    ['Invesco Global Equity Income FoF', 6], ['UTI Gold ETF FoF', 15],
  ],
  indicators: [
    { name: 'Nifty 50 PE', value: '20.49', note: 'Fair band 18–23', url: 'https://www.niftyperatio.com/' },
    { name: 'Fed balance sheet YoY', value: '+2.7%', note: 'QE trigger ≥ +25%', url: 'https://fred.stlouisfed.org/series/WALCL' },
    { name: 'MOVE index', value: '98.8', note: 'Stress > 100, danger > 120 (not in free widgets)', url: 'https://www.cnbc.com/quotes/.MOVE' },
  ],
};
