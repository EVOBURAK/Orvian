export type CityRow = readonly [key: string, id: number, name: string, countryCode: string, area: string, latitude: number, longitude: number, population: number];
type CountryRow = readonly [code: string, name: string, english: string, capital: string, latitude: number, longitude: number, aliases: string[]];
export type HeritageRow = readonly [id: number, name: string, province: string, kind: string, latitude: number, longitude: number];

const catalog = require('./geonames-index.json') as {
  countries: readonly CountryRow[];
  heritage: readonly HeritageRow[];
};

export const searchCatalog = {
  ...catalog,
  // Açılışta ülke adları ve tarihî yerler kullanılır. Şehir dizini gerektiğinde yüklenir.
  get cities(): readonly CityRow[] {
    return require('./geonames-cities.json') as readonly CityRow[];
  },
  get turkeyCities(): readonly CityRow[] {
    return require('./geonames-turkey-cities.json') as readonly CityRow[];
  },
};

export function normalizeSearch(value: string) {
  return value.normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g, '')
    .replace(/ı/g, 'i').replace(/['’]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}
