// Optional "AI reading" for hard handwriting: sends the prescription photo to Claude (vision) with the user's own API key.
import { S, saveUI } from './store.js';
import { $, esc, toast, modal } from './ui.js';

const tx = (b, e) => (S.ui.lang !== 'en' ? b : e);
export const aiReady = () => !!(S.ui.aiKey && S.ui.aiConsent);

async function post(url, headers, body) {
  const { Capacitor, CapacitorHttp } = await import('@capacitor/core');
  if (Capacitor.isNativePlatform()) { const r = await CapacitorHttp.request({ url, method: 'POST', headers, data: body, connectTimeout: 30000, readTimeout: 90000 }); return { status: r.status, json: typeof r.data === 'string' ? JSON.parse(r.data) : r.data }; }
  const r = await fetch(url, { method: 'POST', headers, body: JSON.stringify(body) }); return { status: r.status, json: await r.json() };
}

export async function shrinkToJpeg(file, max = 1800) {
  const src = file instanceof Blob ? URL.createObjectURL(file) : null;
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('image')); i.src = src; });
    const k = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight)); const cv = document.createElement('canvas');
    cv.width = Math.round(img.naturalWidth * k); cv.height = Math.round(img.naturalHeight * k); cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
    return cv.toDataURL('image/jpeg', 0.85).split(',')[1];
  } finally { if (src) URL.revokeObjectURL(src); }
}

const PROMPT = (names) => `This is a photo of a doctor's prescription, possibly handwritten (Bangladesh; English drug names, sometimes Bangla text). Read it carefully, even if the handwriting is messy, using context: typical drug names, strengths and dosing.
A pharmacy will fill it. Its current stock includes these brand names — when a scribble plausibly matches one of them, use that exact spelling:
${names}

Reply with JSON only (no markdown), shape:
{"patient":"","items":[{"name":"brand or generic as written/most likely","strength":"e.g. 500 mg","form":"tab|cap|syrup|inj|drop|cream|other","perDay":number|null,"days":number|null,"dose":"as written e.g. 1+0+1 after meal","sure":true|false}]}
perDay = total units per day (1+0+1 → 2). days = duration in days (1 week → 7, 1 month → 30). Use null when not written. sure=false if you are guessing the drug name. Include every drug line; skip advice/tests.`;

export async function readWithAI(file) {
  const b64 = await shrinkToJpeg(file);
  const names = [...new Set(S.products.map((p) => String(p.name).replace(/\s*\d.*$/, '').trim()).filter(Boolean))].slice(0, 900).join(', ') || '(none)';
  const r = await post('https://api.anthropic.com/v1/messages', { 'content-type': 'application/json', 'x-api-key': S.ui.aiKey, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
    { model: S.ui.aiModel || 'claude-sonnet-5-5', max_tokens: 2000, messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: b64 } }, { type: 'text', text: PROMPT(names) }] }] });
  if (r.status === 401) throw new Error(tx('API কী ঠিক নয়', 'API key is invalid'));
  if (r.status === 429) throw new Error(tx('একটু পরে আবার চেষ্টা করুন (লিমিট)', 'Rate limited, try again shortly'));
  if (r.status >= 400) throw new Error((r.json && r.json.error && r.json.error.message) || 'HTTP ' + r.status);
  const txt = ((r.json.content || []).find((c) => c.type === 'text') || {}).text || '';
  const m = txt.match(/\{[\s\S]*\}/); if (!m) throw new Error(tx('উত্তর বোঝা যায়নি', 'Could not parse the answer'));
  return JSON.parse(m[0]);
}

export function aiSetup(onDone) {
  modal(`<h2>🤖 ${tx('AI দিয়ে হাতের লেখা পড়া', 'AI handwriting reading')}</h2>
    <div class="mut" style="font-size:13px">${tx('কঠিন হাতের লেখা ফোনের নিজস্ব OCR পারে না। এই অপশনে ছবিটা Anthropic-এর Claude-এর কাছে গিয়ে পড়ে আসে — অনেক বেশি নির্ভুল। এর জন্য ইন্টারনেট আর আপনার নিজের API কী লাগে (প্রতি ছবিতে কয়েক পয়সা খরচ)। কী ফোনেই থাকে।', "The phone's OCR cannot read hard handwriting. This sends the photo to Anthropic's Claude, which reads it far better. It needs internet and your own API key (a few cents per image). The key stays on the phone.")}</div>
    <label class="f">API key (console.anthropic.com)</label><input class="inp" id="k" type="password" value="${esc(S.ui.aiKey || '')}" placeholder="sk-ant-…">
    <label class="f">${tx('মডেল', 'Model')}</label><input class="inp" id="m" value="${esc(S.ui.aiModel || 'claude-sonnet-5-5')}">
    <label class="row" style="gap:8px;margin-top:10px;align-items:flex-start"><input type="checkbox" id="c" ${S.ui.aiConsent ? 'checked' : ''} style="width:20px;height:20px;margin-top:2px"><span style="font-size:13px">${tx('আমি জানি প্রেসক্রিপশনের ছবি ইন্টারনেটে Anthropic-এর কাছে যাবে (রোগীর তথ্য থাকতে পারে)', 'I understand the prescription photo is sent to Anthropic over the internet (it may contain patient data)')}</span></label>
    <div class="row" style="margin-top:12px"><button class="btn grow" id="x">${tx('বন্ধ', 'Close')}</button><button class="btn primary grow" id="s">✓ ${tx('সেভ', 'Save')}</button></div>`, ({ el, close }) => {
    $('#x', el).onclick = close;
    $('#s', el).onclick = async () => { const k = $('#k', el).value.trim(); if (k && !$('#c', el).checked) return toast(tx('অনুমতির টিক দিন', 'Tick the consent box'), true); S.ui.aiKey = k; S.ui.aiModel = $('#m', el).value.trim() || 'claude-sonnet-5-5'; S.ui.aiConsent = $('#c', el).checked; await saveUI(); close(); toast(tx('সেভ হয়েছে', 'Saved')); onDone && onDone(); };
  });
}
