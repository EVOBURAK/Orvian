import { townsAlong } from '../core';
import { searchCatalog } from '../data/searchCatalog';
import type { GeoPoint } from './geocoding';

/**
 * Rotanın geçtiği şehir ve ilçeler (ör. Manisa → İstanbul: Akhisar, Kırkağaç, Soma, Balıkesir, Susurluk,
 * Karacabey, Bursa, Gemlik, Orhangazi, Yalova/Gebze …). Uygulamadaki GeoNames kataloğundan, internetsiz hesaplanır.
 * Büyük şehirler rotadan daha uzakta olsa da (çevre yolundan geçilir) listeye girer; küçük yerler yalnızca yola yakınsa.
 * Hesap Rust çekirdeğinde (core/orvian-core/src/towns.rs); burada yalnız adlar eklenir.
 */
export type RouteTown = {
  id: string;
  name: string;
  province: string;
  point: GeoPoint;
  /** Rotanın bu yerleşime en yakın geçtiği nokta (şehre dokununca harita buraya gider). */
  routePoint?: GeoPoint;
  population: number;
  /** Başlangıçtan rota boyunca uzaklık. */
  alongMeters: number;
  /** Rota çizgisine uzaklık. */
  offsetMeters: number;
  role: 'start' | 'via' | 'end';
};

function provinceName(area: string) {
  return area.replace(/ Province$/, '').replace(/^Istanbul$/, 'İstanbul').replace(/^Izmir$/, 'İzmir');
}

export function townsAlongRoute(route: GeoPoint[], options: { minPopulation?: number; limit?: number } = {}): RouteTown[] {
  if (route.length < 2) return [];
  const cities = searchCatalog.cities;
  const found = townsAlong(route, cities, (city) => [city[5], city[6], city[7]], options.minPopulation ?? 8_000, options.limit ?? 30);
  return found.map(({ city: index, along, offset, routePoint, role }) => {
    const [, id, name, , area, latitude, longitude, population] = cities[index];
    return { id: 'town-' + id, name: provinceName(name), province: provinceName(area), point: { latitude, longitude }, population,
      routePoint, alongMeters: along, offsetMeters: offset, role };
  });
}
