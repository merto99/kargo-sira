/* Kargo Sırası — yazı okuyucu (sayfanın işçisi). Fotoğraf ve ekran görüntüsü TELEFONUN İÇİNDE okunur, bir yere gönderilmez.
   Model: PP-OCRv6 tiny (PaddleOCR, Apache-2.0; okuma modelinin son katmanı Latin / Türkçe harflere indirildi) · çalıştırıcı: ONNX Runtime Web (MIT). Bkz. kutuphane/okuyucu/KAYNAK.txt
   Akış: gri görüntü → yazı nerede (bul.onnx) → her satır KENDİ EĞİMİYLE kesilir → harfleri (oku.onnx). Aynı dosya sınamada node'da da çalışır. */
(function (kok) {
'use strict';
const UZUN = 1280, ESIK = 0.3, GUVEN = 0.5, BOY = 48, KUTU_SINIRI = 400;
const ORT_RENK = [[0.485, 0.229], [0.456, 0.224], [0.406, 0.225]];   // modelin eğitildiği ölçek

/* v: gri görüntü (W × H). Ara noktanın değeri (çift doğrusal). */
const nokta = (v, W, H, x, y) => {
    const fx = Math.min(W - 1, Math.max(0, x)), fy = Math.min(H - 1, Math.max(0, y)), ix = fx | 0, iy = fy | 0, a = fx - ix, b = fy - iy, i = iy * W + ix, j = ix + 1 < W ? 1 : 0, l = iy + 1 < H ? W : 0;
    return (v[i] * (1 - a) + v[i + j] * a) * (1 - b) + (v[i + l] * (1 - a) + v[i + l + j] * a) * b;
};
/* Yazı haritası → satırlar. Poşet kıvrılınca aynı etikette satırların eğimi birkaç derece değişiyor; düz kutu iki satırı birden kesiyordu → her parçanın eğimi kendi
   noktalarının doğrusu. Dönen: ortası (mx, my), eğimi (C, Z = kos, sin), kendi ekseninde kesilecek yer (u0…u1 boyunca, w0…w1 enine) ve işaretli parçanın
   başı, sonu, ortalama kalınlığı (bas, son, kal); harita ölçeğinde. */
function satirlariBul(harita, en, boy) {
    const gor = new Uint8Array(en * boy), yigin = new Int32Array(en * boy), px = new Int32Array(en * boy), py = new Int32Array(en * boy), son = [];
    for (let i = 0; i < harita.length; i++) {
        if (gor[i] || harita[i] <= ESIK) continue;
        let n = 1, say = 0, top = 0; yigin[0] = i; gor[i] = 1;
        while (n) {
            const j = yigin[--n], x = j % en, y = (j / en) | 0; top += harita[j]; px[say] = x; py[say++] = y;
            if (x > 0 && !gor[j - 1] && harita[j - 1] > ESIK) { gor[j - 1] = 1; yigin[n++] = j - 1; }
            if (x < en - 1 && !gor[j + 1] && harita[j + 1] > ESIK) { gor[j + 1] = 1; yigin[n++] = j + 1; }
            if (y > 0 && !gor[j - en] && harita[j - en] > ESIK) { gor[j - en] = 1; yigin[n++] = j - en; }
            if (y < boy - 1 && !gor[j + en] && harita[j + en] > ESIK) { gor[j + en] = 1; yigin[n++] = j + en; }
        }
        if (say < 20 || top / say < GUVEN) continue;
        let mx = 0, my = 0, xx = 0, xy = 0;
        for (let q = 0; q < say; q++) { mx += px[q]; my += py[q]; }
        mx /= say; my /= say;
        for (let q = 0; q < say; q++) { xx += (px[q] - mx) ** 2; xy += (px[q] - mx) * (py[q] - my); }
        const sinir = (aci) => {
            const C = Math.cos(aci), Z = Math.sin(aci); let u0 = 1e9, u1 = -1e9, w0 = 1e9, w1 = -1e9;
            for (let q = 0; q < say; q++) { const X = px[q] - mx, Y = py[q] - my, u = X * C + Y * Z, w = Y * C - X * Z; if (u < u0) u0 = u; if (u > u1) u1 = u; if (w < w0) w0 = w; if (w > w1) w1 = w; }
            return { C, Z, u0: u0 - 0.5, u1: u1 + 0.5, w0: w0 - 0.5, w1: w1 + 0.5 };
        };
        let k = sinir(0);
        if (k.u1 - k.u0 > 3 * (k.w1 - k.w0) && xx) { const aci = Math.atan(xy / xx); if (Math.abs(aci) < 0.3) k = sinir(aci); }
        const h = k.w1 - k.w0; if (h < 3) continue;
        son.push({ C: k.C, Z: k.Z, mx: mx + 0.5, my: my + 0.5, bas: k.u0, son: k.u1, kal: say / (k.u1 - k.u0), u0: k.u0 - h * 0.6, u1: k.u1 + h * 0.6, w0: k.w0 - h * 0.4, w1: k.w1 + h * 0.4 });   // model yazıyı dar işaretliyor: pay
    }
    return son.length > KUTU_SINIRI ? son.sort((a, b) => (b.u1 - b.u0) * (b.w1 - b.w0) - (a.u1 - a.u0) * (a.w1 - a.w0)).slice(0, KUTU_SINIRI) : son;
}
/* D: yazıyı bulan, R: okuyan model oturumu · harfler[0] boş sınıf, sonuncusu boşluk. */
function okuyucuKur(ort, D, R, harfler) {
    const rakam = new Uint8Array(harfler.length); harfler.forEach((h, i) => { rakam[i] = i === 0 || /^\d$/.test(h) ? 1 : 0; });
    const birak = (c) => { for (const t of Object.values(c)) if (t.dispose) t.dispose(); };
    async function harita(v, W, H) {
        const k = Math.min(1, UZUN / Math.max(W, H)), w = Math.round(W * k), h = Math.round(H * k), en = Math.ceil(w / 32) * 32, boy = Math.ceil(h / 32) * 32, n = Math.max(1, Math.ceil(1 / k)), T = new Float32Array(3 * en * boy), alan = en * boy;
        for (let y = 0; y < boy; y++) for (let x = 0; x < en; x++) {
            let t = 0;
            if (x < w && y < h) { for (let q = 0; q < n; q++) for (let p = 0; p < n; p++) t += nokta(v, W, H, (x + (p + 0.5) / n) * W / w - 0.5, (y + (q + 0.5) / n) * H / h - 0.5); t /= n * n * 255; }
            for (let r = 0; r < 3; r++) T[r * alan + y * en + x] = (t - ORT_RENK[r][0]) / ORT_RENK[r][1];
        }
        const c = await D.run({ [D.inputNames[0]]: new ort.Tensor('float32', T, [1, 3, boy, en]) }), s = satirlariBul(c[D.outputNames[0]].data, en, boy); birak(c);
        return { k, s };
    }
    /* v: gri noktalar · yalnizRakam: harf hiç aranmaz. Dönen parçalar: { t: yazı, x, x1, y, h, b: taban çizgisi (0–1), g: güven (0–100) }; yükseklik SOL uçtan (eğik satırın ortası bir alttakinin başıyla karışır). */
    async function oku(v, W, H, { yalnizRakam = false } = {}) {
        const { k, s } = await harita(v, W, H), son = [], kal = s.map((q) => q.kal).sort((a, b) => a - b), genel = kal[kal.length >> 1];
        for (const q of s) {
            const en = Math.max(8, Math.round(BOY * (q.u1 - q.u0) / (q.w1 - q.w0))), alan = BOY * en, F = new Float32Array(3 * alan), du = (q.u1 - q.u0) / en, dw = (q.w1 - q.w0) / BOY, nx = Math.max(1, Math.ceil(du / k)), ny = Math.max(1, Math.ceil(dw / k));
            for (let y = 0; y < BOY; y++) for (let x = 0; x < en; x++) {
                let t = 0;
                for (let m = 0; m < ny; m++) for (let r = 0; r < nx; r++) { const u = q.u0 + (x + (r + 0.5) / nx) * du, w = q.w0 + (y + (m + 0.5) / ny) * dw; t += nokta(v, W, H, (q.mx + u * q.C - w * q.Z) / k - 0.5, (q.my + u * q.Z + w * q.C) / k - 0.5); }
                F[y * en + x] = t / (nx * ny) / 127.5 - 1;
            }
            F.copyWithin(alan, 0, alan); F.copyWithin(2 * alan, 0, alan);
            const c = await R.run({ [R.inputNames[0]]: new ort.Tensor('float32', F, [1, 3, BOY, en]) }), z = c[R.outputNames[0]], L = z.dims[1], S = z.dims[2], d = z.data;
            let once = 0, t = '', top = 0, n = 0;
            for (let a = 0; a < L; a++) {
                let e = 0, izin = 0;
                for (let j = 0; j < S; j++) { if (yalnizRakam) { if (!rakam[j]) continue; izin += d[a * S + j]; } if (d[a * S + j] > d[a * S + e]) e = j; }
                if (e && e !== once) { t += harfler[e]; top += yalnizRakam ? d[a * S + e] / Math.max(izin, 0.05) : d[a * S + e]; n++; }
                once = e;
            }
            birak(c); if (!t.trim()) continue;
            /* YAZININ KENDİ KENARLARI (kesilen yer değil): işaretli parça yazıdan dar; oranlar yerleri bilinen 32 satırda ölçüldü. Kalınlık harflere göre oynuyor ("Üç" kalın çıkıyor)
               → aynı boydaki satırlarda görüntünün ortanca kalınlığı. Liste görüntüsünde kart ölçüleri buna dayanıyor: taban çizgisi ± 1 nokta. */
            const o = q.kal > genel * 0.65 && q.kal < genel * 1.5 ? genel : q.kal, orta = q.my + (q.bas - 0.49 * o) * q.Z;
            son.push({ t, x: Math.max(0, (q.mx + (q.bas - 0.49 * o) * q.C) / k) / W, x1: Math.min(W, (q.mx + (q.son + 0.49 * o) * q.C) / k) / W, y: (orta - 0.73 * o) / k / H, h: 1.78 * o / k / H, b: (orta + 0.86 * o) / k / H, g: Math.round(top / n * 100) });
        }
        return son;
    }
    return { oku };
}
kok.KargoOkuyucu = { okuyucuKur };
if (typeof module !== 'undefined' && module.exports) module.exports = kok.KargoOkuyucu;

/* ---------- işçi: dosyalar ilk kullanımda iner (~6 MB, bir kez; sonra telefonda durur) ---------- */
if (typeof importScripts === 'function') {
    const KLASOR = 'kutuphane/okuyucu/', DOSYA = ['ort.wasm.gz', 'bul.onnx.gz', 'oku.onnx.gz']; let O = null;
    const SIMD = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]);
    const al = async (ad) => { const r = await fetch(KLASOR + ad); if (!r.ok) throw new Error(`${ad}: ${r.status}`); return r; };
    async function ac(ilerle) {
        if (typeof DecompressionStream === 'undefined' || !WebAssembly.validate(SIMD)) throw new Error('desteklenmiyor');
        const { harfler, boy } = await (await al('okuyucu.json')).json(), top = DOSYA.reduce((t, a) => t + boy[a], 0); let inen = 0;
        const [calisan, bul, okuma] = await Promise.all(DOSYA.map(async (ad) => {
            const sayac = new TransformStream({ transform(p, c) { inen += p.byteLength; ilerle(inen, top); c.enqueue(p); } });
            return new Uint8Array(await new Response((await al(ad)).body.pipeThrough(sayac).pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
        }));
        importScripts(`${KLASOR}ort.js`);
        const ort = self.ort, adres = URL.createObjectURL(new Blob([calisan], { type: 'application/wasm' })), oturum = (b) => ort.InferenceSession.create(b, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
        Object.assign(ort.env.wasm, { numThreads: 1, wasmPaths: { 'ort-wasm-simd.wasm': adres } }); ort.env.logLevel = 'error';   // tek iş parçacığı: paylaşımlı bellek istemez (iPhone'da 4 GB adres ayırması tutmayabilir)
        O = okuyucuKur(ort, await oturum(bul), await oturum(okuma), harfler);
        URL.revokeObjectURL(adres);
    }
    self.onmessage = async ({ data: m }) => {
        try {
            if (m.is === 'ac') { await ac((inen, top) => self.postMessage({ inen, top })); self.postMessage({ no: m.no, sonuc: true }); }
            else self.postMessage({ no: m.no, sonuc: await O.oku(m.gri, m.en, m.boy, m) });
        } catch (e) { self.postMessage({ no: m.no, hata: String((e && e.message) || e).slice(0, 200) }); }
    };
}
})(typeof self !== 'undefined' ? self : globalThis);
