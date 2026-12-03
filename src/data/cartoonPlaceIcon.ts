import type { CartoonIconName } from '../components/CartoonIcon';
import type { Place } from './places';

/** Yalnız yer TÜRÜNE bakılan eşlemeler: adda geçince yanıltır ("Çeşme Kalesi" bir çeşme değil, Çeşme ilçesindeki kale). */
const typeIcons: readonly [RegExp, CartoonIconName][] = [
  // 3 Aralık 2026 veri seti v2'nin yeni türleri.
  [/^seyir noktası$/, 'viewpoint'],
  [/^(yayla|tabiat parkı)$/, 'picnic'],
  [/^ada$/, 'ferry'],
  [/^(vadi|kanyon)$/, 'trail'],
  [/^lagün$/, 'lake'],
  [/^(kaya mezarı|nekropol|höyük)$/, 'ruins'],
  [/^(kümbet|anıt mezar|şehitlik|ayazma|su terazisi|yel değirmeni|şadırvan)$/, 'monument'],
  [/^(tahkimat|hisar|kent surları)$/, 'castle'],
  [/^(kervansaray|han|bedesten)$/, 'bazaar'],
  [/^(hamam|sarnıç)$/, 'thermal'],
  [/^(saat kulesi|türbe|sebil|tarihî çeşme)$/, 'monument'],
  [/^(sur|şehir kapısı)$/, 'castle'],
  [/^(konak|yalı)$/, 'palace'],
];

const specificIcons: readonly [RegExp, CartoonIconName][] = [
  [/cami|mescit|mosque/, 'mosque'],
  [/kilise|katedral|church|cathedral/, 'church'],
  [/amfitiyatro|tiyatro|theat[er]/, 'theatre'],
  [/tren garı|train station|railway station/, 'train'],
  [/çarşı|bazaar|kapalı pazar/, 'bazaar'],
  [/anıt|obelisk|monument/, 'monument'],
  [/saray|palace/, 'palace'],
  [/üzüm bağı|vineyard|winery/, 'vineyard'],
  [/akvaryum|aquarium/, 'aquarium'],
  [/kayak merkezi|ski resort|ski slope/, 'ski'],
  [/füniküler|funicular/, 'funicular'],
  [/kütüphane|library/, 'library'],
  [/fener|lighthouse/, 'lighthouse'],
  [/plaj|beach/, 'beach'],
  [/köprü|bridge/, 'bridge'],
  [/(?:^|\s)(?:kale(?:si)?|hisar(?:ı)?|castle|fortress)(?=$|[\s,])/, 'castle'],
  [/şelale|waterfall/, 'waterfall'],
  [/mağara|cave/, 'cave'],
  [/kalıntı|ören yeri|ruins|höyük/, 'ruins'],
  [/kamp|campground/, 'camp'],
  [/gölü|^göl$|lake/, 'lake'],
  [/botanik|botanical|garden/, 'garden'],
  [/kaplıca|termal|hot spring/, 'thermal'],
  [/balon|balloon/, 'balloon'],
  [/piknik|picnic/, 'picnic'],
  [/vapur|feribot|ferry/, 'ferry'],
  [/bisiklet|cycling/, 'cycling'],
];

export function cartoonPlaceIcon(place: Place): CartoonIconName {
  const type = place.typeLabel?.toLocaleLowerCase('tr-TR') ?? '';
  const name = place.name.toLocaleLowerCase('tr-TR');
  if (/müze|museum/.test(type) || /müzesi|museum/.test(name)) return 'museum';
  const byType = typeIcons.find(([pattern]) => pattern.test(type))?.[1];
  if (byType) return byType;
  const specific = specificIcons.find(([pattern]) => pattern.test(type) || pattern.test(name))?.[1];
  if (specific) return specific;
  if (place.category === 'Konaklama') return 'hotel';
  if (place.category === 'Tarih' || place.category === 'Mimari miras') return 'temple';
  if (place.category === 'Manzara') return 'viewpoint';
  if (place.category === 'Yürüyüş') return 'trail';
  return place.author ? 'spark' : 'mountain';
}
