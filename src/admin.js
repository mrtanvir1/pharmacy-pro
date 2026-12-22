// Admin panel: approve / block / set expiry for users. Open /admin.html
import './style.css';
import { isConfigured } from './firebase-config.js';

const root = document.getElementById('root');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const toast = (m, bad) => { const h = document.getElementById('toast'); const e = document.createElement('div'); e.className = 't' + (bad ? ' bad' : ''); e.textContent = m; h.appendChild(e); setTimeout(() => e.remove(), 2500); };

if (!isConfigured()) {
  root.innerHTML = `<div class="gate"><div class="box"><div class="logo">🔐</div><h1>Admin Panel</h1>
    <p class="sub">Firebase is not configured yet.<br>Edit <b>src/firebase-config.js</b> first (see README).</p></div></div>`;
} else init();

async function init() {
  const fb = await import('./firebase.js');
  let isAdmin = false;
  const user = await fb.authReady();
  if (user) isAdmin = await check(fb, user);
  user && isAdmin ? panel(fb, user) : login(fb, user && !isAdmin ? 'This account is not an admin.' : '');
}

async function check(fb, user) {
  try { return (await fb.getDoc(fb.doc(fb.fdb, 'admins', user.uid))).exists(); } catch { return false; }
}

function login(fb, err) {
  root.innerHTML = `<div class="gate"><div class="box"><div class="logo">🔐</div><h1>Admin Panel</h1><p class="sub">${esc(err) || 'Sign in with your admin account'}</p>
    <label class="f">Email</label><input class="inp" id="em" type="email"><label class="f">Password</label><input class="inp" id="pw" type="password">
    <button class="btn primary block" id="go" style="margin-top:14px">Login</button></div></div>`;
  document.getElementById('go').onclick = async () => {
    try {
      const c = await fb.signInWithEmailAndPassword(fb.auth, document.getElementById('em').value.trim(), document.getElementById('pw').value);
      (await check(fb, c.user)) ? panel(fb, c.user) : (await fb.signOut(fb.auth), login(fb, 'This account is not an admin.'));
    } catch { toast('Wrong email or password', true); }
  };
}

async function panel(fb, user) {
  let users = [], filter = 'pending', q = '';
  const load = async () => {
    const snap = await fb.getDocs(fb.collection(fb.fdb, 'users'));
    users = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    draw();
  };
  const draw = () => {
    const cnt = (s) => users.filter((u) => (u.status || 'pending') === s).length;
    const list = users.filter((u) => (filter === 'all' || (u.status || 'pending') === filter) && (!q || (u.name + u.email + (u.shop || '') + (u.phone || '')).toLowerCase().includes(q)));
    root.innerHTML = `<div class="admin-wrap">
      <div class="row sp" style="margin-bottom:14px"><h2 style="margin:0">🔐 Pharmacy Pro — Admin</h2><button class="btn sm" id="lo">Logout</button></div>
      <div class="grid g4" style="margin-bottom:14px">
        <div class="stat c3"><div class="l">Pending</div><div class="v">${cnt('pending')}</div></div>
        <div class="stat c2"><div class="l">Approved</div><div class="v">${cnt('approved')}</div></div>
        <div class="stat c4"><div class="l">Blocked</div><div class="v">${cnt('blocked')}</div></div>
        <div class="stat c1"><div class="l">Total</div><div class="v">${users.length}</div></div></div>
      <div class="card"><div class="row"><input class="inp grow" id="q" placeholder="Search name / email / shop / phone" value="${esc(q)}"><button class="btn sm" id="rf">↻</button></div>
        <div class="chips" style="margin-top:10px">${['pending', 'approved', 'blocked', 'all'].map((f) => `<button class="chip ${filter === f ? 'on' : ''}" data-f="${f}">${f}</button>`).join('')}</div></div>
      <div class="card">${list.length ? list.map((u) => {
        const st = u.status || 'pending';
        const exp = u.expiresAt ? new Date(u.expiresAt).toISOString().slice(0, 10) : '';
        return `<div class="urow"><div><b>${esc(u.name)}</b> <span class="badge ${st === 'approved' ? 'b-ok' : st === 'blocked' ? 'b-bad' : 'b-warn'}">${st}</span>
          <div class="mut" style="font-size:13px">${esc(u.email)} ${u.phone ? '• ' + esc(u.phone) : ''}</div><div class="mut" style="font-size:13px">${esc(u.shop || '')}</div></div>
          <div><label class="f" style="margin:0">Valid until (optional)</label><input class="inp" type="date" data-exp="${u.id}" value="${exp}"></div>
          <div class="row">${st !== 'approved' ? `<button class="btn sm green" data-a="approved" data-id="${u.id}">Approve</button>` : `<button class="btn sm" data-a="save" data-id="${u.id}">Save date</button>`}
            ${st !== 'blocked' ? `<button class="btn sm danger" data-a="blocked" data-id="${u.id}">Block</button>` : ''}<button class="btn sm" data-a="delete" data-id="${u.id}">🗑</button></div></div>`;
      }).join('') : '<div class="empty">No users</div>'}</div></div>`;
    document.getElementById('lo').onclick = async () => { await fb.signOut(fb.auth); location.reload(); };
    document.getElementById('rf').onclick = load;
    document.getElementById('q').oninput = (e) => { q = e.target.value.toLowerCase(); const pos = e.target.selectionStart; draw(); const n = document.getElementById('q'); n.focus(); n.setSelectionRange(pos, pos); };
    root.querySelectorAll('[data-f]').forEach((b) => (b.onclick = () => { filter = b.dataset.f; draw(); }));
    root.querySelectorAll('[data-a]').forEach((b) => (b.onclick = async () => {
      const id = b.dataset.id, a = b.dataset.a;
      const ref = fb.doc(fb.fdb, 'users', id);
      const dv = root.querySelector(`[data-exp="${id}"]`).value;
      const expiresAt = dv ? new Date(dv + 'T23:59:59').getTime() : null;
      try {
        if (a === 'delete') { if (!confirm('Delete this user record?')) return; await fb.deleteDoc(ref); }
        else if (a === 'save') await fb.updateDoc(ref, { expiresAt });
        else await fb.updateDoc(ref, { status: a, expiresAt });
        toast('Done'); load();
      } catch (e) { toast(e.message, true); }
    }));
  };
  load();
}
