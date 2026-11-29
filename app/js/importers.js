window.MarketAnalysis = window.MarketAnalysis || {};
(function (H) {
  const U = H.util;
  const norm = s => String(s).toLowerCase().replace(/[^a-z0-9&%]+/g, ' ').trim();
  const holdingKey = (isin, symbol) => (isin?.trim() || symbol?.trim() || '').toUpperCase();

  // Each format: required header names (normalised), and a parser for rows as objects keyed by normalised header.
  const FORMATS = [
    {
      kind: 'other-mf', label: 'Mutual funds on another platform',
      need: ['platform', 'fund', 'units', 'current nav'],
      parse: rows => ({
        holdings: rows.map(r => ({
          portfolio: 'mf', source: r['platform'] || 'Other', symbol: r['fund'], isin: r['isin'], name: r['fund'], sector: '', category: r['category'] || '',
          qty: U.num(r['units']), avg: U.num(r['average nav']) || U.num(r['current nav']), price: U.num(r['current nav']),
        })),
      }),
    },
    {
      kind: 'sip-stp', label: 'SIP / STP list',
      need: ['type', 'to fund', 'amount', 'frequency'],
      parse: rows => ({
        flows: rows.map(r => ({
          type: /stp/i.test(r['type']) ? 'STP' : 'SIP',
          from: r['from fund'] || '', to: r['to fund'], amount: U.num(r['amount']),
          frequency: r['frequency'] || 'Monthly', next: U.parseDate(r['next date']) || '',
          status: /pause|stop|inactive|cancel/i.test(r['status'] || '') ? 'Paused' : 'Active',
          stepUp: r['step up'] || '',
        })),
      }),
    },
    {
      kind: 'app-holdings', label: 'App holdings CSV',
      need: ['portfolio', 'symbol', 'quantity', 'average price', 'asset class'],
      parse: rows => ({
        holdings: rows.map(r => ({
          portfolio: /mf|mutual/i.test(r['portfolio']) ? 'mf' : 'stock',
          symbol: r['symbol'], isin: r['isin'], name: r['name'] || r['symbol'], sector: r['sector'],
          qty: U.num(r['quantity']), avg: U.num(r['average price']), price: U.num(r['last price']),
        })),
        overrides: rows.map(r => ({
          key: holdingKey(r['isin'], r['symbol']),
          o: {
            assetClass: r['asset class'] || undefined, taxClass: r['tax class'] || undefined,
            exitLoadPct: r['exit load %'] === '' || r['exit load %'] == null ? undefined : U.num(r['exit load %']),
            exitLoadDays: r['exit load days'] === '' || r['exit load days'] == null ? undefined : U.num(r['exit load days']),
            target: r['target %'] === '' || r['target %'] == null ? undefined : U.num(r['target %']),
          },
        })),
      }),
    },
    {
      kind: 'app-trades', label: 'App trades CSV',
      need: ['portfolio', 'symbol', 'date', 'type', 'quantity', 'price'],
      parse: rows => ({
        trades: rows.map(r => ({
          portfolio: /mf|mutual/i.test(r['portfolio']) ? 'mf' : 'stock',
          symbol: r['symbol'], isin: r['isin'], date: U.parseDate(r['date']),
          type: /sell/i.test(r['type']) ? 'sell' : 'buy',
          qty: U.num(r['quantity']), price: U.num(r['price']), tradeId: r['trade id'] || '',
        })),
      }),
    },
    {
      kind: 'tradebook', label: 'Zerodha tradebook',
      need: ['symbol', 'trade date', 'trade type', 'quantity', 'price'],
      parse: rows => ({
        // F&O, currency and commodity trades are business income, not capital gains on holdings.
        trades: rows.filter(r => !/^(FO|CDS|COM|MCX|NFO|BFO)$/i.test(r['segment'] || '')).map(r => ({
          portfolio: /mf/i.test(r['segment'] || '') ? 'mf' : 'stock',
          symbol: r['symbol'], isin: r['isin'], date: U.parseDate(r['trade date']),
          type: /sell/i.test(r['trade type']) ? 'sell' : 'buy',
          qty: U.num(r['quantity']), price: U.num(r['price']), tradeId: r['trade id'] || '',
        })),
      }),
    },
    {
      kind: 'console-holdings', label: 'Zerodha Console holdings',
      need: ['symbol', 'quantity available', 'average price', 'previous closing price'],
      parse: (rows, headers) => {
        const isStock = headers.includes('sector') || headers.includes('quantity long term');
        return {
          holdings: rows.map(r => {
            const qty = U.num(r['quantity available']) + U.num(r['quantity discrepant']) +
              U.num(r['quantity pledged margin']) + U.num(r['quantity pledged loan']);
            return {
              portfolio: isStock ? 'stock' : 'mf', symbol: r['symbol'], isin: r['isin'], name: r['symbol'],
              sector: r['sector'] || '', category: r['instrument type'] || '', qty, avg: U.num(r['average price']), price: U.num(r['previous closing price']),
              ltQty: headers.includes('quantity long term') ? U.num(r['quantity long term']) : null,
            };
          }),
        };
      },
    },
    {
      kind: 'kite-holdings', label: 'Kite holdings',
      need: ['instrument', 'qty', 'avg cost', 'ltp'],
      parse: rows => ({
        holdings: rows.map(r => ({
          portfolio: 'stock', symbol: r['instrument'], isin: '', name: r['instrument'], sector: '',
          qty: U.num(r['qty']), avg: U.num(r['avg cost']), price: U.num(r['ltp']),
        })),
      }),
    },
  ];

  function detect(table) {
    for (let i = 0; i < Math.min(table.length, 30); i++) {
      const headers = table[i].map(norm);
      for (const f of FORMATS) if (f.need.every(n => headers.includes(n))) return { f, headerRow: i, headers };
    }
    return null;
  }

  H.importers = {
    FORMATS,
    // Returns { kind, label, holdings?, trades?, overrides?, skipped }
    parse(text, fileName = '') {
      const table = U.parseCSV(text);
      const d = detect(table);
      if (!d) throw new Error(`${fileName}: columns not recognised. Upload a Zerodha Console holdings or tradebook CSV, a Kite holdings CSV, or a CSV downloaded from this app. (Excel files: save as CSV first.)`);
      const objs = [];
      for (const row of table.slice(d.headerRow + 1)) {
        const o = {}; d.headers.forEach((h, j) => { o[h] = row[j] ?? ''; });
        objs.push(o);
      }
      const out = d.f.parse(objs, d.headers);
      let skipped = 0;
      if (out.holdings) {
        const before = out.holdings.length;
        out.holdings = out.holdings.filter(h => h.symbol && !/^total/i.test(h.symbol) && h.qty > 0);
        skipped += before - out.holdings.length;
        out.holdings.forEach(h => { h.symbol = h.symbol.trim(); h.isin = (h.isin || '').trim().toUpperCase(); h.key = holdingKey(h.isin, h.symbol); });
      }
      if (out.trades) {
        const before = out.trades.length;
        out.trades = out.trades.filter(t => t.symbol && t.date && t.qty > 0);
        skipped += before - out.trades.length;
        out.trades.forEach(t => { t.isin = (t.isin || '').trim().toUpperCase(); t.key = t.isin || t.symbol.trim().toUpperCase(); });
      }
      if (out.flows) {
        const before = out.flows.length;
        out.flows = out.flows.filter(f => f.to && f.amount > 0);
        skipped += before - out.flows.length;
      }
      return { kind: d.f.kind, label: d.f.label, skipped, ...out };
    },

    // Applies a parsed file to the store state. Holdings replace that portfolio's snapshot; trades merge.
    apply(state, parsed, fileName) {
      const notes = [];
      if (parsed.holdings && parsed.holdings.length) {
        for (const p of ['stock', 'mf']) {
          const list = parsed.holdings.filter(h => h.portfolio === p);
          if (list.length) {
            // A holdings file replaces only its own platform's holdings; planned funds survive until real units arrive.
            const srcs = new Set(list.map(h => h.source || 'Zerodha'));
            const keep = state.holdings[p].filter(h => h.planned ? !list.some(n => H.engine.sameFund(n.symbol, h.symbol)) : !srcs.has(h.source || 'Zerodha'));
            state.holdings[p] = [...list, ...keep];
            const src = [...srcs].join(', ');
            notes.push(`${list.length} ${p === 'mf' ? 'mutual fund' : 'stock'} holdings from ${src} (replaced previous ${src} holdings)`);
          }
        }
      }
      if (parsed.trades && parsed.trades.length) {
        const sig = t => [t.portfolio, t.key, t.date, t.type, t.qty, t.price, t.tradeId].join('|');
        const seen = new Set(state.trades.map(sig));
        let added = 0;
        for (const t of parsed.trades) {
          if (seen.has(sig(t))) continue;
          seen.add(sig(t)); state.trades.push({ id: U.uid(), ...t }); added++;
        }
        state.trades.sort((a, b) => a.date.localeCompare(b.date));
        notes.push(`${added} trades added, ${parsed.trades.length - added} duplicates skipped`);
      }
      if (parsed.overrides) {
        for (const { key, o } of parsed.overrides) {
          if (!key) continue;
          const cur = H.store.override(key, state);
          for (const [k, value] of Object.entries(o)) if (value !== undefined && value !== '') cur[k] = value;
        }
      }
      if (parsed.flows) {
        state.flows = parsed.flows.map(f => ({ id: U.uid(), ...f }));
        notes.push(`${parsed.flows.length} SIPs/STPs (replaced previous list)`);
      }
      if (parsed.skipped) notes.push(`${parsed.skipped} empty/total rows skipped`);
      H.store.logImport({ file: fileName, kind: parsed.label, note: notes.join('; ') });
      return notes;
    },
  };
})(window.MarketAnalysis);
