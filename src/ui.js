import { t } from './i18n.js';
import { esc } from './print.js';

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export { esc };

export function toast(msg, bad = false) {
  const host = $('#toast');
  if (!host) return;
  const el = document.createElement('div');
  el.className = 't' + (bad ? ' bad' : '');
  el.textContent = msg;
  host.appendChild(el);
  setTimeout(() => el.remove(), 2400);
}

/** Opens a bottom-sheet modal. Returns {el, close}. */
const stack = [];
export function closeTopModal() { while (stack.length) { const c = stack.pop(); if (c.bg.isConnected) { c.bg.remove(); return true; } } return false; }
export function modal(html, onMount) {
  const bg = document.createElement('div');
  bg.className = 'modal-bg';
  bg.innerHTML = `<div class="modal">${html}</div>`;
  document.body.appendChild(bg);
  const close = () => bg.remove();
  stack.push({ bg });
  bg.addEventListener('mousedown', (e) => { if (e.target === bg) close(); });
  const api = { el: bg.firstElementChild, close };
  onMount && onMount(api);
  return api;
}

export function confirmBox(message) {
  return new Promise((resolve) => {
    modal(
      `<h2>${esc(message)}</h2><div class="row" style="margin-top:14px"><button class="btn grow" data-n>${t('cancel')}</button><button class="btn danger grow" data-y>${t('done')}</button></div>`,
      ({ el, close }) => {
        el.querySelector('[data-n]').onclick = () => { close(); resolve(false); };
        el.querySelector('[data-y]').onclick = () => { close(); resolve(true); };
      }
    );
  });
}

export const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };

const BN = '০১২৩৪৫৬৭৮৯';
export const bnDigits = (s) => String(s).replace(/[0-9]/g, (d) => BN[d]);

export function download(filename, text, type = 'application/json') {
  const blob = new Blob([text], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}

export function toCSV(rows) {
  return '\ufeff' + rows.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
}

export const fmtDate = (iso) => {
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
};
export const fmtTime = (iso) => {
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}`;
};

export const catLabel = (c) => t(c) || c;
export const CATS = ['tablet', 'capsule', 'syrup', 'injection', 'cream', 'drops', 'saline', 'other'];
export const UNITS = ['pcs', 'strip', 'box', 'bottle', 'tube', 'vial'];
