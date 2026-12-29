import { retiredSeedById } from './geonamesPlaces';
import type { Place } from './places';
import { heritagePlaceById } from './worldHeritage';

/**
 * Listelerden çıkarılan eski başlangıç kayıtları (28 Aralık 2026): GeoNames'in İngilizce/Almanca/Rusça adlı ikizleri ve
 * Türkiye'nin UNESCO satırları. Kullanıcı bunlardan birini daha önce kaydettiyse, gezdiyse ya da geziye eklediyse adı ve
 * konumu kaybolmasın diye yalnız kimliğiyle bulunur.
 */
export function retiredPlaceById(id: string): Place | undefined {
  return id.startsWith('gn-') ? retiredSeedById(id) : id.startsWith('unesco-') ? heritagePlaceById(id) : undefined;
}
