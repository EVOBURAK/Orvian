import { useCallback } from 'react';
import { useStored } from '../features/storage';

/*
 * SÜRÜŞ GÜNLÜĞÜ (9 Aralık 2026): tamamlanan her navigasyon (varışa ulaşılan) cihazda kaydedilir: nereye, ne zaman,
 * kaç km, ne kadar sürdü. Varış kartında "bu ay" özeti, Ayarlar › Rota ve navigasyon'da geçmiş. Sunucuya gitmez.
 */
export type DriveEntry = {
  id: string;
  to: string;
  mode: string;
  startedAt: number;
  endedAt: number;
  meters: number;
};

const KEY = 'nav.drives';
const MAX_ENTRIES = 200;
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
  const clear = useCallback(() => setDrives([]), [setDrives]);
  return { drives, record, remove, clear, loaded };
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
