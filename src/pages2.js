import { t, getLang } from './i18n.js';
import { S, THEMES, dashPrefs, dayKey, customerBalance, saveShop, saveUI, savePrescription, reloadAfterRestore } from './store.js';
import * as db from './db.js';
import { $, $$, esc, toast, modal, confirmBox, num, fmtDate, fmtTime, download, toCSV, catLabel } from './ui.js';
import { money, a4HTML, printHTML } from './print.js';
import { readPrescription, matchProducts } from './ocr.js';
import { addToCart, cartState, navigate, showInvoice } from './pages1.js';
import { logoutUser } from './license.js';
import { isConfigured } from './firebase-config.js';
import { isNative, scanPrinters, printTestBT } from './btprint.js';
import { saveTextFile } from './files.js';
import { mountStaffSettings } from './staff.js';
import { mountCatalogImport } from './catalogImport.js';

const M = (n) => money(n, S.shop.currency || '৳');

/* =============== PRESCRIPTION =============== */
export function rxPage(root) {
  let matches = [], text = '', file = null, patient = '';
  const drawHist = () => {
    const by = {};
    S.prescriptions.forEach((r) => { const k = r.patientName || '—'; (by[k] = by[k] || []).push(r); });
    $('#hist', root).innerHTML = S.prescriptions.length
      ? Object.entries(by).map(([name, list]) => {
          const tally = {};
          list.forEach((r) => r.items.forEach((i) => (tally[i.name] = (tally[i.name] || 0) + i.qty * (i.per || 1))));
          return `<div class="li"><div class="av">${esc(name[0] || '?').toUpperCase()}</div><div class="grow"><div class="t">${esc(name)} <span class="badge b-mut">${list.length}</span></div>
            <div class="s">${Object.entries(tally).map(([n, q]) => `${esc(n)} ×${q}`).join(', ') || '—'}</div>
            <div class="s">${fmtDate(list[list.length - 1].date)}</div></div></div>`;
        }).join('')
      : `<div class="empty">${t('noData')}</div>`;
  };
  const drawMatches = () => {
    $('#res', root).innerHTML = `
      <label class="f">${t('patientName')}</label><input class="inp" id="pn" value="${esc(patient)}">
      <h3 style="margin-top:12px">${t('rxMatched')} (${matches.length})</h3>
      ${matches.length ? matches.map((m, i) => `<div class="li"><div class="grow"><div class="t">${esc(m.product.name)}</div><div class="s">${t('stockQty')}: ${m.product.stock || 0} • ${M(m.product.retail)}</div></div>
        <input class="inp" data-q="${i}" type="number" value="${m.qty}" style="width:70px"><button class="btn sm danger" data-x="${i}">✕</button></div>`).join('')
        : `<div class="empty">${t('rxNone')}</div>`}
      <div class="row" style="margin-top:10px"><button class="btn" id="addm">➕ ${t('add')}</button><button class="btn primary grow" id="tocart" ${matches.length ? '' : 'disabled'}>🛒 ${t('rxAddCart')}</button></div>
      <h3 style="margin-top:14px">${t('rxText')}</h3><pre class="txt">${esc(text) || '—'}</pre>`;
    const r = $('#res', root);
    $('#pn', r).oninput = (e) => (patient = e.target.value);
    $$('[data-q]', r).forEach((i) => (i.onchange = () => (matches[+i.dataset.q].qty = Math.max(1, num(i.value)))));
    $$('[data-x]', r).forEach((b) => (b.onclick = () => { matches.splice(+b.dataset.x, 1); drawMatches(); }));
    $('#addm', r).onclick = () => pickProduct((p) => { if (!matches.find((m) => m.product.id === p.id)) matches.push({ product: p, score: 1, qty: 1 }); drawMatches(); });
    $('#tocart', r).onclick = async () => {
      matches.forEach((m) => addToCart(m.product, m.qty));
      cartState.patient = patient;
      await savePrescription({ date: new Date().toISOString(), dayKey: dayKey(), patientName: patient, text, items: matches.map((m) => ({ pid: m.product.id, name: m.product.name, qty: m.qty })) });
      toast(t('saved')); navigate('pos');
    };
  };
  root.innerHTML = `<div class="card"><h3>📝 ${t('rxTitle')}</h3><div class="mut" style="margin-bottom:8px">${t('rxFirstTime')}</div>
    <input type="file" id="fl" accept="image/*" capture="environment" class="hide">
    <button class="btn primary block" id="pick">📸 ${t('rxPick')}</button>
    <div id="pv" style="margin-top:10px;text-align:center"></div><div id="pg" class="hide" style="margin-top:10px"><div class="mut" id="pt"></div><div class="prog"><i id="pb"></i></div></div></div>
    <div class="card hide" id="res"></div>
    <div class="card"><h3>${t('rxPatients')}</h3><div id="hist"></div></div>`;
  $('#pick', root).onclick = () => $('#fl', root).click();
  $('#fl', root).onchange = async (e) => {
    file = e.target.files[0]; if (!file) return;
    $('#pv', root).innerHTML = `<img class="rxprev" src="${URL.createObjectURL(file)}">`;
    $('#pg', root).classList.remove('hide'); $('#pt', root).textContent = t('rxReading');
    try {
      text = await readPrescription(file, (st, p) => { $('#pt', root).textContent = `${t('rxReading')} ${Math.round(p * 100)}%`; $('#pb', root).style.width = `${p * 100}%`; });
      matches = matchProducts(text, S.products);
      $('#res', root).classList.remove('hide'); drawMatches();
    } catch (err) { toast(t('rxError') + ': ' + (err.message || ''), true); }
    $('#pg', root).classList.add('hide');
  };
  drawHist();
}

export function pickProduct(cb) {
  modal(`<h2>${t('search')}</h2><input class="inp" id="q" autofocus placeholder="${t('search')}"><div id="l" style="margin-top:8px;max-height:50vh;overflow:auto"></div>`, ({ el, close }) => {
    const draw = () => {
      const q = $('#q', el).value.toLowerCase().trim();
      const list = S.products.filter((p) => !q || (p.name + (p.generic || '')).toLowerCase().includes(q)).slice(0, 40);
      $('#l', el).innerHTML = list.map((p) => `<div class="li" data-id="${p.id}"><div class="grow"><div class="t">${esc(p.name)}</div><div class="s">${esc(p.generic || '')}</div></div><b>${p.stock || 0}</b></div>`).join('') || `<div class="empty">${t('noResult')}</div>`;
      $$('.li', el).forEach((r) => (r.onclick = () => { close(); cb(S.products.find((x) => x.id == r.dataset.id)); }));
    };
    $('#q', el).oninput = draw; draw();
  });
}

/* =============== REPORTS =============== */
export function reportPage(root) {
  let from = dayKey(), to = dayKey(), type = 'all', tab = 'sold';
  const calc = () => {
    const sales = S.sales.filter((s) => s.dayKey >= from && s.dayKey <= to && (type === 'all' || s.type === type));
    const pays = S.payments.filter((p) => p.dayKey >= from && p.dayKey <= to);
    const items = {};
    let profit = 0;
    sales.forEach((s) => {
      s.items.forEach((i) => { const r = (items[i.name] = items[i.name] || { name: i.name, qty: 0, amt: 0 }); r.qty += i.qty * (i.per || 1); r.amt += i.qty * i.price; profit += (i.price - (i.buy || 0)) * i.qty; });
      profit -= s.discount || 0;
    });
    S.returns.filter((x) => x.kind === 'customer' && x.dayKey >= from && x.dayKey <= to).forEach((x) => x.items.forEach((i) => (profit -= (i.price - (i.buy || 0)) * i.qty)));
    const sum = (k) => sales.reduce((a, s) => a + (Number(s[k]) || 0), 0);
    return { sales, pays, items: Object.values(items).sort((a, b) => b.amt - a.amt), total: sum('total'), paid: sum('paid'), due: sum('due'), profit, payIn: pays.reduce((a, p) => a + p.amount, 0) };
  };
  const draw = () => {
    const r = calc();
    const stat = (c, l, v) => `<div class="stat ${c}"><div class="l">${l}</div><div class="v">${v}</div></div>`;
    $('#out', root).innerHTML = `<div class="grid g4">${stat('c1', t('total'), M(r.total))}${stat('c2', t('cashSales'), M(r.paid))}${stat('c4', t('creditSales'), M(r.due))}${stat('c7', t('profit'), M(r.profit))}</div>
      <div class="card" style="margin-top:12px"><div class="row sp"><span>${t('cashReceived')} (${t('cashSales')} + ${t('payments')})</span><b class="ok">${M(r.paid + r.payIn)}</b></div></div>
      <div class="chips"><button class="chip ${tab === 'sold' ? 'on' : ''}" data-tab="sold">${t('soldItems')}</button><button class="chip ${tab === 'inv' ? 'on' : ''}" data-tab="inv">${t('invoices')}</button><button class="chip ${tab === 'stock' ? 'on' : ''}" data-tab="stock">${t('stockReport')}</button></div>
      <div class="card" style="margin-top:10px">${tab === 'sold' ? soldTbl(r) : tab === 'inv' ? invTbl(r) : stockTbl()}</div>`;
    $$('[data-tab]', root).forEach((c) => (c.onclick = () => { tab = c.dataset.tab; draw(); }));
    $$('[data-s]', root).forEach((c) => (c.onclick = () => showInvoice(S.sales.find((x) => x.id == c.dataset.s))));
  };
  const soldTbl = (r) => r.items.length ? `<div class="scroll-x"><table class="tbl"><tr><th>#</th><th>${t('name')}</th><th class="r">${t('qty')}</th><th class="r">${t('amount')}</th></tr>${r.items.map((i, n) => `<tr><td>${n + 1}</td><td>${esc(i.name)}</td><td class="r">${i.qty}</td><td class="r">${M(i.amt)}</td></tr>`).join('')}</table></div>` : `<div class="empty">${t('noData')}</div>`;
  const invTbl = (r) => r.sales.length ? r.sales.slice().reverse().map((s) => `<div class="li" data-s="${s.id}"><div class="grow"><div class="t">${esc(s.invoiceNo)} <span class="badge ${s.type === 'wholesale' ? 'b-ok' : 'b-mut'}">${t(s.type)}</span></div><div class="s">${fmtDate(s.date)} ${fmtTime(s.date)} • ${esc(s.customerName || t('walkIn'))}</div></div><div class="end"><b>${M(s.total)}</b>${s.due > 0 ? `<div class="s bad">${t('dueAmt')} ${M(s.due)}</div>` : `<div class="s ok">${t('cash')}</div>`}</div></div>`).join('') : `<div class="empty">${t('noData')}</div>`;
  const stockTbl = () => `<div class="scroll-x"><table class="tbl"><tr><th>${t('name')}</th><th class="r">${t('stockQty')}</th><th class="r">${t('buyPrice')}</th><th class="r">${t('wholesalePrice')}</th></tr>${S.products.slice().sort((a, b) => a.name.localeCompare(b.name)).map((p) => `<tr><td>${esc(p.name)}</td><td class="r">${p.stock || 0}</td><td class="r">${M(p.buy)}</td><td class="r">${M(p.wholesale)}</td></tr>`).join('')}</table></div>`;

  root.innerHTML = `<div class="card"><div class="form2"><div><label class="f">${t('from')}</label><input class="inp" type="date" id="fr" value="${from}"></div><div><label class="f">${t('to')}</label><input class="inp" type="date" id="to" value="${to}"></div></div>
    <div class="row sp" style="margin-top:10px"><div class="seg"><button data-ty="all" class="on">${t('all')}</button><button data-ty="retail">${t('retail')}</button><button data-ty="wholesale">${t('wholesale')}</button></div>
    <div class="row"><button class="btn sm" id="today">${t('today')}</button><button class="btn sm" id="csv">⬇ CSV</button><button class="btn sm primary" id="prt">🖨</button></div></div></div><div id="out"></div>`;
  $('#fr', root).onchange = (e) => { from = e.target.value; draw(); };
  $('#to', root).onchange = (e) => { to = e.target.value; draw(); };
  $('#today', root).onclick = () => { from = to = dayKey(); $('#fr', root).value = from; $('#to', root).value = to; draw(); };
  $$('[data-ty]', root).forEach((b) => (b.onclick = () => { type = b.dataset.ty; $$('[data-ty]', root).forEach((x) => x.classList.toggle('on', x === b)); draw(); }));
  $('#csv', root).onclick = () => {
    const r = calc();
    saveTextFile(`report-${from}_${to}.csv`, toCSV([['Medicine', 'Qty', 'Amount'], ...r.items.map((i) => [i.name, i.qty, i.amt])]), 'text/csv').then((w) => toast(`${t('savedTo')}: ${w}`)).catch((e) => toast(String(e.message || e), true));
  };
  $('#prt', root).onclick = () => {
    const r = calc();
    const body = `<h1>${esc(S.shop.shopName || '')}</h1><div>${esc(S.shop.address || '')} ${esc(S.shop.phone || '')}</div><h2>${from} → ${to} (${t(type === 'all' ? 'all' : type)})</h2>
      <div class="kv"><div>${t('total')}: <b>${M(r.total)}</b></div><div>${t('cashSales')}: <b>${M(r.paid)}</b></div><div>${t('creditSales')}: <b>${M(r.due)}</b></div><div>${t('profit')}: <b>${M(r.profit)}</b></div></div>
      <h2>${t('soldItems')}</h2><table><tr><th>${t('name')}</th><th class="r">${t('qty')}</th><th class="r">${t('amount')}</th></tr>${r.items.map((i) => `<tr><td>${esc(i.name)}</td><td class="r">${i.qty}</td><td class="r">${M(i.amt)}</td></tr>`).join('')}</table>
      <h2>${t('stockReport')}</h2><table><tr><th>${t('name')}</th><th class="r">${t('stockQty')}</th><th class="r">${t('wholesalePrice')}</th></tr>${S.products.map((p) => `<tr><td>${esc(p.name)}</td><td class="r">${p.stock || 0}</td><td class="r">${M(p.wholesale)}</td></tr>`).join('')}</table>`;
    printHTML(a4HTML('Report', body));
  };
  draw();
}

/* =============== SETTINGS =============== */
export function settingsPage(root, rerender) {
  const sh = S.shop, ui = S.ui;
  root.innerHTML = `
    <div class="card"><h3>🏪 ${t('shopInfo')}</h3><div class="form2">
      <div class="full"><label class="f">${t('shopName')}</label><input class="inp" id="sn" value="${esc(sh.shopName)}"></div>
      <div><label class="f">${t('owner')}</label><input class="inp" id="ow" value="${esc(sh.owner)}"></div>
      <div><label class="f">${t('phone')}</label><input class="inp" id="ph" value="${esc(sh.phone)}"></div>
      <div class="full"><label class="f">${t('address')}</label><input class="inp" id="ad" value="${esc(sh.address)}"></div>
      <div class="full"><label class="f">${t('footer')}</label><input class="inp" id="ft" value="${esc(sh.footer)}"></div>
      <div><label class="f">${t('prefix')}</label><input class="inp" id="pf" value="${esc(sh.prefix)}"></div>
      <div><label class="f">${t('currency')}</label><input class="inp" id="cu" value="${esc(sh.currency)}"></div>
      <div class="full"><label class="f">${t('paper')}</label><div class="seg"><button data-p="58" class="${sh.paper === '58' ? 'on' : ''}">58 mm</button><button data-p="80" class="${sh.paper !== '58' ? 'on' : ''}">80 mm</button></div></div></div>
      <button class="btn primary block" id="sv" style="margin-top:12px">${t('save')}</button></div>
    <div class="card"><h3>🖨 ${t('btPrinter')}</h3>
      ${isNative() ? `<div class="mut" style="font-size:13px;margin-bottom:8px">${t('btHelp')}</div>
        <div class="row sp"><div><div class="mut" style="font-size:12px">${t('btSelected')}</div><b id="btsel">${sh.btAddress ? esc(sh.btName || '') + ' ' + esc(sh.btAddress) : '—'}</b></div>${sh.btAddress ? `<button class="btn sm danger" id="btx">${t('btForget')}</button>` : ''}</div>
        <button class="btn primary block" id="btscan" style="margin-top:10px">🔎 ${t('btScan')}</button><div id="btlist" style="margin-top:6px"></div>
        <label class="f">${t('btAddr')}</label><div class="row"><input class="inp grow" id="btmac" placeholder="AA:BB:CC:DD:EE:FF" value="${esc(sh.btAddress || '')}"><button class="btn" id="btsave">${t('save')}</button></div>
        <div class="row sp" style="margin-top:10px"><span>${t('btCut')}</span><input type="checkbox" id="btcut" ${sh.btCut ? 'checked' : ''} style="width:22px;height:22px"></div>
        <button class="btn green block" id="bttest" style="margin-top:10px" ${sh.btAddress ? '' : 'disabled'}>🖨 ${t('btTest')}</button>`
        : `<div class="mut">${t('btOnlyApp')}</div>`}</div>
    <div class="card"><h3>🎨 ${t('appearance')}</h3>
      <label class="f">${t('language')}</label><div class="seg"><button data-l="bn" class="${ui.lang === 'bn' ? 'on' : ''}">বাংলা</button><button data-l="en" class="${ui.lang === 'en' ? 'on' : ''}">English</button></div>
      <label class="f">${t('theme')}</label><div class="themes">${Object.entries(THEMES).map(([k, [a, b]]) => `<div class="theme-dot ${ui.theme === k ? 'on' : ''}" data-th="${k}" style="background:linear-gradient(135deg,${a},${b})"></div>`).join('')}</div>
      <label class="f">${t('myColors')}</label><div class="row" style="align-items:center"><span class="mut">${t('colorA')}</span><input type="color" id="cA" value="${ui.cA || '#7c3aed'}" style="width:48px;height:36px;border:0;background:none"><span class="mut">${t('colorB')}</span><input type="color" id="cB" value="${ui.cB || '#06b6d4'}" style="width:48px;height:36px;border:0;background:none"><button class="btn sm ${ui.theme === 'custom' ? 'primary' : ''}" id="cUse">✓</button></div>
      <label class="f">${t('textSize')}</label><div class="seg">${[90, 100, 110, 125].map((z) => `<button data-z="${z}" class="${(ui.zoom || 100) === z ? 'on' : ''}">${z}%</button>`).join('')}</div>
      <div class="row sp" style="margin-top:12px"><span>✨ ${t('animations')}</span><input type="checkbox" id="fxo" ${ui.fx !== false ? 'checked' : ''} style="width:22px;height:22px"></div>
      <div class="row sp" style="margin-top:12px"><span>${t('dark')}</span><input type="checkbox" id="dk" ${ui.dark ? 'checked' : ''} style="width:22px;height:22px"></div>
      <div class="row sp" style="margin-top:8px"><span>${t('showProfit')}</span><input type="checkbox" id="sp" ${ui.showProfit ? 'checked' : ''} style="width:22px;height:22px"></div>
      <label class="f">${t('lowDefault')}</label><input class="inp" id="ld" type="number" value="${ui.lowDefault}"></div>
    <div class="card"><h3>🖼️ ${t('logo')}</h3><div class="mut" style="font-size:13px">${t('logoHelp')}</div>
      <div class="row" style="margin-top:8px;align-items:center">${sh.logo ? `<img src="${sh.logo}" style="height:52px;max-width:140px;object-fit:contain;border:1px solid var(--line,#ddd);border-radius:8px;padding:3px;background:#fff">` : ''}<button class="btn grow" id="lgp">${t('logoPick')}</button>${sh.logo ? `<button class="btn danger" id="lgx">${t('logoRemove')}</button>` : ''}</div><input type="file" id="lgf" accept="image/*" class="hide"></div>
    <div class="card"><h3>⭐ ${t('loyalty')}</h3>
      <div class="row sp"><span>${t('loyOn')}</span><input type="checkbox" id="lyo" ${sh.loyOn ? 'checked' : ''} style="width:22px;height:22px"></div>
      <div class="form2"><div><label class="f">${t('loyEarn')}</label><input class="inp" id="lye" type="number" value="${sh.loyEarn || 100}" inputmode="numeric"></div>
      <div><label class="f">${t('loyVal')}</label><input class="inp" id="lyv" type="number" step="any" value="${sh.loyVal || 1}" inputmode="decimal"></div></div></div>
    <div class="card"><h3>🧩 ${t('dashCustom')}</h3><div class="mut" style="font-size:13px">${t('dashHelp')}</div><div id="dsh" style="margin-top:6px"></div>
      <button class="btn block" id="dsr" style="margin-top:8px">${t('resetDash')}</button></div>
    <div class="card" id="staffbox"></div>
    <div class="card" id="catbox"></div>
    <div class="card"><h3>💾 ${t('data')}</h3><div class="row sp" style="margin-bottom:10px"><span>${t('autoBackup')}</span><input type="checkbox" id="ab" ${ui.autoBackup !== false ? 'checked' : ''} style="width:22px;height:22px"></div><div class="row"><button class="btn grow" id="bk">⬇ ${t('backupDo')}</button><button class="btn grow" id="rs">⬆ ${t('restore')}</button></div>
      <input type="file" id="rf" accept="application/json" class="hide"><button class="btn danger block" id="wp" style="margin-top:8px">${t('wipe')}</button></div>
    <div class="card"><h3>🔐 ${t('license')}</h3><div class="mut">${isConfigured() ? t('licenseOk') : t('licenseOpen')}</div>${isConfigured() ? `<button class="btn block" id="lo" style="margin-top:8px">${t('logout')}</button>` : ''}</div>`;
  $('#sv', root).onclick = async () => {
    Object.assign(S.shop, { shopName: $('#sn', root).value.trim(), owner: $('#ow', root).value.trim(), phone: $('#ph', root).value.trim(), address: $('#ad', root).value.trim(), footer: $('#ft', root).value.trim(), prefix: $('#pf', root).value.trim() || 'INV', currency: $('#cu', root).value.trim() || '৳' });
    await saveShop(); toast(t('saved')); rerender();
  };
  if (isNative()) {
    const pick = async (address, name) => { S.shop.btAddress = address.trim().toUpperCase(); S.shop.btName = name || ''; await saveShop(); toast(t('btSaved')); rerender(); };
    $('#btscan', root).onclick = async () => {
      const box = $('#btlist', root); box.innerHTML = `<div class="mut">${t('btScanning')}</div>`;
      try {
        const list = await scanPrinters();
        box.innerHTML = list.length ? list.map((d, i) => `<div class="li" data-i="${i}"><div class="av">🖨</div><div class="grow"><div class="t">${esc(d.name || '—')}</div><div class="s">${esc(d.address)}</div></div></div>`).join('') : `<div class="empty">${t('btNone')}</div>`;
        $$('#btlist .li', root).forEach((li) => (li.onclick = () => pick(list[+li.dataset.i].address, list[+li.dataset.i].name)));
      } catch (e) { box.innerHTML = `<div class="empty">${esc(String(e.message || e))}</div>`; }
    };
    $('#btsave', root).onclick = () => { const v = $('#btmac', root).value.trim(); if (v) pick(v, S.shop.btName); };
    const bx = $('#btx', root); if (bx) bx.onclick = async () => { S.shop.btAddress = ''; S.shop.btName = ''; await saveShop(); rerender(); };
    $('#btcut', root).onchange = async (e) => { S.shop.btCut = e.target.checked; await saveShop(); };
    $('#bttest', root).onclick = async () => { try { await printTestBT(S.shop); toast(t('printed')); } catch (e) { toast(`${t('btFail')}: ${e.message || e}`, true); } };
  }
  $$('[data-p]', root).forEach((b) => (b.onclick = async () => { S.shop.paper = b.dataset.p; await saveShop(); $$('[data-p]', root).forEach((x) => x.classList.toggle('on', x === b)); }));
  $$('[data-l]', root).forEach((b) => (b.onclick = async () => { S.ui.lang = b.dataset.l; await saveUI(); rerender(); }));
  $$('[data-th]', root).forEach((b) => (b.onclick = async () => { S.ui.theme = b.dataset.th; await saveUI(); rerender(); }));
  $('#dk', root).onchange = async (e) => { S.ui.dark = e.target.checked; await saveUI(); };
  $('#sp', root).onchange = async (e) => { S.ui.showProfit = e.target.checked; await saveUI(); };
  $('#ld', root).onchange = async (e) => { S.ui.lowDefault = num(e.target.value) || 10; await saveUI(); };
  $('#fxo', root).onchange = async (e) => { S.ui.fx = e.target.checked; await saveUI(); };
  $('#cUse', root).onclick = async () => { S.ui.cA = $('#cA', root).value; S.ui.cB = $('#cB', root).value; S.ui.theme = 'custom'; await saveUI(); rerender(); };
  $$('[data-z]', root).forEach((b) => (b.onclick = async () => { S.ui.zoom = +b.dataset.z; await saveUI(); rerender(); }));
  $('#lyo', root).onchange = async (e) => { S.shop.loyOn = e.target.checked; await saveShop(); };
  $('#lye', root).onchange = async (e) => { S.shop.loyEarn = Math.max(1, num(e.target.value) || 100); await saveShop(); };
  $('#lyv', root).onchange = async (e) => { S.shop.loyVal = num(e.target.value) || 1; await saveShop(); };
  $('#lgp', root).onclick = () => $('#lgf', root).click();
  $('#lgf', root).onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { S.shop.logo = await shrinkImage(f, 360); await saveShop(); toast(t('saved')); rerender(); } catch (err) { toast(String(err.message || err), true); }
  };
  const lgx = $('#lgx', root); if (lgx) lgx.onclick = async () => { S.shop.logo = ''; await saveShop(); rerender(); };
  const dshDraw = () => {
    const P = dashPrefs();
    const row = (kind, k, i, n) => `<div class="li" style="padding:6px 0"><input type="checkbox" data-dv="${k}" ${P.hide.includes(k) ? '' : 'checked'} style="width:20px;height:20px;margin-right:8px"><div class="grow t">${t('d_' + k)}</div><button class="btn sm" data-mv="${kind}:${k}:-1" ${i === 0 ? 'disabled' : ''}>↑</button><button class="btn sm" data-mv="${kind}:${k}:1" ${i === n - 1 ? 'disabled' : ''}>↓</button></div>`;
    $('#dsh', root).innerHTML = P.stats.map((k, i) => row('stats', k, i, P.stats.length)).join('') + '<hr style="border:0;border-top:1px solid #8883;margin:6px 0">' + P.blocks.map((k, i) => row('blocks', k, i, P.blocks.length)).join('');
    const save = async () => { await saveUI(); dshDraw(); };
    $$('[data-dv]', root).forEach((c) => (c.onchange = () => { const h = new Set(S.ui.dash?.hide || []); c.checked ? h.delete(c.dataset.dv) : h.add(c.dataset.dv); S.ui.dash = { ...dashPrefs(), hide: [...h] }; save(); }));
    $$('[data-mv]', root).forEach((b) => (b.onclick = () => { const [kind, k, d] = b.dataset.mv.split(':'); const p = dashPrefs(); const a = p[kind]; const i = a.indexOf(k); const j = i + +d; [a[i], a[j]] = [a[j], a[i]]; S.ui.dash = p; save(); }));
  };
  dshDraw();
  $('#dsr', root).onclick = async () => { S.ui.dash = null; await saveUI(); dshDraw(); toast(t('done')); };
  mountStaffSettings($('#staffbox', root), rerender);
  mountCatalogImport($('#catbox', root));
  $('#ab', root).onchange = async (e) => { S.ui.autoBackup = e.target.checked; await saveUI(); };
  $('#bk', root).onclick = async () => { try { toast(`${t('savedTo')}: ${await saveTextFile(`pharmacy-backup-${dayKey()}.json`, JSON.stringify(await db.exportAll()), 'application/json')}`); } catch (e) { toast(`${t('saveFail')}: ${e.message || e}`, true); } };
  $('#rs', root).onclick = () => $('#rf', root).click();
  $('#rf', root).onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { await db.importAll(JSON.parse(await f.text())); await reloadAfterRestore(); toast(t('restoreOk')); rerender(); } catch (err) { toast(String(err.message), true); }
  };
  $('#wp', root).onclick = async () => { if (await confirmBox(t('wipeConfirm'))) { await db.wipeData(); await reloadAfterRestore(); toast(t('done')); rerender(); } };
  const lo = $('#lo', root); if (lo) lo.onclick = async () => { await logoutUser(); location.reload(); };
}

/** downscale an image file to a PNG data-URL (max side px) */
async function shrinkImage(file, max) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('image')); i.src = url; });
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(img.naturalWidth * k)); cv.height = Math.max(1, Math.round(img.naturalHeight * k));
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    return cv.toDataURL('image/png');
  } finally { URL.revokeObjectURL(url); }
}
