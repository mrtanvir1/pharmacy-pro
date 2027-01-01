// Five A4 invoice designs. Content: shop header, customer name/phone, medicine list with prices, totals.
import { t } from './i18n.js';
import { esc, money, fmtDT, unitTxt } from './print.js';
import { payText, qrSvgUri } from './qr.js';

export const A4_STYLES = [
  { id: 'emerald', name: 'Emerald', a: '#0f766e', b: '#ecfdf5' },
  { id: 'royal', name: 'Royal', a: '#7c3aed', b: '#ec4899' },
  { id: 'mono', name: 'Minimal', a: '#111827', b: '#f3f4f6' },
  { id: 'sunset', name: 'Sunset', a: '#f97316', b: '#e11d48' },
  { id: 'navy', name: 'Navy Gold', a: '#0b1f3a', b: '#d4a017' },
];

const FONT = "'Noto Sans Bengali','Hind Siliguri','Segoe UI',Arial,sans-serif";

export function invoiceA4Body(sale, shop, forImage = true, style = 'emerald') {
  const cur = shop.currency || '৳';
  const M = (n) => money(n, cur);
  const logo = shop.logo ? `<img src="${shop.logo}" style="height:58px;max-width:150px;object-fit:contain;vertical-align:middle;margin-right:14px;background:#fff;border-radius:10px;padding:4px">` : '';
  const name = logo + esc(shop.shopName || 'Pharmacy');
  const cust = sale.customerName || t('walkIn');
  const items = sale.items;
  const contact = [shop.address, shop.phone ? `${t('phone')}: ${shop.phone}` : '', shop.owner].filter(Boolean).map(esc);
  const due = sale.due > 0;
  const wrapStyle = `font-family:${FONT};color:#1b1b2f;background:#fff;box-sizing:border-box;${forImage ? 'width:794px;min-height:1123px;' : ''}position:relative;overflow:hidden;`;

  const rowsGeneric = (o) => items.map((i, n) => `<tr style="${o.rowBg ? (n % 2 ? `background:${o.rowBg};` : '') : ''}">
    <td style="${o.td}width:34px;color:${o.muted}">${n + 1}</td>
    <td style="${o.td}font-weight:700">${esc(i.name)}${i.dose ? `<div style="font-weight:400;font-size:12px;color:#475569;margin-top:2px">💊 ${esc(i.dose)}</div>` : ''}</td>
    <td style="${o.td}text-align:right;white-space:nowrap">${i.qty} ${unitTxt(i)}</td>
    <td style="${o.td}text-align:right">${M(i.price)}</td>
    <td style="${o.td}text-align:right;font-weight:700">${M(i.qty * i.price)}</td></tr>`).join('');
  const head = (o) => `<tr>${[['#', 'left'], [t('name'), 'left'], [t('qty'), 'right'], [t('price'), 'right'], [t('amount'), 'right']].map(([h, al]) => `<th style="${o.th}text-align:${al}">${h}</th>`).join('')}</tr>`;
  const totals = (o) => `<div style="display:flex;justify-content:flex-end;margin-top:22px"><div style="width:338px;padding:0 14px;box-sizing:border-box;${o.box || ''}">
    <div style="display:flex;justify-content:space-between;padding:6px 0"><span>${t('subtotal')}</span><b>${M(sale.subtotal)}</b></div>
    ${sale.discount ? `<div style="display:flex;justify-content:space-between;padding:6px 0"><span>${t('discount')}</span><b>- ${M(sale.discount)}</b></div>` : ''}
    <div style="display:flex;justify-content:space-between;align-items:center;padding:12px 14px;margin:6px -14px;${o.grand}"><span>${t('total')}</span><span style="font-size:22px;font-weight:800">${M(sale.total)}</span></div>
    ${sale.pointsEarned || sale.pointsUsed ? `<div style="display:flex;justify-content:space-between;padding:4px 0;font-size:13px;color:#64748b"><span>⭐ ${t('points')}</span><span>${sale.pointsUsed ? '−' + sale.pointsUsed + ' ' : ''}${sale.pointsEarned ? '+' + sale.pointsEarned + ' ' : ''}(${t('pointsBal')}: ${sale.pointsBal})</span></div>` : ''}
    <div style="display:flex;justify-content:space-between;padding:6px 0"><span>${t('pay')}</span><b>${M(sale.paid)}</b></div>
    ${due ? `<div style="display:flex;justify-content:space-between;padding:6px 0;color:#dc2626;font-weight:800"><span>${t('dueAmt')}</span><span>${M(sale.due)}</span></div>` : ''}</div></div>`;
  const qrBox = payText(shop) ? `<div style="position:absolute;right:44px;bottom:78px;text-align:center;font-size:11px;color:#475569"><img src="${qrSvgUri(payText(shop))}" style="width:92px;height:92px"><br>${esc(payText(shop))}</div>` : '';
  const footer = (c) => `${qrBox}<div style="position:absolute;left:44px;right:44px;bottom:30px;text-align:center;color:${c};font-size:13px;border-top:1px dashed #cbd5e1;padding-top:10px">${esc(shop.footer || t('thanks'))}</div>`;
  const invMeta = (c) => `<div style="color:${c}">${t('billNo')}: <b>${esc(sale.invoiceNo)}</b></div><div style="color:${c}">${t('date')}: <b>${fmtDT(sale.date)}</b></div>`;
  const custLine = (lc) => `<div style="font-size:20px;font-weight:800">${esc(cust)}</div>${sale.customerPhone ? `<div style="margin-top:2px;color:${lc}">📞 ${esc(sale.customerPhone)}</div>` : ''}${sale.patientName ? `<div style="color:${lc}">${t('patient')}: ${esc(sale.patientName)}</div>` : ''}`;
  const tdBase = 'padding:11px 10px;font-size:14.5px;';

  /* 1 — Emerald: tinted header band, solid table head, like a clinic sheet */
  if (style === 'emerald') {
    const g = '#0f766e';
    return `<div style="${wrapStyle}"><div style="height:12px;background:${g}"></div>
    <div style="background:#ecfdf5;padding:26px 44px;border-bottom:1px solid #bde5d6;display:flex;justify-content:space-between;gap:20px">
      <div><div style="font-size:32px;font-weight:800;color:#064e3b">${name}</div><div style="margin-top:6px;color:#3f6f63;line-height:1.55">${contact.join('<br>')}</div></div>
      <div style="text-align:right"><div style="font-size:15px;letter-spacing:2px;font-weight:700;color:${g}">${t('invoice').toUpperCase()}</div>${invMeta('#3f6f63')}</div></div>
    <div style="margin:26px 44px 0;border:1px solid #bde5d6;border-radius:8px;overflow:hidden">
      <div style="background:#ecfdf5;padding:8px 16px;font-weight:700;color:#064e3b;border-bottom:1px solid #bde5d6">${t('customer').toUpperCase()}</div>
      <div style="padding:14px 16px">${custLine('#3f6f63')}</div></div>
    <div style="margin:22px 44px 0;border:1px solid #bde5d6;border-radius:8px;overflow:hidden"><table style="width:100%;border-collapse:collapse">
      ${head({ th: `background:${g};color:#fff;padding:11px 10px;font-size:13px;` })}
      ${rowsGeneric({ td: tdBase + 'border-bottom:1px solid #d7ece4;', muted: '#6b8f84' })}</table></div>
    <div style="margin:0 44px">${totals({ grand: 'background:#ecfdf5;border-radius:8px;color:#064e3b;' })}</div>${footer('#3f6f63')}</div>`;
  }

  /* 2 — Royal: gradient banner, card style, zebra rows */
  if (style === 'royal') {
    return `<div style="${wrapStyle}">
    <div style="background:linear-gradient(120deg,#7c3aed,#ec4899);color:#fff;padding:34px 44px 56px;border-radius:0 0 40px 0">
      <div style="display:flex;justify-content:space-between;gap:20px"><div><div style="font-size:34px;font-weight:800">${name}</div><div style="margin-top:6px;opacity:.9;line-height:1.55">${contact.join('<br>')}</div></div>
      <div style="text-align:right"><div style="font-size:26px;font-weight:800;letter-spacing:2px">${t('invoice').toUpperCase()}</div>${invMeta('rgba(255,255,255,.92)')}</div></div></div>
    <div style="margin:-30px 44px 0;position:relative;background:#fff;border-radius:16px;box-shadow:0 8px 28px rgba(124,58,237,.18);padding:18px 22px;display:flex;justify-content:space-between;align-items:center">
      <div><div style="font-size:12px;letter-spacing:1.5px;color:#7c3aed;font-weight:700">${t('customer').toUpperCase()}</div>${custLine('#6b7090')}</div>
      <div style="text-align:right"><div style="font-size:12px;color:#6b7090">${t('total')}</div><div style="font-size:28px;font-weight:800;color:#7c3aed">${M(sale.total)}</div></div></div>
    <div style="margin:24px 44px 0"><table style="width:100%;border-collapse:separate;border-spacing:0">
      ${head({ th: 'background:#f3e8ff;color:#6d28d9;padding:11px 10px;font-size:13px;' })}
      ${rowsGeneric({ td: tdBase, muted: '#a78bfa', rowBg: '#faf5ff' })}</table></div>
    <div style="margin:0 44px">${totals({ grand: 'background:linear-gradient(120deg,#7c3aed,#ec4899);color:#fff;border-radius:12px;' })}</div>${footer('#7c3aed')}</div>`;
  }

  /* 3 — Minimal: white, hairlines, large type */
  if (style === 'mono') {
    return `<div style="${wrapStyle}padding:48px 56px;">
    <div style="display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #111827;padding-bottom:18px">
      <div><div style="font-size:38px;font-weight:800;letter-spacing:-0.5px">${name}</div><div style="margin-top:6px;color:#6b7280;line-height:1.55">${contact.join(' · ')}</div></div>
      <div style="text-align:right;font-size:13px;color:#6b7280;letter-spacing:3px;font-weight:700">${t('invoice').toUpperCase()}</div></div>
    <div style="display:flex;justify-content:space-between;margin:26px 0 30px">
      <div><div style="font-size:11px;letter-spacing:2px;color:#9ca3af;font-weight:700">${t('customer').toUpperCase()}</div>${custLine('#6b7280')}</div>
      <div style="text-align:right"><div style="font-size:11px;letter-spacing:2px;color:#9ca3af;font-weight:700">${t('billNo').toUpperCase()}</div><div style="font-size:18px;font-weight:700">${esc(sale.invoiceNo)}</div><div style="color:#6b7280;margin-top:4px">${fmtDT(sale.date)}</div></div></div>
    <table style="width:100%;border-collapse:collapse">
      ${head({ th: 'padding:10px 8px;font-size:11px;letter-spacing:1.5px;color:#9ca3af;border-bottom:1px solid #111827;text-transform:uppercase;' })}
      ${rowsGeneric({ td: tdBase + 'padding-left:8px;padding-right:8px;border-bottom:1px solid #e5e7eb;', muted: '#9ca3af' })}</table>
    ${totals({ grand: 'border-top:2px solid #111827;border-bottom:2px solid #111827;margin-left:0;margin-right:0;padding-left:0;padding-right:0;' })}
    <div style="position:absolute;left:56px;right:56px;bottom:30px;color:#9ca3af;font-size:13px;display:flex;justify-content:space-between"><span>${esc(shop.footer || t('thanks'))}</span><span>${name}</span></div></div>`;
  }

  /* 4 — Sunset: colour stripe on the side, pill labels */
  if (style === 'sunset') {
    const grad = 'linear-gradient(180deg,#f97316,#e11d48)';
    return `<div style="${wrapStyle}"><div style="position:absolute;left:0;top:0;bottom:0;width:26px;background:${grad}"></div>
    <div style="padding:40px 44px 0 70px">
      <div style="display:flex;justify-content:space-between;gap:20px"><div><div style="font-size:34px;font-weight:800;background:${grad.replace('180deg', '90deg')};-webkit-background-clip:text;background-clip:text;color:transparent">${name}</div><div style="margin-top:6px;color:#6b7280;line-height:1.55">${contact.join('<br>')}</div></div>
      <div style="text-align:right"><span style="display:inline-block;background:${grad.replace('180deg', '90deg')};color:#fff;padding:6px 18px;border-radius:99px;font-weight:700;letter-spacing:2px">${t('invoice').toUpperCase()}</span><div style="margin-top:10px">${invMeta('#6b7280')}</div></div></div>
      <div style="margin-top:26px;border-radius:14px;background:#fff7ed;border:1px solid #fed7aa;padding:16px 20px">${custLine('#9a6b4a')}</div>
      <table style="width:100%;border-collapse:collapse;margin-top:24px">
        ${head({ th: 'padding:10px;font-size:13px;color:#e11d48;border-bottom:3px solid #f97316;' })}
        ${rowsGeneric({ td: tdBase + 'border-bottom:1px dashed #fdba74;', muted: '#f97316' })}</table>
      ${totals({ grand: `background:${grad.replace('180deg', '90deg')};color:#fff;border-radius:99px;padding-left:22px;padding-right:22px;margin-left:-22px;margin-right:-22px;` })}</div>${footer('#e11d48').replace('left:44px', 'left:70px')}</div>`;
  }

  /* 5 — Navy & Gold: dark header, gold accents */
  const navy = '#0b1f3a', gold = '#d4a017';
  return `<div style="${wrapStyle}"><div style="background:${navy};color:#fff;padding:34px 44px 30px;border-bottom:5px solid ${gold}">
    <div style="display:flex;justify-content:space-between;gap:20px"><div><div style="font-size:34px;font-weight:800;color:${gold}">${name}</div><div style="margin-top:6px;opacity:.85;line-height:1.55">${contact.join('<br>')}</div></div>
    <div style="text-align:right"><div style="font-size:24px;font-weight:800;letter-spacing:3px">${t('invoice').toUpperCase()}</div>${invMeta('rgba(255,255,255,.85)')}</div></div></div>
    <div style="margin:26px 44px 0;display:flex;gap:16px">
      <div style="flex:1;border:1px solid #e5d9a8;border-left:5px solid ${gold};border-radius:6px;padding:14px 18px;background:#fffdf5">${custLine('#6b6240')}</div></div>
    <div style="margin:22px 44px 0"><table style="width:100%;border-collapse:collapse">
      ${head({ th: `background:${navy};color:${gold};padding:11px 10px;font-size:13px;letter-spacing:.5px;` })}
      ${rowsGeneric({ td: tdBase + 'border-bottom:1px solid #e5e7eb;', muted: '#9ca3af', rowBg: '#f8fafc' })}</table></div>
    <div style="margin:0 44px">${totals({ grand: `background:${navy};color:${gold};border-radius:6px;` })}</div>${footer('#6b7280')}</div>`;
}

/** Complete printable A4 page for one invoice. */
export function invoiceA4Doc(sale, shop, style) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(sale.invoiceNo)}</title><style>@page{size:A4;margin:0}html,body{margin:0;padding:0;-webkit-print-color-adjust:exact;print-color-adjust:exact}</style></head><body>${invoiceA4Body(sale, shop, true, style)}</body></html>`;
}
