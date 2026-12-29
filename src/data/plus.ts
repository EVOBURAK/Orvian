/*
 * ORVIAN PLUS (29 Aralık 2026): kapsamın tek kaynağı. Üyelik sayfası, sınır kartları ve kalan hak yazıları buradan beslenir.
 * Sunucudaki karşılığı: server/api/plus.js (soru ve ses süresi orada da denetlenir).
 *  - Her zaman ücretsiz ve sınırsız: Keşfet, harita, arama, yer kartları, rota, navigasyon ve bütün yol uyarıları, güvenlik
 *    araçları, akış ve mesajlaşma. Yolda ve tehlikede ödeme istenmez.
 *  - Günlük hak: Orvian'a maliyeti olan işler (yapay zekâ, yol süresi tabloları, gün planı).
 *  - Aynı anda: çok gezi ve çok bölge isteyenler için.
 *  - Yalnız Plus: görünüm seçenekleri, plan dosyaları, uzun sesli mesaj, mavi tik, banner ve sesli reklamın kalkması (haritadaki sponsorlu yer kalır).
 */
/** `dayPlan`: Günün planı, gezide otomatik plan, Akıllı gün planı ve Şehir paketi. `roadTime`: Kaç Saatlik Yol? ve Ortada Buluşalım. */
export const dailyLimits = { ask: 5, dayPlan: 2, roadTime: 3 } as const;
/** Bitmemiş gezi ve indirilmiş bölge. */
export const countLimits = { trips: 3, offline: 1 } as const;
export const freeVoiceMs = 60_000;
/** Plus'ta "sınırsız": sunucu yalnız kötüye kullanıma karşı bu kadarında durur (server/api/ai.js PLUS_DAILY). */
export const plusDailyAsks = 300;

/**
 * Mağaza anahtarı yokken üyelik ekranları "yakında" olarak görünsün mü (kullanıcı kararı, 30 Aralık 2026). Satın alma açılmaz, sınır uygulanmaz.
 * App Store'a göndermeden önce ya satış bağlanmalı ya da burası `false` yapılmalı: Apple satılmayan üyelik ekranını geri çeviriyor.
 */
export const plusPreview = true;
/** Satış açılana kadar gösterilen fiyatlar; satış açılınca fiyat mağazadan gelir. */
export const plannedPrices = [
  { id: 'P1Y', title: 'Yıllık', price: '599,99 ₺', monthly: '50 ₺', saving: 37 },
  { id: 'P1M', title: 'Aylık', price: '79,99 ₺' },
] as const;

export type DailyFeature = keyof typeof dailyLimits;
export type CountFeature = keyof typeof countLimits;
export type PlusFeature = DailyFeature | CountFeature | 'voice' | 'files' | 'looks';

/** Yalnız Plus'ta seçilen görünümler. Üyelik bitince seçili olan kalır, yenisi seçilemez. */
export const plusLooks = {
  /** Bu numaradan sonraki profil kapakları (components/profile/ProfileCover). */
  profileCover: (index: number) => index >= 4,
  passportCover: (id: string) => id === 'stone' || id === 'illustrated',
  passportFrame: (id: string) => id === 'ring' || id === 'archive',
  routeColor: (id: string) => id !== 'mavi' && id !== 'mor',
};
