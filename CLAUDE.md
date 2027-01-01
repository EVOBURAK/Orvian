# Lets Travel / Veyora (proje klasörü: Roamly) — Claude Code devir notu

> Bu dosya, claude.ai üzerindeki uzun geliştirme oturumlarından (25 Kasım – 1 Aralık 2026) Claude Code'a devir için yazıldı.
> Claude Code bu klasörde açılınca dosyayı kendiliğinden okur. Özellik listesi için `README.md`'ye de bak (bazı bölümleri eski, aşağıda belirtildi).
> Son güncelleme: 1 Aralık 2026.

---

## 0. Önce bunları bil (kısa özet)

- **6 Aralık 2026: uygulamanın adı Orvian** (geliştirici Evo Corp, slogan "Beyond the Known.", alt başlık "Explore, Navigate & Discover"). iOS bundle ID **`dev.evocorp.orvian`** (`app.config.js`; Android paketi hâlâ `com.roamly.discovery`, `android/` klasörü yerel). Arayüzdeki "Veroya/Veyora" metinleri Orvian oldu; kod kimlikleri (`veyora` motoru, `veyora_plus`, `VeyoraLiveActivity`) bilerek aynı. TestFlight: `eas.json` → `production` profili (`appVersionSource: remote`, `autoIncrement`); `npx eas-cli@latest build -p ios --profile production --auto-submit`. `.env` EAS'e yüklenmez (`.easignore`); gerekirse `eas env`. Uygulama simgesi hâlâ eski "V" logosu.

- **Uygulama:** Türkiye odaklı keşif + rota + navigasyon uygulaması. Kullanıcıya görünen adı **Veyora** (`app.json`), kullanıcının verdiği ad **Lets Travel**, klasör ve kod içi önek **Roamly** (`roamly.*` depolama anahtarları), paket adı `kesif-yolu`, bundle/paket kimliği `com.roamly.discovery`.
- **Yığın:** Expo SDK 58, React Native 0.88.1 (New Architecture açık), React 19.3, TypeScript 6.0, react-native-maps 1.29.11, React Navigation 7.
- **Kullanıcı:** Türkçe konuşur, samimi ("kanka"). **Bütün yanıtlar, arayüz metinleri ve kod yorumları Türkçe.** Bilgisayar Windows; telefon **iPhone + Expo Go**.
- **Çalıştırma:** `start-roamly.cmd`'ye çift tık (veya `npx expo start --clear`). Telefonda Expo Go ile `exp://<bilgisayar-IP>:8081` (son seferde `exp://192.168.1.2:8081`).
- **Git yok!** Klasör bir git deposu değil. Devam etmeden önce `git init` + ilk commit önerilir (bkz. §11).
- **Başka araçlar da bu klasörde çalıştı** (kullanıcının bilgisayarında Codex, Kiro, Cline vb. var; bazı dosyalar onlardan geldi). Bir dosyayı düzenlemeden önce mutlaka diskten yeniden oku.
- **En büyük öncelik harita** (kullanıcı defalarca vurguladı: "Harita kısmını adam akıllı yap"). Kozmetik değil, gerçek iyileştirme ister ("renk ekle demedim, adam akıllı geliştir").
- **Son yapılanlar cihazda henüz denenmedi:** yeni Ayarlar ekranı, gömülü Türkiye veri seti, hızlı tarama bitişi, rota durak düzeltmesi, sis, yeni profil (bkz. §10).

---

## 1. Komutlar

| İş | Komut |
|---|---|
| Paketleri kur | `npm install` (yeni native paketler için `npx expo install <paket>`) |
| Geliştirme sunucusu | `npx expo start --clear` veya `start-roamly.cmd` |
| Tip kontrolü | `npm run typecheck` (= `tsc --noEmit`) |
| Toplu test (paket + tip + iOS/Android export) | `test-roamly.cmd` → sonuç `roamly-test-log.txt` |
| İlk kurulum yardımcısı | `setup-roamly.cmd` (lottie, apple-auth, secure-store, crypto, speech, keep-awake) |
| Android native | `npm run android:native` (`scripts/android-native.mjs`, JDK 25 LTS seçer) |
| iOS native | `npm run ios:native` (Mac + Xcode gerekir; kullanıcıda Mac yok) |
| Paket uyumu | `npx expo install --check` (Expo terminali güncelleme uyarısı veriyor) |

- `scripts/`: `build-city-starters.py`, `build-search-catalog.mjs`, `build-world-heritage.mjs`, `stay-rates-server.mjs` (Booking fiyat servisi), `android-native.mjs`.
- `roamly-test-log.txt` (25 Kasım): iOS export adımı **`Error: kill ENOSYS`** ile düştü (Node v26.13 + `node_modules/2g`). Tip kontrolü o gün temizdi. Yeniden denenmedi.

---

## 2. Proje yapısı

```
Roamly/
├─ App.tsx                 Font yükleme (Zodiak) → SafeArea → Motion → Discovery → Auth → Premium → Undo → Root + PassportStampHost
├─ app.json / app.config.js  Expo ayarları; app.config.js .env'deki GOOGLE_MAPS_* anahtarlarını react-native-maps eklentisine verir,
│                            bundleIdentifier/package = com.roamly.discovery, extra.googleMaps.{iosEnabled,androidEnabled}
├─ .env (gizli, okunmadı/paylaşılmaz) · .env.example (değişken adları)
├─ assets/  brand, fonts (Zodiak), cartoon-icons (180), pins (166), navigation/{esin,mine,effects} (sesler), vehicle, weather, passport, places, map, experience, animations/lordicon
├─ scripts/ (yukarıda)
├─ Claude outputs/  claude.ai oturumlarından ekran önizlemeleri (gece.png, onizleme.png, yazi-tipi-onizleme.jpg) — uygulamada kullanılmaz
├─ dist/  eski expo export çıktısı
└─ src/
   ├─ navigation/  TabNavigator (iOS: yerel sekme çubuğu `@react-navigation/bottom-tabs/unstable`, SF Symbols, tabBarMinimizeBehavior 'onScrollDown';
   │               Android: JS sekmeler + GlassTabBar), chrome.ts (navigasyonda sekme çubuğunu gizleme), types.ts
   ├─ screens/     DiscoverScreen (Keşfet), MapScreen (Harita, ~2400 satır), TripsScreen, FeedScreen (Akış), ProfileScreen,
   │               SettingsSheet, OnboardingScreen, auth/AuthFlow, HomeScreen (ESKİ, kullanılmıyor)
   ├─ components/  ortak arayüz (aşağıda §6)
   ├─ context/     DiscoveryContext (ana uygulama durumu), AuthContext, PremiumContext (RevenueCat), UndoContext, useTimelineImport
   ├─ services/    veri kaynakları, rota, navigasyon, önbellek (aşağıda §3–§5)
   ├─ data/        gömülü veriler (aşağıda §3.4)
   ├─ features/    "Araçlar" (20 küçük araç: döviz, bütçe, sözlük, acil durum…), veriler `roamly.tool.*`
   ├─ vendor/      leaflet.ts (Leaflet 1.9.4, Android'de anahtarsız WebView haritası için)
   ├─ theme.ts     renkler, yazı tipleri, boşluklar, yaylar
   └─ icons.ts     IconName = Ionicons adı
```

Sekmeler (`RootTabParamList`): `'Ana Menü'` (DiscoverScreen, başlık "Keşfet"), `Harita` (`focusPlace`, `focusRequest`, `directionsTo` parametreleri), `Geziler` (`openTripId`), `Akış`, `Profil`. Her sekme `withErrorBoundary` ile sarılı.

Açılış akışı (`App.tsx` → `Root`): auth `loading` → boş; `signedOut` → `AuthFlow`; `onboarded` değilse → `OnboardingScreen`; sonra `TabNavigator`.

---

## 3. Harita veri hattı (en kritik bölüm)

### 3.1 Akış: haritada bir alan taranınca ne olur
`MapScreen` → `useAreaLoader` (`services/scanAreas.ts`; görünen alanın biraz genişini bir kez tarar, içinde gezinince yeniden taramaz).
Yer yükleyici ayarları: `maxDelta: 3.6`, `delayMs: 300`, `deadlineMs: 35_000`.

`load()` sırası:
1. **Gömülü Türkiye verisi** — `offlinePlacesIn(area, regionName)` (`data/turkeyPlaces.ts`) ağ beklemeden hemen `addFetched` ile haritaya düşer.
2. **Canlı kaynaklar paralel** — `findNearbyPlaces` (`services/nearbyPlaces.ts`): OpenStreetMap/Overpass (`osm`), Wikidata (`wiki`), OpenTripMap (`otm`, anahtar varsa), Google Places (`google`, yalnız Google haritasında). Sonuçlar `onPartial` ile 350 ms'de bir harita üstüne eklenir; aynı yer iki kez gösterilmez (`merge`: önce ad, sonra mesafe).
3. **Tarama bitişi** — `early = race(osmFinished, ilk sonuç + 3 sn) + 1,2 sn`. Yani elde yer varsa tarama göstergesi en geç ~4 sn'de kapanır; geç gelenler arka planda eklenmeye devam eder.
4. OSM düştüyse ve gömülü veri de yoksa diğer kaynaklar beklenir. Sonuç TTL: OSM başarılı ve bitmişse 10 dk, değilse 60 sn (biten karolar önbellekte olduğundan yeniden deneme yalnız eksikleri ister).
5. Tarama hapı mesajları: "Çevre taranıyor → Tarihî yerler aranıyor → Müzeler ve manzaralar → Saklı köşelere bakılıyor → Canlı kaynaklar bekleniyor" (eskiden sonuncusu "Konumlar doğrulanıyor" idi ve sonsuza kadar orada kalıyordu).

### 3.2 Karo (tile) önbellek motoru — `services/tileCache.ts`
`createTileLayer<T>({ id, tileSize, ttlMs, maxAgeMs, maxStored, concurrency, retryMs, fetchTile })` → `{ load(area, { signal, maxTiles, onTile }), tilesFor, stats }`.
- Sabit derece ızgarası; karolar AsyncStorage'da `roamly.tile.<layerId>:<x_y>` + indeks, bellekte LRU.
- Kuyruk merkeze en yakın karodan başlar; katman başına eşzamanlılık sınırı.
- **Başlamış istek iptal edilmez** (bitince önbelleğe girer); bekleyeni kalmayan, başlamamış karolar kuyruktan düşer.
- Bayat karo hemen gösterilir, arka planda tazelenir; hatalı karo `retryMs` boyunca yeniden istenmez. `AbortedError`, `abortable()`, `tileBoxString()`.

Katmanlar:
| Katman | Dosya | Karo | TTL | Not |
|---|---|---|---|---|
| `osm-detail-v1` | osmPlaces.ts | 0,2° | 3 gün | yakın ölçek ayrıntı |
| `osm-notable-v1` | osmPlaces.ts | 1° | 7 gün | uzak ölçek önemli yerler |
| `wikidata-v1` | wikidataPlaces.ts | 0,5° | 10 gün | eşzamanlılık 1, 35 sn zaman aşımı, 429/503'te 75 sn bekleme |
| `osm-stays-v1` | mapLayers.ts | 0,15° | 5 gün | konaklama katmanı (`getLodging`) |

### 3.3 Overpass istemcisi — `services/osmPlaces.ts`
- Sunucular: `EXPO_PUBLIC_OVERPASS_URL` (varsa önce) + `ovp.dresel.systems` (Avrupa+Türkiye; karo dışarıdaysa sorulmaz, `outsideEurope`), `overpass.private.coffee`, `overpass.kumi.systems`. **VK/mail.ru aynası bilerek dışarıda.** **overpass-api.de 1 Aralık'ta çıkarıldı:** otomatik istemcileri reddediyor ("for automated use, run a local instance").
- Sunucu başına en fazla 2 eşzamanlı istek; `pickEndpoint` önce en boş, sonra en hızlı sunucuyu seçer; "yedek istek" (cevap gecikirse aynı sorgu diğer sunucuya).
- Hata veren sunucu dinlenmeye alınır: 502/503/504/429/abort → 30 sn × hata sayısı (en çok ×4), diğer hatalar 15 sn × hata sayısı.
- **Hızlı vazgeçme:** bütün sunucular dinlenmedeyse (`allCooling`) istek beklemeden hata verir; harita gömülü veri + diğer kaynaklarla devam eder.
- Karo sorgu zaman aşımı 14 sn (`overpassQuery(query, undefined, 14_000, 5_000)`); sonuçta "timeout" notu varsa hata sayılır.
- `getOpenStreetMapPlaces(region, regionName, signal, { onPartial, onComplete })` en yakın 1500 kayıtla sınırlı. `compactElement` kayıtları küçültür.
- `queryEuropeanOverpass` (`ovp.dresel.systems`): `corridor.ts` (yol üstü hizmetler) ve `mapLayers.ts` (patikalar) kullanır.

**27 Kasım 2026'da kullanıcının internetinden ölçülen durum (haritanın boş kalma sebebi):**
- overpass-api.de → 502 "kapasite dolu"; overpass.private.coffee ve overpass.kumi.systems → 15 sn'de cevap yok; overpass.openstreetmap.fr → bağlanamadı.
- query.wikidata.org → kutu sorgusu 1,2–1,4 sn ✅; tr.wikipedia geosearch → 0,55 sn ✅; Photon ✅; routing.openstreetmap.de ✅.
- **1 Aralık ölçümü:** overpass-api.de otomatik kullanımı yasakladı; private.coffee/kumi hâlâ cevapsız; **ovp.dresel.systems çalışıyor** (İstanbul 0,2° karo 4 sn/555 kayıt, Doğu Anadolu dahil <1 sn). Manisa taramasında OSM 0 → 32 yer.
- Sonuç: kamuya açık Overpass güvenilmez. Bu yüzden gömülü veri seti eklendi. Kalıcı çözüm için kendi Overpass sunucusu ya da ücretli bir sağlayıcı (`EXPO_PUBLIC_OVERPASS_URL`) düşünülebilir.

### 3.4 Gömülü Türkiye yer veri seti — `src/data/turkeyPlaces.{json,ts,md}`
- **3 Aralık: biçim v2 (güncel; ayrıntı `turkeyPlaces.md`).** 16.115 yer, ~1,5 MB, 69 tür. Kaynak Wikidata API (WDQS arızalıydı) + OSM doğa katmanları (seyir noktası, plaj, şelale, mağara, yayla, ada, vadi, kaplıca, koruma alanı) → dosya **ODbL**. Satır `[kimlik, ad, enlem, boylam, tür, sitelink, bayrak, il plakası, ilçe sırası, Commons?, açıklama?]`; kimlik sayı = Q, metin = OSM (`n/w/r…` → `osm-node-…`). Her yerin gerçek ili/ilçesi var (Wikidata/OSM yerlerinin `region`'ı artık `provinceNameAt` ile, taranan bölgeden değil). Tümülüs şişmesi (Kırklareli) temizlendi; aynı ad + il + 1,5 km ikizleri birleştirilir. Gezi otomatik planı yalnız gezinin ilinden ve aynı adlı yeri iki kez seçmez. Aşağıdaki v1 notları tarihçe.
- Kaynak Wikidata (CC0). İlk sürüm 27 Kasım (8.439 yer, 35 tür); **1 Aralık'ta `scripts/build-turkey-places.mjs` ile 54 türle yeniden üretildi: 10.516 yer, ~780 KB, eski setten kaybolan 0** (5 km içinde: Manisa 27→52, Bursa 108→207, Sultanahmet 680→1243) (şehir içi tarihî yapılar: medrese, han, hamam, çeşme, türbe, konak…; ölçülen İzmir/Manisa/Bursa/İstanbul tür sıklığına göre). Yeni türlerin etiketleri `turkeyPlaces.ts` `extraTypes`'ta; simgeleri `cartoonPlaceIcon.ts` `typeIcons` (yalnız türe bakar: "Çeşme Kalesi" çeşme değil). Manisa çevresinde 136 yer (Aigai, Manisa Kalesi, Ulu Cami, Bin Tepe tümülüsleri…).
- JSON biçimi: `{ v: 1, source, types: string[35] (QID, öncelik sırasıyla), rows: Row[] }`
  Row = `[qid sayısı, ad, enlem×1e5, boylam×1e5, tür sırası, sitelink sayısı, bayraklar, CommonsDosyası?]`
  Bayraklar: `1` Türkçe Vikipedi maddesi var · `2` UNESCO · `4` konum yaklaşık (bağlı olduğu yerleşimin koordinatına oturtulmuş).
- `turkeyPlaces.ts`: JSON tembel `require` ile yüklenir, 0,1° ızgara indeksi kurulur. `offlinePlacesIn(area, regionName, limit = 900)`:
  - Dar görünüm: merkeze yakınlık (yaklaşık konumlular ×1,6 geriye itilir).
  - Geniş görünüm (`latitudeDelta > 1,2` veya `longitudeDelta > 1,6`): önem sırası (sitelink + UNESCO +40 + trWiki +2).
  - Yer kimlikleri canlı Wikidata ile aynı (`wd-Q…`), böylece çift görünmez. `offlineDatasetSize()` Ayarlar'da gösterilir.
  - Görsel: `https://commons.wikimedia.org/wiki/Special:FilePath/<dosya>`.
  - `extraTypes` (canlı listede olmayan türlerin etiket/simgesi): Cami, Kilise, Saray, Tahkimat, Hisar, Kule, Su kemeri, Kent surları, Türbe, Mezar, Tapınak, Anıt, Tarihî mekân, Tarihî semt, Külliye, Tarihî köprü, Doğa koruma alanı, Plaj, Dağ.
- Tür öncelik sırası (JSON `types`): Q15661340 antik kent, Q16560 saray, Q23413 kale, Q1785071 hisar, Q1497375 külliye, Q32815 cami, Q16970 kilise, Q44613 manastır, Q44539 tapınak, Q839954 ören yeri, Q756102 açık hava müzesi, Q3329412 arkeoloji müzesi, Q207694 sanat müzesi, Q33506 müze, Q16748868 kent surları, Q57821 tahkimat, Q474 su kemeri, Q12280 köprü, Q162875 türbe, Q34023 tümülüs, Q381885 mezar, Q109607 harabe, Q12518 kule, Q4989906 anıt, Q15243209 tarihî semt, Q1081138 tarihî mekân, Q46169 milli park, Q150784 kanyon, Q34038 şelale, Q35509 mağara, Q177380 kaplıca, Q23397 göl, Q179049 doğa koruma alanı, Q40080 plaj, Q8502 dağ.
- **Yeniden üretme: `node scripts/build-turkey-places.mjs`** (aşağıdaki adımların uygulaması; yoğun kutuları dörde böler, 429'da bekler):
  1. Türkiye'yi 1°×1° kutulara böl (enlem 35–42, boylam 25,5–44,5 → 160 kutu), 3 paralel istekle `https://query.wikidata.org/sparql` sorgula.
  2. Sorgu iskeleti (yaklaşık):
     ```sparql
     SELECT ?item ?itemLabel ?coord ?type ?sitelinks ?trArticle ?image ?unesco ?adminCoord WHERE {
       SERVICE wikibase:box { ?item wdt:P625 ?coord .
         bd:serviceParam wikibase:cornerSouthWest "Point(LON1 LAT1)"^^geo:wktLiteral .
         bd:serviceParam wikibase:cornerNorthEast "Point(LON2 LAT2)"^^geo:wktLiteral . }
       VALUES ?type { wd:Q15661340 wd:Q839954 … (35 tür) }
       ?item wdt:P31 ?type ; wdt:P17 wd:Q43 .
       OPTIONAL { ?item wikibase:sitelinks ?sitelinks }
       OPTIONAL { ?trArticle schema:about ?item ; schema:isPartOf <https://tr.wikipedia.org/> }
       OPTIONAL { ?item wdt:P18 ?image }
       OPTIONAL { ?item wdt:P1435 wd:Q9259 . BIND(true AS ?unesco) }
       OPTIONAL { ?item wdt:P131/wdt:P625 ?adminCoord }
       SERVICE wikibase:label { bd:serviceParam wikibase:language "tr,en". }
     }
     ```
  3. Ayıklama: QID'e göre birleştir; adı yalnız "Q123" olanları at; enlem < 35,78 (Kıbrıs) ve Türkiye kutusu dışını at. Kalabalık türler (cami, kilise, köprü, kule, anıt, dağ, plaj, türbe, mezar, tarihî semt, külliye, göl, tarihî mekân) yalnız sitelink ≥ 1 veya trWiki varsa. Dağ: trWiki ya da sitelink ≥ 3. Bir kaydın birden çok türü varsa öncelik listesinde en üstteki. Yaklaşık bayrağı: kendi koordinatı bağlı yerleşime 0,003° (enlem) / 0,004° (boylam) içindeyse.
  4. Ham sonuç ~21.500 satır → 16.918 kayıt → 8.439 yer.

### 3.5 Diğer harita parçaları
- `services/coordinateRefine.ts`: yaklaşık konumları (2 ondalık, GeoNames'e yapışmış) düzeltir. **1 Aralık'tan beri Photon ile** (ad + yakınlık, saniyede ≤1 istek, çağrı başına en şüpheli 8 yer); Overpass toplu düzeltme yalnız `EXPO_PUBLIC_OVERPASS_URL` tanımlıysa. `directionsTo` rota çizmeden önce yaklaşık konumu düzeltir (≤3 sn); istekler `refineChain` ile sıraya alınır, iptal edilmez. Saklama `roamly.coordinate-refine.v3`. Ayrıca `coordinateFix.ts` (seçki yerleri, `roamly.coordinate-fixes.v2`) ve `data/coordinateOverrides.ts`.
- `services/placeCache.ts`: bölge tarama önbelleği (son 10 bölge, 7 gün; `roamly.nearby.v2*`, `roamly.nearby.index.v2`). Ayarlar → "Bölge önbelleğini temizle".
- `services/mapLayers.ts`: altlık üstü şeffaf karolar (Waymarked Trails yürüyüş/bisiklet), patika çizgileri (`data/turkeyTrailSnapshot.json` + canlı OSM), konaklama.
- `components/OpenMapSurface.tsx`: `MapView` ile Leaflet WebView arasında uyarlayıcı (`AdaptiveMarker/Polyline/Tile`). Leaflet yalnız **Android'de Google anahtarı yokken ve Expo Go değilken** (`openTiles`) kullanılır. `cartoonMapImages.ts`, `webVehicleImages.ts`, `vehicleSprites.ts` bu WebView içindir.
- Harita sağlayıcı mantığı (`MapScreen`): `google = Android ? !openTiles : (mapProvider === 'google' && iosAnahtarı && !expoGo)`. **iPhone'da Expo Go'da her zaman Apple Haritalar.**
- Raptiye bırakma: haritaya uzun bas → `dropPin`; kartta yol tarifi, başlangıç/varış yap, burayı keşfet, paylaş.
- Katmanlar: Standart, Uydu + yollar, Uydu, (Google'da) Arazi. Eski "Sade" katmanı kaldırıldı.

### 3.6 Google (şimdilik KAPALI, bilinçli karar)
- **Karar (28 Kasım):** Kullanıcı Google Cloud ücretsiz denemesini istemedi. Google'sız devam; anahtar, uygulamanın **kendi derlemesi** yapılırken alınacak.
- Neden: iOS Maps SDK anahtarı native derlemeye gömülür, Expo Go'da işe yaramaz. Kullanıcıda Mac yok → iPhone'a geliştirme derlemesi için **ücretli Apple Developer Program (99 $/yıl)** + EAS Build gerekir.
- Google, kart/faturalandırma olmadan Maps anahtarı vermiyor (kartsız "Demo Key" yalnız web).
- Hazır olunca: `.env` → `GOOGLE_MAPS_IOS_API_KEY` (Maps SDK for iOS, uygulama kısıtı: iOS apps + `com.roamly.discovery`), isteğe bağlı `EXPO_PUBLIC_GOOGLE_PLACES_KEY` (Places API (New); uygulama kısıtı KOYMA çünkü fotoğraf URL'leri başlıksız yüklenir; API kısıtı + günlük kota koy).
- **Google şartları:** Google yerleri yalnız Google haritası üstünde gösterilir; Google içeriği cihazda kalıcı saklanmaz (yalnız `place_id`). `services/googlePlaces.ts` alan maskesi puan/saat/özet içerdiği için üst ücret kademesine girer.
- Uygulama içi rehber: Ayarlar → Harita ve Google → "Google API anahtarı nasıl alınır?" (5 adım + Google Cloud bağlantısı).

---

## 4. Rota ve navigasyon

- **1 Aralık: rota sistemi bağımsız modül `src/routing/`** (yalnız kendi klasöründen içe aktarır; `npm run check:routing` denetler, `npm run test:routing [-- --live]` Node'da test eder). `providers/osrm|valhalla` (şerit, tabela yönü `toward`, çıkış `exit`, şerit yoksa `keepSide`), `planner` (servis seçimi/yedek/alternatif), `engine` (oturtma, ilerleme), `session.ts` **NavigationSession** (React'siz: oturtma, rotadan çıkış, yeniden rota, varış, radar, daha hızlı yol; MapScreen yalnız `update(konum)` çağırır ve kamerayı takip ettirir), `cameras.ts` + `data/speedCameras.ts` (Türkiye OSM hız kameraları, 796, `scripts/build-speed-cameras.mjs`). `services/routing|navigation|navigationManeuvers.ts` artık köprü dosyası. Türkiye'de OSM `turn:lanes` neredeyse yok (İzmir/Ankara 0) → çoğu yerde şerit oku değil 'sağ/sol şeritte kal' önerisi görünür. Trafik verisi YOK (ücretsiz kaynak yok); 'daha hızlı yol' trafiksiz süre tahminine dayanır.
- `services/routing.ts`: FOSSGIS OSRM (`routing.openstreetmap.de`; araç, yaya, bisiklet `routed-bike`) + Valhalla (`valhalla1.openstreetmap.de`; patika, ücretli yoldan kaçınma).
  **Servis seçimi (1 Aralık, ölçülerek):** Araç/Bisiklet → önce OSRM (Valhalla araçta sürekli uzun: Manisa→Aigai 52,6 vs 46,9 km), Valhalla rotaları `findMoreRoutes` ile alternatif. Yaya/Trekking → önce Valhalla (OSRM yürüyüş süresi eğimi bilmiyor: 8,5 km yokuşa 40 dk), OSRM yedek. Ücretsiz yol → yalnız Valhalla. Patika ayarı `max_hiking_difficulty: 2` kalır (`use_tracks: 1` Sardes'te 3,15 → 4,82 km uzatıyordu). `waitForRouteSlot(signal)` iptal edilen isteklere sıra tutmaz. `alternatives: false` navigasyonda yeniden rota için.
- **27 Kasım rota sapması düzeltmesi** (15 km'lik yol 54–56 km / 1 sa 26 dk çıkıyordu):
  - Sebep 1: planlanan yerler (`plannedPlaceIds`) **sorulmadan her rotaya ara durak** olarak ekleniyordu.
  - Sebep 2: önceki yolculukta seçilen alternatif (`preferredAlternative`) yeni yolculuğa taşınıyordu.
  - Çözüm (`MapScreen`): `plannedStops` + `useStops` (varsayılan `false`) → `stops = useStops ? plannedStops : []`. Panelde "N planlı durak bu rotaya dahil / rota doğrudan hesaplanır" + "Çıkar / Rotaya ekle" satırı (`stopsToggle`). Hazır rotada "N ara durak dahil · X km — Duraksız hesapla". `lastTripKey = JSON.stringify([start, via, finish, mode, avoidTolls])` değişince `preferredAlternative = 0`. Dışarıdan rota isteği (`routeRequest`) `useStops = true`, `routeInApp` `false` yapar.
- `services/navigation.ts`: saf navigasyon motoru (rotaya oturtma, kalan mesafe/süre, sıradaki manevra, rotadan çıkış).
- `components/NavigationHUD.tsx`: manevra kartına bağlı aşağı açılan adım listesi (PanResponder, tutamak), yol adı hapı, ilerleme çubuğu, üçlü özet (varış · süre · km), **hız sınırı tabelası** (`services/speedLimit.ts`, OSM `maxspeed`, 30 m çevre), kuzey-yukarı ve ETA paylaş düğmeleri, varış özeti ("gittim" işaretleme). Props: `model, northUp, onToggleNorthUp, onShareEta, trip, onMarkVisited, visited`.
- Sesler: `services/navigationAudio.ts` + `data/navigationAudio.ts` — gerçek seslendirme kayıtları (`assets/navigation/esin`, `assets/navigation/mine`; ses adı "Esin"), efektler (`effects`: start, reroute, arrival; Freesound CC0). Hız: 0,8× (varsayılan) / 0,7×. `voiceGuidance.ts` (expo-speech yedeği; "düz devam" okunmaz), `drivingAdvisories.ts` (gece/gündüz, mola).
- Yol üstü: `services/corridor.ts` + `roadServices.ts` (akaryakıt, lezzet, mola, şarj; ~60 km parçalar), `routeTowns.ts` + `components/RouteTowns.tsx` (yol üstü şehirler, GeoNames kataloğundan internetsiz), `routeDisplay.ts` (Douglas–Peucker sadeleştirme), `components/VehicleMarker.tsx` (36 açılı araç sprite'ı).
- **8 Aralık:** durak sırası `routing/matrix.ts` (`travelMatrix`: Valhalla `sources_to_targets` 0,1–0,3 sn; FOSSGIS OSRM `table` kısıtlı, 0,2–10 sn, yalnız yedek · `orderStops`: başlangıç/varış sabit, ≤8 durak tüm sıralar, fazlası 2-opt). `calculate` ara durakları buna göre dizer; gün planı (`refinePlanWithRoads`) ve gezi otomatik planı da gerçek yol süresiyle sıralanır. Rota silme + durak çıkarma (navigasyonda `session.removeStop`; navigasyonda planlı durak `togglePlanned` ile ÇIKARILMAZ, `clearRoute` navigasyonu kapatır). Yol bildirimi `services/roadReports.ts` (12 tür: kaza, çevirme, trafik, yol çalışması, bozuk yol, yolda cisim, duran araç, buzlanma, kar, sis, su birikintisi, hayvan; hava/yüzey türleri iki yönde gösterilir; anonim, `server/api` `/v1/road-reports`). Trafik ışığı rotaya 3 m (`ON_ROUTE_M`; yan sokak/karşı şerit ışıkları 3–18 m). Konum doğrulama `scripts/verify-place-locations.mjs` (OSM ile, bayrak 64).
- **8 Aralık: rota denetimi + varış noktası.** `node --dns-result-order=ipv4first scripts/audit-routes.mjs` (npm betiği DEĞİL: package.json scripts parmak izine girer, OTA'yı bozar): 46 gerçek Türkiye yolculuğu (şehirlerarası, şehir içi, 33 tarihî/doğa yeri veri setindeki koordinata, yaya) OSRM ve Valhalla ile canlı; dolambaç, U dönüşü, geri dönüş, varışa kalan mesafe, motor farkı. `--only=ad`, `--raw` (varış seçimi kapalı), `--json=dosya`. `routing/arrival.ts` `chooseArrival`: rota yere >150 m kala bitiyorsa adaylar (OSRM bitişi, Valhalla bitişi, `services/arrivalAccess.parkingNear` OSM otoparkları) süre tablosuyla sıralanır, en iyi ikisine gerçek rota; sürüş + 1,5× yürüyüş belirgin iyiyse varış oraya (OSRM o yolu bilmiyorsa Valhalla rotası). Göbeklitepe 25,9 km/46 dk → 19,6 km; Topkapı 5 km + 2,9 km tur → 2,2 km (Divanyolu otoparkı). `resolvedEndpoints.arrival` navigasyon hedefi, `finish` yer ("Son X m yürüyerek"). Hareket hâlinde ilk rota gidiş yönüyle istenir (başlangıçta U dönüşü). Sonuç 46'da 43 sorunsuz (kalan: Aigai/Uludağ zirvesine yol yok, Bodrum Kalesi 300 m'ye araçla 2,1 km). **Süre tahmini düzeltilmedi:** OSRM şehir içinde iyimser (Kadıköy → Taksim 18 dk, Valhalla 33), Valhalla kırsalda kötümser; hız eşiğiyle kalibrasyon dağ yollarını bozuyor (Spil 49 → 72 dk), yol sınıfı bilgisi gerekir. Google rotası/verisi kullanılmaz (şartlar).

---

## 5. Arama ve konum
- `services/geocoding.ts`: **Photon** (`photon.komoot.io`, yazarken adres/işletme/mahalle, anahtarsız) → `searchAddresses`; `reverseAddress(point, signal)` (Photon /reverse, sonra Nominatim zoom 18, `waitForSearchSlot` ile 1 istek/sn). `LocationResult.icon`.
- `components/SearchSheet.tsx`: 350 ms debounce'lu canlı arama, "Adresler ve işletmeler" grubu, son aramalar (`useStored('search.recent')`), `near` prop'u (yakındakini öne al), 81 il gruplu liste.
- `services/currentLocation.ts`: uygulama geneli son bilinen konum (react-native-maps konum olaylarıyla beslenir; ayrı konum paketi yok). `expo-location` da kurulu.

---

## 6. Tasarım sistemi

- **Renkler (`theme.ts`):** kobalt `#1F4FB8` (anahtar adı `green`), koyu kobalt `#0F2A5C` (`greenDark`), gri `#5F6673`, fildişi `#FAF7F0` (`background`), balkabağı `#EE7623` (`coral`). Eski anahtar adları korunur. `brand`, `illustration` paletleri de var.
- **Yazı:** başlıklar **Zodiak** (Fontshare, ITF Free Font License; `assets/fonts`, `App.tsx`'te `useFonts`). `fonts.serif/serifBold/serifItalic`, `displayFont`. **Zodiak yüzlerinde `fontWeight` VERME** (her ağırlık ayrı dosya; Android'de sahte kalınlaştırır). Gövde ve sayılar sistem yazısı.
- **Cam (`components/Glass.tsx`):** iOS 26+ gerçek Liquid Glass (`expo-glass-effect`), eski iOS blur, Android ve "Saydamlığı azalt"/"Kontrastı artır" açıkken opak. Props: `tint, dark, clear, prominent, pointerEvents="none"` (arka plan katmanı). `isInteractive` **kapalı** (iOS 26'da içindeki düğmelere dokunuşu engelliyordu). `GlassGroup` yakın camları eritir. Opaklığı <1 bir ebeveynin içinde ilk kez çizilen cam görünmez kalır.
- **`components/ScreenKit.tsx`:** `Screen` (props `title`, `titleAfter`, `titleAction`, `hero`, `ambient`), `useScrollChrome({ title, threshold, action, overDarkHero })` → `{ track, chrome }` (kaydırınca beliren yüzen cam başlık), `FloatingTitle`, `IconButton`, `ActionButton` (prominent cam), `Choice`, `Segmented`, `StatusCard`, `GlassCard`, `ui` stilleri.
- **Hareket (`components/motion.tsx`):** `SpringPressable`, `Rise`, `useReduceMotion`; yaylar `appleSpring(response, damping)` (`theme.springs`).
- `components/Sheet.tsx`: iOS pageSheet, Android alttan sayfa (içinde `PassportStampHost` da var).
- `components/PassportStamp.tsx`: "Gittim" anında pasaport damgası kutlaması (`useVisitCelebration()`, `PassportStampHost`).
- **Dokunsal geri bildirim açık** (`services/haptics.ts`, expo-haptics; art arda çağrılar 45 ms içinde birleştirilir).

### 6.1 Ekran notları
- **Keşfet (`DiscoverScreen`):** havaya göre canlanan kapak (`WeatherScene`), "Bugünün keşfi", niyet çipleri, raflar, Araçlar.
  - **Sis düzeltmesi (27 Kasım):** sisli havada bulut lekeleri yerine `FogBand` (18 dikey gradyan dilim, dalgalı yoğunluk, kayma + nefes alma) × 3 + yer pusu; foggy'de bulut sayısı 0.
- **Profil (`ProfileScreen` + `components/ProfileHero.tsx`, 27 Kasım sıfırdan):** kenardan kenara kapak fotoğrafı (vitrindeki/son gidilen yer, yoksa profil renginden gradyan), taşan 104 px portre, Zodiak ad, gezgin seviyesi (Yeni gezgin → Yolcu (1) → Gezgin (8) → Kâşif (20) → Usta kâşif (50)), konum, biyografi, cam istatistik şeridi (Ziyaret/Şehir/Rota/Kayıt), "x / 81 il" çubuğu, "Vitrinim" (`ShowcaseGrid`), "Son gittiklerim" (`RecentVisits`). Kapakta paylaş ve ayarlar düğmeleri. Ekran odaktayken açık durum çubuğu.
- **Ayarlar (`SettingsSheet`, 28 Kasım sıfırdan, ~660 satır):**
  - Ana sayfa: arama (Türkçe karakterden bağımsız `fold()`), profil kartı, 4 hızlı anahtar kutusu (otomatik check-in, ses efektleri, yol üstü duraklar, ücretli yol yok), durum özetli kategoriler.
  - Alt sayfalar sağdan kayar, sol kenardan kaydırınca geri (PanResponder): Hesap ve profil · Rota ve navigasyon · Harita ve Google (Google durum satırları + 5 adımlı anahtar rehberi + çevrimdışı veri sayısı + kaynaklar) · Gezi geçmişi · Verilerim ve gizlilik · Hakkında.
  - iOS'ta aşağı kaydırıp kapatma her zaman `onClose` (sayfa açıkken bile; aksi halde modal yeniden açılmıyordu), Android geri tuşu önce alt sayfadan çıkar.
- **Auth:** yalnız cihazda hesap (Apple ile Giriş veya e-posta; şifre tuzlu SHA-256 özeti `expo-secure-store`'da). Sunucu yok, şifre sıfırlama yok.
  - **Google ile giriş (8 Aralık):** `@react-native-google-signin/google-signin` v17 (ücretsiz Original modül; YENİ NATIVE DERLEME İSTER, Expo Go'da ve eski derlemelerde düğme "kullanılamıyor" der, çökmez). `services/googleSignIn.ts` (Supabase yolu kaldırıldı), `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID` + `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`; `app.config.js` iOS kimliğinden `iosUrlScheme` üretir. Hesap `google:<sub>`; Google'ın doğruladığı aynı e-postalı yerel hesap varsa ona bağlanır (`Account.googleSub`). Çıkış `signOut`, hesap silme `revokeAccess`. Sunucu `POST /v1/auth/google` (JWKS ile imza + `aud` ∈ `GOOGLE_CLIENT_IDS` sırrı), tablolar `identities`, `tokens`; `SocialContext` Google hesabında profili Google kimliğine bağlar/geri alır. Düğme Google marka kurallarına göre (`GoogleButton`, standart G `assets/experience/auth-google-g.png`). `android/` yerel olduğundan eklenti Android'e uygulanmaz; gerekmez (otomatik bağlama yeter).
- **Premium:** RevenueCat (`react-native-purchases`), `veyora_plus` entitlement; Expo Go'da önizleme.

---

## 7. Veri saklama (AsyncStorage anahtarları)
`roamly.discovery.v1` (ana durum: kayıtlı/gidilen/planlı yerler, rotalar, geziler, profil, tercihler, konum noktaları) · `roamly.accounts.v1`, `roamly.auth.session.v1` · `roamly.tile.*` (karo önbelleği) · `roamly.nearby.v2*`, `roamly.nearby.index.v2` · `roamly.coordinate-fixes.v2`, `roamly.coordinate-refine.v3` · `roamly.tool.*` (araçlar; `useStored(key)` → `features/storage.ts`, ör. `search.recent`, `nav.voice`, `nav.effects`, `nav.voiceSpeed`, `budget`, `wallet`…) · `roamly.nearme.*`. Fotoğraflar uygulamanın belge klasöründe.

---

## 8. Ortam değişkenleri (`.env.example`'daki adlar; değerleri paylaşma)
`GOOGLE_MAPS_IOS_API_KEY`, `GOOGLE_MAPS_ANDROID_API_KEY`, `EXPO_PUBLIC_OSM_TILE_URL`, `EXPO_PUBLIC_GEOCODER_URL`, `EXPO_PUBLIC_OVERPASS_URL`, `EXPO_PUBLIC_VALHALLA_URL`, `EXPO_PUBLIC_OPENTRIPMAP_KEY`, `EXPO_PUBLIC_GOOGLE_PLACES_KEY`, `EXPO_PUBLIC_STAY_RATES_URL`, (yalnız sunucu) `BOOKING_DEMAND_TOKEN`, `BOOKING_AFFILIATE_ID`, `BOOKING_BOOKER_COUNTRY`, `EXPO_PUBLIC_REVENUECAT_IOS_KEY`, `EXPO_PUBLIC_REVENUECAT_ANDROID_KEY`, `EXPO_PUBLIC_VEYORA_PRIVACY_URL`, `EXPO_PUBLIC_VEYORA_TERMS_URL`.
`.env` mevcut (Expo, `GOOGLE_MAPS_ANDROID_API_KEY` ve `GOOGLE_MAPS_IOS_API_KEY` yüklediğini yazıyor; değerleri incelenmedi). **`.env` asla paylaşılmaz/commit edilmez** (`.gitignore`'da var).

---

## 9. Çalışma geçmişi (kronolojik)

**25–26 Kasım (önceki oturumlar, ayrıntısı README'de):** temel uygulama; Keşfet/Harita/Geziler/Akış/Profil; OSM + Wikidata + Wikipedia kaynakları; rota planı, alternatifler, yol üstü duraklar/şehirler/hizmetler; sesli navigasyon (Esin kayıtları); pasaport, şehir rozetleri; Google Zaman Çizelgesi içe aktarma ve otomatik check-in; 20 araç; Apple ile Giriş; RevenueCat; Liquid Glass sekme çubuğu; kobalt/balkabağı paleti.

**26–27 Kasım (bu oturum, ilk bölüm):**
- Photon ile yazarken adres/işletme araması; arama sayfası yenilendi.
- Harita katmanlarından "Sade" kaldırıldı.
- Navigasyon: adım listesi, yol hapı, ilerleme, hız sınırı, kuzey-yukarı, ETA paylaşma, varış özeti.
- Tasarım kaynakları: Zodiak yazı tipi indirildi ve bağlandı; köşe "tarama hapı" (`scanStep`, `foundFlash`).
- Harita bağlantı sorunları: karo önbellek motoru (`tileCache.ts`), OSM/Wikidata/konaklama karo katmanları, iptal ve sıra düzeltmeleri, raptiye bırakma.
- Liquid Glass genişletmesi: `prominent` cam, `useScrollChrome` + yüzen başlık; Keşfet/Geziler/Profil/Akış bağlandı.
- native-app-designer becerisiyle `PassportStamp` kutlaması.

**27 Kasım:**
- Rota sapması düzeltmesi (§4).
- Keşfet sis görseli düzeltmesi (§6.1).
- Profil sıfırdan (§6.1).
- Harita boş kalma sorunu: kök neden ölçüldü (Overpass çökük, §3.3); gömülü 8.439 yerlik Türkiye veri seti; hızlı tarama bitişi; Overpass hızlı vazgeçme ve daha kısa zaman aşımı.

**28 Kasım:**
- Ayarlar sıfırdan (§6.1).
- Google Maps API anahtarı araştırıldı; kullanıcı Google Cloud'a giriş yaptı ama **ücretsiz denemeyi reddetti** → hiçbir şey açılmadı, kart kullanılmadı. Karar: şimdilik Google'sız (§3.6).
- Expo, `start-roamly.cmd` ile başlatıldı.

**1 Aralık:** bu devir dosyası yazıldı. Claude Code'a geçildi: `git init`; tip hataları; harita işaret seçimi/kart şeridi/performans; rota servis seçimi; Photon konum düzeltme; Overpass Avrupa sunucusu; veri seti 54 tür.
- **Yeni sistemler (1 Aralık):** "Bugün ne gezeyim?" (`services/dayPlanner.ts` + `components/DayPlanSheet.tsx`, Keşif'te ✨ düğmesi; bilinirlik `details.sitelinks`, önce mutlaka görülecekler sonra dolgu, 2-opt; plan durakları `dayStops`, kalıcı plana dokunmaz) · Gezilerde "Bu günü / boş günleri otomatik planla" (`TripWorkspace.autoPlan`) · Çevrimdışı bölge indirme (`services/offlineArea.ts`, Katmanlar → Çevrimdışı; OSM+Wikidata karoları + ≤120 fotoğraf; altlık indirilemez) · Titreşim açık (`expo-haptics`, 45 ms birleştirme) · expo 58.1.0'a güncellendi · `DiscoveryContext` katalog ref'i (registerPlaces ile aynı anda updateTrip yeni yeri kaybetmiyor).
- **Kendi harita (1 Aralık, `a2a4306` → `d4a27ec`):** varsayılan harita artık **Veyora** — MapLibre GL JS 5.24.1 (`src/vendor/maplibre.ts`, BSD-3) WebView içinde, veri OpenFreeMap (OSM, anahtarsız). Stil `components/map/veyoraStyle.ts` (Apple Haritalar paleti, gündüz/gece, 3B bina z15+, O-/D- levhaları), sayfa `components/map/veyoraMapHtml.ts`; `OpenMapSurface engine="veyora"` yalnız değişen katmanları gönderir. Apple/Google Katmanlar'da seçilebilir.
- **Şimdilik yalnız Türkiye:** `data/turkeyBorder.{ts,json}` (`scripts/build-turkey-border.py`, 81 ilden). Harita dışarıyı gri/yazısız gösterir (örtü deliği = kara + 2 km; Boğaz/Marmara içeride; su ve köprüler örtünün üstünde yeniden çizilir), kamera Türkiye kutusunda. `isInTurkey` (şeritli kenar dizini, 1.500 nokta ~2,5 ms); `findNearbyPlaces` Türkiye'ye değmeyen alanda istek atmaz; Photon/Nominatim araması Türkiye ile sınırlı.
- **Navigasyon ekranı sıfırdan (`3e27ef2`):** `components/navigation/` (ManeuverCard + kavşak çizimi, RouteAhead şeridi, SpeedCluster, TripSheet, ArrivalCard); ses üç kademe (`nav.voiceAlertsOnly`); kavşağa yaklaşınca kamera yakınlaşır (`followZoom(speed, toManeuver)`).
- **Trafik ışıkları (`0c4a7a1`):** `services/trafficSignals.ts` (OSM, rota koridoru) + `routing/along.ts`; haritada lamba, şeritte işaret, hız kümesinde "Işık · 250 m", hızlı yolda sesli uyarı.
- **Tasarım:** aurora zemin (Figma "3D UI Perspective" dili, `Ambient.tsx` 'aurora'), `Flourish.tsx` (ProgressDial, CountUp, Glow). Menü hızlandırma `4b10bcb` (arka plan sekmeleri yeniden çizilmiyor).
- **iOS'ta görünmeyen işaretler ("57 yer bu alanda" ama harita boş):** react-native-maps 1.29 iOS'ta Marker `image` resmini `[RCTBridge currentBridge]` ile yüklüyor; bridgeless New Architecture'da köprü yok → resim yüklenmiyor. `AdaptiveMarker` (OpenMapSurface.tsx) iOS'ta resmi çocuk `<Image>` olarak koyuyor. Yeni bir Marker'a iOS'ta doğrudan `image` verme, `AdaptiveMarker` kullan.

**2 Aralık — navigasyon uçtan uca test (Android emülatörü `EvoConsole_API36`, sahte GPS):**
- Sahte GPS: API 36 emülatöründe `adb emu geo nmea` konumu GÜNCELLEMİYOR; `adb emu geo fix <boylam> <enlem> <yükseklik> <uydu> <hız_knot>` çalışıyor. Konum yalnız bir uygulama dinlerken iletilir: saniyede bir gönder. Aynı anda iki akış çalıştırma (birbirini ezer).
- Bulunan/düzeltilen (`3ef4493`, `6bbb9e3`): Başlat'ta ~20 ses oynatıcısı aynı anda kuruluyor, JS 2,2 sn donuyordu (`navigationAudio.warmUp` artık sıralı) · Android'de harita konum akışı "Dengeli"de tek konumdan sonra güncellenmeyebiliyordu (`deviceLocation.watchPosition` her zaman GPS) · GPS yönü 0 gelince yön-yukarı harita dönmüyordu (`session.ts`: rotadayken çelişen GPS yönü yok sayılır) · MapLibre `fitBounds` boşluğu harita iç boşluğuna EKLENİYOR, toplam ekranı aşınca sığdırma sessizce yapılmıyordu (`veyoraMapHtml` 'fit') · akaryakıt işaretleri yığılması · harita aramasında yalnız Türkiye + yakındakiler önde + kopyalar tek · varış kartı/özet metinleri · arka plan Keşfet konumla yeniden çizilmiyor · Android WebView çökerse yeniden yüklenir.
- Geliştirmede her kod değişikliği (Fast Refresh) MapScreen'i yeniden kurup navigasyonu kapatıyor; düzeltmeleri toplu yapıp sonra test et. 1–2 sn'lik "Harita çizimi" ölçümleri çoğunlukla yenilemeden hemen sonraki ilk çizimler.
- Yeni özellik (`a1a63d5`): Ev / İş / Aracım (`services/savedSpots.ts`, `roamly.tool.map.spots`): raptiye kartından kaydet, haritada Ev/İş/P, araçla varınca park yeri kendiliğinden, "Aracıma yürü", rota aramasında kısayollar.
- Çözülmedi: bir kez görülen `Uncaught (in promise) TypeError: undefined is not a function` (harita katmanları değişirken; tekrar etmedi).

---

**8 Aralık — topluluk (sunucu `server/api/`, Cloudflare Worker + D1, `orvian-api`; kurulum `server/api/README.md`; istemci adresi `EXPO_PUBLIC_ORVIAN_API_URL`, yoksa her şey yerelde):**
- **Yayında:** `https://orvian-api.burakhusta.workers.dev` (D1 `orvian`, EEUR; `SALT` sırrı kurulu; EAS `production` ortamında `EXPO_PUBLIC_ORVIAN_API_URL`). Yeniden yayın: `server/api` içinde `npx wrangler deploy`. Canlı uçtan uca deneme 18/18 (8 Aralık), deneme hesapları silindi. OTA `0eaafed7` ile build 5'e gitti.
- `context/SocialContext.tsx`: oturum açınca profil adıyla sunucu hesabı (anahtar SecureStore `orvian.social.<hesap>`), ad/fotoğraf eşitleme, arkadaş/gelen/giden listeleri, ara/ekle/engelle/şikâyet, hesap silinince `deleteRemote`.
- Akış (`FeedScreen`): `services/social/useRemoteFeed.ts` (sayfalı, aşağı çek-yenile, dakikada bir tazeleme), "Arkadaşlar" filtresi, başkalarının hikâyeleri şeritte, uzak beğeni/yorum (`feed/RemoteComments.tsx`), şikâyet/engelle, kitle seçimi Herkes/Arkadaşlar. Paylaşım hem cihaza (`addDiscovery`) hem sunucuya gider; aynı başlık+metin 10 dk içinde ise sunucudaki kopya gösterilir.
- Kişiler: `components/social/PeopleSheet.tsx` (arama, istekler, arkadaşlar), Profil'de `FriendsCard`, Akış aramasında "Kişiler".
- Linkler: `services/shareLinks.ts` (`/p` yer, `/r` rota, `/s/<id>` gönderi; Open Graph sayfaları + Apple/Google Haritalar düğmeleri). Uygulamanın URL şeması yok: link web sayfası açar (şema/universal link yeni derleme ister, OTA'yla gelmez).
- Navigasyon alt paneli (`TripSheet`) parmakla sürüklenir (Animated yükseklik, hız/konuma göre yaylanır), cam tonu açıldı (`NavGlass tint`).

- **8 Aralık (ikinci kısım):** yalnız kendi haritamız (Orvian/MapLibre; Apple/Google/uydu katmanları ve Google yerleri kaldırıldı, `MapScreen` `google = false`) · 3B arazi + gölge (`veyoraMapHtml` 'Arazi': Mapterhorn terrarium DEM, eğim ≥ 12° iken `setTerrain`, abartı 1,4; binalar z14+) · şehre inerken bulut geçişi (zoom 6,5→11,5, yalnız yakınlaşırken; Hareketi azalt'ta kapalı) · "3B göster" doğa yerlerinde 13,2 ölçek · Keşfet yeni düzen (dört kutu, Öne Çıkanlar, Rota Önerileri çipleri → Harita `dayPlan` parametresi, Yakınında kartları) · tek bildirim zili (`DiscoverNotifications` sosyal bildirimleri de gösterir) · güncelleme ekranı ZORUNLU (açık gökyüzü/deniz tasarımı, "Sonra" yok; navigasyon sürerken açılmaz) · sunucu foto çözümleme `/v1/photos`, topluluk fotoğrafları, `/v1/notifications` (yayına alınmadıysa önce `d1 execute --remote --file=schema.sql`).

- **8 Aralık: push bildirimleri** (`expo-notifications`, YENİ NATIVE DERLEME İSTER, OTA ile gelmez). `services/pushNotifications.ts` (izin, Expo anahtarı, Android kanalları `social`/`navigation`, dokunma, arka planda varış bildirimi — `liveActivity.ts` `update` içinden), `SocialContext` `push/enablePush/disablePush/testPush` (izin ilk arkadaşlık isteğinde bağlamında sorulur; Ayarlar › Hesap ve profil › Bildirimler + Hızlı ayarlar). Sunucu: `push_tokens` tablosu, `POST|DELETE /v1/push-tokens`, `POST /v1/push-tokens/test`, `GET /v1/posts/:id`; arkadaşlık isteği/kabulü, beğeni (kişi+gönderi başına günde 1), yorum → Expo Push API. Dokununca: arkadaşlık → Arkadaşlar sayfası, beğeni/yorum → Akış'ta gönderi (`Akış` `openPost` parametresi), varış → Harita. Android: `android/` elle düzenlendi (bildirim simgesi/rengi, FCM kanalı, `google-services.json` varsa `com.google.gms.google-services`); FCM için `android/app/google-services.json` + EAS'e FCM V1 anahtarı gerekir. iOS: APNs anahtarı EAS'te.

- **9 Aralık: Rust çekirdeği başladı (`core/orvian-core`).** Rust 1.100 (rustup, GNU araç zinciri, `~/.cargo/bin`; Android hedefleri aarch64/armv7/x86_64). İlk modüller TS karşılıklarının birebir kopyası: `geo` (routing/geo.ts), `simplify` (routeDisplay.simplifyForDisplay), `border` (turkeyBorder.isInTurkey), `along` (routing/along.snapAlongRoute). `cargo test` (9 test) · karşılaştırma `node --experimental-strip-types --dns-result-order=ipv4first scripts/core-parity.mjs` (npm betiği değil): sonuçlar AYNI; PC'de Rust 2–29× hızlı (sınır dizini 4,3 → 0,15 ms, 20.000 nokta Türkiye içi 17 → 6,6 ms, 2.000 nokta rotaya oturtma 5 → 1 ms). Android ARM64 için NDK 27 ile derleniyor. Köprü (9 Aralık, ikinci kısım): Expo yerel modülü `modules/orvian-core` (Android JNI `jniLibs/*/liborvian_core.so`, iOS `ios/lib/liborvian_core.a` — ikisi de Windows'ta `node scripts/build-core.mjs` ile derlenir, Mac gerekmez; ikililer depoda, EAS'te Rust gerekmez), C arayüzü `src/ffi.rs` (`ABI_VERSION` = `src/core/index.ts` ile aynı olmalı), diziler typed array ile kopyasız. JS sarıcı `src/core/index.ts`: Rust yoksa (Expo Go, eski derleme, OTA) aynı sonucu veren JS. Rust'ta: Türkiye içi süzme, rota sadeleştirme, rotaya oturtma (trafik ışığı/yol bildirimi), navigasyon `locate`, durak sırası `bestStopOrder`, polyline6 çözme, gömülü veri seti dizini (sıralama `src/data/turkeyPlacesIndex.ts`). Rota modülü bağımsız kalır: Rust `src/routing/kernels.ts` kancasıyla verilir. Karşılaştırma 20 işte AYNI, PC'de 3–40×. Rust ancak YENİ NATIVE DERLEMEDE çalışır: iOS build 11'de (runtime `579248…`) telefonda çalıştığı doğrulandı (Ayarlar › Hakkında › Hesap çekirdeği: Rust). Android APK'sı henüz eski (JS). Eski derlemeye OTA: `ORVIAN_OTA_RUNTIME=<runtime>` (app.config.js), runtime'lar `eas build:list --json` → `fingerprint.hash`. Aynı gün: gündüz haritası "Orvian Açık" (veyoraStyle.ts), profilde konum = gerçek konumun ili, Keşfet mesafesi her zaman kullanıcının konumundan, rota önerisi `recommendedRouteIndex` (güvenli ve kısa).

- **9 Aralık (akşam): çekirdek YALNIZ Rust, JS yedeği silindi** (kullanıcı kararı; önce tam yedek: `C:\Users\burak\Orvian-Yedekleri\2026-12-09_rust-oncesi`). ABI 3. Rust'a yeni taşınanlar: il sınırları (`provinces.rs` ← provinceLocation), yol üstü şehirler (`towns.rs` ← routeTowns), harita işaretleri (`markers.rs`: ızgara seçimi, çakışma ayıklama, sabit işaretler, kümeler ← mapGeometry/MapScreen), gün planı 2-opt (`order.rs improve_open_path` ← dayPlanner). Silindi: `turkeyPlacesIndex.ts`, `scripts/core-parity.mjs`, `src/bin/parity.rs`, JS locate/bestStopOrder/decodePolyline6/snapAlongRoute/simplify/isInTurkey/il testi/kümeleme; kullanılmayan `stopsAlongRoute`, `scenicStopsAlong`, `groupPlaces`. Silmeden önce yeni işler eski JS ile karşılaştırıldı: hepsi AYNI (20.000 nokta il, 15 rota/şehir denemesi, 7 görünümde işaret ve küme, sabit işaretler, 300 deneme 2-opt). `src/core/native.ts` modülü yükler, `src/core/types.ts` arayüz + ABI, `src/core/routingKernels.ts` rota çekirdekleri (Node'da da). Çekirdeksiz derlemede (Expo Go, build 11, eski APK) `CoreMissingScreen` açılır. Node testleri Rust'ı `node:ffi` ile yükler (`scripts/lib/orvian-core-node.mjs`, bilgisayar için `orvian_core.dll`, gerekirse kendisi derler): `test:routing` 15/15, `--live` 20/20. JS'te kalanlar: arayüz, ağ, metin işleri (yer birleştirme adları), tek seferlik basit matematik (`distanceMeters`). **Eski derlemelere (build 11, Android APK) `ORVIAN_OTA_RUNTIME` ile OTA GÖNDERME** — açılmazlar; önce yeni iOS + Android derlemesi.

- **10 Aralık: ABI 4, yer adları ve kaynak birleştirme Rust'ta** (kullanıcı ölçüm ms düzeyinde çıksa da istedi). `names.rs` (ad anahtarı, ad kelimeleri: Türkçe küçük harf, harf katlama, aksansız; `unicode-normalization` paketi), `twins.rs` (`merge_twins` ← nearbyPlaces.merge ikiz kararı, `collapse_twins` ← coordinateRefine.collapseTwins; anahtarlar Rust'ta önbellekli). JS'te kalan: Place nesnelerini birleştirme, `similarity` (kelimeler Rust'tan). Adlar köprüden tek dizgi, 0x1F ayraçlı. Karşılaştırma: 49.803 ad, 30.000 ikiz anahtarı, 240 birleştirme, 120 ayıklama → AYNI; birleştir+ayıkla 2,5 → 1,7 ms (bilgisayar). **build 13 (iOS `bc03149b…`) ve APK versionCode 1 (`cdd5b008…`) ABI 3: bu JS onlara OTA ile gitmez, build 14 + yeni APK gerekir.**

- **10 Aralık (ikinci kısım), yalnız JS + varlık (build 14 / yeni APK runtime'ına OTA ile gider):** navigasyonda OSM yazısı hız göstergesinin üstüne biniyordu → kaynak gösterimi küçük ⓘ (dokununca tam metin; ODbL gereği kaldırılamaz) · hız göstergesi + levha sağ altta, düğme sütununun solunda (araç hareket edince köşeye kayar) · rota silinince keşfe dönülür (eskiden yer dokunuşu "Varış yap / Rotaya durak ekle" soruyordu) · navigasyonda 3B arazi kapalı (`OpenMapSurface navigating` → WebView 'navigating'; eğik haritayı kaydırırken kasma) · trafik ışıkları önizlemede de (yakınlaşınca), navigasyonda 3 km/30 adet, direkli lamba işareti dibi gerçek konumda (veri ölçüldü: İzmir 11/12, Ankara 8/8) · rota çizgisinde ≥25° köşeler 12 m'lik eğriyle (`veyoraMapHtml roundCorners`, yalnız çizim) · ses efektlerinin hepsi yeniden sentezlendi (`scripts/generate-nav-effects.py`) · oteller: görünümdekiler pickSpread + declutter (eskiden ilk 60, rastgele), `dedupeLodging` (aynı ad 300 m) · **Tarihî ve yöresel lezzetler** (`services/historicFood.ts`, `data/regionalDishes.ts` il plakasına göre yemekler, `components/map/HistoricFoodSheet.tsx`; Katmanlar panelinde ve şehir çubuğunda; kategori `'Lezzet'`, gezi otomatik planına girmez) · harita üst alanı sade (`MapExploreHeader`: tek arama çubuğu + Rota, çipler, geçici durum hapı; Katmanlar/Konum/Gün planı sağ grupta). Harita verisi zaten en yeni OpenFreeMap yapımı (adres sabit tarihli değil; 22 Kasım 2026). Telefonda henüz denenmedi.

- **17 Aralık: App Store hazırlığı** (ayrıntı ve senin yapacakların `docs/APP_STORE.md`). KVKK Aydınlatma Metni (`legal.ts` `kvkk`; kayıt formunda onay kutusundan AYRI bilgilendirme), herkese açık `/gizlilik` `/kosullar` `/kvkk` `/destek` (`node --experimental-strip-types scripts/build-legal-pages.mjs` → `server/api/legalPages.js`; legal.ts değişince yeniden üret + deploy), hesap silinirken Apple izni geri alma (`/v1/auth/apple/revoke`, sırlar APPLE_TEAM_ID/KEY_ID/PRIVATE_KEY), inceleme hesabı (REVIEW_EMAIL/REVIEW_CODE), app.json: Türkçe izin metinleri, `privacyManifests`, `supportsTablet: false`. Bu app.json değişikliği NATIVE: yeni derleme ister.

- **25 Aralık: rota seçimi, rotadan çıkış, navigasyon hızı** (yalnız JS; Rust ABI 4 aynı).
  - **Rota seçimi (`src/routing/`):** iki motor birlikte sorulur, bütün seçenekler tek cetvelde sıralanır. `roads.ts` yol ölçüsü (gerçekçi hız; toprak ×2,5, ara sokak, dönüş ve U cezası, son ayak yürüyüşü; ekrandaki süre de buradan, 8 Aralık'taki "süre düzeltilmedi" notu eskidi) · `choice.ts` `rankRoutes`, kopya eleme, `verifyRoutes` (en iyi ikisinin ayrıldığı kesim Valhalla `trace_attributes` ile ölçülür) · `planner.ts` `withPavedEnd` = "Asfalt yol": hedefe toprak yol gidiyorsa asfaltın bittiği yerde biten rota (`search_filter.min_road_class`), `CalculatedRoute.endsAt` navigasyonun hedefi olur · `health.ts` cevap vermeyen sunucuyu dinlendirir. Ayar: Toprak yoldan kaçın (`nav.avoidUnpaved`). Ölçüm: 60 yolculukta toprak 23,9 → 18,3 km, en iyi yol 60/60; `audit-routes` 46'da 43 sorunsuz (Aigai ve Uludağ zirvesine yol yok, Göreme'de 380 m).
  - **Rotadan çıkış (`deviation.ts`, `session.ts`):** karar uzaklık + gidiş yönü + uzaklaşmayla; geri döndüren değil ileriden bağlayan yol seçilir. 60 gerçek yanlış sapakta fark etme 11 → 5 sn, yeni rota 12 → 6 sn, doğru gidişte yanlış alarm 0.
  - **Yol uyarıları (`hazards.ts`):** hemzemin geçit, kasis, toprak yol, ışık ve kameralar tek Overpass sorgusunda; gömülü kamera 801. Hız sınırı penceresi 9 km, 4 km'de bir.
  - **Harita motoru yaması (`components/map/mapEnginePatch.ts`):** MapLibre `within` süzgeci Türkiye sınırını (6.892 köşe) her yazı için baştan hesaplıyor, tek harita işçisini kilitliyordu; navigasyon başında altlık 3,9 → 1,3 sn. MapLibre sürümü değişirse `node --experimental-strip-types scripts/test-map-engine.mjs`. Navigasyonda boş maskeler ve Türkiye dışı örtüsü çizilmez, çizgi kaynakları `LINE_MAXZOOM` 14.
  - **Android ekran kartı bütçesi = ekran pikseli × 48 bayt.** Aşılırsa bütün resimler her karede yeniden yüklenir (720p telefonda kare 17 → 110 ms); büyük dokulu maskot orada hareketsiz (`AnimatedArtwork`). Yeni büyük resim eklerken hesapla.
- **27 Aralık: "Daha akıcı, daha akıllı" sürümü** (yalnız JS, altı hedefe OTA; sürüm notu `orvian-anlar-2026-12-27`).
  - **Alt çubuk:** iOS 26+ yerel sekme çubuğu (gerçek Liquid Glass, sürükleme sistemden), eski iOS ve Android'de çizilen çubuk (`TravelTabBar`, sürükleme var). iOS tarafı cihazda denenmedi.
  - **Akıcılık:** Android'de canlı bulanıklık (blur) kullanma, kasmanın ana sebebiydi. Ağır işler `services/quietTime.ts` `whenQuiet` ile boş anda. Sekme ekranında `useIsFocused` yerine `useSceneFocused`. Döngüde `normalize`/`toLocaleLowerCase('tr-TR')` yok, `lowerTr` (`data/turkishCase.ts`) var. Ölçmeden önce emülatörün sağlıklı olduğunu denetle (uzun kullanımda kendisi yavaşlıyor).
  - **Akış:** kısa videolar (Anlar) 28 Aralık'ta kaldırıldı; `features/journey/Movie.tsx`, `YearRecap.tsx`, `data/modelClips.ts` ve sunucudaki video uçları yalnız eski sürümler için duruyor.
  - **Orvian'a sor:** yazılan yeri adından tanır (`services/placeScope.ts`, `placeNames.ts`), kıyas/plan/süre bilgisini `travelFacts.ts` verir. Kullanıcının konumu sunucuya gönderilmez. Türkçe metinde `/i` bayrağı `İ`yi tutmaz, `[iİ]` yaz.
  - **Yeni araçlar:** Ortada Buluşalım (`features/meet.tsx`), Kaç Saatlik Yol? (`features/reach.tsx`), Yılın Özeti (`features/journey/YearRecap.tsx`). Süreler `routing/table.ts` (OSRM `table`: adres başına ~10 sn'de bir tablo).
  - **Çeviri:** yer türleri ilçe adlarıyla karışıyor (Konak, Kale, Saray); tür için `tType()` ve `"Konak|tür"` anahtarı kullan.
  - Testler: `scripts/test-assistant.mjs`, `test-trip-tools.mjs`, `test-personal-routes.mjs` (`node --experimental-strip-types`).

- **28 Aralık: App Store hazırlığı, yeni tanıtım, sallayınca Orvian'a sor** (sürüm notu `orvian-salla-2026-12-27`; mağaza metinleri, yaş ve gizlilik yanıtları `docs/APP_STORE.md`, sunucu yolu `docs/BULUT_SUNUCU.md`).
  - **Üye olmadan kullanım:** `AuthContext` 'guest' hâli, `services/guestData.ts`, hesap isteyen yerde `SignInPrompt`, Akış'ta `FeedGuest`. Hesap açma yaşı `legal.ts` `accountMinAge` = 18; doğum tarihi yalnız telefonda denetlenir, saklanmaz (`AgeGate`, `birthDate.ts`). Sebep: 10 Ekim 2026 yönetmeliği (15 yaş altına sosyal ağ yok, e-Devlet yaş doğrulaması).
  - **İzinler** tanıtımda değil, ihtiyaç anında sorulur; `AccessSetup`, `firstPermissions` silindi. **Açık rızalar:** yapay zekâ (`AiConsent`), trafiğe anonim katkı (`nav.trafficShare`: null = sorulmadı; ilk varışta `ArrivalCard`, sonra Ayarlar › Verilerim). Rıza yokken örnek toplanmaz.
  - **Tanıtım:** `components/intro/scenes.tsx`, görseller `assets/intro/` (gerçek harita kareleri), anahtar `orvian.intro.travel.v2`.
  - **Sallama:** `services/shake.ts` (saf algılayıcı, `scripts/test-shake.mjs`), `ShakeToAsk.tsx`; Ayarlar'dan kapanır. Açık pencere varken çalışmaz: `Modal`'ı React Native'den değil `components/Modal.tsx`'ten al.
  - `useStored` aynı anahtarı kullanan bütün ekranlarda canlı eşitlenir. Kaydet/gittim/planla çağrısından önce `registerPlaces([yer])` (katalog en çok 600 yer; yoksa kayıt kayboluyordu, `data/retiredPlaces.ts` eskileri onarır).
  - **Yurt dışındaki kullanıcı** (Apple'ın inceleyeni): `currentLocation.isAbroad` konumu yok sayar, İstanbul ile başlar (`AwayNotice`); yolda değilken **Rotayı önizle** (`routing/preview.ts`). Yurt dışı durak telefonun haritasında açılır (`externalMap.ts`), öneriler yalnız `turkeyRouteExamples`; yer öneren araçlar `useHerePoint(true)`.
  - **Yer listeleri:** ünlüler önde (`placeScope.ts` `famousFirst`, `mergeTwins`, `placesNear`), il odağı `cityHighlights.ts`, ikizler `places.ts` `catalogTwins`; GeoNames'in yabancı adlı satırları `geonames-retired.json`'da, Türkiye'deki UNESCO satırları listede yok (yer zaten veri setinde). "Yerleşim merkezine çok yakın" elemesinden antik kentler muaf (`coordinateRefine.isModernCity`). Veri düzeltmeleri `build-turkey-places.mjs` `NOT_PLACES`/`MOVED`. Test: `scripts/test-place-lists.mjs`.
    Listeden tamamen çıkanlar `turkeyPlaces.ts` `notDestinations` (şehrin eski adı, yeri bilinmeyen, sular altında, girilemeyen; `turkeyPlaces.md`); önerilmeyip yalnız haritada duranlar `isPaperCity` ve `coordinateRefine.isPlainName` ("Kalıntı 2", "Eski Kilise" gibi adı bir şey söylemeyen kayıtlar). Canlı aramadan gelen kopya `reconcileLivePlaces`'ten geçer.
    Geziye **her yer** eklenebilir: `TripsScreen` `StopPicker` + `services/stopSearch.ts` (Photon; yurt dışı gezisinde `lang=`, Türkiye'de sınırla). Photon'da `location_bias_scale=0.1` kalsın: 0.4'te "Kebap" önce 296 km uzağı veriyordu.
  - **Harita sayfası (`veyoraMapHtml.ts`) tek dizgi:** TypeScript içindeki hatayı görmez, tek bir çift tanım haritayı bembeyaz yapar. Her değişiklikten sonra `test-map-engine.mjs` (sayfanın betiklerini de ayrıştırır). İl sığdırması `focusFits`/`refit`.
  - **Liquid Glass:** fotoğraf ve harita üstünde `MediaGlass`; sayfa içinde beyaz alan. Yarı saydam kutuda `elevation` gri çizer, `boxShadow` kullan. Sabit `require` resmi `absoluteFill` ile doğal boyutunda kalır: `width: 'auto', height: 'auto'`.
  - **Harita sunucuları ayarlanabilir:** `EXPO_PUBLIC_OSRM_URL`, `_VALHALLA_URL`, `_PHOTON_URL`, `_OVERPASS_URL`. Ortak sunucular yayındaki uygulama için değil (kurallar `docs/BULUT_SUNUCU.md`).
  - **Plus** mağaza anahtarı yokken görünmez (`PremiumContext.sold`). Radar metinleri "Hız kontrolü".
  - **`app.json` değişti** (izin metinleri, gizlilik bildirimi): yeni iOS derlemesi ister; eldeki derlemelere OTA hep `ORVIAN_OTA_RUNTIME` ile. Mağaza görselleri: `node scripts/store-screens.mjs` (zorunlu boy 1206×2622, büyük boy `buyuk/` klasöründe); sayfa başı görseli `docs/magaza/header.png` (3840×1646, yazısız, App Store Connect taslağında yüklü).
    Mağaza derlemesi 35 (31 Aralık, sürüm 2.5, GitHub'ın Mac'i). Uygulama içi güncelleme on çalışma zamanına gider; 34 ve 35'inki 33 ile aynı (`2e9900c9…`).
  - **Yabancı dilde kullanım:** yasal metnin tamamı Türkçe (`legal.ts`) ve İngilizce (`legalEn.ts`), öbür dillerde yalnız başlık ve özet çevrilir. Biri değişince ikisini de yaz, `build-legal-pages.mjs` çalıştır, sunucuyu yayınla.
    iPhone izin pencereleri `src/i18n/permissions/<dil>.json` + `app.json` `locales` (yalnız yeni derlemede). İlk açılış dili `deviceLanguage()`; kilit ekranı metinleri JS'ten hazır gider.
    Sunucu metinleri `server/api/strings.js` (12 dil): e-posta dili `X-Orvian-Lang` başlığından, bildirim dili cihaz kaydından, paylaşım sayfası `Accept-Language`'dan. Küfür süzgeci `server/api/profanity.js`; yeni bir metin alanı ekleyince süzgeçten geçir.
    Ülke adları `src/i18n/countries.json` (`node scripts/build-country-names.mjs`); yerin konum satırını `tArea(place.district)` ile yaz, `t()`/`tx()` ile değil (Çankırı'nın Orta ilçesi "Mäßig" oluyor).
    **Kişi adı hiç çevrilmez** ("Doğa" İngilizcede "Nature" oluyordu). Ad girilmediyse `profileName` boş gelir, ekranda `profileName || t('Gezgin')` yazılır.
  - **App Store Connect taslağı dolu** (28 Aralık): 11 mağaza dili, 110 ülke (11 dilden biri resmî olanlar; Çin ana karası ve 31 Aralık'tan beri AB kapalı, AB'yi açmadan önce tüccar beyanı değişmeli), 13+. Gizlilik etiketi `app.json` `privacyManifests` ve `docs/APP_STORE.md` §3.7 ile aynı kalmalı: sunucuya yeni bir veri gidiyorsa üçünü birlikte değiştir.

- **29 Aralık: karanlık tema, Orvian Plus, navigasyon, sohbet, asistan, profil, AR, Arapça** (sürüm notu `orvian-karanlik-2026-12-29`).
  - **Karanlık tema (`src/appearance/`):** ekran kodu yalnız açık tema renkleriyle yazılır; `install.ts` karanlıkta her rengi çizim anında göreve göre çevirir (zemin, yazı, çizgi; tablolar `darkColors.ts`). Çevrilmemesi gereken renk (fotoğraf, harita ve navigasyon üstü) `pin('#…')` ya da `PinnedStyles.create`; elle çift renk `dual('#açık', '#koyu')`, degrade dizgisi `dualImage`. Tema değişince arayüz `key={revision}` ile baştan kurulur, navigasyonda bekletilir (`holdTheme`). Yeni renk ekleyince `scripts/test-theme.mjs` (yazı karşıtlığı). Navigasyon teması ayrı ve eski koyu renklerinde: mora çevirme.
    Yüklü üç iPhone derlemesi telefonun temasını okuyamaz (`followsPhone`): "Telefonla aynı" yeni derlemede görünür.
  - **Orvian Plus (`data/plus.ts`, `services/plusGate.ts`, `PremiumContext`, `server/api/plus.js`):** sınırlar yalnız mağaza bağlıyken işler, mavi tik ve üyelik sunucuda doğrulanır (`plus_members`; `gift` elle verilen süre). Harita, arama, rota, navigasyon, uyarılar, mesajlar ve acil durum hiç sınırlanmaz. Kurulum adımları `docs/APP_STORE.md` §7.
  - **Navigasyon:** `deviation.ts` `leaving` ilk şüphedir: araç çizgiden hemen ayrılır, yeni rota arka planda istenir. 60 gerçek yanlış sapakta fark etme 5 → 2 sn, yeni rota 6 → 4 sn (ortanca). Navigasyon ekranında `LayoutAnimation` kullanma: düğmeler takılıp kalıyordu.
  - **Uyarı pencereleri** uygulama içi: `Alert`'i React Native'den değil `services/appAlert`'ten al.
  - **Dil:** ilk açılışta telefonun birinci dili destekleniyorsa o, değilse ülkeye, sonra telefonun öbür dillerine göre; elle seçilen dil kalır. **Arapça ve sağdan sola** `src/i18n/direction.ts`: `left/right` yerine `start/end`, elle kaydırılan şeritlerde `flow`/`railX`.
  - **iOS derlemesi GitHub'ın Mac'inde** (kullanıcı kararı; `ios-testflight.yml`, mesajda `[ios]`, `EXPO_TOKEN` sırrı evoburak hesabından, numara ≥ 29). Mikrofon izni o derlemeyle gelir; eski derlemelerde kayıt düğmesi görünmez (`canRecordVoice`). İlk sürüm **ücretsiz**, Plus gizli.
  - **Ziyaret kilidi (sürüm notu `orvian-pasaport-2026-12-29`):** "Gittim" ve il kilidi yalnız telefon gerçekten oradayken açılır (`services/visitCheck.ts`, `components/useVisit.ts`; sahte konum sayılmaz, `scripts/test-visit.mjs`). Yeni bir "gittim" düğmesi `useVisitToggle` kullanmalı; doğrudan `toggleVisited` çağırma. Eski ziyaretler korunur.
  - **Keşfet'te şehir seçme yok:** bölge hep gerçek konumdur; aramadan seçilen yer Harita'da açılır.
  - **Pasaport ve 81 il:** `components/profile/{TravelMap,ProvinceMap,ProvinceStamp,PassportBook}`, `features/journey/Passport.tsx`; il siluetleri ve damga görselleri `scripts/build-passport-art.py` ile üretilir (`assets/passport`, `data/provinceMap.ts`).
  - **Soru kuralları** (`travelAssistant.ts`, `travelFacts.asks`) metni `questionText` ile sadeleştirir; `normalizeSearch` Korece, Japonca ve Arapça kelimeleri parçalıyor.

- **29 Aralık (akşam): harita sürümü ve yönetim konsolu** (sürüm notu `orvian-harita-2026-12-29`).
  - **Harita:** işaretlerin adı yakınlaşınca altında yazar (`AdaptiveMarker` `caption`, `veyoraMapHtml` `layoutNames`); alttaki çubuk haritaya dokununca kaybolmaz; "Az bilinen" `services/littleKnown.ts`; rota önizleme yalnız kullanıcı yurt dışındayken (Apple'ın inceleyeni). Karanlık temada mor, `darkColors.ts` `calm()` ile gri-maviye çekilir.
  - **Sponsorlu yerler:** tablo `sponsored_places`, uygulamada `services/sponsoredPlaces.ts`. Telefon bütün listeyi indirir, seçim telefonda yapılır (konum gönderilmez). Her zaman "Sponsorlu" yazar; koordinatı düzeltilmez.
  - **Yönetim konsolu (`desktop/`, depoya girmez):** `client.py` sunucu, anahtar (DPAPI), Windows Hello; `console.py` PySide6 arayüz. Yerel deneme: `ORVIAN_CONSOLE_HOST=http://127.0.0.1:<port>` (yalnız kaynaktan). Derleme PyInstaller, dosya `Desktop/OrvianConsole.exe`; açılış denemesi `--smoke`.
  - **Konsol uçları (`moderation.js`):** `overview`, `log`, `gift-plus`, `rotate-key`, `publish-place` (`id` ile düzenleme). Her yazma işlemi `moderation_log`'a yazılır; yanlış anahtar 10 dakikada 20 denemeden sonra 429.

- **29 Aralık (gece): keşif anı** (eski mürekkep rozeti yerine; `components/discovery/`). "Gittim" olunca yerin fotoğrafı sis altında gelir, parmakla dağıtılır (`FogVeil`), ilin damgası basılır; ilde ilk yerse il haritadaki yerine oturur. Konumdan kendiliğinden gelende önce küçük kart (`DiscoveryTeaser`), navigasyonda yalnız kısa bildirim. Tetik hâlâ `useVisitCelebration` (`PassportStamp.tsx`); iOS pageSheet içinde `still` (silme hareketi sayfayı sürükler, sis kendiliğinden dağılır). Sis dokusu `scripts/build-fog-art.py`.

- **30 Aralık: arkadaş ziyaretleri ve il kapışması** (sürüm notu `orvian-kapisma-2026-12-30`; sunucuda yeni tablo `visit_shares`, yayından önce `schema.sql`).
  - Paylaşım kişinin kendi düğmesiyle açılır ve karşılıklıdır; giden yalnız iller, ortak yer kimlikleri ve **ay**. Gün, saat, konum ve kişinin kendi eklediği yer gitmez (kalıp hem `services/social/visits.ts` hem `server/api/visits.js` içinde, birlikte değiştir).
  - `VisitSync` (eşitleme, App.tsx), `FriendsHere` (yer kartları), `ProvinceDuel` (Profil › Haritam, arkadaş profili). Sunucu uç noktayı bilmiyorsa (404) hiçbiri görünmez.

- **30 Aralık: uygulama içi güncelleme sessiz** (`services/updateUrgency.ts`, `AppUpdateContext`). Sürüm arka planda iner, sonraki açılışta ya da bir saatten uzun aradan sonra gelir; Ayarlar › Hakkında'da "Yeni sürüm hazır · Şimdi aç". Zorunlu ekran yalnız `eas update` sırasında `ORVIAN_OTA_URGENT=<ISO zaman>` verilirse çıkar (o andan eski sürümü çalıştıranlara; sonraki birkaç yayında da aynı zamanı ver). Mağaza sürümü ekranında "Sonra" var. Test: `scripts/test-update.mjs`.

- **30 Aralık (gece): beyaz temada mavi, yeni Ayarlar, yol üstü duraklar** (sürüm notu `orvian-ferah-2026-12-30`).
  - **Renk:** kod hâlâ mor yazılır; aydınlıkta da çizim anında maviye çevrilir (`darkColors.ts` `day` ailesi, `lightColor`). Mor kalması gereken yerde `pin()`; kişinin seçtiği Lavanta profil rengi olduğu gibi kalır. Yerli bileşene verilen renkte `lightColor` elle çağrılır (`LiquidTabs.tsx`).
  - **Ayarlar** kullanıcıya göre: Uygulama / Yolculuk / Gizlilik ve destek. Geliştirici satırı ekleme.
  - **Asistan:** "giderken nerede durayım" sorusuna gerçek yol üstündeki yerler (`services/routeStops.ts`); başlangıç kullanıcının konumuysa duraklar modele gönderilmez.
  - **Rota yurt dışına çıkmaz (`src/routing/homeland.ts`):** Kaş merkezi, araçla yalnız limandan girilen bir sokağa oturuyordu ve iki motor da Rodos ve Meis feribotuyla gidiyordu (9 sa 53 dk; doğrusu 5 sa 33 dk). Rota Türkiye'den çıkıyorsa uç nokta komşu sokağa alınıp yeniden sorulur.

- **30 Aralık (sabah): gruplar, garaj, yeni Akış, sponsorluk, on iki dilde ses, Van kedisi** (sürüm notu `orvian-gruplar-2026-12-30`). Sunucusu yayında (yeni tablolar `schema.sql` ile eklendi); sunucuya dokunan sürümlerde sıra: önce `schema.sql` + `wrangler deploy`, sonra OTA.
  - **Gruplar ve buluşmalar:** `components/groups/`, `services/social/groups.ts`, `server/api/groups.js`. 12 hazır grup `schema.sql` ile gelir; kapaklar `assets/groups/<konu>.webp` (küçüğü `-k.webp`, Gemini çizimi). Açık grubun paylaşımını herkes okur, onaylı grubunkini yalnız üyeler.
  - **Akış (`FeedScreen`)** baştan: Herkes, Arkadaşlar, Gruplar, Sorular, Kaydedilenler. Liste başa alınınca `chromeTrack.current?.(undefined)` çağır; yoksa yüzen başlık açık kalır.
  - **Garaj (`components/garage/`, `services/garage.ts`):** tüketim sırası model listesi → yapay zekâ (`server/api/vehicle.js`, yalnız marka, model, yıl, yakıt gider) → yakıt defteri. Dokuz gövde `data/carBodies.ts` (haritada `car:<gövde>:<renk>`), PNG'leri `scripts/build-car-bodies.mjs`. Sürüş raporu `services/driveLog.ts`, en iyi kalkış saati `services/bestTime.ts`, harita görünümleri `components/map/mapLooks.ts`.
  - **Sponsorluk (`server/api/sponsors.js`, konsoldan yönetilir):** işletme paketi, kampanya, kupon, başvuru, ortaklık bağlantısı. Sayaç yalnız adet tutar (`services/sponsorStats.ts`); kişi, cihaz ve konum yazılmaz. Bağlantısı girilmemiş ortaklık uygulamada görünmez.
  - **Plus (30 Aralık akşamı):** App Store'da “Orvian Plus” grubu (`orvian_plus_monthly`, `orvian_plus_yearly`, 14 gün deneme) ve RevenueCat (`veyora_plus`, offering `default`) hazır; kalanlar `docs/APP_STORE.md` §7. Mağaza plan döndürene kadar `PremiumContext` `forSale` yanlış kalır: ekranlar gizli, kimse sınırlanmaz. **`plusPreview` 31 Aralık'tan beri `false`, açma** (Apple 2.1 ve 2.3.1). Ücretsiz haklar `data/plus.ts` `quotas` (haftalık/aylık, sayaç `services/plusGate.ts`), sunucuda yalnız soru sayılır.
  - **Hesap rozetleri:** `components/PlusBadge.tsx` `badgeOf` (işletme > influencer > onaylı > Plus), çizimler `scripts/build-badges.mjs`. Onaylı ve influencer işaretini konsoldan ekip verir (`user_marks`); işletme logosu `business_logos`, kendi yüzü `components/business/useOwnFace.ts`. Yaş adımı hesap başına bir kez (`age_confirmed`; doğum tarihi yazılmaz).
  - **Renkli ikonlar:** içerik anlatan yerde `JellyGlyph` (`components/JellyIcon.tsx`; eşleme `data/jellyFor.ts`), küçük düğmelerde (geri, kapat, ara) çizgi simge. Boş ekranlarda `components/Scene.tsx`. Hazır şehir kapakları `assets/places` içinden gelir: Wikimedia, Android'in kendi istek başlığını 403 ile geri çevirir; uzaktan resim gerekirse `usePlacePhoto` kullan.
  - **Ses:** Türkçe ve İngilizce hazır kayıt, öbür on dil telefonun kendi sesi (`services/phoneVoice.ts`). Arama ve patikalar yalnız Türkiye'den.
  - **Uygulama açıkken bildirim** telefon afişi değil, üstten kart (`services/inAppNotice.ts`, `NoticeHost`). Navigasyonda çıkmaz.
  - **Sayfalar tam ekran (`Sheet.tsx`):** iOS'ta `overFullScreen` (`fullScreen` harita sayfasını söküyordu). Yazı alanı olan sayfaya `avoidKeyboard` ver, yoksa Android'de klavye alanı örter.
  - **Orvian'ın karakteri Van kedisi:** `components/OrvianAvatar.tsx`, model `scripts/orvian-cat/model.html`, kareler `scripts/build-orvian-cat.mjs`.
  - **Tuzaklar:** harita sayfasına yeni `__AD__` yer tutucusu eklenince tablodan kendiliğinden dolar (elle listede unutulunca harita bomboş kalmıştı; `test-map-engine.mjs` artık yakalar). Boşluğu (`padding`) olan kutuda dolgu resmine yüzde verme, `width: 'auto', height: 'auto'`. `components/Pressable.tsx` düğümleri son değer ekrana işlendikten sonra çıkarır; erken çıkarılırsa düğme küçülmüş kalır.

- **30 Aralık (akşam): ana ekran widget'ları** (iOS + Android; **yeni derleme ister**, OTA ile gelmez, eski derlemede Ayarlar satırı görünmez). Üç widget: Gezi ve günün yeri, Gezdiğin iller, Kısayollar. Ayrıntı `targets/navigation-activity/OKU.md`.
  - Uygulama 30 günlük özet yazar (`services/homeWidget.ts`, `components/widget/`); widget ağa çıkmaz, konum istemez. Görsel, il sınırı ve metinler `scripts/build-widget.py` ile üretilir. Test: `scripts/test-widget.mjs`.
  - Bağlantılar `orvian://ara|rota|sor|yakinimda|haritam|il/<plaka>|trip/<id>` (`incomingLinks.ts`). Dışarıdan bağlantı gelince açık pencereler kapanır (`services/openModals.ts`); yeni pencere yine `components/Modal.tsx`'ten.
  - Android widget düzeninde düz `<View>` yasak (boşluk için `<FrameLayout>`), yoksa "Can't load widget".

- **31 Aralık: sürüm 2.5, satış açık, iPad** (sürüm notu yok; mağaza sürümü).
  - **Satış:** sözleşme, banka ve vergi formu etkin; RevenueCat anahtarı EAS'te, sunucuda `JOURNEY_STORE=1`. Sınır yalnız mağaza o telefonda gerçekten plan satıyorsa işler: uygulama `X-Orvian-Limits: 1` başlığını o zaman gönderir (`server/api/plus.js` `canBuyOn`). Hak azalınca ve bitince üstten uyarı gelir (`quotaWarnsAt`).
  - **Cloudflare `fetch` tuzağı:** `redirect: 'error'` Worker'da çalışmaz (istek gitmeden hata), Node testinde çalışır. RevenueCat'e hiç sorulamamış, alınan üyelik sunucuya yazılmamıştı; `redirect: 'manual'` kullan.
  - **iPad:** sekme çubuğu iPhone'daki gibi altta (`LiquidTabs.tsx`); geniş ekranda Keşfet, Geziler ve Profil iki sütun ya da ortalı sütun. Yeni ekranı 2064×2752 boyda da dene.
  - **Haritada çift yer:** `coordinateRefine.collapseTwins` konumu doğrulanmış gömülü yerin canlı OSM kopyasını eler (aynı Wikidata kimliği ya da aynı ad ve 150 m); kayıtlı ve gidilmiş olan kalır (`keep`).
  - **Yeni harita iğnesi** eklerken dört yer: `assets/cartoon-hd/<ad>@3x.png`, `data/cartoonMapImages.ts`, `CartoonIcon.tsx`, `data/cartoonPlaceIcon.ts`. Resim tablosunda olmayan ad haritada düz turuncu nokta çizer.

- **31 Aralık (sabah): 3D gez, Plus anları** (derleme 35).
  - **3D gez** yalnız `data/placeModels.ts` içindeki 49 yerde yazar (gerçek model yoksa 3D denmez, kullanıcı kararı; kendimiz modellemeyiz). Modeller Sketchfab'in kendi görüntüleyicisinde açılır (`components/models3d/`): yalnız CC BY / CC BY-SA, yazar adı ve Sketchfab logosu hep görünür, `dnt`. Yeni model eklerken lisansı `api.sketchfab.com/v3/models/<uid>` ile, görüntüyü gözle denetle; önizleme `assets/models3d/`, test `scripts/test-place-models.mjs`. Doğa yerlerinde eski uçuş görünümü "Havadan bak" adıyla durur.
  - **Plus anları** (`components/plus/PlusMoment.tsx`): satın alınca hoş geldin, yenileme kapanınca iptal ekranı (`PremiumContext.noticeCancel`, kişi başına bir kez; navigasyonda çıkmaz).
  - Haritada aranan adres bildiğimiz bir yerse raptiye değil yer kartı açılır (`MapScreen.showFound`).

- **1 Ocak 2027: Plus tek ekran, garaj ve yakıt fiyatı, Apple düzeninde Yol Tarifi** (sürüm notları `orvian-plus-2027-01-01`, `orvian-yol-tarifi-2027-01-01`).
  - **Yol Tarifi (`MapScreen` `directions`):** `components/route/` içinde `DirectionsHeader` (başlık, seçenek hapı, ulaşım kapsülü), `RouteComposer` (uçlar dahil her satır sürüklenir, sola kaydırınca Çıkar), `RouteCards` (yana kayan rotalar, yeşil Git; panelin dibinde sabit). Alt çubuk bu ekranda çekilir. Panelin orta boyu `planHeight` ve `cardsHeight` ölçümünden gelir; kısa telefonda haritaya ekranın üçte biri kalır.
  - **Haritadaki süre balonları:** bağlandığı nokta `services/routeBalloons.ts`, ekrandaki yönü `veyoraMapHtml` `layoutBalloons` (dört yönün en az çakışanı; sığmayan gizlenir). Rota uzaktan görünürken yer işaretleri çizilmez (`routeOverviewShown`). Test: `scripts/test-route-panel.mjs`.
  - **Plus ekranı** `components/plus/vitrin/` (tek sayfa); uygulama içindeki tanıtım kartları `PlusSpot` + `services/plusSpots.ts` (kapatılan kart 21 gün, üçüncüde hep susar). Üye olmayana ikinci açılışta bir kez teklif: `SecondVisitOffer`, `services/plusOffer.ts`.
  - **Garaj:** ücretsizde yalnız ad ve model, motor ayrıntısı Plus. Günün yakıt fiyatı `server/api/fuel.js` (EPDK; sık istekte 429 verir, seyrek sor).
  - **Gezi hazırlığı** (`services/tripPrep.ts`, `components/trips/TripPrep.tsx`): bavul listesi ve bütçe, Plus. **Yılın Özeti** ekranlardan kaldırıldı.
  - **Plus sayfasında** ortalanan cam panele genişliği açıkça ver (`PlusVitrin.tsx`): vermezsen içindeki yazı kadar daralıyor. Üst üste açılan kartlarda Android geri tuşu `GateCard.tsx` `useBackClose` ile yalnız en üsttekini kapatır.
  - **Zorunlu güncelleme** `ORVIAN_OTA_URGENT=2026-12-31T22:04:26Z` ile gönderildi; sonraki birkaç yayında da aynı zamanı ver.

## 10. Kaldığımız nokta ve yapılacaklar

### 10.1 Hemen yapılması gerekenler
1. **Tam tip kontrolü:** `npm run typecheck`. claude.ai ortamında `node_modules` olmadığı için yalnız proje içi tipler kontrol edildi; React Native prop tipleri ve **Ionicons ad doğrulaması yapılamadı** (özellikle yeni `SettingsSheet.tsx`, `ProfileHero.tsx`). Önceden bilinen hata: `ProfileScreen.tsx` ~416. satır, `ProfileShareSheet` props uyuşmazlığı.
2. **Telefonda test:**
   - Harita → Keşif: Manisa üzerinde dur, gömülü yerler anında gelmeli, tarama göstergesi ~4 sn'de bitmeli.
   - Rota: kısa bir yolculukta mesafe doğru mu, planlı durak satırı.
   - Ayarlar: alt sayfa geçişleri, kenardan kaydırma, arama, hızlı anahtarlar, aşağı kaydırıp kapatma ve yeniden açma.
   - Keşfet sis sahnesi, yeni profil kapağı.
3. **Git:** `git init`, `.gitignore`'u kontrol et (`.env` dışarıda), ilk commit.

### 10.2 Sonra
- README'yi güncelle: "Georgia" yazı tipi ve "Doğal" palet bölümleri eski; Ayarlar ve Hızlı tarama bölümleri yeni yapıyı anlatmıyor.
- ~~`scripts/build-turkey-places.mjs` yaz~~ (1 Aralık'ta yazıldı).
- ~~`expo-haptics`~~ (1 Aralık'ta açıldı).
- `npx expo install --check` ile paket uyumunu düzelt; `test-roamly.cmd`'deki `kill ENOSYS` export hatasını yeniden dene (gerekirse Node 22/24 LTS ile).
- Kullanılmayan dosyalar: `screens/HomeScreen.tsx` (eski ana ekran), `services/netDiagnostics.ts` (geçici ağ teşhisi, hiçbir yerden çağrılmıyor). Silmeden önce kullanıcıya sor.
- Overpass güvenilirliği için kalıcı çözüm (kendi sunucu / `EXPO_PUBLIC_OVERPASS_URL`).
- Google + kendi derleme (EAS, Apple Developer Program) kullanıcı hazır olunca (§3.6).
- `Downloads` klasöründe veri seti indirmesinden kalan `fb5f9e13-8dc0-4862-bf1b-081e1c53f642.tmp` (600 KB) silinebilir.

---

## 11. Çalışma kuralları (bu projeye özel)
- Türkçe yanıt ve Türkçe kod yorumu; kullanıcıyı uzun açıklamalarla boğma, sonucu söyle.
- Değişiklikten önce dosyayı diskten yeniden oku (başka araçlar da yazıyor). Dosyalar Windows satır sonu (CRLF) ile kaydedildi; tutarlı kal.
- `.env`'i okuma/paylaşma/commit etme. API anahtarlarını yanıtlara yazma.
- Google içeriğini kalıcı saklama; Google yerlerini Google haritası dışında gösterme.
- VK/mail.ru Overpass aynasını ekleme.
- Kullanıcının ekranını/bilgisayarını yalnızca o isteyince kullan; tarayıcıda hesap, kart, şartlar gibi adımları kullanıcıya bırak.
- Dosya indirme ve satın alma/abonelik adımlarında önce açık onay al. Acil numara araması gibi eylemlerden önce de.
- Harita ve rota doğruluğu her şeyden önce gelir; değişiklikleri gerçek ölçümle (ağ istekleri, süreler) doğrula.
