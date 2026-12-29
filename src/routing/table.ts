import { distanceMeters } from './geo';
import type { GeoPoint } from './geo';
import { requestJson } from './http';
import { osrmService } from './providers/endpoint';
import { waitForServiceSlot } from './queue';

/*
 * YOL SÜRESİ TABLOSU (27 Aralık 2026): birkaç başlangıçtan çok sayıda yere tek istek ("Ortada buluşalım", "Kaç saatlik yol?").
 * travelMatrix gün planı içindir: her noktayı her noktaya sorar, en çok 25 nokta. Burada yalnız başlangıç → yer sorulur.
 * Servis ölçümü (27 Aralık 2026):
 *  - OSRM: süre uygulamanın çizdiği rotanın 0,85–1,10 katı (10 yolculuk, 16–480 km; ekranda "≈"). 260 yer 0,3 sn. Sunucu adres başına
 *    10 saniyede bir tablo verir, erken gelen istek sırasını bekler: bu yüzden çok yer TEK istekte sorulur, zaman aşımı 14 sn.
 *  - Valhalla kullanılmaz: süreleri 1,2–1,6 kat uzun, 60 km'den uzak yolların çoğunu boş döndürüyor, 150 km'den uzağı reddediyor.
 * Cevap gelmezse kuş uçuşundan tahmin döner (`roads: false`).
 */
export type DriveTable = {
  /** [başlangıç][yer] saniye ve metre; ulaşılamayan null */
  seconds: Array<Array<number | null>>;
  meters: Array<Array<number | null>>;
  /** Yerin en yakın araç yoluna uzaklığı (m). */
  snapMeters: number[];
  /** true: gerçek yol ağı; false: kuş uçuşu tahmini */
  roads: boolean;
};
/** Tek istekteki en çok yer (adres 5 KB'ı geçmesin). */
export const TABLE_MAX_TARGETS = 260;

/** Yakın yol yavaş (şehir içi), uzun yol hızlıdır: 10 km ≈ 43, 100 km ≈ 74 km/sa. */
function guess(from: GeoPoint, to: GeoPoint) {
  const meters = distanceMeters(from, to) * 1.32;
  const speed = 40 + Math.min(44, meters / 1000 * .34);
  return { meters, seconds: meters / 1000 / speed * 3600 };
}

type TableResponse = { code?: string; durations?: Array<Array<number | null>>; distances?: Array<Array<number | null>>; destinations?: Array<{ distance?: number }> };

/** Araçla süre ve mesafe. Hata olursa tahmin döner (fırlatmaz, iptal hariç). */
export async function driveTable(from: GeoPoint[], to: GeoPoint[], signal?: AbortSignal, timeoutMs = 14_000): Promise<DriveTable> {
  const targets = to.slice(0, TABLE_MAX_TARGETS);
  if (from.length && targets.length) {
    const path = [...from, ...targets].map((point) => point.longitude.toFixed(4) + ',' + point.latitude.toFixed(4)).join(';');
    const range = (start: number, count: number) => Array.from({ length: count }, (_, index) => start + index).join(';');
    try {
      await waitForServiceSlot('osrm', signal);
      const body = await requestJson<TableResponse>(osrmService('routed-car', 'table') + path
        + '?annotations=duration,distance&sources=' + range(0, from.length)
        // Tek başlangıçta hedef listesi yazılmaz (adres uzar): bütün noktalar hedeftir, ilk sütun başlangıcın kendisi.
        + (from.length > 1 ? '&destinations=' + range(from.length, targets.length) : ''),
      // Sağlığı ayrı tutulur: sırada bekletilen tablo, rota hesabında aynı sunucuyu "cevap vermiyor" saydırmasın.
      { signal, headers: { Accept: 'application/json', 'User-Agent': 'Roamly-Discovery/1.0' } }, timeoutMs, 'osrm-table');
      if (body.code === 'Ok' && body.durations?.length === from.length && body.distances) {
        const skip = from.length > 1 ? 0 : 1;
        return { seconds: body.durations.map((row) => row.slice(skip)), meters: body.distances.map((row) => row.slice(skip)),
          snapMeters: targets.map((_, index) => body.destinations?.[index + skip]?.distance ?? 0), roads: true };
      }
    } catch (error) {
      if (signal?.aborted) throw error;
    }
  }
  const cells = from.map((start) => targets.map((end) => guess(start, end)));
  return { seconds: cells.map((row) => row.map((cell) => cell.seconds)), meters: cells.map((row) => row.map((cell) => cell.meters)), snapMeters: targets.map(() => 0), roads: false };
}
