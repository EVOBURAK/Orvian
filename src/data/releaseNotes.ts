import type { IconName } from '../icons';

/*
 * "Yenilikler" ekranının metni. Uygulama içi güncellemeyle (EAS Update) yeni bir sürüm gönderirken `id`'yi değiştir
 * ve maddeleri yaz: güncellemeyi yükleyen herkes uygulama yeniden açılınca bu ekranı bir kez görür.
 * Kısa tut: 3–5 madde, her biri bir satırlık başlık + bir satırlık açıklama.
 */
export type ReleaseNote = { icon: IconName; title: string; detail: string };
export type Release = { id: string; title: string; notes: ReleaseNote[] };

export const currentRelease: Release = {
  id: 'orvian-pasaport-2026-12-29',
  title: 'Gittiğin illerin kilidi açılıyor',
  notes: [
    { icon: 'lock-open-outline', title: '81 il haritası', detail: 'Bir ilin kilidi, o ildeyken açılır.' },
    { icon: 'book-outline', title: 'Yeni gezgin pasaportu', detail: 'Her ilin kendi damgası var, sayfaları çevir.' },
    { icon: 'mic-outline', title: 'Orvian’a sesli sor', detail: 'Sorunu söyle, yanıt sohbet gibi gelsin.' },
    { icon: 'chatbubbles-outline', title: 'Sohbet ve profiller yenilendi', detail: 'Mesaj düzenle, sohbet sabitle, içinde ara.' },
    { icon: 'navigate-outline', title: 'Navigasyon hizaları düzeldi', detail: 'Hız göstergesi artık panelin altında kalmıyor.' },
  ],
};
