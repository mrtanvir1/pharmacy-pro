// Offline database on top of IndexedDB. All data stays on the device.
const DB_NAME = 'pharmacy-pro';
const VERSION = 2;

const STORES = {
  products: { auto: true, idx: ['barcode', 'name'] },
  customers: { auto: true, idx: ['name'] },
  sales: { auto: true, idx: ['date', 'customerId'] },
  payments: { auto: true, idx: ['customerId', 'date'] },
  prescriptions: { auto: true, idx: ['date'] },
  suppliers: { auto: true, idx: ['name'] },
  purchases: { auto: true, idx: ['date', 'supplierId'] },
  spayments: { auto: true, idx: ['supplierId', 'date'] },
  returns: { auto: true, idx: ['date'] },
  expenses: { auto: true, idx: ['dayKey'] },
  closings: { auto: true, idx: ['dayKey'] },
  catalog: { auto: true },
  settings: { keyPath: 'key' },
};

let dbPromise;
function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const [name, cfg] of Object.entries(STORES)) {
        if (db.objectStoreNames.contains(name)) continue;
        const store = db.createObjectStore(name, cfg.keyPath ? { keyPath: cfg.keyPath } : { keyPath: 'id', autoIncrement: true });
        (cfg.idx || []).forEach((i) => store.createIndex(i, i));
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

function run(store, mode, fn) {
  return open().then(
    (db) =>
      new Promise((resolve, reject) => {
        const t = db.transaction(store, mode);
        const req = fn(t.objectStore(store));
        t.oncomplete = () => resolve(req ? req.result : undefined);
        t.onerror = () => reject(t.error);
        t.onabort = () => reject(t.error);
      })
  );
}

export const all = (s) => run(s, 'readonly', (st) => st.getAll());
export const get = (s, k) => run(s, 'readonly', (st) => st.get(k));
export const put = (s, v) => run(s, 'readwrite', (st) => st.put(v));
export const del = (s, k) => run(s, 'readwrite', (st) => st.delete(k));
export const clearStore = (s) => run(s, 'readwrite', (st) => st.clear());
export const byIndex = (s, idx, val) => run(s, 'readonly', (st) => st.index(idx).getAll(val));

export const bulkPut = (s, rows) => run(s, 'readwrite', (st) => { rows.forEach((r) => st.put(r)); });

// ---- settings (key/value) ----
export const getSetting = async (key, fallback) => {
  const r = await get('settings', key);
  return r ? r.value : fallback;
};
export const setSetting = (key, value) => put('settings', { key, value });

// ---- backup / restore ----
export async function exportAll() {
  const out = { app: 'pharmacy-pro', version: 1, exportedAt: new Date().toISOString() };
  for (const s of Object.keys(STORES)) { if (s === 'catalog') continue; out[s] = await all(s); }
  return out;
}

export async function importAll(data) {
  if (!data || data.app !== 'pharmacy-pro') throw new Error('Invalid backup file');
  for (const s of Object.keys(STORES)) {
    if (!Array.isArray(data[s])) continue;
    if (s === 'settings') {
      // keep license info of this device, restore everything else
      const keep = await get('settings', 'license');
      await clearStore(s);
      for (const row of data[s]) if (row.key !== 'license') await put(s, row);
      if (keep) await put(s, keep);
    } else {
      await clearStore(s);
      for (const row of data[s]) await put(s, row);
    }
  }
}

export async function wipeData() {
  for (const s of Object.keys(STORES)) {
    if (s === 'settings' || s === 'catalog') continue;
    await clearStore(s);
  }
}
