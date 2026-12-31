// Keeps medicine prices up to date: compares the newest published catalog with the prices in stock.
import * as db from './db.js';
import { S, saveProduct, saveUI } from './store.js';
import { $, $$, esc, toast, modal } from './ui.js';
import { resetCatalog, loadCatalog, catalogRows, catalogToProduct } from './catalog.js';

const bn = () => S.ui.lang !== 'en';
const tx = (b, e) => (bn() ? b : e);
const DEFAULT_URL = () => new URL('medicines.json', location.href.startsWith('http') ? location.href : 'https://mrtanvir1.github.io/pharmacy-pro/').href;
const prodKey = (p) => (p.name || '').toLowerCase().replace(/\s+/g, ' ');
const round2 = (v) => Math.round(v * 100) / 100;

async function fetchLatest() {
  const url = (S.ui.priceUrl || '').trim() || 'https://mrtanvir1.github.io/pharmacy-pro/medicines.json';
  const res = await fetch(url + (url.includes('?') ? '&' : '?') + 't=' + Date.now(), { cache: 'no-store' });
  if (!res.ok) throw new Error('HTTP ' + res.status);
  const rows = await res.json();
  if (!Array.isArray(rows) || rows.length < 1000 || !Array.isArray(rows[0])) throw new Error(tx('ডেটা ফরম্যাট ঠিক নয়', 'bad data format'));
  return rows;
}

/** list of {p, old, nw, row, mine} where catalog box price changed vs the reference stored in stock */
function diff(latest) {
  const bySig = new Map(); latest.forEach((r) => { const n = catalogToProduct(r).name.toLowerCase().replace(/\s+/g, ' '); if (!bySig.has(n)) bySig.set(n, r); });
  const oldBySig = new Map(); (catalogRows() || []).forEach((d) => { const n = catalogToProduct(d.r).name.toLowerCase().replace(/\s+/g, ' '); if (!oldBySig.has(n)) oldBySig.set(n, d.r); });
  const out = [];
  for (const p of S.products) {
    const row = bySig.get(prodKey(p));
    if (!row || !(row[5] > 0)) continue;
    const per = Math.max(1, Number(p.perBox) || 1);
    const newBox = Number(row[5]);
    const newPiece = round2(newBox / (row[7] > 1 ? row[7] : per));
    const oldRow = oldBySig.get(prodKey(p));
    const oldBox = p.refBox > 0 ? p.refBox : oldRow ? Number(oldRow[5]) : 0;
    if (!(oldBox > 0)) { out.push({ p, base: row, mark: true }); continue; }
    if (Math.abs(oldBox - newBox) < 0.005) continue;
    const oldPiece = round2(oldBox / (row[7] > 1 ? row[7] : per));
    const mine = Math.abs((Number(p.retail) || 0) - oldPiece) > 0.02; // user already set their own price
    out.push({ p, row, oldBox, newBox, oldPiece, newPiece, mine });
  }
  return out;
}

async function apply(list, includeMine) {
  let n = 0;
  for (const c of list) {
    if (c.mark) { c.p.refBox = Number(c.base[5]); await saveProduct(c.p); continue; }
    if (c.mine && !includeMine) { c.p.refBox = c.newBox; await saveProduct(c.p); continue; }
    const per = Math.max(1, Number(c.p.perBox) || 1);
    const wasSame = Math.abs((Number(c.p.wholesale) || 0) - (Number(c.p.retail) || 0)) < 0.02;
    c.p.retail = c.newPiece; if (wasSame) c.p.wholesale = c.newPiece;
    if (per > 1) { c.p.boxRetail = round2(c.newPiece * per); if (wasSame) c.p.boxWhole = ''; }
    c.p.refBox = c.newBox; c.p.priceAt = new Date().toISOString().slice(0, 10);
    await saveProduct(c.p); n++;
  }
  return n;
}

async function saveCatalog(rows) {
  await db.clearStore('catalog'); await db.put('catalog', { id: 1, mode: 'replace', rows, at: new Date().toISOString() }); resetCatalog(); await loadCatalog();
}

/** quiet check at app start (max once a week) — only products whose price you never changed are updated */
export async function autoPriceCheck() {
  try {
    if (!S.ui.autoPrice || !navigator.onLine) return;
    const last = S.ui.priceCheck ? new Date(S.ui.priceCheck).getTime() : 0;
    if (Date.now() - last < 7 * 864e5) return;
    const latest = await fetchLatest();
    const ch = diff(latest);
    const n = await apply(ch, false);
    await saveCatalog(latest);
    S.ui.priceCheck = new Date().toISOString(); await saveUI();
    if (n) toast(`💲 ${n} ${tx('টি ওষুধের দাম নতুন করে বসানো হয়েছে', 'medicine prices updated')}`);
  } catch { /* offline or no new file: try again next time */ }
}

export function priceUpdateFlow(afterSave) {
  modal(`<h2>💲 ${tx('দাম আপডেট', 'Price update')}</h2>
    <div class="mut" style="font-size:13px">${tx('সর্বশেষ ওষুধের তালিকা ইন্টারনেট থেকে এনে আপনার স্টকের দামের সাথে মেলানো হয়। শুধু যেসব ওষুধের দাম আপনি নিজে বদলাননি সেগুলো নিজে থেকে বদলায়।', 'Fetches the newest medicine list online and compares it with your stock prices. Only medicines whose price you never changed are updated by default.')}</div>
    <div class="row sp" style="margin:12px 0"><span>🔄 ${tx('প্রতি সপ্তাহে অটো আপডেট', 'Auto-update weekly')}</span><input type="checkbox" id="ap" ${S.ui.autoPrice ? 'checked' : ''} style="width:22px;height:22px"></div>
    <label class="f">${tx('ডেটার লিংক (খালি = অ্যাপের নিজস্ব)', 'Data link (empty = app default)')}</label><input class="inp" id="pu" value="${esc(S.ui.priceUrl || '')}" placeholder="https://…/medicines.json">
    <div class="mut" style="font-size:12px;margin-top:4px">${S.ui.priceCheck ? tx('শেষ চেক: ', 'Last check: ') + esc(S.ui.priceCheck.slice(0, 10)) : ''}</div>
    <button class="btn primary block" id="ck" style="margin-top:10px">🔍 ${tx('এখনই চেক করুন', 'Check now')}</button>
    <div id="res" style="margin-top:10px"></div><button class="btn block" id="cl" style="margin-top:10px">${tx('বন্ধ', 'Close')}</button>`, ({ el, close }) => {
    $('#cl', el).onclick = close;
    $('#ap', el).onchange = async (e) => { S.ui.autoPrice = e.target.checked; await saveUI(); };
    $('#pu', el).onchange = async (e) => { S.ui.priceUrl = e.target.value.trim(); await saveUI(); };
    $('#ck', el).onclick = async () => {
      const res = $('#res', el); res.innerHTML = `<div class="empty">${tx('চেক হচ্ছে…', 'Checking…')}</div>`;
      let latest;
      try { latest = await fetchLatest(); } catch (e) { res.innerHTML = `<div class="badge b-bad" style="white-space:normal">${tx('আনা যায়নি (ইন্টারনেট বা লিংক দেখুন): ', 'Could not fetch (check internet / link): ')}${esc(String(e.message || e))}</div>`; return; }
      const ch = diff(latest);
      const marks = ch.filter((c) => c.mark), real = ch.filter((c) => !c.mark);
      S.ui.priceCheck = new Date().toISOString(); await saveUI();
      if (marks.length) { await apply(marks, false); }
      await saveCatalog(latest);
      if (!real.length) { res.innerHTML = `<div class="badge b-ok" style="white-space:normal">✓ ${tx('সব দাম সর্বশেষ আছে', 'All prices are up to date')} (${latest.length} ${tx('টি ওষুধের তালিকা', 'medicines in list')})</div>`; return; }
      res.innerHTML = `<div class="mut" style="margin-bottom:6px">${real.length} ${tx('টি ওষুধের দাম বদলেছে', 'prices changed')}</div>` + real.map((c, i) => `<div class="li"><input type="checkbox" data-i="${i}" ${c.mine ? '' : 'checked'} style="width:20px;height:20px;margin-right:8px"><div class="grow"><div class="t">${esc(c.p.name)}</div><div class="s">${tx('পিস', 'pc')} ৳${c.oldPiece} → <b>৳${c.newPiece}</b> ${c.mine ? '• ⚠️ ' + tx('আপনার নিজের দাম আছে', 'you set your own price') : ''}</div></div></div>`).join('') + `<button class="btn primary block" id="do" style="margin-top:8px">✓ ${tx('বাছাই করাগুলো বসান', 'Apply selected')}</button>`;
      $('#do', el).onclick = async () => {
        const pick = $$('[data-i]', el).filter((x) => x.checked).map((x) => real[+x.dataset.i]);
        const rest = real.filter((c) => !pick.includes(c));
        const n = await apply(pick, true);
        for (const c of rest) { c.p.refBox = c.oldBox; await saveProduct(c.p); }
        toast(`💲 ${n} ${tx('টি দাম বসেছে', 'prices updated')}`); afterSave && afterSave(); close();
      };
    };
  });
}
