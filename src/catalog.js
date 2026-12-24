// Built-in Bangladesh medicine catalog (offline). Source: github.com/wsayan/medicinedb (MIT).
// Row: [brand, form, strength, generic, company, packPrice, packSize, piecesPerPack]
import * as db from './db.js';
let data = null;
let loading = null;
export const resetCatalog = () => { data = null; loading = null; };
const keyOf = (r) => `${r[0]}|${r[1]}|${r[2]}`.toLowerCase().replace(/\s+/g, ' ');

export function loadCatalog() {
  if (data) return Promise.resolve(data);
  if (!loading) {
    loading = Promise.all([
      fetch('./medicines.json').then((r) => r.json()).catch(() => []),
      db.all('catalog').then((l) => l[0]).catch(() => null),
    ])
      .then(([base, custom]) => {
        let rows = base;
        if (custom && custom.rows && custom.rows.length) {
          if (custom.mode === 'replace') rows = custom.rows;
          else { const m = new Map(base.map((r) => [keyOf(r), r])); custom.rows.forEach((r) => m.set(keyOf(r), r)); rows = [...m.values()]; }
        }
        return rows;
      })
      .then((rows) => {
        data = rows.map((r) => ({ r, k: (r[0] + ' ' + r[3]).toLowerCase(), b: r[0].toLowerCase(), g: r[3].toLowerCase() }));
        return data;
      })
      .catch((e) => { loading = null; throw e; });
  }
  return loading;
}

const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** top matches: brand-prefix first, then brand contains, then generic/company contains */
export function searchCatalog(q, limit = 40) {
  if (!data) return [];
  const n = norm(q);
  if (!n) return [];
  const toks = n.split(' ');
  const hit = [];
  for (const d of data) {
    const bn = norm(d.b);
    let s = 0;
    if (bn === n) s = 100;
    else if (bn.startsWith(n)) s = 80;
    else if (bn.includes(n)) s = 60;
    else if (toks.every((t) => d.k.includes(t) || norm(d.r[4]).includes(t))) s = 40;
    if (s) hit.push([s - Math.min(bn.length, 30) / 100, d.r]);
  }
  hit.sort((a, b) => b[0] - a[0]);
  return hit.slice(0, limit).map((h) => h[1]);
}

export function catalogToProduct(r) {
  const [brand, form, strength, generic, company, price, packSize, per] = r;
  const f = form.toLowerCase();
  const category = /tablet/.test(f) ? 'tablet' : /capsule/.test(f) ? 'capsule'
    : /syrup|suspension|solution|paediatric|pediatric/.test(f) && !/drop/.test(f) ? 'syrup'
    : /saline/.test(f) ? 'saline' : /inject|infusion|iv/.test(f) ? 'injection'
    : /cream|ointment|gel|lotion/.test(f) ? 'cream' : /drop/.test(f) ? 'drops' : 'other';
  const isCountable = per > 1 || /pack/i.test(packSize);
  const name = [brand, /tablet|capsule/.test(f) ? '' : form, strength].filter(Boolean).join(' ');
  const unit = isCountable ? 'pcs' : /bot/i.test(packSize) ? 'bottle' : /vial/i.test(packSize) ? 'vial' : 'pcs';
  const perPiece = per > 1 && price ? Math.round((price / per) * 100) / 100 : price || '';
  return { name, generic, company, category, unit, perBox: per > 1 ? per : 1, retail: perPiece, wholesale: perPiece, refPrice: price, packSize };
}
export const catalogRows = () => data;
