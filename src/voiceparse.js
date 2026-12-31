// Parses a spoken (or typed) medicine line, Bangla or English, into fields.
// "নাপা প্যারাসিটামল প্রতি পিস ২ টাকা, ১০ বক্স, ৫ পিস, উৎপাদন জানুয়ারি ২০২৬, মেয়াদ মার্চ ২০২৮"

const BD = '০১২৩৪৫৬৭৮৯';
const NW = { এক: 1, দুই: 2, দুটি: 2, তিন: 3, চার: 4, পাঁচ: 5, পাচ: 5, ছয়: 6, সাত: 7, আট: 8, নয়: 9, দশ: 10, এগারো: 11, বারো: 12, তেরো: 13, চৌদ্দ: 14, পনেরো: 15, ষোলো: 16, সতেরো: 17, আঠারো: 18, উনিশ: 19, বিশ: 20, একুশ: 21, বাইশ: 22, তেইশ: 23, চব্বিশ: 24, পঁচিশ: 25, পচিশ: 25, ত্রিশ: 30, চল্লিশ: 40, পঞ্চাশ: 50, ষাট: 60, সত্তর: 70, আশি: 80, নব্বই: 90, দেড়: 1.5, আড়াই: 2.5,
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, hundred: 100 };
const MUL = new Set(['শ', 'শত', 'hundred']);
const THOU = new Set(['হাজার', 'thousand']);
const TAKA = new Set(['টাকা', 'টাকায়', 'টাকার', 'taka', 'tk', 'tk.', 'bdt', 'rupee', 'rupees']);
const BOX = new Set(['বক্স', 'বাক্স', 'বক্সের', 'box', 'boxes', 'কার্টন', 'carton']);
const BOXIN = new Set(['বক্সে', 'বাক্সে', 'বক্সের', 'বাক্সের', 'ভিতরে', 'ভেতরে']);
const PCS = new Set(['পিস', 'পিছ', 'পিচ', 'পিসের', 'পিসে', 'টা', 'pcs', 'pc', 'piece', 'pieces', 'pis']);
const MG = new Set(['মিগ্রা', 'মিলিগ্রাম', 'মি.গ্রা', 'মিগ্রাম', 'mg']);
const ML = new Set(['মিলি', 'মি.লি', 'এমএল', 'ml']);
const PER = new Set(['প্রতি', 'প্রতিটি', 'প্রতিটা', 'per', 'each', 'করে', 'পার']);
const BUY = new Set(['কেনা', 'কিনা', 'ক্রয়', 'ক্রয়মূল্য', 'কেনার', 'কিনেছি', 'buy', 'buying', 'purchase', 'cost']);
const WHOLE = new Set(['পাইকারি', 'পাইকারী', 'পাইকারির', 'wholesale']);
const PRICE = new Set(['দাম', 'মূল্য', 'রেট', 'price', 'rate', 'mrp', 'এমআরপি', 'বিক্রয়', 'বিক্রি', 'খুচরা']);
const EXPK = new Set(['মেয়াদ', 'মেয়াদোত্তীর্ণ', 'মেয়াদউত্তীর্ণ', 'মেয়াদোত্তীর্নের', 'উত্তীর্ণ', 'উত্তীর্ণের', 'এক্সপায়ার', 'এক্সপায়ারি', 'এক্সপায়ারী', 'এক্সপাইরি', 'expiry', 'expire', 'expires', 'exp', 'expiration']);
const MFGK = new Set(['উৎপাদন', 'উৎপাদনের', 'প্রস্তুত', 'তৈরি', 'ম্যানুফ্যাকচারিং', 'ম্যানুফ্যাকচার', 'মেনুফ্যাকচার', 'এমএফজি', 'mfg', 'manufacturing', 'manufacture', 'production', 'made']);
const FILL = new Set(['সালের', 'সাল', 'তারিখ', 'তারিখে', 'তারিখের', 'এর', 'হলো', 'হবে', 'হলে', 'is', 'on', 'the', 'of', 'date', 'এবং', 'আর', 'তারপর', 'টি', 'এ', 'ও', 'নাম', 'জেনেরিক', 'আছে', 'আছে।']);
const MONTHS = { জানুয়ারি: 1, জানুয়ারী: 1, ফেব্রুয়ারি: 2, ফেব্রুয়ারী: 2, মার্চ: 3, এপ্রিল: 4, মে: 5, জুন: 6, জুলাই: 7, আগস্ট: 8, আগষ্ট: 8, সেপ্টেম্বর: 9, অক্টোবর: 10, নভেম্বর: 11, ডিসেম্বর: 12 };
const EN_M = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];

const monthOf = (w) => MONTHS[w] || (/^[a-z]{3,9}$/.test(w) && EN_M.indexOf(w.slice(0, 3)) >= 0 && EN_M.indexOf(w.slice(0, 3)) + 1) || 0;
const isNum = (w) => /^\d+(\.\d+)?$/.test(w || '');

export function normalize(s) {
  let x = String(s || '').replace(/[০-৯]/g, (d) => BD.indexOf(d)).toLowerCase();
  x = x.replace(/৳/g, ' টাকা ').replace(/[।,;!?"“”]/g, ' ').replace(/(\d),(\d{3})/g, '$1$2');
  x = x.replace(/(\d)\s*(টাকা|tk|taka)/g, '$1 $2').replace(/(\d)([a-zঀ-৿]+)/g, '$1 $2').replace(/([a-zঀ-৿]+)(\d)/g, '$1 $2');
  x = x.replace(/\s*[:]\s*/g, ' ');
  let t = x.split(/\s+/).filter(Boolean);
  // number words → digits
  const out = [];
  for (let i = 0; i < t.length; i++) {
    const w = t[i];
    if (NW[w] !== undefined && !(w === 'মে')) {
      let v = NW[w];
      while (i + 1 < t.length && (MUL.has(t[i + 1]) || THOU.has(t[i + 1]))) { v *= MUL.has(t[i + 1]) ? 100 : 1000; i++; }
      if (i + 1 < t.length && NW[t[i + 1]] !== undefined && NW[t[i + 1]] < 100 && v >= 100) { v += NW[t[i + 1]]; i++; }
      out.push(String(v));
    } else if ((MUL.has(w) || THOU.has(w)) && isNum(out[out.length - 1])) {
      out[out.length - 1] = String(Number(out[out.length - 1]) * (MUL.has(w) ? 100 : 1000));
    } else out.push(w);
  }
  return out;
}

const pad = (n) => String(n).padStart(2, '0');
const lastDay = (y, m) => new Date(y, m, 0).getDate();
const fullYear = (y) => (y < 100 ? 2000 + y : y);

/** read a date starting at tokens[i]; returns {iso, used} or null */
function readDate(tk, i, end) {
  const win = [];
  let j = i;
  while (j < tk.length && win.length < 6) {
    const w = tk[j];
    if (FILL.has(w)) { j++; continue; }
    if (isNum(w) || monthOf(w) || /^\d{1,4}[/.-]\d{1,4}([/.-]\d{1,4})?$/.test(w)) { win.push([j, w]); j++; } else break;
  }
  if (!win.length) return null;
  const mk = (y, m, d) => { y = fullYear(y); if (m < 1 || m > 12 || y < 2000 || y > 2100) return null; const dd = d || (end ? lastDay(y, m) : 1); return `${y}-${pad(m)}-${pad(Math.min(dd, lastDay(y, m)))}`; };
  const first = win[0][1];
  let m;
  if ((m = first.match(/^(\d{4})[/.-](\d{1,2})(?:[/.-](\d{1,2}))?$/))) { const iso = mk(+m[1], +m[2], m[3] ? +m[3] : 0); if (iso) return { iso, last: win[0][0] }; }
  if ((m = first.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/))) { const iso = mk(+m[3], +m[2], +m[1]); if (iso) return { iso, last: win[0][0] }; }
  if ((m = first.match(/^(\d{1,2})[/.-](\d{2,4})$/))) { const iso = mk(+m[2], +m[1], 0); if (iso) return { iso, last: win[0][0] }; }
  const mi = win.findIndex(([, w]) => monthOf(w));
  if (mi >= 0) {
    const mon = monthOf(win[mi][1]);
    const nums = win.filter(([, w]) => isNum(w)).map(([k, w]) => [k, +w]);
    const yr = nums.find(([, v]) => v >= 100) || nums.find(([, v]) => v >= 20 && v <= 60);
    const dy = nums.find(([, v]) => v >= 1 && v <= 31 && (!yr || v !== yr[1]));
    if (yr) { const iso = mk(yr[1], mon, dy ? dy[1] : 0); if (iso) return { iso, last: Math.max(win[mi][0], yr[0], dy ? dy[0] : 0) }; }
    return null;
  }
  const nums = win.filter(([, w]) => isNum(w)).map(([k, w]) => [k, +w]);
  if (nums.length >= 2) { // "০৩ ২০২৮" → month year
    const [a, b] = nums;
    if (a[1] >= 1 && a[1] <= 12 && (b[1] >= 100 || (b[1] >= 20 && b[1] <= 60))) { const iso = mk(b[1], a[1], 0); if (iso) return { iso, last: b[0] }; }
  }
  return null;
}

export function parseVoice(text) {
  const tk = normalize(text);
  const r = { raw: text, name: '', generic: '', strength: '', retail: 0, box: 0, buy: 0, buyBox: 0, whole: 0, perBox: 0, boxes: 0, pcs: 0, exp: '', mfg: '', batch: '' };
  const used = new Set();
  const nameEnd = () => { let e = tk.length; for (let i = 0; i < tk.length; i++) { const w = tk[i]; if (used.has(i)) continue; if (isNum(w) && i > 0) { /* maybe strength */ const nx = tk[i + 1]; if (MG.has(nx) || ML.has(nx)) continue; e = Math.min(e, i); break; } if (TAKA.has(w) || BOX.has(w) || BOXIN.has(w) || PCS.has(w) || PER.has(w) || EXPK.has(w) || MFGK.has(w) || BUY.has(w) || WHOLE.has(w) || PRICE.has(w) || w === 'batch' || w === 'ব্যাচ') { e = Math.min(e, i); break; } } return e; };

  // dates
  for (let i = 0; i < tk.length; i++) {
    const isE = EXPK.has(tk[i]), isM = MFGK.has(tk[i]);
    if (!isE && !isM) continue;
    let j = i + 1; while (j < tk.length && (FILL.has(tk[j]) || EXPK.has(tk[j]) || MFGK.has(tk[j]))) j++;
    const d = readDate(tk, j, isE);
    if (d) { if (isE) r.exp = d.iso; else r.mfg = d.iso; for (let k = i; k <= d.last; k++) used.add(k); }
  }
  // batch
  for (let i = 0; i < tk.length - 1; i++) if (tk[i] === 'batch' || tk[i] === 'ব্যাচ') { let j = i + 1; if (tk[j] === 'no' || tk[j] === 'নম্বর' || tk[j] === 'নং') j++; if (tk[j] && !used.has(j)) { r.batch = tk[j].toUpperCase(); for (let k = i; k <= j; k++) used.add(k); } }

  const nameStop = nameEnd();

  const near = (i, set, a, b) => { for (let k = i - 1; k >= Math.max(0, i - a); k--) if (set.has(tk[k])) return k; for (let k = i + 1; k <= Math.min(tk.length - 1, i + b); k++) if (set.has(tk[k])) return k; return -1; };
  for (let i = 0; i < tk.length; i++) {
    if (used.has(i) || !isNum(tk[i])) continue;
    const v = Number(tk[i]); let nx = i + 1; if (tk[nx] === 'টি') nx++;
    const w1 = tk[nx];
    if (MG.has(w1)) { if (!r.strength) r.strength = v + 'mg'; used.add(i); used.add(nx); continue; }
    if (ML.has(w1)) { if (!r.strength) r.strength = v + 'ml'; used.add(i); used.add(nx); continue; }
    if (TAKA.has(w1)) {
      // price: which basis?
      const win = tk.slice(Math.max(0, i - 6), i);
      const wAfter = tk.slice(nx + 1, nx + 4);
      let kind = 'piece';
      const before3 = tk.slice(Math.max(0, i - 3), i);
      const bBox = before3.map((w) => BOX.has(w) || BOXIN.has(w)).lastIndexOf(true), bPcs = before3.map((w) => PCS.has(w)).lastIndexOf(true);
      if (bBox >= 0 || bPcs >= 0) kind = bBox > bPcs ? 'box' : 'piece';
      else { const aBox = wAfter.findIndex((w) => BOX.has(w) || BOXIN.has(w)), aPcs = wAfter.findIndex((w) => PCS.has(w)); if (aBox >= 0 || aPcs >= 0) kind = aPcs < 0 || (aBox >= 0 && aBox < aPcs) ? 'box' : 'piece'; }
      const buy = win.some((w) => BUY.has(w)), whole = win.some((w) => WHOLE.has(w));
      if (buy) { if (kind === 'box') r.buyBox = v; else r.buy = v; }
      else if (whole) { if (kind === 'box') r.wholeBox = v; else r.whole = v; }
      else if (kind === 'box') r.box = v; else r.retail = v;
      used.add(i); used.add(nx); continue;
    }
    if (BOXIN.has(w1)) { used.add(i); used.add(nx); continue; }
    if (BOX.has(w1)) { r.boxes += v; used.add(i); used.add(nx); continue; }
    if (tk[i - 1] && TAKA.has(tk[i - 1]) && !BOX.has(w1) && !PCS.has(w1)) continue;
    if (PCS.has(w1) || w1 === 'টা') {
      const before = tk.slice(Math.max(0, i - 3), i);
      if (before.some((w) => BOXIN.has(w)) || before.some((w) => PER.has(w)) && before.some((w) => BOX.has(w))) r.perBox = v; else r.pcs += v;
      used.add(i); used.add(nx); continue;
    }
  }
  r.words = tk.slice(0, nameStop).filter((w, i) => !FILL.has(w) && !used.has(i) && !isNum(w));
  // a bare number right after the name = strength ("napa 500")
  if (!r.strength) { const k = tk.findIndex((w, i) => !used.has(i) && isNum(w) && i > 0 && i === nameStop && (!tk[i + 1] || !TAKA.has(tk[i + 1]))); if (k > 0 && Number(tk[k]) >= 5) r.strength = tk[k] + 'mg'; }
  return r;
}

/* ---------- loose matching of spoken (Bangla) names against English brand names ---------- */
const B2 = {'ক': 'k', 'খ': 'k', 'গ': 'g', 'ঘ': 'g', 'ঙ': 'n', 'চ': 'c', 'ছ': 'c', 'জ': 'j', 'ঝ': 'j', 'ঞ': 'n', 'ট': 't', 'ঠ': 't', 'ড': 'd', 'ঢ': 'd', 'ণ': 'n', 'ত': 't', 'থ': 't', 'দ': 'd', 'ধ': 'd', 'ন': 'n', 'প': 'p', 'ফ': 'f', 'ব': 'b', 'ভ': 'b', 'ম': 'm', 'য': 'j', 'র': 'r', 'ল': 'l', 'শ': 's', 'ষ': 's', 'স': 's', 'ড়': 'r', 'ঢ়': 'r', 'ৎ': 't', 'ং': 'n', 'য়': ''};
export function skeleton(s) {
  let x = String(s || '').toLowerCase().replace(/[০-৯]/g, '');
  x = x.replace(/্য/g, '').replace(/য়/g, '').replace(/ক্ষ/g, 'ks').replace(/[ঁঃ্া-ৌ]/g, '');
  let o = '';
  for (const ch of x) o += B2[ch] !== undefined ? B2[ch] : ch;
  o = o.replace(/ph/g, 'f').replace(/kh/g, 'k').replace(/gh/g, 'g').replace(/th/g, 't').replace(/dh/g, 'd').replace(/bh/g, 'b').replace(/sh/g, 's').replace(/ch/g, 'c').replace(/x/g, 'ks').replace(/q/g, 'k').replace(/z/g, 'j').replace(/v/g, 'b').replace(/g(?=[eiy])/g, 'j').replace(/c(?=[eiy])/g, 's').replace(/c(?![eiy]|$)/g, 'k').replace(/c$/g, 'k');
  o = o.replace(/[^a-z]/g, '').replace(/[aeiouywh]/g, '').replace(/(.)\1+/g, '$1');
  return o.replace(/c/g, 'k');
}
export function lev(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length; if (!m) return n; if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) { const cur = [i]; for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); prev = cur; }
  return prev[n];
}
export const sim = (a, b) => { if (!a || !b) return 0; const d = lev(a, b); return 1 - d / Math.max(a.length, b.length, 1); };
