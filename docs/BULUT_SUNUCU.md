# Orvian · Bulut sunucu yolu

Son güncelleme: 28 Aralık 2026. Makine fiyatları 28 Aralık'ta sağlayıcıların kendi sayfasından okundu (1 € = 55,27 ₺); almadan önce sağlayıcının sayfasından doğrula.

## Kısa yanıt

Orvian'ın sunucusu zaten bulutta (Cloudflare). Taşımaya gerek yok, iki ekleme yeter:

1. **Yayından önce: Cloudflare Workers Paid**, ayda 5 $. Hesaplar, Akış, mesajlar, yedek ve yapay zekâ burada kalır.
2. **İlk haftalarda: kendi harita sunucun**, 16 GB bellekli tek bir makine, ayda yaklaşık 17 €. Önerim Netcup VPS Lite 3 (Almanya). Arama ve rota buraya geçer.

Toplam ayda yaklaşık 21 €. Kullanıcı artınca önce ikinci makine eklenir, uygulama değişmez.

## Bugün ne nerede çalışıyor

| Parça | Nerede | Yayında ne olur |
|---|---|---|
| Hesap, Akış, mesaj, yedek | Cloudflare Workers + D1, ücretsiz plan | Günde 100.000 istek sınırı var |
| Anlar videoları, fotoğraflar | Aynı veritabanı | **En dar boğaz.** Sınır 500 MB, 45 MB'ı dolu. En uzun video (24 MB) veritabanında 32 MB tutuyor: yaklaşık 14 uzun videoda dolar |
| Orvian'a sor | Cloudflare Workers AI | Günde 10.000 birim ücretsiz; soru başına ~25 birimden yaklaşık 400 soru (tahmin) |
| Harita görüntüsü | OpenFreeMap | Ticari kullanım serbest, sınır yok. Kalabilir |
| Yer ve adres araması | Photon, Nominatim (gönüllü sunucular) | Yayındaki uygulama için değiller: Photon “çok seyrek arama”, Nominatim bütün uygulama için saniyede 1 istek diyor |
| Rota | FOSSGIS OSRM, Valhalla | Saniyede en çok 1 istek, yoğun kullanım yasak |
| Canlı yer verisi | Overpass (Avrupa aynası) | Garanti yok; gömülü 16 bin yer internetsiz çalışır |

## 1. aşama · Cloudflare (yayından önce)

Sen:
1. dash.cloudflare.com › Workers & Pages › Plans › **Workers Paid** (5 $/ay). Kartı sen girersin.
2. Aynı panelde **R2** aboneliğini aç. 10 GB ücretsiz.
3. İstersen alan adı bağla: Workers › `orvian-api` › Domains & Routes › `api.evocorp.dev`.

Ben:
1. Videoları ve fotoğrafları veritabanından R2'ye taşırım (kod + yayın).
2. Yeni adresi uygulamaya verip güncelleme gönderirim.

Kazancı: istek sınırı kalkar (10 milyon dahil, sonrası milyon başına 0,30 $), veritabanı 500 MB'tan 10 GB'a çıkar, R2'den video izletmek için trafik ücreti ödenmez. Yapay zekâ kotayı aşınca 1.000 birim 0,011 $: günde 1.000 soru ayda yaklaşık 5 $ (tahmin).

## 2. aşama · Harita sunucusu (ilk haftalarda)

**Ne alacaksın:** Ubuntu 24.04, x86, 16 GB bellek, en az 160 GB SSD, 4 ve üzeri çekirdek.

| Sağlayıcı | Makine | Aylık | Not |
|---|---|---|---|
| **Netcup** (Almanya) | VPS Lite 3: 8 paylaşımlı çekirdek, 16 GB, 320 GB SSD | 16,66 € (KDV dahil, 2 ay sözleşme) | Önerim |
| Contabo (Almanya) | Cloud VPS 8: 24 GB, 300 GB SSD | 15,24 € (uzun dönem) / 18,60 € | Netcup olmazsa bu; Türkiye vergisiyle satıyor |
| Netcup, ayrılmış çekirdek | Root Server RS 2000: 8 çekirdek, 16 GB, 256 GB | 40,70 € (12 ay) / 46,81 € | Gerçek "VDS"; şimdilik gereksiz |
| Türkiye: NETHosting VDS-5 | 8 çekirdek (eski kuşak), 16 GB, 250 GB | 999 ₺ | Avukat verinin Türkiye'de kalmasını isterse |
| Türkiye: VDSTürkiye TR8 / TR9 | 16 GB, 110 GB / 24 GB, 150 GB | 926 ₺ / 1.286 ₺ (+ KDV) | TR8'in diski dar |
| AWS Lightsail | 4 çekirdek, 16 GB, 320 GB | 84 $ | Aynı iş 5–6 kat pahalı; şimdilik gereksiz |

Hetzner'in ucuz 16 GB modelleri 28 Aralık'ta satışta değildi. Netcup yeni müşteriden kimlik doğrulaması ya da ön ödeme isteyebilir; Türkiye'den üyelik kabul ettiğini teyit edemedim, kabul etmezse Contabo.

**VPS mi, VDS mi?** VPS. Farkı işlemci: VPS'te çekirdekler başka müşterilerle paylaşılır, VDS'te sana ayrılır ve fiyat iki üç katına çıkar. Harita sunucusunu belirleyen bellek ve disk olduğu için başta paylaşımlı çekirdek yeter. Rota cevapları yoğun saatte yavaşlarsa ayrılmış çekirdeğe geçilir, kurulum aynı kalır. Türkiye'deki firmaların çoğunda "VDS" yalnız ürün adıdır; bakacağın şeyler: KVM, root erişimi, 16 GB bellek, en az 160 GB SSD, Ubuntu 24.04.

**Sıra:**
1. Sen hesabı açar, makineyi alırsın (sözleşme ve ödeme sende). İşletim sistemi: Ubuntu 24.04.
2. Bana makinenin IP adresini ver. Bağlantı anahtarını bilgisayarında üretirim; şifre paylaşmana gerek kalmaz, açık anahtarı panele sen yapıştırırsın.
3. Ben kurarım: OSRM ve Valhalla (rota), Photon (arama), Overpass (yer verisi), HTTPS, güvenlik duvarı, haftalık harita güncellemesi, durum izleme. Türkiye haritası 628 MB. Hepsinin 16 GB'a sığmasını bekliyorum, kurulumda ölçerim.
4. Eski ve yeni sunucuyu aynı 60 yolculukla karşılaştırırım; sonuç aynıysa uygulama geçer.
5. Geçiş tek uygulama içi güncelleme. Bir sorun olursa eski adreslere yine tek güncellemeyle dönülür.

Uygulama hazır, yalnız şu adresler değişecek (EAS `production` ortamı):
```
EXPO_PUBLIC_OSRM_URL       https://harita.…/osrm      (altında routed-car, routed-bike, routed-foot)
EXPO_PUBLIC_VALHALLA_URL   https://harita.…/valhalla/route
EXPO_PUBLIC_PHOTON_URL     https://harita.…/photon/api/
EXPO_PUBLIC_OVERPASS_URL   https://harita.…/overpass/api/interpreter
```

## KVKK ve sunucunun yeri
- Verinin Türkiye'de tutulmasını zorunlu kılan bir kural bulamadım; avukata teyit ettir.
- Yurt dışındaki sunucu **yurt dışına aktarım** sayılır: sağlayıcıyla Kurul'un standart sözleşmesi imzalanır, 5 iş günü içinde bildirilir. Bu, Cloudflare için bugün de geçerli.
- Harita sunucusuna hesap bilgisi gitmez; arama metni, koordinat ve IP adresi gider. Kayıt tutma süresini kurulumda en aza indiririm.

## Kaynaklar
- Cloudflare: [Workers fiyatı](https://developers.cloudflare.com/workers/platform/pricing/), [Workers sınırları](https://developers.cloudflare.com/workers/platform/limits/), [D1 sınırları](https://developers.cloudflare.com/d1/platform/limits/), [R2 fiyatı](https://developers.cloudflare.com/r2/pricing/) (GB başına 0,015 $; 1 Ocak 2027'den itibaren 0,0185 $), [Workers AI fiyatı](https://developers.cloudflare.com/workers-ai/platform/pricing/)
- Harita servislerinin kuralları: [Photon](https://photon.komoot.io/), [Nominatim](https://operations.osmfoundation.org/policies/nominatim/), [FOSSGIS rota](https://routing.openstreetmap.de/about.html), [Overpass aynası](https://ovp.dresel.systems/faq.html), [OpenFreeMap](https://openfreemap.org/tos/)
- Türkiye haritası: [Geofabrik](https://download.geofabrik.de/europe/turkey.html)
- Makine fiyatları: [Netcup VPS Lite](https://www.netcup.com/en/server/vps-lite), [Netcup Root Server](https://www.netcup.com/en/server/root-server), [Contabo](https://contabo.com/en/vps/), [Hetzner](https://www.hetzner.com/cloud/cost-optimized), [NETHosting](https://www.nethosting.com.tr/kategori/turkiye-lokasyon-vds), [VDSTürkiye](https://www.vdsturkiye.com/), [AWS Lightsail](https://aws.amazon.com/lightsail/pricing/)
- KVKK: [standart sözleşmeler](https://www.kvkk.gov.tr/Icerik/7929/Standart-Sozlesmeler), [bildirim modülü](https://www.kvkk.gov.tr/Icerik/8043/Standart-Sozlesme-Bildirim-Modulu-Hakkinda-Kamuoyu-Duyurusu)
