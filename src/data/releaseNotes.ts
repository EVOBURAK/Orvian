import type { IconName } from '../icons';

/*
 * "Yenilikler" ekranının metni. Uygulama içi güncellemeyle (EAS Update) yeni bir sürüm gönderirken `id`'yi değiştir
 * ve maddeleri yaz: güncellemeyi yükleyen herkes uygulama yeniden açılınca bu ekranı bir kez görür.
 * Kısa tut: 3–5 madde, her biri bir satırlık başlık + bir satırlık açıklama.
 */
export type ReleaseNote = { icon: IconName; title: string; detail: string };
export type Release = { id: string; title: string; notes: ReleaseNote[] };

export const currentRelease: Release = {
  id: 'orvian-personal-routes-2026-12-20',
  title: 'Rotalar artık seni tanıyor',
  notes: [
    { icon: 'sparkles-outline', title: 'Gerçekten sana özel rotalar', detail: 'Keşfet, gittiğin ve kaydettiğin yerlerden öğrenip rotaları sana göre kurar.' },
    { icon: 'chatbubble-ellipses-outline', title: 'Nedenini söyler', detail: 'Her rotada hangi ziyaretine göre önerildiği yazar. Gittiğin yer tekrar gelmez.' },
    { icon: 'thumbs-down-outline', title: 'Bana göre değil', detail: 'Beğenmediğin rotayı gizle, benzerleri azalsın.' },
  ],
};
