import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Pressable } from './Pressable';
import { getPlaceCoordinates as coordinatesOf } from '../data/places';
import type { Place } from '../data/places';
import { haptics } from '../services/haptics';
import { catalogLodging, getAreaLodging } from '../services/mapLayers';
import { distanceMeters } from '../services/mapGeometry';
import type { RouteTown } from '../services/routeTowns';
import { arrivalTime, formatDistance } from '../i18n/routeUnits';
import { colors, spacing } from '../theme';
import { ui } from './ScreenKit';

import { t, tn, tType, tx } from '../i18n';
type Props = {
  towns: RouteTown[];
  /** Rotanın toplam süresi ve uzunluğu: her şehre tahmini varış saati için. */
  durationSeconds: number;
  distanceMeters: number;
  /** Rota boyunca mesafe → kalkıştan saniye (adım süreleriyle; yoksa düz oran). */
  timeAt?: (alongMeters: number) => number;
  tone: string;
  onShowTown: (town: RouteTown) => void;
  onShowPlace: (place: Place) => void;
  onAddStay: (place: Place) => void;
};

type Stays = { status: 'loading' | 'ready' | 'error'; places: Place[] };

/**
 * "Yol üstündeki şehirler": rota sırasıyla şehir/ilçeler, her birine kaç km sonra ve saat kaçta varılacağı.
 * Şehre dokununca o şehirdeki oteller, pansiyonlar ve kamp alanları (OpenStreetMap) açılır; durak olarak eklenebilir.
 */
export function RouteTowns({ towns, durationSeconds, distanceMeters: total, timeAt, tone, onShowTown, onShowPlace, onAddStay }: Props) {
  const [open, setOpen] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [stays, setStays] = useState<Record<string, Stays>>({});
  const tasks = useRef(new Map<string, AbortController>());

  useEffect(() => () => { tasks.current.forEach((controller) => controller.abort()); }, []);

  function loadStays(town: RouteTown) {
    if (stays[town.id]?.status === 'ready' || tasks.current.has(town.id)) return;
    const controller = new AbortController();
    tasks.current.set(town.id, controller);
    const span = town.population >= 500_000 ? 0.16 : town.population >= 100_000 ? 0.1 : 0.07;
    const area = { ...town.point, latitudeDelta: span, longitudeDelta: span * 1.25 };
    const sort = (found: Place[]) => found
      .map((place) => ({ place, distance: coordinatesOf(place) ? distanceMeters(town.point, coordinatesOf(place)!) : Number.MAX_VALUE }))
      .sort((a, b) => (Number(b.place.details?.stars?.[0] ?? 0) - Number(a.place.details?.stars?.[0] ?? 0)) || a.distance - b.distance)
      .map(({ place }) => place);
    // Hazır otel kataloğu hemen görünür; canlı OSM sonucu gelince yerine geçer. En çok 9 sn beklenir: eskiden sunucu
    // cevap vermeyince "konaklamaları aranıyor…" sonsuza kadar dönüyordu.
    let latest = sort(catalogLodging(area));
    setStays((current) => ({ ...current, [town.id]: { status: 'loading', places: latest } }));
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; controller.abort(); }, 9_000);
    getAreaLodging(area, town.province, controller.signal, (partial) => { latest = sort(partial); })
      .then((found) => { setStays((current) => ({ ...current, [town.id]: { status: 'ready', places: sort(found) } })); })
      .catch(() => {
        if (controller.signal.aborted && !timedOut) return;
        setStays((current) => ({ ...current, [town.id]: latest.length || timedOut ? { status: 'ready', places: latest } : { status: 'error', places: [] } }));
      })
      .finally(() => { clearTimeout(timer); tasks.current.delete(town.id); });
  }

  if (!towns.length) return null;
  const shown = all ? towns : towns.slice(0, 8);
  const now = new Date();
  // Saat adım süreleriyle: otoyolda hızlı, şehir içinde yavaş kesimler ayrı (eskiden toplam süre × mesafe oranıydı).
  const etaAt = (town: RouteTown) => arrivalTime(timeAt ? timeAt(town.alongMeters) : total > 0 ? durationSeconds * (town.alongMeters / total) : 0, now);

  return <View style={styles.wrap}>
    <View style={styles.head}>
      <Text style={[ui.eyebrow, styles.flex]}>{t('YOL ÜSTÜNDEKİ ŞEHİRLER')}</Text>
      <Text style={ui.muted}>{tn('{n} yer', towns.length)}</Text>
    </View>
    {shown.map((town, index) => {
      const expanded = open === town.id;
      const state = stays[town.id];
      const last = index === shown.length - 1 && (all || towns.length <= 8);
      return <View key={town.id}>
        <View style={styles.row}>
        <Pressable accessibilityRole="button"
          accessibilityLabel={[town.name, town.province, formatDistance(town.alongMeters)].join(', ') + ', ' + t('tahmini {time}. Haritada rotanın geçtiği yeri göster', { time: etaAt(town) })}
          onPress={() => { onShowTown(town); loadStays(town); }}
          style={styles.rowMain}>
          <View style={styles.rail}>
            <View style={[styles.dot, town.role !== 'via' && { backgroundColor: tone, borderColor: tone, width: 14, height: 14, borderRadius: 7 }, town.population >= 500_000 && town.role === 'via' && styles.dotBig]} />
            {!last ? <View style={styles.line} /> : null}
          </View>
          <View style={styles.flex}>
            <Text style={[ui.itemTitle, town.population >= 100_000 && styles.bold]} numberOfLines={1}>{town.name}</Text>
            <Text style={ui.muted} numberOfLines={1}>
              {[town.province !== town.name ? town.province : '', town.role === 'start' ? t('başlangıç') : town.alongMeters < 1000 ? '' : formatDistance(town.alongMeters),
                town.role === 'start' ? '' : '≈ ' + etaAt(town)].filter(Boolean).join(' · ')}
            </Text>
          </View>
          <Ionicons name="map-outline" size={15} color={tone} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded }} accessibilityLabel={t('{name} konaklama yerleri', { name: town.name })} hitSlop={6}
          onPress={() => { haptics.selection(); const next = expanded ? null : town.id; setOpen(next); if (next) loadStays(town); }} style={styles.stayToggle}>
          <Ionicons name="bed-outline" size={15} color={expanded ? tone : colors.muted} />
          <Ionicons name={expanded ? 'chevron-up' : 'chevron-down'} size={14} color={colors.muted} />
        </Pressable>
        </View>
        {expanded ? <View style={styles.stays}>
          {!state || (state.status === 'loading' && !state.places.length) ? <View style={styles.inline}><ActivityIndicator size="small" color={colors.green} /><Text style={ui.muted}>{t('{name} konaklamaları aranıyor…', { name: town.name })}</Text></View> : null}
          {state?.status === 'error' ? <Text style={ui.muted}>{t('Konaklama yerleri yüklenemedi. Tekrar dokun.')}</Text> : null}
          {state?.status === 'ready' && !state.places.length ? <Text style={ui.muted}>{t('{name} çevresinde kayıtlı konaklama yeri bulunamadı.', { name: town.name })}</Text> : null}
          {state && state.status !== 'error' ? state.places.slice(0, 5).map((place) => <Pressable key={place.id} accessibilityRole="button" onPress={() => onShowPlace(place)} style={styles.stay}>
            <View style={[styles.stayIcon, { backgroundColor: colors.paleCoral }]}><Ionicons name={place.icon} size={15} color={colors.coral} /></View>
            <View style={styles.flex}>
              <Text style={styles.stayName} numberOfLines={1}>{tx(place.name)}</Text>
              <Text style={ui.muted} numberOfLines={1}>{[place.typeLabel && tType(place.typeLabel), place.details?.stars ? tn('{n} yıldız', parseInt(place.details.stars, 10), { n: place.details.stars }) : '',
                coordinatesOf(place) ? t('{d} merkeze', { d: formatDistance(distanceMeters(town.point, coordinatesOf(place)!)) }) : ''].filter(Boolean).join(' · ')}</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={t('{name} durak olarak ekle', { name: place.name })} hitSlop={8} onPress={() => { haptics.light(); onAddStay(place); }} style={[styles.add, { borderColor: tone }]}>
              <Ionicons name="add" size={16} color={tone} />
            </Pressable>
          </Pressable>) : null}
          {state?.status === 'ready' && state.places.length > 5 ? <Text style={ui.muted}>{tn('+{n} konaklama daha haritada.', state.places.length - 5)}</Text> : null}
          <Pressable accessibilityRole="button" onPress={() => { haptics.selection(); if (state?.status === 'error') { setStays((current) => { const next = { ...current }; delete next[town.id]; return next; }); loadStays(town); } else onShowTown(town); }} style={styles.mapLink}>
            <Ionicons name={state?.status === 'error' ? 'refresh' : 'map-outline'} size={15} color={tone} />
            <Text style={[styles.mapLinkText, { color: tone }]}>{state?.status === 'error' ? t('Yeniden dene') : t('{name} ve konaklamaları haritada göster', { name: town.name })}</Text>
          </Pressable>
        </View> : null}
      </View>;
    })}
    {towns.length > 8 ? <Pressable accessibilityRole="button" onPress={() => { haptics.selection(); setAll((value) => !value); }} style={styles.more}>
      <Text style={[styles.mapLinkText, { color: tone }]}>{all ? t('Daha az göster') : t('Tüm şehirleri göster ({n})', { n: towns.length })}</Text>
    </Pressable> : null}
  </View>;
}

const styles = StyleSheet.create({
  wrap: { gap: 0 },
  head: { flexDirection: 'row', alignItems: 'center', marginBottom: spacing.xs },
  flex: { flex: 1, minWidth: 0 },
  bold: { fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 50 },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 50 },
  stayToggle: { flexDirection: 'row', alignItems: 'center', gap: 2, minWidth: 44, minHeight: 44, justifyContent: 'center' },
  rail: { width: 16, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  dot: { width: 10, height: 10, borderRadius: 5, borderWidth: 2, borderColor: colors.green, backgroundColor: colors.surface, zIndex: 1 },
  dotBig: { width: 13, height: 13, borderRadius: 7 },
  line: { position: 'absolute', top: '50%', bottom: -25, width: 2, backgroundColor: colors.line },
  stays: { marginLeft: 16 + spacing.sm, paddingBottom: spacing.sm, gap: 6 },
  inline: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 32 },
  stay: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 46 },
  stayIcon: { width: 30, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  stayName: { fontSize: 15, fontWeight: '600', color: colors.ink },
  add: { width: 32, height: 32, borderRadius: 16, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  mapLink: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36 },
  mapLinkText: { fontSize: 14, fontWeight: '600' },
  more: { minHeight: 40, justifyContent: 'center' },
});
