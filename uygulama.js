/* Kargo Sırası — uygulama (ekran · konumlama · kayıt). Çekirdek: cekirdek.js (window.KargoCekirdek).
   GİZLİLİK: kalıcı kayıtta (localStorage) alıcı adı / telefonu / ham etiket yazısı / barkod YOK. Ham yazı yalnız sayfa açıkken bellekte (düzeltme için).
   SIRA NUMARASI SABİT: sabah paketlerin üstüne yazılan numara gün içinde değişmez; "buradan yeniden sırala" yalnız GİDİŞ sırasını değiştirir.
   İKİ KABUK, TEK SAYFA: tarayıcıda (Ana Ekran) kendi başına; iPhone uygulamasında kamerayla okuma köprüden gelir (en altta "köprü"). */
(function () {
'use strict';
const K = window.KargoCekirdek;
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const KUTU = { g: [37.66, 37.95], b: [27.12, 27.47] };   // Kuşadası ilçesi (Davutlar / Güzelçamlı dahil)
const icinde = (lat, lng) => lat > KUTU.g[0] && lat < KUTU.g[1] && lng > KUTU.b[0] && lng < KUTU.b[1];
const KESIN = new Set(['ogrenildi', 'elle', 'kapi', 'ad', 'komsu']);   // yol tarifi KOORDİNATLA (ötekilerde adres yazısıyla: kapıyı harita uygulaması bulur)
const ROZET = { ogrenildi: ['öğrenildi', 'r-ogrenildi'], elle: ['elle', 'r-elle'], kapi: ['kapı', 'r-kapi'], ad: ['adıyla bulundu', 'r-kapi'], komsu: ['komşu kapı', 'r-komsu'],
    sokakno: ['sokak · no', 'r-sokakno'], sokak: ['sokak', 'r-sokak'], yaklasik: ['yaklaşık', 'r-yaklasik'], mahalle: ['mahalle', 'r-mahalle'] };
const KABA = new Set(['mahalle', 'yaklasik']);
const ILCE_SAYFA = 'https://keos.kusadasi.bel.tr/imardurumu/';   // belediyenin herkese açık adres sorgusu (Mahalle → Sokak → Kapı No)

/* ---------- iPhone uygulaması (varsa) ---------- */
const yerel = window.webkit?.messageHandlers?.kargo || null;
const yerelIste = (is, veri = {}) => { try { yerel?.postMessage({ is, ...veri }); } catch { /* köprü kapalı */ } };

/* ---------- kalıcı kayıt (özel sekme / dolu alan: sessizce bellekte devam) ---------- */
const oku = (k, v) => { try { const x = window.__yerelKayit?.[k] ?? localStorage.getItem(k);   // uygulamada dosyadaki kayıt önce: her yazımda diske iner, sayfa deposu gecikebilir
    return x ? JSON.parse(x) : v; } catch { return v; } };
const yaz = (k, v) => { const s = JSON.stringify(v); try { localStorage.setItem(k, s); } catch { /* yer yok / kapalı */ } yerelIste('kaydet', { anahtar: k, deger: s }); };
const sil = (k) => { try { localStorage.removeItem(k); } catch { /* yok */ } yerelIste('kaydet', { anahtar: k, deger: null }); };
const bugun = () => new Date().toLocaleDateString('sv-SE');

let ag = null, soz = null;
const ham = new Map();   // paket no → ham etiket yazısı (YALNIZ bellek)
let kartBellek = K.kartBellegi();   // bugün yüklenen liste görüntülerinin kartları, alıcı adıyla (YALNIZ bellek): sonradan eklenen görüntü bunlarla karşılaştırılır
const hamSil = () => { ham.clear(); kartBellek = K.kartBellegi(); };
const ayar = Object.assign({ cikis: null, donus: false, haritaUyg: 'google', googleAnahtar: '', bolge: '' }, oku('ks-ayar', {}));
let gun = oku('ks-gun', null);           // { tarih, ornek, paketler: [...], rota }
let ogrenilen = oku('ks-ogrenilen', {}); // adres anahtarı → { lat, lng, t }
const onbellek = oku('ks-onbellek', {}); // adres anahtarı → { lat, lng, kalite, t } (Google sonucu, en çok 30 gün)
let googleDurum = '', googleDur = false;   // googleDur: anahtar / sınır hatası — yeni anahtara ya da yeniden sınamaya dek sorulmaz
const GOOGLE_AYLIK = 9500;               // ücretsiz sınır ayda 10.000: uygulama bunun üstüne HİÇ sormaz
let googleSayac = oku('ks-google-sayac', { ay: '', n: 0 });
const YER_AYLIK = 4000;                  // yer adı araması (Places Text Search Pro) ayda 5.000'e kadar ücretsiz, sonrası adres aramasından altı kat pahalı
let yerSayac = oku('ks-yer-sayac', { ay: '', n: 0 }), yerKapali = false;   // yerKapali: bu anahtarda Places açık değil — adres araması yine çalışır
const YOL_DURAK = 24, YOL_AYLIK = 9000;  // yol süresi (Routes) ayda 10.000 öğe ücretsiz; N durak N × N öğe → yalnız küçük listede sorulur (24 durak = 600)
let yolSayac = oku('ks-yol-sayac', { ay: '', n: 0 }), yolKapali = false, yolAra = 0;   // yolAra: yanıt gecikti, bir dakika sorulmaz
const yolBellek = new Map();             // "a>b" → [saniye, metre]; YALNIZ bellek
const ayarKaydet = () => yaz('ks-ayar', ayar);
const gunKaydet = () => yaz('ks-gun', gun);

/* ---------- küçük yardımcılar ---------- */
const kac = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const paket = (no) => gun?.paketler.find((p) => p.no === no);
const anahtar = K.adresAnahtari;
function satir1(p) {
    const yer = p.sokakAd || p.site || p.apt || 'Adres okunamadı';
    return `${yer}${p.kapi != null ? ` No:${p.kapi}${p.kapiHarf || ''}` : ''}`;
}
function satir2(p) {
    return [p.sokakAd && p.site ? p.site : '', p.blok ? `${p.blok} Blok` : '', p.sokakAd || p.site ? p.apt : '', p.daire != null ? `D:${p.daire}` : '',
        p.kat != null ? `Kat ${p.kat}` : '', p.mahalle ? `${p.mahalle} Mah.` : '', p.listeNo != null ? `listede ${p.listeNo}` : ''].filter(Boolean).join(' · ');
}
const hedefYazisi = (p) => [p.sokakAd ? `${p.sokakAd}${p.kapi != null ? ` No:${p.kapi}${p.kapiHarf || ''}` : ''}` : '', p.sokakAd && p.kapi != null ? '' : p.site || p.apt || '',   // sokak + kapı belliyken site adı Google'ı başka kapıya çekiyor (12-27: No:14A → No:22)
    p.mahalle ? `${p.mahalle} Mahallesi` : '', 'Kuşadası', 'Aydın'].filter(Boolean).join(', ');
const sure = (sn) => sn < 90 ? `${Math.round(sn)} sn` : `${Math.round(sn / 60)} dk`;
const ondalik = (n) => n.toFixed(1).replace('.', ',');   // Türkçede ondalık virgülle yazılır
const uzaklik = (m) => m < 1000 ? `${Math.round(m / 10) * 10} m` : `${ondalik(m / 1000)} km`;
let tostZamani = 0;
function tost(yazi) {
    let t = $('#tost');
    if (!t) { t = document.createElement('div'); t.id = 'tost'; t.setAttribute('role', 'status');
        t.style.cssText = 'position:fixed;left:16px;right:16px;bottom:calc(86px + env(safe-area-inset-bottom,0px));z-index:40;background:var(--yazi);color:var(--zemin);padding:12px 14px;border-radius:14px;font-weight:600;text-align:center;transition:opacity .2s;pointer-events:none'; }
    // açık pencere (dialog) sayfanın üst katmanında çizilir: ileti onun İÇİNE konmazsa arkasında kalıp görünmüyordu
    const ev = $('dialog[open]') || document.body;
    if (t.parentNode !== ev) ev.appendChild(t);
    t.textContent = yazi; t.style.opacity = '1';
    clearTimeout(tostZamani); tostZamani = setTimeout(() => { t.style.opacity = '0'; }, 2600);
}
const tostuTasi = () => { const t = $('#tost'); if (t && t.parentNode !== document.body) document.body.appendChild(t); };   // pencere kapanınca ileti kaybolmasın
function konumAl() {
    return new Promise((ok, red) => {
        if (!navigator.geolocation) return red(new Error('konum yok'));
        navigator.geolocation.getCurrentPosition((x) => ok({ lat: x.coords.latitude, lng: x.coords.longitude, dogruluk: x.coords.accuracy }),
            (e) => red(e), { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 });   // taze: 5 sn'lik önbellek kapıdaki eski konumu veriyordu (sınama 12-18)
    });
}

/* ---------- etiketten paket ---------- */
function paketOlustur(no, metin) {
    const e = K.etiketCoz(metin);
    const s = K.etiketiSozlukle(soz, e, ayar.bolge);
    ham.set(no, metin);
    const adresVar = !!(s.sokak || s.sokakAd || e.site || e.apt);
    return { no, mahalle: s.mahalle?.ad || (adresVar ? ayar.bolge : '') || null, sokakId: s.sokak ? s.sokak.i : null, sokakAd: s.sokak?.ad || s.sokakAd || null, tur: s.tur || '',
        kapi: e.kapi, kapiHarf: e.kapiHarf || '', daire: e.daire, kat: e.kat, blok: e.blok, site: e.site, apt: e.apt, takipSon: e.takipSon,
        barkodlar: [], konum: null, durum: 'bekliyor', sira: null };
}
/* ---------- konumlama: öğrenilen kapı → Google (kapı) → komşu kapı → bilinen kapı numarası (OSM, işletme kayıtları) → öğrenilen sokak → sokağın ortası → mahalle merkezi ---------- */
/* GOOGLE ADRES ARAMASI v4 (30.03.2026'dan beri asıl sürüm; kartsız deneme anahtarı yalnız bunu açar). Belge: …/geocoding/geocoding · …/geocoding-v4-migrate
   Alan listesi ile anahtar adres satırında gider: özel başlık her adres için ayrı bir ön istek doğurur, 100 adreste bekleme ikiye katlanırdı. */
const googleSayisi = () => { const ay = bugun().slice(0, 7); if (googleSayac.ay !== ay) googleSayac = { ay, n: 0 }; return googleSayac.n; };
async function googleIste(adres, sade = false) {
    const q = new URLSearchParams(sade ? { key: ayar.googleAnahtar } : { languageCode: 'tr', regionCode: 'TR',
        'locationBias.rectangle.low.latitude': KUTU.g[0], 'locationBias.rectangle.low.longitude': KUTU.b[0], 'locationBias.rectangle.high.latitude': KUTU.g[1], 'locationBias.rectangle.high.longitude': KUTU.b[1],
        fields: 'results.location,results.granularity,results.types,results.addressComponents', key: ayar.googleAnahtar });
    const r = await fetch(`https://geocode.googleapis.com/v4/geocode/address/${encodeURIComponent(adres)}?${q}`), j = await r.json().catch(() => ({}));
    if (r.ok) { googleSayac.n = googleSayisi() + 1; yaz('ks-google-sayac', googleSayac); return { liste: j.results || [] }; }
    const h = j.error || {}, ay = (h.details || []).find((d) => d.reason) || {};
    return { hata: h, kod: r.status, neden: ay.reason || h.status || `HTTP ${r.status}`, gunluk: r.status === 429 && /day|1\/d\//i.test(JSON.stringify(ay.metadata || {}) + (h.message || '')) };
}
function googleHataYazisi({ hata, kod, neden, gunluk }) {
    if (/API_KEY_INVALID|API_KEY_EXPIRED/.test(neden)) return 'anahtar geçersiz, baştan kopyalayıp yapıştır';
    if (/SERVICE_DISABLED|API_KEY_SERVICE_BLOCKED/.test(neden)) return 'bu anahtarda Geocoding API açık değil';
    if (/BILLING/.test(neden)) return 'Google hesabında faturalandırma açık değil';
    if (/_BLOCKED$/.test(neden)) return 'anahtar başka bir siteye ya da uygulamaya kısıtlı';
    if (gunluk) return 'bugünkü sınır doldu, yarın yenilenir';
    if (kod === 429) return 'çok hızlı soruldu, biraz sonra yeniden dene';
    return `${neden}${hata.message ? `: ${hata.message}` : ''}`.slice(0, 160);
}
async function googleKodla(adres, p) {
    if (googleSayisi() >= GOOGLE_AYLIK) { googleDurum = 'bu ayın ücretsiz sınırına gelindi, ayın birinde yenilenir'; googleDur = true; return null; }
    try {
        let y = await googleIste(adres);
        if (y.kod === 429 && !y.gunluk) { await new Promise((r) => setTimeout(r, 1200)); y = await googleIste(adres); }   // saniyelik sınır: bir kez bekleyip yeniden
        if (y.kod === 400 && !/API_KEY/.test(y.neden)) y = await googleIste(adres, true);   // seçeneklerden biri beğenilmedi: belgedeki en yalın istek
        if (y.kod === 404) return null;   // bu adres yok; ötekiler sorulmaya devam eder
        if (y.hata) { googleDurum = googleHataYazisi(y); googleDur = y.kod === 401 || y.kod === 403 || y.gunluk || /API_KEY/.test(y.neden); return null; }
        googleDurum = 'çalışıyor';
        const x = y.liste.find((z) => icinde(z.location?.latitude, z.location?.longitude));
        return x ? { lat: x.location.latitude, lng: x.location.longitude, kalite: p ? K.googleKalitesi(x, p) : 'yaklasik' } : null;
    } catch { googleDurum = 'bağlantı kurulamadı'; return null; }
}
/* Yer adıyla: yalnız adresin kapısı bulunamadıysa ve etikette site / otel / apartman adı varsa. Alıcının adı gitmez, yalnız yerin adı + mahalle. */
const yerSayisi = () => { const ay = bugun().slice(0, 7); if (yerSayac.ay !== ay) yerSayac = { ay, n: 0 }; return yerSayac.n; };
const yerBellek = new Map();   // aynı soru bir kez: aynı sokağın ikinci paketi yeniden sormaz (yalnız uygulama açıkken)
function yerAra(metin) {
    if (!yerBellek.has(metin)) { const s = yerIste(metin), sil = () => yerBellek.delete(metin); yerBellek.set(metin, s); s.then((l) => { if (!l.length) sil(); }, sil); }
    return yerBellek.get(metin);
}
async function yerIste(metin) {
    if (yerKapali || yerSayisi() >= YER_AYLIK) return [];
    const r = await fetch(`https://places.googleapis.com/v1/places:searchText?${new URLSearchParams({ key: ayar.googleAnahtar, fields: 'places.displayName,places.formattedAddress,places.location' })}`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ textQuery: metin, languageCode: 'tr', regionCode: 'TR', pageSize: 20, locationRestriction: { rectangle: { low: { latitude: KUTU.g[0], longitude: KUTU.b[0] }, high: { latitude: KUTU.g[1], longitude: KUTU.b[1] } } } }) });
    if (!r.ok) { yerKapali = r.status !== 429; return []; }   // 403: bu anahtarda Places kapalı — bir daha sorulmaz, adres aramasının durumu değişmez
    yerSayac.n = yerSayisi() + 1; yaz('ks-yer-sayac', yerSayac);
    return ((await r.json()).places || []).map((x) => ({ ad: x.displayName?.text || '', adres: x.formattedAddress || '', lat: x.location?.latitude, lng: x.location?.longitude })).filter((x) => icinde(x.lat, x.lng));
}
/* Google kapıdan EMİN DEĞİLSE (numaradan hesapladı, başka mahallede buldu ya da bulamadı): elle bakarken ne yapılıyorsa o — önce yerin adı, sonra aynı yoldaki
   işletmelerin kapı numaraları. Hiçbiri tutmazsa Google'ın hesabı kalır ama "kapı" görünmez. */
async function googleYerden(p, g) {
    try {
        const ad = p.site || p.apt, son = [p.mahalle || '', 'Kuşadası'].filter(Boolean).join(', ');
        /* Ölçüm (12-27, 70 gerçek site): sokağıyla 62 doğru, 0 yanlış, 8 bulunamadı; sokak yazılınca kimi site hiç gelmiyor → bir de sokaksız sorulur. */
        for (const soru of ad ? new Set([[ad, p.sokakAd, son].filter(Boolean).join(', '), `${ad}, ${son}`]) : []) {
            const y = K.yerSec(await yerAra(soru), p);
            if (y) return { lat: y.lat, lng: y.lng, kalite: 'ad' };
        }
        const zayif = !g || /^(yaklasik|supheli)$/.test(g.kalite);
        if (p.sokakAd) {
            /* Aynı yoldaki kapılar iki soruyla toplanır: önce numarasıyla; o kapı gelmezse sokağın adı tek başına, türü açık yazılarak ("Sk No:18" diye sorulunca 1 yer
               gelen sokakta "Sokak" 19 yer getiriyor). Ölçüm (12-27, Google'ın emin olmadığı 84 adres, ortanca sapma): Google'ın hesabı 187 m · yalnız numarayla 100 m · ikisi 69 m. */
            const [, tur] = K.ayir(p.sokakAd), w = p.sokakAd.trim().split(/\s+/).slice(-3);   // uzun ad kısaltılır: "Şehit Er Ali Veli Uzun Sokak" 2 yer, "Veli Uzun Sokak" 10 yer buluyor
            if (TUR_ACIK[tur] && w.length > 1) w[w.length - 1] = TUR_ACIK[tur];
            // bulvar ve cadde mahalle sınırını geçer: mahalle yazılınca karşı mahalledeki aynı numara hiç gelmiyordu
            const nolu = p.kapi != null ? await yerAra(hedefYazisi(/^(bulvar|cadde)$/.test(tur) ? { ...p, mahalle: null } : p)) : [];
            let s = K.sokaktanSec(nolu, p, g);
            if (s?.kalite !== 'kapi') {
                const hepsi = await yerAra(`${w.join(' ')}, ${son}`);
                s = K.sokaktanSec([...nolu, ...hepsi.filter((y) => !nolu.some((z) => z.ad === y.ad && z.adres === y.adres))], p, g);
            }
            /* Google aynı sokakta numaradan hesap yapabildiyse tek yanlı komşu onu geçemez (ölçüm: 0 m ↔ 13 m); iki komşunun arası geçer (216 m ↔ 34 m). */
            if (s && (zayif || s.kalite === 'kapi' || (s.kalite === 'komsu' && !(s.tek && g.kalite === 'sokakno')) || (s.kalite === 'sokakno' && g.kalite === 'sokak'))) return { lat: s.lat, lng: s.lng, kalite: s.kalite };
        }
        /* Ekranda yarısı örtülü site adı ("…arı Akdeniz Konakları"): tam adıyla hiçbir şey bulunamadıysa son sözcüğü denenir; benzer adlı başka bir yer de olabilir → "yaklaşık", kurye bakar. */
        const k = ad && zayif ? ad.trim().split(/\s+/).slice(-2) : [];
        if (k.length === 2 && ad.trim().split(/\s+/).length > 2) { const y = K.yerSec(await yerAra(`${k.join(' ')}, ${son}`), { ...p, site: k.join(' '), apt: null }); if (y) return { lat: y.lat, lng: y.lng, kalite: 'yaklasik' }; }
        return null;
    } catch { return null; }
}
const TUR_ACIK = { sokak: 'Sokak', cadde: 'Caddesi', bulvar: 'Bulvarı' };
async function konumla(p) {
    const a = anahtar(p), yer = (x, kaynak, ek) => { p.konum = { lat: x.lat, lng: x.lng, kaynak, ...(x === g ? { g: 1 } : {}), ...ek }; };   // g: yer Google'dan (haritada gösterme kuralı) · acik: işletme kaydından
    let g = null;
    const o = K.ogrenilenBul(ogrenilen, p);
    if (o?.tam) return yer(o, 'ogrenildi');
    const ob = onbellek[a];
    if (ob?.v === 2 && Date.now() - ob.t < 30 * 864e5) g = ob;   // v: eski kayıtta hesaplanmış nokta da "kapı" yazılı
    else if (ayar.googleAnahtar && !googleDur && navigator.onLine !== false && (p.sokakAd || p.site || p.apt)) {
        g = await googleKodla(hedefYazisi(p), p);
        if (g?.kalite !== 'kapi' && !googleDur) g = await googleYerden(p, g) || g;
        if (g) { onbellek[a] = { ...g, v: 2, t: Date.now() }; yaz('ks-onbellek', onbellek); }
    }
    if (/^(kapi|ad|komsu)$/.test(g?.kalite || '')) return yer(g, g.kalite);
    if (o?.yakin) return yer(o, 'komsu');
    const sk = p.sokakId != null ? soz.sokaklar[p.sokakId] : null, k = sk ? K.sokakKonumu(sk, p.kapi) : null;
    const zayif = sk?.acik === 1;   // sokağı tek bir işletme kaydı biliyor (ölçüm: dörtte biri yanlış yerde) → "yaklaşık", kurye bakar
    if (g?.kalite === 'sokakno') return yer(g, 'sokakno');
    if (k?.kaynak === 'sokak-no' && !zayif) return yer(k, 'sokakno');
    if (g?.kalite === 'sokak') return yer(g, 'sokak');
    if (o) return yer(o, 'sokak');       // bu sokakta bir kapı biliniyor (uzak numara)
    if (k) return zayif ? yer(k, 'yaklasik', { acik: 1 }) : yer(k, 'sokak');
    const ks = p.sokakAd && p.sokakId == null ? K.komsuSokak(soz, p.sokakAd, p.mahalle) : null;
    if (ks) return yer(ks, 'yaklasik', { acik: 1 });   // 514. Sokak haritada yok: 509 ile 519'un orası
    if (g) return yer(g, 'yaklasik');    // Google yalnız mahalleyi buldu ya da kapıyı BAŞKA mahallede gösterdi: kurye bakar
    const m = soz.mahalleler.find((x) => x.ad === p.mahalle);
    if (m && m.lat != null) return yer(m, 'mahalle');
    p.konum = null;
}
async function hepsiniKonumla(liste, ilerle) {
    let bitti = 0;
    for (let i = 0; i < liste.length; i += 5) {   // Google'a aynı anda en çok 5 istek
        const once = googleSayac.n;
        const enAz = new Promise((r) => setTimeout(r, 250));   // Google sınırı saniyede 25 adres: beşli en az çeyrek saniye sürsün
        await Promise.all(liste.slice(i, i + 5).map(async (p) => { await konumla(p); bitti++; ilerle?.(bitti, liste.length); }));
        if (googleSayac.n !== once) await enAz;
    }
}

/* ---------- yol süreleri (Google, küçük liste) ----------
   Açık haritada ara sokakların tek yön bilgisi eksik; 24 durağa kadar sürüş süreleri Google'dan alınır ve sıra KESİN en kısa bulunur. 100 paketlik listede aracın kendi yol
   ağı kullanılır (100 × 100 öğe bir ayın ücretsiz sınırını tek seferde bitirir). Yanıt en çok 5 sn beklenir; gelmezse sessizce kendi ağımız, sıralama durmaz. */
const yolSayisi = () => { const ay = bugun().slice(0, 7); if (yolSayac.ay !== ay) yolSayac = { ay, n: 0 }; return yolSayac.n; };
const yolIzi = (k) => `${k.lat.toFixed(5)},${k.lng.toFixed(5)}`;
const tekNokta = (l) => [...new Map(l.map((k) => [yolIzi(k), k])).values()];
async function yolIste(cikislar, varislar) {
    if (!cikislar.length || !varislar.length) return;
    const n = cikislar.length * varislar.length, nokta = (k) => ({ waypoint: { location: { latLng: { latitude: k.lat, longitude: k.lng } } } });
    if (yolSayisi() + n > YOL_AYLIK) return;
    const kes = new AbortController(), z = setTimeout(() => kes.abort(), 5000);
    try {
        const r = await fetch(`https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix?${new URLSearchParams({ key: ayar.googleAnahtar, fields: 'originIndex,destinationIndex,duration,distanceMeters' })}`, { method: 'POST', signal: kes.signal,
            headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ origins: cikislar.map(nokta), destinations: varislar.map(nokta), travelMode: 'DRIVE' }) });
        if (!r.ok) { yolKapali = r.status !== 429; return; }   // 403: bu anahtarda Routes açık değil — kendi ağımızla devam
        yolSayac.n = yolSayisi() + n; yaz('ks-yol-sayac', yolSayac);
        for (const e of await r.json()) if (e.duration) yolBellek.set(`${yolIzi(cikislar[e.originIndex || 0])}>${yolIzi(varislar[e.destinationIndex || 0])}`, [parseFloat(e.duration), e.distanceMeters || 0]);
    } catch { yolAra = Date.now() + 60000; /* ağ yok ya da yavaş: kendi ağımız */ } finally { clearTimeout(z); }
}
async function yolSureleri(cikis) {
    if (!ayar.googleAnahtar || googleDur || yolKapali || Date.now() < yolAra || navigator.onLine === false || !cikis) return;
    const durak = tekNokta((gun?.paketler || []).filter((p) => p.durum === 'bekliyor' && p.konum).map((p) => p.konum));
    if (durak.length < 2 || durak.length > YOL_DURAK) return;
    const hepsi = tekNokta([cikis, ...durak]), varis = ayar.donus ? hepsi : durak, eksik = (a, b) => yolIzi(a) !== yolIzi(b) && !yolBellek.has(`${yolIzi(a)}>${yolIzi(b)}`);
    const yeni = hepsi.filter((a) => varis.every((b) => yolIzi(a) === yolIzi(b) || eksik(a, b))), eski = hepsi.filter((a) => !yeni.includes(a));   // yeni çıkış noktası: 1 × N, yeni durak: kendi satırı + sütunu
    await Promise.all([yolIste(yeni, varis), yolIste(eski, varis.filter((b) => eski.some((a) => eksik(a, b))))]);
}
function googleMatrisi(nokta) {
    if (!ayar.googleAnahtar || nokta.length > YOL_DURAK + 1) return null;
    const N = nokta.length, S = new Float64Array(N * N), M = new Float64Array(N * N);
    for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
        if (i === j || yolIzi(nokta[i]) === yolIzi(nokta[j])) continue;
        const y = yolBellek.get(`${yolIzi(nokta[i])}>${yolIzi(nokta[j])}`) || (!j && !ayar.donus ? yolBellek.get(`${yolIzi(nokta[j])}>${yolIzi(nokta[i])}`) : null);   // çıkışa dönülmüyorsa o sütun kullanılmaz
        if (!y) return null;
        S[i * N + j] = y[0]; M[i * N + j] = y[1];
    }
    return { S, M, kalkis: 0, google: 1 };
}
/* SIRALAMALAR ÜST ÜSTE BİNMEZ: yol süreleri beklenirken (en çok 5 sn) gelen ikinci istek kendi sırasını bekler. Seçenekler yanıt GELİNCE hesaplanır: arada ilk
   teslim yapıldıysa numaralar artık değişmez. Arada liste silindi ya da yenisi geldiyse hiçbir şey yazılmaz. */
let siraIsi = Promise.resolve();
function rotala(secenek = () => ({})) {
    const liste = gun, is = siraIsi.then(async () => {
        if (!liste || gun !== liste) return false;
        await yolSureleri(secenek().baslangic || ayar.cikis);
        return gun === liste && rotaKur(secenek());
    });
    siraIsi = is.catch(() => {});
    return is;
}

/* ---------- rota ---------- */
/* NUMARA KİLİDİ: numaralar paketlerin üstüne yazılınca (ya da yüklemede söylenince) artık değişmez; sonradan eklenen paket sıradaki numarayı alır,
   GİDİŞ sırası yine en kısa yoldur. İlk teslimle birlikte kendiliğinden kilitlenir. */
const kilitli = () => !!gun?.kilit || !!gun?.paketler.some((p) => p.durum !== 'bekliyor');
const durakAnahtari = (p) => K.kapiAnlatir(p) || p.sokakAd ? anahtar(p) : `?${p.no}`;   // yalnız mahallesi okunan iki paket "aynı adres" DEĞİL
function rotaKur({ baslangic = null, etiketKoru = false, sabit = false } = {}) {   // sabit: numara sırası GİDİŞ sırasıdır (gönderilen liste), yeniden çözülmez
    const cikis = baslangic || ayar.cikis;
    if (!cikis) return false;
    if (!etiketKoru) for (const p of gun.paketler) p.sira = null;
    const bekleyen = gun.paketler.filter((p) => p.durum === 'bekliyor' && p.konum);
    const gruplar = [];
    for (const p of bekleyen) {
        const a = durakAnahtari(p);
        /* TEK DURAK yalnız AYNI ADRES (mahalle + sokak + kapı no; daire farkı önemsiz). 12-18 sınaması: "12 m içindeyse birleştir" kuralı
           kapı numarası bilinmeyen sokakta No:9 ile No:45'i (ikisi de sokak ortasında) tek durak yapıyordu. */
        let g = etiketKoru && p.sira ? gruplar.find((x) => x.etiket === p.sira)
            : gruplar.find((x) => x.anahtar === a || (K.ayniKapi(paket(x.paketler[0]), p) && K.mesafe(x.konum, p.konum) < 60));   // numarasız yeni paket, aynı adresteki numaralı durağa katılır · mahallesi başka / hiç yazılmamış aynı kapı da
        if (!g) { g = { etiket: etiketKoru && p.sira ? p.sira : null, anahtar: a, konum: { lat: p.konum.lat, lng: p.konum.lng }, paketler: [] }; gruplar.push(g); }
        g.paketler.push(p.no);
    }
    if (!gruplar.length) { gun.rota = { cikis: { ...cikis }, duraklar: [], topS: 0, topM: 0, zaman: Date.now() }; gunKaydet(); return true; }
    const izinli = (g) => { const p = paket(g.paketler[0]); return (p.konum.kaynak === 'sokak' || p.konum.kaynak === 'sokakno') && p.sokakId != null ? soz.sokaklar[p.sokakId].e : null; };
    const yC = K.yaslan(ag, cikis.lat, cikis.lng);
    const ys = gruplar.map((g) => K.yaslan(ag, g.konum.lat, g.konum.lng, izinli(g)));
    const N = gruplar.length + 1;
    const M = (!sabit && googleMatrisi([cikis, ...gruplar.map((g) => g.konum)])) || K.matrisKur(ag, [yC, ...ys]), D = K.durakMaliyeti(M, N, [cikis, ...gruplar.map((g) => g.konum)]);
    const sira = sabit ? gruplar.map((_, i) => i + 1).sort((a, b) => (gruplar[a - 1].etiket ?? 1e9) - (gruplar[b - 1].etiket ?? 1e9)) : K.rotaCoz(D.C, N, { donus: ayar.donus, sureMs: 900 });
    // aynı noktaya düşen ardışık duraklar (kapı yeri bilinmeyen aynı sokak): kapı numarasına göre sıralanır
    for (let i = sabit ? sira.length : 0; i < sira.length;) {
        let j = i + 1;
        while (j < sira.length && M.S[sira[j - 1] * N + sira[j]] < 1 && M.S[sira[j] * N + sira[j - 1]] < 1) j++;
        if (j - i > 1) {
            const kapi = (k) => paket(gruplar[k - 1].paketler[0])?.kapi ?? 1e9;
            const parca = sira.slice(i, j).sort((a, b) => kapi(a) - kapi(b));
            sira.splice(i, j - i, ...parca);
        }
        i = j;
    }
    let son = etiketKoru ? Math.max(0, ...gun.paketler.map((p) => p.sira || 0)) : 0;
    let onceki = 0, topS = 0, topM = 0;
    const duraklar = sira.map((i) => {
        const g = gruplar[i - 1];
        const { s, m, yuru } = D.bacak(onceki, i);
        topS += s; topM += m; onceki = i;
        const no = g.etiket || ++son;
        for (const pn of g.paketler) paket(pn).sira = no;
        return { no, anahtar: g.anahtar, konum: g.konum, paketler: g.paketler, s, m, ...(yuru ? { yuru } : {}), yasla: { lat: ys[i - 1].lat, lng: ys[i - 1].lng, d: Math.round(ys[i - 1].d) } };
    });
    if (ayar.donus) { const { s, m } = D.bacak(onceki, 0); topS += s; topM += m; }
    gun.rota = { cikis: { ...cikis }, duraklar, topS, topM, zaman: Date.now(), buradan: !!baslangic, ...(M.google ? { g: 1 } : {}) };
    gunKaydet();
    return true;
}

/* ---------- işleme (Sırala) ---------- */
const listeVar = () => !!(gun && gun.tarih === bugun() && !gun.ornek && gun.paketler.length);
async function isle(metin, { ekle = false } = {}) {
    if (!ekle || !gun || gun.tarih !== bugun()) kartBellek = K.kartBellegi(); else kartUnut();
    const parcalar = Array.isArray(metin) ? K.listeleriAc(metin, kartBellek) : K.paketlereBol(metin, kartBellek), bellek = kartBellek;
    if (!parcalar.length && !parcalar.tekrar) { tost('Yazı bulunamadı'); return; }
    if (!ekle || !gun || gun.tarih !== bugun()) { gun = { tarih: bugun(), ornek: false, paketler: [], rota: null }; hamSil(); kartBellek = bellek; }
    if (parcalar.tekrar != null) gun.eksik = parcalar.devam || 0;   // liste görüntüsü geldi: önceki uyarının yerine bunun sonucu geçer
    let enBuyuk = Math.max(0, ...gun.paketler.map((p) => p.no));
    const varOlan = kartSayaci(), yeni = [], tamam = kartlariTamamla(parcalar.guncel); let tekrar = (parcalar.tekrar || 0) - tamam.length;
    for (const x of parcalar) {
        const p = paketOlustur(ekle ? enBuyuk + 1 : x.no, x.metin);
        if (x.kontrol) p.kontrol = true;
        if (x.listeNo != null) p.listeNo = x.listeNo;
        const q = x.liste ? varOlan.al(p) : null; if (x.kart) x.kart.paket = q || p;
        if (q) { tekrar++; ham.delete(p.no); continue; }
        enBuyuk++; yeni.push(p);
    }
    if (!yeni.length && !tamam.length) { $('#metin').value = ''; siralaDugmesi(); gunKaydet(); ciz(); tost('Bu görüntülerdeki paketlerin hepsi zaten listede'); return; }
    // aynı numara iki kez geldiyse (elle bölünmüş metin) sırayla yeniden numarala
    if (!ekle && new Set(yeni.map((p) => p.no)).size !== yeni.length) yeni.forEach((p, i) => { p.no = i + 1; });
    gun.paketler.push(...yeni);
    await sirala([...yeni, ...tamam]);
    if (tekrar > 0 || tamam.length) tost(eklemeOzeti(yeni.length, tamam.length, tekrar));
}
/* LİSTE GÖRÜNTÜSÜ İKİNCİ KEZ yüklenirse (ya da yenisi eskisinin üstüne binerse, ya da paketin etiketi zaten çekilmişse) kart bir daha eklenmez.
   Aynı kart: adres + blok + daire aynı, listedeki numara çelişmiyor (okunamamış numara çelişmez). Aynı adrese iki koli olabilir → her paket bir kartı
   karşılar, fazlası eklenir. */
const kartIzi = (p) => `${durakAnahtari(p)}|${p.daire ?? ''}|${p.blok || ''}`;
const eklemeOzeti = (yeni, tamam, zaten) => [`${yeni} paket eklendi`, tamam && `${tamam} paketin adresi tamamlandı`, zaten > 0 && `${zaten} tanesi zaten listedeydi`].filter(Boolean).join(', ');
const kartUnut = () => { kartBellek.cikti = kartBellek.cikti.filter((x) => !x.paket || gun?.paketler.includes(x.paket)); };   // silinen paketin kartı da unutulur
/* Sonradan gelen görüntüde aynı kart daha dolu okunmuş (düğme kapı numarasını örtüyordu): yalnız BOŞ alanlar dolar; okunan ve elle düzeltilen değişmez. */
function kartlariTamamla(kartlar) {
    return (kartlar || []).filter(({ paket: q, metin, listeNo, kontrol, yarim }) => {
        if (!q || !gun?.paketler.includes(q)) return false;
        q.listeNo ??= listeNo;
        const y = paketOlustur(-1, metin), bos = (v) => v == null || v === ''; ham.delete(-1); let oldu = false;
        for (const l of [['mahalle'], ['sokakAd', 'sokakId', 'tur'], ['kapi', 'kapiHarf'], ['daire'], ['kat'], ['blok'], ['site'], ['apt']]) if (bos(q[l[0]]) && !bos(y[l[0]])) { for (const a of l) q[a] = y[a]; oldu = true; }
        if (!oldu) return false;
        ham.set(q.no, metin); q.kontrol = Boolean(kontrol || yarim); if (q.konum?.kaynak !== 'elle') q.konum = null;
        return true;
    }).map((x) => x.paket);
}
function kartSayaci() {
    const bos = (gun?.paketler || []).filter((p) => !kartBellek.cikti.some((x) => x.kim != null && x.paket === p));   // kartı bellekte olan paket adıyla karşılaştırıldı: aynı kapıdaki başka kişi onun yerine geçmesin
    return { al: (p) => {
        const ayni = bos.filter((q) => kartIzi(q) === kartIzi(p) && (q.listeNo == null || p.listeNo == null || q.listeNo === p.listeNo)), q = ayni.find((x) => x.listeNo === p.listeNo) || ayni[0];
        if (q) { bos.splice(bos.indexOf(q), 1); q.listeNo ??= p.listeNo; }
        return q || null;
    } };
}
/* Çıkış noktası olmadan yüklenen liste: nokta seçilip sıra çıkınca uyarı kalkar, Rota açılır (ayarlar açıksa kapanınca). */
let cikisEksik = false;
function siraHazir() {
    if (!cikisEksik || !gun?.rota || $('#ayarlar').open) return;
    cikisEksik = false; $('#yukleUyari').innerHTML = ''; sekme('rota');
}
/* Yeni paketleri konumla → rotayı kur → Rota sekmesi. Gün içinde teslim başladıysa eski numaralar korunur, yeniler sona eklenir. */
async function sirala(yeni) {
    $('#isleniyor').hidden = false;
    const ilerle = (b, t) => { $('#ilerlemeCubuk').style.width = `${Math.round((b / t) * 90)}%`; $('#ilerlemeYazi').textContent = `Adresler bulunuyor… ${b} / ${t}`; };
    await hepsiniKonumla(yeni, ilerle);
    $('#ilerlemeYazi').textContent = 'En kısa sıra hesaplanıyor…';
    await new Promise((r) => setTimeout(r, 30));
    $('#metin').value = ''; siralaDugmesi();   // ham yazı (ad / telefon) ekranda kalmasın — çıkış noktası henüz seçilmemişse de
    if (!ayar.cikis) {
        gunKaydet();
        $('#isleniyor').hidden = true;
        $('#yukleUyari').innerHTML = '<div class="uyari"><b>Çıkış noktası seçilmedi.</b> Şubedeyken Ayarlar → “Buradayım” ya da haritadan seç; sonra aşağıdan sırala.</div>';
        cikisEksik = true; ciz(); ayarAc();
        return;
    }
    await rotala(() => ({ etiketKoru: kilitli() }));
    $('#ilerlemeCubuk').style.width = '100%';
    $('#isleniyor').hidden = true;
    $('#yukleUyari').innerHTML = ''; cikisEksik = false;
    ciz();
    sekme('rota');
}

/* ---------- görüntüden yazı (web): kurye uygulamasının ekran görüntüleri ya da etiket fotoğrafları ----------
   Okuyucu ayrı bir işçide çalışır (okuyucu.js: PaddleOCR'ın küçük modeli); dosyaları ilk kullanımda iner (~6 MB, bir kez). Görüntü telefondan ÇIKMAZ, saklanmaz. iPhone
   uygulamasında Apple'ın okuyucusu var, bu yol orada kullanılmaz. İş bitince işçi kapatılır, belleği geri verilir. */
function okuyucuAc(ilerle) {
    const isci = new Worker('okuyucu.js'), bekleyen = new Map(); let sira = 0, bitti = '';
    const kapat = (neden) => { bitti = neden; isci.terminate(); for (const b of bekleyen.values()) b.red(new Error(neden)); bekleyen.clear(); };
    const iste = (m, aktar = []) => new Promise((ok, red) => { if (bitti) { red(new Error(bitti)); return; } const no = ++sira; bekleyen.set(no, { ok, red }); isci.postMessage({ ...m, no }, aktar); });
    isci.onmessage = ({ data: m }) => { if (m.top) { ilerle(m.inen, m.top); return; } const b = bekleyen.get(m.no); bekleyen.delete(m.no); if (m.hata) b?.red(new Error(m.hata)); else b?.ok(m.sonuc); };
    isci.onerror = (e) => { e.preventDefault(); kapat('okuyucu kapandı'); };
    const okuyucu = { kapat, kapandi: () => bitti !== '',
        async oku(c, secenek) {   // c: griTuval'in tuvali; bir dakikada yanıt yoksa işçi ölmüştür (telefonun belleği dolmuş olabilir)
            const en = c.width, boy = c.height, v = c.getContext('2d').getImageData(0, 0, en, boy).data, gri = new Uint8Array(en * boy); for (let i = 0; i < gri.length; i++) gri[i] = v[i * 4];
            c.width = c.height = 0;
            const sinir = setTimeout(() => kapat('okuyucu yanıt vermedi'), 60000);
            try { return await iste({ gri, en, boy, ...secenek }, [gri.buffer]); } finally { clearTimeout(sinir); }
        } };
    return iste({ is: 'ac' }).then(() => okuyucu, (e) => { kapat(e.message); throw e; });
}
/* Tuvalin kendi süzgeci (filter) iPhone motorunda yok: gri burada hesaplanır. */
function griYap(x) {
    const p = x.getImageData(0, 0, x.canvas.width, x.canvas.height), v = p.data;
    for (let i = 0; i < v.length; i += 4) v[i] = v[i + 1] = v[i + 2] = 0.2126 * v[i] + 0.7152 * v[i + 1] + 0.0722 * v[i + 2];
    x.putImageData(p, 0, 0);
}
/* Kurye uygulamasının listesinde her kart renkli bir KUTUDUR (ölçüm 12-27, 4 gerçek görüntü): kutular arasında beyaz boşluk, solda numaralı mor çubuk. Yazı
   sütununun hemen solundaki boş şerit yukarıdan aşağı okunur → kartların kesin sınırı. Kutunun sol kenarında köşe yuvarlaktır; kenar düzse kart orada ekranla
   kesilmiştir. Yerler yazı sütununun başına (xt) oranla: her telefon eninde aynı düzen. Dönen: { xt, kutular, bitti } ya da null (kutulu liste değil). */
function kartKutulari(g, sozler) {
    const xt = K.yaziSutunu(sozler); if (xt == null) return null;
    const N = Math.min(2400, g.naturalHeight), c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true }); c.width = 4; c.height = N;
    const oku = (a, b) => { x.clearRect(0, 0, 4, N); x.drawImage(g, g.naturalWidth * a, 0, g.naturalWidth * (b - a), g.naturalHeight, 0, 0, 4, N); const p = x.getImageData(0, 0, 4, N).data; return (y) => [0, 1, 2].map((k) => (p[y * 16 + k] + p[y * 16 + 4 + k] + p[y * 16 + 8 + k] + p[y * 16 + 12 + k]) / 4); };
    const serit = (a, b) => {   // o dikey şeritte renkli (beyaz olmayan) parçalar; mor: uygulamanın başlık ve çubuk rengi (kartların hiçbiri mor değil)
        const renk = oku(a, b), o = []; let q = null;
        for (let y = 0; y < N; y++) { const r = renk(y); if (Math.min(...r) < 244) { if (!q) o.push(q = { y0: y / N, top: [0, 0, 0] }); q.y1 = (y + 1) / N; r.forEach((v, k) => { q.top[k] += v; }); } else q = null; }
        for (const k of o) { const [r, y, m] = k.renk = k.top.map((v) => v / Math.round((k.y1 - k.y0) * N)); k.mor = y < r - 10 && m > r - 5; }
        return o;
    };
    const alti = sozler.filter((w) => /^\W*da[gğ][iıl]t[iıl]m\W*$/iu.test(w.t) && w.y > 0.7).map((w) => w.y - 0.0155)[0] ?? null;      // alttaki çubuğun üst kenarı
    const satir = sozler.filter((w) => Math.abs(w.x - xt) < 0.015), zemin = serit(xt - 0.028, xt - 0.008), kose = serit(xt * 0.496, xt * 0.51);
    const baslik = Math.max(0, ...zemin.filter((k) => k.mor && k.y1 < 0.35).map((k) => k.y1));                                         // ekranın mor başlığının altı
    const kutular = zemin.filter((k) => !k.mor && k.y1 - k.y0 > 0.006 && k.y0 > baslik && k.y0 < (alti ?? 0.9) - 0.002).filter((k) => {
        const tepe = kose.filter((q) => q.y0 < k.y1 - 0.001 && q.y1 > k.y0 + 0.001), y0 = Math.min(...tepe.map((q) => q.y0)), y1 = Math.max(...tepe.map((q) => q.y1));
        k.ust = tepe.length > 0 && y0 - k.y0 < 0.003; k.alt = tepe.length ? k.y1 - y1 < 0.003 : alti != null && alti - k.y1 < 0.004;
        return k.ust || k.alt || satir.some((w) => w.y > k.y0 && w.y < k.y1);                    // yazısız parça ancak ekranın kenarında kesilmiş kart olabilir
    });
    const cubuk = oku(xt * 0.18, xt * 0.22), morCubuk = (k) => { const [r, y, m] = cubuk(Math.round((k.y0 + k.y1) / 2 * N)); return m - y > 90 && y < r; };
    c.width = c.height = 0;
    if (!kutular.length || !kutular.some((k) => satir.some((w) => w.y > k.y0 && w.y < k.y1)) || kutular.filter(morCubuk).length < kutular.length / 2) return null;   // çubuk yoksa kurye listesi değil (etiket fotoğrafı)
    return { xt, kutular, bitti: alti == null ? undefined : alti - kutular.at(-1).y1 > 0.03 };
}
/* Kartların üstünde kartın renginden olmayan ne var: listenin üstünde yüzen düğmeler (barkod, süzgeç), ekrana elle çizilmiş çizgi. Görüntü 180 hücre enine
   küçültülür; kartın zemini, beyaz ve yazının renginin (ve bunların karışımının) dışında kalan hücreler sayılır. Dönen: (x0, x1, y0, y1) → [dolu, ince] payları (0–1).
   Dolu: 10 × 10 hücrelik (20 nokta) bir kareyi kaplayan şey, yani düğme; ince: çizgi. */
function ortuBul(g, { xt, kutular }) {
    const N = 180, H = Math.round(N * g.naturalHeight / g.naturalWidth), c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true }); c.width = N; c.height = H;
    x.imageSmoothingQuality = 'high'; x.drawImage(g, 0, 0, N, H); const p = x.getImageData(0, 0, N, H).data, bas = Math.floor((xt - 0.05) * N); c.width = c.height = 0;
    const BEYAZ = [255, 255, 255], YAZI = [28, 28, 40], uzak = (r, a, b) => { const f = b.map((v, i) => v - a[i]), t = Math.min(1, Math.max(0, f.reduce((s, v, i) => s + v * (r[i] - a[i]), 0) / (f.reduce((s, v) => s + v * v, 0) || 1))); return Math.hypot(...r.map((v, i) => v - a[i] - t * f[i])); };
    const iz = new Uint8Array(N * H), ic = new Uint8Array(N * H).fill(1), dolu = new Uint8Array(N * H), B = 10;   // iz: kartta olmaması gereken renk · ic: aynısı, beyaz da sayılır (düğmenin simgesi, kartın dışı)
    for (let j = 0; j < H; j++) { const k = kutular.find((q) => (j + 0.5) / H >= q.y0 && (j + 0.5) / H < q.y1); if (k) for (let i = 0; i < N; i++) {
        const o = (j * N + i) * 4, r = [p[o], p[o + 1], p[o + 2]], q = j * N + i; iz[q] = i >= bas && Math.min(uzak(r, k.renk, YAZI), uzak(r, BEYAZ, k.renk), uzak(r, BEYAZ, YAZI)) > 60 ? 1 : 0; ic[q] = iz[q] || Math.min(...r) > 235 ? 1 : 0; } }
    const top = new Uint32Array((N + 1) * (H + 1)); for (let j = 0; j < H; j++) for (let i = 0, t = 0; i < N; i++) { t += ic[j * N + i]; top[(j + 1) * (N + 1) + i + 1] = top[j * (N + 1) + i + 1] + t; }
    for (let j = 0; j + B <= H; j++) for (let i = bas; i + B <= N; i++) if (top[(j + B) * (N + 1) + i + B] - top[j * (N + 1) + i + B] - top[(j + B) * (N + 1) + i] + top[j * (N + 1) + i] >= B * B * 0.9) for (let y = j; y < j + B; y++) for (let m = i; m < i + B; m++) dolu[y * N + m] = iz[y * N + m];
    return (x0, x1, y0, y1) => { let n = 0, d = 0, t = 0; for (let j = Math.max(0, Math.floor(y0 * H)); j < Math.min(H, Math.ceil(y1 * H)); j++) for (let i = Math.max(0, Math.floor(x0 * N)); i < Math.min(N, Math.ceil(x1 * N)); i++) { const q = j * N + i; d += dolu[q]; t += iz[q] && !dolu[q] ? 1 : 0; n++; } return n ? [d / n, t / n] : [0, 0]; };
}
const cubuktakiNo = (sozler, k, xt) => {   // düğmenin "168dk" yazısı sayılmaz; ekranın kestiği kenara değen (yarım) rakam da
    const w = sozler.find((q) => q.x < xt * 0.45 && q.y > k.y0 && q.y < k.y1 && !(k.ust && q.y < k.y0 + 0.004) && !(k.alt && q.y + q.h > k.y1 - 0.004) && /^\W*\d{1,3}\W*$/.test(q.t)); return w ? Number(w.t.replace(/\D/g, '')) : null;
};
/* Çubuktaki numara: her çubuğun ortası (kesik kartta görünen boyu) ayrı satıra dizilir, beyaz rakam siyaha çevrilir, yalnız rakam aranır. Listenin üstünde yüzen kırmızı
   süre düğmesinin ("168dk") bindiği satırlar boş sayılır. Ekranın kenarında ya da düğmenin altında yarısı kalmış rakam başka rakama benzer (21 → 1): yazısı o kenara değen
   sayı alınmaz. Dönen: numara · 0 (yarım, okunamaz) · null (bulunamadı). */
async function numaralar(isci, g, { xt, kutular }) {
    const en = g.naturalWidth, boy = g.naturalHeight, kat = Math.min(4, 44 / (boy * 0.013)), a = en * xt * 0.2, gen = en * xt * 0.215, bosluk = 36;
    const l = kutular.map((k) => { const o = (k.y0 + k.y1) / 2, kesik = k.ust || k.alt, y = kesik ? k.y0 + 0.004 : o - 0.013, h = kesik ? k.y1 - k.y0 - 0.008 : 0.026; return { y, h, ust: k.ust, alt: k.alt }; });
    const c = document.createElement('canvas'), x = c.getContext('2d', { willReadFrequently: true }); c.width = Math.round(gen * kat) + 80; c.height = Math.round(l.reduce((s, q) => s + Math.max(0, q.h) * boy * kat + bosluk, bosluk));
    x.fillStyle = '#000'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high';   // aşağıda koyu → beyaz olur: sayıların arası boş kalmalı (beyaz doldurulursa kara banda döner, okuyucu onu sayının parçası sanır: 21 → 24)
    let y = bosluk; for (const q of l) { q.u = y; if (q.h > 0.012) { x.drawImage(g, a, q.y * boy, gen, q.h * boy, 40, y, gen * kat, q.h * boy * kat); y += q.h * boy * kat; } q.v = y; y += bosluk; }
    const W = c.width, H = c.height, p = x.getImageData(0, 0, W, H), v = p.data, bos = new Uint8Array(H), satirda = (j, kosul) => { let n = 0; for (let i = 40; i < W - 40; i++) if (kosul((j * W + i) * 4)) n++; return n > 2; };
    for (const q of l) { for (let j = Math.ceil(q.u); j < q.v; j++) if (satirda(j, (o) => v[o] > 150 && v[o + 1] < 70 && v[o + 2] < 90)) q.dugme = [q.dugme?.[0] ?? j, j]; if (q.dugme) bos.fill(1, q.dugme[0], q.dugme[1] + 1); }
    for (let i = 0, o = 0; o < v.length; i++, o += 4) { const s = i % W, e = Math.min(v[o], v[o + 1], v[o + 2]); v[o] = v[o + 1] = v[o + 2] = s >= 40 && s < W - 40 && !bos[Math.floor(i / W)] && e > 120 ? Math.max(0, 255 - (e - 120) * 2) : 255; }
    x.putImageData(p, 0, 0);
    for (const q of l) q.yarim = [...(q.ust ? [Math.ceil(q.u) + 2] : []), ...(q.alt ? [Math.floor(q.v) - 3] : []), ...(q.dugme ? [q.dugme[0] - 3, q.dugme[1] + 3] : [])].filter((j) => j > q.u && j < q.v && satirda(j, (o) => v[o] < 128));
    const sozler = (await isci.oku(c, { yalnizRakam: true })).filter((w) => /^\d{1,3}$/.test(w.t) && w.g >= 50);
    return l.map((q) => {
        const w = sozler.filter((s) => (s.y + s.h / 2) * H > q.u - 6 && (s.y + s.h / 2) * H < q.v + 6).sort((m, n) => n.g - m.g)[0]; if (!w) return q.yarim.length ? 0 : null;
        return q.yarim.some((j) => j > w.y * H - 4 && j < (w.y + w.h) * H + 4) ? 0 : Number(w.t);
    });
}
/* Görüntünün gri, `derece` kadar (saat yönünde) çevrilmiş hâli. 0 derece ayrı: ekran görüntüsü tek noktası bile kaymadan okunur. */
function griTuval(g, kat, derece = 0) {
    const en = g.naturalWidth * kat, boy = g.naturalHeight * kat, r = derece * Math.PI / 180, s = Math.abs(Math.sin(r)), k = Math.abs(Math.cos(r)), c = document.createElement('canvas');
    c.width = Math.round(derece ? en * k + boy * s : en); c.height = Math.round(derece ? en * s + boy * k : boy);
    const x = c.getContext('2d', { willReadFrequently: true }); x.imageSmoothingQuality = 'high';
    if (!derece) x.drawImage(g, 0, 0, c.width, c.height);
    else { x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.translate(c.width / 2, c.height / 2); x.rotate(r); x.drawImage(g, -en / 2, -boy / 2, en, boy); }
    griYap(x);
    return c;
}
function durusu(g) {
    const c = griTuval(g, Math.min(1, 900 / Math.max(g.naturalWidth, g.naturalHeight))), p = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, gri = new Uint8Array(c.width * c.height);
    for (let i = 0; i < gri.length; i++) gri[i] = p[i * 4];
    const d = K.yaziDurusu(gri, c.width, c.height); c.width = c.height = 0; return d;
}
let yanYon = 90;   // yan çekilen etiketler hep aynı yana yatıyor: son tutan yön önce denenir
/* Dönen: { metin } (etiket fotoğrafı ya da düz yazı) veya { metin: '', kartlar } (kurye listesi). */
async function gorseliOku(isci, dosya) {
    const adres = URL.createObjectURL(dosya);
    try {
        const g = new Image(); g.src = adres; await g.decode();
        const en = g.naturalWidth, boy = g.naturalHeight, kat = Math.min(1, 2600 / Math.max(en, boy)), oku = async (derece) => (await isci.oku(griTuval(g, kat, derece))).filter((w) => w.g >= 25);
        const d = durusu(g), duz = !d.dikey && Math.abs(d.egim) < 1.5, ilk = duz ? 0 : (d.dikey ? yanYon : 0) - d.egim;
        const harf = (l) => l.reduce((t, w) => t + (w.g >= 60 ? (w.t.match(/\p{L}/gu) || []).length : 0), 0), puan = (l) => harf(l) * l.reduce((t, w) => t + w.g, 0) / (l.length || 1);
        let s = await oku(ilk);
        const liste = duz && boy > en * 1.4 ? kartKutulari(g, s) : null;
        if (!liste) {
            /* Baş aşağı duran yazıda okuyucu yine "harf" bulur ama güvenmez: parçaların yarısı güvenli değilse öteki yöne de bakılır, harfi çok ve güveni yüksek olan alınır. */
            if (harf(s) < 60 || s.filter((w) => w.g >= 85).length < s.length / 2) { const t = await oku(ilk + 180); if (puan(t) > puan(s)) { s = t; if (d.dikey) yanYon = (yanYon + 180) % 360; } }
            return { metin: K.yerlerdenYazi(s) };
        }
        const no = await numaralar(isci, g, liste);
        liste.kutular.forEach((k, i) => { k.no = (no[i] ?? cubuktakiNo(s, k, liste.xt)) || null; });   // çubuktan okunamayan numara için ilk okumadaki rakam da sayılır
        return { metin: '', kartlar: K.kutudanKartlar(s, liste.kutular, liste.xt, liste.bitti, en / boy, ortuBul(g, liste)) };
    } finally { URL.revokeObjectURL(adres); }
}
/* iPhone uygulamasında yazıyı ve yerlerini Apple okur; kart kutularını yine sayfa ölçer (görüntünün küçüğünden). Dönen: kartlar ya da null (kutulu liste değil). */
async function uygulamaGoruntusu({ sozler = [], gorsel = '' }) {
    const g = new Image(); g.src = gorsel; await g.decode();
    const s = sozler.map(([t, x, y, w, h]) => ({ t, x, x1: x + w, y, h, b: y + h })), liste = kartKutulari(g, s);
    if (!liste) return null;
    for (const k of liste.kutular) k.no = cubuktakiNo(s, k, liste.xt);
    return K.kutudanKartlar(s, liste.kutular, liste.xt, liste.bitti, g.naturalWidth / g.naturalHeight, ortuBul(g, liste));
}
async function goruntuleriOku(dosyalar) {
    const n = dosyalar.length; if (!n) return;
    const ilerle = (b, y) => { $('#isleniyor').hidden = false; $('#ilerlemeCubuk').style.width = `${Math.round((b / n) * 90)}%`; $('#ilerlemeYazi').textContent = y; };
    const okunan = dosyalar.map(() => ({ metin: '' })), kuyruk = dosyalar.map((_, i) => i), ac = (sessiz) => okuyucuAc((inen, top) => { if (!sessiz) $('#ilerlemeYazi').textContent = `Okuyucu iniyor (yalnız ilk sefer)… ${ondalik(inen / 1048576)} / ${ondalik(top / 1048576)} MB`; });
    $('#gSec').disabled = true; $('#yukleUyari').innerHTML = '';
    ilerle(0, 'Okuyucu hazırlanıyor…');
    const ekran = await navigator.wakeLock?.request('screen').catch(() => null);   // yüz fotoğraf okunurken ekran kapanıp iş durmasın
    /* İki okuyucu yan yana: yüz fotoğrafta süre yarıya iner. Birinin belleği 128 MB'ta duruyor (ölçüm 12-27, elli görüntü); az çekirdekli ya da az bellekli telefonda ve
       üç görüntüye kadar tek okuyucu. İkincisi açılamazsa ya da yarıda kapanırsa kalanı birincisi okur. */
    const iki = n > 3 && (navigator.hardwareConcurrency || 2) >= 4 && (navigator.deviceMemory || 4) >= 4; let biten = 0;
    const calis = async (isci) => {
        try {
            for (let i; (i = kuyruk.shift()) != null;) {
                let y = await gorseliOku(isci, dosyalar[i]).catch(() => null);
                if (!y && isci.kapandi()) { isci = await ac(); y = await gorseliOku(isci, dosyalar[i]).catch(() => null); }   // bellek dolup işçi kapandıysa yenisiyle bir kez daha
                if (y) okunan[i] = y;   // okunamayan görüntü de (boş yazıyla) listeye girer: paket sessizce kaybolmaz
                ilerle(++biten, `Görüntüler okunuyor… ${Math.min(n, biten + 1)} / ${n}`);
            }
        } finally { isci.kapat('bitti'); }
    };
    try {
        const ilk = await ac(); ilerle(0, `Görüntüler okunuyor… 1 / ${n}`);   // dosyalar bir kez iner; ikincisi telefondakini açar
        const son = await Promise.allSettled([calis(ilk), ...(iki ? [ac(true).then(calis)] : [])]);
        if (kuyruk.length) throw son.find((r) => r.status === 'rejected').reason;
    } catch (e) {
        $('#isleniyor').hidden = true;
        const yok = /desteklenmiyor|Worker/.test(e.message);
        $('#yukleUyari').innerHTML = `<div class="uyari hata"><b>${yok ? 'Bu tarayıcı fotoğraf okuyamıyor.</b> Chrome\'u ya da iPhone\'u güncelle.' : 'Okuyucu açılmadı.</b> İnternete bağlı olduğundan emin ol, yeniden dene.'} Olmazsa görüntüyü Google Lens'le aç, yazıyı kopyala, aşağıdaki kutuya yapıştır.</div>`;
        return;
    } finally { $('#gSec').disabled = false; ekran?.release().catch(() => { /* zaten bırakılmış */ }); }
    try { await isle(okunan, { ekle: listeVar() && $('#ekleSec').checked }); }
    finally { $('#isleniyor').hidden = true; }   // hepsi zaten listedeyse sıralama çalışmaz: "okunuyor…" kutusu açık kalıyordu
}

/* ---------- tek tek ekleme ("Metni Tara" ya da elle) — sıralama sonda bir kez ---------- */
function bugununListesi() { if (!gun || gun.tarih !== bugun() || gun.ornek) { gun = { tarih: bugun(), ornek: false, paketler: [], rota: null }; hamSil(); } return gun; }
async function tekEkle() {
    const a = $('#tekAdres').value.trim();
    if (!a) { tost('Kutu boş — dokun, “Metni Tara”'); return; }
    bugununListesi();
    const no = Math.max(0, ...gun.paketler.map((p) => p.no)) + 1;
    const p = paketOlustur(no, a);
    gun.paketler.push(p);
    $('#tekAdres').value = '';
    await konumla(p);
    gunKaydet();
    $('#tekSayac').textContent = `${gun.paketler.length} paket · son: P${no} → ${satir1(p)}${p.konum ? '' : ' (adres bulunamadı — Düzelt)'}`;
    tost(`P${no} eklendi — etikete ${no} yaz`);
    $('#tekAdres').focus();
}

/* ---------- çizim ---------- */
const durakPaketleri = (d) => d.paketler.map((n) => paket(n)).filter(Boolean);
const bekliyor = (d) => durakPaketleri(d).some((p) => p.durum === 'bekliyor');
function ozetCiz() {
    const r = gun?.rota;
    $('#oPaket').textContent = gun ? gun.paketler.length : 0;
    $('#oDurak').textContent = r ? r.duraklar.length : 0;
    $('#oKm').textContent = r ? ondalik(r.topM / 1000) : 0;
    $('#oDk').textContent = r ? Math.round(r.topS / 60) : 0;
    const c = r?.cikis || ayar.cikis;
    $('#cikisYazi').textContent = c ? `Çıkış: ${c.ad || 'seçilen nokta'}${ayar.donus ? ' · sonunda dönüş var' : ''}` : 'Çıkış noktası seçilmedi (Ayarlar).';
    const top = gun?.paketler.length || 0, biten = gun ? gun.paketler.filter((p) => p.durum !== 'bekliyor').length : 0;
    $('#gunIlerleme').hidden = !biten;
    $('#gunCubuk').style.width = top ? `${Math.round((biten / top) * 100)}%` : '0';
    $('#gunYazi').textContent = `${biten} / ${top} paket bitti`;
    $('#tumDuraklar').textContent = `Sıradaki ${durakSiniri()} durak`;
    $('#gonder').hidden = !r?.duraklar.some(bekliyor);
    $('#ekleKutu').hidden = !listeVar();
    $('#ekleYazi').textContent = `Bugünkü ${top} pakete ekle`;
}
const adresiYok = () => (gun?.paketler || []).filter((p) => !p.konum && p.durum === 'bekliyor');
const konumuKaba = () => (gun?.paketler || []).filter((p) => p.konum && KABA.has(p.konum.kaynak) && p.durum === 'bekliyor');
const kontrolluk = () => (gun?.paketler || []).filter((p) => p.kontrol && p.konum && !KABA.has(p.konum.kaynak) && p.durum === 'bekliyor');   // kameranın iki okuması tutmadı
function uyariCiz() {
    const kutu = $('#rotaUyari');
    if (!gun) { kutu.innerHTML = ''; return; }
    const yok = adresiYok(), kaba = konumuKaba(), net = kontrolluk(), baslamadi = !gun.paketler.some((p) => p.durum !== 'bekliyor');
    $('#s-rota').classList.toggle('once-duzelt', baslamadi && (gun.eksik > 0 || yok.length + kaba.length + net.length > 0));   // sabah: önce eksik görüntü ve adresler
    let h = '';
    if (gun.tarih !== bugun()) h += `<div class="uyari"><b>Bu liste ${kac(gun.tarih)} tarihli.</b> Yeni gün için Ayarlar → Günü bitir.</div>`;
    if (gun.gelen && baslamadi) h += `<div class="kart"><b>Bu sıra sana gönderildi.</b> <span class="ipucu">${gun.gelen.tarih === gun.tarih ? '' : `${new Date(`${gun.gelen.tarih}T12:00`).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long' })} tarihli liste. `}“Yol tarifi”ne dokun, bitince “Teslim” de; sıradaki durak öne gelir.</span></div>`;
    if (gun.ornek) h += '<div class="uyari"><b>Örnek liste.</b> Adlar ve numaralar uydurma; çıkış noktası örnek. Gerçek gün için Ayarlar → Günü bitir.</div>';
    if (gun.eksik && baslamadi) h += `<div class="uyari hata"><b>Listenin devamı eksik görünüyor.</b> Görüntüler listenin sonuna kadar gitmiyor ya da arada bir ekran atlanmış. Eksik ekranı da çekip ekle.
        <button class="dugme ana genis" id="devamEkle" style="margin-top:10px">Görüntü ekle</button><button class="dugme genis" id="devamYok" style="margin-top:10px">Eksik yok, uyarıyı kaldır</button></div>`;
    if (yok.length + kaba.length + net.length) {
        const yakl = kaba.filter((p) => p.konum.kaynak === 'yaklasik').length, orta = kaba.length - yakl, n = yok.length + orta, anahtarOner = n + yakl >= 3 && !ayar.googleAnahtar && !gun.gelen;   // birkaç adres elle düzeltilir; çoğu kabaysa asıl eksik anahtar
        h += `<div class="uyari${yok.length ? ' hata' : ''}">${n ? `<b>${n} paketin yeri belli değil.</b> ${yok.length ? `${yok.length} paket sıraya girmedi` : ''}${yok.length && orta ? ', ' : ''}${orta ? `${orta} paket mahallenin ortasında duruyor` : ''}. ` : ''}${yakl ? `<b>${yakl} paketin yeri yaklaşık.</b> ` : ''}${net.length ? `<b>${net.length} paketin adresi net okunamadı.</b> Etikete bir bak.` : ''}
            ${anahtarOner ? '<p style="margin:8px 0 0">Google anahtarı girersen bunların çoğu kendiliğinden bulunur.</p><button class="dugme ana genis" id="anahtaraGit" style="margin-top:10px">Google anahtarı gir</button>' : ''}
            <button class="dugme${anahtarOner ? '' : ' ana'} genis" id="sirayla" style="margin-top:10px">Sırayla düzelt</button>
            <details><summary>Listeyi göster</summary><div class="yigin">${[...yok, ...kaba, ...net].map(duzeltSatiri).join('')}</div></details></div>`;
    }
    if (googleDurum && googleDurum !== 'çalışıyor' && ayar.googleAnahtar) h += `<div class="uyari"><b>Google:</b> ${kac(googleDurum)} — Ayarlar → Anahtarı sına.</div>`;
    kutu.innerHTML = h;
}
const duzeltSatiri = (p) => `<div class="satir" style="justify-content:space-between;flex-wrap:nowrap"><span style="min-width:0"><b>Paket ${p.no}</b> · ${kac(satir1(p))}${p.mahalle ? ' · ' + kac(p.mahalle) : ''}</span><button class="dugme kucuk" data-duzelt="${p.no}">Düzelt</button></div>`;
function rotaCiz() {
    const kutu = $('#rotaListe'), one = $('#siradaki');
    if (!gun?.rota) {
        one.innerHTML = '';
        kutu.innerHTML = gun?.paketler.length ? '<div class="kart yigin"><p class="ipucu">Paketler hazır, sıra henüz çıkarılmadı.</p><button class="dugme ana genis" id="simdiSirala">Sırala</button></div>'
            : '<div class="kart ipucu">Henüz liste yok. “Yükle”den başla.</div>';
        return;
    }
    const kalanlar = gun.rota.duraklar.filter(bekliyor), bitenler = gun.rota.duraklar.filter((d) => !bekliyor(d));
    // SIRADAKİ DURAK en üstte ve büyük: gün ilerledikçe listenin başında biten kartlar birikiyor, kurye her durakta aşağı kaydırmak zorunda kalıyordu
    const ilk = kalanlar[0];
    one.innerHTML = ilk ? siradakiKart(ilk) : (gun.paketler.length ? '<div class="kart yigin" style="text-align:center"><b style="font-size:1.2rem">Bütün duraklar bitti</b><p class="ipucu">Ayarlar → Günü bitir, liste silinir.</p></div>' : '');
    const parca = [];
    if (kalanlar.length > 1) parca.push(`<h2>Sonraki duraklar</h2>`);
    for (const d of kalanlar.slice(1)) parca.push(`<div class="ara">öncekinden ${uzaklik(d.m)}${d.yuru ? ' · yürü' : ` · ${sure(d.s)}`}</div>`, durakKarti(d));
    // bitenler: rotadakiler + yeniden sıralamada rotadan düşenler, numaraya göre
    const rotada = new Set(gun.rota.duraklar.flatMap((d) => d.paketler));
    const dusen = gun.paketler.filter((p) => !rotada.has(p.no) && p.durum !== 'bekliyor' && p.sira);
    for (const e of new Set(dusen.map((p) => p.sira))) bitenler.push({ no: e, paketler: dusen.filter((p) => p.sira === e).map((p) => p.no) });
    if (bitenler.length) parca.push('<h2>Bitenler</h2>', ...bitenler.sort((a, b) => a.no - b.no).map(durakKarti));
    kutu.innerHTML = parca.join('');
}
const rozet = (p) => { const r = ROZET[p.konum?.kaynak] || ['yok', 'r-yok']; return ` <span class="rozet ${r[1]}">${r[0]}</span>${p.kontrol ? ' <span class="rozet r-yaklasik">kontrol et</span>' : ''}`; };
const takipYazi = (ps) => ps.map((x) => `P${x.no}${x.takipSon ? ' …' + kac(x.takipSon) : ''}`).join(', ');
function siradakiKart(d) {
    const ps = durakPaketleri(d), p = ps[0];
    return `<div class="kart siradaki" data-siradaki="${d.no}">
        <div class="satir" style="flex-wrap:nowrap;align-items:flex-start;gap:14px">
            <div class="no" aria-label="Sıra ${d.no}">${d.no}</div>
            <div style="min-width:0;flex:1"><div class="etiket">Sıradaki durak · ${uzaklik(d.m)}</div><div class="adres">${kac(satir1(p))}${rozet(p)}</div><div class="alt">${kac(satir2(p))}</div>
            <div class="alt">${ps.length > 1 ? `<b>${ps.length} paket</b> · ` : ''}${takipYazi(ps)}</div></div>
        </div>
        <a class="dugme ana genis buyuk" href="${kac(yolTarifi(p))}" target="_blank" rel="noopener">Yol tarifi</a>
        <div class="satir ikili"><button class="dugme buyuk" data-teslim="${d.no}">Teslim</button><button class="dugme buyuk" data-olmadi="${d.no}">Olmadı</button></div>
        <div class="satir ikili">${ps.map((x) => `<button class="dugme kucuk" data-duzelt="${x.no}">${ps.length > 1 ? `Düzelt P${x.no}` : 'Adresi düzelt'}</button>`).join('')}</div>
    </div>`;
}
function durakKarti(d) {
    const ps = durakPaketleri(d), p = ps[0];
    if (!p) return '';
    const olmadi = ps.some((x) => x.durum === 'olmadi'), bitti = !olmadi && ps.every((x) => x.durum === 'teslim');
    const durumYazi = bitti ? 'Teslim edildi' : olmadi ? 'Teslim edilemedi' : '';
    return `<div class="kart durak${bitti ? ' bitti' : ''}${olmadi ? ' olmadi' : ''}" data-durak="${d.no}">
        <div class="no" aria-label="Sıra ${d.no}">${d.no}</div>
        <div style="min-width:0">
            <div class="adres">${kac(satir1(p))}${rozet(p)}</div>
            <div class="alt">${kac(satir2(p))}</div>
            <div class="alt">${ps.length > 1 ? `<b>${ps.length} paket</b> · ` : ''}${takipYazi(ps)}${durumYazi ? ' · <b>' + durumYazi + '</b>' : ''}</div>
            <div class="eylem">
                ${bitti || olmadi ? `<button class="dugme kucuk" data-geri="${d.no}">Geri al</button>`
                    : `<a class="dugme kucuk" href="${kac(yolTarifi(p))}" target="_blank" rel="noopener">Yol tarifi</a>
                       <button class="dugme kucuk" data-teslim="${d.no}">Teslim</button>
                       <button class="dugme kucuk" data-olmadi="${d.no}">Olmadı</button>`}
                ${ps.map((x) => `<button class="dugme kucuk" data-duzelt="${x.no}">Düzelt${ps.length > 1 ? ` P${x.no}` : ''}</button>`).join('')}
            </div>
        </div>
    </div>`;
}
function paketCiz() {
    const kutu = $('#paketIzgara'), numarali = !!gun?.paketler.some((p) => p.sira);
    $('#kilitKutu').hidden = !numarali;
    $('#kilit').checked = kilitli(); $('#kilit').disabled = !!gun?.paketler.some((p) => p.durum !== 'bekliyor');
    if (!gun) { kutu.innerHTML = ''; return; }
    kutu.innerHTML = [...gun.paketler].sort((a, b) => a.no - b.no).map((p) =>
        `<div class="paket-kutu${p.sira ? '' : ' yok'}"><small>Paket ${p.no}${p.takipSon ? ' · …' + kac(p.takipSon) : ''}</small><b>${p.sira || (p.konum ? 'sıra yok' : 'adres yok')}</b><small>${kac(satir1(p))}</small></div>`).join('');
}
/* İLK KURULUM: OSM'de Kadınlar Denizi sokaklarının ancak %28'inin adı var → Google anahtarı yoksa gerçek listenin çoğu mahalle ortasında kalır.
   Örnek listenin koyduğu çıkış noktası gerçek sayılmaz. */
function kurulumCiz() {
    const cikis = !ayar.cikis || /^Örnek çıkış/.test(ayar.cikis.ad || ''), google = !ayar.googleAnahtar;
    $('#kurulum').hidden = !!ayar.kurulumGec || !(cikis || google); $('#kCikis').hidden = !cikis; $('#kGoogle').hidden = !google;
}
function anahtaraGit() {
    ayarAc();
    const b = $('#googleBolum'); b.querySelector('details').open = true;
    requestAnimationFrame(() => b.scrollIntoView({ block: 'start' }));   // iPhone motoru, pencere açıldığı anda verilen kaydırmayı yutuyor (12-26 ölçümü)
}
function ciz() { kurulumCiz(); ozetCiz(); uyariCiz(); rotaCiz(); paketCiz(); $('#gAtif').hidden = !googleVar(); if (haritaAcik) haritaCiz(); }

/* ---------- harita uygulamaları ---------- */
/* Google: adres telefonun TARAYICISINDA en çok 3 ara durak alır, uygulamada 9 (belge, 12-18 ham HTML) → 4 ya da 10 durak. Uygulama adresi
   "comgooglemapsurl://www.google.com/maps/…" biçimiyle açılır (belge: Launch from a desktop URL, 12-26). Yandex'in uygulama bağlantısı günde
   5 tıklamadan sonra kendi SİTESİNE düşer (belge: Usage restrictions) — aynı yer orada da açılır. */
const durakSiniri = () => (ayar.haritaUyg === 'googleapp' || yerel ? 10 : 4);
const googleAdres = (yol) => ayar.haritaUyg === 'googleapp' ? `comgooglemapsurl://www.google.com/maps/${yol}` : `https://www.google.com/maps/${yol}`;
const hedefi = (p) => KESIN.has(p.konum?.kaynak) ? `${p.konum.lat.toFixed(6)},${p.konum.lng.toFixed(6)}` : hedefYazisi(p);
function yolTarifi(p) {
    const hedef = hedefi(p);
    if (ayar.haritaUyg === 'apple') return `https://maps.apple.com/?daddr=${encodeURIComponent(hedef)}&dirflg=d`;
    if (ayar.haritaUyg === 'yandex') return `yandexmaps://maps.yandex.com/?rtext=~${encodeURIComponent(hedef)}&rtt=auto`;
    return googleAdres(`dir/?api=1&destination=${encodeURIComponent(hedef)}&travelmode=driving`);
}
const ORTA = '27.2444,37.8475';   // Yandex: boylam,enlem
const araAdresleri = (p) => { const q = encodeURIComponent(hedefYazisi(p));
    return { google: googleAdres(`search/?api=1&query=${q}`), yandex: `https://yandex.com.tr/maps/?ll=${ORTA}&z=15&text=${q}`, belediye: ILCE_SAYFA }; };

/* ---------- sekmeler ---------- */
let haritaAcik = false;
function sekme(ad) {
    for (const b of $$('.alt-menu button')) b.setAttribute('aria-selected', String(b.dataset.sekme === ad));
    for (const s of ['yukle', 'rota', 'paket', 'harita']) $(`#s-${s}`).hidden = s !== ad;
    haritaAcik = ad === 'harita';
    if (!haritaAcik && secimIstegi) { secimIstegi = null; secimYazi = ''; kuyruk = []; kuyrukBoy = 0; }   // seçim yapılmadan haritadan çıkıldı
    if (haritaAcik) haritaCiz();
    window.scrollTo(0, 0);
}

/* ---------- harita (Leaflet, OSM karoları — internet ister) ---------- */
let L = null, harita = null, katman = null, secimIstegi = null;   // Google haritasının değişkenleri aşağıda
/* TEK YÜKLEME (12-26): aynı anda iki istek kitaplığı iki kez yüklüyordu; ikinci kopya window.L'yi değiştirince eski haritanın ölçü nesneleri
   yeni çizgilere yabancı kalıyor, her çizimde hata veriyordu. Söz paylaşılır; hata olursa (internet yok) sonraki açılışta yeniden denenir. */
let leafletSozu = null;
function leafletYukle() {
    leafletSozu ||= new Promise((ok, red) => {
        const c = document.createElement('link'); c.rel = 'stylesheet'; c.href = 'kutuphane/leaflet.css'; document.head.appendChild(c);
        const s = document.createElement('script'); s.src = 'kutuphane/leaflet.js'; s.onload = () => ok(window.L); s.onerror = red; document.head.appendChild(s);
    }).catch((e) => { leafletSozu = null; throw e; });
    return leafletSozu;
}
/* HANGİ HARİTA: Google'ın bulduğu yer Google dışındaki bir haritada GÖSTERİLEMEZ (Maps Service Specific Terms 6.2), haritasız kullanılabilir (6.1).
   Listede Google'dan gelen yer varsa Google haritası (aynı anahtar, ayda 10.000 açılış ücretsiz) · o açılamazsa zeminsiz nokta çizimi ·
   Google'dan gelen yer yoksa OpenStreetMap. Elle seçimde Google haritası yoksa OSM üstünde yalnız Google'dan GELMEYEN noktalar durur. */
const googledan = (p) => !!p?.konum && (!!p.konum.g || p.konum.kaynak === 'kapi' || p.konum.kaynak === 'ad' || (p.konum.kaynak === 'yaklasik' && !p.konum.acik));
const googleVar = () => !!(ayar.cikis?.g || gun?.rota?.cikis?.g || gun?.rota?.g || gun?.paketler.some(googledan));
function haritaNoktalari() {   // [{ lat, lng, no, yazi, sinif, baslik, alt, g }] — ilki çıkış, sonra rota sırası
    const r = gun?.rota, c = r?.cikis || ayar.cikis, n = [];
    if (c) n.push({ lat: c.lat, lng: c.lng, yazi: 'Ç', sinif: ' cikis', baslik: 'Çıkış noktası', alt: '', g: !!c.g });
    for (const d of r?.duraklar || []) {
        const ps = durakPaketleri(d), p = ps[0]; if (!p) continue;
        n.push({ lat: d.konum.lat, lng: d.konum.lng, no: d.no, yazi: String(d.no), sinif: bekliyor(d) ? '' : ' bitti', baslik: `${d.no}. ${satir1(p)}`, alt: satir2(p), g: ps.some(googledan) });
    }
    return n;
}
/* AYNI NOKTAYA DÜŞEN DURAKLAR (kapısı bilinmeyen aynı sokak): üst üste binen işaretlerin yalnız sonuncusu görünüyordu (12-26) → tek işaret:
   "3–5", ardışık değilse "3, 9" ya da "3 +2". Bekleyen varsa bitenler sayılmaz; balonda hepsi yazar. Rota çizgisi yine bütün duraklardan geçer. */
function isaretler(n) {
    const yer = new Map();
    for (const x of n) { const k = `${x.no ? '' : 'Ç'}${x.lat.toFixed(5)},${x.lng.toFixed(5)}`; if (yer.has(k)) yer.get(k).push(x); else yer.set(k, [x]); }
    return [...yer.values()].map((l) => {
        if (l.length === 1) return l[0];
        const bek = l.filter((x) => !x.sinif), s = bek.length ? bek : l, no = s.map((x) => x.no), son = no[no.length - 1], ardisik = son - no[0] === no.length - 1;
        return { ...s[0], coklu: l, sinif: s[0].sinif + (s.length > 1 ? ' cok' : ''), yazi: s.length === 1 ? s[0].yazi : ardisik ? `${no[0]}–${son}` : s.length === 2 ? `${no[0]}, ${son}` : `${no[0]} +${s.length - 1}` };
    });
}
const isaretHtml = (x) => `<div class="isaret${x.sinif}" data-durak="${(x.coklu || [x]).map((y) => y.no || 'c').join(' ')}">${kac(x.yazi)}</div>`;
const balon = (x) => { const l = x.coklu || [x]; return `<div class="balon">${l.slice(0, 8).map((y) => `<b>${kac(y.baslik)}</b>${y.alt ? `<br>${kac(y.alt)}` : ''}`).join('<br>')}${l.length > 8 ? `<br>… ${l.length - 8} durak daha` : ''}</div>`; };
const haritaSecildi = (lat, lng) => { if (!secimIstegi) return; const f = secimIstegi; secimIstegi = null; secimYazi = ''; f(lat, lng); };
let secimYazi = '', cizimSirasi = 0;
async function haritaCiz() {
    const benim = ++cizimSirasi, g = googleVar();
    let G = null;
    if (g) try { G = await googleHaritaYukle(); } catch { /* neden gNeden'de; zeminsiz çizilir */ }
    if (!G) try { L = await leafletYukle(); } catch { $('#haritaYazi').textContent = 'Harita yüklenemedi.'; return; }
    if (!haritaAcik || benim !== cizimSirasi) return;   // kitaplık inerken başka sekmeye geçilmiş ya da yeni çizim istenmiş
    $('#haritaG').hidden = !G; $('#harita').hidden = !!G;
    const zeminsiz = g && !G && !secimIstegi;
    $('#haritaYazi').textContent = secimIstegi ? secimYazi : zeminsiz && gun?.gelen && !ayar.googleAnahtar ? 'Bu yerleri Google buldu, haritası bu telefonda açılmıyor. Sıra doğru, “Yol tarifi” çalışır.' : zeminsiz ? `Google haritası açılamadı (${gNeden}). Google'ın bulduğu yerler başka haritada gösterilemediği için zemin boş; sıra doğru.` : 'Numaralı noktalar rota sırasıdır.';
    const n = haritaNoktalari().filter((x) => G || zeminsiz || !x.g);
    if (G) googleCiz(G, n); else leafletCiz(n, !zeminsiz);
}
function leafletCiz(n, zemin) {
    if (!harita) {
        harita = L.map('harita', { zoomControl: true }).setView([37.8475, 27.2444], 14);
        karo = L.tileLayer(yerel ? 'karo/{z}/{x}/{y}.png' : 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap katkıcıları' });
        katman = L.layerGroup().addTo(harita);
        harita.on('click', (e) => haritaSecildi(e.latlng.lat, e.latlng.lng));
    }
    if (zemin !== harita.hasLayer(karo)) { if (zemin) karo.addTo(harita); else karo.remove(); }
    /* ÖLÇÜ ÖNCE (12-26 sınaması): harita gizliyken ekran boyutu değişirse Leaflet ölçüyü 0 × 0 saklar; o hâlde fitBounds yakınlığı "sayı değil"
       yapar, sonraki her çizim hata verip harita bozuk kalır. Kap görünürken ölçü eşzamanlı tazelenir. */
    harita.invalidateSize({ animate: false });
    if (!harita.getSize().x) return;
    katman.clearLayers();
    for (const x of isaretler(n)) L.marker([x.lat, x.lng], { icon: L.divIcon({ className: '', html: isaretHtml(x), iconSize: [30, 30], iconAnchor: [15, 15] }) }).bindPopup(balon(x)).addTo(katman);
    const yol = n.map((x) => [x.lat, x.lng]);
    if (yol.length > 1 && !secimIstegi) L.polyline(yol, { color: '#FF5722', weight: 3, opacity: .7 }).addTo(katman);
    if (yol.length > 1 && !secimIstegi) harita.fitBounds(yol, { padding: [30, 30], animate: false });   // canlandırma sürerken sekme değişirse çizgi katmanı yarım ölçüyle hata veriyordu (12-26)
}
/* ---------- Google haritası (Maps JavaScript API) ---------- */
let karo = null, gBetik = null, gHazir = null, gBekleyen = [], gNeden = '', gKapali = false, gHarita = null, gKatman = null, gCizgi = null, gBalon = null;
function googleHaritaYukle() {
    if (gHazir) return Promise.resolve(gHazir);
    if (gKapali || !ayar.googleAnahtar) { gNeden ||= 'anahtar yok'; return Promise.reject(new Error(gNeden)); }
    const bildir = (ad, x) => { const l = gBekleyen; gBekleyen = []; for (const b of l) b[ad](x); return l.length; };
    if (!gBetik) {
        // anahtar reddi harita kurulduktan SONRA da gelebilir: o an zeminsiz çizime dönülür
        window.gm_authFailure = () => { gKapali = true; gHazir = null; gNeden = 'anahtarda Maps JavaScript API açık değil'; bildir('red', new Error(gNeden)); if (haritaAcik) haritaCiz(); };
        window.__ksHarita = async () => {
            try { const G = window.google.maps; if (G.importLibrary) await G.importLibrary('maps'); if (gKapali) return; gHazir = G; if (!bildir('ok', G) && haritaAcik) haritaCiz(); }   // geç geldi: zeminsiz çizimin yerine geçer
            catch (e) { bildir('red', e); }
        };
        gBetik = document.createElement('script'); gBetik.dataset.anahtar = ayar.googleAnahtar;
        gBetik.src = 'https://maps.googleapis.com/maps/api/js?' + new URLSearchParams({ key: ayar.googleAnahtar, v: 'weekly', language: 'tr', region: 'TR', loading: 'async', callback: '__ksHarita' });
        gBetik.onerror = () => { gBetik.remove(); gBetik = null; bildir('red', new Error('internet yok')); };
        document.head.appendChild(gBetik);
    }
    return new Promise((ok, red) => { gBekleyen.push({ ok, red }); setTimeout(() => red(new Error('yanıt gelmedi')), 12000); }).catch((e) => { if (!gKapali) gNeden = e.message; throw e; });
}
function googleCiz(G, n) {
    if (!gHarita) {
        gHarita = new G.Map($('#haritaG'), { center: { lat: 37.8475, lng: 27.2444 }, zoom: 14, mapTypeControl: false, streetViewControl: false, fullscreenControl: false,
            gestureHandling: 'greedy', clickableIcons: false, colorScheme: 'FOLLOW_SYSTEM' });
        gHarita.addListener('click', (e) => { gBalon.close(); haritaSecildi(e.latLng.lat(), e.latLng.lng()); });
        gBalon = new G.InfoWindow();
        gCizgi = new G.Polyline({ map: gHarita, strokeColor: '#FF5722', strokeWeight: 3, strokeOpacity: .7, clickable: false });
        gKatman = googleIsaretleri(G); gKatman.setMap(gHarita);
    }
    gBalon.close();
    gKatman.goster(isaretler(n));
    gCizgi.setPath(secimIstegi ? [] : n.map((x) => ({ lat: x.lat, lng: x.lng })));
    if (n.length > 1 && !secimIstegi) { const b = new G.LatLngBounds(); for (const x of n) b.extend({ lat: x.lat, lng: x.lng }); gHarita.fitBounds(b, 30); }
}
/* Numaralı noktalar tek katmanda, kendi biçimimizle: hazır işaretçi (Marker) kaldırılıyor, yenisi ayrı bir harita kimliği istiyor. */
function googleIsaretleri(G) {
    const k = new G.OverlayView(); let kutu = null, liste = [], dugum = [];
    const diz = () => { const pr = k.getProjection(); if (!pr) return; for (const [el, x] of dugum) { const q = pr.fromLatLngToDivPixel(new G.LatLng(x.lat, x.lng)); if (q) el.style.transform = `translate(${q.x - 15}px, ${q.y - 15}px)`; } };
    const kur = () => {
        if (!kutu) return;
        kutu.textContent = '';
        dugum = liste.map((x) => {
            const el = document.createElement('div'); el.className = 'isaret-yer'; el.innerHTML = isaretHtml(x);   // yer: 30 × 30, kaydırma onda; geniş işaret içinde ortalanır
            el.addEventListener('click', (e) => { if (secimIstegi) return; e.stopPropagation(); gBalon.setContent(balon(x)); gBalon.setPosition({ lat: x.lat, lng: x.lng }); gBalon.open(gHarita); });
            kutu.appendChild(el); return [el, x];
        });
        diz();
    };
    k.onAdd = () => { kutu = document.createElement('div'); kutu.style.position = 'absolute'; k.getPanes().overlayMouseTarget.appendChild(kutu); kur(); };
    k.draw = diz; k.onRemove = () => { kutu?.remove(); kutu = null; dugum = []; };
    k.goster = (l) => { liste = l; kur(); };
    return k;
}
function haritadanSec(neIcin, f, orta) {
    secimIstegi = f; secimYazi = `Haritaya dokun: ${neIcin}`;
    $('#haritaYazi').textContent = secimYazi;
    sekme('harita');
    if (orta) haritaCiz().then(() => setTimeout(() => {
        if (!haritaAcik) return;
        if (!$('#haritaG').hidden) { gHarita?.setCenter({ lat: orta.lat, lng: orta.lng }); gHarita?.setZoom(16); } else harita?.setView([orta.lat, orta.lng], 16, { animate: false });
    }, 80));
}

/* ---------- düzeltme penceresi (tek paket ya da SIRAYLA) ---------- */
let duzeltilen = null, kuyruk = [], kuyrukBoy = 0;
function duzeltAc(no, { sirayla = false } = {}) {
    const p = paket(no); if (!p) return;
    if (!sirayla) { kuyruk = []; kuyrukBoy = 0; }
    duzeltilen = p;
    $('#duzeltBaslik').textContent = `Paket ${p.no}${p.takipSon ? ` (…${p.takipSon})` : ''}`;
    $('#duzeltSayac').textContent = kuyrukBoy > 1 ? `${kuyrukBoy - kuyruk.length} / ${kuyrukBoy}` : '';
    const h = ham.get(no);
    // yalnız ADRES satırları, telefonlar maskeli — ad / gönderici gösterilmez (düzeltmek için gerekmez; omuz üstünden okunmasın)
    const adresSatir = h ? K.satirlariSec(h).map((x) => adresBasi(x.s)).join(' · ').replace(/(?:\+?\s*9\s*0[\s-]*)?\(?0?\s*[2-5]\d{2}\)?[\s-]*\d{3}[\s-]*\d{2}[\s-]*\d{2}\b/g, '•••') : '';
    $('#duzeltHam').textContent = adresSatir ? `Okunan adres: ${adresSatir.slice(0, 200)}` : (h ? 'Etikette adres satırı seçilemedi — etikete bakarak yaz.' : 'Okunan yazı bu oturumda yok (sayfa yenilendi) — etikete bakarak yaz.');
    $('#dMahalle').innerHTML = '<option value="">— seç —</option>' + soz.mahalleler.map((m) => `<option${m.ad === p.mahalle ? ' selected' : ''}>${kac(m.ad)}</option>`).join('');
    sokakListesi(p.mahalle);
    $('#dSokak').value = p.sokakAd || '';
    $('#dKapi').value = p.kapi != null ? `${p.kapi}${p.kapiHarf || ''}` : '';
    $('#dDaire').value = p.daire ?? '';
    $('#dSite').value = p.site || p.apt || '';
    $('#dKonum').value = '';
    araBaglantilari();
    $('#dKaydet').textContent = kuyruk.length ? 'Kaydet, sonraki' : 'Kaydet ve yeniden sırala';
    $('#dAtla').hidden = !kuyrukBoy;
    if (!$('#duzelt').open) $('#duzelt').showModal();
    $('#duzelt .ic').scrollTop = 0;
}
/* Pencerede yazılı olan adresle ara (kaydetmeden önce de): kurye mahalleyi / sokağı düzeltip hemen haritada bakabilsin. */
function formdanAdres() {
    const kapi = $('#dKapi').value.trim().match(/^(\d{1,4})\s*([a-hA-H])?/);
    return { mahalle: $('#dMahalle').value || null, sokakAd: $('#dSokak').value.trim() || null, kapi: kapi ? Number(kapi[1]) : null, kapiHarf: kapi?.[2]?.toUpperCase() || '',
        site: $('#dSite').value.trim() || null, apt: null };
}
function araBaglantilari() { const a = araAdresleri(formdanAdres()); $('#araGoogle').href = a.google; $('#araYandex').href = a.yandex; $('#araBelediye').href = a.belediye; }
// "ALICI: Ad Soyad Türkmen Mah. …" satırında adın ekrana gelmemesi için ilk adres sözcüğünden (mahalle adı / güçlü ipucu) öncesi kesilir
function adresBasi(satir) {
    if (!/\b(alici|alıcı|ALICI|Alıcı)\b/i.test(satir)) return satir;
    const kel = satir.split(/\s+/);
    const mahIlk = new Set(soz.mahalleler.map((m) => m.k.split(' ')[0]));
    const ipucu = /^(mah|mahallesi|mh|sok|sokak|sk|cad|cadde|caddesi|cd|blv|bulvar|bulvari|no|site|sitesi|apt)$/;
    for (let i = 0; i < kel.length; i++) {
        const d = K.duz(kel[i]);
        if (mahIlk.has(d) && i + 1 < kel.length) return kel.slice(i).join(' ');
        if (ipucu.test(d)) return kel.slice(Math.max(1, i - 2)).join(' ');
    }
    return '';
}
function sokakListesi(mahalle) {
    const mi = soz.mahalleler.findIndex((m) => m.ad === mahalle);
    const liste = soz.sokaklar.filter((s) => mi < 0 || s.m.includes(mi)).map((s) => s.ad);
    $('#sokakListe').innerHTML = [...new Set(liste)].sort((a, b) => a.localeCompare(b, 'tr')).map((a) => `<option value="${kac(a)}">`).join('');
}
function formuPakete(p) {
    const f = formdanAdres();
    p.mahalle = f.mahalle; p.sokakAd = f.sokakAd; p.sokakId = null; p.tur = '';
    if (f.sokakAd) {
        const [cek, tur] = K.ayir(f.sokakAd);
        const mah = soz.mahalleler.find((m) => m.ad === p.mahalle);
        if (mah) mah.i = soz.mahalleler.indexOf(mah);
        const e = K.sokakEsle(soz, cek.split(' '), tur, mah || null);
        if (e.length && e[0].b >= 0.82) { p.sokakId = e[0].s.i; p.sokakAd = e[0].s.ad; p.tur = e[0].s.t; }
    }
    p.kapi = f.kapi; p.kapiHarf = f.kapiHarf;
    p.daire = /^\d{1,3}$/.test($('#dDaire').value.trim()) ? Number($('#dDaire').value.trim()) : null;
    p.site = f.site; p.apt = null; p.kontrol = false;   // elle bakıldı
}
/* Konumu elle ver: pakete + (kapıyı anlatan adresse) öğrenilenlere. Aynı adresteki öteki bekleyen paketler de aynı yere gelir. */
function yerVer(p, lat, lng) {
    const a = anahtar(p);
    p.konum = { lat, lng, kaynak: 'elle' };
    if (!K.kapiAnlatir(p)) return;
    ogrenilen[a] = { lat: +lat.toFixed(6), lng: +lng.toFixed(6), t: Date.now() }; yaz('ks-ogrenilen', ogrenilen);
    for (const x of gun.paketler) if (x !== p && x.durum === 'bekliyor' && anahtar(x) === a) x.konum = { lat, lng, kaynak: 'elle' };
}
async function duzeltKaydet() {
    const p = duzeltilen; if (!p) return;
    const k = $('#dKonum').value.trim() ? K.konumOku($('#dKonum').value) : null;
    if ($('#dKonum').value.trim() && !k) { tost('Konum anlaşılmadı. Örnek: 37.84512, 27.24411'); return; }
    if (k && !icinde(k.lat, k.lng)) { tost('Bu konum Kuşadası dışında'); return; }
    formuPakete(p);
    if (k) yerVer(p, k.lat, k.lng);
    else { p.konum = null; await konumla(p); }
    duzeltBitti();
}
function duzeltBitti() {
    /* Aynı sokağın kapısı yeni öğrenildiyse sıradaki belirsizlerin bir kısmı kendiliğinden bulunur: kuyrukta onlar atlanır. */
    gunKaydet();
    const ileri = async () => {
        while (kuyruk.length) {
            const no = kuyruk.shift(), x = paket(no);
            if (!x || x.durum !== 'bekliyor') continue;
            if (x.konum && !KABA.has(x.konum.kaynak) && !x.kontrol) continue;
            if (!x.kontrol) { await konumla(x); if (x.konum && !KABA.has(x.konum.kaynak)) continue; }
            duzeltAc(no, { sirayla: true });
            return;
        }
        if ($('#duzelt').open) $('#duzelt').close();
        kuyruk = []; kuyrukBoy = 0;
        yenidenSirala();
    };
    return ileri();
}
function siraylaDuzelt() {
    kuyruk = [...adresiYok(), ...konumuKaba(), ...kontrolluk()].map((p) => p.no); kuyrukBoy = kuyruk.length;
    if (!kuyrukBoy) return;
    duzeltAc(kuyruk.shift(), { sirayla: true });
}
async function yenidenSirala() {
    if (gun && (ayar.cikis || gun.rota?.cikis)) {
        let gec = false; const z = setTimeout(() => { gec = true; tost('Sıra yenileniyor…'); }, 700);   // yavaş internette eski sıra ekranda duruyor
        await rotala(() => ({ etiketKoru: kilitli(), baslangic: kilitli() && gun.rota?.buradan ? gun.rota.cikis : null }));
        clearTimeout(z); if (gec) tost('Sıra yenilendi');
    }
    ciz(); siraHazir();
}

/* ---------- teslim / olmadı / geri al ---------- */
async function teslim(no) {
    const ps = gun.paketler.filter((p) => p.sira === no);
    for (const p of ps) p.durum = 'teslim';
    gunKaydet(); ciz();
    if (!ps.length || !K.kapiAnlatir(ps[0])) { tost('Teslim edildi'); return; }   // yalnız mahallesi okunan etiket kapı öğretemez
    try {   // kapıdaki konumu bu adresin kapısı olarak öğren (izin verilirse; doğruluk ≤ 35 m, tahmine yakınsa)
        const k = await konumAl();
        const p = ps[0];
        const sinir = p.konum && KABA.has(p.konum.kaynak) ? 1500 : 400;
        if (k.dogruluk <= 35 && icinde(k.lat, k.lng) && (!p.konum || K.mesafe(k, p.konum) < sinir)) {
            for (const x of ps) ogrenilen[anahtar(x)] = { lat: +k.lat.toFixed(6), lng: +k.lng.toFixed(6), t: Date.now() };
            yaz('ks-ogrenilen', ogrenilen);
            tost(`Teslim edildi · kapı öğrenildi (±${Math.round(k.dogruluk)} m)`);
        } else tost('Teslim edildi');
    } catch { tost('Teslim edildi'); }
}
function olmadi(no) { for (const p of gun.paketler.filter((x) => x.sira === no)) p.durum = 'olmadi'; gunKaydet(); ciz(); tost('Teslim edilemedi olarak işaretlendi'); }
function geriAl(no) { for (const p of gun.paketler.filter((x) => x.sira === no)) p.durum = 'bekliyor'; gunKaydet();
    // yeniden sıralamada rotadan düşmüş durak geri alınınca sıraya da girsin (yoksa ne listede ne bitenlerde kalıyordu)
    if (!gun.rota?.duraklar.some((d) => d.no === no)) yenidenSirala(); else ciz(); }

/* ---------- ayarlar ---------- */
function anahtariDegistir(a) { ayar.googleAnahtar = a; googleDur = false; googleDurum = ''; yerKapali = yolKapali = false; yolAra = 0; }
/* ANAHTAR BAĞLANTISI: bilgisayar ekranındaki karekod telefonla okutulur (…/#anahtar=…), anahtar elle yazılmaz. "#" sonrası sunucuya gitmez; okununca adresten ve
   geçmişten silinir. Kayıtlı başka anahtar varsa sorulur. iPhone uygulamasında anahtar derlemeyle gelir (__kargoAnahtar; herkese açık sayfada YOK). */
function anahtarBaglantisi() {
    const m = /^#anahtar=([A-Za-z0-9_-]{20,80})$/.exec(location.hash);
    if (!m) { if (!ayar.googleAnahtar && window.__kargoAnahtar) { anahtariDegistir(String(window.__kargoAnahtar)); ayarKaydet(); } return; }
    history.replaceState(null, '', location.pathname + location.search);
    if (ayar.googleAnahtar && ayar.googleAnahtar !== m[1] && !confirm('Kayıtlı Google anahtarının yerine bu bağlantıdaki geçsin mi?')) return;
    anahtariDegistir(m[1]); ayarKaydet();
    $('#anahtarGeldi').hidden = false; ciz(); sekme('yukle');
}
const googleSayiYaz = () => { $('#googleSayi').textContent = `Bu ay ${googleSayisi().toLocaleString('tr-TR')} adres${yerSayisi() ? `, ${yerSayisi().toLocaleString('tr-TR')} yer adı` : ''} soruldu.`; };
function ayarAc() {
    googleSayiYaz();
    $('#cikisAyar').textContent = ayar.cikis ? `${ayar.cikis.ad || 'Seçilen nokta'} (${ayar.cikis.lat.toFixed(5)}, ${ayar.cikis.lng.toFixed(5)})` : 'Seçilmedi';
    $('#donus').checked = !!ayar.donus;
    $('#haritaUyg').value = ayar.haritaUyg;
    $('#bolge').innerHTML = '<option value="">Etikette yazan mahalle</option>' + soz.mahalleler.map((m) => `<option${m.ad === ayar.bolge ? ' selected' : ''}>${kac(m.ad)}</option>`).join('');
    $('#googleAnahtar').value = ayar.googleAnahtar || '';
    $('#anahtarDurum').textContent = googleDurum ? `Son durum: ${googleDurum}.` : '';
    $('#ogrenilenSayi').textContent = `${Object.keys(ogrenilen).length} adresin kapısı kayıtlı.`;
    if (!$('#ayarlar').open) $('#ayarlar').showModal();
}
function cikisYap(lat, lng, ad, g = false) {
    ayar.cikis = { lat, lng, ad, ...(g ? { g: 1 } : {}) }; ayarKaydet();
    tost('Çıkış noktası kaydedildi');
    if (gun?.paketler?.length) yenidenSirala(); else ciz();
}

/* ---------- listeyi gönder / gelen listeyi aç ---------- */
/* Sırası çıkmış liste bir bağlantıyla arkadaşa gider: açan kişide anahtar, kurulum, fotoğraf gerekmez. Ad ve telefon zaten yok; adresler bağlantının "#"
   parçasında durur, sunucuya gitmez. Google'ın bulduğu yerlerin işareti (g) korunur: açan tarafta da başka haritanın üstüne çizilmez. */
const SITE = /^https?:$/.test(location.protocol) ? location.origin + location.pathname.replace(/index\.html$/, '') : String(window.__kargoSite || '');
async function listeGonder() {
    const d = (gun?.rota?.duraklar || []).filter(bekliyor), l = [...d.flatMap(durakPaketleri).filter((p) => p.durum === 'bekliyor'), ...adresiYok()];
    if (!l.length) { tost('Gönderilecek durak yok'); return; }
    const kod = await K.listeKodla({ tarih: gun.tarih, cikis: gun.rota.cikis, donus: ayar.donus, paketler: l.map((p) => ({ ...p, konum: p.konum && { ...p.konum, g: googledan(p) } })) });
    const url = `${SITE}#liste=${kod}`, km = d.reduce((t, x) => t + x.m, 0) / 1000, metin = `Kargo sırası: ${d.length} durak, ${ondalik(km)} km. Bağlantıya dokun, sırayla aç.${url.length > 2000 ? ` Açılmazsa bu iletinin tamamını kopyala, ${SITE} sayfasındaki kutuya yapıştır.` : ''}`;
    if (yerel) { yerelIste('paylas', { metin, url }); return; }
    if (navigator.share) { try { await navigator.share({ title: 'Kargo sırası', text: metin, url }); } catch (e) { if (e?.name !== 'AbortError') await kopyala(`${metin}\n${url}`); } return; }
    await kopyala(`${metin}\n${url}`);
}
async function kopyala(y) { try { await navigator.clipboard.writeText(y); tost('Bağlantı kopyalandı, mesaja yapıştır'); } catch { prompt('Bağlantıyı kopyala:', y); } }
/* Bağlantı ~45 paketten sonra 2.000 harfi aşıyor; bazı mesaj uygulamaları uzun bağlantının yalnız başını dokunulur yapıyor (yarım liste açılmaz, "eksik" denir).
   O zaman iletinin TAMAMI kopyalanıp Yükle'deki kutuya yapıştırılır: aynı liste oradan da açılır. */
const LISTE_IZI = /#liste=([01][A-Za-z0-9_-]{8,})/;
async function gelenListe(yazi = location.hash) {
    const m = LISTE_IZI.exec(yazi);
    if (!m) return false;
    if (yazi === location.hash) history.replaceState(null, '', location.pathname + location.search);
    const iz = K.karma(m[1]);
    if (gun?.gelen?.iz === iz) { ciz(); sekme('rota'); return true; }   // aynı bağlantıya yeniden dokunuldu: işaretlenen teslimler silinmez
    const l = await K.listeCoz(m[1]), iyi = l && l.paketler.every((p) => !p.konum || icinde(p.konum.lat, p.konum.lng));
    if (!iyi) { sekme('yukle'); $('#yukleUyari').innerHTML = '<div class="uyari"><b>Bağlantı eksik gelmiş.</b> Sana gelen iletinin tamamını kopyala, yukarıdaki kutuya yapıştır, “Sırala”ya dokun.</div>'; return true; }
    if (listeVar() && !confirm(`Bugünkü ${gun.paketler.length} paketlik listen silinip yerine gelen ${l.paketler.length} paketlik liste konacak. Devam?`)) return true;
    gun = { tarih: bugun(), ornek: false, kilit: true, gelen: { iz, tarih: l.tarih }, paketler: l.paketler, rota: null }; hamSil();
    const c = l.cikis && icinde(l.cikis.lat, l.cikis.lng) ? l.cikis : ayar.cikis || l.paketler.find((p) => p.konum)?.konum;
    if (c) rotaKur({ baslangic: { lat: c.lat, lng: c.lng, ad: c.ad || 'ilk durak', ...(c.g ? { g: 1 } : {}) }, etiketKoru: true, sabit: true }); else gunKaydet();
    $('#yukleUyari').innerHTML = ''; ciz(); sekme('rota');
    return true;
}
const baglantiGeldi = () => { anahtarBaglantisi(); gelenListe(); };   // hangisiyse o çalışır

/* ---------- örnek (uydurma etiketler — adlar / telefonlar / numaralar uydurma) ---------- */
function ornekMetin() {
    const rnd = K.tohumluRastgele(window.__kargoTohum ?? (Date.now() % 100000));   // sınama sabit tohum verebilir
    const kd = soz.mahalleler.findIndex((m) => m.ad === 'Kadınlar Denizi'), tr = soz.mahalleler.findIndex((m) => m.ad === 'Türkmen');
    const sokaklar = soz.sokaklar.filter((s) => s.e?.length && (s.m[0] === kd || s.m[0] === tr) && s.t && s.t !== 'site');
    const satirlar = [];
    for (let i = 1; i <= 24; i++) {
        const s = sokaklar[Math.floor(rnd() * sokaklar.length)];
        const mah = soz.mahalleler[s.m[0]].ad;
        const kis = s.t === 'cadde' ? 'Cad.' : s.t === 'bulvar' ? 'Blv.' : s.t === 'sokak' ? 'Sk.' : '';
        const ad = s.ad.replace(/\s+(Sokağı|Sokak|Caddesi|Bulvarı)$/u, '');
        satirlar.push(`### PAKET ${i} ###\nALICI: Deneme Alıcı ${i}\n${mah} Mah. ${ad} ${kis} No:${1 + Math.floor(rnd() * 60)}${rnd() < .5 ? ' D:' + (1 + Math.floor(rnd() * 12)) : ''}\nKUŞADASI / AYDIN\nTel: 0500 000 00 ${String(i).padStart(2, '0')}\nGÖNDERİCİ: Örnek Mağaza A.Ş. Esenyurt/İSTANBUL\n${String(9000000000000 + i * 7919)}`);
    }
    return satirlar.join('\n');
}

/* ---------- köprü: iPhone uygulamasının kamerası buraya yazar ----------
   tara(): bir etiketin yazısı + barkodları → paket. Barkod daha önce okunduysa YENİ PAKET AÇILMAZ, sıra numarası söylenir (yükleme de böyle
   yapılır: paketi kameraya göster, sırasını söylesin). Adres yetersizse { durum: 'eksik' } — kamera bir daha dener, olmazsa zorla:true ile ekler. */
const ozetle = (p, durum) => ({ durum, no: p.no, sira: p.sira || 0, adres: satir1(p), ayrinti: satir2(p), toplam: gun.paketler.length, teslim: p.durum === 'teslim', yer: p.konum?.kaynak || '', kontrol: !!p.kontrol, kapisiz: !K.kapiAnlatir(p) });
/* Barkodlar "TÜR:DEĞER" gelir; saklanan yalnız karma + biçim (tür / uzunluk). Her etikette aynı olan genel kod (site adresi karekodu) ve kolinin
   ürün barkodu (EAN / UPC / ITF-14: aynı üründen iki kolide aynı) sayılmaz. */
function kodlar(barkodlar) {
    const c = new Map();
    for (const b of barkodlar || []) {
        const [, tur, deger] = String(b).match(/^([A-Za-z0-9]+):(.+)$/s) || [null, 'kod', String(b)];
        if (deger.length < 6 || /^(ean13|ean8|upce|itf14)$/i.test(tur) || (/^https?:/i.test(deger) && !/\d{6,}/.test(deger))) continue;
        c.set(K.karma(deger), `${tur}/${deger.length}`);
    }
    const ortak = new Set(gun?.ortak || []);
    return [...c].filter(([k]) => !ortak.has(k)).map(([k, b]) => ({ k, b }));
}
/* Bu etiket listede var mı? Görünen kodların bir kısmı tanıdık, bir kısmı yeniyse iki olasılık var: aynı etiketin önce görülmeyen kodu ya da
   BAŞKA paketin ortak kodu (aynı müşteriye iki paket). Ayrım: yeni kodla aynı biçimde, şu an GÖRÜNMEYEN bir kod o pakette kayıtlıysa bu başka
   pakettir (iki takip numarası). Ortak kod bundan sonra hiç sayılmaz. */
function barkodlaBul(barkodlar) {
    const c = kodlar(barkodlar), gorunen = new Set(c.map((x) => x.k));
    if (!c.length || !gun || gun.ornek) return null;
    const p = gun.paketler.find((x) => (x.barkodlar || []).some((y) => gorunen.has(y.k)));
    if (!p) return null;
    const yeni = c.filter((x) => !p.barkodlar.some((y) => y.k === x.k));
    if (yeni.some((x) => p.barkodlar.some((y) => y.b === x.b && !gorunen.has(y.k)))) {
        gun.ortak = [...(gun.ortak || []), ...p.barkodlar.filter((y) => gorunen.has(y.k)).map((y) => y.k)];
        for (const q of gun.paketler) q.barkodlar = (q.barkodlar || []).filter((y) => !gun.ortak.includes(y.k));
        return barkodlaBul(barkodlar);
    }
    if (yeni.length) { p.barkodlar.push(...yeni); gunKaydet(); }
    return p;
}
/* YAN YANA İKİ PAKET aynı karede okunursa ikisinin kodu tek pakete yazılabilir. İzi: pakette, görünen kodla aynı biçimde ama şu an GÖRÜNMEYEN bir kod
   daha var ve etikette başka adres yazıyor. O zaman görünen kodlar eski paketten alınır, bu etiket ayrı paket olur (yoksa kurye başka kapının
   numarasını duyardı). Boş alan çelişki sayılmaz. */
const sokagi = (p) => p.sokakId ?? (p.sokakAd ? K.duz(p.sokakAd) : null);
function baskaPaket(eski, okunan, barkodlar) {
    const a = sokagi(eski), b = sokagi(okunan), c = kodlar(barkodlar);
    if (a == null || b == null || (a === b && (eski.kapi == null || okunan.kapi == null || eski.kapi === okunan.kapi))) return false;
    return eski.barkodlar.some((y) => !c.some((x) => x.k === y.k) && c.some((x) => x.b === y.b));
}
function kodlariAl(eski, barkodlar) { const g = new Set(kodlar(barkodlar).map((x) => x.k)); eski.barkodlar = eski.barkodlar.filter((y) => !g.has(y.k)); }
function adresYaz(p, metin, supheli) {   // adresi okunmadan eklenmiş paket: numarası aynı kalır, adresi tamamlanır
    const { mahalle, sokakId, sokakAd, tur, kapi, kapiHarf, daire, kat, blok, site, apt } = paketOlustur(p.no, metin);
    Object.assign(p, { mahalle, sokakId, sokakAd, tur, kapi, kapiHarf, daire, kat, blok, site, apt, konum: null, kontrol: !!supheli });
}
function barkodYaz(p, barkodlar) {
    p.barkodlar = kodlar(barkodlar);
    if (!p.takipSon) { const u = (barkodlar || []).map((b) => String(b).replace(/^[A-Za-z0-9]+:/, '')).filter((x) => /\d{6,}/.test(x) && !/^https?:/i.test(x)).sort((a, b) => b.length - a.length)[0]; if (u) p.takipSon = u.replace(/\W/g, '').slice(-4); }
}
/* YANLIŞ OKUNAN KAPI NUMARASI SESSİZ HATADIR (listede doğru görünür, kurye yanlış kapıya gider) → kamera aynı etiketi iki karede okur, iki okuma
   aynı adresi vermeli. Dört karede tutmazsa en dolu okuma alınır, paket "kontrol et" diye işaretlenir. Site / apartman yazısı kareden kareye
   oynar: sokak varsa karşılaştırmaya girmez. */
const OKUMA_SINIRI = 4;
const okumaIzi = (p) => [p.sokakId ?? K.duz(p.sokakAd || ''), p.kapi ?? '', p.kapiHarf || '', p.blok || '', p.daire ?? '', p.sokakAd ? '' : K.duz(p.site || p.apt || '')].join('|');
const doluluk = (p) => ['mahalle', 'sokakAd', 'kapi', 'daire', 'kat', 'blok', 'site', 'apt'].filter((a) => p[a] != null && p[a] !== '').length;
function okumaSec(metinler, ikiKez) {
    const hepsi = metinler.map((m) => ({ m, p: paketOlustur(-1, m) })), iyi = hepsi.filter((x) => K.kapiAnlatir(x.p));
    ham.delete(-1);
    const enDolu = (l) => [...l].sort((a, b) => doluluk(b.p) - doluluk(a.p) || b.m.length - a.m.length)[0];
    if (!iyi.length) return { durum: 'eksik', ...enDolu(hepsi) };
    if (!ikiKez) return { durum: 'tamam', ...enDolu(iyi) };
    const say = new Map(); for (const x of iyi) { const i = okumaIzi(x.p); say.set(i, [...(say.get(i) || []), x]); }
    const cok = [...say.values()].sort((a, b) => b.length - a.length)[0];
    if (cok.length >= 2) return { durum: 'tamam', ...enDolu(cok) };
    return metinler.length < OKUMA_SINIRI ? { durum: 'bir-daha', ...iyi[0] } : { durum: 'tamam', supheli: true, ...enDolu(iyi) };
}
const bekleyenKonum = new Set();
function arkadaKonumla(p) { const is = konumla(p).then(gunKaydet).finally(() => bekleyenKonum.delete(is)); bekleyenKonum.add(is); }
const okunanlar = new Map();   // görüntü no → kartlar: "toplu" gelene kadar bekler (adlar yalnız bellekte)
window.KargoUygulama = {
    sayi: () => (gun?.tarih === bugun() && !gun.ornek ? gun.paketler.length : 0),   // tarama ekranının üstündeki "n paket"
    /* metinler: aynı etiketin kare kare okumaları (kamera) → "bir-daha" dönerse uygulama bir kare daha okur. metin: tek okuma (elle / fotoğraf). */
    tara({ barkodlar = [], metin = '', metinler = null, zorla = false } = {}) {
        if (!soz) return { durum: 'hazir-degil' };
        const kamera = !!metinler?.length, m = kamera ? metinler : [metin];
        let o = okumaSec(m, kamera);
        if (zorla && o.durum === 'bir-daha') o = { ...okumaSec(m, false), supheli: true };   // tek kare okunabildi: kapı numarası doğrulanmadı
        const yarim = () => ({ durum: o.durum, adres: satir1(o.p), yazi: !!(o.p.sokakAd || o.p.site || o.p.apt) });   // yazi: adres yazısı görüldü (kutunun ürün barkodu değil)
        let eski = gun?.tarih === bugun() ? barkodlaBul(barkodlar) : null;
        if (eski && baskaPaket(eski, o.p, barkodlar)) {
            if (o.durum !== 'tamam' && !zorla) return yarim();   // tek okuma yanılabilir: bir kare daha
            kodlariAl(eski, barkodlar); eski = null;
        }
        if (eski && (K.kapiAnlatir(eski) || eski.durum !== 'bekliyor' || o.durum === 'eksik')) {
            if (eski.sira && !gun.kilit) { gun.kilit = true; gunKaydet(); }   // numara söylendi → artık değişmez
            return ozetle(eski, 'zaten');
        }
        if (o.durum === 'bir-daha' || (o.durum === 'eksik' && !zorla)) return yarim();
        if (eski) {   // etiketi şimdi okundu
            adresYaz(eski, o.m, o.supheli); gunKaydet(); arkadaKonumla(eski);
            return ozetle(eski, 'tamamlandi');
        }
        bugununListesi();
        const no = Math.max(0, ...gun.paketler.map((p) => p.no)) + 1;
        const p = paketOlustur(no, o.m);
        if (o.supheli) p.kontrol = true;
        barkodYaz(p, barkodlar);
        gun.paketler.push(p); gunKaydet();
        arkadaKonumla(p);
        return ozetle(p, 'yeni');
    },
    geriAl() { const p = gun?.paketler[gun.paketler.length - 1]; if (!p) return { durum: 'yok' }; gun.paketler.pop(); ham.delete(p.no); gun.rota = null; gunKaydet(); ciz(); return { durum: 'silindi', no: p.no, toplam: gun.paketler.length }; },
    async bitti() { await Promise.allSettled([...bekleyenKonum]); if (!gun?.paketler.length) return; const kalan = gun.paketler.filter((p) => !p.konum); if (gun.rota && !kalan.length && gun.paketler.every((p) => p.sira)) { ciz(); sekme('rota'); return; } await sirala(kalan); },
    /* Kurye uygulamasının ekran görüntüsü: { sozler: [[yazı, x, y, en, boy]] (sol üstten, 0–1), gorsel: data: adresi }. Kart bulunursa görüntünün numarası döner. */
    async goruntu(v) { const l = await uygulamaGoruntusu(v || {}).catch(() => null); if (!l) return { no: 0, kart: 0 }; const no = okunanlar.size + 1; okunanlar.set(no, l); return { no, kart: l.length }; },
    /* Çekilmiş fotoğraflar: [{ metin, barkodlar, goruntu? }] — aynı paketin ikinci fotoğrafı barkodundan tanınır, eklenmez. goruntu: yukarıdaki numara. */
    async toplu(liste) {
        bugununListesi();
        let no = Math.max(0, ...gun.paketler.map((p) => p.no)), zaten = 0; kartUnut();
        const parcalar = K.listeleriAc((liste || []).map((y) => (typeof y === 'string' ? { metin: y } : okunanlar.has(y.goruntu) ? { metin: '', kartlar: okunanlar.get(y.goruntu) } : { metin: '', ...y })), kartBellek), yeni = kartlariTamamla(parcalar.guncel), varOlan = kartSayaci(); let tamamlanan = yeni.length;
        if (parcalar.tekrar != null) { gun.eksik = parcalar.devam || 0; zaten = parcalar.tekrar - tamamlanan; }
        okunanlar.clear();
        for (const x of parcalar) {
            const { metin = '', barkodlar = [], liste: listeden = false, listeNo = null, kontrol = false } = x;
            if (listeden) {
                const p = Object.assign(paketOlustur(no + 1, metin), listeNo != null ? { listeNo } : {}, kontrol ? { kontrol } : {});
                const q = varOlan.al(p); x.kart.paket = q || p;
                if (q) { zaten++; ham.delete(p.no); } else { no++; gun.paketler.push(p); yeni.push(p); }
                continue;
            }
            const eski = barkodlaBul(barkodlar);
            if (eski) {
                const q = paketOlustur(-1, metin); ham.delete(-1);
                if (baskaPaket(eski, q, barkodlar)) kodlariAl(eski, barkodlar);
                else { if (!K.kapiAnlatir(eski) && K.kapiAnlatir(q)) { adresYaz(eski, metin); yeni.push(eski); tamamlanan++; } else zaten++; continue; }
            }
            const p = paketOlustur(++no, metin); barkodYaz(p, barkodlar); gun.paketler.push(p); yeni.push(p);
        }
        gunKaydet();
        if (yeni.length) await sirala(yeni); else ciz();
        const eklenen = yeni.length - tamamlanan;
        if (zaten > 0 || tamamlanan) tost(eklemeOzeti(eklenen, tamamlanan, zaten));
        return { eklenen, tamamlanan, zaten };
    },
    ilerleme(b, t) { $('#isleniyor').hidden = b >= t; $('#ilerlemeCubuk').style.width = `${Math.round((b / Math.max(1, t)) * 90)}%`; $('#ilerlemeYazi').textContent = `Fotoğraflar okunuyor… ${b} / ${t}`; },
};

/* ---------- olaylar ---------- */
function siralaDugmesi() { const bos = !$('#metin').value.trim(); $('#sirala').textContent = bos ? 'Yapıştır ve sırala' : 'Sırala'; }
async function panodan() { const y = await navigator.clipboard.readText(); return String(y || '').trim(); }
function baglan() {
    for (const b of $$('.alt-menu button')) b.addEventListener('click', () => sekme(b.dataset.sekme));
    $('#ayarAc').addEventListener('click', ayarAc);
    for (const b of $$('[data-kapat]')) b.addEventListener('click', () => b.closest('dialog').close());
    let islenenAnahtar = ayar.googleAnahtar;   // listedeki adreslerin en son hangi anahtarla sorulduğu
    $('#ayarlar').addEventListener('close', async () => {
        const yeniAnahtar = $('#googleAnahtar').value.trim();
        if (yeniAnahtar !== ayar.googleAnahtar) anahtariDegistir(yeniAnahtar);
        const donusDegisti = !!ayar.donus !== $('#donus').checked;
        ayar.donus = $('#donus').checked; ayar.haritaUyg = $('#haritaUyg').value; ayar.bolge = $('#bolge').value;
        ayarKaydet(); ciz(); tostuTasi();
        /* Anahtar liste kurulduktan sonra girildi: yeri kesin olmayan paketler Google'a sorulur (mahalle ortasında duranlar kapısına gider). */
        const kaba = ayar.googleAnahtar && ayar.googleAnahtar !== islenenAnahtar && !googleDur ? (gun?.paketler || []).filter((p) => p.durum === 'bekliyor' && !KESIN.has(p.konum?.kaynak)) : [];
        islenenAnahtar = ayar.googleAnahtar;
        if (kaba.length) { tost(`${kaba.length} adres Google'da aranıyor…`); await hepsiniKonumla(kaba); gunKaydet(); await yenidenSirala(); tost(googleDur ? `Google: ${googleDurum}` : 'Adresler yenilendi'); }
        else if (donusDegisti && gun?.rota?.duraklar.length) await yenidenSirala();   // dönüş varken en kısa sıra başkadır; başlık "sonunda dönüş var" derken sıra eskisi kalıyordu
        if (gBetik && gBetik.dataset.anahtar !== ayar.googleAnahtar) { await siraIsi; location.reload(); }   // Google harita betiği sayfada bir kez yüklenir: yeni anahtar yenilemeyle geçer
        siraHazir();
    });
    $('#duzelt').addEventListener('close', () => { tostuTasi(); if (kuyrukBoy && !secimIstegi) { kuyruk = []; kuyrukBoy = 0; yenidenSirala(); } });
    $('#metin').addEventListener('input', siralaDugmesi);
    $('#sirala').addEventListener('click', async () => {
        let m = $('#metin').value.trim();
        if (!m) {
            try { m = await panodan(); } catch { tost('Pano okunamadı — kutuya uzun bas, “Yapıştır” de'); $('#metin').focus(); return; }
            if (!m) { tost('Pano boş — önce fotoğrafları oku'); return; }
            if (!/#{2,}\s*PAKET/i.test(m) && !LISTE_IZI.test(m) && !K.etiketCoz(m).sokaklar.length) { $('#metin').value = m; siralaDugmesi(); tost('Panodaki yazıda adres görünmüyor — bak, doğruysa Sırala'); return; }
        }
        $('#sirala').disabled = true;
        if (LISTE_IZI.test(m)) { try { await gelenListe(m); } finally { $('#metin').value = ''; $('#sirala').disabled = false; siralaDugmesi(); } return; }
        try { await isle(m, { ekle: listeVar() && $('#ekleSec').checked }); } finally { $('#sirala').disabled = false; siralaDugmesi(); }
    });
    $('#tekEkle').addEventListener('click', tekEkle);
    const simdi = async () => {
        if (!gun?.paketler?.length) { tost('Önce paket ekle'); return; }
        if (!ayar.cikis) { tost('Önce çıkış noktasını seç'); ayarAc(); return; }
        await hepsiniKonumla(gun.paketler.filter((p) => !p.konum));
        await rotala(() => ({ etiketKoru: kilitli() })); ciz(); sekme('rota');
    };
    $('#tekSirala').addEventListener('click', simdi);
    $('#ornekle').addEventListener('click', async () => {
        if (listeVar() && !confirm(`Bugünkü ${gun.paketler.length} paketlik listen silinip yerine örnek gelecek. Devam?`)) return;
        if (!ayar.cikis) { const m = soz.mahalleler.find((x) => x.ad === 'Türkmen'); ayar.cikis = { lat: m.lat, lng: m.lng, ad: 'Örnek çıkış (Türkmen) — ayarlardan değiştir' }; ayarKaydet(); }
        await isle(ornekMetin());
        gun.ornek = true; gunKaydet(); ciz();
    });
    $('#buradan').addEventListener('click', async () => {
        if (!gun?.paketler?.length) { tost('Liste boş'); return; }
        try {
            const k = await konumAl();
            if (!icinde(k.lat, k.lng)) { tost('Konumun Kuşadası dışında görünüyor'); return; }
            await rotala(() => ({ baslangic: { lat: k.lat, lng: k.lng, ad: 'şu anki konum' }, etiketKoru: true })); ciz(); tost('Kalan duraklar buradan sıralandı');
        } catch { tost('Konum alınamadı — Ayarlar > Safari > Konum izni'); }
    });
    $('#tumDuraklar').addEventListener('click', () => {
        const kalan = (gun?.rota?.duraklar || []).filter(bekliyor).slice(0, durakSiniri()).map((d) => paket(d.paketler[0]));
        if (!kalan.length) { tost('Bekleyen durak yok'); return; }
        const son = kalan.pop();
        const u = googleAdres(`dir/?api=1&travelmode=driving&destination=${encodeURIComponent(hedefi(son))}${kalan.length ? '&waypoints=' + encodeURIComponent(kalan.map(hedefi).join('|')) : ''}`);
        if (u.startsWith('http')) window.open(u, '_blank', 'noopener'); else window.location.href = u;
    });
    document.addEventListener('click', (e) => {
        const t = e.target.closest('[data-duzelt],[data-teslim],[data-olmadi],[data-geri],#devamEkle,#devamYok,#sirayla,#simdiSirala,#anahtaraGit,#kAnahtar,#kCikisSec,#kGec');
        if (!t) return;
        if (t.id === 'sirayla') siraylaDuzelt();
        else if (t.id === 'devamEkle') { sekme('yukle'); $('#ekleSec').checked = true; }
        else if (t.id === 'devamYok') { gun.eksik = 0; gunKaydet(); uyariCiz(); }
        else if (t.id === 'simdiSirala') simdi();
        else if (t.id === 'anahtaraGit' || t.id === 'kAnahtar') anahtaraGit();
        else if (t.id === 'kCikisSec') ayarAc();
        else if (t.id === 'kGec') { ayar.kurulumGec = true; ayarKaydet(); ciz(); }
        else if (t.dataset.duzelt) duzeltAc(Number(t.dataset.duzelt));
        else if (t.dataset.teslim) teslim(Number(t.dataset.teslim));
        else if (t.dataset.olmadi) olmadi(Number(t.dataset.olmadi));
        else if (t.dataset.geri) geriAl(Number(t.dataset.geri));
    });
    $('#dMahalle').addEventListener('change', () => { sokakListesi($('#dMahalle').value); araBaglantilari(); });
    for (const s of ['#dSokak', '#dKapi', '#dSite']) $(s).addEventListener('input', araBaglantilari);
    $('#dKaydet').addEventListener('click', duzeltKaydet);
    $('#dAtla').addEventListener('click', () => duzeltBitti());
    $('#dYapistir').addEventListener('click', async () => {
        try { const y = await panodan(); const k = K.konumOku(y);
            if (!k) { tost(/maps\.app\.goo\.gl|yandex\.\w+(\.\w+)?\/maps\/-\//.test(y) ? 'Kısa bağlantıda konum yok — koordinatı kopyala' : 'Panoda konum yok — haritada uzun basıp koordinatı kopyala'); return; }
            if (!icinde(k.lat, k.lng)) { tost('Bu konum Kuşadası dışında'); return; }
            $('#dKonum').value = `${k.lat.toFixed(6)}, ${k.lng.toFixed(6)}`; tost('Konum alındı — Kaydet');
        } catch { tost('Pano okunamadı — kutuya uzun bas, “Yapıştır” de'); $('#dKonum').focus(); }
    });
    $('#dHarita').addEventListener('click', () => {
        const p = duzeltilen; if (!p) return;
        formuPakete(p);
        const mah = soz.mahalleler.find((m) => m.ad === p.mahalle), sirayla = kuyrukBoy > 0;
        haritadanSec(`Paket ${p.no} nerede?`, (lat, lng) => {
            yerVer(p, lat, lng); gunKaydet(); tost(`Paket ${p.no} işaretlendi`); sekme('rota');
            if (sirayla) duzeltBitti(); else yenidenSirala();
        }, p.konum || (mah?.lat != null ? mah : null));
        $('#duzelt').close();
    });
    $('#dSil').addEventListener('click', () => {
        const p = duzeltilen; if (!p) return;
        gun.paketler = gun.paketler.filter((x) => x !== p); ham.delete(p.no);
        tost(`Paket ${p.no} çıkarıldı`);
        duzeltBitti();
    });
    $('#cikisBurasi').addEventListener('click', async () => {
        try { const k = await konumAl(); if (!icinde(k.lat, k.lng)) { tost('Konum Kuşadası dışında'); return; } cikisYap(k.lat, k.lng, `Şube (konumdan, ±${Math.round(k.dogruluk)} m)`); ayarAc(); }
        catch { tost('Konum alınamadı'); }
    });
    $('#cikisHarita').addEventListener('click', () => { $('#ayarlar').close(); haritadanSec('çıkış noktası', (lat, lng) => { cikisYap(lat, lng, 'Haritadan seçilen nokta'); sekme('rota'); }); });
    $('#cikisAdresKaydet').addEventListener('click', async () => {
        const a = $('#cikisAdres').value.trim(); if (!a) return;
        const k = K.konumOku(a);
        if (k) { if (!icinde(k.lat, k.lng)) { tost('Bu konum Kuşadası dışında'); return; } cikisYap(k.lat, k.lng, 'Yapıştırılan konum'); ayarAc(); return; }
        const p = paketOlustur(-1, a); ham.delete(-1);
        await konumla(p);
        if (!p.konum) { tost('Adres bulunamadı — haritadan seç'); return; }
        cikisYap(p.konum.lat, p.konum.lng, a, googledan(p)); ayarAc();
    });
    window.addEventListener('hashchange', baglantiGeldi);
    $('#gonder').addEventListener('click', listeGonder);
    $('#gSec').addEventListener('click', () => $('#gDosya').click());
    $('#gDosya').addEventListener('change', async (e) => { const l = [...e.target.files]; e.target.value = ''; await goruntuleriOku(l); });
    $('#anahtarTamam').addEventListener('click', () => { $('#anahtarGeldi').hidden = true; });
    $('#anahtarKopyala').addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(ayar.googleAnahtar); tost('Anahtar kopyalandı'); } catch { ayarAc(); $('#googleAnahtar').focus(); $('#googleAnahtar').select(); tost('Seçili anahtarı kopyala'); }
    });
    $('#anahtarSina').addEventListener('click', async () => {
        anahtariDegistir($('#googleAnahtar').value.trim()); ayarKaydet();
        if (!ayar.googleAnahtar) { $('#anahtarDurum').textContent = 'Kutu boş.'; return; }
        $('#anahtarDurum').textContent = 'Sınanıyor…';
        await googleKodla('Atatürk Bulvarı, Kuşadası, Aydın');
        $('#anahtarDurum').textContent = googleDurum === 'çalışıyor' ? 'Çalışıyor.' : `Çalışmadı: ${googleDurum || 'yanıt yok'}.`;
        googleSayiYaz();
    });
    $('#disaAktar').addEventListener('click', async () => {
        const t = JSON.stringify({ surum: 1, ogrenilen });
        try { await navigator.clipboard.writeText(t); tost(`${Object.keys(ogrenilen).length} kapı panoya kopyalandı`); }
        catch { const a = $('#aktarMetin'); a.classList.remove('sakli'); a.value = t; a.select(); tost('Seçili yazıyı kopyala'); }
    });
    $('#iceAktar').addEventListener('click', async () => {
        let t = '';
        try { t = await navigator.clipboard.readText(); } catch { const a = $('#aktarMetin'); a.classList.remove('sakli'); if (!a.value) { tost('Kutuya yapıştır, sonra yeniden bas'); a.focus(); return; } t = a.value; }
        try {
            const j = JSON.parse(t); const once = Object.keys(ogrenilen).length;
            for (const [k, v] of Object.entries(j.ogrenilen || {})) if (Number.isFinite(v?.lat) && Number.isFinite(v?.lng) && icinde(v.lat, v.lng)) ogrenilen[k] = { lat: v.lat, lng: v.lng, t: v.t || Date.now() };
            yaz('ks-ogrenilen', ogrenilen); tost(`${Object.keys(ogrenilen).length - once} yeni kapı alındı`); ayarAc();
        } catch { tost('Yazı tanınmadı'); }
    });
    $('#gunuBitir').addEventListener('click', () => {
        gun = null; hamSil(); sil('ks-gun');
        $('#ayarlar').close(); ciz(); sekme('yukle'); tost('Liste silindi');
    });
    $('#kilit').addEventListener('change', async () => {
        if (!gun) return;
        gun.kilit = $('#kilit').checked; gunKaydet();
        if (gun.kilit) tost('Numaralar sabit: yeni paket sona numara alır'); else { await yenidenSirala(); tost('Numaralar baştan verildi'); }
    });
    $('#yTara').addEventListener('click', () => yerelIste('tara'));
    $('#yFoto').addEventListener('click', () => yerelIste('foto'));
    $('#yYukle').addEventListener('click', () => yerelIste('tara', { yukleme: true }));
}

/* ---------- açılış ---------- */
async function ac() {
    $('#tarih').textContent = new Date().toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' });
    document.documentElement.classList.toggle('ios', /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));   // kestirme ve “Metni Tara” yalnız orada var
    document.documentElement.classList.toggle('yerel', !!yerel);   // iPhone uygulaması: kamera düğmeleri görünür, kestirme anlatımı gizlenir
    try {
        const veri = (ad) => fetch(ad).then((r) => r.json()), [y, s, a] = await Promise.all([veri('yol.json'), veri('sokak.json'), veri('acik.json').catch(() => null)]);
        ag = K.agKur(y); soz = K.sozlukKur(s, a);   // a: işletme kayıtlarından sokak ve kapı yerleri; gelmezse araç yine çalışır
        $('#veriTarih').textContent = (s.tarih || '').replace('indirildi', 'veri').replace(/ \d\d:\d\d$/, '');
    } catch (e) {
        $('#yukleniyor').textContent = 'Harita verisi yüklenemedi. İnternet bağlantısını kontrol edip sayfayı yenile.'; return;
    }
    $('#yukleniyor').remove();
    baglan();
    siralaDugmesi();
    ciz();
    sekme(gun?.rota ? 'rota' : 'yukle');
    baglantiGeldi();
    if ('serviceWorker' in navigator && window.isSecureContext && !yerel) navigator.serviceWorker.register('sw.js').catch(() => {});   // https ya da localhost
    yerelIste('hazir');
}
window.__kargo = { durum: () => ({ ayar, gun, ogrenilenSayisi: Object.keys(ogrenilen).length, googleDurum, googleDur, googleSayi: googleSayisi(), harita: { google: !!gHazir, neden: gNeden } }) };   // sınama için (salt okuma)
ac();
})();
