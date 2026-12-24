// Import a newer medicine list (CSV / JSON / Excel) into the in-app catalog.
import { t } from './i18n.js';
import * as db from './db.js';
import { S } from './store.js';
import { $, $$, esc, toast, modal, num } from './ui.js';
import { resetCatalog } from './catalog.js';

const FIELDS = [
  ['brand', /brand|medicine|product|^name$|trade/i],
  ['generic', /generic|active|ingredient|composition/i],
  ['strength', /strength|dose(?!.*form)|dosage(?!.*form)|potency/i],
  ['form', /dosage.?form|^form$|form(?!ula)|type/i],
  ['company', /manufactur|company|mfg|maker|vendor/i],
  ['price', /unit.?price|price|mrp|rate/i],
  ['pack', /pack|container|size|quantity/i],
];

function parseCSV(text) {
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
    else if (c !== '\r') cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.filter((r) => r.some((x) => String(x).trim()));
}

async function readTable(file) {
  const name = file.name.toLowerCase();
  if (/\.xlsx?$/.test(name)) {
    const X = await import('xlsx');
    const wb = X.read(await file.arrayBuffer(), { type: 'array' });
    return X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, defval: '' });
  }
  const text = (await file.text()).replace(/^\ufeff/, '');
  if (/\.json$/.test(name)) {
    const j = JSON.parse(text);
    const arr = Array.isArray(j) ? j : j.data || j.rows || Object.values(j)[0];
    if (arr && !Array.isArray(arr[0])) { const keys = [...new Set(arr.flatMap((o) => Object.keys(o)))]; return [keys, ...arr.map((o) => keys.map((k) => o[k] ?? ''))]; }
    return arr;
  }
  return parseCSV(text);
}

const piecesOf = (pack) => {
  const nums = (String(pack).match(/\d+(?:\.\d+)?/g) || []).map(Number).filter((n) => n > 0);
  if (!nums.length) return 1;
  return /x|×|\*/i.test(pack) && nums.length >= 2 ? nums[0] * nums[1] : nums[0];
};

export function buildRows(table, map, priceMode) {
  const head = table[0].map((h) => String(h));
  const ix = Object.fromEntries(FIELDS.map(([k]) => [k, map[k] === '' || map[k] == null ? -1 : +map[k]]));
  const g = (r, k) => (ix[k] >= 0 ? String(r[ix[k]] ?? '').trim() : '');
  const out = [];
  for (const r of table.slice(1)) {
    const brand = g(r, 'brand'); if (!brand) continue;
    const pack = g(r, 'pack'); const per = pack ? piecesOf(pack) : 1;
    let price = num(g(r, 'price').replace(/[^\d.]/g, ''));
    if (priceMode === 'piece' && per > 1) price = Math.round(price * per * 100) / 100;
    out.push([brand, g(r, 'form'), g(r, 'strength'), g(r, 'generic'), g(r, 'company'), price || 0, pack, per]);
  }
  return { head, out };
}

export function mountCatalogImport(box) {
  const draw = async () => {
    const cur = (await db.all('catalog'))[0];
    box.innerHTML = `<h3>📚 ${t('catUpdate')}</h3><div class="mut" style="font-size:13px;margin-bottom:8px">${t('catUpdateHelp')}</div>
      ${cur ? `<div class="badge b-ok" style="display:block;white-space:normal;margin-bottom:8px">✔ ${t('catCustom')}: ${cur.rows.length} (${esc((cur.at || '').slice(0, 10))}) — ${t(cur.mode === 'replace' ? 'catReplace' : 'catMerge')}</div>` : ''}
      <input type="file" id="cf" accept=".csv,.json,.xlsx,.xls" class="hide"><button class="btn primary block" id="cb">📂 ${t('catChoose')}</button>
      ${cur ? `<button class="btn danger block" id="cx" style="margin-top:8px">${t('catRemove')}</button>` : ''}`;
    $('#cb', box).onclick = () => $('#cf', box).click();
    const cx = $('#cx', box); if (cx) cx.onclick = async () => { await db.clearStore('catalog'); resetCatalog(); toast(t('done')); draw(); };
    $('#cf', box).onchange = async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try { const table = await readTable(f); if (!table || table.length < 2) throw new Error(t('catEmpty')); preview(table, f.name); }
      catch (err) { toast(String(err.message || err), true); }
    };
  };
  const preview = (table, fname) => {
    const head = table[0].map(String);
    const guess = {}; FIELDS.forEach(([k, re]) => { const i = head.findIndex((h) => re.test(h)); guess[k] = i >= 0 ? i : ''; });
    const opts = (k) => `<option value="">—</option>${head.map((h, i) => `<option value="${i}" ${guess[k] === i ? 'selected' : ''}>${esc(h)}</option>`).join('')}`;
    modal(`<h2>${esc(fname)}</h2><div class="mut" style="font-size:13px">${table.length - 1} ${t('catRows')}. ${t('catMapHelp')}</div>
      <div class="form2" style="margin-top:8px">${FIELDS.map(([k]) => `<div><label class="f">${t('cat_' + k)}</label><select class="inp" data-m="${k}">${opts(k)}</select></div>`).join('')}
      <div class="full"><label class="f">${t('catPriceIs')}</label><div class="seg"><button data-pm="pack" class="on">${t('catPerPack')}</button><button data-pm="piece">${t('catPerPiece')}</button></div></div>
      <div class="full"><label class="f">${t('catMode')}</label><div class="seg"><button data-md="merge" class="on">${t('catMerge')}</button><button data-md="replace">${t('catReplace')}</button></div></div></div>
      <div id="pvw" class="mut" style="font-size:12px;margin-top:8px;max-height:20vh;overflow:auto"></div>
      <div class="row" style="margin-top:12px"><button class="btn grow" id="x">${t('cancel')}</button><button class="btn primary grow" id="o">${t('catImport')}</button></div>`, ({ el, close }) => {
      let pm = 'pack', md = 'merge';
      const map = () => Object.fromEntries($$('[data-m]', el).map((s) => [s.dataset.m, s.value]));
      const show = () => {
        const { out } = buildRows(table.slice(0, 6), map(), pm);
        $('#pvw', el).innerHTML = out.slice(0, 4).map((r) => `<div>• <b>${esc(r[0])}</b> ${esc(r[1])} ${esc(r[2])} — ${esc(r[3])} — ${esc(r[4])} — ${r[5]} (${esc(r[6])}) ×${r[7]}</div>`).join('') || '—';
      };
      $$('[data-m]', el).forEach((s) => (s.onchange = show));
      $$('[data-pm]', el).forEach((b) => (b.onclick = () => { pm = b.dataset.pm; $$('[data-pm]', el).forEach((x) => x.classList.toggle('on', x === b)); show(); }));
      $$('[data-md]', el).forEach((b) => (b.onclick = () => { md = b.dataset.md; $$('[data-md]', el).forEach((x) => x.classList.toggle('on', x === b)); }));
      show();
      $('#x', el).onclick = close;
      $('#o', el).onclick = async () => {
        const m = map(); if (m.brand === '') return toast(t('catNeedBrand'), true);
        const { out } = buildRows(table, m, pm);
        if (!out.length) return toast(t('catEmpty'), true);
        await db.clearStore('catalog');
        await db.put('catalog', { id: 1, mode: md, rows: out, at: new Date().toISOString() });
        resetCatalog(); close(); toast(`${t('done')}: ${out.length}`); draw();
      };
    });
  };
  draw();
}
