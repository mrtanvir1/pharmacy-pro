// Direct Bluetooth (Classic SPP) ESC/POS thermal printing for the Android app.
// The receipt is drawn as an image first, so Bangla text prints correctly on any printer.
import { payText, qrDraw } from './qr.js';
import { Capacitor } from '@capacitor/core';
import { t } from './i18n.js';
import { money } from './print.js';
import { logoImage } from './store.js';

export const isNative = () => Capacitor.isNativePlatform();

async function plugin() {
  const m = await import('@e-is/capacitor-bluetooth-serial');
  return m.BluetoothSerial;
}

export async function ensureEnabled() {
  const bt = await plugin();
  const s = await bt.isEnabled();
  if (!s.enabled) {
    const r = await bt.enable();
    if (!r.enabled) throw new Error('Bluetooth is off');
  }
  return bt;
}

/** nearby devices (~5 s discovery). Pair the printer in Android settings first. */
export async function scanPrinters() {
  const bt = await ensureEnabled();
  const r = await bt.scan();
  const seen = new Set();
  return (r.devices || []).filter((d) => d.address && !seen.has(d.address) && seen.add(d.address));
}

// ---------- receipt drawing ----------
const FONT = "'Noto Sans Bengali','Hind Siliguri','Noto Sans',system-ui,sans-serif";
const fmtDT = (iso) => {
  const d = new Date(iso), p = (x) => String(x).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

function wrap(ctx, text, maxW) {
  const out = [];
  let line = '';
  for (const word of String(text).split(/(\s+)/)) {
    if (ctx.measureText(line + word).width <= maxW || !line) line += word;
    else { out.push(line.trimEnd()); line = word.trimStart(); }
  }
  if (line.trim()) out.push(line.trimEnd());
  return out.length ? out : [''];
}

export function drawReceipt(sale, shop, paper = '80') {
  const W = paper === '58' ? 384 : 576;
  const fs = paper === '58' ? 24 : 26;
  const pad = 6;
  const cur = shop.currency || '৳';
  const ops = []; // collect first, then size the canvas
  const probe = document.createElement('canvas').getContext('2d');
  const font = (sz, bold) => `${bold ? '700 ' : '500 '}${sz}px ${FONT}`;

  const text = (s, o = {}) => {
    const sz = o.size || fs;
    probe.font = font(sz, o.bold);
    wrap(probe, s, W - pad * 2).forEach((ln) => ops.push({ k: 't', s: ln, sz, bold: o.bold, align: o.align || 'left' }));
  };
  const row = (l, r, o = {}) => ops.push({ k: 'r', l, r, sz: o.size || fs, bold: o.bold });
  const rule = () => ops.push({ k: 'h' });
  const gap = (h = 6) => ops.push({ k: 'g', h });

  const lg = logoImage();
  if (lg) { const h = Math.min(80, Math.round((W * 0.5) * lg.naturalHeight / lg.naturalWidth)); ops.push({ k: 'i', img: lg, h, w: Math.round(h * lg.naturalWidth / lg.naturalHeight) }); }
  text(shop.shopName || 'Pharmacy', { size: fs + 8, bold: true, align: 'center' });
  if (shop.address) text(shop.address, { size: fs - 4, align: 'center' });
  if (shop.phone) text(shop.phone, { size: fs - 4, align: 'center' });
  if (shop.owner) text(shop.owner, { size: fs - 4, align: 'center' });
  rule();
  row(t('billNo'), sale.invoiceNo);
  row(t('date'), fmtDT(sale.date));
  if (sale.customerName) row(t('customer'), sale.customerName);
  if (sale.customerPhone) row(t('phone'), sale.customerPhone);
  if (sale.patientName) row(t('patient'), sale.patientName);
  rule();
  sale.items.forEach((i) => {
    text(i.name, { bold: true });
    if (i.dose) text('  ' + i.dose, { size: fs - 4 });
    row(`${i.qty} ${i.unit === 'box' ? t('box') : t('pcs')} × ${money(i.price, cur)}`, money(i.qty * i.price, cur));
  });
  rule();
  row(t('subtotal'), money(sale.subtotal, cur));
  if (sale.discount) row(t('discount'), '- ' + money(sale.discount, cur));
  row(t('total'), money(sale.total, cur), { bold: true, size: fs + 4 });
  if (sale.pointsEarned || sale.pointsUsed) row('* ' + t('points'), (sale.pointsUsed ? '-' + sale.pointsUsed + ' ' : '') + (sale.pointsEarned ? '+' + sale.pointsEarned + ' ' : '') + '(' + sale.pointsBal + ')');
  row(t('pay'), money(sale.paid, cur));
  if (sale.due > 0) row(t('dueAmt'), money(sale.due, cur), { bold: true });
  if (sale.change > 0) row(t('change'), money(sale.change, cur));
  rule();
  if (payText(shop)) { ops.push({ k: 'q', s: 130, txt: payText(shop) }); text(payText(shop), { size: fs - 6, align: 'center' }); }
  text(shop.footer || t('thanks'), { size: fs - 2, align: 'center' });
  gap(10);

  const lh = (sz) => Math.round(sz * 1.35);
  const H = ops.reduce((a, o) => a + (o.k === 'q' ? o.s + 6 : o.k === 'h' ? 12 : o.k === 'g' ? o.h : o.k === 'i' ? o.h + 6 : lh(o.sz)), 0) + 8;
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const c = cv.getContext('2d');
  c.fillStyle = '#fff'; c.fillRect(0, 0, W, H);
  c.fillStyle = '#000'; c.textBaseline = 'top';
  let y = 4;
  for (const o of ops) {
    if (o.k === 'h') { c.fillRect(pad, y + 5, W - pad * 2, 2); y += 12; continue; }
    if (o.k === 'g') { y += o.h; continue; }
    if (o.k === 'q') { qrDraw(c, o.txt, Math.round((W - o.s) / 2), y, o.s); c.fillStyle = '#000'; y += o.s + 6; continue; }
    if (o.k === 'i') { c.drawImage(o.img, Math.round((W - o.w) / 2), y, o.w, o.h); y += o.h + 6; continue; }
    c.font = font(o.sz, o.bold);
    if (o.k === 't') {
      c.textAlign = o.align === 'center' ? 'center' : 'left';
      c.fillText(o.s, o.align === 'center' ? W / 2 : pad, y);
    } else {
      c.textAlign = 'left'; c.fillText(o.l, pad, y);
      c.textAlign = 'right'; c.fillText(o.r, W - pad, y);
    }
    y += lh(o.sz);
  }
  return cv;
}

// ---------- ESC/POS ----------
export function canvasToEscPos(cv, { cut = false } = {}) {
  const w = cv.width, h = cv.height, wb = Math.ceil(w / 8);
  const px = cv.getContext('2d').getImageData(0, 0, w, h).data;
  const bytes = [0x1b, 0x40]; // init
  const BAND = 96; // rows per raster command (keeps cheap printers happy)
  for (let y0 = 0; y0 < h; y0 += BAND) {
    const rows = Math.min(BAND, h - y0);
    bytes.push(0x1d, 0x76, 0x30, 0x00, wb & 255, wb >> 8, rows & 255, rows >> 8);
    for (let y = y0; y < y0 + rows; y++) {
      for (let xb = 0; xb < wb; xb++) {
        let b = 0;
        for (let bit = 0; bit < 8; bit++) {
          const x = xb * 8 + bit;
          if (x < w) {
            const i = (y * w + x) * 4;
            const lum = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
            if (lum < 140) b |= 0x80 >> bit;
          }
        }
        bytes.push(b);
      }
    }
  }
  bytes.push(0x1b, 0x64, 4); // feed 4 lines
  if (cut) bytes.push(0x1d, 0x56, 0x42, 0x00);
  return bytes;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function sendBytes(address, bytes) {
  const bt = await ensureEnabled();
  let connected = false;
  try { connected = (await bt.isConnected({ address })).connected; } catch {}
  if (!connected) {
    try { await bt.connect({ address }); } catch { await bt.connectInsecure({ address }); }
  }
  const CH = 1024;
  for (let i = 0; i < bytes.length; i += CH) {
    await bt.write({ address, value: bytes.slice(i, i + CH) });
    await sleep(60);
  }
  await sleep(400);
  try { await bt.disconnect({ address }); } catch {}
}

export async function printReceiptBT(sale, shop) {
  const cv = drawReceipt(sale, shop, shop.paper || '80');
  await sendBytes(shop.btAddress, canvasToEscPos(cv, { cut: !!shop.btCut }));
}

export async function printTestBT(shop) {
  const sale = {
    invoiceNo: 'TEST-0001', date: new Date().toISOString(), customerName: '', patientName: '',
    items: [{ name: 'Napa 500mg', qty: 2, price: 1.2 }, { name: 'বাংলা টেস্ট', qty: 1, price: 10 }],
    subtotal: 12.4, discount: 0, total: 12.4, paid: 12.4, due: 0, change: 0,
  };
  await printReceiptBT(sale, shop);
}
