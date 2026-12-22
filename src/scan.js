// Barcode scanner (camera) using ZXing. Works on phone, tablet and PC webcam.
import { BrowserMultiFormatReader } from '@zxing/browser';
import { DecodeHintType, BarcodeFormat } from '@zxing/library';
import { t } from './i18n.js';

function beep() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const o = ctx.createOscillator();
    o.type = 'square';
    o.frequency.value = 1000;
    o.connect(ctx.destination);
    o.start();
    setTimeout(() => { o.stop(); ctx.close(); }, 90);
  } catch {}
  try { navigator.vibrate && navigator.vibrate(40); } catch {}
}

/**
 * Opens a full-screen scanner. onCode(code, api) is called for each new code.
 * options.continuous: keep scanning until user presses close.
 */
export function openScanner(onCode, options = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'scanner';
  wrap.innerHTML = `
    <div class="scan-box">
      <video playsinline muted></video>
      <div class="scan-frame"><i></i></div>
    </div>
    <div class="scan-msg">${t('scanning')}</div>
    <div class="scan-last"></div>
    <button class="btn light scan-close">✕ ${t('close')}</button>`;
  document.body.appendChild(wrap);

  const video = wrap.querySelector('video');
  const msg = wrap.querySelector('.scan-msg');
  const last = wrap.querySelector('.scan-last');
  const hints = new Map();
  hints.set(DecodeHintType.TRY_HARDER, true);
  hints.set(DecodeHintType.POSSIBLE_FORMATS, [
    BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A, BarcodeFormat.UPC_E,
    BarcodeFormat.CODE_128, BarcodeFormat.CODE_39, BarcodeFormat.ITF, BarcodeFormat.QR_CODE, BarcodeFormat.DATA_MATRIX,
  ]);
  const reader = new BrowserMultiFormatReader(hints, { delayBetweenScanAttempts: 80 });
  let controls = null;
  let closed = false;
  let lastCode = '';
  let lastAt = 0;

  const close = () => {
    if (closed) return;
    closed = true;
    try { controls && controls.stop(); } catch {}
    wrap.remove();
  };
  wrap.querySelector('.scan-close').onclick = close;

  const api = {
    close,
    flash(text) { last.textContent = text; },
  };

  reader
    .decodeFromConstraints(
      { video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } } },
      video,
      (result) => {
        if (!result || closed) return;
        const code = result.getText();
        const now = Date.now();
        if (code === lastCode && now - lastAt < 1800) return;
        lastCode = code;
        lastAt = now;
        beep();
        last.textContent = code;
        if (!options.continuous) close();
        onCode(code, api);
      }
    )
    .then((c) => {
      controls = c;
      if (closed) c.stop();
    })
    .catch(() => {
      msg.textContent = t('camError');
    });

  return api;
}
