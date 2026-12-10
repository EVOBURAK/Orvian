# Veroya

Veroya, Expo ve React Native ile hazırlanmış bir keşif ve rota uygulaması prototipi. Dünya genelinde şehir, adres ve yer arar. Haritada müzeleri, tarihî noktaları, manzara duraklarını ve kendi keşif notlarını birlikte gösterir.

## Veroya Plus

Profildeki **Veroya Plus** ekranı App Store ve Google Play aboneliklerini RevenueCat üzerinden gösterir. Plus üyeleri bir geziden UTF-8 metin planı ve GPX durak dosyası paylaşabilir. Yol araçlarına **Geziler → Yol araçları** üzerinden erişilir.

- RevenueCat projesine uygulamanın mevcut iOS ve Android kimliğini ekle. Mağaza aboneliklerini güncel offering'e ve `veyora_plus` entitlement'ına bağla.
- `.env.example` içindeki RevenueCat mobil SDK anahtarlarını `.env` dosyasında doldur. Gizlilik ve kullanım koşulları için yayımladığın adresleri de gir.
- Satın alma ve geri yüklemeyi mağaza ürünleriyle bağlı native geliştirme derlemesinde doğrula. Expo Go, üyelik ekranını önizleme olarak gösterir. [RevenueCat Expo kılavuzu](https://www.revenuecat.com/docs/getting-started/installation/expo)

## Çalıştırma

```sh
npm install
npx expo start
```

İlk kez (veya yeni paketlerden sonra) Windows'ta **`setup-roamly.cmd`** çalıştır: Lordicon animasyonları, Apple ile Giriş, güvenli depo, şifre özeti, ses ve ekranı açık tutma paketlerini Expo'nun uyumlu sürümleriyle kurar. **`test-roamly.cmd`** bu kurulumu, tip kontrolünü ve iOS/Android paketleme testini sırayla yapar; sonucu `roamly-test-log.txt` dosyasına yazar.

Aynı ağdaki telefonda Expo Go ile terminaldeki QR kodunu okut. Android emülatör için Expo terminalinde `a` tuşuna bas. iOS’ta alt gezinme çubuğu desteklenen sürümlerde yerel Liquid Glass, eski sürümlerde blur kullanır. Android’de opak bir çubuk gösterilir.

iOS’taki uygulama içi varsayılan harita Apple Maps, Android’de Google Maps. iOS’ta uygulama içinde Google Maps için `.env.example` içindeki iOS SDK anahtarını tanımlayıp bir native geliştirme paketi oluştur. Google Maps’e yol tarifi bağlantısı açmak SDK anahtarı gerektirmez. Kendi Android geliştirme paketin için Android SDK anahtarını tanımla.

### Native derleme

- **iOS:** Xcode kurulu bir Mac’te `npm run ios:native`. iOS 26 ve sonrasında yerel Liquid Glass, azaltılmış şeffaflık ayarı açıkken opak gezinme kullanılır. iOS derlemesi Java gerektirmez.
- **Android:** `npm run android:native`. Windows’ta komut önce Roamly için kurulan yerel JDK 25 LTS’yi, diğer ortamlarda `JAVA_HOME` değerini kullanır. İstersen `ROAMLY_JAVA_HOME` ile seçimi geçersiz kıl. Etkin sürümü `npm run android:native -- --jdk-info` ile gör.
- **JDK seçimi:** Expo SDK 58, Gradle 9.4.1 kullanır. JDK 27 için Gradle 9.8 veya üzeri gerekir. JDK 26 desteği sona erdiği için sürdürülen JDK 25 LTS’nin güncel düzeltme sürümü tercih edilir. [Gradle uyumluluğu](https://docs.gradle.org/current/userguide/compatibility.html) · [Eclipse Temurin yayın takvimi](https://adoptium.net/support)

## Ekranlar

- **Keşfet** — Küresel konum araması, hava durumu, yer filtreleri ve yer ayrıntıları.
- **Harita** — Standart veya uydu görünümü, uzak ölçekte bölge balonları ve yakın ölçekte yerler. Haritaya basılı tutarak konumu yeni bir keşif notuna aktarabilirsin.
- **Rota planı** — Başlangıç ve varış, değiştirilebilir ara durak sırası, araç/yaya seçimi, alternatifler, tahminî süre, mesafe, adım listesi ve harici navigasyon. Yakındaki manzaralar seçilebilir ara durak önerileri olarak çıkar.
- **Akış ve profil** — Keşif notları, beğeniler, kaydedilen yerler ve rotalar. Profil adı, renk, fotoğraf ve yolculuk tercihleri cihazda saklanır.

Kayıtlar AsyncStorage’da, seçilen yerel fotoğraflar uygulamanın belge klasöründe tutulur. Akış örnek içerik ile cihazdaki keşif notlarını birleştirir. Hesap, sunucu eşitlemesi ve herkese açık gönderiler bağlı değildir.

## Sağlayıcılar

- [Nominatim](https://nominatim.org/release-docs/latest/api/Search/) konum aramasını kullanıcı gönderdiğinde çalıştırır.
- [OpenStreetMap](https://www.openstreetmap.org/copyright) ve Overpass görünür alanın tarihî yer, müze ve manzara kayıtlarını verir. Overpass yanıt vermezse [Wikipedia Geosearch](https://www.mediawiki.org/wiki/API:Geosearch) yakın çevredeki konumlu tarih ve doğa makalelerini arar. Kapsam yerel veri kalitesine bağlıdır.
- [FOSSGIS / OSRM](https://routing.openstreetmap.de/about.html) standart araç ve yaya önizlemesini sağlar. [Valhalla](https://valhalla.github.io/valhalla/api/route/api-reference/) trekking ve ücretli yol dışlama seçeneklerini işler. Patika ve geçiş verisi OpenStreetMap kayıtlarına bağlıdır. Canlı trafik ve geçiş tutarları gösterilmez.
- [Apple Maps bağlantıları](https://developer.apple.com/documentation/mapkit/unified-map-urls) araç rotalarında ücretli yoldan kaçınma tercihini ve sıralı durakları taşır. [Google Maps bağlantıları](https://developers.google.com/maps/documentation/urls/get-started) tarayıcı dâhil uyumluluk için uygulamada en fazla üç ara durakla açılır.
- [Open-Meteo](https://open-meteo.com/) hava durumu sağlar. Açık uç noktalar düşük hacimli prototip kullanımına uygundur.

`src/screens` ekranları, `src/components` ortak arayüzü, `src/services` sağlayıcı ve harita kodunu, `src/context` yerel uygulama verisini içerir. [Yer fotoğrafları ve lisansları](assets/places/README.md) ile marka görselleri `assets` altında.

## iOS deneyimi

- Sayfalar iOS'ta yerel kart sayfası (pageSheet) olarak açılır, aşağı kaydırılınca kapanır. Android'de alttan açılan sayfa kalır.
- Dokunsal geri bildirim noktaları `src/services/haptics.ts` içinde hazır. `npx expo install expo-haptics` sonrası etkinleştirilebilir.
- Başlıklar iOS büyük başlık ölçüsünde (34 pt). Uygulama açılırken beyaz ekran yanıp sönmez.
- `app.json` App Store gönderimi için şifreleme beyanını, Türkçe geliştirme bölgesini ve yapı numarasını içerir.

## Tasarım dili

Kişilik: **Doğal**. Palet, `assets/brand/coastal-trail.png` illüstrasyonundan alındı: çam yeşili, koy turkuazı, kumtaşı kâğıt ve tek ikincil vurgu olarak mercan. Tanımlar `src/theme.ts` içinde.

- Başlıklar tırnaklı yazıyla (iOS'ta Georgia), gövde metni sistem yazısıyla. Aralıklar 4 pt ızgarasında.
- Düğmeler, sekme çubuğundaki kapsül ve bölümlü seçiciler yay fiziğiyle hareket eder (`src/components/motion.tsx`). "Hareketi azalt" ayarı açıksa animasyonlar kapanır.
- Keşfet ekranı kenardan kenara bir kapak görseliyle açılır: saate göre selam, bölge adı ve hava durumu.
- Akış bir yol günlüğü gibi: fotoğraflı kartlar, fotoğrafsız notlar için kartpostal. Profil bir gezgin pasaportu.

## Liquid Glass

`src/components/Glass.tsx` tek bir cam bileşeni sunar: iOS 26 ve sonrasında `expo-glass-effect` ile gerçek Liquid Glass (etkileşimli, renk tonlu), eski iOS'ta sistem bulanıklığı, Android'de ve "Saydamlığı azalt" açıkken opak yüzey. `GlassGroup`, yakın cam düğmeleri iOS 26'da birbirine eritir. Sekme çubuğu, kapak görselindeki arama ve hava durumu, harita kontrolleri, gezi kartları ve tanıtım ekranı bu bileşeni kullanır.

## Özellikler

- **Tanıtım:** Dört özgün illüstrasyonlu karşılama adımı ve yeni Keşfet kapağı. Ayarlar → Tanıtımı yeniden göster ile tekrar açılabilir. [Giriş görselleri](assets/experience/README.md).
- **Geziler:** Gezi oluştur (yer, tarih, gün sayısı, renk), günlere durak ekle, bir günü tek dokunuşla rotaya aktar, bavul listesi ve öneriler, gezi notları, planı paylaş. Hazır şablonlarla tek dokunuşta başla. Yaklaşan gezi Keşfet ekranında geri sayımla görünür.
- **7 günlük tahmin:** Keşfet ekranında bölgenin haftalık hava durumu (Open-Meteo).
- **Şehir rozetleri:** Bir yeri “Buraya gittim” olarak işaretlediğinde Profil → Şehir rozetleri bölümünde şehir rozeti açılır. Aynı şehirdeki ziyaretler bir rozette toplanır. [Rozet görselleri ve il sınırı verisi](assets/passport/README.md).
- **Pasaport tasarımı:** Profil → Pasaportu tasarla ekranında üç kapak ve dört fotoğraf çerçevesi önizlenir. Seçim cihazda kaydedilir.
- **Profil paylaşımı:** Profil → Profili paylaş ekranında pasaport kartı PNG veya metin olarak cihazın paylaşım menüsünde açılır. Fotoğraf ve son rozetler önizlemeden eklenebilir.
- **Son aramalar:** Arama sayfasında son seçilen konumlar.
- **Mesafe:** Yakındaki yerler listesinde bölge merkezine uzaklık.

## Apple tasarım ilkeleri (apple-design skill)

- Yaylar Apple modeliyle tanımlı: tepki süresi + sönüm oranı (`appleSpring` in `src/theme.ts`). Varsayılan kritik sönümlü, taşma yok.
- Animasyonlar her zaman ekrandaki anlık değerden başlar; yarıda kesilebilir.
- Silme işlemlerinde onay penceresi yerine 5 saniyelik "Geri al" (gezi, bavul eşyası, kayıtlı rota). Fotoğraf dosyası silen keşif notlarında onay korunur.
- "Hareketi azalt": kayma yerine kısa solma. "Saydamlığı azalt" ve "Kontrastı artır": cam yerine net kenarlı opak yüzey.
- Büyük başlıklarda sıkı harf aralığı (−0.02em) ve dar satır aralığı; gövde metninde nötr aralık.

## Harita

Harita tam ekran. Bütün kontroller üstünde cam katmanlar olarak durur.

- **Üstte:** Keşif/Rota seçici, haritada arama (kayıtlı yerler, adres, koordinat) ve filtreler: Tümü, Tarih, Doğa, Manzara, Kaydedilen, Gittiğim, Notlarım. Durum etiketi kaç yer bulunduğunu ya da yüklemeyi gösterir; hata olursa dokunarak yeniden denenir.
- **Sağda:** Konumum, bölgeye dön, dünya görünümü, uydu ve 3B. iOS 26'da birbirine eriyen cam grup.
- **İşaretler:** Kategori renginde özel işaretler. Kaydedilenlerde yer imi, gidilenlerde onay rozeti var. Uzaklaşınca ızgara tabanlı kümeler; kümeye dokununca içindeki yerlere yakınlaşır.
- **Altta:** Görünür yerler haritanın merkezine yakınlığa göre sıralı bir şeritte. Kaydırınca harita o yere kayar. Karta ya da işarete dokununca yer kartı açılır: yol tarifi, rotaya ekle, kaydet, gittim, geziye ekle (gezi ve gün seçerek), paylaş.
- **Rota modu:** Üstte Nereden/Nereye, altta açılıp kapanan rota paneli. Rota beyaz kenarlı çizgiyle, duraklar numaralı işaretlerle görünür.
- **Konum izni:** Uygulama konumu yalnızca "Konumum"a dokununca ister. Konum gelince kartlarda uzaklık görünür.

## Veri kaynakları ve Türkiye kapsamı

- **OpenStreetMap (Overpass):** Tarihî yerler (kale, ören yeri, kervansaray, su kemeri, tarihî köprü ve daha fazlası), müzeler, seyir noktaları, şelaleler, mağaralar ve zirveler. Görünür alan başına 220 kayda kadar. Anma plaketi ve sınır taşı gibi gezilecek yer olmayan kayıtlar elenir.
- **Wikidata (SPARQL):** Müze, ören yeri, antik kent, kale, manastır, tümülüs, şelale, mağara, kanyon, göl, milli park ve kaplıca. Wikipedia makalesi varsa bağlantısı da gelir.
- İki kaynak birlikte sorgulanır; aynı yer iki kez gösterilmez. Biri yanıt vermezse diğeriyle devam edilir, ikisi de yanıt vermezse Wikipedia yakın çevre aramasına düşülür.
- **Az bilinen:** OpenStreetMap'te Wikipedia/Wikidata bağlantısı olmayan ya da Wikidata'da en fazla iki dilde makalesi olan yerler. Keşfet ve Harita'da bunlar için ayrı bir filtre var.
- **81 il:** `src/data/provinces.ts`. Arama sayfasında coğrafi bölgelere göre gruplu, yazdıkça süzülür.
- **Roamly seçkisi:** `src/data/turkeyGems.ts`. Türkiye genelinden 57 tarihî yer, müze, doğa alanı ve yol üstü seyir noktası. Konumlar yaklaşık; kesin konum canlı kayıtlardan gelir.
- **Yol üstü duraklar:** Rota hesaplanınca, rota çizgisinin iki yanındaki ~1,5 km'lik şeritte seyir noktaları, şelaleler, kaleler, ören yerleri ve müzeler aranır. Rotadaki sıralarına göre listelenir ve haritada işaretlenir; tek dokunuşla durak olarak eklenir.

### Ek kaynaklar ve yer ayrıntıları

- **Kültür Varlıkları tescili:** OpenStreetMap'te `ref:kulturvarliklari` etiketi olan yapılar da sorgulanır ve "Tescilli kültür varlığı" rozetiyle gösterilir.
- **UNESCO:** Wikidata'da Dünya Mirası (P1435 = Q9259) olarak işaretli yerler rozet alır.
- **OpenTripMap (isteğe bağlı):** `.env` içine `EXPO_PUBLIC_OPENTRIPMAP_KEY` yazılırsa üçüncü kaynak olarak eklenir. Popülerlik puanı 1 olan yerler "az bilinen" sayılır.
- **Fotoğraf:** OpenStreetMap `wikimedia_commons` / `image` etiketleri ve Wikidata P18 görseli. Wikipedia makalesi olan yerlerde makale görseli de kullanılır.
- **Wikipedia özeti:** Makalesi olan yerlerde kartta kısa özet ve "Devamını oku".
- **Pratik bilgiler:** Açılış saatleri, giriş ücreti, rakım, erişilebilirlik, web sitesi, telefon ve tescil numarası (OpenStreetMap etiketlerinden).
- **Gün doğumu ve batımı:** Seyir noktalarında bugünün saatleri (Open-Meteo).
- **Yakında:** Yer kartında 15 km içindeki en yakın 8 yer.

## Konum doğruluğu

- Örnek "demo" iğneleri kaldırıldı; haritada yalnızca gerçek yerler var.
- Seçkideki yerlerin elle girilmiş yaklaşık koordinatları ilk açılışta tek bir Wikidata sorgusuyla doğrulanır (`src/services/coordinateFix.ts`). Her yer için Türkçe/İngilizce adları aranır, yaklaşık konuma 25 km içinde en yakın kayıt seçilir ve kayıtlı koordinatıyla değiştirilir. Sonuç cihazda 30 gün saklanır; doğrulanan yerlerin etiketi "konum Wikidata ile doğrulandı" olur.
- Canlı OpenStreetMap ve Wikidata kayıtları zaten kendi kesin koordinatlarıyla gelir.

## Ayarlar

Profil → dişli simgesi. iOS tarzı gruplu liste: profil, varsayılan yolculuk modu, yol üstü durak önerisi, ücretli yoldan kaçınma, yol tarifi uygulaması, veri kaynakları (bağlantılarıyla) ve doğrulanmış konum sayısı, verileri JSON olarak dışa aktarma, arama geçmişini temizleme, tanıtımı yeniden gösterme, tüm verileri silme, sürüm ve lisanslar.

Profilde ayrıca **Türkiye haritan** var: gittiğin yerler ve keşif notların en yakın il merkezine eşlenir (yaklaşık); 81 ilden kaçını gördüğün bir ilerleme çubuğuyla gösterilir.

## Google Maps ve Google Earth

Bağımsız Android kurulumunda Maps SDK anahtarı tanımlıysa Google Maps açılır. Anahtar boşsa uygulama OpenStreetMap altlığını kullanır. Bu görünümde rota ve duraklar gösterilir. Uydu, trafik ve 3B görünüm Google Maps anahtarıyla kullanılabilir. Test imzası için Google Cloud’da paket adı ve imzanın SHA-1 değeri tanımlanmalıdır. [Google Maps SDK anahtarı](https://developers.google.com/maps/documentation/android-sdk/get-api-key)

- **Google Maps yerleri (isteğe bağlı, ücretli):** `.env` içine `EXPO_PUBLIC_GOOGLE_PLACES_KEY` yazılırsa Places API (New) Nearby Search dördüncü kaynak olur: Google puanı, yorum sayısı, fotoğraf, açılış saatleri. Yorumu 50'den az olan yerler "az yorumlu" sayılır.
  - Google Maps Platform şartları gereği yalnızca harita Google Maps iken çağrılır ve gösterilir (Android’de Google Maps altlığı açıkken, iOS’ta Google harita seçili ve iOS harita anahtarı tanımlıyken).
  - Google içeriği cihazda kalıcı saklanmaz. Başka kaynaktan gelen bir yerle eşleşirse o kayda yalnızca saklanabilen `place_id` eklenir.
  - Mağazaya göndermeden önce Google Maps Platform şartlarını ve atıf kurallarını kendi kullanımına göre gözden geçir.
- **Google Earth, Street View ve Google Haritalar (anahtarsız):** Her yer kartında "Earth’te 3B" (eğik 3B görünüm), "Street View" ve "Haritalar" bağlantıları var.
- **Harita katmanları:** Standart, Uydu + yollar, Uydu; Google haritasında ayrıca Arazi.

## Harita katmanları

Harita → katman düğmesi (sağdaki cam grup). Altlık: Standart, Uydu + yollar, Uydu, Arazi (Google). Katmanlar altlığın üstüne şeffaf çizilir; otoyollar ve diğer yollar olduğu gibi kalır.

- **Patikalar:** Waymarked Trails yürüyüş rotaları (şeffaf karo) + yakınlaşınca OpenStreetMap'ten gerçek patika, toprak yol ve merdivenler (toprak rengi, kesikli çizgi).
- **Bisiklet:** CyclOSM Lite (bisiklet şeridi ve yolları) + Waymarked Trails bisiklet rotaları + yakınlaşınca bisiklet yolları (mavi).
- **Oteller:** Otel, motel, pansiyon, hostel, apart, dağ evi ve kamp alanları (OpenStreetMap); yıldız, web, telefon ve fiyat araması.
- **Trafik:** Haritanın canlı trafik katmanı.

## Kararlılık

- Harita işaretleri artık tek tek ve yalnızca kendi görünümü değişince çizilir (önceden her kaydırmada tüm işaretler yeniden çiziliyordu; çok yer yüklenince çökme buradan kaynaklanıyordu). Aynı anda en fazla 60 işaret.
- Alt şerit sanallaştırıldı (aynı anda birkaç kart çizilir).
- Her sekme bir hata kalkanıyla sarılı: beklenmedik bir JavaScript hatasında uygulama kapanmaz, "Yeniden yükle" ekranı çıkar.

## Rota

Büyük süre ve varış saati, alternatifler (önerilene göre fark), moda göre renkli çizgi (araç yeşil, yaya mavi noktalı, patika kahve kesikli), gri alternatif çizgilere dokunarak geçiş, ikonlu adım adım tarif, rota paylaşma.

## Sekme çubuğu

Seçim kapsülü parmakla sürüklenebilir: büyüyüp kalkar, geçtiği sekmede titreşim verir, bırakınca (hızı da hesaba katarak) en yakın sekmeye oturur.

## Profil · Pasaport

Veri sayfası görünümünde gezgin pasaportu: fotoğraf, ad, pasaport numarası, veriliş tarihi, ana bölge, gidilen il sayısı ve süs amaçlı makinece okunur satırlar (MRZ). Kurgusal bir "Roamly" belgesidir; resmî bir belgeyi taklit etmez.

## Hızlı çevre tarama
- Önce cihaz önbelleği: aynı bölgeye dönünce liste anında açılır (son 10 bölge, 7 gün), arka planda sessizce tazelenir.
- Kaynaklar paralel ve akışlı: OpenStreetMap, Wikidata, OpenTripMap ve Google sonuçları geldikçe listeye/haritaya düşer; her kaynağın durumu küçük bir hapla gösterilir.
- Overpass aralığı 1,2 sn, zaman aşımları 8–10 sn, tarama alanı daha dar (≈ 0,36°).
- Ayarlar › Verilerim › “Bölge önbelleğini temizle” ile sıfırlanır. Google içeriği önbelleğe yazılmaz.

## Rozetler
`PlaceBadges`: UNESCO, Tescilli eser, Az bilinen, Popüler, Google puanı ve otel yıldızı. Öne çıkan kartlarda, listelerde, harita mini kartında ve yer ayrıntısında kullanılır.

## Dünya keşifleri ve konaklama

Keşfet’te şehir seçtiğinde çevrimdışı UNESCO alanları ile bağlantı varsa OpenStreetMap ve Wikidata kayıtları birlikte görünür. Dünya Mirası veri kaynağı ve yenileme komutu [katalog notunda](src/data/unesco-sites.md) yer alır.

**Konaklama** ekranı şehir merkezinin çevresinde OpenStreetMap’te kayıtlı otelleri ve diğer tesisleri listeler. Seçili şehirlerde cihazla gelen GeoNames tesis kayıtları hemen görünür. Giriş ve çıkış tarihini, yetişkin ve oda sayısını ve para birimini seçebilirsin. Varsayılan kurulum seçimleri Booking.com fiyat aramasına taşır.

Booking.com Demand API erişimi olan kurulumlarda uygulama seçilen konaklama için canlı toplam fiyatları gösterebilir. Sunucuda `BOOKING_DEMAND_TOKEN`, `BOOKING_AFFILIATE_ID` ve rezervasyon yapan kullanıcının ülkesine uygun `BOOKING_BOOKER_COUNTRY` değerlerini tanımla. Yerel servis `node --env-file-if-exists=.env scripts/stay-rates-server.mjs` ile başlar. Mobil uygulamada `EXPO_PUBLIC_STAY_RATES_URL` değerini erişilebilir HTTPS servisinin `/api/stays` adresine ayarla. Booking kimlik bilgileri yalnızca sunucuda kullanılır.

## Gezi geçmişi (Google Haritalar / Apple Haritalar)
- **Apple Haritalar** ziyaret geçmişini (Önemli Konumlar) hiçbir uygulamaya açmıyor; bu yüzden doğrudan okunamaz.
- **Google Haritalar Zaman Çizelgesi** artık telefonda tutuluyor ve dosya olarak dışa aktarılabiliyor. Profil › Türkiye haritan veya Ayarlar › Gezi geçmişi › “Google Zaman Çizelgesi’ni içe aktar” ile dosya seçilir:
  - Android: Ayarlar › Konum › Konum hizmetleri › Zaman Çizelgesi › Zaman Çizelgesi verilerini dışa aktar
  - iPhone: Google Haritalar › profil › Zaman Çizelgen › ⋯ › Konum ve gizlilik ayarları › Zaman Çizelgesi verilerini dışa aktar
- Desteklenen biçimler: Android `semanticSegments`, iPhone `location-history.json`, eski Takeout `timelineObjects` ve `Records.json`, GeoJSON.
- Ziyaret noktaları ~300 m ızgarada seyreltilir; 250 m içindeki yerler “gidildi” olur, iller pasaporta işlenir. Dosya yalnızca cihazda işlenir.
- **Otomatik check-in**: harita açıkken ve konumun görünürken bir yerin 120 m yakınında ~1,5 dk kalınca yer “gidildi” olur (geri alınabilir); her ~5 km'de bir nokta kaydedilir, bulunduğun iller pasaporta işlenir. Ayarlar'dan kapatılabilir, konum geçmişi silinebilir.

## Keşfet (yeni ana ekran)
`src/screens/DiscoverScreen.tsx` — sıfırdan tasarlandı; Keşfet sekmesi bu ekranı açar (eski `HomeScreen.tsx` dosyası duruyor ama kullanılmıyor).
- Havaya göre canlanan kapak (`WeatherScene`): hacimli bulutlar üç derinlikte iki yönde süzülür; yağmur ve yerde halkalar, iki katman kar, güneş ışıması ve ara sıra ışık huzmesi, açık gecede yıldız, ay halesi ve kayan yıldız, fırtınada şimşek, sisli bantlar. "Hareketi azalt" açıkken durağan.
- **Bugünün keşfi**: hava (yağmurda müze, güneşte manzara), fotoğraf, az bilinirlik, UNESCO ve yakınlığa göre seçilen tek öneri.
- Niyet çipleri: Senin için, Saklı köşeler, Müzeler, Manzara, Tarih, Doğa, Kaydettiklerim. Raflar: saklı köşeler, müzeler ve tarih, manzara ve doğa.
- Yer ayrıntısı sayfası: kaydet, gittim, rotaya ekle, haritada göster, yol tarifi, Wikipedia özeti ve yakındakiler.
- "Yakınında" modu: konum gizli küçük bir haritayla alınır (ek paket yok); bölge adı en yakın il, başlıkta OpenStreetMap ters aramasıyla ilçe/şehir adı.

## Hesap: kayıt ve giriş
`src/context/AuthContext.tsx`, `src/screens/auth/AuthFlow.tsx`
- Karşılamadan e-posta, Apple veya yapılandırılmışsa Google ile giriş yapılır. Yeni hesaplar tanıtımdan geçer.
- Gezi verileri ve Veroya oturumu cihazda kalır. E-posta şifresinin tuzlu özeti `expo-secure-store` içinde tutulur. Ayarlar'dan oturum kapatılabilir ve yerel hesap kaydı silinebilir.
- Apple ile giriş için iOS paketinin imzasında Sign in with Apple yetkisi gerekir. Ücretsiz AltStore saha paketi için EAS `preview` ortamında `EXPO_PUBLIC_VEROYA_DISABLE_NATIVE_APPLE_SIGN_IN=true` kullanılabilir.

### Google ile giriş (iOS ve Android, yeni native derleme)

`@react-native-google-signin/google-signin` (ücretsiz Original modül) · `src/services/googleSignIn.ts`. Expo Go'da çalışmaz.
1. Google Cloud Console → Google Auth Platform: markalama (uygulama adı, destek e-postası, gizlilik politikası adresi) ve kitle (test modunda test kullanıcıları).
2. Clients: **Web application** (adı serbest; `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`), **iOS** (paket `dev.evocorp.orvian`; `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`), **Android** (paket `com.roamly.discovery` + imza SHA-1'i; EAS kimlik bilgilerinden ve Play App Signing'den ayrı ayrı).
3. İki kimliği EAS `production` ortamına ekle, sunucuya `GOOGLE_CLIENT_IDS` sırrını ver (`server/api/README.md`), sonra yeni derleme al.

## Araçlar (20 özellik)
`src/features/` — Keşfet'te 5 araç + "Tüm araçlar"; verileri cihazda (`roamly.tool.*`), Ayarlar › Tüm verileri sıfırla ile silinir.
Bugün nereye? · Sesli rehber · Yöresel lezzetler · Altın saat (telefonda güneş hesabı) · Hava kalitesi ve UV (Open-Meteo) · Akıllı bavul · Rezervasyon cüzdanı · Cep sözlüğü (5 dil, sesli) · Dünya saatleri · Birim çevirici · Döviz çevirici (ECB kurları, çevrimdışı son kur) · Gezi bütçesi · Hesap bölüş · Yakınımda (eczane, ATM, tuvalet, su…) · Acil durum (112 ve diğerleri) · Konumumu paylaş · Seyahat günlüğü · Kartpostal · Görevler · Gezi yılım.

## Animasyonlu ikonlar (Lordicon)
`src/data/lordicons.ts`, `src/components/AnimatedIcon.tsx` — 39 ücretsiz Lordicon (Lottie) ikonu; her CDN kodu dosyadaki adla doğrulandı. Çalışırken Lordicon CDN'inden yüklenir; internet yoksa aynı anlamdaki Ionicons ikonu görünür. Ücretsiz lisans gereği "Animated icons by Lordicon.com" atfı Ayarlar'da ve karşılama ekranında.

## Navigasyon: sesli yönlendirme
`src/services/voiceGuidance.ts` — Türkçe, telefonun kendi sesiyle: manevradan ~30 sn önce "800 metre sonra sağa dön", ~6 sn önce "Şimdi sağa dön, ardından …"; rotadan çıkınca ve varışta da konuşur. Sağdaki hoparlör düğmesiyle kapatılır (tercih saklanır). Navigasyon açıkken ekran kararmaz (`expo-keep-awake`).

## Renkler
Kobalt (`#1F4FB8`, koyu `#0F2A5C`), gri (`#5F6673`), fildişi beyazı (`#FAF7F0`), balkabağı turuncusu (`#EE7623`). Tümü `src/theme.ts` içinde; eski anahtar adları (green, coral…) korunduğu için bütün ekranlar paleti otomatik alır.

## Liquid Glass notları
- iOS'ta cam (ve bulanıklık), saydamlığı 1'in altında olan bir ebeveyn içinde ilk kez çizilirse görünmez kalır. Bu yüzden iOS'ta sekme geçişleri sistemindir (yerel sekme çubuğu) ve giriş animasyonları solma yerine kayma/ölçek kullanır.
- "Etkileşimli" cam (isInteractive) iOS 26'da içindeki düğmelere dokunuşu engelleyebildiği için kapalı; düğmeler kendi yaylı basma geri bildirimini verir.

## Rota paneli, yol üstü şehirler ve araç işareti
- **Rota paneli** üç kademeli: başlığı aşağı/yukarı sürükle (ya da dokun) → küçük / orta / geniş. Rota hesaplanınca orta boyda açılır; üstteki Nereden–Nereye kartı tek satıra ("Manisa → İstanbul") iner, dokununca düzenlenir.
- **Yol üstündeki şehirler** (`src/services/routeTowns.ts`, `src/components/RouteTowns.tsx`): rota çizgisinin geçtiği şehir ve ilçeler, uygulamadaki GeoNames kataloğundan internetsiz hesaplanır; her birine kaç km sonra ve saat kaçta varılacağı yazar. Şehre dokununca oradaki oteller/pansiyonlar (OpenStreetMap) listelenir; durak olarak eklenebilir ya da haritada konaklama katmanıyla gösterilebilir.
- **Yol üstü hizmetler** artık rotayı ~60 km'lik parçalara bölerek sorgulanır; uzun rotalarda da benzinlik/şarj/mola eksiksiz gelir, sonuçlar geldikçe görünür. Yeniden rotada liste boşalmaz. Navigasyonda Yakıt/Lezzet/Mola/Şarj seçilince sıradaki noktalar haritada işaretlenir.
- **Sesli hizmet duyurusu:** araçla giderken "500 metre sonra Shell akaryakıt istasyonu var" (akaryakıt, şarj, mola; aynı türde art arda tekrar etmez).
- **Araç işareti** (`src/components/VehicleMarker.tsx`, `assets/map/`): arabada ışık-gölgeli kuşbakışı araba (gidiş yönüne döner), bisiklet/yaya/patikada yön ışıklı 3B rozet. Not: react-native-maps işaretleri gerçek 3B model (glTF) gösteremez; görsel, 3B görünümlü olarak SVG'den üretilmiştir.
- **Bisiklet modu:** FOSSGIS OSRM `routed-bike` profiliyle.
