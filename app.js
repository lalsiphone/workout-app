import * as L from './logic.js';
import * as DB from './store.js';
import { icon } from './icons.js';

const $ = (s, r = document) => r.querySelector(s), view = $('#view'), live = $('#live'), sheet = $('#sheet');
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const { fmt, clock, num } = L;
const MUSCLES = ['chest', 'shoulders', 'triceps', 'biceps', 'forearms', 'lats', 'upper back', 'traps', 'lower back', 'abs', 'obliques', 'quads', 'hamstrings', 'glutes', 'adductors', 'abductors', 'calves', 'neck'];
const SLUG = { quads: 'quadriceps', shoulders: 'deltoids', 'upper back': 'upper-back', lats: 'upper-back', traps: 'trapezius', glutes: 'gluteal', abductors: 'gluteal', forearms: 'forearm', 'lower back': 'lower-back', hamstrings: 'hamstring' };
const GEAR = ['Barbell', 'Dumbbell', 'Machine', 'Cable', 'Bodyweight', 'Kettlebell', 'Band', 'Other'];
const cap = s => s[0].toUpperCase() + s.slice(1);
const date = (s, o) => L.parse(s).toLocaleDateString('en-GB', o);

let LIB = [], BODY, byName = new Map();
let S = { sessions: [], routines: [], week: [], draft: null, body: [], exo: {}, custom: [], cfg: {} };
const cfg = (k, d) => S.cfg[k] ?? d;
const save = (...k) => DB.setAll(Object.fromEntries(k.map(x => [x, S[x]]))).catch(() => toast('Could not save on this phone. Free up some storage, then try again.'));

/* exercises */
const ex = n => byName.get(n) || { n, eq: 'Other', t: 'w', p: [], s: [], d: [] };
const exo = n => S.exo[n] || {};
const typeOf = n => ex(n).t;
const pair = n => exo(n).pair ?? !!ex(n).pair;
const unit = n => exo(n).u ?? ex(n).u ?? 'kg';
const video = n => 'v' in exo(n) ? exo(n).v : ex(n).v;
const shown = (n, w) => w == null ? null : pair(n) ? w / 2 : w;
const kg = (n, w) => `${fmt(shown(n, w))} ${unit(n)}${pair(n) ? ' each' : ''}`;
const reindex = () => { byName = new Map([...LIB, ...S.custom].map(e => [e.n, e])); };
const COLS = { w: [['w', 'kg'], ['r', 'Reps']], b: [['w', '+kg'], ['r', 'Reps']], a: [['w', 'Help kg'], ['r', 'Reps']], t: [['s', 'Time']], c: [['km', 'km'], ['s', 'Time']] };
const cols = n => COLS[typeOf(n)].map(([k, l]) => [k, k === 'w' && typeOf(n) === 'w' ? (pair(n) ? 'kg each' : cap(unit(n)).replace('Kg', 'kg')) : k === 's' && ex(n).side ? 'Each side' : l]);
function setText(n, s) {
  const t = typeOf(n);
  if (t === 'c') return [s.km && `${fmt(s.km)} km`, s.s && clock(s.s)].filter(Boolean).join(', ') || '0';
  if (s.s && !s.r) return clock(s.s) + (ex(n).side ? ' each side' : '');
  if (t === 'b' && !s.w) return `${s.r || 0} reps`;
  if (t === 'a') return `${s.w ? `−${fmt(s.w)} kg` : 'No help'} × ${s.r || 0}`;
  return `${t === 'b' ? '+' : ''}${kg(n, s.w || 0)} × ${s.r || 0}`;
}
const brief = (n, s) => { const t = typeOf(n); return t === 'c' || (s.s && !s.r) || (t === 'b' && !s.w) || t === 'a' ? setText(n, s).replace(' each side', '') : `${t === 'b' ? '+' : ''}${fmt(shown(n, s.w || 0))} × ${s.r || 0}`; };
const lastOf = (n, before) => S.sessions.filter(s => (!before || s.start < before) && s.ex.some(e => e.n === n)).sort((a, b) => b.start.localeCompare(a.start))[0];
const lastSets = n => { const s = lastOf(n); return s ? s.ex.filter(e => e.n === n).flatMap(e => e.sets) : []; };

/* chrome */
const TABS = [['workout', 'Workout', 'dumbbell'], ['history', 'History', 'history'], ['exercises', 'Exercises', 'search'], ['progress', 'Progress', 'chart-line']];
let route = ['workout'], stack = [];
function go(...r) { stack.push([route, scrollY]); route = r; paint(); scrollTo(0, 0); view.focus({ preventScroll: true }); }
function back() { const p = stack.pop(); route = p ? p[0] : ['workout']; paint(); scrollTo(0, p ? p[1] : 0); }
function paint() {
  view.innerHTML = (VIEWS[route[0]] || VIEWS.workout)(...route.slice(1));
  const on = { routine: 'workout', settings: 'workout', session: 'history', exercise: 'exercises' }[route[0]] || route[0];
  $('#tabs').innerHTML = TABS.map(([k, l, i]) => `<button data-a="tab" data-v="${k}" ${on === k ? 'aria-current="page"' : ''}>${icon(i)}${l}</button>`).join('');
  $('#bar').innerHTML = S.draft && live.hidden ? `<button data-a="resume">${icon('dumbbell')}<span class="grow">${esc(S.draft.name)}</span><span class="num" data-clock></span>${icon('arrow-up')}</button>` : '';
  AFTER[route[0]]?.(); tick();
}
let toastT, undo;
function toast(m, u) { undo = u; const t = $('#toast'); t.innerHTML = `<span>${esc(m)}</span>${u ? '<button data-a="undo">Undo</button>' : ''}`; t.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('on'), u ? 6000 : 3000); }
function openSheet(title, html, done = 'Close') { sheet.innerHTML = `<div class="sh"><div class="sh-top"><h2>${title}</h2><button class="ib" data-a="close" aria-label="${done}">${icon('x')}</button></div>${html}</div>`; if (!sheet.open) sheet.showModal(); sheet.scrollTop = 0; }
const closeSheet = () => sheet.open && sheet.close();
sheet.addEventListener('close', () => { if (sheet.open) return; sheet.innerHTML = ''; picking = null; });
sheet.addEventListener('click', e => { if (e.target === sheet) closeSheet(); });
const act = (a, i, l, bad, d = '') => `<button class="act ${bad ? 'bad' : ''}" data-a="${a}" ${d}>${icon(i)}<span>${l}</span></button>`;
const head = (t, right = '', b = true) => `<div class="head">${b ? `<button class="ib" data-a="back" aria-label="Back" style="margin-left:-12px">${icon('chevron-left')}</button>` : ''}<h1>${t}</h1>${right}</div>`;
const ib = (a, i, l, d = '') => `<button class="ib" data-a="${a}" aria-label="${l}" ${d}>${icon(i)}</button>`;

/* views */
const VIEWS = {
  workout() {
    const w = L.weekState(S.week, S.routines, S.sessions), n = w.filter(x => x.s).length;
    const rest = S.routines.filter(r => !S.week.includes(r.id));
    return head('Workout', ib('go', 'settings', 'Settings', 'data-v="settings"'), false) +
      (w.length ? `<div class="sec"><h2>This week</h2><span class="dim num">${n} of ${w.length} done</span></div>
      ${w.map(({ r, s }) => `<button class="item" data-a="go" data-v="routine" data-id="${r.id}"><span class="tick ${s ? 'on' : ''}">${icon('check')}</span><span class="grow"><b>${esc(r.name)}</b><span class="dim sm">${s ? `Done ${date(s.start, { weekday: 'long' })}` : `${r.optional ? 'Optional, ' : ''}${r.ex.length} exercises`}</span></span>${s ? '' : `<span class="acc">${icon('chevron-right')}</span>`}</button>`).join('')}
      <p class="dim sm" style="margin-top:10px">Any day, any order. It starts fresh on Monday.</p>` : '') +
      (unsaved() >= 4 ? `<div class="tip row" style="margin-top:16px"><span class="grow">${unsaved()} workouts since your last backup.</span><button class="btn small go" data-a="backup">Back up</button></div>` : '') +
      `<div style="margin:20px 0 0"><button class="btn full ${w.length ? '' : 'go'}" data-a="empty">${icon('plus')}Start an empty workout</button></div>
      <section class="b"><h2>${w.length ? 'Other routines' : 'Routines'}<button class="btn small" data-a="newRoutine">${icon('plus')}New</button></h2>
      ${rest.map(r => `<button class="item" data-a="go" data-v="routine" data-id="${r.id}"><span class="grow"><b>${esc(r.name)}</b><span class="dim sm">${esc(r.ex.slice(0, 4).map(e => e.n.replace(/ \(.*/, '')).join(', '))}</span></span>${icon('chevron-right')}</button>`).join('') || `<p class="empty">${w.length ? 'All your routines are in this week. Make another whenever you like.' : S.sessions.length ? 'Save the sessions you repeat as routines, then add them to your week.' : `Coming from another app? Bring your past workouts in, or build a routine.</p><button class="btn full" data-a="import">${icon('upload')}Bring in past workouts</button><p>`}</p>`}</section>`;
  },
  routine(id) {
    const r = S.routines.find(x => x.id === id); if (!r) return VIEWS.workout();
    const l = S.sessions.filter(s => s.rid === id).at(-1), inW = S.week.includes(id);
    return head(esc(r.name), ib('routineMenu', 'ellipsis', 'Routine options', `data-id="${id}"`)) +
      `<button class="btn go full" data-a="startRoutine" data-id="${id}">${icon('play')}Start workout</button>
      <p class="dim sm" style="margin:12px 0">${l ? `Last done ${date(l.start, { day: 'numeric', month: 'long' })}. ` : ''}${inW ? 'Part of your week.' : 'Not in your week.'}</p>${r.note ? `<p class="tip">${esc(r.note)}</p>` : ''}
      ${r.ex.map(e => `<button class="item" data-a="exInfo" data-n="${esc(e.n)}"><span class="grow"><b>${esc(e.n)}</b><span class="dim sm num">${sum(e)}</span></span>${icon('chevron-right')}</button>`).join('')}
      <button class="btn full" style="margin-top:20px" data-a="editRoutine" data-id="${id}">${icon('pencil')}Edit routine</button>`;
  },
  history() {
    const q = S.sessions.slice().reverse(); if (!q.length) return head('History', '', false) + '<p class="empty">Finished workouts appear here. To bring in your past ones, open Settings from the Workout tab.</p>';
    let m = '', out = ''; const cnt = {}; for (const s of q) cnt[s.start.slice(0, 7)] = (cnt[s.start.slice(0, 7)] || 0) + 1;
    for (const s of q.slice(0, histN)) {
      const k = s.start.slice(0, 7); if (k !== m) { m = k; out += `<div class="month"><h2>${date(s.start, { month: 'long', year: 'numeric' })}</h2><span class="dim sm">${cnt[k]} workout${cnt[k] > 1 ? 's' : ''}</span></div>`; }
      out += `<button class="item" data-a="go" data-v="session" data-id="${s.id}"><span class="day"><b>${+s.start.slice(8, 10)}</b><span>${date(s.start, { weekday: 'short' })}</span></span><span class="grow"><b>${esc(s.name)}</b><span class="dim sm">${esc(s.ex.slice(0, 3).map(e => e.n.replace(/ \(.*/, '')).join(', '))}${s.ex.length > 3 ? ` and ${s.ex.length - 3} more` : ''}</span></span>${icon('chevron-right')}</button>`;
    }
    return head('History', `<span class="dim num">${q.length} workouts</span>`, false) + calendar() + out + (q.length > histN ? '<button class="btn full" style="margin-top:20px" data-a="moreHist">Show older workouts</button>' : '');
  },
  session(id) {
    const s = S.sessions.find(x => x.id === id); if (!s) return VIEWS.history();
    const v = L.volume(s, typeOf), long = s.min > 360, prs = sessionPRs(s);
    return head(esc(s.name), ib('sessionMenu', 'ellipsis', 'Workout options', `data-id="${id}"`)) +
      `<p class="dim">${date(s.start, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}, ${s.start.slice(11)}</p>
      <p class="num" style="margin-top:4px">${[s.min && !long && `${fmt(s.min)} min`, v && `${Math.round(v).toLocaleString('en-GB')} kg lifted`, `${s.ex.reduce((a, e) => a + e.sets.length, 0)} sets`].filter(Boolean).join(' · ')}</p>
      ${long ? '<p class="dim sm">The timer was left running, so the length is hidden.</p>' : ''}${s.note ? `<p class="tip" style="margin-top:12px">${esc(s.note)}</p>` : ''}
      ${s.ex.map((e, i) => `<div class="ex"><div class="ex-h"><button data-a="exInfo" data-n="${esc(e.n)}">${esc(e.n)}</button></div>${e.note ? `<p class="dim sm" style="white-space:pre-line">${esc(e.note)}</p>` : ''}${e.sets.map((x, j) => `<div class="line num"><span class="dim">${label(e.sets, j)}</span><b>${setText(e.n, x)}${x.rpe ? ` <span class="dim">RPE ${fmt(x.rpe)}</span>` : ''}</b></div>`).join('')}${(prs[i] || []).map(p => `<span class="pr" style="margin:8px 14px 0 0">${icon('trophy')}${p[0]}</span>`).join('')}</div>`).join('')}
      <button class="btn full" style="margin-top:28px" data-a="repeat" data-id="${id}">${icon('repeat')}Do this workout again</button>`;
  },
  exercises() {
    return head('Exercises', `<button class="btn small" data-a="newEx">${icon('plus')}New</button>`, false) + finder();
  },
  exercise(n, tab = 'how') { return head(esc(n), ib('exMenu', 'ellipsis', 'Exercise options', `data-n="${esc(n)}"`)) + exBody(n, tab); },
  progress() {
    if (!S.sessions.length) return head('Progress', '', false) + '<p class="empty">Your charts start after your first workout.</p>' + bodySection();
    const m = L.monday(), weeks = [...Array(12)].map((_, i) => { const d = new Date(m); d.setDate(d.getDate() - 7 * (11 - i)); return d; });
    const count = weeks.map((d, i) => { const e = weeks[i + 1] || new Date(9e14); return S.sessions.filter(s => { const t = L.parse(s.start); return t >= d && t < e; }).length; });
    const from = new Date(m); from.setDate(from.getDate() - 7 * (musW - 1));
    const mus = {}; for (const s of S.sessions) if (L.parse(s.start) >= from) for (const e of s.ex) if (typeOf(e.n) !== 'c' && !ex(e.n).st) for (const p of ex(e.n).p) mus[p] = (mus[p] || 0) + L.working(e.sets).length;
    const rows = MUSCLES.map(k => [k, (mus[k] || 0) / musW]).filter(r => r[1] || ['chest', 'shoulders', 'lats', 'quads', 'hamstrings', 'calves'].includes(r[0])).sort((a, b) => b[1] - a[1]), top = Math.max(1, ...rows.map(r => r[1]));
    const top3 = S.sessions.slice(-40).flatMap(s => s.ex.map(e => e.n)).filter(n => typeOf(n) === 'w').reduce((o, n) => (o[n] = (o[n] || 0) + 1, o), {});
    return head('Progress', '', false) + `<h2>Workouts each week</h2><div class="chart" data-bars='${JSON.stringify(count.map((c, i) => [c, weeks[i].toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })]))}'></div>
      <section class="b"><h2>Sets per muscle</h2><div class="seg" role="group" aria-label="Period">${[[1, 'This week'], [4, '4-week average']].map(([v, l]) => `<button data-a="musW" data-v="${v}" aria-pressed="${musW === v}">${l}</button>`).join('')}</div>
      ${rows.map(([k, v]) => `<div class="hb"><span>${cap(k)}</span><i style="width:${v / top * 100}%"></i><b>${fmt(Math.round(v * 10) / 10)}</b></div>`).join('')}<p class="dim sm" style="margin-top:8px">Counts working sets for the main muscles of each exercise. Stretches and cardio are left out.</p></section>
      <section class="b"><h2>Strength</h2>${Object.entries(top3).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([n]) => { const h = L.history(S.sessions, n), b = L.bests(h.flatMap(x => x.sets), 'w'); return `<button class="item" data-a="exInfo" data-n="${esc(n)}" data-t="charts"><span class="grow"><b>${esc(n)}</b><span class="dim sm num">Best ${kg(n, b.w)}</span></span>${icon('chevron-right')}</button>`; }).join('')}</section>` + bodySection();
  },
  settings() {
    const sw = (k, l, d, on) => `<label class="sw"><span>${l}${d ? `<br><span class="dim sm">${d}</span>` : ''}</span><input type="checkbox" data-cfg="${k}" ${on ? 'checked' : ''}></label>`;
    return head('Settings') + `<label class="sw"><span>Appearance</span><select data-cfg="theme">${[['', 'Match phone'], ['light', 'Light'], ['dark', 'Dark']].map(([v, l]) => `<option value="${v}" ${cfg('theme', '') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label class="sw"><span>Rest between sets</span><select data-cfg="rest">${[0, 60, 90, 120, 150, 180, 240].map(v => `<option value="${v}" ${+cfg('rest', 120) === v ? 'selected' : ''}>${v ? clock(v) : 'No timer'}</option>`).join('')}</select></label>
      ${sw('sound', 'Sound when rest ends', 'Plays while the app is open on screen.', cfg('sound', true))}${sw('awake', 'Keep the screen on during a workout', '', cfg('awake', true))}
      <section class="b"><h2>This week's sessions</h2>${S.routines.map(r => `<label class="sw"><span>${esc(r.name)}</span><input type="checkbox" data-week="${r.id}" ${S.week.includes(r.id) ? 'checked' : ''}></label>`).join('') || '<p class="dim">Make a routine first, then choose which ones belong in your week.</p>'}</section>
      <section class="b"><h2>Your data</h2><p class="dim sm" style="margin-bottom:10px">Everything is stored on this phone. Save a backup now and then so you can't lose it.</p>
      <div class="stack"><button class="btn full" data-a="backup">${icon('download')}Save a backup</button><button class="btn full" data-a="csv">${icon('download')}Export workouts for coaching (CSV)</button><button class="btn full" data-a="import">${icon('upload')}Bring in a backup or Strong export</button></div>
      <p class="dim sm num" style="margin-top:12px">${S.sessions.length} workouts, ${S.sessions.reduce((a, s) => a + s.ex.reduce((b, e) => b + e.sets.length, 0), 0).toLocaleString('en-GB')} sets${cfg('backed') ? `. Last backup ${date(cfg('backed'), { day: 'numeric', month: 'long' })}` : ''}</p></section>
      <p class="dim sm" style="margin-top:32px">Exercise steps come from Free Exercise DB (public domain). The muscle map is by Hicham Elabbassi (MIT licence). Videos belong to their YouTube creators.</p>`;
  }
};
const AFTER = { progress: draw, exercise: draw };
const unsaved = () => S.sessions.filter(s => !s.id.startsWith('i') && s.start > cfg('backed', '')).length;
let histN = 40, musW = 4, calM = null;
const sum = e => { const k = L.working(e.sets), s = k[0] || {}; return `${k.length} × ${s.s && !s.r ? clock(s.s) : `${s.r || 0} reps`}${s.w ? `, ${kg(e.n, s.w)}` : ''}`; };
const label = (sets, j) => sets[j].t && sets[j].t !== 'N' ? { W: 'Warm-up', D: 'Drop set', F: 'To failure' }[sets[j].t] : `Set ${sets.slice(0, j + 1).filter(s => !s.t || s.t === 'N').length}`;
const sessionPRs = s => { const prev = S.sessions.filter(x => x.start < s.start); return s.ex.map(e => L.records(e.sets, prev.flatMap(x => x.ex.filter(y => y.n === e.n).flatMap(y => y.sets)), typeOf(e.n))); };
function calendar() {
  const now = new Date(), m = calM || (calM = new Date(now.getFullYear(), now.getMonth(), 1)), y = m.getFullYear(), k = m.getMonth(), days = new Date(y, k + 1, 0).getDate(), lead = (m.getDay() + 6) % 7, on = {};
  for (const s of S.sessions) if (s.start.startsWith(`${y}-${L.pad(k + 1)}`)) on[+s.start.slice(8, 10)] = s.id;
  return `<div class="row"><h2 class="grow">${m.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</h2>${ib('cal', 'chevron-left', 'Previous month', 'data-v="-1"')}${ib('cal', 'chevron-right', 'Next month', 'data-v="1"')}</div><div class="cal">${'MTWTFSS'.split('').map(d => `<span class="sm">${d}</span>`).join('')}${'<i></i>'.repeat(lead)}${[...Array(days)].map((_, i) => { const d = i + 1, t = d === now.getDate() && k === now.getMonth() && y === now.getFullYear() ? 'now' : ''; return on[d] ? `<button class="${t}" data-a="go" data-v="session" data-id="${on[d]}" aria-label="Workout on ${d}">${d}</button>` : `<span class="${t}">${d}</span>`; }).join('')}</div>`;
}
function bodySection() {
  const b = S.body, w = b.filter(x => x.w), a = b.filter(x => x.waist);
  return `<section class="b"><h2>Body<button class="btn small" data-a="addBody">${icon('plus')}Add</button></h2>${w.length > 1 ? `<div class="chart" data-line='${JSON.stringify(w.map(x => [x.d, x.w]))}' data-u=" kg"></div>` : ''}${b.slice(-5).reverse().map(x => `<div class="line num"><span class="dim">${date(x.d, { day: 'numeric', month: 'short', year: 'numeric' })}</span><b>${[x.w && `${fmt(x.w)} kg`, x.waist && `waist ${fmt(x.waist)} cm`].filter(Boolean).join(', ')}</b></div>`).join('') || '<p class="empty">Add your weight and waist to follow them over time.</p>'}</section>`;
}

/* finding exercises */
let F = { q: '', m: '', g: '' }, picking = null, listN = 60;
const counts = () => { const c = {}; for (const s of S.sessions) for (const e of s.ex) c[e.n] = (c[e.n] || 0) + 1; return c; };
function finder() {
  return `<div class="search">${icon('search')}<input id="q" class="field" type="search" placeholder="Search ${LIB.length + S.custom.length} exercises" value="${esc(F.q)}" autocomplete="off" autocapitalize="off" aria-label="Search exercises"></div>
  <div class="chips"><button class="chip" data-a="filter" data-k="m" aria-pressed="${!!F.m}">${F.m ? cap(F.m) : 'Any muscle'}</button><button class="chip" data-a="filter" data-k="g" aria-pressed="${!!F.g}">${F.g || 'Any equipment'}</button>${F.m || F.g ? '<button class="chip" data-a="unfilter">Clear</button>' : ''}</div><div id="list">${list()}</div>`;
}
function list() {
  const c = counts(), w = F.q.toLowerCase().split(/\s+/).filter(Boolean);
  const r = [...byName.values()].filter(e => !e.gone && (!F.m || e.p.includes(F.m) || e.s.includes(F.m)) && (!F.g || e.eq === F.g) && w.every(x => (e.n + ' ' + e.eq + ' ' + e.p.join(' ')).toLowerCase().replace(/-/g, ' ').includes(x.replace(/-/g, ' '))));
  const starts = n => !!F.q && n.toLowerCase().startsWith(F.q.trim().toLowerCase());
  r.sort((a, b) => (c[b.n] || 0) - (c[a.n] || 0) || !!video(b.n) - !!video(a.n) || starts(b.n) - starts(a.n) || (F.q ? a.n.length - b.n.length : 0) || a.n.localeCompare(b.n));
  if (!r.length) return `<p class="empty">Nothing matches. Try fewer words, clear the filters, or add your own exercise.</p><button class="btn full" data-a="newEx">${icon('plus')}Add an exercise</button>`;
  return r.slice(0, listN).map(e => `<button class="item" data-a="${picking ? 'pick' : 'exInfo'}" data-n="${esc(e.n)}"><span class="grow"><b>${esc(e.n)}</b><span class="dim sm">${cap(e.p.join(', ') || e.eq)}${c[e.n] ? `, done ${c[e.n]} time${c[e.n] > 1 ? 's' : ''}` : ''}</span></span>${picking ? icon('plus') : video(e.n) ? `<span class="acc" aria-label="Has a video">${icon('play')}</span>` : icon('chevron-right')}</button>`).join('') + (r.length > listN ? `<button class="btn full" style="margin-top:16px" data-a="moreList">Show more of ${r.length}</button>` : '');
}
function muscleMap(e) {
  const P = new Set(e.p.map(m => SLUG[m] || m)), Q = new Set(e.s.map(m => SLUG[m] || m));
  const side = (a, x) => `<svg viewBox="${x} 90 724 1290" aria-hidden="true">${a.map(([k, d]) => `<path class="${P.has(k) ? 'p' : Q.has(k) ? 's' : ['hair', 'head', 'hands', 'feet', 'ankles', 'knees'].includes(k) ? 'x' : ''}" d="${d}"/>`).join('')}</svg>`;
  return `<div class="map">${side(BODY.front, 0)}${side(BODY.back, 724)}</div><p class="key"><span>${cap(e.p.join(', ') || 'Whole body')}</span>${e.s.length ? `<span class="s">${cap(e.s.join(', '))}</span>` : ''}</p>`;
}
function exBody(n, tab, inSheet) {
  const e = ex(n), h = L.history(S.sessions, n), t = typeOf(n);
  let o = `<div class="seg" role="group" aria-label="${esc(n)}">${[['how', 'How to'], ['past', 'History'], ['charts', 'Progress']].map(([k, l]) => `<button data-a="exTab" data-n="${esc(n)}" data-t="${k}" ${inSheet ? 'data-sheet' : ''} aria-pressed="${k === tab}">${l}</button>`).join('')}</div>`;
  if (tab === 'how') {
    const v = video(n), q = encodeURIComponent(n.replace(/[()]/g, '') + ' proper form');
    o += v ? `<button class="vid" data-a="play" data-v="${esc(v)}" aria-label="Play the form video"><img src="https://i.ytimg.com/vi/${esc(v)}/hqdefault.jpg" alt="" loading="lazy"><span class="pl">${icon('play')}</span></button><p class="dim sm" style="margin-top:8px">${v === e.v && e.ch ? `By ${esc(e.ch)}` : 'Your choice'}</p><div class="row" style="gap:20px;margin-bottom:12px"><a class="btn small" style="background:none;padding:0" href="https://www.youtube.com/watch?v=${esc(v)}" target="_blank" rel="noopener">Open in YouTube</a><button class="btn small" style="background:none;padding:0" data-a="swap" data-n="${esc(n)}">Swap video</button></div>`
      : `<div class="tip"><b>No video picked yet</b>\nFind one you like on YouTube, copy its link, then add it here.</div><div class="row" style="margin:10px 0 20px"><a class="btn small grow" href="https://www.youtube.com/results?search_query=${q}" target="_blank" rel="noopener">${icon('search')}Find on YouTube</a><button class="btn small grow" data-a="swap" data-n="${esc(n)}">${icon('plus')}Add link</button></div>`;
    o += muscleMap(e) + (e.d.length ? `<section class="b"><h2>Steps</h2><ol class="steps">${e.d.map(x => `<li><span>${esc(x)}</span></li>`).join('')}</ol></section>` : '');
  } else if (!h.length) o += '<p class="empty">You haven\'t logged this one yet. Your sets and progress will show here once you do.</p>';
  else if (tab === 'past') o += h.slice().reverse().slice(0, 30).map(({ s, sets, note }) => `<button class="item" data-a="go" data-v="session" data-id="${s.id}" style="align-items:start"><span class="grow"><b>${date(s.start, { day: 'numeric', month: 'long', year: 'numeric' })}</b><span class="dim sm">${esc(s.name)}</span>${note ? `<span class="sm">${esc(note)}</span>` : ''}</span><span class="num" style="text-align:right">${sets.map(x => (x.t === 'W' ? '<span class="dim">' : '<span>') + brief(n, x) + '</span><br>').join('')}</span></button>`).join('') + (h.length > 30 ? `<p class="dim sm" style="padding:12px 0">Showing the last 30 of ${h.length}.</p>` : '');
  else {
    const all = h.flatMap(x => x.sets), b = L.bests(all, t), M = { w: [...(unit(n) === 'kg' ? [['rm', 'Estimated 1RM', ' kg']] : []), ['w', 'Heaviest set', ' kg']], b: [['reps', 'Most reps', ''], ['w', 'Added weight', ' kg']], a: [['help', 'Assistance', ' kg']], t: [['s', 'Longest time', ' s']], c: [['km', 'Distance', ' km']] }[t], line = k => h.map(({ s, sets }) => [s.start.slice(0, 10), round1(shown(k === 'rm' || k === 'w' ? n : '', L.bests(sets, t)[k]))]).filter(x => x[1] || (k === 'help' && x[1] === 0));
    o += M.map(([k, l, u]) => { const p = line(k); return p.length > 1 ? `<section class="b" style="margin-top:20px"><h2>${l}</h2><div class="chart" data-line='${JSON.stringify(p)}' data-u="${u === ' kg' ? (t === 'w' ? ' ' + unit(n) + (pair(n) ? ' each' : '') : u) : u}"></div></section>` : ''; }).join('');
    const recs = t === 'w' ? [['Heaviest weight', kg(n, b.w)], unit(n) === 'kg' && ['Best estimated 1RM', kg(n, Math.round(b.rm * 5) / 5)], ['Best set volume', `${fmt(b.vol)} ${unit(n)}`]] : t === 'b' ? [['Most bodyweight reps', b.reps], b.w && ['Most added weight', `${fmt(b.w)} kg`]] : t === 'a' ? [['Least assistance', `${fmt(b.help)} kg`]] : t === 't' ? [['Longest time', clock(b.s)]] : [['Longest distance', `${fmt(b.km)} km`], ['Longest time', clock(b.s)]];
    o += `<section class="b"><h2>Records</h2>${[...recs.filter(Boolean), ['Times done', h.length]].map(([l, v]) => `<div class="line num"><span>${l}</span><b>${v}</b></div>`).join('')}</section>`;
  }
  return o;
}

const round1 = v => v && Math.round(v * 10) / 10;

/* charts: one series each, so no legend; drag or hover to read a value */
function draw() {
  for (const el of document.querySelectorAll('.chart[data-line]')) line(el);
  for (const el of document.querySelectorAll('.chart[data-bars]')) bars(el);
}
function scale(a, b) { if (a === b) { a -= 1; b += 1; } const raw = (b - a) / 3, m = 10 ** Math.floor(Math.log10(raw)), st = [1, 2, 2.5, 5, 10].map(x => x * m).find(x => x >= raw), lo = Math.max(0, Math.floor(a / st) * st), t = []; for (let v = lo; v < b + st; v += st) t.push(Math.round(v * 1000) / 1000); return t; }
function line(el) {
  const d = JSON.parse(el.dataset.line), u = el.dataset.u, W = el.clientWidth || 340, H = 170, l = 40, r = 10, b = 24, X = d.map(p => +L.parse(p[0])), t = scale(Math.min(...d.map(p => p[1])), Math.max(...d.map(p => p[1])));
  const x = v => l + (v - X[0]) / (X.at(-1) - X[0] || 1) * (W - l - r), y = v => 8 + (t.at(-1) - v) / (t.at(-1) - t[0]) * (H - 8 - b), f = s => date(s, { month: 'short', year: 'numeric' });
  el.innerHTML = `<div class="read"></div><svg height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="From ${fmt(d[0][1])}${u} to ${fmt(d.at(-1)[1])}${u}">${t.map(v => `<line x1="${l}" x2="${W - r}" y1="${y(v)}" y2="${y(v)}" stroke="var(--line)"/><text x="${l - 8}" y="${y(v) + 4}" text-anchor="end">${fmt(v)}</text>`).join('')}<text x="${l}" y="${H - 4}">${f(d[0][0])}</text><text x="${W - r}" y="${H - 4}" text-anchor="end">${f(d.at(-1)[0])}</text><path d="M${d.map((p, i) => `${x(X[i]).toFixed(1)},${y(p[1]).toFixed(1)}`).join('L')}" fill="none" stroke="var(--acc)" stroke-width="2" stroke-linejoin="round"/><line class="ch" y1="8" y2="${H - b}" stroke="var(--dim)" opacity="0"/><circle r="5" fill="var(--acc)" stroke="var(--bg)" stroke-width="2"/></svg>`;
  const at = (i, c) => { $('.read', el).textContent = `${fmt(d[i][1])}${u}, ${date(d[i][0], { day: 'numeric', month: 'short', year: 'numeric' })}`; const k = $('circle', el), h = $('.ch', el); k.setAttribute('cx', x(X[i])); k.setAttribute('cy', y(d[i][1])); h.setAttribute('x1', x(X[i])); h.setAttribute('x2', x(X[i])); h.setAttribute('opacity', c ? 1 : 0); };
  at(d.length - 1);
  el.onpointermove = el.onpointerdown = e => { const px = e.clientX - el.getBoundingClientRect().left; let n = 0; X.forEach((v, i) => { if (Math.abs(x(v) - px) < Math.abs(x(X[n]) - px)) n = i; }); at(n, 1); };
  el.onpointerleave = () => at(d.length - 1);
}
function bars(el) {
  const d = JSON.parse(el.dataset.bars), W = el.clientWidth || 340, H = 130, b = 24, m = Math.max(4, ...d.map(x => x[0])), s = W / d.length, bw = Math.min(24, s - 6);
  el.innerHTML = `<div class="read"></div><svg height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Workouts in each of the last 12 weeks: ${d.map(x => x[0]).join(', ')}">${d.map(([v], i) => { const h = v / m * (H - b - 20), X = i * s + (s - bw) / 2, q = Math.min(4, h); return `${v ? `<path d="M${X} ${H - b}v${-(h - q)}q0 ${-q} ${q} ${-q}h${bw - 2 * q}q${q} 0 ${q} ${q}v${h - q}z" fill="var(--acc)"/>` : ''}<text x="${X + bw / 2}" y="${H - b - h - 6}" text-anchor="middle">${v}</text>`; }).join('')}<line x1="0" x2="${W}" y1="${H - b}" y2="${H - b}" stroke="var(--line)"/><text x="0" y="${H - 5}">${d[0][1]}</text><text x="${W}" y="${H - 5}" text-anchor="end">This week</text></svg>`;
  const at = i => $('.read', el).textContent = i < 0 ? `${d.at(-1)[0]} this week` : `${d[i][0]} in the week of ${d[i][1]}`; at(-1);
  el.onpointermove = el.onpointerdown = e => at(Math.max(0, Math.min(d.length - 1, Math.floor((e.clientX - el.getBoundingClientRect().left) / s)))); el.onpointerleave = () => at(-1);
}
let rsz; addEventListener('resize', () => { clearTimeout(rsz); rsz = setTimeout(draw, 150); });

/* the live workout. S.draft is the only copy, and it is saved on every change. Editing a routine or an old workout uses the same screen. */
const D = () => S.draft;
const keep = () => save('draft');
const newSet = s => ({ ...(s?.t && s.t !== 'N' ? { t: s.t } : {}) });
function fresh(n, plan) {
  const past = L.working(lastSets(n)), p = plan?.sets || (past.length ? past : [{}, {}, {}]);
  return { n, note: plan?.note || '', ...(plan?.ss ? { ss: plan.ss } : {}), ...(plan?.rest != null ? { rest: plan.rest } : {}), sets: p.map(s => ({ ...newSet(s), aim: { w: s.w, r: s.r, s: s.s, km: s.km } })) };
}
function start(d) {
  if (S.draft) return openSheet('A workout is already open', `<p>Finish or discard “${esc(S.draft.name)}” before starting another.</p><button class="btn go full" style="margin-top:16px" data-a="resume">Go to it</button>`);
  S.draft = { id: L.uid(), start: L.localISO(), t0: Date.now(), note: '', ex: [], ...d }; keep(); S.draft && showLive();
}
function showLive() { closeSheet(); live.hidden = false; document.body.style.overflow = 'hidden'; paintLive(); paint(); live.scrollTop = 0; wake(); }
function hideLive() { stopHold(); live.hidden = true; document.body.style.overflow = ''; paint(); }
const mode = () => D()?.mode || 'live';
function paintLive() {
  const d = D(); if (!d) return hideLive(); const y = live.scrollTop, m = mode();
  live.innerHTML = `<div class="live-in"><div class="live-top">${m === 'live' ? ib('shrink', 'chevron-down', 'Minimise workout') + `<b class="grow num" data-clock></b>${ib('restNow', 'timer', 'Start rest timer')}` : `<button class="btn small" style="background:none" data-a="discard">Cancel</button><span class="grow"></span>`}<button class="btn go small" data-a="finish">${m === 'live' ? 'Finish' : 'Save'}</button></div>
  <input class="live-name" data-f="name" value="${esc(d.name)}" aria-label="Name" autocomplete="off"><textarea class="note" data-f="note" rows="1" placeholder="${m === 'routine' ? 'Notes for this routine' : 'Workout notes'}" aria-label="Notes">${esc(d.note)}</textarea>
  ${m === 'edit' ? `<div class="row" style="align-items:end"><label class="f grow">Date and time<input class="field" type="datetime-local" data-f="start" value="${d.start}"></label><label class="f" style="width:110px">Minutes<input class="field" inputmode="numeric" data-f="min" value="${fmt(d.min)}"></label></div>` : ''}
  ${d.ex.map(exCard).join('')}<button class="btn full" style="margin-top:28px" data-a="addEx">${icon('plus')}Add exercises</button>${m === 'live' ? '<button class="btn full bad" style="margin-top:10px;background:none" data-a="discard">Discard workout</button>' : ''}</div>`;
  live.scrollTop = y; tick();
}
function exCard(e, i) {
  const c = cols(e.n), m = mode(), timed = m === 'live' && typeOf(e.n) === 't', one = c.length > 1 ? '' : timed ? 'one timed' : 'one', prev = m === 'live' ? L.working(lastSets(e.n)) : []; let k = 0;
  return `<div class="ex" data-i="${i}">${e.ss ? `<span class="ss">Superset ${e.ss}</span>` : ''}<div class="ex-h"><button data-a="exSheet">${esc(e.n)}</button>${ib('cardMenu', 'ellipsis', `Options for ${esc(e.n)}`)}</div>${e.note || e.noting ? `<textarea class="note tip" rows="1" data-f="exnote" aria-label="Exercise note" placeholder="Note">${esc(e.note)}</textarea>` : ''}
  <div class="sets"><div class="set-h ${one}"><span>Set</span><span>${m === 'live' ? 'Last time' : ''}</span>${c.map(x => `<span>${x[1]}</span>`).join('')}${timed ? '<span></span>' : ''}<span></span></div>
  ${e.sets.map((s, j) => { const t = s.t || 'N', p = t === 'N' ? prev[k] : null; if (t === 'N') k++; return `<div class="set ${one} ${s.done ? 'done' : ''}" data-j="${j}"><button class="k ${t}" data-a="setMenu" aria-label="${label(e.sets, j)}, options">${t === 'N' ? k : t}</button><span class="prev">${p ? brief(e.n, p) : m === 'live' ? '–' : s.rpe ? `RPE ${s.rpe}` : ''}</span>${c.map(([f, l]) => `<input data-f="${f}" inputmode="${f === 's' ? 'text' : 'decimal'}" enterkeyhint="done" autocomplete="off" aria-label="${l}, ${label(e.sets, j)}" value="${show(e.n, f, s[f])}" placeholder="${show(e.n, f, s.aim?.[f])}">`).join('')}${timed ? `<button class="hd" data-a="hold" aria-label="Time ${label(e.sets, j)}">${s.done ? '' : icon('play')}</button>` : ''}${m === 'live' ? `<button class="ck" data-a="tick" aria-pressed="${!!s.done}" aria-label="${label(e.sets, j)} done">${icon('check')}</button>` : `<button class="ck" data-a="delSet" aria-label="Remove ${label(e.sets, j)}">${icon('minus')}</button>`}</div>`; }).join('')}</div>
  <button class="add" data-a="addSet">Add set</button></div>`;
}
const show = (n, f, v) => v == null || v === '' ? '' : f === 's' ? clock(v) : fmt(f === 'w' ? shown(n, v) : v);
live.addEventListener('input', e => {
  const f = e.target.dataset.f, d = D(); if (!f || !d) return; const c = e.target.closest('.ex'), row = e.target.closest('.set');
  if (row) { const x = d.ex[c.dataset.i], s = x.sets[row.dataset.j], v = f === 's' ? L.readClock(e.target.value) : num(e.target.value); if (v == null) delete s[f]; else s[f] = f === 'w' && pair(x.n) ? v * 2 : v; }
  else if (f === 'exnote') d.ex[c.dataset.i].note = e.target.value; else if (f === 'min') d.min = num(e.target.value); else d[f] = e.target.value;
  keep();
});
live.addEventListener('focusin', e => { if (e.target.closest('.set') && e.target.matches('input')) e.target.select(); });
live.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.matches('input')) e.target.blur(); });
function doTick(i, j) {
  const e = D().ex[i], s = e.sets[j], c = cols(e.n);
  if (s.done) { s.done = false; keep(); return paintLive(); }
  // a blank box takes the number shown in grey
  for (const [f] of c) if (s[f] == null && s.aim?.[f] != null) s[f] = s.aim[f];
  if (hold?.s === s) stopHold();
  const need = c.at(-1)[0] === 'r' ? 'r' : c.length > 1 ? (s.km ? 'km' : 's') : 's';
  if (!s[need]) { toast(need === 'r' ? 'Enter your reps first.' : 'Enter a time or distance first.'); keep(); return paintLive(); }
  s.done = true;
  const nx = e.sets[j + 1]; if (nx && !nx.done && (nx.t || 'N') === (s.t || 'N')) nx.aim = { ...nx.aim, ...(s.w != null && nx.aim?.w == null ? { w: s.w } : {}) };
  keep(); paintLive();
  const group = e.ss ? D().ex.map((x, k) => [x, k]).filter(([x]) => x.ss === e.ss) : [];
  const nextUp = group.length && group.at(-1)[1] !== i; if (nextUp) return live.querySelector(`[data-i="${group[group.findIndex(g => g[1] === i) + 1][1]}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  const r = e.rest ?? exo(e.n).rest ?? +cfg('rest', 120); if (r && s.t !== 'W') startRest(r);
}

/* clocks run from timestamps, so locking the phone never throws them off */
let rest = null, audio, lock;
const unmute = () => { try { audio ||= new (window.AudioContext || window.webkitAudioContext)(); audio.resume(); } catch { } };
function startRest(sec) { rest = { end: Date.now() + sec * 1000, len: sec }; unmute(); DB.set('rest', rest); let el = $('#rest'); if (!el) { el = document.createElement('div'); el.id = 'rest'; el.setAttribute('aria-label', 'Rest timer'); document.body.append(el); } el.className = ''; el.innerHTML = `<i></i><button data-a="restAdd" data-v="-15">−15</button><b></b><button data-a="restAdd" data-v="15">+15</button><button data-a="restStop">Skip</button>`; tick(); }
function stopRest() { rest = null; DB.set('rest', null); $('#rest')?.remove(); }
/* timed holds: get ready, hold, and for one-sided stretches a pause to switch and a second hold. The set ticks itself at the end. */
let hold = null;
function startHold(i, j) {
  const e = D().ex[i], s = e.sets[j]; if (s.done) return; const len = s.s ?? s.aim?.s; if (!len) return toast('Enter a time first.');
  stopRest(); stopHold(); unmute(); let at = Date.now(); const two = ex(e.n).side, step = (l, sec, go) => ({ l, sec, go, end: at += sec * 1000 });
  hold = { s, at: 0, steps: [step('Get ready', 5), step(two ? 'First side' : 'Hold', len, 1), ...(two ? [step('Switch sides', 8), step('Second side', len, 1)] : [])] };
  const el = document.createElement('div'); el.id = 'hold'; el.setAttribute('role', 'timer'); el.setAttribute('aria-label', 'Hold timer');
  el.innerHTML = '<i></i><span aria-live="polite"></span><b></b><button data-a="holdStop">Stop</button>'; document.body.append(el); tick();
}
function stopHold() { hold = null; $('#hold')?.remove(); }
function tickHold() {
  if (!D()?.ex.some(e => e.sets.includes(hold.s)) || hold.s.done) return stopHold();
  const k = hold.steps.findIndex(x => x.end > Date.now());
  if (k < 0) { const s = hold.s, i = D().ex.findIndex(e => e.sets.includes(s)); stopHold(); beep(); return doTick(i, D().ex[i].sets.indexOf(s)); }
  if (k !== hold.at) { hold.at = k; beep(); }
  const x = hold.steps[k], left = (x.end - Date.now()) / 1000, el = $('#hold'), l = $('span', el);
  if (l.textContent !== x.l) l.textContent = x.l; el.className = x.go ? 'go' : ''; $('b', el).textContent = clock(Math.ceil(left)); $('i', el).style.width = left / x.sec * 100 + '%';
}
function tick() {
  if (hold) tickHold();
  const d = D(); if (d?.t0) for (const el of document.querySelectorAll('[data-clock]')) el.textContent = clock((Date.now() - d.t0) / 1000);
  const el = $('#rest'); if (!rest || !el) return; const left = (rest.end - Date.now()) / 1000;
  if (left <= 0) { if (!rest.rang) { rest.rang = 1; el.className = 'over'; el.innerHTML = '<b style="min-width:0">Go</b><button data-a="restStop">Dismiss</button>'; if (left > -5) beep(); setTimeout(() => rest?.rang && stopRest(), 8000); } return; }
  $('b', el).textContent = clock(Math.ceil(left)); $('i', el).style.width = left / rest.len * 100 + '%';
}
setInterval(tick, 500);
function beep() { navigator.vibrate?.([200, 100, 200]); if (!cfg('sound', true) || !audio) return; [0, .25, .5].forEach(t => { const o = audio.createOscillator(), g = audio.createGain(), at = audio.currentTime + t; o.frequency.value = 880; g.gain.setValueAtTime(.25, at); g.gain.exponentialRampToValueAtTime(.001, at + .18); o.connect(g).connect(audio.destination); o.start(at); o.stop(at + .2); }); }
async function wake() { if (cfg('awake', true) && !live.hidden && mode() === 'live') try { lock = await navigator.wakeLock?.request('screen'); } catch { } }
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') { tick(); wake(); } });

function finish() {
  stopHold();
  const d = D();
  if (mode() === 'routine') {
    if (!d.name.trim()) return toast('Give the routine a name.'); if (!d.ex.length) return toast('Add at least one exercise.');
    const old = S.routines.find(r => r.id === d.rid), r = { ...old, id: d.rid || L.uid(), name: d.name.trim(), note: d.note, ex: d.ex.map(e => ({ ...clean(e), sets: e.sets.map(strip) })) };
    if (old) S.routines[S.routines.indexOf(old)] = r; else { S.routines.push(r); }
    S.draft = null; save('routines', 'draft'); hideLive(); return toast('Routine saved.');
  }
  if (mode() === 'edit') {
    const s = S.sessions.find(x => x.id === d.id); Object.assign(s, { name: d.name.trim() || 'Workout', note: d.note, start: d.start || s.start, min: d.min, ex: d.ex.map(e => ({ ...clean(e), sets: e.sets.map(strip) })).filter(e => e.sets.length) });
    sortS(); S.draft = null; save('sessions', 'draft'); hideLive(); return toast('Workout updated.');
  }
  const n = d.ex.flatMap(e => e.sets), done = n.filter(s => s.done).length;
  if (!done) return toast('Tick at least one set first, or discard the workout.');
  if (done < n.length) return openSheet('Finish workout?', `<p>${n.length - done} set${n.length - done > 1 ? 's aren\'t' : ' isn\'t'} ticked and will be left out.</p><div class="stack" style="margin-top:16px"><button class="btn go full" data-a="finishNow">Finish</button><button class="btn full" data-a="tickAll">Tick them all and finish</button><button class="btn full" data-a="close">Keep going</button></div>`);
  finishNow();
}
const strip = s => { const o = {}; for (const k of ['t', 'w', 'r', 's', 'km', 'rpe']) if (s[k] != null && s[k] !== '' && s[k] !== 'N') o[k] = s[k]; return o; };
const clean = e => ({ n: e.n, note: e.note || '', ...(e.ss ? { ss: e.ss } : {}), ...(e.rest != null ? { rest: e.rest } : {}) });
const sortS = () => S.sessions.sort((a, b) => a.start.localeCompare(b.start));
function finishNow() {
  const d = D(), s = { id: d.id, start: d.start, min: Math.max(1, Math.round((Date.now() - d.t0) / 60000)), name: d.name.trim() || 'Workout', note: d.note, ...(d.rid ? { rid: d.rid } : {}), ex: d.ex.map(e => ({ ...clean(e), sets: e.sets.filter(x => x.done).map(strip) })).filter(e => e.sets.length) };
  if (s.min > 360) s.min = null;
  S.sessions.push(s); sortS(); S.draft = null; save('sessions', 'draft'); stopRest(); lock?.release?.(); lock = null; closeSheet(); stack = []; route = ['workout']; hideLive();
  const p = sessionPRs(s), w = L.weekState(S.week, S.routines, S.sessions), left = w.filter(x => !x.s).length, v = L.volume(s, typeOf), r = S.routines.find(x => x.id === s.rid);
  openSheet('Workout saved', `<p class="num">${esc(s.name)}: ${s.min ? `${s.min} min, ` : ''}${s.ex.reduce((a, e) => a + e.sets.length, 0)} sets${v ? `, ${Math.round(v).toLocaleString('en-GB')} kg lifted` : ''}.</p>
  ${p.some(x => x.length) ? `<section class="b" style="margin-top:20px"><h2>New records</h2>${s.ex.flatMap((e, i) => p[i].map(([l, val, k]) => `<div class="line num"><span><span class="pr">${icon('trophy')}</span> ${esc(e.n)}<br><span class="dim sm">${l}</span></span><b>${k === 'reps' ? val : k === 's' ? clock(val) : k === 'km' ? `${fmt(val)} km` : kg(e.n, k === 'rm' ? Math.round(val * 5) / 5 : val)}</b></div>`)).join('')}</section>` : ''}
  ${w.length ? `<p style="margin-top:16px">${left ? `${left} session${left > 1 ? 's' : ''} left this week, on any day you like.` : 'That is your whole week done.'}</p>` : ''}
  <div class="stack" style="margin-top:20px"><button class="btn go full" data-a="close">Done</button>${r ? `<button class="btn full" data-a="updateRoutine" data-id="${s.id}">Use today's sets as next time's targets</button>` : `<button class="btn full" data-a="saveAs" data-id="${s.id}">Save as a routine</button>`}</div>`);
}
const asRoutine = s => ({ id: L.uid(), name: s.name, note: '', ex: s.ex.map(e => ({ n: e.n, note: '', ...(e.ss ? { ss: e.ss } : {}), ...(e.rest != null ? { rest: e.rest } : {}), sets: e.sets.map(x => { const o = strip(x); delete o.rpe; return o; }) })) });
function edit(kind, src) {
  if (S.draft) return start({});
  S.draft = kind === 'routine' ? { mode: 'routine', rid: src?.id, name: src?.name || '', note: src?.note || '', ex: structuredClone(src?.ex || []) } : { mode: 'edit', ...structuredClone(src) }; keep(); showLive(); if (!src) $('.live-name').focus();
}

/* actions */
const card = el => +el.closest('.ex').dataset.i, rowOf = el => +el.closest('.set').dataset.j;
let ctx = {};
const A = {
  tab: e => { stack = []; route = [e.dataset.v]; histN = 40; listN = 60; calM = null; paint(); scrollTo(0, 0); },
  go: e => { closeSheet(); if (!live.hidden) hideLive(); go(e.dataset.v, ...(e.dataset.id ? [e.dataset.id] : [])); }, back, close: closeSheet,
  undo: () => { const u = undo; undo = null; $('#toast').classList.remove('on'); u?.(); },
  resume: showLive, shrink: hideLive, finish, finishNow, discard() {
    const m = mode(); if (m !== 'live') { S.draft = null; keep(); return hideLive(); }
    openSheet('Discard this workout?', `<p>Everything you logged in it will be lost.</p><div class="stack" style="margin-top:16px"><button class="btn full bad" data-a="discardNow">Discard workout</button><button class="btn full" data-a="close">Keep it</button></div>`);
  },
  discardNow() { const old = S.draft; S.draft = null; keep(); stopRest(); closeSheet(); hideLive(); toast('Workout discarded.', () => { S.draft = old; keep(); paint(); }); },
  tickAll() { for (const e of D().ex) for (const s of e.sets) if (!s.done) { for (const [f] of cols(e.n)) if (s[f] == null && s.aim?.[f] != null) s[f] = s.aim[f]; s.done = !!(s.r || s.s || s.km); } finishNow(); },
  empty: () => start({ name: ['Night', 'Morning', 'Afternoon', 'Evening'][Math.floor(new Date().getHours() / 6)] + ' workout' }),
  startRoutine: e => { const r = S.routines.find(x => x.id === e.dataset.id); start({ rid: r.id, name: r.name, plan: r.note, ex: r.ex.map(x => fresh(x.n, x)) }); },
  repeat: e => { const s = S.sessions.find(x => x.id === e.dataset.id); start({ rid: s.rid, name: s.name, ex: s.ex.map(x => fresh(x.n, { ...x, note: '' })) }); },
  newRoutine: () => edit('routine'), editRoutine: e => { closeSheet(); edit('routine', S.routines.find(r => r.id === e.dataset.id)); },
  routineMenu: e => { const id = e.dataset.id, d = `data-id="${id}"`, i = S.week.indexOf(id); openSheet('Routine', act('toggleWeek', i < 0 ? 'plus' : 'minus', i < 0 ? 'Add to my week' : 'Take out of my week', 0, d) + (i > 0 ? act('weekUp', 'arrow-up', 'Move earlier in the list', 0, d) : '') + act('editRoutine', 'pencil', 'Edit', 0, d) + act('dupRoutine', 'copy', 'Duplicate', 0, d) + act('delRoutine', 'trash-2', 'Delete routine', 1, d)); },
  toggleWeek: e => { toggleWeek(e.dataset.id); closeSheet(); paint(); }, weekUp: e => { const w = S.week, i = w.indexOf(e.dataset.id);[w[i - 1], w[i]] = [w[i], w[i - 1]]; save('week'); closeSheet(); back(); },
  dupRoutine: e => { const r = structuredClone(S.routines.find(x => x.id === e.dataset.id)); r.id = L.uid(); r.name += ' copy'; S.routines.push(r); save('routines'); closeSheet(); back(); toast('Routine copied.'); },
  delRoutine: e => { const o = [S.routines.slice(), S.week.slice()]; S.routines = S.routines.filter(r => r.id !== e.dataset.id); S.week = S.week.filter(x => x !== e.dataset.id); save('routines', 'week'); closeSheet(); back(); toast('Routine deleted.', () => { [S.routines, S.week] = o; save('routines', 'week'); paint(); }); },
  saveAs: e => { const r = asRoutine(S.sessions.find(x => x.id === e.dataset.id)); S.routines.push(r); save('routines'); closeSheet(); stack = []; route = ['routine', r.id]; paint(); toast('Saved as a routine.'); },
  updateRoutine: e => { const s = S.sessions.find(x => x.id === e.dataset.id), r = S.routines.find(x => x.id === s.rid); for (const x of s.ex) { const t = r.ex.find(y => y.n === x.n); if (t) t.sets = asRoutine({ ...s, ex: [x] }).ex[0].sets; } save('routines'); closeSheet(); paint(); toast('Targets updated for next time.'); },
  sessionMenu: e => { const d = `data-id="${e.dataset.id}"`; openSheet('Workout', act('editSession', 'pencil', 'Edit', 0, d) + act('saveAs', 'copy', 'Save as a routine', 0, d) + act('delSession', 'trash-2', 'Delete workout', 1, d)); },
  editSession: e => { closeSheet(); edit('edit', S.sessions.find(s => s.id === e.dataset.id)); },
  delSession: e => { const s = S.sessions.find(x => x.id === e.dataset.id); S.sessions = S.sessions.filter(x => x !== s); save('sessions'); closeSheet(); back(); toast('Workout deleted.', () => { S.sessions.push(s); sortS(); save('sessions'); paint(); }); },
  moreHist: () => { histN += 60; paint(); }, moreList: () => { listN += 100; $('#list').innerHTML = list(); }, cal: e => { calM = new Date(calM.getFullYear(), calM.getMonth() + +e.dataset.v, 1); paint(); }, musW: e => { musW = +e.dataset.v; paint(); },
  exInfo: e => go('exercise', e.dataset.n, e.dataset.t || 'how'),
  exTab: e => { if ('sheet' in e.dataset) { openSheet(esc(e.dataset.n), exBody(e.dataset.n, e.dataset.t, 1)); draw(); } else { route = ['exercise', e.dataset.n, e.dataset.t]; paint(); } },
  exSheet: e => { openSheet(esc(D().ex[card(e)].n), exBody(D().ex[card(e)].n, 'how', 1)); },
  play: e => { const f = document.createElement('div'); f.className = 'vid'; f.innerHTML = `<iframe src="https://www.youtube.com/embed/${encodeURIComponent(e.dataset.v)}?autoplay=1&playsinline=1&rel=0" title="Form video" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>`; e.replaceWith(f); },
  swap: e => { const n = e.dataset.n, own = 'v' in exo(n); openSheet('Choose a video', `<p style="margin-bottom:14px">Find one on YouTube, tap Share, copy the link, then paste it here.</p><a class="btn full" href="https://www.youtube.com/results?search_query=${encodeURIComponent(n.replace(/[()]/g, '') + ' proper form')}" target="_blank" rel="noopener">${icon('search')}Search YouTube for this exercise</a><label class="f" style="margin-top:18px">YouTube link<input id="vlink" class="field" inputmode="url" placeholder="https://youtu.be/…" autocomplete="off"></label><button class="btn go full" data-a="swapSave" data-n="${esc(n)}">Use this video</button>${own && ex(n).v ? `<button class="btn full" style="margin-top:10px" data-a="swapReset" data-n="${esc(n)}">Go back to the original</button>` : ''}`); },
  swapSave: e => { const v = L.youtubeId($('#vlink').value); if (!v) return toast('That isn\'t a YouTube video link. Copy it from the Share button.'); setExo(e.dataset.n, { v }); closeSheet(); paint(); toast('Video changed.'); },
  swapReset: e => { const o = { ...exo(e.dataset.n) }; delete o.v; S.exo[e.dataset.n] = o; save('exo'); closeSheet(); paint(); },
  exMenu: e => { const n = e.dataset.n, t = typeOf(n); openSheet(esc(n), (t === 'w' ? `<label class="sw"><span>Two weights, show one<br><span class="dim sm">You enter the weight of each dumbbell, and the total is counted.</span></span><input type="checkbox" data-exo="pair" data-n="${esc(n)}" ${pair(n) ? 'checked' : ''}></label><label class="sw"><span>Measured in</span><select data-exo="u" data-n="${esc(n)}">${['kg', 'level'].map(u => `<option ${unit(n) === u ? 'selected' : ''}>${u}</option>`).join('')}</select></label>` : '') + `<label class="sw"><span>Rest after each set</span><select data-exo="rest" data-n="${esc(n)}"><option value="">Same as Settings</option>${[60, 90, 120, 150, 180, 240, 300].map(v => `<option value="${v}" ${exo(n).rest === v ? 'selected' : ''}>${clock(v)}</option>`).join('')}</select></label>` + act('swap', 'play', 'Swap video', 0, `data-n="${esc(n)}"`) + (S.custom.some(c => c.n === n) ? act('delEx', 'trash-2', 'Delete exercise', 1, `data-n="${esc(n)}"`) : '')); },
  newEx: () => openSheet('New exercise', `<label class="f">Name<input id="nn" class="field" value="${esc(F.q)}" autocomplete="off"></label><label class="f">What you record<select id="nt" class="field"><option value="w">Weight and reps</option><option value="b">Bodyweight reps</option><option value="a">Assisted reps</option><option value="t">Time</option><option value="c">Distance and time</option></select></label><label class="f">Equipment<select id="ng" class="field">${GEAR.map(g => `<option>${g}</option>`).join('')}</select></label><label class="f">Main muscle<select id="nm" class="field">${MUSCLES.map(m => `<option value="${m}">${cap(m)}</option>`).join('')}</select></label><label class="f">YouTube link (optional)<input id="nv" class="field" inputmode="url" autocomplete="off"></label><button class="btn go full" data-a="newExSave">Add exercise</button>`),
  newExSave() { const n = $('#nn').value.trim(), v = $('#nv').value.trim(), id = v && L.youtubeId(v); if (!n) return toast('Give it a name.'); if (byName.has(n)) return toast('You already have an exercise with that name.'); if (v && !id) return toast('That isn\'t a YouTube video link.'); S.custom.push({ n, t: $('#nt').value, eq: $('#ng').value, p: [$('#nm').value], s: [], d: [], ...(id ? { v: id } : {}) }); reindex(); save('custom'); F = { q: '', m: '', g: '' }; const adding = D() && !live.hidden; closeSheet(); if (adding) { D().ex.push(fresh(n)); keep(); paintLive(); } else go('exercise', n); },
  delEx: e => { const n = e.dataset.n; if (S.sessions.some(s => s.ex.some(x => x.n === n)) || S.routines.some(r => r.ex.some(x => x.n === n))) return toast('It\'s used in a workout or routine, so it can\'t be deleted.'); S.custom = S.custom.filter(c => c.n !== n); reindex(); save('custom'); closeSheet(); back(); },
  filter: e => { const k = e.dataset.k, o = k === 'm' ? MUSCLES : GEAR; if (picking) { const p = picking; sheet.innerHTML = `<div class="sh"><div class="sh-top"><h2>${k === 'm' ? 'Muscle' : 'Equipment'}</h2></div>${o.map(x => `<button class="act" data-a="setFilter" data-k="${k}" data-v="${x}">${cap(x)}</button>`).join('')}</div>`; picking = p; sheet.scrollTop = 0; } else openSheet(k === 'm' ? 'Muscle' : 'Equipment', o.map(x => `<button class="act" data-a="setFilter" data-k="${k}" data-v="${x}">${cap(x)}</button>`).join('')); },
  setFilter: e => { F[e.dataset.k] = e.dataset.v; listN = 60; picking ? openPick(picking) : (closeSheet(), paint()); }, unfilter: () => { F.m = F.g = ''; picking ? openPick(picking) : paint(); },
  addEx: () => openPick({ add: 1 }),
  pick: e => { const n = e.dataset.n; if (picking.replace != null) { const o = D().ex[picking.replace]; D().ex[picking.replace] = { ...fresh(n), ...(o.ss ? { ss: o.ss } : {}) }; } else D().ex.push(fresh(n)); F = { q: '', m: '', g: '' }; keep(); closeSheet(); paintLive(); if (picking?.replace == null) live.querySelector('.ex:last-of-type')?.scrollIntoView({ block: 'center' }); },
  addSet: e => { const x = D().ex[card(e)], l = x.sets.at(-1) || {}; x.sets.push({ ...newSet(l.t === 'W' ? {} : l), aim: { w: l.w ?? l.aim?.w, r: l.r ?? l.aim?.r, s: l.s ?? l.aim?.s, km: l.km ?? l.aim?.km } }); keep(); paintLive(); },
  delSet: e => { D().ex[card(e)].sets.splice(rowOf(e), 1); keep(); paintLive(); }, tick: e => doTick(card(e), rowOf(e)),
  setMenu: e => { ctx = { i: card(e), j: rowOf(e) }; const s = D().ex[ctx.i].sets[ctx.j]; openSheet(label(D().ex[ctx.i].sets, ctx.j), [['N', 'Normal set'], ['W', 'Warm-up (not counted in totals)'], ['D', 'Drop set'], ['F', 'To failure']].map(([t, l]) => `<button class="act" data-a="setType" data-v="${t}"><span class="grow">${l}</span>${(s.t || 'N') === t ? `<span class="acc">${icon('check')}</span>` : ''}</button>`).join('') + (mode() !== 'routine' ? `<label class="sw"><span>Effort (RPE)<br><span class="dim sm">10 means no reps left, 8 means two left.</span></span><select data-rpe><option value="">Not set</option>${[6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10].map(v => `<option ${s.rpe === v ? 'selected' : ''}>${v}</option>`).join('')}</select></label>` : '') + act('dropSet', 'trash-2', 'Delete set', 1)); },
  setType: e => { const s = D().ex[ctx.i].sets[ctx.j]; if (e.dataset.v === 'N') delete s.t; else s.t = e.dataset.v; keep(); closeSheet(); paintLive(); },
  dropSet: () => { const a = D().ex[ctx.i].sets, s = a.splice(ctx.j, 1)[0], j = ctx.j; keep(); closeSheet(); paintLive(); toast('Set deleted.', () => { a.splice(j, 0, s); keep(); paintLive(); }); },
  cardMenu: e => { const i = card(e), x = D().ex[i], w = typeOf(x.n) === 'w' && unit(x.n) === 'kg'; ctx = { i }; openSheet(esc(x.n), (w ? act('warm', 'flame', 'Add warm-up sets') : '') + (w && ex(x.n).eq === 'Barbell' ? act('plates', 'calculator', 'Plate calculator') : '') + act('noteEx', 'sticky-note', x.note ? 'Edit note' : 'Add a note') + `<label class="sw"><span class="row">${icon('timer')}Rest after each set</span><select data-exrest><option value="">Usual</option>${[0, 60, 90, 120, 150, 180, 240, 300].map(v => `<option value="${v}" ${x.rest === v ? 'selected' : ''}>${v ? clock(v) : 'None'}</option>`).join('')}</select></label>` + (x.ss ? act('unSS', 'x', 'Leave superset') : i < D().ex.length - 1 ? act('mkSS', 'link-2', `Superset with ${esc(D().ex[i + 1].n)}`) : '') + act('swapEx', 'replace', 'Replace exercise') + (i ? act('moveEx', 'arrow-up', 'Move up', 0, 'data-v="-1"') : '') + (i < D().ex.length - 1 ? act('moveEx', 'arrow-down', 'Move down', 0, 'data-v="1"') : '') + act('rmEx', 'trash-2', 'Remove exercise', 1)); },
  warm: () => { const x = D().ex[ctx.i], s = L.working(x.sets)[0], w = s?.w ?? s?.aim?.w; closeSheet(); if (!w) return toast('Enter the weight of your first set, then add warm-ups.'); const k = L.warmups(w, ex(x.n).eq === 'Barbell' && w > 20 ? 20 : 0); x.sets = [...k.map(a => ({ t: 'W', aim: { w: a.w, r: a.r } })), ...x.sets.filter(a => a.t !== 'W' || a.done)]; keep(); paintLive(); },
  plates: () => { const x = D().ex[ctx.i], s = x.sets.find(a => !a.done && a.t !== 'W') || x.sets[0]; plateSheet(s?.w ?? s?.aim?.w ?? 60, cfg('barw', 20)); },
  noteEx: () => { const i = ctx.i; D().ex[i].noting = 1; closeSheet(); paintLive(); live.querySelector(`[data-i="${i}"] textarea`)?.focus(); },
  mkSS: () => { const a = D().ex, i = ctx.i, used = new Set(a.map(x => x.ss)), l = a[i + 1].ss || 'ABCDEFGH'.split('').find(c => !used.has(c)); a[i].ss = a[i + 1].ss = l; keep(); closeSheet(); paintLive(); },
  unSS: () => { const a = D().ex, l = a[ctx.i].ss; delete a[ctx.i].ss; const r = a.filter(x => x.ss === l); if (r.length === 1) delete r[0].ss; keep(); closeSheet(); paintLive(); },
  swapEx: () => { const i = ctx.i; openPick({ replace: i }); }, moveEx: e => { const a = D().ex, i = ctx.i, j = i + +e.dataset.v;[a[i], a[j]] = [a[j], a[i]]; keep(); closeSheet(); paintLive(); },
  rmEx: () => { const a = D().ex, i = ctx.i, x = a.splice(i, 1)[0]; keep(); closeSheet(); paintLive(); toast('Exercise removed.', () => { a.splice(i, 0, x); keep(); paintLive(); }); },
  restNow: () => startRest(+cfg('rest', 120) || 120), restAdd: e => { rest.end += e.dataset.v * 1000; rest.len = Math.max(rest.len, (rest.end - Date.now()) / 1000); DB.set('rest', rest); tick(); }, restStop: stopRest, holdStop: stopHold, hold: e => startHold(card(e), +e.closest('.set').dataset.j),
  addBody: () => openSheet('Add measurement', `<label class="f">Date<input id="bd" class="field" type="date" value="${L.localISO().slice(0, 10)}"></label><label class="f">Body weight (kg)<input id="bw" class="field" inputmode="decimal"></label><label class="f">Waist (cm)<input id="bc" class="field" inputmode="decimal"></label><button class="btn go full" data-a="saveBody">Save</button>`),
  saveBody() { const d = $('#bd').value, w = num($('#bw').value), waist = num($('#bc').value); if (!d || !(w || waist)) return toast('Enter a weight or a waist measurement.'); const o = S.body.find(b => b.d === d) || {}; S.body = [...S.body.filter(b => b.d !== d), { ...o, d, ...(w ? { w } : {}), ...(waist ? { waist } : {}) }].sort((a, b) => a.d.localeCompare(b.d)); save('body'); closeSheet(); paint(); },
  async backup() { const { draft, ...o } = S; if (await give(`reps-backup-${L.localISO().slice(0, 10)}.json`, JSON.stringify({ app: 'reps', v: 1, ...o }), 'application/json')) { S.cfg.backed = L.localISO(); save('cfg'); paint(); } },
  csv: () => give(`workouts-${L.localISO().slice(0, 10)}.csv`, L.toCSV(S.sessions), 'text/csv'),
  import() { const i = document.createElement('input'); i.type = 'file'; i.accept = '.json,.csv,application/json,text/csv'; i.onchange = () => i.files[0] && bring(i.files[0]); i.click(); },
  importNow() { const b = ctx.b; closeSheet(); if (b.sessions) { const have = new Map(S.sessions.map(s => [s.id, s])), key = new Set(S.sessions.map(s => s.start + s.name)); for (const s of b.sessions) if (!have.has(s.id) && !key.has(s.start + s.name)) S.sessions.push(s); sortS(); } if (b.app) { const add = (k, id) => { const h = new Set(S[k].map(x => x[id])); S[k].push(...(b[k] || []).filter(x => !h.has(x[id]))); }; add('routines', 'id'); add('custom', 'n'); add('body', 'd'); S.body.sort((x, y) => x.d.localeCompare(y.d)); S.exo = { ...b.exo, ...S.exo }; S.cfg = { ...b.cfg, ...S.cfg }; if (!S.week.length) S.week = b.week || []; } reindex(); save('sessions', 'routines', 'custom', 'body', 'exo', 'cfg', 'week'); theme(); paint(); toast(`Done. You now have ${S.sessions.length} workouts.`); }
};
const setExo = (n, o) => { S.exo[n] = { ...exo(n), ...o }; save('exo'); };
function toggleWeek(id) { const i = S.week.indexOf(id); i < 0 ? S.week.push(id) : S.week.splice(i, 1); save('week'); }
function openPick(p) { picking = p; const h = finder(); openSheet(p.replace != null ? 'Replace with' : 'Add exercise', `<button class="btn small" data-a="newEx" style="float:right;margin-top:-52px;margin-right:52px;position:relative;z-index:3">New</button>` + h); picking = p; }
function plateSheet(w, bar) { const p = L.plates(w, bar); openSheet('Plate calculator', `<div class="row"><label class="f grow">Total weight (kg)<input id="pw" class="field" inputmode="decimal" value="${fmt(w)}"></label><label class="f grow">Bar (kg)<input id="pb" class="field" inputmode="decimal" value="${fmt(bar)}"></label></div><div id="pout">${plateOut(p)}</div>`); }
const plateOut = p => p.under ? '<p>That is lighter than the bar.</p>' : `<div class="plates"><i></i>${p.out.map(x => `<b style="height:${44 + Math.sqrt(x) * 14}px">${x}</b>`).join('')}<i></i></div><p style="text-align:center">${p.out.length ? `Each side: ${p.out.join(' + ')} kg` : 'Just the bar'}${p.left ? `<br><span class="bad">${fmt(p.left)} kg a side can't be made with these plates</span>` : ''}</p>`;
async function give(name, text, type) {
  const f = new File([text], name, { type }); try { if (navigator.canShare?.({ files: [f] }) && matchMedia('(pointer:coarse)').matches) { await navigator.share({ files: [f] }); return true; } } catch (e) { if (e.name === 'AbortError') return false; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); return true;
}
async function bring(file) {
  try {
    const t = await file.text(), j = t.trim()[0] === '{' ? JSON.parse(t) : { sessions: L.fromCSV(t) }; if (j.app && j.app !== 'reps' || !Array.isArray(j.sessions) || j.sessions.some(s => !s.start || !Array.isArray(s.ex))) throw new Error('This isn\'t a workout backup or a Strong export.');
    if (!j.sessions.length) throw new Error('No workouts found in that file.'); ctx = { b: j }; const n = j.sessions.length, d = j.sessions.map(s => s.start).sort();
    openSheet('Bring these in?', `<p>${n} workout${n > 1 ? 's' : ''} from ${date(d[0], { month: 'long', year: 'numeric' })} to ${date(d.at(-1), { month: 'long', year: 'numeric' })}${j.routines?.length ? `, and ${j.routines.length} routines` : ''}. Anything you already have stays as it is, and duplicates are skipped.</p><button class="btn go full" style="margin-top:16px" data-a="importNow">Bring them in</button>`);
  } catch (e) { openSheet('That file didn\'t work', `<p>${esc(e instanceof SyntaxError ? 'The file is damaged or incomplete. Try exporting it again.' : e.message)}</p>`); }
}
document.addEventListener('click', e => { const b = e.target.closest('[data-a]'); if (b) A[b.dataset.a]?.(b); });
document.addEventListener('input', e => {
  if (e.target.id === 'q') { F.q = e.target.value; listN = 60; $('#list').innerHTML = list(); }
  if (e.target.id === 'pw' || e.target.id === 'pb') { $('#pout').innerHTML = plateOut(L.plates(num($('#pw').value) || 0, num($('#pb').value) || 0)); S.cfg.barw = num($('#pb').value) || 0; save('cfg'); }
});
document.addEventListener('change', e => {
  const t = e.target, d = t.dataset, v = t.type === 'checkbox' ? t.checked : t.value;
  if (d.cfg) { S.cfg[d.cfg] = d.cfg === 'rest' ? +v : v; save('cfg'); theme(); }
  if (d.week) { toggleWeek(d.week); }
  if (d.exo) { const o = { ...exo(d.n) }; if (v === '') delete o[d.exo]; else o[d.exo] = d.exo === 'rest' ? +v : v; S.exo[d.n] = o; save('exo'); paint(); }
  if ('rpe' in d) { const s = D().ex[ctx.i].sets[ctx.j]; if (v) s.rpe = +v; else delete s.rpe; keep(); }
  if ('exrest' in d) { const x = D().ex[ctx.i]; if (v === '') delete x.rest; else x.rest = +v; keep(); }
});
function theme() { const t = cfg('theme', ''); if (t) document.documentElement.dataset.theme = t; else delete document.documentElement.dataset.theme; }

async function boot() {
  [LIB, BODY] = await Promise.all(['exercises', 'body'].map(f => fetch(`data/${f}.json`).then(r => r.json())));
  for (const k in S) S[k] = await DB.get(k) ?? S[k];
  reindex(); theme(); paint(); if (S.draft) { live.hidden = false; showLive(); }
  const r = await DB.get('rest'); if (r?.end > Date.now()) startRest((r.end - Date.now()) / 1000);
  navigator.storage?.persist?.(); if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { });
}
boot().catch(e => { console.error(e); view.innerHTML = '<h1>The app couldn\'t open</h1><p style="margin-top:12px">Close it and open it again. If that doesn\'t help, turn off Private Browsing, because the app needs to store your workouts.</p>'; });
