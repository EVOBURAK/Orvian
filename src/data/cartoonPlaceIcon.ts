import { lowerTr } from './turkishCase';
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
  [/^(tarihî çarşı|cadde)$/, 'bazaar'],
  [/^(meydan|semt|köy|kasaba)$/, 'village'],
  [/^park$/, 'garden'],
  [/^(orman|hayvanat bahçesi)$/, 'picnic'],
  [/^akvaryum$/, 'aquarium'],
  [/^eğlence parkı$/, 'balloon'],
  [/^kültür merkezi$/, 'theatre'],
  [/^sahil$/, 'beach'],
  [/^boğaz$/, 'ferry'],
  [/^köprü$/, 'bridge'],
  [/^deniz feneri$/, 'lighthouse'],
  [/^kayak merkezi$/, 'ski'],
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

// Simge her işaret çiziminde soruluyor; yer nesnesi değişmedikçe sonuç aynı (Android'de toLocaleLowerCase pahalı).
const iconCache = new WeakMap<Place, CartoonIconName>();
export function cartoonPlaceIcon(place: Place): CartoonIconName {
  let icon = iconCache.get(place);
  if (!icon) { icon = pickIcon(place); iconCache.set(place, icon); }
  return icon;
}

function pickIcon(place: Place): CartoonIconName {
  const type = place.typeLabel ? lowerTr(place.typeLabel) : '';
  const name = lowerTr(place.name);
  if (/müze|museum/.test(type) || /müzesi|museum/.test(name)) return 'museum';
  const byType = typeIcons.find(([pattern]) => pattern.test(type))?.[1];
  if (byType) return byType;
  const specific = specificIcons.find(([pattern]) => pattern.test(type) || pattern.test(name))?.[1];
  if (specific) return specific;
  if (place.category === 'Konaklama') return 'hotel';
  if (place.category === 'Lezzet') return 'food';
  if (place.category === 'Tarih' || place.category === 'Mimari miras') return 'temple';
  if (place.category === 'Manzara') return 'viewpoint';
  if (place.category === 'Yürüyüş') return 'trail';
  return place.author ? 'spark' : 'mountain';
}
