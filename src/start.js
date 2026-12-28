// "Start a pharmacy" guide: licence steps, setup, budget, starter medicine list with in-app catalog brands.
import { S } from './store.js';
import { $, $$, esc, modal } from './ui.js';
import { money } from './print.js';
import { loadCatalog, catalogRows, catalogToProduct } from './catalog.js';
import { productForm } from './pages1.js';

const L = () => (S.ui.lang === 'en' ? 'en' : 'bn');
const tx = (o) => o[L()] || o.bn;
const store = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem('pp_start_' + k) || '{}'); localStorage.setItem('pp_start_' + k, JSON.stringify(v)); } catch { return {}; } };

const TABS = [
  ['steps', { bn: '১. লাইসেন্স ও ধাপ', en: '1. Licence & steps' }],
  ['setup', { bn: '২. দোকান সাজানো', en: '2. Shop setup' }],
  ['list', { bn: '৩. শুরুর ওষুধ', en: '3. Starter medicines' }],
  ['budget', { bn: '৪. বাজেট ও টিপস', en: '4. Budget & tips' }],
];

const STEPS = [
  { bn: 'ফার্মাসিস্ট ঠিক করুন', en: 'Secure a registered pharmacist', d: { bn: 'ফার্মেসি পরিচালনায় বাংলাদেশ ফার্মেসি কাউন্সিলের নিবন্ধিত ফার্মাসিস্ট লাগে (নিবন্ধন সনদের মূল কপি, সত্যায়িত কপি ও অঙ্গীকারনামা)। নিজে ফার্মাসিস্ট না হলে চুক্তিবদ্ধ হোন।', en: 'A pharmacist registered with the Pharmacy Council is required (original certificate, attested copy, commitment letter). If you are not one, contract one.' } },
  { bn: 'দোকান ঘর নিশ্চিত করুন', en: 'Fix the shop premises', d: { bn: 'নিজের ঘর হলে মালিকানার দলিল, ভাড়ার হলে সত্যায়িত ভাড়ার চুক্তিপত্র। ঘর পরিষ্কার, শুকনো, বাতাস-আলো আছে এমন এবং সম্ভব হলে মেডিকেল/বাজারের কাছে হলে ভালো।', en: 'Ownership deed or an attested rent agreement. Clean, dry, ventilated, ideally near clinics or a busy market.' } },
  { bn: 'ট্রেড লাইসেন্স, NID, TIN', en: 'Trade licence, NID, TIN', d: { bn: 'সিটি কর্পোরেশন/পৌরসভা/ইউনিয়ন পরিষদ থেকে ট্রেড লাইসেন্স; মালিকের NID, TIN সনদ ও ছবি।', en: 'Trade licence from the city corporation / municipality / union council; owner NID, TIN certificate and photos.' } },
  { bn: 'ব্যাংক সচ্ছলতা/স্টেটমেন্ট', en: 'Bank solvency / statement', d: { bn: 'আবেদনে সাধারণত ব্যাংক সচ্ছলতা সনদ বা স্টেটমেন্ট চাওয়া হয়।', en: 'Applications usually ask for a bank solvency certificate or statement.' } },
  { bn: 'ঔষধ প্রশাসনে (DGDA) খুচরা ড্রাগ লাইসেন্সের আবেদন', en: 'Apply for the retail drug licence (DGDA)', d: { bn: 'ঔষধ প্রশাসন অধিদপ্তরের পোর্টাল dgda.portal.gov.bd থেকে খুচরা ঔষধ বিক্রয় লাইসেন্স (Chemist & Druggist) আবেদন। ফি ও সময় এলাকাভেদে ভিন্ন — একটি সূত্রমতে পৌর/মেট্রো এলাকায় ২,৫০০ + ১৫% ভ্যাট, ইউনিয়নে ১,৫০০ + ১৫% ভ্যাট; নবায়ন বার্ষিক। আবেদনের আগে অফিসিয়াল সাইট বা স্থানীয় ঔষধ প্রশাসন অফিসে ফি ও কাগজ মিলিয়ে নিন।', en: 'Apply via dgda.portal.gov.bd for the Retail (Chemist & Druggist) licence. Fee/time vary by area — one source says BDT 2,500 + 15% VAT (municipal/metro) or 1,500 + 15% VAT (union); renewed yearly. Confirm fees and documents on the official site or local DGDA office first.' } },
  { bn: 'পরিদর্শন ও লাইসেন্স পাওয়া', en: 'Inspection & licence', d: { bn: 'অফিস দোকান পরিদর্শন করতে পারে। লাইসেন্স হাতে পাওয়ার আগে ওষুধ বিক্রি শুরু করবেন না।', en: 'Officials may inspect the shop. Do not sell medicines before the licence is in hand.' } },
  { bn: 'পরিবেশক/হোলসেলার ঠিক করুন', en: 'Choose authorised distributors', d: { bn: 'কোম্পানির অনুমোদিত ডিস্ট্রিবিউটর বা বড় হোলসেলার (যেমন ঢাকার মিটফোর্ড, চট্টগ্রামের খাতুনগঞ্জ এলাকার ডিলার) থেকে কিনুন। সব ক্রয়ের মেমো রাখুন।', en: 'Buy only from authorised distributors or established wholesalers. Keep every purchase memo.' } },
  { bn: 'অ্যাপে সেটআপ', en: 'Set up this app', d: { bn: 'সেটিংসে দোকানের নাম/ঠিকানা দিন → "ওষুধ স্টক"-এ ক্যাটালগ থেকে ওষুধ যোগ করুন → সরবরাহকারী যোগ করুন → বিক্রি শুরু।', en: 'Settings: shop name/address → add medicines from the catalog → add suppliers → start selling.' } },
];

const DOCS = [
  ['pharm', { bn: 'ফার্মাসিস্টের নিবন্ধন সনদ (মূল + সত্যায়িত) ও অঙ্গীকারনামা', en: "Pharmacist registration certificate (original + attested) & commitment letter" }],
  ['rent', { bn: 'দোকানের দলিল / সত্যায়িত ভাড়ার চুক্তি', en: 'Shop deed / attested rent agreement' }],
  ['trade', { bn: 'হালনাগাদ ট্রেড লাইসেন্স', en: 'Valid trade licence' }],
  ['nid', { bn: 'মালিকের NID ও পাসপোর্ট সাইজ ছবি', en: 'Owner NID & passport photos' }],
  ['tin', { bn: 'TIN সনদ', en: 'TIN certificate' }],
  ['bank', { bn: 'ব্যাংক সচ্ছলতা সনদ/স্টেটমেন্ট', en: 'Bank solvency / statement' }],
  ['fee', { bn: 'সরকারি ফি ট্রেজারি চালানে জমা', en: 'Govt fee paid by treasury challan' }],
];

const SETUP = [
  { bn: '📐 জায়গা ও র‍্যাক', en: '📐 Space & shelves', d: { bn: 'ছোট দোকানে ৮×১০ ফুটও চলে। ওষুধ সরাসরি রোদ/ভেজা থেকে দূরে রাখুন। র‍্যাকে ধরন অনুযায়ী (ট্যাবলেট, সিরাপ, ইনজেকশন, ক্রিম, ডায়াবেটিস, শিশু) আলাদা তাক করুন; নাম-অক্ষর বা জেনেরিক অনুযায়ী সাজালে খুঁজতে সহজ।', en: 'Even 8×10 ft works. Keep out of sun/damp. Separate shelves by type; arrange by name or generic.' } },
  { bn: '❄️ ফ্রিজ', en: '❄️ Fridge', d: { bn: 'ইনসুলিন, কিছু ভ্যাকসিন/ইনজেকশন, চোখের ড্রপ ইত্যাদি ঠান্ডায় (২–৮°C) রাখতে হয়। একটি ছোট ফ্রিজ ও থার্মোমিটার রাখুন।', en: 'Insulin and some injections/eye drops need 2–8°C. Keep a small fridge and thermometer.' } },
  { bn: '🌡️ তাপমাত্রা ও লোডশেডিং', en: '🌡️ Temperature & power', d: { bn: 'গরমে ঘর ঠান্ডা রাখতে ফ্যান/এসি; আইপিএস/জেনারেটর হলে ফ্রিজের ওষুধ নিরাপদ।', en: 'Fan/AC in summer; IPS/UPS protects fridge items.' } },
  { bn: '🧰 প্রয়োজনীয় সরঞ্জাম', en: '🧰 Equipment', d: { bn: 'কাউন্টার, চেয়ার, বিএম/বিপি মেশিন, গ্লুকোমিটার, থার্মোমিটার, কাঁচি, প্যাকেট/ব্যাগ, সাইনবোর্ড, অগ্নিনির্বাপক, ডাস্টবিন; ফোন বা ট্যাবলেটে এই অ্যাপ + ব্লুটুথ প্রিন্টার (৫৮mm) ও বারকোড স্ক্যানার।', en: 'Counter, chairs, BP machine, glucometer, thermometer, scissors, bags, signboard, fire extinguisher; phone/tablet with this app, a 58 mm Bluetooth printer and barcode scanner.' } },
  { bn: '🪪 নিয়মকানুন', en: '🪪 Rules', d: { bn: 'লাইসেন্স দোকানে টাঙিয়ে রাখুন। প্রেসক্রিপশন ছাড়া অ্যান্টিবায়োটিক, ঘুমের ওষুধ, নিয়ন্ত্রিত ওষুধ বিক্রি করবেন না। মেয়াদোত্তীর্ণ ওষুধ আলাদা করে ফেলুন, বিক্রি নয়। ক্রয়-বিক্রয়ের রেকর্ড রাখুন।', en: 'Display the licence. No antibiotics/sedatives/controlled drugs without a prescription. Remove expired stock, never sell it. Keep records.' } },
  { bn: '🤝 গ্রাহক সেবা', en: '🤝 Service', d: { bn: 'নিয়মিত গ্রাহকের বাকি খাতা, হোম ডেলিভারি, ফোনে অর্ডার, বিপি/সুগার মাপার সেবা — এগুলো গ্রাহক ধরে রাখে।', en: 'Due book for regulars, home delivery, phone orders, BP/sugar checks keep customers loyal.' } },
];

// generic keyword(s) matched against catalog generic names; "form" optional regex on dosage form
const LIST = [
  { c: { bn: '🌡️ জ্বর ও ব্যথা', en: '🌡️ Fever & pain' }, items: [['Paracetamol', 'tablet'], ['Paracetamol', 'syrup|suspension'], ['Ibuprofen'], ['Naproxen'], ['Diclofenac'], ['Aceclofenac']] },
  { c: { bn: '🔥 গ্যাস্ট্রিক ও পেট', en: '🔥 Gastric & stomach' }, items: [['Omeprazole'], ['Esomeprazole'], ['Pantoprazole'], ['Domperidone'], ['Antacid|Aluminium|Magnesium'], ['Hyoscine'], ['Metronidazole'], ['Loperamide']] },
  { c: { bn: '💧 ডায়রিয়া ও পানিশূন্যতা', en: '💧 Diarrhoea & hydration' }, items: [['Oral Saline|ORS'], ['Zinc'], ['Racecadotril']] },
  { c: { bn: '🤧 সর্দি-কাশি-অ্যালার্জি', en: '🤧 Cold, cough, allergy' }, items: [['Fexofenadine'], ['Cetirizine'], ['Loratadine'], ['Montelukast'], ['Salbutamol'], ['Bromhexine|Ambroxol'], ['Dextromethorphan'], ['Xylometazoline'], ['Sodium Chloride', 'nasal|drop']] },
  { c: { bn: '💊 অ্যান্টিবায়োটিক (শুধু প্রেসক্রিপশনে)', en: '💊 Antibiotics (prescription only)' }, items: [['Azithromycin'], ['Cefixime'], ['Cefuroxime'], ['Amoxicillin'], ['Ciprofloxacin'], ['Doxycycline']] },
  { c: { bn: '🥕 ভিটামিন ও খনিজ', en: '🥕 Vitamins & minerals' }, items: [['Multivitamin'], ['Calcium'], ['Vitamin D|Cholecalciferol'], ['Ferrous|Iron'], ['Folic Acid'], ['Ascorbic Acid|Vitamin C'], ['B-Complex|Vitamin B']] },
  { c: { bn: '❤️ ডায়াবেটিস, প্রেসার, কোলেস্টেরল', en: '❤️ Diabetes, BP, cholesterol' }, items: [['Metformin'], ['Gliclazide'], ['Amlodipine'], ['Losartan'], ['Atenolol'], ['Atorvastatin'], ['Aspirin']] },
  { c: { bn: '🩹 ক্রিম, মলম, ফার্স্ট-এইড', en: '🩹 Creams & first-aid' }, items: [['Povidone'], ['Clotrimazole'], ['Mupirocin'], ['Diclofenac', 'gel|cream'], ['Silver Sulfadiazine'], ['Betamethasone'], ['Permethrin']] },
  { c: { bn: '👁️ চোখ-কান ও অন্যান্য', en: '👁️ Eye/ear & others' }, items: [['Chloramphenicol'], ['Ciprofloxacin', 'drop'], ['Carboxymethylcellulose|Hypromellose'], ['Ondansetron'], ['Vitamin K|Phytomenadione']] },
];

const NONDRUG = {
  bn: 'ওষুধ ছাড়াও রাখুন: মাস্ক, গ্লাভস, তুলা, ব্যান্ডেজ, প্লাস্টার, সিরিঞ্জ, থার্মোমিটার, বিপি মেশিন, গ্লুকোমিটার ও স্ট্রিপ, স্যানিটারি প্যাড, ডায়াপার, শিশুর দুধ/সেরেলাক, ব্যাটারি, হ্যান্ড স্যানিটাইজার।',
  en: 'Besides medicines keep: masks, gloves, cotton, bandages, plasters, syringes, thermometers, BP machine, glucometer & strips, sanitary pads, diapers, baby milk/cereal, batteries, sanitizer.',
};

const BUDGET = [
  { bn: 'ছোট শুরু (≈ ১–২ লাখ টাকা মূলধন)', en: 'Small start (≈ BDT 1–2 lakh)', d: { bn: 'শুধু দ্রুত বিক্রি হওয়া ৮০–১২০টি ওষুধ। কম পরিমাণে অনেক ধরনের কিনুন।', en: 'Only 80–120 fast-moving items, small quantities of many kinds.' } },
  { bn: 'মাঝারি (≈ ৩–৫ লাখ)', en: 'Medium (≈ BDT 3–5 lakh)', d: { bn: '২৫০–৪০০ আইটেম, ফ্রিজ ও শিশু/ডায়াবেটিস কর্নার সহ।', en: '250–400 items, with fridge and baby/diabetes corner.' } },
  { bn: 'সাধারণ হিসাব', en: 'Rule of thumb', d: { bn: 'মূলধনের ৬০–৭০% ওষুধ, বাকিটা লাইসেন্স-সাজসজ্জা-ভাড়ার জমানত ও হাতে নগদ রাখুন। (আনুমানিক, এলাকাভেদে ভিন্ন।)', en: '60–70% on stock, rest on licence, fit-out, deposit and cash reserve. (Approximate — varies.)' } },
];
const TIPS = [
  { bn: 'প্রথম মাসে চাহিদা দেখুন — অ্যাপের রিপোর্ট থেকে কোন ওষুধ বেশি বিক্রি হচ্ছে দেখে সেটাই বেশি কিনুন।', en: 'Watch demand in month one — buy more of what the app report shows selling.' },
  { bn: 'এক জেনেরিকের ২–৩টি ব্র্যান্ড রাখুন (একটি সস্তা, একটি জনপ্রিয়)।', en: 'Keep 2–3 brands per generic (one cheap, one popular).' },
  { bn: 'দামি ও কম চলা ওষুধ এখনই বেশি কিনবেন না।', en: "Don't overbuy costly, slow items." },
  { bn: 'মেয়াদ ৬ মাসের কম থাকলে নেবেন না; অ্যাপে ব্যাচ-মেয়াদ বসান যাতে সতর্কতা পান।', en: 'Refuse stock with under 6 months expiry; enter batch expiry in the app for alerts.' },
  { bn: 'ডিস্ট্রিবিউটরের কাছে বাকিতে কেনার সুযোগ থাকলে "কেনা/সরবরাহকারী" পেজে হিসাব রাখুন।', en: 'If suppliers give credit, track it in the Buy/Suppliers page.' },
  { bn: 'ডাক্তারের চেম্বারের কাছে হলে সেই ডাক্তারের প্রেসক্রিপশনের ওষুধ রাখুন।', en: "Near a doctor's chamber, stock what they commonly prescribe." },
];

const disc = { bn: '⚠️ এটি সাধারণ দিকনির্দেশনা, চিকিৎসা পরামর্শ নয়। আইন-নিয়ম/ফি বদলাতে পারে — লাইসেন্সের আগে ঔষধ প্রশাসন অধিদপ্তরের অফিসিয়াল ওয়েবসাইট (dgda.portal.gov.bd) বা স্থানীয় অফিস থেকে যাচাই করুন।', en: '⚠️ General guidance, not medical advice. Rules and fees change — verify with DGDA (dgda.portal.gov.bd) or the local office before applying.' };

const rxt = (s) => new RegExp(s, 'i');
function findBrands(gen, form) {
  const g = rxt(gen); const f = form ? rxt(form) : null;
  const rows = (catalogRows() || []).map((d) => d.r).filter((r) => g.test(r[3] || '') && (!f || f.test(r[1] || '')));
  const exact = rows.filter((r) => String(r[3]).split('+').length === 1);
  const src = exact.length ? exact : rows;
  return src.sort((a, b) => (b[5] > 0) - (a[5] > 0)).slice(0, 40);
}

function brandModal(title, gen, form, after) {
  modal(`<h2>${esc(title)}</h2><div class="mut" style="font-size:13px;margin-bottom:6px">${tx({ bn: 'ক্যাটালগের ব্র্যান্ড — ট্যাপ করে স্টকে যোগ করুন', en: 'Catalog brands — tap to add to stock' })}</div><div id="bl" style="max-height:60vh;overflow:auto"><div class="empty">…</div></div>
    <button class="btn block" id="cl" style="margin-top:10px">${tx({ bn: 'বন্ধ', en: 'Close' })}</button>`, ({ el, close }) => {
    $('#cl', el).onclick = close;
    loadCatalog().then(() => {
      const rows = findBrands(gen, form);
      $('#bl', el).innerHTML = rows.length ? rows.map((r, i) => `<div class="li" data-i="${i}"><div class="grow"><div class="t">${esc(r[0])} <span class="mut" style="font-weight:600">${esc(r[1])} ${esc(r[2])}</span></div><div class="s">${esc(r[3])} • ${esc(r[4])}</div></div><div class="end">${r[5] ? `<b>${money(r[5], S.shop.currency || '৳')}</b>` : ''}</div></div>`).join('') : `<div class="empty">—</div>`;
      $$('.li', el).forEach((li) => (li.onclick = () => { const r = rows[+li.dataset.i]; close(); productForm({ ...catalogToProduct(r) }, after); }));
    }).catch(() => ($('#bl', el).innerHTML = `<div class="empty">—</div>`));
  });
}

export function startPage(root) {
  let tab = 'steps';
  const draw = () => {
    const chk = store('docs');
    let body = '';
    if (tab === 'steps') {
      body = `<div class="card"><h3>${tx({ bn: 'ধাপে ধাপে', en: 'Step by step' })}</h3>${STEPS.map((s, i) => `<div class="li"><div class="grow"><div class="t">${i + 1}. ${esc(tx(s))}</div><div class="s" style="white-space:normal">${esc(tx(s.d))}</div></div></div>`).join('')}</div>
        <div class="card"><h3>${tx({ bn: '📄 কাগজপত্র চেকলিস্ট', en: '📄 Documents checklist' })}</h3>${DOCS.map(([k, o]) => `<label class="li" style="cursor:pointer"><input type="checkbox" data-d="${k}" ${chk[k] ? 'checked' : ''} style="margin-right:10px"><div class="grow t" style="white-space:normal">${esc(tx(o))}</div></label>`).join('')}</div>`;
    } else if (tab === 'setup') {
      body = `<div class="card">${SETUP.map((s) => `<div class="li"><div class="grow"><div class="t">${esc(tx(s))}</div><div class="s" style="white-space:normal">${esc(tx(s.d))}</div></div></div>`).join('')}</div>`;
    } else if (tab === 'list') {
      body = `<div class="card"><div class="mut" style="font-size:13px">${tx({ bn: 'প্রতিটি ওষুধের নামে ট্যাপ করলে ক্যাটালগের ব্র্যান্ড দেখাবে, সেখান থেকে স্টকে যোগ করা যাবে। প্রথমে প্রতিটি থেকে ১–২টি জনপ্রিয় ব্র্যান্ড অল্প পরিমাণে তুলুন।', en: 'Tap a medicine to see catalog brands and add to stock. Start with 1–2 popular brands each, in small quantities.' })}</div></div>` +
        LIST.map((g, gi) => `<div class="card"><h3>${esc(tx(g.c))}</h3><div class="chips">${g.items.map((it, ii) => `<button class="chip" data-g="${gi}-${ii}">${esc(it[0].split('|')[0])}${it[1] ? ' <small>(' + esc(it[1].split('|')[0]) + ')</small>' : ''}</button>`).join('')}</div></div>`).join('') +
        `<div class="card"><div class="s" style="white-space:normal">${esc(tx(NONDRUG))}</div></div>`;
    } else {
      body = `<div class="card"><h3>${tx({ bn: '💰 বাজেট', en: '💰 Budget' })}</h3>${BUDGET.map((s) => `<div class="li"><div class="grow"><div class="t">${esc(tx(s))}</div><div class="s" style="white-space:normal">${esc(tx(s.d))}</div></div></div>`).join('')}</div>
        <div class="card"><h3>${tx({ bn: '💡 টিপস', en: '💡 Tips' })}</h3>${TIPS.map((s) => `<div class="li"><div class="grow t" style="white-space:normal">• ${esc(tx(s))}</div></div>`).join('')}</div>`;
    }
    root.innerHTML = `<div class="card"><div class="chips">${TABS.map(([k, o]) => `<button class="chip ${tab === k ? 'on' : ''}" data-t="${k}">${esc(tx(o))}</button>`).join('')}</div></div>${body}<div class="card"><div class="s" style="white-space:normal">${esc(tx(disc))}</div></div>`;
    $$('[data-t]', root).forEach((b) => (b.onclick = () => { tab = b.dataset.t; draw(); window.scrollTo(0, 0); }));
    $$('[data-d]', root).forEach((c) => (c.onchange = () => { const s = store('docs'); s[c.dataset.d] = c.checked; store('docs', s); }));
    $$('[data-g]', root).forEach((b) => (b.onclick = () => { const [gi, ii] = b.dataset.g.split('-').map(Number); const it = LIST[gi].items[ii]; brandModal(it[0].split('|')[0], it[0], it[1], () => {}); }));
  };
  draw();
}
