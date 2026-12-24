// Access control: online only for register / approval check; otherwise fully offline.
import { getSetting, setSetting } from './db.js';
import { isConfigured, OFFLINE_GRACE_DAYS } from './firebase-config.js';

const DAY = 86400000;

/** returns {state: 'open'|'ok'|'login'|'pending'|'blocked'|'expired'|'needOnline', lic} */
export async function checkAccess({ forceOnline = false } = {}) {
  if (!isConfigured()) return { state: 'open' };

  let lic = await getSetting('license', null);
  if (!lic) return { state: 'login' };

  // Try an online refresh when internet is available
  if (navigator.onLine) {
    try {
      const fb = await import('./firebase.js');
      const user = await fb.authReady();
      if (user) {
        const snap = await fb.getDoc(fb.doc(fb.fdb, 'users', user.uid));
        if (snap.exists()) {
          const d = snap.data();
          lic = {
            uid: user.uid,
            email: user.email,
            status: d.status || 'pending',
            expiresAt: d.expiresAt || null,
            name: d.name || '',
            checkedAt: Date.now(),
          };
          await setSetting('license', lic);
        } else {
          return { state: 'login' };
        }
      } else if (forceOnline) {
        return { state: 'login' };
      }
    } catch (e) {
      // network trouble: fall through to offline rules
    }
  } else if (forceOnline) {
    return { state: 'needOnline', lic };
  }

  return evaluate(lic);
}

function evaluate(lic) {
  if (lic.status === 'blocked') return { state: 'blocked', lic };
  if (lic.status !== 'approved') return { state: 'pending', lic };
  if (lic.expiresAt && Date.now() > lic.expiresAt) return { state: 'expired', lic };
  if (Date.now() - (lic.checkedAt || 0) > OFFLINE_GRACE_DAYS * DAY) return { state: 'needOnline', lic };
  return { state: 'ok', lic };
}

export async function resetPassword(email) {
  const fb = await import('./firebase.js');
  await fb.sendPasswordResetEmail(fb.auth, email);
}

/** returns agent info if the referral code belongs to an active agent */
async function findAgent(fb, code) {
  try {
    const s = await fb.getDoc(fb.doc(fb.fdb, 'agents', code));
    return s.exists() && s.data().active !== false ? { code, name: s.data().name || '' } : null;
  } catch { return null; }
}

export async function registerUser({ name, email, password, shop, phone, ref }) {
  const fb = await import('./firebase.js');
  const cred = await fb.createUserWithEmailAndPassword(fb.auth, email, password);
  const code = String(ref || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
  const agent = code ? await findAgent(fb, code) : null;
  await fb.setDoc(fb.doc(fb.fdb, 'users', cred.user.uid), {
    name, email, shop: shop || '', phone: phone || '',
    ref: agent ? agent.code : '', refName: agent ? agent.name : '', refTried: code && !agent ? code : '',
    status: 'pending',
    createdAt: fb.serverTimestamp(),
  });
  await setSetting('license', { uid: cred.user.uid, email, status: 'pending', name, checkedAt: Date.now() });
}

export async function loginUser(email, password) {
  const fb = await import('./firebase.js');
  const cred = await fb.signInWithEmailAndPassword(fb.auth, email, password);
  const snap = await fb.getDoc(fb.doc(fb.fdb, 'users', cred.user.uid));
  if (!snap.exists()) throw new Error('noProfile');
  const d = snap.data();
  await setSetting('license', {
    uid: cred.user.uid, email, status: d.status || 'pending', expiresAt: d.expiresAt || null, name: d.name || '', checkedAt: Date.now(),
  });
}

export async function logoutUser() {
  try {
    const fb = await import('./firebase.js');
    await fb.signOut(fb.auth);
  } catch {}
  await setSetting('license', null);
}
