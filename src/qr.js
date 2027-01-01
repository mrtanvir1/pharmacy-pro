import QRCode from 'qrcode';
/** payment QR text: the mobile-banking number (bKash / Nagad / Rocket) */
export const payText = (shop) => (shop && shop.payNumber ? `${shop.payType || 'bKash'}: ${String(shop.payNumber).trim()}` : '');
export function qrMatrix(text) { const q = QRCode.create(text, { errorCorrectionLevel: 'M' }); return { n: q.modules.size, get: (r, c) => !!q.modules.get(r, c) }; }
export function qrSvgUri(text) {
  const m = qrMatrix(text), q = 2; let d = '';
  for (let r = 0; r < m.n; r++) for (let c = 0; c < m.n; c++) if (m.get(r, c)) d += `M${c + q},${r + q}h1v1h-1z`;
  const s = m.n + q * 2;
  return `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${s} ${s}" shape-rendering="crispEdges"><rect width="${s}" height="${s}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`)}`;
}
export function qrDraw(ctx, text, x, y, size) {
  const m = qrMatrix(text), q = 2, k = size / (m.n + q * 2);
  ctx.fillStyle = '#fff'; ctx.fillRect(x, y, size, size); ctx.fillStyle = '#000';
  for (let r = 0; r < m.n; r++) for (let c = 0; c < m.n; c++) if (m.get(r, c)) ctx.fillRect(Math.floor(x + (c + q) * k), Math.floor(y + (r + q) * k), Math.ceil(k), Math.ceil(k));
}
