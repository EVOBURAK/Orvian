type CityRow = readonly [key: string, id: number, name: string, countryCode: string, area: string, latitude: number, longitude: number, population: number];
type CountryRow = readonly [code: string, name: string, english: string, capital: string, latitude: number, longitude: number, aliases: string[]];
type HeritageRow = readonly [id: number, name: string, province: string, kind: string, latitude: number, longitude: number];

export const searchCatalog = require('./geonames-index.json') as {
  cities: readonly CityRow[];
  countries: readonly CountryRow[];
  heritage: readonly HeritageRow[];
};

export function normalizeSearch(value: string) {
  return value.normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g, '')
    .replace(/ı/g, 'i').replace(/['’]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}
