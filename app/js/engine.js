window.MarketAnalysis = window.MarketAnalysis || {};
(function (H) {
  const U = H.util;
  const EPS = 1e-6;

  const ASSET = { equity: 'Equity', debt: 'Debt / Liquid', gold: 'Gold / Silver', intl: 'International' };
  const TAX = {
    equity:   { label: 'Equity (LT after 12 m)', ltMonths: 12, kind: 'eq' },
    nonEqListed: { label: 'Listed non-equity ETF (LT after 12 m)', ltMonths: 12, kind: 'oth' },
    nonEq24:  { label: 'Gold / intl / FoF (LT after 24 m)', ltMonths: 24, kind: 'oth' },
    debtSlab: { label: 'Debt, bought from Apr-23 (slab)', ltMonths: null, kind: 'oth' },
  };

  const RX = {
    gold: /GOLD|SILVER/,
    intl: /S&P|S & P|NASDAQ|MON100|MAFANG|HNGSNG|US EQUITY|U\.S\.|GLOBAL|INTERNATIONAL|OVERSEAS|WORLD|FANG|HANG SENG|JAPAN|CHINA|EUROPE|EMERGING MARKET|NYSE/,
    arbitrage: /ARBITRAGE/,
    debt: /LIQUID|OVERNIGHT|MONEY MARKET|GILT|BOND|DEBT|CORPORATE|BANKING (AND|&) PSU|SHORT DURATION|ULTRA SHORT|LOW DURATION|MEDIUM DURATION|LONG DURATION|CREDIT RISK|FLOAT|TARGET MATURITY|\bSDL\b|CRISIL IBX|G-SEC|GSEC|TREASURY/,
    passive: /INDEX|ETF|BEES|NIFTY|SENSEX/,
    thematic: /QUANTAMENTAL|DEFENCE|\bPSU\b|INFRA|BANKING (AND|&) FINANCIAL|FINANCIAL SERVICES|PHARMA|HEALTHCARE|TECHNOLOGY|DIGITAL|CONSUMPTION|MANUFACTURING|\bESG\b|THEMATIC|SECTOR|ENERGY|\bAUTO\b|BUSINESS CYCLE|INNOVATION|\bMNC\b|MOMENTUM|ENHANCED VALUE|TOURISM|RAIL|CPSE|COMMODIT/,
  };

  /* ---------- classification ---------- */
  function autoClass(h) {
    const t = `${h.name || ''} ${h.symbol || ''} ${h.category || ''} ${h.amfiCategory || ''}`.toUpperCase();
    const etf = h.portfolio === 'stock' && (/^INF/.test(h.isin || '') || /BEES|ETF/.test(t));
    let assetClass = 'equity';
    if (RX.gold.test(t)) assetClass = 'gold';
    else if (RX.intl.test(t)) assetClass = 'intl';
    else if (RX.arbitrage.test(t)) assetClass = 'debt';
    else if ((h.portfolio === 'mf' || etf) && RX.debt.test(t)) assetClass = 'debt';

    let taxClass = 'equity';
    if (RX.arbitrage.test(t)) taxClass = 'equity';
    else if (assetClass === 'debt') taxClass = 'debtSlab';
    else if (assetClass !== 'equity') taxClass = h.portfolio === 'stock' ? 'nonEqListed' : 'nonEq24';

    let exitLoadPct = 0, exitLoadDays = 0;
    if (h.portfolio === 'mf') {
      if (RX.arbitrage.test(t)) { exitLoadPct = 0.25; exitLoadDays = 30; }
      else if (assetClass === 'gold') { exitLoadPct = 1; exitLoadDays = 15; }
      else if ((assetClass === 'equity' || assetClass === 'intl') && !RX.passive.test(t)) { exitLoadPct = 1; exitLoadDays = 365; }
    }
    const thematic = assetClass === 'equity' && RX.thematic.test(t);
    return { assetClass, taxClass, exitLoadPct, exitLoadDays, thematic };
  }

  function classify(h, overrides) {
    const a = autoClass(h);
    const o = Object.hasOwn(overrides, h.key) ? overrides[h.key] : Object.create(null);
    const own = key => Object.hasOwn(o, key) ? o[key] : undefined;
    const assetClass = own('assetClass'), taxClass = own('taxClass');
    return {
      auto: a,
      assetClass: Object.hasOwn(ASSET, assetClass) ? assetClass : a.assetClass,
      taxClass: Object.hasOwn(TAX, taxClass) ? taxClass : a.taxClass,
      exitLoadPct: own('exitLoadPct') ?? a.exitLoadPct,
      exitLoadDays: own('exitLoadDays') ?? a.exitLoadDays,
      target: own('target'),
      thematic: a.thematic,
    };
  }

  /* ---------- lots ---------- */
  const ltFrom = (date, taxClass) => {
    const m = TAX[taxClass].ltMonths;
    return m == null || !date ? null : U.addDays(U.addMonths(date, m), 1);  // "more than" N months
  };
  const loadFreeFrom = (date, cls) => cls.exitLoadPct > 0 && cls.exitLoadDays > 0 && date ? U.addDays(date, cls.exitLoadDays + 1) : null;
  const termOn = (lot, cls, onDate) => {
    if (TAX[cls.taxClass].ltMonths == null) return 'st';
    if (lot.term) return lot.term;
    if (!lot.date) return 'lt';
    return onDate >= ltFrom(lot.date, cls.taxClass) ? 'lt' : 'st';
  };
  const bucketOf = (cls, term) => (term === 'lt' ? 'lt' : 'st') + (TAX[cls.taxClass].kind === 'eq' ? 'Eq' : 'Oth');

  // Console adds series suffixes to some holdings (GOLDBEES-E, RAJESHEXPO-Z, INDIGRID-IV) that tradebooks don't have.
  const baseSym = s => String(s || '').trim().toUpperCase().replace(/-(E|F|Z|IV|BE|BZ|SM|ST|RR|IT|X\d?)$/, '');
  // ISIN first; symbol as a fallback because ISINs change after splits and face-value changes.
  const tradeMatches = (t, pos) => t.portfolio === pos.portfolio &&
    ((pos.isin && t.isin && t.isin === pos.isin) || baseSym(t.symbol) === baseSym(pos.symbol));
  function matchTrades(trades, pos) { return trades.filter(t => tradeMatches(t, pos)); }

  // FIFO over the tradebook, then reconcile with the holdings snapshot (the holdings file is the truth for units).
  // ctx.mode: 'recent' = units missing from the tradebooks were bought after ctx.lastTrade; 'old' = before the first tradebook.
  function buildLots(pos, trades, cls, ctx = { mode: 'old' }) {
    const warnings = [], realized = [];
    let lots = [];
    // Holdings only: Console's "Quantity Long Term" splits units into long- and short-term at the average price.
    if (ctx.holdingsOnly) {
      if (pos.qty == null) return { lots, realized, warnings };
      const lt = pos.ltQty == null ? null : Math.min(pos.qty, pos.ltQty);
      if (lt == null) lots.push({ date: null, qty: pos.qty, price: pos.avg });
      else {
        if (lt > EPS) lots.push({ date: null, qty: lt, price: pos.avg, term: 'lt' });
        if (pos.qty - lt > EPS) lots.push({ date: null, qty: pos.qty - lt, price: pos.avg, term: 'st' });
      }
      return { lots, realized, warnings };
    }
    const list = matchTrades(trades, pos).slice().sort((a, b) => a.date.localeCompare(b.date) || (a.type === 'buy' ? -1 : 1));
    const recent = ctx.mode === 'recent';
    const net = list.reduce((a, t) => a + (t.type === 'buy' ? t.qty : -t.qty), 0);
    const opening = !recent && pos.qty != null && list.length ? pos.qty - net : 0;
    const open = opening > 1e-3 ? { date: null, qty: opening, price: 0, open: true } : null;
    if (open) lots.push(open);
    for (const t of list) {
      if (t.type === 'buy') { lots.push({ date: t.date, qty: t.qty, price: t.price }); continue; }
      let rem = t.qty;
      while (rem > EPS && lots.length) {
        const lot = lots[0], q = Math.min(rem, lot.qty);
        const term = termOn(lot, cls, t.date);
        realized.push({ date: t.date, qty: q, gain: q * (t.price - lot.price), term, bucket: bucketOf(cls, term), open: !!lot.open });
        lot.qty -= q; rem -= q;
        if (lot.qty <= EPS) lots.shift();
      }
      if (rem > EPS && !recent) warnings.push(`Tradebook sells ${U.qty(rem)} more units than it buys on ${U.fmtDate(t.date)}; earlier buys are missing.`);
    }
    const bonusHint = (q, p) => `${U.qty(q)} units are not in the tradebooks and their implied cost is only ${U.round(p, 2)} vs the holdings average ${U.round(pos.avg, 2)}: probably a bonus or split. Add it to a manual CSV (bonus: BUY at price 0 on the allotment date) for correct dates and tax.`;
    if (open) {
      const otherCost = lots.filter(l => !l.open).reduce((a, l) => a + l.qty * l.price, 0);
      const remOpen = lots.find(l => l.open)?.qty || 0;
      const p = remOpen > EPS ? (pos.qty * pos.avg - otherCost) / remOpen : pos.avg;
      open.price = p > 0 ? p : pos.avg;
      realized.forEach(r => { if (r.open) r.gain -= r.qty * open.price; });
      warnings.push(open.price < pos.avg * 0.5 ? bonusHint(opening, open.price)
        : `${U.qty(opening)} units were bought before the earliest uploaded tradebook; treated as long-term and outside exit load, cost ≈ ${U.round(open.price, 2)} (from the holdings average). Upload older tradebooks for exact dates.`);
    }
    if (pos.qty != null && !open) {
      let lotQty = lots.reduce((a, l) => a + l.qty, 0);
      if (lotQty > pos.qty + 1e-3) {
        let extra = lotQty - pos.qty;
        warnings.push(`Tradebooks show ${U.qty(extra)} more units than the holdings file; the oldest units are assumed sold${recent ? ` after ${U.fmtDate(ctx.lastTrade)}` : ' outside the tradebook'}.`);
        while (extra > EPS && lots.length) { const q = Math.min(extra, lots[0].qty); lots[0].qty -= q; extra -= q; if (lots[0].qty <= EPS) lots.shift(); }
      } else if (lotQty < pos.qty - 1e-3) {
        const missing = pos.qty - lotQty;
        const knownCost = lots.reduce((a, l) => a + l.qty * l.price, 0);
        const price = Math.max(0, (pos.qty * pos.avg - knownCost) / missing) || pos.avg;
        if (recent) {
          lots.push({ date: ctx.after, qty: missing, price, assumed: true });
          warnings.push(price < pos.avg * 0.5 ? bonusHint(missing, price)
            : `${U.qty(missing)} units are not in the tradebooks (last trade ${U.fmtDate(ctx.lastTrade)}); assumed bought after that, so short-term${cls.exitLoadPct ? ' and inside the exit load' : ''}, cost ≈ ${U.round(price, 2)}. Upload a tradebook up to today for exact dates.`);
        } else {
          lots.unshift({ date: null, qty: missing, price });
          warnings.push(`Purchase date unknown for ${U.qty(missing)} units (upload the tradebook). Treated as long-term and outside exit load.`);
        }
      }
    }
    return { lots, realized, warnings };
  }

  function lotStatus(lot, cls, onDate, price) {
    const term = termOn(lot, cls, onDate);
    const lf = lot.date ? ltFrom(lot.date, cls.taxClass) : null;
    const nf = loadFreeFrom(lot.date, cls);
    const inLoad = !!nf && onDate < nf;
    const gain = (price - lot.price) * lot.qty;
    const stLocked = term === 'st' && TAX[cls.taxClass].ltMonths != null && gain > 0;
    return { term, ltFrom: lf, loadFreeFrom: nf, inLoad, stLocked, gain, free: !inLoad && !stLocked };
  }

  /* ---------- tax ---------- */
  const emptyBuckets = () => ({ stEq: 0, ltEq: 0, stOth: 0, ltOth: 0 });
  const addBuckets = (a, b) => ({ stEq: a.stEq + b.stEq, ltEq: a.ltEq + b.ltEq, stOth: a.stOth + b.stOth, ltOth: a.ltOth + b.ltOth });

  function taxOn(b, s) {
    const g = { stEq: Math.max(0, b.stEq), ltEq: Math.max(0, b.ltEq), stOth: Math.max(0, b.stOth), ltOth: Math.max(0, b.ltOth) };
    let stL = Math.max(0, -b.stEq) + Math.max(0, -b.stOth);
    let ltL = Math.max(0, -b.ltEq) + Math.max(0, -b.ltOth);
    const use = (loss, k) => { const u = Math.min(loss, g[k]); g[k] -= u; return loss - u; };
    // Long-term losses only against long-term gains; short-term losses against anything, highest rate first.
    ltL = use(ltL, 'ltOth'); ltL = use(ltL, 'ltEq');
    const stOrder = s.slab >= s.stcgEquity ? ['stOth', 'stEq'] : ['stEq', 'stOth'];
    for (const k of [...stOrder, 'ltOth', 'ltEq']) stL = use(stL, k);
    const exempt = Math.max(0, s.ltcgExemption - s.exemptionUsedElsewhere);
    const exemptUsed = Math.min(g.ltEq, exempt);
    const base = g.stEq * s.stcgEquity + g.stOth * s.slab + (g.ltEq - exemptUsed + g.ltOth) * s.ltcgRate;
    return { tax: base / 100 * (1 + s.cess / 100), exemptUsed, exemptLeft: exempt - exemptUsed, lossCarry: stL + ltL, taxable: g };
  }

  /* ---------- XIRR ---------- */
  function xirr(cf) {
    cf = cf.slice().sort((a, b) => a.d.localeCompare(b.d));
    const t0 = U.ms(cf[0].d), yrs = d => (U.ms(d) - t0) / (365 * 864e5);
    const f = r => cf.reduce((a, c) => a + c.a / Math.pow(1 + r, yrs(c.d)), 0);
    let lo = -0.99, hi = 10, flo = f(lo);
    if (flo * f(hi) > 0) return null;
    for (let i = 0; i < 100; i++) {
      const mid = (lo + hi) / 2, fm = f(mid);
      if (flo * fm <= 0) hi = mid; else { lo = mid; flo = fm; }
    }
    return (lo + hi) / 2 * 100;
  }

  /* ---------- portfolio view ---------- */
  // "keep" lines: "Fund name | reason"; "swap" lines: "Report pick -> Your fund | reason".
  function decisions(state) {
    const d = state.decisions || {};
    const lines = s => String(s || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean);
    return {
      includeEtfs: String(d.includeEtfs ?? 'GOLD, SILVER').split(/[,\n]/).map(x => x.trim().toUpperCase()).filter(Boolean),
      keep: lines(d.keep).map(l => { const [name, why = ''] = l.split('|').map(x => x.trim()); return { name, why }; }),
      swap: lines(d.swap).map(l => { const [pair, why = ''] = l.split('|').map(x => x.trim()); const [from, to] = pair.split(/\s*(?:->|→)\s*/); return { from, to, why }; }).filter(x => x.from && x.to),
    };
  }
  const isTradingEtf = (r, inc) => r.portfolio === 'stock' && !r.planned &&
    (/^INF/.test(r.isin || '') || /ETF/i.test(r.sector || '') || /BEES|ETF|CASE/.test(r.symbol.toUpperCase())) &&
    !inc.some(k => r.symbol.toUpperCase().includes(k));
  function view(state) {
    const today = U.today(), fy = U.fyStart(today);
    const positions = [];
    for (const p of ['stock', 'mf']) for (const h of state.holdings[p]) positions.push({ ...h });
    // Fully sold positions still matter for gains booked this FY.
    const held = positions.slice();
    const seen = new Set();
    for (const t of state.settings.useTradebooks ? state.trades : []) {
      if (held.some(p => tradeMatches(t, p))) continue;
      const k = t.portfolio + '|' + (t.isin || baseSym(t.symbol));
      if (seen.has(k)) continue;
      seen.add(k);
      positions.push({ portfolio: t.portfolio, symbol: t.symbol, isin: t.isin, name: t.symbol, key: t.key, qty: null, avg: 0, price: 0, closed: true });
    }

    const rows = [], booked = { stock: emptyBuckets(), mf: emptyBuckets() }, warnings = [];
    // A tradebook that stops well before today means units it doesn't explain were most likely bought after it.
    const ctx = {};
    const holdingsOnly = !state.settings.useTradebooks;
    for (const p of ['stock', 'mf']) {
      const last = state.trades.filter(t => t.portfolio === p).reduce((m, t) => t.date > m ? t.date : m, '');
      const auto = last && U.daysBetween(last, today) > 14 ? 'recent' : 'old';
      const pick = (state.settings.missingUnits || {})[p];
      const mode = last && (pick === 'recent' || pick === 'old') ? pick : auto;
      ctx[p] = { mode, auto, lastTrade: last || null, after: last ? U.addDays(last, 1) : null, holdingsOnly };
    }
    for (const pos of positions) {
      const cls = classify(pos, state.overrides);
      const { lots, realized, warnings: w } = buildLots(pos, state.trades, cls, ctx[pos.portfolio]);
      for (const r of realized) if (r.date >= fy) booked[pos.portfolio][r.bucket] += r.gain;
      if (pos.closed) continue;
      const price = pos.price || pos.avg;
      const lotRows = lots.map(l => ({ ...l, ...lotStatus(l, cls, today, price) }));
      const value = pos.qty * price, cost = pos.qty * pos.avg;
      const split = { free: 0, stLocked: 0, loadLocked: 0 };
      for (const l of lotRows) split[l.inLoad ? 'loadLocked' : l.stLocked ? 'stLocked' : 'free'] += l.qty * price;
      const realizedFY = realized.filter(r => r.date >= fy).reduce((a, r) => a + r.gain, 0);
      // XIRR only when every unit is dated by the tradebooks; partial histories would mislead.
      let xirrPct = null, cf = null;
      if (state.settings.useTradebooks && lotRows.length && lotRows.every(l => l.date && !l.assumed)) {
        cf = matchTrades(state.trades, pos).map(t => ({ d: t.date, a: (t.type === 'buy' ? -1 : 1) * t.qty * t.price }));
        if (cf.length) xirrPct = xirr([...cf, { d: today, a: value }]); else cf = null;
      }
      rows.push({ ...pos, price, cls, lots: lotRows, value, cost, pnl: value - cost, pnlPct: cost ? (value / cost - 1) * 100 : 0, split, realizedFY, warnings: w, xirr: xirrPct, cf });
      w.forEach(m => warnings.push(`${pos.symbol}: ${m}`));
    }
    // Stock-account ETFs other than gold/silver are short-term trading positions, kept out of the analysis.
    const inc = decisions(state).includeEtfs;
    const trading = state.settings.ignoreTradingEtfs === false ? [] : rows.filter(r => isTradingEtf(r, inc));
    if (trading.length) rows.splice(0, rows.length, ...rows.filter(r => !trading.includes(r)));
    const total = rows.reduce((a, r) => a + r.value, 0);
    const byAsset = Object.fromEntries(Object.keys(ASSET).map(k => [k, 0]));
    rows.forEach(r => { byAsset[r.cls.assetClass] += r.value; r.weightAll = total ? r.value / total * 100 : 0; });
    const xirrBy = {};
    for (const p of ['stock', 'mf']) {
      const pr = rows.filter(r => r.portfolio === p);
      const pt = pr.reduce((a, r) => a + r.value, 0);
      pr.forEach(r => { r.weight = pt ? r.value / pt * 100 : 0; });
      // Portfolio XIRR only when every current holding is fully dated by the tradebooks.
      const real = pr.filter(r => !r.planned);
      xirrBy[p] = real.length && real.every(r => r.cf) ? xirr([...real.flatMap(r => r.cf), { d: today, a: pt }]) : null;
    }
    return {
      today, fy, rows, total, byAsset, booked, bookedAll: addBuckets(booked.stock, booked.mf), warnings, ctx, trading, xirrBy,
      cost: rows.reduce((a, r) => a + r.cost, 0),
    };
  }

  /* ---------- rebalancing ---------- */
  // FIFO sale of `units` from a holding; stops early at a locked lot (if deferLocked) or when the LTCG budget runs out.
  function sellFIFO(r, units, onDate, opts, budget) {
    const parts = []; let rem = units, deferred = 0, deferredUntil = null, reason = '';
    for (const lot of r.lots) {
      if (rem <= EPS) break;
      let q = Math.min(rem, lot.qty);
      const st = lotStatus({ ...lot, qty: q }, r.cls, onDate, r.price);
      if (opts.deferLocked && !st.free) {
        deferred = rem; reason = st.inLoad ? 'exit load' : 'short-term gain';
        deferredUntil = [st.inLoad ? st.loadFreeFrom : null, st.stLocked ? st.ltFrom : null].filter(Boolean).sort().pop();
        break;
      }
      const loadRate = st.inLoad ? r.cls.exitLoadPct / 100 : 0;
      const gainPerUnit = r.price * (1 - loadRate) - lot.price;
      const bucket = bucketOf(r.cls, st.term);
      let capped = false;
      if (budget && bucket === 'ltEq' && gainPerUnit > 0) {
        const maxQ = Math.max(0, budget.left / gainPerUnit);
        if (maxQ < q - EPS) { q = maxQ; capped = true; }
      }
      if (q > EPS) {
        const gross = q * r.price, load = gross * loadRate, gain = gross - load - q * lot.price;
        if (budget && bucket === 'ltEq') budget.left -= gain;
        parts.push({ date: lot.date, qty: q, cost: lot.price, gross, load, gain, term: st.term, bucket });
        rem -= q;
      }
      if (capped) {
        deferred = rem; reason = 'LTCG exemption used up';
        deferredUntil = U.addMonths(U.fyStart(onDate), 12);
        break;
      }
    }
    if (rem > EPS && !deferred) deferred = rem;
    const sum = k => parts.reduce((a, p) => a + p[k], 0);
    return { parts, qty: sum('qty'), gross: sum('gross'), load: sum('load'), gain: sum('gain'), deferredQty: deferred, deferredUntil, reason };
  }

  function rebalance(v, state, portfolio) {
    const s = state.settings, plan = state.plan[portfolio];
    const rows = v.rows.filter(r => r.portfolio === portfolio);
    const notes = [];
    if (!rows.length) return { rows: [], notes: ['No holdings in this portfolio yet.'] };
    const anyTarget = rows.some(r => r.cls.target != null && r.cls.target !== '');
    let targets = rows.map(r => anyTarget ? +(r.cls.target || 0) : r.weight);
    const sumT = targets.reduce((a, b) => a + b, 0);
    if (!anyTarget) notes.push('No target % set, so targets equal current weights (no trades). Enter a target % for each holding (0 = exit).');
    else if (Math.abs(sumT - 100) > 0.05) { notes.push(`Targets add up to ${U.round(sumT)}%; scaled to 100%.`); targets = targets.map(t => sumT ? t / sumT * 100 : 0); }
    const zeroed = rows.filter((r, i) => anyTarget && targets[i] === 0).map(r => r.symbol);
    if (zeroed.length) notes.push(`Target 0% (full exit): ${zeroed.join(', ')}.`);

    const newMoney = +plan.newMoney || 0;
    const ptotal = rows.reduce((a, r) => a + r.value, 0), total = ptotal + newMoney;
    const lines = rows.map((r, i) => ({ r, target: targets[i], targetValue: total * targets[i] / 100, diff: total * targets[i] / 100 - r.value }));

    const budget = s.showTax && s.capToExemption ? { left: Math.max(0, s.ltcgExemption - s.exemptionUsedElsewhere - Math.max(0, v.bookedAll.ltEq)) } : null;
    // Loss-making sells first so they free up LTCG budget for the rest.
    const sellers = lines.filter(l => l.diff < -1).sort((a, b) => (a.r.pnlPct - b.r.pnlPct));
    for (const l of sellers) {
      const units = Math.min(l.r.qty, -l.diff / l.r.price);
      l.sell = sellFIFO(l.r, units, v.today, { deferLocked: s.showTax && s.deferLocked }, budget);
    }
    const proceeds = lines.reduce((a, l) => a + (l.sell ? l.sell.gross - l.sell.load : 0), 0);
    const funds = newMoney + proceeds;
    const deficit = lines.reduce((a, l) => a + Math.max(0, l.diff), 0);
    const ratio = deficit ? Math.min(1, funds / deficit) : 0;
    lines.forEach(l => { l.buy = l.diff > 1 ? l.diff * ratio : 0; });
    const unallocated = funds - lines.reduce((a, l) => a + l.buy, 0);
    if (ratio < 0.999 && deficit > 0) notes.push(`Available money covers ${U.pct(ratio * 100, 0)} of the buys; the rest catches up through the SIP split below${s.deferLocked ? ' or once deferred units become free' : ''}.`);
    if (unallocated > 1) notes.push(`${U.inr(unallocated)} left over (keep in a liquid fund or add to the largest underweight).`);

    const newGains = emptyBuckets();
    lines.forEach(l => (l.sell?.parts || []).forEach(p => { newGains[p.bucket] += p.gain; }));
    const bookedP = addBuckets(v.bookedAll, emptyBuckets());
    const before = taxOn(bookedP, s), after = taxOn(addBuckets(bookedP, newGains), s);

    // SIP: catch-up split towards remaining gaps, else by target.
    const sip = +plan.sip || 0;
    const gaps = lines.map(l => Math.max(0, l.diff - l.buy));
    const gapSum = gaps.reduce((a, b) => a + b, 0);
    lines.forEach((l, i) => {
      l.sipTarget = sip * l.target / 100;
      l.sipCatchUp = gapSum > 1 ? sip * gaps[i] / gapSum : l.sipTarget;
      l.monthsToClose = gaps[i] > 1 && l.sipCatchUp > 0 ? Math.ceil(gaps[i] / l.sipCatchUp) : 0;
    });

    const sum = k => lines.reduce((a, l) => a + (l.sell ? l.sell[k] : 0), 0);
    return {
      lines, notes, newMoney, ptotal, total, newGains,
      totals: { sellGross: sum('gross'), load: sum('load'), gain: sum('gain'), buys: lines.reduce((a, l) => a + l.buy, 0),
        deferredValue: lines.reduce((a, l) => a + (l.sell ? l.sell.deferredQty * l.r.price : 0), 0) },
      tax: { extra: after.tax - before.tax, before, after },
    };
  }

  /* ---------- harvesting ideas ---------- */
  function harvest(v, state, portfolio, reb) {
    const s = state.settings;
    const used = Math.max(0, v.bookedAll.ltEq) + Math.max(0, reb?.newGains?.ltEq || 0);
    let left = Math.max(0, s.ltcgExemption - s.exemptionUsedElsewhere - used);
    const gains = [], losses = [];
    for (const r of v.rows.filter(x => x.portfolio === portfolio)) {
      // FIFO: only the oldest consecutive lots can be sold first.
      let q = 0, g = 0, lossQ = 0, loss = 0;
      for (const l of r.lots) {
        if (l.inLoad) break;
        const gpu = r.price - l.price;
        if (gpu < 0 && !q) { lossQ += l.qty; loss += gpu * l.qty; continue; }
        if (lossQ) break;
        if (TAX[r.cls.taxClass].kind !== 'eq' || l.term !== 'lt' || gpu <= 0 || left - g <= 0) break;
        const take = Math.min(l.qty, (left - g) / gpu);
        q += take; g += take * gpu;
        if (take < l.qty) break;
      }
      if (q > EPS && g > 1) { gains.push({ r, qty: q, gain: g }); left -= g; }
      if (lossQ > EPS) losses.push({ r, qty: lossQ, loss, term: r.lots[0] ? r.lots[0].term : 'st' });
    }
    return { exemptionLeft: Math.max(0, s.ltcgExemption - s.exemptionUsedElsewhere - used), gains, losses };
  }

  /* ---------- SIPs and STPs ---------- */
  const PER_MONTH = { monthly: 1, weekly: 52 / 12, fortnightly: 26 / 12, '15-days': 365 / 15 / 12, daily: 21, quarterly: 1 / 3 };
  const perMonth = f => PER_MONTH[String(f.frequency || 'monthly').toLowerCase().replace(/^(\d+)\s*-?\s*days?$/, '$1-days')] ?? 1;
  // Coin names ("Invesco India Smallcap Fund") vs Console names ("INVESCO INDIA SMALL CAP FUND - DIRECT PLAN").
  const fundName = s => String(s || '').toUpperCase()
    .replace(/SMALLCAP/g, 'SMALL CAP').replace(/MIDCAP/g, 'MID CAP').replace(/LARGECAP/g, 'LARGE CAP').replace(/FLEXICAP/g, 'FLEXI CAP')
    .replace(/\b(DIRECT|REGULAR|PLAN|GROWTH|OPTION|FUND|THE)\b/g, ' ').replace(/[^A-Z0-9&]+/g, ' ').trim();
  const sameFund = (a, b) => { const x = fundName(a), y = fundName(b); return !!x && !!y && (x === y || x.startsWith(y) || y.startsWith(x)); };

  function flows(v, state) {
    const mf = v.rows.filter(r => r.portfolio === 'mf');
    const find = name => mf.find(r => sameFund(r.symbol, name) || sameFund(r.name, name));
    const funds = new Map();
    const fund = name => {
      const r = find(name), k = r ? r.key : 'name:' + fundName(name);
      if (!funds.has(k)) funds.set(k, { key: k, name: r ? r.symbol : name, row: r || null, sipIn: 0, stpIn: 0, stpOut: 0 });
      return funds.get(k);
    };
    const items = (state.flows || []).map(f => {
      const m = f.status === 'Paused' ? 0 : f.amount * perMonth(f);
      const to = fund(f.to), from = f.type === 'STP' && f.from ? fund(f.from) : null;
      if (f.type === 'SIP') to.sipIn += m; else { to.stpIn += m; if (from) from.stpOut += m; }
      return { f, monthly: m, to, from };
    });
    for (const x of funds.values()) {
      x.netIn = x.sipIn + x.stpIn - x.stpOut;
      x.monthsLeft = x.stpOut > 0 && x.row ? x.row.value / x.stpOut : null;
    }
    return {
      items, funds: [...funds.values()],
      sipTotal: items.filter(i => i.f.type === 'SIP').reduce((a, i) => a + i.monthly, 0),
      stpTotal: items.filter(i => i.f.type === 'STP').reduce((a, i) => a + i.monthly, 0),
      fundFor: name => fund(name),
    };
  }

  H.engine = { ASSET, TAX, autoClass, classify, view, rebalance, harvest, taxOn, emptyBuckets, lotStatus, flows, sameFund, perMonth, decisions, xirr };
})(window.MarketAnalysis);
