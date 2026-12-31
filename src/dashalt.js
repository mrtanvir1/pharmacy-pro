// Alternative dashboard designs (Bento, Glass, Play, Pro). All use the live shop data and the chosen colours.
import { S, dayKey, totalDue, customerBalance } from './store.js';
import { esc } from './ui.js';
import { money } from './print.js';
import { t } from './i18n.js';

const bn = () => S.ui.lang !== 'en';
const tx = (b, e) => (bn() ? b : e);
const M = (n) => money(n, S.shop.currency || '৳');
const IC = {
  cart: '<circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.6 12.4a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.5L21 8H6"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  scan: '<path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M7 12h10"/>',
  book: '<path d="M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3V4zM5 17a3 3 0 0 1 3-3h11"/>',
  pill: '<path d="M10.5 20.5a5 5 0 0 1-7-7l10-10a5 5 0 0 1 7 7zM8.5 8.5l7 7"/>',
  alert: '<path d="M12 9v4M12 17h.01M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  box: '<path d="M21 8l-9-5-9 5v8l9 5 9-5zM3 8l9 5 9-5M12 13v8"/>',
  bell: '<path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 20a2 2 0 0 0 4 0"/>',
  cash: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="3"/>',
  chev: '<path d="M9 6l6 6-6 6"/>',
};
const ic = (k, s = 22, c = 'currentColor') => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${IC[k]}</svg>`;

const dayAgo = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return dayKey(d); };
const sumDay = (k) => S.sales.reduce((a, s) => (s.dayKey === k ? a + (Number(s.total) || 0) : a), 0);

export function dashData(ctx) {
  const today = dayKey();
  const ts = S.sales.filter((s) => s.dayKey === today);
  const sum = (f) => ts.reduce((a, s) => a + (Number(s[f]) || 0), 0);
  const week = Array.from({ length: 7 }, (_, i) => { const k = dayAgo(6 - i); return { k, v: sumDay(k), lab: new Date(k + 'T12:00:00').toLocaleDateString(bn() ? 'bn-BD' : 'en-US', { weekday: 'short' }) }; });
  const prev = sumDay(dayAgo(1));
  const act = week.slice(0, 6).filter((x) => x.v > 0);
  const auto = act.length ? Math.max(1000, Math.round((act.reduce((a, x) => a + x.v, 0) / act.length) * 1.1 / 100) * 100) : 5000;
  const target = Number(S.ui.target) > 0 ? Number(S.ui.target) : auto;
  let streak = 0;
  for (let i = sumDay(today) >= target ? 0 : 1; i < 60; i++) { if (sumDay(dayAgo(i)) >= target) streak++; else break; }
  const rank = (sales) => { const m = new Map(); for (const s of sales) for (const i of s.items) { const o = m.get(i.name) || { name: i.name, q: 0, amt: 0 }; o.q += i.qty; o.amt += i.qty * i.price; m.set(i.name, o); } return [...m.values()].sort((a, b) => b.amt - a.amt); };
  return { ts, total: sum('total'), cash: sum('paid'), due: sum('due'), bills: ts.length, week, prev, target, streak, rank, today, owed: S.customers.filter((c) => customerBalance(c.id) > 0).length, totDue: totalDue(), ...ctx };
}

const delta = (d) => (d.prev > 0 ? Math.round(((d.total - d.prev) / d.prev) * 100) : null);
const greet = () => { const h = new Date().getHours(); return h < 5 ? tx('শুভ রাত্রি', 'Good night') : h < 12 ? tx('শুভ সকাল', 'Good morning') : h < 16 ? tx('শুভ দুপুর', 'Good afternoon') : h < 19 ? tx('শুভ বিকাল', 'Good evening') : tx('শুভ সন্ধ্যা', 'Good evening'); };
const avatar = () => (S.shop.logo ? `<img class="dz-av" src="${S.shop.logo}" alt="">` : `<div class="dz-av">${esc((S.shop.shopName || 'P')[0].toUpperCase())}</div>`);
const head = () => `<div class="dz-head">${avatar()}<div class="grow"><div class="dz-sub">${greet()}</div><div class="dz-shop">${esc(S.shop.shopName || t('appName'))}</div></div><button class="dz-ib" data-go="expiry" aria-label="alerts">${ic('bell')}</button></div>`;
const spark = (week, w = 340, h = 64) => {
  const mx = Math.max(1, ...week.map((x) => x.v)), step = w / (week.length - 1);
  const pts = week.map((x, i) => [i * step, h - 6 - (x.v / mx) * (h - 14)]);
  const line = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
  return `<svg class="dz-spark" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" aria-hidden="true"><path d="${line} V${h} H0Z" fill="rgba(255,255,255,.2)"/><path d="${line}" fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
};
const quick = () => `<div class="dz-title">${t('quickActions')}</div><div class="dz-quick">${[['cart', t('newSale'), 'go:pos'], ['plus', t('addMedicine'), 'add'], ['scan', t('scan'), 'scan'], ['box', t('boxScan'), 'box']].map(([i, n, a], k) => `<button class="dz-q q${k}" data-act="${a}"><span>${ic(i, 26, '#fff')}</span>${esc(n)}</button>`).join('')}</div>`;
const tile = (cls, ic2, label, val, go) => `<button class="dz-tile ${cls}" ${go ? `data-go="${go}"` : ''}><div class="dz-tl">${label}${ic2 ? ic(ic2, 20) : ''}</div><div class="dz-tv">${val}</div></button>`;

/* ---- 1. Bento ---- */
function bento(d) {
  const dl = delta(d);
  return `${head()}
  <div class="dz-hero"><div class="dz-hl">${t('todaySale')}</div><div class="dz-big">${M(d.total)}</div>${dl !== null ? `<span class="dz-pill">${dl >= 0 ? '↑' : '↓'} ${Math.abs(dl)}% ${tx('গতকালের চেয়ে', 'vs yesterday')}</span>` : `<span class="dz-pill">${d.bills} ${t('bills')}</span>`}${spark(d.week)}</div>
  <div class="dz-grid2">${tile('t-green', 'cash', t('todayCash'), M(d.cash))}${tile('t-orange', 'book', t('todayDue'), M(d.due), 'due')}${tile('t-rose', 'alert', t('lowStock'), d.low + ' ' + tx('টি', ''), 'order')}${tile('t-blue', 'clock', t('expiring'), d.exp + ' ' + tx('টি', ''), 'expiry')}</div>
  ${quick()}`;
}

/* ---- 2. Glass ---- */
function glass(d) {
  const pct = Math.min(100, Math.round((d.total / d.target) * 100)), C = 2 * Math.PI * 46;
  const top = d.rank(d.ts).slice(0, 3);
  return `${head()}
  <div class="dz-ring"><svg width="116" height="116" viewBox="0 0 110 110" role="img" aria-label="${pct}%"><defs><linearGradient id="dzg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="var(--b)"/><stop offset="1" stop-color="var(--a)"/></linearGradient></defs><circle cx="55" cy="55" r="46" fill="none" stroke="rgba(128,128,160,.22)" stroke-width="10"/><circle cx="55" cy="55" r="46" fill="none" stroke="url(#dzg)" stroke-width="10" stroke-linecap="round" stroke-dasharray="${((C * pct) / 100).toFixed(1)} ${C.toFixed(1)}" transform="rotate(-90 55 55)"/><text x="55" y="62" text-anchor="middle" font-size="23" font-weight="800" fill="currentColor">${pct}%</text></svg>
  <div><div class="dz-sub">${t('todaySale')}</div><div class="dz-big2">${M(d.total)}</div><div class="dz-sub">${tx('লক্ষ্য', 'Target')} ${M(d.target)}</div></div></div>
  <div class="dz-grid2">${tile('g1', 'cash', t('todayCash'), M(d.cash))}${tile('g2', 'book', t('todayDue'), M(d.due), 'due')}${tile('g3', 'alert', t('lowStock'), d.low, 'order')}${tile('g4', 'clock', t('expiring'), d.exp, 'expiry')}</div>
  <div class="dz-card"><div class="dz-row"><b>${tx('আজ বেশি বিক্রি', 'Top sellers today')}</b></div>${top.length ? top.map((x, i) => `<div class="dz-li"><span class="dz-n">${i + 1}</span><span class="grow">${esc(x.name)}</span><span class="dz-sub">${x.q} ${t('pcs')}</span></div>`).join('') : `<div class="dz-sub" style="padding:10px 0">${t('noData')}</div>`}</div>
  ${quick()}`;
}

/* ---- 3. Play ---- */
function play(d) {
  const pct = Math.min(100, Math.round((d.total / d.target) * 100));
  const todos = [['alert', `${d.low} ${tx('টি ওষুধের স্টক কম', 'medicines low on stock')}`, tx('অর্ডার তালিকা দেখুন', 'See order list'), 'order', 't-rose', d.low], ['clock', `${d.exp} ${tx('টির মেয়াদ ৬০ দিনের মধ্যে', 'expire within 60 days')}`, tx('এখনই দেখুন', 'Check now'), 'expiry', 't-orange', d.exp], ['book', `${d.owed} ${tx('জনের কাছে বাকি আছে', 'customers owe you')}`, tx('রিমাইন্ডার পাঠান', 'Send reminders'), 'due', 't-violet', d.owed]];
  return `<div class="dz-head">${avatar()}<div class="grow"><div class="dz-shop">${greet()}, ${esc(S.shop.owner || S.shop.shopName || '')}</div><div class="dz-sub">${d.bills} ${t('bills')}</div></div></div>
  <div class="dz-streak"><div class="dz-flame">${d.streak}</div><div class="grow"><b>${d.streak ? tx(`টানা ${d.streak} দিন লক্ষ্য পূরণ`, `${d.streak}-day target streak`) : tx('আজ লক্ষ্য ছুঁয়ে স্ট্রিক শুরু করুন', 'Hit today’s target to start a streak')}</b><div class="dz-bar"><i style="width:${pct}%"></i></div><div class="dz-sub2">${tx(`আজকের লক্ষ্যের ${pct}% • ${M(d.target)}`, `${pct}% of today’s ${M(d.target)} target`)}</div></div></div>
  <div class="dz-scroll">${[['cart', t('todaySale'), M(d.total), 'p1'], ['book', t('totalDue'), M(d.totDue), 'p2', 'due'], ['pill', t('totalItems'), S.products.length, 'p3', 'stock']].map(([i, n, v, c, g]) => `<button class="dz-chip ${c}" ${g ? `data-go="${g}"` : ''}><span>${ic(i, 22, '#fff')}</span><div><div class="dz-cl">${n}</div><div class="dz-cv">${v}</div></div></button>`).join('')}</div>
  <div class="dz-title">${tx('আজকের করণীয়', 'To do today')}</div>
  <div class="dz-todos">${todos.filter((x) => x[5] > 0).map(([i, a, b, g, c]) => `<button class="dz-todo" data-go="${g}"><span class="dz-ti ${c}">${ic(i, 22, '#fff')}</span><div class="grow"><b>${a}</b><div class="dz-sub">${b}</div></div>${ic('chev', 20)}</button>`).join('') || `<div class="dz-card dz-sub">✅ ${tx('সব ঠিক আছে', 'All clear')}</div>`}</div>
  <button class="dz-fab" data-go="pos">${ic('cart', 22, '#fff')}${t('newSale')}</button>
  <div style="height:70px"></div>`;
}

/* ---- 4. Pro ---- */
let period = 'today';
function pro(d, redraw) {
  const days = period === 'month' ? 30 : 7;
  const keys = Array.from({ length: days }, (_, i) => dayAgo(days - 1 - i));
  const inP = S.sales.filter((s) => keys.includes(s.dayKey) && (period !== 'today' || s.dayKey === d.today));
  const total = inP.reduce((a, s) => a + (Number(s.total) || 0), 0);
  const profit = inP.reduce((a, s) => a + s.items.reduce((x, i) => x + (i.price - (i.buy || 0)) * i.qty, 0) - (s.discount || 0), 0);
  const bars = period === 'month' ? [0, 1, 2, 3].map((w) => ({ v: keys.slice(w * 7 + 2 > 29 ? 23 : w * 7 + 2, w * 7 + 9).reduce((a, k) => a + sumDay(k), 0), lab: tx(`${w + 1}ম সপ্তাহ`, `W${w + 1}`) })) : d.week;
  const mx = Math.max(1, ...bars.map((b) => b.v));
  const cash = inP.reduce((a, s) => a + (Number(s.paid) || 0), 0), due = inP.reduce((a, s) => a + (Number(s.due) || 0), 0);
  const top = d.rank(inP).slice(0, 3);
  return `<div class="dz-head"><div class="grow"><div class="dz-sub">${esc(S.shop.shopName || '')}</div><div class="dz-shop" style="font-size:22px">${t('dash')}</div></div><div class="dz-seg">${[['today', tx('আজ', 'Today')], ['week', tx('সপ্তাহ', 'Week')], ['month', tx('মাস', 'Month')]].map(([k, n]) => `<button data-per="${k}" class="${period === k ? 'on' : ''}">${n}</button>`).join('')}</div></div>
  <div class="dz-card"><div class="dz-row"><div><div class="dz-sub">${tx('মোট বিক্রি', 'Total sales')}</div><div class="dz-big2">${M(total)}</div></div>${period === 'today' && delta(d) !== null ? `<span class="dz-up ${delta(d) < 0 ? 'dn' : ''}">${delta(d) >= 0 ? '↑' : '↓'} ${Math.abs(delta(d))}%</span>` : ''}</div>
  <div class="dz-bars">${bars.map((b, i) => `<div class="dz-b"><i style="height:${Math.max(4, Math.round((b.v / mx) * 100))}px" class="${i === bars.length - 1 ? 'on' : ''}"></i><span>${esc(b.lab)}</span></div>`).join('')}</div></div>
  <div class="dz-grid3"><div class="dz-mini"><div class="dz-sub">${tx('নগদ', 'Cash')}</div><b class="ok">${M(cash)}</b></div><div class="dz-mini"><div class="dz-sub">${tx('বাকি', 'Due')}</div><b class="warn">${M(due)}</b></div><div class="dz-mini"><div class="dz-sub">${tx('লাভ', 'Profit')}</div><b style="color:var(--a)">${M(profit)}</b></div></div>
  ${d.low + d.exp ? `<button class="dz-alert" data-go="order">${ic('alert', 20, '#e11d48')}<span class="grow">${d.low} ${tx('টির স্টক কম', 'low stock')} • ${d.exp} ${tx('টির মেয়াদ শেষ হচ্ছে', 'expiring')}</span>${ic('chev', 18)}</button>` : ''}
  <div class="dz-card"><b>${tx('সবচেয়ে বেশি বিক্রি', 'Best sellers')}</b>${top.length ? top.map((x) => `<div class="dz-li"><span class="dz-pi">${ic('pill', 20)}</span><span class="grow"><b>${esc(x.name)}</b><div class="dz-sub">${x.q} ${t('pcs')}</div></span><b>${M(x.amt)}</b></div>`).join('') : `<div class="dz-sub" style="padding:10px 0">${t('noData')}</div>`}</div>
  ${quick()}`;
}

export function renderAlt(root, style, ctx, act) {
  const d = dashData(ctx);
  const html = { bento, glass, play, pro }[style](d);
  root.innerHTML = `<div class="dz dz-${style}">${html}</div>`;
  root.querySelectorAll('[data-go]').forEach((b) => (b.onclick = () => act.go(b.dataset.go)));
  root.querySelectorAll('[data-act]').forEach((b) => (b.onclick = () => { const a = b.dataset.act; if (a.startsWith('go:')) act.go(a.slice(3)); else act[a] && act[a](); }));
  root.querySelectorAll('[data-per]').forEach((b) => (b.onclick = () => { period = b.dataset.per; renderAlt(root, style, ctx, act); }));
}
