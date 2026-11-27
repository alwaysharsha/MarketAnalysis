window.HMS = window.HMS || {};
(function (H) {
  const U = H.util, E = H.engine, S = H.store, $ = U.$, esc = U.esc;
  const COLORS = { equity: '#13315c', debt: '#5fa8b8', gold: '#c9a227', intl: '#7b4fa0' };
  const PALETTE = ['#13315c', '#1f7a8c', '#1b7f3b', '#c9a227', '#7b4fa0', '#b23a48', '#3a5a8c', '#62b37a', '#c77d00', '#5fa8b8', '#8d6e63', '#9e9e9e'];
  const charts = {};
  let V = null, activeTab = 'charts';

  /* ---------- helpers ---------- */
  function toast(msg, ms = 4000) {
    const t = document.createElement('div');
    t.className = 'toast'; t.innerHTML = msg;
    document.body.appendChild(t); setTimeout(() => t.remove(), ms);
  }
  function chart(id, cfg) {
    if (charts[id]) { charts[id].destroy(); delete charts[id]; }
    const el = $(id);
    if (!el) return;
    if (typeof Chart === 'undefined') { el.parentElement.innerHTML = '<p class="muted">Chart library could not load (offline?).</p>'; return; }
    cfg.options = Object.assign({ responsive: true, maintainAspectRatio: false }, cfg.options || {});
    charts[id] = new Chart(el, cfg);
  }
  const money = n => `<span class="${n >= 0 ? 'pos' : 'neg'}">${U.inr(n)}</span>`;
  const textOf = r => `${r.name || ''} ${r.symbol || ''}`.toUpperCase();
  function reportMatch(r) {
    const t = textOf(r);
    for (const c of H.FUNDS.categories) for (const f of c.funds) if (f.match.test(t)) return { kind: 'pick', f, c };
    for (const a of H.FUNDS.alternates) if (a.match.test(t)) return { kind: 'alt', a };
    for (const x of H.FUNDS.exits) if (x.match.test(t)) return { kind: 'exit', x };
    return null;
  }
  // Your decisions (Data & settings) take precedence over the MF report.
  function fundMatch(r) {
    const D = E.decisions(S.state), is = n => E.sameFund(n, r.symbol) || E.sameFund(n, r.name);
    const k = D.keep.find(x => is(x.name));
    if (k) return { kind: 'keep', d: k, report: reportMatch(r) };
    const to = D.swap.find(x => is(x.to));
    if (to) return { kind: 'swapTo', d: to, report: reportMatch({ name: to.from, symbol: '' }) };
    const from = D.swap.find(x => is(x.from));
    if (from) return { kind: 'swapFrom', d: from };
    return reportMatch(r);
  }
  const decisionNote = m => m.kind === 'keep' ? `Your decision: keep${m.d.why ? ' — ' + m.d.why : ''}.`
    : m.kind === 'swapTo' ? `Your decision: used instead of ${m.d.from}${m.d.why ? ' — ' + m.d.why : ''}.`
    : `Your decision: replaced by ${m.d.to}${m.d.why ? ' — ' + m.d.why : ''}.`;
  const emptyState = () => `<div class="panel empty"><h2>No data yet</h2>
    <p>Upload your Zerodha Console holdings and tradebook CSVs, or try the sample portfolio.</p>
    <button class="primary" onclick="document.getElementById('fileCsv').click()">Upload CSV</button>
    <button onclick="HMS.ui.loadSamples()">Load sample data</button>
    <p class="small">See <a href="#data">Data &amp; settings</a> for where to download each file in Zerodha.</p></div>`;

  /* ---------- data actions ---------- */
  async function importExcel(f) {
    if (typeof XLSX === 'undefined') throw new Error(`${f.name}: the Excel reader could not load (offline?). Save the file as CSV and upload that.`);
    const wb = XLSX.read(await f.arrayBuffer(), { type: 'array' });
    // Console's "Combined" sheet repeats the Equity and Mutual Funds sheets.
    const names = wb.SheetNames.length > 1 ? wb.SheetNames.filter(n => !/combined/i.test(n)) : wb.SheetNames;
    const out = [];
    for (const n of names) {
      const label = `${f.name} › ${n}`;
      try {
        const parsed = H.importers.parse(XLSX.utils.sheet_to_csv(wb.Sheets[n], { blankrows: false }), label);
        out.push(`<b>${esc(label)}</b> (${parsed.label}): ${esc(H.importers.apply(S.state, parsed, label).join('; '))}`);
      } catch (e) { out.push(`<span style="color:#ffb4b4">${esc(label)}: sheet skipped (columns not recognised)</span>`); }
    }
    return out;
  }
  async function importFiles(files) {
    const msgs = [];
    if (S.state.isSample) {
      // Sample trades use real stock ISINs, so they would mix into real holdings.
      if (!confirm('The sample portfolio is loaded. Remove it before importing your files?')) return;
      S.clear();
    }
    for (const f of files) {
      try {
        if (/\.xlsx?$/i.test(f.name)) { msgs.push(...await importExcel(f)); continue; }
        if (/\.pdf$/i.test(f.name)) {
          const parsed = await H.cas.read(f, S.state);
          const notes = parsed.holdings.length ? H.importers.apply(S.state, parsed, f.name) : [];
          if (parsed.alreadyHeld) notes.push(`${parsed.alreadyHeld} funds skipped (already in your Zerodha holdings)`);
          msgs.push(`<b>${esc(f.name)}</b> (CAS PDF): ${esc(notes.join('; '))}`);
          continue;
        }
        const text = await U.readFile(f);
        if (/^\s*\{/.test(text)) { S.restore(text); msgs.push(`${esc(f.name)}: backup restored`); continue; }
        const parsed = H.importers.parse(text, f.name);
        const notes = H.importers.apply(S.state, parsed, f.name);
        msgs.push(`<b>${esc(f.name)}</b> (${parsed.label}): ${esc(notes.join('; '))}`);
      } catch (e) { msgs.push(`<span style="color:#ffb4b4">${esc(e.message)}</span>`); }
    }
    S.save(); render();
    toast(msgs.join('<br>'), 7000);
  }
  function loadSamples() {
    if (!S.isEmpty() && !confirm('Replace the current data with the sample portfolio? Download a backup first if you want to keep it.')) return;
    S.clear();
    for (const s of H.SAMPLES) H.importers.apply(S.state, H.importers.parse(s.text, s.name), s.name);
    Object.assign(S.state.plan.mf, { newMoney: 100000, sip: 50000 });
    // Sample targets follow the MF report's model portfolio.
    const t = { 'PARAG PARIKH': 25, 'HDFC FLEXI': 25, 'S&P 500': 25, 'UTI GOLD': 25 };
    for (const h of S.state.holdings.mf) S.override(h.key).target = Object.keys(t).filter(k => h.symbol.includes(k)).map(k => t[k])[0] || 0;
    S.state.isSample = true;
    S.save(); render();
    toast('Sample portfolio loaded. MF targets are pre-set to show a rebalance: open the MF portfolio tab.', 6000);
  }

  function holdingsCSV() {
    const rows = [['Portfolio', 'Symbol', 'ISIN', 'Name', 'Sector', 'Quantity', 'Average price', 'Last price', 'Value', 'Asset class', 'Tax class', 'Exit load %', 'Exit load days', 'Target %']];
    for (const r of V.rows) rows.push([r.portfolio === 'mf' ? 'MF' : 'Stock', r.symbol, r.isin, r.name, r.sector || '', U.round(r.qty, 4), U.round(r.avg, 4), U.round(r.price, 4),
      U.round(r.value), r.cls.assetClass, r.cls.taxClass, r.cls.exitLoadPct, r.cls.exitLoadDays, r.cls.target ?? '']);
    return U.toCSV(rows);
  }
  function tradesCSV() {
    const rows = [['Portfolio', 'Symbol', 'ISIN', 'Date', 'Type', 'Quantity', 'Price', 'Trade ID']];
    for (const t of S.state.trades) rows.push([t.portfolio === 'mf' ? 'MF' : 'Stock', t.symbol, t.isin, t.date, t.type, t.qty, t.price, t.tradeId || '']);
    return U.toCSV(rows);
  }

  /* ---------- top band ---------- */
  function renderBand() {
    const v = V, t = S.state.targets;
    if (!v.rows.length) { $('band').innerHTML = `<div class="kpis"><div class="kpi"><div class="l">Portfolio</div><div class="v">—</div></div></div><div class="muted">Upload data to see Equity / Debt / Gold / International split.</div>`; return; }
    const pnl = v.total - v.cost;
    const tSum = Object.values(t).reduce((a, b) => a + (+b || 0), 0) || 100;
    const rows = Object.entries(E.ASSET).map(([k, label]) => {
      const pct = v.total ? v.byAsset[k] / v.total * 100 : 0, tp = (+t[k] || 0) / tSum * 100;
      const gap = v.total * tp / 100 - v.byAsset[k];
      return `<div class="alloc-row"><div><b>${label}</b></div>
        <div class="bar" title="Current ${U.pct(pct)} · target ${U.pct(tp)}"><span style="width:${Math.min(100, pct)}%;background:${COLORS[k]}"></span><i style="left:${Math.min(100, tp)}%"></i></div>
        <div class="gap">${U.pct(pct)} <span class="muted">/ target ${U.pct(tp, 0)}</span> · ${Math.abs(gap) < v.total * 0.005 ? '<span class="muted">on target</span>' : gap > 0 ? `<span class="pos">add ${U.inr(gap)}</span>` : `<span class="neg">reduce ${U.inr(-gap)}</span>`}</div></div>`;
    }).join('');
    $('band').innerHTML = `<div class="kpis">
      <div class="kpi"><div class="l">Current value</div><div class="v">${U.inr(v.total)}</div></div>
      <div class="kpi"><div class="l">Invested</div><div class="v">${U.inr(v.cost)}</div></div>
      <div class="kpi"><div class="l">Unrealised P&amp;L</div><div class="v">${money(pnl)}</div><div class="small">${U.pct(v.cost ? pnl / v.cost * 100 : 0)}</div></div>
      <div class="kpi"><div class="l">Holdings</div><div class="v">${v.rows.length}</div><div class="small">${v.rows.filter(r => r.portfolio === 'stock').length} stocks · ${v.rows.filter(r => r.portfolio === 'mf').length} MFs</div></div>
    </div><div>${rows}<div class="small">Red marker = target (set in <a href="#data">Data &amp; settings</a>). Covers stocks and MFs together.</div></div>`;
  }

  /* ---------- charts tab ---------- */
  function renderCharts() {
    const el = $('tab-charts');
    if (!V.rows.length) { el.innerHTML = emptyState() + indicatorsPanel(); mountTradingView(); loadSentiment(); return; }
    el.innerHTML = `<div class="grid">
      <div class="panel"><h2>Asset allocation</h2><div class="chart-box"><canvas id="cAlloc"></canvas></div></div>
      <div class="panel"><h2>Current vs target (%)</h2><div class="chart-box"><canvas id="cTarget"></canvas></div></div>
      <div class="panel"><h2>Top holdings</h2><div class="chart-box"><canvas id="cTop"></canvas></div></div>
      <div class="panel"><h2>Unrealised P&amp;L by holding</h2><div class="chart-box"><canvas id="cPnl"></canvas></div></div>
      <div class="panel"><h2>Stocks by sector</h2><div class="chart-box"><canvas id="cSector"></canvas></div></div>
      ${S.state.settings.showTax ? `<div class="panel"><h2>Tax status: what can be sold now</h2><div class="chart-box"><canvas id="cTax"></canvas></div>
        <p class="small">Free = no exit load and no short-term gain. Locked units become free on the dates shown in the portfolio tabs.</p></div>` : ''}
    </div>${indicatorsPanel()}`;
    const keys = Object.keys(E.ASSET);
    chart('cAlloc', { type: 'doughnut', data: { labels: keys.map(k => E.ASSET[k]), datasets: [{ data: keys.map(k => U.round(V.byAsset[k])), backgroundColor: keys.map(k => COLORS[k]) }] },
      options: { plugins: { tooltip: { callbacks: { label: c => `${c.label}: ${U.inr(c.raw)} (${U.pct(c.raw / V.total * 100)})` } } } } });
    const t = S.state.targets, tSum = Object.values(t).reduce((a, b) => a + (+b || 0), 0) || 100;
    chart('cTarget', { type: 'bar', data: { labels: keys.map(k => E.ASSET[k]), datasets: [
      { label: 'Current', data: keys.map(k => U.round(V.byAsset[k] / V.total * 100, 1)), backgroundColor: '#1f7a8c' },
      { label: 'Target', data: keys.map(k => U.round((+t[k] || 0) / tSum * 100, 1)), backgroundColor: '#c77d00' }] } });
    const top = V.rows.slice().sort((a, b) => b.value - a.value).slice(0, 12);
    chart('cTop', { type: 'bar', data: { labels: top.map(r => r.symbol.slice(0, 28)), datasets: [{ label: 'Value', data: top.map(r => U.round(r.value)), backgroundColor: top.map(r => COLORS[r.cls.assetClass]) }] },
      options: { indexAxis: 'y', plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => `${U.inr(c.raw)} · ${U.pct(top[c.dataIndex].weightAll)} of total` } } } } });
    const pr = V.rows.slice().sort((a, b) => b.pnl - a.pnl);
    chart('cPnl', { type: 'bar', data: { labels: pr.map(r => r.symbol.slice(0, 28)), datasets: [{ label: 'P&L', data: pr.map(r => U.round(r.pnl)), backgroundColor: pr.map(r => r.pnl >= 0 ? '#1b7f3b' : '#b23a48') }] },
      options: { indexAxis: 'y', plugins: { legend: { display: false }, tooltip: { callbacks: { label: c => `${U.inr(c.raw)} (${U.pct(pr[c.dataIndex].pnlPct)})` } } } } });
    const sec = {};
    V.rows.filter(r => r.portfolio === 'stock').forEach(r => { const k = r.sector || (r.cls.assetClass === 'equity' ? 'Unclassified' : E.ASSET[r.cls.assetClass]); sec[k] = (sec[k] || 0) + r.value; });
    const sk = Object.keys(sec).sort((a, b) => sec[b] - sec[a]);
    chart('cSector', { type: 'doughnut', data: { labels: sk, datasets: [{ data: sk.map(k => U.round(sec[k])), backgroundColor: PALETTE }] },
      options: { plugins: { legend: { position: 'right' }, tooltip: { callbacks: { label: c => `${c.label}: ${U.inr(c.raw)}` } } } } });
    const ports = ['stock', 'mf'], sum = (p, k) => V.rows.filter(r => r.portfolio === p).reduce((a, r) => a + r.split[k], 0);
    chart('cTax', { type: 'bar', data: { labels: ['Stocks', 'Mutual funds'], datasets: [
      { label: 'Free to sell', data: ports.map(p => U.round(sum(p, 'free'))), backgroundColor: '#1b7f3b' },
      { label: 'Short-term gain', data: ports.map(p => U.round(sum(p, 'stLocked'))), backgroundColor: '#c77d00' },
      { label: 'Inside exit load', data: ports.map(p => U.round(sum(p, 'loadLocked'))), backgroundColor: '#b23a48' }] },
      options: { scales: { x: { stacked: true }, y: { stacked: true } }, plugins: { tooltip: { callbacks: { label: c => `${c.dataset.label}: ${U.inr(c.raw)}` } } } } });
    mountTradingView();
    loadSentiment();
  }

  /* ---------- live sentiment (Tickertape MMI, CNN Fear & Greed) ---------- */
  async function loadSentiment(force = false) {
    const st = S.state.sentiment || (S.state.sentiment = {});
    paintSentiment();
    if (!force && st.at && st.mmi && st.fg && Date.now() - Date.parse(st.at) < 3600e3) return;
    await Promise.all(H.FUNDS.sentiment.map(async s => {
      try {
        const j = await (await fetch(s.api, { signal: AbortSignal.timeout(8000) })).json();
        if (s.id === 'mmi') st.mmi = { value: +j.data.indicator, date: j.data.date };
        else st.fg = { value: +j.fear_and_greed.score, date: j.fear_and_greed.timestamp };
      } catch (e) {
        if (s.id === 'mmi') await mmiFallback(st);
      }
    }));
    st.at = new Date().toISOString();
    S.save(); paintSentiment();
  }
  // Goodreturns republishes Tickertape's MMI in a hidden input on its page.
  async function mmiFallback(st) {
    try {
      const html = await (await fetch('https://www.goodreturns.in/market-mood-index.html', { signal: AbortSignal.timeout(10000) })).text();
      const doc = new DOMParser().parseFromString(html, 'text/html');
      const v = parseFloat(doc.getElementById('market-fng-gauge-value')?.value);
      if (v >= 0 && v <= 100) st.mmi = { value: v, date: new Date().toISOString(), source: 'goodreturns.in' };
    } catch (e) { /* keep the last saved reading */ }
  }
  function paintSentiment() {
    const st = S.state.sentiment || {};
    for (const s of H.FUNDS.sentiment) {
      const el = $('sent-' + s.id);
      if (!el) continue;
      const d = st[s.id];
      if (!d || !isFinite(d.value)) { el.innerHTML = `<div class="small">${esc(s.name)}</div><div class="v muted">…</div><div class="s">loading · <a href="${s.url}" target="_blank" rel="noopener">source</a></div>`; continue; }
      const z = s.zones.find(x => d.value < x[0]) || s.zones.at(-1);
      let lo = 0;
      const bar = s.zones.map(([hi, , c]) => { const w = Math.min(hi, 100) - lo; lo = Math.min(hi, 100); return `<span style="flex:${w};background:${c}"></span>`; }).join('');
      el.innerHTML = `<div class="small">${esc(s.name)}</div>
        <div class="v" style="color:${z[2]}">${d.value.toFixed(1)} <span style="font-size:14px">${z[1]}</span></div>
        <div class="gauge">${bar}<i style="left:${Math.max(0, Math.min(100, d.value))}%"></i></div>
        <div class="s">as of ${esc(new Date(d.date).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }))} · <a href="${s.url}" target="_blank" rel="noopener">source</a></div>`;
    }
  }
  function indicatorsPanel() {
    return `<div class="panel"><h2>Market indicators</h2>
      <div class="cards">${H.FUNDS.sentiment.map(s => `<div class="card" id="sent-${s.id}"></div>`).join('')}${H.FUNDS.indicators.map(i => `<div class="card"><div class="small">${esc(i.name)}</div><div class="v">${esc(i.value || '↗')}</div>
        <div class="s">${esc(i.note)} · <a href="${i.url}" target="_blank" rel="noopener">live</a></div></div>`).join('')}</div>
      <p class="small">Mood indices update live (refreshed hourly). Other values as of ${esc(H.FUNDS.asOf)} from the <a href="${H.FUNDS.source}#charts" target="_blank">MF report</a>; follow the links for live readings. The free TradingView widget can't show NSE indices or the MOVE index, so the Nifty 50 is shown through the Nifty BeES ETF on BSE.</p>
      <div id="tvWidget" style="height:440px;margin-top:10px"></div></div>`;
  }
  function mountTradingView(tabs = H.FUNDS.marketTabs) {
    const host = $('tvWidget');
    if (!host || !navigator.onLine) return;
    host.innerHTML = '<div class="tradingview-widget-container"><div class="tradingview-widget-container__widget"></div></div>';
    const s = document.createElement('script');
    s.src = 'https://s3.tradingview.com/external-embedding/embed-widget-market-overview.js';
    s.async = true;
    s.textContent = JSON.stringify({
      colorTheme: 'light', dateRange: '12M', showChart: true, locale: 'en', width: '100%', height: 440, isTransparent: false,
      tabs: tabs.map(t => ({ title: t.title, symbols: t.symbols.map(([sym, d]) => ({ s: sym, d })) })),
    });
    host.firstChild.appendChild(s);
  }

  /* ---------- fund analysis tab ---------- */
  function renderFunds() {
    const mf = V.rows.filter(r => r.portfolio === 'mf'), F = H.FUNDS;
    const held = f => mf.filter(r => f.match.test(textOf(r))).reduce((a, r) => a + r.value, 0);
    const n = (v, d = 2, suf = '') => v == null ? '—' : v.toFixed(d) + suf;
    let html = `<div class="panel"><h2>Recommended funds (from the MF report, ${esc(F.asOf)})</h2>
      <p class="small">${esc(F.metricsNote)} Two funds per category with holding overlap under 50%. Full reasoning in the <a href="${F.source}" target="_blank">report</a>.</p>`;
    for (const c of F.categories) {
      html += `<h3>${esc(c.name)} <span class="tag ${c.overlap < 50 ? 'buy' : 'warn'}">overlap ${c.overlap >= 100 ? '≈100% (same metal, use one)' : U.pct(c.overlap)}</span></h3>
      <div class="table-wrap"><table><tr><th>Fund</th><th>Role</th><th class="n">1Y</th><th class="n">3Y</th><th class="n">SD</th><th class="n">Sortino</th><th class="n">Alpha</th><th class="n">Up cap.</th><th class="n">Down cap.</th><th>Fund managers</th><th class="n">You hold</th><th>Why</th></tr>
      ${c.funds.map(f => { const h = held(f); const sw = E.decisions(S.state).swap.find(x => E.sameFund(x.from, f.name)); return `<tr><td><b>${esc(f.name)}</b>${sw ? ` <span class="tag warn">replaced by ${esc(sw.to)} (your decision)</span>` : ''}</td><td>${esc(f.role)}</td><td class="n">${n(f.r1, 1, '%')}</td><td class="n">${n(f.r3, 1, '%')}</td><td class="n">${n(f.sd, 1)}</td><td class="n">${n(f.sortino)}</td><td class="n">${n(f.alpha)}</td><td class="n">${n(f.up, 0, '%')}</td><td class="n">${n(f.down, 1, '%')}</td>
        <td>${esc(f.managers)}${f.mgrFlag ? ` <span class="tag ${f.mgrFlag === 'verify' ? 'warn' : 'sell'}">${esc(f.mgrFlag)}</span>` : ''}</td>
        <td class="n">${h ? `<span class="tag buy">${U.inr(h)}</span>` : '<span class="muted">—</span>'}</td><td class="small">${esc(f.why)}</td></tr>`; }).join('')}</table></div>`;
    }
    html += `<h3>Alternates</h3><ul>${F.alternates.map(a => `<li><b>${esc(a.name)}</b> — ${esc(a.note)}</li>`).join('')}</ul></div>`;

    const others = mf.map(r => ({ r, m: fundMatch(r) })).filter(x => !x.m || x.m.kind !== 'pick');
    html += `<div class="panel"><h2>Your funds that are not on the recommended list</h2>`;
    if (!mf.length) html += '<p class="muted">Upload your MF holdings to compare.</p>';
    else if (!others.length) html += '<div class="callout good">All your funds are recommended picks.</div>';
    else html += `<div class="table-wrap"><table><tr><th>Fund</th><th class="n">Value</th><th class="n">% of MFs</th><th>Status</th></tr>
      ${others.map(({ r, m }) => `<tr><td>${esc(r.symbol)}${r.cls.thematic ? ' <span class="tag sell">thematic</span>' : ''}</td><td class="n">${U.inr(r.value)}</td><td class="n">${U.pct(r.weight)}</td>
        <td>${m?.kind === 'keep' || m?.kind === 'swapTo' || m?.kind === 'swapFrom' ? `<span class="tag buy">your decision</span> ${esc(decisionNote(m))}` : m?.kind === 'alt' ? `<span class="tag info">alternate</span> ${esc(m.a.note)}` : m?.kind === 'exit' ? `<span class="tag sell">exit / reduce</span> ${esc(m.x.note)}` : r.cls.thematic ? 'Thematic: breaks the "no thematic" rule' : r.cls.assetClass === 'debt' ? 'Debt / liquid: fine for short-term money' : 'Not reviewed in the report'}</td></tr>`).join('')}</table></div>`;
    $('tab-funds').innerHTML = html + '</div>';
  }

  /* ---------- portfolio tabs ---------- */
  function renderPortfolio(p) {
    const el = $('tab-' + p);
    const rows = V.rows.filter(r => r.portfolio === p);
    const label = p === 'mf' ? 'mutual fund' : 'stock';
    if (!rows.length) { el.innerHTML = emptyState(); return; }
    const s = S.state.settings, plan = S.state.plan[p], T = !!s.showTax;
    const reb = E.rebalance(V, S.state, p);
    const fl = p === 'mf' ? E.flows(V, S.state) : null;
    const hv = E.harvest(V, S.state, p, reb);
    const pv = rows.reduce((a, r) => a + r.value, 0), pc = rows.reduce((a, r) => a + r.cost, 0);
    const free = rows.reduce((a, r) => a + r.split.free, 0);
    const booked = V.booked[p], bookedSum = booked.stEq + booked.ltEq + booked.stOth + booked.ltOth;

    const opt = (obj, cur) => Object.entries(obj).map(([k, v]) => `<option value="${k}" ${k === cur ? 'selected' : ''}>${esc(typeof v === 'string' ? v : v.label)}</option>`).join('');
    const holdingRows = rows.map(r => {
      const m = p === 'mf' ? fundMatch(r) : null;
      const tags = (m?.kind === 'keep' || m?.kind === 'swapTo' ? `<span class="tag buy" title="${esc(decisionNote(m))}">your decision: keep</span>` : m?.kind === 'swapFrom' ? `<span class="tag warn" title="${esc(decisionNote(m))}">not used (your decision)</span>` : '') +
        (r.cls.thematic && !m?.kind?.startsWith('keep') ? '<span class="tag sell">thematic</span>' : '') +
        (m?.kind === 'pick' ? `<span class="tag buy">${esc(m.f.role)}</span>` : m?.kind === 'alt' ? '<span class="tag info">alternate</span>' : m?.kind === 'exit' ? '<span class="tag sell">exit</span>' : '') +
        (r.warnings.length ? `<span class="tag warn" title="${esc(r.warnings.join(' '))}">check</span>` : '');
      const lots = `<details><summary>${r.lots.length} lot${r.lots.length === 1 ? '' : 's'}</summary><table>
        <tr><th>Bought</th><th class="n">Units</th><th class="n">Cost</th><th class="n">Gain</th><th>Term</th><th>Long-term from</th><th>No exit load from</th><th>Status</th></tr>
        ${r.lots.map(l => `<tr><td>${l.date ? U.fmtDate(l.date) : '<i>unknown</i>'}</td><td class="n">${U.qty(l.qty)}</td><td class="n">${U.round(l.price, 2)}</td><td class="n">${money(l.gain)}</td>
          <td>${E.TAX[r.cls.taxClass].ltMonths == null ? 'slab' : l.term.toUpperCase()}</td><td>${l.ltFrom ? U.fmtDate(l.ltFrom) : '—'}</td><td>${l.loadFreeFrom ? U.fmtDate(l.loadFreeFrom) : '—'}</td>
          <td>${l.inLoad ? '<span class="tag sell">exit load</span>' : l.stLocked ? '<span class="tag warn">short-term</span>' : '<span class="tag buy">free</span>'}</td></tr>`).join('')}</table>
        ${r.warnings.map(w => `<div class="small">⚠ ${esc(w)}</div>`).join('')}</details>`;
      return `<tr data-key="${esc(r.key)}">
        <td><b>${esc(r.symbol)}</b>${tags}${r.source ? ` <span class="tag info">${esc(r.source)}</span>` : ''}${r.planned ? ' <span class="tag warn">planned — no units yet</span> <button class="danger" data-del-planned title="Remove planned fund">✕</button>' : ''}${r.sector ? `<div class="small">${esc(r.sector)}</div>` : ''}${r.planned || !T ? '' : lots}</td>
        <td class="n">${r.planned ? '—' : U.qty(r.qty)}</td><td class="n">${r.planned ? '—' : U.round(r.avg, 2)}</td><td class="n">${r.planned ? '—' : U.round(r.price, 2)}</td><td class="n">${U.inr(r.value)}</td>
        <td class="n">${money(r.pnl)}<div class="small">${U.pct(r.pnlPct)}</div>${r.xirr != null ? `<div class="small" title="Annualised return from the tradebook cash flows">XIRR ${U.pct(r.xirr)}</div>` : ''}</td><td class="n">${U.pct(r.weight)}</td>
        <td><select data-f="assetClass">${opt(E.ASSET, r.cls.assetClass)}</select></td>
        ${T ? `<td><select data-f="taxClass">${opt(E.TAX, r.cls.taxClass)}</select></td>
        <td class="n"><input class="sm" type="number" step="0.05" min="0" data-f="exitLoadPct" value="${r.cls.exitLoadPct}" title="Exit load %">%
          <input class="sm" type="number" step="1" min="0" data-f="exitLoadDays" value="${r.cls.exitLoadDays}" title="Applies if sold within this many days"> d</td>` : ''}
        <td class="n"><input class="sm" type="number" step="0.5" min="0" max="100" data-f="target" value="${r.cls.target ?? ''}" placeholder="${U.round(r.weight, 1)}">%</td></tr>`;
    }).join('');
    const tSum = rows.reduce((a, r) => a + (+r.cls.target || 0), 0);

    const tradeRows = reb.lines.slice().sort((a, b) => (b.sell ? 1 : 0) - (a.sell ? 1 : 0)).filter(l => (l.sell && (l.sell.qty > 1e-6 || l.sell.deferredQty > 1e-6)) || l.buy > 1).map(l => {
      if (l.sell) {
        const sl = l.sell, lt = sl.parts.filter(x => x.term === 'lt').reduce((a, x) => a + x.gain, 0), st = sl.gain - lt;
        return `<tr><td><span class="tag sell">SELL</span></td><td>${esc(l.r.symbol)}</td><td class="n">${U.qty(sl.qty)}</td><td class="n">${U.inr(sl.gross)}</td>${T ? `<td class="n">${sl.load ? U.inr(sl.load) : '—'}</td>
          <td class="n">${sl.qty ? `${money(sl.gain)}<div class="small">ST ${U.inr(st)} · LT ${U.inr(lt)}</div>` : '—'}</td>` : ''}
          <td>${sl.deferredQty > 1e-6 ? `<span class="tag warn">defer</span> ${U.qty(sl.deferredQty)} units (${U.inr(sl.deferredQty * l.r.price)}) — ${esc(sl.reason)}${sl.deferredUntil ? `, free from ${U.fmtDate(sl.deferredUntil)}` : ''}` : l.target === 0 ? 'Full exit' : 'Trim to target'}</td></tr>`;
      }
      return `<tr><td><span class="tag buy">BUY</span></td><td>${esc(l.r.symbol)}</td><td class="n">${l.r.price ? U.qty(l.buy / l.r.price) : '—'}</td><td class="n">${U.inr(l.buy)}</td>${T ? '<td class="n">—</td><td class="n">—</td>' : ''}<td>${l.r.planned ? 'New fund. ' : ''}${l.buy < l.diff - 1 ? `Gap left: ${U.inr(l.diff - l.buy)} (via SIP)` : 'To target'}</td></tr>`;
    }).join('');

    const tx = reb.tax, nb = reb.newGains;
    el.innerHTML = `
    <div class="panel"><h2>${p === 'mf' ? 'Mutual fund' : 'Stocks'} portfolio — current status</h2>
      <div class="cards">
        <div class="card"><div class="small">Value</div><div class="v">${U.inr(pv)}</div><div class="s">${U.pct(V.total ? pv / V.total * 100 : 0)} of everything</div></div>
        <div class="card"><div class="small">Invested</div><div class="v">${U.inr(pc)}</div></div>
        <div class="card"><div class="small">Unrealised P&amp;L</div><div class="v">${money(pv - pc)}</div><div class="s">${U.pct(pc ? (pv / pc - 1) * 100 : 0)}</div></div>
        ${S.state.settings.useTradebooks ? `<div class="card"><div class="small">XIRR (current holdings)</div><div class="v">${V.xirrBy[p] != null ? U.pct(V.xirrBy[p]) : '—'}</div><div class="s">${V.xirrBy[p] != null ? 'annualised, from tradebook cash flows' : 'needs every unit dated by the tradebooks'}</div></div>` : ''}
        ${T ? `<div class="card"><div class="small">Free to sell today</div><div class="v">${U.pct(pv ? free / pv * 100 : 0, 0)}</div><div class="s">no exit load, no short-term gain</div></div>
        <div class="card"><div class="small">Gains booked ${U.fyLabel()}</div><div class="v">${V.ctx[p].holdingsOnly ? '—' : money(bookedSum)}</div><div class="s">${V.ctx[p].holdingsOnly ? 'not tracked (holdings only)' : 'from the tradebook'}</div></div>` : ''}
      </div></div>

    <div class="panel"><h2>Holdings</h2>
      ${p === 'stock' ? tradingNote() : ''}
      ${(() => {
        if (!T) return '';
        const c = V.ctx[p], real = rows.filter(r => !r.planned);
        if (c.holdingsOnly) {
          if (p === 'stock') {
            const known = real.filter(r => r.ltQty != null).length;
            return known ? `<div class="callout">Using the holdings file only: units, average cost and the long-term / short-term split come from Console's <i>Quantity Long Term</i> column. A sale uses long-term units first (FIFO); short-term units show no "long-term from" date because the file doesn't have purchase dates.</div>`
              : '<div class="callout warn">This holdings upload has no long-term quantity column, so every unit is treated as long-term. Re-upload the Console holdings file (CSV or Excel) to get the long-term / short-term split.</div>';
          }
          return '<div class="callout warn">Using the holdings file only: Console\'s MF holdings have no purchase dates or long-term split, so every unit is treated as long-term and outside the exit load. Recent SIP units may in fact carry short-term tax or a 1% exit load; check before selling, or turn on tradebooks in Data &amp; settings.</div>';
        }
        const gaps = real.filter(r => r.lots.some(l => l.assumed || !l.date));
        if (!c.lastTrade) return '<div class="callout warn">No tradebook uploaded for this portfolio: purchase dates are unknown, so every unit is treated as long-term and outside exit load.</div>';
        return gaps.length ? `<div class="callout">Units are taken from your holdings file. Tradebooks run to <b>${U.fmtDate(c.lastTrade)}</b>; <b>${gaps.length}</b> of ${real.length} holdings (${U.inr(gaps.reduce((a, r) => a + r.value, 0))}) have units the tradebooks don't explain, treated as ${c.mode === 'recent' ? 'bought after that date (short-term)' : 'bought before the first tradebook (long-term)'}. Change this in Data &amp; settings, or upload a tradebook up to today.</div>` : `<div class="callout good">Every unit in the holdings file is dated by the tradebooks (to ${U.fmtDate(c.lastTrade)}).</div>`;
      })()}
      ${p === 'mf' ? `<div class="actions" style="margin-bottom:6px"><button class="primary" data-apply-model>Apply MF report model targets</button>
        <span class="small">Sets the report's Section 9 targets (9 funds; funds you don't hold yet are added as <i>planned</i>), 0% for every other fund, and the monthly SIP to your current SIP total.</span></div>` : ''}
      ${p === 'mf' ? `<div class="actions" style="margin-bottom:6px"><button data-amfi>Refresh NAVs from AMFI</button><span class="small">${S.state.amfiAt ? 'Last: ' + new Date(S.state.amfiAt).toLocaleString() : 'NAVs are from your last upload.'}</span></div>` : ''}
      <p class="small">${T ? 'Asset class, tax class and exit load are guessed from the name; correct them if needed (saved automatically).' : 'Asset class is guessed from the name; correct it if needed (saved automatically).'} Set a <b>target %</b> for each ${label} to plan a rebalance (0 = exit; blank = 0 once any target is set). Targets now add up to <b class="${Math.abs(tSum - 100) < 0.05 || !tSum ? '' : 'neg'}">${U.round(tSum, 1)}%</b>.</p>
      <div class="table-wrap"><table id="hold-${p}"><tr><th>${p === 'mf' ? 'Fund' : 'Stock'}</th><th class="n">Units</th><th class="n">Avg</th><th class="n">Price</th><th class="n">Value</th><th class="n">P&amp;L</th><th class="n">Weight</th><th>Asset class</th>${T ? '<th>Tax class</th><th class="n">Exit load</th>' : ''}<th class="n">Target</th></tr>${holdingRows}</table></div></div>

    ${p === 'mf' ? flowsPanel(fl, rows) : ''}

    <div class="panel"><h2>${T ? 'Rebalancing (tax and exit-load aware)' : 'Rebalancing to targets'}</h2>
      <div class="actions" style="margin-bottom:8px">
        <label class="inline">New money ₹ <input type="number" min="0" step="1000" data-plan="newMoney" value="${plan.newMoney || 0}"></label>
        <label class="inline">Monthly SIP ₹ <input type="number" min="0" step="500" data-plan="sip" value="${plan.sip || 0}"></label>
        ${T ? `<label class="inline"><input type="checkbox" data-set="deferLocked" ${s.deferLocked ? 'checked' : ''}> Defer units with short-term gain or exit load</label>
        <label class="inline"><input type="checkbox" data-set="capToExemption" ${s.capToExemption ? 'checked' : ''}> Keep equity LTCG within the ${U.inr(s.ltcgExemption)} exemption this FY</label>` : ''}
      </div>
      ${reb.notes.map(n => `<div class="callout warn">${esc(n)}</div>`).join('')}
      <div class="cards">
        <div class="card"><div class="small">Sell</div><div class="v">${U.inr(reb.totals.sellGross)}</div>${T ? `<div class="s">after exit loads ${U.inr(reb.totals.sellGross - reb.totals.load)}</div>` : ''}</div>
        ${T ? `<div class="card"><div class="small">Exit loads</div><div class="v ${reb.totals.load ? 'neg' : ''}">${U.inr(reb.totals.load)}</div></div>
        <div class="card"><div class="small">Gain realised</div><div class="v">${money(reb.totals.gain)}</div><div class="s">ST eq ${U.inr(nb.stEq)} · LT eq ${U.inr(nb.ltEq)} · other ${U.inr(nb.stOth + nb.ltOth)}</div></div>
        <div class="card"><div class="small">Extra tax (est.)</div><div class="v ${tx.extra > 1 ? 'neg' : ''}">${U.inr(Math.max(0, tx.extra))}</div><div class="s">LTCG exemption left after: ${U.inr(tx.after.exemptLeft)}</div></div>` : ''}
        <div class="card"><div class="small">Buy</div><div class="v">${U.inr(reb.totals.buys)}</div><div class="s">new money ${U.inr(reb.newMoney)}</div></div>
        ${T ? `<div class="card"><div class="small">Deferred</div><div class="v">${U.inr(reb.totals.deferredValue)}</div><div class="s">sell later when free</div></div>` : ''}
      </div>
      <h3>Trade list</h3>
      ${tradeRows ? `<div class="table-wrap"><table><tr><th>Action</th><th>${p === 'mf' ? 'Fund' : 'Stock'}</th><th class="n">Units</th><th class="n">Amount</th>${T ? '<th class="n">Exit load</th><th class="n">Gain</th>' : ''}<th>Note</th></tr>${tradeRows}</table></div>
        <button style="margin-top:8px" data-dl="trades-${p}">Download trade list CSV</button>` : '<p class="muted">No trades needed.</p>'}
      ${T ? `<p class="small">Sales are FIFO (oldest units first). Tax is the extra tax this rebalance adds to gains already booked in ${U.fyLabel()}, after loss set-off and the LTCG exemption; slab ${s.slab}%, cess ${s.cess}% (change in Data &amp; settings).</p>` : '<p class="small">Tax and exit loads are not considered (turn them on in Data &amp; settings). Spread large switches over a few months rather than doing them in one go.</p>'}

      <h3>SIP split</h3>
      ${fl && fl.sipTotal ? `<p class="small">Your active SIPs total <b>${U.inr(fl.sipTotal, false)}/month</b>${Math.round(fl.sipTotal) !== Math.round(plan.sip || 0) ? ` <button data-use-sip="${Math.round(fl.sipTotal)}">Use this as the monthly SIP</button>` : ''}</p>` : ''}
      ${!rows.some(r => r.cls.target != null && r.cls.target !== '') ? `<p class="muted">Set a target % for each ${label} in the Holdings table to get a suggested SIP split and the change against your current SIPs.</p>` : plan.sip ? `<div class="table-wrap"><table><tr><th>${p === 'mf' ? 'Fund' : 'Stock'}</th><th class="n">Target</th>${fl ? '<th class="n">SIP now</th>' : ''}<th class="n">Steady SIP (by target)</th><th class="n">Catch-up SIP (to close gaps)</th>${fl ? '<th class="n">Change vs now</th>' : ''}<th class="n">Months to close</th></tr>
        ${reb.lines.filter(l => l.target > 0 || l.sipCatchUp > 1 || (fl && fl.fundFor(l.r.symbol).sipIn > 0)).map(l => {
          const now = fl ? fl.fundFor(l.r.symbol).sipIn : 0, ch = l.sipCatchUp - now;
          return `<tr><td>${esc(l.r.symbol)}</td><td class="n">${U.pct(l.target)}</td>${fl ? `<td class="n">${now ? U.inr(now, false) : '—'}</td>` : ''}<td class="n">${U.inr(l.sipTarget, false)}</td><td class="n">${U.inr(l.sipCatchUp, false)}</td>${fl ? `<td class="n">${Math.abs(ch) < 1 ? '—' : `<span class="${ch > 0 ? 'pos' : 'neg'}">${ch > 0 ? '+' : ''}${U.inr(ch, false)}</span>${now && !l.sipCatchUp ? ' <span class="tag sell">stop</span>' : !now && l.sipCatchUp ? ' <span class="tag buy">start</span>' : ''}`}</td>` : ''}<td class="n">${l.monthsToClose || '—'}</td></tr>`;
        }).join('')}
        ${fl ? fl.funds.filter(x => !x.row && x.sipIn > 0).map(x => `<tr><td>${esc(x.name)} <span class="tag warn">not held yet</span></td><td class="n">—</td><td class="n">${U.inr(x.sipIn, false)}</td><td class="n">—</td><td class="n">—</td><td class="n"><span class="neg">−${U.inr(x.sipIn, false)}</span> <span class="tag sell">stop</span></td><td class="n">—</td></tr>`).join('') : ''}</table></div>
        <p class="small">Redirecting SIPs ${T ? 'is tax-free: ' : 'is the cheapest way to rebalance: '}use the catch-up split until gaps close, then the steady split.${reb.lines.some(l => l.target === 0 && l.r.value > 0) ? ' Stop SIPs in funds with 0% target.' : ''}${fl && fl.funds.some(x => !x.row && x.sipIn > 0) ? ' Funds you SIP into but don\'t hold yet have no target until their first units show up in a holdings upload; keep them only if they are part of your plan.' : ''}</p>` : '<p class="muted">Enter your monthly SIP above to see how to split it.</p>'}

      ${T ? `<h3>Tax harvesting ideas</h3>
      ${hv.gains.length || hv.losses.length ? `<ul>
        ${hv.gains.map(g => `<li><b>${esc(g.r.symbol)}</b>: sell and buy back ${U.qty(g.qty)} units to book ${U.inr(g.gain)} long-term gain tax-free (resets the cost). Units become short-term again.</li>`).join('')}
        ${hv.losses.map(g => `<li><b>${esc(g.r.symbol)}</b>: the oldest ${U.qty(g.qty)} units are at a loss of ${U.inr(-g.loss)} (${g.term === 'lt' ? 'long-term: offsets only LT gains' : 'short-term: offsets any gain'}). Booking it can cut tax on this year's gains.</li>`).join('')}
      </ul><p class="small">Equity LTCG exemption left this FY: ${U.inr(hv.exemptionLeft)}.</p>` : '<p class="muted">No harvesting ideas right now.</p>'}

      <h3>Gains already booked in ${U.fyLabel()} (${p === 'mf' ? 'MFs' : 'stocks'})</h3>
      <p>Short-term equity ${money(booked.stEq)} · long-term equity ${money(booked.ltEq)} · short-term other ${money(booked.stOth)} · long-term other ${money(booked.ltOth)}</p>` : ''}
    </div>`;

    el.querySelectorAll(`#hold-${p} [data-f]`).forEach(inp => inp.addEventListener('change', e => {
      const key = e.target.closest('tr').dataset.key, f = e.target.dataset.f, o = S.override(key);
      if (f === 'assetClass' || f === 'taxClass') o[f] = e.target.value;
      else if (e.target.value === '') delete o[f];
      else o[f] = +e.target.value;
      S.save(); render();
    }));
    el.querySelectorAll('[data-plan]').forEach(inp => inp.addEventListener('change', e => { plan[e.target.dataset.plan] = +e.target.value || 0; S.save(); render(); }));
    el.querySelectorAll('[data-use-sip]').forEach(b => b.onclick = () => { plan.sip = +b.dataset.useSip; S.save(); render(); });
    el.querySelectorAll('[data-amfi]').forEach(b => b.onclick = refreshAmfi);
    el.querySelectorAll('[data-del-planned]').forEach(b => b.onclick = e => {
      const key = e.target.closest('tr').dataset.key;
      S.state.holdings[p] = S.state.holdings[p].filter(h => h.key !== key); delete S.state.overrides[key]; S.save(); render();
    });
    const am = el.querySelector('[data-apply-model]');
    if (am) am.onclick = () => applyModel(rows, fl);
    if (fl) bindFlows(el);
    el.querySelectorAll('[data-set]').forEach(inp => inp.addEventListener('change', e => { s[e.target.dataset.set] = e.target.checked; S.save(); render(); }));
    const dl = el.querySelector('[data-dl]');
    if (dl) dl.onclick = () => {
      const out = [['Action', 'Portfolio', 'Symbol', 'ISIN', 'Units', 'Amount', 'Exit load', 'Gain', 'Short-term gain', 'Long-term gain', 'Deferred units', 'Deferred until', 'Reason']];
      for (const l of reb.lines) {
        if (l.sell && (l.sell.qty > 1e-6 || l.sell.deferredQty > 1e-6)) {
          const lt = l.sell.parts.filter(x => x.term === 'lt').reduce((a, x) => a + x.gain, 0);
          out.push(['SELL', p, l.r.symbol, l.r.isin, U.round(l.sell.qty, 4), U.round(l.sell.gross), U.round(l.sell.load), U.round(l.sell.gain), U.round(l.sell.gain - lt), U.round(lt), U.round(l.sell.deferredQty, 4), l.sell.deferredUntil || '', l.sell.reason]);
        } else if (l.buy > 1) out.push(['BUY', p, l.r.symbol, l.r.isin, l.r.price ? U.round(l.buy / l.r.price, 4) : '', U.round(l.buy), '', '', '', '', '', '', '']);
      }
      U.download(`rebalance-${p}-${U.today()}.csv`, U.toCSV(out));
    };
  }

  /* ---------- SIPs and STPs ---------- */
  function applyModel(rows, fl) {
    if (rows.some(r => r.cls.target != null && r.cls.target !== '') && !confirm('Replace your current MF targets with the MF report model?')) return;
    const t = new Map();
    const picks = H.FUNDS.categories.flatMap(c => c.funds);
    const D = E.decisions(S.state);
    const added = [], real = rows.filter(r => !r.planned), mfTotal = real.reduce((a, r) => a + r.value, 0);
    // Funds you chose to keep stay at today's weight; the model's funds share the rest.
    const kept = real.filter(r => D.keep.some(k => E.sameFund(k.name, r.symbol)));
    kept.forEach(r => t.set(r.key, mfTotal ? U.round(r.value / mfTotal * 100, 2) : 0));
    const scale = (100 - [...t.values()].reduce((a, b) => a + b, 0)) / 100;
    for (const [name, pct0] of H.FUNDS.model) {
      const pct = U.round(pct0 * scale, 2);
      const sw = D.swap.find(x => E.sameFund(x.from, name));
      const f = picks.find(x => x.name === name);
      const want = sw ? sw.to : name;
      const held = sw ? rows.find(r => E.sameFund(want, r.symbol))
        : rows.find(r => !r.planned && f.match.test(textOf(r))) || rows.find(r => r.planned && E.sameFund(r.symbol, name));
      if (held) { t.set(held.key, (t.get(held.key) || 0) + pct); continue; }
      const key = 'PLAN:' + want.toUpperCase();
      S.state.holdings.mf.push({ key, portfolio: 'mf', symbol: want, isin: '', name: want, sector: '', category: '', qty: 0, avg: 0, price: 0, planned: true });
      t.set(key, pct); added.push(want);
    }
    // Planned funds you replaced with your own choice are dropped.
    S.state.holdings.mf = S.state.holdings.mf.filter(h => !(h.planned && D.swap.some(x => E.sameFund(x.from, h.symbol))));
    for (const h of S.state.holdings.mf) S.override(h.key).target = t.get(h.key) || 0;
    if (fl && fl.sipTotal) S.state.plan.mf.sip = Math.round(fl.sipTotal);
    S.save(); render();
    toast(`Model targets applied.${added.length ? ` Added as planned: ${esc(added.join(', '))}.` : ''} Review the trade list and SIP split below.`, 7000);
  }

  const FREQS = ['Monthly', 'Weekly', '15-days', 'Fortnightly', 'Daily', 'Quarterly'];
  function flowVerdict(name, row, anyTarget) {
    const probe = row || { portfolio: 'mf', name, symbol: '' };
    const m = fundMatch(probe), cls = row ? row.cls : E.autoClass(probe);
    if (m?.kind === 'keep' || m?.kind === 'swapTo') return ['buy', decisionNote(m)];
    if (m?.kind === 'swapFrom') return ['sell', decisionNote(m)];
    if (row && anyTarget && !row.cls.target) return ['sell', 'Stop: target 0%'];
    if (cls.thematic) return ['sell', 'Stop: thematic'];
    if (m?.kind === 'exit') return ['sell', m.x.note];
    if (m?.kind === 'pick') return ['buy', `${m.f.role} in the MF report`];
    if (m?.kind === 'alt') return ['info', `Alternate: ${m.a.note}`];
    return ['', 'Not reviewed in the MF report'];
  }
  function flowsPanel(fl, rows) {
    const anyTarget = rows.some(r => r.cls.target != null && r.cls.target !== '');
    const sips = fl.items.filter(i => i.f.type === 'SIP'), stps = fl.items.filter(i => i.f.type === 'STP');
    const opt = (list, cur) => list.map(x => `<option ${x === cur ? 'selected' : ''}>${x}</option>`).join('');
    const line = i => {
      const [cls, note] = flowVerdict(i.f.to, i.to.row, anyTarget);
      const src = i.from ? `${esc(i.from.name)}${i.from.monthsLeft ? `<div class="small">${U.inr(i.from.row.value)} left ≈ ${Math.round(i.from.monthsLeft)} months of STP</div>` : ''}` : '—';
      return `<tr data-id="${i.f.id}"><td><span class="tag ${i.f.type === 'SIP' ? 'info' : ''}">${i.f.type}</span></td><td>${src}</td><td>${esc(i.to.name)}${i.to.row ? '' : ' <span class="tag warn">not held</span>'}</td>
        <td class="n">${U.inr(i.f.amount, false)}</td><td>${esc(i.f.frequency)}</td><td class="n">${U.inr(i.monthly, false)}</td><td>${i.f.next ? U.fmtDate(i.f.next) : '—'}</td>
        <td><select data-flow-status>${opt(['Active', 'Paused'], i.f.status)}</select></td><td>${cls ? `<span class="tag ${cls}">${cls === 'sell' ? 'review' : cls === 'buy' ? 'ok' : 'alt'}</span> ` : ''}<span class="small">${esc(note)}</span></td>
        <td><button class="danger" data-flow-del title="Remove">✕</button></td></tr>`;
    };
    return `<div class="panel" id="flows"><h2>SIPs and STPs</h2>
      <div class="cards">
        <div class="card"><div class="small">Active SIPs</div><div class="v">${U.inr(fl.sipTotal, false)}</div><div class="s">per month · ${sips.filter(i => i.monthly).length} SIPs</div></div>
        <div class="card"><div class="small">Active STPs</div><div class="v">${U.inr(fl.stpTotal, false)}</div><div class="s">per month (weekly/15-day converted) · ${stps.filter(i => i.monthly).length} STPs</div></div>
        <div class="card"><div class="small">Into funds to review</div><div class="v ${fl.items.some(i => flowVerdict(i.f.to, i.to.row, anyTarget)[0] === 'sell' && i.monthly) ? 'neg' : ''}">${U.inr(fl.items.filter(i => flowVerdict(i.f.to, i.to.row, anyTarget)[0] === 'sell').reduce((a, i) => a + i.monthly, 0), false)}</div><div class="s">per month going into thematic / 0% target / exit funds</div></div>
      </div>
      ${fl.items.length ? `<div class="table-wrap" style="margin-top:10px"><table><tr><th>Type</th><th>From (STP)</th><th>Into</th><th class="n">Amount</th><th>Frequency</th><th class="n">≈ per month</th><th>Next</th><th>Status</th><th>Assessment</th><th></th></tr>${[...sips, ...stps].map(line).join('')}</table></div>` : '<p class="muted">No SIPs or STPs yet. Add them below or upload a SIP/STP CSV (template in Data &amp; settings).</p>'}
      <h3>Add a SIP or STP</h3>
      <div class="actions" id="flowAdd">
        <select data-k="type"><option>SIP</option><option>STP</option></select>
        <input data-k="from" placeholder="From fund (STP only)" style="width:220px">
        <input data-k="to" placeholder="Into fund" style="width:220px" list="fundNames">
        <input data-k="amount" type="number" min="0" step="500" placeholder="Amount ₹">
        <select data-k="frequency">${opt(FREQS, 'Monthly')}</select>
        <input data-k="next" type="date">
        <button class="primary" data-flow-add>Add</button>
        <button data-flow-dl>Download SIP/STP CSV</button>
        <button data-flow-up>Import SIP/STP CSV</button><input type="file" accept=".csv,.txt" data-flow-file hidden>
        <button data-flow-tpl>Get template</button>
      </div>
      <datalist id="fundNames">${rows.map(r => `<option value="${esc(r.symbol)}">`).join('')}${H.FUNDS.categories.flatMap(c => c.funds).map(f => `<option value="${esc(f.name)}">`).join('')}</datalist>
      <p class="small">Zerodha Coin has no SIP/STP export, so enter them here or upload a CSV. STP = an SWP from one fund plus a purchase into another; on Coin each STP appears under the source fund with "This SWP is part of STP". Fund names are matched to your holdings loosely (e.g. "Invesco India Smallcap Fund" ↔ "INVESCO INDIA SMALL CAP FUND - DIRECT PLAN").</p>
    </div>`;
  }
  function flowsCSV() {
    const rows = [['Type', 'From fund', 'To fund', 'Amount', 'Frequency', 'Next date', 'Status', 'Step up']];
    for (const f of S.state.flows) rows.push([f.type, f.from, f.to, f.amount, f.frequency, f.next, f.status, f.stepUp || '']);
    return U.toCSV(rows);
  }
  function bindFlows(el) {
    el.querySelectorAll('[data-flow-del]').forEach(b => b.onclick = e => {
      const id = e.target.closest('tr').dataset.id;
      S.state.flows = S.state.flows.filter(f => f.id !== id); S.save(); render();
    });
    el.querySelectorAll('[data-flow-status]').forEach(s => s.onchange = e => {
      const f = S.state.flows.find(x => x.id === e.target.closest('tr').dataset.id);
      f.status = e.target.value; S.save(); render();
    });
    const add = el.querySelector('[data-flow-add]');
    if (add) add.onclick = () => {
      const v = k => el.querySelector(`#flowAdd [data-k="${k}"]`).value.trim();
      const f = { id: U.uid(), type: v('type'), from: v('type') === 'STP' ? v('from') : '', to: v('to'), amount: +v('amount') || 0, frequency: v('frequency'), next: v('next'), status: 'Active', stepUp: '' };
      if (!f.to || !f.amount || (f.type === 'STP' && !f.from)) return toast('Enter the fund, amount and (for an STP) the source fund.');
      S.state.flows.push(f); S.save(); render();
    };
    const dl = el.querySelector('[data-flow-dl]');
    const file = el.querySelector('[data-flow-file]');
    if (file) {
      el.querySelector('[data-flow-up]').onclick = () => file.click();
      file.onchange = async () => {
        const f = file.files[0]; file.value = '';
        if (!f) return;
        try {
          const parsed = H.importers.parse(await U.readFile(f), f.name);
          if (!parsed.flows) return toast(`${esc(f.name)} is not a SIP/STP file (expected columns Type, To fund, Amount, Frequency).`);
          const notes = H.importers.apply(S.state, parsed, f.name);
          S.save(); render();
          toast(`<b>${esc(f.name)}</b>: ${esc(notes.join('; '))}`, 6000);
        } catch (e) { toast(esc(e.message)); }
      };
      el.querySelector('[data-flow-tpl]').onclick = () => {
        const s = H.SAMPLES.find(x => x.name === 'sip-stp-template.csv');
        if (s) U.download(s.name, s.text, 'text/csv');
      };
    }
    if (dl) dl.onclick = () => U.download(`sip-stp-${U.today()}.csv`, flowsCSV());
  }

  /* ---------- advisor ---------- */
  function tradingNote() {
    if (!V.trading.length) return '';
    const val = V.trading.reduce((a, r) => a + r.value, 0);
    return `<details class="callout"><summary>${V.trading.length} ETFs in the stock account (${U.inr(val)}) are treated as short-term trading and left out of all analysis (included: ${esc(E.decisions(S.state).includeEtfs.join(', ') || 'none')}).</summary>
      <p class="small">${V.trading.map(r => `${esc(r.symbol)} ${U.inr(r.value)}`).join(' · ')}</p><p class="small">Change this in Data &amp; settings.</p></details>`;
  }
  const ACTION_TAG = { START: 'buy', ADD: 'buy', KEEP: 'buy', HOLD: 'info', DEPLOY: 'info', TRIM: 'warn', CONSOLIDATE: 'warn', REVIEW: 'warn', 'STOP SIP': 'sell', EXIT: 'sell', SKIP: '' };
  const ACTION_ORDER = ['EXIT', 'STOP SIP', 'TRIM', 'REVIEW', 'CONSOLIDATE', 'DEPLOY', 'START', 'ADD', 'KEEP', 'HOLD', 'SKIP'];
  const TONE = { good: '#1b7f3b', neutral: '#1f7a8c', warn: '#c77d00', bad: '#b23a48' };
  const actionTag = a => `<span class="tag ${ACTION_TAG[a] || ''}">${a}</span>`;
  const howTo = h => !h ? '' : `${esc(h.what)}<ul class="bands">${h.bands.map(([range, label, tone]) =>
    `<li><span class="rng">${esc(range)}</span> <b style="color:${TONE[tone]}">${esc(label)}</b></li>`).join('')}</ul>${h.note ? `<i>${esc(h.note)}</i>` : ''}`;
  function renderAdvisor() {
    const el = $('tab-advisor'), A = H.advisor;
    const ms = A.marketStance(S.state);
    const sentAt = S.state.sentiment?.at;
    loadSentiment().then(() => { if (activeTab === 'advisor' && S.state.sentiment?.at !== sentAt) renderAdvisor(); });
    const t = S.state.targets, tSum = Object.values(t).reduce((a, b) => a + (+b || 0), 0) || 100;
    const alloc = Object.entries(E.ASSET).map(([k, label]) => {
      const cur = V.total ? V.byAsset[k] / V.total * 100 : 0, tp = (+t[k] || 0) / tSum * 100, gap = V.total * tp / 100 - V.byAsset[k];
      const act = Math.abs(cur - tp) <= 5 ? ['HOLD', 'Within the ±5 pp band.'] : gap > 0 ? ['ADD', `Add ~${U.inr(gap)}: route new SIPs and lump sums here first.`] : ['TRIM', `About ${U.inr(-gap)} above target: stop new money here; trim at the next rebalance.`];
      return `<tr><td><b>${label}</b></td><td class="n">${U.pct(cur)}</td><td class="n">${U.pct(tp, 0)}</td><td>${actionTag(act[0])}</td><td>${act[1]}</td></tr>`;
    }).join('');

    const mf = A.mfRecos(V, S.state, fundMatch);
    const st = A.stockRecos(V, S.state);
    const sortBy = (a, b) => ACTION_ORDER.indexOf(a.action) - ACTION_ORDER.indexOf(b.action) || (b.r.value - a.r.value);
    const count = items => Object.entries(items.reduce((m, x) => { (m[x.action] ||= { n: 0, v: 0 }); m[x.action].n++; m[x.action].v += x.r.value || 0; return m; }, {}))
      .sort((a, b) => ACTION_ORDER.indexOf(a[0]) - ACTION_ORDER.indexOf(b[0])).map(([a, c]) => `${actionTag(a)} ${c.n} <span class="small">(${U.inr(c.v)})</span>`).join(' &nbsp; ');
    const stActive = st.items.filter(x => x.action !== 'HOLD').sort(sortBy), stHold = st.items.filter(x => x.action === 'HOLD').sort(sortBy);
    const stRow = x => `<tr><td>${actionTag(x.action)}</td><td><b>${esc(x.r.symbol)}</b><div class="small">${esc(A.KIND_LABEL[x.kind])}${x.r.sector && x.kind === 'stock' ? ' · ' + esc(x.r.sector) : ''}</div></td><td class="n">${U.inr(x.r.value)}</td><td class="n">${U.pct(x.w)}</td><td class="n">${money(x.r.pnl)}<div class="small">${U.pct(x.r.pnlPct)}</div></td><td class="small">${esc(x.why)}</td></tr>`;

    el.innerHTML = !V.rows.length ? emptyState() : `
    <div class="panel"><h2>Market conditions</h2>
      <div class="callout" style="border-left-color:${TONE[ms.stance[1]]}"><b style="color:${TONE[ms.stance[1]]};font-size:16px">Stance: ${esc(ms.stance[0])}</b><br>${esc(ms.stance[2])}</div>
      <div class="table-wrap"><table><tr><th>Indicator</th><th class="n">Reading</th><th>How to read it</th><th>What it means now</th><th>What to do</th></tr>
        ${ms.signals.map(x => `<tr><td>${esc(x.name)}</td><td class="n" style="color:${TONE[x.tone]};font-weight:700">${esc(String(x.value))}</td><td class="small" style="max-width:420px">${howTo(x.how)}</td><td>${esc(x.read)}</td><td>${esc(x.act)}</td></tr>`).join('')}</table></div>
      <p class="small">PE, Fed balance sheet and MOVE as of ${esc(ms.asOf)} (MF report); mood indices live. Rules follow the MF report's pacing overlay: they change the <i>pace</i> of new money, not the long-term targets.</p></div>

    <div class="panel"><h2>Asset allocation — what to do</h2>
      <div class="table-wrap"><table><tr><th>Sleeve</th><th class="n">Now</th><th class="n">Target</th><th>Action</th><th>How</th></tr>${alloc}</table></div>
      ${(() => {
        const ap = A.allocationPlan(V, S.state, mf, st, ms.stance);
        if (!ap.sources.length && !ap.need) return '';
        return `<h3>One plan across stocks and mutual funds</h3>
        <p>The exits and trims below free up <b>${U.inr(ap.freed)}</b>. Use it to fill the underweight sleeves (${U.inr(ap.need)} needed)${ap.shortfall > 1 ? `; the remaining ${U.inr(ap.shortfall)} comes from new SIPs and lump sums` : ''}. Spread the switches over about <b>${ap.months} months</b> given today's stance.</p>
        <div class="grid"><div><h4>Where the money comes from</h4><div class="table-wrap"><table><tr><th>Holding</th><th>Action</th><th class="n">Amount</th></tr>
          ${ap.sources.map(x => `<tr><td>${esc(x.name)}</td><td class="small">${esc(x.from)}</td><td class="n">${U.inr(x.amount)}</td></tr>`).join('')}</table></div></div>
        <div><h4>Where it goes</h4><div class="table-wrap"><table><tr><th>Destination</th><th class="n">Amount</th></tr>
          ${ap.uses.map(u => `<tr><td>${esc(u.vehicle)}${u.gap > u.amount + 1 ? `<div class="small">gap ${U.inr(u.gap)}; rest via new money</div>` : ''}</td><td class="n">${U.inr(u.amount)}</td></tr>`).join('')}</table></div></div></div>
        <p class="small">Stock trims assume cutting a concentrated position to 6% of the stock account, or booking a quarter of a stretched winner. Tax and exit loads are not considered unless switched on in Data &amp; settings.</p>`;
      })()}</div>

    <div class="panel"><h2>Mutual funds — recommendations</h2>
      <p>${count(mf.items)}</p>
      <div class="table-wrap"><table><tr><th>Action</th><th>Fund</th><th class="n">Value</th><th class="n">% of MFs</th><th class="n">SIP now /mo</th><th>Why</th></tr>
        ${mf.items.slice().sort(sortBy).map(x => `<tr><td>${actionTag(x.action)}</td><td><b>${esc(x.r.symbol)}</b>${x.r.planned ? ' <span class="tag warn">not held</span>' : ''}</td><td class="n">${x.r.value ? U.inr(x.r.value) : '—'}</td><td class="n">${x.w ? U.pct(x.w) : '—'}</td><td class="n">${x.sip ? U.inr(x.sip, false) : '—'}</td><td class="small">${esc(x.why)}</td></tr>`).join('')}</table></div>
      <p class="small">Based on the MF report (${esc(H.FUNDS.asOf)}): 2 funds per category, overlap under 50%, no thematic funds. ${mf.items.some(x => x.r.planned) ? '' : 'Click "Apply MF report model targets" in the MF portfolio tab to add the recommended funds you don\'t hold yet.'} See the MF portfolio tab for the exact SIP split.</p></div>

    <div class="panel"><h2>Stocks — recommendations</h2>
      ${tradingNote()}
      ${st.notes.map(n => `<div class="callout warn">${esc(n)}</div>`).join('')}
      <p>${count(st.items)}</p>
      ${stActive.length ? `<div class="table-wrap"><table><tr><th>Action</th><th>Holding</th><th class="n">Value</th><th class="n">% of stocks</th><th class="n">P&amp;L</th><th>Why</th></tr>${stActive.map(stRow).join('')}</table></div>` : ''}
      ${stHold.length ? `<details style="margin-top:8px"><summary>${stHold.length} holdings to keep (${U.inr(stHold.reduce((a, x) => a + x.r.value, 0))})</summary><div class="table-wrap"><table><tr><th>Action</th><th>Holding</th><th class="n">Value</th><th class="n">% of stocks</th><th class="n">P&amp;L</th><th>Why</th></tr>${stHold.map(stRow).join('')}</table></div></details>` : ''}
      <p class="small">Rule-based screen on your current holdings: position size, concentration, gain/loss, duplicate ETFs and thematic ETFs, adjusted for market sentiment. It does not look at each company's fundamentals — treat REVIEW and TRIM as prompts to check the business, not as sell orders.</p></div>

    <div class="callout alert small">Educational analysis, not personalised investment advice from a SEBI-registered adviser. Markets carry risk; past performance doesn't guarantee future returns.</div>`;
  }

  /* ---------- financial planning ---------- */
  function renderPlan() {
    const el = $('tab-plan');
    if (!el.dataset.ready) {
      el.innerHTML = `<div class="panel"><h2>Retirement &amp; goal planner</h2>
        <p class="small">Inputs are saved by the planner itself. <button id="btnCorpus">Use portfolio value as current corpus</button> <a href="../FinancialPlanning/index.html" target="_blank">Open in a new tab</a></p>
        <iframe class="planner" id="planner" src="../FinancialPlanning/index.html" title="Retirement planner"></iframe></div>`;
      el.dataset.ready = '1';
      $('btnCorpus').onclick = () => {
        if (!V.total) return toast('Upload data first.');
        $('planner').src = `../FinancialPlanning/index.html?corpus=${Math.round(V.total)}&t=${Date.now()}`;
        toast(`Corpus set to ${U.inr(V.total)}.`);
      };
    }
  }

  /* ---------- data & settings ---------- */
  function renderData() {
    const st = S.state, s = st.settings, t = st.targets;
    const tSum = Object.values(t).reduce((a, b) => a + (+b || 0), 0);
    $('tab-data').innerHTML = `
    <div class="panel"><h2>Upload</h2>
      <div class="drop" id="drop">Drop CSV or Excel files here or <button class="primary" onclick="document.getElementById('fileCsv').click()">choose files</button><div class="small">Several files at once is fine. Backup (.json) files are restored.</div></div>
      <div class="table-wrap" style="margin-top:10px"><table><tr><th>File</th><th>Where to get it in Zerodha</th><th>Used for</th></tr>
        <tr><td>Console holdings (Excel or CSV)</td><td>console.zerodha.com → Portfolio → Holdings → Download. The Excel file (e.g. <code>holdings-AB1234.xlsx</code>) can be uploaded as is: its Equity and Mutual Funds sheets are read, the Combined sheet is skipped.</td><td>Units, average price, last close, sector, MF category</td></tr>
        <tr><td>Console equity holdings</td><td>console.zerodha.com → Portfolio → Holdings → Equity → Download (CSV)</td><td>Units, average price, last close, sector</td></tr>
        <tr><td>Console MF holdings</td><td>Console → Portfolio → Holdings → Mutual funds → Download</td><td>Units, average NAV, NAV</td></tr>
        <tr><td>Tradebook (equity, MF)</td><td>Console → Reports → Tradebook → choose segment and a financial year → Download. Upload every year you have held.</td><td>Purchase dates → FIFO lots → tax, exit loads, gains booked this FY</td></tr>
        <tr><td>Kite holdings</td><td>kite.zerodha.com → Holdings → Download</td><td>Basic stock holdings (no sector)</td></tr>
        <tr><td>Mutual funds on other platforms</td><td>Fill in <button data-sample="other-mf-holdings-template.csv">other-mf-holdings-template.csv</button> from the platform or your CAMS/KFintech CAS (one row per fund; the Platform column keeps each platform separate), or upload the <b>CAMS / KFintech detailed CAS PDF</b> directly (camsonline.com → Statements → CAS; you'll be asked for its password, which is not stored)</td><td>Funds held outside Zerodha (Groww, AMC direct, …); uploading a platform replaces only that platform's funds</td></tr>
        <tr><td>SIPs and STPs</td><td>Coin has no export: fill in <button data-sample="sip-stp-template.csv">sip-stp-template.csv</button> from coin.zerodha.com → SIPs (and each fund's STP details), or type them in the MF portfolio tab</td><td>Current SIP/STP per fund, stop/start/change suggestions, months left in STP source funds</td></tr>
        <tr><td>App CSVs</td><td>Downloaded below, edited in Excel</td><td>Re-upload after editing</td></tr></table></div>
      <p class="small">Holdings files replace the previous snapshot of that type; tradebooks are merged and duplicates skipped; a SIP/STP file replaces the previous list.</p>
      <h3>Sample files</h3>
      <p>${H.SAMPLES.map(x => `<button data-sample="${esc(x.name)}">${esc(x.name)}</button>`).join(' ')}</p>
      <p class="small">Made-up portfolio in Zerodha's column format (MF ISINs are placeholders). Use them as templates or upload them to try the app.</p></div>

    <div class="panel"><h2>Your data</h2>
      <div class="actions">
        <button id="dlHold">Download holdings CSV</button><button id="dlTrades">Download trades CSV</button>
        <button id="dlBackup">Download backup (.json)</button><button id="rsBackup">Restore backup</button>
        <button class="danger" id="clearAll">Clear all data</button>
      </div>
      <p class="small">Stored in this browser only, in ${S.storage} (last saved ${st.updatedAt ? new Date(st.updatedAt).toLocaleString() : 'never'}): ${st.holdings.stock.length} stocks, ${st.holdings.mf.length} MFs, ${st.trades.length} trades. To use another device, download the backup and restore it there, or use a sync file below.</p>
      <h3>Sync file in your own cloud folder</h3>
      ${S.syncSupported() ? `<p class="small">Save a sync file inside a OneDrive / Google Drive / Dropbox folder that your computer syncs. The app writes every change to it, and on another computer you open the same file. No server of ours is involved.</p>
        <div class="actions">${S.syncHandle ? `<span>Linked: <b>${esc(S.syncHandle.name)}</b> <span class="small">${esc(S.syncStatus || '')}</span></span>
          <button id="syncReconnect">Reconnect / load newer copy</button><button class="danger" id="syncUnlink">Unlink</button>`
          : '<button class="primary" id="syncNew">Create sync file…</button><button id="syncOpen">Open existing sync file…</button>'}</div>`
        : '<p class="small muted">This browser can\'t write files directly (needs Chrome or Edge). Use Download / Restore backup instead.</p>'}
      <h3>Mutual fund NAVs and categories</h3>
      <div class="actions"><button id="amfiRefresh">Refresh from AMFI</button><span class="small">${st.amfiAt ? `Last refreshed ${new Date(st.amfiAt).toLocaleString()}` : 'Updates each fund\'s NAV and official SEBI category (used for classification) from amfiindia.com.'}</span></div></div>

    <div class="grid">
      <div class="panel"><h2>Target allocation (whole portfolio)</h2>
        ${Object.entries(E.ASSET).map(([k, l]) => `<label class="inline" style="display:flex;justify-content:space-between;margin:6px 0">${l} <span><input type="number" min="0" max="100" step="1" data-target="${k}" value="${t[k]}"> %</span></label>`).join('')}
        <p class="small ${Math.abs(tSum - 100) > 0.05 ? 'neg' : ''}">Total ${tSum}%. Default follows the MF report's aggressive profile: 70% Indian equity, 15% gold, 15% US/global.</p>
        <label class="inline"><input type="checkbox" id="ignoreEtf" ${s.ignoreTradingEtfs === false ? '' : 'checked'}> Treat ETFs in the stock account as short-term trading and leave them out (except the ones listed under Your decisions)</label></div>
      <div class="panel"><h2>Your decisions</h2>
        <p class="small">These override the MF report and the default rules everywhere in the app.</p>
        <label style="display:block;margin:6px 0">Stock-account ETFs to <b>include</b> (comma-separated name parts; all other ETFs are treated as trading)<br>
          <input style="width:100%" data-dec="includeEtfs" value="${esc(st.decisions.includeEtfs)}" placeholder="GOLD, SILVER"></label>
        <label style="display:block;margin:6px 0">Funds to <b>keep</b> even if the report says exit — one per line: <code>Fund name | reason</code><br>
          <textarea style="width:100%;height:56px" data-dec="keep" placeholder="Quant Quantamental | decent returns, keep for a while">${esc(st.decisions.keep)}</textarea></label>
        <label style="display:block;margin:6px 0">Use your fund <b>instead of</b> a report pick — one per line: <code>Report pick -> Your fund | reason</code><br>
          <textarea style="width:100%;height:56px" data-dec="swap" placeholder="HDFC Flexi Cap -> Helios Flexi Cap | lower overlap with Parag Parikh">${esc(st.decisions.swap)}</textarea></label>
        <p class="small">After changing these, click "Apply MF report model targets" in the MF portfolio tab to update targets.</p></div>
      ${!s.showTax ? `<div class="panel"><h2>Tax and transactions</h2>
        <label class="inline"><input type="checkbox" id="showTax"> Show tax, exit loads and tradebook options</label>
        <p class="small">Off (default): the app works from current holdings only and focuses on allocation, market conditions and recommendations.</p></div>` : `<div class="panel"><h2>Tax settings (${U.fyLabel()})</h2>
        <label class="inline"><input type="checkbox" id="showTax" checked> Show tax, exit loads and tradebook options</label>
        ${[['slab', 'Your income-tax slab %'], ['stcgEquity', 'Equity short-term rate %'], ['ltcgRate', 'Long-term rate %'], ['ltcgExemption', 'Equity LTCG exemption ₹ / year'], ['exemptionUsedElsewhere', 'Exemption already used elsewhere this FY ₹'], ['cess', 'Health & education cess %']]
          .map(([k, l]) => `<label class="inline" style="display:flex;justify-content:space-between;margin:6px 0">${l} <input type="number" min="0" step="any" data-tax="${k}" value="${s[k]}"></label>`).join('')}
        <p class="small">Holding periods: equity and equity MFs 12 months; listed non-equity ETFs 12 months; gold/international FoFs 24 months; debt MFs bought from 1 Apr 2023 always at slab. Surcharge is not modelled.</p>
        <h3>Purchase dates</h3>
        <label class="inline"><input type="checkbox" id="useTb" ${s.useTradebooks ? 'checked' : ''}> Use uploaded tradebooks to date each purchase (FIFO lots, gains booked this FY)</label>
        <p class="small">Off (default): only the holdings file is used. Stocks get their long-term / short-term split from Console's long-term quantity; MFs are treated as long-term. Enter gains already booked this FY under "Exemption already used elsewhere".</p>
        ${s.useTradebooks ? `<h3>Units not found in the tradebooks</h3>
        ${['stock', 'mf'].map(p => {
          const c = V.ctx[p], cur = (s.missingUnits || {})[p] || 'auto';
          const opts = [['auto', `Auto: ${c.auto === 'recent' ? 'bought after the last tradebook' : 'bought before the first tradebook'}`], ['recent', 'Bought after the last tradebook (short-term)'], ['old', 'Bought before the first tradebook (long-term)']];
          return `<label class="inline" style="display:flex;justify-content:space-between;margin:6px 0">${p === 'mf' ? 'Mutual funds' : 'Stocks'} <span class="small">last trade ${c.lastTrade ? U.fmtDate(c.lastTrade) : '—'}</span>
            <select data-missing="${p}">${opts.map(([v, l]) => `<option value="${v}" ${v === cur ? 'selected' : ''}>${l}</option>`).join('')}</select></label>`;
        }).join('')}
        <p class="small">Units always come from the holdings file. The tradebooks only date them; units the tradebooks don't explain are placed by this setting. Auto assumes "after" when the latest tradebook ends more than 14 days ago.</p>` : ''}</div>`}
    </div>

    <div class="panel"><h2>Data warnings</h2>
      ${V.warnings.length ? `<ul>${V.warnings.slice(0, 40).map(w => `<li class="small">${esc(w)}</li>`).join('')}</ul>` : '<p class="muted">None.</p>'}</div>
    <div class="panel"><h2>Upload history</h2>
      ${st.imports.length ? `<div class="table-wrap"><table><tr><th>When</th><th>File</th><th>Type</th><th>Result</th></tr>${st.imports.map(i => `<tr><td class="small">${new Date(i.at).toLocaleString()}</td><td>${esc(i.file)}</td><td>${esc(i.kind)}</td><td class="small">${esc(i.note)}</td></tr>`).join('')}</table></div>` : '<p class="muted">Nothing uploaded yet.</p>'}</div>`;

    const drop = $('drop');
    drop.ondragover = e => { e.preventDefault(); drop.classList.add('over'); };
    drop.ondragleave = () => drop.classList.remove('over');
    drop.ondrop = e => { e.preventDefault(); drop.classList.remove('over'); importFiles([...e.dataTransfer.files]); };
    document.querySelectorAll('[data-sample]').forEach(b => b.onclick = () => { const x = H.SAMPLES.find(y => y.name === b.dataset.sample); U.download(x.name, x.text); });
    $('dlHold').onclick = () => U.download(`holdings-${U.today()}.csv`, holdingsCSV());
    $('dlTrades').onclick = () => U.download(`trades-${U.today()}.csv`, tradesCSV());
    $('dlBackup').onclick = backup;
    const syncAct = fn => async () => { try { toast(esc(await fn())); render(); } catch (e) { if (e.name !== 'AbortError') toast(esc(e.message)); } };
    if ($('syncNew')) $('syncNew').onclick = syncAct(() => S.syncLink(true));
    if ($('syncOpen')) $('syncOpen').onclick = syncAct(() => S.syncLink(false));
    if ($('syncReconnect')) $('syncReconnect').onclick = syncAct(() => S.syncConnect(false));
    if ($('syncUnlink')) $('syncUnlink').onclick = syncAct(async () => { await S.syncUnlink(); return 'Sync file unlinked (the file itself is kept).'; });
    $('amfiRefresh').onclick = refreshAmfi;
    $('rsBackup').onclick = () => $('fileBackup').click();
    $('clearAll').onclick = () => { if (confirm('Delete all portfolio data from this browser? Download a backup first if you want to keep it.')) { S.clear(); S.save(); render(); } };
    document.querySelectorAll('[data-target]').forEach(i => i.onchange = e => { t[e.target.dataset.target] = +e.target.value || 0; S.save(); render(); });
    document.querySelectorAll('[data-tax]').forEach(i => i.onchange = e => { s[e.target.dataset.tax] = +e.target.value || 0; S.save(); render(); });
    document.querySelectorAll('[data-missing]').forEach(i => i.onchange = e => { s.missingUnits = { ...(s.missingUnits || {}), [e.target.dataset.missing]: e.target.value }; S.save(); render(); });
    if ($('useTb')) $('useTb').onchange = e => { s.useTradebooks = e.target.checked; S.save(); render(); };
    $('showTax').onchange = e => { s.showTax = e.target.checked; S.save(); render(); };
    $('ignoreEtf').onchange = e => { s.ignoreTradingEtfs = e.target.checked; S.save(); render(); };
    document.querySelectorAll('[data-dec]').forEach(i => i.onchange = e => { st.decisions[e.target.dataset.dec] = e.target.value; S.save(); render(); });
  }
  function backup() { U.download(`hms-portfolio-backup-${U.today()}.json`, S.backupText(), 'application/json'); }
  async function refreshAmfi() {
    toast('Fetching NAVs from AMFI…', 2500);
    try {
      const r = await H.amfi.refresh(S.state);
      S.save(); render();
      toast(`AMFI: updated ${r.matched} of ${r.total} funds${r.navDate ? ` (NAV date ${esc(r.navDate)})` : ''}.${r.matched < r.total ? ' Funds without an ISIN or not found keep their uploaded NAV.' : ''}`, 6000);
    } catch (e) { toast('AMFI refresh failed: ' + esc(e.message)); }
  }

  /* ---------- shell ---------- */
  function showTab(name) {
    activeTab = ['advisor', 'charts', 'funds', 'mf', 'stock', 'plan', 'data'].includes(name) ? name : 'advisor';
    document.querySelectorAll('nav.tabs a').forEach(a => a.classList.toggle('active', a.dataset.tab === activeTab));
    document.querySelectorAll('section.tab').forEach(sec => sec.classList.toggle('active', sec.id === 'tab-' + activeTab));
    renderTab();
  }
  function renderTab() {
    const y = window.scrollY;
    ({ advisor: renderAdvisor, charts: renderCharts, funds: renderFunds, mf: () => renderPortfolio('mf'), stock: () => renderPortfolio('stock'), plan: renderPlan, data: renderData })[activeTab]();
    window.scrollTo(0, y);
  }
  function render() {
    V = E.view(S.state);
    renderBand();
    renderTab();
  }

  async function init() {
    await S.load();
    $('btnUpload').onclick = () => $('fileCsv').click();
    $('fileCsv').onchange = e => { importFiles([...e.target.files]); e.target.value = ''; };
    $('btnSample').onclick = loadSamples;
    $('btnBackup').onclick = backup;
    $('btnRestore').onclick = () => $('fileBackup').click();
    $('fileBackup').onchange = async e => {
      const f = e.target.files[0]; e.target.value = '';
      if (!f) return;
      try { S.restore(await U.readFile(f)); render(); toast('Backup restored.'); } catch (err) { toast(esc(err.message)); }
    };
    window.addEventListener('hashchange', () => showTab(location.hash.slice(1)));
    V = E.view(S.state);
    renderBand();
    showTab(location.hash.slice(1) || (S.isEmpty() ? 'data' : 'advisor'));
  }

  H.ui = { loadSamples, render, mountTradingView };
  document.addEventListener('DOMContentLoaded', init);
})(window.HMS);
