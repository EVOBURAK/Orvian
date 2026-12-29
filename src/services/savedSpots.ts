import { useCallback } from 'react';
import { useStored } from '../features/storage';
import type { IconName } from '../icons';
import type { GeoPoint } from './geocoding';
import { currentLocale, t } from '../i18n';

/*
 * KAYITLI NOKTALAR (2 Aralık 2026): Ev, İş ve Aracım (park yeri).
 * - Ev / İş: haritada basılı tutup bırakılan raptiyeden kaydedilir; rota aramasında tek dokunuşla varış/başlangıç olur.
 * - Aracım: araçla navigasyonda varınca kendiliğinden kaydedilir (park ettiğin yer), raptiyeden elle de kaydedilir.
 *   Haritada "P" işareti; dokununca "Aracıma yürü" yaya rotası açar.
 * Yalnız cihazda saklanır (roamly.tool.map.spots).
 */
export type SpotKind = 'home' | 'work' | 'car';
export type SavedSpot = { point: GeoPoint; name: string; at: number };
export type SavedSpots = Partial<Record<SpotKind, SavedSpot>>;

export const spotKinds: SpotKind[] = ['home', 'work', 'car'];

export const spotMeta: Record<SpotKind, { label: string; icon: IconName; glyph: string; symbol: string; color: string; saveLabel: string }> = {
  home: { label: 'Ev', icon: 'home', glyph: 'Ev', symbol: '🏠', color: '#522AA2', saveLabel: 'Ev yap' },
  work: { label: 'İş', icon: 'briefcase', glyph: 'İş', symbol: '💼', color: '#3B1F73', saveLabel: 'İş yap' },
  car: { label: 'Aracım', icon: 'car', glyph: 'P', symbol: 'P', color: '#0A84FF', saveLabel: 'Park yerim' },
};

export function useSavedSpots() {
  const [spots, setSpots] = useStored<SavedSpots>('map.spots', {});
  const save = useCallback((kind: SpotKind, spot: SavedSpot) => setSpots((current) => ({ ...current, [kind]: spot })), [setSpots]);
  const clear = useCallback((kind: SpotKind) => setSpots((current) => {
    const next = { ...current };
    delete next[kind];
    return next;
  }), [setSpots]);
  return { spots, save, clear };
}

/** "14:32" ya da "dün 14:32" ya da "3 gün önce": park yerinin ne zaman kaydedildiği. */
export function spotAge(at: number, now = Date.now()) {
  const date = new Date(at);
  const time = date.toLocaleTimeString(currentLocale(), { hour: '2-digit', minute: '2-digit' });
  const days = Math.floor((new Date(now).setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 86_400_000);
  if (days <= 0) return t('bugün {time}', { time });
  if (days === 1) return t('dün {time}', { time });
  return t('{n} gün önce', { n: days });
}
