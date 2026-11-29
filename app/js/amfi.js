window.MarketAnalysis = window.MarketAnalysis || {};
(function (H) {
  const AMFI_URL = 'https://www.amfiindia.com/spages/NAVAll.txt';

  // AMFI's daily NAV file: "Open Ended Schemes(<category>)" headers followed by
  // "code;ISIN growth;ISIN reinvest;name;...;NAV;date" lines.
  H.amfi = {
    async refresh(state) {
      const res = await fetch(AMFI_URL, { signal: AbortSignal.timeout(30000) });
      if (!res.ok) throw new Error(`AMFI returned ${res.status}`);
      const text = await res.text();
      const want = new Set(state.holdings.mf.map(h => h.isin).filter(Boolean));
      const found = {};
      let cat = '';
      for (const raw of text.split(/\r?\n/)) {
        const line = raw.trim();
        if (!line) continue;
        const head = line.match(/^(?:Open Ended|Close Ended|Interval Fund) Schemes\s*\((.*)\)$/i);
        if (head) { cat = head[1].trim(); continue; }
        const p = line.split(';');
        if (p.length < 6) continue;
        const nav = parseFloat(p[p.length - 2]), date = p[p.length - 1];
        for (const isin of [p[1], p[2]]) if (want.has(isin)) found[isin] = { category: cat, nav, date };
      }
      let matched = 0, navDate = '';
      for (const h of state.holdings.mf) {
        const f = found[h.isin];
        if (!f) continue;
        h.amfiCategory = f.category;
        if (isFinite(f.nav) && f.nav > 0) { h.price = f.nav; h.navDate = f.date; navDate = f.date; }
        matched++;
      }
      state.amfiAt = new Date().toISOString();
      return { matched, total: state.holdings.mf.filter(h => !h.planned).length, navDate };
    },
  };
})(window.MarketAnalysis);
