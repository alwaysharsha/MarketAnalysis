window.MarketAnalysis = window.MarketAnalysis || {};
(function (H) {
  const U = H.util = {};
  const DAY = 864e5;

  U.$ = id => document.getElementById(id);
  U.esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  U.num = v => {
    if (v == null || v === '') return 0;
    const n = parseFloat(String(v).replace(/[₹,\s%]/g, ''));
    return isFinite(n) ? n : 0;
  };
  U.round = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

  U.inr = (n, short = true) => {
    if (!isFinite(n)) return '—';
    const neg = n < 0; n = Math.abs(n);
    let s;
    if (short && n >= 1e7) s = (n / 1e7).toFixed(2) + ' Cr';
    else if (short && n >= 1e5) s = (n / 1e5).toFixed(2) + ' L';
    else s = Math.round(n).toLocaleString('en-IN');
    return (neg ? '-₹' : '₹') + s;
  };
  U.pct = (n, d = 1) => isFinite(n) ? n.toFixed(d) + '%' : '—';
  U.qty = n => (Math.round(n * 1000) / 1000).toLocaleString('en-IN', { maximumFractionDigits: 3 });

  /* dates: ISO yyyy-mm-dd strings, compared as UTC midnight */
  U.today = () => new Date().toISOString().slice(0, 10);
  U.parseDate = s => {
    if (!s) return null;
    s = String(s).trim();
    let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
    m = s.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
    if (m) return `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    const d = new Date(s);
    return isNaN(d) ? null : d.toISOString().slice(0, 10);
  };
  U.ms = iso => Date.parse(iso + 'T00:00:00Z');
  U.addMonths = (iso, months) => {
    const d = new Date(U.ms(iso));
    d.setUTCMonth(d.getUTCMonth() + months);
    return d.toISOString().slice(0, 10);
  };
  U.addDays = (iso, days) => new Date(U.ms(iso) + days * DAY).toISOString().slice(0, 10);
  U.daysBetween = (a, b) => Math.round((U.ms(b) - U.ms(a)) / DAY);
  U.fmtDate = iso => iso ? new Date(U.ms(iso)).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '—';
  U.fmtDateTime = value => {
    if (!value) return '—';
    const date = new Date(value);
    if (isNaN(date)) return '—';
    return `${date.toLocaleString('en-GB', {
      day: '2-digit', month: 'short', year: 'numeric',
      hour: '2-digit', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata',
    })} IST`;
  };
  // Indian financial year starts 1 April
  U.fyStart = (iso = U.today()) => {
    const y = +iso.slice(0, 4), m = +iso.slice(5, 7);
    return `${m >= 4 ? y : y - 1}-04-01`;
  };
  U.fyLabel = (iso = U.today()) => {
    const y = +U.fyStart(iso).slice(0, 4);
    return `FY ${String(y).slice(2)}-${String(y + 1).slice(2)}`;
  };

  /* CSV */
  U.parseCSV = text => {
    text = String(text).replace(/^\uFEFF/, '');
    const delim = (text.split('\n')[0].match(/\t/g) || []).length > (text.split('\n')[0].match(/,/g) || []).length ? '\t' : ',';
    const rows = []; let row = [], cell = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
        else cell += c;
      } else if (c === '"') q = true;
      else if (c === delim) { row.push(cell); cell = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(cell); rows.push(row); row = []; cell = '';
      } else cell += c;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows.map(r => r.map(c => c.trim())).filter(r => r.some(c => c !== ''));
  };
  U.toCSV = rows => rows.map(r => r.map(v => {
    let s = v == null ? '' : String(v);
    if (typeof v === 'string' && /^(?:[\t\r\n]|\s*[=+\-@])/.test(s)) s = "'" + s;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }).join(',')).join('\r\n');
  U.download = (name, text, type = 'text/csv') => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type }));
    a.download = name; document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  };
  U.readFile = file => new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result); r.onerror = () => rej(r.error);
    r.readAsText(file);
  });
  U.uid = () => Math.random().toString(36).slice(2, 10);
})(window.MarketAnalysis);
