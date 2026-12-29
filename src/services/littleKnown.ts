import { catalogNearKnown } from '../data/turkeyPlaces';
import { curatedPlaceIds, getPlaceCoordinates, type Place } from '../data/places';
import { provinces } from '../data/provinces';
import { isPlainName } from './coordinateRefine';
import { distanceMeters } from './mapGeometry';

/**
 * GERÇEKTEN az bilinen yer (29 Aralık 2026). `place.lesserKnown` yalnız sıralama işaretidir (Vikipedi'de ikiden az dilde): Manisa'nın
 * ortasındaki Hafsa Sultan Hamamı ya da Bursa'daki Orhan Gazi Külliyesi de "Az bilinen" görünüyordu. Rozet, "Saklı köşeler"
 * süzgeci ve listeler buradaki kuralı kullanır:
 *  - hiçbir dilde Vikipedi maddesi yok, UNESCO ya da popüler kaydı yok;
 *  - müze, yeni cami ya da işletme değil; adı bir şey anlatıyor;
 *  - ünlü bir yerin dibinde (1,5 km) ya da il merkezinde (3 km) değil: oradan geçen herkes görüyor.
 */
const NEAR_FAMOUS_M = 1500;
const CENTRE_M = 3000;
const everyday = /müze|modern|otel|kütüphane|konser|stadyum|park/i;
const answers = new WeakMap<Place, boolean>();

export function isLittleKnown(place: Place): boolean {
  if (!place.lesserKnown || place.author) return false;
  if (curatedPlaceIds.has(place.id)) return true;
  const known = answers.get(place);
  if (known !== undefined) return known;
  const { details } = place;
  if (details?.sitelinks || details?.unesco || details?.popularity || details?.rating || details?.stars) return settle(place, false);
  if (place.category === 'Konaklama' || everyday.test(place.typeLabel ?? '') || /wikipedia\.org/.test(place.sourceUrl ?? '')) return settle(place, false);
  // Cami, mescit, tekke: yalnız tarihî olanlar.
  if (/^(cami|mescit|tekke|zaviye|kilise|sinagog)/i.test(place.typeLabel ?? '')) return settle(place, false);
  if (isPlainName(place)) return settle(place, false);
  const point = getPlaceCoordinates(place);
  if (!point || provinces.some((item) => Math.abs(item.point.latitude - point.latitude) < 0.03 && distanceMeters(point, item.point) < CENTRE_M)) return settle(place, false);
  const near = catalogNearKnown(point, NEAR_FAMOUS_M);
  // Katalog daha yüklenmediyse karar saklanmaz.
  return near === undefined ? false : settle(place, !near);
}

function settle(place: Place, value: boolean) {
  answers.set(place, value);
  return value;
}
