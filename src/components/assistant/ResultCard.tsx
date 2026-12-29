import { Ionicons } from '@react-native-vector-icons/ionicons';
import { memo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { getPlaceCoordinates, type Place } from '../../data/places';
import { t, tn, tType, tx } from '../../i18n';
import { formatDistance, formatDuration } from '../../i18n/routeUnits';
import type { IconName } from '../../icons';
import { haptics } from '../../services/haptics';
import { spotStop, type TravelRequest, type TravelResult } from '../../services/travelAssistant';
import { Pressable } from '../Pressable';
import { TravelButton } from '../TravelUI';
import { tone } from './tone';

type Stops = Array<{ point: { latitude: number; longitude: number }; place: Place }>;
export type ResultActions = {
  onRoute: (stops: Stops, mode: TravelRequest['mode']) => void;
  onSave: (request: TravelRequest, result: Extract<TravelResult, { kind: 'plan' }>) => void;
  onPlace: (place: Place) => void;
  onHotels: (request: TravelRequest) => void;
};
const icons: Record<TravelResult['kind'], IconName> = { plan: 'calendar-outline', route: 'git-compare-outline', stay: 'bed-outline' };
const names = { plan: 'Gezi planı', route: 'Güzergâh', stay: 'Konaklama' } as const;
const km = (value: number) => formatDistance(value * 1000);
const time = (minutes: number) => formatDuration(minutes * 60);

/** Yanıtın altındaki hesap: gezi planı, güzergâh ya da konaklama. `open`: son yanıtta açık, eskilerde tek satır. */
export const ResultCard = memo(function ResultCard({ request: r, result, calculating, last, actions }: {
  request: TravelRequest; result: TravelResult; calculating: boolean; last: boolean; actions: ResultActions;
}) {
  const [chosen, choose] = useState<boolean>();
  const open = chosen ?? last;
  const [added, setAdded] = useState<readonly string[]>([]);
  const title = result.kind === 'route' ? tx(r.from.name) + ' → ' + tx(r.city.name) : tx(r.city.name) + ' · ' + t(names[result.kind]);
  const summary = result.kind === 'route' ? km(result.km) + ' · ' + time(result.minutes)
    : result.kind === 'plan' ? result.days.length + ' ' + t('Gün') + ' · ' + t('{n} durak', { n: result.days.reduce((sum, day) => sum + day.stops.length, 0) })
    : result.hotels.slice(0, 2).map((hotel) => hotel.place.name).join(' · ');
  return <View style={styles.card}>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => choose(!open)} style={styles.head}>
      <View style={styles.icon}><Ionicons name={icons[result.kind]} size={20} color={tone.accent} /></View>
      <View style={styles.flex}>
        <Text style={styles.title} numberOfLines={2}>{title}</Text>
        <Text style={styles.meta} numberOfLines={1}>{summary}</Text>
      </View>
      <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={tone.accent} />
    </Pressable>
    {!open ? null : result.kind === 'route' ? <>
      <Text style={styles.meta}>{t(result.roads ? 'Yol ağına göre' : 'Yaklaşık mesafe ve süre')}</Text>
      {result.stops?.length ? <View style={styles.day}>
        <Text style={styles.dayTitle}>{t('Yol üstünde uğra')}</Text>
        {result.stops.map(({ place, along }) => {
          const on = added.includes(place.id);
          return <View key={place.id} style={styles.pass}>
            <Pressable accessibilityRole="button" accessibilityHint={t('Haritada aç')} onPress={() => actions.onPlace(place)} style={styles.passMain}>
              <Text style={styles.name} numberOfLines={2}>{tx(place.name)}</Text>
              <Text style={styles.meta} numberOfLines={1}>{[place.typeLabel && tType(place.typeLabel), t('{far} sonra', { far: formatDistance(along) })].filter(Boolean).join(' · ')}</Text>
            </Pressable>
            <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={tx(place.name) + ', ' + t('Rotaya ekle')}
              onPress={() => { haptics.selection(); setAdded(on ? added.filter((id) => id !== place.id) : [...added, place.id]); }} style={styles.round}>
              <Ionicons name={on ? 'checkmark' : 'add'} size={21} color={tone.accent} />
            </Pressable>
          </View>;
        })}
      </View> : null}
      <TravelButton icon="navigate-outline" title={added.length ? tn('{n} durakla haritada aç', added.length) : t('Haritada aç')} onPress={() => actions.onRoute([spotStop(r.from),
        ...(result.stops ?? []).filter(({ place }) => added.includes(place.id)).flatMap(({ place }) => { const point = getPlaceCoordinates(place); return point ? [{ point, place }] : []; }),
        spotStop(r.city)], r.mode)} />
    </> : result.kind === 'plan' ? <>
      {r.named ? null : <Text style={styles.meta}>{t('Keşfet’te seçili bölgene göre hazırlandı. Başka bir yer adı da yazabilirsin.')}</Text>}
      {result.days.map((day, index) => {
        const base = result.bases[index] ?? r.city;
        return <View key={index} style={styles.day}>
          <View style={styles.dayHead}>
            <View style={styles.flex}>
              <Text style={styles.dayTitle}>{index + 1}. {t('Gün')} · {tx(base.name)}</Text>
              <Text style={styles.meta}>{km(day.totalKm)} · {time(day.totalMin)}</Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel={(index + 1) + '. ' + t('Gün') + ', ' + t('Haritada aç')} onPress={() => actions.onRoute([spotStop(base), ...day.stops], r.mode)} style={styles.round}>
              <Ionicons name="map-outline" size={19} color={tone.accent} />
            </Pressable>
          </View>
          {day.stops.map((stop, order) => <Pressable key={stop.place.id} accessibilityRole="button" accessibilityHint={t('Haritada aç')} onPress={() => actions.onPlace(stop.place)} style={styles.stop}>
            <Text style={styles.order}>{order + 1}</Text>
            <Text style={[styles.name, styles.flex]} numberOfLines={2}>{stop.place.name}</Text>
            <Text style={styles.meta}>{time(stop.visitMin)}</Text>
          </Pressable>)}
        </View>;
      })}
      <Text style={styles.meta}>{t('Her gün merkezden başlar. Sürelere ziyaretler dahildir.')}</Text>
      {result.days.length < r.days ? <Text style={styles.meta}>{t('Seçtiğin ölçütlere uyan günler gösteriliyor.')}</Text> : null}
      {calculating ? null : <TravelButton icon="bookmark-outline" title={t('Gezilerime ekle')} onPress={() => actions.onSave(r, result)} />}
    </> : <>
      <Text style={styles.meta}>{t('Merkeze kuş uçuşu mesafe. Fiyat ve müsaitlik için tesise danış.')}{result.offline && !calculating ? ' ' + t('Çevrimdışı') : ''}</Text>
      {result.hotels.map(({ place, meters }) => <Pressable key={place.id} accessibilityRole="button" accessibilityHint={t('Haritada aç')} onPress={() => actions.onPlace(place)} style={styles.stop}>
        <Ionicons name="bed-outline" size={18} color={tone.accent} />
        <Text style={[styles.name, styles.flex]} numberOfLines={2}>{place.name}</Text>
        <Text style={styles.meta}>{formatDistance(meters)}</Text>
        <Ionicons name="chevron-forward" size={15} color={tone.accent} />
      </Pressable>)}
      <TravelButton secondary icon="map-outline" title={t('Haritada aç')} onPress={() => actions.onHotels(r)} />
    </>}
  </View>;
});

const styles = StyleSheet.create({
  card: { padding: 12, gap: 10, borderRadius: 20, borderCurve: 'continuous', backgroundColor: tone.card, borderWidth: 1, borderColor: tone.line },
  flex: { flex: 1, minWidth: 0 },
  head: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10 },
  icon: { width: 40, height: 40, borderRadius: 14, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', backgroundColor: tone.soft },
  title: { color: tone.ink, fontSize: 16, lineHeight: 21, fontWeight: '800', letterSpacing: -0.2 },
  meta: { color: tone.muted, fontSize: 13, lineHeight: 18, flexShrink: 1 },
  day: { gap: 2, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: tone.line },
  dayHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dayTitle: { color: tone.ink, fontSize: 15, lineHeight: 20, fontWeight: '800' },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: tone.soft },
  stop: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 10 },
  pass: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 10 },
  passMain: { flex: 1, minWidth: 0, minHeight: 48, justifyContent: 'center' },
  order: { width: 26, lineHeight: 26, borderRadius: 13, overflow: 'hidden', textAlign: 'center', color: tone.accent, backgroundColor: tone.soft, fontSize: 13, fontWeight: '800' },
  name: { color: tone.ink, fontSize: 15, lineHeight: 20, fontWeight: '600' },
});
