// A4 invoice → PNG / PDF, saved to the phone (Android) or downloaded (web).
import { invoiceA4Body } from './a4styles.js';

const isNative = () => !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());

async function renderCanvas(sale, shop, style) {
  const { default: html2canvas } = await import('html2canvas');
  const host = document.createElement('div');
  host.style.cssText = 'position:fixed;left:-10000px;top:0;width:794px;background:#fff;z-index:-1';
  host.innerHTML = invoiceA4Body(sale, shop, true, style);
  document.body.appendChild(host);
  try {
    if (document.fonts && document.fonts.ready) await document.fonts.ready;
    return await html2canvas(host.firstElementChild, { scale: 2, backgroundColor: '#ffffff', useCORS: true, width: 794, windowWidth: 794 });
  } finally { host.remove(); }
}

async function toBlob(sale, shop, kind, style) {
  const canvas = await renderCanvas(sale, shop, style);
  if (kind === 'png') return new Promise((res) => canvas.toBlob(res, 'image/png'));
  const { jsPDF } = await import('jspdf');
  const pdf = new jsPDF({ unit: 'pt', format: 'a4', orientation: 'portrait' });
  const pw = pdf.internal.pageSize.getWidth(), ph = pdf.internal.pageSize.getHeight();
  const ratio = pw / canvas.width;
  const pageHpx = Math.floor(ph / ratio);
  for (let y = 0, n = 0; y < canvas.height; y += pageHpx, n++) {
    const h = Math.min(pageHpx, canvas.height - y);
    const part = document.createElement('canvas');
    part.width = canvas.width; part.height = h;
    part.getContext('2d').drawImage(canvas, 0, y, canvas.width, h, 0, 0, canvas.width, h);
    if (n) pdf.addPage();
    pdf.addImage(part.toDataURL('image/jpeg', 0.95), 'JPEG', 0, 0, pw, h * ratio);
  }
  return pdf.output('blob');
}

const blobToBase64 = (blob) => new Promise((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(String(r.result).split(',')[1]);
  r.onerror = rej;
  r.readAsDataURL(blob);
});

/** Returns a short text saying where the file went. */
export async function saveInvoiceFile(sale, shop, kind, style) {
  const blob = await toBlob(sale, shop, kind, style || shop.a4Style || 'emerald');
  const name = `${String(sale.invoiceNo).replace(/[^\w.-]+/g, '_')}.${kind}`;
  if (!isNative()) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    return name;
  }
  const data = await blobToBase64(blob);
  try {
    const { registerPlugin } = await import('@capacitor/core');
    const FileSaver = registerPlugin('FileSaver');
    const r = await FileSaver.save({ name, data, mime: kind === 'png' ? 'image/png' : 'application/pdf', folder: kind === 'png' ? 'Pictures' : 'Documents' });
    return r.path;
  } catch (e) {
    // Last resort only: if direct saving fails, open the Share sheet so the file is not lost.
    const { Filesystem, Directory } = await import('@capacitor/filesystem');
    const w = await Filesystem.writeFile({ path: name, data, directory: Directory.Cache });
    const { Share } = await import('@capacitor/share');
    await Share.share({ title: name, files: [w.uri], dialogTitle: name });
    return name;
  }
}
