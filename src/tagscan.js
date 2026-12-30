// Tag scan for ONE medicine: point the camera at its price tag / expiry label (or take a photo)
// and the expiry date, MRP and batch are read and applied to that medicine straight away.
import { t } from './i18n.js';
import { S, saveProduct, addBatch, refreshExpiry } from './store.js';
import { $, esc, toast, num } from './ui.js';
import { money } from './print.js';
import { recognize, warmOCR, ocrEngine, ocrError } from './ocr.js';
import { parseBoxText, toCanvas } from './boxscan.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const beep = () => { try { const c = new (window.AudioContext || window.webkitAudioContext)(), o = c.createOscillator(); o.frequency.value = 880; o.connect(c.destination); o.start(); setTimeout(() => { o.stop(); c.close(); }, 100); } catch { /* none */ } try { navigator.vibrate && navigator.vibrate(50); } catch { /* none */ } };

export function applyExpiry(p, exp, bno) {
  p.batches = p.batches || [];
  const target = p.batches.find((b) => b.qty > 0 && !b.exp) || null;
  if (target) { target.exp = exp; if (bno && !target.no) target.no = bno; refreshExpiry(p); }
  else if (!p.batches.length) { if (Number(p.stock) > 0) addBatch(p, Number(p.stock), exp, bno); else p.expiry = exp; }
  else { // all lots already dated → the earliest lot is corrected
    const b = [...p.batches].filter((x) => x.qty > 0).sort((a, c) => (a.exp || '9999').localeCompare(c.exp || '9999'))[0] || p.batches[0];
    b.exp = exp; if (bno) b.no = bno; refreshExpiry(p);
  }
}

export function applyPrice(p, mrp, asBox) {
  const per = Math.max(1, Number(p.perBox) || 1);
  const piece = asBox && per > 1 ? Math.round((mrp / per) * 100) / 100 : mrp;
  const oldR = Number(p.retail) || 0;
  if (!(Number(p.wholesale) > 0) || Number(p.wholesale) === oldR) p.wholesale = piece;
  p.retail = piece;
  if (per > 1) p.boxRetail = Math.round(piece * per * 100) / 100;
}

export function tagScanFlow(prod, afterSave) {
  const wrap = document.createElement('div');
  wrap.className = 'lscan';
  wrap.innerHTML = `<div class="lvid"><video playsinline muted></video><div class="lframe"><i></i></div><div class="lhud" id="hud"></div></div>
    <div class="lbar"><div class="row" style="gap:8px;flex-wrap:nowrap"><button class="btn sm light" id="snap">📸 ${t('snapNow')}</button><button class="btn sm light" id="gal">🖼</button><button class="btn sm green grow" id="fin">✓ ${t('done')}</button></div></div>
    <input type="file" id="fg" accept="image/*" class="hide">`;
  document.body.appendChild(wrap);
  const video = $('video', wrap), hud = $('#hud', wrap);
  let closed = false, stream = null;
  const seen = { exp: new Map(), mrp: new Map(), batch: new Map() };
  const done = { exp: '', mrp: 0 };
  const diag = { n: 0, ms: 0, err: '' };
  let asBox = null; // user override of the MRP unit
  const per = () => Math.max(1, Number(prod.perBox) || 1);
  const guessBox = (mrp) => {
    if (asBox !== null) return asBox;
    if (per() < 2) return false;
    const r = Number(prod.retail) || 0;
    if (r > 0) return Math.abs(Math.log(mrp / (r * per()))) <= Math.abs(Math.log(mrp / r));
    return true;
  };

  const draw = (msg) => {
    const p = prod;
    hud.innerHTML = msg ? `<div class="lmsg">${msg}</div>` : `<div class="lname">${esc(p.name)}</div>
      <div class="lgen">${esc(p.generic || '')}</div>
      <div class="lchips"><span class="lchip ${done.exp ? 'on' : ''}">📅 ${done.exp ? esc(done.exp) : esc(p.expiry || '…')}</span>
        <span class="lchip ${done.mrp ? 'on' : ''}">💰 ${done.mrp ? money(done.mrp, S.shop.currency || '৳') + (guessBox(done.mrp) && per() > 1 ? ' / ' + t('box') : '') : money(p.retail || 0, S.shop.currency || '৳')}</span>
        ${per() > 1 ? `<button class="lchip on" id="ub" style="border:0;color:#fff">${guessBox(done.mrp || 1) ? t('mrpBoxWord') : t('mrpPcWord')} ⇄</button>` : ''}</div>
      <div class="lgen" style="margin-top:6px">${t('tagHelp')}</div>
      <div class="ldiag">${esc(ocrEngine())} • ${diag.n} ${t('liveFrames')}${diag.ms ? ' • ' + diag.ms + 'ms' : ''}${diag.err ? ' • ⚠ ' + esc(diag.err) : ''}</div>`;
    const ub = $('#ub', hud); if (ub) ub.onclick = async () => { asBox = !guessBox(done.mrp || 1); if (done.mrp) { applyPrice(prod, done.mrp, asBox); await saveProduct(prod); afterSave && afterSave(); } draw(); };
  };

  const consider = async (text, w) => {
    const info = parseBoxText(text);
    const bump = (m, k) => { if (!k) return 0; m.set(k, (m.get(k) || 0) + w); return m.get(k); };
    const need = 2; // same value in 2 frames (a snapshot counts double)
    let changed = false;
    if (info.expiry && bump(seen.exp, info.expiry) >= need && info.expiry !== done.exp) {
      applyExpiry(prod, info.expiry, info.batch); done.exp = info.expiry; changed = true;
    }
    if (info.mrp && bump(seen.mrp, String(info.mrp)) >= need && info.mrp !== done.mrp) {
      applyPrice(prod, info.mrp, guessBox(info.mrp)); done.mrp = info.mrp; changed = true;
    }
    if (changed) { await saveProduct(prod); beep(); afterSave && afterSave(); draw(); toast(`${prod.name} ✓`); }
  };

  const close = () => { if (closed) return; closed = true; try { stream && stream.getTracks().forEach((x) => x.stop()); } catch { /* ignore */ } wrap.remove(); afterSave && afterSave(); };
  $('#fin', wrap).onclick = close;
  const grab = (max = 1000) => {
    const vw = video.videoWidth; if (!vw) return null;
    const k = Math.min(1, max / Math.max(vw, video.videoHeight));
    const cv = document.createElement('canvas'); cv.width = Math.round(vw * k); cv.height = Math.round(video.videoHeight * k);
    const c = cv.getContext('2d'); c.filter = 'grayscale(1) contrast(1.35)'; c.drawImage(video, 0, 0, cv.width, cv.height); return cv;
  };
  const read = async (cv, w) => {
    const t0 = performance.now();
    try { const text = await recognize(cv, 11); diag.ms = Math.round(performance.now() - t0); diag.n += 1; diag.err = ocrError(); if (!closed) { await consider(text, w); draw(); } return text; } catch (e) { diag.err = String((e && e.message) || e); draw(); return ''; }
  };
  $('#snap', wrap).onclick = async () => { const cv = grab(1800); if (!cv) return; draw(t('liveReading')); const txt = await read(cv, 2); if (!done.exp && !done.mrp && !parseBoxText(txt).expiry && !parseBoxText(txt).mrp) draw(t('liveNone')); };
  $('#gal', wrap).onclick = () => $('#fg', wrap).click();
  $('#fg', wrap).onchange = async (e) => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; draw(t('liveReading')); await read(await toCanvas(f, 1800), 2); };

  (async () => {
    draw(t('liveWarm'));
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
      if (closed) { stream.getTracks().forEach((x) => x.stop()); return; }
      video.srcObject = stream; await video.play();
    } catch { draw(t('camError')); return; }
    try { await warmOCR(); } catch (e) { diag.err = String((e && e.message) || e); }
    draw();
    while (!closed) {
      if (!video.videoWidth) { await sleep(150); continue; }
      const cv = grab(); if (cv) await read(cv, 1);
      if (done.exp && done.mrp) { await sleep(900); close(); return; }
    }
  })();
}
