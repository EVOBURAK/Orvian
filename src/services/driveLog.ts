import { useCallback } from 'react';
import { useStored } from '../features/storage';

/*
 * SÜRÜŞ GÜNLÜĞÜ (9 Aralık 2026): tamamlanan her navigasyon (varışa ulaşılan) cihazda kaydedilir: nereye, ne zaman,
 * kaç km, ne kadar sürdü, araçtaysa tahmini yakıtı. Varış kartında "bu ay" özeti, Ayarlar › Sürüş raporu'nda aylık rapor. Sunucuya gitmez.
 */
export type DriveEntry = {
  id: string;
  to: string;
  mode: string;
  startedAt: number;
  endedAt: number;
  meters: number;
  /** Araçla yolculukta garajdaki araca göre tahmin (services/garage driveFuel). */
  fuel?: number;
  unit?: string;
  cost?: number;
  car?: string;
  /** İş yolculuğu olarak işaretlendi. */
  work?: boolean;
};

const KEY = 'nav.drives';
const MAX_ENTRIES = 1000;
// 200 m'den kısa "yolculuklar" (rota başlar başlamaz varış) günlüğü kirletmesin.
const MIN_METERS = 200;

export function useDriveLog() {
  const [drives, setDrives, loaded] = useStored<DriveEntry[]>(KEY, []);
  const record = useCallback((entry: Omit<DriveEntry, 'id'>) => {
    // Kayıt okunmadan yazılırsa eski geçmiş boş listeyle ezilirdi.
    if (!loaded || entry.meters < MIN_METERS || entry.endedAt <= entry.startedAt) return;
    setDrives((current) => [{ ...entry, id: entry.startedAt.toString(36) }, ...current.filter((item) => item.startedAt !== entry.startedAt)].slice(0, MAX_ENTRIES));
  }, [loaded, setDrives]);
  const remove = useCallback((id: string) => setDrives((current) => current.filter((item) => item.id !== id)), [setDrives]);
  const setWork = useCallback((id: string, work: boolean) => setDrives((current) => current.map((item) => item.id === id ? { ...item, work: work || undefined } : item)), [setDrives]);
  const clear = useCallback(() => setDrives([]), [setDrives]);
  return { drives, record, remove, setWork, clear, loaded };
}

/**
 * KİŞİSEL TEMPO (15 Aralık 2026): her kip için "rota tahmininin kaç katında varıyorsun". Varışta yolculuğun ölçülen
 * temposuyla yavaşça güncellenir (routing/eta.learnPace); sonraki navigasyonda kalan süre baştan buna göre gösterilir.
 */
export function usePersonalPace() {
  // v2 (24 Aralık 2026): rota süreleri gerçekçi modele geçti (routing/roads.ts). Eski iyimser tahmine göre öğrenilen
  // çarpan (şehirde 1,2–1,4) yeni süreyi bir kez daha uzatırdı; tempo baştan öğrenilir.
  const [paces, setPaces, loaded] = useStored<Record<string, number>>('nav.pace.v2', {});
  const learn = useCallback((mode: string, next: number) => {
    if (!loaded) return;
    setPaces((current) => ({ ...current, [mode]: next }));
  }, [loaded, setPaces]);
  const reset = useCallback(() => setPaces({}), [setPaces]);
  return { paces, learn, reset };
}

/** Verilen andan bu yana yapılan yolculukların toplamı. */
export function driveTotals(drives: readonly DriveEntry[], since = 0) {
  let count = 0;
  let meters = 0;
  let seconds = 0;
  for (const drive of drives) {
    if (drive.endedAt < since) continue;
    count += 1;
    meters += drive.meters;
    seconds += (drive.endedAt - drive.startedAt) / 1000;
  }
  return { count, meters, seconds };
}

/** Bu ayın ilk anı (yerel saat). */
export function monthStart(now = new Date()) {
  return new Date(now.getFullYear(), now.getMonth(), 1).getTime();
}

export type DriveMonth = {
  drives: DriveEntry[];
  count: number; meters: number; seconds: number;
  /** Ortalama hız (km/sa); yalnız araç yolculuklarından. */
  speed?: number;
  /** Birim başına yakıt: { L: 42.1 }. Aynı ayda hem akaryakıtlı hem elektrikli araç kullanılmış olabilir. */
  fuel: Record<string, number>;
  cost: number; workMeters: number;
  longest?: DriveEntry;
  /** Ayın her günü için metre. */
  days: number[];
};
/** Bir ayın raporu. `month` ayın ilk anı (monthStart). */
export function driveMonth(all: readonly DriveEntry[], month: number): DriveMonth {
  const from = new Date(month);
  const until = new Date(from.getFullYear(), from.getMonth() + 1, 1).getTime();
  const out: DriveMonth = { drives: [], count: 0, meters: 0, seconds: 0, fuel: {}, cost: 0, workMeters: 0,
    days: Array.from({ length: new Date(from.getFullYear(), from.getMonth() + 1, 0).getDate() }, () => 0) };
  let carMeters = 0, carSeconds = 0;
  for (const drive of all) {
    if (drive.startedAt < month || drive.startedAt >= until) continue;
    const seconds = (drive.endedAt - drive.startedAt) / 1000;
    out.drives.push(drive);
    out.count += 1; out.meters += drive.meters; out.seconds += seconds;
    out.days[new Date(drive.startedAt).getDate() - 1] += drive.meters;
    if (drive.mode === 'Araç') { carMeters += drive.meters; carSeconds += seconds; }
    if (drive.fuel && drive.unit) out.fuel[drive.unit] = (out.fuel[drive.unit] ?? 0) + drive.fuel;
    if (drive.cost) out.cost += drive.cost;
    if (drive.work) out.workMeters += drive.meters;
    if (!out.longest || drive.meters > out.longest.meters) out.longest = drive;
  }
  if (carSeconds > 300) out.speed = Math.round(carMeters / carSeconds * 3.6);
  return out;
}

/** Noktalı virgüllü tablo: Türkçe Excel ondalık virgülü ve bu ayracı bekler. Formül gibi başlayan ad düz metin olsun diye boşlukla başlar. */
export function drivesCsv(drives: readonly DriveEntry[], titles: { head: readonly string[]; work: string; personal: string; mode: (mode: string) => string }) {
  const cell = (value: string | number | undefined) => {
    const text = typeof value === 'number' ? String(value).replace('.', ',') : (value ?? '').replace(/^[=+\-@\t\r]/, ' $&');
    return /[;"\n\r]/.test(text) ? '"' + text.replaceAll('"', '""') + '"' : text;
  };
  const two = (value: number) => String(value).padStart(2, '0');
  const rows = [...drives].sort((a, b) => a.startedAt - b.startedAt).map((drive) => {
    const at = new Date(drive.startedAt);
    return [two(at.getDate()) + '.' + two(at.getMonth() + 1) + '.' + at.getFullYear(), two(at.getHours()) + ':' + two(at.getMinutes()), drive.to, titles.mode(drive.mode),
      Math.round(drive.meters / 100) / 10, Math.round((drive.endedAt - drive.startedAt) / 60_000), drive.fuel, drive.unit, drive.cost, drive.car, drive.work ? titles.work : titles.personal].map(cell).join(';');
  });
  // BOM: Excel Türkçe harfleri doğru okusun.
  return '\uFEFF' + [titles.head.map(cell).join(';'), ...rows].join('\r\n') + '\r\n';
}
