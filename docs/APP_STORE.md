# Orvian · App Store'a gönderme dosyası

Son güncelleme: 31 Aralık 2026. Kaynak: App Review Guidelines (16 Ekim 2026 sürümü) ve App Store Connect sürüm notları.
Metinler doğrudan yapıştırılmak üzere yazıldı ve Apple'ın karakter sınırlarına göre ölçüldü. ☐ = Apple, Cloudflare ya da hukuk tarafında **senin** yapman gereken adım.

## 0. Sıra

**2.5 (derleme 35) iki abonelikle birlikte 31 Aralık 11:20'de incelemeye gönderildi: “Waiting for Review”.** Onaylanınca kendiliğinden yayınlanır. Reddedilirse App Review sayfasındaki mesajı oku. Gönderilen taslak: 12 dilde mağaza sayfası (Orvian Plus bölümü ve koşullarıyla), iPhone ve 13 inç iPad görselleri, 110 ülke, iletişim bilgisi, inceleme notu, 17 satırlık gizlilik yanıtı (31 Aralık sabahı yayınlandı). Sıra: sürümde, abonelik grubunda ve iki planın her birinde ayrı ayrı “Add for Review” › açık taslak, sonra tek “Submit for Review” (4 parça).

iPad görselleri: ham ekranlar 2064×2752 alınır, `scripts/store-ipad.py` çerçeveler.

Bütün dillerin metinleri: `docs/magaza/metinler.json`.

| # | İş | Kim |
|---|---|---|
| 1 | Sunucu | ✔ Yayında (30 Aralık) |
| 2 | Mağaza derlemesi (§2) | Derleme 35, sürüm 2.5 (3D gez, satın alma ve iptal ekranları) |
| 3 | Ekran görüntüleri, metinler, iletişim bilgisi, inceleme notu | ✔ Taslakta |
| 4 | ✔ AB tüccar beyanı (§3.5): tüccar değil, AB ülkeleri kapalı | Sen |
| 5 | ✔ Gizlilik yanıtları yayında (31 Aralık, §3.7) | Claude, senin onayınla |
| 5b | ✔ `plusPreview = false` (31 Aralık): Plus yalnız mağaza plan döndürünce görünür | Claude |
| 6 | ✔ “Submit for Review” (31 Aralık 11:20) | Claude, senin onayınla |

İlk sürüm **Orvian Plus aboneliğiyle** gider (§7). AdMob yok: gerçek reklam kimliği tanımlanana kadar uygulama reklam alanını gizler.

## 1. Sunucu sırları (Cloudflare)

`server/api` klasöründe, her satır ayrı ayrı:

☐ **İnceleme hesabı.** Apple e-posta kutuna giremez; bu tek hesapta sabit kod geçer.
```
npx wrangler secret put REVIEW_EMAIL     # ör. appreview@evocorp.dev
npx wrangler secret put REVIEW_CODE      # 6 haneli, tahmin edilmesi zor bir sayı
```
Sonra uygulamadan bu e-postayla kayıt ol, kod ekranına REVIEW_CODE'u yaz, kullanıcı adı seç, 1–2 örnek gönderi paylaş. İnceleme bitince ikisini de silebilirsin (`npx wrangler secret delete REVIEW_CODE`).

☐ **Apple ile giriş iznini geri alma** (hesap silinince izin Apple'da da kalksın; 5.1.1(v)):
1. developer.apple.com › Certificates, IDs & Profiles › Keys › “+” › *Sign in with Apple* › Configure › `dev.evocorp.orvian` › kaydet.
2. `.p8` dosyasını indir (yalnız bir kez iner), Key ID ve Team ID'yi not et.
```
npx wrangler secret put APPLE_TEAM_ID
npx wrangler secret put APPLE_KEY_ID
npx wrangler secret put APPLE_PRIVATE_KEY   # .p8 dosyasının tüm içeriği
```
Sırlar yoksa hesap yine silinir, yalnız Apple'daki izin kalır. Apple bunu bekliyor, göndermeden önce tamamla.

## 2. Yeni iOS derlemesi

Derlemeler GitHub'ın Mac'inde yapılır (`.github/workflows/ios-testflight.yml`): `main` dalına, son mesajında `[ios]` geçen bir gönderim derler ve TestFlight'a yollar. Numara kendiliğinden artar. `EXPO_TOKEN` sırrı kayıtlı.

- **29** (30 Aralık): karanlık tema, Arapça, mikrofon izni. Mağazaya gönderilmez.
- **30:** yavaş Mac'te Xcode süresi dolduğu için düştü; süre uzatıldı.
- **31:** gruplar, garaj, yeni Akış. Plus “Çok yakında” olarak göründüğü için **yalnız TestFlight** içindir.
- **32: mağaza derlemesi.** Ekran kilitliyken de sesli yönlendirme, Plus gizli, reklam başvurusu yalnız iletişim formu, gizlilik bildirimi eksiksiz.
- **33 (31 Aralık): yalnız TestFlight.** Ana ekran ve kilit ekranı widget'ları, iPad. Plus “Çok yakında” göründüğü ve mağaza anahtarı içinde olmadığı için mağazaya gönderilmez.
- **34 (sürüm 2.5): abonelikli mağaza derlemesi.** RevenueCat anahtarı EAS'te, Paid Apps sözleşmesi, banka ve vergi formları “Active” (31 Aralık), `plusPreview = false`: inceleyen ilk açılışta satışı görmeli (uygulama içi güncelleme ancak ikinci açılışta gelir). iPad ekran görüntüleri de istenir.

Yedek yol: Expo'nun Mac'i, `npx eas-cli@latest build -p ios --profile production --auto-submit` (ücretsiz hak 1 Ocak'ta yenilenir).

- Xcode 26 / iOS 26 SDK zorunlu (28 Nisan 2026'dan beri); iki yol da bunu karşılıyor.
- Derlemenin içindeki JS en yeni sürüm olmalı: inceleyen kişi zorunlu güncelleme ekranıyla karşılaşmasın.
- `usesNonExemptEncryption: false` ayarlı, şifreleme sorusu çıkmaz.

## 3. App Store Connect

Uygulama kaydı: https://appstoreconnect.apple.com/apps/6843623811 (bundle `dev.evocorp.orvian`). Aşağıdakiler 28 Aralık'ta girildi ve sayfa yenilenip geri okundu.

Hesapta “Orvian” adlı eski, boş bir kayıt daha var (6843621688, derlemesi yok). “Orvian” adını o tuttuğu için bu uygulamanın adı ekli yazıldı. Ona dokunulmadı.

### 3.1 Uygulama bilgileri
| Alan | Değer |
|---|---|
| Ad · Türkçe | Orvian: Keşfet ve Yolculuk Et |
| Alt başlık · Türkçe | Ufkun ötesini keşfet |
| Ad · İngilizce | Orvian: Explore & Travel |
| Alt başlık · İngilizce | Türkiye map, routes & trips |
| Birincil dil | İngilizce (ABD): mağaza sayfası olmayan ülkelerde bu görünür |
| Kategori | Seyahat · ikincil Navigasyon |
| İçerik hakları | Evet, üçüncü taraf içerik var ve hakkımız var (OpenStreetMap ODbL, Wikidata CC0, Wikipedia CC BY-SA, Wikimedia Commons lisansları). **Senin adına verilen bir beyan** |
| Lisans sözleşmesi | Apple'ın standart EULA'sı |
| Gizlilik Politikası | Türkçe sayfada `/gizlilik`, öbür dillerde `/privacy` (https://orvian-api.burakhusta.workers.dev) |
| Destek URL | Türkçe sayfada `/destek`, öbür dillerde `/support` |
| Telif | 2026 Evo Corp |
| Sürüm | 1.0.0 |

Öbür mağaza sayfaları (açıklamaların tamamı App Store Connect'te):

| Dil | Ad | Alt başlık | Tanıtım | Anahtar kelime | Açıklama |
|---|---|---|---|---|---|
| Almanca | Orvian: Entdecken & Reisen | Karte & Routen für die Türkei | 151/170 | 93/100 | 2043/4000 |
| Fransızca | Orvian : Explorer et voyager | Turquie : carte et itinéraires | 153/170 | 99/100 | 2087/4000 |
| İspanyolca (İspanya) | Orvian: Explora y viaja | Turquía: mapa, rutas y planes | 143/170 | 99/100 | 2012/4000 |
| İspanyolca (Meksika) | Orvian: Explora y viaja | Turquía: mapa, rutas y planes | 143/170 | 99/100 | 2011/4000 |
| İtalyanca | Orvian: Esplora e viaggia | Turchia: mappa e itinerari | 153/170 | 93/100 | 1979/4000 |
| Rusça | Orvian: Открытия и поездки | Карта и маршруты по Турции | 152/170 | 97/100 | 1976/4000 |
| Japonca | Orvian: 旅と発見 | トルコの地図・ルート・旅行計画 | 68/170 | 71/100 | 917/4000 |
| Çince (Basitleştirilmiş) | Orvian：探索与旅行 | 土耳其地图、路线与行程 | 58/170 | 61/100 | 728/4000 |
| Korece | Orvian: 탐험과 여행 | 튀르키예 지도·길찾기·여행 계획 | 84/170 | 64/100 | 1020/4000 |
| Arapça | Orvian: اكتشف وسافر | خريطة تركيا ومساراتها وخططها | 115/170 | 89/100 | 1618/4000 |

Apple, Azerbaycan Türkçesi için mağaza sayfası sunmuyor; Azerbaycan'da İngilizce sayfa görünür, uygulamanın içi Azerbaycancadır.

### 3.2 Sürüm sayfası · Türkçe

**Tanıtım metni** (145/170)
```
16 bin yer, kendi haritamız ve sesli navigasyon tek uygulamada. Gezini gün gün planla, gruplara katıl; takıldığında telefonu salla, Orvian’a sor.
```
**Anahtar kelimeler** (98/100)
```
gezi,harita,navigasyon,rota,yol tarifi,müze,tarihi yerler,antik kent,seyahat,tatil,gps,plaj,şelale
```
**Açıklama** (1834/4000)
```
Türkiye’yi keşfet, yolunu bul, gezini planla. Orvian; tarihî yerleri, doğayı ve yol tarifini kendi haritasında bir araya getirir.

KEŞFET
• 16 binden fazla yer: antik kentler, kaleler, müzeler, camiler, şelaleler, plajlar, seyir noktaları
• Yakınındakilere bak ya da bir şehir ara; en bilinen yerler önce gelir
• İl il yöresel lezzetler, hava durumu ve fotoğraflar

HARİTA
• 3B dağlar, aydınlık ve karanlık tema
• Oteller, yürüyüş yolları, tarihî ve yöresel lezzet katmanları
• Bölgeyi indir, yerlere internetsiz bak

NAVİGASYON
• Araç, yürüyüş, bisiklet ve patika rotaları; alternatif yollar ve ara duraklar
• Toprak ve ücretli yoldan kaçınma
• Türkçe sesli yönlendirme; hız sınırı, hız kamerası ve trafik ışığı uyarıları
• Aracını garajına ekle: haritada kendi aracın gider, yolun yakıt tahminini görürsün
• Yürürken yönü kamerada gör

GEZİLERİN
• Gün gün plan ve tek dokunuşla günlük program
• Arkadaşlarınla ortak gezi ve masraf defteri
• 81 il pasaportu: gittiğin şehirlerin damgaları
• Kaç saatlik yol, ortada buluşalım, altın saat, cep sözlüğü ve başka araçlar

ORVIAN’A SOR
Telefonunu salla, yaz ya da konuş: “Manisa’da bir gün ne yapsam?” Yazılı yanıtlar yapay zekâdan gelir ve hatalı olabilir; izin vermeden hiçbir soru gönderilmez.

TOPLULUK
Gönderiler, gruplar ve buluşmalar, arkadaşlar, yazılı ve sesli mesajlar için hesap açarsın (18 yaş ve üzeri). Her içeriği şikâyet edebilir, kişileri engelleyebilirsin.

Keşif, harita, navigasyon ve gezi planı üye olmadan açıktır. Harita ve navigasyon Türkiye’yi kapsar. Navigasyon ekran kilitliyken de konum kullanır; uzun kullanım pili hızlı tüketebilir. Yol bilgisi yardımcıdır, her zaman tabelalara uy.

Harita verisi © OpenStreetMap katkıcıları.
Gizlilik: https://orvian-api.burakhusta.workers.dev/gizlilik
Kullanım Koşulları: https://orvian-api.burakhusta.workers.dev/kosullar
```

### 3.3 Sürüm sayfası · İngilizce

**Promotional text** (129/170)
```
16,000 places, our own map and voice navigation across Türkiye. Plan day by day, join groups, and shake your phone to ask Orvian.
```
**Keywords** (93/100)
```
turkey,istanbul,antalya,cappadocia,planner,museum,ancient,guide,gps,hiking,sights,voice,beach
```
**Description** (1867/4000)
```
Explore Türkiye, find your way and plan your trip. Orvian brings historic places, nature and directions together on its own map.

EXPLORE
• More than 16,000 places: ancient cities, castles, museums, mosques, waterfalls, beaches and viewpoints
• See what is near you or search for a city; the best-known places come first
• Regional food by province, weather and photos

MAP
• 3D mountains, light and dark themes
• Layers for hotels, hiking trails and historic, regional food
• Download an area and browse its places offline

NAVIGATION
• Car, walking, cycling and trail routes with alternatives and stops
• Avoid dirt roads and tolls
• Voice guidance in English and 10 more languages; speed limit, speed camera and traffic light alerts
• Add your car to the garage: see it on the map and get a fuel estimate for your route
• See your direction through the camera while walking

YOUR TRIPS
• Day-by-day plans and a one-tap daily schedule
• Shared trips and expenses with friends
• A passport for all 81 provinces: collect a stamp for every city you visit
• How far can I go, meet in the middle, golden hour, phrasebook and more tools

ASK ORVIAN
Shake your phone, type or speak: “What can I do in Manisa in one day?” Written answers come from AI and can be wrong; no question is sent without your permission.

COMMUNITY
Create an account (18 or over) for posts, groups and meetups, friends, text and voice messages. You can report any content and block people.

Explore, map, navigation and trip plans work without an account. The map and navigation cover Türkiye. Navigation uses your location while the screen is locked; long use can drain the battery faster. Road information is an aid: always follow the signs.

Map data © OpenStreetMap contributors.
Privacy: https://orvian-api.burakhusta.workers.dev/privacy
Terms: https://orvian-api.burakhusta.workers.dev/terms
```

### 3.4 Yaş derecelendirmesi

| Soru | Yanıt | Neden |
|---|---|---|
| Parental Controls | Hayır | Ebeveyn paneli yok |
| Age Assurance | Hayır | Doğum tarihi yalnız beyan; e-Devlet belirteci gelince **Evet** |
| Unrestricted Web Access | Hayır | Tarayıcı yok, linkler telefonun tarayıcısında açılır |
| User-Generated Content | **Evet** | Gönderi, yorum, mesaj |
| Social Media | **Evet** | Akış, arkadaşlık |
| Social Media Disabled for Users Under 13 | Hayır | Yaş sınırı beyana dayanıyor |
| Messaging and Chat | **Evet** | Özel mesaj |
| Shared Location | **Evet** | Arkadaşa 15 dakikalık canlı konum, gönderi konumu |
| Advertising | **Evet** | “Reklam” etiketli kendi tanıtım kutularımız |
| Alcohol, Tobacco, Drug Use or References | **Seyrek** | Yer listelerinde meyhane, bağ ve şarap evi var |
| Küfür, korku, şiddet, cinsellik, tıbbi bilgi | Hiç | |
| Kumar, yarışma, ganimet kutusu | Hiç / Hayır | |

Apple'ın verdiği sonuç: **13+** (171 ülke), Avustralya ve Vietnam **16+**, Kore **15+**, Brezilya A16. Uygulamanın kendisi üyesiz herkese açık olduğu için yaş yükseltilmedi; topluluk hesabı 18 yaşla sınırlı ve bu, inceleme notunda yazıyor.

### 3.5 Fiyat, ülkeler, sözleşmeler
- Fiyat: **Ücretsiz**. Mac ve Vision Pro'da gösterilmez (iPhone için tasarlandı, denenmedi).
- **110 ülke** seçili: uygulamanın 12 dilinden birinin resmî dil olduğu ülkeler. Yeni ülkeler kendiliğinden eklenmez. **AB ülkeleri 31 Aralık'ta çıkarıldı** (Almanya, Avusturya, Belçika, Fransa, İrlanda, İspanya, İtalya, Kıbrıs, Lüksemburg, Malta): tüccar beyanı orada adres, telefon ve e-postayı herkese açıyor.
  - Kuzey Amerika ve Avrupa: ABD, Kanada, Türkiye, Belarus, Birleşik Krallık, İsviçre, Rusya
  - Asya ve Okyanusya: Azerbaycan, Hindistan, Hong Kong, Japonya, Kazakistan, Kırgızistan, Kore, Makao, Pakistan, Filipinler, Singapur, Tayvan, Avustralya, Yeni Zelanda, Fiji, Mikronezya, Nauru, Palau, Papua Yeni Gine, Solomon Adaları, Tonga, Vanuatu
  - Afrika: İngilizce ya da Fransızca konuşulan 30 ülke (Benin'den Zimbabve'ye)
  - Latin Amerika ve Karayipler: Brezilya ve Surinam dışında 35 ülke
- **Çin ana karası kapalı:** Apple orada ICP kaydı istiyor, harita uygulaması için ayrıca Çin'den izin gerekiyor. App Compliance sayfasındaki iki Çin sorusuna bu yüzden “Hayır” dendi (orada yapay zekâ hizmeti sunulmuyor, güvenlik değerlendirmesi gerekmiyor).
- ✔ **AB tüccar (trader) beyanı** (31 Aralık, hesap sahibi yaptı): tüccar değil / AB'de dağıtılmıyor. **AB ülkelerini yeniden açmadan önce beyan değişmeli:** Plus satılıyorsa tüccar sayılırsın; adres ya da posta kutusu, telefon, e-posta ve belge ister.
- ☐ **Business › Agreements:** ücretsiz uygulama sözleşmesini kabul et (yalnız hesap sahibi yapabilir).

### 3.6 Görseller
- **Sayfa başı görseli (Header) yüklendi:** `docs/magaza/header.png`, 3840×1646, yazısız olduğu için bütün dillerde aynı. iOS 27'de mağaza sayfasının en üstünde görünür. “Search Results” alanı bilerek boş: boşken aramada ekran görüntüleri çıkar.
- Yalnız iPhone. Zorunlu boy artık orta boy Dynamic Island: **1206×2622**, 3–10 adet, saydamlık (alpha) yok. Araç bunu `magaza/hazir/<dil>` içine, büyük boyu (1320×2868) `buyuk` alt klasörüne yazar; büyük boy isteğe bağlı, “View All Sizes in Media Manager” bağlantısından yüklenir.
- Görüntüler gerçek iPhone'dan olmalı; Android görüntüsü kullanma (2.3.10).
- iPhone'unda son güncellemeyle şu 6 kareyi al ve `magaza/ham/tr/1.png … 6.png` olarak koy. Uygulamayı İngilizceye alıp aynı 6 kareyi `magaza/ham/en` içine de koyarsan öbür dillerde o kareler kullanılır. `node scripts/store-screens.mjs` 12 mağaza dili için başlıklı ve doğru boyutlu hâllerini yazar. Hangi iPhone'dan çekildiği önemli değil:

| # | Ekran | Başlık (TR) | Başlık (EN) |
|---|---|---|---|
| 1 | Keşfet, üst kısım (bulunduğun il) | Türkiye’nin 16 bin yeri cebinde | 16,000 places across Türkiye |
| 2 | Navigasyon, sıradaki dönüş görünürken | Yolu gör, duy, dönüşü kaçırma | See it, hear it, make every turn |
| 3 | Harita, Kapadokya’da 3B | Kendi haritamız, 3B dağlar | Our own map, in 3D |
| 4 | Gezi planı, dolu bir gün | Gezini gün gün planla | Plan your trip day by day |
| 5 | Orvian’a sor, bir yanıtla | Salla, Orvian’a sor | Shake to ask Orvian |
| 6 | Profil, pasaport damgaları | Gittiğin her şehre bir damga | A stamp for every city |

### 3.7 App Privacy (gizlilik etiketleri)
Taslakta 17 veri türü var, **henüz yayınlanmadı** (sayfadaki Publish düğmesi “yanıtlar doğru ve yasaya uygun” beyanıdır, senin onayını bekliyor). Takip (tracking): **Hayır**. Hepsinin amacı **Uygulama işlevi**. `app.json › privacyManifests` ile aynı; birini değiştirirsen diğerini de değiştir.

| Apple türü | Orvian'da ne | Kimliğe bağlı |
|---|---|---|
| Ad | profil adı | Evet |
| E-posta adresi | hesap, doğrulama kodu | Evet |
| Kesin konum | gönderi konumu, canlı konum, yedekteki geziler, arkadaşlara açılan ziyaretler (il, yer, ay) | Evet |
| Yaklaşık konum | izin verilirse trafik için 220 m'lik bölge ve hız | **Hayır** |
| Kişiler (Contacts) | arkadaş listesi, istekler, grup üyelikleri ve buluşmaya katılım; telefon rehberine erişilmez, Apple sosyal çevreyi bu türde sayıyor | Evet |
| Fotoğraflar veya videolar | gönderi, mesaj, profil fotoğrafı | Evet |
| Ses verisi (Audio Data) | arkadaşa sesli mesaj. Orvian'a sesli soru yazıya çevrilir, saklanmaz | Evet |
| E-posta veya kısa mesajlar | uygulama içi mesajlar | Evet |
| Diğer kullanıcı içeriği | gönderi, hikâye, anket, yorum, grup ve buluşma bilgileri, gezi, not, masraf; yapay zekâya sorulan araç modeli | Evet |
| Kullanıcı kimliği | hesap kimliği | Evet |
| Cihaz kimliği | bildirim anahtarı | Evet |
| Ürün etkileşimi (Product Interaction) | uygulamanın en son kullanıldığı saat (kişi araması sırası), mesajda okundu ve yazıyor bilgisi, hikâyeyi görenler ve anket oyları | Evet |
| Telefon numarası (Phone Number) | işletme hesabında ve reklam başvurusunda işletmenin kendi yazdığı telefon | Evet |
| Fiziksel adres (Physical Address) | işletme hesabında yazılan iş yeri adresi | Evet |
| Diğer veriler (Other Data Types) | 18 yaşını doldurduğu bilgisi (yalnız “evet”, tarih yok) | Evet |
| Satın alma geçmişi (Purchases) | Orvian Plus aboneliğinin durumu ve bitiş tarihi (31 Aralık'ta eklendi) | Evet |
| Reklam verileri (Advertising Data) | sponsorlu içeriğin toplam görülme ve dokunma sayısı; amaç Third-Party Advertising | Hayır |

### 3.8 İnceleme bilgisi
- İletişim bilgisi taslakta (depoya yazılmaz).
- Sign-In Information: “Sign-in required” **işaretsiz**. Hesap gerekmez; inceleyen Apple ile ya da kendi e-postasıyla girer. (Sabit kodlu inceleme hesabı istenirse §1'deki `REVIEW_EMAIL` ve `REVIEW_CODE`.)
- Sürüm yayını: **onaylanınca kendiliğinden yayınlanır**. Günü sen seçmek istersen aynı sayfada “Manually release this version”.

**Notes** (3638/4000)
```
WHAT IT IS
Orvian is a discovery, trip planning and turn-by-turn navigation app for Türkiye. The map and routing cover Türkiye only. Everything except the community features works without an account.

NO ACCOUNT NEEDED
First launch: short intro > "Continue without an account". Explore, Map, navigation and Trips are open.

IF YOU ARE OUTSIDE TÜRKİYE
The app notices this, shows Istanbul as a sample city and says why. To see navigation without driving: Map tab > search "Galata" > open the place > Get directions > Get route > Preview route. It plays the real turn-by-turn screen with voice.

COMMUNITY FEATURES (optional account)
No demo account is needed: use Sign in with Apple, or any email address (a 6-digit code is sent to it). A new account works at once. Accounts are 18+; if a date of birth is requested, enter any adult date, e.g. 01.01.1990.

PERMISSIONS (asked only when the feature is used; the rest keeps working if denied)
- Location, When In Use: position on the map, nearby places, routes. Background location runs only during active navigation, so directions continue with the screen locked. Background audio is used only for the spoken directions of that same navigation.
- Camera: walking AR arrows and photos the user takes for a post or message. Microphone: voice messages to friends and spoken questions to Ask Orvian, only while the user records.
- Photos: system picker; add-only access when the user saves a share image.
- Motion: walking AR direction and shake to open Ask Orvian. Processed on the device.
- Notifications: only if the user turns them on.

USER-GENERATED CONTENT (1.2)
Terms with zero tolerance at sign-up, text filter before posting, Report and Block on posts, comments, profiles and messages, Report on groups and meetups, automatic hiding after several reports, review within 24 hours, contact iletisim@evocorp.dev.

3D VIEW
Trips tab > All tools > Explore in 3D (also on the cards of those places). The models are shown in Sketchfab's official embedded viewer under their authors' CC BY 4.0 / CC BY-SA 4.0 licences; the author is credited under each model.

ASK ORVIAN (AI, 5.1.2(i))
Shake the phone, or Explore > Ask Orvian. Before the first written answer the app says what is sent and to whom (Cloudflare Workers AI) and asks for consent; it can be withdrawn in Settings > My data and privacy. Name, email and location are not sent. A spoken question is sent as audio only to be turned into text and is not stored. Every answer can be reported.

ROAD REPORTS (1.4.4)
Hazards and speed checks only. There is no category for alcohol (DUI) checkpoints.

ACCOUNT DELETION
Profile > Settings > Account and profile > Delete account. Removes the profile, posts, messages and backup from the server.

ORVIAN PLUS (auto-renewable subscription, 3.1.2)
Monthly and yearly plans with a 14-day free trial for new subscribers, submitted with this version. Where: Profile > Settings > Orvian Plus (works without an account; Restore Purchases, Terms and Privacy are on the same page). It removes the free limits on trip plans, Ask Orvian and some tools, and adds extras such as personal day plans. Map, search, routes, navigation and all road alerts are never limited.

ADS
No ad network, no tracking. Local businesses may appear as places or cards; they are always labelled "Sponsored" or "Ad" and are chosen on the device, so the user's location is not sent. We count only total views and taps. "Advertise" opens a contact form for business owners; nothing is priced, sold or paid for in the app. A business can apply for a free business profile; we review each application by hand before it appears.
```
`.p8` sırları girildiyse “ACCOUNT DELETION” sonuna ekle: `For Sign in with Apple accounts the Apple token is revoked.`

## 4. Hukuk (avukata teyit ettir)

Bu bölüm hukuki görüş değil, sorulacak konuların listesi.

**Türkiye**
- ☐ **Sosyal ağ yönetmeliği** (Resmî Gazete 10 Ekim 2026, 33396; 1 Kasım'dan beri yürürlükte): Akış ve mesajlaşma “sosyal ağ sağlayıcı” tanımına giriyor görünüyor. 15 yaş altına hizmet yok; 15–18 için ayrı, ebeveyn araçlı hizmet; yeni hesaplarda **e-Devlet yaş doğrulama belirteci**; eski hesaplar 31 Mart 2027'ye kadar doğrulanmalı. Belirteç için başvuruyu sen yaparsın (Siber Güvenlik Başkanlığı teknik rehberi).
  Bu yüzden hesap açma yaşı **18** yapıldı (`src/data/legal.ts › accountMinAge`); keşif, harita ve navigasyon üyesiz herkese açık.
- ☐ **Ticaret unvanı ve açık adres:** `src/data/legal.ts › legalEntity, legalAddress`. Aydınlatma metninde zorunlu.
- ☐ **Yurt dışı aktarım (KVKK md. 9):** Cloudflare, Expo, Apple/Google ve Resend yurt dışında. Standart sözleşme imzalanıp 5 iş günü içinde bildirilmeli.
- ☐ **VERBİS** muafiyetini teyit ettir.

**Öbür ülkeler** (topluluk özelliği ve kişisel veri yüzünden)
- ☐ AB: DSA tüccar beyanı (§3.5); AB dışından hizmet veren için GDPR md. 27 ve DSA md. 13 temsilcisi.
- ☐ Birleşik Krallık: Online Safety Act kapsamında risk değerlendirmesi.
- ☐ Avustralya: 16 yaş altına sosyal medya hesabı yasağı; doğum tarihi beyanı tek başına yetmeyebilir.
- ☐ Rusya: Rus vatandaşlarının verisini Rusya'da tutma şartı. Kore: konum hizmeti bildirimi. Japonya ve Kore: gizlilik metninin yerel dilde istenmesi.
- Bunlardan birini üstlenmek istemezsen o ülkeyi Pricing and Availability'den tek tıkla kapatabilirsin; uygulamanın geri kalanı etkilenmez.

## 5. Kural kontrolü

| Kural | Durum |
|---|---|
| 1.2 Kullanıcı içeriği | 12 dilde küfür süzgeci (gönderi, yorum, mesaj), şikâyet, engelleme, 24 saat içinde inceleme, iletişim adresi. ☐ Şikâyetleri **her gün** Evo Console'dan kontrol et, itiraz e-postalarını yanıtla |
| 1.4.4 Alkol denetim noktası | Yok; tür adı “Hız kontrolü” |
| 1.5 İletişim | Destek sayfası ve uygulama içi e-posta |
| 2.1 Eksiksiz uygulama | Satışı olmayan Plus ve boş reklam alanı gizli; Türkiye dışından inceleyen rota önizlemesiyle navigasyonu görür |
| 2.3 Doğru bilgi | Yabancı adlı, çift ve yanlış konumlu yerler düzeltildi; ekran görüntüleri gerçek iPhone'dan |
| 2.5.4 Arka plan | Konum ve ses yalnız navigasyon sürerken; ses, kilitli ekranda sesli yönlendirme için (derleme 32'den beri) |
| 3.1.3(g) Reklam satışı | iPhone'da reklam başvurusunda paket seçtirilmez, fiyat yazmaz, ödeme alınmaz; yalnız iletişim formu |
| 4.8 Giriş seçenekleri | Apple ile giriş var |
| 5.1.1(ii) Veri izni | Anonim trafik örneği yalnız kullanıcı kabul ederse; ilk araçlı yolculuğun sonunda sorulur |
| 5.1.1(iv) İzinler | Açılışta toplu izin yok; her izin kullanıldığı anda ve telefonun dilinde (12 dil, yeni derlemeyle) |
| 5.1.1(v) Üyesiz kullanım, hesap silme | Üye olmadan devam et; hesap uygulamadan silinir |
| 5.1.2(i) Yapay zekâ | İlk yazılı yanıttan önce ne, kime gidiyor söylenir ve onay alınır |
| 5.2 Üçüncü taraf hizmetler | Kaynak gösterimi var; ortak harita sunucuları yayındaki uygulama için uygun değil → `docs/BULUT_SUNUCU.md` |

## 6. Yayından sonra
- Uygulama içi güncelleme (OTA) yalnız **düzeltme** ve incelenmiş özelliklerde küçük değişiklik taşır. Yeni özellik yeni sürümle, incelemeden geçer.
- Yeni bir şikâyet gelince 24 saat içinde karar ver; Kullanım Koşulları bunu söz veriyor.
- `wrangler.toml › APP_URL` satırını uygulama yayına girince aç: paylaşım linkleri mağazaya götürür.

## 7. Sonraki sürüm

**Orvian Plus.** Karar (29 Aralık): ilk sürüm **ücretsiz** çıkar, Plus gizli kalır; satış sonra açılır. Uygulama ve sunucu hazır: üyelik sayfası, Plus rozeti, 14 günlük ücretsiz deneme, ücretsiz sınırlar, sunucuda doğrulama. Mağaza bağlanana kadar Plus görünmez ve hiçbir şey sınırlanmaz (`src/data/plus.ts › plusPreview = false`; uygulama mağazadayken uygulama içi güncellemeyle açma, 2.3.1). Bağlamak için sırayla:
1. ✔ App Store Connect › Business: hukuki bilgi, **Paid Apps** sözleşmesi, banka ve vergi (sen). 31 Aralık 01.45: sözleşme, banka (TRY) ve W-8BEN “Active”; Brezilya ve Meksika formları boş, sözleşmeyi engellemedi. Bitmeden mağaza plan döndürmez, uygulama da Plus'ı satışa açmaz ve kimseyi sınırlamaz (`PremiumContext` `forSale`).
2. ✔ “Orvian Plus” grubu (22783519): `orvian_plus_monthly` 79,99 ₺ ve `orvian_plus_yearly` 599,99 ₺, ikisinde 14 gün ücretsiz deneme, İngilizce ve Türkçe ad, inceleme görseli ve notu.
3. ✔ RevenueCat: iki ürün, yetki **`veyora_plus`**, geçerli “offering” `default` ($rc_monthly, $rc_annual).
4. ✔ Uygulama anahtarı (31 Aralık'ta EAS'e eklendi) (uygulama içi güncellemeyle girer; RevenueCat › Apps & providers › Orvian (App Store) › Public API key):
```
npx eas-cli@latest env:create production --name EXPO_PUBLIC_REVENUECAT_IOS_KEY --value appl_XXXX --visibility plaintext
```
5. ✔ Sunucu (`server/api`): `REVENUECAT_V1_SECRET` ve `JOURNEY_STORE = "1"` yayında (31 Aralık). Sınır yalnız uygulamanın `X-Orvian-Limits: 1` başlığı gönderdiği, yani mağazanın o telefonda gerçekten plan sattığı durumda uygulanır (`plus.js` `canBuyOn`; bu kural kodda hazır, sunucuya henüz yayınlanmadı). İsteğe bağlı kalan: `REVENUECAT_WEBHOOK` (en az 16 karakter, kendin uydur). Yokken üyelik uygulama her açıldığında mağazadan sorulur.
6. ☐ RevenueCat › Webhooks: `https://orvian-api.burakhusta.workers.dev/v1/plus/webhook`, Authorization başlığı 5'teki `REVENUECAT_WEBHOOK` değeri.
7. ✔ Açıklamalarda Plus bölümü ve koşul bağlantısı, gizlilikte “Satın alma geçmişi”, inceleme notunda satın alma yolu (Profil › Ayarlar › Orvian Plus) var. ✔ Abonelikler sürüm 2.5 ile aynı gönderimde.

| | Ücretsiz | Orvian Plus |
|---|---|---|
| Harita, arama, rota, navigasyon, yol uyarıları, mesajlar, acil durum | Sınırsız | Sınırsız |
| Orvian'a sor | Haftada 10 | Sınırsız (kötüye kullanıma karşı günlük üst sınır var) |
| Yeni gezi planı | Ayda 2, aynı anda en çok 3 | Sınırsız |
| Sana özel gün planı, gezide otomatik doldurma | Yok | Var |
| En iyi kalkış saati | Haftada 3 | Sınırsız |
| Kaç Saatlik Yol?, Ortada Buluşalım | Haftada 3 | Sınırsız |
| Çevrimdışı bölge | 1 | Sınırsız |
| Sesli mesaj | 1 dk | 3 dk |
| Gezi dosyası, GPX, bütün kapak ve renkler, Plus rozeti, reklamsız | – | Var |

**AdMob.** admob.google.com › uygulama ve Banner birimi (sözleşme ve ödeme sende). Uygulama kimliği yeni derleme ister:
```
npx eas-cli@latest env:create production --name ADMOB_IOS_APP_ID --value ca-app-pub-XXXX~YYYY --visibility plaintext
npx eas-cli@latest env:create production --name EXPO_PUBLIC_ADMOB_BANNER_IOS --value ca-app-pub-XXXX/ZZZZ --visibility plaintext
```
(Android: `ADMOB_ANDROID_APP_ID`, `EXPO_PUBLIC_ADMOB_BANNER_ANDROID`, `AndroidManifest.xml › APPLICATION_ID`.) `app-ads.txt` satırını geliştirici sitesinin köküne koy. Gizlilik etiketlerine “Üçüncü taraf reklam” satırları eklenir.

**CarPlay.** Formu sen gönderirsin: https://developer.apple.com/contact/carplay/ · kategori *Navigation (turn-by-turn)* · Bundle ID `dev.evocorp.orvian`. Açıklama:
```
Orvian is a Türkiye-focused turn-by-turn navigation and discovery app built on OpenStreetMap data.
It provides voice guidance, lane and exit hints, speed limits, speed camera and traffic light alerts,
road reports and rerouting. We would like to show the active route, upcoming maneuver and ETA on
CarPlay using the CarPlay navigation templates (CPMapTemplate) with our own map rendering.
```
Onay gelince Identifiers › CarPlay Navigation yetkisini aç, `ORVIAN_CARPLAY_ENABLED=1` ile derle. Onaydan önce açma: derleme imzalanamaz.

## 8. Arapça mağaza sayfası

```
Orvian: اكتشف وسافر
خريطة تركيا ومساراتها وخططها
16 ألف مكان وخريطة خاصة بنا وملاحة صوتية في كل تركيا. خطط يومًا بيوم، وانضم إلى المجموعات، وهزّ هاتفك لتسأل Orvian.
إسطنبول,أنطاليا,كابادوكيا,طرابزون,سياحة,ملاحة,متحف,آثار,دليل,شاطئ,شلال,مسجد,طريق,عطلة,gps
```
```
اكتشف تركيا واعرف طريقك وخطط لرحلتك. يجمع Orvian الأماكن التاريخية والطبيعة والاتجاهات على خريطته الخاصة.

استكشف
• أكثر من 16 ألف مكان: مدن أثرية وقلاع ومتاحف ومساجد وشلالات وشواطئ وإطلالات
• شاهد ما حولك أو ابحث عن مدينة؛ الأماكن الأشهر تظهر أولًا
• أطباق كل ولاية والطقس والصور

الخريطة
• جبال ثلاثية الأبعاد ومظهر فاتح وداكن
• طبقات للفنادق ومسارات المشي والمأكولات التاريخية والمحلية
• نزّل منطقة وتصفح أماكنها من دون إنترنت

الملاحة
• مسارات بالسيارة وسيرًا وبالدراجة وعلى الدروب، مع بدائل ومحطات
• تجنّب الطرق الترابية وطرق الرسوم
• إرشاد صوتي بالعربية؛ تنبيهات حدود السرعة وكاميرات السرعة وإشارات المرور
• أضف سيارتك إلى المرآب: تراها على الخريطة وتحصل على تقدير لوقود المسار
• اعرف اتجاهك عبر الكاميرا أثناء المشي

رحلاتك
• خطة يومًا بيوم وبرنامج لليوم بلمسة واحدة
• رحلات ومصاريف مشتركة مع الأصدقاء
• جواز سفر لكل الولايات الـ81: ختم لكل مدينة تزورها
• إلى أين أصل، ولنلتقِ في المنتصف، والساعة الذهبية، وكتيّب العبارات وأدوات أخرى

اسأل Orvian
هزّ هاتفك أو اكتب أو تحدث: «ماذا أفعل في مانيسا في يوم واحد؟» الإجابات المكتوبة من الذكاء الاصطناعي وقد تخطئ؛ ولا يُرسل أي سؤال من دون إذنك.

المجتمع
أنشئ حسابًا (18 عامًا فأكثر) للمنشورات والمجموعات واللقاءات والأصدقاء والرسائل النصية والصوتية. يمكنك الإبلاغ عن أي محتوى وحظر الأشخاص.

الاستكشاف والخريطة والملاحة وخطط الرحلات تعمل من دون حساب. تغطي الخريطة والملاحة تركيا. تستخدم الملاحة موقعك حتى والشاشة مقفلة، وقد يستهلك الاستخدام الطويل البطارية أسرع. معلومات الطريق للمساعدة فقط: اتبع اللافتات دائمًا.

بيانات الخريطة © مساهمو OpenStreetMap.
الخصوصية: https://orvian-api.burakhusta.workers.dev/privacy
الشروط: https://orvian-api.burakhusta.workers.dev/terms
```
