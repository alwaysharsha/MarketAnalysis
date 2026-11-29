window.MarketAnalysis = window.MarketAnalysis || {};
(function (H) {
  const KEY = 'marketAnalysis.v1';
  const VERSION = 1;

  const defaults = () => ({
    version: VERSION,
    holdings: { stock: [], mf: [] },  // { key, portfolio, symbol, isin, name, sector, qty, avg, price }
    trades: [],                       // { id, portfolio, key, symbol, isin, date, type, qty, price }
    flows: [],                        // { id, type: SIP|STP, from, to, amount, frequency, next, status, stepUp }
    overrides: Object.create(null),   // key -> { assetClass, taxClass, exitLoadPct, exitLoadDays, target }
    targets: { equity: 70, debt: 0, gold: 15, intl: 15 },
    settings: {
      slab: 30, cess: 4, stcgEquity: 20, ltcgRate: 12.5, ltcgExemption: 125000,
      exemptionUsedElsewhere: 0, deferLocked: true, capToExemption: false, useTradebooks: false,
      showTax: false, ignoreTradingEtfs: true, missingUnits: { stock: 'auto', mf: 'auto' },
    },
    plan: { stock: { newMoney: 0, sip: 0 }, mf: { newMoney: 0, sip: 0 } },
    // Personal overrides of the MF report, edited as text in Data & settings.
    decisions: { includeEtfs: 'GOLD, SILVER', keep: '', swap: '' },
    imports: [],                      // { at, file, kind, rows, note }
    updatedAt: null,
  });

  const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  const isRecordList = value => Array.isArray(value) && value.every(isRecord);
  const overrideFields = { assetClass: '', taxClass: '', exitLoadPct: 0, exitLoadDays: 0, target: 0 };

  function checkedFields(base, saved, path = '') {
    if (!isRecord(saved)) throw new Error(`Invalid backup data${path ? `: ${path}` : ''}.`);
    const result = { ...base };
    for (const [k, fallback] of Object.entries(base)) {
      if (!Object.hasOwn(saved, k)) continue;
      const field = path ? `${path}.${k}` : k, value = saved[k];
      if (isRecord(fallback)) result[k] = checkedFields(fallback, value, field);
      else if (Array.isArray(fallback) ? isRecordList(value)
        : typeof fallback === 'number' ? Number.isFinite(value)
        : typeof value === typeof fallback) result[k] = value;
      else throw new Error(`Invalid backup data: ${field}.`);
    }
    return result;
  }

  function merge(saved) {
    const { overrides, updatedAt, ...base } = defaults();
    const s = checkedFields(base, saved);
    if (saved.overrides !== undefined) {
      if (!isRecord(saved.overrides)) throw new Error('Invalid backup data: overrides.');
      for (const [key, record] of Object.entries(saved.overrides)) {
        const checked = checkedFields(overrideFields, record, 'overrides');
        overrides[key] = Object.assign(Object.create(null),
          Object.fromEntries(Object.entries(checked).filter(([field]) => Object.hasOwn(record, field))));
      }
    }
    return { ...s, overrides, updatedAt: typeof saved.updatedAt === 'string' ? saved.updatedAt : updatedAt,
      isSample: saved.isSample === true, amfiAt: typeof saved.amfiAt === 'string' ? saved.amfiAt : undefined,
      sentiment: isRecord(saved.sentiment) ? saved.sentiment : undefined };
  }

  function readBackup(text) {
    const data = JSON.parse(text);
    if (!isRecord(data) || data.app !== 'market-analysis' || !isRecord(data.holdings)) throw new Error('This is not a Market Analysis backup file.');
    return merge(data);
  }

  // IndexedDB key-value store; falls back to localStorage where IndexedDB is unavailable (e.g. some file:// setups).
  const IDB = {
    db: null,
    open() {
      return new Promise(res => {
        try {
          const r = indexedDB.open('marketAnalysis', 1);
          r.onupgradeneeded = () => r.result.createObjectStore('kv');
          r.onsuccess = () => res(IDB.db = r.result);
          r.onerror = () => res(null);
        } catch (e) { res(null); }
      });
    },
    req(mode, fn) {
      return new Promise(res => {
        if (!IDB.db) return res(undefined);
        try {
          const tx = IDB.db.transaction('kv', mode), r = fn(tx.objectStore('kv'));
          tx.oncomplete = () => res(mode === 'readonly' ? r.result : true);
          tx.onerror = () => res(undefined);
        } catch (e) { res(undefined); }
      });
    },
    get: k => IDB.req('readonly', s => s.get(k)),
    put: (k, v) => IDB.req('readwrite', s => s.put(v, k)),
    del: k => IDB.req('readwrite', s => s.delete(k)),
  };

  const S = H.store = {
    state: null,
    storage: 'localStorage',
    syncHandle: null, syncStatus: '',
    async load() {
      await IDB.open();
      let raw = await IDB.get(KEY);
      if (raw != null) S.storage = 'IndexedDB';
      else {
        raw = localStorage.getItem(KEY);
        if (IDB.db) S.storage = 'IndexedDB';
      }
      try { S.state = raw ? merge(JSON.parse(raw)) : defaults(); }
      catch (e) {
        alert(`Could not load stored portfolio data: ${e.message}`);
        S.state = defaults();
      }
      S.syncHandle = (await IDB.get('syncHandle')) || null;
      return S.state;
    },
    save() {
      S.state.updatedAt = new Date().toISOString();
      const text = JSON.stringify(S.state);
      if (IDB.db) IDB.put(KEY, text).then(ok => { if (!ok) S.saveLocal(text); else localStorage.removeItem(KEY); });
      else S.saveLocal(text);
      S.syncWrite();
    },
    saveLocal(text) {
      try { localStorage.setItem(KEY, text); }
      catch (e) { alert('Could not save in this browser (storage full or blocked). Download a backup to keep your data.'); }
    },
    clear() { localStorage.removeItem(KEY); IDB.del(KEY); S.state = defaults(); },

    /* ---------- sync file in your own cloud folder (OneDrive / Google Drive / Dropbox desktop sync) ---------- */
    syncSupported: () => 'showSaveFilePicker' in window,
    async syncPermission(ask, handle = S.syncHandle) {
      if (!handle) return false;
      const opts = { mode: 'readwrite' };
      if ((await handle.queryPermission(opts)) === 'granted') return true;
      return ask ? (await handle.requestPermission(opts)) === 'granted' : false;
    },
    async syncLink(create) {
      const types = [{ description: 'Market Analysis sync file', accept: { 'application/json': ['.json'] } }];
      const h = create ? await window.showSaveFilePicker({ suggestedName: 'market-analysis-sync.json', types })
        : (await window.showOpenFilePicker({ types }))[0];
      return S.syncConnect(!create, h);
    },
    // Reads the sync file; the newer copy (file or browser) wins.
    async syncConnect(preferFile, handle = S.syncHandle) {
      if (!(await S.syncPermission(true, handle))) return 'Permission to the sync file was not granted.';
      const file = await handle.getFile();
      const text = await file.text();
      const remote = text.trim() ? readBackup(text) : null;
      if (handle !== S.syncHandle) {
        clearTimeout(S._syncTimer);
        S.syncHandle = handle;
        await IDB.put('syncHandle', handle);
      }
      if (remote && (preferFile || (remote.updatedAt || '') > (S.state.updatedAt || ''))) {
        S.state = remote;
        S.save();
        return `Loaded from ${file.name} (saved ${H.util.fmtDateTime(remote.updatedAt)}).`;
      }
      await S.syncWrite(true);
      return `Linked ${file.name}; it now holds this browser's data.`;
    },
    async syncWrite(now) {
      const handle = S.syncHandle;
      if (!handle) return;
      clearTimeout(S._syncTimer);
      const write = async () => {
        if (!(await S.syncPermission(false, handle))) { S.syncStatus = 'reconnect needed'; return; }
        if (handle !== S.syncHandle) return;
        const w = await handle.createWritable();
        await w.write(S.backupText()); await w.close();
        S.syncStatus = 'saved ' + new Date().toLocaleTimeString();
      };
      if (now) return write();
      S._syncTimer = setTimeout(() => write().catch(e => { S.syncStatus = 'error: ' + e.message; }), 1500);
    },
    async syncUnlink() { S.syncHandle = null; await IDB.del('syncHandle'); },

    isEmpty() { return !S.state.holdings.stock.length && !S.state.holdings.mf.length && !S.state.trades.length && !S.state.flows.length; },
    override(key, state = S.state) {
      const entries = state.overrides;
      if (!Object.hasOwn(entries, key)) {
        Object.defineProperty(entries, key, { value: Object.create(null), enumerable: true, writable: true, configurable: true });
      }
      return entries[key];
    },
    backupText() { return JSON.stringify({ app: 'market-analysis', ...S.state }, null, 1); },
    restore(text) {
      S.state = readBackup(text);
      S.save();
    },
    logImport(entry) {
      S.state.imports.unshift({ at: new Date().toISOString(), ...entry });
      S.state.imports = S.state.imports.slice(0, 50);
    },
    storageInfo() {
      const ua = navigator.userAgent || '';
      const os = /Windows/i.test(ua) ? 'Windows' : /Mac OS X|Macintosh/i.test(ua) ? 'macOS' : /Linux/i.test(ua) ? 'Linux' : 'Unknown';
      const browser = /Edg\//.test(ua) ? 'Edge'
        : /OPR\//.test(ua) ? 'Opera'
        : /Vivaldi\//.test(ua) ? 'Vivaldi'
        : (navigator.brave || /Brave/i.test(ua)) ? 'Brave'
        : /Firefox\//.test(ua) ? 'Firefox'
        : /Chrome\//.test(ua) ? 'Chrome'
        : /Safari\//.test(ua) ? 'Safari' : 'Browser';
      const loc = window.location || {};
      const origin = loc.origin && loc.origin !== 'null' ? loc.origin : (loc.protocol === 'file:' ? 'file://' : 'local');
      const scheme = (loc.protocol || 'https:').replace(/:$/, '');
      const host = loc.hostname || '';
      const port = loc.port || '0';
      const chromiumOrigin = scheme === 'file' ? 'file__0' : `${scheme}_${host}_${port}`;
      const isIdb = S.storage === 'IndexedDB';

      let diskPath = '';
      if (browser === 'Firefox') {
        const ffOrigin = scheme === 'file' ? 'file++++' : `${scheme}+++${host}${loc.port ? '+' + loc.port : ''}`;
        const tail = isIdb ? `storage/default/${ffOrigin}/idb` : `storage/default/${ffOrigin}/ls`;
        const base = os === 'Windows' ? '%APPDATA%\\Mozilla\\Firefox\\Profiles\\<profile>\\'
          : os === 'macOS' ? '~/Library/Application Support/Firefox/Profiles/<profile>/'
          : '~/.mozilla/firefox/<profile>/';
        diskPath = base + (os === 'Windows' ? tail.replace(/\//g, '\\') : tail);
      } else if (browser === 'Safari') {
        diskPath = '~/Library/Containers/com.apple.Safari/Data/Library/WebKit/WebsiteData/Default/';
      } else {
        const tail = isIdb ? `IndexedDB/${chromiumOrigin}.indexeddb.leveldb` : 'Local Storage/leveldb';
        const bases = {
          Windows: {
            Edge: '%LOCALAPPDATA%\\Microsoft\\Edge\\User Data\\<Profile>\\',
            Chrome: '%LOCALAPPDATA%\\Google\\Chrome\\User Data\\<Profile>\\',
            Brave: '%LOCALAPPDATA%\\BraveSoftware\\Brave-Browser\\User Data\\<Profile>\\',
            Vivaldi: '%LOCALAPPDATA%\\Vivaldi\\User Data\\<Profile>\\',
            Opera: '%APPDATA%\\Opera Software\\Opera Stable\\',
          },
          macOS: {
            Edge: '~/Library/Application Support/Microsoft Edge/<Profile>/',
            Chrome: '~/Library/Application Support/Google/Chrome/<Profile>/',
            Brave: '~/Library/Application Support/BraveSoftware/Brave-Browser/<Profile>/',
            Vivaldi: '~/Library/Application Support/Vivaldi/<Profile>/',
            Opera: '~/Library/Application Support/com.operasoftware.Opera/',
          },
          Linux: {
            Edge: '~/.config/microsoft-edge/<Profile>/',
            Chrome: '~/.config/google-chrome/<Profile>/',
            Brave: '~/.config/BraveSoftware/Brave-Browser/<Profile>/',
            Vivaldi: '~/.config/vivaldi/<Profile>/',
            Opera: '~/.config/opera/',
          },
        };
        const base = (bases[os] && bases[os][browser]) || '<Browser User Data>/<Profile>/';
        diskPath = base + (os === 'Windows' ? tail.replace(/\//g, '\\') : tail);
      }

      return {
        storage: S.storage,
        storeDetail: isIdb ? `IndexedDB → db "marketAnalysis", store "kv", key "${KEY}"` : `localStorage → key "${KEY}"`,
        origin,
        browser,
        os,
        diskPath,
        syncFile: S.syncHandle ? S.syncHandle.name : null,
      };
    },
  };
})(window.MarketAnalysis);
