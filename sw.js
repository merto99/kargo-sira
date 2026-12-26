/* Kargo Sırası — çevrimdışı kabuk. Sürüm değişince eski önbellek silinir. Google / harita karoları önbelleğe ALINMAZ (ağdan). */
const SURUM = 'kargo-sira-5';
const KABUK = ['./', 'index.html', 'cekirdek.js', 'uygulama.js', 'yol.json', 'sokak.json', 'acik.json', 'manifest.webmanifest',
    'kutuphane/leaflet.js', 'kutuphane/leaflet.css', 'simge-180.png', 'simge-192.png', 'simge-512.png'];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(SURUM).then((c) => c.addAll(KABUK)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => {
    e.waitUntil(caches.keys().then((k) => Promise.all(k.filter((x) => x !== SURUM).map((x) => caches.delete(x)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
    const u = new URL(e.request.url);
    if (e.request.method !== 'GET' || u.origin !== location.origin) return;   // Google, karolar: tarayıcının kendisi
    // önce ağ (yeni sürüm hemen gelsin), ağ yoksa önbellek
    e.respondWith(fetch(e.request).then((r) => { const k = r.clone(); caches.open(SURUM).then((c) => c.put(e.request, k)); return r; })
        .catch(() => caches.match(e.request).then((r) => r || caches.match('index.html'))));
});
