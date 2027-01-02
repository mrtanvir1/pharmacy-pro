// Quick find (name/voice → shelf, stock, price, substitutes) and the "not in stock" list.
import { S, saveUI } from './store.js';
import { $, $$, esc, toast, modal } from './ui.js';
import { money } from './print.js';
import { tx, openWA, salesStats } from './smart.js';

const M = (n) => money(n, S.shop.currency || '৳');
const stk = (p) => Number(p.stock) || 0;
const low = (s) => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();

/* ---- demand log: what customers asked for and we did not have ---- */
export async function logWanted(name, pid = null) {
  const nm = String(name || '').trim(); if (!nm) return;
  const list = S.ui.wanted || (S.ui.wanted = []);
  const e = list.find((x) => (pid && x.pid === pid) || low(x.name) === low(nm));
  const today = new Date().toISOString().slice(0, 10);
  if (e) { if (e.last !== today || !pid) e.n++; e.last = today; } else list.unshift({ name: nm, pid, n: 1, last: today });
  await saveUI();
}
export const wantedList = () => (S.ui.wanted || []).slice().sort((a, b) => b.n - a.n || String(b.last).localeCompare(String(a.last)));
export const outOfStock = () => S.products.filter((p) => stk(p) <= 0);
export function missingCount() {
  const w = wantedList().filter((x) => { const p = x.pid ? S.products.find((y) => y.id === x.pid) : S.products.find((y) => low(y.name) === low(x.name)); return !p || stk(p) <= 0; });
  const ids = new Set(w.map((x) => x.pid).filter(Boolean));
  const { sold } = salesStats(60);
  const oos = outOfStock().filter((p) => sold.get(p.id) && !ids.has(p.id));
  return w.length + oos.length;
}

const subsOf = (p) => { const g = low(p.generic); if (!g) return []; return S.products.filter((x) => x.id !== p.id && stk(x) > 0 && low(x.generic) === g).slice(0, 3); };

/* ---- quick find ---- */
export function quickFind() {
  modal(`<div class="row"><input class="inp grow" id="q" placeholder="🔎 ${tx('ওষুধের নাম / জেনেরিক / খাত', 'Medicine name / generic / shelf')}" autocomplete="off"><button class="btn" id="mic">🎤</button></div><div id="r" style="margin-top:8px;max-height:62vh;overflow:auto"></div>`, ({ el, close }) => {
    const r = $('#r', el);
    const draw = async () => {
      const q = low($('#q', el).value);
      if (!q) { r.innerHTML = `<div class="empty"><div class="e">🔎</div>${tx('নাম লিখুন বা 🎤 চেপে বলুন — কোন তাকে আছে, কতটা আছে, দাম কত এক নজরে দেখাবে', 'Type or speak — shows shelf, stock and price at a glance')}</div>`; return; }
      const list = S.products.filter((p) => (p.name + ' ' + (p.generic || '') + ' ' + (p.shelf || '') + ' ' + (p.barcode || '')).toLowerCase().includes(q)).sort((a, b) => (stk(b) > 0) - (stk(a) > 0) || a.name.localeCompare(b.name)).slice(0, 25);
      r.innerHTML = (list.map((p) => { const out = stk(p) <= 0, subs = out ? subsOf(p) : [];
        return `<div class="card" style="padding:10px;margin-bottom:8px"><div class="row sp"><div class="grow"><div class="t" style="font-weight:700">${esc(p.name)}</div><div class="s mut">${esc(p.generic || '')}</div></div>${p.shelf ? `<span class="shelfbig">📍 ${esc(p.shelf)}</span>` : `<span class="shelfbig none">📍 —</span>`}</div>
          <div class="row sp" style="margin-top:6px"><span class="${out ? 'bad' : 'ok'}" style="font-weight:700">${out ? '❌ ' + tx('স্টকে নেই', 'out of stock') : '✓ ' + tx('আছে', 'in stock') + ': ' + stk(p) + tx(' পিস', ' pcs')}</span><b>${M(p.retail)}<small class="mut"> /${tx('পিস', 'pc')}</small></b></div>
          <div class="row" style="margin-top:8px;gap:6px">${out ? `<button class="btn sm grow" data-want="${p.id}">📝 ${tx('চাহিদায় লিখুন', 'Note demand')}</button>` : `<button class="btn sm primary grow" data-cart="${p.id}">🛒 ${tx('বিলে তুলুন', 'Add to bill')}</button>`}<button class="btn sm" data-stk="${p.id}">➕ ${tx('স্টক', 'Stock')}</button></div>
          ${out ? `<div style="margin-top:6px;font-size:13px">${subs.length ? '🔁 ' + tx('বিকল্প আছে', 'Substitutes in stock') + ':' + subs.map((s) => `<div class="li" style="padding:4px 0"><div class="grow">${esc(s.name)} <span class="shelftag">📍 ${esc(s.shelf || '—')}</span></div><button class="btn sm" data-cart="${s.id}">🛒</button></div>`).join('') : `<span class="mut">${tx('একই জেনেরিকের বিকল্পও নেই', 'No substitute in stock')}</span>`}</div>` : ''}</div>`; }).join('') || '')
        + (!list.length ? `<div class="card" style="padding:12px"><b>❌ "${esc($('#q', el).value)}" ${tx('আপনার স্টকে নেই', 'is not in your stock')}</b><div class="row" style="margin-top:8px;gap:6px"><button class="btn sm grow" id="wn">📝 ${tx('চাহিদায় লিখুন', 'Note demand')}</button><button class="btn sm primary grow" id="ad">➕ ${tx('স্টকে আনুন', 'Add to stock')}</button></div></div>` : '');
      $$('[data-cart]', r).forEach((b) => (b.onclick = async () => { const p = S.products.find((x) => x.id == b.dataset.cart); const { addToCart } = await import('./pages1.js'); if (addToCart(p, 1, 'pcs')) toast(`🛒 ${p.name} ${tx('বিলে উঠেছে', 'added')}`); }));
      $$('[data-want]', r).forEach((b) => (b.onclick = async () => { const p = S.products.find((x) => x.id == b.dataset.want); await logWanted(p.name, p.id); toast('📝 ' + tx('চাহিদায় লেখা হয়েছে', 'Noted')); }));
      $$('[data-stk]', r).forEach((b) => (b.onclick = async () => { close(); const { addStockForm } = await import('./pages1.js'); addStockForm(S.products.find((x) => x.id == b.dataset.stk)); }));
      const wn = $('#wn', r); if (wn) wn.onclick = async () => { await logWanted($('#q', el).value); toast('📝 ' + tx('চাহিদায় লেখা হয়েছে', 'Noted')); };
      const ad = $('#ad', r); if (ad) ad.onclick = async () => { close(); const { addMedicineFlow } = await import('./pages1.js'); addMedicineFlow(null, null); };
    };
    let tm; $('#q', el).oninput = () => { clearTimeout(tm); tm = setTimeout(draw, 120); };
    $('#mic', el).onclick = async () => { try { const { listen } = await import('./voice.js'); const t = await listen(S.ui.voiceLang || 'bn-BD'); if (t) { $('#q', el).value = t; draw(); } } catch (e) { toast(String(e.message || e), true); } };
    $('#q', el).focus(); draw();
  });
}

/* ---- "not in stock" page ---- */
export function missingPage(root) {
  const draw = () => {
    const wanted = wantedList(); const wIds = new Set(wanted.map((x) => x.pid).filter(Boolean));
    const { sold } = salesStats(60);
    const oos = outOfStock().filter((p) => !wIds.has(p.id)).sort((a, b) => (sold.get(b.id) || 0) - (sold.get(a.id) || 0));
    root.innerHTML = `<div class="card"><div class="mut" style="font-size:13px">${tx('যে ওষুধ কাস্টমার চেয়েছিল কিন্তু ছিল না, আর যে ওষুধ ফুরিয়ে গেছে — সব এক জায়গায়। এখান থেকেই অর্ডার পাঠান।', 'Medicines customers asked for that you did not have, plus sold-out ones — all in one place. Order from here.')}</div>
      <div class="row" style="margin-top:8px;gap:6px"><button class="btn grow" id="fa">🔎 ${tx('খুঁজুন', 'Find')}</button><button class="btn grow green" id="wa">🟢 ${tx('সাপ্লায়ারকে পাঠান', 'Send to suppliers')}</button><button class="btn grow primary" id="pu">🚚 ${tx('কিনুন', 'Buy')}</button></div></div>
      <div class="card"><h3>🙋 ${tx('কাস্টমার চেয়েছিল, ছিল না', 'Asked for, not available')} <small class="mut">(${wanted.length})</small></h3>${wanted.length ? wanted.map((x, i) => { const p = x.pid ? S.products.find((y) => y.id === x.pid) : S.products.find((y) => low(y.name) === low(x.name)); const back = p && stk(p) > 0;
        return `<div class="li"><div class="grow"><div class="t">${esc(x.name)} <span class="badge b-warn">${x.n}× ${tx('চেয়েছে', 'asked')}</span></div><div class="s">${esc(x.last || '')}${back ? ' • ✅ ' + tx('এখন স্টকে আছে', 'now in stock') + (p.shelf ? ' 📍' + esc(p.shelf) : '') : ''}${p && !back && p.generic ? '' : ''}</div></div><button class="btn sm" data-up="${i}">＋</button><button class="btn sm ${back ? 'primary' : ''}" data-ok="${i}">✓</button><button class="btn sm danger" data-del="${i}">🗑</button></div>`; }).join('') : `<div class="empty">${tx('এখনো কেউ না-পাওয়া ওষুধ চায়নি। 🔎 খুঁজে না পেলে বা স্টক শূন্য ওষুধ চাইলে নিজে থেকে এখানে উঠবে।', 'Nothing yet. Not-found searches and sold-out taps land here automatically.')}</div>`}</div>
      <div class="card"><h3>🚫 ${tx('ফুরিয়ে গেছে (স্টক ০)', 'Sold out (stock 0)')} <small class="mut">(${oos.length})</small></h3>${oos.length ? oos.slice(0, 80).map((p) => `<div class="li"><div class="grow"><div class="t">${esc(p.name)}</div><div class="s">${sold.get(p.id) ? tx('গত ৬০ দিনে বিক্রি: ', 'sold (60d): ') + sold.get(p.id) : tx('বিক্রির তথ্য নেই', 'no recent sales')}${p.shelf ? ' • 📍' + esc(p.shelf) : ''}</div></div><button class="btn sm" data-stk="${p.id}">➕</button></div>`).join('') : `<div class="empty">✅ ${tx('কিছু ফুরায়নি', 'Nothing sold out')}</div>`}</div>`;
    $('#fa', root).onclick = quickFind;
    $('#pu', root).onclick = async () => { const { purchaseForm } = await import('./pages3.js'); purchaseForm(null, draw); };
    $$('[data-up]', root).forEach((b) => (b.onclick = async () => { wanted[+b.dataset.up].n++; await saveUI(); draw(); }));
    $$('[data-ok]', root).forEach((b) => (b.onclick = async () => { const x = wanted[+b.dataset.ok]; S.ui.wanted = S.ui.wanted.filter((y) => y !== x); await saveUI(); draw(); }));
    $$('[data-del]', root).forEach((b) => (b.onclick = async () => { const x = wanted[+b.dataset.del]; S.ui.wanted = S.ui.wanted.filter((y) => y !== x); await saveUI(); draw(); }));
    $$('[data-stk]', root).forEach((b) => (b.onclick = async () => { const { addStockForm } = await import('./pages1.js'); addStockForm(S.products.find((x) => x.id == b.dataset.stk), draw); }));
    $('#wa', root).onclick = () => {
      const groups = new Map(); const add = (sid, line) => { if (!groups.has(sid)) groups.set(sid, []); groups.get(sid).push(line); };
      wanted.forEach((x) => { const p = x.pid ? S.products.find((y) => y.id === x.pid) : S.products.find((y) => low(y.name) === low(x.name)); add(p ? p.supplierId || 0 : 0, `• ${x.name}`); });
      oos.slice(0, 40).forEach((p) => add(p.supplierId || 0, `• ${p.name}`));
      if (!groups.size) return toast(tx('তালিকা খালি', 'List is empty'), true);
      modal(`<h2>🟢 ${tx('কোন সাপ্লায়ারকে?', 'Which supplier?')}</h2>${[...groups.entries()].map(([sid, l]) => { const s = S.suppliers.find((x) => x.id === sid); return `<div class="li"><div class="grow"><div class="t">${esc(s ? s.name : tx('সাপ্লায়ার ঠিক নেই', 'No supplier'))}</div><div class="s">${l.length} ${tx('টি ওষুধ', 'items')}</div></div><button class="btn sm green" data-g="${sid}">${s && s.phone ? 'WhatsApp' : '📤'}</button></div>`; }).join('')}`, ({ el, close }) => {
        $$('[data-g]', el).forEach((b) => (b.onclick = async () => { const sid = +b.dataset.g, s = S.suppliers.find((x) => x.id === sid); const text = `${tx('অর্ডার', 'Order')} — ${S.shop.shopName || ''}\n\n${groups.get(sid).join('\n')}`; if (s && s.phone) openWA(s.phone, text); else if (navigator.share) { try { await navigator.share({ text }); } catch { /* x */ } } else { await navigator.clipboard?.writeText(text); toast(tx('কপি হয়েছে', 'Copied')); } }));
      });
    };
  };
  draw();
}
