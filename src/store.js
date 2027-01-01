// In-memory state mirrored to IndexedDB. Small pharmacy data fits comfortably in memory.
import * as db from './db.js';
import { setLang } from './i18n.js';

export const S = {
  products: [], customers: [], sales: [], payments: [], prescriptions: [],
  suppliers: [], purchases: [], spayments: [], returns: [], expenses: [], closings: [], staff: [], session: null,
  shop: { shopName: '', owner: '', address: '', phone: '', footer: '', currency: '৳', prefix: 'INV', paper: '80' },
  ui: { lang: 'bn', theme: 'violet', dark: false, showProfit: true, lowDefault: 10 },
  counter: 0,
};

export const THEMES = {
  violet: ['#7c3aed', '#06b6d4'],
  ocean: ['#2563eb', '#22d3ee'],
  emerald: ['#059669', '#84cc16'],
  sunset: ['#f43f5e', '#f59e0b'],
  berry: ['#c026d3', '#fb7185'],
  slate: ['#334155', '#0ea5e9'],
  aurora: ['#06b6d4', '#8b5cf6'],
  mango: ['#f59e0b', '#ef4444'],
  forest: ['#15803d', '#14b8a6'],
  rose: ['#e11d48', '#a855f7'],
  midnight: ['#1e3a8a', '#7c3aed'],
  lime: ['#65a30d', '#22d3ee'],
};

export const DASH_STATS = ['sale', 'cash', 'due', 'bills', 'totdue', 'items', 'stockval', 'profit'];
export const DASH_BLOCKS = ['quick', 'low', 'out', 'exp'];
export const dashPrefs = () => {
  const d = S.ui.dash || {};
  const fix = (all, ord) => [...(ord || []).filter((k) => all.includes(k)), ...all.filter((k) => !(ord || []).includes(k))];
  return { hide: d.hide || [], stats: fix(DASH_STATS, d.stats), blocks: fix(DASH_BLOCKS, d.blocks) };
};

let logoEl = null, logoSrc = '';
/** cached <img> of the shop logo (null if none or not decoded yet) */
export function logoImage() {
  const src = S.shop.logo || '';
  if (!src) return null;
  if (src !== logoSrc) { logoSrc = src; logoEl = new Image(); logoEl.src = src; }
  return logoEl && logoEl.complete && logoEl.naturalWidth ? logoEl : null;
}

export const customerPoints = (id) => S.sales.reduce((a, s) => (s.customerId === id ? a + (Number(s.pointsEarned) || 0) - (Number(s.pointsUsed) || 0) : a), 0);

export function applyUI() {
  const [a, b] = S.ui.theme === 'custom' && S.ui.cA ? [S.ui.cA, S.ui.cB || S.ui.cA] : THEMES[S.ui.theme] || THEMES.violet;
  import('./theme.js').then((m) => m.applyLook());
  document.documentElement.dataset.fx = S.ui.fx === false ? 'off' : 'on';
  document.documentElement.style.zoom = S.ui.zoom && S.ui.zoom !== 100 ? S.ui.zoom / 100 : '';
  const r = document.documentElement;
  r.style.setProperty('--a', a);
  r.style.setProperty('--b', b);
  r.dataset.mode = S.ui.dark ? 'dark' : 'light';
  setLang(S.ui.lang);
  const m = document.querySelector('meta[name=theme-color]');
  if (m) m.content = a;
}

export async function loadAll() {
  const names = ['products', 'customers', 'sales', 'payments', 'prescriptions', 'suppliers', 'purchases', 'spayments', 'returns', 'expenses', 'closings'];
  const lists = await Promise.all(names.map(db.all));
  names.forEach((n, i) => (S[n] = lists[i]));
  S.staff = await db.getSetting('staff', []);
  S.shop = { ...S.shop, ...(await db.getSetting('shop', {})) };
  S.ui = { ...S.ui, ...(await db.getSetting('ui', {})) };
  S.counter = await db.getSetting('counter', 0);
  applyUI();
  logoImage();
}

export const saveShop = () => db.setSetting('shop', S.shop);
export const saveUI = () => { applyUI(); return db.setSetting('ui', S.ui); };

async function upsert(storeName, list, row) {
  const id = await db.put(storeName, row);
  if (!row.id) row.id = id;
  const i = list.findIndex((x) => x.id === row.id);
  if (i >= 0) list[i] = row; else list.push(row);
  return row;
}
export const saveProduct = (p) => upsert('products', S.products, p);
export const saveCustomer = (c) => upsert('customers', S.customers, c);
export const savePayment = (p) => upsert('payments', S.payments, p);
export const savePrescription = (p) => upsert('prescriptions', S.prescriptions, p);
export const saveSupplier = (x) => upsert('suppliers', S.suppliers, x);
export const savePurchase = (x) => upsert('purchases', S.purchases, x);
export const saveSpayment = (x) => upsert('spayments', S.spayments, x);
export const saveReturn = (x) => upsert('returns', S.returns, x);
export const saveExpense = (x) => upsert('expenses', S.expenses, x);
export const saveClosing = (x) => upsert('closings', S.closings, x);
export const saveStaff = () => db.setSetting('staff', S.staff);
export async function deleteRow(storeName, list, id) { await db.del(storeName, id); S[list] = S[list].filter((x) => x.id !== id); }

/* ---- batches (expiry per lot, sold first-expiry-first-out) ---- */
export function refreshExpiry(p) {
  const b = (p.batches || []).filter((x) => x.qty > 0 && x.exp).sort((a, c) => a.exp.localeCompare(c.exp));
  if (b.length) p.expiry = b[0].exp;
  else if (p.batches && p.batches.length === 0) p.expiry = '';
}
export function addBatch(p, qty, exp, no = '') {
  if (!(qty > 0)) return;
  p.batches = p.batches || [];
  const ex = p.batches.find((b) => (b.exp || '') === (exp || '') && (b.no || '') === (no || ''));
  if (ex) ex.qty += qty; else p.batches.push({ no: no || '', exp: exp || '', qty });
  refreshExpiry(p);
}
export function deductBatches(p, pieces) {
  if (!p.batches || !p.batches.length) return;
  let left = pieces;
  const order = [...p.batches].sort((a, b) => (a.exp || '9999').localeCompare(b.exp || '9999'));
  for (const b of order) { if (left <= 0) break; const take = Math.min(b.qty, left); b.qty -= take; left -= take; }
  p.batches = p.batches.filter((b) => b.qty > 0);
  refreshExpiry(p);
}
/** one row per lot that still has stock (older single-date products count as one lot) */
export function expiryRows() {
  const rows = [];
  for (const p of S.products) {
    if (p.batches && p.batches.length) p.batches.forEach((b) => b.qty > 0 && b.exp && rows.push({ p, no: b.no, exp: b.exp, qty: b.qty }));
    else if (p.expiry && (Number(p.stock) || 0) > 0) rows.push({ p, no: '', exp: p.expiry, qty: Number(p.stock) || 0 });
  }
  return rows.sort((a, b) => a.exp.localeCompare(b.exp));
}
export function supplierBalance(id) {
  const s = S.suppliers.find((x) => x.id === id);
  let bal = s ? Number(s.opening) || 0 : 0;
  for (const p of S.purchases) if (p.supplierId === id) bal += Number(p.due) || 0;
  for (const p of S.spayments) if (p.supplierId === id) bal -= Number(p.amount) || 0;
  return bal;
}
export const totalPayable = () => S.suppliers.reduce((a, s) => a + Math.max(0, supplierBalance(s.id)), 0);

export async function deleteProduct(id) {
  await db.del('products', id);
  S.products = S.products.filter((p) => p.id !== id);
}
export async function deleteCustomer(id) {
  await db.del('customers', id);
  S.customers = S.customers.filter((c) => c.id !== id);
}

export const dayKey = (d = new Date()) => {
  const x = new Date(d);
  const p = (n) => String(n).padStart(2, '0');
  return `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())}`;
};

export const findByBarcode = (code) => S.products.find((p) => p.barcode && String(p.barcode) === String(code));

export function customerBalance(id) {
  const c = S.customers.find((x) => x.id === id);
  let bal = c ? Number(c.opening) || 0 : 0;
  for (const s of S.sales) if (s.customerId === id) bal += Number(s.due) || 0;
  for (const p of S.payments) if (p.customerId === id) bal -= Number(p.amount) || 0;
  return bal;
}
export const totalDue = () => S.customers.reduce((a, c) => a + Math.max(0, customerBalance(c.id)), 0);

/** Completes a sale: reduces stock, stores invoice, returns the sale. */
export async function completeSale({ items, type, customer, patientName, discount, paid, walkName, walkPhone, redeem, ctrl }) {
  const subtotal = items.reduce((a, i) => a + i.qty * i.price, 0);
  const disc = Math.min(Math.max(Number(discount) || 0, 0), subtotal);
  const total = subtotal - disc;
  let pd = paid === '' || paid == null ? total : Number(paid) || 0;
  const due = Math.max(0, total - pd);
  const sh = S.shop;
  const loy = !!(sh.loyOn && customer);
  const pointsUsed = loy ? Math.min(Math.max(Math.floor(Number(redeem) || 0), 0), Math.max(0, customerPoints(customer.id))) : 0;
  const pointsEarned = loy ? Math.floor(total / (Number(sh.loyEarn) || 100)) : 0;
  const change = Math.max(0, pd - total);
  if (due > 0 && !customer) throw new Error('needCustomer');
  S.counter += 1;
  await db.setSetting('counter', S.counter);
  const now = new Date();
  const sale = {
    invoiceNo: `${S.shop.prefix || 'INV'}-${String(S.counter).padStart(5, '0')}`,
    date: now.toISOString(),
    dayKey: dayKey(now),
    type,
    customerId: customer ? customer.id : null,
    customerName: customer ? customer.name : String(walkName || '').trim(),
    customerPhone: customer ? customer.phone || '' : String(walkPhone || '').trim(),
    patientName: patientName || '',
    staff: S.session ? S.session.name : '',
    items: items.map((i) => ({ pid: i.pid, name: i.name, qty: i.qty, unit: i.unit || 'pcs', per: i.per || 1, price: i.price, buy: (i.buy || 0) * (i.per || 1), dose: i.dose || '', kind: i.kind || '' })),
    ctrl: ctrl || null,
    pointsUsed, pointsEarned, pointsBal: loy ? customerPoints(customer.id) + pointsEarned - pointsUsed : 0,
    subtotal, discount: disc, total, paid: Math.min(pd, total), due, change,
  };
  const id = await db.put('sales', sale);
  sale.id = id;
  S.sales.push(sale);
  for (const it of items) {
    const p = S.products.find((x) => x.id === it.pid);
    if (p) { const pcs = it.qty * (it.per || 1); p.stock = Math.max(0, (Number(p.stock) || 0) - pcs); deductBatches(p, pcs); await db.put('products', p); }
  }
  return sale;
}

export async function reloadAfterRestore() { await loadAll(); }
