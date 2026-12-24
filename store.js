// Everything lives on the phone in IndexedDB, one value per key.
const open = new Promise((ok, no) => { const r = indexedDB.open('workouts', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
const run = async (mode, f) => { const db = await open; return new Promise((ok, no) => { const t = db.transaction('kv', mode), q = f(t.objectStore('kv')); t.oncomplete = () => ok(q.result); t.onerror = t.onabort = () => no(t.error); }); };
export const get = k => run('readonly', s => s.get(k));
export const set = (k, v) => run('readwrite', s => s.put(v, k));
export const setAll = o => run('readwrite', s => { let q; for (const k in o) q = s.put(o[k], k); return q; });
