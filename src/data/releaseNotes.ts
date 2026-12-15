import type { IconName } from '../icons';

/*
 * "Yenilikler" ekranının metni. Uygulama içi güncellemeyle (EAS Update) yeni bir sürüm gönderirken `id`'yi değiştir
 * ve maddeleri yaz: güncellemeyi yükleyen herkes uygulama yeniden açılınca bu ekranı bir kez görür.
 * Kısa tut: 3–5 madde, her biri bir satırlık başlık + bir satırlık açıklama.
 */
export type ReleaseNote = { icon: IconName; title: string; detail: string };
export type Release = { id: string; title: string; notes: ReleaseNote[] };

export const currentRelease: Release = {
  id:'orvian-hotels-2026-12-15',
  title:'Yenilikler',
  notes:[
    {icon:'navigate-outline',title:'Daha akıllı navigasyon',detail:'Dönüş okları, yola göre hız sınırı, trafik durumu ve çok daha fazla sesli uyarı.'},
    {icon:'bed-outline',title:'Oteller haritada',detail:'Üst şeritteki Oteller düğmesiyle tek dokunuşta aç.'},
    {icon:'pricetag-outline',title:'Gezi otelleri',detail:'Konaklama listesi artık hızlı açılıyor; fiyatlara tek dokunuşla bak.'},
    {icon:'trash-outline',title:'Gezi silme',detail:'Yaklaşan gezini listeden silebilir, istersen geri alabilirsin.'},
    {icon:'map-outline',title:'Daha hızlı harita',detail:'Harita arka planda hazırlanır, sekmeye geçince hemen açılır.'},
  ],
};
