# Restoran logoları

Bu klasöre konan her görsel (`.png`, `.jpg`, `.jpeg`, `.webp`, `.svg`) ana sayfadaki kayan logo bandında gösterilir.

- Dosya adı restoranın adı olarak okunur (erişilebilirlik metni): `koz-ocakbasi.png` → "koz ocakbasi".
- Şeffaf arka planlı, yatay logolar en iyi sonucu verir; bant logoları 40 px yükseklikte gösterir.
- Klasör boşsa bant yerine özellik etiketleri kayar.
- Bantta önce **feast-api'den gelen logolar** gösterilir: bir proje feast'e bağlandığında restoranın logosu kaydedilir ve `GET /api/showcase/restaurant-logos` ucundan gelir.
- Şu anki sekiz SVG **kurgusal örnek restoranlardır** (demo için) ve feast'ten 8'den az logo geldiğinde bandı doldurur. Gerçek logolar yeterli olunca bunları silebilirsiniz.
- Dosya ekledikten sonra `npm run build` (ya da dev sunucusu) yeterlidir; kod değişikliği gerekmez.
