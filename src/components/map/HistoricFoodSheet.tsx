import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Alert } from '../../services/appAlert';
import { Pressable } from '../Pressable';
import type { Place } from '../../data/places';
import type { RegionalDish } from '../../data/regionalDishes';
import type { GeoPoint } from '../../services/geocoding';
import { haptics } from '../../services/haptics';
import { openWebUrl } from '../../services/safeUrl';
import { findHistoricFood, foodReasonText } from '../../services/historicFood';
import type { FoodSpot } from '../../services/historicFood';
import { distanceMeters } from '../../services/mapGeometry';
import { formatDistance } from '../../i18n/routeUnits';
import { Sheet } from '../Sheet';
import { TravelButton, travel } from '../TravelUI';
import { liquid } from '../liquid';

import { t, tx, tn, tType } from '../../i18n';
/*
 * TARİHÎ VE YÖRESEL LEZZETLER (10 Aralık 2026). Haritada görünen bölgedeki asırlık esnaf, tarihî yapıdaki
 * restoranlar ve o ilin yemeklerini yapan yerler (services/historicFood.ts). Üstte bölgenin yöresel yemekleri; her
 * önerinin nedeni rozetle ("Kuruluş 1864", "Tarihî yapıda", "Yöresel: İskender"). Dokununca haritada gösterilir.
 */
type Area = { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number };
type Props = {
  visible: boolean;
  onClose: () => void;
  area: Area;
  /** Uzaklık bu noktadan (kullanıcının konumu, yoksa harita merkezi). */
  from: GeoPoint;
  /** "1,2 km uzakta" ya da "1,2 km merkeze" (cümle bütün çevrilir). */
  fromLabel: 'uzakta' | 'merkeze';
  onShow: (place: Place) => void;
};
type Filter = 'Tümü' | 'Tarihî' | 'Yöresel';
const filters: Filter[] = ['Tümü', 'Tarihî', 'Yöresel'];
const reasonTone: Record<FoodSpot['reasons'][number]['kind'], { color: string; background: string; icon: string }> = {
  year: { color: '#8A4B12', background: '#F7E6CF', icon: 'hourglass-outline' },
  historic: { color: '#8A4B12', background: '#F7E6CF', icon: 'library-outline' },
  building: { color: '#7A3E2A', background: '#F4DCD2', icon: 'business-outline' },
  dish: { color: '#1F5A3A', background: '#DDEFE3', icon: 'restaurant-outline' },
  regional: { color: '#1F5A3A', background: '#DDEFE3', icon: 'leaf-outline' },
};

const isHistoric = (spot: FoodSpot) => spot.reasons.some((reason) => reason.kind !== 'dish' && reason.kind !== 'regional' && reason.label !== 'Meşhur');
const isRegional = (spot: FoodSpot) => spot.reasons.some((reason) => reason.kind === 'dish' || reason.kind === 'regional');

export function HistoricFoodSheet({ visible, onClose, ...props }: Props) {
  return <Sheet appearance="minimal" visible={visible} onClose={onClose} swipeToClose title={t('Tarihî ve yöresel lezzetler')}>
    {visible ? <FoodContent key={props.area.latitude.toFixed(3) + ':' + props.area.longitude.toFixed(3) + ':' + props.area.latitudeDelta.toFixed(3)} {...props} /> : null}
  </Sheet>;
}

function FoodContent({ area, from, fromLabel, onShow }: Omit<Props, 'visible' | 'onClose'>) {
  const [spots, setSpots] = useState<FoodSpot[]>([]);
  const [dishes, setDishes] = useState<RegionalDish[]>([]);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [retry, setRetry] = useState(0);
  const [filter, setFilter] = useState<Filter>('Tümü');
  const [dish, setDish] = useState<string>();
  const [limit, setLimit] = useState(20);

  useEffect(() => {
    const request = new AbortController();
    setStatus('loading');
    findHistoricFood(area, request.signal)
      .then((found) => { if (!request.signal.aborted) { setSpots(found.spots); setDishes(found.dishes); setStatus('ready'); } })
      .catch(() => { if (!request.signal.aborted) setStatus('error'); });
    return () => request.abort();
  }, [area, retry]);

  const listed = useMemo(() => spots.filter((spot) => (filter === 'Tümü' || (filter === 'Tarihî' ? isHistoric(spot) : isRegional(spot)))
    && (!dish || spot.dish === dish)), [spots, filter, dish]);
  const counts = useMemo(() => ({ Tümü: spots.length, Tarihî: spots.filter(isHistoric).length, Yöresel: spots.filter(isRegional).length }), [spots]);
  const dishCounts = useMemo(() => new Map(dishes.map((item) => [item.name, spots.filter((spot) => spot.dish === item.name).length])), [dishes, spots]);

  return <View style={styles.content}>
    <Text style={styles.lead}>{t('Haritada görünen bölgedeki asırlık esnaf, tarihî yapılardaki restoranlar ve yörenin yemeklerini yapan yerler.')}</Text>

    {dishes.length ? <View style={styles.dishBox}>
      <Text style={styles.dishTitle}>{t('Bu yörede ne yenir?')}</Text>
      <View style={styles.chips}>
        {dishes.map((item) => {
          const count = dishCounts.get(item.name) ?? 0;
          const selected = dish === item.name;
          return <Pressable key={item.name} accessibilityRole="button" accessibilityState={{ selected, disabled: !count }} disabled={!count}
            accessibilityLabel={item.name + ', ' + (count ? tn('{n} yer', count) : t('bu bölgede kayıtlı yer yok'))}
            onPress={() => { haptics.selection(); setDish(selected ? undefined : item.name); setLimit(20); }}
            style={({ pressed }) => [styles.dish, selected && styles.dishSelected, !count && styles.dishEmpty, pressed && styles.pressed]}>
            <Text style={[styles.dishText, selected && styles.dishTextSelected]}>{item.name}{count ? ' · ' + count : ''}</Text>
          </Pressable>;
        })}
      </View>
    </View> : null}

    <View style={styles.chips}>
      {filters.map((value) => {
        const selected = value === filter;
        return <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected }} onPress={() => { haptics.selection(); setFilter(value); setLimit(20); }}
          style={({ pressed }) => [styles.chip, selected && styles.chipSelected, pressed && styles.pressed]}>
          <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{t(value) + ' ' + counts[value]}</Text>
        </Pressable>;
      })}
    </View>

    {status === 'loading' ? <View style={styles.state}><ActivityIndicator color={travel.pine} /><Text style={styles.stateText}>{t('Asırlık dükkânlar aranıyor…')}</Text></View> : null}
    {status === 'error' ? <View style={styles.state}>
      <Text style={styles.stateText}>{t('Lezzet listesine ulaşılamadı.')}</Text>
      <TravelButton title={t('Tekrar dene')} icon="refresh" secondary onPress={() => setRetry((value) => value + 1)} />
    </View> : null}
    {status === 'ready' && !listed.length ? <Text style={styles.stateText}>
      {spots.length ? t('Bu süzgeçle eşleşen yer yok.') : t('Bu bölgede kayıtlı tarihî ya da yöresel lezzet durağı bulunamadı. Haritada şehir merkezine yaklaşıp yeniden dene.')}
    </Text> : null}

    {listed.length ? <View style={styles.list}>
      {listed.slice(0, limit).map((spot, index) => <Pressable key={spot.place.id} accessibilityRole="button"
        accessibilityLabel={[spot.place.name, ...spot.reasons.map(foodReasonText), t('haritada göster')].join(', ')}
        onPress={() => { haptics.selection(); onShow(spot.place); }}
        style={({ pressed }) => [styles.row, index > 0 && styles.divided, pressed && styles.pressed]}>
        <View style={styles.rowIcon}><Ionicons name={spot.year || isHistoric(spot) ? 'hourglass-outline' : 'restaurant-outline'} size={20} color="#B4462B" /></View>
        <View style={styles.flex}>
          <Text style={styles.rowTitle} numberOfLines={2}>{tx(spot.place.name)}</Text>
          <Text style={styles.rowMeta} numberOfLines={1}>{[spot.place.typeLabel && tType(spot.place.typeLabel), t('{d} ' + fromLabel, { d: formatDistance(distanceMeters(from, spot.point)) })].filter(Boolean).join(' · ')}</Text>
          <View style={styles.badges}>
            {spot.reasons.map((reason) => {
              const tone = reasonTone[reason.kind];
              return <View key={reason.label} style={[styles.badge, { backgroundColor: tone.background }]}>
                <Ionicons name={tone.icon as 'leaf-outline'} size={12} color={tone.color} />
                <Text style={[styles.badgeText, { color: tone.color }]}>{foodReasonText(reason)}</Text>
              </View>;
            })}
          </View>
        </View>
        {spot.place.details?.website ? <Pressable accessibilityRole="link" accessibilityLabel={spot.place.name + ', ' + t('web sitesi')} hitSlop={6}
          onPress={() => { openWebUrl(spot.place.details!.website!, () => Alert.alert(t('Sayfa açılamadı'), t('Bağlantıyı kontrol edip tekrar deneyebilirsin.'))); }}
          style={({ pressed }) => [styles.web, pressed && styles.pressed]}>
          <Ionicons name="globe-outline" size={20} color={travel.pine} />
        </Pressable> : <Ionicons name="chevron-forward" size={18} color={travel.faint} />}
      </Pressable>)}
    </View> : null}
    {listed.length > limit ? <TravelButton title={t('Daha fazla göster') + ' (' + (listed.length - limit) + ')'} secondary onPress={() => setLimit((value) => value + 20)} /> : null}
    <Text style={styles.credit}>{t('Veri: © OpenStreetMap katkıcıları. Kuruluş yılı işletmenin kaydından ya da adından; gitmeden çalışma saatlerine bak.')}</Text>
  </View>;
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.7 },
  content: { gap: 14, paddingHorizontal: 18, paddingTop: 4 },
  lead: { color: travel.muted, fontSize: 14, lineHeight: 20 },
  dishBox: { gap: 10, padding: 14, borderRadius: 22, backgroundColor: '#FBEFE6' },
  dishTitle: { color: '#7A3E2A', fontSize: 15, fontWeight: '800' },
  dish: { minHeight: 34, paddingHorizontal: 12, borderRadius: 17, justifyContent: 'center', backgroundColor: '#FFFFFF' },
  dishSelected: { backgroundColor: '#B4462B' },
  dishEmpty: { opacity: 0.5 },
  dishText: { color: '#7A3E2A', fontSize: 14, fontWeight: '700' },
  dishTextSelected: { color: '#FFFFFF' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 36, paddingHorizontal: 14, borderRadius: 18, justifyContent: 'center', ...liquid.quiet },
  chipSelected: { ...liquid.primary },
  chipText: { color: travel.ink, fontSize: 14, fontWeight: '600' },
  chipTextSelected: { color: travel.inverse },
  state: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  stateText: { color: travel.muted, fontSize: 14, lineHeight: 20 },
  list: { borderRadius: 22, backgroundColor: travel.surface, paddingHorizontal: 14, borderWidth: StyleSheet.hairlineWidth, borderColor: travel.line },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, minHeight: 64 },
  divided: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: travel.line },
  rowIcon: { width: 38, height: 38, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FBEFE6' },
  rowTitle: { color: travel.ink, fontSize: 16, fontWeight: '700' },
  rowMeta: { color: travel.muted, fontSize: 13, lineHeight: 18, marginTop: 2 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 6 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10 },
  badgeText: { fontSize: 12, fontWeight: '700' },
  web: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  credit: { color: travel.faint, fontSize: 12, lineHeight: 17 },
});
