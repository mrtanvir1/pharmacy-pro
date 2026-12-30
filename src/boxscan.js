// Medicine box scan: photo(s) of the box -> barcode (ZXing) + text (Tesseract OCR) ->
// medicine name / generic (catalog + own stock), expiry, MRP, batch -> add stock or new medicine.
import { BrowserMultiFormatReader } from '@zxing/browser';
import { DecodeHintType, BarcodeFormat } from '@zxing/library';
import { t } from './i18n.js';
import { S, findByBarcode, saveProduct, addBatch } from './store.js';
import { $, $$, esc, modal, toast, num } from './ui.js';
import { money } from './print.js';
import { readPrescription, matchProducts } from './ocr.js';
import { loadCatalog, catalogRows, catalogToProduct } from './catalog.js';
import { productForm } from './pages1.js';

/* ---------------- image helpers ---------------- */
async function toCanvas(file, max = 1800) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('image')); i.src = url; });
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const cv = document.createElement('canvas');
    cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k);
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    return cv;
  } finally { URL.revokeObjectURL(url); }
}
const rotate = (cv, deg) => {
  const o = document.createElement('canvas');
  const sw = deg % 180 !== 0;
  o.width = sw ? cv.height : cv.width; o.height = sw ? cv.width : cv.height;
  const c = o.getContext('2d');
  c.translate(o.width / 2, o.height / 2); c.rotate((deg * Math.PI) / 180); c.drawImage(cv, -cv.width / 2, -cv.height / 2);
  return o;
};
const blobOf = (cv) => new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.92));

export function decodeBarcode(cv) {
  const hints = new Map();
  hints.set(DecodeHintType.TRY_HARDER, true);
  hints.set(DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E, BarcodeFormat.CODE_128, BarcodeFormat.CODE_39, BarcodeFormat.ITF]);
  const rd = new BrowserMultiFormatReader(hints);
  for (const deg of [0, 90, 270, 180]) {
    try { return rd.decodeFromCanvas(deg ? rotate(cv, deg) : cv).getText(); } catch { /* try next rotation */ }
  }
  return '';
}

/* ---------------- text parsing ---------------- */
const MON = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12 };
const pad = (n) => String(n).padStart(2, '0');
const lastDay = (y, m) => new Date(y, m, 0).getDate();
const fixOcr = (s) => s.replace(/[Oo](?=\d)|(?<=\d)[Oo]/g, '0').replace(/(?<=\d)[Il|](?=\d)/g, '1');

function parseMonthYear(raw) {
  const s = fixOcr(String(raw).toUpperCase()).replace(/[,]/g, ' ').trim();
  let m = s.match(/(?:(\d{1,2})\s*[\-\/\. ]\s*)?([A-Z]{3})[A-Z]*\.?\s*[\-\/\. ]?\s*(\d{4}|\d{2})\b/);
  if (m && MON[m[2]]) { let y = +m[3]; if (y < 100) y += 2000; return `${y}-${pad(MON[m[2]])}-${pad(lastDay(y, MON[m[2]]))}`; }
  m = s.match(/\b(\d{1,2})\s*[\-\/\. ]\s*(\d{1,2})\s*[\-\/\. ]\s*(\d{4})\b/); // dd-mm-yyyy
  if (m && +m[2] >= 1 && +m[2] <= 12) { const y = +m[3]; return `${y}-${pad(+m[2])}-${pad(+m[1] <= lastDay(y, +m[2]) ? +m[1] : lastDay(y, +m[2]))}`; }
  m = s.match(/\b(\d{1,2})\s*[\-\/\. ]\s*(\d{4}|\d{2})\b/); // mm-yyyy / mm/yy
  if (m && +m[1] >= 1 && +m[1] <= 12) { let y = +m[2]; if (y < 100) y += 2000; return `${y}-${pad(+m[1])}-${pad(lastDay(y, +m[1]))}`; }
  return '';
}

export function parseBoxText(text) {
  const T = String(text || '').replace(/\r/g, '');
  const U = T.toUpperCase();
  const out = { expiry: '', mrp: 0, batch: '', pack: 0, strengths: [] };
  // expiry — keyword first, then any month/year not preceded by MFG
  const ek = U.match(/(?:EXP(?:IRY)?\.?\s*(?:DATE|DT)?|E\s?X\s?P|USE\s*BEFORE|BEST\s*BEFORE|BB)\s*[:.\-]?\s*([^\n]{3,22})/);
  if (ek) out.expiry = parseMonthYear(ek[1]);
  if (!out.expiry) {
    const all = [...U.matchAll(/(?<!MFG[^\n]{0,8})(?<!MFD[^\n]{0,8})\b((?:\d{1,2}\s*[\-\/\.]\s*)?(?:\d{1,2}|[A-Z]{3,9})\s*[\-\/\. ]\s*(?:20)?\d{2})\b/g)].map((m) => parseMonthYear(m[1])).filter(Boolean).sort();
    out.expiry = all.length ? all[all.length - 1] : '';
  }
  // MRP
  const mk = U.match(/M\.?\s?R\.?\s?P\.?[^0-9\n]{0,14}([0-9]{1,5}(?:[.,][0-9]{1,2})?)/) || U.match(/(?:TK\.?|TAKA|৳|BDT|PRICE)\s*[:.\-]?\s*([0-9]{1,5}(?:[.,][0-9]{1,2})?)/);
  if (mk) out.mrp = parseFloat(fixOcr(mk[1]).replace(',', '.')) || 0;
  // batch
  const bk = U.match(/(?:B\.?\s?NO\.?|BATCH\s*(?:NO\.?|#)?|LOT\s*(?:NO\.?)?)\s*[:.\-]?\s*([A-Z0-9][A-Z0-9\-\/]{2,14})/);
  if (bk) out.batch = bk[1];
  // pack size e.g. 10 x 10's
  const pk = U.match(/\b(\d{1,3})\s*[X×]\s*(\d{1,3})\s*'?S?\b/);
  if (pk) out.pack = +pk[1] * +pk[2];
  out.strengths = [...U.matchAll(/(\d+(?:\.\d+)?)\s*(MG|MCG|ML|IU|GM|G)\b/g)].map((m) => `${m[1]}${m[2].toLowerCase().replace('gm', 'g')}`);
  return out;
}

/* ---------------- name matching against the 36k catalog ---------------- */
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').replace(/\s+/g, ' ').trim();
function lev1(a, b) { // true if edit distance <= 1
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, d = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++d > 1) return false;
    if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
  }
  return d + (a.length - i) + (b.length - j) <= 1;
}
let idx = null;
function buildIndex() {
  idx = new Map();
  for (const d of catalogRows() || []) {
    const w = norm(d.r[0]).split(' ')[0];
    if (w.length < 3) continue;
    if (!idx.has(w)) idx.set(w, []);
    idx.get(w).push(d.r);
  }
}
export function matchCatalog(text, limit = 6) {
  if (!idx) buildIndex();
  const nt = norm(text), flat = nt.replace(/ /g, '');
  const words = [...new Set(nt.split(' ').filter((w) => w.length >= 3 && !/^\d+$/.test(w)))];
  const keys = [...idx.keys()];
  const hit = new Map(); // brand-first-word -> base score
  for (const w of words) {
    if (idx.has(w)) hit.set(w, Math.max(hit.get(w) || 0, 1));
    else if (w.length >= 5) for (const k of keys) if (k[0] === w[0] && k.length >= 5 && lev1(w, k)) hit.set(k, Math.max(hit.get(k) || 0, 0.8));
  }
  const res = [];
  for (const [k, base] of hit) {
    for (const r of idx.get(k)) {
      let s = base;
      const full = norm(r[0]);
      if (full.includes(' ') && nt.includes(full)) s += 0.4;
      const st = norm(r[2]).replace(/ /g, '');
      const nums = (String(r[2]).match(/\d+(?:\.\d+)?/g) || []);
      if (st && (flat.includes(st) || (nums.length && nums.every((n) => new RegExp('(^| )' + n + '( |mg|g|ml|mcg|iu|$)').test(nt))))) s += 0.35;
      const g = norm(r[3]).split(' ')[0];
      if (g && g.length >= 4 && nt.includes(g)) s += 0.2;
      const co = norm(r[4]).split(' ')[0];
      if (co && co.length >= 4 && nt.includes(co)) s += 0.1;
      const fm = norm(r[1]).split(' ')[0];
      if (fm && nt.includes(fm)) s += 0.05;
      res.push([s, r]);
    }
  }
  res.sort((a, b) => b[0] - a[0] || String(a[1][0]).length - String(b[1][0]).length);
  return res.slice(0, limit).map((x) => x[1]);
}

/* ---------------- flow ---------------- */
export function boxScanFlow(afterSave) {
  const acc = { text: '', codes: [], thumbs: [] };
  modal(`<h2>📦 ${t('boxScan')}</h2><div class="mut" style="font-size:13px;margin-bottom:8px">${t('boxScanHelp')}</div>
    <div class="row"><button class="btn primary grow" id="bc">📸 ${t('takePhoto')}</button><button class="btn grow" id="bg">🖼 ${t('fromGallery')}</button></div>
    <input type="file" id="fc" accept="image/*" capture="environment" class="hide"><input type="file" id="fg" accept="image/*" class="hide">
    <div id="bth" class="row" style="margin-top:8px;flex-wrap:wrap;gap:6px"></div><div id="bst" class="mut" style="margin-top:8px;font-size:13px"></div>
    <div class="row" style="margin-top:12px"><button class="btn grow" id="bx">${t('cancel')}</button><button class="btn green grow" id="bd" disabled>✔ ${t('readResult')}</button></div>`, ({ el, close }) => {
    const st = (m) => ($('#bst', el).textContent = m);
    $('#bx', el).onclick = close;
    $('#bc', el).onclick = () => $('#fc', el).click();
    $('#bg', el).onclick = () => $('#fg', el).click();
    const handle = async (f) => {
      if (!f) return;
      $('#bd', el).disabled = true;
      try {
        st(t('boxReadingCode'));
        const cv = await toCanvas(f);
        acc.thumbs.push(cv.toDataURL('image/jpeg', 0.4).length < 400000 ? (() => { const s = document.createElement('canvas'); s.width = 70; s.height = Math.round((70 * cv.height) / cv.width); s.getContext('2d').drawImage(cv, 0, 0, s.width, s.height); return s.toDataURL(); })() : '');
        $('#bth', el).innerHTML = acc.thumbs.map((u) => `<img src="${u}" style="height:56px;border-radius:8px">`).join('');
        const code = decodeBarcode(cv);
        if (code && !acc.codes.includes(code)) acc.codes.push(code);
        st(t('boxReadingText'));
        const txt = await readPrescription(await blobOf(cv), (s, p) => st(`${t('boxReadingText')} ${Math.round(p * 100)}%`));
        acc.text += '\n' + txt;
        st(`${t('boxPhotos')}: ${acc.thumbs.length}${acc.codes.length ? ' • ' + t('barcode') + ': ' + acc.codes[0] : ''} — ${t('boxMore')}`);
      } catch (e) { st(`${t('camError')} ${e.message || e}`); }
      $('#bd', el).disabled = false;
    };
    $('#fc', el).onchange = (e) => { handle(e.target.files[0]); e.target.value = ''; };
    $('#fg', el).onchange = (e) => { handle(e.target.files[0]); e.target.value = ''; };
    $('#bd', el).onclick = async () => { close(); await showResult(acc, afterSave); };
  });
}

export async function showResult(acc, afterSave) {
  try { await loadCatalog(); } catch { /* offline first run: own stock matching still works */ }
  const info = parseBoxText(acc.text);
  let code = acc.codes[0] || '';
  let own = code ? findByBarcode(code) : null;
  const ownHits = matchProducts(acc.text, S.products).slice(0, 3).map((x) => x.product);
  const cat = matchCatalog(acc.text, 5);
  const cands = [...(own ? [{ own }] : []), ...ownHits.filter((p) => !own || p.id !== own.id).map((p) => ({ own: p })), ...cat.map((r) => ({ row: r }))];
  let pick = 0;
  const lbl = (c) => (c.own ? `<b>${esc(c.own.name)}</b> <span class="badge b-ok">${t('inStock')}</span><div class="s">${esc(c.own.generic || '')}</div>` : `<b>${esc(c.row[0])}</b> <span class="mut">${esc(c.row[1])} ${esc(c.row[2])}</span><div class="s">${esc(c.row[3])} • ${esc(c.row[4])}</div>`);
  modal(`<h2>📦 ${t('boxResult')}</h2>
    <div class="mut" style="font-size:12.5px;margin-bottom:6px">${t('boxCheck')}</div>
    <label class="f">${t('boxPick')}</label><div id="rc">${cands.length ? cands.map((c, i) => `<label class="li" style="cursor:pointer"><input type="radio" name="rc" value="${i}" ${i === 0 ? 'checked' : ''} style="margin-right:8px"><div class="grow" style="white-space:normal">${lbl(c)}</div></label>`).join('') : `<div class="empty">${t('boxNoName')}</div>`}</div>
    <div class="form2" style="margin-top:8px">
      <div class="full"><label class="f">${t('barcode')}</label><input class="inp" id="rb" value="${esc(code)}"></div>
      <div><label class="f">${t('expiry')}</label><input class="inp" id="re" type="date" value="${esc(info.expiry)}"></div>
      <div><label class="f">${t('batchNo')}</label><input class="inp" id="rn" value="${esc(info.batch)}"></div>
      <div><label class="f">MRP</label><input class="inp" id="rm" type="number" step="any" value="${info.mrp || ''}"></div>
      <div><label class="f">${t('boxMrpIs')}</label><select class="inp" id="ru"><option value="box">${t('boxPriceWord')}</option><option value="pc">${t('pcPriceWord')}</option></select></div>
      <div class="full"><label class="f">${t('boxes')}</label><input class="inp" id="rq" type="number" min="0" value="1" inputmode="numeric"></div></div>
    <details style="margin-top:8px"><summary class="mut" style="font-size:12px">${t('boxRawText')}</summary><pre style="white-space:pre-wrap;font-size:11px;max-height:120px;overflow:auto">${esc(acc.text.trim())}</pre></details>
    <div class="row" style="margin-top:12px"><button class="btn grow" id="rx">${t('cancel')}</button><button class="btn primary grow" id="rok">${t('boxContinue')}</button></div>`, ({ el, close }) => {
    const cur = () => cands[+(($('input[name=rc]:checked', el) || {}).value || 0)];
    const syncUnit = () => { // guess whether the printed MRP is for the pack or a single piece
      const c = cur(); const m = num($('#rm', el).value);
      if (c && c.row && c.row[5] && m) { const per = c.row[7] || 1; const box = c.row[5]; $('#ru', el).value = Math.abs(Math.log(m / box)) <= Math.abs(Math.log(m / (box / per))) ? 'box' : 'pc'; }
    };
    syncUnit(); $$('input[name=rc]', el).forEach((r) => (r.onchange = syncUnit));
    $('#rx', el).onclick = close;
    $('#rok', el).onclick = async () => {
      const c = cur();
      const bc = $('#rb', el).value.trim(), exp = $('#re', el).value, bno = $('#rn', el).value.trim(), mrp = num($('#rm', el).value), unit = $('#ru', el).value, boxes = Math.max(0, Math.floor(num($('#rq', el).value)));
      close();
      if (c && c.own) { // existing medicine → add stock
        const p = c.own, per = Math.max(1, Number(p.perBox) || 1), add = boxes * per;
        if (bc && !p.barcode) p.barcode = bc;
        if (add > 0) { p.stock = (Number(p.stock) || 0) + add; if (exp) addBatch(p, add, exp, bno); else if (exp === '' && !p.expiry) p.expiry = ''; }
        await saveProduct(p); toast(`${p.name}: +${add}`); afterSave && afterSave(p); return;
      }
      let base = c && c.row ? catalogToProduct(c.row) : { name: '', category: 'tablet', unit: 'pcs', perBox: info.pack || 1 };
      if (!base.perBox || base.perBox < 2) base.perBox = info.pack > 1 ? info.pack : base.perBox || 1;
      const per = Math.max(1, Number(base.perBox) || 1);
      if (mrp) {
        const piece = unit === 'box' ? Math.round((mrp / per) * 100) / 100 : mrp;
        Object.assign(base, { retail: piece, wholesale: piece, boxRetail: per > 1 ? Math.round(piece * per * 100) / 100 : '' });
      }
      productForm({ ...base, barcode: bc, expiry: exp, batchNo: bno, _boxes: boxes }, afterSave);
    };
  });
}
