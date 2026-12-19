# Orvian gezi özellikleri

## Test ortamı

Mobil uygulama için Expo Go yerine Google Mobile Ads ve Expo Video içeren bir geliştirme derlemesi kullanın. Keşfet yalnızca Google örnek uygulama kimliklerini ve TestIds.BANNER alanını kullanır. Google reklamı sürüş sırasında istenmez. Orvian Plus ayrıca uygulamanın kendi reklamlarını ve sponsor sesini kapatır.

Yeni bir D1 veritabanında schema.sql dosyasını uygulayın. Mevcut veritabanına yalnızca journey.sql eklenir. İki betik de tekrar çalıştırılabilir. Önce veritabanını, sonra Worker kodunu ve en son mobil uygulamayı güncelleyin. Worker için test ortamına ayrı bir DB bağlayın. EXPO_PUBLIC_ORVIAN_API_URL mobil uygulamanın hangi Worker'a bağlanacağını belirler.

JOURNEY_TEST=1 yalnızca izole test sunucusunda kullanılmalıdır. Ücretli rotalarda deneme erişimi verir. Bu erişim üretim modunda geçerli olmaz. Bu ayar yapay zekâ üyelik kontrolünü de test için açar. Mobil uygulamada mağaza yapılandırılmamışsa Plus araçlarının önizlemesi yalnızca geliştirme derlemesinde açılır.

## Bağlantılar

- Konum paylaşımı yalnızca onaylı bir arkadaşa, paylaşım ekranı açıkken yapılır. Yeni konum en geç 90 saniyede görünümden düşer. Sunucu oturumu 15 dakika içinde sonlandırır. Eski satırları silmek için mevcut zamanlanmış Worker görevi çalışmalıdır.
- Bir geziye ait masraflar mevcut trip_members tablosundan yetkilendirilir. Paylaşımsız defter cihazda kalır. Kişi başına eşit bölünür. Misafir ayrılırsa masraf kaydı olan eski üye hesapta görünür.
- Videolar için istemci 30 saniye ve 4,2 MB sınırı uygular. Worker dosya başlığını ve boyutu kontrol eder, veriyi D1'de parçalar halinde saklar. Zaman doğrulaması, dönüştürme ve geniş ölçekli video dağıtımı için medya işleme hizmeti gerekir. Şikâyet eşiği üç farklı hesaptır.
- Python yönetim panelindeki Meydan sekmesi rehber, işletme, kupon, etkinlik ve rota kayıtlarını denetler. İşletme onayı ve sponsorlu yayın operatör işlemleridir. Rezervasyon bağlantılarına sub_id eklenir. Yalnızca bu parametreyi destekleyen onaylı ortakları ekleyin. Komisyon sekmesinde ortağın bildirdiği tutarı kuruş olarak girin. Her kullanıcı ve teklif için ilk teyit kaydedilir. Ödeme veya para transferi yapılmaz.
- Workers AI için AI bağlaması gerekir. JOURNEY_MODEL ile modeli seçebilirsiniz. Yalnızca kullanıcı soru girerse şehir, durak isimleri ve soru işlenir. Model yoksa cihazdaki gün planlayıcısı çalışır.
- Orvian Plus için mobil RevenueCat anahtarları EXPO_PUBLIC_REVENUECAT_IOS_KEY ve EXPO_PUBLIC_REVENUECAT_ANDROID_KEY ile tanımlanır. Üyelik hakkı veyora_plus. Mağaza entegrasyonunda JOURNEY_STORE=1, özel Worker sırrı REVENUECAT_V1_SECRET ve test modunun kapalı olması gerekir. Ücretli rotalar için ürün adı orvian_route_<kart kimliği> biçimindedir. Her mağazada tek seferlik, tüketilmeyen ürün tanımlanmalıdır. Müşteri anahtarı sunucu tarafından rastgele atanır. Yetki kontrolü RevenueCat API üzerinden yapılır. Geliştirici denemeleri gerçek alım sayılmaz. İçerik sahibine ödeme ve iade mutabakatı ayrı süreçlerdir.
- CarPlay özellik anahtarı ORVIAN_CARPLAY_ENABLED=1 yalnızca Apple harita yetkisi olan iOS hedefinde açılır. Apple onayı ve Xcode üzerinde gerçek bir imzalı derleme gerekir. Telefonun başlattığı sürüşün güzergâhı ve sıradaki manevra araç ekranına taşınır.

## Denetim

Node 24 ile proje kökünden çalıştırın.

```sh
npx tsc --noEmit
npm run test:routing
node scripts/test-journey.mjs
node server/api/journey.test.mjs
node server/api/trips.test.mjs
node server/api/moderation.test.mjs
node server/api/security.test.mjs
```

Sunucu testleri bellekte SQLite ve uydurma hesaplar kullanır. Canlı veritabanına bağlanmaz.
