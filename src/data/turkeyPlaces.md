# Türkiye yer veri seti (`turkeyPlaces.json`)

Keşif haritasının internetsiz, anında açılan temel katmanı. Canlı kaynaklar (OpenStreetMap/Overpass, Wikidata)
bunun üstüne ekler; kimlikler canlı Wikidata ile aynıdır (`wd-Q…`), aynı yer iki kez görünmez.

- **Kaynak:** [Wikidata](https://www.wikidata.org) — veriler CC0 (kamu malı). Fotoğraflar için yalnızca Wikimedia
  Commons dosya adı saklanır; uygulama fotoğrafı gösterirken yazar ve lisans bilgisini Commons'tan alır.
- **Kapsam:** Türkiye'de bulunan (P17 = Q43) ve koordinatı olan ören yerleri, antik kentler, harabeler, tümülüsler,
  kaleler, hisarlar, surlar, saraylar, müzeler, camiler, kiliseler, manastırlar, tapınaklar, külliyeler, su kemerleri,
  tarihî köprüler, kuleler, türbeler, anıtlar, tarihî semtler, şelaleler, mağaralar, kanyonlar, göller, kaplıcalar,
  milli parklar, doğa koruma alanları, plajlar ve dağlar.
- **Ayıklama:** Cami, kilise, köprü, kule, anıt, mezar/türbe, dağ, plaj gibi çok kalabalık türlerde yalnızca en az bir
  Vikipedi maddesi olan kayıtlar alınır. Adı olmayan (yalnızca Q numarası olan) kayıtlar atılır.
- **Konum doğruluğu:** Koordinatı, bağlı olduğu yerleşimin (P131) koordinatıyla neredeyse aynı olan kayıtlar
  "yaklaşık" olarak işaretlenir (bayrak 4); uygulama bunları OpenStreetMap'teki gerçek konuma göre düzeltir.
- **Satır biçimi:** `[qid, ad, enlem×1e5, boylam×1e5, tür sırası, site bağlantısı sayısı, bayraklar, Commons dosyası?]`
  Bayraklar: 1 = Türkçe Vikipedi maddesi var, 2 = UNESCO Dünya Mirası, 4 = konum yaklaşık.
- **Yenileme:** Wikidata SPARQL'de Türkiye 1°×1° kutulara bölünerek `wikibase:box` + `wdt:P17 wd:Q43` ile sorgulanır
  (türler `turkeyPlaces.ts` ve `services/wikidataPlaces.ts` içinde).
