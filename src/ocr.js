// Free, on-device prescription reading with Tesseract.js (English medicine names).
// Engine and English data are bundled in public/ocr, so no download is needed.

export async function readPrescription(file, onProgress) {
  const { createWorker } = await import('tesseract.js');
  // OCR engine + English data ship inside the app (public/ocr) so it works offline.
  const base = new URL('ocr/', document.baseURI).href;
  const worker = await createWorker('eng', 1, {
    workerPath: base + 'worker.min.js',
    corePath: base + 'core',
    langPath: base + 'lang',
    gzip: true,
    logger: (m) => {
      if (m.status && onProgress) onProgress(m.status, m.progress || 0);
    },
  });
  try {
    const { data } = await worker.recognize(file);
    return data.text || '';
  } finally {
    await worker.terminate();
  }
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
