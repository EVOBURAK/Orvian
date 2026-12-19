import { lowerTr, upperTr } from './turkishCase';
import type { GeoPoint } from '../services/geocoding';
import { distanceMeters } from '../services/mapGeometry';
import { getPlaceCoordinates } from './places';
import type { Place } from './places';
import { provincePlateAt } from './provinceLocation';
import { provinces } from './provinces';
import type { GeoRegion } from './provinces';

export type BadgeCity = {
  id: string;
  name: string;
  area: string;
  mark: string;
  ink: string;
  paper: string;
  plate?: number;
  point?: GeoPoint;
  countryCode?: string;
};

const regionTones: Record<GeoRegion, [ink: string, paper: string]> = {
  Marmara: ['#225752', '#E1EEEA'],
  Ege: ['#885235', '#F3E5D0'],
  Akdeniz: ['#883E2D', '#F6E3DA'],
  'İç Anadolu': ['#80562D', '#F1E5D3'],
  Karadeniz: ['#2E5940', '#E3EDE2'],
  'Doğu Anadolu': ['#535279', '#EBE8F5'],
  'Güneydoğu Anadolu': ['#8A4A35', '#F5E7D9'],
};

const provincialCities: BadgeCity[] = provinces.map(({ plate, name, region, point }) => {
  const [ink, paper] = regionTones[region];
  return { id: 'tr-' + plate, name, area: region, mark: String(plate).padStart(2, '0'), ink, paper, plate, point, countryCode: 'TR' };
});

function fold(text: string) {
  return lowerTr(text.trim()).normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '').replace(/ı/g, 'i').replace(/['’]/g, '');
}

type InternationalCity = BadgeCity & { aliases: string[]; point: GeoPoint; radius: number };
const worldTones = [
  ['#225752', '#E1EEEA'],
  ['#833F30', '#F5E4DB'],
  ['#3C5873', '#E2EAF3'],
  ['#755728', '#F0E7D7'],
];

function worldCity(name: string, countryCode: string, area: string): BadgeCity {
  const key = fold(name).replace(/\s+/g, '-');
  const toneIndex = Array.from(key).reduce((sum, letter) => sum + letter.codePointAt(0)!, 0) % worldTones.length;
  const [ink, paper] = worldTones[toneIndex];
  const mark = upperTr(Array.from(name.replace(/\s+/g, '')).slice(0, 2).join(''));
  return { id: countryCode.toLowerCase() + '-' + key, name, area, mark, ink, paper, countryCode };
}

function knownWorld(name: string, countryCode: string, area: string, latitude: number, longitude: number, radius: number, aliases: string[] = []): InternationalCity {
  return { ...worldCity(name, countryCode, area), point: { latitude, longitude }, radius, aliases: [name, ...aliases].map(fold) };
}

const foreignCities = [
  knownWorld('Roma', 'IT', 'İtalya', 41.90, 12.50, 22_000, ['Rome']),
  knownWorld('Amalfi', 'IT', 'İtalya', 40.63, 14.60, 1_800),
  knownWorld('Lauterbrunnen', 'CH', 'İsviçre', 46.59, 7.91, 2_500),
  knownWorld('Geiranger', 'NO', 'Norveç', 62.10, 7.21, 3_500, ['Geirangerfjord']),
  knownWorld('Paris', 'FR', 'Fransa', 48.86, 2.35, 14_000),
  knownWorld('Londra', 'GB', 'Birleşik Krallık', 51.51, -0.13, 24_000, ['London']),
  knownWorld('Berlin', 'DE', 'Almanya', 52.52, 13.40, 18_000),
  knownWorld('Barselona', 'ES', 'İspanya', 41.39, 2.17, 9_000, ['Barcelona']),
  knownWorld('Kyoto', 'JP', 'Japonya', 35.01, 135.77, 19_000, ['Kyōto']),
  knownWorld('New York', 'US', 'ABD', 40.71, -74.01, 20_000, ['New York City']),
  knownWorld('Zürih', 'CH', 'İsviçre', 47.38, 8.54, 9_000, ['Zürich', 'Zurich']),
  knownWorld('Bergen', 'NO', 'Norveç', 60.39, 5.32, 12_000),
];

const internationalByMarker: Record<string, string> = {
  'amalfi-cathedral': 'it-amalfi',
  lauterbrunnen: 'ch-lauterbrunnen',
  geirangerfjord: 'no-geiranger',
};

export const badgeCities: BadgeCity[] = [...provincialCities, ...foreignCities];
const byId = new Map(badgeCities.map((city) => [city.id, city]));
const provinceByName = new Map(provinces.map((province) => [fold(province.name), province]));

function findCityProvince(label: string) {
  const text = fold(label).replace(/\s+(ili|province)$/u, '');
  return provinceByName.get(text);
}

function findTurkishCity(place: Place, point: GeoPoint | undefined) {
  const code = place.locality?.countryCode;
  const country = fold(place.country);
  if (code && code !== 'TR') return undefined;
  const namedTurkey = code === 'TR' || country === 'turkiye' || country === 'turkey' || country === 'tr';
  const plate = point && provincePlateAt(point);
  if (plate) return byId.get('tr-' + plate);
  if (!namedTurkey) return undefined;

  // A named province covers old visits without coordinates and markers slightly off the coast.
  const district = place.district.split(/[·,]/);
  const stated = [place.locality?.province, ...district, place.region]
    .flatMap((name) => name ? [findCityProvince(name)] : [])
    .find((province) => province && (!point || distanceMeters(point, province.point) < 200_000));
  return stated ? byId.get('tr-' + stated.plate) : undefined;
}

export function cityForPlace(place: Place): BadgeCity | undefined {
  const point = getPlaceCoordinates(place);
  const known = byId.get(internationalByMarker[place.id]);
  if (known) return known;

  const province = findTurkishCity(place, point);
  if (province) return province;

  const locality = place.locality;
  if (locality?.countryCode === 'TR') return undefined;
  const name = locality ? fold(locality.name) : '';
  const knownCity = foreignCities.find((city) => locality && locality.countryCode === city.countryCode && city.aliases.includes(name))
    ?? (point ? foreignCities.find((city) => (!locality || !locality.countryCode || locality.countryCode === city.countryCode) && distanceMeters(point, city.point) < city.radius) : undefined);
  if (knownCity) return knownCity;
  if (!locality?.countryCode || !locality.name.trim()) return undefined;

  return worldCity(locality.name.trim(), locality.countryCode, locality.country ?? locality.countryCode);
}

export type CityProgress = { city: BadgeCity; places: Place[] };

export function collectCityBadges(visitedPlaces: Place[]) {
  const collection = new Map<string, CityProgress>();
  for (const place of visitedPlaces) {
    const city = cityForPlace(place);
    if (!city) continue;
    const entry = collection.get(city.id);
    if (entry) {
      if (!entry.places.some((item) => item.id === place.id)) entry.places.push(place);
    } else collection.set(city.id, { city, places: [place] });
  }
  return collection;
}
