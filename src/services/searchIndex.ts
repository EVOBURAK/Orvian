import { getPlaceCoordinates, places } from '../data/places';
import type { Place } from '../data/places';
import { geoRegions, provinces } from '../data/provinces';
import { normalizeSearch, searchCatalog } from '../data/searchCatalog';
import { isInTurkey } from '../data/turkeyBorder';
import type { CityRow } from '../data/searchCatalog';
import { heritageGroupId } from '../data/worldHeritage';
import type { GeoPoint, LocationResult } from './geocoding';

type LocationKind = 'city' | 'region' | 'country' | 'coordinate' | 'address';
export type SearchLocation = LocationResult & { kind: LocationKind; span: number };
type IndexedLocation = { keys: string[]; result: SearchLocation };
type IndexedPlace = { place: Place; name: string; text: string };
type LocationMatch = { score: number } & ({ result: SearchLocation } | { city: CityRow });

const countryLabels = new Map(searchCatalog.countries.map(([code, name]) => [code, name]));
const provinceKeys = new Set(provinces.map(({ name }) => normalizeSearch(name)));
const curatedRegions: Array<[string, string, number, number, number]> = [
  ['Kapadokya', 'Nevşehir ve çevresi', 38.64, 34.84, 0.6],
  ['İzmir → Bodrum', 'Ege kıyıları', 37.95, 27.45, 1.8],
  ['İsviçre Alpleri', 'İsviçre', 46.59, 7.91, 2.5],
  ['Amalfi Kıyıları', 'İtalya', 40.63, 14.60, 0.4],
  ['Norveç Fiyortları', 'Norveç', 62.10, 7.17, 2.5],
  ['Tüm dünya', '', 25, 8, 120],
];
const locations: IndexedLocation[] = [
  ...provinces.map(({ name, region, point, plate }): IndexedLocation => ({
    keys: [normalizeSearch(name)],
    result: { id: 'province-' + plate, name, subtitle: region + ' · Türkiye', country: 'Türkiye', fullName: name, point, kind: 'city', span: 0.6 },
  })),
  ...curatedRegions.map(([name, subtitle, latitude, longitude, span]): IndexedLocation => ({
    keys: [normalizeSearch(name)],
    result: { id: 'region-' + name, name, subtitle, country: '', fullName: name, point: { latitude, longitude }, kind: 'region', span },
  })),
  ...geoRegions.map((name): IndexedLocation => {
    const cities = provinces.filter((item) => item.region === name);
    const point = {
      latitude: cities.reduce((sum, item) => sum + item.point.latitude, 0) / cities.length,
      longitude: cities.reduce((sum, item) => sum + item.point.longitude, 0) / cities.length,
    };
    return { keys: [normalizeSearch(name)], result: { id: 'region-' + name, name, subtitle: 'Türkiye',
      country: 'Türkiye', fullName: name, point, kind: 'region', span: 5 } };
  }),
  ...searchCatalog.countries.map(([code, name, english, capital, latitude, longitude, aliases]): IndexedLocation => ({
    keys: [name, english, ...aliases].map(normalizeSearch),
    result: { id: 'country-' + code, name, subtitle: code === 'TR' ? 'Ülke' : 'Ülke · ' + capital, country: name, fullName: name,
      point: code === 'TR' ? { latitude: 39.2, longitude: 35.3 } : { latitude, longitude }, kind: 'country', span: 18 },
  })),
];

/** Kaba Türkiye kutusu (yalnız ülkesi yazılmamış seçki bölgeleri için). */
function inTurkeyBox(point: GeoPoint) {
  return point.latitude >= 35.8 && point.latitude <= 42.2 && point.longitude >= 25.6 && point.longitude <= 44.9;
}

function cityStart(cities: readonly CityRow[], key: string) {
  let low = 0;
  let high = cities.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (cities[middle][0] < key) low = middle + 1;
    else high = middle;
  }
  return low;
}

function cityResult([, id, name, code, area, latitude, longitude]: CityRow): SearchLocation {
  const country = countryLabels.get(code) ?? code;
  const subtitle = [...new Set([area, country].filter((label) => label && label !== name))].join(' · ');
  return { id: 'city-' + id, name, subtitle, country, fullName: [name, subtitle].filter(Boolean).join(', '),
    point: { latitude, longitude }, kind: 'city', span: 0.45 };
}

/**
 * `turkeyOnly`: harita şimdilik yalnız Türkiye'yi gösteriyor; haritadaki aramada "Artemis" yazınca Küba'daki
 * Artemisa şehri çıkıyordu (2 Aralık). Gezi planlama (yurt dışı gezi) tüm dünyayı aramaya devam eder.
 */
export function searchLocations(query: string, limit = 8, turkeyOnly = false): SearchLocation[] {
  const key = normalizeSearch(query);
  if (key.length < 2 || limit === 0) return [];
  const matches: LocationMatch[] = [];
  for (const { keys, result } of locations) {
    if (turkeyOnly && result.country !== 'Türkiye' && !(result.country === '' && inTurkeyBox(result.point))) continue;
    const exact = keys.includes(key);
    if (exact || keys.some((name) => name.startsWith(key))) matches.push({ result, score: exact ? 1e10 : 2e8 });
  }
  const seen = new Set<number>();
  const words = key.split(' ');
  const cities = turkeyOnly ? searchCatalog.turkeyCities : searchCatalog.cities;
  for (let length = words.length; length >= 1; length--) {
    const prefix = words.slice(0, length).join(' ');
    if (prefix.length < 2) continue;
    const qualifiers = words.slice(length);
    for (let index = cityStart(cities, prefix); index < cities.length; index++) {
      const city = cities[index];
      const [nameKey, id, , countryCode, area, , , population] = city;
      // İl/ülke eklenmiş sorguda yalnız tam şehir adı geçerlidir. Sıralı dizinde bu satırlar başta gelir.
      if (qualifiers.length ? nameKey !== prefix : !nameKey.startsWith(prefix)) break;
      if (seen.has(id) || (countryCode === 'TR' && provinceKeys.has(nameKey))) continue;
      if (qualifiers.length) {
        const country = countryLabels.get(countryCode) ?? countryCode;
        const qualifier = normalizeSearch([area, country, countryCode].join(' '));
        if (!qualifiers.every((word) => qualifier.includes(word))) continue;
      }
      seen.add(id);
      matches.push({
        score: (nameKey === key || qualifiers.length ? 1e9 : 0) + population,
        city,
      });
    }
  }
  return matches.sort((a, b) => b.score - a.score).slice(0, limit).map((match) => 'result' in match ? match.result : cityResult(match.city));
}

export function indexPlaces(items: readonly Place[]): IndexedPlace[] {
  return items.map((place) => ({
    place,
    name: normalizeSearch(place.name),
    text: normalizeSearch([
      place.name, place.district, place.region, place.country, place.category, place.kind, place.typeLabel, place.locality?.name,
    ].filter(Boolean).join(' ')),
  }));
}

let bundledPlaces: IndexedPlace[] | undefined;

/** `near`: yakındaki yerler öne (Sardes'te "Artemis" yazınca 150 km ötedeki Selçuk sonuçları öndeydi, 2 Aralık). */
/** Kilometrelerce süren yerler: iki kaynak noktayı alanın başka uçlarına koyar (Spil Dağı Milli Parkı arası 5 km). Adlar normalizeSearch'ten geçmiş. */
const WIDE_PLACE = /(?:^| )(?:milli parki?|tabiat parki?|tabiati koruma alani|dagi|daglari|golu|baraji|kanyonu|vadisi|adasi|yaylasi|ormani|ormanlari|deltasi|plajlari)$/;

export function searchPlaces(query: string, dynamic: readonly IndexedPlace[], region?: string, limit = 8, near?: GeoPoint, turkeyOnly = false): Place[] {
  const key = normalizeSearch(query);
  if (key.length < 2 || limit === 0) return [];
  const words = key.split(' ');
  const matches = new Map<string, { place: Place; point: GeoPoint; name: string; score: number }>();
  const nearCosine = near ? Math.cos((near.latitude * Math.PI) / 180) : 0;
  for (const entries of [bundledPlaces ??= indexPlaces(places), dynamic]) {
    for (const { place, name, text } of entries) {
      if (!words.every((word) => text.includes(word))) continue;
      const point = getPlaceCoordinates(place);
      if (!point || (turkeyOnly && !isInTurkey(point))) continue;
      const score = (name === key ? 100 : name.startsWith(key) ? 70 : words.every((word) => name.includes(word)) ? 45 : 20)
        + (region === place.region || (region && place.regionKeys.includes(region)) ? 5 : 0)
        + (place.id.startsWith('gn-') ? 0 : 2)
        + (near ? nearBonus(near, point, nearCosine) : 0);
      matches.set(place.id, { place, point, name, score });
    }
  }
  const seen = new Set<string>();
  // Aynı adlı, birbirine 1,5 km'den yakın kayıtlar tek sonuç (seçki + Wikidata + OSM aynı yeri ayrı ayrı veriyordu:
  // "Sardes Artemis Tapınağı" iki kez çıkıyordu); geniş alanlarda (milli park, dağ, göl) ölçü 12 km.
  const named = new Map<string, GeoPoint[]>();
  const results: Place[] = [];
  for (const { place, point, name } of [...matches.values()].sort((a, b) => b.score - a.score)) {
    const group = heritageGroupId(place.id);
    if (seen.has(group)) continue;
    const twins = named.get(name) ?? [];
    const reach = WIDE_PLACE.test(name) ? 0.108 : 0.0135;
    if (twins.some((other) => Math.abs(other.latitude - point.latitude) < reach
      && Math.abs(other.longitude - point.longitude) < reach / Math.cos((point.latitude * Math.PI) / 180))) continue;
    seen.add(group);
    named.set(name, [...twins, point]);
    results.push(place);
    if (results.length === limit) break;
  }
  return results.slice(0, limit);
}

function nearBonus(near: GeoPoint, point: GeoPoint, nearCosine: number) {
  const dLat = (point.latitude - near.latitude) * 111;
  const dLon = (point.longitude - near.longitude) * 111 * nearCosine;
  const km = Math.hypot(dLat, dLon);
  return km < 5 ? 35 : km < 25 ? 25 : km < 100 ? 12 : 0;
}

export function searchCoordinate(query: string): GeoPoint | null | undefined {
  const parts = query.trim().match(/^([+-]?\d+(?:\.\d+)?)\s*,\s*([+-]?\d+(?:\.\d+)?)$/);
  if (!parts) return undefined;
  const latitude = Number(parts[1]);
  const longitude = Number(parts[2]);
  return Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180 ? { latitude, longitude } : null;
}
