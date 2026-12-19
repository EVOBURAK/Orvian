# Orvian · App Store'a gönderme kontrol listesi

Son güncelleme: 17 Aralık 2026. Kaynak: App Review Guidelines (16 Ekim 2026 sürümü) ve Apple geliştirici duyuruları.
Kodda yapılanlar en altta. Aşağıdaki adımları sırayla yap; ☐ olanlar senin (Apple/Cloudflare hesabı gerektirir).

---

## 1. Sunucu (Cloudflare)

☐ **Sunucuyu yayınla** (`server/api` içinde `npx wrangler deploy`). Yeni gelenler:
`/gizlilik`, `/kosullar`, `/kvkk`, `/destek` sayfaları, Apple izni geri alma ucu, inceleme hesabı.

☐ **İnceleme hesabı sırları.** Apple'ın inceleme ekibi e-posta kutuna giremez, bu yüzden bu tek hesapta kod e-postayla gitmez,
sabit kod geçer:
```
npx wrangler secret put REVIEW_EMAIL     # ör. appreview@evocorp.dev
npx wrangler secret put REVIEW_CODE      # 6 haneli, tahmin edilmesi zor bir sayı
```
Sonra uygulamadan bu e-postayla **Kayıt ol**, kod ekranında REVIEW_CODE'u gir, kullanıcı adını seç, 1–2 örnek gönderi paylaş.
İnceleme bitince sırları silebilirsin (`npx wrangler secret delete REVIEW_CODE`).

☐ **Apple izni geri alma sırları** (hesap silinirken "Apple ile giriş" izni Apple'da da kaldırılır; Apple TN3194):
1. developer.apple.com › Certificates, IDs & Profiles › **Keys** › “+” › *Sign in with Apple* işaretle › Configure › Primary App ID: `dev.evocorp.orvian` › kaydet.
2. `.p8` dosyasını indir (yalnızca bir kez inebilir), Key ID'yi not et. Team ID sağ üstte.
3. ```
   npx wrangler secret put APPLE_TEAM_ID
   npx wrangler secret put APPLE_KEY_ID
   npx wrangler secret put APPLE_PRIVATE_KEY   # .p8 dosyasının tüm içeriğini yapıştır
   ```
Sırlar yoksa hesap yine silinir (uç 501 döner); ama Apple 5.1.1(v) için geri almayı bekler.

## 2. Yeni iOS derlemesi

Bu değişiklikler **native** (izin metinleri, gizlilik bildirimi, iPad kapalı): OTA ile gitmez.
```
npx eas-cli@latest build -p ios --profile production --auto-submit
```
- Nisan 2026'dan beri Xcode 26 / iOS 26 SDK zorunlu: EAS'in SDK 58 imajı bunu sağlıyor.
- `ITSAppUsesNonExemptEncryption = false` ayarlı: şifreleme (ihracat) sorusu çıkmaz.

## 3. App Store Connect

### Uygulama bilgileri
| Alan | Değer |
|---|---|
| Ad | Orvian |
| Alt başlık (≤30) | Explore, Navigate & Discover · TR: Keşfet, yol bul, paylaş |
| Birincil kategori | Navigasyon · İkincil: Seyahat |
| Gizlilik Politikası URL | https://orvian-api.burakhusta.workers.dev/gizlilik |
| Destek URL | https://orvian-api.burakhusta.workers.dev/destek |
| Telif | © 2026 Evo Corp |
| İçerik hakları | Evet, üçüncü taraf içerik var ve kullanma hakkımız var (OpenStreetMap ODbL, Wikidata CC0, Wikipedia CC BY-SA). |

Açıklamanın sonuna ekle (abonelik olduğu için Apple ister):
```
Kullanım Koşulları (EULA): https://www.apple.com/legal/internet-services/itunes/dev/stdeula/
Gizlilik Politikası: https://orvian-api.burakhusta.workers.dev/gizlilik
```

### Yaş derecelendirmesi (yeni anket)
- Kullanıcı içeriği: **Evet** · Mesajlaşma/sohbet: **Evet** · Sosyal medya özellikleri: **Evet**
- Konum paylaşımı: **Evet** (gönderiye konum eklenebiliyor) · Flört: Hayır · Reklam: **Evet** (gerçek AdMob birimi girildiyse; Keşfet'te banner, Plus'ta kapalı)
- Şiddet, cinsellik, kumar, alkol vb.: **Hiç**
- Beklenen sonuç **13+** (Kullanım Koşulları da 13 yaş diyor).

### App Privacy (gizlilik etiketleri)
Takip (tracking): **Hayır** (reklamlar kişiselleştirilmemiş istenir, IDFA/ATT yok). Aşağıdakiler "Kullanıcıya bağlı", amaç **Uygulama işlevi**.
Gerçek AdMob açıldıysa ayrıca, "Kullanıcıya bağlı değil", amaç **Üçüncü taraf reklam**: Tanımlayıcılar › Cihaz kimliği, Kullanım verisi › Ürün etkileşimi ve Reklam verisi, Tanılama › Performans verisi, Konum › Yaklaşık konum (IP'den).

| Apple türü | Orvian'da ne |
|---|---|
| İletişim bilgisi › Ad | profil adı |
| İletişim bilgisi › E-posta | e-posta hesabı, kodlar |
| Konum › Kesin konum | gönderi/yol bildirimi konumu, bulut yedeğindeki geziler |
| Kullanıcı içeriği › Fotoğraflar | gönderi, mesaj, profil fotoğrafı |
| Kullanıcı içeriği › E-posta veya kısa mesajlar | uygulama içi mesajlar |
| Kullanıcı içeriği › Diğer kullanıcı içeriği | gönderi, yorum, gezi, notlar |
| Tanımlayıcılar › Kullanıcı kimliği | hesap kimliği |
| Satın almalar › Satın alma geçmişi | Orvian Plus (RevenueCat) |

Uygulamadaki `privacyManifests` (app.json) bu tabloyla aynı; birini değiştirirsen diğerini de değiştir.

### Fiyat ve bulunabilirlik
- AB ülkelerinde yayınlanacaksa **DSA tüccar (trader) durumu** gerekir (tüccarsan adres/telefon mağazada herkese görünür).
  İstemiyorsan ilk sürümde AB ülkelerini kapat.

### Orvian Plus aboneliği
- Abonelik grubu, Türkçe görünen ad/açıklama, fiyat, **inceleme ekran görüntüsü** (uygulamadaki Plus sayfası).
- Aboneliği ilk sürümle **birlikte** incelemeye gönder (“In-App Purchases and Subscriptions” bölümünden sürüme ekle).
- Plus sayfasında fiyat, dönem, otomatik yenileme metni, Kullanım Koşulları/Gizlilik bağlantıları ve “Satın alımları geri yükle” var.

### Ekran görüntüleri
- Yalnız iPhone (iPad desteği kapatıldı): **6,9"** set zorunlu (1320×2868 veya 1290×2796), 3–10 adet.
- Uygulamada olmayan bir şey gösterme, fiyat/indirim yazma (yeni 2.3.14).

### App Review Information › Notlar (İngilizce yapıştır)
```
Demo account (email sign-in):
  Email: <REVIEW_EMAIL>   Password: <şifre>
  When the app asks for a 6-digit email code, enter: <REVIEW_CODE>
  (This review account does not receive email; the fixed code works only for it.)
Sign in with Apple also works.

What the app does: Orvian is a Turkey-focused discovery and turn-by-turn navigation app
(map data © OpenStreetMap contributors). Community features: feed, friends, direct messages.

Permissions:
- Location (When In Use): map, nearby places, routes. Background location (UIBackgroundModes=location)
  is used ONLY while turn-by-turn navigation is active, so directions keep updating with the screen
  locked; the blue location indicator is shown. Try: Map tab > search a place > Route > Start.
- Camera + Motion: only in the walking AR view (start a walking route, then tap the AR button on the navigation screen). Nothing is recorded or uploaded.
- Photos: only when the user picks a photo for a post, message or profile.
- Notifications: asked in context (first friend request), optional.

User-generated content (Guideline 1.2): profanity filter before posting, report and block on every
post/comment/profile/message, reported content is auto-hidden after multiple reports and reviewed
within 24 hours, Terms of Use with zero tolerance accepted at sign-up, contact: iletisim@evocorp.dev.

Account deletion: Profile > Settings > Account and profile > Delete account (deletes the server profile,
posts, messages and backup; for Sign in with Apple accounts the Apple token is revoked).

Subscription: Orvian Plus (auto-renewable): Profile tab > "Gezgin araçları" > Orvian Plus; Restore Purchases on the same screen.

No hidden or remotely enabled features. JS updates are delivered with expo-updates and only contain bug fixes
and changes within the reviewed functionality.
```

## 3a. Reklam (AdMob)
☐ admob.google.com › hesap (sözleşmeleri sen kabul edersin, ödeme bilgisi de sende) › Uygulamalar › Uygulama ekle (iOS ve Android ayrı) › Reklam birimi › **Banner**.
☐ Kimlikleri EAS `production` ortamına gir (gizli değil, ama `.env`'e değil EAS'e):
```
npx eas-cli@latest env:create production --name ADMOB_IOS_APP_ID --value ca-app-pub-XXXX~YYYY --visibility plaintext
npx eas-cli@latest env:create production --name EXPO_PUBLIC_ADMOB_BANNER_IOS --value ca-app-pub-XXXX/ZZZZ --visibility plaintext
```
(Android için `ADMOB_ANDROID_APP_ID`, `EXPO_PUBLIC_ADMOB_BANNER_ANDROID`; ayrıca `android/app/src/main/AndroidManifest.xml` › `APPLICATION_ID`.)
☐ `app-ads.txt`: AdMob'un verdiği satırı geliştirici web sitesinin köküne koy (App Store'daki "Geliştirici web sitesi" ile aynı alan adı).
- Uygulama kimliği yeni derleme ister; reklam birimi kimliği OTA ile de değişir. Kimlik girilmezse yayında reklam alanı hiç açılmaz.

## 3b. CarPlay yetkisi (Apple onayı gerekir)
☐ https://developer.apple.com/contact/carplay/ formunu **sen** gönder (Apple hesabınla, adın/şirketinle). Önerilen metin:
- Kategori: **Navigation (turn-by-turn)**
- Açıklama (İngilizce):
  "Orvian is a Turkey-focused turn-by-turn navigation and discovery app built on OpenStreetMap data.
  It provides voice guidance, lane and exit hints, speed limits, speed camera and traffic light alerts,
  road reports and rerouting. We would like to show the active route, upcoming maneuver and ETA on
  CarPlay using the CarPlay navigation templates (CPMapTemplate) with our own map rendering."
- Bundle ID: `dev.evocorp.orvian`
☐ Onay gelince: developer.apple.com › Identifiers › `dev.evocorp.orvian` › **CarPlay Navigation** yetkisini aç, profili yenile;
EAS'te `ORVIAN_CARPLAY_ENABLED=1` ile yeni derleme. Onay gelmeden bu değişkeni açma: derleme imzalanamaz.

## 4. KVKK (hukuki; avukata/muhasebeciye teyit ettir)
- ☐ **Ticaret unvanı ve açık adres:** `src/data/legal.ts` › `legalEntity`, `legalAddress`. Aydınlatma metninde veri sorumlusunun kimliği zorunlu.
- ☐ **Yurt dışı aktarım (KVKK md. 9, 2024 değişikliği):** Cloudflare, Expo, Apple/Google, RevenueCat, Resend yurt dışında.
  Yeterlilik kararı yoksa Kurul'un **standart sözleşmesi** imzalanıp 5 iş günü içinde Kurum'a bildirilmeli.
  Açık rıza yalnız arızi (ara sıra) aktarımlar için geçerli, düzenli aktarıma dayanak olmaz.
- ☐ **VERBİS:** küçük işletmeler çoğunlukla muaf; durumunu teyit ettir.
- Aydınlatma metni bilerek onay kutusuna bağlanmadı: aydınlatma bilgilendirmedir, açık rıza değildir (Kurul ikisinin karıştırılmasını istemiyor).

## 5. Bilinen ret riskleri
- **Hesap zorunlu (5.1.1(v)):** “Hesap gerektirmeyen özellikleri girişsiz kullandır.” Harita ve rota hesapsız da çalışabilir.
  İnceleme notunda topluluk/yedek/paylaşım özelliklerinin hesaba bağlı olduğu yazıyor; reddedilirse **misafir modu** gerekir.
- **2.5.19 gizli özellik:** uzaktan açılan özellik yok. İncelemeden sonra OTA ile yeni özellik ekleme (yalnız düzeltme).
- **Arka plan konumu (2.5.4):** yalnız navigasyonda; inceleme notunda nasıl deneneceği yazıyor.

---

## Kodda yapılanlar (17 Aralık 2026)
- Kayıt formunda **KVKK Aydınlatma Metni** (onay kutusundan ayrı bilgilendirme satırı); giriş ekranı ve Ayarlar › Hakkında'da bağlantı.
  Onay kutusu artık yalnız Kullanım Koşulları için.
- `src/data/legal.ts`: yeni `kvkk` belgesi; koşullarda sıfır tolerans + 24 saatte inceleme (1.2).
- Herkese açık sayfalar: `/gizlilik`, `/kosullar`, `/kvkk`, `/destek` (+ `/privacy`, `/terms`, `/support`), `scripts/build-legal-pages.mjs` ile `legal.ts`'den üretilir.
- Hesap silinirken Apple izni geri alınır (`/v1/auth/apple/revoke`, `AuthContext.revokeAppleAccess`).
- İnceleme hesabı (`REVIEW_EMAIL`/`REVIEW_CODE`).
- `app.json`: İngilizce/genel izin metinleri Türkçeleşti (her zaman konum, tam doğruluk, Face ID), fotoğraf kaydetme izni
  (paylaş › “Görseli kaydet” çökmesin), gizlilik bildirimi (`privacyManifests`), iPad desteği kapalı (uygulama dikey tasarımlı; iPad'de yataya dönüyordu).
- Test: `node server/api/appstore.test.mjs`.
