# Orvian ortak sunucusu

Akış, arkadaşlar, fotoğraflar, paylaşım bağlantıları ve yol bildirimleri (kaza, çevirme, buzlanma…) için tek bir
Cloudflare Worker + D1 veritabanı. Ücretsiz planda çalışır. Uygulama tarafı: `src/services/social/`, `src/services/roadReports.ts`.

## Kurulum (bir kez)

```
cd server/api
npx wrangler login                                   # tarayıcıda Cloudflare girişi
npx wrangler d1 create orvian                        # çıkan database_id'yi wrangler.toml'a yaz
npx wrangler d1 execute orvian --remote --file schema.sql
npx wrangler secret put SALT                         # rastgele uzun bir metin (IP özetleri için)
npx wrangler deploy                                  # https://orvian-api.<hesap>.workers.dev
```

Adresi uygulamaya ver (EAS production ortamı) ve uygulama güncellemesi gönder:

```
npx eas-cli@latest env:create --environment production --name EXPO_PUBLIC_ORVIAN_API_URL --value https://orvian-api.<hesap>.workers.dev --visibility plaintext
```

## Yerel deneme

```
npx wrangler d1 execute orvian --local --file schema.sql
npx wrangler dev --local --port 8787
```

## Özel arkadaş mesajları

Yeni Worker sürümünden önce mevcut veritabanına `schema.sql` dosyasını yeniden uygula. Bu işlem mesaj tabloları ve dizinlerini `IF NOT EXISTS` ile ekler, önceki mesajları korur. Yerel denemede `npx wrangler d1 execute orvian --local --file schema.sql` kullan.

`GET /v1/messages` son sohbetleri, `GET /v1/messages/:id` tek bir arkadaşla mesajları döndürür. Mesajlar `before` veya `after` ile sayfalanır. `POST /v1/messages/:id` en fazla 1000 karakterlik `text` ve istemcinin ürettiği tekil `clientId` alır. Aynı kimlikle yapılan tekrar aynı mesajı döndürür.

`POST /v1/messages/:id/photo` isteği `clientId`, isteğe bağlı `text` ve `photo` alır. `photo` nesnesi `base64`, `mimeType: "image/jpeg"`, `width` ve `height` alanlarını taşır. Sınır 900.000 bayt, kenar başına 8192 piksel ve toplam 32 milyon pikseldir. Mesaj ve ek birlikte kaydedilir. Bağlantı hatasında aynı metin ve fotoğrafı aynı `clientId` ile tekrar gönderebilirsin.

Mesaj listeleri `photos=1` parametresiyle fotoğraflı satırlarda `photo: { width, height }` döndürür. Önceki istemciler fotoğrafın açıklamasını ya da "Fotoğraf" satırını görür. `GET /v1/messages/:id/:messageId/photo` ham JPEG döndürür. Sohbet ve fotoğraf erişimi oturum başlığı gerektirir ve arkadaşlık ile engelleme durumu her istekte doğrulanır. Fotoğraflar özel mesaj tablosuna bağlı ayrı tabloda tutulur ve hesap silinince mesajla birlikte temizlenir.

## Push bildirimleri (8 Aralık 2026)

Arkadaşlık isteği/kabulü, beğeni ve yorum olunca sunucu Expo Push API (`https://exp.host/--/api/v2/push/send`) ile
telefona bildirim gönderir (uygulama kapalıyken de). Uygulama cihazın Expo push anahtarını `POST /v1/push-tokens` ile
kaydeder; Ayarlar'da kapatınca ya da hesap silinince anahtar silinir. Expo `DeviceNotRegistered` dönerse anahtar düşer.

Canlıya alma (bir kez):

```
npx wrangler d1 execute orvian --remote --file schema.sql   # push_tokens tablosu (IF NOT EXISTS: eski tablolar korunur)
npx wrangler deploy
```

İsteğe bağlı: Expo hesabında "Enhanced push security" açılırsa erişim anahtarını sır olarak ver:
`npx wrangler secret put EXPO_ACCESS_TOKEN`.

Yerel deneme (gerçek Expo yerine sahte bir sunucuya): `.env` biçiminde bir dosyaya `EXPO_PUSH_URL=http://127.0.0.1:9911/`
yazıp `npx wrangler dev --local --port 8797 --env-file <dosya>`.

## Google ile giriş (8 Aralık 2026)

Uygulama Google ID token'ını `POST /v1/auth/google` ile gönderir. Worker imzayı Google'ın JWKS anahtarlarıyla
(`https://www.googleapis.com/oauth2/v3/certs`), `aud` alanını `GOOGLE_CLIENT_IDS` listesiyle, `iss` ve `exp` alanlarını
da ayrıca doğrular. Profil, Google hesap kimliğine (`sub`) bağlanır. Böylece uygulama silinip yeniden kurulsa ya da başka
cihazda Google ile girilse aynı profil geri gelir (yeni cihaza ek anahtar verilir, eski cihaz çıkış yapmaz).

Canlıya alma (bir kez):

```
npx wrangler d1 execute orvian --remote --file schema.sql   # identities + tokens tabloları (IF NOT EXISTS)
npx wrangler secret put GOOGLE_CLIENT_IDS                    # Web istemci kimliği,iOS istemci kimliği (virgülle)
npx wrangler deploy
```

`GOOGLE_CLIENT_IDS` gizli değildir, ama sır olarak vermek `wrangler.toml`'u değiştirmeden ayarlamayı kolaylaştırır.
Değişken yoksa uç 503 döner ve uygulama Google hesabını sunucuya bağlamadan eskisi gibi anonim profille devam eder.

## Orvian asistanı (21 Aralık 2026)

Yer kartındaki "Orvian'a sor": `POST /v1/ai/ask` (ayrıntı `ai.js`). Model Cloudflare Workers AI'da çalışır
(`[ai] binding = "AI"`, varsayılan `@cf/google/gemma-4-26b-a4b-it`, düşünme kapalı); anahtar ya da sır gerekmez,
uygulamaya hiçbir anahtar gitmez. Yalnız oturum açmış hesaplar sorar (kişi başına saatte 20, günde 60). Soru ve yanıt
saklanmaz; geçmişsiz aynı soru 7 gün Cloudflare önbelleğinde tutulur.

Ölçüm (21 Aralık 2026, yerel `wrangler dev` + gerçek Workers AI): yanıt 2–12 sn, soru başına ~4–8 neuron
(ücretsiz plan günde 10.000 neuron → kabaca 1.200+ soru/gün), önbellekten 65 ms.

Canlıya alma: yalnız `npx wrangler deploy` (yeni tablo yok). İsteğe bağlı değişkenler: `AI_MODEL` (başka bir Workers AI
modeli), `AI_DAILY_LIMIT` (bütün hesaplar için günlük soru üst sınırı; ücretsiz kotayı aşmamak için).
Yerel deneme: `npx wrangler dev` (`--local` DEĞİL: AI bağlaması uzakta çalışır, kota harcar). Test: `node server/api/ai.test.mjs`.

## Orvian Plus ve sesli soru (29 Aralık 2026)

- `plus.js`: üyelik yalnız RevenueCat'in sunucu cevabından yazılır (`plus_members.until`); `gift` elle verilen süre (ms). Mağaza bağlı değilken
  (`JOURNEY_STORE = "1"` ve `REVENUECAT_V1_SECRET` yoksa) hiçbir sınır uygulanmaz. Bildirim ucu `POST /v1/plus/webhook`, sırrı `REVENUECAT_WEBHOOK`.
  Kurulum sırası `docs/APP_STORE.md` §7, test `node server/api/plus.test.mjs`.
- `POST /v1/ai/voice`: ses kaydı Workers AI'da (`@cf/openai/whisper-large-v3-turbo`) yazıya çevrilir, saklanmaz.
- `messages.js`: çevrimiçi/son görülme ve okundu bilgisi karşılıklıdır (`chat_presence`): kapatan başkasınınkini de göremez.
- Canlıya almadan önce `schema.sql` yeniden uygulanır (yalnız `IF NOT EXISTS`), sonra `npx wrangler deploy`.

## Gizlilik

- Sunucuya giden: profil adı, kullanıcı adı, isteğe bağlı profil fotoğrafı ve biyografi; paylaşımlar (metin, fotoğraf,
  konum); özel arkadaş mesajları (metin ve isteğe bağlı fotoğraf); beğeni, yorum, arkadaşlık; yol bildirimleri (tür,
  konum, gidiş yönü, zaman).
- Son kullanım saati (`users.seen_at`, saatte en çok bir yazılır; kişi araması sırası), arkadaşlara görünen çevrimiçi/son görülme (`chat_presence`), mesajda okundu ve yazıyor bilgisi (`chat_state`).
- Kişi açarsa (`visits.js`, `visit_shares`): gezdiği iller, herkeste aynı kimliği olan yerler ve ziyaret ayı; yalnız kendisi de paylaşan arkadaşları görür, kapatınca silinir. Test `node server/api/visits.test.mjs`.
- Bildirimler açıksa: cihazın Expo push anahtarı (yalnız bildirim göndermek için; kapatınca silinir).
- Google ile girildiyse: Google hesap kimliği (`sub`). Google ID token yalnız doğrulama için gelir, saklanmaz.
- E-posta hesabında: e-posta adresi ve şifrenin tuzlu özeti. Apple ile girildiyse Apple hesap kimliği.
- Gitmeyen: düz metin şifre, doğum tarihi, reklam kimliği. Hesap uygulamadan silinince sunucudaki her şey silinir.
- IP adresi yalnız kötüye kullanım sınırı için tuzlu SHA-256 özeti olarak kısa süre tutulur.
- Gizlilik politikasının kaynağı `src/data/legal.ts` ve `src/data/legalEn.ts`; web sayfaları (`legalPages.js`) `scripts/build-legal-pages.mjs` ile üretilir. `legal/privacy.html` eski sürüm, kullanılmıyor.
