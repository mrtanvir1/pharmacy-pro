import { missingPage, quickFind } from './finder.js';
import './style.css';
import './fx.css';
import './dash.css';
import { initFx, countUp, pageIn } from './fx.js';
import { t } from './i18n.js';
import { S, loadAll } from './store.js';
import { $, $$, esc, closeTopModal, toast } from './ui.js';
import { checkAccess, registerUser, loginUser, logoutUser, resetPassword } from './license.js';
import { dashboard, stockPage, posPage, duePage, productForm } from './pages1.js';
import { rxPage, reportPage, settingsPage } from './pages2.js';
import { morePage, expiryPage, orderPage, buyPage, returnsPage, cashPage } from './pages3.js';
import { themePage } from './theme.js';
import { shelfPage } from './shelf.js';
import { reorderPage, slowPage, comparePage, profitPage, briefPage } from './smart.js';
import { refillPage, greetPage, ctrlPage, initNightly, setupNightly } from './care.js';
import { labelsPage } from './labels.js';
import { startPage } from './start.js';
import { needLock, lockScreen, pageAllowed } from './staff.js';
import { autoBackup } from './backup.js';
import { Capacitor } from '@capacitor/core';

const ALL_PAGES = [
  ['dash', '🏠', dashboard], ['pos', '🛒', posPage], ['stock', '💊', stockPage], ['due', '📒', duePage], ['more', '🧩', morePage],
  ['rx', '📝', rxPage], ['expiry', '⏰', expiryPage], ['order', '📋', orderPage], ['buy', '🚚', buyPage], ['returns', '↩️', returnsPage],
  ['cash', '🧮', cashPage], ['report', '📊', reportPage], ['theme', '🎨', themePage], ['shelf', '📍', shelfPage], ['brief', '🌅', briefPage], ['missing', '❌', missingPage], ['reorder', '🛒', reorderPage], ['slow', '🐢', slowPage], ['compare', '🆚', comparePage], ['profit', '📈', profitPage], ['refill', '💊', refillPage], ['greet', '🎂', greetPage], ['ctrl', '⛔', ctrlPage], ['labels', '🏷️', labelsPage], ['start', '🏪', startPage], ['settings', '⚙️', settingsPage],
];
const SIDE_HIDE = ['more', 'reorder', 'slow', 'compare', 'refill', 'greet', 'ctrl', 'labels', 'start', 'theme'];
const MOBILE = ['dash', 'pos', 'stock', 'due', 'more'];
const pages = () => ALL_PAGES.filter(([k]) => pageAllowed(k));
let cur = 'dash';

function shell() {
  const root = $('#root');
  const PAGES = pages();
  if (!PAGES.find((p) => p[0] === cur)) cur = 'dash';
  const nav = (cls) => PAGES.filter(([k]) => !SIDE_HIDE.includes(k)).map(([k, ic]) => `<button class="${cls} ${k === cur ? 'on' : ''}" data-p="${k}"><span class="ic">${ic}</span><span>${t(k)}</span></button>`).join('');
  const mobile = PAGES.filter(([k]) => MOBILE.includes(k));
  root.innerHTML = `<div class="app">
    <aside class="side"><div class="brand"><div class="logo">💊</div><div><b>${esc(S.shop.shopName || t('appName'))}</b><small>${esc(S.shop.owner || '')}</small></div></div>${nav('nav-i')}</aside>
    <main class="content"><header class="top"><h1>${PAGES.find((p) => p[0] === cur)[1]} ${t(cur)}<small>${esc(S.shop.shopName || t('appName'))}</small></h1>
      <button class="tb" id="lg">${S.ui.lang === 'bn' ? 'EN' : 'বাং'}</button><button class="tb" id="st">⚙️</button></header>
      <div class="page" id="page"></div></main><button class="fabfind" id="fabf" aria-label="find">🔎</button>
    <nav class="bottom">${mobile.map(([k, ic]) => `<button class="${k === cur ? 'on' : ''}" data-p="${k}"><span class="ic">${ic}</span>${t(k)}</button>`).join('')}</nav></div>`;
  $$('[data-p]', root).forEach((b) => (b.onclick = () => go(b.dataset.p)));
  $('#st', root).onclick = () => go('settings');
  $('#fabf', root).onclick = quickFind;
  $('#lg', root).onclick = async () => { S.ui.lang = S.ui.lang === 'bn' ? 'en' : 'bn'; (await import('./store.js')).saveUI(); render(); };
  const page = $('#page', root);
  const fn = PAGES.find((p) => p[0] === cur)[2];
  fn(page, render);
  countUp(page);
}
const hist = [];
const go = (p) => { if (p !== cur) hist.push(cur); cur = p; shell(); pageIn($('#page')); window.scrollTo(0, 0); };
let lastBack = 0;
async function setupBack() {
  if (!Capacitor.isNativePlatform()) return;
  const { App } = await import('@capacitor/app');
  App.addListener('backButton', () => {
    if (closeTopModal()) return;
    while (hist.length) { const p = hist.pop(); if (p !== cur && pages().find((x) => x[0] === p)) { cur = p; shell(); window.scrollTo(0, 0); return; } }
    if (cur !== 'dash') { cur = 'dash'; shell(); window.scrollTo(0, 0); return; }
    if (Date.now() - lastBack < 2000) return App.exitApp();
    lastBack = Date.now(); toast(t('pressBackAgain'));
  });
}
setupBack();
initFx(); initNightly(); setTimeout(setupNightly, 6000);
window.__go = go;
export const render = () => shell();

function gate(state, lic) {
  const root = $('#root');
  const box = (inner) => (root.innerHTML = `<div class="gate"><div class="box"><div class="logo">💊</div><h1>${t('appName')}</h1>${inner}</div></div>`);
  const msg = { pending: ['pendingTitle', 'pendingText'], blocked: ['blockedTitle', 'blockedText'], expired: ['blockedTitle', 'expiredText'], needOnline: ['pendingTitle', 'needOnline'] }[state];
  if (msg) {
    box(`<p class="sub"><b>${t(msg[0])}</b><br>${t(msg[1])}</p>${lic ? `<p class="sub">${esc(lic.email || '')}</p>` : ''}
      <button class="btn primary block" id="re">${t('checkAgain')}</button><button class="btn block" id="lo" style="margin-top:8px">${t('logout')}</button>`);
    $('#re', root).onclick = start;
    $('#lo', root).onclick = async () => { await logoutUser(); start(); };
    return;
  }
  let mode = 'login';
  const draw = () => {
    box(`<p class="sub">${t('activate')}</p>
      <div class="seg" style="display:flex;margin-bottom:8px"><button class="grow ${mode === 'login' ? 'on' : ''}" data-m="login">${t('login')}</button><button class="grow ${mode === 'reg' ? 'on' : ''}" data-m="reg">${t('register')}</button></div>
      ${mode === 'reg' ? `<label class="f">${t('yourName')}</label><input class="inp" id="nm"><label class="f">${t('shopName')}</label><input class="inp" id="sp"><label class="f">${t('phone')}</label><input class="inp" id="ph" inputmode="tel"><label class="f">${t('refCode')}</label><input class="inp" id="rc" autocapitalize="characters" placeholder="${t('optional')}">` : ''}
      <label class="f">${t('email')}</label><input class="inp" id="em" type="email" autocomplete="username"><label class="f">${t('password')}</label><input class="inp" id="pw" type="password" autocomplete="current-password">
      <button class="btn primary block" id="go" style="margin-top:14px">${mode === 'reg' ? t('register') : t('login')}</button>
      ${mode === 'login' ? `<button class="btn block" id="fp" style="margin-top:8px">${t('forgotPw')}</button>` : ''}`);
    const fp = $('#fp', root);
    if (fp) fp.onclick = async () => {
      const em = $('#em', root).value.trim();
      if (!em) return toastMsg(t('enterEmailFirst'), true);
      if (!navigator.onLine) return toastMsg(t('needInternet'), true);
      try { await resetPassword(em); toastMsg(t('resetSent')); } catch { toastMsg(t('resetSent')); }
    };
    $$('[data-m]', root).forEach((b) => (b.onclick = () => { mode = b.dataset.m; draw(); }));
    $('#go', root).onclick = async () => {
      const em = $('#em', root).value.trim(), pw = $('#pw', root).value;
      if (!em || pw.length < 6) return toastMsg(t('fillAll'), true);
      if (!navigator.onLine) return toastMsg(t('needInternet'), true);
      try {
        if (mode === 'reg') {
          const nm = $('#nm', root).value.trim(); if (!nm) return toastMsg(t('fillAll'), true);
          await registerUser({ name: nm, email: em, password: pw, shop: $('#sp', root).value.trim(), phone: $('#ph', root).value.trim(), ref: $('#rc', root).value });
        } else await loginUser(em, pw);
        start();
      } catch (e) { toastMsg(e.message === 'noProfile' ? t('noProfile') : /email-already/.test(e.code || '') ? 'Email already used' : t('wrongCreds'), true); }
    };
  };
  const toastMsg = (m, bad) => { const h = $('#toast'); const el = document.createElement('div'); el.className = 't' + (bad ? ' bad' : ''); el.textContent = m; h.appendChild(el); setTimeout(() => el.remove(), 2500); };
  draw();
}

async function start() {
  await loadAll();
  const { state, lic } = await checkAccess();
  $('#boot')?.remove();
  if (state === 'open' || state === 'ok') {
    if (!S.shop.shopName && !S.products.length && state === 'open') cur = 'dash';
    if (needLock()) lockScreen($('#root'), () => { autoBackup(); import('./priceupdate.js').then((m) => setTimeout(m.autoPriceCheck, 4000)); shell(); });
    else { autoBackup(); import('./priceupdate.js').then((m) => setTimeout(m.autoPriceCheck, 4000)); shell(); }
  } else gate(state, lic);
}

if ('serviceWorker' in navigator && !Capacitor.isNativePlatform() && location.protocol.startsWith('http')) {
  window.addEventListener('load', () => navigator.serviceWorker.register('./sw.js').catch(() => {}));
}
window.addEventListener('online', () => { /* re-verify silently on reconnect */ checkAccess().then(({ state }) => { if (state !== 'ok' && state !== 'open') start(); }); });
start();
