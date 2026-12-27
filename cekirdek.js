/* Kargo Sırası — çekirdek: etiket yazısını ayrıştırma · sokak sözlüğü · yol ağı · sıralama.
   Tarayıcıda <script src="cekirdek.js"> (window.KargoCekirdek), Node'da require('./cekirdek.js').
   GİZLİLİK: alıcının adı ve telefonu hiçbir alana yazılmaz — ham metin yalnız ayrıştırılırken okunur. */
(function (kok) {
'use strict';

/* ---------- düzleme (araclar/osm-hazirla.py duz() ile BİREBİR) ---------- */
const HARF = { ş: 's', ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ü: 'u', â: 'a', î: 'i', û: 'u', ê: 'e',
    Ş: 's', Ç: 'c', Ğ: 'g', I: 'i', İ: 'i', Ö: 'o', Ü: 'u', Â: 'a', Î: 'i', Û: 'u', Ê: 'e' };
const ascii = s => String(s ?? '').replace(/[şçğıöüâîûêŞÇĞIİÖÜÂÎÛÊ]/g, c => HARF[c]).toLowerCase().replace(/̇/g, '');
const duz = s => ascii(s).replace(/[^a-z0-9]+/g, ' ').trim();
const hafif = s => ascii(s).replace(/\s+/g, ' ').trim();   // noktalama kalır (No:12/3 ayrımı için)

const TURLER = [
    ['sokak', ['sokagi', 'sokak', 'sok', 'sk']], ['cadde', ['caddesi', 'cadde', 'cad', 'cd']],
    ['bulvar', ['bulvari', 'bulvar', 'bulv', 'blv', 'bul']], ['yol', ['yolu', 'yol']],
    ['meydan', ['meydani', 'meydan']], ['cikmaz', ['cikmazi', 'cikmaz']], ['yokus', ['yokusu', 'yokus']],
    ['kume', ['kume evleri', 'kume evler']], ['site', ['sitesi', 'site']], ['kordon', ['kordonu', 'kordon']],
];
const TUR_SOZ = {};
for (const [tur, kel] of TURLER) for (const k of kel) if (!k.includes(' ')) TUR_SOZ[k] = tur;
/* KARŞILAŞTIRMA BİÇİMİ: ad İÇİNDEKİ tür sözcükleri tek biçime ("Sanayi Caddesi 8. Sokak" ↔ etikette "Sanayi Cad. 8. Sk.") — 12-18 sözlük taraması */
const KANON = {};
const KISA = { sokak: 'sk', cadde: 'cd', bulvar: 'blv', yol: 'yl', meydan: 'myd', cikmaz: 'ckm', yokus: 'yks', site: 'st', kordon: 'krd', kume: 'km' };
for (const [tur, kel] of TURLER) for (const k of kel) if (!k.includes(' ')) KANON[k] = KISA[tur];
const kanon = (w) => w.map((x) => KANON[x] || x).join('');
const MAH_SOZ = new Set(['mah', 'mahallesi', 'mahalesi', 'mahalle', 'mh']);
/* OCR RAKAM KARIŞMASI (12-18 gürültü taraması %77): harfli sözcükte 1 ↔ l, 0 ↔ o ("Aslan1ar", "T0prak"). En az 2 harfli ve yalnız 0/1 rakamlı
   sözcükte düzeltilir; yalnız rakam ("1064", "505 2") ve kapı numarası ("12a" — tek harf) dokunulmaz. */
const ocrDuz = (w) => (/[a-z].*[a-z]/.test(w) && /\d/.test(w) && !/[2-9]/.test(w)) ? w.replace(/1/g, 'l').replace(/0/g, 'o') : w;
function ayir(ad) {
    const d = duz(ad);
    for (const [tur, kel] of TURLER) for (const k of kel) if (d.endsWith(' ' + k)) return [d.slice(0, -k.length - 1).trim(), tur];
    return [d, ''];
}

/* ---------- küçük araçlar ---------- */
function lev(a, b, sinir = 99) {
    if (a === b) return 0;
    if (Math.abs(a.length - b.length) > sinir) return sinir + 1;
    let onc = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
        const sat = [i]; let enAz = i;
        for (let j = 1; j <= b.length; j++) {
            sat[j] = Math.min(onc[j] + 1, sat[j - 1] + 1, onc[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
            if (sat[j] < enAz) enAz = sat[j];
        }
        if (enAz > sinir) return sinir + 1;
        onc = sat;
    }
    return onc[b.length];
}
const rakamlar = s => (s.match(/\d+/g) || []).join(' ');
function benzerlik(a, b) {   // boşluksuz düzlenmiş iki ad; rakamlar BİREBİR tutmalı ("2334" ≠ "2335")
    if (rakamlar(a) !== rakamlar(b)) return 0;
    const L = Math.max(a.length, b.length);
    if (!L) return 0;
    return 1 - lev(a, b, Math.ceil(L * 0.3)) / L;
}
function metreXY(lat) { return [111320 * Math.cos(lat * Math.PI / 180), 110540]; }
function mesafe(a, b) { const [kx, ky] = metreXY((a.lat + b.lat) / 2); return Math.hypot((a.lng - b.lng) * kx, (a.lat - b.lat) * ky); }
function tohumluRastgele(t) { return () => { t |= 0; t = (t + 0x6D2B79F5) | 0; let x = Math.imul(t ^ (t >>> 15), 1 | t); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; }; }

/* ---------- etiket yazısını paketlere bölme ---------- */
/* KURYE UYGULAMASININ LİSTESİ (12-27): etiket fotoğrafı yerine gün listesinin EKRAN GÖRÜNTÜLERİ okutulabilir. Bir görüntüde birkaç kart olur; her kart
   "ad · «1. grup» rozeti · adres satırları" sırasıyla okunur, soldaki sıra numaraları kendi satırında durur. Ad yalnız bellekte, tekrarı tanımak için
   kullanılır; dönen listede yoktur. Görüntüler birbirinin üstüne biner: aynı kart iki görüntüde de varsa bir kez alınır, iyi okunanı kalır; aynı
   görüntüdeki iki kart ise iki pakettir. Dönen: null (liste değil) ya da [{ kim, listeNo, metin }]; altta yalnız adı görünen kart varsa dizinin
   `yarim` özelliği o addır. */
const GRUP_RE = /^\W{0,3}[\dil|]{1,2}\s*[.,:]?\s*grup\W*$/;
const GRUP_SONDA = /^(.*\S)\s+([\dıiIl|]{1,2}\s*[.,:]?\s*grup\W*)$/i;   // ad ile rozet aynı satırda okunduysa
const CERCEVE_RE = /^\W*(?:harita|liste|isim ?\/? ?barkod.*|.*bekleyenleri gizle|\d+ ?dk|dagitim|\d{1,2}:\d{2}.*)\W*$/;
const YER_IPUCU = /\b(sitesi|site|residence|residance|rezidans|otel|oteli|hotel|konutlari|evleri|villalari|villa|plaza|avm|apartmani|apt|market|okulu|hastanesi|belediyesi|pansiyon|kume)\b/;
const adresIzi = (s) => /\d/.test(s) || GUCLU_IPUCU.test(duz(s)) || YER_IPUCU.test(duz(s));
const AD_GIBI = /^\p{L}{2,}(?:\s+\p{L}[\p{L}.]*){1,3}$/u;   // "Ad Soyad": rakamsız, noktalamasız iki–dört söz
function listeKartlari(metin) {
    const l = String(metin || '').split(/\n|\s{2,}/).map((s) => s.trim()).filter(Boolean)   // aynı satırdaki sütunlar iki boşlukla gelir ("24  Kat:2 Daire:5")
        .flatMap((s) => { const m = /slot/i.test(s) ? null : GRUP_SONDA.exec(s); return m ? [m[1], m[2]] : [s]; });
    const h = l.map(hafif), rozet = h.flatMap((s, i) => (GRUP_RE.test(s) ? [i] : []));
    if (!rozet.length || !(rozet.length > 1 || (h.some((s) => /^\W*liste\W*$/.test(s)) && h.some((s) => /^\W*harita\W*$/.test(s))))) return null;
    const sira = (s) => /^\d{1,3}$/.test(s), bas = l.slice(0, Math.max(0, rozet[0] - 1)).filter(sira).map(Number);
    const kartlar = rozet.map((b, k) => {
        const son = k + 1 < rozet.length ? rozet[k + 1] - 1 : l.length, adres = [], sonra = [];   // sonraki kartın adı, rozetinin bir üst satırında
        for (let i = b + 1; i < son && !/\bslot\b/.test(h[i]); i++) if (!CERCEVE_RE.test(h[i])) adres.push(l[i]);
        while (adres.length && sira(adres[adres.length - 1])) sonra.unshift(Number(adres.pop()));   // adresin ARDINDAKİ sayı sonraki kartın sırasıdır; içindeki ("438") sokaktır
        /* Uzun ad alt satıra taşar ("… YILMAZ" + "KAYA"): adresin başındaki ipucusuz kısa satır addır; adrese karışırsa sokak adı sanılıp saklanırdı. */
        while (adres.length > 1 && adres[0].split(/\s+/).length < 4 && !adresIzi(adres[0])) adres.shift();
        /* Adres "… KUŞADASI Aydın" diye biter. Ardından gelen satır ya düğmenin altında kalan yarım yazıdır ya da rozeti ekrana sığmamış sonraki kartın ADI. */
        const bit = adres.reduce((s, x, i) => (/\b(kusadasi|aydin)\b/.test(duz(x)) ? i : s), -1), artik = [];
        if (bit >= 0) artik.push(...adres.splice(bit + 1)); else while (adres.length > 1 && !adresIzi(adres[adres.length - 1])) artik.unshift(adres.pop());
        return { kim: duz(l[b - 1] || ''), listeNo: null, metin: adres.join(' '), adres, sonra, artik };
    });
    const yarim = kartlar[kartlar.length - 1].artik.filter((s) => AD_GIBI.test(s) && !adresIzi(s)).map(duz).pop() || '';
    const artan = (d) => d.length === kartlar.length && d.every((n, i) => !i || n >= d[i - 1]);
    const disi = [...bas, ...kartlar.flatMap((k) => k.sonra)];
    if (artan(disi)) disi.forEach((n, i) => { kartlar[i].listeNo = n; });
    else {   // yukarıdan aşağı okuma: numara kartın kendi satırları arasında, yanında sokak numarası ("438") da olabilir → listede geriye gitmeyen en küçüğü
        let once = 0;
        const sec = kartlar.map((k, i) => {
            const aday = [...(i ? kartlar[i - 1].sonra : bas), ...k.adres.filter(sira).map(Number)].filter((n) => n >= once);
            return aday.length ? (once = Math.min(...aday)) : null;
        });
        if (bas.length < 2 || sec.every((n) => n != null)) kartlar.forEach((k, i) => {   // numaralar kart kart araya yazılmışsa okunamayan yalnız kendi kartında eksik kalır
            if (sec[i] == null) return;
            const yer = k.adres.findIndex((s) => sira(s) && Number(s) === sec[i]);
            k.listeNo = sec[i]; if (yer >= 0) k.adres.splice(yer, 1); k.metin = k.adres.join(' ');
        });
    }
    return Object.assign(kartlar.filter((k) => k.metin).map(({ kim, listeNo, metin: m }) => ({ kim, listeNo, metin: m })), yarim ? { yarim } : {});
}
/* TARAYICIDA OKUNAN GÖRÜNTÜ (Android / bilgisayar): okuyucu renkli "1. grup" rozetini çoğu kartta göremiyor (ölçüm 12-27: 4 görüntüde 13 rozetten 3–5'i),
   ama yerler çok düzenli: kart içinde satır aralığı yazı boyunun 1–1,8 katı, kartlar arasında 2,6–3 katı; numara solda, yazı ortada. Kartlar yerlerinden
   ayrılır, sonuç listeKartlari'nın bildiği düzende yazılır (numara · ad · "1. grup" · adres). Liste değilse satırlar yukarıdan aşağı verilir.
   @param {{t: string, x: number, x1: number, y: number, h: number}[]} sozcukler  yerler görüntünün eni / boyuna oranla (0–1) */
function yerlerdenYazi(sozcukler) {
    const orta = (s) => s.y + s.h / 2, satirlar = [];
    for (const s of [...sozcukler].filter((x) => String(x.t || '').trim()).sort((a, b) => orta(a) - orta(b))) {
        const o = satirlar[satirlar.length - 1];
        if (o && Math.abs(orta(o[0]) - orta(s)) < Math.min(o[0].h, s.h) * 0.6) o.push(s); else satirlar.push([s]);
    }
    /* Aynı yükseklikte duran ama arası açık sözler ayrı sütundur: numara · yazı · rozet. */
    const parca = [];
    for (const st of satirlar) {
        let p = null;
        for (const s of st.sort((a, b) => a.x - b.x)) {
            if (p && s.x - p.x1 < 0.045) { p.t += ` ${s.t}`; p.x1 = s.x1; p.y = Math.min(p.y, s.y); p.h = Math.max(p.h, s.h); } else { p = { t: s.t, x: s.x, x1: s.x1, y: s.y, h: s.h }; parca.push(p); }
        }
    }
    const duzYazi = () => { let o = null, y = ''; for (const p of parca) { y += o == null ? p.t : Math.abs(orta(p) - orta(o)) < p.h * 0.6 ? `  ${p.t}` : `\n${p.t}`; o = p; } return y; };
    const h = parca.map((p) => hafif(p.t)), bul = (re) => parca.filter((_, i) => re.test(h[i]));
    const baslik = [...bul(/isim ?\/? ?barkod/), ...bul(/bekleyenleri gizle/)], altlik = bul(/^\W*dagitim\W*$|\bslot\b/);   // başlık mor zeminde beyaz yazı: okuyucu çoğu kez göremiyor, alttaki tarih satırı hep okunuyor
    const ust = Math.max(0.035, ...baslik.map((p) => p.y + p.h)), alt = Math.min(1, ...altlik.map((p) => p.y));
    const icerde = parca.filter((p) => p.y > ust && orta(p) < alt), numara = icerde.filter((p) => p.x < 0.2 && /^\d{1,3}$/.test(p.t.trim()));
    const belli = baslik.length || bul(/\bslot\b/).length || (bul(/^\W*liste\W*$/).length && bul(/^\W*harita\W*$/).length);   // ekranın kendi yazıları: bu kesin kurye listesi
    if (!belli && !(numara.length && altlik.length)) return duzYazi();
    const ortadakiler = icerde.filter((p) => p.x >= 0.25 && p.x < 0.7 && !GRUP_RE.test(hafif(p.t))), boylar = ortadakiler.map((p) => p.h).sort((a, b) => a - b), boy = boylar[Math.floor(boylar.length / 2)] || 0;
    const yazi = ortadakiler.filter((p) => p.h < boy * 2), satir = [];   // iki kat boylu "yazı", kartın üstüne binen düğmenin simgesidir
    for (const p of yazi) { const o = satir[satir.length - 1]; if (o && Math.abs(orta(o) - orta(p)) < Math.min(o.h, p.h) * 0.6) o.t += ` ${p.t}`; else satir.push({ ...p }); }
    if (satir.length < 2) return duzYazi();
    /* Halkadaki sayı harf gibi okunmuş olabilir ("27" → "VA", "32" → "ÖZ"): numara yazılmaz ama orada bir kart olduğu bellidir. */
    const bozuk = icerde.filter((p) => p.x > 0.03 && p.x1 < 0.22 && p.h < boy * 1.8 && !numara.includes(p) && /^.{1,3}$/u.test(p.t.replace(/[^\p{L}\d?]/gu, '')));
    const kartlar = [];
    for (const p of satir) { const k = kartlar[kartlar.length - 1]; if (k && p.y - k[k.length - 1].y < boy * 2.6) k.push(p); else kartlar.push([p]); }
    /* Numara kartın ORTASINDA durur → üst kenar, alt kenarın numaraya göre yansımasıdır. Okunamayan bir satır kartı ikiye bölmüşse (tek kalan ad) ya da ad hiç
       okunmamışsa buradan anlaşılır; yoksa adresin ilk satırı ad sanılıp atılırdı. */
    const altKenar = (k) => k[k.length - 1].y + k[k.length - 1].h, noBul = (k) => { const icinde = (n) => orta(n) > k[0].y - boy && orta(n) < altKenar(k) + boy; return numara.find(icinde) || bozuk.find(icinde); };
    const cikti = ['Harita', 'Liste'], artik = []; let sayi = 0;
    kartlar.forEach((k, i) => {
        const no = noBul(k), bas = no ? 2 * orta(no) - altKenar(k) : null, once = kartlar[i - 1];
        const s = k.map((p) => p.t), sonda = i === kartlar.length - 1;
        if (k.length < 2 && !(no && bas < k[0].y - boy)) { if (sonda) artik.push(s[0]); return; }   // tek satır: altta yarım kalan kartın adı ya da üstte kalanın son satırı
        /* Halkası görünmeyen BAŞTAKİ kart üstten kesilmiştir, bütünü önceki görüntüdedir (hiç numara okunamadıysa: ad gibi başlayan ve altında adres olan alınır).
           SONDAKİ kart, adının altında adres görünüyorsa alınır: bütünü sonraki görüntüdeyse listeleriAc birleştirir, değilse paket kaybolmaz. */
        if (!no && (i === 0 || sonda) && (adresIzi(s[0]) || !s.slice(1).some(adresIzi) || (!sonda && (numara.length || bozuk.length)))) { if (sonda) artik.push(...s); return; }
        if (once?.length === 1 && (no ? Math.abs(once[0].y - bas) < boy * 1.5 : i > 1)) s.unshift(once[0].t); else if (no && k[0].y - bas > boy * 1.5) s.unshift('?');
        cikti.push(...(numara.includes(no) ? [no.t.trim()] : []), s[0], '1. grup', ...s.slice(1)); sayi++;
    });
    return sayi ? [...cikti, ...artik].join('\n') : duzYazi();
}
const kucukAra = (diziler) => { const l = diziler.flatMap((d) => d.slice(1).map((v, i) => v - d[i])).filter((v) => v > 0).sort((a, b) => a - b); return l[Math.floor(l.length / 4)] || 0; };   // en sık görülen küçük ara
/* Kartın kaç satırı ad, kaçı adres (12-27, dört gerçek görüntünün taban çizgileri; adım = adres satırlarının arası): alt satıra taşan ad 1,14 · addan adrese
   1,30 · kutunun tepesinden ilk ada 1,39 · son satırdan kutunun altına 0,66. Kutunun boyu kesin bilindiğinden adres satırları ALTTAN sayılır: tabanı alttan tam
   adıma oturan satır adrestir; ad hep 0,30 · 0,44 · 0,58 kaçık durur. Altı ekranla kesik kartta aynı hesap tepeden yapılır.
   Dönen: kart başına { n: ad satırı sayısı, eksik: okunamayan ara adres satırı } — taban çizgisi yoksa null. */
function adSayisi(bolum, kutular) {
    const dolu = bolum.flat(); if (!dolu.length || dolu.some((s) => !s.b)) return null;
    const q = kucukAra(bolum.map((l) => l.map((s) => s.b))), yakin = bolum.flatMap((l) => l.slice(1).map((s, i) => s.b - l[i].b)).filter((a) => a > q * 0.93 && a < q * 1.07), adim = yakin.reduce((a, b) => a + b, 0) / (yakin.length || 1);
    if (!adim) return null;
    const dipler = kutular.map((k, i) => (!k.alt && bolum[i].length ? (k.y1 - bolum[i].at(-1).b) / adim : 0)).filter((d) => d > 0.5 && d < 0.82).sort((a, b) => a - b), dip = dipler[Math.floor(dipler.length / 2)] ?? 0.66;
    return kutular.map((k, i) => {
        const l = bolum[i].map((s) => s.b); let n = l.length, sira = [];                                     // sira: adres satırının alttan (ya da tepeden) kaçıncı olduğu
        if (!k.alt) {
            const u = l.map((b) => (k.y1 - b) / adim - dip), tam = u.map((v) => Math.abs(v - Math.round(v)) < 0.14);
            if (tam.includes(true)) n = tam.indexOf(true); else if (k.ust) n = 0;
            sira = u.slice(n).map(Math.round);
        } else if (k.ust) n = 0;
        else if (l.length) {
            const t = l.map((b) => (b - l[0]) / adim), ilk = (l[0] - k.y0) / adim, uzak = (v, l) => Math.min(...l.map((x) => Math.abs(v - x)));
            if (ilk > 1.9) n = 0;                                                                            // ad hiç okunamamış
            else { let enAz = Infinity; for (let a = 1; a < 5; a++) { const adlar = Array.from({ length: a }, (_, j) => j * 1.14), bas = (a - 1) * 1.14 + 1.3, kayma = t.reduce((s, v) => s + Math.min(uzak(v, adlar), v > bas - 0.3 ? Math.abs(v - bas - Math.round(v - bas)) : 1), 0); if (kayma < enAz - 0.03) { enAz = kayma; n = t.filter((v) => v < bas - 0.08).length; } } }
        }
        return { n, eksik: sira.slice(1).reduce((s, v, j) => s + Math.max(0, sira[j] - v - 1), 0) };
    });
}
/* KARTLARIN KUTUSU BİLİNİYORSA (12-27; sayfa, görüntünün renginden ölçer): kurye uygulamasında her kart renkli bir kutudur, solunda numaralı çubuk, kutular
   arasında beyaz boşluk var. Hangi satır hangi kartın, kaç kart var, hangisi ekranın kenarında kesilmiş — tahmin değil ölçüm: okunamayan kart da listeye girer.
   Ad ile adresin ayrımı (`adSayisi`) satırların taban çizgisinden: alt satıra taşan ad da adrese karışmaz, okunamayan ara satır da bilinir.
   @param {{t: string, x: number, x1: number, y: number, h: number, b?: number}[]} sozcukler  b: satırın taban çizgisi (okuyucu veriyorsa)
   @param {{y0: number, y1: number, ust: boolean, alt: boolean, no: number|null}[]} kutular  ust / alt: kart ekranın üstünde / altında kesilmiş
   @param {number} xt  yazı sütununun başı
   @param {boolean} [bitti]  listenin sonu görünüyor mu (son kartın altında boşluk var); bilinmiyorsa verilmez
   Dönen: [{ kim, listeNo, metin, yarim }] + `bitti`; en alttaki kesik kartın adresi görünmüyorsa o kart dizide yoktur, `yarim` özelliği görünen adıdır. */
function kutudanKartlar(sozcukler, kutular, xt, bitti) {
    const orta = (s) => s.y + s.h / 2, medyan = (l) => l.slice().sort((a, b) => a - b)[Math.floor(l.length / 2)] || 0;
    const yazi = sozcukler.filter((w) => w.x > xt - 0.02 && /[\p{L}\d]/u.test(w.t)), boy = medyan(yazi.map((w) => w.h));
    const bolum = kutular.map((k) => {
        const l = [];
        for (const w of yazi.filter((q) => q.h < boy * 2 && orta(q) > k.y0 && orta(q) < k.y1).sort((a, b) => orta(a) - orta(b))) { const o = l[l.length - 1]; if (o && Math.abs(orta(o[0]) - orta(w)) < boy * 0.7) o.push(w); else l.push([w]); }
        return l.map((s) => ({ y: medyan(s.map(orta)), b: medyan(s.map((w) => w.b || 0)), s: s.sort((a, b) => a.x - b.x) }));
    });
    const adim = kucukAra(bolum.map((l) => l.map((s) => s.y))) || boy * 1.75, tabanli = adSayisi(bolum, kutular);
    const kartlar = []; let yarim = null;
    kutular.forEach((k, i) => {
        const l = bolum[i], olcu = tabanli?.[i];
        let n = olcu ? olcu.n : l.findIndex((s, j) => j > 0 && s.y - l[j - 1].y > adim * 1.22);              // ad bloğunun bittiği yer
        if (!olcu) {                                                                                         // taban çizgisi yok: satır ortalarının arasından
            if (!k.ust && l.length && l[0].y - k.y0 > adim * 1.6) n = 0;                                     // ad satırı hiç okunamamış
            else if (n < 0) n = k.ust ? 0 : l.length; else if (k.ust && n > 2) n = 0;
            if (!k.ust && !k.alt && n === l.length && l.length > 1) n = 1;                                   // boşluk ölçülemedi: ilk satır addır
        }
        const birlesik = (ls) => ls.map((s) => s.s.map((w) => w.t).join(' ')).join(' ').trim();
        const ad = l.slice(0, n).map((s) => ({ s: s.s.filter((w) => w.x < 0.72) })), metin = birlesik(l.slice(n)), kim = duz(birlesik(ad));
        if (k.alt && !adresIzi(metin)) { if (k.y1 - k.y0 > adim * 0.9) yarim = kim; return; }                // altta yalnız adı görünen kart (ince kenarında ad yok)
        if (k.ust && k.no == null && !adresIzi(metin.replace(/ku[sş]adas[ıi]|ayd[ıi]n/giu, ''))) return;     // üstte yalnız "KUŞADASI Aydın" kalmış: bütünü önceki görüntüde
        kartlar.push({ kim, listeNo: k.no ?? null, metin, yarim: k.ust || Boolean(olcu?.eksik) || (k.alt && !/\b(kusadasi|aydin)\b/.test(duz(metin).split(' ').slice(-2).join(' '))) });
    });
    /* Numaralar listede geriye gitmez: sırayı bozan (yanlış okunan) numara silinir, kart kalır. Hangisinin yanlış olduğu belli değilse ikisi de silinir. */
    const dolu = kartlar.filter((k) => k.listeNo != null), no = dolu.map((k) => k.listeNo), bas = [], son = [];   // bas / son: o numarada biten / başlayan en uzun geriye gitmeyen dizi
    no.forEach((n, i) => { bas[i] = 1 + Math.max(0, ...bas.filter((_, j) => j < i && no[j] <= n)); });
    for (let i = no.length - 1; i >= 0; i--) son[i] = 1 + Math.max(0, ...no.flatMap((n, j) => (j > i && n >= no[i] ? [son[j]] : [])));
    const enUzun = Math.max(0, ...bas), dizide = no.map((_, i) => bas[i] + son[i] - 1 === enUzun);
    dolu.forEach((k, i) => { if (!dizide[i] || bas.some((b, j) => j !== i && dizide[j] && b === bas[i])) k.listeNo = null; });
    return Object.assign(kartlar, yarim != null ? { yarim } : {}, bitti == null ? {} : { bitti });
}
const okumaPuani = (m) => {
    const e = etiketCoz(m);
    return 2 * (e.kapi != null) + 2 * (e.sokaklar.length > 0) + 2 * Boolean(e.site || e.apt) + (e.blok != null) + (e.kat != null) + (e.daire != null) + /\bkusadasi\b/.test(duz(m)) + m.length / 1000;
};
const yarimAd = (a, b) => { const [az, cok] = [a.split(' '), b.split(' ')].sort((x, y) => x.length - y.length); return az.length < cok.length && az.some((s) => s.length > 2) && az.every((s) => cok.some((q) => benzerlik(s, q) >= 0.75)); };   // "deneme" ⊂ "deneme yılmaz"
/** İki görüntüdeki iki kart ne kadar aynı (0 = değil). Aday birden çoksa en yüksek puanlısı seçilir: "… Yılmaz" ile "… Yıldız" karışmasın.
    · Numaralar ikisinde de okunduysa aynı olmalı. · Ad ikisinde de varsa benzemeli; numara tutmuyorsa (biri okunamamış) adresin sözleri de örtüşmeli ve kapı
    çelişmemeli. · Adı ekranın üstünde kalmış kart: sözleri neredeyse bütün geçmeli, kapı / daire / blok / kat çelişmemeli. · Yalnız adı görünen (bos) kart: ad
    neredeyse aynı olmalı. Komşular (aynı apartman, başka ad) ayrı kalır. */
function kartPuani(x, k) {
    const ikisi = x.listeNo != null && k.listeNo != null, s = x.kim && k.kim ? benzerlik(x.kim, k.kim) : null;
    if (ikisi && x.listeNo !== k.listeNo) return 0;
    if (x.bos || k.bos) return s >= 0.85 ? s + (x.bos ? 9 : 0) : 0;   // yer tutan önce: aynı kişinin ikinci kolisi birincisinin yerine geçmesin
    const soz = (m) => new Set(duz(m).split(' ').filter((w) => w.length > 1 || /\d/.test(w))), [az, cok] = [soz(x.metin), soz(k.metin)].sort((a, b) => a.size - b.size);
    const ortak = az.size ? [...az].filter((w) => cok.has(w)).length / az.size : 0, a = etiketCoz(x.metin), b = etiketCoz(k.metin), celisir = (l) => l.some((n) => a[n] != null && b[n] != null && a[n] !== b[n]);
    if (s === null) return (ikisi || (!x.kim && x.yarim) || (!k.kim && k.yarim)) && ortak >= 0.8 && !celisir(['kapi', 'daire', 'blok', 'kat']) ? ortak : 0;
    if (s < 0.75) return ortak >= 0.5 && yarimAd(x.kim, k.kim) && !celisir(['kapi', 'daire', 'blok', 'kat']) ? 0.5 + ortak / 4 + ikisi : 0;   // adın bir parçası okunmuş: adres tutmalı
    if (ikisi) return 1 + s + ortak;   // numara + ad tuttu: düğmenin altında kalıp bozuk okunan yazı da aynı karttır
    return ortak >= 0.4 && (s >= 0.95 || !celisir(['kapi'])) ? s : 0;
}
/* Aynı kartın ardından gelen iki kart: listenin sırası sabit olduğundan yerleri aynıdır; numara ve kapı çelişmiyor, sözlerin yarısı tutuyorsa aynı karttır. */
function siradakiMi(x, k) {
    if (x.listeNo != null && k.listeNo != null && x.listeNo !== k.listeNo) return false;
    const soz = (m) => new Set(duz(m).split(' ').filter((w) => w.length > 1 || /\d/.test(w))), [az, cok] = [soz(x.metin), soz(k.metin)].sort((a, b) => a.size - b.size), a = etiketCoz(x.metin), b = etiketCoz(k.metin);
    return az.size > 1 && [...az].filter((w) => cok.has(w)).length / az.size >= 0.5 && !['kapi', 'daire', 'blok', 'kat'].some((n) => a[n] != null && b[n] != null && a[n] !== b[n]) && (!x.kim || !k.kim || benzerlik(x.kim, k.kim) >= 0.5 || yarimAd(x.kim, k.kim));
}
/** Görüntülerin kartlarını tek listede toplar. @param {{metin: string, kartlar?: object[]}[]} parcalar  fotoğraf başına bir yazı (ya da ayrılmış kartlar);
    liste görüntüsü olmayanlar olduğu gibi kalır.
    @param {ReturnType<typeof kartBellegi>} [bellek]  bugün daha önce yüklenen görüntülerin kartları (çağıranın BELLEĞİNDE; adlar telefona yazılmaz): sonradan eklenen
    görüntü onlarla da karşılaştırılır. Kartın `paket` alanını çağıran doldurur.
    Dönen: YENİ kartlar; her birinin gizli `kart` özelliği bellekteki karttır. Dizinin özellikleri: `guncel` (önceki kartlardan daha dolu okunanlar), `tekrar`
    (zaten listede olan kart sayısı), `devam` (devamı hiçbir görüntüde bulunmayan görüntü sayısı → listenin bir görüntüsü eksik: altta yarım kalan kart hiçbir
    yerde yok ya da listenin sonu hiçbir görüntüde görünmüyor). */
const kartBellegi = () => ({ cikti: [], uclar: [], g: 0 });
function listeleriAc(parcalar, bellek = kartBellegi()) {
    const { cikti, uclar } = bellek, bas = bellek.g; let acildi = false, tekrar = 0;
    for (const p of parcalar) {
        const g = bellek.g++, kartlar = p.kartlar || listeKartlari(p.metin); let son = null;
        if (!kartlar) { cikti.push({ ...p, g }); continue; }
        acildi = true;
        /* Altta yalnız adı görünen kart, bütünü gelene kadar yer tutar (bos): aynı kişiye iki koli varsa ikincisi birincisiyle karışmaz. */
        for (const k of [...kartlar, ...(kartlar.yarim != null ? [{ kim: kartlar.yarim, listeNo: null, metin: '', yarim: true, bos: true, kesin: kartlar.bitti === false }] : [])]) {
            const bosta = (x) => x.g !== g && x.sonG !== g && x.kim != null, sira = son?.sonraki && bosta(son.sonraki) && cikti.includes(son.sonraki) ? son.sonraki : null;   // sira: bu karttan sonra gelen, başka görüntüde görülmüş
            let ayni = k.bos ? sira : null, enIyi = 0;                          // yalnız adı görünen kart: ad düğmenin altında bozuk okunur, listedeki YERİ kesindir
            if (!ayni) for (const x of cikti) { const n = bosta(x) ? kartPuani(x, k) : 0; if (n > enIyi) { enIyi = n; ayni = x; } }
            if (!ayni && sira && (sira.bos || siradakiMi(sira, k))) ayni = sira;
            if (!ayni) cikti.push(ayni = { ...k, g });
            else if (!k.bos) {
                if (ayni.bos) Object.assign(ayni, k, { bos: false });
                else {
                    const k1 = etiketCoz(ayni.metin).kapi, k2 = etiketCoz(k.metin).kapi, once = `${ayni.metin}|${ayni.listeNo ?? ''}`;
                    if (k1 != null && k2 != null && k1 !== k2) ayni.kontrol = true;   // iki okuma iki ayrı kapı diyor: kurye baksın
                    if ((k.kim || '').split(' ').length > (ayni.kim || '').split(' ').length || !ayni.kim) ayni.kim = k.kim;
                    if (ayni.yarim !== k.yarim ? ayni.yarim : okumaPuani(k.metin) > okumaPuani(ayni.metin)) ayni.metin = k.metin;
                    ayni.yarim = Boolean(ayni.yarim && k.yarim); ayni.listeNo ??= k.listeNo;
                    if (ayni.verildi) { tekrar++; if (`${ayni.metin}|${ayni.listeNo ?? ''}` !== once) ayni.guncel = bas; }
                }
            }
            ayni.sonG = g; if (son && son !== ayni) son.sonraki ??= ayni;
            son = ayni;
        }
        if (kartlar.bitti && son) son.sonda = true;                            // altında boşluk var: listenin sonu
        if (kartlar.bitti === false && son && !son.bos) uclar.push(son);       // kart alttaki çubuğa kadar iniyor: listenin sonu bu görüntüde değil
    }
    const paketler = cikti.filter((x) => !x.bos), yeni = paketler.filter((x) => !x.verildi);
    for (const x of yeni) x.verildi = true;
    if (!acildi) return parcalar.map((p, i) => ({ no: i + 1, ...p }));
    const benzer = (x) => paketler.some((q) => q.g !== x.g && q.kim && (benzerlik(q.kim, x.kim) >= 0.7 || q.kim.startsWith(x.kim)));
    const devam = cikti.filter((x) => x.bos && (x.kesin || !benzer(x))).length
        + uclar.filter((u) => !u.sonraki && !u.sonda && !paketler.some((q) => q !== u && q.kim != null && u.listeNo != null && q.listeNo > u.listeNo)).length;
    return Object.assign(yeni.map((x, i) => Object.defineProperty({ no: i + 1, metin: x.metin, ...(x.kim != null ? { liste: true } : {}), ...(x.listeNo != null ? { listeNo: x.listeNo } : {}), ...(x.barkodlar ? { barkodlar: x.barkodlar } : {}), ...(x.kontrol || x.yarim ? { kontrol: true } : {}) }, 'kart', { value: x })),
        { guncel: paketler.filter((x) => x.guncel === bas), tekrar }, devam ? { devam } : {});
}
// Kestirme her fotoğrafın yazısının önüne "### PAKET n ###" koyar. Yoksa "-----" / boş satır öbekleri denenir.
function paketlereBol(metin, bellek) {
    const t = String(metin || '');
    /* Google Lens'ten kopyalanıp art arda yapıştırılan görüntülerde "### PAKET" yoktur: her görüntü alttaki "27.12. Pazar / 1. slot" satırında biter. */
    if (!/^[ \t]*#{2,}[ \t]*PAKET/mi.test(t) && listeKartlari(t)) {
        const goruntuler = ['']; for (const s of t.split('\n')) { goruntuler[goruntuler.length - 1] += `${s}\n`; if (/\bslot\b/i.test(s)) goruntuler.push(''); }
        const dolu = goruntuler.filter((m) => listeKartlari(m));
        return listeleriAc((dolu.length ? dolu : [t]).map((m, i) => ({ no: i + 1, metin: m })), bellek);
    }
    return listeleriAc(yaziyiBol(metin), bellek);
}
function yaziyiBol(metin) {
    const t = String(metin || '').replace(/\r/g, '');
    const kalip = /^[ \t]*#{2,}[ \t]*PAKET[ \t]*(\d+)[ \t]*#{2,}[ \t]*$/gmi;
    const bas = [...t.matchAll(kalip)];
    if (bas.length) {
        /* Yazısı OKUNAMAYAN fotoğraf da pakettir (12-26): eskiden sessizce düşüyordu — kurye 100 fotoğraf çekip 97 paketlik liste alır, eksik üçü
           ancak kapıda fark ederdi. Boş metinle kalır, "adresi bulunamadı" listesinde görünür. */
        const ps = bas.map((m, i) => ({ no: Number(m[1]), metin: t.slice(m.index + m[0].length, i + 1 < bas.length ? bas[i + 1].index : t.length).trim() }));
        /* "Son çekilen N fotoğraf" en YENİDEN eskiye gelir: kestirme başa TERS yazar, numaralar çekim sırasına çevrilir. */
        if (/^[ \t]*#{2,}[ \t]*KARGO YAZI[ \t]+TERS\b/mi.test(t.slice(0, bas[0].index))) {
            const enB = Math.max(...ps.map(p => p.no));
            for (const p of ps) p.no = enB + 1 - p.no;
            ps.sort((a, b) => a.no - b.no);
        }
        return ps;
    }
    const parca = t.split(/\n[ \t]*(?:-{3,}|={3,}|_{3,})[ \t]*\n|\n[ \t]*\n[ \t]*\n/).map(x => x.trim()).filter(Boolean);
    return parca.map((m, i) => ({ no: i + 1, metin: m }));
}

/* ---------- bir etiketin adresini ayrıştırma ---------- */
const GONDEREN_RE = /\b(gonderici|gonderen|gonderi sahibi|sender|shipper|satici)\b|^from\s*:/;
const ALICI_RE = /\b(alici|teslim alacak|receiver|consignee|recipient)\b|^to\s*:/;
/* BAŞKA İL (gönderici satırı): YALNIZ 80 il adı (Aydın hariç), YALNIZ adresin SONUNDA ya da "/" ardından ("Esenyurt/İSTANBUL").
   12-18 sınaması: ilçe adlı süzgeç "Meram Sitesi"ni (Kadınlar Denizi) Konya'nın Meram'ı sanıp alıcı satırını atıyordu; "Selçuk Caddesi",
   "İzmir Caddesi", "Söke Caddesi" de aynı tuzağa düşerdi. */
const IL = new Set(('adana adiyaman afyonkarahisar afyon agri amasya ankara antalya artvin balikesir bilecik bingol bitlis bolu burdur bursa canakkale ' +
    'cankiri corum denizli diyarbakir edirne elazig erzincan erzurum eskisehir gaziantep giresun gumushane hakkari hatay isparta mersin icel istanbul ' +
    'izmir kars kastamonu kayseri kirklareli kirsehir kocaeli konya kutahya malatya manisa kahramanmaras mardin mugla mus nevsehir nigde ordu rize ' +
    'sakarya samsun siirt sinop sivas tekirdag tokat trabzon tunceli sanliurfa usak van yozgat zonguldak aksaray bayburt karaman kirikkale batman ' +
    'sirnak bartin ardahan igdir yalova karabuk kilis osmaniye duzce').split(' '));
function ilDisiSatir(s) {
    const d = duz(s);
    if (/\bkusadasi\b/.test(d)) return false;
    const w = d.split(' ').filter((x) => x && !/^\d+$/.test(x) && x !== 'turkiye' && x !== 'tr');
    if (w.length && IL.has(w[w.length - 1])) return true;
    for (const m of hafif(s).matchAll(/\/\s*([a-z]+)/g)) if (IL.has(m[1])) return true;
    return false;
}
const ADRES_IPUCU = /\b(mah|mahallesi|mahalle|mh|no|sok|sokak|sokagi|sk|cad|cadde|caddesi|cd|blv|bulvar|bulvari|kusadasi|aydin|site|sitesi|apt|apartmani|kat|daire|kapi|blok|yolu|evleri)\b|\d/;
const GUCLU_IPUCU = /\b(mah|mahallesi|mahalle|mh|no|sok|sokak|sokagi|sk|cad|cadde|caddesi|cd|blv|bulvar|bulvari|kusadasi|site|sitesi|apt|apartmani|kat|daire|kapi|blok|yolu|evleri)\b/;
const TEL_SATIR = /\b(tel|telefon|gsm|cep|phone)\b/;
const TELEFON_RE = /(?:\+?\s*9\s*0[\s-]*)?\(?0?\s*[2-5]\d{2}\)?[\s-]*\d{3}[\s-]*\d{2}[\s-]*\d{2}\b/g;
const YOL_RE = /((?:[a-z0-9]+ ){0,4}[a-z0-9]+) (sokagi|sokak|sok|sk|caddesi|cadde|cad|cd|bulvari|bulvar|bulv|blv|bul|yolu|meydani|meydan|cikmazi|cikmaz|yokusu|yokus)\b/g;
const MAH_RE = /((?:[a-z0-9]+ ){0,2}[a-z0-9]+) (?:mahallesi|mahalesi|mahalle|mah|mh)\b/g;
const KES_SOZ = new Set(['mah', 'mahallesi', 'mahalesi', 'mahalle', 'mh', 'kusadasi', 'aydin', 'adres', 'alici', 'adresi', 'no', 'tel', 'turkiye']);

function satirlariSec(metin) {
    const sat = String(metin || '').split('\n').map(s => s.trim()).filter(Boolean);
    let blok = '';
    const isaretli = sat.map(s => {
        const h = hafif(s);
        if (GONDEREN_RE.test(h)) blok = 'gonderen'; else if (ALICI_RE.test(h)) blok = 'alici';
        return { s, d: duz(s), blok };
    });
    let aday = isaretli.filter(x => x.blok === 'alici');
    if (!aday.length) aday = isaretli.filter(x => x.blok !== 'gonderen');
    /* 12-18 gizlilik sınaması: rakam tek başına ipucu sayılınca "ALICI: Ad Soyad 8" ve "Tel: …" satırları da adres sanılıyordu. "ALICI" satırı
       ancak GÜÇLÜ ipucuyla (mah / sok / cad / no …) adres; telefon satırı hiç. */
    return aday.filter(x => !ilDisiSatir(x.s) && !TEL_SATIR.test(x.d) && (GUCLU_IPUCU.test(x.d) || (/\d/.test(x.d) && !ALICI_RE.test(hafif(x.s)))));
}

// Düzlenmiş bir parçanın asıl (Türkçe harfli) karşılığı: sözcük sözcük hizalama.
function asilParca(asil, parcaDuz) {
    const kel = asil.replace(/([a-zçğıöşü])([.:])(?=[A-ZÇĞİÖŞÜ])/g, '$1$2 ').split(/\s+/).filter(Boolean);   // "Mah.Özkomşular" bitişik yazılmış: iki sözcük
    const hedef = parcaDuz.split(' ');
    const norm = kel.map(k => duz(k));
    for (let i = 0; i < kel.length; i++) {
        let j = i, h = 0, alinan = [];
        while (j < kel.length && h < hedef.length) {
            const parcalar = norm[j] ? norm[j].split(' ') : [];
            if (!parcalar.length) { j++; continue; }
            if (parcalar.every((p, x) => hedef[h + x] === p)) { alinan.push(kel[j]); h += parcalar.length; j++; } else break;
        }
        if (h === hedef.length) return alinan.join(' ').replace(/[,;]+$/, '');
    }
    return parcaDuz.replace(/\b\w/g, c => c.toUpperCase());
}

/* Site / apartman adının önündeki kapı, daire, kat yazısı ada karışmasın: "No:78/A Güneş Sitesi" → "Güneş Sitesi" (12-26: "78 A Gunes Sitesi" yazıyordu). */
function binaAdi(w, sonuc) {
    let k = -1;
    w.forEach((x, i) => {
        if (KES_SOZ.has(x) || TUR_SOZ[x] || x === 'blok') k = Math.max(k, i);
        if (/^(no|n0|numara|kapi|d|daire|k|kat)$/.test(x) && /^\d+[a-h]?$/.test(w[i + 1] || '')) k = Math.max(k, i + 1);   // "No:14A Kartal Delux" → ad "Kartal Delux"
    });
    const r = w.slice(k + 1);
    while (r.length > 1 && (/^\d+$/.test(r[0]) ? [sonuc.kapi, sonuc.daire].includes(Number(r[0])) : r[0].length === 1 && r[0] === sonuc.kapiHarf.toLowerCase())) r.shift();
    return r;
}
/* "No:12 A Blok" → kapı 12, blok A ("12A" başka kapıdır) · "No:12/A Blok:B" → kapı 12A, blok B. */
const BLOK_HARFI = String.raw`\s*[-.]?\s*blok(?!\s*[:.]\s*[a-z0-9]{1,2}\b|\s+[a-z]\b(?!\s*[:.]|\s+\d))`;
const DIS_KAPI = new RegExp(String.raw`\b(?:dis\s*kapi\s*n[o0]|n[o0]|numara|kapi\s*n[o0])\s*[:.]?\s*(\d{1,4})(?:\s*[-/]?\s*([a-h])(?![a-z:.\d]|${BLOK_HARFI}))?(?:\s*\/\s*(\d{1,3}))?`);
function etiketCoz(metin) {
    const satir = satirlariSec(metin);
    const asil = satir.map(x => x.s).join(' , ').replace(TELEFON_RE, ' ');
    let H = hafif(asil).replace(TELEFON_RE, ' ').replace(/([a-z])(n[o0])\s*([:.])/g, '$1 $2$3');   // "YoluNo:17" → "Yolu No:17" (bitişik OCR)
    const sonuc = { mahalle: null, sokaklar: [], kapi: null, kapiHarf: '', daire: null, kat: null, blok: null, site: null, apt: null, uyari: [] };
    // iç kapı (daire) önce: "İç Kapı No: 3" kapı no sanılmasın
    H = H.replace(/\bic\s*kapi\s*n[o0]\s*[:.]?\s*(\d{1,3})/g, (_, d) => { sonuc.daire = Number(d); return ' '; });
    const dis = H.match(DIS_KAPI);
    if (dis) {
        sonuc.kapi = Number(dis[1]); sonuc.kapiHarf = (dis[2] || '').toUpperCase();
        if (dis[3] && sonuc.daire == null) sonuc.daire = Number(dis[3]);
    }
    const dai = H.match(/\b(?:daire|d)\s*[:.]\s*(\d{1,3})\b|\bdaire\s*(\d{1,3})\b/);
    if (dai && sonuc.daire == null) sonuc.daire = Number(dai[1] || dai[2]);
    const kat = H.match(/\bkat\s*[:.]?\s*(-?\d{1,2})\b/);
    if (kat) sonuc.kat = Number(kat[1]);
    const A = duz(H).split(' ').map(ocrDuz).join(' ');
    const on = A.match(/\b([a-z0-9]{1,2}) blok\b/)?.[1], art = A.match(/\bblok (?!no\b|n0\b|[dk] \d)([a-z0-9]{1,2})\b/)?.[1];
    const onKapi = on && (/^\d+$/.test(on) ? Number(on) === sonuc.kapi : on === sonuc.kapiHarf.toLowerCase());   // bloktan önceki, kapının kendisi
    const blok = H.match(/\bblok\s*[:.]\s*(?!n[o0]\b|[dk]\b|kat\b|daire\b)([a-z0-9]{1,2})\b/)?.[1] || (onKapi ? art : on || art);
    if (blok) sonuc.blok = blok.toUpperCase();
    // mahalle: "X Mah." kalıbı (1–3 sözcük)
    for (const m of A.matchAll(MAH_RE)) sonuc._mahAday = (sonuc._mahAday || []).concat([m[1].split(' ')]);
    /* YOLLAR (12-18 sözlük taraması %87 → yeniden): her YOL türü sözcüğü (sk, cad, blv, yolu …) için önündeki en çok 7 sözcük aday; YALNIZ
       mahalle işaretinden kesilir. Ad içindeki yer / tür sözcükleri korunur ("Aydın Bulvarı", "Kuşadası - Selçuk Yolu", "Deniz Yolu Cd.",
       "Sanayi Caddesi 8. Sokak", "Meram Sitesi 1. Sokak"); baştaki fazlalığı sokakEsle'nin "en uzun son ek" araması eler. */
    const T = A.split(' ');
    let mahSon = -1;
    T.forEach((x, i) => {
        if (MAH_SOZ.has(x)) { mahSon = i; return; }
        const tur = TUR_SOZ[x];
        if (!tur || tur === 'site' || i === 0) return;
        const w = T.slice(Math.max(mahSon + 1, i - 7), i);
        if (w.length) sonuc.sokaklar.push({ kelime: w, tur, ti: i });
    });
    sonuc._noIdx = T.findIndex((x, i) => (x === 'no' || x === 'n0' || x === 'numara') && /^\d/.test(T[i + 1] || ''));
    // kapı no tür sözcüğünden hemen sonra yazılmışsa ("Atatürk Blv. 12/3") — "/" sonrası daire
    if (sonuc.kapi == null && sonuc.sokaklar.length) {
        const s = sonuc.sokaklar[sonuc.sokaklar.length - 1];
        if (/^\d{1,4}$/.test(T[s.ti + 1] || '')) {
            sonuc.kapi = Number(T[s.ti + 1]);
            const e = H.match(new RegExp(`\\b${T[s.ti + 1]}\\s*/\\s*(\\d{1,3})\\b`));
            if (e && sonuc.daire == null) sonuc.daire = Number(e[1]);
            const h = H.match(new RegExp(`\\b${T[s.ti + 1]}\\s*[-/]\\s*([a-h])(?![a-z:.\\d]|${BLOK_HARFI})`));
            if (h) sonuc.kapiHarf = h[1].toUpperCase();
        }
    }
    // site / apartman adı
    const site = A.match(/((?:[a-z0-9]+ ){0,3}[a-z0-9]+) (sitesi|site|evleri|konutlari|rezidans|residence|residance)\b/);
    if (site) { const w = binaAdi(site[1].split(' '), sonuc); if (w.length) sonuc.site = asilParca(asil, w.join(' ') + ' ' + site[2]); }
    const apt = A.match(/((?:[a-z0-9]+ ){0,3}[a-z0-9]+) (apartmani|apartman|apt)\b/);
    if (apt) { const w = binaAdi(apt[1].split(' '), sonuc); if (w.length) sonuc.apt = asilParca(asil, w.join(' ') + ' ' + apt[2]); }
    const otel = sonuc.site || sonuc.apt ? null : A.match(/((?:[a-z0-9]+ ){0,3}[a-z0-9]+) (oteli|otel|hotel|pansiyonu|pansiyon|motel|resort|tatil koyu)\b/);   // "Kumsal Önü Caddesi Yakamoz Otel"
    if (otel) { const w = binaAdi(otel[1].split(' '), sonuc); if (w.length) sonuc.site = asilParca(asil, w.join(' ') + ' ' + otel[2]); }
    sonuc._A = A; sonuc._asil = asil;
    // kargo (takip) numarası: TÜM metinde en uzun 10–20 haneli rakam dizisi, telefon kalıbı hariç
    const tum = String(metin || '');
    let takip = '';
    for (const m of tum.matchAll(/\d[\d ]{8,26}\d/g)) {
        const r = m[0].replace(/ /g, '');
        if (r.length < 10 || r.length > 20) continue;
        if (/^(90)?0?5\d{9}$/.test(r) || /^0?[2-4]\d{9}$/.test(r)) continue;
        if (r.length > takip.length) takip = r;
    }
    const harfli = tum.match(/\b[A-Z]{2,4}\d{8,18}\b/);
    if (!takip && harfli) takip = harfli[0];
    sonuc.takipSon = takip ? takip.slice(-4) : '';
    if (!satir.length) sonuc.uyari.push('adres satırı bulunamadı');
    return sonuc;
}

/* ---------- sözlük (sokak.json) ---------- */
/* acik (acik.json, isteğe bağlı): işletme kayıtlarından çıkan kapı numaraları ve OSM'de adı olmayan sokaklar — araclar/acik-hazirla.mjs */
const kapiAc = (d) => { const l = []; for (let j = 0; j + 2 < (d || []).length; j += 3) l.push({ no: d[j], lat: d[j + 1] / 1e5, lng: d[j + 2] / 1e5 }); return l; };
function sozlukKur(veri, acik) {
    const mahalleler = veri.mahalleler.map(m => ({ ...m, kb: m.k.replace(/ /g, '') }));
    const sokaklar = veri.sokaklar.map((s, i) => ({ ...s, i, kb: kanon(s.k.split(' ')) }));
    /* "Kadınlar Denizi 4. Sokak" etikette "Kadınlar Denizi Mah. 4. Sok." diye yazılıyor: mahalle adıyla başlayan numaralı sokak o mahallede numarasıyla da aranır. */
    for (const s of sokaklar) for (const m of mahalleler) { const x = s.k.startsWith(m.k + ' ') ? s.k.slice(m.k.length + 1) : ''; if (/^\d+( \d+)*$/.test(x)) s.kisa = { m: m.k, kb: kanon(x.split(' ')) }; }
    for (const [i, k, d] of acik?.kapi || []) if (sokaklar[i]?.k === k) sokaklar[i].kp = kapiAc(d);   // sözlük yenilenip sıra kaydıysa eşleşme düşer
    for (const s of acik?.sokak || []) sokaklar.push({ ...s, i: sokaklar.length, kb: kanon(s.k.split(' ')), kp: kapiAc(s.kp), acik: s.n });
    return { mahalleler, sokaklar, tarih: veri.tarih };
}
function mahalleEsle(soz, adaylar, A) {
    let enIyi = null;
    for (const w of adaylar || []) {
        for (let n = Math.min(3, w.length); n >= 1; n--) {
            const c = w.slice(-n).join('');
            for (const m of soz.mahalleler) {
                const b = benzerlik(c, m.kb);
                if (b >= (c.length >= 6 ? 0.82 : 1) && (!enIyi || b > enIyi.b)) enIyi = { m, b };
            }
        }
    }
    if (enIyi) return enIyi.m;
    // "Mah." yazılmamış: bilinen mahalle adı geçiyor ve ardından yol türü sözcüğü gelmiyor
    for (const m of [...soz.mahalleler].sort((a, b) => b.k.length - a.k.length)) {
        const r = new RegExp(`\\b${m.k.replace(/ /g, ' ?')}\\b(?! (?:sokagi|sokak|sok|sk|caddesi|cadde|cad|cd|bulvari|bulvar|blv|yolu))`);
        if (r.test(A || '')) return m;
    }
    return null;
}
function sokakEsle(soz, kelime, tur, mahalle) {
    const sonuclar = [];
    for (let n = kelime.length; n >= 1; n--) {
        const c = kanon(kelime.slice(-n));
        if (c.length < 2 && !/^\d+$/.test(c)) continue;   // "1. Sokak": tek haneli numara da aday
        for (const s of soz.sokaklar) {
            const kisa = !!s.kisa && mahalle?.k === s.kisa.m && c === s.kisa.kb;
            let b = kisa ? 1 : benzerlik(c, s.kb);
            if (b < 0.78) continue;
            if (tur && s.t) b += tur === s.t ? 0.05 : s.acik ? -0.25 : -0.06;   // işletme kaydında "Kahramanlar Sk." yazan, haritadaki Kahramanlar Caddesi'nin önüne geçmesin
            if (mahalle) b += kisa || s.m.includes(mahalle.i) ? (kisa || s.m[0] === mahalle.i ? 0.1 : 0.06) : s.acik || /^\d{1,2}$/.test(c) ? -0.35 : -0.15;   // "4. Sokak" her mahallede var, başka mahalleninki alınmaz; açık kayıttan gelen sokak yalnız kendi mahallesinde geçerli
            sonuclar.push({ s, b, n });
        }
        if (sonuclar.some(x => x.b >= 0.95)) break;   // uzun ad tam tuttuysa kısa son ekleri deneme
    }
    sonuclar.sort((x, y) => y.b - x.b);
    return sonuclar;
}
/* bolge: etikette mahalle yazmıyorsa sokak ayarlardaki bölgede aranır. O da yoksa ve aynı ad ayrı yerlerde varsa ("4. Sokak" her mahallede)
   TAHMİN EDİLMEZ: ilk bulunan alınınca paket başka mahalleye gidiyordu. */
function etiketiSozlukle(soz, p, bolge) {
    const mahalle = mahalleEsle(soz, p._mahAday, p._A), aranan = mahalle || soz.mahalleler.find((m) => m.ad === bolge) || null;
    if (aranan) aranan.i = soz.mahalleler.indexOf(aranan);
    const yeri = (x) => ({ lat: x.o[0] / 1e5, lng: x.o[1] / 1e5 }), belirsiz = (s) => !aranan && s.some((x) => x.b > s[0].b - 0.01 && mesafe(yeri(x.s), yeri(s[0].s)) > 500);
    let sokak = null, sokakAd = null, tur = '';
    // kapı numarasına en yakın (en son yazılan) yol önce: "Mah. Cadde Sokak No" düzeninde kapı sokağa aittir
    // aday sırası: kapı numarasından ("no") ÖNCE gelen yollar sondan başa, sonra kalanlar — kapı, no'dan hemen önceki yola aittir
    const sira = [...p.sokaklar].sort((a, b) => ((p._noIdx >= 0 && a.ti > p._noIdx) - (p._noIdx >= 0 && b.ti > p._noIdx)) || b.ti - a.ti);
    for (const y of sira) {
        const s = sokakEsle(soz, y.kelime, y.tur, aranan);
        if (s.length && s[0].b >= 0.82 && !belirsiz(s)) { sokak = s[0].s; sokakAd = sokak.ad; tur = y.tur; break; }
        if (!sokakAd) { sokakAd = asilParca(p._asil, y.kelime.join(' ') + ' ' + ({ sokak: 'sk', cadde: 'cad', bulvar: 'blv', yol: 'yolu', meydan: 'meydani', cikmaz: 'cikmazi', yokus: 'yokusu' }[y.tur] || '')); tur = y.tur; }
    }
    return { mahalle, sokak, sokakAd, tur };
}

/* KOMŞU NUMARALI SOKAK: numaralı sokaklar yan yana verilmiş. Bırak-bir-dışarı ölçümü (12-26, 62 sokak): aynı mahallede en çok 5 uzaktaki
   numaranın yeri ortanca 233 m, mahalle ortası 637 m. Birkaç komşunun ortası Kadınlar Denizi'nde daha kötü çıktı (1327 m) → yalnız EN YAKIN numara,
   yalnız AYNI mahalle, en çok 10 uzakta. Adı haritada olmayan "514. Sokak" 509'un oraya konur; "yaklaşık" görünür. */
function komsuSokak(soz, sokakAd, mahalleAd) {
    const [cek, tur] = ayir(sokakAd || ''), no = /^(\d{3,4})(?: \d+)?$/.exec(cek)?.[1], mi = soz.mahalleler.findIndex((m) => m.ad === mahalleAd);
    if (!no || mi < 0 || (tur && tur !== 'sokak')) return null;
    let en = null;
    for (const s of soz.sokaklar) {
        const n = s.t === 'sokak' && s.m.includes(mi) && /^(\d{3,4})(?: \d+)?$/.exec(s.k)?.[1]; if (!n) continue;
        const f = Math.abs(n - no) + (s.acik === 1 ? 0.5 : 0);   // eşitlikte haritadaki sokak, tek kayıtla bilinenin önünde
        if (f <= 10 && (!en || f < en.f)) en = { f, lat: s.o[0] / 1e5, lng: s.o[1] / 1e5 };
    }
    return en && { lat: en.lat, lng: en.lng };
}
// Numarası bilinen kapılardan yer: aynı kapı · iki komşu kapının arası · tek yanda en çok 10 numara uzaktaki kapı. kp: numaraya göre sıralı.
function acikKapi(kp, kapi) {
    if (kapi == null || !kp?.length) return null;
    let alt = null, ust = null;
    for (const k of kp) { if (k.no === kapi) return { lat: k.lat, lng: k.lng, tur: 'ayni' }; if (k.no < kapi) alt = k; else { ust = k; break; } }
    if (alt && ust) { const t = (kapi - alt.no) / (ust.no - alt.no); return { lat: alt.lat + t * (ust.lat - alt.lat), lng: alt.lng + t * (ust.lng - alt.lng), tur: 'arasi' }; }
    const y = alt || ust;
    return Math.abs(y.no - kapi) <= 10 ? { lat: y.lat, lng: y.lng, tur: 'yakin' } : null;
}
// Sokak üzerinde kapı numarasının yeri: OSM kapı noktaları TUTARLIYSA doğrusal ara değer, sonra açık kayıtların kapıları, değilse sokağın orta noktası.
function sokakKonumu(s, kapi) {
    const o = osmKonumu(s, kapi), a = o.kaynak === 'sokak' ? acikKapi(s.kp, kapi) : null;
    return a ? { lat: a.lat, lng: a.lng, kaynak: 'sokak-no' } : o;
}
function osmKonumu(s, kapi) {
    const orta = { lat: s.o[0] / 1e5, lng: s.o[1] / 1e5, kaynak: 'sokak' };
    if (kapi == null || !s.kn || s.kn.length < 2) return orta;
    const kn = s.kn.filter((x, i, d) => d.findIndex(y => y[0] === x[0]) === i);
    if (kn.length < 2) return orta;
    let uyan = 0, cift = 0; const egim = [];
    for (let i = 0; i < kn.length; i++) for (let j = i + 1; j < kn.length; j++) {
        const dn = kn[j][0] - kn[i][0], dt = kn[j][1] - kn[i][1];
        if (!dn) continue;
        cift++; egim.push(dt / dn);
        if (Math.sign(dt) === Math.sign(dn)) uyan++;
    }
    const oran = cift ? uyan / cift : 0;
    if (cift < 1 || (oran > 0.2 && oran < 0.8) || (cift >= 3 && Math.min(oran, 1 - oran) > 0.15)) return orta;   // çelişkili numaralama
    egim.sort((a, b) => a - b);
    const b = egim[egim.length >> 1];
    const a = kn.map(x => x[1] - b * x[0]).sort((x, y) => x - y)[kn.length >> 1];
    const [la0, lo0, ux, uy, L] = s.ax;
    const t = Math.max(0, Math.min(L, a + b * kapi));
    const [kx, ky] = metreXY(la0);
    return { lat: la0 + (uy * t) / ky, lng: lo0 + (ux * t) / kx, kaynak: 'sokak-no' };
}

/* ---------- ÖĞRENİLEN KAPILAR (12-26) ----------
   Anahtar: mahalle|sokak|kapı|site. Sokağı ve kapısı belli adreste SİTE adı anahtara girmez: aynı kapı bir gönderide "Güneş Sitesi", ötekinde
   yalnız "No:12" yazılıyor, iki ayrı adres sayılıyordu. */
function adresAnahtari(p) {
    const kapili = p.sokakAd && p.kapi != null;
    return [duz(p.mahalle || ''), duz(p.sokakAd || ''), `${p.kapi ?? ''}${p.kapiHarf || ''}`, kapili ? '' : duz(p.site || p.apt || '')].join('|');
}
/* Bir kapıyı ANLATAN adres mi? Yalnız mahallesi okunmuş etiketler aynı anahtarı paylaşır: birinin kapısı öğrenilse hepsi oraya giderdi,
   sıralamada da tek durak sayılırlardı. */
const kapiAnlatir = (p) => !!((p.sokakAd && p.kapi != null) || p.site || p.apt);
/* İki yol adı aynı mı (tür sözcüğü ve yazım farkı önemsiz): "509. Sk." = "509 Sokak". Google "kısmi eşleşme" verirse başka sokağı reddetmek için. */
const ayniYol = (a, b) => { const x = ayir(a)[0].replace(/ /g, ''), y = ayir(b)[0].replace(/ /g, ''); return !!x && x === y; };
/* ---------- Google'ın yanıtı ne kadar güvenilir ----------
   Yeni adres aramasının (v4) yanıtında "kısmi eşleşme" bilgisi yok: aranan sokak ya da kapı bulunamayınca benzer adlı BAŞKA bir yer "tam" diye
   dönebiliyor. Dönen yolun adı, kapı numarası ve site adı etikettekiyle karşılaştırılır; tutmayan "yaklaşık" görünür, kurye bakar. */
const YER_TUR = new Set(['sitesi', 'site', 'sit', 'apartmani', 'apartman', 'apt', 'ap', 'blok', 'blogu', 'no', 've']);
const yerSozleri = (ad) => duz(ad || '').split(' ').filter((w) => w && !YER_TUR.has(w) && (w.length > 1 || /\d/.test(w))).sort();
function ayniYerAdi(a, b) {   // "Güneş Sitesi B Blok" = "Güneş Sitesi" · "Güneş 2 Sitesi" ≠ "Güneş Sitesi" · "Güneş Market" ≠ "Güneş Sitesi"
    const x = yerSozleri(a), y = yerSozleri(b);
    return !!x.length && x.length === y.length && x.every((w, i) => w === y[i] || (w.length > 4 && benzerlik(w, y[i]) >= 0.8));
}
/* YER ADIYLA ARAMA (Google Places, 12-27): site, otel ve apartmanın yerini adı sokağından iyi anlatır (10 gerçek adresin 6'sı ancak adıyla bulundu). Google adı
   bulamayınca İLGİSİZ bir yer öneriyor ("Kartal Delux" → "Delüx Ada konutları"): tür sözcükleri atılıp kalan özel ad bitişik karşılaştırılır
   ("mavikent sitesi" = "Mavi Kent" · "yakamoz otel" = "Yakamoz Beach Resort"); rakam birebir ("2. Etap" ≠ "3. Etap"). Dönen: tutan ilk yer ya da null. */
const YER_CINS = new Set([...YER_TUR, 'otel', 'oteli', 'hotel', 'motel', 'pansiyon', 'pansiyonu', 'beach', 'resort', 'spa', 'residence', 'residance', 'rezidans', 'konutlari', 'konut', 'evleri', 'evler', 'villalari', 'apart', 'tatil', 'koyu', 'etap']);
const ozAd = (ad) => { const w = duz(ad || '').split(' ').filter((x) => x && !YER_CINS.has(x)); return { h: w.filter((x) => !/\d/.test(x)).join(''), r: w.filter((x) => /\d/.test(x)).join(' ') }; };
function yerAdiTutar(bulunan, aranan, blok) {
    const a = ozAd(bulunan), b = ozAd(aranan);
    if (b.h.length < 4 || !a.h) return false;
    const blokRakami = /^\d+$/.test(blok || '') ? String(blok) : '';
    if (a.r !== b.r && !(a.r === blokRakami && !b.r) && !(a.r === '' && b.r === blokRakami)) return false;
    return a.h === b.h || (b.h.length > 5 && Math.abs(a.h.length - b.h.length) < 3 && benzerlik(a.h, b.h) >= 0.85);
}
/** @param {{ad: string, adres: string, lat: number, lng: number}[]} yerler */
function yerSec(yerler, p) {
    const tutan = yerler.filter((y) => yerAdiTutar(y.ad, p.site || p.apt, p.blok));
    if (!tutan.length) return null;
    const mah = p.mahalle ? duz(p.mahalle) : '', ayniMah = (y) => mah && duz(y.adres || '').split(' ').join(' ').startsWith(mah);
    return tutan.find(ayniMah) || (tutan.length === 1 || !mah ? tutan[0] : tutan.every((y) => mesafe(y, tutan[0]) < 400) ? tutan[0] : null);   // aynı adda iki uzak yer: kurye bakar
}
/* SOKAĞIN ÜSTÜNDEKİ YERLER: adres aramasının hiç bilmediği sokakta bile kapı numaralı işletmeler var (12-27: "Ali Uzun Sokak" bulunamıyordu, No:3 ve No:9
   haritada). Adresinde AYNI yol geçen yerlerden numarası en yakın olanı; 10 numara içindeyse komşu kapı, değilse sokak. */
function sokaktanSec(yerler, p) {
    const ist = ayir(p.sokakAd || '')[0].split(' ').filter(Boolean), b = ist.join('');
    if (b.length < 3) return null;
    const ayni = (w) => { const s = w.slice(-ist.length), a = s.join(''); return a === b || (!/\d/.test(a + b) && (benzerlik(a, b) >= 0.85 || (ist.length > 2 && s.length > 1 && s.slice(-2).join('') === ist.slice(-2).join('')))); };
    const mah = p.mahalle ? duz(p.mahalle) : '';
    const l = yerler.map((y) => ({ y, e: etiketCoz(y.adres) })).filter(({ y, e }) => e.sokaklar.some((s) => ayni(s.kelime)) && (!mah || duz(y.adres).includes(mah)));
    if (!l.length) return null;
    const fark = ({ e }) => (p.kapi != null && e.kapi != null ? Math.abs(e.kapi - p.kapi) : 999), en = l.sort((x, z) => fark(x) - fark(z))[0];
    return { lat: en.y.lat, lng: en.y.lng, kalite: fark(en) <= 10 ? 'komsu' : 'sokak' };
}
function googleKalitesi(x, p) {
    const parca = (...t) => (x.addressComponents || []).find((c) => (c.types || []).some((y) => t.includes(y)))?.longText || '';
    const cek = (s) => ayir(s || '')[0].replace(/ /g, ''), yol = cek(parca('route')), istenen = cek(p.sokakAd);
    const ayniSokak = !!yol && !!istenen && (yol === istenen || benzerlik(yol, istenen) >= 0.8);   // benzerlik: okuma hatası ("Demirei"); rakamlar birebir
    const mah = duz(parca('administrative_area_level_4', 'neighborhood', 'sublocality')), baskaMahalle = !!mah && !!p.mahalle && !mah.includes(duz(p.mahalle));
    if ((p.site || p.apt) && (ayniSokak || !baskaMahalle) && ayniYerAdi(parca('premise', 'establishment', 'point_of_interest', 'subpremise'), p.site || p.apt)) return 'kapi';
    if (!ayniSokak) return !istenen && p.site && yol.length > 6 && yol.startsWith(ozAd(p.site).h) ? 'sokak' : 'yaklasik';   // "Özkomşular Sitesi" → "Özkomşular Sitesi Yolu": sitenin kendi yolu
    const no = /\d+/.exec(parca('street_number'))?.[0];
    return /^(ROOFTOP|RANGE_INTERPOLATED)$/.test(x.granularity) && p.kapi != null && no === String(p.kapi) ? 'kapi' : 'sokak';   // doğru sokak, başka kapı → "sokak"
}
/* Adresin yerini daha önce gidilen kapılardan bulur. Dönen: { lat, lng, tam } — tam: aynı kapı · yakin: aynı sokakta iki yanı ya da yakın kapısı
   biliniyor · yoksa aynı sokağın bilinen kapısı. OSM'de Kadınlar Denizi sokaklarının ancak %28'inin adı var; her gün gezilen sokak böyle öğrenilir. */
function ogrenilenBul(ogrenilen, p) {
    const a = adresAnahtari(p), tamKayit = ogrenilen[a];
    if (tamKayit) return { lat: tamKayit.lat, lng: tamKayit.lng, tam: true };
    const [mah, sok, , site] = a.split('|');
    if (!sok) return null;   // sokaksız adres (site / apartman) yalnız birebir tutar
    const kapiNo = p.kapi != null ? `${p.kapi}${p.kapiHarf || ''}` : null, ayni = [];
    const mahalleler = new Set();
    for (const [k, v] of Object.entries(ogrenilen)) {
        const [m, s, n] = k.split('|');
        if (s !== sok || (mah && m && m !== mah)) continue;
        mahalleler.add(m);
        if (kapiNo && n === kapiNo) return { lat: v.lat, lng: v.lng, tam: true };   // eski anahtar (siteli) ya da mahallesi yazılmamış etiket
        if (/^\d+/.test(n)) ayni.push({ no: parseInt(n, 10), lat: v.lat, lng: v.lng });
    }
    if (!ayni.length || (!mah && mahalleler.size > 1)) return null;   // mahallesi yok, aynı adlı sokak iki mahallede: hangisi belli değil
    if (p.kapi == null) { ayni.sort((x, y) => x.no - y.no); const o = ayni[ayni.length >> 1]; return { lat: o.lat, lng: o.lng, tam: false, yakin: false }; }
    const alt = ayni.filter((x) => x.no <= p.kapi).sort((x, y) => y.no - x.no)[0], ust = ayni.filter((x) => x.no >= p.kapi).sort((x, y) => x.no - y.no)[0];
    if (alt && ust && alt.no !== ust.no) {
        const t = (p.kapi - alt.no) / (ust.no - alt.no);
        return { lat: alt.lat + t * (ust.lat - alt.lat), lng: alt.lng + t * (ust.lng - alt.lng), tam: false, yakin: true };
    }
    const o = alt || ust;
    return { lat: o.lat, lng: o.lng, tam: false, yakin: Math.abs(o.no - p.kapi) <= 10, site: site || '' };
}
/* YAPIŞTIRILAN KONUM: Google / Yandex / Apple'dan kopyalanan koordinat ya da bağlantı. Yandex'te sıra BOYLAM,ENLEM; ötekilerde enlem,boylam. */
function konumOku(yazi) {
    let s = String(yazi || '').trim();
    if (!s) return null;
    try { s = decodeURIComponent(s); } catch { /* bozuk kaçış: olduğu gibi */ }
    const sayi = '(-?\\d{1,3}[.,]\\d{3,})';
    const ver = (la, lo) => { const lat = Number(String(la).replace(',', '.')), lng = Number(String(lo).replace(',', '.'));
        return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? { lat, lng } : null; };
    let m;
    if (/yandex/i.test(s)) {
        if ((m = s.match(/rtext=[^&]*~(-?\d+\.\d+),(-?\d+\.\d+)(?:&|$)/))) return ver(m[1], m[2]);                       // yol tarifi: enlem,boylam
        for (const ad of ['whatshere\\[point\\]', 'poi\\[point\\]', 'pt', 'll'])   // işaretlenen nokta harita ortasından (ll) önce; boylam,enlem
            if ((m = s.match(new RegExp(`(?:[?&]|^)${ad}=(-?\\d+\\.\\d+),(-?\\d+\\.\\d+)`)))) return ver(m[2], m[1]);
        return null;
    }
    if ((m = s.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/))) return ver(m[1], m[2]);                                         // Google yer sayfası (iğnenin kendisi)
    if ((m = s.match(/[?&](?:q|query|destination|daddr|ll|coordinate|sll)=(-?\d+\.\d+),\s*\+?(-?\d+\.\d+)/))) return ver(m[1], m[2]);
    if ((m = s.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/))) return ver(m[1], m[2]);                                             // Google harita ortası
    if ((m = s.match(/(\d{1,2})°\s*(\d{1,2})['′]\s*([\d.,]+)["″]?\s*N[\s,]*(\d{1,3})°\s*(\d{1,2})['′]\s*([\d.,]+)["″]?\s*E/i))) {
        const d = (a, b, c) => Number(a) + Number(b) / 60 + Number(String(c).replace(',', '.')) / 3600;
        return ver(d(m[1], m[2], m[3]), d(m[4], m[5], m[6]));
    }
    if ((m = s.match(new RegExp(`(?:^|[^\\d.])${sayi}\\s*[,;/ ]\\s*${sayi}(?:$|[^\\d.])`)))) return ver(m[1], m[2]);
    return null;
}
/* Barkodun kendisi SAKLANMAZ: 53 bitlik karması tutulur (paketi yeniden okutunca sıra numarasını bulmaya yeter, numaraya geri çevrilemez). */
function karma(s) {
    let a = 0xdeadbeef, b = 0x41c6ce57;
    for (const c of String(s)) { const k = c.codePointAt(0); a = Math.imul(a ^ k, 2654435761); b = Math.imul(b ^ k, 1597334677); }
    a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
    b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
    return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

/* ---------- yol ağı (yol.json) ---------- */
function agKur(yol) {
    const nV = yol.v.length >> 1, nE = (yol.k.length / 5) | 0;
    const vLat = new Float64Array(nV), vLng = new Float64Array(nV);
    for (let i = 0; i < nV; i++) { vLat[i] = yol.v[2 * i] / 1e5; vLng[i] = yol.v[2 * i + 1] / 1e5; }
    const eU = new Int32Array(nE), eV = new Int32Array(nE), eUz = new Float64Array(nE), eSu = new Float64Array(nE), eTek = new Uint8Array(nE);
    const gBas = new Int32Array(nE + 1);
    let top = 0;
    for (let e = 0; e < nE; e++) { gBas[e] = top; top += 2 + (yol.g[e].length >> 1); }
    gBas[nE] = top;
    const gLat = new Float64Array(top), gLng = new Float64Array(top);
    const derece = new Int32Array(nV);
    for (let e = 0; e < nE; e++) {
        const u = yol.k[5 * e], v = yol.k[5 * e + 1];
        eU[e] = u; eV[e] = v; eUz[e] = yol.k[5 * e + 2] / 10; eSu[e] = yol.k[5 * e + 3] / 10; eTek[e] = yol.k[5 * e + 4];
        let p = gBas[e], la = yol.v[2 * u], lo = yol.v[2 * u + 1];
        gLat[p] = la / 1e5; gLng[p] = lo / 1e5; p++;
        const g = yol.g[e];
        for (let j = 0; j < g.length; j += 2) { la += g[j]; lo += g[j + 1]; gLat[p] = la / 1e5; gLng[p] = lo / 1e5; p++; }
        gLat[p] = vLat[v]; gLng[p] = vLng[v];
        derece[u]++; if (!eTek[e]) derece[v]++;
    }
    const kBas = new Int32Array(nV + 1);
    for (let i = 0; i < nV; i++) kBas[i + 1] = kBas[i] + derece[i];
    const kHedef = new Int32Array(kBas[nV]), kKenar = new Int32Array(kBas[nV]);
    const dol = kBas.slice(0, nV);
    for (let e = 0; e < nE; e++) {
        kHedef[dol[eU[e]]] = eV[e]; kKenar[dol[eU[e]]++] = e;
        if (!eTek[e]) { kHedef[dol[eV[e]]] = eU[e]; kKenar[dol[eV[e]]++] = e; }
    }
    /* EN BÜYÜK GÜÇLÜ BAĞLI BİLEŞEN (Tarjan, yinelemeli): OSM'de ana ağa bağlanmayan parçalar var (otopark içi, özel yol, tek yön hatası).
       Durak oraya yaslanırsa süre SONSUZ olur ve sıralama çöker (sınama 12-18: rastgele noktada RangeError). Yaslanma yalnız ana bileşene. */
    const sira = new Int32Array(nV).fill(-1), dusuk = new Int32Array(nV), yiginda = new Uint8Array(nV), bilesen = new Int32Array(nV).fill(-1);
    const Y = [], cagri = [];
    let sayac = 0, bSay = 0;
    for (let s = 0; s < nV; s++) {
        if (sira[s] !== -1) continue;
        sira[s] = dusuk[s] = sayac++; Y.push(s); yiginda[s] = 1; cagri.push(s, kBas[s]);
        while (cagri.length) {
            const v = cagri[cagri.length - 2], p = cagri[cagri.length - 1];
            if (p < kBas[v + 1]) {
                cagri[cagri.length - 1] = p + 1;
                const w = kHedef[p];
                if (sira[w] === -1) { sira[w] = dusuk[w] = sayac++; Y.push(w); yiginda[w] = 1; cagri.push(w, kBas[w]); }
                else if (yiginda[w] && sira[w] < dusuk[v]) dusuk[v] = sira[w];
            } else {
                cagri.length -= 2;
                if (cagri.length) { const u = cagri[cagri.length - 2]; if (dusuk[v] < dusuk[u]) dusuk[u] = dusuk[v]; }
                if (dusuk[v] === sira[v]) { let w; do { w = Y.pop(); yiginda[w] = 0; bilesen[w] = bSay; } while (w !== v); bSay++; }
            }
        }
    }
    const boy = new Int32Array(bSay);
    for (let i = 0; i < nV; i++) boy[bilesen[i]]++;
    let ana = 0;
    for (let b = 1; b < bSay; b++) if (boy[b] > boy[ana]) ana = b;
    const anaKenar = new Uint8Array(nE);
    for (let e = 0; e < nE; e++) anaKenar[e] = bilesen[eU[e]] === ana && bilesen[eV[e]] === ana ? 1 : 0;
    // ızgara dizini (~0.002° hücre): yaslanma aramasında yalnız yakın kenarlar (yalnız ana bileşen)
    const H = 0.002, izgara = new Map();
    for (let e = 0; e < nE; e++) {
        if (!anaKenar[e]) continue;
        let a = Infinity, b = -Infinity, c = Infinity, d = -Infinity;
        for (let p = gBas[e]; p < gBas[e + 1]; p++) { a = Math.min(a, gLat[p]); b = Math.max(b, gLat[p]); c = Math.min(c, gLng[p]); d = Math.max(d, gLng[p]); }
        for (let i = Math.floor(a / H); i <= Math.floor(b / H); i++) for (let j = Math.floor(c / H); j <= Math.floor(d / H); j++) {
            const k = i * 100000 + j; let l = izgara.get(k); if (!l) izgara.set(k, l = []); l.push(e);
        }
    }
    return { nV, nE, vLat, vLng, eU, eV, eUz, eSu, eTek, gBas, gLat, gLng, kBas, kHedef, kKenar, izgara, H, anaKenar, anaBoy: boy[ana], bilesenSayisi: bSay };
}

// Noktayı en yakın araç yoluna yasla: { e, f (kenar boyunca oran), d (m), lat, lng }. izinli: yalnız bu kenarlar (sokağın kendi kenarları).
function yaslan(ag, lat, lng, izinli) {
    const [kx, ky] = metreXY(lat);
    let enIyi = null;
    const dene = (e) => {
        let boy = 0, enAz = Infinity, enBoy = 0, eLat = 0, eLng = 0;
        const parcaBoy = [];
        for (let p = ag.gBas[e]; p < ag.gBas[e + 1] - 1; p++) {
            const ax = (ag.gLng[p] - lng) * kx, ay = (ag.gLat[p] - lat) * ky, bx = (ag.gLng[p + 1] - lng) * kx, by = (ag.gLat[p + 1] - lat) * ky;
            const dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
            let t = L2 ? -(ax * dx + ay * dy) / L2 : 0; t = Math.max(0, Math.min(1, t));
            const px = ax + t * dx, py = ay + t * dy, d = Math.hypot(px, py), L = Math.sqrt(L2);
            if (d < enAz) { enAz = d; enBoy = boy + t * L; eLat = lat + py / ky; eLng = lng + px / kx; }
            boy += L; parcaBoy.push(L);
        }
        if (!enIyi || enAz < enIyi.d) enIyi = { e, f: boy ? enBoy / boy : 0, d: enAz, lat: eLat, lng: eLng };
    };
    const kendi = (izinli || []).filter((e) => ag.anaKenar[e]);
    if (kendi.length) { for (const e of kendi) dene(e); return enIyi; }   // sokağın kendi kenarı ana ağdaysa; yoksa en yakın ana ağ kenarı
    const i0 = Math.floor(lat / ag.H), j0 = Math.floor(lng / ag.H), goruldu = new Set();
    for (let r = 0; r <= 12; r++) {
        for (let i = i0 - r; i <= i0 + r; i++) for (let j = j0 - r; j <= j0 + r; j++) {
            if (Math.max(Math.abs(i - i0), Math.abs(j - j0)) !== r) continue;
            for (const e of ag.izgara.get(i * 100000 + j) || []) if (!goruldu.has(e)) { goruldu.add(e); dene(e); }
        }
        if (enIyi && enIyi.d < (r) * ag.H * 0.9 * ky) break;   // bir halka ötesi bundan yakın olamaz
    }
    return enIyi;
}

/* ---------- en kısa süre (Dijkstra, hedefler bitince durur) ---------- */
function yigin(n) {
    const anahtar = new Float64Array(n), deger = new Int32Array(n); let boy = 0;
    return {
        get boy() { return boy; }, temizle() { boy = 0; },
        it(k, v) { let i = boy++; while (i > 0) { const u = (i - 1) >> 1; if (anahtar[u] <= k) break; anahtar[i] = anahtar[u]; deger[i] = deger[u]; i = u; } anahtar[i] = k; deger[i] = v; },
        al() {
            const v = deger[0], k = anahtar[0]; const sk = anahtar[--boy], sv = deger[boy]; let i = 0;
            while (true) { let c = 2 * i + 1; if (c >= boy) break; if (c + 1 < boy && anahtar[c + 1] < anahtar[c]) c++; if (anahtar[c] >= sk) break; anahtar[i] = anahtar[c]; deger[i] = deger[c]; i = c; }
            anahtar[i] = sk; deger[i] = sv; return [k, v];
        },
    };
}
/* YÜRÜME PAYI (12-18 arayüz sınaması): tek yönlü sokakta durağa 25 m'den yakın kavşağa / kapıya GERİ yönde yürünebilir (park et + yürü,
   1,3 m/sn). Yoksa kavşakta (tek yönlü kenarın başında) duran kurye o kenarın tamamını gitmek zorunda sayılıyordu; 20 m gerideki kapı için
   mahalle dolanılıyordu. */
const YURU_M = 25, YURU_HIZ = 1.3;
function matrisKur(ag, noktalar) {
    // noktalar: yaslanmış [{e,f}] (0 = çıkış). Döner: süre (sn) ve mesafe (m) matrisleri, düz Float64Array (n×n).
    const n = noktalar.length, S = new Float64Array(n * n), M = new Float64Array(n * n);
    const dist = new Float64Array(ag.nV).fill(Infinity), uz = new Float64Array(ag.nV), bitti = new Uint8Array(ag.nV);
    const Y = yigin(Math.max(16, ag.kHedef.length + 4));
    const hedefKose = new Map();
    for (const t of noktalar) { for (const x of [ag.eU[t.e], ag.eV[t.e]]) hedefKose.set(x, 1); }
    const degen = [];
    for (let a = 0; a < n; a++) {
        const s = noktalar[a];
        for (const x of degen) { dist[x] = Infinity; uz[x] = 0; bitti[x] = 0; }
        degen.length = 0; Y.temizle();
        const ac = (x, su, m) => { if (su < dist[x]) { if (dist[x] === Infinity) degen.push(x); dist[x] = su; uz[x] = m; Y.it(su, x); } };
        const e0 = s.e;
        ac(ag.eV[e0], (1 - s.f) * ag.eSu[e0], (1 - s.f) * ag.eUz[e0]);
        if (!ag.eTek[e0]) ac(ag.eU[e0], s.f * ag.eSu[e0], s.f * ag.eUz[e0]);
        else if (s.f * ag.eUz[e0] <= YURU_M) ac(ag.eU[e0], (s.f * ag.eUz[e0]) / YURU_HIZ, s.f * ag.eUz[e0]);   // tek yönde geri: yürüyerek
        let kalan = hedefKose.size;
        while (Y.boy && kalan) {
            const [k, x] = Y.al();
            if (bitti[x] || k > dist[x]) continue;
            bitti[x] = 1;
            if (hedefKose.has(x)) kalan--;
            for (let p = ag.kBas[x]; p < ag.kBas[x + 1]; p++) {
                const e = ag.kKenar[p], y = ag.kHedef[p];
                ac(y, k + ag.eSu[e], uz[x] + ag.eUz[e]);
            }
        }
        for (let b = 0; b < n; b++) {
            if (a === b) continue;
            const t = noktalar[b], e = t.e;
            let su = Infinity, m = 0;
            const u = ag.eU[e], v = ag.eV[e];
            if (dist[u] + t.f * ag.eSu[e] < su) { su = dist[u] + t.f * ag.eSu[e]; m = uz[u] + t.f * ag.eUz[e]; }
            if (!ag.eTek[e] && dist[v] + (1 - t.f) * ag.eSu[e] < su) { su = dist[v] + (1 - t.f) * ag.eSu[e]; m = uz[v] + (1 - t.f) * ag.eUz[e]; }
            else if (ag.eTek[e] && (1 - t.f) * ag.eUz[e] <= YURU_M) {   // tek yönde kapı kavşağa yakın: v'ye gelip geri yürü
                const w = ((1 - t.f) * ag.eUz[e]) / YURU_HIZ;
                if (dist[v] + w < su) { su = dist[v] + w; m = uz[v] + (1 - t.f) * ag.eUz[e]; }
            }
            if (e === e0) {   // aynı kenar: doğrudan
                if (t.f >= s.f) { const d = (t.f - s.f); if (d * ag.eSu[e] < su) { su = d * ag.eSu[e]; m = d * ag.eUz[e]; } }
                else if (!ag.eTek[e]) { const d = (s.f - t.f); if (d * ag.eSu[e] < su) { su = d * ag.eSu[e]; m = d * ag.eUz[e]; } }
                else if ((s.f - t.f) * ag.eUz[e] <= YURU_M) { const d = (s.f - t.f) * ag.eUz[e]; if (d / YURU_HIZ < su) { su = d / YURU_HIZ; m = d; } }
            }
            S[a * n + b] = su; M[a * n + b] = m;
        }
    }
    return { n, S, M };
}

/* ---------- sıralama: açık (ya da dönüşlü) yol, 0 = çıkış ---------- */
function rotaMaliyeti(C, N, sira, donus) {
    let t = C[sira[0]], i;   // C[0*N + sira[0]]
    for (i = 1; i < sira.length; i++) t += C[sira[i - 1] * N + sira[i]];
    if (donus && sira.length) t += C[sira[sira.length - 1] * N];
    return t;
}
function rotaCoz(C, N, { donus = false, tur = 0, sureMs = 700, tohum = 7, kesinSinir = 15, parcaSinir = 12 } = {}) {
    const n = N - 1;
    if (n <= 0) return [];
    if (n === 1) return [1];
    // Küçük işte kesin çözüm (Held–Karp, n ≤ 15: ~7 milyon adım, ~1 MB) — sezgisel 7–14 durakta %3'e kadar kötü kalabiliyordu (sınama 12-18)
    if (n <= kesinSinir) return kesinCoz(C, N, { donus });
    const c = (a, b) => C[a * N + b];
    const rnd = tohumluRastgele(tohum);
    // dizi: [0, d1..dn] (+ dönüşte sonda 0). Konum 1..n duraklar.
    const kur = (sira) => donus ? [0, ...sira, 0] : [0, ...sira];
    const maliyet = (q) => { let t = 0; for (let i = 1; i < q.length; i++) t += c(q[i - 1], q[i]); return t; };
    // en yakın komşu
    const kalan = new Set(Array.from({ length: n }, (_, i) => i + 1));
    const nn = []; let son = 0;
    while (kalan.size) {
        let enI = kalan.values().next().value, enC = Infinity;   // hepsi sonsuzsa da ilerler (ana bileşen yaslanmasıyla olmamalı)
        for (const x of kalan) if (c(son, x) < enC) { enC = c(son, x); enI = x; }
        nn.push(enI); kalan.delete(enI); son = enI;
    }
    function yerel(q) {
        const L = q.length, sonDurak = donus ? L - 2 : L - 1;
        let iyilesti = true;
        const F = new Float64Array(L), B = new Float64Array(L);
        while (iyilesti) {
            iyilesti = false;
            for (let k = 1; k < L; k++) { F[k] = F[k - 1] + c(q[k - 1], q[k]); B[k] = B[k - 1] + c(q[k], q[k - 1]); }
            // 2-opt (asimetrik): q[i..j] ters
            dis2: for (let i = 1; i < sonDurak; i++) for (let j = i + 1; j <= sonDurak; j++) {
                const onc = q[i - 1], ard = j + 1 < L ? q[j + 1] : -1;
                let d = c(onc, q[j]) - c(onc, q[i]) + (B[j] - B[i]) - (F[j] - F[i]);
                if (ard >= 0) d += c(q[i], ard) - c(q[j], ard);
                if (d < -1e-9) { const ters = q.slice(i, j + 1).reverse(); for (let x = 0; x < ters.length; x++) q[i + x] = ters[x]; iyilesti = true; break dis2; }
            }
            if (iyilesti) continue;
            // or-opt: 1–parcaSinir duraklık parçayı başka yere (düz ya da ters) taşı — 3'le sınırlıyken ILS yerel çukurdan çıkamıyordu
            dis: for (let k = 1; k <= Math.min(parcaSinir, n - 1); k++) for (let i = 1; i + k - 1 <= sonDurak; i++) {
                const a = q[i - 1], s0 = q[i], s1 = q[i + k - 1], b = i + k < L ? q[i + k] : -1;
                const cikar = c(a, s0) + (b >= 0 ? c(s1, b) - c(a, b) : 0);
                const icDuz = F[i + k - 1] - F[i], icTers = B[i + k - 1] - B[i];
                for (let p = 0; p <= sonDurak; p++) {
                    if (p >= i - 1 && p <= i + k - 1) continue;
                    const x = q[p], y = p + 1 < L ? q[p + 1] : -1;
                    for (const ters of [false, true]) {
                        const ilk = ters ? s1 : s0, sonx = ters ? s0 : s1;
                        const ekle = c(x, ilk) + (y >= 0 ? c(sonx, y) - c(x, y) : 0) + (ters ? icTers - icDuz : 0);
                        if (ekle - cikar < -1e-9) {
                            let parca = q.slice(i, i + k); if (ters) parca = parca.reverse();
                            const r = q.slice(0, i).concat(q.slice(i + k));
                            const yeniP = p < i ? p : p - k;
                            r.splice(yeniP + 1, 0, ...parca);
                            for (let z = 0; z < L; z++) q[z] = r[z];
                            iyilesti = true; break dis;
                        }
                    }
                }
            }
        }
        return q;
    }
    let en = yerel(kur(nn)), enM = maliyet(en);
    let simdi = en.slice(), simdiM = enM, durgun = 0;
    const bas = Date.now();
    for (let it = 0; tur ? it < tur : (Date.now() - bas < sureMs); it++) {
        if (n < 5) break;
        const d = simdi.slice(1, donus ? -1 : undefined);
        let yeni;
        if (rnd() < 0.5) {   // çift köprü (yön korunur — tek yönlü sokakta ters çevirme pahalı)
            const p = [1, 2, 3].map(() => 1 + Math.floor(rnd() * (d.length - 1))).sort((x, y) => x - y);
            if (p[0] === p[1] || p[1] === p[2]) continue;
            yeni = d.slice(0, p[0]).concat(d.slice(p[1], p[2]), d.slice(p[0], p[1]), d.slice(p[2]));
        } else {             // rastgele uzunlukta parçayı rastgele yere (düz / ters)
            const k = 2 + Math.floor(rnd() * Math.max(2, Math.floor(n / 4)));
            const i = Math.floor(rnd() * (d.length - k + 1));
            const parca = d.slice(i, i + k); if (rnd() < 0.5) parca.reverse();
            const r = d.slice(0, i).concat(d.slice(i + k));
            r.splice(Math.floor(rnd() * (r.length + 1)), 0, ...parca);
            yeni = r;
        }
        const q = yerel(kur(yeni)), m = maliyet(q);
        if (m < enM - 1e-9) { en = q.slice(); enM = m; }
        // kabul: iyi ya da eşitse geç; biraz kötüyse (%1) arada bir geç; 40 tur ilerleme yoksa en iyiye dön
        if (m < simdiM - 1e-9) { simdi = q; simdiM = m; durgun = 0; }
        else { durgun++; if (m <= simdiM * 1.01 && rnd() < 0.1) { simdi = q; simdiM = m; } }
        if (durgun > 40) { simdi = en.slice(); simdiM = enM; durgun = 0; }
    }
    return en.slice(1, donus ? -1 : undefined);
}
// Kesin çözüm (Held–Karp) — yalnız sınama için, n ≤ 11
function kesinCoz(C, N, { donus = false } = {}) {
    const n = N - 1, T = 1 << n, D = new Float64Array(T * n).fill(Infinity), O = new Int16Array(T * n).fill(-1);
    for (let j = 0; j < n; j++) D[(1 << j) * n + j] = C[j + 1];
    for (let m = 1; m < T; m++) for (let j = 0; j < n; j++) {
        if (!(m & (1 << j))) continue; const v = D[m * n + j]; if (v === Infinity) continue;
        for (let k = 0; k < n; k++) { if (m & (1 << k)) continue; const mm = m | (1 << k), w = v + C[(j + 1) * N + k + 1]; if (w < D[mm * n + k]) { D[mm * n + k] = w; O[mm * n + k] = j; } }
    }
    let enJ = -1, enV = Infinity;
    for (let j = 0; j < n; j++) { const v = D[(T - 1) * n + j] + (donus ? C[(j + 1) * N] : 0); if (v < enV) { enV = v; enJ = j; } }
    const sira = []; let m = T - 1, j = enJ;
    while (j >= 0) { sira.push(j + 1); const o = O[m * n + j]; m &= ~(1 << j); j = o; }
    return sira.reverse();
}

/* ---------- listeyi gönderme (12-27): sıra, adres ve konum, bağlantının "#" parçasında gider; o parça hiçbir sunucuya ulaşmaz. Ad ve telefon zaten
   saklanmıyor. Baştaki rakam biçimi söyler: 1 sıkıştırılmış, 0 düz (sıkıştırma bilmeyen eski tarayıcı). ---------- */
const LISTE_ALAN = ['no', 'sira', 'listeNo', 'mahalle', 'sokakAd', 'kapi', 'kapiHarf', 'daire', 'kat', 'blok', 'site', 'apt', 'takipSon'];
const LISTE_SAYI = new Set(['no', 'sira', 'listeNo', 'kapi', 'daire', 'kat']);
const LISTE_KAYNAK = ['ogrenildi', 'elle', 'kapi', 'ad', 'komsu', 'sokakno', 'sokak', 'yaklasik', 'mahalle'];
const akit = async (u8, A) => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(new A('deflate-raw'))).arrayBuffer());
const yuvarla = (x) => Math.round(x * 1e5);
async function listeKodla({ tarih, cikis, donus, paketler }) {
    const govde = JSON.stringify([tarih, cikis ? [yuvarla(cikis.lat), yuvarla(cikis.lng), cikis.ad || '', cikis.g ? 1 : 0] : 0, donus ? 1 : 0, paketler.map((p) => {
        const s = LISTE_ALAN.map((a) => p[a] ?? 0);   // 0: boş (kapı 0 olmaz; kat 0 "zemin" ayrı yazılır)
        if (p.kat === 0) s[LISTE_ALAN.indexOf('kat')] = 'z';
        return p.konum ? [...s, yuvarla(p.konum.lat), yuvarla(p.konum.lng), LISTE_KAYNAK.indexOf(p.konum.kaynak), p.konum.g ? 1 : 0] : s;
    })]);
    let u8 = new TextEncoder().encode(govde), bicim = '0';
    try { u8 = await akit(u8, CompressionStream); bicim = '1'; } catch { /* sıkıştırma yok: düz gider */ }
    let y = ''; for (let i = 0; i < u8.length; i += 4096) y += String.fromCharCode(...u8.subarray(i, i + 4096));
    return bicim + btoa(y).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
/** Dönen: null (eksik ya da bozuk bağlantı) ya da { tarih, cikis, donus, paketler }. Gelen her alanın türü ve boyu denetlenir. */
async function listeCoz(kod) {
    try {
        const ham = atob(String(kod).slice(1).replace(/-/g, '+').replace(/_/g, '/'));
        let u8 = Uint8Array.from(ham, (x) => x.charCodeAt(0));
        if (kod[0] === '1') u8 = await akit(u8, DecompressionStream); else if (kod[0] !== '0') return null;
        if (u8.length > 400000) return null;
        const [tarih, c, donus, l] = JSON.parse(new TextDecoder().decode(u8));
        const nokta = (a, b) => (Number.isFinite(a) && Number.isFinite(b) && Math.abs(a) < 9e6 && Math.abs(b) < 18e6 ? { lat: a / 1e5, lng: b / 1e5 } : null), yazi = (x) => (typeof x === 'string' && x ? x.slice(0, 80) : null);
        if (!/^\d{4}-\d\d-\d\d$/.test(tarih) || !Array.isArray(l) || !l.length || l.length > 400) return null;
        const paketler = l.map((s) => {
            const p = { barkodlar: [], durum: 'bekliyor', konum: null, sokakId: null, tur: '' };
            LISTE_ALAN.forEach((a, i) => { const v = s[i]; p[a] = a === 'kat' && v === 'z' ? 0 : LISTE_SAYI.has(a) ? (Number.isInteger(v) && v !== 0 && Math.abs(v) < 1e6 ? v : null) : yazi(v); });
            p.kapiHarf ??= '';
            const n = nokta(s[LISTE_ALAN.length], s[LISTE_ALAN.length + 1]), k = LISTE_KAYNAK[s[LISTE_ALAN.length + 2]];
            if (n && k) p.konum = { ...n, kaynak: k, ...(s[LISTE_ALAN.length + 3] ? { g: 1 } : { acik: 1 }) };
            return p;
        });
        if (paketler.some((p) => !(p.no > 0)) || new Set(paketler.map((p) => p.no)).size !== paketler.length) return null;
        const cn = Array.isArray(c) ? nokta(c[0], c[1]) : null;
        return { tarih, donus: !!donus, cikis: cn ? { ...cn, ad: yazi(c[2]) || 'gelen listenin çıkışı', ...(c[3] ? { g: 1 } : {}) } : null, paketler };
    } catch { return null; }
}

kok.KargoCekirdek = { yerlerdenYazi, kutudanKartlar, kartBellegi, listeKodla, listeCoz, listeKartlari, listeleriAc, kapiAnlatir, ayniYol, ayniYerAdi, googleKalitesi, yerAdiTutar, yerSec, sokaktanSec, adresAnahtari, ogrenilenBul, konumOku, karma, duz, hafif, ayir, lev, benzerlik, mesafe, paketlereBol, etiketCoz, satirlariSec, asilParca, sozlukKur, mahalleEsle, kanon, acikKapi, osmKonumu, komsuSokak,
    sokakEsle, etiketiSozlukle, sokakKonumu, agKur, yaslan, matrisKur, rotaCoz, rotaMaliyeti, kesinCoz, tohumluRastgele };
if (typeof module !== 'undefined' && module.exports) module.exports = kok.KargoCekirdek;
})(typeof window !== 'undefined' ? window : globalThis);
