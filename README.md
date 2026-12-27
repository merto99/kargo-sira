# Kargo Sırası

Sabah kargo etiketlerinden en kısa dağıtım sırasını çıkaran, telefonda çalışan web uygulaması (Kuşadası).

- Ekran görüntüsü ya da etiket fotoğrafı telefonun içinde okunur; görüntü bir yere gönderilmez. Hazır yazı da yapıştırılabilir.
- Adresler sokak ağında bulunur, çıkış noktasından en kısa sıra hesaplanır (tek yönlü yollar dahil).
- Alıcı adı / telefonu saklanmaz; liste yalnız telefonun tarayıcısında durur. “Listeyi gönder” sırayı bağlantının # parçasına yazar, sunucuya bir şey gitmez.
- İsteğe bağlı Google anahtarı yalnız telefonda saklanır, depoda yoktur. Google'ın bulduğu yerler yalnız Google haritasında gösterilir.

Yol ağı ve sokak adları (`yol.json`, `sokak.json`): © OpenStreetMap katkıcıları — Open Database License (ODbL). Harita: Leaflet 1.9.4 (BSD-2). Yazı okuma: PP-OCRv6 tiny modeli (PaddleOCR, Apache-2.0) ve ONNX Runtime Web (MIT) — kaynaklar, sürümler ve modelde yapılan değişiklik `kutuphane/okuyucu/KAYNAK.txt` içinde.

`acik.json` (kapı numaralarının ve açık haritada adı olmayan sokakların yeri): Overture Maps Foundation 2026-12-16.0 sürümünün “places” verisinden türetildi —
Meta ve Microsoft kayıtları CDLA-Permissive-2.0 (`lisans-cdla.txt`), AllThePlaces kayıtları CC0. İşletme adı, telefon ya da kimlik içermez.
