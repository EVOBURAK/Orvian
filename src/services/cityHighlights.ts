import type { Place } from '../data/places';
import { findProvince } from '../data/provinces';
import { catalogPlace, catalogTop, prepareMapCatalog } from '../data/turkeyPlaces';
import type { GeoPoint } from './geocoding';

/**
 * Seçilen şehrin en bilinen yerleri (Vikipedi dil sayısı + UNESCO), ağsız: il adıyla seçildiyse ilin tamamından, değilse
 * noktanın 65 km çevresinden. Keşfet'in taraması yalnız merkezin 20 km çevresini getirir; Efes ile Bergama bu yüzden yoktu.
 */
export async function cityHighlights(name: string, point: GeoPoint, signal: AbortSignal, limit = 80): Promise<Place[]> {
  if (!await prepareMapCatalog(signal) || signal.aborted) return [];
  const plate = findProvince(name)?.plate;
  const rows = catalogTop(plate ? { plates: [plate], minLinks: 2 } : { point, meters: 65_000, minLinks: 3 }, limit);
  return rows.flatMap((index) => catalogPlace(index) ?? []);
}
