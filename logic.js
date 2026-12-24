// Pure functions: no DOM, no storage. Tested by ../test.mjs
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
export const pad = n => String(n).padStart(2, '0');
export const localISO = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const parse = s => { const [d, t = '00:00'] = s.split('T'); const [y, m, a] = d.split('-').map(Number), [h, i] = t.split(':').map(Number); return new Date(y, m - 1, a, h, i); };
export function monday(d = new Date()) { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - (x.getDay() + 6) % 7); return x; }
export const num = v => { if (v === '' || v == null) return null; const n = parseFloat(String(v).replace(',', '.')); return Number.isFinite(n) && n >= 0 ? n : null; };
export const fmt = n => n == null ? '' : String(Math.round(n * 100) / 100);
export const clock = s => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`; };
export const readClock = v => { if (v === '' || v == null) return null; const p = String(v).trim().split(':').map(Number); if (p.some(x => !Number.isFinite(x) || x < 0)) return null; return p.length === 1 ? p[0] : p.reduce((a, b) => a * 60 + b, 0); };

// Epley. Above 12 reps the estimate is too loose to be worth showing.
export const e1rm = (w, r) => w > 0 && r > 0 && r <= 12 ? (r === 1 ? w : w * (1 + r / 30)) : 0;
export const working = sets => sets.filter(s => s.t !== 'W');
export const setVolume = s => (s.w || 0) * (s.r || 0);
// Assistance is help, not load, so it never counts towards volume.
export const volume = (session, typeOf) => session.ex.reduce((a, e) => typeOf(e.n) === 'a' ? a : a + working(e.sets).reduce((b, s) => b + setVolume(s), 0), 0);

export function bests(sets, type) {
  const k = working(sets), max = f => k.reduce((a, s) => Math.max(a, f(s) || 0), 0);
  if (type === 'c') return { km: max(s => s.km), s: max(s => s.s) };
  if (type === 't') return { s: max(s => s.s) };
  if (type === 'a') { const v = k.filter(s => s.r > 0); return v.length ? { help: Math.min(...v.map(s => s.w || 0)), reps: max(s => s.r) } : {}; }
  if (type === 'b') return { reps: max(s => s.w ? 0 : s.r), w: max(s => s.r ? s.w : 0) };
  return { w: max(s => s.r ? s.w : 0), rm: max(s => e1rm(s.w, s.r)), vol: max(setVolume) };
}
// A first-ever session is a baseline, not a pile of records.
export function records(now, before, type) {
  if (!before.length) return [];
  const a = bests(now, type), b = bests(before, type), out = [];
  const up = (k, l) => { if (a[k] > (b[k] || 0) + 1e-9) out.push([l, a[k], k]); };
  if (type === 'w') { up('w', 'Heaviest weight'); up('rm', 'Best estimated 1RM'); }
  if (type === 'b') { up('w', 'Most added weight'); up('reps', 'Most reps'); }
  if (type === 'a' && a.help != null && a.help < b.help) out.push(['Least assistance', a.help, 'w']);
  if (type === 't') up('s', 'Longest time');
  if (type === 'c') up('km', 'Longest distance');
  return out;
}
export const history = (sessions, name) => sessions.filter(s => s.ex.some(e => e.n === name)).map(s => ({ s, sets: s.ex.filter(e => e.n === name).flatMap(e => e.sets), note: s.ex.find(e => e.n === name).note }));

export function plates(total, bar, have = [25, 20, 15, 10, 5, 2.5, 1.25]) {
  let side = (total - bar) / 2; const out = [];
  if (side < 0) return { out, left: 0, under: true };
  for (const p of have) while (side >= p - 1e-9) { out.push(p); side -= p; }
  return { out, left: Math.round(side * 100) / 100, under: false };
}
export function warmups(w, bar = 0) {
  if (!(w > 0)) return [];
  const step = 2.5, seen = new Set();
  return [[.4, 8], [.6, 5], [.8, 3]].map(([p, r]) => ({ t: 'W', w: Math.max(bar, Math.round(w * p / step) * step), r }))
    .filter(s => s.w > 0 && s.w < w && !seen.has(s.w) && seen.add(s.w));
}
export function weekState(week, routines, sessions, now = new Date()) {
  const from = monday(now), mine = sessions.filter(s => parse(s.start) >= from);
  const used = new Set();
  return week.map(id => routines.find(r => r.id === id)).filter(Boolean).map(r => {
    const s = mine.find(x => x.rid === r.id && !used.has(x.id)); if (s) used.add(s.id);
    return { r, s };
  });
}

export function csvRows(text) {
  text = text.replace(/^\uFEFF/, ''); const first = text.split('\n')[0], sep = (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ';' : ',';
  const rows = []; let row = [], c = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { c += '"'; i++; } else q = false; } else c += ch; }
    else if (ch === '"') q = true; else if (ch === sep) { row.push(c); c = ''; }
    else if (ch === '\n') { row.push(c.replace(/\r$/, '')); rows.push(row); row = []; c = ''; } else c += ch;
  }
  if (c || row.length) { row.push(c); rows.push(row); }
  return rows;
}
// Reads this app's own CSV, the earlier export, and Strong's.
export function fromCSV(text) {
  const [head, ...rows] = csvRows(text); if (!head) return [];
  const at = (...n) => head.findIndex(h => n.includes(h.trim().toLowerCase()));
  const I = { d: at('date'), t: at('start time'), n: at('workout name'), m: at('duration (min)', 'duration'), e: at('exercise name'), o: at('set order'), w: at('weight', 'weight (kg)'), r: at('reps'), s: at('seconds'), k: at('distance (km)', 'distance'), p: at('rpe'), en: at('exercise notes', 'notes'), wn: at('workout notes') };
  if (I.d < 0 || I.e < 0) throw new Error('That file has no Date and Exercise Name columns.');
  const map = new Map();
  for (const r of rows) {
    if (r.length < 3 || !r[I.e]) continue;
    const raw = r[I.d].trim(), day = raw.slice(0, 10), time = I.t >= 0 ? r[I.t] : raw.slice(11, 16), k = [day, time, r[I.n]].join('|');
    if (!/^\d{4}-\d\d-\d\d$/.test(day)) continue;
    if (!map.has(k)) map.set(k, { id: 'i' + k.replace(/\W+/g, ''), start: `${day}T${time || '00:00'}`, name: r[I.n] || 'Workout', min: minutes(r[I.m]), note: (r[I.wn] || '').replace(/\\n/g, '\n'), ex: [] });
    const s = map.get(k), o = String(r[I.o] || '');
    if (/rest|note/i.test(o)) continue;
    let e = s.ex.at(-1); if (!e || e.n !== r[I.e]) { e = { n: r[I.e], note: (r[I.en] || '').replace(/\\n/g, '\n'), sets: [] }; s.ex.push(e); }
    const set = {}, put = (f, v) => { v = num(v); if (v) set[f] = v; };
    if (/^[WDF]$/i.test(o)) set.t = o.toUpperCase();
    put('w', r[I.w]); put('r', r[I.r]); put('s', r[I.s]); put('km', r[I.k]); put('rpe', r[I.p]); e.sets.push(set);
  }
  return [...map.values()];
}
function minutes(v) { if (!v) return null; const h = /(\d+)\s*h/.exec(v), m = /(\d+)\s*m/.exec(v); return h || m ? (h ? +h[1] * 60 : 0) + (m ? +m[1] : 0) : num(v); }
export function toCSV(sessions) {
  const q = v => { v = v == null ? '' : String(v); return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; };
  const out = ['Date,Start Time,Workout Name,Duration (min),Exercise Name,Set Order,Weight,Reps,Seconds,Distance (km),RPE,Exercise Notes,Workout Notes'];
  for (const s of sessions) for (const e of s.ex) e.sets.forEach((x, i) => out.push([s.start.slice(0, 10), s.start.slice(11), s.name, s.min, e.n, x.t || i + 1, x.w, x.r, x.s, x.km, x.rpe, e.note, s.note].map(q).join(',')));
  return '\uFEFF' + out.join('\n');
}
export function youtubeId(v) { const m = /(?:youtu\.be\/|[?&]v=|\/(?:shorts|embed|live)\/)([\w-]{11})(?![\w-])/.exec(v) || /^([\w-]{11})$/.exec(v.trim()); return m ? m[1] : null; }
