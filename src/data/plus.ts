/*
 * ORVIAN PLUS (29 Aralık 2026): kapsamın tek kaynağı. Üyelik sayfası, sınır kartları ve kalan hak yazıları buradan beslenir.
 * Sunucudaki karşılığı: server/api/plus.js (soru ve ses süresi orada da denetlenir).
 *  - Her zaman ücretsiz ve sınırsız: Keşfet, harita, arama, yer kartları, rota, navigasyon ve bütün yol uyarıları, güvenlik
 *    araçları, akış ve mesajlaşma. Yolda ve tehlikede ödeme istenmez.
 *  - Günlük hak: Orvian'a maliyeti olan işler (yapay zekâ, yol süresi tabloları, gün planı).
 *  - Aynı anda: çok gezi ve çok bölge isteyenler için.
 *  - Yalnız Plus: grup kurmak (30 Aralık 2026, kullanıcı isteği), görünüm seçenekleri (harita, araç ve rota rengi, kapaklar), plan dosyaları, sürüş raporunun geçmişi, uzun sesli mesaj, mavi tik, banner ve sesli reklamın kalkması (haritadaki sponsorlu yer kalır).
 */
/** `dayPlan`: Günün planı, gezide otomatik plan, Akıllı gün planı ve Şehir paketi. `roadTime`: Kaç Saatlik Yol? ve Ortada Buluşalım. `bestTime`: En iyi kalkış saati. */
export const dailyLimits = { ask: 5, dayPlan: 2, roadTime: 3, bestTime: 2 } as const;
/** Bir kişinin kurabileceği grup (yalnız Plus; katılmak herkese açık). Sunucudaki karşılığı: server/api/groups.js MAX_OWNED. */
export const groupsPerPerson = 5;
/** Bitmemiş gezi, indirilmiş bölge, garajdaki araç ve yakıt defterindeki dolum. */
export const countLimits = { trips: 3, offline: 1, garage: 1, fills: 5 } as const;
export const freeVoiceMs = 60_000;
/** Plus'ta "sınırsız": sunucu yalnız kötüye kullanıma karşı bu kadarında durur (server/api/ai.js PLUS_DAILY). */
export const plusDailyAsks = 300;

/**
 * Mağaza anahtarı yokken üyelik ekranları "yakında" olarak görünsün mü. Satın alma açılmaz, sınır uygulanmaz.
 * App Store'a gönderilen sürümde `false`: Apple satılmayan üyelik ekranını geri çeviriyor (2.1). Uygulama mağazadayken uygulama içi
 * güncellemeyle de açılmaz (2.3.1: incelenmemiş özellik). Satış bağlanınca (`sold`) ekranlar kendiliğinden görünür.
 */
export const plusPreview = false;
/** Satış açılana kadar gösterilen fiyatlar; satış açılınca fiyat mağazadan gelir. */
export const plannedPrices = [
  { id: 'P1Y', title: 'Yıllık', price: '599,99 ₺', monthly: '50 ₺', saving: 37 },
  { id: 'P1M', title: 'Aylık', price: '79,99 ₺' },
] as const;

export type DailyFeature = keyof typeof dailyLimits;
export type CountFeature = keyof typeof countLimits;
export type PlusFeature = DailyFeature | CountFeature | 'groups' | 'voice' | 'files' | 'looks' | 'report';

/** Yalnız Plus'ta seçilen görünümler. Üyelik bitince seçili olan kalır, yenisi seçilemez. */
export const plusLooks = {
  /** Bu numaradan sonraki profil kapakları (components/profile/ProfileCover). */
  profileCover: (index: number) => index >= 4,
  passportCover: (id: string) => id === 'stone' || id === 'illustrated',
  passportFrame: (id: string) => id === 'ring' || id === 'archive',
  routeColor: (id: string) => id !== 'mavi' && id !== 'mor',
  mapLook: (id: string) => id !== 'orvian' && id !== 'lavanta',
  carColor: (id: string) => id !== 'mavi' && id !== 'beyaz',
};
