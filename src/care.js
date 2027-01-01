// Customer care & compliance: refill reminders, birthdays/festival wishes, licence dates, drug warnings,
// controlled-drug register, daily report, badges.
import { S, dayKey, saveUI, customerBalance, totalDue } from './store.js';
import { $, $$, esc, toast, modal, num, fmtDate } from './ui.js';
import { money } from './print.js';
import { tx, openWA, intlPhone, salesStats } from './smart.js';

const M = (n) => money(n, S.shop.currency || '৳');
const DAY = 864e5;
const shopLine = () => `${S.shop.shopName || ''}${S.shop.phone ? ' • ' + S.shop.phone : ''}`;
const smsTo = (phone, text) => { window.location.href = `sms:${String(phone).replace(/\s/g, '')}?body=${encodeURIComponent(text)}`; };

/* ---------------- refill reminders ---------------- */
export function refillDue(ahead = 3) {
  const out = [], now = Date.now(), sent = S.ui.refillSent || {};
  const lastBy = new Map(); // customer|pid -> {t, sale}
  for (const s of S.sales) { if (!s.customerId) continue; const tm = new Date(s.date).getTime(); for (const i of s.items) { const k = s.customerId + '|' + i.pid; const o = lastBy.get(k); if (!o || tm > o.t) lastBy.set(k, { t: tm, s, i }); } }
  for (const [k, o] of lastBy) {
    const p = S.products.find((x) => x.id === o.i.pid); if (!p || !(Number(p.refillDays) > 0)) continue;
    const c = S.customers.find((x) => x.id === o.s.customerId); if (!c || !c.phone) continue;
    const dueAt = o.t + Number(p.refillDays) * DAY;
    if (dueAt - ahead * DAY > now) continue;
    const key = k + '|' + o.s.id; if (sent[key]) continue;
    out.push({ c, p, key, dueAt, late: Math.floor((now - dueAt) / DAY) });
  }
  return out.sort((a, b) => a.dueAt - b.dueAt);
}
const refillMsg = (c, p) => tx(`আসসালামু আলাইকুম ${c.name}, আপনার ${p.name} ওষুধটি ফুরিয়ে আসার সময় হয়েছে। প্রয়োজনে আমাদের দোকান থেকে নিয়ে নিন। ${shopLine()}`, `Hello ${c.name}, your ${p.name} is due for a refill. Visit us anytime. ${shopLine()}`);
export function refillPage(root) {
  const draw = () => {
    const l = refillDue();
    root.innerHTML = `<div class="card"><div class="mut" style="font-size:13px">${tx('ওষুধের ফর্মে "রিফিল (কত দিনে ফুরায়)" দিলে, ওই ওষুধ কেনা কাস্টমারের ফুরানোর আগে এখানে দেখা যাবে — একটা ট্যাপে মেসেজ।', 'Set "Refill days" on a medicine and customers who bought it show up here before it runs out — one tap to message.')}</div></div>` +
      (l.length ? l.map((r, i) => `<div class="card li"><div class="grow"><div class="t">${esc(r.c.name)}</div><div class="s">${esc(r.p.name)} • ${r.late > 0 ? '⚠️ ' + r.late + tx(' দিন দেরি', ' d late') : tx('শিগগির ফুরাবে', 'running out soon')}</div></div><button class="btn sm green" data-wa="${i}">🟢</button><button class="btn sm" data-sms="${i}">💬</button></div>`).join('') : `<div class="card"><div class="empty"><div class="e">✅</div>${tx('এখন কারও রিফিল বাকি নেই', 'No refills due')}</div></div>`);
    const mark = async (r) => { S.ui.refillSent = { ...(S.ui.refillSent || {}), [r.key]: dayKey() }; await saveUI(); setTimeout(draw, 300); };
    $$('[data-wa]', root).forEach((b) => (b.onclick = () => { const r = l[+b.dataset.wa]; openWA(r.c.phone, refillMsg(r.c, r.p)); mark(r); }));
    $$('[data-sms]', root).forEach((b) => (b.onclick = () => { const r = l[+b.dataset.sms]; smsTo(r.c.phone, refillMsg(r.c, r.p)); mark(r); }));
  };
  draw();
}

/* ---------------- birthdays & festival wishes ---------------- */
export function birthdays(within = 30) {
  const out = [], now = new Date(); const t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  for (const c of S.customers) {
    if (!c.birthday) continue; const m = String(c.birthday).match(/(\d{2})-(\d{2})$/); if (!m) continue;
    let d = new Date(now.getFullYear(), +m[1] - 1, +m[2]).getTime(); if (d < t0) d = new Date(now.getFullYear() + 1, +m[1] - 1, +m[2]).getTime();
    const left = Math.round((d - t0) / DAY); if (left <= within) out.push({ c, left });
  }
  return out.sort((a, b) => a.left - b.left);
}
const FEST = [
  ['ঈদ মোবারক', (n) => `ঈদ মোবারক ${n}! ${S.shop.shopName || ''}-এর পক্ষ থেকে আপনাকে ও আপনার পরিবারকে ঈদের শুভেচ্ছা। 🌙`],
  ['শুভ নববর্ষ', (n) => `শুভ নববর্ষ ${n}! নতুন বছর আপনার সুস্থতা ও সুখে ভরে উঠুক। — ${S.shop.shopName || ''}`],
  ['বিশেষ ছাড়', (n) => `${n}, আমাদের দোকানে এই সপ্তাহে বিশেষ ছাড় চলছে! আসুন। — ${shopLine()}`],
  ['সুস্থ থাকুন', (n) => `${n}, আপনার ও পরিবারের সুস্থতা কামনা করি। ওষুধ লাগলে জানাবেন। — ${shopLine()}`],
];
export function greetPage(root) {
  let msg = 0;
  const draw = () => {
    const bd = birthdays(30), withPhone = S.customers.filter((c) => c.phone);
    root.innerHTML = `<div class="card"><h3>🎂 ${tx('জন্মদিন (আগামী ৩০ দিন)', 'Birthdays (next 30 days)')}</h3>${bd.length ? bd.map((r, i) => `<div class="li"><div class="grow"><div class="t">${esc(r.c.name)}</div><div class="s">${r.left === 0 ? '🎉 ' + tx('আজ!', 'Today!') : r.left + tx(' দিন পরে', ' days')}</div></div>${r.c.phone ? `<button class="btn sm green" data-b="${i}">🟢</button>` : ''}</div>`).join('') : `<div class="empty">${tx('কাস্টমারের ফর্মে জন্মদিন দিলে এখানে আসবে', 'Add birthdays in the customer form')}</div>`}</div>
      <div class="card"><h3>🎉 ${tx('উৎসবের বার্তা সবাইকে', 'Festival message to everyone')}</h3><div class="chips">${FEST.map((f, i) => `<button class="chip ${msg === i ? 'on' : ''}" data-m="${i}">${f[0]}</button>`).join('')}</div>
      <textarea class="inp" id="tt" rows="3" style="margin-top:8px"></textarea>
      <div class="mut" style="font-size:12px;margin:4px 0 8px">${tx('{নাম} এর জায়গায় কাস্টমারের নাম বসবে', '{name} is replaced by the customer name')}</div>
      <div id="cl">${withPhone.map((c, i) => `<div class="li"><div class="grow">${esc(c.name)}<div class="s">${esc(c.phone)}</div></div><button class="btn sm green" data-c="${i}">🟢</button><button class="btn sm" data-s="${i}">💬</button></div>`).join('') || `<div class="empty">${tx('ফোন নম্বরসহ কাস্টমার নেই', 'No customers with phone')}</div>`}</div></div>`;
    $('#tt', root).value = FEST[msg][1]('{নাম}');
    const text = (c) => $('#tt', root).value.replace(/\{(নাম|name)\}/g, c.name);
    $$('[data-m]', root).forEach((b) => (b.onclick = () => { msg = +b.dataset.m; draw(); }));
    $$('[data-b]', root).forEach((b) => (b.onclick = () => { const c = bd[+b.dataset.b].c; openWA(c.phone, tx(`শুভ জন্মদিন ${c.name}! 🎂 ${S.shop.shopName || ''}-এর পক্ষ থেকে অনেক শুভেচ্ছা। সুস্থ ও সুন্দর থাকুন।`, `Happy birthday ${c.name}! 🎂 Best wishes from ${S.shop.shopName || ''}.`)); }));
    $$('[data-c]', root).forEach((b) => (b.onclick = () => { openWA(withPhone[+b.dataset.c].phone, text(withPhone[+b.dataset.c])); b.closest('.li').style.opacity = 0.45; }));
    $$('[data-s]', root).forEach((b) => (b.onclick = () => smsTo(withPhone[+b.dataset.s].phone, text(withPhone[+b.dataset.s]))));
  };
  draw();
}

/* ---------------- licence dates ---------------- */
export function licenseWarnings() {
  const out = [];
  [['licDrugExp', tx('ড্রাগ লাইসেন্স', 'Drug licence')], ['licTradeExp', tx('ট্রেড লাইসেন্স', 'Trade licence')]].forEach(([k, n]) => {
    const d = S.shop[k]; if (!d) return; const left = Math.ceil((new Date(d) - Date.now()) / DAY);
    if (left <= 60) out.push(left < 0 ? tx(`${n} মেয়াদ শেষ হয়ে গেছে!`, `${n} has expired!`) : tx(`${n} ${left} দিন পর শেষ হবে`, `${n} expires in ${left} days`));
  });
  return out;
}

/* ---------------- drug warnings (cart) ---------------- */
const CTRL = ['diazepam', 'alprazolam', 'clonazepam', 'lorazepam', 'zolpidem', 'nitrazepam', 'bromazepam', 'tramadol', 'pethidine', 'morphine', 'codeine', 'phenobarbital', 'phenobarbitone', 'midazolam'];
const ABX = ['amoxicillin', 'azithromycin', 'ciprofloxacin', 'cefixime', 'ceftriaxone', 'cefuroxime', 'cefradine', 'cefpodoxime', 'levofloxacin', 'moxifloxacin', 'doxycycline', 'clarithromycin', 'flucloxacillin', 'cloxacillin', 'ampicillin', 'cotrimoxazole', 'metronidazole', 'cefalexin', 'cephalexin'];
export const kindOf = (p) => { if (!p) return ''; if (p.kind) return p.kind; const g = String(p.generic || '').toLowerCase(); if (CTRL.some((x) => g.includes(x))) return 'ctrl'; if (ABX.some((x) => g.includes(x))) return 'abx'; return ''; };
const NSAID = ['ibuprofen', 'diclofenac', 'naproxen', 'ketorolac', 'aceclofenac', 'etoricoxib', 'celecoxib', 'piroxicam', 'mefenamic'];
const RAAS = ['enalapril', 'lisinopril', 'ramipril', 'captopril', 'losartan', 'valsartan', 'telmisartan', 'olmesartan', 'candesartan', 'irbesartan'];
const PAIRS = [
  [['warfarin'], [...NSAID, 'aspirin', 'clopidogrel', 'fluconazole', 'metronidazole'], 'রক্ত পাতলা করার ওষুধের সাথে — রক্তক্ষরণের ঝুঁকি বাড়ে', 'Blood-thinner combination — higher bleeding risk'],
  [['sildenafil', 'tadalafil', 'vardenafil'], ['isosorbide', 'nitroglycerin', 'glyceryl trinitrate', 'nicorandil'], 'নাইট্রেটের সাথে — রক্তচাপ বিপজ্জনকভাবে কমে যেতে পারে', 'With nitrates — dangerous fall in blood pressure'],
  [['clarithromycin', 'erythromycin'], ['simvastatin', 'atorvastatin', 'lovastatin'], 'স্ট্যাটিনের সাথে — পেশির ক্ষতির ঝুঁকি', 'With statins — risk of muscle damage'],
  [NSAID, RAAS, 'ব্যথানাশকের সাথে প্রেসারের ওষুধ — কিডনির ঝুঁকি, প্রেসারের ওষুধ কম কাজ করতে পারে', 'NSAID with BP medicine — kidney risk, weaker BP control'],
  [['tramadol'], ['sertraline', 'fluoxetine', 'escitalopram', 'citalopram', 'paroxetine', 'amitriptyline'], 'ট্রামাডলের সাথে এই ওষুধ — খিঁচুনি/সেরোটোনিন সিনড্রোমের ঝুঁকি', 'Tramadol with this — seizure / serotonin syndrome risk'],
  [['diazepam', 'alprazolam', 'clonazepam', 'lorazepam'], ['tramadol', 'codeine', 'morphine', 'pethidine'], 'ঘুমের ওষুধের সাথে ওপিওয়েড — শ্বাস ধীর হয়ে যেতে পারে', 'Sedative with opioid — breathing may slow'],
  [['spironolactone'], RAAS, 'পটাশিয়াম বেড়ে যাওয়ার ঝুঁকি', 'Risk of high potassium'],
];
const gens = (p) => String(p.generic || '').toLowerCase().split(/[+,/]|\band\b/).map((x) => x.replace(/\d.*$/, '').trim()).filter((x) => x.length > 3);
const hit = (list, g) => list.find((x) => g.some((y) => y.includes(x) || x.includes(y)));
export function cartWarnings(items) {
  const ps = items.map((i) => S.products.find((x) => x.id === i.pid)).filter(Boolean); const w = [];
  const G = ps.map(gens);
  for (let a = 0; a < ps.length; a++) for (let b = a + 1; b < ps.length; b++) {
    const common = G[a].find((x) => G[b].includes(x));
    if (common) w.push({ lv: 'warn', t: tx(`${ps[a].name} ও ${ps[b].name} — দুটোতেই ${common} আছে, মাত্রা বেশি হয়ে যেতে পারে`, `${ps[a].name} and ${ps[b].name} both contain ${common} — total dose may be too high`) });
    for (const [l1, l2, bnT, enT] of PAIRS) if ((hit(l1, G[a]) && hit(l2, G[b])) || (hit(l1, G[b]) && hit(l2, G[a]))) w.push({ lv: 'bad', t: `${ps[a].name} + ${ps[b].name}: ${tx(bnT, enT)}` });
  }
  const nsaids = ps.filter((p, i) => hit(NSAID, G[i])); if (nsaids.length > 1 && !w.some((x) => x.t.includes(nsaids[0].name) && x.t.includes(nsaids[1].name))) w.push({ lv: 'warn', t: tx('একাধিক ব্যথানাশক (NSAID) একসাথে — পেটে ঘা/কিডনির ঝুঁকি', 'More than one NSAID together — stomach/kidney risk') });
  ps.forEach((p) => { const k = kindOf(p); if (k === 'ctrl') w.push({ lv: 'bad', t: tx(`${p.name} — নিয়ন্ত্রিত ওষুধ: প্রেসক্রিপশন দেখুন, রেজিস্টারে লেখা হবে`, `${p.name} — controlled drug: check the prescription; it will be logged`) }); else if (k === 'abx') w.push({ lv: 'info', t: tx(`${p.name} — অ্যান্টিবায়োটিক: প্রেসক্রিপশন যাচাই করুন`, `${p.name} — antibiotic: check the prescription`) }); });
  return w;
}
export const warningHTML = (items) => { const w = cartWarnings(items); return w.length ? `<div class="warnbox">${w.map((x) => `<div class="wl ${x.lv}">${x.lv === 'bad' ? '⛔' : x.lv === 'warn' ? '⚠️' : 'ℹ️'} ${esc(x.t)}</div>`).join('')}<div class="mut" style="font-size:11px">${tx('এটি শুধু সতর্কতা — চূড়ান্ত সিদ্ধান্ত ডাক্তার/ফার্মাসিস্টের', 'Alerts only — the pharmacist / doctor decides')}</div></div>` : ''; };

/** ask patient/doctor for controlled drugs before the sale is saved */
export function askCtrl(items, patientDefault) {
  const has = items.some((i) => kindOf(S.products.find((x) => x.id === i.pid)) === 'ctrl');
  if (!has) return Promise.resolve(null);
  return new Promise((res) => modal(`<h2>⛔ ${tx('নিয়ন্ত্রিত ওষুধ', 'Controlled drug')}</h2><div class="mut" style="font-size:13px">${tx('রেজিস্টারের জন্য রোগী ও ডাক্তারের নাম লিখুন', 'Enter patient and prescriber for the register')}</div>
    <label class="f">${tx('রোগীর নাম *', 'Patient *')}</label><input class="inp" id="pa" value="${esc(patientDefault || '')}"><label class="f">${tx('ডাক্তারের নাম / রেজি. নং', 'Doctor / reg. no')}</label><input class="inp" id="dr">
    <div class="row" style="margin-top:12px"><button class="btn grow" id="cx">${tx('বাতিল', 'Cancel')}</button><button class="btn primary grow" id="ok">✓</button></div>`, ({ el, close }) => {
    $('#cx', el).onclick = () => { close(); res(false); };
    $('#ok', el).onclick = () => { const p = $('#pa', el).value.trim(); if (!p) return toast(tx('রোগীর নাম দিন', 'Enter patient name'), true); close(); res({ patient: p, doctor: $('#dr', el).value.trim() }); };
  }));
}
export function ctrlPage(root) {
  const rows = [];
  for (const s of S.sales) for (const i of s.items) { const p = S.products.find((x) => x.id === i.pid); if (kindOf(p) === 'ctrl') rows.push({ s, i }); }
  rows.sort((a, b) => new Date(b.s.date) - new Date(a.s.date));
  root.innerHTML = `<div class="card"><div class="mut" style="font-size:13px">${tx('ঘুমের/নিয়ন্ত্রিত ওষুধ কাকে কখন বিক্রি হয়েছে তার রেজিস্টার। বিক্রির সময় নিজে থেকে লেখা হয়।', 'Register of controlled drugs sold, written automatically at sale time.')}</div></div>` +
    (rows.length ? `<div class="card">${rows.slice(0, 200).map((r) => `<div class="li"><div class="grow"><div class="t">${esc(r.i.name)} × ${r.i.qty * (r.i.per || 1)}</div><div class="s">${fmtDate(r.s.date)} • ${esc((r.s.ctrl && r.s.ctrl.patient) || r.s.patientName || r.s.customerName || '—')}${r.s.ctrl && r.s.ctrl.doctor ? ' • Dr. ' + esc(r.s.ctrl.doctor) : ''} • ${esc(r.s.invoiceNo)}</div></div></div>`).join('')}</div><button class="btn block" id="pr">🖨 ${tx('প্রিন্ট', 'Print')}</button>` : `<div class="card"><div class="empty">${tx('এখনো কোনো এন্ট্রি নেই', 'No entries yet')}</div></div>`);
  const pr = $('#pr', root); if (pr) pr.onclick = async () => { const { printHTML } = await import('./print.js'); printHTML(`<!doctype html><meta charset="utf-8"><body style="font-family:sans-serif;padding:20px"><h2>${esc(S.shop.shopName || '')} — ${tx('নিয়ন্ত্রিত ওষুধ রেজিস্টার', 'Controlled drug register')}</h2><table border="1" cellpadding="5" style="border-collapse:collapse;width:100%"><tr><th>${tx('তারিখ', 'Date')}</th><th>${tx('ওষুধ', 'Medicine')}</th><th>${tx('পরিমাণ', 'Qty')}</th><th>${tx('রোগী', 'Patient')}</th><th>${tx('ডাক্তার', 'Doctor')}</th><th>${tx('বিল', 'Bill')}</th></tr>${rows.map((r) => `<tr><td>${fmtDate(r.s.date)}</td><td>${esc(r.i.name)}</td><td>${r.i.qty * (r.i.per || 1)}</td><td>${esc((r.s.ctrl && r.s.ctrl.patient) || r.s.patientName || r.s.customerName || '')}</td><td>${esc((r.s.ctrl && r.s.ctrl.doctor) || '')}</td><td>${esc(r.s.invoiceNo)}</td></tr>`).join('')}</table></body>`); };
}

/* ---------------- daily report + nightly reminder ---------------- */
export async function reportText(day = dayKey()) {
  const { dayFigures } = await import('./pages3.js'); const f = dayFigures(day);
  const low = S.products.filter((p) => (Number(p.stock) || 0) <= (Number(p.min) || S.ui.lowDefault)).length;
  const exp = S.products.filter((p) => (Number(p.stock) || 0) > 0 && p.expiry && new Date(p.expiry) <= new Date(Date.now() + 60 * DAY)).length;
  return `📊 ${S.shop.shopName || ''} — ${tx('আজকের রিপোর্ট', 'Daily report')} (${day})\n\n💰 ${tx('বিক্রি', 'Sales')}: ${M(Math.round(f.total))} (${f.sales.length} ${tx('বিল', 'bills')})\n💵 ${tx('নগদ পাওয়া', 'Cash received')}: ${M(Math.round(f.cashSales + f.collections))}\n📈 ${tx('আনুমানিক লাভ', 'Est. profit')}: ${M(Math.round(f.net))}\n📒 ${tx('মোট বাকি', 'Total due')}: ${M(Math.round(totalDue()))}\n🛒 ${tx('কম স্টক', 'Low stock')}: ${low}\n⏰ ${tx('মেয়াদ কাছে', 'Near expiry')}: ${exp}`;
}
export async function sendReport() {
  const text = await reportText(); const ph = S.ui.reportPhone || S.shop.phone;
  if (ph) openWA(ph, text); else if (navigator.share) { try { await navigator.share({ text }); } catch { /* x */ } } else { await navigator.clipboard?.writeText(text); toast(tx('কপি হয়েছে', 'Copied')); }
}
export async function setupNightly() {
  try {
    const { Capacitor } = await import('@capacitor/core'); if (!Capacitor.isNativePlatform()) return;
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    await LocalNotifications.cancel({ notifications: [{ id: 7001 }] });
    if (!S.ui.reportOn) return;
    const p = await LocalNotifications.requestPermissions(); if (p.display !== 'granted') return toast(tx('নোটিফিকেশনের অনুমতি দিন', 'Allow notifications'), true);
    const [h, m] = String(S.ui.reportTime || '21:30').split(':').map(Number);
    await LocalNotifications.schedule({ notifications: [{ id: 7001, title: tx('আজকের রিপোর্ট', 'Daily report'), body: tx('দোকান বন্ধের সময় — রিপোর্ট পাঠাতে চাপুন', 'Closing time — tap to send the report'), schedule: { on: { hour: h || 21, minute: m || 0 }, allowWhileIdle: true } }] });
  } catch (e) { toast(String(e.message || e), true); }
}
export async function initNightly() {
  try {
    const { Capacitor } = await import('@capacitor/core'); if (!Capacitor.isNativePlatform()) return;
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    LocalNotifications.addListener('localNotificationActionPerformed', () => { window.__go && window.__go('brief'); setTimeout(sendReport, 600); });
  } catch { /* plugin missing */ }
}

/* ---------------- badges & celebration ---------------- */
export function streak() { const days = new Set(S.sales.map((s) => s.dayKey)); let n = 0; const d = new Date(); if (!days.has(dayKey(d))) d.setDate(d.getDate() - 1); while (days.has(dayKey(d))) { n++; d.setDate(d.getDate() - 1); } return n; }
export function badges() {
  const n = S.sales.length, st = streak(), by = {}; S.sales.forEach((s) => (by[s.dayKey] = (by[s.dayKey] || 0) + s.total));
  const best = Math.max(0, ...Object.values(by)); const tg = Number(S.ui.target) || 0;
  const hit = tg ? Object.values(by).filter((v) => v >= tg).length : 0;
  return [
    ['🥉', tx('প্রথম বিল', 'First bill'), n >= 1], ['🥈', tx('১০০ বিল', '100 bills'), n >= 100], ['🥇', tx('১০০০ বিল', '1000 bills'), n >= 1000],
    ['🔥', tx('৭ দিনের স্ট্রিক', '7-day streak'), st >= 7 || false], ['🌟', tx('৩০ দিনের স্ট্রিক', '30-day streak'), st >= 30], ['🎯', tx('৫ দিন লক্ষ্য পূরণ', 'Target hit 5 days'), hit >= 5],
    ['💎', tx('এক দিনে ৳১০,০০০+', '৳10,000+ in a day'), best >= 10000], ['👑', tx('এক দিনে ৳৫০,০০০+', '৳50,000+ in a day'), best >= 50000],
  ];
}
export const badgesHTML = () => `<h3 style="margin:0 0 8px">🏆 ${tx('আপনার ব্যাজ', 'Your badges')} <small class="mut">🔥 ${streak()} ${tx('দিন', 'days')}</small></h3><div style="display:flex;flex-wrap:wrap;gap:8px">${badges().map(([e, n, ok]) => `<div class="badgeb ${ok ? 'on' : ''}"><div style="font-size:26px">${e}</div><div style="font-size:11px">${esc(n)}</div></div>`).join('')}</div>`;
export function confetti() {
  const box = document.createElement('div'); box.className = 'confetti'; const em = ['🎉', '✨', '🎊', '⭐', '💚'];
  for (let i = 0; i < 36; i++) { const s = document.createElement('span'); s.textContent = em[i % em.length]; s.style.left = Math.random() * 100 + '%'; s.style.animationDelay = Math.random() * 0.6 + 's'; s.style.fontSize = 16 + Math.random() * 18 + 'px'; box.appendChild(s); }
  document.body.appendChild(box); setTimeout(() => box.remove(), 3200);
}
export function afterSale(sale) {
  const tg = Number(S.ui.target) || 0; if (!tg) return;
  const today = S.sales.filter((s) => s.dayKey === dayKey()).reduce((a, s) => a + s.total, 0);
  if (today >= tg && today - sale.total < tg) { confetti(); toast(tx('🎉 আজকের লক্ষ্য পূরণ হয়েছে!', '🎉 Today\'s target reached!')); }
}
