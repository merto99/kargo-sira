/* Kargo Sırası — uygulama (ekran · konumlama · kayıt). Çekirdek: cekirdek.js (window.KargoCekirdek).
   GİZLİLİK: kalıcı kayıtta (localStorage) alıcı adı / telefonu / ham etiket yazısı YOK. Ham yazı yalnız sayfa açıkken bellekte (düzeltme için).
   SIRA NUMARASI SABİT: sabah paketlerin üstüne yazılan numara gün içinde değişmez; "buradan yeniden sırala" yalnız GİDİŞ sırasını değiştirir. */
(function () {
'use strict';
const K = window.KargoCekirdek;
const $ = (s) => document.querySelector(s);
const $$ = (s) => [...document.querySelectorAll(s)];
const KUTU = { g: [37.66, 37.95], b: [27.12, 27.47] };   // Kuşadası ilçesi (Davutlar / Güzelçamlı dahil)
const icinde = (lat, lng) => lat > KUTU.g[0] && lat < KUTU.g[1] && lng > KUTU.b[0] && lng < KUTU.b[1];
const KESIN = new Set(['ogrenildi', 'elle', 'kapi']);
const ROZET = { ogrenildi: ['öğrenildi', 'r-ogrenildi'], elle: ['elle', 'r-elle'], kapi: ['kapı', 'r-kapi'], sokakno: ['sokak · no', 'r-sokakno'],
    sokak: ['sokak', 'r-sokak'], yaklasik: ['yaklaşık', 'r-yaklasik'], mahalle: ['mahalle', 'r-mahalle'] };

/* ---------- kalıcı kayıt (özel sekme / dolu alan: sessizce bellekte devam) ---------- */
const oku = (k, v) => { try { const x = localStorage.getItem(k); return x ? JSON.parse(x) : v; } catch { return v; } };
const yaz = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* yer yok / kapalı */ } };
const bugun = () => new Date().toLocaleDateString('sv-SE');

let ag = null, soz = null;
const ham = new Map();   // paket no → ham etiket yazısı (YALNIZ bellek)
const ayar = Object.assign({ cikis: null, donus: false, haritaUyg: 'google', googleAnahtar: '' }, oku('ks-ayar', {}));
let gun = oku('ks-gun', null);           // { tarih, ornek, paketler: [...], rota }
let ogrenilen = oku('ks-ogrenilen', {}); // adres anahtarı → { lat, lng, t }
const onbellek = oku('ks-onbellek', {}); // adres anahtarı → { lat, lng, kalite, t } (Google sonucu, en çok 30 gün)
let googleDurum = '';
const ayarKaydet = () => yaz('ks-ayar', ayar);
const gunKaydet = () => yaz('ks-gun', gun);

/* ---------- küçük yardımcılar ---------- */
const kac = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const paket = (no) => gun.paketler.find((p) => p.no === no);
const anahtar = (p) => [K.duz(p.mahalle || ''), K.duz(p.sokakAd || ''), `${p.kapi ?? ''}${p.kapiHarf || ''}`, K.duz(p.site || '')].join('|');
function satir1(p) {
    const yer = p.sokakAd || p.site || p.apt || 'Adres okunamadı';
    return `${yer}${p.kapi != null ? ` No:${p.kapi}${p.kapiHarf || ''}` : ''}`;
}
function satir2(p) {
    return [p.sokakAd && p.site ? p.site : '', p.blok ? `${p.blok} Blok` : '', p.sokakAd || p.site ? p.apt : '', p.daire != null ? `D:${p.daire}` : '',
        p.kat != null ? `Kat ${p.kat}` : '', p.mahalle ? `${p.mahalle} Mah.` : ''].filter(Boolean).join(' · ');
}
const hedefYazisi = (p) => [p.sokakAd ? `${p.sokakAd}${p.kapi != null ? ` No:${p.kapi}${p.kapiHarf || ''}` : ''}` : '', p.site || p.apt || '',
    p.mahalle ? `${p.mahalle} Mahallesi` : '', 'Kuşadası', 'Aydın'].filter(Boolean).join(', ');
const sure = (sn) => sn < 90 ? `${Math.round(sn)} sn` : `${Math.round(sn / 60)} dk`;
const uzaklik = (m) => m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`;
let tostZamani = 0;
function tost(yazi) {
    let t = $('#tost');
    if (!t) { t = document.createElement('div'); t.id = 'tost'; t.setAttribute('role', 'status');
        t.style.cssText = 'position:fixed;left:16px;right:16px;bottom:calc(86px + env(safe-area-inset-bottom,0px));z-index:40;background:var(--yazi);color:var(--zemin);padding:12px 14px;border-radius:14px;font-weight:600;text-align:center;transition:opacity .2s';
        document.body.appendChild(t); }
    t.textContent = yazi; t.style.opacity = '1';
    clearTimeout(tostZamani); tostZamani = setTimeout(() => { t.style.opacity = '0'; }, 2600);
}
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
    const s = K.etiketiSozlukle(soz, e);
    ham.set(no, metin);
    return { no, mahalle: s.mahalle?.ad || null, sokakId: s.sokak ? s.sokak.i : null, sokakAd: s.sokak?.ad || s.sokakAd || null, tur: s.tur || '',
        kapi: e.kapi, kapiHarf: e.kapiHarf || '', daire: e.daire, kat: e.kat, blok: e.blok, site: e.site, apt: e.apt, takipSon: e.takipSon,
        konum: null, durum: 'bekliyor', sira: null };
}

/* ---------- konumlama: öğrenilen kapı → önbellek → Google → OSM sokağı → mahalle merkezi ---------- */
async function googleKodla(adres) {
    const u = 'https://maps.googleapis.com/maps/api/geocode/json?' + new URLSearchParams({ address: adres, components: 'country:TR|administrative_area:Aydın',
        language: 'tr', region: 'tr', key: ayar.googleAnahtar });
    try {
        const j = await (await fetch(u)).json();
        if (j.status !== 'OK') { if (j.status !== 'ZERO_RESULTS') googleDurum = `${j.status}${j.error_message ? ': ' + j.error_message : ''}`; return null; }
        const x = j.results[0], { lat, lng } = x.geometry.location;
        if (!icinde(lat, lng)) return null;
        const tip = x.geometry.location_type;
        const kalite = tip === 'ROOFTOP' || tip === 'RANGE_INTERPOLATED' ? 'kapi' : tip === 'GEOMETRIC_CENTER' && (x.types || []).includes('route') ? 'sokak' : 'yaklasik';
        googleDurum = 'çalışıyor';
        return { lat, lng, kalite };
    } catch { googleDurum = 'bağlantı kurulamadı'; return null; }
}
async function konumla(p) {
    const a = anahtar(p);
    if (ogrenilen[a]) { p.konum = { lat: ogrenilen[a].lat, lng: ogrenilen[a].lng, kaynak: 'ogrenildi' }; return; }
    const ob = onbellek[a];
    if (ob && Date.now() - ob.t < 30 * 864e5) { p.konum = { lat: ob.lat, lng: ob.lng, kaynak: ob.kalite }; return; }
    if (ayar.googleAnahtar && navigator.onLine !== false && (p.sokakAd || p.site || p.apt)) {
        const g = await googleKodla(hedefYazisi(p));
        if (g && !(g.kalite === 'yaklasik' && p.sokakId != null)) {   // Google yalnız mahalleyi bulduysa OSM sokağı daha iyi
            onbellek[a] = { ...g, t: Date.now() }; yaz('ks-onbellek', onbellek);
            p.konum = { lat: g.lat, lng: g.lng, kaynak: g.kalite }; return;
        }
    }
    if (p.sokakId != null) {
        const k = K.sokakKonumu(soz.sokaklar[p.sokakId], p.kapi);
        p.konum = { lat: k.lat, lng: k.lng, kaynak: k.kaynak === 'sokak-no' ? 'sokakno' : 'sokak' }; return;
    }
    const m = soz.mahalleler.find((x) => x.ad === p.mahalle);
    p.konum = m && m.lat != null ? { lat: m.lat, lng: m.lng, kaynak: 'mahalle' } : null;
}
async function hepsiniKonumla(liste, ilerle) {
    let bitti = 0;
    for (let i = 0; i < liste.length; i += 5) {   // Google'a aynı anda en çok 5 istek
        await Promise.all(liste.slice(i, i + 5).map(async (p) => { await konumla(p); bitti++; ilerle?.(bitti, liste.length); }));
    }
}

/* ---------- rota ---------- */
function rotaKur({ baslangic = null, etiketKoru = false } = {}) {
    const cikis = baslangic || ayar.cikis;
    if (!cikis) return false;
    if (!etiketKoru) for (const p of gun.paketler) p.sira = null;
    const bekleyen = gun.paketler.filter((p) => p.durum === 'bekliyor' && p.konum);
    const gruplar = [];
    for (const p of bekleyen) {
        const a = anahtar(p);
        /* TEK DURAK yalnız AYNI ADRES (mahalle + sokak + kapı no; daire farkı önemsiz). 12-18 sınaması: "12 m içindeyse birleştir" kuralı
           kapı numarası bilinmeyen sokakta No:9 ile No:45'i (ikisi de sokak ortasında) tek durak yapıyordu. */
        let g = etiketKoru && p.sira ? gruplar.find((x) => x.etiket === p.sira)
            : gruplar.find((x) => !x.etiket && x.anahtar === a);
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
async function isle(metin, { ekle = false } = {}) {
    const parcalar = K.paketlereBol(metin);
    if (!parcalar.length) { tost('Yazı bulunamadı'); return; }
    if (!ekle || !gun || gun.tarih !== bugun()) { gun = { tarih: bugun(), ornek: false, paketler: [], rota: null }; ham.clear(); }
    let enBuyuk = Math.max(0, ...gun.paketler.map((p) => p.no));
    const yeni = parcalar.map((x) => paketOlustur(ekle ? ++enBuyuk : x.no, x.metin));
    // aynı numara iki kez geldiyse (elle bölünmüş metin) sırayla yeniden numarala
    if (!ekle && new Set(yeni.map((p) => p.no)).size !== yeni.length) yeni.forEach((p, i) => { p.no = i + 1; });
    gun.paketler.push(...yeni);
    $('#isleniyor').hidden = false;
    const ilerle = (b, t) => { $('#ilerlemeCubuk').style.width = `${Math.round((b / t) * 90)}%`; $('#ilerlemeYazi').textContent = `Adresler bulunuyor… ${b} / ${t}`; };
    await hepsiniKonumla(yeni, ilerle);
    $('#ilerlemeYazi').textContent = 'En kısa sıra hesaplanıyor…';
    await new Promise((r) => setTimeout(r, 30));
    if (!ayar.cikis) {
        gunKaydet();
        $('#isleniyor').hidden = true;
        $('#yukleUyari').innerHTML = '<div class="uyari"><b>Çıkış noktası seçilmedi.</b> Ayarlar → “Buradayım” (şubedeyken) ya da haritadan seç; sonra yeniden Sırala.</div>';
        ayarAc();
        return;
    }
    const tamSirala = !gun.paketler.some((p) => p.durum !== 'bekliyor');
    rotaKur({ etiketKoru: !tamSirala });
    $('#ilerlemeCubuk').style.width = '100%';
    $('#isleniyor').hidden = true;
    $('#metin').value = '';   // ham yazı (ad / telefon) ekranda kalmasın
    $('#yukleUyari').innerHTML = '';
    ciz();
    sekme('rota');
}

/* ---------- tek tek ekleme ("Metni Tara" ya da elle) — sıralama sonda bir kez ---------- */
async function tekEkle() {
    const a = $('#tekAdres').value.trim();
    if (!a) { tost('Kutu boş — dokun, “Metni Tara”'); return; }
    if (!gun || gun.tarih !== bugun()) gun = { tarih: bugun(), ornek: false, paketler: [], rota: null };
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
function ozetCiz() {
    const r = gun?.rota;
    $('#oPaket').textContent = gun ? gun.paketler.length : 0;
    $('#oDurak').textContent = r ? r.duraklar.length : 0;
    $('#oKm').textContent = r ? (r.topM / 1000).toFixed(1) : 0;
    $('#oDk').textContent = r ? Math.round(r.topS / 60) : 0;
    const c = r?.cikis || ayar.cikis;
    $('#cikisYazi').textContent = c ? `Çıkış: ${c.ad || 'seçilen nokta'}${ayar.donus ? ' · sonunda dönüş var' : ''}` : 'Çıkış noktası seçilmedi (Ayarlar).';
}
function uyariCiz() {
    const kutu = $('#rotaUyari');
    if (!gun) { kutu.innerHTML = ''; return; }
    const yok = gun.paketler.filter((p) => !p.konum && p.durum === 'bekliyor');
    const kaba = gun.paketler.filter((p) => p.konum && (p.konum.kaynak === 'mahalle' || p.konum.kaynak === 'yaklasik') && p.durum === 'bekliyor');
    let h = '';
    if (gun.tarih !== bugun()) h += `<div class="uyari"><b>Bu liste ${kac(gun.tarih)} tarihli.</b> Yeni gün için Ayarlar → Günü bitir.</div>`;
    if (gun.ornek) h += '<div class="uyari"><b>Örnek liste.</b> Adlar ve numaralar uydurma; çıkış noktası örnek. Gerçek gün için Ayarlar → Günü bitir.</div>';
    if (yok.length) h += `<div class="uyari hata"><b>${yok.length} paketin adresi bulunamadı</b> — sıraya girmedi. Düzelt:<div class="yigin" style="margin-top:8px">${yok.map(duzeltSatiri).join('')}</div></div>`;
    if (kaba.length) h += `<div class="uyari"><b>${kaba.length} paket yaklaşık konumda</b> (mahalle merkezi) — sırası kaba. Sokak / kapı ekle:<div class="yigin" style="margin-top:8px">${kaba.map(duzeltSatiri).join('')}</div></div>`;
    if (googleDurum && googleDurum !== 'çalışıyor' && ayar.googleAnahtar) h += `<div class="uyari"><b>Google:</b> ${kac(googleDurum)} — Ayarlar → Anahtarı sına.</div>`;
    kutu.innerHTML = h;
}
const duzeltSatiri = (p) => `<div class="satir" style="justify-content:space-between;flex-wrap:nowrap"><span style="min-width:0"><b>Paket ${p.no}</b> · ${kac(satir1(p))}${p.mahalle ? ' · ' + kac(p.mahalle) : ''}</span><button class="dugme kucuk" data-duzelt="${p.no}">Düzelt</button></div>`;
function rotaCiz() {
    const kutu = $('#rotaListe');
    if (!gun?.rota) { kutu.innerHTML = gun ? '' : '<div class="kart ipucu">Henüz liste yok. “Yükle”den etiket yazısını yapıştır.</div>'; return; }
    const durakBitti = (d) => d.paketler.every((n) => paket(n)?.durum === 'teslim');
    const durakOlmadi = (d) => d.paketler.some((n) => paket(n)?.durum === 'olmadi');
    const parca = [];
    gun.rota.duraklar.forEach((d, k) => {
        const p = paket(d.paketler[0]);
        if (!p) return;
        if (k > 0 || true) parca.push(`<div class="ara">${k === 0 ? 'çıkıştan' : 'öncekinden'} ${uzaklik(d.m)} · ${sure(d.s)}</div>`);
        parca.push(durakKarti(d, p, durakBitti(d), durakOlmadi(d)));
    });
    // yeniden sıralamadan sonra rotadan düşen (teslim / olmadı) duraklar: etiketleriyle sonda
    const rotada = new Set(gun.rota.duraklar.flatMap((d) => d.paketler));
    const kalan = gun.paketler.filter((p) => !rotada.has(p.no) && p.durum !== 'bekliyor' && p.sira);
    const etiketler = [...new Set(kalan.map((p) => p.sira))].sort((a, b) => a - b);
    if (etiketler.length) parca.push('<h2>Bitenler</h2>');
    for (const e of etiketler) {
        const ps = kalan.filter((p) => p.sira === e);
        parca.push(durakKarti({ no: e, paketler: ps.map((p) => p.no) }, ps[0], ps.every((p) => p.durum === 'teslim'), ps.some((p) => p.durum === 'olmadi')));
    }
    kutu.innerHTML = parca.join('');
}
function durakKarti(d, p, bitti, olmadi) {
    const r = ROZET[p.konum?.kaynak] || ['yok', 'r-yok'];
    const paketler = d.paketler.map((n) => paket(n)).filter(Boolean);
    const takip = paketler.map((x) => `P${x.no}${x.takipSon ? ' …' + kac(x.takipSon) : ''}`).join(', ');
    const durumYazi = bitti ? 'Teslim edildi' : olmadi ? 'Teslim edilemedi' : '';
    return `<div class="kart durak${bitti ? ' bitti' : ''}${olmadi ? ' olmadi' : ''}" data-durak="${d.no}">
        <div class="no" aria-label="Sıra ${d.no}">${d.no}</div>
        <div style="min-width:0">
            <div class="adres">${kac(satir1(p))}<span class="rozet ${r[1]}">${r[0]}</span></div>
            <div class="alt">${kac(satir2(p))}</div>
            <div class="alt">${paketler.length > 1 ? `<b>${paketler.length} paket</b> · ` : ''}${takip}${durumYazi ? ' · <b>' + durumYazi + '</b>' : ''}</div>
            <div class="eylem">
                ${bitti || olmadi ? `<button class="dugme kucuk" data-geri="${d.no}">Geri al</button>`
                    : `<a class="dugme kucuk ana" href="${kac(yolTarifi(p))}" target="_blank" rel="noopener">Yol tarifi</a>
                       <button class="dugme kucuk" data-teslim="${d.no}">Teslim ✓</button>
                       <button class="dugme kucuk" data-olmadi="${d.no}">Olmadı</button>`}
                ${paketler.length > 1 ? paketler.map((x) => `<button class="dugme kucuk" data-duzelt="${x.no}">Düzelt P${x.no}</button>`).join('')
                    : `<button class="dugme kucuk" data-duzelt="${p.no}">Düzelt</button>`}
            </div>
        </div>
    </div>`;
}
function paketCiz() {
    const kutu = $('#paketIzgara');
    if (!gun) { kutu.innerHTML = ''; return; }
    kutu.innerHTML = [...gun.paketler].sort((a, b) => a.no - b.no).map((p) =>
        `<div class="paket-kutu${p.sira ? '' : ' yok'}"><small>Paket ${p.no}${p.takipSon ? ' · …' + kac(p.takipSon) : ''}</small><b>${p.sira || 'adres yok'}</b><small>${kac(satir1(p))}</small></div>`).join('');
}
function yolTarifi(p) {
    const kesin = KESIN.has(p.konum?.kaynak);
    const hedef = kesin ? `${p.konum.lat.toFixed(6)},${p.konum.lng.toFixed(6)}` : hedefYazisi(p);
    if (ayar.haritaUyg === 'apple') return `https://maps.apple.com/?daddr=${encodeURIComponent(hedef)}&dirflg=d`;
    if (ayar.haritaUyg === 'yandex') return kesin ? `yandexnavi://build_route_on_map?lat_to=${p.konum.lat}&lon_to=${p.konum.lng}`
        : `https://yandex.com.tr/harita/?rtext=~${encodeURIComponent(hedef)}&rtt=auto`;
    return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(hedef)}&travelmode=driving`;
}
function ciz() { ozetCiz(); uyariCiz(); rotaCiz(); paketCiz(); if (haritaAcik) haritaCiz(); }

/* ---------- sekmeler ---------- */
let haritaAcik = false;
function sekme(ad) {
    for (const b of $$('.alt-menu button')) b.setAttribute('aria-selected', String(b.dataset.sekme === ad));
    for (const s of ['yukle', 'rota', 'paket', 'harita']) $(`#s-${s}`).hidden = s !== ad;
    haritaAcik = ad === 'harita';
    if (haritaAcik) haritaCiz();
    window.scrollTo(0, 0);
}

/* ---------- harita (Leaflet, OSM karoları — internet ister) ---------- */
let L = null, harita = null, katman = null, secimIstegi = null;
function leafletYukle() {
    if (window.L) return Promise.resolve(window.L);
    return new Promise((ok, red) => {
        const c = document.createElement('link'); c.rel = 'stylesheet'; c.href = 'kutuphane/leaflet.css'; document.head.appendChild(c);
        const s = document.createElement('script'); s.src = 'kutuphane/leaflet.js'; s.onload = () => ok(window.L); s.onerror = red; document.head.appendChild(s);
    });
}
async function haritaCiz() {
    try { L = await leafletYukle(); } catch { $('#haritaYazi').textContent = 'Harita yüklenemedi.'; return; }
    if (!harita) {
        harita = L.map('harita', { zoomControl: true }).setView([37.8475, 27.2444], 14);
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap katkıcıları' }).addTo(harita);
        katman = L.layerGroup().addTo(harita);
        harita.on('click', (e) => {
            if (!secimIstegi) return;
            const f = secimIstegi; secimIstegi = null;
            $('#haritaYazi').textContent = 'Numaralı noktalar rota sırasıdır.';
            f(e.latlng.lat, e.latlng.lng);
        });
    }
    setTimeout(() => harita.invalidateSize(), 50);
    katman.clearLayers();
    const r = gun?.rota, sinir = [];
    const c = r?.cikis || ayar.cikis;
    if (c) { L.marker([c.lat, c.lng], { icon: L.divIcon({ className: '', html: '<div class="isaret cikis">Ç</div>', iconSize: [30, 30], iconAnchor: [15, 15] }) }).addTo(katman); sinir.push([c.lat, c.lng]); }
    if (r) {
        const cizgi = c ? [[c.lat, c.lng]] : [];
        for (const d of r.duraklar) {
            const p = paket(d.paketler[0]); if (!p) continue;
            const bitti = d.paketler.every((n) => paket(n)?.durum === 'teslim');
            L.marker([d.konum.lat, d.konum.lng], { icon: L.divIcon({ className: '', html: `<div class="isaret${bitti ? ' bitti' : ''}">${d.no}</div>`, iconSize: [30, 30], iconAnchor: [15, 15] }) })
                .bindPopup(`<b>${d.no}. ${kac(satir1(p))}</b><br>${kac(satir2(p))}`).addTo(katman);
            cizgi.push([d.konum.lat, d.konum.lng]); sinir.push([d.konum.lat, d.konum.lng]);
        }
        if (cizgi.length > 1) L.polyline(cizgi, { color: '#FF5722', weight: 3, opacity: .7 }).addTo(katman);
    }
    if (sinir.length > 1 && !secimIstegi) harita.fitBounds(sinir, { padding: [30, 30] });
}
function haritadanSec(neIcin, f) {
    secimIstegi = f;
    sekme('harita');
    $('#haritaYazi').textContent = `Haritaya dokun: ${neIcin}`;
}

/* ---------- düzeltme penceresi ---------- */
let duzeltilen = null;
function duzeltAc(no) {
    const p = paket(no); if (!p) return;
    duzeltilen = p;
    $('#duzeltBaslik').textContent = `Paket ${p.no} — adresi düzelt`;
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
    $('#duzelt').showModal();
}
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
async function duzeltKaydet() {
    const p = duzeltilen; if (!p) return;
    p.mahalle = $('#dMahalle').value || null;
    const sAd = $('#dSokak').value.trim();
    p.sokakAd = sAd || null; p.sokakId = null; p.tur = '';
    if (sAd) {
        const [cek, tur] = K.ayir(sAd);
        const mah = soz.mahalleler.find((m) => m.ad === p.mahalle);
        if (mah) mah.i = soz.mahalleler.indexOf(mah);
        const e = K.sokakEsle(soz, cek.split(' '), tur, mah || null);
        if (e.length && e[0].b >= 0.82) { p.sokakId = e[0].s.i; p.sokakAd = e[0].s.ad; p.tur = e[0].s.t; }
    }
    const kapi = $('#dKapi').value.trim().match(/^(\d{1,4})\s*([a-hA-H])?/);
    p.kapi = kapi ? Number(kapi[1]) : null; p.kapiHarf = kapi?.[2]?.toUpperCase() || '';
    p.daire = /^\d{1,3}$/.test($('#dDaire').value.trim()) ? Number($('#dDaire').value.trim()) : null;
    const site = $('#dSite').value.trim(); p.site = site || null; p.apt = null;
    p.konum = null;
    await konumla(p);
    $('#duzelt').close();
    yenidenSirala();
}
function yenidenSirala() {
    if (!ayar.cikis && !gun?.rota?.cikis) { ciz(); return; }
    const tam = !gun.paketler.some((p) => p.durum !== 'bekliyor');
    rotaKur({ etiketKoru: !tam, baslangic: tam ? null : gun.rota?.buradan ? gun.rota.cikis : null });
    ciz();
}

/* ---------- teslim / olmadı / geri al ---------- */
async function teslim(no) {
    const ps = gun.paketler.filter((p) => p.sira === no);
    for (const p of ps) p.durum = 'teslim';
    gunKaydet(); ciz();
    try {   // kapıdaki konumu bu adresin kapısı olarak öğren (izin verilirse; doğruluk ≤ 35 m, tahmine yakınsa)
        const k = await konumAl();
        const p = ps[0];
        const sinir = p.konum && (p.konum.kaynak === 'mahalle' || p.konum.kaynak === 'yaklasik') ? 1500 : 400;
        if (k.dogruluk <= 35 && icinde(k.lat, k.lng) && (!p.konum || K.mesafe(k, p.konum) < sinir)) {
            for (const x of ps) ogrenilen[anahtar(x)] = { lat: +k.lat.toFixed(6), lng: +k.lng.toFixed(6), t: Date.now() };
            yaz('ks-ogrenilen', ogrenilen);
            tost(`Teslim ✓ · kapı öğrenildi (±${Math.round(k.dogruluk)} m)`);
        } else tost('Teslim ✓');
    } catch { tost('Teslim ✓'); }
}
function olmadi(no) { for (const p of gun.paketler.filter((x) => x.sira === no)) p.durum = 'olmadi'; gunKaydet(); ciz(); tost('Teslim edilemedi olarak işaretlendi'); }
function geriAl(no) { for (const p of gun.paketler.filter((x) => x.sira === no)) p.durum = 'bekliyor'; gunKaydet(); ciz(); }

/* ---------- ayarlar ---------- */
function ayarAc() {
    $('#cikisAyar').textContent = ayar.cikis ? `${ayar.cikis.ad || 'Seçilen nokta'} (${ayar.cikis.lat.toFixed(5)}, ${ayar.cikis.lng.toFixed(5)})` : 'Seçilmedi';
    $('#donus').checked = !!ayar.donus;
    $('#haritaUyg').value = ayar.haritaUyg;
    $('#googleAnahtar').value = ayar.googleAnahtar || '';
    $('#anahtarDurum').textContent = googleDurum ? `Son durum: ${googleDurum}` : '';
    $('#ogrenilenSayi').textContent = `${Object.keys(ogrenilen).length} adresin kapısı kayıtlı.`;
    if (!$('#ayarlar').open) $('#ayarlar').showModal();
}
function cikisYap(lat, lng, ad) {
    ayar.cikis = { lat, lng, ad }; ayarKaydet();
    tost('Çıkış noktası kaydedildi');
    if (gun?.paketler?.length) yenidenSirala(); else ciz();
}

/* ---------- örnek (uydurma etiketler — adlar / telefonlar / numaralar uydurma) ---------- */
function ornekMetin() {
    const rnd = K.tohumluRastgele(window.__kargoTohum ?? (Date.now() % 100000));   // sınama sabit tohum verebilir
    const kd = soz.mahalleler.findIndex((m) => m.ad === 'Kadınlar Denizi'), tr = soz.mahalleler.findIndex((m) => m.ad === 'Türkmen');
    const sokaklar = soz.sokaklar.filter((s) => s.e.length && (s.m[0] === kd || s.m[0] === tr) && s.t && s.t !== 'site');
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

/* ---------- olaylar ---------- */
function baglan() {
    for (const b of $$('.alt-menu button')) b.addEventListener('click', () => sekme(b.dataset.sekme));
    $('#ayarAc').addEventListener('click', ayarAc);
    for (const b of $$('[data-kapat]')) b.addEventListener('click', () => b.closest('dialog').close());
    $('#ayarlar').addEventListener('close', () => {
        ayar.donus = $('#donus').checked; ayar.haritaUyg = $('#haritaUyg').value; ayar.googleAnahtar = $('#googleAnahtar').value.trim();
        ayarKaydet(); ciz();
    });
    $('#panodan').addEventListener('click', async () => {
        try { $('#metin').value = await navigator.clipboard.readText(); tost('Yapıştırıldı'); }
        catch { tost('Pano okunamadı — kutuya uzun basıp “Yapıştır” de'); $('#metin').focus(); }
    });
    $('#sirala').addEventListener('click', async () => {
        const m = $('#metin').value.trim(); if (!m) { tost('Önce yazıyı yapıştır'); return; }
        $('#sirala').disabled = true;
        try { await isle(m); } finally { $('#sirala').disabled = false; }
    });
    $('#tekEkle').addEventListener('click', tekEkle);
    $('#tekSirala').addEventListener('click', () => {
        if (!gun?.paketler?.length) { tost('Önce paket ekle'); return; }
        if (!ayar.cikis) { tost('Önce çıkış noktasını seç'); ayarAc(); return; }
        rotaKur({ etiketKoru: gun.paketler.some((p) => p.durum !== 'bekliyor') }); ciz(); sekme('rota');
    });
    $('#ornekle').addEventListener('click', async () => {
        if (!ayar.cikis) { const m = soz.mahalleler.find((x) => x.ad === 'Türkmen'); ayar.cikis = { lat: m.lat, lng: m.lng, ad: 'Örnek çıkış (Türkmen) — ayarlardan değiştir' }; ayarKaydet(); }
        await isle(ornekMetin());
        gun.ornek = true; gunKaydet(); ciz();
    });
    $('#buradan').addEventListener('click', async () => {
        try {
            const k = await konumAl();
            if (!icinde(k.lat, k.lng)) { tost('Konumun Kuşadası dışında görünüyor'); return; }
            rotaKur({ baslangic: { lat: k.lat, lng: k.lng, ad: 'şu anki konum' }, etiketKoru: true }); ciz(); tost('Kalan duraklar buradan sıralandı');
        } catch { tost('Konum alınamadı — Ayarlar > Safari > Konum izni'); }
    });
    $('#tumDuraklar').addEventListener('click', () => {
        // Google Maps adresi: telefon TARAYICISINDA en çok 3 ara durak (belge, 12-18 ham HTML'den okundu; uygulamada 9) → 3 ara + hedef = 4 durak
        const kalan = (gun?.rota?.duraklar || []).filter((d) => d.paketler.some((n) => paket(n)?.durum === 'bekliyor')).slice(0, 4).map((d) => paket(d.paketler[0]));
        if (!kalan.length) { tost('Bekleyen durak yok'); return; }
        const h = (p) => KESIN.has(p.konum?.kaynak) ? `${p.konum.lat.toFixed(6)},${p.konum.lng.toFixed(6)}` : hedefYazisi(p);
        const son = kalan.pop();
        const u = `https://www.google.com/maps/dir/?api=1&travelmode=driving&destination=${encodeURIComponent(h(son))}${kalan.length ? '&waypoints=' + encodeURIComponent(kalan.map(h).join('|')) : ''}`;
        window.open(u, '_blank', 'noopener');
    });
    document.addEventListener('click', (e) => {
        const t = e.target.closest('[data-duzelt],[data-teslim],[data-olmadi],[data-geri]');
        if (!t) return;
        if (t.dataset.duzelt) duzeltAc(Number(t.dataset.duzelt));
        else if (t.dataset.teslim) teslim(Number(t.dataset.teslim));
        else if (t.dataset.olmadi) olmadi(Number(t.dataset.olmadi));
        else if (t.dataset.geri) geriAl(Number(t.dataset.geri));
    });
    $('#dMahalle').addEventListener('change', () => sokakListesi($('#dMahalle').value));
    $('#dKaydet').addEventListener('click', duzeltKaydet);
    $('#dHarita').addEventListener('click', () => {
        const p = duzeltilen; if (!p) return;
        $('#duzelt').close();
        haritadanSec(`Paket ${p.no} nerede?`, (lat, lng) => {
            p.konum = { lat, lng, kaynak: 'elle' };
            ogrenilen[anahtar(p)] = { lat: +lat.toFixed(6), lng: +lng.toFixed(6), t: Date.now() }; yaz('ks-ogrenilen', ogrenilen);
            yenidenSirala(); sekme('rota'); tost(`Paket ${p.no} işaretlendi`);
        });
    });
    $('#dSil').addEventListener('click', () => {
        const p = duzeltilen; if (!p) return;
        gun.paketler = gun.paketler.filter((x) => x !== p); ham.delete(p.no);
        $('#duzelt').close(); yenidenSirala(); tost(`Paket ${p.no} çıkarıldı`);
    });
    $('#cikisBurasi').addEventListener('click', async () => {
        try { const k = await konumAl(); if (!icinde(k.lat, k.lng)) { tost('Konum Kuşadası dışında'); return; } cikisYap(k.lat, k.lng, `Şube (konumdan, ±${Math.round(k.dogruluk)} m)`); ayarAc(); }
        catch { tost('Konum alınamadı'); }
    });
    $('#cikisHarita').addEventListener('click', () => { $('#ayarlar').close(); haritadanSec('çıkış noktası', (lat, lng) => { cikisYap(lat, lng, 'Haritadan seçilen nokta'); sekme('rota'); }); });
    $('#cikisAdresKaydet').addEventListener('click', async () => {
        const a = $('#cikisAdres').value.trim(); if (!a) return;
        const p = paketOlustur(-1, a); ham.delete(-1);
        await konumla(p);
        if (!p.konum) { tost('Adres bulunamadı — haritadan seç'); return; }
        cikisYap(p.konum.lat, p.konum.lng, a); ayarAc();
    });
    $('#anahtarSina').addEventListener('click', async () => {
        ayar.googleAnahtar = $('#googleAnahtar').value.trim(); ayarKaydet();
        if (!ayar.googleAnahtar) { $('#anahtarDurum').textContent = 'Anahtar boş.'; return; }
        $('#anahtarDurum').textContent = 'Sınanıyor…';
        const g = await googleKodla('Atatürk Bulvarı, Kuşadası, Aydın');
        $('#anahtarDurum').textContent = g ? `Çalışıyor (${g.kalite}).` : `Çalışmadı: ${googleDurum || 'sonuç yok'}`;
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
        gun = null; ham.clear(); try { localStorage.removeItem('ks-gun'); } catch { /* yok */ }
        $('#ayarlar').close(); ciz(); sekme('yukle'); tost('Liste silindi');
    });
}

/* ---------- açılış ---------- */
async function ac() {
    $('#tarih').textContent = new Date().toLocaleDateString('tr-TR', { weekday: 'long', day: 'numeric', month: 'long' });
    try {
        const [y, s] = await Promise.all([fetch('yol.json').then((r) => r.json()), fetch('sokak.json').then((r) => r.json())]);
        ag = K.agKur(y); soz = K.sozlukKur(s);
        $('#veriTarih').textContent = (s.tarih || '').replace('indirildi', 'veri');
    } catch (e) {
        $('#yukleniyor').textContent = 'Harita verisi yüklenemedi. İnternet bağlantısını kontrol edip sayfayı yenile.'; return;
    }
    $('#yukleniyor').remove();
    baglan();
    ciz();
    sekme(gun?.rota ? 'rota' : 'yukle');
    if ('serviceWorker' in navigator && window.isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});   // https ya da localhost
}
window.__kargo = { durum: () => ({ ayar, gun, ogrenilenSayisi: Object.keys(ogrenilen).length, googleDurum }) };   // sınama için (salt okuma)
ac();
})();
