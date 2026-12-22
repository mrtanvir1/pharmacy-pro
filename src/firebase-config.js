// ============================================================
//  Firebase settings (used ONLY for registration & approval).
//  1. Go to https://console.firebase.google.com  → create a project
//  2. Build → Authentication → enable "Email/Password"
//  3. Build → Firestore Database → create database
//  4. Project settings → Your apps → Web app → copy the config below
//  5. Paste the rules from firestore.rules into Firestore → Rules
//
//  Until you replace the values below, the app runs in open
//  "developer mode" (no login) so you can test everything.
// ============================================================
export const firebaseConfig = {
  apiKey: 'AIzaSyCPg_9_ygmD40I0G3ZUm3pxSzt5mDxSHEs',
  authDomain: 'pharmacy-pro-a5f64.firebaseapp.com',
  projectId: 'pharmacy-pro-a5f64',
  storageBucket: 'pharmacy-pro-a5f64.firebasestorage.app',
  messagingSenderId: '342365929111',
  appId: '1:342365929111:web:3a3030ff2be8f7f12c33d2',
};

// If an approved user stays offline longer than this, the app asks for one online check.
export const OFFLINE_GRACE_DAYS = 30;

export const isConfigured = () => !String(firebaseConfig.apiKey).startsWith('YOUR_');
