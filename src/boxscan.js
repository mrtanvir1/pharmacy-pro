// Medicine box helpers: image decoding, barcode (ZXing), text parsing (expiry/MRP/batch/pack) and catalog matching.
import { BrowserMultiFormatReader } from '@zxing/browser';
import { DecodeHintType, BarcodeFormat } from '@zxing/library';
import { catalogRows } from './catalog.js';

/* ---------------- image helpers ---------------- */
export async function toCanvas(file, max = 1800) {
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
export const matchCatalog = (text, limit = 6) => matchCatalogScored(text, limit).map((x) => x[1]);
export function matchCatalogScored(text, limit = 6) {
  if (!idx || !idx.size) buildIndex();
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
  return res.slice(0, limit);
}

