// Live medicine scanner: point the camera at a box / strip / price or expiry tag and it reads the
// brand, generic, expiry, MRP, batch and barcode on the fly (offline), then adds the stock automatically.
import { BrowserMultiFormatReader } from '@zxing/browser';
import { DecodeHintType, BarcodeFormat } from '@zxing/library';
import { t } from './i18n.js';
import { S, findByBarcode, saveProduct, deleteProduct, addBatch } from './store.js';
import { $, $$, esc, toast, num } from './ui.js';
import { money } from './print.js';
import { recognize, warmOCR, matchProducts, ocrEngine, ocrError } from './ocr.js';
import { catalogToProduct, loadCatalog } from './catalog.js';
import { parseBoxText, matchCatalogScored, decodeBarcode, toCanvas } from './boxscan.js';

const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const best = (m) => { let k = '', v = 0; for (const [a, b] of m) if (b > v) { k = a; v = b; } return k; };
const beep = () => { try { const c = new (window.AudioContext || window.webkitAudioContext)(), o = c.createOscillator(); o.frequency.value = 880; o.connect(c.destination); o.start(); setTimeout(() => { o.stop(); c.close(); }, 110); } catch { /* no audio */ } try { navigator.vibrate && navigator.vibrate(60); } catch { /* none */ } };

export function liveScanFlow(afterSave) {
  const wrap = document.createElement('div');
  wrap.className = 'lscan';
  wrap.innerHTML = `<div class="lvid"><video playsinline muted></video><div class="lframe"><i></i></div>
    <div class="lhud" id="hud"></div></div>
    <div class="lbar"><div class="lprog"><i id="lp"></i></div>
      <div class="row" style="gap:8px;flex-wrap:nowrap"><button class="btn sm light" id="snap">📸 ${t('snapNow')}</button><button class="btn sm light" id="gal">🖼</button><button class="btn sm light" id="addnow" disabled>⚡ ${t('addNow')}</button>
        <label class="lauto"><input type="checkbox" id="auto" ${S.ui.liveAuto === false ? '' : 'checked'}> ${t('autoAdd')}</label><button class="btn sm green" id="tostock" disabled>📦 ${t('viewStock')}</button><button class="btn sm danger" id="cls">✕</button></div>
      <div class="llist" id="llist"></div></div>
    <input type="file" id="fg" accept="image/*" class="hide">`;
  document.body.appendChild(wrap);
  const video = $('video', wrap), hud = $('#hud', wrap), list = $('#llist', wrap);
  let closed = false, controls = null, busy = false, cooldownUntil = 0;
  const diag = { ms: 0, n: 0, err: '', last: '' };
  const log = []; // added items
  const addedIds = new Set();

  /* ---------- evidence accumulated while the same box is in view ---------- */
  const fresh = () => ({ frames: 0, cand: new Map(), exp: new Map(), mrp: new Map(), batch: new Map(), pack: new Map(), code: '', readyAt: 0, startAt: Date.now() });
  let E = fresh();
  const vote = (m, k, w) => k && m.set(k, (m.get(k) || 0) + w);

  const feed = (text, w = 1) => {
    E.frames += 1;
    const info = parseBoxText(text);
    vote(E.exp, info.expiry, w); vote(E.mrp, info.mrp ? String(info.mrp) : '', w); vote(E.batch, info.batch, w); vote(E.pack, info.pack ? String(info.pack) : '', w);
    for (const [s, r] of matchCatalogScored(text, 6)) {
      const key = 'c|' + r[0] + '|' + r[2] + '|' + r[1];
      const c = E.cand.get(key) || { key, row: r, score: 0 }; c.score += s * w; E.cand.set(key, c);
    }
    for (const x of matchProducts(text, S.products).slice(0, 3)) {
      const key = 'o|' + x.product.id;
      const c = E.cand.get(key) || { key, own: x.product, score: 0 }; c.score += x.score * 1.3 * w; E.cand.set(key, c);
    }
  };
  const onCode = (code) => {
    if (!code || cooldownUntil > Date.now()) return;
    if (!E.code) { E.code = code; beep(); }
    const p = findByBarcode(code);
    if (p) { const key = 'o|' + p.id; const c = E.cand.get(key) || { key, own: p, score: 0 }; c.score = Math.max(c.score, 6); E.cand.set(key, c); }
  };
  const ranked = () => [...E.cand.values()].sort((a, b) => b.score - a.score);
  const confident = () => { const r = ranked(); return r.length && r[0].score >= 1.0 && (r.length < 2 || r[0].score - r[1].score >= 0.3) ? r[0] : null; };
  const label = (c) => (c.own ? c.own.name : `${c.row[0]} ${c.row[1]} ${c.row[2]}`.replace(/\s+/g, ' ').trim());
  const gen = (c) => (c.own ? c.own.generic || '' : c.row[3]);

  /* ---------- HUD ---------- */
  const drawHud = (msg) => {
    const top = confident() || ranked()[0];
    const ok = !!confident();
    const exp = best(E.exp), mrp = best(E.mrp);
    const chip = (ic, v, on) => `<span class="lchip ${on ? 'on' : ''}">${ic} ${v ? esc(v) : '…'}</span>`;
    hud.innerHTML = msg ? `<div class="lmsg">${msg}</div>` : `
      <div class="lname ${ok ? 'ok' : ''}">${top ? esc(label(top)) : t('liveShow')}${top && top.own ? ' <small>' + t('inStock') + '</small>' : ''}</div>
      <div class="lgen">${top ? esc(gen(top)) : ''}</div>
      <div class="lchips">${chip('📅', exp, exp)}${chip('💰', mrp, mrp)}${chip('🔢', E.code, E.code)}${best(E.batch) ? chip('🏷', best(E.batch), 1) : ''}</div>
      <div class="ldiag">${esc(ocrEngine())} • ${diag.n} ${t('liveFrames')}${diag.ms ? ' • ' + diag.ms + 'ms' : ''}${diag.err ? ' • ⚠ ' + esc(diag.err) : ''}${diag.n && !diag.last.trim() ? ' • ' + t('liveNoText') : ''}${diag.last.trim() ? '<br>“' + esc(diag.last.replace(/\s+/g, ' ').slice(0, 70)) + '”' : ''}</div>
      ${!ok && ranked().length > 1 ? `<div class="lpick">${ranked().slice(0, 3).map((c, i) => `<button data-pk="${i}">${esc(label(c))}</button>`).join('')}</div>` : ''}`;
    $$('[data-pk]', hud).forEach((b) => (b.onclick = () => { const c = ranked()[+b.dataset.pk]; c.score += 3; drawHud(); }));
    $('#addnow', wrap).disabled = !top;
  };

  /* ---------- commit ---------- */
  const commit = async () => {
    const top = confident() || ranked()[0];
    if (!top || cooldownUntil > Date.now()) return;
    cooldownUntil = Date.now() + 3200;
    const exp = best(E.exp), mrp = num(best(E.mrp)), bno = best(E.batch), code = E.code, pack = num(best(E.pack));
    let p = top.own, prev = null, add = 0, isNew = false, noPrice = false;
    if (!p) {
      const base = catalogToProduct(top.row);
      p = S.products.find((x) => norm(x.name) === norm(base.name));
      if (!p) {
        const per = base.perBox > 1 ? base.perBox : pack > 1 ? pack : 1;
        Object.assign(base, { perBox: per, stock: 0, min: S.ui.lowDefault, buy: 0 });
        if (mrp) {
          const box = top.row[5], pc = box && top.row[7] > 1 ? box / top.row[7] : box;
          const asBox = box ? Math.abs(Math.log(mrp / box)) <= Math.abs(Math.log(mrp / (pc || box))) : per > 1;
          const piece = asBox ? Math.round((mrp / per) * 100) / 100 : mrp;
          Object.assign(base, { retail: piece, wholesale: piece, boxRetail: per > 1 ? Math.round(piece * per * 100) / 100 : '' });
        }
        delete base.refPrice; delete base.packSize;
        noPrice = !(Number(base.retail) > 0);
        base.retail = Number(base.retail) || 0; base.wholesale = Number(base.wholesale) || base.retail;
        p = base; isNew = true;
      }
    }
    if (!isNew) prev = JSON.parse(JSON.stringify(p));
    const per = Math.max(1, Number(p.perBox) || 1);
    add = per;
    p.stock = (Number(p.stock) || 0) + add;
    if (code && !p.barcode) p.barcode = code;
    if (exp) addBatch(p, add, exp, bno); else if (isNew) p.expiry = '';
    const saved = await saveProduct(p);
    beep();
    addedIds.add(saved.id || p.id);
    log.unshift({ id: saved.id || p.id, prev, isNew, name: p.name, add, exp, noPrice, per });
    drawLog(); afterSave && afterSave(saved);
    E = fresh();
    drawHud(`✅ ${esc(p.name)} ${p.shelf ? '📍 ' + esc(p.shelf) : ''} +${per >= 1 ? per : 1} ${t('pcsWord')}<br><small>${t('liveNext')}</small>`);
    setTimeout(() => { if (!closed) drawHud(); }, 2600);
  };
  const drawLog = () => {
    $('#tostock', wrap).disabled = !addedIds.size;
    list.innerHTML = log.slice(0, 4).map((l, i) => `<div class="litem"><div class="grow"><b>${esc(l.name)}</b> <span class="mut">+${l.add}${l.exp ? ' • ' + esc(l.exp) : ''}${l.noPrice ? ' • ' + t('liveNoPrice') : ''}</span></div>
      <button class="btn sm" data-ed="${i}">✏️</button><button class="btn sm danger" data-un="${i}">↩</button></div>`).join('');
    $$('[data-un]', list).forEach((b) => (b.onclick = async () => {
      const l = log[+b.dataset.un]; log.splice(+b.dataset.un, 1);
      if (l.isNew) await deleteProduct(l.id); else await saveProduct(l.prev);
      drawLog(); afterSave && afterSave(); toast(t('done'));
    }));
    $$('[data-ed]', list).forEach((b) => (b.onclick = async () => {
      const l = log[+b.dataset.ed]; const pr = S.products.find((x) => x.id === l.id); if (!pr) return;
      const { productForm } = await import('./pages1.js'); productForm(pr, () => { afterSave && afterSave(); drawLog(); });
    }));
  };

  /* ---------- camera + loops ---------- */
  const close = () => { if (closed) return; closed = true; try { controls && controls.stop(); } catch { /* ignore */ } wrap.remove(); if (addedIds.size) { window.__flash = [...addedIds]; window.__go && window.__go('stock'); } else afterSave && afterSave(); };
  $('#cls', wrap).onclick = close;
  $('#tostock', wrap).onclick = close;
  $('#auto', wrap).onchange = (e) => { S.ui.liveAuto = e.target.checked; import('./store.js').then((m) => m.saveUI()); };
  $('#addnow', wrap).onclick = () => commit();

  const grab = (max = 1000) => {
    const vw = video.videoWidth, vh = video.videoHeight; if (!vw) return null;
    const k = Math.min(1, max / Math.max(vw, vh));
    const cv = document.createElement('canvas'); cv.width = Math.round(vw * k); cv.height = Math.round(vh * k);
    const c = cv.getContext('2d'); c.filter = 'grayscale(1) contrast(1.35)'; c.drawImage(video, 0, 0, cv.width, cv.height);
    return cv;
  };

  const process1 = async (cv, w, once) => {
    const t0 = performance.now();
    const text = await recognize(cv, 11);
    if (closed) return;
    diag.ms = Math.round(performance.now() - t0); diag.n += 1; diag.last = text; diag.err = ocrError();
    feed(text, w); drawHud();
    return text;
  };

  const ocrLoop = async () => {
    drawHud(t('liveWarm'));
    try { await Promise.all([warmOCR(), loadCatalog()]); } catch (e) { diag.err = String((e && e.message) || e); }
    drawHud();
    while (!closed) {
      if (cooldownUntil > Date.now() || !video.videoWidth) { await sleep(150); continue; }
      busy = true;
      try { const cv = grab(); if (cv) await process1(cv, 1); } catch (e) { diag.err = String((e && e.message) || e); drawHud(); await sleep(800); }
      busy = false;
      // auto-add: confident name + short grace to catch the expiry / price tag, or everything known
      const c = confident();
      if (c) {
        if (!E.readyAt) E.readyAt = Date.now();
        const wait = Date.now() - E.readyAt, auto = $('#auto', wrap).checked;
        $('#lp', wrap).style.width = Math.min(100, (wait / 2600) * 100) + '%';
        const all = best(E.exp) && best(E.mrp);
        if (auto && (all || wait > 2600 || (c.own && E.code && wait > 900))) await commit();
      } else { E.readyAt = 0; $('#lp', wrap).style.width = '0'; }
      if (!E.readyAt && E.frames > 14 && !closed) { // nothing recognised for a while → hint
        if (E.frames % 5 === 0) drawHud();
      }
    }
  };

  // barcode: continuous ZXing on the same camera stream
  const hints = new Map();
  hints.set(DecodeHintType.TRY_HARDER, true);
  hints.set(DecodeHintType.POSSIBLE_FORMATS, [BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E, BarcodeFormat.CODE_128, BarcodeFormat.CODE_39, BarcodeFormat.ITF]);
  const reader = new BrowserMultiFormatReader(hints, { delayBetweenScanAttempts: 120 });
  reader.decodeFromConstraints({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } }, video, (res) => { if (res && !closed) onCode(res.getText()); })
    .then((c) => { controls = c; if (closed) c.stop(); ocrLoop(); })
    .catch(() => { drawHud(t('camError')); });

  // snapshot / gallery: one high-resolution read, strong weight, immediate add
  const fromImage = async (cv) => {
    if (cooldownUntil > Date.now()) return;
    drawHud(t('liveReading'));
    const code = decodeBarcode(cv); if (code) onCode(code);
    let text = '';
    try { text = await recognize(cv, 11); } catch (e) { diag.err = String((e && e.message) || e); drawHud(); return; }
    diag.last = text; feed(text, 2.5); drawHud();
    if (ranked().length) await commit(); else drawHud(t('liveNone'));
  };
  $('#snap', wrap).onclick = async () => { const cv = grab(1800); if (cv) { cv.getContext('2d').filter = 'none'; await fromImage(cv); } };
  $('#gal', wrap).onclick = () => $('#fg', wrap).click();
  $('#fg', wrap).onchange = async (e) => { const f = e.target.files[0]; e.target.value = ''; if (f) await fromImage(await toCanvas(f, 1800)); };
}
