# iPhone’da arka plan navigasyonu ve Dinamik Ada

iPhone’da uygulama açıkken rota navigasyonunu başlat. Veroya, yalnızca bu yolculuk süresince Core Location’dan arka planda konum alır. Aynı navigasyon oturumu bu ölçümlerle ilerler ve manevra, mesafe ile tahmini varış ActivityKit üzerinden güncellenir. Konum iznini **Uygulamayı Kullanırken** ver. iOS arka planda konum kullanıldığını gösterir.

Konum güncellemeleri kesilirse canlı etkinlik eski manevranın yerine **GPS bekleniyor** gösterir. Yolculuk bittiğinde arka plan konumu kapanır. Varış bildirimi kilit ekranında yaklaşık bir dakika kalabilir. Uygulama iOS görev değiştiricisinden kapatılırsa veya sistem süreci sonlandırırsa açık yolculuk devam etmez.

## Yerel derleme ve imza

- Ana uygulamanın `Info.plist` dosyasında `UIBackgroundModes` içinde `location`, konum kullanım açıklaması ve `NSSupportsLiveActivities` etkin olmalı. `app.json` bunları Expo yapılandırmasına ekler.
- `@bacons/apple-targets`, `targets/navigation-activity` klasöründen ayrı WidgetKit hedefini üretir. Yerel konum ve ActivityKit köprüsü `modules/veyora-live-activity` içinden otomatik bağlanır. İki hedefteki `VeyoraNavigationAttributes.swift` alanlarını eş tut.
- iPhone’a kurulacak `.ipa` dosyasında uygulamanın `PlugIns` dizininde WidgetKit `.appex` bulunmalı. Doğrudan imzalı dağıtımda ana uygulama ve uzantı aynı Apple ekibiyle, ayrı App ID ve uygun profillerle imzalanır. AltStore ile kurulumda uzantıları koru ve uzantı için kullanılabilir bir App ID bulunduğunu doğrula. [AltStore App IDs](https://github.com/altstoreio/FAQ/blob/main/altstore-world/app-ids.md)
- Canlı etkinlik ve yerel arka plan köprüsü için yeni bir iOS uygulama derlemesi gerekir. Expo Go veya JavaScript güncellemesi, yüklenmiş uygulamaya bu yerel bileşenleri ekleyemez. Dinamik Ada olmayan desteklenen iPhone’larda canlı etkinlik kilit ekranında görünür.

## Ana ekran ve kilit ekranı widget'ları (30 Aralık 2026)

Aynı uzantıda üç widget daha var: **Gezi ve günün yeri**, **Gezdiğin iller**, **Kısayollar** (`HomeWidgets.swift`). Android karşılığı `modules/orvian-widget/android`.

- Uygulama 30 günlük bir özet yazar (`src/services/homeWidget.ts`, `components/widget/WidgetSync.tsx`); widget ağa hiç çıkmaz, konum istemez. Geri sayım önceden yazıldığından uygulama açılmasa da ilerler. Çıkış yapılınca özet silinir.
- iPhone'da özet, App Group yerine ortak anahtarlıkta durur (`<ekip>.dev.evocorp.orvian.widget`): anahtarlık grubu, Apple hesabında ayrıca kayıt ve yeni profil istemez. Yetki hem `app.json`'da hem `expo-target.config.js`'te yazılı olmalı.
- Görseller, il sınırları ve seçim listesindeki metinler (12 dil) tek yerden üretilir: `PYTHONUTF8=1 python scripts/build-widget.py`. Üretilen dosyaları elle değiştirme.
- Android'de widget düzeninde düz `<View>` kullanılamaz ("Can't load widget"); boşluk için `<FrameLayout>`.
- Denetim: `node --experimental-strip-types scripts/test-widget.mjs`.

## iPhone doğrulaması

1. Uygulamanın konum erişimini ve Canlı Etkinlikler ayarını aç. Bir rota hesapla ve adım adım navigasyonu başlat.
2. Ana ekrana dön, Dinamik Ada’yı aç ve ardından telefonu kilitle. Pozisyon ilerlerken sıradaki manevranın ve kalan mesafenin değiştiğini doğrula. Uygulama tekrar açıldığında aynı yolculuk sürmeli.
3. Konum güncellemesi kesildiğinde eski dönüşün yerine GPS durumu görünmeli. Konum geri geldiğinde manevra bilgisi dönmeli.
4. Rotayı durdurunca etkinlik kapanmalı. Hedefe ulaşınca kısa süreli varış durumu görünmeli ve arka plan konum göstergesi kapanmalı.

[Apple Core Location arka plan konumu](https://developer.apple.com/documentation/corelocation/cllocationmanager/allowsbackgroundlocationupdates) · [Apple ActivityKit](https://developer.apple.com/documentation/activitykit/activity)
