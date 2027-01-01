// Supplier memo photo → review list → stock in one go.
import { S, saveProduct, addBatch } from './store.js';
import { $, $$, esc, toast, modal, num } from './ui.js';
import { recognize } from './ocr.js';
import { toCanvas } from './boxscan.js';
import { resolve } from './voice.js';
import { catalogToProduct } from './catalog.js';

const tx = (b, e) => (S.ui.lang !== 'en' ? b : e);
const lastDay = (y, m) => new Date(y, m, 0).getDate();

export function parseMemoLine(line) {
  const l = line.replace(/[|_]/g, ' ').trim();
  const em = l.match(/\b(\d{1,2})[/.-](20\d{2}|\d{2})\b/);
  let exp = ''; if (em && +em[1] >= 1 && +em[1] <= 12) { const y = em[2].length === 2 ? 2000 + +em[2] : +em[2]; exp = `${y}-${String(em[1]).padStart(2, '0')}-${lastDay(y, +em[1])}`; }
  const rest = em ? l.replace(em[0], ' ') : l;
  const words = []; for (const w of rest.split(/\s+/)) { if (/^[\d.,]+$/.test(w)) break; if (/[A-Za-z\u0980-\u09FF]/.test(w)) words.push(w.replace(/[^A-Za-z0-9\u0980-\u09FF.-]/g, '')); }
  const nums = (rest.match(/\d+(?:\.\d+)?/g) || []).map(Number);
  return { words: words.filter(Boolean), qty: nums[0] || 1, cost: nums[1] || 0, exp };
}

export function memoFlow(afterSave) {
  modal(`<h2>🧾 ${tx('সাপ্লায়ারের মেমো থেকে স্টক', 'Stock from supplier memo')}</h2>
    <div class="mut" style="font-size:13px">${tx('মেমোর পরিষ্কার ছবি তুলুন (প্রতি লাইনে ওষুধের নাম, পরিমাণ, দাম)। পড়ার পর আপনি মিলিয়ে নিয়ে যোগ করবেন।', 'Take a clear photo of the memo (name, qty, price per line). You review before adding.')}</div>
    <button class="btn primary block" id="ph" style="margin-top:10px">📷 ${tx('ছবি তুলুন / বাছুন', 'Take / pick photo')}</button>
    <input type="file" id="fi" accept="image/*" capture="environment" class="hide"><div id="st" class="mut" style="margin-top:8px"></div><div id="rv"></div>`, ({ el, close }) => {
    let rows = [];
    $('#ph', el).onclick = () => $('#fi', el).click();
    $('#fi', el).onchange = async (e) => {
      const f = e.target.files[0]; if (!f) return; const st = $('#st', el); st.textContent = tx('পড়া হচ্ছে… (কয়েক সেকেন্ড)', 'Reading…');
      try {
        const cv = await toCanvas(f, 1800); const text = await recognize(cv, 6);
        const lines = String(text || '').split('\n').map((x) => x.trim()).filter((x) => x.length > 3);
        rows = [];
        for (const ln of lines) { const r = parseMemoLine(ln); if (!r.words.length) continue; const m = await resolve({ words: r.words, strength: '' }); const p = m.own || null; const row = m.row || null; if (!p && !row) continue; rows.push({ ...r, p, row, on: true, unit: 'pcs' }); }
        st.textContent = rows.length ? `${rows.length} ${tx('টি লাইন মিলেছে — ঠিক আছে কিনা দেখুন', 'lines matched — check them')}` : tx('কোনো ওষুধ মেলেনি — আরও পরিষ্কার ছবি তুলুন', 'Nothing matched — try a clearer photo');
        draw();
      } catch (err) { st.textContent = String(err.message || err); }
    };
    const draw = () => {
      $('#rv', el).innerHTML = rows.length ? rows.map((r, i) => `<div class="card" style="padding:10px;margin-top:8px"><div class="row sp"><label class="row" style="gap:6px"><input type="checkbox" data-on="${i}" ${r.on ? 'checked' : ''} style="width:20px;height:20px"><b>${esc(r.p ? r.p.name : catalogToProduct(r.row).name)}</b></label>${r.p ? '' : `<span class="badge b-warn">${tx('নতুন', 'new')}</span>`}</div>
        <div class="form2"><div><label class="f">${tx('পরিমাণ', 'Qty')}</label><input class="inp" data-f="qty:${i}" type="number" value="${r.qty}"></div><div><label class="f">${tx('একক', 'Unit')}</label><select class="inp" data-f="unit:${i}"><option value="pcs" ${r.unit === 'pcs' ? 'selected' : ''}>${tx('পিস', 'pcs')}</option><option value="box" ${r.unit === 'box' ? 'selected' : ''}>${tx('বক্স', 'box')}</option></select></div>
        <div><label class="f">${tx('কেনা দাম (একক প্রতি)', 'Cost per unit')}</label><input class="inp" data-f="cost:${i}" type="number" step="any" value="${r.cost || ''}"></div><div><label class="f">${tx('মেয়াদ', 'Expiry')}</label><input class="inp" data-f="exp:${i}" type="date" value="${r.exp}"></div></div></div>`).join('') + `<button class="btn primary block" id="ok" style="margin-top:10px">✓ ${tx('স্টকে যোগ করুন', 'Add to stock')}</button>` : '';
      $$('[data-on]', el).forEach((c) => (c.onchange = () => (rows[+c.dataset.on].on = c.checked)));
      $$('[data-f]', el).forEach((c) => (c.onchange = () => { const [k, i] = c.dataset.f.split(':'); rows[+i][k] = k === 'unit' || k === 'exp' ? c.value : num(c.value); }));
      const ok = $('#ok', el); if (ok) ok.onclick = async () => {
        let n = 0;
        for (const r of rows.filter((x) => x.on)) {
          let p = r.p; if (!p) { p = { ...catalogToProduct(r.row), stock: 0, min: S.ui.lowDefault, buy: 0 }; delete p.refPrice; delete p.packSize; p.retail = Number(p.retail) || 0; p.wholesale = p.retail; }
          const per = Math.max(1, Number(p.perBox) || 1), pcs = r.qty * (r.unit === 'box' ? per : 1);
          p.stock = (Number(p.stock) || 0) + pcs; if (r.cost) p.buy = Math.round((r.cost / (r.unit === 'box' ? per : 1)) * 100) / 100;
          if (r.exp) addBatch(p, pcs, r.exp, ''); await saveProduct(p); n++;
        }
        close(); toast(`✅ ${n} ${tx('টি ওষুধ স্টকে যোগ হয়েছে', 'medicines added to stock')}`); afterSave && afterSave();
      };
    };
  });
}
