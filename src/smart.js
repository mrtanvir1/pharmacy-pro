// Smart helpers: sales velocity, auto reorder, slow stock, supplier price compare, profit analysis, daily brief.
import { S, dayKey, saveProduct, customerBalance } from './store.js';
import { $, $$, esc, toast, modal, num } from './ui.js';
import { money, printHTML } from './print.js';

const bn = () => S.ui.lang !== 'en';
export const tx = (b, e) => (bn() ? b : e);
const M = (n) => money(n, S.shop.currency || '৳');
const per = (p) => Math.max(1, Number(p.perBox) || 1);
const stk = (p) => Number(p.stock) || 0;
const go = (k) => window.__go(k);
const DAY = 864e5;
export const intlPhone = (ph) => { const d = String(ph || '').replace(/\D/g, ''); return d.startsWith('880') ? d : d.startsWith('0') ? '88' + d : '880' + d; };
export const waLink = (phone, text) => `https://wa.me/${intlPhone(phone)}?text=${encodeURIComponent(text)}`;
export const openWA = (phone, text) => window.open(waLink(phone, text), '_blank');

/** pieces sold per product in the last `days` days, plus last sale time */
export function salesStats(days = 30) {
  const since = Date.now() - days * DAY;
  const sold = new Map(), last = new Map(); let first = Date.now();
  for (const s of S.sales) {
    const tm = new Date(s.date).getTime(); if (tm < first) first = tm;
    for (const i of s.items) { if (tm > (last.get(i.pid) || 0)) last.set(i.pid, tm); if (tm >= since) sold.set(i.pid, (sold.get(i.pid) || 0) + i.qty * (i.per || 1)); }
  }
  const span = Math.max(7, Math.min(days, Math.ceil((Date.now() - first) / DAY) || 7));
  return { sold, last, span };
}

/* ======================= AUTO REORDER ======================= */
export function reorderList(coverDays = 14, leadDays = 7) {
  const { sold, span } = salesStats(30);
  const out = [];
  for (const p of S.products) {
    const v = (sold.get(p.id) || 0) / span; // pcs per day
    const min = Number(p.min) || S.ui.lowDefault;
    const daysLeft = v > 0 ? stk(p) / v : Infinity;
    if (!(daysLeft < leadDays || (stk(p) <= min && v > 0) || (stk(p) <= 0 && v > 0))) continue;
    const needPcs = Math.max(1, Math.ceil(v * coverDays - stk(p)));
    const useBox = per(p) > 1 && needPcs >= per(p) * 0.6;
    out.push({ p, v, daysLeft, qty: useBox ? Math.max(1, Math.round(needPcs / per(p))) : needPcs, unit: useBox ? 'box' : 'pcs' });
  }
  return out.sort((a, b) => a.daysLeft - b.daysLeft);
}

export function reorderPage(root) {
  const cover = () => num(S.ui.coverDays) || 14;
  let rows = [];
  const draw = () => {
    rows = reorderList(cover()); rows.forEach((r) => (r.on = true));
    const groups = new Map();
    rows.forEach((r, i) => { r.i = i; const k = r.p.supplierId || 0; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); });
    $('#g', root).innerHTML = rows.length ? [...groups.entries()].map(([sid, l]) => { const sup = S.suppliers.find((x) => x.id === sid);
      return `<div class="card"><div class="row sp"><h3 style="margin:0">🚚 ${esc(sup ? sup.name : tx('সাপ্লায়ার ঠিক নেই', 'No supplier set'))}</h3><div class="row" style="gap:6px">${sup && sup.phone ? `<button class="btn sm green" data-wa="${sid}">🟢 WhatsApp</button>` : ''}<button class="btn sm" data-sh="${sid}">📤</button><button class="btn sm primary" data-pu="${sid}">🧾</button></div></div>
      ${l.map((r) => `<div class="li"><input type="checkbox" data-on="${r.i}" checked style="width:20px;height:20px;margin-right:8px"><div class="grow"><div class="t">${esc(r.p.name)}</div><div class="s">${tx('স্টক', 'stock')} ${stk(r.p)} • ${r.v > 0 ? tx('দিনে ~', '~/day ') + (Math.round(r.v * 10) / 10) + tx(' পিস', ' pcs') : ''} • ${isFinite(r.daysLeft) ? tx('আছে ~', 'left ~') + Math.max(0, Math.floor(r.daysLeft)) + tx(' দিন', ' d') : ''}</div></div>
        <div class="end"><input class="inp" data-q="${r.i}" type="number" min="1" value="${r.qty}" style="width:64px"><div class="s">${r.unit === 'box' ? tx('বক্স', 'box') : tx('পিস', 'pcs')}</div></div></div>`).join('')}</div>`; }).join('')
      : `<div class="card"><div class="empty"><div class="e">✅</div>${tx('এখন কিছু অর্ডার করার দরকার নেই', 'Nothing to order right now')}</div></div>`;
    $$('[data-on]', root).forEach((c) => (c.onchange = () => (rows[+c.dataset.on].on = c.checked)));
    $$('[data-q]', root).forEach((c) => (c.onchange = () => (rows[+c.dataset.q].qty = Math.max(1, num(c.value)))));
    const text = (sid) => { const sup = S.suppliers.find((x) => x.id === sid); const l = rows.filter((r) => r.on && (r.p.supplierId || 0) === sid);
      return `${tx('অর্ডার', 'Order')} — ${S.shop.shopName || ''}${sup ? '\n' + sup.name : ''}\n\n` + l.map((r) => `• ${r.p.name} — ${r.qty} ${r.unit === 'box' ? tx('বক্স', 'box') : tx('পিস', 'pcs')}`).join('\n'); };
    $$('[data-wa]', root).forEach((b) => (b.onclick = () => { const s = S.suppliers.find((x) => x.id == b.dataset.wa); openWA(s.phone, text(+b.dataset.wa)); }));
    $$('[data-sh]', root).forEach((b) => (b.onclick = async () => { const tt = text(+b.dataset.sh); if (navigator.share) { try { await navigator.share({ text: tt }); } catch { /* cancelled */ } } else { await navigator.clipboard?.writeText(tt); toast(tx('কপি হয়েছে', 'Copied')); } }));
    $$('[data-pu]', root).forEach((b) => (b.onclick = async () => { const { purchaseForm } = await import('./pages3.js'); purchaseForm(+b.dataset.pu || null, draw); }));
  };
  root.innerHTML = `<div class="card"><div class="mut" style="font-size:13px">${tx('গত ৩০ দিনের বিক্রির গতি দেখে হিসাব করা — কোন ওষুধ কত দিনে ফুরাবে এবং কতটা অর্ডার করা উচিত।', 'Worked out from the last 30 days of sales: when each medicine runs out and how much to order.')}</div>
    <div class="row" style="margin-top:8px;align-items:center"><span>${tx('কত দিনের মাল লাগবে', 'Days of stock to order')}</span><input class="inp" id="cd" type="number" min="3" value="${cover()}" style="width:80px"></div></div><div id="g"></div>`;
  $('#cd', root).onchange = async (e) => { S.ui.coverDays = num(e.target.value) || 14; const { saveUI } = await import('./store.js'); saveUI(); draw(); };
  draw();
}

/* ======================= SLOW STOCK ======================= */
export function slowList(days = 60) {
  const { last } = salesStats(365);
  const lim = Date.now() - days * DAY;
  return S.products.filter((p) => stk(p) > 0 && (last.get(p.id) || 0) < lim).map((p) => {
    const dl = p.expiry ? Math.ceil((new Date(p.expiry) - Date.now()) / DAY) : 999;
    const pct = dl <= 30 ? 30 : dl <= 90 ? 20 : 10;
    return { p, dl, pct, value: stk(p) * (Number(p.buy) || Number(p.retail) * 0.8 || 0), since: last.get(p.id) ? Math.floor((Date.now() - last.get(p.id)) / DAY) : null };
  }).sort((a, b) => a.dl - b.dl || b.value - a.value);
}
export function slowPage(root) {
  const days = () => num(S.ui.slowDays) || 60;
  const draw = () => {
    const l = slowList(days()); const tot = l.reduce((a, r) => a + r.value, 0);
    $('#sl', root).innerHTML = `<div class="stat c4" style="margin-bottom:12px"><div class="l">${tx('আটকে থাকা টাকা', 'Money stuck in slow stock')}</div><div class="v">${M(tot)}</div><div class="e">🐢</div></div>` + (l.length ? `<div class="card">${l.slice(0, 80).map((r, i) => `<div class="li"><div class="grow"><div class="t">${esc(r.p.name)}</div><div class="s">${tx('স্টক', 'stock')} ${stk(r.p)} • ${r.since == null ? tx('কখনো বিক্রি হয়নি', 'never sold') : r.since + tx(' দিন বিক্রি নেই', ' days no sale')}${r.dl < 999 ? ' • ⏰ ' + (r.dl < 0 ? tx('মেয়াদোত্তীর্ণ', 'expired') : r.dl + tx(' দিন মেয়াদ', ' d to expiry')) : ''}</div></div>
      <div class="end"><button class="btn sm primary" data-i="${i}">−${r.pct}%</button></div></div>`).join('')}</div><button class="btn block" id="sh">📤 ${tx('অফারের তালিকা শেয়ার', 'Share offer list')}</button>` : `<div class="card"><div class="empty"><div class="e">🎉</div>${tx('সব ওষুধ ভালো চলছে', 'Everything is selling')}</div></div>`);
    $$('[data-i]', root).forEach((b) => (b.onclick = async () => { const r = l[+b.dataset.i]; const old = Number(r.p.retail) || 0; const np = Math.round(old * (1 - r.pct / 100) * 100) / 100; r.p.oldRetail = r.p.oldRetail || old; r.p.retail = np; if (per(r.p) > 1) r.p.boxRetail = Math.round(np * per(r.p) * 100) / 100; await saveProduct(r.p); toast(`${r.p.name}: ৳${old} → ৳${np}`); b.disabled = true; }));
    const sh = $('#sh', root); if (sh) sh.onclick = async () => { const tt = `🎉 ${S.shop.shopName || ''} ${tx('বিশেষ অফার', 'special offers')}\n\n` + l.slice(0, 30).map((r) => `• ${r.p.name} — ৳${Math.round((Number(r.p.retail) || 0) * (1 - r.pct / 100))} (${r.pct}% ${tx('ছাড়', 'off')})`).join('\n'); if (navigator.share) { try { await navigator.share({ text: tt }); } catch { /* x */ } } else { await navigator.clipboard?.writeText(tt); toast(tx('কপি হয়েছে', 'Copied')); } };
  };
  root.innerHTML = `<div class="card"><div class="mut" style="font-size:13px">${tx('যেসব ওষুধ অনেক দিন বিক্রি হয়নি — মেয়াদ কাছে থাকলে ছাড় দিয়ে আগে বের করুন, যাতে ফেলে দিতে না হয়।', 'Medicines that have not sold for a while — sell near-expiry ones at a discount before they are wasted.')}</div>
    <div class="row" style="margin-top:8px;align-items:center"><span>${tx('কত দিন বিক্রি নেই', 'No sale for (days)')}</span><input class="inp" id="dy" type="number" min="7" value="${days()}" style="width:80px"></div></div><div id="sl"></div>`;
  $('#dy', root).onchange = async (e) => { S.ui.slowDays = num(e.target.value) || 60; const { saveUI } = await import('./store.js'); saveUI(); draw(); };
  draw();
}

/* ======================= SUPPLIER PRICE COMPARE ======================= */
export function comparePage(root) {
  const quotes = (pid) => {
    const m = new Map();
    for (const pu of S.purchases) for (const i of pu.items || []) {
      if (i.pid !== pid || !(i.cost > 0)) continue;
      const pc = i.cost / (i.per || 1), k = pu.supplierId || 0, d = new Date(pu.date).getTime();
      if (!m.has(k) || d > m.get(k).d) m.set(k, { sid: k, pc, d });
    }
    return [...m.values()].sort((a, b) => a.pc - b.pc);
  };
  const supName = (id) => (S.suppliers.find((s) => s.id === id) || { name: tx('অজানা', 'Unknown') }).name;
  const draw = () => {
    const q = $('#q', root).value.toLowerCase().trim();
    const rows = S.products.filter((p) => !q || (p.name + ' ' + (p.generic || '')).toLowerCase().includes(q)).map((p) => ({ p, qs: quotes(p.id) })).filter((r) => r.qs.length >= (q ? 1 : 2)).slice(0, 60);
    $('#l', root).innerHTML = rows.length ? rows.map(({ p, qs }) => `<div class="card"><div class="t" style="font-weight:700">${esc(p.name)}</div>${qs.map((x, i) => `<div class="li"><div class="grow">${i === 0 ? '🥇 ' : ''}${esc(supName(x.sid))}<div class="s">${new Date(x.d).toLocaleDateString('en-GB')}</div></div><b class="${i === 0 ? 'ok' : ''}">${M(Math.round(x.pc * 100) / 100)}<small class="mut"> /${tx('পিস', 'pc')}</small></b></div>`).join('')}${qs.length > 1 ? `<div class="badge b-ok" style="margin-top:6px">${tx('সস্তা সাপ্লায়ারে পিসে সাশ্রয়', 'Saving per piece at cheapest')}: ${M(Math.round((qs[qs.length - 1].pc - qs[0].pc) * 100) / 100)}</div>` : ''}</div>`).join('') : `<div class="card"><div class="empty">${tx('তুলনা করার মতো ক্রয়ের তথ্য নেই — একই ওষুধ দুই সাপ্লায়ার থেকে কিনলে এখানে দেখা যাবে', 'Not enough purchases to compare — once you buy the same medicine from two suppliers it shows here')}</div></div>`;
  };
  root.innerHTML = `<div class="card"><input class="inp" id="q" placeholder="${tx('ওষুধ খুঁজুন', 'Search medicine')}"></div><div id="l"></div>`;
  $('#q', root).oninput = draw; draw();
}

/* ======================= PROFIT ANALYSIS ======================= */
export function profitData(days) {
  const since = days ? Date.now() - days * DAY : 0;
  const byP = new Map(); let rev = 0, prof = 0, bills = 0;
  for (const s of S.sales) {
    if (new Date(s.date).getTime() < since) continue;
    bills++;
    const gross = s.items.reduce((a, i) => a + i.qty * i.price, 0) || 1, k = 1 - Math.min(1, (Number(s.discount) || 0) / gross);
    for (const i of s.items) {
      const r = i.qty * i.price * k, pr = r - i.qty * (i.buy || 0);
      const e = byP.get(i.pid) || { pid: i.pid, name: i.name, qty: 0, rev: 0, profit: 0 };
      e.qty += i.qty * (i.per || 1); e.rev += r; e.profit += pr; byP.set(i.pid, e); rev += r; prof += pr;
    }
  }
  const byC = new Map();
  byP.forEach((e) => { const p = S.products.find((x) => x.id === e.pid); const c = (p && p.company) || tx('অজানা', 'Unknown'); const x = byC.get(c) || { name: c, rev: 0, profit: 0 }; x.rev += e.rev; x.profit += e.profit; byC.set(c, x); });
  return { rev, prof, bills, prods: [...byP.values()].sort((a, b) => b.profit - a.profit), comps: [...byC.values()].sort((a, b) => b.profit - a.profit) };
}
export function profitPage(root) {
  let days = S.ui.profitDays == null ? 30 : S.ui.profitDays;
  const draw = () => {
    const d = profitData(days); const mg = d.rev ? Math.round((d.prof / d.rev) * 1000) / 10 : 0;
    const tbl = (rows, nameK, lim = 15) => rows.slice(0, lim).map((r) => `<div class="li"><div class="grow"><div class="t">${esc(r[nameK])}</div><div class="s">${tx('বিক্রি', 'sales')} ${M(Math.round(r.rev))}${r.qty ? ' • ' + r.qty + tx(' পিস', ' pcs') : ''}</div></div><b class="${r.profit >= 0 ? 'ok' : 'bad'}">${M(Math.round(r.profit))}</b></div>`).join('') || `<div class="empty">${tx('তথ্য নেই', 'No data')}</div>`;
    $('#b', root).innerHTML = `<div class="stat c2" style="margin-bottom:10px"><div class="l">${tx('মোট লাভ', 'Total profit')} (${mg}%)</div><div class="v">${M(Math.round(d.prof))}</div><div class="e">📈</div></div>
      <div class="stat c1" style="margin-bottom:12px"><div class="l">${tx('মোট বিক্রি', 'Total sales')} • ${d.bills} ${tx('টি বিল', 'bills')}</div><div class="v">${M(Math.round(d.rev))}</div><div class="e">💰</div></div>
      <div class="card"><h3>🏆 ${tx('সবচেয়ে বেশি লাভের ওষুধ', 'Most profitable medicines')}</h3>${tbl(d.prods, 'name')}</div>
      <div class="card"><h3>🏭 ${tx('কোম্পানি অনুযায়ী লাভ', 'Profit by company')}</h3>${tbl(d.comps, 'name', 10)}</div>
      ${d.prods.length > 5 ? `<div class="card"><h3>⚠️ ${tx('কম লাভের ওষুধ', 'Lowest profit')}</h3>${tbl([...d.prods].reverse().slice(0, 5), 'name', 5)}</div>` : ''}
      <button class="btn block" id="pdf">🖨 ${tx('রিপোর্ট প্রিন্ট / PDF', 'Print / PDF report')}</button>`;
    $('#pdf', root).onclick = () => printHTML(`<!doctype html><meta charset="utf-8"><body style="font-family:sans-serif;padding:20px"><h2>${esc(S.shop.shopName || '')} — ${tx('লাভ রিপোর্ট', 'Profit report')} (${days ? days + tx(' দিন', ' days') : tx('সব সময়', 'all time')})</h2><p>${tx('বিক্রি', 'Sales')}: ${M(Math.round(d.rev))} • ${tx('লাভ', 'Profit')}: ${M(Math.round(d.prof))} (${mg}%)</p><table border="1" cellpadding="6" style="border-collapse:collapse;width:100%"><tr><th>${tx('ওষুধ', 'Medicine')}</th><th>${tx('পিস', 'Pcs')}</th><th>${tx('বিক্রি', 'Sales')}</th><th>${tx('লাভ', 'Profit')}</th></tr>${d.prods.slice(0, 60).map((r) => `<tr><td>${esc(r.name)}</td><td>${r.qty}</td><td>${Math.round(r.rev)}</td><td>${Math.round(r.profit)}</td></tr>`).join('')}</table></body>`).catch((e) => toast(String(e.message || e), true));
  };
  root.innerHTML = `<div class="seg" style="margin-bottom:10px">${[[7, tx('৭ দিন', '7d')], [30, tx('৩০ দিন', '30d')], [90, tx('৯০ দিন', '90d')], [0, tx('সব', 'All')]].map(([v, l]) => `<button data-d="${v}" class="${days === v ? 'on' : ''}">${l}</button>`).join('')}</div><div id="b"></div>`;
  $$('[data-d]', root).forEach((b) => (b.onclick = async () => { days = +b.dataset.d; S.ui.profitDays = days; $$('[data-d]', root).forEach((x) => x.classList.toggle('on', x === b)); const { saveUI } = await import('./store.js'); saveUI(); draw(); }));
  draw();
}

/* ======================= TODAY'S BRIEF ======================= */
export async function briefItems() {
  const care = await import('./care.js');
  const items = [];
  const fm = await import('./finder.js'); const mc = fm.missingCount(); if (mc) items.push({ e: '❌', k: 'missing', t: tx(`${mc} টি ওষুধ স্টকে নেই / কাস্টমার চেয়েছিল`, `${mc} medicines missing / requested`), s: tx('দ্রুত স্টকে আনুন', 'restock quickly') });
  const ro = reorderList(num(S.ui.coverDays) || 14).length; if (ro) items.push({ e: '🛒', k: 'reorder', t: tx(`${ro} টি ওষুধ অর্ডার করতে হবে`, `${ro} medicines to reorder`), s: tx('গতি দেখে হিসাব করা', 'based on sales speed') });
  const ex = S.products.filter((p) => stk(p) > 0 && p.expiry && new Date(p.expiry) <= new Date(Date.now() + 60 * DAY)).length; if (ex) items.push({ e: '⏰', k: 'expiry', t: tx(`${ex} টি ওষুধের মেয়াদ ৬০ দিনের মধ্যে`, `${ex} medicines expire within 60 days`), s: tx('আগে বিক্রি করুন', 'sell first') });
  const sl = slowList(num(S.ui.slowDays) || 60); if (sl.length) items.push({ e: '🐢', k: 'slow', t: tx(`${sl.length} টি ওষুধ আটকে আছে (${M(Math.round(sl.reduce((a, r) => a + r.value, 0)))})`, `${sl.length} slow medicines (${M(Math.round(sl.reduce((a, r) => a + r.value, 0)))})`), s: tx('ছাড় দিয়ে বের করুন', 'clear with discounts') });
  const dues = S.customers.map((c) => ({ c, b: customerBalance(c.id) })).filter((x) => x.b > 0); if (dues.length) items.push({ e: '📒', k: 'due', t: tx(`${dues.length} জনের কাছে বাকি ${M(Math.round(dues.reduce((a, x) => a + x.b, 0)))}`, `${dues.length} customers owe ${M(Math.round(dues.reduce((a, x) => a + x.b, 0)))}`), s: tx('রিমাইন্ডার পাঠান', 'send reminders') });
  const rf = care.refillDue().length; if (rf) items.push({ e: '💊', k: 'refill', t: tx(`${rf} জন কাস্টমারের ওষুধ ফুরাচ্ছে`, `${rf} customers are running out of medicine`), s: tx('রিফিল মেসেজ পাঠান', 'send refill messages') });
  const bd = care.birthdays(0).length; if (bd) items.push({ e: '🎂', k: 'greet', t: tx(`আজ ${bd} জনের জন্মদিন`, `${bd} birthday(s) today`), s: tx('শুভেচ্ছা পাঠান', 'send wishes') });
  care.licenseWarnings().forEach((w) => items.push({ e: '📋', k: 'settings', t: w, s: tx('সেটিংসে তারিখ দেখুন', 'see settings') }));
  return items;
}
export function briefPage(root) {
  const d = care_today();
  root.innerHTML = `<div class="card"><div class="mut">${tx('এক নজরে আজ কী কী করার আছে', 'What needs your attention today')}</div><div id="sum" style="margin-top:6px;font-weight:700"></div></div><div id="it"><div class="card"><div class="empty">…</div></div></div><div class="card" id="bd"></div>`;
  $('#sum', root).textContent = d;
  briefItems().then((items) => {
    $('#it', root).innerHTML = items.length ? items.map((x, i) => `<button class="card li" data-i="${i}" style="width:100%;text-align:left;cursor:pointer"><div class="av" style="font-size:22px">${x.e}</div><div class="grow"><div class="t">${esc(x.t)}</div><div class="s">${esc(x.s)}</div></div><span>›</span></button>`).join('') : `<div class="card"><div class="empty"><div class="e">🎉</div>${tx('আজ জরুরি কিছু নেই — সব ঠিক আছে!', 'Nothing urgent today — all good!')}</div></div>`;
    $$('[data-i]', root).forEach((b) => (b.onclick = () => go(items[+b.dataset.i].k)));
  });
  import('./care.js').then((c) => { $('#bd', root).innerHTML = c.badgesHTML(); });
}
function care_today() {
  const t0 = S.sales.filter((s) => s.dayKey === dayKey()), y = new Date(Date.now() - DAY), yk = dayKey(y);
  const sum = (l) => l.reduce((a, s) => a + s.total, 0);
  return `${tx('আজ', 'Today')} ${M(Math.round(sum(t0)))} (${t0.length} ${tx('বিল', 'bills')}) • ${tx('গতকাল', 'Yesterday')} ${M(Math.round(sum(S.sales.filter((s) => s.dayKey === yk))))}`;
}
