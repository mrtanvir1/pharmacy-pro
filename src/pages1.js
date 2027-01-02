import { t } from './i18n.js';
import { S, dayKey, customerBalance, totalDue, saveProduct, deleteProduct, findByBarcode, completeSale, customerPoints, dashPrefs, saveCustomer, savePayment, saveShop, saveUI, addBatch, deductBatches, refreshExpiry } from './store.js';
import { salesStats } from './smart.js';
import { $, $$, esc, toast, modal, confirmBox, num, fmtDate, fmtTime, catLabel, CATS, UNITS, bnDigits } from './ui.js';
import { money, receiptHTML, printHTML, receiptText } from './print.js';
import { openScanner } from './scan.js';
import { saveInvoiceFile } from './export.js';
import { A4_STYLES, invoiceA4Doc } from './a4styles.js';
import { isNative, printReceiptBT } from './btprint.js';
import { loadCatalog, searchCatalog, catalogToProduct } from './catalog.js';
import { isOwner, canSeeCost } from './staff.js';
import { showSubstitutes } from './pages3.js';
import { shelfNames, shelfTag } from './shelf.js';
import { kindOf, warningHTML, askCtrl, afterSale } from './care.js';

const cur = () => S.shop.currency || '৳';
const M = (n) => money(n, cur());
const tx2 = (b, e) => (S.ui.lang !== 'en' ? b : e);
const DOSES = ['১+০+১ খাবারের পরে', '১+১+১ খাবারের পরে', '১+০+০ সকালে', '০+০+১ রাতে', '১+১+১ খাবারের আগে', '১ টা প্রয়োজনে (৬ ঘণ্টা পর)', '১ চামচ দিনে ৩ বার'];
export const navigate = (p) => window.__go(p);

export const fmtStock = (p) => {
  const st = Number(p.stock) || 0, pb = Number(p.perBox) || 1;
  if (pb > 1 && st >= pb) return `${Math.floor(st / pb)} ${t('boxWord')}${st % pb ? ' + ' + (st % pb) + ' ' + t('pcsWord') : ''}`;
  return `${st}`;
};
const isExpiring = (p) => p.expiry && new Date(p.expiry) <= new Date(Date.now() + 60 * 864e5);
const isExpired = (p) => p.expiry && new Date(p.expiry) < new Date();
const isLow = (p) => (Number(p.stock) || 0) > 0 && (Number(p.stock) || 0) <= (Number(p.min) || S.ui.lowDefault);
const isOut = (p) => !(Number(p.stock) > 0);

/* =============== DASHBOARD =============== */
import { missingCount as missingN } from './finder.js';
export function dashboard(root) {
  const today = dayKey();
  const ts = S.sales.filter((s) => s.dayKey === today);
  const sum = (k) => ts.reduce((a, s) => a + (Number(s[k]) || 0), 0);
  const profit = ts.reduce((a, s) => a + s.items.reduce((x, i) => x + (i.price - (i.buy || 0)) * i.qty, 0) - (s.discount || 0), 0);
  const low = S.products.filter(isLow).length;
  const out = S.products.filter(isOut).length;
  const exp = S.products.filter((p) => isExpiring(p) && !isOut(p)).length;
  if ((S.ui.dashStyle || 'classic') !== 'classic') {
    import('./dashalt.js').then((m) => m.renderAlt(root, S.ui.dashStyle, { low, out, exp }, {
      go: navigate, add: () => addMedicineFlow(), scan: () => scanToStock(), box: () => import('./livescan.js').then((x) => x.liveScanFlow()),
    }));
    return;
  }
  const stat = (c, l, v, e) => `<div class="stat ${c}"><div class="l">${l}</div><div class="v">${v}</div><div class="e">${e}</div></div>`;
  const P = dashPrefs();
  const lowL = S.products.filter(isLow), outL = S.products.filter(isOut), expL = S.products.filter((p) => isExpiring(p) && !isOut(p));
  const STAT = {
    sale: () => stat('c1', t('todaySale'), M(sum('total')), '💰'),
    cash: () => stat('c2', t('todayCash'), M(sum('paid')), '💵'),
    due: () => stat('c3', t('todayDue'), M(sum('due')), '📒'),
    bills: () => stat('c5', t('bills'), ts.length, '🧾'),
    totdue: () => stat('c4', t('totalDue'), M(totalDue()), '⏳'),
    items: () => stat('c6', t('totalItems'), S.products.length, '💊'),
    stockval: () => (canSeeCost() ? stat('c8', t('stockValue'), M(S.products.reduce((a, p) => a + (p.stock || 0) * (p.buy || 0), 0)), '📦') : stat('c8', t('stockValueSell'), M(S.products.reduce((a, p) => a + (p.stock || 0) * (p.retail || 0), 0)), '🏷️')),
    profit: () => (S.ui.showProfit && canSeeCost() ? stat('c7', t('todayProfit'), M(profit), '📈') : stat('c7', t('lowStock'), low, '⚠️')),
  };
  const BLOCK = {
    quick: () => `<div class="card" style="margin-top:14px"><h3>${t('quickActions')}</h3>
      <div class="qa">
        <button data-go="pos"><span class="e">🛒</span>${t('newSale')}</button>
        <button data-add><span class="e">➕</span>${t('addMedicine')}</button>
        <button data-scan><span class="e">📷</span>${t('scan')}</button>
        <button data-box><span class="e">📦</span>${t('boxScan')}</button>
        <button data-voice><span class="e">🎤</span>${tx2('মুখে বলুন', 'Voice add')}</button>
        <button data-find><span class="e">🔎</span>${tx2('দ্রুত খুঁজুন', 'Quick find')}</button>
        <button data-go="missing"><span class="e">❌</span>${tx2('না-থাকা ওষুধ', 'Not in stock')}${missingN() ? ` <span class="badge b-bad">${missingN()}</span>` : ''}</button>
        <button data-brief><span class="e">🌅</span>${tx2('আজকের ব্রিফ', 'Today brief')}</button>
        <button data-go="rx"><span class="e">📝</span>${t('scanRx')}</button>
      </div></div>`,
    low: () => `<div class="card"><h3>⚠️ ${t('lowStock')} <span class="badge b-warn">${low}</span></h3>${listProducts(lowL.slice(0, 6))}</div>`,
    out: () => `<div class="card"><h3>⛔ ${t('outStock')} <span class="badge b-bad">${out}</span></h3>${listProducts(outL.slice(0, 6))}</div>`,
    exp: () => `<div class="card"><h3>⏰ ${t('expiring')} <span class="badge b-warn">${exp}</span></h3>${listProducts(expL.slice(0, 6), true)}</div>`,
  };
  const on = (k) => !P.hide.includes(k);
  const lists = P.blocks.filter((k) => k !== 'quick' && on(k));
  root.innerHTML = `
    <div class="hero" style="display:flex;align-items:center;gap:14px">${S.shop.logo ? `<img src="${S.shop.logo}" style="height:54px;max-width:120px;object-fit:contain;background:#fff;border-radius:12px;padding:4px">` : ''}<div><h2>${esc(S.shop.shopName || t('appName'))}</h2>
      <p>${esc(S.shop.owner || '')}${S.shop.address ? ' • ' + esc(S.shop.address) : ''}</p></div></div>
    <div class="grid g4">${P.stats.filter(on).map((k) => STAT[k]()).join('')}</div>
    ${on('quick') && P.blocks.indexOf('quick') === 0 ? BLOCK.quick() : ''}
    ${lists.length ? `<div class="grid g3" style="margin-top:14px">${lists.map((k) => BLOCK[k]()).join('')}</div>` : ''}
    ${on('quick') && P.blocks.indexOf('quick') !== 0 ? BLOCK.quick() : ''}`;
  root.querySelectorAll('[data-go]').forEach((b) => (b.onclick = () => navigate(b.dataset.go)));
  const ad = $('[data-add]', root); if (ad) ad.onclick = () => addMedicineFlow();
  const fdb = $('[data-find]', root); if (fdb) fdb.onclick = () => import('./finder.js').then((m) => m.quickFind());
  const brb = $('[data-brief]', root); if (brb) brb.onclick = () => navigate('brief');
  const vcb = $('[data-voice]', root); if (vcb) vcb.onclick = () => import('./voice.js').then((m) => m.voiceFlow());
  const bxb = $('[data-box]', root); if (bxb) bxb.onclick = () => import('./livescan.js').then((m) => m.liveScanFlow());
  const sc = $('[data-scan]', root); if (sc) sc.onclick = () => scanToStock();
}

function listProducts(list, showExp) {
  if (!list.length) return `<div class="empty">${t('noData')}</div>`;
  return list.map((p) => `<div class="li"><div class="grow"><div class="t">${esc(p.name)}</div><div class="s">${showExp ? esc(p.expiry || '') : esc(p.generic || '')}</div></div><div class="end"><b>${p.stock || 0}</b></div></div>`).join('');
}

/* =============== PRODUCT FORM =============== */
export function productForm(p = {}, afterSave) {
  const pbx = Number(p.perBox) || 1, st0 = Number(p.stock) || 0;
  const stBoxes = p._boxes != null ? p._boxes : pbx > 1 ? Math.floor(st0 / pbx) : 0, stLoose = pbx > 1 ? st0 % pbx : st0;
  const sel = (arr, v, tr) => arr.map((x) => `<option value="${x}" ${v === x ? 'selected' : ''}>${tr(x)}</option>`).join('');
  modal(
    `<h2>${p.id ? t('editMedicine') : t('newMedicine')}</h2>
    ${!p.id ? `<div class="fquick"><button class="btn" id="q-box">📦 ${tx2('বক্সের ছবি', 'Box photo')}</button><button class="btn" id="q-voice">🎤 ${tx2('মুখে বলুন', 'Voice')}</button></div>` : ''}
    <div class="fsec"><div class="fh"><span class="fnum">১</span>${tx2('ওষুধের নাম', 'Medicine name')}</div>
      <label class="f">${tx2('নাম লিখুন', 'Name')} *</label><input class="inp" id="f-name" value="${esc(p.name || '')}" placeholder="Napa 500mg"><div class="fhint">${tx2('বক্সের গায়ে যে নাম লেখা আছে সেটাই লিখুন (সাথে mg থাকলে ভালো)', 'Write the name printed on the box (with mg if shown)')}</div>
      <label class="f">${tx2('জেনেরিক নাম (আসল উপাদান)', 'Generic name')}</label><input class="inp" id="f-generic" value="${esc(p.generic || '')}" placeholder="Paracetamol"><div class="fhint">${tx2('না জানলে খালি রাখুন। বিকল্প ওষুধ খুঁজতে এটা কাজে লাগে।', 'Leave empty if unknown. Used to find substitutes.')}</div></div>
    <div class="fsec"><div class="fh"><span class="fnum">২</span>${tx2('দাম', 'Price')}</div>
      ${p.refPrice ? `<div class="fnote">📚 ${tx2('ক্যাটালগে বক্সের দাম ' + p.refPrice + ' (' + esc(p.packSize || '') + ') — সেখান থেকে পিসের দাম বসিয়ে দিয়েছি। নিজের দাম থাকলে বদলে নিন।', 'Catalog box price ' + p.refPrice + ' (' + esc(p.packSize || '') + ') — piece price filled in. Change it if yours differs.')}</div>` : ''}
      <div class="form2"><div><label class="f">${tx2('বিক্রির দাম (১ পিস)', 'Selling price (1 piece)')} *</label><input class="inp" id="f-retail" type="number" step="any" value="${p.retail ?? ''}" inputmode="decimal" placeholder="0"><div class="fhint">${tx2('কাস্টমার ১ পিস কিনলে কত টাকা', 'Price for one piece')}</div></div>
      <div><label class="f">${tx2('কেনা দাম (১ পিস)', 'Buying price (1 piece)')}</label><input class="inp" id="f-buy" type="number" step="any" value="${p.buy ?? ''}" inputmode="decimal" placeholder="0"><div class="fhint">${tx2('লাভ হিসাবের জন্য — না জানলে খালি', 'For profit — optional')}</div></div></div></div>
    <div class="fsec"><div class="fh"><span class="fnum">৩</span>${tx2('এখন কতটা আছে', 'How much is in stock')}</div>
      <div class="form2"><div class="full"><label class="f">${tx2('১ বক্সে / পাতায় কয় পিস?', 'Pieces in one box')}</label><input class="inp" id="f-perbox" type="number" min="1" value="${p.perBox || 1}" inputmode="numeric"><div class="fhint">${tx2('বক্স হিসাবে বেচেন না বা আলাদা পিস হলে ১ রাখুন', 'Keep 1 if you do not sell by box')}</div></div>
      <div><label class="f">${tx2('কয় বক্স আছে?', 'Boxes')}</label><input class="inp" id="f-boxes" type="number" min="0" value="${stBoxes}" inputmode="numeric"></div>
      <div><label class="f">${tx2('খোলা / আলাদা পিস?', 'Loose pieces')}</label><input class="inp" id="f-loose" type="number" min="0" step="any" value="${stLoose}" inputmode="numeric"></div></div>
      <div class="fsum" id="f-sum"></div></div>
    <div class="fsec"><div class="fh"><span class="fnum">৪</span>${tx2('মেয়াদ শেষের তারিখ', 'Expiry date')}</div>
      <input class="inp" id="f-exp" type="date" value="${esc(p.expiry || '')}"><div class="chips" style="margin-top:6px"><span class="mut" style="font-size:12px;align-self:center">${tx2('তাড়াতাড়ি:', 'Quick:')}</span>${[1, 2, 3].map((y) => `<button class="chip" type="button" data-ey="${y}">+${y} ${tx2('বছর', 'yr')}</button>`).join('')}</div><div class="fhint">${tx2('বক্সের গায়ে EXP লেখা থাকে। না জানলে খালি রাখতে পারেন।', 'Printed as EXP on the box. Optional.')}</div></div>
    <div class="fsec"><div class="fh"><span class="fnum">৫</span>📍 ${tx2('কোন তাকে রাখবেন', 'Which shelf')}</div>
      <input class="inp" id="f-shelf" value="${esc(p.shelf || '')}" placeholder="${tx2('যেমন: ক-১', 'e.g. A-1')}">${shelfNames().length ? `<div class="chips" style="margin-top:6px">${shelfNames().map((n) => `<button class="chip" type="button" data-sh="${esc(n)}">${esc(n)}</button>`).join('')}</div>` : ''}<div class="fhint">${tx2('ঠিক না থাকলে খালি রাখুন। পরে "খাত" পেজ থেকে সাজাতে পারবেন।', 'Optional. You can arrange later in the Shelves page.')}</div></div>
    <details class="adv"><summary>⚙️ ${tx2('আরও অপশন (দরকার না হলে ছেড়ে দিন)', 'More options (skip if not needed)')}</summary>
      <div class="form2" style="margin-top:8px">
      <div class="full"><label class="f">${t('barcode')}</label><div class="row"><input class="inp grow" id="f-barcode" value="${esc(p.barcode || '')}" inputmode="numeric"><button class="btn" id="f-scan">📷</button></div></div>
      <div><label class="f">${t('company')}</label><input class="inp" id="f-company" value="${esc(p.company || '')}"></div>
      <div><label class="f">${t('category')}</label><select class="inp" id="f-cat">${sel(CATS, p.category || 'tablet', catLabel)}</select></div>
      <div><label class="f">${t('unit')}</label><select class="inp" id="f-unit">${sel(UNITS, p.unit || 'pcs', t)}</select></div>
      <div><label class="f">${t('wholesalePrice')}</label><input class="inp" id="f-whole" type="number" step="any" value="${p.wholesale ?? ''}"></div>
      <div><label class="f">${t('boxRetail')}</label><input class="inp" id="f-boxr" type="number" step="any" value="${p.boxRetail ?? ''}" placeholder="${t('autoCalc')}"></div>
      <div><label class="f">${t('boxWhole')}</label><input class="inp" id="f-boxw" type="number" step="any" value="${p.boxWhole ?? ''}" placeholder="${t('autoCalc')}"></div>
      <div><label class="f">${tx2('কত কমলে জানাবে (সর্বনিম্ন স্টক)', 'Low-stock alert at')}</label><input class="inp" id="f-min" type="number" value="${p.min ?? ''}" placeholder="${S.ui.lowDefault}"></div>
      <div><label class="f">${t('batchNo')}</label><input class="inp" id="f-batch" value="${esc(p.batchNo || '')}" placeholder="${t('optional')}"></div>
      <div><label class="f">💊 ${tx2('ডোজ (রসিদে ছাপা হবে)', 'Dose (printed on bill)')}</label><input class="inp" id="f-dose" list="doses" value="${esc(p.dose || '')}" placeholder="১+০+১ খাবারের পরে"><datalist id="doses">${DOSES.map((d) => `<option value="${d}">`).join('')}</datalist></div>
      <div><label class="f">🔁 ${tx2('রিফিল (কত দিনে ফুরায়)', 'Refill days')}</label><input class="inp" id="f-refill" type="number" min="0" value="${p.refillDays || ''}" placeholder="${tx2('খালি = রিমাইন্ডার নেই', 'empty = no reminder')}"></div>
      <div><label class="f">⚠️ ${tx2('ধরন', 'Kind')}</label><select class="inp" id="f-kind"><option value="">—</option><option value="ctrl" ${p.kind === 'ctrl' ? 'selected' : ''}>${tx2('নিয়ন্ত্রিত/ঘুমের ওষুধ', 'Controlled drug')}</option><option value="abx" ${p.kind === 'abx' ? 'selected' : ''}>${tx2('অ্যান্টিবায়োটিক', 'Antibiotic')}</option></select></div>
      <div class="full"><label class="f">${t('supplier')}</label><select class="inp" id="f-sup"><option value="">—</option>${S.suppliers.map((s) => `<option value="${s.id}" ${s.id === p.supplierId ? 'selected' : ''}>${esc(s.name)}</option>`).join('')}</select></div>
      </div></details>
    <div class="row" style="margin-top:14px">
      ${p.id ? `<button class="btn danger" id="f-del">🗑</button><button class="btn" id="f-sub">🔁</button>` : ''}
      <button class="btn grow" id="f-cancel">${t('cancel')}</button>
      <button class="btn primary grow" id="f-save">${t('save')}</button>
    </div>`,
    ({ el, close }) => {
      $$('[data-ey]', el).forEach((b) => (b.onclick = () => { const d = new Date(); d.setFullYear(d.getFullYear() + +b.dataset.ey); $('#f-exp', el).value = d.toISOString().slice(0, 10); }));
      $$('[data-sh]', el).forEach((b) => (b.onclick = () => { $('#f-shelf', el).value = b.dataset.sh; }));
      const qb = $('#q-box', el); if (qb) qb.onclick = () => { close(); import('./livescan.js').then((m) => m.liveScanFlow(afterSave)); };
      const qv = $('#q-voice', el); if (qv) qv.onclick = () => { close(); import('./voice.js').then((m) => m.voiceFlow(afterSave)); };
      $('#f-scan', el).onclick = () => openScanner((code) => { $('#f-barcode', el).value = code; const ex = findByBarcode(code); if (ex && ex.id !== p.id) toast(`${ex.name}`, true); });
      const calcSum = () => {
        const pb = Math.max(1, num($('#f-perbox', el).value) || 1);
        const tot = num($('#f-boxes', el).value) * pb + num($('#f-loose', el).value);
        const rp = num($('#f-retail', el).value), bp = num($('#f-buy', el).value);
        $('#f-sum', el).innerHTML = `📦 ${tx2('মোট', 'Total')} <b>${tot}</b> ${tx2('পিস আছে', 'pieces in stock')}` + (pb > 1 && rp ? `<br>💰 ${tx2('১ বক্স বিক্রি করলে', 'One box sells for')} <b>${money(rp * pb, S.shop.currency || '৳')}</b>` : '') + (pb > 1 && bp ? ` • ${tx2('কেনা', 'cost')} ${money(bp * pb, S.shop.currency || '৳')}` : '') + (tot > 0 && rp ? `<br>🧮 ${tx2('সব মিলিয়ে বিক্রি হলে', 'All sold for')} <b>${money(tot * rp, S.shop.currency || '৳')}</b>` : '');
      };
      ['#f-perbox', '#f-boxes', '#f-loose', '#f-retail', '#f-buy'].forEach((i) => ($(i, el).oninput = calcSum));
      calcSum();
      $('#f-cancel', el).onclick = close;
      if (p.id) $('#f-sub', el).onclick = () => { close(); showSubstitutes(p, () => {}); };
      if (p.id) $('#f-del', el).onclick = async () => { if (await confirmBox(t('confirmDelete'))) { await deleteProduct(p.id); close(); toast(t('done')); afterSave && afterSave(); } };
      $('#f-save', el).onclick = async () => {
        const name = $('#f-name', el).value.trim();
        const retail = num($('#f-retail', el).value);
        if (!name) { $('#f-name', el).focus(); return toast(tx2('ওষুধের নাম লিখুন', 'Enter the medicine name'), true); }
        if (!retail) { $('#f-retail', el).focus(); return toast(tx2('বিক্রির দাম লিখুন (১ পিসের)', 'Enter the selling price (per piece)'), true); }
        const row = {
          ...p, refPrice: undefined, packSize: undefined, batchNo: undefined, _boxes: undefined, name, barcode: $('#f-barcode', el).value.trim(), generic: $('#f-generic', el).value.trim(), company: $('#f-company', el).value.trim(),
          category: $('#f-cat', el).value, unit: $('#f-unit', el).value, buy: num($('#f-buy', el).value), retail,
          wholesale: num($('#f-whole', el).value) || retail, perBox: Math.max(1, num($('#f-perbox', el).value) || 1), stock: num($('#f-boxes', el).value) * Math.max(1, num($('#f-perbox', el).value) || 1) + num($('#f-loose', el).value), min: $('#f-min', el).value === '' ? '' : num($('#f-min', el).value), expiry: $('#f-exp', el).value,
        };
        row.boxRetail = $('#f-boxr', el).value === '' ? '' : num($('#f-boxr', el).value);
        row.boxWhole = $('#f-boxw', el).value === '' ? '' : num($('#f-boxw', el).value);
        row.supplierId = +$('#f-sup', el).value || null;
        row.shelf = $('#f-shelf', el).value.trim(); row.dose = $('#f-dose', el).value.trim(); row.refillDays = num($('#f-refill', el).value) || ''; row.kind = $('#f-kind', el).value;
        if (row.shelf) { S.ui.shelves = [...new Set([...(S.ui.shelves || []), row.shelf])]; saveUI(); }
        // expiry lots: extra stock gets the entered expiry; removed stock leaves the earliest lot first
        const delta = (Number(row.stock) || 0) - st0, exp = $('#f-exp', el).value, bno = $('#f-batch', el).value.trim();
        row.batches = (p.batches || []).map((b) => ({ ...b }));
        if (delta > 0 && exp) addBatch(row, delta, exp, bno);
        else if (delta < 0) deductBatches(row, -delta);
        else if (exp && exp !== (p.expiry || '') && row.batches.length) { const b = row.batches.filter((x) => x.qty > 0 && x.exp).sort((a, c) => a.exp.localeCompare(c.exp))[0] || row.batches[0]; b.exp = exp; refreshExpiry(row); }
        if (!row.batches.length) { delete row.batches; row.expiry = exp; } else refreshExpiry(row);
        await saveProduct(row);
        close(); toast(t('saved')); afterSave && afterSave(row);
      };
    }
  );
}

/** Search the built-in Bangladesh catalog; tap to add, or add manually. */
export function addMedicineFlow(afterSave, barcode) {
  modal(`<h2>➕ ${tx2('ওষুধ যোগ করুন', 'Add medicine')}</h2><div class="mut" style="font-size:13px;margin-bottom:8px">${tx2('যেকোনো একটা পদ্ধতি বেছে নিন — সবচেয়ে সহজ হলো ছবি তোলা বা মুখে বলা।', 'Pick any one way — photo or voice are the easiest.')}</div>
    <div class="addtiles">
      <button class="atile big" id="boxs"><span>📦</span><b>${tx2('বক্সের ছবি তুলুন', 'Photo of box')}</b><small>${tx2('নাম, মেয়াদ, দাম নিজে পড়বে — একের পর এক বক্স', 'reads name, expiry, price — box after box')}</small></button>
      <button class="atile" id="vcx"><span>🎤</span><b>${tx2('মুখে বলুন', 'Say it')}</b><small>${tx2('নাম, দাম, কয় বক্স', 'name, price, boxes')}</small></button>
      <button class="atile" id="bcs"><span>📷</span><b>${tx2('বারকোড স্ক্যান', 'Scan barcode')}</b><small>${tx2('বক্সের দাগ স্ক্যান', 'scan the bars')}</small></button>
      <button class="atile" id="mmo"><span>🧾</span><b>${tx2('মেমোর ছবি', 'Supplier memo')}</b><small>${tx2('পুরো মেমো একসাথে', 'whole memo at once')}</small></button>
      <button class="atile" id="man"><span>✍️</span><b>${tx2('নিজে লিখে', 'Type it')}</b><small>${tx2('সহজ ফর্ম', 'simple form')}</small></button>
    </div>
    <div class="fh" style="margin:14px 0 6px"><span class="fnum">🔎</span>${tx2('অথবা নাম লিখে খুঁজুন (৩৬ হাজার+ ওষুধ)', 'Or search by name (36,000+ medicines)')}</div>
    <input class="inp" id="cq" placeholder="${t('catalogSearch')}" autocomplete="off" autocapitalize="off">
    <div id="cl" style="margin-top:8px;max-height:40vh;overflow:auto"><div class="empty">${t('catalogLoading')}</div></div>`, ({ el, close }) => {
    const list = $('#cl', el);
    const draw = () => {
      const q = $('#cq', el).value;
      if (!q.trim()) { list.innerHTML = `<div class="empty"><div class="e">🔎</div>${t('catalogType')}</div>`; return; }
      const rows = searchCatalog(q);
      list.innerHTML = rows.length ? rows.map((r, i) => `<div class="li" data-i="${i}"><div class="grow"><div class="t">${esc(r[0])} <span class="mut" style="font-weight:600">${esc(r[1])} ${esc(r[2])}</span></div>
        <div class="s">${esc(r[3])}</div><div class="s">${esc(r[4])}${r[6] ? ' • ' + t('packLabel') + ': ' + esc(r[6]) : ''}</div></div>
        <div class="end">${r[5] ? `<b>${M(r[5])}</b>` : ''}${(() => { const n = catalogToProduct(r).name.toLowerCase().replace(/\s+/g, ' '); const o = S.products.find((x) => (x.name || '').toLowerCase().replace(/\s+/g, ' ') === n); return o ? `<div class="badge b-ok" style="margin-top:4px">✓ ${tx2('স্টকে আছে', 'in stock')}${o.shelf ? ' • 📍 ' + esc(o.shelf) : ''}</div>` : ''; })()}</div></div>`).join('') : `<div class="empty">${t('noResult')}</div>`;
      $$('.li', list).forEach((li) => (li.onclick = () => { const r = rows[+li.dataset.i]; close(); productForm({ ...catalogToProduct(r), ...(barcode ? { barcode } : {}) }, afterSave); }));
    };
    let timer;
    $('#cq', el).oninput = () => { clearTimeout(timer); timer = setTimeout(draw, 120); };
    $('#cq', el).focus();
    $('#boxs', el).onclick = () => { close(); import('./livescan.js').then((m) => m.liveScanFlow(afterSave)); };
    $('#vcx', el).onclick = () => { close(); import('./voice.js').then((m) => m.voiceFlow(afterSave)); };
    $('#bcs', el).onclick = () => { close(); scanToStock(afterSave); };
    $('#mmo', el).onclick = () => { close(); import('./memo.js').then((m) => m.memoFlow(afterSave)); };
    $('#man', el).onclick = () => { close(); productForm(barcode ? { barcode } : {}, afterSave); };
    loadCatalog().then(draw).catch(() => (list.innerHTML = `<div class="empty">${t('needInternet')}</div>`));
  });
}

/** scan to stock: known barcode → add stock; unknown → new medicine form */
export function scanToStock(afterSave) {
  openScanner((code) => {
    const p = findByBarcode(code);
    if (p) return addStockForm(p, afterSave);
    modal(`<h2>${esc(code)}</h2><div class="mut">${t('notFoundAdd')}</div><div class="row" style="margin-top:14px"><button class="btn grow" id="m">${t('addManual')}</button><button class="btn primary grow" id="c">📚 ${t('fromCatalog')}</button></div>`, ({ el, close }) => {
      $('#m', el).onclick = () => { close(); productForm({ barcode: code }, afterSave); };
      $('#c', el).onclick = () => { close(); addMedicineFlow((row) => afterSave && afterSave(row), code); };
    });
  });
}

export function addStockForm(p, afterSave) {
  modal(`<h2>${esc(p.name)} ${shelfTag(p)}</h2><div class="mut">${t('stockQty')}: <b>${fmtStock(p)}</b> (${p.stock || 0} ${t('pcsWord')})</div>
    <div class="form2"><div><label class="f">${t('boxes')} ${(Number(p.perBox) || 1) > 1 ? '(×' + p.perBox + ')' : ''}</label><input class="inp" id="bx" type="number" min="0" value="0" inputmode="numeric"></div>
    <div><label class="f">${t('loosePcs')}</label><input class="inp" id="q" type="number" value="1" inputmode="numeric"></div>
    <div><label class="f">${t('expiry')}</label><input class="inp" id="ex" type="date"></div><div><label class="f">${t('batchNo')}</label><input class="inp" id="bn"></div></div>
    <div class="row" style="margin-top:14px"><button class="btn grow" id="ed">${t('edit')}</button><button class="btn primary grow" id="ok">${t('addStock')}</button></div>`, ({ el, close }) => {
    $('#q', el).select();
    $('#ed', el).onclick = () => { close(); productForm(p, afterSave); };
    $('#ok', el).onclick = async () => { const add = num($('#q', el).value) + num($('#bx', el).value) * (Number(p.perBox) || 1); p.stock = (Number(p.stock) || 0) + add; if ($('#ex', el).value) addBatch(p, add, $('#ex', el).value, $('#bn', el).value.trim()); await saveProduct(p); close(); toast(t('saved')); afterSave && afterSave(); };
  });
}

/* =============== STOCK PAGE =============== */
export function stockPage(root) {
  let q = '', f = 'all';
  const flash = new Set(window.__flash || []); window.__flash = null;
  if (flash.size) setTimeout(() => { flash.clear(); }, 9000);
  const draw = () => {
    const list = S.products
      .filter((p) => (!q || (p.name + ' ' + (p.generic || '') + ' ' + (p.barcode || '') + ' ' + (p.company || '') + ' ' + (p.shelf || '')).toLowerCase().includes(q)) &&
        (f === 'all' || (f === 'low' && isLow(p)) || (f === 'out' && isOut(p)) || (f === 'exp' && isExpiring(p) && !isOut(p))))
      .sort((a, b) => a.name.localeCompare(b.name));
    $('#plist', root).innerHTML = list.length
      ? list.map((p) => `<div class="li ${flash.has(p.id) ? 'flash' : ''}" data-id="${p.id}"><div class="av">${esc(p.name[0] || '?').toUpperCase()}</div>
        <div class="grow"><div class="t">${esc(p.name)} ${shelfTag(p)}</div><div class="s">${esc(p.generic || '')} ${p.company ? '• ' + esc(p.company) : ''} ${p.expiry ? '• ' + esc(p.expiry) : ''}</div>
        <div class="s">${canSeeCost() ? t('buyPrice') + ' ' + M(p.buy) + ' • ' : ''}${t('retail')} ${M(p.retail)} • ${t('wholesale')} ${M(p.wholesale)}</div></div>
        <div class="end">${flash.has(p.id) ? `<span class="badge b-ok flashb">✓ ${t('addedFlag')}</span>` : ''}<div class="big ${isOut(p) ? 'bad' : isLow(p) ? 'warn' : ''}">${p.stock || 0}</div><div class="s">${t(p.unit || 'pcs')}${(p.perBox || 1) > 1 ? `<br>${fmtStock(p)}` : ''}</div>${isExpired(p) ? `<span class="badge b-bad">EXP</span>` : ''}</div>${isOwner() ? `<button class="btn sm" data-cam="${p.id}" title="${t('tagScan')}">📷</button>` : ''}</div>`).join('')
      : `<div class="empty"><div class="e">💊</div>${t('noResult')}</div>`;
    $$('[data-cam]', root).forEach((b) => (b.onclick = (e) => { e.stopPropagation(); const p = S.products.find((x) => x.id == b.dataset.cam); if (p) import('./tagscan.js').then((m) => m.tagScanFlow(p, draw)); }));
    $$('#plist .li', root).forEach((r) => (r.onclick = () => { const p = S.products.find((x) => x.id == r.dataset.id); if (isOwner()) productForm(p, draw); else showSubstitutes(p, () => {}); }));
  };
  root.innerHTML = `<div class="card">
    <div class="row"><input class="inp grow" id="q" placeholder="${t('search')}"><button class="btn" id="qm" title="voice search">🗣️</button><button class="btn" id="sc">📷</button><button class="btn" id="bxs">📦</button><button class="btn" id="vc">🎤</button><button class="btn" id="mm" title="memo">🧾</button><button class="btn" id="pr" title="price update">💲</button><button class="btn primary" id="ad">📚 ${t('add')}</button></div>
    <div class="chips" style="margin-top:10px">${[['all', 'filterAll'], ['low', 'filterLow'], ['out', 'filterOut'], ['exp', 'filterExp']].map(([k, l]) => `<button class="chip ${f === k ? 'on' : ''}" data-f="${k}">${t(l)}</button>`).join('')}</div></div>
    <div class="card" id="plist"></div>`;
  $('#q', root).oninput = (e) => { q = e.target.value.toLowerCase().trim(); draw(); };
  $('#qm', root).onclick = async () => { try { const { listen } = await import('./voice.js'); const tx = await listen(S.ui.voiceLang || 'bn-BD'); if (tx) { const { matchOwnWord } = await import('./shelf.js'); const p = matchOwnWord(tx.split(/\s+/)[0]); const v = p ? p.name : tx; $('#q', root).value = v; q = v.toLowerCase(); draw(); } } catch (e) { toast(String(e.message || e), true); } };
  if (isOwner()) { $('#ad', root).onclick = () => addMedicineFlow(draw); $('#sc', root).onclick = () => scanToStock(draw); $('#bxs', root).onclick = () => import('./livescan.js').then((m) => m.liveScanFlow(draw)); $('#mm', root).onclick = () => import('./memo.js').then((m) => m.memoFlow(draw)); $('#vc', root).onclick = () => import('./voice.js').then((m) => m.voiceFlow(draw)); $('#pr', root).onclick = () => import('./priceupdate.js').then((m) => m.priceUpdateFlow(draw)); } else { $('#vc', root).remove(); $('#mm', root).remove(); $('#pr', root).remove(); $('#ad', root).remove(); $('#sc', root).remove(); $('#bxs', root).remove(); }
  $$('.chip', root).forEach((c) => (c.onclick = () => { f = c.dataset.f; $$('.chip', root).forEach((x) => x.classList.toggle('on', x === c)); draw(); }));
  draw();
}

/* =============== POS (sell) =============== */
export const cartState = { items: [], type: 'retail', customerId: null, patient: '', discount: '', pct: '', redeem: '', paid: '', walkName: '', walkPhone: '' };
const R2 = (n) => Math.round(n * 100) / 100;
const perOf = (p) => Math.max(1, Number(p.perBox) || 1);
/** price of ONE selling unit ('pcs' or 'box') for the current sale type */
export function unitPrice(p, type, unit) {
  const base = type === 'wholesale' ? p.wholesale || p.retail || 0 : p.retail || 0;
  if (unit === 'box') { const bx = Number(type === 'wholesale' ? p.boxWhole || p.boxRetail : p.boxRetail); if (bx > 0) return bx; }
  return unit === 'box' ? R2(base * perOf(p)) : base;
}
const piecesInCart = (pid, skip) => cartState.items.reduce((a, i) => (i.pid === pid && i !== skip ? a + i.qty * i.per : a), 0);

export function addToCart(p, qty = 1, unit = 'pcs') {
  if (unit === 'box' && perOf(p) <= 1) unit = 'pcs';
  const per = unit === 'box' ? perOf(p) : 1;
  const ex = cartState.items.find((i) => i.pid === p.id && i.unit === unit);
  const have = Number(p.stock) || 0;
  const wantPieces = piecesInCart(p.id) + qty * per;
  if (have <= 0) { toast(`${p.name}: ${t('outOfStock')}`, true); import('./finder.js').then((m) => m.logWanted(p.name, p.id)); return false; }
  if (wantPieces > have) { toast(`${p.name}: ${t('onlyLeft')} ${fmtStock(p)}`, true); return false; }
  if (ex) ex.qty += qty;
  else cartState.items.push({ pid: p.id, name: p.name, qty, unit, per, price: unitPrice(p, cartState.type, unit), buy: p.buy || 0, dose: p.dose || '', kind: kindOf(p) });
  return true;
}

export function posPage(root) {
  const C = cartState;
  let q = '';
  const customer = () => S.customers.find((c) => c.id === C.customerId) || null;
  const totals = () => {
    const sub = C.items.reduce((a, i) => a + i.qty * i.price, 0);
    const cu = customer();
    const pct = C.pct === '' || C.pct == null ? (cu && cu.discPct) || 0 : num(C.pct);
    const pBal = S.shop.loyOn && cu ? Math.max(0, customerPoints(cu.id)) : 0;
    const rp = Math.min(Math.floor(num(C.redeem)), pBal);
    const pv = rp * (num(S.shop.loyVal) || 1);
    const disc = Math.min(num(C.discount) + (sub * pct) / 100 + pv, sub);
    return { sub, disc, total: sub - disc, pct, pBal, rp };
  };
  const drawFav = () => {
    const el = $('#fav', root); if (!el) return;
    const { sold } = salesStats(60);
    const top = S.products.filter((p) => sold.get(p.id) && Number(p.stock) > 0).sort((a, b) => sold.get(b.id) - sold.get(a.id)).slice(0, 8);
    el.innerHTML = top.length && !q ? `<div class="mut" style="font-size:12px;margin-bottom:4px">⭐ ${tx2('বেশি বিক্রি — এক ট্যাপে যোগ', 'Top sellers — one tap')}</div><div class="chips">${top.map((p) => `<button class="chip" data-fav="${p.id}">${esc(p.name.replace(/\s*\d.*$/, ''))}</button>`).join('')}</div>` : '';
    $$('[data-fav]', el).forEach((b) => (b.onclick = () => { const p = S.products.find((x) => x.id == b.dataset.fav); if (addToCart(p, 1, 'pcs')) drawCart(); }));
  };
  const drawProducts = () => {
    drawFav();
    const list = S.products.filter((p) => !q || (p.name + ' ' + (p.generic || '') + ' ' + (p.barcode || '') + ' ' + (p.shelf || '')).toLowerCase().includes(q)).sort((a, b) => a.name.localeCompare(b.name)).slice(0, 60);
    $('#pg', root).innerHTML = list.length ? list.map((p) => `<button class="pcard" data-id="${p.id}"><div class="n">${esc(p.name)}</div><div class="g">${esc(p.generic || '')}</div>${p.shelf ? `<div class="g">📍 ${esc(p.shelf)}</div>` : ''}
      <div class="p">${M(unitPrice(p, C.type, 'pcs'))}<small> /${t('pcs')}</small></div>${perOf(p) > 1 ? `<div class="p" style="font-size:.85em">${M(unitPrice(p, C.type, 'box'))}<small> /${t('box')}</small></div>` : ''}<div class="st ${isOut(p) ? 'bad' : isLow(p) ? 'warn' : 'mut'}">${t('stockQty')}: ${fmtStock(p)}</div>${perOf(p) > 1 ? `<span class="btn sm" data-box="${p.id}" style="margin-top:6px">${t('addBox')}</span>` : ''}</button>`).join('') : `<div class="empty">${t('noResult')}${q ? `<div style="margin-top:8px"><button class="btn sm" id="nf">❌ ${tx2('স্টকে নেই — চাহিদায় লিখুন', 'Not in stock — note demand')}</button></div>` : ''}</div>`;
    const nf = $('#nf', root); if (nf) nf.onclick = async () => { const m = await import('./finder.js'); await m.logWanted(q); toast('📝 ' + tx2('লেখা হয়েছে', 'Noted')); };
    $$('#pg .pcard', root).forEach((b) => (b.onclick = (e) => {
      const p = S.products.find((x) => x.id == b.dataset.id);
      const unit = e.target.closest('[data-box]') ? 'box' : 'pcs';
      if (!(Number(p.stock) > 0)) return showSubstitutes(p, (x) => { if (addToCart(x, 1, 'pcs')) drawCart(); });
      if (addToCart(p, 1, unit)) { drawCart(); import('./fx.js').then((m) => m.flyTo(b, $('#cart', root), unit === 'box' ? '📦' : '💊')); }
    }));
  };
  const drawCart = () => {
    const { sub, disc, total, pct, pBal, rp } = totals();
    const paidVal = C.paid === '' ? total : num(C.paid);
    const due = Math.max(0, total - paidVal);
    const cust = customer();
    $('#cart', root).innerHTML = `
      ${C.items.length ? C.items.map((i, idx) => `<div class="cartrow"><div class="row sp"><span class="nm">${esc(i.name)}</span><button class="btn sm danger" data-rm="${idx}">✕</button></div>
        ${(() => { const p = S.products.find((x) => x.id === i.pid); return p && perOf(p) > 1 ? `<div class="row" style="margin-top:6px"><div class="seg"><button data-u="${idx}:pcs" class="${i.unit === 'pcs' ? 'on' : ''}">${t('pcs')}</button><button data-u="${idx}:box" class="${i.unit === 'box' ? 'on' : ''}">${t('box')} (${perOf(p)})</button></div></div><div class="mut" style="font-size:.8em;margin-top:4px">${t('perBoxPrice')}: ${M(unitPrice(p, C.type, 'box'))} • ${t('perPcsPrice')}: ${M(unitPrice(p, C.type, 'pcs'))}</div>` : ''; })()}
        <input class="inp" data-dose="${idx}" value="${esc(i.dose || '')}" placeholder="💊 ${tx2('ডোজ (রসিদে ছাপা হবে)', 'Dose (printed on bill)')}" style="margin-top:6px;font-size:13px">
        <div class="row sp" style="margin-top:6px"><div class="qty"><button data-m="${idx}">−</button><input data-q="${idx}" type="number" value="${i.qty}" inputmode="numeric"><button data-p="${idx}">+</button></div>
        <span>${t(i.unit === 'box' ? 'box' : 'pcs')} ×</span><input class="inp price-in" data-pr="${idx}" type="number" step="any" value="${i.price}"><b>${M(i.qty * i.price)}</b></div></div>`).join('') : `<div class="empty"><div class="e">🛒</div>${t('emptyCart')}</div>`}
      ${warningHTML(C.items)}
      <div class="totals" style="margin-top:10px">
        <div class="tr"><span>${t('subtotal')}</span><b>${M(sub)}</b></div>
        <div class="tr"><span>${t('discount')}</span><input class="inp price-in" id="disc" type="number" step="any" value="${C.discount}" placeholder="0"></div>
        ${cust ? `<div class="tr"><span>${t('pctDisc')}</span><input class="inp price-in" id="pct" type="number" step="any" value="${C.pct === '' ? (pct || '') : C.pct}" placeholder="0"></div>` : ''}
        ${cust && S.shop.loyOn ? `<div class="tr"><span>⭐ ${t('usePoints')} <small class="mut">(${pBal} ${t('availPoints')})</small></span><input class="inp price-in" id="rdm" type="number" min="0" max="${pBal}" value="${C.redeem}" placeholder="0"></div>` : ''}
        <div class="tr grand"><span>${t('total')}</span><span>${M(total)}</span></div>
        <div class="tr"><span>${t('paid')}</span><input class="inp price-in" id="paid" type="number" step="any" value="${C.paid}" placeholder="${total}"></div>
        <div class="tr"><span>${t('dueAmt')}</span><b class="${due > 0 ? 'bad' : ''}">${M(due)}</b></div></div>
      <label class="f">${t('customer')} ${due > 0 ? '*' : ''}</label>
      <div class="row"><select class="inp grow" id="cust"><option value="">${t('walkIn')}</option>${S.customers.map((c) => `<option value="${c.id}" ${cust && cust.id === c.id ? 'selected' : ''}>${esc(c.name)}${c.phone ? ' • ' + esc(c.phone) : ''}</option>`).join('')}</select><button class="btn" id="nc">➕</button></div>
      ${cust ? '' : `<div class="form2" style="margin-top:8px"><input class="inp" id="wn" placeholder="${t('walkNamePh')}" value="${esc(C.walkName)}"><input class="inp" id="wp" type="tel" inputmode="tel" placeholder="${t('walkPhonePh')}" value="${esc(C.walkPhone)}"></div>`}
      <input class="inp" id="pat" style="margin-top:8px" placeholder="${t('patient')}" value="${esc(C.patient)}">
      <div class="row" style="margin-top:12px"><button class="btn danger" id="clr">${t('clear')}</button><button class="btn green grow" id="fin" ${C.items.length ? '' : 'disabled'}>✔ ${t('completeBill')}</button></div>
      <button class="btn primary block" id="finp" style="margin-top:8px" ${C.items.length ? '' : 'disabled'}>🖨 ${t('completePrint')}</button>`;
    const c = $('#cart', root);
    $$('[data-rm]', c).forEach((b) => (b.onclick = () => { C.items.splice(+b.dataset.rm, 1); drawCart(); }));
    $$('[data-m]', c).forEach((b) => (b.onclick = () => { const i = C.items[+b.dataset.m]; i.qty = Math.max(1, i.qty - 1); drawCart(); }));
    $$('[data-p]', c).forEach((b) => (b.onclick = () => { const i = C.items[+b.dataset.p]; const p = S.products.find((x) => x.id === i.pid); if (p && piecesInCart(i.pid) + i.per > (p.stock || 0)) return toast(`${t('onlyLeft')} ${fmtStock(p)}`, true); i.qty += 1; drawCart(); }));
    $$('[data-q]', c).forEach((b) => (b.onchange = () => { const i = C.items[+b.dataset.q]; const p = S.products.find((x) => x.id === i.pid); let v = Math.max(1, Math.floor(num(b.value))); if (p) { const room = Math.floor(((p.stock || 0) - piecesInCart(i.pid, i)) / i.per); if (v > room) { toast(`${t('onlyLeft')} ${fmtStock(p)}`, true); v = Math.max(1, room); } } i.qty = v; drawCart(); }));
    $$('[data-u]', c).forEach((b) => (b.onclick = () => {
      const [idx, unit] = b.dataset.u.split(':'); const i = C.items[+idx]; const p = S.products.find((x) => x.id === i.pid);
      if (!p || i.unit === unit) return;
      const other = C.items.find((x) => x !== i && x.pid === i.pid && x.unit === unit);
      i.unit = unit; i.per = unit === 'box' ? perOf(p) : 1; i.price = unitPrice(p, C.type, unit);
      if (other) { other.qty += i.qty; C.items.splice(+idx, 1); }
      const left = (p.stock || 0) - piecesInCart(i.pid, other || i);
      const target = other || i;
      const maxQ = Math.max(1, Math.floor(left / target.per));
      if (target.qty > maxQ) { target.qty = maxQ; toast(`${t('onlyLeft')} ${fmtStock(p)}`, true); }
      drawCart();
    }));
    $$('[data-dose]', c).forEach((b) => (b.oninput = () => { C.items[+b.dataset.dose].dose = b.value; }));
    $$('[data-pr]', c).forEach((b) => (b.onchange = () => { C.items[+b.dataset.pr].price = num(b.value); drawCart(); }));
    const dEl = $('#disc', c); if (dEl) dEl.onchange = () => { C.discount = dEl.value; drawCart(); };
    const pcEl = $('#pct', c); if (pcEl) pcEl.onchange = () => { C.pct = pcEl.value; drawCart(); };
    const rdEl = $('#rdm', c); if (rdEl) rdEl.onchange = () => { C.redeem = rdEl.value; drawCart(); };
    const pEl = $('#paid', c); if (pEl) pEl.onchange = () => { C.paid = pEl.value; drawCart(); };
    $('#cust', c).onchange = (e) => { C.customerId = e.target.value ? Number(e.target.value) : null; C.pct = ''; C.redeem = ''; drawCart(); };
    $('#pat', c).oninput = (e) => (C.patient = e.target.value);
    const wn = $('#wn', c); if (wn) wn.oninput = () => (C.walkName = wn.value);
    const wp = $('#wp', c); if (wp) wp.oninput = () => (C.walkPhone = wp.value);
    $('#nc', c).onclick = () => customerForm({}, (row) => { C.customerId = row.id; drawCart(); });
    $('#clr', c).onclick = () => { Object.assign(C, { items: [], customerId: null, patient: '', discount: '', pct: '', redeem: '', paid: '', walkName: '', walkPhone: '' }); drawCart(); };
    const finish = async (print) => {
      try {
        const ctrl = await askCtrl(C.items, C.patient); if (ctrl === false) return;
        const sale = await completeSale({ items: C.items, type: C.type, customer: customer(), patientName: C.patient, discount: disc, redeem: rp, paid: C.paid, walkName: C.walkName, walkPhone: C.walkPhone, ctrl });
        Object.assign(C, { items: [], customerId: null, patient: '', discount: '', pct: '', redeem: '', paid: '', walkName: '', walkPhone: '' });
        drawCart(); drawProducts();
        toast(t('saved')); afterSale(sale);
        showInvoice(sale, print);
      } catch (e) { toast(e.message === 'needCustomer' ? t('selectCustomer') : String(e.message), true); }
    };
    $('#fin', c).onclick = () => finish(false);
    $('#finp', c).onclick = () => finish(true);
  };
  root.innerHTML = `<div class="pos"><div>
      <div class="card"><div class="row sp"><div class="seg"><button data-t="retail" class="${C.type === 'retail' ? 'on' : ''}">${t('retail')}</button><button data-t="wholesale" class="${C.type === 'wholesale' ? 'on' : ''}">${t('wholesale')}</button></div><button class="btn primary" id="sc">📷 ${t('scan')}</button></div>
      <div class="row" style="margin-top:10px"><input class="inp grow" id="q" placeholder="${t('search')}"><button class="btn" id="pmic" title="voice">🎤</button><button class="btn" id="rep">↻ ${tx2('আগের বিল', 'Repeat')}</button></div></div>
      <div class="card"><div id="fav" class="favrow"></div><div class="pgrid" id="pg"></div></div></div>
      <div class="card cartcard"><h3>🧾 ${t('cart')}</h3><div id="cart"></div></div></div>`;
  $$('[data-t]', root).forEach((b) => (b.onclick = () => {
    C.type = b.dataset.t;
    C.items.forEach((i) => { const p = S.products.find((x) => x.id === i.pid); if (p) i.price = unitPrice(p, C.type, i.unit); });
    $$('[data-t]', root).forEach((x) => x.classList.toggle('on', x === b)); drawProducts(); drawCart();
  }));
  $('#q', root).oninput = (e) => { q = e.target.value.toLowerCase().trim(); drawProducts(); };
  $('#q', root).onkeydown = (e) => {
    if (e.key !== 'Enter') return;
    const p = findByBarcode(e.target.value.trim());
    if (p) { addToCart(p); e.target.value = ''; q = ''; drawProducts(); drawCart(); }
  };
  $('#sc', root).onclick = () => openScanner((code, api) => {
    const p = findByBarcode(code);
    if (p) { if (addToCart(p)) { drawCart(); api.flash(`✔ ${p.name}`); } }
    else { api.flash(t('noResult')); toast(`${code}: ${t('noResult')}`, true); }
  }, { continuous: true });
  $('#pmic', root).onclick = () => import('./voice.js').then((m) => m.voiceSell((p, qty, unit) => addToCart(p, qty, unit), () => { drawCart(); drawProducts(); }));
  $('#rep', root).onclick = () => {
    const cu = customer();
    const list = S.sales.filter((s) => !cu || s.customerId === cu.id).slice(-8).reverse();
    if (!list.length) return toast(t('noData'), true);
    modal(`<h2>↻ ${tx2('কোন বিল আবার তুলবেন?', 'Repeat which bill?')}</h2>${list.map((s, i) => `<div class="li" data-i="${i}" style="cursor:pointer"><div class="grow"><div class="t">${esc(s.customerName || t('walkIn'))} • ${M(s.total)}</div><div class="s">${fmtDate(s.date)} • ${s.items.map((x) => esc(x.name)).join(', ').slice(0, 90)}</div></div><span>›</span></div>`).join('')}`, ({ el, close }) => {
      $$('[data-i]', el).forEach((r) => (r.onclick = () => { const s = list[+r.dataset.i]; let n = 0; if (s.customerId && !C.customerId) C.customerId = s.customerId; s.items.forEach((it) => { const p = S.products.find((x) => x.id === it.pid); if (p && addToCart(p, it.qty, it.unit || 'pcs')) n++; }); close(); drawCart(); toast(`${n}/${s.items.length} ${tx2('টি ওষুধ উঠেছে', 'items added')}`); }));
    });
  };
  drawProducts(); drawCart();
}

/* =============== INVOICE VIEW =============== */
export function showInvoice(sale, autoPrint) {
  const thermal = receiptHTML(sale, S.shop, S.shop.paper);
  let mode = autoPrint ? 'thermal' : (S.shop.invView || 'thermal'); // 'thermal' | 'a4'
  let style = S.shop.a4Style || 'emerald';
  modal(`<h2>${t('invoice')} ${esc(sale.invoiceNo)}</h2>
    <div class="seg" style="margin-bottom:8px"><button data-v="thermal">🧾 ${S.shop.paper === '58' ? '58' : '80'} mm</button><button data-v="a4">📄 A4</button></div>
    <div id="styles" class="chips" style="margin-bottom:8px"></div>
    <div id="pvw" style="width:100%;height:46vh;border:1px solid var(--line);border-radius:12px;background:#fff;overflow:auto;position:relative"><iframe id="pv" style="border:0;background:#fff"></iframe></div>
    <div class="row" style="margin-top:12px;flex-wrap:wrap"><button class="btn grow" id="pdf">📄 ${t('savePdf')} (A4)</button><button class="btn grow" id="png">🖼 ${t('savePng')} (A4)</button></div>
    <div class="row" style="margin-top:8px"><button class="btn grow" id="cl">${t('close')}</button><button class="btn" id="sh">${t('share')}</button><button class="btn primary grow" id="pr">🖨 ${t('printInvoice')}</button></div>`, ({ el, close }) => {
    const fr = $('#pv', el), box = $('#pvw', el);
    const draw = () => {
      $$('[data-v]', el).forEach((x) => x.classList.toggle('on', x.dataset.v === mode));
      $('#styles', el).style.display = mode === 'a4' ? '' : 'none';
      $('#styles', el).innerHTML = A4_STYLES.map((st) => `<button class="chip ${st.id === style ? 'on' : ''}" data-st="${st.id}"><span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:linear-gradient(135deg,${st.a},${st.b});margin-right:5px"></span>${st.name}</button>`).join('');
      $$('[data-st]', el).forEach((b) => (b.onclick = async () => { style = b.dataset.st; S.shop.a4Style = style; await saveShop(); draw(); }));
      if (mode === 'a4') {
        const k = Math.min(1, (box.clientWidth - 2) / 794);
        fr.style.cssText = `border:0;background:#fff;width:794px;height:1123px;transform:scale(${k});transform-origin:0 0`;
        box.style.height = Math.min(window.innerHeight * 0.5, 1123 * k) + 'px';
        fr.srcdoc = invoiceA4Doc(sale, S.shop, style);
      } else {
        fr.style.cssText = 'border:0;background:#fff;width:100%;height:100%';
        box.style.height = '46vh';
        fr.srcdoc = thermal;
      }
    };
    $$('[data-v]', el).forEach((b) => (b.onclick = async () => { mode = b.dataset.v; S.shop.invView = mode; await saveShop(); draw(); }));
    draw();
    $('#cl', el).onclick = close;
    ['pdf', 'png'].forEach((k) => ($('#' + k, el).onclick = async () => {
      try { toast(t('preparing')); const where = await saveInvoiceFile(sale, S.shop, k, style); toast(`${t('savedTo')}: ${where}`); }
      catch (e) { toast(`${t('saveFail')}: ${e.message || e}`, true); }
    }));
    $('#pr', el).onclick = async () => {
      if (mode === 'a4') { try { await printHTML(invoiceA4Doc(sale, S.shop, style)); } catch (e) { toast(String(e.message || e), true); } return; }
      if (isNative() && S.shop.btAddress) {
        try { toast(t('rxReading')); await printReceiptBT(sale, S.shop); toast(t('printed')); return; }
        catch (e) { toast(`${t('btFail')}: ${e.message || e}. ${t('btFallback')}`, true); }
      }
      try { await printHTML(thermal); } catch (e) { toast(String(e.message || e), true); }
    };
    $('#sh', el).onclick = async () => { const txt = receiptText(sale, S.shop); if (navigator.share) { try { await navigator.share({ text: txt }); } catch {} } else { await navigator.clipboard?.writeText(txt); toast(t('done')); } };
    if (autoPrint) setTimeout(() => $('#pr', el).click(), 400);
  });
}

/* =============== CUSTOMERS / DUE =============== */
export function customerForm(c = {}, after) {
  modal(`<h2>${c.id ? t('edit') : t('newCustomer')}</h2><div class="form2">
    <div class="full"><label class="f">${t('name')} *</label><input class="inp" id="n" value="${esc(c.name || '')}"></div>
    <div><label class="f">${t('phone')}</label><input class="inp" id="p" value="${esc(c.phone || '')}" inputmode="tel"></div>
    <div><label class="f">${t('type')}</label><select class="inp" id="ty"><option value="retail" ${c.type !== 'wholesale' ? 'selected' : ''}>${t('retail')}</option><option value="wholesale" ${c.type === 'wholesale' ? 'selected' : ''}>${t('wholesale')}</option></select></div>
    <div class="full"><label class="f">${t('address')}</label><input class="inp" id="a" value="${esc(c.address || '')}"></div>
    <div class="full"><label class="f">${t('custDisc')}</label><input class="inp" id="dp" type="number" step="any" value="${c.discPct ?? ''}" inputmode="decimal"></div>
    <div class="full"><label class="f">🎂 ${tx2('জন্মদিন', 'Birthday')}</label><input class="inp" id="bd" type="date" value="${esc(c.birthday || '')}"></div>
    <div class="full"><label class="f">${t('openingDue')}</label><input class="inp" id="o" type="number" step="any" value="${c.opening ?? ''}"></div></div>
    <div class="row" style="margin-top:14px">${c.id ? `<button class="btn danger" id="dl">🗑</button>` : ''}<button class="btn grow" id="cx">${t('cancel')}</button><button class="btn primary grow" id="sv">${t('save')}</button></div>`, ({ el, close }) => {
    $('#cx', el).onclick = close;
    if (c.id) $('#dl', el).onclick = async () => { if (await confirmBox(t('confirmDelete'))) { await (await import('./store.js')).deleteCustomer(c.id); close(); after && after(); } };
    $('#sv', el).onclick = async () => {
      const name = $('#n', el).value.trim(); if (!name) return toast(t('fillAll'), true);
      const row = await saveCustomer({ ...c, name, phone: $('#p', el).value.trim(), address: $('#a', el).value.trim(), type: $('#ty', el).value, opening: num($('#o', el).value), discPct: num($('#dp', el).value), birthday: $('#bd', el).value });
      close(); toast(t('saved')); after && after(row);
    };
  });
}

export function duePage(root) {
  let q = '', only = true;
  const draw = () => {
    const rows = S.customers.map((c) => ({ c, bal: customerBalance(c.id) }))
      .filter((r) => (!only || r.bal > 0) && (!q || (r.c.name + (r.c.phone || '')).toLowerCase().includes(q))).sort((a, b) => b.bal - a.bal);
    $('#cl', root).innerHTML = rows.length ? rows.map(({ c, bal }) => `<div class="li" data-id="${c.id}"><div class="av">${esc(c.name[0] || '?').toUpperCase()}</div>
      <div class="grow"><div class="t">${esc(c.name)} ${c.type === 'wholesale' ? `<span class="badge b-ok">${t('wholesale')}</span>` : ''}</div><div class="s">${esc(c.phone || '')} ${esc(c.address || '')}</div></div>
      <div class="end"><div class="big ${bal > 0 ? 'bad' : 'ok'}">${M(bal)}</div></div></div>`).join('') : `<div class="empty"><div class="e">📒</div>${t('noCustomers')}</div>`;
    $$('#cl .li', root).forEach((r) => (r.onclick = () => ledger(S.customers.find((x) => x.id == r.dataset.id), draw)));
    $('#tot', root).textContent = M(totalDue());
  };
  root.innerHTML = `<div class="stat c4" style="margin-bottom:14px"><div class="l">${t('totalDue')}</div><div class="v" id="tot"></div><div class="e">⏳</div></div>
    <div class="card"><div class="row"><input class="inp grow" id="q" placeholder="${t('search')}"><button class="btn primary" id="ad">➕ ${t('newCustomer')}</button></div>
    <div class="chips" style="margin-top:10px"><button class="chip on" data-o="1">${t('dueList')}</button><button class="chip" data-o="0">${t('customers')}</button></div>
    <button class="btn block" id="rall" style="margin-top:10px">📣 ${t('remindAll')}</button></div><div class="card" id="cl"></div>`;
  $('#rall', root).onclick = () => remindAll();
  $('#q', root).oninput = (e) => { q = e.target.value.toLowerCase().trim(); draw(); };
  $('#ad', root).onclick = () => customerForm({}, draw);
  $$('.chip', root).forEach((ch) => (ch.onclick = () => { only = ch.dataset.o === '1'; $$('.chip', root).forEach((x) => x.classList.toggle('on', x === ch)); draw(); }));
  draw();
}

const remindText = (c, bal) => t('remindMsg').replace('{name}', c.name).replace('{shop}', S.shop.shopName || '').replace('{amt}', M(bal)).replace('{phone}', S.shop.phone || '');
const intlPhone = (ph) => { const d = String(ph).replace(/\D/g, ''); return d.startsWith('880') ? d : d.startsWith('0') ? '88' + d : '880' + d; };

function remindAll() {
  let min = 1; const sent = new Set();
  modal(`<h2>📣 ${t('remindAll')}</h2><div class="mut" style="font-size:13px">${t('remindAllHelp')}</div>
    <label class="f">${t('minDue')}</label><input class="inp" id="mn" type="number" value="1"><div id="rl" style="margin-top:8px;max-height:48vh;overflow:auto"></div>
    <button class="btn block" id="cl" style="margin-top:10px">${t('close')}</button>`, ({ el, close }) => {
    const draw = () => {
      const rows = S.customers.map((c) => ({ c, bal: customerBalance(c.id) })).filter((r) => r.bal >= min && r.c.phone).sort((a, b) => b.bal - a.bal);
      $('#rl', el).innerHTML = rows.length ? rows.map(({ c, bal }) => `<div class="li"><div class="grow"><div class="t">${esc(c.name)} ${sent.has(c.id) ? `<span class="badge b-ok">✔ ${t('sentMark')}</span>` : ''}</div><div class="s">${esc(c.phone)} • ${M(bal)}</div></div>
        <button class="btn sm" data-sms="${c.id}">💬</button><button class="btn sm" data-wa="${c.id}">🟢</button></div>`).join('') : `<div class="empty">${t('noDueWithPhone')}</div>`;
      const find = (id) => rows.find((r) => r.c.id == id);
      $$('[data-sms]', el).forEach((b) => (b.onclick = () => { const r = find(b.dataset.sms); sent.add(r.c.id); window.location.href = `sms:${String(r.c.phone).replace(/\s/g, '')}?body=${encodeURIComponent(remindText(r.c, r.bal))}`; setTimeout(draw, 400); }));
      $$('[data-wa]', el).forEach((b) => (b.onclick = () => { const r = find(b.dataset.wa); sent.add(r.c.id); window.open(`https://wa.me/${intlPhone(r.c.phone)}?text=${encodeURIComponent(remindText(r.c, r.bal))}`, '_blank'); setTimeout(draw, 400); }));
    };
    $('#mn', el).oninput = (e) => { min = Math.max(0.01, num(e.target.value)); draw(); };
    $('#cl', el).onclick = close; draw();
  });
}

function ledger(c, after) {
  const bal = customerBalance(c.id);
  const sales = S.sales.filter((s) => s.customerId === c.id).map((s) => ({ d: s.date, k: 'sale', s }));
  const pays = S.payments.filter((p) => p.customerId === c.id).map((p) => ({ d: p.date, k: 'pay', p }));
  const rows = [...sales, ...pays].sort((a, b) => new Date(b.d) - new Date(a.d));
  modal(`<h2>${esc(c.name)}</h2><div class="mut">${esc(c.phone || '')} ${esc(c.address || '')}</div>
    <div class="stat ${bal > 0 ? 'c4' : 'c2'}" style="margin:10px 0"><div class="l">${t('balance')}</div><div class="v">${M(bal)}</div></div>
    <div class="row"><button class="btn green grow" id="rp">💵 ${t('receivePayment')}</button><button class="btn" id="ec">✏️</button></div>
    ${bal > 0 && c.phone ? `<div class="row" style="margin-top:8px"><button class="btn grow" id="rsms">💬 ${t('remindSms')}</button><button class="btn grow" id="rwa">🟢 ${t('remindWa')}</button></div>` : ''}
    <h3 style="margin:14px 0 4px">${t('ledger')}</h3>
    ${c.opening ? `<div class="li"><div class="grow"><div class="t">${t('openingDue')}</div></div><b>${M(c.opening)}</b></div>` : ''}
    ${rows.length ? rows.map((r) => r.k === 'sale'
      ? `<div class="li" data-s="${r.s.id}"><div class="grow"><div class="t">🧾 ${esc(r.s.invoiceNo)}</div><div class="s">${fmtDate(r.d)} ${fmtTime(r.d)} • ${t('total')} ${M(r.s.total)}</div></div><b class="bad">+${M(r.s.due)}</b></div>`
      : `<div class="li"><div class="grow"><div class="t">💵 ${t('paymentRec')}</div><div class="s">${fmtDate(r.d)} ${fmtTime(r.d)} ${esc(r.p.note || '')}</div></div><b class="ok">−${M(r.p.amount)}</b></div>`).join('') : `<div class="empty">${t('noData')}</div>`}
    <button class="btn block" id="cl" style="margin-top:12px">${t('close')}</button>`, ({ el, close }) => {
    $('#cl', el).onclick = () => { close(); after && after(); };
    $('#ec', el).onclick = () => { close(); customerForm(c, after); };
    const msg = () => t('remindMsg').replace('{name}', c.name).replace('{shop}', S.shop.shopName || '').replace('{amt}', M(bal)).replace('{phone}', S.shop.phone || '');
    const intl = (ph) => { const d = String(ph).replace(/\D/g, ''); return d.startsWith('880') ? d : d.startsWith('0') ? '88' + d : '880' + d; };
    const rs = $('#rsms', el); if (rs) rs.onclick = () => { window.location.href = `sms:${String(c.phone).replace(/\s/g, '')}?body=${encodeURIComponent(msg())}`; };
    const rw = $('#rwa', el); if (rw) rw.onclick = () => window.open(`https://wa.me/${intl(c.phone)}?text=${encodeURIComponent(msg())}`, '_blank');
    $$('[data-s]', el).forEach((r) => (r.onclick = () => showInvoice(S.sales.find((x) => x.id == r.dataset.s))));
    $('#rp', el).onclick = () => {
      modal(`<h2>${t('receivePayment')}</h2><label class="f">${t('payAmount')}</label><input class="inp" id="am" type="number" step="any" value="${bal > 0 ? bal : ''}"><label class="f">${t('note')}</label><input class="inp" id="nt">
        <div class="row" style="margin-top:14px"><button class="btn grow" id="x">${t('cancel')}</button><button class="btn green grow" id="o">${t('save')}</button></div>`, (m) => {
        $('#x', m.el).onclick = m.close;
        $('#o', m.el).onclick = async () => { const a = num($('#am', m.el).value); if (a <= 0) return; await savePayment({ customerId: c.id, amount: a, date: new Date().toISOString(), dayKey: dayKey(), note: $('#nt', m.el).value.trim() }); m.close(); close(); toast(t('saved')); ledger(c, after); };
      });
    };
  });
}
