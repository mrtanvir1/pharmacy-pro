// Theme studio: dashboard design, colours, font, shape, logo, animations and dashboard cards in one place.
import { S, THEMES, saveUI, saveShop, dashPrefs } from './store.js';
import { $, $$, esc, toast, num } from './ui.js';
import { t } from './i18n.js';

const bn = () => S.ui.lang !== 'en';
const tx = (b, e) => (bn() ? b : e);

export const FONTS = {
  sys: { n: { bn: 'ডিফল্ট', en: 'Default' }, fam: '' },
  hind: { n: { bn: 'হিন্দ সিলিগুড়ি', en: 'Hind Siliguri' }, fam: "'Hind Siliguri'", load: () => Promise.all([import('@fontsource/hind-siliguri/bengali-400.css'), import('@fontsource/hind-siliguri/bengali-700.css'), import('@fontsource/hind-siliguri/latin-400.css'), import('@fontsource/hind-siliguri/latin-700.css')]) },
  baloo: { n: { bn: 'গোল (বালু)', en: 'Rounded (Baloo)' }, fam: "'Baloo Da 2'", load: () => Promise.all([import('@fontsource/baloo-da-2/bengali-400.css'), import('@fontsource/baloo-da-2/bengali-700.css'), import('@fontsource/baloo-da-2/latin-400.css'), import('@fontsource/baloo-da-2/latin-700.css')]) },
  serif: { n: { bn: 'সেরিফ (নোটো)', en: 'Serif (Noto)' }, fam: "'Noto Serif Bengali'", load: () => Promise.all([import('@fontsource/noto-serif-bengali/bengali-400.css'), import('@fontsource/noto-serif-bengali/bengali-700.css'), import('@fontsource/noto-serif-bengali/latin-400.css'), import('@fontsource/noto-serif-bengali/latin-700.css')]) },
  anek: { n: { bn: 'আধুনিক (অনেক)', en: 'Modern (Anek)' }, fam: "'Anek Bangla'", load: () => Promise.all([import('@fontsource/anek-bangla/bengali-400.css'), import('@fontsource/anek-bangla/bengali-700.css'), import('@fontsource/anek-bangla/latin-400.css'), import('@fontsource/anek-bangla/latin-700.css')]) },
};
const STACK = "'Noto Sans Bengali','Hind Siliguri','Segoe UI',system-ui,-apple-system,Roboto,Arial,sans-serif";
const RADII = { sharp: 10, normal: 18, round: 28 };

/** apply font / corner / background settings to the document (called from applyUI) */
export async function applyLook() {
  const r = document.documentElement;
  const f = FONTS[S.ui.font] || FONTS.sys;
  if (f.load) { try { await f.load(); } catch { /* font files missing: keep default */ } }
  r.style.fontFamily = f.fam ? `${f.fam},${STACK}` : '';
  r.style.setProperty('--r', (RADII[S.ui.radius] || 18) + 'px');
  r.dataset.bg = S.ui.bg === 'plain' ? 'plain' : 'blobs';
}

const DASH = [
  ['classic', { bn: 'ক্লাসিক', en: 'Classic' }, { bn: 'আগের রঙিন কার্ড', en: 'Coloured stat cards' }],
  ['bento', { bn: 'বেন্টো', en: 'Bento' }, { bn: 'বড় হিরো কার্ড, রঙিন টাইল', en: 'Hero card + colour tiles' }],
  ['glass', { bn: 'গ্লাস', en: 'Glass' }, { bn: 'লক্ষ্যের রিং, কাঁচের কার্ড', en: 'Target ring, glass cards' }],
  ['play', { bn: 'খেলার মতো', en: 'Playful' }, { bn: 'স্ট্রিক, আজকের করণীয়', en: 'Streak + to-do list' }],
  ['pro', { bn: 'প্রো', en: 'Pro' }, { bn: 'আজ/সপ্তাহ/মাস চার্ট', en: 'Today/Week/Month chart' }],
];
const PRESETS = [
  { n: { bn: 'ক্লাসিক ভায়োলেট', en: 'Classic Violet' }, v: { dashStyle: 'classic', theme: 'violet', dark: false, font: 'sys', radius: 'normal', bg: 'blobs' } },
  { n: { bn: 'বেন্টো ফ্রেশ', en: 'Bento Fresh' }, v: { dashStyle: 'bento', theme: 'aurora', dark: false, font: 'hind', radius: 'round', bg: 'blobs' } },
  { n: { bn: 'নিওন নাইট', en: 'Neon Night' }, v: { dashStyle: 'glass', theme: 'midnight', dark: true, font: 'anek', radius: 'round', bg: 'blobs' } },
  { n: { bn: 'হাসিখুশি', en: 'Cheerful' }, v: { dashStyle: 'play', theme: 'mango', dark: false, font: 'baloo', radius: 'round', bg: 'blobs' } },
  { n: { bn: 'সবুজ প্রো', en: 'Green Pro' }, v: { dashStyle: 'pro', theme: 'forest', dark: false, font: 'hind', radius: 'normal', bg: 'plain' } },
  { n: { bn: 'রাজকীয়', en: 'Royal' }, v: { dashStyle: 'bento', theme: 'rose', dark: false, font: 'serif', radius: 'normal', bg: 'blobs' } },
];

async function shrinkImage(file, max) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('image')); i.src = url; });
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const cv = document.createElement('canvas');
    cv.width = Math.max(1, Math.round(img.naturalWidth * k)); cv.height = Math.max(1, Math.round(img.naturalHeight * k));
    cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    return cv.toDataURL('image/png');
  } finally { URL.revokeObjectURL(url); }
}

const mini = (k) => {
  const b = 'border-radius:5px;';
  const hero = `<i style="display:block;height:26px;${b}background:linear-gradient(135deg,var(--a),var(--b))"></i>`;
  const tiles = (c) => `<div style="display:grid;grid-template-columns:1fr 1fr;gap:3px;margin-top:3px"><i style="height:14px;${b}background:${c[0]}"></i><i style="height:14px;${b}background:${c[1]}"></i><i style="height:14px;${b}background:${c[2]}"></i><i style="height:14px;${b}background:${c[3]}"></i></div>`;
  if (k === 'classic') return `<div style="display:grid;grid-template-columns:1fr 1fr;gap:3px">${['#7c3aed', '#059669', '#f97316', '#0891b2', '#e11d48', '#2563eb'].map((c) => `<i style="height:15px;${b}background:${c}"></i>`).join('')}</div>`;
  if (k === 'bento') return hero + tiles(['#d1fae5', '#ffedd5', '#ffe4e6', '#dbeafe']);
  if (k === 'glass') return `<div style="display:flex;align-items:center;gap:5px;height:34px;${b}background:color-mix(in srgb,var(--a) 15%,transparent);padding:0 6px"><i style="width:22px;height:22px;border-radius:50%;border:4px solid var(--a);border-right-color:transparent"></i><i style="flex:1;height:6px;${b}background:var(--line)"></i></div>` + tiles(['var(--line)', 'var(--line)', 'var(--line)', 'var(--line)']);
  if (k === 'play') return `<i style="display:block;height:16px;${b}background:#2a1a0e"></i><div style="display:flex;gap:3px;margin-top:3px"><i style="flex:1;height:30px;${b}background:linear-gradient(150deg,var(--a),#ec4899)"></i><i style="flex:1;height:30px;${b}background:linear-gradient(150deg,#f97316,#facc15)"></i></div><i style="display:block;height:8px;margin-top:3px;${b}background:var(--line)"></i><i style="display:block;height:8px;margin-top:3px;${b}background:var(--line)"></i>`;
  return `<i style="display:block;height:12px;${b}background:var(--line)"></i><div style="display:flex;align-items:flex-end;gap:2px;height:30px;margin-top:3px">${[10, 16, 9, 22, 14, 20, 28].map((h, i) => `<i style="flex:1;height:${h}px;border-radius:3px;background:${i === 6 ? 'var(--a)' : 'color-mix(in srgb,var(--a) 30%,transparent)'}"></i>`).join('')}</div><i style="display:block;height:8px;margin-top:3px;${b}background:var(--line)"></i>`;
};

export function themePage(root, rerender) {
  const ui = S.ui, sh = S.shop;
  const set = async (patch) => { Object.assign(S.ui, patch); await saveUI(); rerender(); };
  const P = dashPrefs();
  const cur = ui.dashStyle || 'classic';
  const row = (kind, k, i, n) => `<div class="li" style="padding:6px 0"><input type="checkbox" data-dv="${k}" ${P.hide.includes(k) ? '' : 'checked'} style="width:20px;height:20px;margin-right:8px"><div class="grow t">${t('d_' + k)}</div><button class="btn sm" data-mv="${kind}:${k}:-1" ${i === 0 ? 'disabled' : ''}>↑</button><button class="btn sm" data-mv="${kind}:${k}:1" ${i === n - 1 ? 'disabled' : ''}>↓</button></div>`;
  const sec = (ic, title, body) => `<div class="card"><h3>${ic} ${title}</h3>${body}</div>`;
  root.innerHTML = [
    sec('✨', tx('রেডিমেড থিম', 'Ready-made themes'), `<div class="mut" style="font-size:13px">${tx('এক ট্যাপে ডিজাইন + রং + ফন্ট সব বদলে যাবে', 'One tap sets design, colours and font')}</div><div class="themes" style="margin-top:10px;gap:10px">${PRESETS.map((p, i) => { const [a, b] = THEMES[p.v.theme]; return `<button class="chip" data-pre="${i}" style="display:flex;align-items:center;gap:8px;padding:8px 12px"><span style="width:22px;height:22px;border-radius:50%;background:linear-gradient(135deg,${a},${b})"></span>${esc(tx(p.n.bn, p.n.en))}</button>`; }).join('')}</div>`),
    sec('🧩', tx('ড্যাশবোর্ড ডিজাইন', 'Dashboard design'), `<div class="dz-pick">${DASH.map(([k, n, s]) => `<button class="dz-opt ${cur === k ? 'on' : ''}" data-ds="${k}"><div class="dz-mini">${mini(k)}</div><b>${esc(tx(n.bn, n.en))}</b><small>${esc(tx(s.bn, s.en))}</small></button>`).join('')}</div>
      <label class="f">${tx('দৈনিক বিক্রির লক্ষ্য (০ = অটো)', 'Daily sales target (0 = auto)')}</label><input class="inp" id="tgt" type="number" min="0" value="${ui.target || ''}" placeholder="auto" inputmode="numeric">`),
    sec('🎨', tx('রং', 'Colours'), `<div class="themes">${Object.entries(THEMES).map(([k, [a, b]]) => `<div class="theme-dot ${ui.theme === k ? 'on' : ''}" data-th="${k}" style="background:linear-gradient(135deg,${a},${b})"></div>`).join('')}</div>
      <label class="f">${t('myColors')}</label><div class="row" style="align-items:center"><span class="mut">${t('colorA')}</span><input type="color" id="cA" value="${ui.cA || '#7c3aed'}" style="width:48px;height:36px;border:0;background:none"><span class="mut">${t('colorB')}</span><input type="color" id="cB" value="${ui.cB || '#06b6d4'}" style="width:48px;height:36px;border:0;background:none"><button class="btn sm ${ui.theme === 'custom' ? 'primary' : ''}" id="cUse">✓ ${tx('ব্যবহার', 'Use')}</button></div>
      <div class="row sp" style="margin-top:12px"><span>🌙 ${t('dark')}</span><input type="checkbox" id="dk" ${ui.dark ? 'checked' : ''} style="width:22px;height:22px"></div>`),
    sec('🔤', tx('ফন্ট', 'Font'), `<div class="fontpick">${Object.entries(FONTS).map(([k, f]) => `<button class="dz-opt ${(ui.font || 'sys') === k ? 'on' : ''}" data-ft="${k}" style="${f.fam ? `font-family:${f.fam},sans-serif` : ''}"><b style="font-size:17px">${esc(tx(f.n.bn, f.n.en))}</b><span>ফার্মেসি প্রো ১২৩ Napa 500mg</span></button>`).join('')}</div>`),
    sec('📐', tx('আকার ও ইফেক্ট', 'Shape & effects'), `<label class="f">${tx('কার্ডের কোণা', 'Card corners')}</label><div class="seg">${[['sharp', tx('সোজা', 'Sharp')], ['normal', tx('সাধারণ', 'Normal')], ['round', tx('গোল', 'Round')]].map(([k, n]) => `<button data-rd="${k}" class="${(ui.radius || 'normal') === k ? 'on' : ''}">${n}</button>`).join('')}</div>
      <label class="f">${t('textSize')}</label><div class="seg">${[90, 100, 110, 125].map((z) => `<button data-z="${z}" class="${(ui.zoom || 100) === z ? 'on' : ''}">${z}%</button>`).join('')}</div>
      <label class="f">${tx('পেছনের ব্যাকগ্রাউন্ড', 'Background')}</label><div class="seg">${[['blobs', tx('রঙিন আলো', 'Colour glow')], ['plain', tx('সাদামাটা', 'Plain')]].map(([k, n]) => `<button data-bg="${k}" class="${(ui.bg || 'blobs') === k ? 'on' : ''}">${n}</button>`).join('')}</div>
      <div class="row sp" style="margin-top:12px"><span>✨ ${t('animations')}</span><input type="checkbox" id="fxo" ${ui.fx !== false ? 'checked' : ''} style="width:22px;height:22px"></div>`),
    sec('🖼️', t('logo'), `<div class="mut" style="font-size:13px">${t('logoHelp')}</div><div class="row" style="margin-top:8px;align-items:center">${sh.logo ? `<img src="${sh.logo}" style="height:52px;max-width:140px;object-fit:contain;border:1px solid var(--line);border-radius:8px;padding:3px;background:#fff">` : ''}<button class="btn grow" id="lgp">${t('logoPick')}</button>${sh.logo ? `<button class="btn danger" id="lgx">${t('logoRemove')}</button>` : ''}</div><input type="file" id="lgf" accept="image/*" class="hide">`),
    sec('🗂️', t('dashCustom'), `<div class="mut" style="font-size:13px">${t('dashHelp')} ${tx('(ক্লাসিক ডিজাইনে)', '(Classic design)')}</div><div id="dsh" style="margin-top:6px"></div>`),
    `<button class="btn danger block" id="rst" style="margin-bottom:24px">↺ ${tx('থিম আগের অবস্থায় ফেরান', 'Reset theme to default')}</button>`,
  ].join('');

  $$('[data-pre]', root).forEach((b) => (b.onclick = () => { set(PRESETS[+b.dataset.pre].v); toast(tx('থিম বসেছে', 'Theme applied')); }));
  $$('[data-ds]', root).forEach((b) => (b.onclick = () => set({ dashStyle: b.dataset.ds })));
  $('#tgt', root).onchange = async (e) => { S.ui.target = num(e.target.value) || 0; await saveUI(); toast(t('saved')); };
  $$('[data-th]', root).forEach((b) => (b.onclick = () => set({ theme: b.dataset.th })));
  $('#cUse', root).onclick = () => set({ cA: $('#cA', root).value, cB: $('#cB', root).value, theme: 'custom' });
  $('#dk', root).onchange = (e) => set({ dark: e.target.checked });
  $$('[data-ft]', root).forEach((b) => (b.onclick = () => set({ font: b.dataset.ft })));
  $$('[data-rd]', root).forEach((b) => (b.onclick = () => set({ radius: b.dataset.rd })));
  $$('[data-z]', root).forEach((b) => (b.onclick = () => set({ zoom: +b.dataset.z })));
  $$('[data-bg]', root).forEach((b) => (b.onclick = () => set({ bg: b.dataset.bg })));
  $('#fxo', root).onchange = (e) => set({ fx: e.target.checked });
  $('#rst', root).onclick = () => set({ dashStyle: 'classic', theme: 'violet', dark: false, font: 'sys', radius: 'normal', bg: 'blobs', zoom: 100, fx: true, cA: '', cB: '' });
  $('#lgp', root).onclick = () => $('#lgf', root).click();
  $('#lgf', root).onchange = async (e) => {
    const f = e.target.files[0]; if (!f) return;
    try { S.shop.logo = await shrinkImage(f, 360); await saveShop(); toast(t('saved')); rerender(); } catch (err) { toast(String(err.message || err), true); }
  };
  const lgx = $('#lgx', root); if (lgx) lgx.onclick = async () => { S.shop.logo = ''; await saveShop(); rerender(); };
  const dshDraw = () => {
    const Q = dashPrefs();
    $('#dsh', root).innerHTML = Q.stats.map((k, i) => row('stats', k, i, Q.stats.length)).join('') + '<hr style="border:0;border-top:1px solid #8883;margin:6px 0">' + Q.blocks.map((k, i) => row('blocks', k, i, Q.blocks.length)).join('');
    const save = async () => { await saveUI(); dshDraw(); };
    $$('[data-dv]', root).forEach((c) => (c.onchange = () => { const h = new Set(S.ui.dash?.hide || []); c.checked ? h.delete(c.dataset.dv) : h.add(c.dataset.dv); S.ui.dash = { ...dashPrefs(), hide: [...h] }; save(); }));
    $$('[data-mv]', root).forEach((b) => (b.onclick = () => { const [kind, k, d] = b.dataset.mv.split(':'); const p = dashPrefs(); const a = p[kind]; const i = a.indexOf(k); const j = i + +d; [a[i], a[j]] = [a[j], a[i]]; S.ui.dash = p; save(); }));
  };
  dshDraw();
  // preload fonts so previews render in their own face
  Object.values(FONTS).forEach((f) => f.load && f.load().catch(() => {}));
}
