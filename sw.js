// Works without signal: app files come from the cache, then refresh in the background.
const V = 'reps-2', FILES = ['./', 'index.html', 'style.css', 'app.js', 'logic.js', 'store.js', 'icons.js', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'fonts/figtree-latin-wght-normal.woff2', 'data/exercises.json', 'data/body.json'];
addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES)).then(() => skipWaiting())));
addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== V).map(x => caches.delete(x)))).then(() => clients.claim())));
addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(caches.open(V).then(async c => {
    const hit = await c.match(e.request, { ignoreSearch: true });
    const net = fetch(e.request).then(r => { if (r.ok) c.put(e.request, r.clone()); return r; });
    if (hit) { net.catch(() => {}); return hit; }
    return net.catch(() => e.request.mode === 'navigate' ? c.match('index.html') : Response.error());
  }));
});
