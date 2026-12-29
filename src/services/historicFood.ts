import type { Place } from '../data/places';
import { provincePlateAt } from '../data/provinceLocation';
import { historicBuildings, historicWords, regionalDishes } from '../data/regionalDishes';
import type { RegionalDish } from '../data/regionalDishes';
import { normalizeSearch } from '../data/searchCatalog';
import type { GeoPoint } from './geocoding';
import { overpassQuery, queryEuropeanOverpass } from './osmPlaces';
import type { OverpassElement } from './osmPlaces';
import { t, tType } from '../i18n';

/*
 * TARİHÎ VE YÖRESEL LEZZETLER (10 Aralık 2026). Kaynak OpenStreetMap (restoran, kafe, büfe, dondurmacı, meyhane).
 * Bütün restoranları çekmek büyük şehirde binlerce kayıt: sunucuda yalnız iz taşıyanlar istenir —
 *  - tarihî: `start_date`, `historic`/`heritage` etiketi, adında "Tarihi/Asırlık/Meşhur", 1800–1975 arası bir yıl
 *    ("Salonika 1881") ya da tarihî bir yapı ("… Konağı", "… Kervansarayı", "… Hanı");
 *  - yöresel: o ilin yemeği adında ya da `cuisine` etiketinde (data/regionalDishes.ts: Bursa'da İskender, Manisa'da
 *    Manisa kebabı…), `cuisine=regional|ottoman|local`.
 * Zincirler (`brand` etiketi) gösterilmez. Her öneri nedenleriyle gelir ("Kuruluş 1888", "Tarihî yapıda", "Yöresel: İskender").
 */
export type FoodReason = { kind: 'year' | 'historic' | 'building' | 'dish' | 'regional'; label: string };
export type FoodSpot = { place: Place; point: GeoPoint; reasons: FoodReason[]; score: number; dish?: string; year?: number };
type Area = { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number };

const AMENITY = '^(restaurant|cafe|fast_food|ice_cream|pub|bar|food_court)$';
const amenityLabel: Record<string, string> = {
  restaurant: 'Restoran', cafe: 'Kafe', fast_food: 'Büfe', ice_cream: 'Dondurmacı', pub: 'Meyhane', bar: 'Meyhane', food_court: 'Yemek alanı',
};
const LAST_HISTORIC_YEAR = 1975;

/** Katlanmış (ASCII) kökten, Overpass'ta Türkçe harfleri de tutan düzenli ifade: "cig kofte" → "[cçCÇ][iıIİî][gğGĞ][ -]?k[oöOÖ]fte". */
const letterClass: Record<string, string> = { c: '[cçCÇ]', g: '[gğGĞ]', i: '[iıIİîÎ]', o: '[oöOÖ]', s: '[sşSŞ]', u: '[uüUÜûÛ]', a: '[aâAÂ]' };
function tolerant(stem: string) {
  return [...stem].map((char) => (char === ' ' ? '[ -]?' : letterClass[char] ?? char)).join('');
}

function platesIn(area: Area) {
  const plates = new Set<number>();
  const dy = area.latitudeDelta / 2, dx = area.longitudeDelta / 2;
  for (const [y, x] of [[0, 0], [-dy, -dx], [-dy, dx], [dy, -dx], [dy, dx]]) {
    const plate = provincePlateAt({ latitude: area.latitude + y * 0.8, longitude: area.longitude + x * 0.8 });
    if (plate) plates.add(plate);
  }
  return [...plates];
}

const wordMatch = (folded: string, stem: string) => (' ' + folded + ' ').includes(' ' + stem + ' ');
const startMatch = (folded: string, stem: string) => (' ' + folded).includes(' ' + stem);

function yearOf(text?: string) {
  const match = text ? /(?:^|\D)(1[89]\d\d)(?:\D|$)/.exec(text) : null;
  const year = match ? Number(match[1]) : undefined;
  return year && year <= LAST_HISTORIC_YEAR ? year : undefined;
}

function evaluate(element: OverpassElement, dishes: RegionalDish[]): FoodSpot | undefined {
  const tags = element.tags ?? {};
  const name = tags['name:tr'] || tags.name;
  const lat = element.lat ?? element.center?.lat, lon = element.lon ?? element.center?.lon;
  if (!name || lat === undefined || lon === undefined || tags.brand || tags['brand:wikidata']) return undefined;
  const folded = normalizeSearch(name);
  const cuisine = normalizeSearch((tags.cuisine ?? '').replace(/[;_]/g, ' '));
  const reasons: FoodReason[] = [];
  let score = 0;
  const year = yearOf(tags.start_date) ?? yearOf(name);
  if (year) { reasons.push({ kind: 'year', label: 'Kuruluş ' + year }); score += 4 + (LAST_HISTORIC_YEAR - year) / 40; }
  if (tags.historic || tags.heritage || tags['building:historic']) { reasons.push({ kind: 'historic', label: 'Tarihî yapı' }); score += 3.5; }
  const word = historicWords.find((stem) => wordMatch(folded, stem));
  // "Meşhur" tarih demek değil: ayrı ve düşük puanlı.
  if (word === 'meshur') { reasons.push({ kind: 'historic', label: 'Meşhur' }); score += 1.2; }
  else if (word) { reasons.push({ kind: 'historic', label: word === 'asirlik' ? 'Asırlık' : word === 'osmanli' ? 'Osmanlı mutfağı' : 'Tarihî esnaf' }); score += word === 'osmanli' ? 2 : 3; }
  if (!tags.historic && historicBuildings.some((stem) => wordMatch(folded, stem))) { reasons.push({ kind: 'building', label: 'Tarihî yapıda' }); score += 2.5; }
  const dish = dishes.find((item) => item.stems.some((stem) => startMatch(folded, stem) || startMatch(cuisine, stem)));
  if (dish) { reasons.push({ kind: 'dish', label: 'Yöresel: ' + dish.name }); score += 2.5; }
  if (/\b(regional|ottoman|local|anatolian)\b/.test(cuisine)) { reasons.push({ kind: 'regional', label: 'Yöresel mutfak' }); score += 1.2; }
  if (!reasons.length) return undefined;
  if (tags.wikidata || tags.wikipedia) score += 2;
  if (tags.website || tags['contact:website']) score += 0.4;
  if (tags.opening_hours) score += 0.2;
  const label = amenityLabel[tags.amenity ?? ''] ?? 'Restoran';
  const point = { latitude: lat, longitude: lon };
  const place: Place = {
    id: 'food-' + element.type + '-' + element.id,
    name,
    district: tags['addr:district'] || tags['addr:city'] || tags['addr:town'] || '',
    region: '',
    regionKeys: [],
    country: '',
    category: 'Lezzet',
    kind: 'Keşif adayı',
    description: [tType(label), ...reasons.map(foodReasonText)].join(' · ') + '.',
    duration: '',
    coordinateLabel: lat.toFixed(6) + ', ' + lon.toFixed(6),
    verificationLabel: 'OpenStreetMap · ' + label,
    sourceUrl: 'https://www.openstreetmap.org/' + element.type + '/' + element.id,
    icon: 'restaurant-outline',
    color: '#B4462B',
    mapX: 0.5, mapY: 0.5, worldX: 0.5, worldY: 0.5,
    typeLabel: label,
    details: {
      website: tags.website || tags['contact:website'],
      phone: tags.phone || tags['contact:phone'],
      openingHours: tags.opening_hours,
      wheelchair: tags.wheelchair === 'yes' || tags.wheelchair === 'limited' || tags.wheelchair === 'no' ? tags.wheelchair : undefined,
    },
  };
  return { place, point, reasons, score, dish: dish?.name, year };
}

/** Rozet metni seçili dilde; kuruluş yılı ve yemek adı kalıba yerleştirilir. */
export function foodReasonText({ kind, label }: FoodReason) {
  if (kind === 'year') return t('Kuruluş {year}', { year: label.replace(/\D+/g, '') });
  if (kind === 'dish') return t('Yöresel: {dish}', { dish: label.slice(label.indexOf(': ') + 2) });
  return t(label);
}

/** Bölgedeki tarihî ve yöresel lezzet durakları, puana göre (en çok 80). `dishes`: bölgenin yöresel yemekleri. */
export async function findHistoricFood(area: Area, signal?: AbortSignal): Promise<{ spots: FoodSpot[]; dishes: RegionalDish[] }> {
  const box = [area.latitude - area.latitudeDelta / 2, area.longitude - area.longitudeDelta / 2,
    area.latitude + area.latitudeDelta / 2, area.longitude + area.longitudeDelta / 2].map((value) => value.toFixed(4)).join(',');
  const dishes = platesIn(area).flatMap((plate) => regionalDishes[plate] ?? []);
  const stems = [...new Set([...historicWords, ...historicBuildings, ...dishes.flatMap((dish) => dish.stems)])];
  const nameRegex = '(' + stems.map(tolerant).join('|') + '|1[89][0-9][0-9])';
  const amenity = '["amenity"~"' + AMENITY + '"]';
  const query = '[out:json][timeout:20];(' + [
    'nwr' + amenity + '["name"~"' + nameRegex + '",i]',
    'nwr' + amenity + '["start_date"]',
    'nwr' + amenity + '["historic"]',
    'nwr' + amenity + '["heritage"]',
    'nwr' + amenity + '["cuisine"~"regional|ottoman|local|anatolian",i]',
  ].map((part) => part + '(' + box + ');').join('') + ');out center tags 500;';
  let body = await queryEuropeanOverpass(query, signal, 15_000).catch((error: unknown) => { if (signal?.aborted) throw error; return undefined; });
  body ??= await overpassQuery(query, signal, 18_000, 6_000);
  if (body.remark && !(body.elements?.length) && /runtime error|timed out|out of memory/i.test(body.remark)) throw new Error('Overpass: ' + body.remark);
  const seen = new Map<string, FoodSpot>();
  for (const element of body.elements ?? []) {
    const spot = evaluate(element, dishes);
    if (!spot) continue;
    // Aynı ad tek öneri: işletme hem nokta hem bina olarak işaretli olabiliyor, ünlü dükkânın şubeleri de aynı adla
    // geliyor (Sultanahmet'te iki "Hafız Mustafa 1864"). Puanı yüksek olan kalır.
    const key = normalizeSearch(spot.place.name);
    const twin = seen.get(key);
    if (!twin || spot.score > twin.score) seen.set(key, spot);
  }
  const spots = [...seen.values()].sort((a, b) => b.score - a.score).slice(0, 80);
  return { spots, dishes };
}
