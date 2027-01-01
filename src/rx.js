// Prescription → medicines with quantity (dose × days), shelf location, ready for billing.
import { S, dayKey, savePrescription } from './store.js';
import { $, $$, esc, toast, modal, num, bnDigits } from './ui.js';
import { money, printHTML } from './print.js';
import { t } from './i18n.js';
import { readPrescription, recognize, matchProducts } from './ocr.js';
import { parseDose, pieces, kindOfLine, MED_PREFIX, clean } from './rxparse.js';
import { addToCart, cartState, navigate } from './pages1.js';
import { pickProduct } from './pages2.js';
import { aiReady, aiSetup, readWithAI } from './rxai.js';

const bn = () => S.ui.lang !== 'en';
const tx = (b, e) => (bn() ? b : e);
const M = (n) => money(n, S.shop.currency || '৳');
const BNUM = (s) => (bn() ? bnDigits(s) : String(s));

/** AI result → rows (names matched against stock) */
export function rowsFromAI(items) {
  const rows = [];
  for (const it of items || []) {
    const name = `${it.name || ''} ${it.strength || ''}`.trim(); if (!name) continue;
    const m = matchProducts(name, S.products)[0];
    const d = parseDose(String(it.dose || ''));
    const kind = { tab: 'tab', cap: 'cap', inj: 'inj', syrup: 'liquid', drop: 'liquid', cream: 'liquid' }[it.form] || '';
    const perDay = it.perDay != null ? Number(it.perDay) : d.perDay, days = it.days != null ? Number(it.days) : d.days;
    const r = { line: `${name}${it.dose ? '  ' + it.dose : ''}`, p: m && m.score >= 0.7 ? m.product : null, kind, perDay, days, dose: d.dose || (it.dose || '').split(/\s/)[0], on: true, unsure: it.sure === false };
    r.guess = days == null; r.qty = pieces(kind, perDay, days); rows.push(r);
  }
  return rows;
}

/** text lines → [{line, p, kind, perDay, days, dose, qty, guess}] */
export function buildRows(text) {
  const lines = String(text || '').split(/\n+/).map((l) => l.trim()).filter((l) => l.length > 2);
  const rows = []; let cur = null;
  for (const line of lines) {
    const pre = MED_PREFIX.test(clean(line));
    const m = matchProducts(line.replace(/\d+\s*(mg|ml|gm|mcg)\b/gi, ' '), S.products)[0];
    const d = parseDose(line);
    if (m && (m.score >= 0.82 || pre)) { cur = { line, p: m.product, kind: kindOfLine(line) || (/syr|susp|drop|cream|oint|gel/i.test(m.product.category || m.product.name) ? 'liquid' : ''), perDay: d.perDay, days: d.days, dose: d.dose, on: true }; rows.push(cur); }
    else if (pre) { cur = { line, p: null, kind: kindOfLine(line), perDay: d.perDay, days: d.days, dose: d.dose, on: true }; rows.push(cur); }
    else if (cur && d.any) { if (cur.perDay == null) cur.perDay = d.perDay; if (cur.days == null) cur.days = d.days; if (!cur.dose) cur.dose = d.dose; cur.line += '  ' + line; }
  }
  // same medicine twice → keep once
  const seen = new Set();
  return rows.filter((r) => { if (!r.p) return true; if (seen.has(r.p.id)) return false; seen.add(r.p.id); return true; }).map((r) => { r.guess = r.days == null; r.qty = pieces(r.kind, r.perDay, r.days); return r; });
}

const doseLabel = (r) => `${r.dose || (r.perDay != null ? r.perDay + tx('/দিন', '/day') : '')}${r.days ? ' • ' + r.days + tx(' দিন', ' days') : ''}`.trim();

export function rxPage2(root) {
  let rows = [], text = '', patient = '';
  const shelfLine = (p) => (p.shelf ? `<span class="shelfbig">📍 ${esc(p.shelf)}</span>` : `<span class="shelfbig none">📍 ${tx('খাত ঠিক হয়নি', 'no shelf set')}</span>`);
  const total = () => rows.filter((r) => r.on && r.p).reduce((a, r) => a + r.qty * (Number(r.p.retail) || 0), 0);

  const draw = () => {
    const box = $('#res', root); box.classList.remove('hide');
    box.innerHTML = `<label class="f">${t('patientName')}</label><input class="inp" id="pn" value="${esc(patient)}">
      <h3 style="margin-top:12px">💊 ${tx('ওষুধ', 'Medicines')} (${rows.filter((r) => r.p).length})</h3>
      ${rows.length ? rows.map((r, i) => r.p ? `<div class="card" style="padding:10px;margin-top:8px"><div class="row sp"><label class="row" style="gap:8px"><input type="checkbox" data-on="${i}" ${r.on ? 'checked' : ''} style="width:20px;height:20px"><b>${esc(r.p.name)}</b>${r.unsure ? ` <span class="badge b-warn">${tx('আন্দাজে — মিলিয়ে নিন', 'guess — check')}</span>` : ''}</label><button class="btn sm danger" data-x="${i}">✕</button></div>
          <div style="margin:6px 0">${shelfLine(r.p)}</div>
          <div class="mut" style="font-size:12px">${esc(r.line)}</div>
          <div class="form2" style="margin-top:6px"><div><label class="f">${tx('দিনে কতটা', 'Per day')}</label><input class="inp" data-pd="${i}" type="number" step="any" value="${r.perDay ?? ''}"></div><div><label class="f">${tx('কত দিন', 'Days')}</label><input class="inp" data-dy="${i}" type="number" value="${r.days ?? ''}"></div>
          <div class="full"><label class="f">${tx('মোট লাগবে (পিস)', 'Total needed (pcs)')}</label><input class="inp" data-q="${i}" type="number" value="${r.qty}"></div></div>
          <div class="s ${r.qty > (Number(r.p.stock) || 0) ? 'bad' : 'mut'}" style="margin-top:4px">${tx('স্টক', 'Stock')}: ${r.p.stock || 0} • ${M(r.qty * (Number(r.p.retail) || 0))}${r.guess ? ' • ⚠️ ' + tx('কত দিন লেখা নেই — ৭ দিন ধরা হয়েছে', 'days not written — 7 assumed') : ''}${r.qty > (Number(r.p.stock) || 0) ? ` <button class="btn sm" data-sub="${i}">🔁 ${tx('বিকল্প', 'Substitute')}</button>` : ''}</div></div>`
        : `<div class="card" style="padding:10px;margin-top:8px"><div class="row sp"><b>❔ ${tx('মেলেনি', 'Not matched')}</b><div class="row" style="gap:6px"><button class="btn sm" data-pick="${i}">🔎 ${tx('নিজে বাছুন', 'Pick')}</button><button class="btn sm danger" data-x="${i}">✕</button></div></div><div class="mut" style="font-size:12px">${esc(r.line)}</div></div>`).join('')
        : `<div class="empty">${tx('কোনো ওষুধ মেলেনি — আরও পরিষ্কার ছবি দিন বা নিজে যোগ করুন', 'No medicine matched — try a clearer photo or add manually')}</div>`}
      <div class="row sp" style="margin-top:10px"><button class="btn" id="addm">➕ ${tx('ওষুধ যোগ', 'Add medicine')}</button><b>${tx('মোট', 'Total')}: ${M(total())}</b></div>
      <div class="row" style="margin-top:10px"><button class="btn grow" id="pk">🗂️ ${tx('তোলার তালিকা', 'Pick list')}</button><button class="btn primary grow" id="tc" ${rows.some((r) => r.p) ? '' : 'disabled'}>🛒 ${tx('বিলে তুলুন', 'To bill')}</button></div>
      <details style="margin-top:12px"><summary class="mut">${tx('পড়া লেখা দেখুন', 'Recognised text')}</summary><pre class="txt">${esc(text) || '—'}</pre></details>`;
    const r0 = box;
    $('#pn', r0).oninput = (e) => (patient = e.target.value);
    const upd = (i, k, v) => { const r = rows[i]; r[k] = v === '' ? null : num(v); if (k !== 'qty') { r.qty = pieces(r.kind, r.perDay, r.days); r.guess = r.days == null; } draw(); };
    $$('[data-on]', r0).forEach((c) => (c.onchange = () => { rows[+c.dataset.on].on = c.checked; draw(); }));
    $$('[data-pd]', r0).forEach((c) => (c.onchange = () => upd(+c.dataset.pd, 'perDay', c.value)));
    $$('[data-dy]', r0).forEach((c) => (c.onchange = () => upd(+c.dataset.dy, 'days', c.value)));
    $$('[data-q]', r0).forEach((c) => (c.onchange = () => { rows[+c.dataset.q].qty = Math.max(1, num(c.value)); draw(); }));
    $$('[data-x]', r0).forEach((b) => (b.onclick = () => { rows.splice(+b.dataset.x, 1); draw(); }));
    $$('[data-pick]', r0).forEach((b) => (b.onclick = () => pickProduct((p) => { const r = rows[+b.dataset.pick]; r.p = p; r.qty = pieces(r.kind, r.perDay, r.days); r.guess = r.days == null; draw(); })));
    $$('[data-sub]', r0).forEach((b) => (b.onclick = async () => { const { showSubstitutes } = await import('./pages3.js'); showSubstitutes(rows[+b.dataset.sub].p); }));
    $('#addm', r0).onclick = () => pickProduct((p) => { if (!rows.find((r) => r.p && r.p.id === p.id)) rows.push({ line: p.name, p, kind: '', perDay: 1, days: 7, dose: '', on: true, qty: 7, guess: true }); draw(); });
    $('#pk', r0).onclick = () => {
      const l = rows.filter((r) => r.on && r.p).sort((a, b) => String(a.p.shelf || '~').localeCompare(String(b.p.shelf || '~'), 'bn'));
      modal(`<h2>🗂️ ${tx('তোলার তালিকা (খাত অনুযায়ী)', 'Pick list (by shelf)')}</h2>${l.map((r) => `<div class="li"><div class="grow"><div class="t">${esc(r.p.name)} × ${r.qty}</div><div class="s">${esc(doseLabel(r))}</div></div><span class="shelfbig ${r.p.shelf ? '' : 'none'}">📍 ${esc(r.p.shelf || '—')}</span></div>`).join('')}<div class="row" style="margin-top:10px"><button class="btn grow" id="c">${tx('বন্ধ', 'Close')}</button><button class="btn primary grow" id="p">🖨 ${tx('প্রিন্ট', 'Print')}</button></div>`, ({ el, close }) => {
        $('#c', el).onclick = close;
        $('#p', el).onclick = () => printHTML(`<!doctype html><meta charset="utf-8"><body style="font-family:sans-serif;padding:16px"><h3>${esc(S.shop.shopName || '')} — ${tx('তোলার তালিকা', 'Pick list')}${patient ? ' • ' + esc(patient) : ''}</h3><table border="1" cellpadding="6" style="border-collapse:collapse;width:100%"><tr><th>📍</th><th>${tx('ওষুধ', 'Medicine')}</th><th>${tx('পরিমাণ', 'Qty')}</th><th>${tx('ডোজ', 'Dose')}</th></tr>${l.map((r) => `<tr><td><b>${esc(r.p.shelf || '—')}</b></td><td>${esc(r.p.name)}</td><td>${r.qty}</td><td>${esc(doseLabel(r))}</td></tr>`).join('')}</table></body>`);
      });
    };
    $('#tc', r0).onclick = async () => {
      const use = rows.filter((r) => r.on && r.p); if (!use.length) return;
      const short = [];
      for (const r of use) { const have = Number(r.p.stock) || 0; const q = Math.min(r.qty, have); if (q < r.qty) short.push(`${r.p.name} (${q}/${r.qty})`); if (q <= 0) continue; addToCart(r.p, q, 'pcs'); const it = cartState.items.find((x) => x.pid === r.p.id); if (it) it.dose = BNUM(doseLabel(r)) || it.dose; }
      cartState.patient = patient;
      await savePrescription({ date: new Date().toISOString(), dayKey: dayKey(), patientName: patient, text, items: use.map((r) => ({ pid: r.p.id, name: r.p.name, qty: r.qty, dose: doseLabel(r) })) });
      toast(short.length ? tx('স্টকে কম, যতটা আছে তুলেছি: ', 'Short on stock, added what exists: ') + short.join(', ') : tx('বিলে উঠেছে — এবার বিল সম্পন্ন করুন', 'Added to bill'), !!short.length); navigate('pos');
    };
  };
  const fromText = (tt) => { text = tt; rows = buildRows(tt); draw(); if (!rows.length) toast(tx('কোনো ওষুধ চিনতে পারিনি', 'No medicine recognised'), true); };

  root.innerHTML = `<div class="card"><h3>📝 ${tx('প্রেসক্রিপশন থেকে বিল', 'Prescription to bill')}</h3><div class="mut" style="margin-bottom:8px;font-size:13px">${tx('ছবি দিন বা ক্যামেরা ধরুন — ওষুধ, দিনে কতটা, কত দিন পড়ে নিজে হিসাব করে পরিমাণ বসাবে, আর কোন খাতে আছে দেখাবে। হাতের লেখায় ভুল হতে পারে, তাই মিলিয়ে নিন।', 'Photo or live camera — reads the medicines, dose and days, works out the quantity and shows the shelf. Handwriting can be misread, so check.')}</div>
    <input type="file" id="fl" accept="image/*" capture="environment" class="hide"><input type="file" id="fg" accept="image/*" class="hide">
    <div class="row"><button class="btn primary grow" id="pick">📸 ${tx('ছবি তুলুন', 'Take photo')}</button><button class="btn grow" id="gal">🖼 ${tx('গ্যালারি', 'Gallery')}</button><button class="btn grow" id="live">🎥 ${tx('লাইভ', 'Live')}</button></div>
 <input type="file" id="fa" accept="image/*" class="hide">
    <button class="btn block" id="ai" style="margin-top:8px;background:linear-gradient(135deg,var(--a),var(--b));color:#fff">🤖 ${tx('AI দিয়ে পড়ুন (জড়ানো হাতের লেখা)', 'Read with AI (messy handwriting)')}</button><div style="text-align:right"><a href="#" id="aiset" class="mut" style="font-size:12px">⚙️ AI ${tx('সেটিং', 'setup')}</a></div>
    <textarea class="inp" id="tt" rows="2" style="margin-top:8px" placeholder="${tx('অথবা এখানে লিখুন/পেস্ট করুন', 'Or type / paste text here')}"></textarea><button class="btn block" id="go" style="margin-top:6px">✓ ${tx('এই লেখা থেকে হিসাব', 'Read this text')}</button>
    <div id="pv" style="margin-top:10px;text-align:center"></div><div id="pg" class="hide" style="margin-top:10px"><div class="mut" id="pt"></div><div class="prog"><i id="pb"></i></div></div></div>
    <div class="card hide" id="res"></div><div class="card"><h3>${tx('আগের প্রেসক্রিপশন', 'Past prescriptions')}</h3><div id="hist"></div></div>`;
  const hist = () => { $('#hist', root).innerHTML = S.prescriptions.length ? S.prescriptions.slice(-15).reverse().map((r) => `<div class="li"><div class="av">${esc((r.patientName || '?')[0]).toUpperCase()}</div><div class="grow"><div class="t">${esc(r.patientName || '—')}</div><div class="s">${r.items.map((i) => `${esc(i.name)} ×${i.qty}`).join(', ')}</div></div></div>`).join('') : `<div class="empty">—</div>`; };
  const doFile = async (file) => {
    if (!file) return; $('#pv', root).innerHTML = `<img class="rxprev" src="${URL.createObjectURL(file)}">`; $('#pg', root).classList.remove('hide'); $('#pt', root).textContent = tx('পড়া হচ্ছে…', 'Reading…');
    try { fromText(await readPrescription(file, (st, p) => { $('#pt', root).textContent = `${tx('পড়া হচ্ছে', 'Reading')} ${Math.round(p * 100)}%`; $('#pb', root).style.width = `${p * 100}%`; })); } catch (err) { toast(String(err.message || err), true); }
    $('#pg', root).classList.add('hide');
  };
  $('#pick', root).onclick = () => $('#fl', root).click(); $('#gal', root).onclick = () => $('#fg', root).click();
  $('#fl', root).onchange = (e) => doFile(e.target.files[0]); $('#fg', root).onchange = (e) => doFile(e.target.files[0]);
  $('#go', root).onclick = () => fromText($('#tt', root).value);
  $('#aiset', root).onclick = (e) => { e.preventDefault(); aiSetup(); };
  const doAI = async (file) => {
    if (!file) return; $('#pv', root).innerHTML = `<img class="rxprev" src="${URL.createObjectURL(file)}">`; $('#pg', root).classList.remove('hide'); $('#pb', root).style.width = '60%'; $('#pt', root).textContent = '🤖 ' + tx('AI পড়ছে… (১০-২০ সেকেন্ড)', 'AI is reading… (10-20 s)');
    try { const r = await readWithAI(file); if (r.patient && !patient) patient = r.patient; text = JSON.stringify(r, null, 1); rows = rowsFromAI(r.items); draw(); if (!rows.length) toast(tx('কিছু পাওয়া যায়নি', 'Nothing found'), true); }
    catch (err) { toast(String(err.message || err), true); }
    $('#pg', root).classList.add('hide');
  };
  $('#ai', root).onclick = () => { if (!aiReady()) return aiSetup(() => aiReady() && $('#fa', root).click()); $('#fa', root).click(); };
  $('#fa', root).onchange = (e) => doAI(e.target.files[0]);
  root.__doAI = doAI;
  $('#live', root).onclick = () => liveRx(fromText, (blob) => root.__doAI(blob));
  hist();
}

/** live camera: keeps reading, collects lines, then hands the whole text over */
function liveRx(done, onSnap) {
  const wrap = document.createElement('div'); wrap.className = 'livewrap';
  wrap.innerHTML = `<video playsinline muted autoplay></video><div class="hud" id="h">${tx('প্রেসক্রিপশনের ওপর ক্যামেরা ধরুন', 'Point the camera at the prescription')}</div><div class="row" style="position:absolute;bottom:18px;left:12px;right:12px"><button class="btn grow" id="x">✕</button>${aiReady() ? '<button class="btn grow" id="sn">🤖</button>' : ''}<button class="btn primary grow" id="ok">✓ ${tx('হয়েছে — হিসাব করুন', 'Done — calculate')}</button></div>`;
  document.body.appendChild(wrap);
  const v = $('video', wrap), hud = $('#h', wrap); let stop = false, stream; const seen = new Map();
  const end = (go) => { stop = true; try { stream && stream.getTracks().forEach((t) => t.stop()); } catch { /* x */ } wrap.remove(); if (go) done([...seen.values()].join('\n')); };
  const sn = $('#sn', wrap); if (sn) sn.onclick = () => { const cv = document.createElement('canvas'); cv.width = v.videoWidth; cv.height = v.videoHeight; cv.getContext('2d').drawImage(v, 0, 0); cv.toBlob((b) => { end(false); onSnap(b); }, 'image/jpeg', 0.9); };
  $('#x', wrap).onclick = () => end(false); $('#ok', wrap).onclick = () => end(true);
  (async () => {
    try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 } } }); v.srcObject = stream; await v.play(); } catch (e) { hud.textContent = String(e.message || e); return; }
    const cv = document.createElement('canvas');
    while (!stop) {
      if (v.videoWidth) {
        const k = Math.min(1, 1600 / v.videoWidth); cv.width = v.videoWidth * k; cv.height = v.videoHeight * k; cv.getContext('2d').drawImage(v, 0, 0, cv.width, cv.height);
        try {
          const txt = await recognize(cv, 6);
          String(txt || '').split('\n').map((l) => l.trim()).filter((l) => l.length > 3).forEach((l) => { const key = clean(l).toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 24); if (key && !seen.has(key)) seen.set(key, l); });
          const found = buildRows([...seen.values()].join('\n')).filter((r) => r.p);
          hud.innerHTML = `${found.length} ${tx('টি ওষুধ চিনেছি', 'medicines recognised')}<br>${found.slice(0, 6).map((r) => esc(r.p.name)).join(' • ')}`;
        } catch (e) { hud.textContent = String(e.message || e); }
      }
      await new Promise((r) => setTimeout(r, 400));
    }
  })();
}
