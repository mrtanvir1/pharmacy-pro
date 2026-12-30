// Free, on-device text reading with Tesseract.js (English medicine names, prescriptions, boxes).
// Engine and English data are bundled in public/ocr, so no download is needed.

let wp = null, progressCb = null, idleT = null;
/** one shared OCR worker (engine + English data load once, then every read is fast) */
export function getWorker() {
  if (!wp) {
    wp = (async () => {
      const { createWorker } = await import('tesseract.js');
      // OCR engine + English data ship inside the app (public/ocr) so it works offline.
      const base = new URL('ocr/', document.baseURI).href;
      return createWorker('eng', 1, {
        workerPath: base + 'worker.min.js', corePath: base + 'core', langPath: base + 'lang', gzip: true,
        logger: (m) => { if (m.status && progressCb) progressCb(m.status, m.progress || 0); },
      });
    })();
    wp.catch(() => { wp = null; });
  }
  clearTimeout(idleT);
  idleT = setTimeout(async () => { const w = wp; wp = null; try { (await w).terminate(); } catch { /* ignore */ } }, 180000);
  return wp;
}
export const warmOCR = async () => { const { Capacitor } = await import('@capacitor/core'); if (Capacitor.isNativePlatform() && nativeOk !== false) return; return getWorker(); };

let nativeOk = null, nativeErr = '';
export const ocrEngine = () => (nativeOk ? 'ML Kit' : 'Tesseract');
export const ocrError = () => nativeErr;
async function nativeRead(img) {
  const { Capacitor, registerPlugin } = await import('@capacitor/core');
  if (!Capacitor.isNativePlatform() || nativeOk === false) return null;
  let cv = img;
  if (!(img instanceof HTMLCanvasElement)) {
    const bmp = await createImageBitmap(img);
    cv = document.createElement('canvas'); cv.width = bmp.width; cv.height = bmp.height; cv.getContext('2d').drawImage(bmp, 0, 0);
  }
  try {
    const r = await registerPlugin('TextScanner').recognize({ image: cv.toDataURL('image/jpeg', 0.85).split(',')[1] });
    nativeOk = true; nativeErr = '';
    return r.text || '';
  } catch (e) { nativeOk = false; nativeErr = String((e && e.message) || e); return null; }
}

/** read text from an image/canvas/blob. Android app: Google ML Kit (fast, offline); otherwise Tesseract. */
export async function recognize(img, psm = 3) {
  const fast = await nativeRead(img);
  if (fast !== null) return fast;
  const w = await Promise.race([getWorker(), new Promise((_, j) => setTimeout(() => j(new Error('OCR engine did not start')), 30000))]);
  await w.setParameters({ tessedit_pageseg_mode: String(psm) });
  const { data } = await w.recognize(img);
  return data.text || '';
}

export async function readPrescription(file, onProgress) {
  progressCb = onProgress || null;
  try { return await recognize(file, 3); } finally { progressCb = null; }
}

// ---- fuzzy matching of OCR text against the pharmacy's own medicine list ----
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();

function lev(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}
const sim = (a, b) => 1 - lev(a, b) / Math.max(a.length, b.length, 1);

const STOP = new Set(['tab', 'tablet', 'cap', 'capsule', 'syp', 'syrup', 'inj', 'injection', 'mg', 'ml', 'tds', 'bd', 'od', 'daily', 'day', 'days', 'after', 'before', 'meal', 'food', 'rx', 'the', 'and', 'for']);

/** returns [{product, score, qty}] best matches, highest first */
export function matchProducts(text, products) {
  const lines = String(text).split(/\n+/).map((l) => norm(l)).filter(Boolean);
  const tokens = new Set();
  lines.forEach((l) => {
    const w = l.split(' ').filter((x) => x.length >= 3 && !STOP.has(x) && !/^\d+$/.test(x));
    w.forEach((x) => tokens.add(x));
    for (let i = 0; i < w.length - 1; i++) tokens.add(`${w[i]} ${w[i + 1]}`);
  });
  const found = [];
  for (const p of products) {
    const names = [p.name, p.generic].filter(Boolean).map(norm);
    let best = 0;
    for (const n of names) {
      const first = n.split(' ')[0];
      for (const tk of tokens) {
        let s = sim(tk, n);
        if (tk.indexOf(' ') === -1 && first.length >= 4) s = Math.max(s, sim(tk, first) * 0.97);
        if (s > best) best = s;
      }
    }
    if (best >= 0.78) found.push({ product: p, score: best, qty: 1 });
  }
  return found.sort((a, b) => b.score - a.score).slice(0, 25);
}
