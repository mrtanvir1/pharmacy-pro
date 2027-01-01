// Reads dose + duration from prescription lines ("Tab. Napa 500  1+0+1  x 7 days", "দিনে ২ বার ৭ দিন", "BD x 5d").
const BD = '০১২৩৪৫৬৭৮৯';
export const clean = (s) => String(s || '').replace(/[০-৯]/g, (d) => BD.indexOf(d)).replace(/½/g, '0.5').replace(/¼/g, '0.25').replace(/¾/g, '0.75').replace(/[‐‑–—−]/g, '-').replace(/[|]/g, ' ');
const F = (s) => { s = String(s); if (s.includes('/')) { const [a, b] = s.split('/'); return +a / +b; } return +s; };
const FREQ = { od: 1, qd: 1, hs: 1, nocte: 1, mane: 1, bd: 2, bid: 2, tds: 3, tid: 3, qds: 4, qid: 4 };
const WORD = { once: 1, twice: 2, thrice: 3 };

export const MED_PREFIX = /^\s*(?:\d{1,2}\s*[).:-]\s*)?(?:rx\s*[:.]?\s*)?(tab|tablet|cap|capsule|syp|syrup|susp|suspension|inj|injection|drop|drops|oint|ointment|cream|gel|lotion|sachet|supp|suppository|nasal|spray|eye|ear|inh|inhaler)\b/i;
export const kindOfLine = (l) => { const m = clean(l).match(MED_PREFIX); if (!m) return ''; const k = m[1].toLowerCase(); if (/^tab/.test(k)) return 'tab'; if (/^cap/.test(k)) return 'cap'; if (/^inj/.test(k)) return 'inj'; if (/^sa/.test(k)) return 'sachet'; if (/^supp/.test(k)) return 'supp'; return 'liquid'; };

/** → {perDay, days, dose, sos, any} (fields null when not found) */
export function parseDose(line) {
  let s = ' ' + clean(line).toLowerCase() + ' ';
  let days = null, perDay = null, doseTxt = '', sos = false;
  const dm = [
    [/(\d+)\s*(?:weeks?|wks?|wk|সপ্তাহ|হপ্তা)(?![a-z])/, 7], [/(\d+)\s*(?:months?|mos?|মাস)(?![a-z])/, 30],
    [/(\d+)\s*(?:days?|d|din|দিন(?:ের)?)(?![a-z])/, 1], [/(?:for|x|×|\*)\s*(\d+)\s*(?:days?|d)?(?![\d/])/, 1],
  ];
  for (const [re, mul] of dm) { const m = s.match(re); if (m && +m[1] > 0 && +m[1] < 400) { days = +m[1] * mul; s = s.replace(m[0], ' '); break; } }
  if (days === null && /\b(continue|cont|contd)\b|চলবে|নিয়মিত/.test(s)) days = 30;
  const tri = s.match(/(?<![\d./])(\d(?:[./]\d)?)\s*[+-]\s*(\d(?:[./]\d)?)(?:\s*[+-]\s*(\d(?:[./]\d)?))?(?:\s*[+-]\s*(\d(?:[./]\d)?))?(?![\d./])/);
  if (tri) { const parts = tri.slice(1).filter((x) => x !== undefined).map(F); if (parts.length >= 2 && parts.every((x) => x >= 0 && x <= 4)) { perDay = parts.reduce((a, b) => a + b, 0); doseTxt = tri[0].replace(/\s+/g, ''); s = s.replace(tri[0], ' '); } }
  if (perDay === null) { const m = s.match(/(?<![\d./])(\d(?:\.\d)?)\s*(?:tab\w*|cap\w*|টা|টি|পিস)?\s*[x×*]\s*(\d)(?:\s*(?:times?|বার))?(?![\d/])/); if (m && +m[2] <= 6) { perDay = F(m[1]) * +m[2]; doseTxt = `${m[1]}×${m[2]}`; s = s.replace(m[0], ' '); } }
  if (perDay === null) {
    const m1 = s.match(/\b(od|qd|hs|nocte|mane|bd|bid|tds|tid|qds|qid)\b/) || s.match(/\b([bt]\.?d\.?s?\.?|o\.?d\.?)\b/);
    if (m1) { const key = m1[1].replace(/\./g, ''); perDay = FREQ[key] || (key === 'bd' ? 2 : null); if (!perDay && /^t/.test(key)) perDay = 3; if (!perDay && /^b/.test(key)) perDay = 2; if (!perDay && /^o/.test(key)) perDay = 1; doseTxt = m1[1].toUpperCase(); }
  }
  if (perDay === null) {
    const a = s.match(/(?:দিনে|দৈনিক)\s*(\d)\s*(?:বার|টা|টি)?/) || s.match(/(\d)\s*(?:times?|বার)\s*(?:a\s*day|daily|\/\s*day|দিনে)?/) ;
    const per = s.match(/(\d(?:\.\d)?)\s*(?:টা|টি|পিস|tab\w*|cap\w*)\s*(?:করে|each|at a time)/);
    if (a) { perDay = +a[1] * (per ? +per[1] : 1); doseTxt = `${a[1]} ${per ? '×' + per[1] : ''}`.trim(); }
    else { const w = s.match(/\b(once|twice|thrice)\s*(?:a\s*day|daily)?\b/); if (w) { perDay = WORD[w[1]]; doseTxt = w[1]; } }
  }
  if (/\b(sos|prn|stat|প্রয়োজনে)\b/.test(s)) { sos = true; if (perDay === null) perDay = 3; }
  return { perDay, days, dose: doseTxt, sos, any: perDay !== null || days !== null };
}

/** pieces needed for a parsed line; liquids/creams count as 1 bottle/tube */
export function pieces(kind, perDay, days) {
  if (kind === 'liquid') return 1;
  const pd = perDay == null ? 1 : perDay, d = days == null ? 7 : days;
  return Math.max(1, Math.ceil(pd * d));
}
