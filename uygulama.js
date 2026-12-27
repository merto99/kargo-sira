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
const ayar = Object.assign({ cikis: null, donus: false, haritaUyg: 'google', googleAnahtar: '', bolge: '' }, oku('ks-ayar', {}));
let gun = oku('ks-gun', null);           // { tarih, ornek, paketler: [...], rota }
let ogrenilen = oku('ks-ogrenilen', {}); // adres anahtarı → { lat, lng, t }
const onbellek = oku('ks-onbellek', {}); // adres anahtarı → { lat, lng, kalite, t } (Google sonucu, en çok 30 gün)
let googleDurum = '', googleDur = false;   // googleDur: anahtar / sınır hatası — yeni anahtara ya da yeniden sınamaya dek sorulmaz
const GOOGLE_AYLIK = 9500;               // ücretsiz sınır ayda 10.000: uygulama bunun üstüne HİÇ sormaz
let googleSayac = oku('ks-google-sayac', { ay: '', n: 0 });
const YER_AYLIK = 4000;                  // yer adı araması (Places Text Search Pro) ayda 5.000'e kadar ücretsiz, sonrası adres aramasından altı kat pahalı
let yerSayac = oku('ks-yer-sayac', { ay: '', n: 0 }), yerKapali = false;   // yerKapali: bu anahtarda Places açık değil — adres araması yine çalışır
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
        p.kat != null ? `Kat ${p.kat}` : '', p.mahalle ? `${p.mahalle} Mah.` : ''].filter(Boolean).join(' · ');
}
const hedefYazisi = (p) => [p.sokakAd ? `${p.sokakAd}${p.kapi != null ? ` No:${p.kapi}${p.kapiHarf || ''}` : ''}` : '', p.sokakAd && p.kapi != null ? '' : p.site || p.apt || '',   // sokak + kapı belliyken site adı Google'ı başka kapıya çekiyor (12-27: No:14A → No:22)
    p.mahalle ? `${p.mahalle} Mahallesi` : '', 'Kuşadası', 'Aydın'].filter(Boolean).join(', ');
const sure = (sn) => sn < 90 ? `${Math.round(sn)} sn` : `${Math.round(sn / 60)} dk`;
const uzaklik = (m) => m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`;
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
async function yerAra(metin) {
    if (yerKapali || yerSayisi() >= YER_AYLIK) return [];
    const r = await fetch(`https://places.googleapis.com/v1/places:searchText?${new URLSearchParams({ key: ayar.googleAnahtar, fields: 'places.displayName,places.formattedAddress,places.location' })}`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ textQuery: metin, languageCode: 'tr', regionCode: 'TR', pageSize: 10, locationRestriction: { rectangle: { low: { latitude: KUTU.g[0], longitude: KUTU.b[0] }, high: { latitude: KUTU.g[1], longitude: KUTU.b[1] } } } }) });
    if (!r.ok) { yerKapali = r.status !== 429; return []; }   // 403: bu anahtarda Places kapalı — bir daha sorulmaz, adres aramasının durumu değişmez
    yerSayac.n = yerSayisi() + 1; yaz('ks-yer-sayac', yerSayac);
    return ((await r.json()).places || []).map((x) => ({ ad: x.displayName?.text || '', adres: x.formattedAddress || '', lat: x.location?.latitude, lng: x.location?.longitude })).filter((x) => icinde(x.lat, x.lng));
}
/* Kapısı bulunamayan adres: önce yerin adıyla, sokağı da bilinmiyorsa o sokaktaki işletmelerden. */
async function googleYerden(p, g) {
    try {
        const ad = p.site || p.apt, son = [p.mahalle || '', 'Kuşadası'].filter(Boolean).join(', ');
        const y = ad ? K.yerSec(await yerAra(`${ad}, ${son}`), p) : null;
        if (y) return { lat: y.lat, lng: y.lng, kalite: 'ad' };
        return p.sokakAd && (!g || g.kalite === 'yaklasik') ? K.sokaktanSec(await yerAra(`${p.sokakAd.split(' ').slice(-3).join(' ')}, ${son}`), p) : null;   // uzun ad kısaltılır: "Şehit Er Ali Veli Uzun Sk" 2 yer, "Veli Uzun Sk" 10 yer buluyor
    } catch { return null; }
}
async function konumla(p) {
    const a = anahtar(p), yer = (x, kaynak, ek) => { p.konum = { lat: x.lat, lng: x.lng, kaynak, ...(x === g ? { g: 1 } : {}), ...ek }; };   // g: yer Google'dan (haritada gösterme kuralı) · acik: işletme kaydından
    let g = null;
    const o = K.ogrenilenBul(ogrenilen, p);
    if (o?.tam) return yer(o, 'ogrenildi');
    const ob = onbellek[a];
    if (ob && Date.now() - ob.t < 30 * 864e5) g = ob;
    else if (ayar.googleAnahtar && !googleDur && navigator.onLine !== false && (p.sokakAd || p.site || p.apt)) {
        g = await googleKodla(hedefYazisi(p), p);
        if (g?.kalite !== 'kapi' && !googleDur) g = await googleYerden(p, g) || g;
        if (g) { onbellek[a] = { ...g, t: Date.now() }; yaz('ks-onbellek', onbellek); }
    }
    if (/^(kapi|ad|komsu)$/.test(g?.kalite || '')) return yer(g, g.kalite);
    if (o?.yakin) return yer(o, 'komsu');
    const sk = p.sokakId != null ? soz.sokaklar[p.sokakId] : null, k = sk ? K.sokakKonumu(sk, p.kapi) : null;
    const zayif = sk?.acik === 1;   // sokağı tek bir işletme kaydı biliyor (ölçüm: dörtte biri yanlış yerde) → "yaklaşık", kurye bakar
    if (k?.kaynak === 'sokak-no' && !zayif) return yer(k, 'sokakno');
    if (g?.kalite === 'sokak') return yer(g, 'sokak');
    if (o) return yer(o, 'sokak');       // bu sokakta bir kapı biliniyor (uzak numara)
    if (k) return zayif ? yer(k, 'yaklasik', { acik: 1 }) : yer(k, 'sokak');
    const ks = p.sokakAd && p.sokakId == null ? K.komsuSokak(soz, p.sokakAd, p.mahalle) : null;
    if (ks) return yer(ks, 'yaklasik', { acik: 1 });   // 514. Sokak haritada yok: 509 ile 519'un orası
    if (g) return yer(g, 'yaklasik');    // Google yalnız mahalleyi buldu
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

/* ---------- rota ---------- */
/* NUMARA KİLİDİ: numaralar paketlerin üstüne yazılınca (ya da yüklemede söylenince) artık değişmez; sonradan eklenen paket sıradaki numarayı alır,
   GİDİŞ sırası yine en kısa yoldur. İlk teslimle birlikte kendiliğinden kilitlenir. */
const kilitli = () => !!gun?.kilit || !!gun?.paketler.some((p) => p.durum !== 'bekliyor');
const durakAnahtari = (p) => K.kapiAnlatir(p) || p.sokakAd ? anahtar(p) : `?${p.no}`;   // yalnız mahallesi okunan iki paket "aynı adres" DEĞİL
function rotaKur({ baslangic = null, etiketKoru = false } = {}) {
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
            : gruplar.find((x) => x.anahtar === a);   // numarasız yeni paket, aynı adresteki numaralı durağa katılır
        if (!g) { g = { etiket: etiketKoru && p.sira ? p.sira : null, anahtar: a, konum: { lat: p.konum.lat, lng: p.konum.lng }, paketler: [] }; gruplar.push(g); }
        g.paketler.push(p.no);
    }
    if (!gruplar.length) { gun.rota = { cikis: { ...cikis }, duraklar: [], topS: 0, topM: 0, zaman: Date.now() }; gunKaydet(); return true; }
    const izinli = (g) => { const p = paket(g.paketler[0]); return (p.konum.kaynak === 'sokak' || p.konum.kaynak === 'sokakno') && p.sokakId != null ? soz.sokaklar[p.sokakId].e : null; };
    const yC = K.yaslan(ag, cikis.lat, cikis.lng);
    const ys = gruplar.map((g) => K.yaslan(ag, g.konum.lat, g.konum.lng, izinli(g)));
    const N = gruplar.length + 1;
    const M = K.matrisKur(ag, [yC, ...ys]);
    const sira = K.rotaCoz(M.S, N, { donus: ayar.donus, sureMs: 900 });
    // aynı noktaya düşen ardışık duraklar (kapı yeri bilinmeyen aynı sokak): kapı numarasına göre sıralanır
    for (let i = 0; i < sira.length;) {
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
        const s = M.S[onceki * N + i], m = M.M[onceki * N + i];
        topS += s; topM += m; onceki = i;
        const no = g.etiket || ++son;
        for (const pn of g.paketler) paket(pn).sira = no;
        return { no, anahtar: g.anahtar, konum: g.konum, paketler: g.paketler, s, m, yasla: { lat: ys[i - 1].lat, lng: ys[i - 1].lng, d: Math.round(ys[i - 1].d) } };
    });
    if (ayar.donus) { topS += M.S[onceki * N]; topM += M.M[onceki * N]; }
    gun.rota = { cikis: { ...cikis }, duraklar, topS, topM, zaman: Date.now(), buradan: !!baslangic };
    gunKaydet();
    return true;
}

/* ---------- işleme (Sırala) ---------- */
const listeVar = () => !!(gun && gun.tarih === bugun() && !gun.ornek && gun.paketler.length);
async function isle(metin, { ekle = false } = {}) {
    const parcalar = K.paketlereBol(metin);
    if (!parcalar.length) { tost('Yazı bulunamadı'); return; }
    if (!ekle || !gun || gun.tarih !== bugun()) { gun = { tarih: bugun(), ornek: false, paketler: [], rota: null }; ham.clear(); }
    let enBuyuk = Math.max(0, ...gun.paketler.map((p) => p.no));
    const yeni = parcalar.map((x) => paketOlustur(ekle ? ++enBuyuk : x.no, x.metin));
    // aynı numara iki kez geldiyse (elle bölünmüş metin) sırayla yeniden numarala
    if (!ekle && new Set(yeni.map((p) => p.no)).size !== yeni.length) yeni.forEach((p, i) => { p.no = i + 1; });
    gun.paketler.push(...yeni);
    await sirala(yeni);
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
        ciz(); ayarAc();
        return;
    }
    rotaKur({ etiketKoru: kilitli() });
    $('#ilerlemeCubuk').style.width = '100%';
    $('#isleniyor').hidden = true;
    $('#yukleUyari').innerHTML = '';
    ciz();
    sekme('rota');
}

/* ---------- tek tek ekleme ("Metni Tara" ya da elle) — sıralama sonda bir kez ---------- */
function bugununListesi() { if (!gun || gun.tarih !== bugun() || gun.ornek) { gun = { tarih: bugun(), ornek: false, paketler: [], rota: null }; ham.clear(); } return gun; }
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
    $('#oKm').textContent = r ? (r.topM / 1000).toFixed(1) : 0;
    $('#oDk').textContent = r ? Math.round(r.topS / 60) : 0;
    const c = r?.cikis || ayar.cikis;
    $('#cikisYazi').textContent = c ? `Çıkış: ${c.ad || 'seçilen nokta'}${ayar.donus ? ' · sonunda dönüş var' : ''}` : 'Çıkış noktası seçilmedi (Ayarlar).';
    const top = gun?.paketler.length || 0, biten = gun ? gun.paketler.filter((p) => p.durum !== 'bekliyor').length : 0;
    $('#gunIlerleme').hidden = !biten;
    $('#gunCubuk').style.width = top ? `${Math.round((biten / top) * 100)}%` : '0';
    $('#gunYazi').textContent = `${biten} / ${top} paket bitti`;
    $('#tumDuraklar').textContent = `Sıradaki ${durakSiniri()} durak`;
    $('#ekleKutu').hidden = !listeVar();
    $('#ekleYazi').textContent = `Bugünkü ${top} pakete ekle`;
}
const adresiYok = () => (gun?.paketler || []).filter((p) => !p.konum && p.durum === 'bekliyor');
const konumuKaba = () => (gun?.paketler || []).filter((p) => p.konum && KABA.has(p.konum.kaynak) && p.durum === 'bekliyor');
const kontrolluk = () => (gun?.paketler || []).filter((p) => p.kontrol && p.konum && !KABA.has(p.konum.kaynak) && p.durum === 'bekliyor');   // kameranın iki okuması tutmadı
function uyariCiz() {
    const kutu = $('#rotaUyari');
    if (!gun) { kutu.innerHTML = ''; return; }
    const yok = adresiYok(), kaba = konumuKaba(), net = kontrolluk();
    $('#s-rota').classList.toggle('once-duzelt', yok.length + kaba.length + net.length > 0 && !gun.paketler.some((p) => p.durum !== 'bekliyor'));   // sabah: önce adresler
    let h = '';
    if (gun.tarih !== bugun()) h += `<div class="uyari"><b>Bu liste ${kac(gun.tarih)} tarihli.</b> Yeni gün için Ayarlar → Günü bitir.</div>`;
    if (gun.ornek) h += '<div class="uyari"><b>Örnek liste.</b> Adlar ve numaralar uydurma; çıkış noktası örnek. Gerçek gün için Ayarlar → Günü bitir.</div>';
    if (yok.length + kaba.length + net.length) {
        const yakl = kaba.filter((p) => p.konum.kaynak === 'yaklasik').length, orta = kaba.length - yakl, n = yok.length + orta, anahtarOner = n + yakl >= 3 && !ayar.googleAnahtar;   // birkaç adres elle düzeltilir; çoğu kabaysa asıl eksik anahtar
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
    for (const d of kalanlar.slice(1)) parca.push(`<div class="ara">öncekinden ${uzaklik(d.m)} · ${sure(d.s)}</div>`, durakKarti(d));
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
const googleVar = () => !!(ayar.cikis?.g || gun?.rota?.cikis?.g || gun?.paketler.some(googledan));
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
    $('#haritaYazi').textContent = secimIstegi ? secimYazi : zeminsiz ? `Google haritası açılamadı (${gNeden}). Google'ın bulduğu yerler başka haritada gösterilemediği için zemin boş; sıra doğru.` : 'Numaralı noktalar rota sırasıdır.';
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
function yenidenSirala() {
    if (!ayar.cikis && !gun?.rota?.cikis) { ciz(); return; }
    const tam = !kilitli();
    rotaKur({ etiketKoru: !tam, baslangic: tam ? null : gun.rota?.buradan ? gun.rota.cikis : null });
    ciz();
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
function anahtariDegistir(a) { ayar.googleAnahtar = a; googleDur = false; googleDurum = ''; yerKapali = false; }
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
    /* Çekilmiş fotoğraflar: [{ metin, barkodlar }] — aynı paketin ikinci fotoğrafı barkodundan tanınır, eklenmez. */
    async toplu(liste) {
        bugununListesi();
        let no = Math.max(0, ...gun.paketler.map((p) => p.no)), zaten = 0, tamamlanan = 0; const yeni = [];
        for (const x of liste || []) {
            const { metin = '', barkodlar = [] } = typeof x === 'string' ? { metin: x } : x;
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
        if (zaten || tamamlanan) tost([`${eklenen} paket eklendi`, tamamlanan && `${tamamlanan} paketin adresi tamamlandı`, zaten && `${zaten} fotoğraf tekrar`].filter(Boolean).join(', '));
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
        ayar.donus = $('#donus').checked; ayar.haritaUyg = $('#haritaUyg').value; ayar.bolge = $('#bolge').value;
        ayarKaydet(); ciz(); tostuTasi();
        /* Anahtar liste kurulduktan sonra girildi: yeri kesin olmayan paketler Google'a sorulur (mahalle ortasında duranlar kapısına gider). */
        const kaba = ayar.googleAnahtar && ayar.googleAnahtar !== islenenAnahtar && !googleDur ? (gun?.paketler || []).filter((p) => p.durum === 'bekliyor' && !KESIN.has(p.konum?.kaynak)) : [];
        islenenAnahtar = ayar.googleAnahtar;
        if (kaba.length) { tost(`${kaba.length} adres Google'da aranıyor…`); await hepsiniKonumla(kaba); gunKaydet(); yenidenSirala(); tost(googleDur ? `Google: ${googleDurum}` : 'Adresler yenilendi'); }
        if (gBetik && gBetik.dataset.anahtar !== ayar.googleAnahtar) location.reload();   // Google harita betiği sayfada bir kez yüklenir: yeni anahtar yenilemeyle geçer
        if (gun?.rota && $('#yukleUyari').innerHTML) { $('#yukleUyari').innerHTML = ''; sekme('rota'); }   // çıkış noktası şimdi seçildi: sıra hazır
    });
    $('#duzelt').addEventListener('close', () => { tostuTasi(); if (kuyrukBoy && !secimIstegi) { kuyruk = []; kuyrukBoy = 0; yenidenSirala(); } });
    $('#metin').addEventListener('input', siralaDugmesi);
    $('#sirala').addEventListener('click', async () => {
        let m = $('#metin').value.trim();
        if (!m) {
            try { m = await panodan(); } catch { tost('Pano okunamadı — kutuya uzun bas, “Yapıştır” de'); $('#metin').focus(); return; }
            if (!m) { tost('Pano boş — önce fotoğrafları oku'); return; }
            if (!/#{2,}\s*PAKET/i.test(m) && !K.etiketCoz(m).sokaklar.length) { $('#metin').value = m; siralaDugmesi(); tost('Panodaki yazıda adres görünmüyor — bak, doğruysa Sırala'); return; }
        }
        $('#sirala').disabled = true;
        try { await isle(m, { ekle: listeVar() && $('#ekleSec').checked }); } finally { $('#sirala').disabled = false; siralaDugmesi(); }
    });
    $('#tekEkle').addEventListener('click', tekEkle);
    const simdi = async () => {
        if (!gun?.paketler?.length) { tost('Önce paket ekle'); return; }
        if (!ayar.cikis) { tost('Önce çıkış noktasını seç'); ayarAc(); return; }
        await hepsiniKonumla(gun.paketler.filter((p) => !p.konum));
        rotaKur({ etiketKoru: kilitli() }); ciz(); sekme('rota');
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
            rotaKur({ baslangic: { lat: k.lat, lng: k.lng, ad: 'şu anki konum' }, etiketKoru: true }); ciz(); tost('Kalan duraklar buradan sıralandı');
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
        const t = e.target.closest('[data-duzelt],[data-teslim],[data-olmadi],[data-geri],#sirayla,#simdiSirala,#anahtaraGit,#kAnahtar,#kCikisSec,#kGec');
        if (!t) return;
        if (t.id === 'sirayla') siraylaDuzelt();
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
    window.addEventListener('hashchange', anahtarBaglantisi);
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
        gun = null; ham.clear(); sil('ks-gun');
        $('#ayarlar').close(); ciz(); sekme('yukle'); tost('Liste silindi');
    });
    $('#kilit').addEventListener('change', () => {
        if (!gun) return;
        gun.kilit = $('#kilit').checked; gunKaydet();
        if (gun.kilit) tost('Numaralar sabit: yeni paket sona numara alır'); else { yenidenSirala(); tost('Numaralar baştan verildi'); }
    });
    $('#yTara').addEventListener('click', () => yerelIste('tara'));
    $('#yFoto').addEventListener('click', () => yerelIste('foto'));
    $('#yYukle').addEventListener('click', () => yerelIste('tara', { yukleme: true }));
}

/* ---------- açılış ---------- */
async function ac() {
    $('#tarih').textContent = new Date().toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' });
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
    anahtarBaglantisi();
    if ('serviceWorker' in navigator && window.isSecureContext && !yerel) navigator.serviceWorker.register('sw.js').catch(() => {});   // https ya da localhost
    yerelIste('hazir');
}
window.__kargo = { durum: () => ({ ayar, gun, ogrenilenSayisi: Object.keys(ogrenilen).length, googleDurum, googleDur, googleSayi: googleSayisi(), harita: { google: !!gHazir, neden: gNeden } }) };   // sınama için (salt okuma)
ac();
})();
