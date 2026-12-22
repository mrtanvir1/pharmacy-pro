// Thermal receipt (58mm / 80mm) and A4 report printing.
import { Capacitor } from '@capacitor/core';
import { t } from './i18n.js';

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const money = (n, cur = '৳') => `${cur}${(Math.round((Number(n) || 0) * 100) / 100).toLocaleString('en-US')}`;

const fmtDT = (iso) => {
  const d = new Date(iso);
  const p = (x) => String(x).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

export function receiptHTML(sale, shop, paper = '80') {
  const cur = shop.currency || '৳';
  const w = paper === '58' ? '48mm' : '72mm';
  const fs = paper === '58' ? '11px' : '13px';
  const rows = sale.items
    .map(
      (i) => `<tr><td class="n">${esc(i.name)}</td></tr>
      <tr><td class="q">${i.qty} ${unitTxt(i)} × ${money(i.price, cur)}<span class="r">${money(i.qty * i.price, cur)}</span></td></tr>`
    )
    .join('');
  const line = (l, v, b) => `<div class="l${b ? ' b' : ''}"><span>${l}</span><span>${v}</span></div>`;
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(sale.invoiceNo)}</title>
<style>
@page{size:${paper}mm auto;margin:0}
*{box-sizing:border-box}
body{margin:0;padding:2mm 2mm 6mm;width:${paper}mm;font-family:'Noto Sans Bengali','Segoe UI',Arial,sans-serif;font-size:${fs};color:#000}
.w{width:${w};margin:0 auto}
.c{text-align:center}
h1{font-size:${paper === '58' ? '15px' : '18px'};margin:0 0 2px}
.s{font-size:${paper === '58' ? '10px' : '11px'}}
hr{border:0;border-top:1px dashed #000;margin:5px 0}
table{width:100%;border-collapse:collapse}
td.n{padding-top:3px;font-weight:600}
td.q{color:#000}
.r{float:right}
.l{display:flex;justify-content:space-between;margin:1px 0}
.b{font-weight:700;font-size:1.1em}
</style></head><body><div class="w">
<div class="c"><h1>${esc(shop.shopName || 'Pharmacy')}</h1>
${shop.address ? `<div class="s">${esc(shop.address)}</div>` : ''}
${shop.phone ? `<div class="s">${esc(shop.phone)}</div>` : ''}
${shop.owner ? `<div class="s">${esc(shop.owner)}</div>` : ''}</div>
<hr>
${line(t('billNo'), esc(sale.invoiceNo))}
${line(t('date'), fmtDT(sale.date))}
${sale.customerName ? line(t('customer'), esc(sale.customerName)) : ''}
${sale.customerPhone ? line(t('phone'), esc(sale.customerPhone)) : ''}
${sale.patientName ? line(t('patient'), esc(sale.patientName)) : ''}
<hr>
<table>${rows}</table>
<hr>
${line(t('subtotal'), money(sale.subtotal, cur))}
${sale.discount ? line(t('discount'), '- ' + money(sale.discount, cur)) : ''}
${line(t('total'), money(sale.total, cur), true)}
${line(t('pay'), money(sale.paid, cur))}
${sale.due > 0 ? line(t('dueAmt'), money(sale.due, cur), true) : ''}
${sale.change > 0 ? line(t('change'), money(sale.change, cur)) : ''}
<hr>
<div class="c s">${esc(shop.footer || t('thanks'))}</div>
</div></body></html>`;
}

/** Full A4 invoice. forImage=true gives a fixed 794px-wide block for PDF/PNG export. */
export const unitTxt = (i) => (i.unit === 'box' ? t('box') : t('pcs'));

export function invoiceA4Body(sale, shop, forImage = true) {
  const cur = shop.currency || '৳';
  const th = 'padding:9px 10px;background:#f1eefc;border-bottom:2px solid #7c3aed;font-size:13px;';
  const td = 'padding:9px 10px;border-bottom:1px solid #e3e1ee;font-size:14px;';
  const rows = sale.items.map((i, n) => `<tr><td style="${td}">${n + 1}</td><td style="${td}font-weight:600">${esc(i.name)}</td><td style="${td}text-align:right">${i.qty} ${unitTxt(i)}</td><td style="${td}text-align:right">${money(i.price, cur)}</td><td style="${td}text-align:right">${money(i.qty * i.price, cur)}</td></tr>`).join('');
  const kv = (l, v, big) => `<div style="display:flex;justify-content:space-between;padding:${big ? '9px 0 2px' : '4px 0'};${big ? 'font-weight:800;font-size:19px;border-top:2px solid #222;margin-top:5px;' : ''}"><span>${l}</span><span>${v}</span></div>`;
  const info = (l, v) => (v ? `<div style="margin:2px 0"><span style="color:#6b7090">${l}:</span> <b>${esc(v)}</b></div>` : '');
  return `<div style="font-family:'Noto Sans Bengali','Hind Siliguri','Segoe UI',Arial,sans-serif;color:#1b1b2f;background:#fff;box-sizing:border-box;padding:${forImage ? '44px' : '0'};${forImage ? 'width:794px;min-height:1123px;' : ''}">
  <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:4px solid #7c3aed;padding-bottom:16px">
    <div><div style="font-size:28px;font-weight:800;color:#5b21b6">${esc(shop.shopName || 'Pharmacy')}</div>
      ${shop.address ? `<div style="margin-top:4px">${esc(shop.address)}</div>` : ''}
      ${shop.phone ? `<div>${t('phone')}: ${esc(shop.phone)}</div>` : ''}
      ${shop.owner ? `<div>${esc(shop.owner)}</div>` : ''}</div>
    <div style="text-align:right"><div style="font-size:26px;font-weight:800;letter-spacing:1px">${t('invoice').toUpperCase()}</div>
      <div style="margin-top:6px">${t('billNo')}: <b>${esc(sale.invoiceNo)}</b></div><div>${t('date')}: <b>${fmtDT(sale.date)}</b></div></div></div>
  <div style="margin:18px 0;padding:12px 14px;background:#f7f6fd;border-radius:10px">
    ${info(t('customer'), sale.customerName || t('walkIn'))}${info(t('phone'), sale.customerPhone)}${info(t('patient'), sale.patientName)}</div>
  <table style="width:100%;border-collapse:collapse"><tr><th style="${th}">#</th><th style="${th}text-align:left">${t('name')}</th><th style="${th}text-align:right">${t('qty')}</th><th style="${th}text-align:right">${t('price')}</th><th style="${th}text-align:right">${t('amount')}</th></tr>${rows}</table>
  <div style="display:flex;justify-content:flex-end;margin-top:18px"><div style="width:300px">
    ${kv(t('subtotal'), money(sale.subtotal, cur))}${sale.discount ? kv(t('discount'), '- ' + money(sale.discount, cur)) : ''}${kv(t('total'), money(sale.total, cur), true)}
    ${kv(t('pay'), money(sale.paid, cur))}${sale.due > 0 ? `<div style="display:flex;justify-content:space-between;padding:4px 0;font-weight:800;color:#b91c1c"><span>${t('dueAmt')}</span><span>${money(sale.due, cur)}</span></div>` : ''}</div></div>
  <div style="margin-top:46px;text-align:center;color:#6b7090;border-top:1px dashed #bbb;padding-top:12px">${esc(shop.footer || t('thanks'))}</div></div>`;
}

export function a4HTML(title, bodyHTML) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title>
<style>
@page{size:A4;margin:12mm}
body{font-family:'Noto Sans Bengali','Segoe UI',Arial,sans-serif;font-size:12px;color:#111}
h1{font-size:20px;margin:0}h2{font-size:15px;margin:16px 0 6px}
table{width:100%;border-collapse:collapse;margin-top:4px}
th,td{border:1px solid #bbb;padding:4px 6px;text-align:left}
th{background:#eee}td.r,th.r{text-align:right}
.kv{display:flex;gap:18px;flex-wrap:wrap}.kv div{border:1px solid #bbb;padding:6px 10px;border-radius:6px}
</style></head><body>${bodyHTML}</body></html>`;
}

export async function printHTML(html) {
  if (Capacitor.isNativePlatform()) {
    const { Printer } = await import('@capgo/capacitor-printer');
    await Printer.printHtml({ name: 'Pharmacy Pro', html });
    return;
  }
  const f = document.createElement('iframe');
  f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
  document.body.appendChild(f);
  const d = f.contentWindow.document;
  d.open();
  d.write(html);
  d.close();
  setTimeout(() => {
    try {
      f.contentWindow.focus();
      f.contentWindow.print();
    } finally {
      setTimeout(() => f.remove(), 3000);
    }
  }, 350);
}

export function receiptText(sale, shop) {
  const cur = shop.currency || '৳';
  const L = [];
  L.push(shop.shopName || 'Pharmacy');
  if (shop.address) L.push(shop.address);
  if (shop.phone) L.push(shop.phone);
  L.push('------------------------');
  L.push(`${t('billNo')}: ${sale.invoiceNo}`);
  L.push(`${t('date')}: ${fmtDT(sale.date)}`);
  if (sale.customerName) L.push(`${t('customer')}: ${sale.customerName}`);
  if (sale.customerPhone) L.push(`${t('phone')}: ${sale.customerPhone}`);
  L.push('------------------------');
  sale.items.forEach((i) => L.push(`${i.name}\n  ${i.qty} ${unitTxt(i)} x ${i.price} = ${money(i.qty * i.price, cur)}`));
  L.push('------------------------');
  L.push(`${t('total')}: ${money(sale.total, cur)}`);
  L.push(`${t('pay')}: ${money(sale.paid, cur)}`);
  if (sale.due > 0) L.push(`${t('dueAmt')}: ${money(sale.due, cur)}`);
  L.push(shop.footer || t('thanks'));
  return L.join('\n');
}
