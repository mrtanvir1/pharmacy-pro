// Daily automatic backup into Documents/PharmacyPro (Android app).
import * as db from './db.js';
import { S, dayKey } from './store.js';
import { saveTextFile } from './files.js';

export async function autoBackup() {
  try {
    if (S.ui.autoBackup === false) return;
    if (!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform())) return;
    const today = dayKey();
    if ((await db.getSetting('lastAutoBackup', '')) === today) return;
    if (!S.products.length && !S.sales.length) return;
    await saveTextFile(`auto-backup-${today}.json`, JSON.stringify(await db.exportAll()), 'application/json');
    await db.setSetting('lastAutoBackup', today);
  } catch (e) { /* silent: manual backup still available */ }
}
