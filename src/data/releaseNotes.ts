import type { IconName } from '../icons';

/*
 * "Yenilikler" ekranının metni. Uygulama içi güncellemeyle (EAS Update) yeni bir sürüm gönderirken `id`'yi değiştir
 * ve maddeleri yaz: güncellemeyi yükleyen herkes uygulama yeniden açılınca bu ekranı bir kez görür.
 * Kısa tut: 3–5 madde, her biri bir satırlık başlık + bir satırlık açıklama.
 */
export type ReleaseNote = { icon: IconName; title: string; detail: string };
export type Release = { id: string; title: string; notes: ReleaseNote[] };

export const currentRelease: Release = {
  id: 'orvian-routes-2026-12-25',
  title: 'Daha akıllı rota',
  notes: [
    { icon: 'trail-sign-outline', title: 'Toprak yola sokmaz', detail: 'Asfalt ve sade yol önerilir; sonu topraksa asfaltta biten rota da çıkar.' },
    { icon: 'navigate-outline', title: 'Yanlış sapakta hızlı', detail: 'Rotadan çıkınca yeni yol birkaç saniyede gelir, boş yere geri döndürmez.' },
    { icon: 'warning-outline', title: 'Yol uyarıları', detail: 'Güncel hız kameraları; hemzemin geçit, kasis ve toprak yol önceden haber verilir.' },
    { icon: 'speedometer-outline', title: 'Daha akıcı harita', detail: 'Sürüşe başlayınca harita çok daha çabuk gelir, yolda daha akıcı kayar.' },
  ],
};
