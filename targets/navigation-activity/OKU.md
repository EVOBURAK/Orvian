# Dinamik Ada / kilit ekranı navigasyonu (iOS Live Activity)

Hazırlandı: 1 Aralık 2026. **Expo Go'da çalışmaz**; kod orada sessizce kapalıdır (uygulama bozulmaz).
Telefonda görmek için uygulamanın kendi derlemesi gerekir.

## Parçalar

| Parça | Yer | Görev |
|---|---|---|
| JS köprüsü | `src/services/liveActivity.ts` | Navigasyon ekranı (`NavigationHUD`) açılınca başlatır, ilerledikçe günceller (görünen bir şey değişince, en sık 1,5 sn), kapanınca bitirir. Manevra → SF Symbols oku. |
| Yerel modül | `modules/veyora-live-activity/` | Expo yerel modülü (otomatik bağlanır): ActivityKit `start / update / end`. |
| Görünüm | `targets/navigation-activity/` | SwiftUI: Dinamik Ada (kompakt, minimal, genişletilmiş) + kilit ekranı. |
| İzin | `app.json` → `ios.infoPlist.NSSupportsLiveActivities: true` | Eklendi. |

`VeyoraNavigationAttributes.swift` iki yerde var (modül ve widget). **İkisi birebir aynı kalmalı.**

## Derlemeden önce yapılacaklar

1. Widget hedefini Xcode projesine ekleyen eklentiyi kur ve `app.json` → `expo.plugins` listesine ekle:
   ```
   npx expo install @bacons/apple-targets
   ```
   ```json
   "plugins": [ ..., "@bacons/apple-targets" ]
   ```
   (Eklenti kurulmadan `plugins`'e yazılırsa Expo açılırken hata verebilir; bu yüzden henüz eklenmedi.)
2. `app.json` → `expo.ios.appleTeamId`: Apple Developer hesabındaki Team ID (10 karakter).
3. EAS ile geliştirme derlemesi (Mac gerekmez, Apple Developer Program üyeliği gerekir — 99 $/yıl):
   ```
   npx eas-cli build --profile development --platform ios
   ```
4. iPhone'da: Ayarlar → Veyora → Canlı Etkinlikler açık olmalı.

## Bilinen sınır

Güncellemeler uygulamanın içinden gelir (push yok). Uygulama arka planda askıya alınırsa ada son durumda kalır;
2 dakika güncellenmeyen içerik iOS'ta "bayat" görünür. Arka planda da canlı kalması için navigasyon sırasında
arka plan konumu (`UIBackgroundModes: location` + "Her zaman" izni) gerekir — bu ayrı bir karar.
