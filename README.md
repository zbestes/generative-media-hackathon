# feast-lens

e2vc Hackathon için **fal.ai** ile geliştirilen generative media uygulaması.

Restoran sahipleri doğrudan kayıt olur, restoranlarının **feast-api-key**'i ile proje oluşturur ve şunları üretir:

- **Ürün görselleri**: kaynak fotoğraf + tema (normal mod) veya serbest prompt ve model parametreleri (gelişmiş mod). Her görsel yeniden üretilebilir, geçmişten seçilebilir ve **feast menüsüne gönderilebilir**.
- **Kampanya görselleri**: feast'e **kampanya olarak eklenebilir**.
- **Kampanya videoları** (opsiyonel sesli): yalnızca **indirilebilir**, feast'e eklenemez.
- **İçerik paneli** (Canva'daki "Yüklemeler" gibi): menü ürünleri, yüklenen görsel/video/ses dosyaları ve üretilen içerikler tek yerde. Öğeler prompt editörüne **sürükle-bırak** ile ya da tıklanarak referans olarak eklenir. Gelişmiş modda prompt'a `@1`, `@2` işaretleri olarak girer. Bir görsel ürün kartındaki "Kaynak" alanına bırakılarak kaynak fotoğraf da yapılabilir.

> feast-api gerçek API'ye (v1) bağlıdır; `FAL_API_MODE=mock` iken fal, `FEAST_API_MODE=mock` iken feast **mock modda** çalışır, yani akış uçtan uca anahtarsız denenebilir.
>
> Sunucuda paylaşılan bir fal anahtarı yoktur. `FAL_API_MODE=live` iken her kullanıcı **Hesap** sayfasından kendi fal API anahtarını ekler; üretimler o kullanıcının fal hesabından ücretlendirilir. Anahtar şifreli saklanır ve istemciye gönderilmez.
>
> feast'e gönderim anahtarın yetkisine bağlıdır:
>   - `read` anahtar yalnızca okur.
>   - `content_creator` anahtar ürün görseli yükleyip kampanya oluşturabilir; bu kampanyalar restoran sahibinin onayını bekler. Menü metnini değiştiremez.
>   - `read_write` anahtar her şeyi yapabilir.
>
> Kampanya videoları feast'e gönderilmez, yalnızca indirilir.

## Teknoloji

| Katman | Seçim |
| --- | --- |
| Arayüz | Vite + React 19, React Router 7, TanStack Query, Tailwind CSS 4, lucide-react |
| Sunucu | Node 22, Express 5, TypeScript |
| Veritabanı | SQLite (better-sqlite3) + Drizzle ORM; migration'lar açılışta otomatik uygulanır |
| Doğrulama | Zod 4 (istemci ve sunucu aynı şemaları kullanır) |
| Medya üretimi | `@fal-ai/client` kuyruk API'si (submit → status → result) |
| Auth | e-posta + şifre (bcrypt), httpOnly JWT cookie |
| i18n | TR / EN, tip güvenli sözlük |
| Dağıtım | Tek Docker container, tek port (API + SPA + medya) |

Renkler: `#101828` (ink), `#FF3434` (brand), `#FFFFFF`. Token'lar [src/client/styles.css](src/client/styles.css) içinde.

## Hızlı başlangıç

```bash
npm install
cp .env.example .env      # Windows: copy .env.example .env
npm run dev
```

- Arayüz: http://localhost:5173 (Vite, `/api` ve `/media` isteklerini 3000'e yönlendirir)
- API: http://localhost:3000

`FAL_API_MODE=mock` (varsayılan) iken üretimler ~3 saniyede "tamamlanır" ve yer tutucu SVG görseller oluşur. Mock feast-api herhangi bir anahtarı kabul eder ("invalid" ile başlayanları reddeder) ve örnek bir restoran (Köz Ocakbaşı, 6 ürün) döner.

## Docker

```bash
# .env içinde APP_SECRET tanımlı olmalı (production'da zorunlu)
docker compose up --build -d
```

Uygulama http://localhost:3000 adresinde açılır. SQLite veritabanı ve tüm medya `feast-lens-data` volume'unda (`/app/data`) tutulur.

## Ortam değişkenleri

| Değişken | Açıklama |
| --- | --- |
| `APP_SECRET` | Oturum imzası ve feast-api-key şifrelemesi. **Production'da zorunlu.** |
| `APP_URL` | Dış adres. `https://` ise cookie `secure` olur; public ise feast'e medya URL'i olarak kullanılır. |
| `DATA_DIR` | SQLite + medya klasörü (varsayılan `./data`) |
| `FAL_API_MODE` | `mock` (varsayılan, yer tutucu görseller) veya `live` (her kullanıcı kendi fal anahtarıyla üretir) |
| `FAL_MODEL_PRODUCT_IMAGE` / `FAL_MODEL_CAMPAIGN_IMAGE` / `FAL_MODEL_CAMPAIGN_VIDEO` | fal endpoint id'leri |
| `FAL_MODEL_SOCIAL_IMAGE` / `FAL_MODEL_SOCIAL_VIDEO` | Sosyal medya sihirbazının varsayılan görsel / video modeli |
| `FAL_MODEL_BRAND_CONCEPT` / `FAL_MODEL_BRAND_MOCKUP` | Marka kimliğinin genel varsayılanı (ürün başına seçim `src/shared/branding-models.ts`'te) |
| `FAL_MODEL_VIDEO_AUDIO` | Opsiyonel. Tanımlıysa sesli videolar iki aşamada üretilir (video → ses). |
| `FAL_VISION_MODEL` | Vision modeli: metin önerisi, kampanya planı ve eleştirmeni, trend analizi (varsayılan `google/gemini-2.5-flash`) |
| `FEAST_API_MODE` | `mock` veya `live` |
| `FEAST_API_BASE_URL` | `live` modda zorunlu: `https://mutfak.feast.tr/api/v1` |
| `TRUST_PROXY` | Ters vekil arkasındaki atlama sayısı (hız limiti gerçek istemci IP'sini görsün diye) |
| `META_AD_LIBRARY_TOKEN` | Opsiyonel. Kanca/trend hattı için Meta Ad Library API belirteci; boşsa yalnızca küratörlü kanca kütüphanesi |
| `TRENDS_SEARCH_TERMS` / `TRENDS_COUNTRIES` / `TRENDS_REFRESH_HOURS` / `TRENDS_ANALYZE_PER_RUN` | Trend hattının arama terimleri, AB ülkeleri, yenileme sıklığı ve tur başına etiketleme sınırı |
| `FFMPEG_PATH` / `FFPROBE_PATH` | Bitmiş video aşaması için ffmpeg ve ffprobe (varsayılan PATH'teki `ffmpeg` / `ffprobe`; Docker imajı içerir) |
| `FEAST_SHOWCASE_POINTS` | Ana sayfa restoran bandı: feast'in herkese açık "yakındaki restoranlar" ucunda sorgulanan noktalar, `boylam,enlem;…` (varsayılan Kadıköy, Beşiktaş, Şişli; boşsa kapalı). Profil fotoğrafları 128 px WebP'ye küçültülüp 1 saat önbelleklenir. |
| `FEAST_PUBLIC_BASE_URL` | feast arka ucu (varsayılan `https://mutfak.feast.tr`) |
| `FEAST_SHOWCASE_API_KEY` | Opsiyonel. Ana sayfa vitrini: bu feast hesabının restoran logoları ve menü görselleri gösterilir (yalnızca okuma, 1 saat önbellek). feast'te restoranları listeleyen herkese açık bir uç nokta yoktur. |
| `CORS_ORIGINS` | `/api`'yi çağırabilecek diğer kökenler, virgülle (varsayılan `capacitor://localhost`, iOS uygulaması) |

## Proje yapısı

```
src/
├── shared/                 # istemci + sunucu ortak kod
│   ├── schemas.ts          # zod şemaları (form ve API doğrulaması)
│   ├── types.ts            # API DTO'ları
│   ├── themes.ts           # normal mod tema presetleri
│   └── feast.ts            # normalize feast restoran/ürün tipleri
├── server/
│   ├── index.ts            # açılış: migration, worker, listen
│   ├── app.ts              # Express app, route'lar, SPA servis
│   ├── config/
│   │   ├── env.ts          # zod ile doğrulanan env
│   │   └── models.ts       # ★ fal model kayıt defteri (endpoint + input mapping)
│   ├── db/                 # drizzle şema + bağlantı
│   ├── routes/             # auth, projects, products, campaigns, generations
│   └── services/
│       ├── fal/provider.ts       # fal kuyruk istemcisi + mock
│       ├── feast/                # ★ FeastClient arayüzü, mock ve HTTP iskeleti
│       ├── generation.service.ts # kuyruk/worker: queued → running → completed
│       ├── prompts.ts            # prompt mühendisliği
│       └── project.service.ts
└── client/
    ├── i18n/               # tr.ts (kaynak), en.ts
    ├── components/         # ui, layout, generation (form, tema, önizleme), project
    ├── pages/
    └── lib/                # api, react-query hook'ları
drizzle/                    # SQL migration'lar
```

## Bekleyen entegrasyonlar

### fal modelleri: [src/server/config/models.ts](src/server/config/models.ts)

Gelişmiş modda kullanıcı yalnızca `MODEL_CATALOG` içindeki modellerden, o üretim türüne uygun olanları seçebilir. Normal mod her türün varsayılan modelini kullanır.

1. `.env` içinde `FAL_API_MODE=live` yapıp sunucuyu yeniden başlatın. Her kullanıcı https://fal.ai/dashboard/keys adresinden kendi anahtarını oluşturup **Hesap** sayfasına ekler.
2. Kataloğa model eklemek ya da çıkarmak için `MODEL_CATALOG`'u düzenleyin. Her kayıtta şunlar var:
   - `endpointId`
   - hangi türlerde seçilebileceği (`kinds`)
   - arayüzde hangi parametre alanlarının gösterileceği (`capabilities`)
   - modelin input şemasına göre parametre eşlemesi (`buildInput`)

   Şemayı `https://fal.ai/models/<endpointId>/api` sayfasından alın. Katalogda şunlar var:
   - Görsel: Seedream 5.0 Pro (+Edit), Nano Banana Pro (+Edit), Nano Banana 2.1 (+Edit), GPT Image 2 Edit, GPT Image 2.5 Sunburst Edit, GPT Image 2.5 Flare, GPT Image 2.6 Sunburst (+Edit)
   - Video: fal'ın listesindeki tüm üretim modelleri (Kling 3.0, Seedance 2.5, Wan 3.0 Prime, MiniMax H3, LTX 2.3, Kling O3 Edit, Kling Motion Control). Elemek için kaydı silmeniz yeterli.
3. Varsayılan modeller (normal mod ve sihirbazlar):
   - menü ürün görseli: Seedream 5.0 Pro Edit
   - kampanya görseli: GPT Image 2.6 Sunburst Edit
   - kampanya videosu: MiniMax H3 Max Reference-to-Video, seçilen yemeklerin fotoğraflarından aksiyonlu sahne üretir
   - sosyal medya görseli (post, story, video kapağı): Nano Banana 2.1 Edit (2K), 4:5 ve 9:16'yı doğrudan üretir
   - sosyal medya videosu (reels, reklam videosu): MiniMax H3 Max Reference-to-Video, ürün ve mekân fotoğraflarından; başlık ve logo ayrı kapak görseline yazılır
   - marka kimliği (logo, ambalaj, menü...): ürüne göre, model testindeki en iyi model ([`src/shared/branding-models.ts`](src/shared/branding-models.ts)); kullanıcı sihirbazın "Gelişmiş" bölümünden değiştirebilir

   Varsayılanlar [`src/server/config/models.ts`](src/server/config/models.ts) içindeki `DEFAULT_KEYS`'tedir; `FAL_MODEL_*` ortam değişkenleri bunları değiştirebilir.
4. Görsel gerektiren bir model kaynak görsel olmadan kullanılırsa davranış moda göre değişir:
   - normal modda `fallbackWithoutImage` modeline düşülür (ör. Seedream 5.0 Pro Edit → Seedream 5.0 Pro, GPT Image 2.6 Sunburst Edit → GPT Image 2.6 Sunburst)
   - gelişmiş modda açıkça seçilmişse `MODEL_NEEDS_IMAGE` hatası verilir

   Video veya ses gerektiren modellerde (Kling O3 Edit, Motion Control, LTX Audio-to-Video) ilgili dosya panelden referans olarak eklenmelidir.
5. Dinamik prompt: sosyal medya üretiminden önce `FAL_VISION_MODEL` (Gemini) yemek ve mekân fotoğraflarına, menüdeki yemek adlarına ve sahibin Türkçe notlarına bakıp şablonu dolduran kısa bir İngilizce plan çıkarır (yemeğin tarifi, yemeğe uygun aksiyon, salon, notların görsel karşılığı). Plan alınamazsa üretim şablonla sürer; mock modda çağrılmaz.
6. Video düzenleme (sosyal medya videoları): sonuç ekranında beğenilmeyen aralık seçilip kesilebilir ya da yalnızca o kısım yapay zekâya yeniden ürettirilebilir (aralığın sınır kareleri başlangıç/bitiş karesi olur, ses korunur). Sunucuda ffmpeg gerekir; Docker imajında var, yerelde `brew install ffmpeg`.
7. Varsayılan MiniMax H3 Max reference-to-video, Kling 3.0, Seedance 2.5 ve Wan 3.0 sesi kendileri üretir; H3 Max text-to-video ise sessizdir (ses için `FAL_MODEL_VIDEO_AUDIO`). Sihirbazlar bunu katalogdan okur. Varsayılan video modeli görsel beklemediği için video, kampanya görselini veya sosyal medya kapağını beklemeden başlar.
6. Çıktı URL'i [`extractMediaUrl`](src/server/services/fal/provider.ts) ile bulunur (`images[]`, `image`, `video`...). Farklı bir çıktı formatı varsa burayı genişletin.

Üretim akışı DB tabanlıdır: worker `queued` kayıtları fal kuyruğuna gönderir, `running` olanların durumunu kontrol eder ve sonucu `DATA_DIR/media/generated/` altına indirir. Sunucu yeniden başlasa da işler `fal_request_id` üzerinden kaldığı yerden devam eder.

### feast-api: [src/server/services/feast/http.ts](src/server/services/feast/http.ts)

Kaynak: https://feast.tr/developers/feast-api.md ve `https://mutfak.feast.tr/api/v1/openapi.json`. Uygulamanın geri kalanı yalnızca [`FeastClient`](src/server/services/feast/types.ts) arayüzünü kullanır.

- Proje, anahtarın ait olduğu feast **hesabına** bağlanır (`GET /me`); hesap id'si ve yetki (`read` / `content_creator` / `read_write`) projeye kaydedilir. Hesabın tüm menülerindeki ürünler gelir; ürün id'leri yalnızca menü içinde tekil olduğu için `products.feast_menu_id` ile birlikte saklanır. Hesapta restoran yoksa başlıkta hesap adı gösterilir. feast'teki kampanyalar da onay durumlarıyla (`pending_approval`) projeye okunur.
- Hatalar feast `error.code` alanına göre ayrılır (`FEAST_INVALID_KEY`, `FEAST_PLAN_REQUIRED`, `FEAST_INSUFFICIENT_SCOPE`, `FEAST_CAMPAIGN_LIMIT`, `FEAST_UPLOAD_FAILED`, `FEAST_RATE_LIMITED`, `FEAST_NOT_FOUND`...). feast'in mesaj metni istemciye iletilmez.
- İstek başına 15 sn zaman aşımı. Okumalar 429'da `Retry-After` kadar (en fazla 5 sn, 2 kez) bekleyip yeniden denenir. Yazmalar `Idempotency-Key` taşır ve otomatik tekrarlanmaz.
- feast para birimi döndürmez; fiyatlar TRY kabul edilir.
- **Görsel yükleme (presigned):** görsel önce `sharp` ile feast kurallarına uygun WebP'ye çevrilir: uzun kenar 1200 px, en fazla 2 MB, gerekirse kalite düşürülür ([lib/image.ts](src/server/lib/image.ts)). Ardından:
  1. `POST /uploads` ile bilet alınır (`item_image` / `campaign_image`).
  2. Baytlar dönen `upload_url`'e, verilen header'larla `PUT` edilir. Bu isteğe API anahtarı **gönderilmez**.
  3. Dönen `image_key` bağlanır: ürün için `PUT /menus/{m}/items/{i}/picture`, kampanya için `POST /campaigns` içindeki `image_key` alanı.
- **Kampanya oluşturma:** başlık en fazla 80, açıklama en fazla 300 karakter olabilir. Başlangıç ve bitiş tarihi zorunludur. `restaurant_ids` olarak projenin restoranı gönderilir.
- **Kampanyalar düzenlenemez:** feast API kampanya düzenlemeye ve silmeye izin vermez. Bu yüzden aynı kampanyanın ikinci kez gönderilmesi engellenir (`CAMPAIGN_ALREADY_ON_FEAST`).

`FEAST_API_MODE=live` ve `FEAST_API_BASE_URL=https://mutfak.feast.tr/api/v1` ile etkinleşir.

### İçerik hatları: [src/server/pipelines/registry.ts](src/server/pipelines/registry.ts)

Her içerik biçiminin kendi hattı vardır ve aşamaları tek yerde tanımlıdır (`GET /api/pipelines` aynı listeyi döner):

| Hat | Aşamalar |
| --- | --- |
| `menu_photo` | gerçek ürün fotoğrafı → düzenleme (yemek korunur, yalnızca sahne değişir) |
| `campaign_image` | seçilen yemeklerin fotoğrafları → yazısız kampanya görseli |
| `campaign_video` | yemek fotoğrafları → trend kancası → reference-to-video → (ses) → kampanya adı ve restoran adı bindirilir |
| `instagram_post` / `instagram_story` | referanslar → Türkçe başlığı görsel modeli yazar |
| `instagram_reels` / `ad_video` | referanslar → başlıklı kapak görseli → trend kancası → video → (ses) → Türkçe kanca yazısı ve bitiş kartı bindirilir |
| `brand_<ürün>` (logo, bardak, peçete, kutu, çanta, ambalaj, menü, kartvizit, üniforma, tabela, etiket, diğer) | referanslar → konsept → konseptten gerçekçi mockup |

- **Bitmiş video** ([video-finish.ts](src/server/lib/video-finish.ts)): video modelleri yazı çizemediği için yazı sonradan basılır. Yazı, Instrument Sans Bold'un (OFL, [assets/fonts](assets/fonts)) glif çizgilerinden şeffaf PNG'ye çizilir ve ffmpeg `overlay` ile bindirilir; drawtext/freetype gerekmez, Türkçe harfler her ortamda aynıdır. Kanca yazısı ilk ~2.6 sn karenin üstten %30'unda, bitiş kartı son 1.8 sn'de restoranın marka renginde. Başarısız olursa iş düşmez, yazısız video teslim edilir.
- **Yazı sırası:** sahibin başlığı → trend kancasının Türkçe şablonu → amacın varsayılan kancası. Yemek adı bilinmiyorsa o şablon atlanır; yazılar her zaman sunucuda kurulur.
- **Kampanya görseli, creative engineer döngüsü** ([services/campaign-creative.service.ts](src/server/services/campaign-creative.service.ts), [lib/campaign-layout.ts](src/server/lib/campaign-layout.ts)):
  - **Brief:** sihirbaz kampanya türünü (hafta sonu, yeni lezzet, happy hour, öğle menüsü, özel gün), başlığı, açıklamayı, isteğe bağlı somut **fırsatı**, tarihleri, temayı, notu ve yemek fotoğraflarını gönderir. Geçerlilik satırı tarihlerden kodla hesaplanır ("Hafta sonları · 28 Kasım – 5 Aralık").
  - **Art director** (`FAL_VISION_MODEL`, fal `openrouter/router/vision`): kampanya türünün sahnesiyle iki konsept yazar (Hero: tek yemek yakın; Context: masa ya da ellerle an, yüz yok), görünür bir kampanya ipucu ve brief'te adı geçen özel günü (ör. Yılbaşı) verir, üst üçte biri başlığa bırakır, fırsatta geçen ürünü gösterir. Konsept başına bir görsel, yalnızca o konseptin yemekleriyle.
  - **Ölçü:** kampanya görseli feast kampanya kartı ölçüsünde, tam **1200×896** üretilir; her kreatif fotoğraf bu kadraja oturtulduktan sonra dizilir, böylece başka ölçüdeki eski görseller de boşluksuz ve yazısı kesilmeden 1200×896 olur. feast'e giden temiz görsel de 1200×896.
  - **Kreatif:** başlık, künye (özel günde günün adı), marka renginde fırsat rozeti, geçerlilik ve restoran adı kodla basılır (Türkçe harfler doğru çıksın diye modele yazdırılmaz); her kampanya türünün kendi tasarımı vardır. feast'e temiz görsel gider (feast başlığı ve açıklamayı kendisi gösterir); sihirbazda ve indirmede yazılı kreatif görünür.
  - **Eleştirmen:** iki çağrı. Kapılar (referanslarla): yemek tanınıyor, yabancı yiyecek yok, yazı yok, çizim bozuk değil, iştah kaçıran kusur yok; adet ve garnitür yok sayılır. Kreatif skor (yalnızca çıktıyla, 0–100): iştah 20, tek odak 15, kampanya ipucu 15, kaydırmayı durdurma 12, başlık alanı 10, tema 8, ışık 8, insan sıcaklığı 7, profesyonel his 5. Kapılardan geçenler arasında feast ölçüsündeki en yüksek skorlu görsel seçilir; takılan görsel bir kez düzeltilir.
  - **Kampanya videosu** ([services/campaign-video.ts](src/server/services/campaign-video.ts)): normal modda sosyal medya video hattından geçer (stil, müzik, kurgu, Gemini dinamik planı, videoya basılan Türkçe kanca ve bitiş kartı). Brief kampanyadan kurulur: başlık videoya basılır, fırsat vurgu, açıklama ve not ek yönerge, kampanyanın yemekleri ürün referansıdır; kampanya türü amacı, stili, müziği ve kurguyu seçer (ör. yeni lezzet: ilk ısırık, sinematik; happy hour: hızlı kesme, pop). Video 9:16'dır, kampanyaya bağlıdır ve yalnızca indirilir; feast'e kampanya görseli gider.
  - Mock modda, fotoğrafsız yemekte, hatada ya da 45 sn zaman aşımında tek şablonlu görsele düşülür. Gelişmiş modda (kullanıcının prompt'u) konsept, eleştirmen ve kreatif yok.
  - Açık konular: ağırlıkları sahip seçimleri ve CTR ile kalibre etmek, iki konsepti yan yana karşılaştırmak (VLM puanları tavana yapışıyor), yerel kusurlar için maskeli düzenleme (`mask_url`), OCR ve kontrast ölçümü kodda, kampanya sayfası formuna tür ve fırsat alanları.
- **Kanca/trend hattı** ([services/trends](src/server/services/trends)): küratörlü kütüphane, Meta Ad Library (AB) ve elle eklenen örnekleri günlük toplar, kancayı modelle etiketler, yayında kalma süresi ve tazelikle puanlar. Rakip videosu saklanmaz; yalnızca bağlantı ve türetilmiş özellikler tutulur.

### Evaller ve maliyet: [src/server/evals](src/server/evals)

`npm run eval` hiçbir fal çağrısı yapmadan üç denetim koşar ve ürün başına maliyet tablosu basar (testlerin parçası olarak `npm test` içinde de çalışır):

- **Sözleşme evali:** her ürünün varsayılan ve yedek modeline giden girdi, tüm oran / süre / referans sayısı kombinasyonlarında modelin fal şemasına uyar ([model-contracts.ts](src/server/evals/model-contracts.ts), belgelerden derlendi).
- **Prompt kalite evali:** tüm ürünlerin promptları belgelenmiş kurallara uyar (tırnak yalnızca görsele yazılacak metinde, videoda köşeli parantez ve oran yok, kanca ilk saniyede, konuşma yasağı, Seedream için 600 kelime altı).
- **Maliyet evali:** belgelenmiş fiyatlardan ürün başına tahmin ve bütçe tavanı; varsayılan model pahalı bir modele çevrilirse test kırılır.

| Ürün (varsayılan modeller) | 5 sn | 10 sn |
| --- | --- | --- |
| Menü fotoğrafı (Seedream) | $0.068 | |
| Kampanya görseli (1200×896, 2 konsept + eleştiri, en fazla 2 düzeltme) | $0.082–0.226 | |
| Post / story (Nano Banana 2.1, 2K, başlıklı) | $0.066–0.075 | |
| Kampanya videosu (H3 Max ref2v, 480p) | $0.25 | $0.50 |
| Reels / reklam videosu (kapak + video) | $0.32–0.33 | $0.57–0.58 |
| Marka ürünü (konsept + mockup) | $0.21–0.22 | |

Maliyet ayarları fal'ın fiyat sayfalarına dayanır:

- H3'e en fazla 4 referans görsel gider (prompt numaraları buna göre kesilir). İstek başına 4.096 referans tokenı ücretsizdir: kare görsel 1.024, 3:4 görsel 1.376 token sayılır. Yani 4 kare görsel ücretsiz, 4 kare olmayan menü fotoğrafı ~$0.028 ek ücret getirir.
- GPT Image yazısız görselde `low` kalite ve `low` planlama kullanır. Fiyat boyuta göre fal'ın tablosundan alınır; üst sınır reasoning tokenlarını ($10 / 1M) ekler. Referans görsel başına girdi tokenı belgelenmemiştir (tahmin).
- 4:5 görseller `portrait_4_3` (3:4) yerine 960x1200, kampanya görselleri feast kartı ölçüsünde 1200x896 açık boyutla istenir.
- Kanca etiketleme turda en fazla 10 örnek.

### Dayanıklılık ve koruma

- **Worker:** geçici sağlayıcı hataları (ağ, 5xx, 429) işi öldürmez; iş `running` kalır ve sonraki turda yeniden denenir. Art arda 8 geçici hatada ya da kalıcı (4xx) hatada iş `failed` olur.
- **Yüklemeler:** görsellerin türü istemcinin beyanından değil dosya içeriğinden doğrulanır ([image-type.ts](src/server/lib/image-type.ts)).
- **Hız limiti** (IP başına, bellek içi): kayıt ve giriş 15 dk'da 20 istek.

## API özeti

| Metot | Yol | Açıklama |
| --- | --- | --- |
| GET | `/api/health` | fal/feast modları |
| GET | `/api/models` | Gelişmiş modda seçilebilecek fal modelleri |
| POST | `/api/auth/register` · `/login` · `/logout` | Oturum |
| GET | `/api/auth/me` | Aktif kullanıcı (`falApiKeyHint`: kayıtlı fal anahtarının son 4 karakteri) |
| PUT/DELETE | `/api/account/fal-key` | Kullanıcının kendi fal API anahtarını kaydet / sil |
| GET/POST | `/api/projects` | Projeler / feast-api-key ile proje oluşturma |
| GET/DELETE | `/api/projects/:id` | Proje detayı (ürünler, kampanyalar, üretimler) / silme |
| POST | `/api/projects/:id/sync` | feast'ten yeniden çek |
| POST | `/api/projects/:id/products/generate` | Toplu ürün görseli üretimi |
| POST | `/api/projects/:id/assets` | İçerik kütüphanesine dosya yükleme (multipart `files`, görsel/video/ses) |
| DELETE | `/api/projects/:id/assets/:assetId` | Kütüphaneden dosya silme |
| POST | `/api/projects/:id/products/:pid/source-image` | Kaynak fotoğraf yükleme (multipart `image`, kütüphaneye de eklenir) |
| PUT/DELETE | `/api/projects/:id/products/:pid/source` | Panelden bırakılan görseli kaynak yap / kaynağı kaldır |
| POST | `/api/projects/:id/products/:pid/generate` · `/select` · `/publish` | Üret / seç / feast menüsüne gönder |
| POST | `/api/projects/:id/products/:pid/suggest-text` · `/apply-text` | Fotoğraftan açıklama, rozet, alerjen öner / onaylanan metni feast'e yaz |
| GET | `/api/showcase/restaurant-logos` | feast restoranlarının adı ve profil fotoğrafı: önce `FEAST_SHOWCASE_API_KEY` hesabı, sonra bağlı projeler (herkese açık, ana sayfa bandı için) |
| POST | `/api/projects/:id/campaigns` | Kampanya oluştur |
| POST | `/api/projects/:id/campaigns/:cid/generate` · `/select` · `/publish` | Görsel veya video üret / seç / feast'e kampanya olarak ekle |
| GET | `/api/generations/:id` | Üretim durumu |
| POST | `/api/generations/:id/regenerate` | Aynı ayarlarla yeniden üret |
| GET | `/api/generations/:id/download` | İndir (videolar için) |

## Komutlar

| Komut | Açıklama |
| --- | --- |
| `npm run dev` | Sunucu (tsx watch) + Vite birlikte |
| `npm run build` | `dist/client` (Vite) + `dist/server` (esbuild) |
| `npm start` | Production build'i çalıştır |
| `npm run typecheck` | İstemci ve sunucu tip kontrolü |
| `npm test` | Birim testleri (node:test; ağ ve anahtar gerektirmez) |
| `npm run db:generate` | Şema değişikliğinden migration üret |
| `npm run db:studio` | Drizzle Studio |
| `npm run build:ios` | iOS paketi: `.env.ios`'taki `VITE_API_ORIGIN` ile Vite build + `cap sync ios` |
| `npm run ios:open` | Xcode projesini aç |
| `npm run ios:assets` | Uygulama simgesi, açılış ekranı ve web logosunu `resources/brand/lens-sticker.png` çıkartmasından üret |

## iOS uygulaması

Web arayüzünün aynısı Capacitor 8 ile native bir iOS uygulamasına paketlenir; tek kod tabanı, aynı ekranlar.

- **Native çubuklar:** üst gezinme çubuğu ve alt sekme çubuğu gerçek UIKit çubuklarıdır (`@capgo/capacitor-native-navigation`); iOS 26+ onları sistemin **Liquid Glass** malzemesiyle çizer. Yönlendirme React Router'da kalır (`src/client/native/routes.ts`, `NativeChrome.tsx`).
- **Oturum:** WKWebView'da httpOnly cookie güvenilir olmadığından uygulama `X-Feast-Client: ios` gönderir, JWT'yi gövdede alır, **Keychain**'de saklar ve `Authorization: Bearer` ile yollar. Web cookie akışı değişmedi.
- **Paylaşım:** indirme düğmeleri uygulamada dosyayı indirip iOS paylaşım sayfasını açar (Fotoğraflara kaydet, Instagram, AirDrop).
- **Diğer:** açılış ekranı, açık/koyu/renklendirilmiş simge, dokunsal geri bildirim, çevrimdışı uyarısı, uygulama öne gelince veri yenileme, klavye yeniden boyutlandırma, gömülü yazı tipleri.

Simülatörde çalıştırma (Xcode 26+):

```bash
FAL_KEY= npm run dev:server      # API, mock modda (ücretsiz). Port 3000 değilse .env.ios'u güncelleyin.
npm run build:ios                # VITE_API_ORIGIN=http://localhost:3000 ile paketler
npm run ios:open                 # Xcode'da bir iPhone simülatörü seçip Run
```

Cihaz / TestFlight için sunucu HTTPS ile erişilebilir olmalı: `VITE_API_ORIGIN=https://<sunucu> npm run build:ios:release` (HTTPS değilse derleme durur). Paket kimliği `tr.feast.lens`; imzalama takımı Xcode'da seçilir.
