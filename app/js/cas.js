window.MarketAnalysis = window.MarketAnalysis || {};
(function (H) {
  const PDFJS = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/';
  let loading;
  function loadPdfJs() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    return loading ||= new Promise((ok, fail) => {
      const s = document.createElement('script');
      s.src = PDFJS + 'pdf.min.js';
      s.integrity = 'sha384-/1qUCSGwTur9vjf/z9lmu/eCUYbpOTgSjmpbMQZ1/CtX2v/WcAIKqRv+U1DUCG6e';
      s.crossOrigin = 'anonymous';
      s.onload = () => { pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js'; ok(pdfjsLib); };
      s.onerror = () => { loading = null; fail(new Error('Could not load the PDF reader (needs internet).')); };
      document.head.appendChild(s);
    });
  }

  async function pdfText(file) {
    const lib = await loadPdfJs();
    const task = lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false });
    // CAS PDFs are protected with a password chosen when requesting them (usually PAN-based); it is never stored.
    task.onPassword = (update, reason) => {
      const pw = prompt(reason === lib.PasswordResponses.INCORRECT_PASSWORD ? 'Wrong password. Enter the CAS PDF password again:' : 'Enter the CAS PDF password:');
      if (pw === null) task.destroy(); else update(pw);
    };
    const doc = await task.promise;
    let text = '';
    for (let i = 1; i <= doc.numPages; i++) {
      const c = await (await doc.getPage(i)).getTextContent();
      text += c.items.map(it => it.str + (it.hasEOL ? '\n' : ' ')).join('') + '\n';
    }
    return text;
  }

  const num = s => parseFloat(String(s).replace(/,/g, '')) || 0;

  // CAMS / KFintech detailed CAS: each scheme block carries "ISIN: INF…" followed by
  // "Closing Unit Balance: …", "NAV on <date>: INR …" and "Total Cost Value: …".
  function parseCas(text) {
    const t = text.replace(/[ \t]+/g, ' ');
    const marks = [...t.matchAll(/ISIN\s*:\s*(IN[A-Z0-9]{10})/g)];
    const byIsin = {};
    marks.forEach((m, i) => {
      const block = t.slice(m.index, i + 1 < marks.length ? marks[i + 1].index : undefined);
      const units = num(block.match(/Closing Unit Balance\s*:\s*([\d,]+\.?\d*)/i)?.[1]);
      if (!units) return;
      const navM = block.match(/NAV on\s*([0-9A-Za-z-]+)\s*:\s*INR\s*([\d,]+\.?\d*)/i);
      const cost = num(block.match(/(?:Total )?Cost Value\s*:\s*([\d,]+\.?\d*)/i)?.[1]);
      const head = t.slice(Math.max(0, m.index - 250), m.index).split('\n').map(s => s.trim()).filter(Boolean).pop() || '';
      const name = head.replace(/^[A-Z0-9]+-/, '').replace(/\((?:Non-)?Demat\)/i, '').replace(/[-\s]+$/, '').trim() || m[1];
      const h = byIsin[m[1]] ||= { portfolio: 'mf', source: 'CAS', isin: m[1], symbol: name, name, sector: '', category: '', qty: 0, cost: 0, price: 0 };
      h.qty += units; h.cost += cost;
      if (navM) { h.price = num(navM[2]); h.navDate = navM[1]; }
    });
    return Object.values(byIsin).map(h => {
      const { cost, ...rest } = h;
      return { ...rest, avg: cost && h.qty ? cost / h.qty : h.price, key: h.isin };
    });
  }

  H.cas = {
    parseCas,
    async read(file, state) {
      const all = parseCas(await pdfText(file));
      if (!all.length) throw new Error(`${file.name}: no fund holdings found. Only the CAMS / KFintech *detailed* CAS is supported (NSDL/CDSL demat CAS is not).`);
      // Funds already loaded from Zerodha (demat) are skipped so they are not counted twice.
      const zerodha = new Set(state.holdings.mf.filter(h => !h.source && h.isin).map(h => h.isin));
      const holdings = all.filter(h => !zerodha.has(h.isin));
      return { kind: 'cas', label: 'CAS PDF', holdings, alreadyHeld: all.length - holdings.length };
    },
  };
})(window.MarketAnalysis);
