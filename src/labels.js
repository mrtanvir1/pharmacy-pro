// Barcode label printing (Code128) for A4 label sheets or small thermal label rolls.
import JsBarcode from 'jsbarcode';
import { t } from './i18n.js';
import { S, saveProduct } from './store.js';
import { $, $$, esc, toast } from './ui.js';
import { money, printHTML } from './print.js';

const SIZES = {
  sheet: { k: 'labelSheet', page: 'A4', css: '@page{size:A4;margin:8mm}.g{display:grid;grid-template-columns:repeat(3,63mm);gap:0 4mm}.lb{width:63mm;height:26mm}', bh: 34, fs: 9 },
  t50: { k: 'labelT50', page: '50mm 30mm', css: '@page{size:50mm 30mm;margin:0}.lb{width:50mm;height:30mm;page-break-after:always}', bh: 38, fs: 9 },
  t38: { k: 'labelT38', page: '38mm 25mm', css: '@page{size:38mm 25mm;margin:0}.lb{width:38mm;height:25mm;page-break-after:always}', bh: 28, fs: 8 },
};

export function barcodeSVG(code, h, fs) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  JsBarcode(svg, String(code), { format: 'CODE128', height: h, fontSize: fs + 2, margin: 0, width: 1.6, displayValue: true, textMargin: 1 });
  svg.setAttribute('style', 'max-width:100%;height:auto');
  return svg.outerHTML;
}

export function labelsDoc(entries, sizeKey, showPrice) {
  const z = SIZES[sizeKey] || SIZES.sheet;
  const cur = S.shop.currency || '৳';
  const one = (p) => `<div class="lb"><div class="sn">${esc(S.shop.shopName || '')}</div><div class="pn">${esc(p.name)}</div>${barcodeSVG(p.barcode, z.bh, z.fs)}${showPrice ? `<div class="pr">${money(p.retail || 0, cur)}</div>` : ''}</div>`;
  const cells = entries.flatMap(([p, n]) => Array.from({ length: n }, () => one(p)));
  return `<!doctype html><html><head><meta charset="utf-8"><style>${z.css}
*{box-sizing:border-box}body{margin:0;font-family:'Noto Sans Bengali','Segoe UI',Arial,sans-serif;color:#000}
.lb{padding:1.5mm 2mm;overflow:hidden;text-align:center;display:flex;flex-direction:column;justify-content:center;align-items:center}
.sn{font-size:${z.fs - 1}px;color:#444;white-space:nowrap;overflow:hidden;max-width:100%}.pn{font-size:${z.fs + 1}px;font-weight:700;line-height:1.1;max-height:2.3em;overflow:hidden}
.pr{font-size:${z.fs + 2}px;font-weight:800}svg{max-height:${Math.round(z.bh * 0.6)}mm}</style></head><body><div class="g">${cells.join('')}</div></body></html>`;
}

/** internal code: PP + zero-padded id (unique, scannable by this app's own scanner) */
const autoCode = (p) => 'PP' + String(p.id).padStart(6, '0');

export function labelsPage(root) {
  const sel = {}; // id -> copies
  let q = '', size = 'sheet', price = true;
  const list = () => S.products.filter((p) => !q || (p.name + ' ' + (p.generic || '') + ' ' + (p.barcode || '')).toLowerCase().includes(q)).sort((a, b) => a.name.localeCompare(b.name)).slice(0, 150);
  const draw = () => {
    const rows = list();
    $('#ll', root).innerHTML = rows.length ? rows.map((p) => `<div class="li"><input type="checkbox" data-s="${p.id}" ${sel[p.id] ? 'checked' : ''} style="width:20px;height:20px;margin-right:8px"><div class="grow"><div class="t">${esc(p.name)}</div><div class="s">${p.barcode ? esc(p.barcode) : `<span class="bad">${t('noCode')}</span>`}</div></div>
      <input class="inp price-in" data-c="${p.id}" type="number" min="1" value="${sel[p.id] || 1}" style="width:64px" title="${t('copies')}"></div>`).join('') : `<div class="empty">${t('noData')}</div>`;
    $$('[data-s]', root).forEach((c) => (c.onchange = () => { const n = +c.dataset.s; if (c.checked) sel[n] = +($(`[data-c="${n}"]`, root).value) || 1; else delete sel[n]; cnt(); }));
    $$('[data-c]', root).forEach((c) => (c.onchange = () => { const n = +c.dataset.c; if (sel[n]) sel[n] = Math.max(1, Math.floor(+c.value) || 1); }));
    cnt();
  };
  const cnt = () => { $('#lc', root).textContent = Object.keys(sel).length; };
  root.innerHTML = `<div class="card"><div class="mut" style="font-size:13px">${t('labelHelp')}</div>
    <label class="f">${t('labelSize')}</label><div class="seg">${Object.entries(SIZES).map(([k, z]) => `<button data-z="${k}" class="${size === k ? 'on' : ''}">${t(z.k)}</button>`).join('')}</div>
    <div class="row sp" style="margin-top:10px"><span>${t('showPrice')}</span><input type="checkbox" id="lp" checked style="width:22px;height:22px"></div>
    <button class="btn block" id="lg" style="margin-top:10px">🔢 ${t('genCodes')}</button>
    <input class="inp" id="lq" style="margin-top:10px" placeholder="${t('search')}"></div>
    <div class="card"><div class="row sp"><b>${t('selAll')}</b><span><button class="btn sm" id="la">✓</button> <span class="badge b-mut" id="lc">0</span></span></div><div id="ll"></div></div>
    <button class="btn primary block" id="lpr" style="margin-bottom:20px">🖨 ${t('printLabels')}</button>`;
  $$('[data-z]', root).forEach((b) => (b.onclick = () => { size = b.dataset.z; $$('[data-z]', root).forEach((x) => x.classList.toggle('on', x === b)); }));
  $('#lp', root).onchange = (e) => (price = e.target.checked);
  $('#lq', root).oninput = (e) => { q = e.target.value.trim().toLowerCase(); draw(); };
  $('#la', root).onclick = () => { list().forEach((p) => { sel[p.id] = sel[p.id] || 1; }); draw(); };
  $('#lg', root).onclick = async () => {
    let n = 0;
    for (const p of S.products) if (!p.barcode) { p.barcode = autoCode(p); await saveProduct(p); n++; }
    toast(`${t('genDone')}: ${n}`); draw();
  };
  $('#lpr', root).onclick = async () => {
    const entries = Object.entries(sel).map(([id, n]) => [S.products.find((p) => p.id == id), n]).filter(([p]) => p && p.barcode);
    if (!entries.length) return toast(t('fillAll'), true);
    try { await printHTML(labelsDoc(entries, size, price)); } catch (e) { toast(String(e.message || e), true); }
  };
  draw();
}
