// Staff PIN lock + roles. Owner sees everything; cashier can sell and view stock but not costs, profit, reports or settings.
import { t } from './i18n.js';
import { S, saveStaff } from './store.js';
import { $, $$, esc, toast, modal, confirmBox } from './ui.js';

export async function hashPin(pin, salt) {
  try {
    const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${salt}:${pin}`));
    return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
  } catch { let h = 7; for (const c of `${salt}:${pin}`) h = (h * 31 + c.charCodeAt(0)) | 0; return 'x' + h; }
}

export const lockEnabled = () => S.staff.length > 0;
export const isOwner = () => !lockEnabled() || (S.session && S.session.role === 'owner');
export const canSeeCost = isOwner;
const CASHIER_PAGES = ['dash', 'pos', 'stock', 'due', 'more', 'returns', 'rx'];
export const pageAllowed = (k) => isOwner() || CASHIER_PAGES.includes(k);
export const needLock = () => lockEnabled() && !S.session;
export const lockNow = () => { S.session = null; };

export function lockScreen(root, onUnlock) {
  let sel = S.staff[0] && S.staff[0].id;
  let fails = 0, until = 0;
  const draw = () => {
    root.innerHTML = `<div class="gate"><div class="box"><div class="logo">🔒</div><h1>${esc(S.shop.shopName || t('appName'))}</h1><p class="sub">${t('enterPin')}</p>
      <div class="chips" style="justify-content:center">${S.staff.map((u) => `<button class="chip ${u.id === sel ? 'on' : ''}" data-u="${u.id}">${u.role === 'owner' ? '👑' : '🧑‍💼'} ${esc(u.name)}</button>`).join('')}</div>
      <input class="inp" id="pin" type="password" inputmode="numeric" autocomplete="off" placeholder="PIN" style="text-align:center;font-size:22px;letter-spacing:6px;margin-top:12px">
      <button class="btn primary block" id="ok" style="margin-top:12px">${t('unlock')}</button></div></div>`;
    $$('[data-u]', root).forEach((b) => (b.onclick = () => { sel = +b.dataset.u; draw(); }));
    const go = async () => {
      if (Date.now() < until) return toast(t('tryLater'), true);
      const u = S.staff.find((x) => x.id === sel); if (!u) return;
      if ((await hashPin($('#pin', root).value, u.id)) === u.hash) { S.session = { id: u.id, name: u.name, role: u.role }; onUnlock(); }
      else { fails += 1; if (fails >= 5) { until = Date.now() + 30000; fails = 0; } toast(t('wrongPin'), true); $('#pin', root).value = ''; }
    };
    $('#ok', root).onclick = go;
    $('#pin', root).onkeydown = (e) => e.key === 'Enter' && go();
  };
  draw();
}

/** Settings card: manage users */
export function mountStaffSettings(box, rerender) {
  const draw = () => {
    box.innerHTML = `<h3>👥 ${t('staffTitle')}</h3><div class="mut" style="font-size:13px;margin-bottom:8px">${t('staffHelp')}</div>
      ${S.staff.map((u) => `<div class="li"><div class="av">${u.role === 'owner' ? '👑' : '🧑‍💼'}</div><div class="grow"><div class="t">${esc(u.name)}</div><div class="s">${t(u.role === 'owner' ? 'roleOwner' : 'roleCashier')}</div></div>
        <button class="btn sm" data-pin="${u.id}">PIN</button><button class="btn sm danger" data-del="${u.id}">🗑</button></div>`).join('') || `<div class="empty">${t('noData')}</div>`}
      <button class="btn primary block" id="addu" style="margin-top:10px">➕ ${t('addUser')}</button>`;
    $('#addu', box).onclick = () => userForm();
    $$('[data-pin]', box).forEach((b) => (b.onclick = () => userForm(S.staff.find((x) => x.id == b.dataset.pin))));
    $$('[data-del]', box).forEach((b) => (b.onclick = async () => {
      const u = S.staff.find((x) => x.id == b.dataset.del);
      if (u.role === 'owner' && S.staff.filter((x) => x.role === 'owner').length === 1 && S.staff.length > 1) return toast(t('needOwner'), true);
      if (!(await confirmBox(t('confirmDelete')))) return;
      S.staff = S.staff.filter((x) => x.id !== u.id); await saveStaff();
      if (!S.staff.length) S.session = null;
      draw(); rerender && rerender();
    }));
  };
  const userForm = (u) => modal(`<h2>${u ? esc(u.name) : t('addUser')}</h2><div class="form2">
      <div class="full"><label class="f">${t('name')}</label><input class="inp" id="un" value="${esc(u ? u.name : '')}" ${u ? 'disabled' : ''}></div>
      <div><label class="f">${t('role')}</label><select class="inp" id="ur" ${u ? 'disabled' : ''}><option value="owner" ${u && u.role === 'owner' ? 'selected' : ''}>${t('roleOwner')}</option><option value="cashier" ${u && u.role === 'cashier' ? 'selected' : ''}>${t('roleCashier')}</option></select></div>
      <div><label class="f">PIN (4+)</label><input class="inp" id="up" type="password" inputmode="numeric" autocomplete="off"></div></div>
    <div class="row" style="margin-top:14px"><button class="btn grow" id="x">${t('cancel')}</button><button class="btn primary grow" id="o">${t('save')}</button></div>`, ({ el, close }) => {
    $('#x', el).onclick = close;
    $('#o', el).onclick = async () => {
      const name = $('#un', el).value.trim(), pin = $('#up', el).value.trim(), role = $('#ur', el).value;
      if (!name || pin.length < 4 || !/^\d+$/.test(pin)) return toast(t('pinRule'), true);
      if (!u && role !== 'owner' && !S.staff.some((x) => x.role === 'owner')) return toast(t('needOwner'), true);
      const id = u ? u.id : Date.now();
      const row = { id, name, role, hash: await hashPin(pin, id) };
      if (u) Object.assign(u, row); else S.staff.push(row);
      await saveStaff();
      if (!S.session) S.session = { id, name, role }; // the person who sets it up stays signed in
      close(); toast(t('saved')); draw(); rerender && rerender();
    };
  });
  draw();
}
