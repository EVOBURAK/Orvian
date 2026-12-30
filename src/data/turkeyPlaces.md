# Türkiye yer veri seti (`turkeyPlaces.json`, biçim v2)

Keşif haritasının, rota üstü durak önerilerinin, "Bugün ne gezeyim?" ve gezi otomatik planının internetsiz, anında
açılan temel katmanı. Canlı kaynaklar (OpenStreetMap/Overpass, Wikidata) bunun üstüne ekler; kimlikler canlı kaynaklarla
aynıdır (`wd-Q…`, `osm-node-…`), aynı yer iki kez görünmez.

V2 satırları, harita açılışında kademeli okunabilmesi için en çok 192 satırlık JSON dizileri halinde `blocks` içinde saklanır. `count` toplam satır sayısıdır. Betiklerde okuma ve yazma için `scripts/place-catalog.mjs` kullanılır.

## Kaynaklar ve lisans

- **[Wikidata](https://www.wikidata.org)** (CC0): tarihî yerler, müzeler, ibadet yerleri, doğal yerler; ad (önce Türkçe),
  kısa Türkçe açıklama, ilçe (P131 zinciri), fotoğraf (yalnız Commons dosya adı), UNESCO, Vikipedi bağlantı sayısı.
- **[OpenStreetMap](https://www.openstreetmap.org)** (ODbL, © OpenStreetMap katkıcıları): seyir noktaları, plajlar,
  şelaleler, mağaralar, yaylalar, adalar, vadi/kanyonlar, kaplıcalar, koruma alanları; ayrıca Wikidata kayıtlarının
  yaklaşık konumlarının düzeltilmesi (aynı Wikidata kimliğini taşıyan OSM öğesinin konumu).
- OSM'den türetilmiş veri içerdiği için **bu dosya bütünüyle Open Database License (ODbL) 1.0** ile sunulur. Uygulama
  haritada "© OpenStreetMap" atfını gösterir. Fotoğraflar gösterilirken yazar ve lisans Commons'tan alınır.

## Kapsam ve ayıklama (3 Aralık 2026)

- **Alt sınıflar:** her tür, Türkiye'de kullanılan Wikidata alt sınıflarıyla birlikte alınır (ör. milli park =
  "millî park" + "millî park (Türkiye)": v1'de 60 parkın yalnız 5'i vardı). Sınıf listesi betikte (`TYPES`).
- **Çöp sınıflar alınmaz:** korugan, askerî karakol, otel, okul, istasyon, fabrika, hastane, stadyum…
- **Kalabalık türler** (cami, kilise, köprü, türbe, çeşme, konak…): yalnız Vikipedi maddesi (ya da fotoğrafı) olanlar.
  Köprü/kule/anıt: 1950 sonrası yapılar yalnız çok tanınmışsa. Tümülüs: yalnız tanınmışlar (v1'de 1.179 kayıt, çoğu
  Trakya'da adsız höyük; Kırklareli 522 yerle en kalabalık ildi). İbadet yerleri için tarihî değer kuralı v1'deki gibi.
- **OSM satırları:** yalnız il sınırları içinde, Latin/Türkçe adlı (komşu ülkelerin Arapça/Yunanca/Gürcüce kayıtları
  atılır), çöp ad kalıpları (kargo, otel, kulüp, kafe…) elenir. Yayla: yalnız "… Yaylası" adlı mezra/mevki.
  Wikidata'da bulunan ya da 2 km içinde aynı adlı bir kayıt varsa eklenmez.
- **İl ve ilçe:** il plakası il sınırı poligonundan (`provinceBoundaries.json`; kıyıda 8 km'ye kadar en yakın il),
  ilçe Wikidata'dan. Uygulama yerin ilini artık haritada taranan bölgeden değil buradan alır.

## Satır biçimi

`[kimlik, ad, enlem×1e5, boylam×1e5, tür sırası, site bağlantısı, bayraklar, il plakası, ilçe sırası, Commons dosyası?, açıklama?]`

- kimlik: sayı = Wikidata Q numarası; metin = OSM (`n123` düğüm, `w123` yol, `r123` ilişki).
- tür sırası: dosyadaki `types` dizisinde (öncelik sırası); ilçe sırası: `districts` dizisinde, yoksa -1.
- bayraklar: 1 Türkçe Vikipedi · 2 UNESCO · 4 konum yaklaşık · 8 belgeli tarihî ibadet yeri · 16 tarihî (çıkarım) ·
  32 modern ibadet yeri · 64 konum OSM'den düzeltildi · 128 kaynak OSM.

## Listelenmeyen ve önerilmeyen kayıtlar (28 Aralık 2026)

- **`notDestinations` (38 kayıt, `turkeyPlaces.ts`):** dosyada durur, hiçbir listede görünmez: bugünkü şehrin eski adı
  (Konstantinopolis, Nikomedia), yeri bilinmeyen kentler, baraj altında kalan höyükler, girilemeyen İmralı, yanlış yerdeki ikiz.
  Kimliğiyle aranınca (eski kayıtlar) bulunur. Veri seti yeniden üretilince liste geçerliliğini korur (kimlik üzerinden).
- **`isPaperCity` / `onlyInBooks`:** yalnız eski kaynaklarda geçen antik kent ve manastırlar haritada durur, rota ve gün
  planına girmez. Ölçüt: fotoğraf yok, konum doğrulanmamış, ≤ 3 dilde yazı (açıklaması da yoksa ≤ 6 dil).
  `scripts/test-place-lists.mjs` iki kuralın bütün kayıtlarda aynı kararı verdiğini denetler.

## Ne kadar gidiliyor: `placePopularity.json` ve `placeVisits.ts` (30 Aralık 2026)

Eski sıralama Vikipedi'deki dil sayısıydı: Truva (112 dil, yılda 360 bin kişi) Topkapı Sarayı'nın (78 dil, 4,7 milyon) önündeydi; Kapalıçarşı,
Taksim, Kordon ve Kaleiçi ise veri setinde hiç yoktu. Şimdi bütün öneriler (gün planı, gezi, Keşfet, harita, asistan, bildirim) tek puanı okur:
`data/popularity.ts` `popularityOf(place)` / `rowPopularity(kimlik, dil)`, 0–100, `20 × (log10(yıllık kişi) − 2)`: 100 bin = 60, 1 milyon = 80, 8 milyon = 98.

1. **Yayımlanmış sayı** (`placeVisits.ts`): bakanlık, müze, milli park ve belediye açıklamaları. Üçüncü değer `1` ise haber tahminidir, ekranda yazmaz.
2. **El tablosu** (`scripts/build-place-popularity.mjs` `KNOWN`): sayacı olmayan meydan, cadde, semt, sahil.
3. **Tahmin**: tr + 0,15 × en Vikipedi okunması, dil sayısı ve tür; en çok 72. Ayar yayımlanmış sayılara oturtuldu.

Yenileme: `node scripts/build-place-popularity.mjs` okunmaları toplar (Wikimedia kotası sıkı, saatler sürer, kaldığı yerden devam eder),
`--write` yazar, `--show` il il ilk sıraları basar. Denetim: `test-place-lists.mjs`, `test-trip-planner.mjs`.

Aynı gün eklenen yerler: 32 tarihî çarşı (`scripts/add-turkey-bazaars.mjs`), 124 çok gidilen yer (`scripts/add-popular-places.mjs`): meydan, semt, köy, kasaba,
park, cadde, köprü, akvaryum, eğlence parkı, sahil, kayak merkezi… Toplam **16.270 yer**. `build-turkey-places.mjs` yeniden çalıştırılırsa ardından bu iki betik ve `--write` çalışır.

Sayıların kaynakları: Kültür ve Turizm Bakanlığı ve müze açıklamalarını aktaran gazeteoksijen, tgrthaber, posta, milliyet (7514058), sabah (7670125, 7249799, 6899207),
ekonomigazetesi (70199), benguturk, hurriyetdailynews (204336, 217842, 217412), cnnturk (3431421, 3432029), haberturk, cumhuriyet ve bianet (Yerebatan),
trthaber ve gazetebirlik (Çamlıca Camii), sozcu (Safranbolu), dha (Uzungöl), ntv (Muğla); milli parklar Tarım ve Orman Bakanlığı (tarimorman.gov.tr/Haber/6609).

## Yenileme

`node scripts/build-turkey-places.mjs` (önbellek `scripts/.cache/`, git dışı; `--refresh` baştan indirir). Wikidata
sorgu servisi kullanılmaz (arıza sırasında dakikada 1 sorguya kısıtlıydı): Wikidata arama (`haswbstatement`) ve
varlık API'si (`wbgetentities`, 50'şer). OSM: `ovp.dresel.systems` (Türkiye geneli katman başına 10–70 sn; Wikidata
bağlantılı öğeler 1°×1° kutularda ~5 sn).

**Konum doğrulama (8 Aralık 2026):** `node scripts/verify-place-locations.mjs [--dry]`. Yaklaşık (bayrak 4) ya da ≤3
ondalıklı Wikidata kayıtları OSM'deki yapıyla eşleştirilir (önce `wikidata` etiketi, sonra ad + uyumlu tür, rakip varsa
dokunulmaz); eşleşen kayıt OSM konumuna taşınır, bayrak 64 alır. Göl/park/ada gibi alanlar yalnız OSM düğümüyle taşınır.
İlk çalıştırma: 1.863 kayıt → 156 taşındı (medyan ~90 m, en çok ~3 km), 527 doğrulandı, 45 alan atlandı. Rapor
`scripts/.cache/verify-locations/report.tsv`. Veri seti yeniden üretilince bu betik tekrar çalıştırılmalı.
