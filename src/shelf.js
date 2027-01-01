// Shelves / sections (খাত): where each medicine is kept. Organise, see at a glance, find fast.
import { S, saveProduct, saveUI } from './store.js';
import { $, $$, esc, toast, modal, confirmBox } from './ui.js';
import { skeleton, sim } from './voiceparse.js';

const bn = () => S.ui.lang !== 'en';
const tx = (b, e) => (bn() ? b : e);

export const shelfNames = () => {
  const set = new Set((S.ui.shelves || []).filter(Boolean));
  S.products.forEach((p) => p.shelf && set.add(p.shelf));
  return [...set].sort((a, b) => a.localeCompare(b, 'bn'));
};
export const shelfTag = (p) => (p && p.shelf ? `<span class="shelftag">📍 ${esc(p.shelf)}</span>` : '');
export const shelfOf = (name) => { const n = String(name || '').toLowerCase().replace(/\s+/g, ' '); const p = S.products.find((x) => (x.name || '').toLowerCase().replace(/\s+/g, ' ') === n); return p ? p.shelf || '' : null; };

/** speech "ক খাতে নাপা সার্জেল রাখো" → {shelf, words[]} */
export function parseShelfLine(text) {
  const tk = String(text || '').replace(/[,।]/g, ' ').split(/\s+/).filter(Boolean);
  const keys = ['খাতে', 'তাকে', 'শেলফে', 'র‍্যাকে', 'র্যাকে', 'রাকে', 'ড্রয়ারে', 'shelf', 'rack', 'in'];
  const i = tk.findIndex((w) => keys.includes(w.toLowerCase()));
  if (i < 1) return null;
  const drop = new Set(['রাখো', 'রাখুন', 'রাখ', 'এই', 'ও', 'এবং', 'আর', 'put', 'keep', 'and']);
  return { shelf: tk.slice(0, i).join(' '), words: tk.slice(i + 1).filter((w) => !drop.has(w.toLowerCase())) };
}
export function matchOwnWord(word) {
  const w = skeleton(word); if (!w) return null; const latin = /^[a-z0-9.-]+$/i.test(word);
  let best = null;
  for (const p of S.products) {
    const b = String(p.name || '').replace(/\s*\d.*$/, '');
    const s = sim(w, skeleton(b)); if (s < 0.8) continue;
    if (latin && sim(word.toLowerCase().replace(/[^a-z]/g, ''), b.toLowerCase().replace(/[^a-z]/g, '')) < 0.7) continue;
    if (!best || s > best.s) best = { s, p };
  }
  return best ? best.p : null;
}

async function assign(list, shelf) { for (const p of list) { p.shelf = shelf; await saveProduct(p); } }

function pickProducts(title, filter, onDone) {
  modal(`<h2>${esc(title)}</h2><input class="inp" id="q" placeholder="${tx('ওষুধ খুঁজুন', 'Search medicines')}"><div id="l" style="margin-top:8px;max-height:48vh;overflow:auto"></div>
    <div class="row" style="margin-top:10px"><button class="btn grow" id="c">${tx('বাতিল', 'Cancel')}</button><button class="btn primary grow" id="ok">✓ <span id="n">0</span> ${tx('টি বসান', 'assign')}</button></div>`, ({ el, close }) => {
    const sel = new Set();
    const draw = () => {
      const q = $('#q', el).value.toLowerCase().trim();
      const list = S.products.filter((p) => filter(p) && (!q || (p.name + ' ' + (p.generic || '')).toLowerCase().includes(q))).sort((a, b) => a.name.localeCompare(b.name)).slice(0, 80);
      $('#l', el).innerHTML = list.map((p) => `<label class="li" style="cursor:pointer"><input type="checkbox" data-id="${p.id}" ${sel.has(p.id) ? 'checked' : ''} style="width:20px;height:20px;margin-right:8px"><div class="grow"><div class="t">${esc(p.name)}</div><div class="s">${esc(p.generic || '')} ${p.shelf ? '• 📍 ' + esc(p.shelf) : ''}</div></div></label>`).join('') || `<div class="empty">${tx('কিছু নেই', 'Nothing here')}</div>`;
      $$('[data-id]', el).forEach((c) => (c.onchange = () => { c.checked ? sel.add(+c.dataset.id) : sel.delete(+c.dataset.id); $('#n', el).textContent = sel.size; }));
    };
    $('#q', el).oninput = draw; draw();
    $('#c', el).onclick = close;
    $('#ok', el).onclick = async () => { close(); await onDone(S.products.filter((p) => sel.has(p.id))); };
  });
}

export function shelfPage(root, rerender) {
  const draw = () => {
    const names = shelfNames();
    const none = S.products.filter((p) => !p.shelf);
    root.innerHTML = `<div class="card"><div class="mut" style="font-size:13px">${tx('দোকানের তাক বা খাতের নাম দিন (যেমন: ক-১, জ্বর-ব্যথা, ইনজেকশন, ফ্রিজ), তারপর সেখানে ওষুধ বসান। স্টক আর সার্চে ওষুধের পাশেই খাত দেখা যাবে।', 'Name your shelves (e.g. A-1, Fever, Injections, Fridge), then put medicines on them. The shelf shows next to every medicine in stock and search.')}</div>
      <div class="row" style="margin-top:10px"><input class="inp grow" id="nn" placeholder="${tx('নতুন খাতের নাম', 'New shelf name')}"><button class="btn primary" id="na">➕</button></div>
      <div class="row" style="margin-top:8px"><input class="inp grow" id="vl" placeholder="${tx('কথায় সাজান: "জ্বর খাতে নাপা সার্জেল রাখো"', 'Say it: "Fever shelf Napa Sergel"')}"><button class="btn" id="vm">🎤</button><button class="btn" id="vg">✓</button></div></div>
      ${names.map((n) => { const l = S.products.filter((p) => p.shelf === n); return `<div class="card"><div class="row sp"><h3 style="margin:0">📍 ${esc(n)} <small class="mut">(${l.length})</small></h3><div class="row" style="gap:6px"><button class="btn sm" data-add="${esc(n)}">➕</button><button class="btn sm" data-ren="${esc(n)}">✎</button><button class="btn sm danger" data-del="${esc(n)}">🗑</button></div></div>
        <div style="margin-top:8px;display:flex;flex-wrap:wrap;gap:6px">${l.map((p) => `<span class="chip" data-rm="${p.id}" title="${tx('সরাতে চাপুন', 'tap to remove')}">${esc(p.name)} ✕</span>`).join('') || `<span class="mut">${tx('খালি', 'Empty')}</span>`}</div></div>`; }).join('')}
      <div class="card"><div class="row sp"><h3 style="margin:0">❔ ${tx('খাত ঠিক হয়নি', 'No shelf yet')} <small class="mut">(${none.length})</small></h3>${names.length ? `<button class="btn sm primary" id="bulk">${tx('সাজান', 'Organise')}</button>` : ''}</div>
        <div class="mut" style="font-size:13px;margin-top:6px">${none.slice(0, 12).map((p) => esc(p.name)).join(', ')}${none.length > 12 ? '…' : ''}</div></div>`;
    $('#na', root).onclick = async () => { const v = $('#nn', root).value.trim(); if (!v) return; S.ui.shelves = [...new Set([...(S.ui.shelves || []), v])]; await saveUI(); draw(); };
    $$('[data-add]', root).forEach((b) => (b.onclick = () => pickProducts(`📍 ${b.dataset.add}`, (p) => p.shelf !== b.dataset.add, async (l) => { await assign(l, b.dataset.add); draw(); toast(`${l.length} ${tx('টি বসেছে', 'assigned')}`); })));
    $$('[data-rm]', root).forEach((b) => (b.onclick = async () => { const p = S.products.find((x) => x.id == b.dataset.rm); p.shelf = ''; await saveProduct(p); draw(); }));
    $$('[data-ren]', root).forEach((b) => (b.onclick = () => modal(`<h2>${tx('নাম বদলান', 'Rename')}</h2><input class="inp" id="v" value="${esc(b.dataset.ren)}"><div class="row" style="margin-top:12px"><button class="btn primary block" id="ok">${tx('সেভ', 'Save')}</button></div>`, ({ el, close }) => {
      $('#ok', el).onclick = async () => { const v = $('#v', el).value.trim(); if (!v) return; for (const p of S.products.filter((x) => x.shelf === b.dataset.ren)) { p.shelf = v; await saveProduct(p); } S.ui.shelves = (S.ui.shelves || []).map((x) => (x === b.dataset.ren ? v : x)); await saveUI(); close(); draw(); };
    })));
    $$('[data-del]', root).forEach((b) => (b.onclick = async () => { if (!(await confirmBox(tx('এই খাত মুছবেন? ওষুধগুলো "খাত ঠিক হয়নি" তে যাবে', 'Delete this shelf? Its medicines become unassigned')))) return; for (const p of S.products.filter((x) => x.shelf === b.dataset.del)) { p.shelf = ''; await saveProduct(p); } S.ui.shelves = (S.ui.shelves || []).filter((x) => x !== b.dataset.del); await saveUI(); draw(); }));
    const bulk = $('#bulk', root); if (bulk) bulk.onclick = () => modal(`<h2>${tx('কোন খাতে বসাবেন?', 'Which shelf?')}</h2><select class="inp" id="s">${names.map((n) => `<option>${esc(n)}</option>`).join('')}</select><button class="btn primary block" id="ok" style="margin-top:12px">${tx('ওষুধ বাছুন', 'Pick medicines')}</button>`, ({ el, close }) => {
      $('#ok', el).onclick = () => { const sh = $('#s', el).value; close(); pickProducts(`📍 ${sh}`, (p) => !p.shelf, async (l) => { await assign(l, sh); draw(); toast(`${l.length} ${tx('টি বসেছে', 'assigned')}`); }); };
    });
    const run = async () => {
      const r = parseShelfLine($('#vl', root).value);
      if (!r || !r.words.length) return toast(tx('বলুন: "<খাতের নাম> খাতে <ওষুধ> <ওষুধ> রাখো"', 'Say: "<shelf> shelf <medicine> <medicine>"'), true);
      const found = [], miss = [];
      for (const w of r.words) { const p = matchOwnWord(w); p ? found.push(p) : miss.push(w); }
      if (found.length) { S.ui.shelves = [...new Set([...(S.ui.shelves || []), r.shelf])]; await saveUI(); await assign([...new Set(found)], r.shelf); }
      draw(); toast(`📍 ${r.shelf}: ${found.length} ${tx('টি বসেছে', 'assigned')}${miss.length ? ' • ' + tx('পাইনি: ', 'not found: ') + miss.join(', ') : ''}`, !found.length);
    };
    $('#vg', root).onclick = run;
    $('#vm', root).onclick = async () => { try { const { listen } = await import('./voice.js'); const t = await listen(S.ui.voiceLang || 'bn-BD'); if (t) { $('#vl', root).value = t; run(); } } catch (e) { toast(String(e.message || e), true); } };
  };
  draw();
}
