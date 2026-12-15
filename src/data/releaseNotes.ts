import type { IconName } from '../icons';

/*
 * "Yenilikler" ekranının metni. Uygulama içi güncellemeyle (EAS Update) yeni bir sürüm gönderirken `id`'yi değiştir
 * ve maddeleri yaz: güncellemeyi yükleyen herkes uygulama yeniden açılınca bu ekranı bir kez görür.
 * Kısa tut: 3–5 madde, her biri bir satırlık başlık + bir satırlık açıklama.
 */
export type ReleaseNote = { icon: IconName; title: string; detail: string };
export type Release = { id: string; title: string; notes: ReleaseNote[] };

export const currentRelease: Release = {
  id:'orvian-navigation-2026-12-15b',
  title:'Yenilikler',
  notes:[
    {icon:'speedometer-outline',title:'Tünelde kesintisiz navigasyon',detail:'GPS kesilince konumun hızınla tahmin edilir; dönüşler tünelde de söylenir.'},
    {icon:'time-outline',title:'Daha doğru varış saati',detail:'Kalan süre gerçek ilerleyişine göre düzeltilir, zamanla senin temponu öğrenir.'},
    {icon:'flag-outline',title:'Akıllı varış',detail:'Hedefin yakınında park edince yolculuk kendiliğinden tamamlanır.'},
    {icon:'stats-chart-outline',title:'Doğru sürüş kilometresi',detail:'Tünel ve sinyalsiz yerlerde gidilen yol artık günlüğe eksiksiz yazılır.'},
  ],
};
