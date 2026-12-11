import type { IconName } from '../icons';

/*
 * "Yenilikler" ekranının metni. Uygulama içi güncellemeyle (EAS Update) yeni bir sürüm gönderirken `id`'yi değiştir
 * ve maddeleri yaz: güncellemeyi yükleyen herkes uygulama yeniden açılınca bu ekranı bir kez görür.
 * Kısa tut: 3–5 madde, her biri bir satırlık başlık + bir satırlık açıklama.
 */
export type ReleaseNote = { icon: IconName; title: string; detail: string };
export type Release = { id: string; title: string; notes: ReleaseNote[] };

export const currentRelease: Release = {
  id: '2026-12-11-mesajlar-1',
  title: 'Yenilikler',
  notes: [
    { icon: 'chatbubbles-outline', title: 'Yeni mesajlaşma', detail: 'Görüldü, yazıyor…, kalp ve anında gönderim.' },
    { icon: 'swap-vertical-outline', title: 'Kaydırılan rota paneli', detail: 'Apple Haritalar gibi üç kademede durur.' },
    { icon: 'map-outline', title: 'Navigasyon haritası hızlı', detail: 'Önündeki yol önceden yükleniyor, boşluk kalmıyor.' },
    { icon: 'sparkles-outline', title: 'Akıcı animasyonlar', detail: 'Kartlar ve bölümler yaylanarak beliriyor.' },
  ],
};
