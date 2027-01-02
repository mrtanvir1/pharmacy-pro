// More pages: expiry, order list, suppliers & purchases, returns, daily cash closing, substitutes.
import { t } from './i18n.js';
import {
  S, dayKey, saveProduct, saveSupplier, savePurchase, saveSpayment, saveReturn, saveExpense, saveClosing, savePayment, deleteRow,
  addBatch, deductBatches, expiryRows, supplierBalance, totalPayable, refreshExpiry,
} from './store.js';
import { $, $$, esc, toast, modal, confirmBox, num, fmtDate, fmtTime } from './ui.js';
import { money } from './print.js';
import { isOwner, lockNow, lockEnabled, pageAllowed } from './staff.js';
import { loadCatalog, catalogRows } from './catalog.js';
import { saveTextFile } from './files.js';

const M = (n) => money(n, S.shop.currency || '৳');
const per = (p) => Math.max(1, Number(p.perBox) || 1);
const stk = (p) => Number(p.stock) || 0;
const go = (p) => window.__go(p);
const daysTo = (d) => Math.ceil((new Date(d) - new Date(dayKey())) / 864e5);
const dsel = (arr, v, label) => arr.map((x) => `<option value="${x.id}" ${x.id == v ? 'selected' : ''}>${esc(label(x))}</option>`).join('');

/* ================= MORE (menu) ================= */
export function morePage(root) {
  const tiles = [['rx', '📝'], ['expiry', '⏰'], ['order', '📋'], ['buy', '🚚'], ['returns', '↩️'], ['cash', '🧮'], ['report', '📊'], ['theme', '🎨'], ['missing', '❌'], ['brief', '🌅'], ['shelf', '📍'], ['reorder', '🛒'], ['slow', '🐢'], ['profit', '📈'], ['compare', '🆚'], ['refill', '💊'], ['greet', '🎂'], ['ctrl', '⛔'], ['labels', '🏷️'], ['start', '🏪'], ['settings', '⚙️']].filter(([k]) => pageAllowed(k));
  root.innerHTML = `<div class="qa">${tiles.map(([k, e]) => `<button data-go="${k}"><span class="e">${e}</span>${t(k)}</button>`).join('')}
    ${lockEnabled() ? `<button id="lk"><span class="e">🔒</span>${t('lockNow')}</button>` : ''}</div>`;
  $$('[data-go]', root).forEach((b) => (b.onclick = () => go(b.dataset.go)));
  const lk = $('#lk', root); if (lk) lk.onclick = () => { lockNow(); location.reload(); };
}

/* ================= EXPIRY ================= */
export function expiryPage(root) {
  let f = '60';
  const draw = () => {
    const rows = expiryRows().filter((r) => (f === 'exp' ? daysTo(r.exp) < 0 : f === 'all' ? true : daysTo(r.exp) <= +f));
    const lossVal = rows.filter((r) => daysTo(r.exp) < 0).reduce((a, r) => a + r.qty * (r.p.buy || 0), 0);
    $('#el', root).innerHTML = (lossVal ? `<div class="badge b-bad" style="display:block;margin-bottom:8px">${t('expiredValue')}: ${M(lossVal)}</div>` : '') +
      (rows.length ? rows.map((r, i) => {
        const d = daysTo(r.exp);
        return `<div class="li" data-i="${i}"><div class="grow"><div class="t">${esc(r.p.name)}</div><div class="s">${t('expiry')}: ${esc(r.exp)} ${r.no ? '• ' + t('batchNo') + ' ' + esc(r.no) : ''}</div></div>
        <div class="end"><span class="badge ${d < 0 ? 'b-bad' : d <= 30 ? 'b-warn' : 'b-mut'}">${d < 0 ? t('expired') : d + ' ' + t('days')}</span><div class="s">${r.qty} ${t('pcsWord')}</div></div></div>`;
      }).join('') : `<div class="empty"><div class="e">✅</div>${t('noData')}</div>`);
    $$('#el .li', root).forEach((li) => (li.onclick = () => writeOff(rows[+li.dataset.i], draw)));
  };
  root.innerHTML = `<div class="card"><div class="chips">${[['30', '≤30'], ['60', '≤60'], ['90', '≤90'], ['exp', 'expired'], ['all', 'all']].map(([k, l]) => `<button class="chip ${f === k ? 'on' : ''}" data-f="${k}">${k === '30' || k === '60' || k === '90' ? l + ' ' + t('days') : t(l)}</button>`).join('')}</div></div><div class="card" id="el"></div>`;
  $$('[data-f]', root).forEach((c) => (c.onclick = () => { f = c.dataset.f; $$('[data-f]', root).forEach((x) => x.classList.toggle('on', x === c)); draw(); }));
  draw();
}

function writeOff(r, after) {
  const p = r.p;
  modal(`<h2>${esc(p.name)}</h2><div class="mut">${t('expiry')}: ${esc(r.exp)} • ${r.qty} ${t('pcsWord')}</div>
    <div class="form2"><div><label class="f">${t('qty')} (${t('pcsWord')})</label><input class="inp" id="q" type="number" value="${r.qty}"></div>
    <div><label class="f">${t('supplier')}</label><select class="inp" id="sp"><option value="">—</option>${dsel(S.suppliers, p.supplierId, (s) => s.name)}</select></div>
    <div class="full"><label class="f">${t('creditAmt')}</label><input class="inp" id="cr" type="number" step="any" value="0"></div></div>
    <div class="mut" style="font-size:12px;margin-top:6px">${t('writeOffHelp')}</div>
    <div class="row" style="margin-top:12px"><button class="btn grow" id="x">${t('cancel')}</button><button class="btn danger grow" id="o">${t('writeOff')}</button></div>`, ({ el, close }) => {
    $('#x', el).onclick = close;
    $('#o', el).onclick = async () => {
      const q = Math.min(num($('#q', el).value), r.qty); if (q <= 0) return;
      const sid = +$('#sp', el).value || null, credit = num($('#cr', el).value);
      const b = (p.batches || []).find((x) => x.exp === r.exp && (x.no || '') === (r.no || ''));
      if (b) { b.qty -= q; p.batches = p.batches.filter((x) => x.qty > 0); refreshExpiry(p); } else if (!(p.batches || []).length) p.expiry = '';
      p.stock = Math.max(0, stk(p) - q); await saveProduct(p);
      const loss = Math.max(0, q * (p.buy || 0) - credit);
      await saveReturn({ kind: 'writeoff', date: new Date().toISOString(), dayKey: dayKey(), supplierId: sid, items: [{ pid: p.id, name: p.name, qty: q, unit: 'pcs', per: 1, price: p.buy || 0, buy: p.buy || 0 }], amount: credit, loss });
      if (sid && credit > 0) await saveSpayment({ supplierId: sid, amount: credit, date: new Date().toISOString(), dayKey: dayKey(), note: '↩ ' + p.name, kind: 'return' });
      close(); toast(t('saved')); after();
    };
  });
}

/* ================= ORDER LIST ================= */
export function orderPage(root) {
  const lowList = () => S.products.filter((p) => stk(p) <= (Number(p.min) || S.ui.lowDefault)).sort((a, b) => (a.supplierId || 0) - (b.supplierId || 0) || a.name.localeCompare(b.name));
  const suggest = (p) => { const target = (Number(p.min) || S.ui.lowDefault) * 2; const need = Math.max(1, target - stk(p)); return per(p) > 1 ? { q: Math.ceil(need / per(p)), u: t('boxWord') } : { q: need, u: t('pcsWord') }; };
  const draw = () => {
    const list = lowList();
    $('#ol', root).innerHTML = list.length ? list.map((p) => { const s = suggest(p); const sup = S.suppliers.find((x) => x.id === p.supplierId);
      return `<div class="li"><div class="grow"><div class="t">${esc(p.name)}</div><div class="s">${t('stockQty')}: ${stk(p)} • min ${Number(p.min) || S.ui.lowDefault}${sup ? ' • ' + esc(sup.name) : ''}</div></div>
      <div class="end"><input class="inp" data-q="${p.id}" type="number" value="${s.q}" style="width:68px"><div class="s">${s.u}</div></div></div>`; }).join('') : `<div class="empty"><div class="e">✅</div>${t('noData')}</div>`;
  };
  root.innerHTML = `<div class="card"><div class="mut" style="font-size:13px">${t('orderHelp')}</div><div class="row" style="margin-top:8px"><button class="btn grow" id="shr">📤 ${t('shareList')}</button><button class="btn primary grow" id="buy">🚚 ${t('newPurchase')}</button></div></div><div class="card" id="ol"></div>`;
  draw();
  $('#buy', root).onclick = () => purchaseForm();
  $('#shr', root).onclick = async () => {
    const lines = lowList().map((p) => { const inp = $(`[data-q="${p.id}"]`, root); const s = suggest(p); const sup = S.suppliers.find((x) => x.id === p.supplierId); return { sup: sup ? sup.name : '—', txt: `• ${p.name} — ${inp ? inp.value : s.q} ${s.u}` }; });
    const by = {}; lines.forEach((l) => (by[l.sup] = by[l.sup] || []).push(l.txt));
    const txt = `${S.shop.shopName || ''} — ${t('order')} ${fmtDate(new Date().toISOString())}\n` + Object.entries(by).map(([k, v]) => `\n${k}\n${v.join('\n')}`).join('\n');
    if (navigator.share) { try { await navigator.share({ text: txt }); return; } catch { return; } }
    try { await navigator.clipboard.writeText(txt); toast(t('done')); } catch { toast(txt, false); }
  };
}

/* ================= SUPPLIERS & PURCHASES ================= */
export function buyPage(root) {
  const draw = () => {
    const rows = S.suppliers.map((s) => ({ s, bal: supplierBalance(s.id) })).sort((a, b) => b.bal - a.bal);
    $('#sl', root).innerHTML = rows.length ? rows.map(({ s, bal }) => `<div class="li" data-id="${s.id}"><div class="av">${esc(s.name[0] || '?').toUpperCase()}</div><div class="grow"><div class="t">${esc(s.name)}</div><div class="s">${esc(s.phone || '')} ${esc(s.company || '')}</div></div><div class="end"><div class="big ${bal > 0 ? 'bad' : 'ok'}">${M(bal)}</div></div></div>`).join('') : `<div class="empty"><div class="e">🚚</div>${t('noData')}</div>`;
    $('#tp', root).textContent = M(totalPayable());
    $$('#sl .li', root).forEach((r) => (r.onclick = () => supplierLedger(S.suppliers.find((x) => x.id == r.dataset.id), draw)));
  };
  root.innerHTML = `<div class="stat c4" style="margin-bottom:14px"><div class="l">${t('totalPayable')}</div><div class="v" id="tp"></div><div class="e">🚚</div></div>
    <div class="card"><div class="row"><button class="btn primary grow" id="np">🧾 ${t('newPurchase')}</button><button class="btn grow" id="ns">➕ ${t('newSupplier')}</button></div></div><div class="card" id="sl"></div>`;
  $('#np', root).onclick = () => purchaseForm(null, draw);
  $('#ns', root).onclick = () => supplierForm({}, draw);
  draw();
}

function supplierForm(s = {}, after) {
  modal(`<h2>${s.id ? t('edit') : t('newSupplier')}</h2><div class="form2">
    <div class="full"><label class="f">${t('name')} *</label><input class="inp" id="n" value="${esc(s.name || '')}"></div>
    <div><label class="f">${t('phone')}</label><input class="inp" id="p" value="${esc(s.phone || '')}" inputmode="tel"></div>
    <div><label class="f">${t('company')}</label><input class="inp" id="c" value="${esc(s.company || '')}"></div>
    <div class="full"><label class="f">${t('openingPayable')}</label><input class="inp" id="o" type="number" step="any" value="${s.opening ?? ''}"></div></div>
    <div class="row" style="margin-top:14px"><button class="btn grow" id="x">${t('cancel')}</button><button class="btn primary grow" id="s">${t('save')}</button></div>`, ({ el, close }) => {
    $('#x', el).onclick = close;
    $('#s', el).onclick = async () => { const name = $('#n', el).value.trim(); if (!name) return toast(t('fillAll'), true); const r = await saveSupplier({ ...s, name, phone: $('#p', el).value.trim(), company: $('#c', el).value.trim(), opening: num($('#o', el).value) }); close(); toast(t('saved')); after && after(r); };
  });
}

function supplierLedger(s, after) {
  const bal = supplierBalance(s.id);
  const rows = [
    ...S.purchases.filter((p) => p.supplierId === s.id).map((p) => ({ d: p.date, k: 'p', p })),
    ...S.spayments.filter((p) => p.supplierId === s.id).map((p) => ({ d: p.date, k: 'y', p })),
  ].sort((a, b) => new Date(b.d) - new Date(a.d));
  modal(`<h2>${esc(s.name)}</h2><div class="mut">${esc(s.phone || '')}</div><div class="stat ${bal > 0 ? 'c4' : 'c2'}" style="margin:10px 0"><div class="l">${t('balance')}</div><div class="v">${M(bal)}</div></div>
    <div class="row"><button class="btn green grow" id="pay">💸 ${t('paySupplier')}</button><button class="btn grow" id="buy">🧾 ${t('newPurchase')}</button><button class="btn" id="ed">✏️</button></div>
    <h3 style="margin:14px 0 4px">${t('ledger')}</h3>
    ${s.opening ? `<div class="li"><div class="grow"><div class="t">${t('openingPayable')}</div></div><b>${M(s.opening)}</b></div>` : ''}
    ${rows.map((r) => r.k === 'p' ? `<div class="li"><div class="grow"><div class="t">🧾 ${esc(r.p.ref || t('purchase'))}</div><div class="s">${fmtDate(r.d)} • ${t('total')} ${M(r.p.total)} • ${r.p.items.length} ${t('items')}</div></div><b class="bad">+${M(r.p.due)}</b></div>`
      : `<div class="li"><div class="grow"><div class="t">💸 ${t('paymentRec')}</div><div class="s">${fmtDate(r.d)} ${fmtTime(r.d)} ${esc(r.p.note || '')}</div></div><b class="ok">−${M(r.p.amount)}</b></div>`).join('') || `<div class="empty">${t('noData')}</div>`}
    <button class="btn block" id="cl" style="margin-top:12px">${t('close')}</button>`, ({ el, close }) => {
    $('#cl', el).onclick = () => { close(); after && after(); };
    $('#ed', el).onclick = () => { close(); supplierForm(s, after); };
    $('#buy', el).onclick = () => { close(); purchaseForm(s.id, after); };
    $('#pay', el).onclick = () => modal(`<h2>${t('paySupplier')}</h2><label class="f">${t('payAmount')}</label><input class="inp" id="am" type="number" step="any" value="${bal > 0 ? bal : ''}"><label class="f">${t('note')}</label><input class="inp" id="nt">
      <div class="row" style="margin-top:14px"><button class="btn grow" id="x">${t('cancel')}</button><button class="btn green grow" id="o">${t('save')}</button></div>`, (m) => {
      $('#x', m.el).onclick = m.close;
      $('#o', m.el).onclick = async () => { const a = num($('#am', m.el).value); if (a <= 0) return; await saveSpayment({ supplierId: s.id, amount: a, date: new Date().toISOString(), dayKey: dayKey(), note: $('#nt', m.el).value.trim() }); m.close(); close(); toast(t('saved')); supplierLedger(s, after); };
    });
  });
}

export function purchaseForm(supplierId, after) {
  const cart = [];
  modal(`<h2>🧾 ${t('newPurchase')}</h2><div class="form2">
    <div><label class="f">${t('supplier')}</label><select class="inp" id="sp"><option value="">—</option>${dsel(S.suppliers, supplierId, (s) => s.name)}</select></div>
    <div><label class="f">${t('invoiceRef')}</label><input class="inp" id="rf"></div></div>
    <div class="row" style="margin-top:8px"><button class="btn grow" id="add">➕ ${t('addItem')}</button><button class="btn" id="nm">💊 ${t('newMedicine')}</button></div>
    <div id="ln" style="margin-top:8px"></div><div id="tt" style="font-weight:800;margin-top:6px"></div>
    <div class="form2"><div><label class="f">${t('paid')}</label><input class="inp" id="pd" type="number" step="any"></div><div class="mut" id="du" style="align-self:end"></div></div>
    <div class="row" style="margin-top:12px"><button class="btn grow" id="x">${t('cancel')}</button><button class="btn primary grow" id="o">${t('save')}</button></div>`, ({ el, close }) => {
    const total = () => cart.reduce((a, l) => a + l.qty * l.cost, 0);
    const draw = () => {
      $('#ln', el).innerHTML = cart.map((l, i) => `<div class="card" style="padding:10px;margin-bottom:8px"><div class="row sp"><b>${esc(l.p.name)}</b><button class="btn sm danger" data-rm="${i}">✕</button></div>
        <div class="form2"><div><label class="f">${t('qty')}</label><input class="inp" data-f="qty:${i}" type="number" value="${l.qty}"></div>
        <div><label class="f">${t('unit')}</label><select class="inp" data-f="unit:${i}"><option value="pcs" ${l.unit === 'pcs' ? 'selected' : ''}>${t('pcsWord')}</option>${per(l.p) > 1 ? `<option value="box" ${l.unit === 'box' ? 'selected' : ''}>${t('boxWord')} (${per(l.p)})</option>` : ''}</select></div>
        <div><label class="f">${t('costPer')} ${l.unit === 'box' ? t('boxWord') : t('pcsWord')}</label><input class="inp" data-f="cost:${i}" type="number" step="any" value="${l.cost}"></div>
        <div><label class="f">${t('expiry')}</label><input class="inp" data-f="exp:${i}" type="date" value="${l.exp}"></div>
        <div class="full"><label class="f">${t('batchNo')}</label><input class="inp" data-f="no:${i}" value="${esc(l.no)}"></div></div></div>`).join('');
      $$('[data-rm]', el).forEach((b) => (b.onclick = () => { cart.splice(+b.dataset.rm, 1); draw(); }));
      $$('[data-f]', el).forEach((inp) => (inp.onchange = () => {
        const [k, i] = inp.dataset.f.split(':'); const l = cart[+i];
        if (k === 'unit') { const old = l.unit; l.unit = inp.value; l.cost = old === l.unit ? l.cost : l.unit === 'box' ? Math.round((l.p.buy || 0) * per(l.p) * 100) / 100 : l.p.buy || 0; draw(); }
        else if (k === 'exp' || k === 'no') l[k] = inp.value; else l[k] = num(inp.value);
        sum();
      }));
      sum();
    };
    const sum = () => { const tt = total(); $('#tt', el).textContent = `${t('total')}: ${M(tt)}`; const pd = $('#pd', el).value === '' ? tt : num($('#pd', el).value); $('#du', el).textContent = `${t('dueAmt')}: ${M(Math.max(0, tt - pd))}`; };
    $('#pd', el).oninput = sum;
    const addP = (p) => { cart.push({ p, qty: 1, unit: per(p) > 1 ? 'box' : 'pcs', cost: per(p) > 1 ? Math.round((p.buy || 0) * per(p) * 100) / 100 : p.buy || 0, exp: '', no: '' }); draw(); };
    $('#add', el).onclick = () => pickIn(addP);
    $('#nm', el).onclick = async () => { const { addMedicineFlow } = await import('./pages1.js'); addMedicineFlow((row) => row && addP(row)); };
    $('#x', el).onclick = close;
    $('#o', el).onclick = async () => {
      if (!cart.length) return toast(t('fillAll'), true);
      const tt = total(), pd = $('#pd', el).value === '' ? tt : Math.min(num($('#pd', el).value), tt), due = Math.max(0, tt - pd);
      const sid = +$('#sp', el).value || null;
      if (due > 0 && !sid) return toast(t('needSupplier'), true);
      for (const l of cart) {
        const pcs = l.qty * (l.unit === 'box' ? per(l.p) : 1);
        l.p.stock = stk(l.p) + pcs;
        l.p.buy = Math.round((l.cost / (l.unit === 'box' ? per(l.p) : 1)) * 100) / 100;
        if (sid) l.p.supplierId = sid;
        if (l.exp) addBatch(l.p, pcs, l.exp, l.no);
        await saveProduct(l.p);
      }
      await savePurchase({ date: new Date().toISOString(), dayKey: dayKey(), supplierId: sid, ref: $('#rf', el).value.trim(), items: cart.map((l) => ({ pid: l.p.id, name: l.p.name, qty: l.qty, unit: l.unit, per: l.unit === 'box' ? per(l.p) : 1, cost: l.cost, exp: l.exp, no: l.no })), total: tt, paid: pd, due });
      close(); toast(t('saved')); after && after();
    };
    draw();
  });
}

function pickIn(cb) {
  modal(`<h2>${t('search')}</h2><input class="inp" id="q" placeholder="${t('search')}"><div id="l" style="margin-top:8px;max-height:50vh;overflow:auto"></div>`, ({ el, close }) => {
    const draw = () => { const q = $('#q', el).value.toLowerCase().trim(); const list = S.products.filter((p) => !q || (p.name + (p.generic || '')).toLowerCase().includes(q)).slice(0, 40);
      $('#l', el).innerHTML = list.map((p) => `<div class="li" data-id="${p.id}"><div class="grow"><div class="t">${esc(p.name)}</div><div class="s">${esc(p.generic || '')}</div></div><b>${stk(p)}</b></div>`).join('') || `<div class="empty">${t('noResult')}</div>`;
      $$('.li', el).forEach((r) => (r.onclick = () => { close(); cb(S.products.find((x) => x.id == r.dataset.id)); })); };
    $('#q', el).oninput = draw; draw(); $('#q', el).focus();
  });
}

/* ================= RETURNS ================= */
const returnedQty = (saleId, pid, unit) => S.returns.filter((r) => r.kind === 'customer' && r.saleId === saleId).reduce((a, r) => a + r.items.filter((i) => i.pid === pid && i.unit === unit).reduce((x, i) => x + i.qty, 0), 0);

export function returnsPage(root) {
  const draw = () => {
    const list = S.returns.slice().reverse();
    $('#rl', root).innerHTML = list.length ? list.map((r) => `<div class="li"><div class="grow"><div class="t">${r.kind === 'customer' ? '↩️ ' + esc(r.invoiceNo || '') + ' ' + esc(r.customerName || '') : r.kind === 'writeoff' ? '🗑 ' + t('writeOff') : '📤 ' + t('supReturn')}</div>
      <div class="s">${fmtDate(r.date)} ${fmtTime(r.date)} • ${r.items.map((i) => esc(i.name) + ' ×' + i.qty).join(', ')}</div></div><b>${M(r.amount || 0)}</b></div>`).join('') : `<div class="empty"><div class="e">↩️</div>${t('noData')}</div>`;
  };
  root.innerHTML = `<div class="card"><div class="row"><button class="btn primary grow" id="cr">↩️ ${t('custReturn')}</button>${isOwner() ? `<button class="btn grow" id="sr">📤 ${t('supReturn')}</button>` : ''}</div></div><div class="card" id="rl"></div>`;
  $('#cr', root).onclick = () => pickSale(draw);
  const sr = $('#sr', root); if (sr) sr.onclick = () => supplierReturn(draw);
  draw();
}

function pickSale(after) {
  modal(`<h2>${t('custReturn')}</h2><input class="inp" id="q" placeholder="${t('invoiceSearch')}"><div id="l" style="margin-top:8px;max-height:52vh;overflow:auto"></div>`, ({ el, close }) => {
    const draw = () => { const q = $('#q', el).value.toLowerCase().trim();
      const list = S.sales.slice().reverse().filter((s) => !q || (s.invoiceNo + ' ' + (s.customerName || '') + ' ' + (s.customerPhone || '')).toLowerCase().includes(q)).slice(0, 30);
      $('#l', el).innerHTML = list.map((s) => `<div class="li" data-id="${s.id}"><div class="grow"><div class="t">${esc(s.invoiceNo)} ${esc(s.customerName || '')}</div><div class="s">${fmtDate(s.date)} ${fmtTime(s.date)}</div></div><b>${M(s.total)}</b></div>`).join('') || `<div class="empty">${t('noResult')}</div>`;
      $$('.li', el).forEach((r) => (r.onclick = () => { close(); returnForm(S.sales.find((x) => x.id == r.dataset.id), after); })); };
    $('#q', el).oninput = draw; draw(); $('#q', el).focus();
  });
}

function returnForm(sale, after) {
  const lines = sale.items.map((i) => ({ i, max: i.qty - returnedQty(sale.id, i.pid, i.unit || 'pcs') })).filter((l) => l.max > 0);
  if (!lines.length) return toast(t('nothingToReturn'), true);
  const hasCust = !!sale.customerId;
  modal(`<h2>↩️ ${esc(sale.invoiceNo)}</h2><div class="mut">${esc(sale.customerName || '')}</div>
    ${lines.map((l, n) => `<div class="li"><div class="grow"><div class="t">${esc(l.i.name)}</div><div class="s">${M(l.i.price)} / ${t(l.i.unit === 'box' ? 'boxWord' : 'pcsWord')} • ${t('max')} ${l.max}</div></div><input class="inp" data-r="${n}" type="number" min="0" max="${l.max}" value="0" style="width:72px"></div>`).join('')}
    <label class="f">${t('refundMode')}</label><div class="seg"><button data-m="cash" class="on">${t('refundCash')}</button>${hasCust ? `<button data-m="due">${t('refundDue')}</button>` : ''}</div>
    <div id="amt" style="font-weight:800;margin-top:8px"></div>
    <div class="row" style="margin-top:12px"><button class="btn grow" id="x">${t('cancel')}</button><button class="btn primary grow" id="o">${t('save')}</button></div>`, ({ el, close }) => {
    let mode = 'cash';
    const amount = () => lines.reduce((a, l, n) => a + Math.min(l.max, num($(`[data-r="${n}"]`, el).value)) * l.i.price, 0);
    const show = () => ($('#amt', el).textContent = `${t('refundAmt')}: ${M(amount())}`);
    $$('[data-r]', el).forEach((i) => (i.oninput = show));
    $$('[data-m]', el).forEach((b) => (b.onclick = () => { mode = b.dataset.m; $$('[data-m]', el).forEach((x) => x.classList.toggle('on', x === b)); }));
    show();
    $('#x', el).onclick = close;
    $('#o', el).onclick = async () => {
      const items = lines.map((l, n) => ({ l, q: Math.min(l.max, Math.floor(num($(`[data-r="${n}"]`, el).value))) })).filter((x) => x.q > 0);
      if (!items.length) return;
      const amt = items.reduce((a, x) => a + x.q * x.l.i.price, 0);
      for (const { l, q } of items) { const p = S.products.find((x) => x.id === l.i.pid); if (p) { p.stock = stk(p) + q * (l.i.per || 1); await saveProduct(p); } }
      await saveReturn({ kind: 'customer', saleId: sale.id, invoiceNo: sale.invoiceNo, customerId: sale.customerId, customerName: sale.customerName, mode, date: new Date().toISOString(), dayKey: dayKey(), amount: amt,
        items: items.map(({ l, q }) => ({ pid: l.i.pid, name: l.i.name, qty: q, unit: l.i.unit || 'pcs', per: l.i.per || 1, price: l.i.price, buy: l.i.buy || 0 })) });
      if (mode === 'due' && sale.customerId) await savePayment({ customerId: sale.customerId, amount: amt, date: new Date().toISOString(), dayKey: dayKey(), note: '↩ ' + sale.invoiceNo, kind: 'return' });
      close(); toast(t('saved')); after();
    };
  });
}

function supplierReturn(after) {
  pickIn((p) => modal(`<h2>📤 ${esc(p.name)}</h2><div class="form2"><div><label class="f">${t('qty')} (${t('pcsWord')})</label><input class="inp" id="q" type="number" value="1"></div>
    <div><label class="f">${t('supplier')}</label><select class="inp" id="sp"><option value="">—</option>${dsel(S.suppliers, p.supplierId, (s) => s.name)}</select></div>
    <div class="full"><label class="f">${t('creditAmt')}</label><input class="inp" id="cr" type="number" step="any" value="0"></div></div>
    <div class="row" style="margin-top:12px"><button class="btn grow" id="x">${t('cancel')}</button><button class="btn primary grow" id="o">${t('save')}</button></div>`, ({ el, close }) => {
    $('#x', el).onclick = close;
    $('#o', el).onclick = async () => {
      const q = Math.min(num($('#q', el).value), stk(p)); if (q <= 0) return;
      const sid = +$('#sp', el).value || null, credit = num($('#cr', el).value);
      p.stock = stk(p) - q; deductBatches(p, q); await saveProduct(p);
      await saveReturn({ kind: 'supplier', date: new Date().toISOString(), dayKey: dayKey(), supplierId: sid, amount: credit, loss: 0, items: [{ pid: p.id, name: p.name, qty: q, unit: 'pcs', per: 1, price: p.buy || 0, buy: p.buy || 0 }] });
      if (sid && credit > 0) await saveSpayment({ supplierId: sid, amount: credit, date: new Date().toISOString(), dayKey: dayKey(), note: '↩ ' + p.name, kind: 'return' });
      close(); toast(t('saved')); after();
    };
  }));
}

/* ================= DAILY CASH CLOSING ================= */
export function dayFigures(day) {
  const sales = S.sales.filter((s) => s.dayKey === day);
  const cashSales = sales.reduce((a, s) => a + (Number(s.paid) || 0), 0);
  const collections = S.payments.filter((p) => p.dayKey === day && p.kind !== 'return').reduce((a, p) => a + p.amount, 0);
  const rets = S.returns.filter((r) => r.dayKey === day);
  const refunds = rets.filter((r) => r.kind === 'customer' && r.mode === 'cash').reduce((a, r) => a + r.amount, 0);
  const buyPaid = S.purchases.filter((p) => p.dayKey === day).reduce((a, p) => a + (Number(p.paid) || 0), 0);
  const supPaid = S.spayments.filter((p) => p.dayKey === day && p.kind !== 'return').reduce((a, p) => a + p.amount, 0);
  const exps = S.expenses.filter((e) => e.dayKey === day);
  const expTotal = exps.reduce((a, e) => a + e.amount, 0);
  const gross = sales.reduce((a, s) => a + s.total - s.items.reduce((x, i) => x + (i.buy || 0) * i.qty, 0), 0);
  const retProfit = rets.filter((r) => r.kind === 'customer').reduce((a, r) => a + r.items.reduce((x, i) => x + (i.price - (i.buy || 0)) * i.qty, 0), 0);
  const losses = rets.filter((r) => r.kind === 'writeoff').reduce((a, r) => a + (r.loss || 0), 0);
  return { sales, cashSales, collections, refunds, buyPaid, supPaid, exps, expTotal, net: gross - retProfit - losses - expTotal, gross, retProfit, losses, total: sales.reduce((a, s) => a + s.total, 0) };
}

export function cashPage(root) {
  let day = dayKey();
  const draw = () => {
    const f = dayFigures(day);
    const prev = S.closings.filter((c) => c.dayKey < day).sort((a, b) => b.dayKey.localeCompare(a.dayKey))[0];
    const saved = S.closings.find((c) => c.dayKey === day);
    const opening = saved ? saved.opening : prev ? prev.counted : 0;
    const row = (l, v, c) => `<div class="row sp" style="padding:6px 0;border-bottom:1px dashed var(--line)"><span>${l}</span><b class="${c || ''}">${M(v)}</b></div>`;
    const expected = opening + f.cashSales + f.collections - f.refunds - f.buyPaid - f.supPaid - f.expTotal;
    $('#cb', root).innerHTML = `<div class="card"><h3>🧮 ${t('cashSummary')}</h3>
      <label class="f">${t('openingCash')}</label><input class="inp" id="op" type="number" step="any" value="${opening}" ${saved ? '' : ''}>
      ${row('+ ' + t('cashSales'), f.cashSales, 'ok')}${row('+ ' + t('dueCollected'), f.collections, 'ok')}${row('− ' + t('refunds'), f.refunds, 'bad')}${row('− ' + t('purchasePaid'), f.buyPaid + f.supPaid, 'bad')}${row('− ' + t('expenses'), f.expTotal, 'bad')}
      <div class="row sp" style="padding:10px 0;font-size:18px"><b>${t('expectedCash')}</b><b id="ex">${M(expected)}</b></div>
      <label class="f">${t('countedCash')}</label><input class="inp" id="ct" type="number" step="any" value="${saved ? saved.counted : ''}">
      <div id="df" style="font-weight:800;margin:8px 0"></div><label class="f">${t('note')}</label><input class="inp" id="nt" value="${esc(saved ? saved.note || '' : '')}">
      <button class="btn primary block" id="sv" style="margin-top:10px">${saved ? t('update') : t('closeDay')}</button></div>
    ${isOwner() ? `<div class="card"><h3>📈 ${t('dayProfit')}</h3>${row(t('total') + ' (' + f.sales.length + ' ' + t('bills') + ')', f.total)}${row(t('grossProfit'), f.gross)}${row('− ' + t('returns'), f.retProfit, 'bad')}${row('− ' + t('lossExpired'), f.losses, 'bad')}${row('− ' + t('expenses'), f.expTotal, 'bad')}<div class="row sp" style="padding-top:10px;font-size:18px"><b>${t('netProfit')}</b><b class="${f.net >= 0 ? 'ok' : 'bad'}">${M(f.net)}</b></div></div>` : ''}
    <div class="card"><div class="row sp"><h3 style="margin:0">💸 ${t('expenses')}</h3><button class="btn sm primary" id="ae">➕</button></div>
      ${f.exps.map((e) => `<div class="li"><div class="grow"><div class="t">${esc(e.title)}</div><div class="s">${esc(e.cat || '')}</div></div><b>${M(e.amount)}</b><button class="btn sm danger" data-de="${e.id}">✕</button></div>`).join('') || `<div class="empty">${t('noData')}</div>`}</div>`;
    const diff = () => { const c = $('#ct', root).value; const op = num($('#op', root).value); const ex = op + f.cashSales + f.collections - f.refunds - f.buyPaid - f.supPaid - f.expTotal; $('#ex', root).textContent = M(ex);
      $('#df', root).innerHTML = c === '' ? '' : `${t('difference')}: <span class="${num(c) - ex === 0 ? 'ok' : 'bad'}">${M(num(c) - ex)}</span>`; return ex; };
    $('#ct', root).oninput = diff; $('#op', root).oninput = diff; diff();
    $('#sv', root).onclick = async () => { const ex = diff(); const c = $('#ct', root).value; if (c === '') return toast(t('fillAll'), true);
      await saveClosing({ ...(saved || {}), dayKey: day, opening: num($('#op', root).value), expected: ex, counted: num(c), diff: num(c) - ex, note: $('#nt', root).value.trim(), date: new Date().toISOString() }); toast(t('saved')); draw(); };
    $('#ae', root).onclick = () => modal(`<h2>${t('addExpense')}</h2><div class="form2"><div class="full"><label class="f">${t('title')}</label><input class="inp" id="ti" placeholder="${t('expEx')}"></div><div><label class="f">${t('amount')}</label><input class="inp" id="am" type="number" step="any"></div><div><label class="f">${t('category')}</label><input class="inp" id="ca"></div></div>
      <div class="row" style="margin-top:12px"><button class="btn grow" id="x">${t('cancel')}</button><button class="btn primary grow" id="o">${t('save')}</button></div>`, (m) => {
      $('#x', m.el).onclick = m.close;
      $('#o', m.el).onclick = async () => { const a = num($('#am', m.el).value), ti = $('#ti', m.el).value.trim(); if (!ti || a <= 0) return toast(t('fillAll'), true); await saveExpense({ title: ti, amount: a, cat: $('#ca', m.el).value.trim(), dayKey: day, date: new Date().toISOString() }); m.close(); draw(); };
    });
    $$('[data-de]', root).forEach((b) => (b.onclick = async () => { if (await confirmBox(t('confirmDelete'))) { await deleteRow('expenses', 'expenses', +b.dataset.de); draw(); } }));
  };
  root.innerHTML = `<div class="card"><label class="f">${t('date')}</label><input class="inp" id="dy" type="date" value="${day}"></div><div id="cb"></div>`;
  $('#dy', root).onchange = (e) => { day = e.target.value || dayKey(); draw(); };
  draw();
}

/* ================= SUBSTITUTES ================= */
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const strengthOf = (s) => (String(s).match(/\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|iu)/i) || [''])[0].replace(/\s+/g, '').toLowerCase();

export async function showSubstitutes(p, onPick) {
  let generic = norm(p.generic);
  try { await loadCatalog(); } catch { /* offline catalog missing */ }
  const cat = catalogRows() || [];
  if (!generic) { const b = norm(p.name).split(' ')[0]; const hit = cat.find((d) => norm(d.r[0]) === b || norm(d.r[0]).startsWith(b)); if (hit) generic = norm(hit.r[3]); }
  const st = strengthOf(p.name);
  const mine = generic ? S.products.filter((x) => x.id !== p.id && norm(x.generic) === generic) : [];
  const score = (x) => (strengthOf(x.name) === st ? 0 : 1);
  const inStock = mine.filter((x) => stk(x) > 0).sort((a, b) => score(a) - score(b) || (a.retail || 0) - (b.retail || 0));
  const others = generic ? cat.filter((d) => norm(d.r[3]) === generic && !S.products.some((x) => norm(x.name).startsWith(norm(d.r[0])))).sort((a, b) => ((strengthOf(a.r[2]) === st ? 0 : 1) - (strengthOf(b.r[2]) === st ? 0 : 1))).slice(0, 12) : [];
  modal(`<h2>🔁 ${t('substitutes')}</h2><div class="mut">${esc(p.name)} ${generic ? '• ' + esc(generic) : ''}</div>
    <h3 style="margin:10px 0 4px">${t('inStock')}</h3>
    ${inStock.map((x) => `<div class="li" data-id="${x.id}"><div class="grow"><div class="t">${esc(x.name)}</div><div class="s">${esc(x.company || '')} • ${t('stockQty')}: ${stk(x)}</div></div><b>${M(x.retail)}</b></div>`).join('') || `<div class="empty">${t('noSubstitute')}</div>`}
    ${others.length ? `<h3 style="margin:12px 0 4px">${t('notInStock')}</h3>${others.map((d) => `<div class="li"><div class="grow"><div class="t">${esc(d.r[0])} <span class="mut">${esc(d.r[1])} ${esc(d.r[2])}</span></div><div class="s">${esc(d.r[4])}</div></div></div>`).join('')}` : ''}
    <button class="btn block" id="cl" style="margin-top:12px">${t('close')}</button>`, ({ el, close }) => {
    $('#cl', el).onclick = close;
    $$('[data-id]', el).forEach((r) => (r.onclick = () => { const x = S.products.find((y) => y.id == r.dataset.id); close(); onPick && onPick(x); }));
  });
}
