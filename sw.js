/* Kargo Sırası — çevrimdışı kabuk. Sürüm değişince eski önbellek silinir. Google / harita karoları önbelleğe ALINMAZ (ağdan). */
const SURUM = 'kargo-sira-8';
const OKUYUCU = 'kargo-okuyucu-8';   // yazı okuyucunun dosyaları (~6 MB): sayfa sürümüyle birlikte yeniden inmesin; dosyalar değişince bu ad da artar
const KABUK = ['./', 'index.html', 'cekirdek.js', 'uygulama.js', 'okuyucu.js', 'yol.json', 'sokak.json', 'acik.json', 'manifest.webmanifest',
    'kutuphane/leaflet.js', 'kutuphane/leaflet.css', 'simge-180.png', 'simge-192.png', 'simge-512.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(SURUM).then((c) => c.addAll(KABUK)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
    e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== SURUM && x !== OKUYUCU).map((x) => caches.delete(x)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
    const u = new URL(e.request.url);
    if (e.request.method !== 'GET' || u.origin !== location.origin) return;   // Google, karolar: tarayıcının kendisi
    if (u.pathname.includes('/kutuphane/okuyucu/')) {
        e.respondWith(caches.open(OKUYUCU).then(async (c) => (await c.match(e.request)) || fetch(e.request).then((r) => { if (r.ok) c.put(e.request, r.clone()); return r; })));
        return;
    }
    // önce ağ (yeni sürüm hemen gelsin), ağ yoksa önbellek
    e.respondWith(fetch(e.request).then((r) => { const k = r.clone(); caches.open(SURUM).then((c) => c.put(e.request, k)); return r; })
        .catch(() => caches.match(e.request).then((r) => r || caches.match('index.html'))));
});
