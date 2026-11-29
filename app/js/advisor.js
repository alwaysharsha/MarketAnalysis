window.MarketAnalysis = window.MarketAnalysis || {};
(function (H) {
  const U = H.util;

  // Stock-account ETFs and listed products by role; anything else is treated as a direct stock.
  const ETF_RULES = [
    { kind: 'gold', rx: /GOLD/ },
    { kind: 'silver', rx: /SILVER/ },
    { kind: 'cash', rx: /LIQUID|OVERNIGHT|GILT|BOND|SDL/ },
    { kind: 'intl', rx: /MAFANG|HNGSNG|MAHKTECH|MON100|MASPTOP|NASDAQ|S&P|HANGSENG|FANG|NYSE/ },
    { kind: 'broad', rx: /NIFTY|SETFNIF|SENSEX|BSE500|TOP\d|NV20|NEXT50|JUNIOR|MID|SML|SMALL|QUAL|LOWVOL|ALPHA|MOMENTUM|VALUE|DIVOPP|EQUAL|MULTICAP|LARGE/ },
    { kind: 'theme', rx: /.*/ },
  ];
  const KIND_LABEL = { gold: 'Gold ETF', silver: 'Silver ETF', cash: 'Liquid / debt ETF', intl: 'International ETF', broad: 'Broad / factor index ETF', theme: 'Sector / thematic ETF', stock: 'Direct stock', reit: 'REIT / InvIT' };

  function stockKind(r) {
    const s = r.symbol.toUpperCase();
    if (/-IV$|-RR$|REIT|INVIT|INDIGRID|PGINVIT|EMBASSY|MINDSPACE|BIRET|NXST/.test(s)) return 'reit';
    const etf = /^INF/.test(r.isin || '') || /ETF/i.test(r.sector || '') || /BEES|ETF|CASE/.test(s);
    if (!etf) return 'stock';
    return ETF_RULES.find(x => x.rx.test(s)).kind;
  }

  // what: one-line meaning; bands: [range, label, tone]; note: optional tip.
  const HOW = {
    'Nifty 50 PE': { what: 'Price ÷ last 12 months’ earnings of the Nifty 50: rupees paid for ₹1 of profit.',
      bands: [['Below 18', 'Cheap', 'good'], ['18–23', 'Fair', 'neutral'], ['23–26', 'Expensive', 'warn'], ['Above 26', 'Very expensive', 'bad']], note: '10-year median ≈ 23.' },
    'Fed balance sheet YoY': { what: 'Growth in the US Federal Reserve’s assets vs a year ago (money printing flows into markets worldwide).',
      bands: [['+25% or more', 'Strong liquidity boost (QE)', 'good'], ['0% to +25%', 'Neutral', 'neutral'], ['Below 0%', 'Tightening (QT)', 'warn']] },
    'MOVE index': { what: 'Expected volatility of US government bonds — the bond market’s "fear gauge".',
      bands: [['Below 80', 'Calm', 'good'], ['80–100', 'Normal', 'neutral'], ['100–120', 'Stress', 'warn'], ['Above 120', 'Danger', 'bad']], note: 'Spikes have coincided with Nifty falls; a drop back below 100 has preceded rebounds.' },
    'Market Mood Index': { what: 'Tickertape’s India sentiment score (FII flows, breadth, volatility, momentum, gold vs equity).',
      bands: [['Below 30', 'Extreme fear', 'good'], ['30–50', 'Fear', 'neutral'], ['50–70', 'Greed', 'warn'], ['Above 70', 'Extreme greed', 'bad']], note: 'Read it contrarian: fear is usually a better time to buy than greed.' },
    'Fear & Greed (US)': { what: 'CNN’s US sentiment score (momentum, breadth, put/call, junk-bond demand, VIX, safe havens).',
      bands: [['Below 25', 'Extreme fear', 'good'], ['25–45', 'Fear', 'neutral'], ['45–55', 'Neutral', 'neutral'], ['55–75', 'Greed', 'warn'], ['Above 75', 'Extreme greed', 'bad']], note: 'Also read contrarian.' },
  };
  /* ---------- market stance ---------- */
  function marketStance(state) {
    const ind = Object.fromEntries(H.FUNDS.indicators.map(i => [i.name, parseFloat(String(i.value).replace(/[^\d.\-]/g, ''))]));
    const pe = ind['Nifty 50 PE'], fed = ind['Fed balance sheet YoY'], move = ind['MOVE index'];
    const sent = state.sentiment || {};
    const mmi = sent.mmi?.value, fg = sent.fg?.value;
    const sig = [];
    const add = (name, value, tone, read, act) => sig.push({ name, value, tone, read, act, how: HOW[name] || '' });
    if (isFinite(pe)) {
      if (pe <= 18) add('Nifty 50 PE', pe, 'good', 'Cheap vs history', 'Deploy lump sums faster (1–2 months); step up SIPs.');
      else if (pe <= 23) add('Nifty 50 PE', pe, 'neutral', 'Fair value (18–23 band)', 'Normal pace: SIPs as planned, lump sums over 3–6 months.');
      else if (pe <= 26) add('Nifty 50 PE', pe, 'warn', 'Expensive', 'Slow lump sums to 6–12 months; trim equity at the top of its band.');
      else add('Nifty 50 PE', pe, 'bad', 'Very expensive', 'Park lump sums in arbitrage/liquid; keep SIPs; rebalance equity below target.');
    }
    if (isFinite(fed)) add('Fed balance sheet YoY', fed + '%', fed >= 25 ? 'good' : 'neutral', fed >= 25 ? 'Money printing (QE)' : 'No QE: liquidity neutral', fed >= 25 ? 'Liquidity overrides valuation: stay fully invested.' : 'Valuation decides the pace, not liquidity.');
    if (isFinite(move)) add('MOVE index', move, move > 120 ? 'bad' : move > 100 ? 'warn' : 'neutral', move > 120 ? 'Bond-market danger zone' : move > 100 ? 'Bond stress' : 'Bond stress easing / normal', move > 100 ? 'Hold the next lump-sum tranche; expect equity drawdowns.' : 'Proceed with planned tranches; a fall from above 100 has preceded Nifty rebounds.');
    if (isFinite(mmi)) {
      if (mmi >= 70) add('Market Mood Index', mmi.toFixed(1), 'bad', 'Extreme greed in India', 'Don\'t chase: no fresh lump sums into small/mid caps or momentum names; book partial profits on stretched winners.');
      else if (mmi >= 50) add('Market Mood Index', mmi.toFixed(1), 'warn', 'Greed', 'Stay disciplined: SIPs only, no leverage.');
      else if (mmi >= 30) add('Market Mood Index', mmi.toFixed(1), 'neutral', 'Fear', 'Good for SIPs and staggered lump sums.');
      else add('Market Mood Index', mmi.toFixed(1), 'good', 'Extreme fear', 'Deploy reserves (gold \u2192 equity per the crisis rule).');
    } else add('Market Mood Index', '\u2014', 'neutral', 'Live reading unavailable right now', 'Check tickertape.in/market-mood-index; the stance ignores it until it loads.');
    if (isFinite(fg)) add('Fear & Greed (US)', fg.toFixed(1), fg < 25 ? 'good' : fg < 45 ? 'neutral' : fg > 75 ? 'bad' : 'warn', fg < 25 ? 'Extreme fear in US' : fg < 45 ? 'Fear in US' : fg > 75 ? 'Extreme greed in US' : 'Neutral / greed in US', fg < 45 ? 'Reasonable time to build the US sleeve gradually.' : 'Build the US sleeve slowly; prefer broad S&P 500 over mega-cap tech.');

    const score = sig.reduce((a, s) => a + ({ good: 1, neutral: 0, warn: -1, bad: -2 }[s.tone] || 0), 0);
    const stance = score >= 1 ? ['Constructive', 'good', 'Valuations and sentiment support adding to equity. Keep SIPs and deploy lump sums on schedule or faster.']
      : score >= -1 ? ['Neutral \u2014 stay the course', 'neutral', 'No reason to change the plan: SIPs as planned, lump sums staggered over 3\u20136 months, rebalance only at the bands.']
      : ['Cautious \u2014 don\'t chase', 'warn', 'Sentiment is stretched. Continue SIPs, stagger lump sums slowly, trim positions that have run far above target, and keep the gold/international diversifiers at target.'];
    return { signals: sig, stance, asOf: H.FUNDS.asOf };
  }

  /* ---------- stock recommendations ---------- */
  function stockRecos(v, state) {
    const rows = v.rows.filter(r => r.portfolio === 'stock' && !r.planned);
    const total = rows.reduce((a, r) => a + r.value, 0);
    const greed = (state.sentiment?.mmi?.value ?? 50) >= 70;
    const out = rows.map(r => ({ r, kind: stockKind(r), w: total ? r.value / total * 100 : 0 }));
    const byKind = {};
    out.forEach(x => (byKind[x.kind] ||= []).push(x));

    for (const x of out) {
      const { r, kind, w } = x, pnl = r.pnlPct;
      let action = 'HOLD', why = '';
      if (kind === 'gold' || kind === 'silver') {
        const peers = byKind[kind].length;
        action = peers > 1 ? 'CONSOLIDATE' : 'HOLD';
        why = peers > 1 ? `${peers} ${kind} ETFs hold the same metal; keep one (lowest cost, highest liquidity) and switch the rest into it.` : `Part of the ${kind === 'gold' ? 'gold' : 'precious-metal'} sleeve (portfolio target 15% incl. MFs).`;
      } else if (kind === 'cash') {
        action = 'DEPLOY'; why = 'Parked cash. Move into the underweight sleeves (gold / international / mid & small cap) over 3\u20136 months.';
      } else if (kind === 'intl') {
        action = /MAFANG|FANG/.test(r.symbol.toUpperCase()) ? 'TRIM' : 'HOLD';
        why = action === 'TRIM' ? 'Concentrated US mega-cap tech after a large run; the report prefers broad S&P 500 / global dividend exposure for new money.' : 'International diversifier; counts toward the 15% US/global sleeve.';
      } else if (kind === 'broad') {
        const peers = byKind.broad.length;
        action = peers > 3 ? 'CONSOLIDATE' : 'HOLD';
        why = peers > 3 ? `${peers} broad/factor index ETFs overlap heavily with each other and with your large/mid-cap funds; keep one Nifty 50 and one Midcap 150 ETF at most.` : 'Low-cost core exposure.';
      } else if (kind === 'theme') {
        action = 'EXIT'; why = 'Sector/thematic ETF: breaks the "no thematic" rule and duplicates diversified funds. Exit gradually into the core funds.';
      } else if (kind === 'reit') {
        action = 'HOLD'; why = 'Income asset (REIT/InvIT); fine as a small satellite.';
      } else {
        if (w >= 8) { action = 'TRIM'; why = `Concentration: ${U.pct(w)} of the stock account. Cap single stocks at ~5\u20136%.`; }
        else if (pnl >= 60 && greed) { action = 'TRIM'; why = `Up ${U.pct(pnl, 0)} with the Market Mood Index in extreme greed: book part of the gain and let the rest run.`; }
        else if (pnl <= -35) { action = 'REVIEW'; why = `Down ${U.pct(-pnl, 0)}. Re-check the investment case (earnings, debt, management); exit if it no longer holds rather than averaging down.`; }
        else if (w < 0.4) { action = 'CONSOLIDATE'; why = `Only ${U.pct(w, 2)} of the stock account: too small to affect returns. Add to it with conviction or exit into a core holding.`; }
        else { action = 'HOLD'; why = pnl >= 0 ? 'Position size reasonable; keep and review on quarterly results.' : 'Within normal drawdown; keep and review on quarterly results.'; }
      }
      x.action = action; x.why = why;
      // Rupee amount freed by the action, used by the allocation plan.
      x.amount = action === 'DEPLOY' ? r.value
        : action === 'TRIM' ? (w >= 8 ? r.value - total * 0.06 : r.value * 0.25)
        : action === 'EXIT' ? r.value : 0;
    }
    const directs = out.filter(x => x.kind === 'stock');
    const notes = [];
    if (directs.length > 30) notes.push(`${directs.length} direct stocks is too many to track well. Aim for 20\u201330 high-conviction names (top 20 should be ~80% of the stock account) and use funds/ETFs for the rest.`);
    const etfs = out.filter(x => x.kind !== 'stock' && x.kind !== 'reit');
    if (etfs.length > 8) notes.push(`${etfs.length} ETFs in the stock account. Most overlap with each other or with your mutual funds; keep one per role (Nifty 50, Midcap, gold, silver, international, liquid).`);
    const sec = {};
    directs.forEach(x => { const k = x.r.sector || 'Other'; sec[k] = (sec[k] || 0) + x.r.value; });
    const dTotal = directs.reduce((a, x) => a + x.r.value, 0);
    const topSec = Object.entries(sec).sort((a, b) => b[1] - a[1])[0];
    if (topSec && dTotal && topSec[1] / dTotal > 0.25) notes.push(`${topSec[0]} is ${U.pct(topSec[1] / dTotal * 100, 0)} of your direct stocks; keep any one sector under 25%.`);
    const tiny = directs.filter(x => x.w < 0.4);
    if (tiny.length > 10) notes.push(`${tiny.length} direct stocks are under 0.4% each (${U.inr(tiny.reduce((a, x) => a + x.r.value, 0))} in total). Consolidating them simplifies the portfolio without changing returns.`);
    return { items: out, notes, total, byKind };
  }

  /* ---------- mutual fund recommendations ---------- */
  function mfRecos(v, state, fundMatch) {
    const rows = v.rows.filter(r => r.portfolio === 'mf');
    const total = rows.reduce((a, r) => a + r.value, 0);
    const fl = H.engine.flows(v, state);
    const items = rows.map(r => {
      const m = fundMatch(r), sip = fl.fundFor(r.symbol).sipIn, w = total ? r.value / total * 100 : 0;
      let action, why;
      if (m?.kind === 'keep') { action = 'KEEP'; why = `Your decision: keep${m.d.why ? ' — ' + m.d.why : ''}. The report would exit it (${r.cls.thematic ? 'thematic' : m.report?.x?.note || 'not a pick'}); review it again each quarter.`; }
      else if (m?.kind === 'swapTo') { action = 'KEEP'; why = `Your decision: used instead of ${m.d.from}${m.d.why ? ' — ' + m.d.why : ''}. Takes that pick's slot in the model portfolio.`; }
      else if (m?.kind === 'swapFrom') { action = 'SKIP'; why = `Your decision: replaced by ${m.d.to}${m.d.why ? ' — ' + m.d.why : ''}.`; }
      else if (r.planned) { action = 'START'; why = `${m?.kind === 'pick' ? m.f.role + ': ' + m.f.why : 'In the model portfolio.'} Start a SIP; deploy any lump sum over 3\u20136 months.`; }
      else if (r.cls.thematic) { action = 'EXIT'; why = 'Thematic fund: breaks the "no thematic" rule. Stop SIP/STP into it and switch out gradually.'; }
      else if (m?.kind === 'exit') { action = /stop sip/i.test(m.x.note) ? 'STOP SIP' : 'EXIT'; why = H.engine.decisions(state).swap.reduce((s, x) => s.split(x.from).join(x.to), m.x.note) + '.'; }
      else if (m?.kind === 'pick') { action = w > 20 ? 'TRIM' : 'KEEP'; why = (w > 20 ? `${U.pct(w, 0)} of your MFs: trim toward ~12%. ` : '') + `${m.f.role} in the report: ${m.f.why}`; }
      else if (m?.kind === 'alt') { action = 'HOLD'; why = `Alternate in the report (${m.a.note}). Fine to keep; prefer the main picks for new money.`; }
      else if (r.cls.assetClass === 'debt') { action = 'HOLD'; why = 'Debt / liquid money for near-term needs.'; }
      else { action = 'REVIEW'; why = 'Not reviewed in the MF report; compare with the category picks before adding more.'; }
      return { r, w, sip, action, why };
    });
    // SIPs into funds not held yet
    for (const x of fl.funds.filter(f => !f.row && f.sipIn > 0)) {
      const m = fundMatch({ name: x.name, symbol: '' });
      items.push({ r: { symbol: x.name, value: 0 }, w: 0, sip: x.sipIn, action: m?.kind === 'pick' ? 'KEEP' : 'REVIEW',
        why: m?.kind === 'alt' ? `SIP into an alternate (${m.a.note}); the report's main small-cap picks are Bandhan and Motilal Oswal Small Cap.` : 'SIP into a fund not in the report.' });
    }
    return { items, total, flows: fl };
  }

  /* ---------- one plan across stocks and MFs ---------- */
  const VEHICLE = {
    gold: 'Gold: UTI Gold ETF FoF (MF account) or GOLDCASE (stock account)',
    intl: 'International: Motilal Oswal S&P 500 Index (60%) + Invesco Global Equity Income FoF (40%)',
    debt: 'Debt: a liquid or money-market fund',
    equity: 'Indian equity: the model funds marked START / KEEP',
  };
  function allocationPlan(v, state, mf, st, stance) {
    const t = state.targets, tSum = Object.values(t).reduce((a, b) => a + (+b || 0), 0) || 100;
    const sources = [
      ...mf.items.filter(x => x.action === 'EXIT' && x.r.value > 0).map(x => ({ name: x.r.symbol, from: 'MF · exit', amount: x.r.value })),
      ...st.items.filter(x => x.amount > 0).map(x => ({ name: x.r.symbol, from: `Stock · ${x.action.toLowerCase()}`, amount: x.amount })),
    ].sort((a, b) => b.amount - a.amount);
    const freed = sources.reduce((a, s) => a + s.amount, 0);
    const gaps = Object.keys(t).map(k => ({ k, gap: v.total * (+t[k] || 0) / tSum - v.byAsset[k] })).filter(g => g.gap > 1 && g.k !== 'equity');
    const need = gaps.reduce((a, g) => a + g.gap, 0);
    const ratio = need ? Math.min(1, freed / need) : 0;
    const uses = gaps.map(g => ({ sleeve: g.k, vehicle: VEHICLE[g.k], amount: g.gap * ratio, gap: g.gap }));
    const toEquity = Math.max(0, freed - uses.reduce((a, u) => a + u.amount, 0));
    if (toEquity > 1) uses.push({ sleeve: 'equity', vehicle: VEHICLE.equity, amount: toEquity, gap: 0 });
    const months = stance[1] === 'good' ? '1–3' : stance[1] === 'warn' ? '6' : '3–6';
    return { sources, freed, uses, need, months, shortfall: Math.max(0, need - freed) };
  }

  H.advisor = { marketStance, stockRecos, mfRecos, allocationPlan, stockKind, KIND_LABEL };
})(window.MarketAnalysis);
