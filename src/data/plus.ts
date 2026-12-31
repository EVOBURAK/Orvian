/*
 * ORVIAN PLUS (29 Aralık 2026): kapsamın tek kaynağı. Üyelik sayfası, sınır kartları ve kalan hak yazıları buradan beslenir.
 * Sunucudaki karşılığı: server/api/plus.js (soru ve ses süresi orada da denetlenir).
 *  - Her zaman ücretsiz ve sınırsız: Keşfet, harita, arama, yer kartları, rota, navigasyon ve bütün yol uyarıları, güvenlik
 *    araçları, akış ve mesajlaşma. Yolda ve tehlikede ödeme istenmez.
 *  - Haftalık ve aylık hak (30 Aralık 2026, kullanıcı isteği): soru, gezi planı, yol süresi tabloları, kalkış saati, yakıt defteri.
 *  - Aynı anda: çok gezi, çok bölge ve çok araç isteyenler için.
 *  - Yalnız Plus: kişisel gün planı ve gezide otomatik doldurma (30 Aralık 2026, kullanıcı isteği), grup kurmak, görünüm seçenekleri (harita, araç ve rota rengi, kapaklar), plan dosyaları, sürüş raporunun geçmişi, uzun sesli mesaj, Plus rozeti, banner ve sesli reklamın kalkması (haritadaki sponsorlu yer kalır).
 */
/**
 * Yenilenen haklar. Hafta pazartesi, ay ayın birinde yenilenir (services/plusGate.ts).
 * `newTrip`: yeni gezi planı (hazır planla ya da boş). `roadTime`: Kaç Saatlik Yol? ve Ortada Buluşalım. `bestTime`: En iyi kalkış saati.
 * `fills`: yakıt defterine yazılan dolum. `ask` sunucuda da sayılır (server/api/plus.js FREE_ASKS).
 */
export const quotas = {
  ask: { n: 10, per: 'week' },
  roadTime: { n: 3, per: 'week' },
  bestTime: { n: 3, per: 'week' },
  newTrip: { n: 2, per: 'month' },
  fills: { n: 3, per: 'month' },
} as const satisfies Record<string, { n: number; per: 'week' | 'month' }>;
/** Bir kişinin kurabileceği grup (yalnız Plus; katılmak herkese açık). Sunucudaki karşılığı: server/api/groups.js MAX_OWNED. */
export const groupsPerPerson = 5;
/** Aynı anda duran bitmemiş gezi, indirilmiş bölge ve garajdaki araç. */
export const countLimits = { trips: 3, offline: 1, garage: 1 } as const;
export const freeVoiceMs = 60_000;
/** Plus'ta "sınırsız": sunucu yalnız kötüye kullanıma karşı bu kadarında durur (server/api/ai.js PLUS_DAILY). */
export const plusDailyAsks = 300;

/**
 * Mağaza anahtarı yokken üyelik ekranları "yakında" olarak görünsün mü. Satın alma açılmaz, sınır uygulanmaz.
 * App Store'a gönderilen sürümde `false`: Apple satılmayan üyelik ekranını geri çeviriyor (2.1). Uygulama mağazadayken uygulama içi
 * güncellemeyle de açılmaz (2.3.1: incelenmemiş özellik). Satış bağlanınca (`sold`) ekranlar kendiliğinden görünür.
 */
// 30 Aralık'ta kullanıcı isteğiyle açılmıştı; 31 Aralık 2026'da satış bağlandığı ve sürüm 2.5 incelemeye gittiği için kapandı. Açma: Apple 2.1.
export const plusPreview: boolean = false;
/** Ücretsiz deneme (30 Aralık 2026, kullanıcı isteği): iki planda da 14 gün. Mağazada tanıtım teklifi olarak tanımlanır (docs/APP_STORE.md §7). */
export const plannedTrialDays = 14;
/** Satış açılana kadar gösterilen fiyatlar; satış açılınca fiyat ve deneme süresi mağazadan gelir. */
export const plannedPrices = [
  { id: 'P1Y', title: 'Yıllık', price: '599,99 ₺', monthly: '50 ₺', saving: 37, trialDays: plannedTrialDays },
  { id: 'P1M', title: 'Aylık', price: '79,99 ₺', trialDays: plannedTrialDays },
] as const;

export type QuotaFeature = keyof typeof quotas;
/** Kalan hak yazısı: düğmenin yanında ve üstten gelen uyarıda. */
export const quotaText: Record<QuotaFeature, string> = {
  ask: 'Bu hafta {n} ücretsiz soru hakkın kaldı',
  roadTime: 'Bu hafta {n} ücretsiz hesap hakkın kaldı',
  bestTime: 'Bu hafta {n} ücretsiz hesap hakkın kaldı',
  newTrip: 'Bu ay {n} ücretsiz gezi planın kaldı',
  fills: 'Bu ay {n} ücretsiz dolum hakkın kaldı',
};
/** Kaç hak kalınca haber verilir: bir tane kalınca ve bitince; çok haklı işte (soru) üç kalınca da. */
export const quotaWarnsAt = (feature: QuotaFeature, left: number) => left <= 1 || (left === 3 && quotas[feature].n >= 8);
export type CountFeature = keyof typeof countLimits;
/** `dayPlan`: Günün planı, gezide otomatik doldurma, Akıllı gün planı ve Şehir paketi. `carDetails`: aracın motoru, modeli, tüketimi ve gövdesi (ücretsiz hesapta yalnız adı; 1 Ocak 2027, kullanıcı isteği). */
export type PlusFeature = QuotaFeature | CountFeature | 'dayPlan' | 'carDetails' | 'groups' | 'voice' | 'files' | 'looks' | 'report' | 'prep';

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
