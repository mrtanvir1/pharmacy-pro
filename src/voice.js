// Voice entry: speak a medicine line (name, generic, price, boxes, pieces, mfg/expiry) → added to stock.
import { S, saveProduct, deleteProduct, addBatch } from './store.js';
import { $, $$, esc, toast, num, modal } from './ui.js';
import { loadCatalog, catalogRows, catalogToProduct } from './catalog.js';
import { parseVoice, skeleton, sim } from './voiceparse.js';

const bn = () => S.ui.lang !== 'en';
const tx = (b, e) => (bn() ? b : e);

/** speech → text (Android voice service, or the browser's own recognition) */
export async function listen(lang) {
  const { Capacitor, registerPlugin } = await import('@capacitor/core');
  if (Capacitor.isNativePlatform()) {
    try {
      const r = await registerPlugin('VoiceInput').listen({ lang, prompt: tx('ওষুধের কথা বলুন', 'Say the medicine details') });
      return (r.results || [])[0] || '';
    } catch (e) { if (String(e && (e.message || e)).includes('cancel')) return ''; throw e; }
  }
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) throw new Error('no-speech-service');
  return new Promise((res, rej) => {
    const r = new SR(); r.lang = lang; r.interimResults = false; r.maxAlternatives = 1;
    r.onresult = (e) => res(e.results[0][0].transcript); r.onerror = (e) => (e.error === 'no-speech' || e.error === 'aborted' ? res('') : rej(new Error(e.error))); r.onend = () => res('');
    r.start();
  });
}

const sk = (s) => skeleton(s);
const skc = new WeakMap();
const brandOf = (name) => String(name || '').replace(/\s*\d[\d.,/+ ]*\s*(mg|ml|mcg|gm|g|iu|%)?\b.*$/i, '').trim();

/** find own product / catalog row for the spoken words */
export async function resolve(r) {
  const words = r.words || [];
  if (!words.length) return { words };
  try { await loadCatalog(); } catch { /* offline catalog missing */ }
  const rows = catalogRows() || [];
  let best = null;
  for (let k = Math.min(3, words.length); k >= 1; k--) {
    const bs = sk(words.slice(0, k).join(' ')), gs = sk(words.slice(k).join(' '));
    if (!bs) continue;
    const spoken = words.slice(0, k).join(' '), latin = /^[a-z0-9 .-]+$/i.test(spoken);
    const score = (bsk, gsk, name, form) => {
      let s = sim(bs, bsk); if (s < 0.8) return 0;
      if (latin && sim(spoken.toLowerCase().replace(/[^a-z]/g, ''), brandOf(name).toLowerCase().replace(/[^a-z]/g, '')) < 0.7) return 0;
      if (gs && gsk) s += 0.4 * sim(gs, gsk);
      if (r.strength && String(name).replace(/\s/g, '').toLowerCase().includes(r.strength)) s += 0.25;
      if (form && /tablet|capsule/i.test(form)) s += 0.02;
      return s - (k === 1 ? 0 : 0);
    };
    for (const p of S.products) {
      let c = skc.get(p); if (!c || c.n !== p.name) { c = { n: p.name, b: sk(brandOf(p.name)), g: sk(p.generic) }; skc.set(p, c); }
      const s0 = score(c.b, c.g, p.name, ''); const s = s0 ? s0 + 0.2 : 0;
      if (s && (!best || s > best.s)) best = { s, own: p, k };
    }
    for (const d of rows) {
      d.sk = d.sk === undefined ? sk(d.r[0]) : d.sk;
      if (!d.sk || d.sk[0] !== bs[0] || Math.abs(d.sk.length - bs.length) > 2) continue;
      d.gk = d.gk === undefined ? sk(d.r[3]) : d.gk;
      const s = score(d.sk, d.gk, d.r[0] + ' ' + d.r[2], d.r[1]);
      if (s && (!best || s > best.s)) best = { s, row: d.r, k };
    }
  }
  if (best) return { ...best, words };
  return { words };
}

const round2 = (v) => Math.round(v * 100) / 100;

/** apply the parsed line to stock; returns a log entry */
export async function commitVoice(r, m) {
  let p = m.own || null, prev = null, isNew = false;
  const catP = m.row ? catalogToProduct(m.row) : null;
  if (!p) {
    const words = m.words || [];
    const k = m.k || (words.length > 1 ? 1 : words.length);
    const nm = (r.words || words).slice(0, k).join(' ').replace(/^[a-z]/, (c) => c.toUpperCase());
    p = catP ? { ...catP } : { name: nm, generic: words.slice(k).join(' '), company: '', category: 'tablet', unit: 'pcs', perBox: 1, retail: 0, wholesale: 0 };
    if (!catP && r.strength) p.name = `${p.name} ${r.strength.replace('mg', ' mg')}`.trim();
    if (catP) { p.refBox = catP.refPrice || 0; }
    delete p.refPrice; delete p.packSize;
    Object.assign(p, { stock: 0, min: S.ui.lowDefault, buy: 0 });
    p.retail = Number(p.retail) || 0; p.wholesale = Number(p.wholesale) || p.retail;
    isNew = true;
  } else prev = JSON.parse(JSON.stringify(p));
  const per = Math.max(1, r.perBox || Number(p.perBox) || 1);
  p.perBox = per;
  let priced = false;
  if (r.retail || r.box) {
    const piece = r.retail || round2(r.box / per);
    p.retail = piece; p.boxRetail = r.box || (per > 1 ? round2(piece * per) : '');
    if (!r.whole && !r.wholeBox && (!(Number(p.wholesale) > 0) || isNew || Number(p.wholesale) === Number(prev && prev.retail))) p.wholesale = piece;
    priced = true;
  }
  if (r.whole || r.wholeBox) { p.wholesale = r.whole || round2(r.wholeBox / per); if (per > 1) p.boxWhole = r.wholeBox || round2(p.wholesale * per); }
  if (r.buy || r.buyBox) p.buy = r.buy || round2(r.buyBox / per);
  const add = (r.boxes || 0) * per + (r.pcs || 0);
  p.stock = (Number(p.stock) || 0) + add;
  if (add > 0 && (r.exp || r.mfg || r.batch)) {
    addBatch(p, add, r.exp, r.batch);
    if (r.mfg) { const b = (p.batches || []).find((x) => (x.exp || '') === (r.exp || '') && (x.no || '') === (r.batch || '')); if (b) b.mfg = r.mfg; }
  } else if (r.exp && add === 0 && !(p.batches || []).length) p.expiry = r.exp;
  else if (isNew) p.expiry = p.expiry || '';
  if (r.mfg) p.mfg = r.mfg;
  const saved = await saveProduct(p);
  return { shelf: p.shelf || '', id: saved.id || p.id, prev, isNew, name: p.name, add, per, exp: r.exp, mfg: r.mfg, noPrice: !(Number(p.retail) > 0), priced, catPrice: !priced && !!catP && Number(p.retail) > 0, fromCatalog: !!m.row, own: !!m.own };
}

const fmtD = (iso) => (iso ? iso.split('-').reverse().join('/') : '');

export function voiceFlow(afterSave) {
  let lang = S.ui.voiceLang || 'bn-BD';
  const log = [], ids = new Set();
  const hint = tx('যেমন: "নাপা প্যারাসিটামল প্রতি পিস ২ টাকা, ১০ বক্স, ৫ পিস, উৎপাদন জানুয়ারি ২০২৬, মেয়াদ মার্চ ২০২৮"', 'e.g. "Napa paracetamol per piece 2 taka, 10 boxes, 5 pieces, mfg January 2026, expiry March 2028"');
  modal(`<h2>🎤 ${tx('মুখে বলে যোগ', 'Add by voice')}</h2>
    <div class="mut" style="font-size:13px">${esc(hint)}</div>
    <div class="seg" style="margin:10px 0"><button data-l="bn-BD" class="${lang === 'bn-BD' ? 'on' : ''}">বাংলা</button><button data-l="en-US" class="${lang === 'en-US' ? 'on' : ''}">English</button></div>
    <button class="btn primary block" id="mic" style="font-size:18px;padding:16px">🎤 ${tx('বলুন', 'Speak')}</button>
    <label class="f" style="margin-top:10px">${tx('যা শুনেছি (ঠিক করে নিতে পারেন)', 'What I heard (you can edit)')}</label>
    <textarea class="inp" id="tx" rows="3" placeholder="${tx('এখানে লিখেও বলতে পারেন (কিবোর্ডের 🎤 চলবে)', 'You can also type or use the keyboard mic')}"></textarea>
    <div id="pv" class="mut" style="font-size:13px;margin-top:6px"></div>
    <div class="row" style="margin-top:8px"><label class="lauto" style="color:inherit"><input type="checkbox" id="auto" ${S.ui.voiceAuto === false ? '' : 'checked'}> ${tx('শোনার পরই অটো যোগ', 'Add automatically after listening')}</label><button class="btn primary grow" id="go">✓ ${tx('যোগ করুন', 'Add')}</button></div>
    <div id="vl" style="margin-top:10px"></div>
    <div class="row" style="margin-top:10px"><button class="btn grow" id="cl">${tx('বন্ধ', 'Close')}</button><button class="btn green grow" id="st" disabled>📦 ${tx('স্টকে দেখুন', 'View in stock')}</button></div>`, ({ el, close }) => {
    const ta = $('#tx', el), pv = $('#pv', el), vl = $('#vl', el);
    const preview = () => {
      const r = parseVoice(ta.value);
      const bits = [];
      if (r.words.length) bits.push(`💊 ${r.words.join(' ')}`);
      if (r.strength) bits.push(r.strength);
      if (r.retail) bits.push(`${tx('পিস', 'pc')} ৳${r.retail}`); if (r.box) bits.push(`${tx('বক্স', 'box')} ৳${r.box}`);
      if (r.buy || r.buyBox) bits.push(`${tx('কেনা', 'buy')} ৳${r.buy || r.buyBox}${r.buyBox ? '/box' : ''}`);
      if (r.perBox) bits.push(`${r.perBox} ${tx('পিস/বক্স', 'pcs/box')}`);
      if (r.boxes) bits.push(`${r.boxes} ${tx('বক্স', 'box')}`); if (r.pcs) bits.push(`${r.pcs} ${tx('পিস', 'pcs')}`);
      if (r.mfg) bits.push(`${tx('উৎপাদন', 'MFG')} ${fmtD(r.mfg)}`); if (r.exp) bits.push(`${tx('মেয়াদ', 'EXP')} ${fmtD(r.exp)}`);
      pv.innerHTML = bits.length ? bits.map((b) => `<span class="badge b-ok" style="margin:2px">${esc(String(b))}</span>`).join('') : '';
      return r;
    };
    const drawLog = () => {
      $('#st', el).disabled = !ids.size;
      vl.innerHTML = log.slice(0, 5).map((l, i) => `<div class="li"><div class="grow"><b>${esc(l.name)}</b> ${l.shelf ? `<span class="shelftag">📍 ${esc(l.shelf)}</span>` : ''} <span class="mut">+${l.add}${l.exp ? ' • ' + fmtD(l.exp) : ''}${l.mfg ? ' • mfg ' + fmtD(l.mfg) : ''}</span>
        <div class="s">${l.isNew ? (l.fromCatalog ? '📚 ' + tx('ক্যাটালগ থেকে নতুন', 'new from catalog') : '🆕 ' + tx('নতুন (নিজের নামে)', 'new (as spoken)')) : tx('আগের ওষুধে স্টক যোগ', 'added to existing')}${l.noPrice ? ' • ⚠️ ' + tx('দাম নেই', 'no price') : l.catPrice ? ' • ' + tx('ক্যাটালগের দাম', 'catalog price') : ''}</div></div>
        <button class="btn sm" data-ed="${i}">✏️</button><button class="btn sm danger" data-un="${i}">↩</button></div>`).join('');
      $$('[data-un]', vl).forEach((b) => (b.onclick = async () => { const l = log[+b.dataset.un]; log.splice(+b.dataset.un, 1); if (l.isNew) await deleteProduct(l.id); else await saveProduct(l.prev); ids.delete(l.id); drawLog(); afterSave && afterSave(); toast(tx('ফেরত নেওয়া হয়েছে', 'Undone')); }));
      $$('[data-ed]', vl).forEach((b) => (b.onclick = async () => { const l = log[+b.dataset.ed]; const pr = S.products.find((x) => x.id === l.id); if (!pr) return; const { productForm } = await import('./pages1.js'); productForm(pr, () => { afterSave && afterSave(); drawLog(); }); }));
    };
    const add = async () => {
      const r = preview();
      if (!r.words.length) { toast(tx('ওষুধের নাম বুঝতে পারিনি — আবার বলুন', 'Could not catch a medicine name — try again'), true); return; }
      const m = await resolve(r);
      const l = await commitVoice(r, m);
      log.unshift(l); ids.add(l.id); ta.value = ''; pv.innerHTML = ''; drawLog(); afterSave && afterSave();
      try { navigator.vibrate && navigator.vibrate(60); } catch { /* none */ }
      toast(`✅ ${l.name} +${l.add}`);
    };
    $$('[data-l]', el).forEach((b) => (b.onclick = async () => { lang = b.dataset.l; S.ui.voiceLang = lang; const { saveUI } = await import('./store.js'); saveUI(); $$('[data-l]', el).forEach((x) => x.classList.toggle('on', x === b)); }));
    $('#auto', el).onchange = async (e) => { S.ui.voiceAuto = e.target.checked; const { saveUI } = await import('./store.js'); saveUI(); };
    ta.oninput = preview;
    $('#go', el).onclick = () => add().catch((e) => toast(String(e.message || e), true));
    $('#mic', el).onclick = async () => {
      const b = $('#mic', el); b.disabled = true; b.textContent = '🎙️ ' + tx('শুনছি…', 'Listening…');
      try {
        const text = await listen(lang);
        if (text) { ta.value = text; preview(); if ($('#auto', el).checked) await add(); }
      } catch (e) { toast(String(e.message) === 'no-speech-service' ? tx('এই ফোনে ভয়েস সার্ভিস পাওয়া যায়নি — লিখুন বা কিবোর্ডের 🎤 ব্যবহার করুন', 'No speech service here — type or use the keyboard mic') : String(e.message || e), true); }
      b.disabled = false; b.textContent = '🎤 ' + tx('বলুন', 'Speak');
    };
    $('#cl', el).onclick = () => close();
    $('#st', el).onclick = () => { close(); window.__flash = [...ids]; window.__go && window.__go('stock'); };
  });
}

/** speak a sale: "নাপা ২ পাতা সার্জেল ১ বক্স" → cart */
export async function voiceSell(addFn, done) {
  const { normalize } = await import('./voiceparse.js');
  const { matchOwnWord } = await import('./shelf.js');
  let text;
  try { text = await listen(S.ui.voiceLang || 'bn-BD'); } catch (e) { return toast(String(e.message) === 'no-speech-service' ? tx('ভয়েস সার্ভিস পাওয়া যায়নি', 'No speech service') : String(e.message || e), true); }
  if (!text) return;
  const tk = normalize(text), groups = []; let cur = [];
  const skip = new Set(['এবং', 'আর', 'ও', 'টা', 'টি', 'দিন', 'দাও', 'দিন।', 'and', 'give', 'me']);
  const UNIT = { পিস: 'pcs', pcs: 'pcs', piece: 'pcs', pieces: 'pcs', পাতা: 'strip', strip: 'strip', strips: 'strip', পাতার: 'strip', বক্স: 'box', বাক্স: 'box', box: 'box', boxes: 'box', কার্টন: 'box' };
  for (let i = 0; i < tk.length; i++) {
    const w = tk[i];
    if (/^\d+(\.\d+)?$/.test(w)) { let u = 'pcs'; if (UNIT[tk[i + 1]]) { u = UNIT[tk[i + 1]]; i++; } if (cur.length) groups.push({ words: cur, qty: Number(w), u }); cur = []; }
    else if (!skip.has(w) && !UNIT[w]) cur.push(w);
  }
  if (cur.length) groups.push({ words: cur, qty: 1, u: 'pcs' });
  const got = [], miss = [];
  for (const g of groups) {
    const p = matchOwnWord(g.words.join(' ')) || matchOwnWord(g.words[0]);
    if (!p) { miss.push(g.words.join(' ')); continue; }
    const per = Math.max(1, Number(p.perBox) || 1);
    let qty = g.qty, unit = g.u;
    if (unit === 'strip') { qty = g.qty * (Number(p.strip) || 10); unit = 'pcs'; }
    if (unit === 'box' && per <= 1) unit = 'pcs';
    if (addFn(p, qty, unit)) got.push(`${p.name} ×${g.qty}`);
  }
  done && done();
  toast((got.length ? '✅ ' + got.join(', ') : '') + (miss.length ? ' • ' + tx('পাইনি: ', 'not found: ') + miss.join(', ') : ''), !got.length);
}
