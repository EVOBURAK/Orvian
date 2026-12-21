import type { IconName } from '../icons';

/*
 * "Yenilikler" ekranının metni. Uygulama içi güncellemeyle (EAS Update) yeni bir sürüm gönderirken `id`'yi değiştir
 * ve maddeleri yaz: güncellemeyi yükleyen herkes uygulama yeniden açılınca bu ekranı bir kez görür.
 * Kısa tut: 3–5 madde, her biri bir satırlık başlık + bir satırlık açıklama.
 */
export type ReleaseNote = { icon: IconName; title: string; detail: string };
export type Release = { id: string; title: string; notes: ReleaseNote[] };

export const currentRelease: Release = {
  id: 'orvian-assistant-2026-12-21',
  title: "Orvian'a sor",
  notes: [
    { icon: 'sparkles-outline', title: 'Yerler hakkında soru sor', detail: 'Bir yerin sayfasında sor: ne zaman gidilir, ne kadar sürer, neden önemli.' },
    { icon: 'chatbubbles-outline', title: 'Sohbet eder gibi', detail: 'Takip sorusu sorabilirsin, yanıtlar senin dilinde gelir.' },
    { icon: 'shield-checkmark-outline', title: 'Uydurmaz', detail: 'Saat ve ücret tahmin etmez, resmî kaynağa yönlendirir.' },
  ],
};
