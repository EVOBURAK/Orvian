import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { Place } from '../data/places';
import { cartoonPlaceIcon } from '../data/cartoonPlaceIcon';
import { offlinePlacesIn } from '../data/turkeyPlaces';
import { planDay } from '../services/dayPlanner';
import type { DayPlan, PlanInterest, PlanMode } from '../services/dayPlanner';
import { locationStatus } from '../services/coordinateRefine';
import type { GeoPoint } from '../services/geocoding';
import { colors, radius, spacing, type } from '../theme';
import { CartoonIcon } from './CartoonIcon';
import { ActionButton, Choice, StatusCard, ui } from './ScreenKit';
import { Sheet } from './Sheet';

const hourOptions = [2, 4, 6, 8] as const;
const interests: ReadonlyArray<{ value: PlanInterest; icon: 'apps-outline' | 'business-outline' | 'leaf-outline' }> = [
  { value: 'Karışık', icon: 'apps-outline' },
  { value: 'Tarih', icon: 'business-outline' },
  { value: 'Doğa', icon: 'leaf-outline' },
];

const DAY_START = 9 * 60;
const DAY_END = 18 * 60;
/**
 * Plan başlangıcı: şimdiden sonraki ilk çeyrek saat; gece ya da sabah erkense 09:00, akşam 18:00'den sonra yarın
 * 09:00 (dakika 1440'tan büyükse "yarın"). Eskiden gece 03:30'da başlayan, müzelerin kapalı olduğu saatlere düşen
 * plan çıkıyordu (3 Aralık 2026).
 */
function startClock(now = new Date()) {
  const minutes = now.getHours() * 60 + now.getMinutes();
  if (minutes < DAY_START) return DAY_START;
  if (minutes >= DAY_END) return 1440 + DAY_START;
  return Math.ceil(minutes / 15) * 15;
}
function clock(minutes: number) {
  const value = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return String(Math.floor(value / 60)).padStart(2, '0') + ':' + String(value % 60).padStart(2, '0');
}
function duration(minutes: number) {
  const hours = Math.floor(minutes / 60);
  const rest = Math.round(minutes % 60);
  return hours ? hours + ' sa' + (rest ? ' ' + rest + ' dk' : '') : rest + ' dk';
}

/**
 * "Bugün ne gezeyim?": bulunduğun yerden, ayırdığın süreye ve ilgine göre gezilecek yerleri seçip sıralar
 * (services/dayPlanner.ts). Yerler haritada yüklü olanlar + gömülü Türkiye veri seti; ağ gerektirmez.
 */
export function DayPlanSheet({ visible, start, startLabel, places, visitedIds, onClose, onStart }: {
  visible: boolean;
  start: GeoPoint;
  startLabel: string;
  places: Place[];
  visitedIds: string[];
  onClose: () => void;
  onStart: (plan: DayPlan, mode: PlanMode) => void;
}) {
  const [hours, setHours] = useState<number>(4);
  const [mode, setMode] = useState<PlanMode>('Araç');
  const [interest, setInterest] = useState<PlanInterest>('Karışık');
  const beginsAt = useMemo(() => startClock(), [visible]); // eslint-disable-line react-hooks/exhaustive-deps

  const plan = useMemo(() => {
    if (!visible) return null;
    // Gömülü veri, başlangıç çevresindeki yerleri ağ olmadan getirir (haritada henüz yüklenmemiş olsalar da).
    const span = mode === 'Araç' ? Math.min(1, hours * 0.1) : 0.12;
    const offline = offlinePlacesIn({ ...start, latitudeDelta: span, longitudeDelta: span * 1.3 }, startLabel, 3000);
    return planDay(start, [...places, ...offline], {
      hours, mode, interest, visited: new Set(visitedIds), approximate: (place) => locationStatus(place) === 'approximate',
    });
  }, [visible, start, startLabel, places, hours, mode, interest, visitedIds]);

  return <Sheet title="Bugün ne gezeyim?" visible={visible} onClose={onClose}>
    <Text style={ui.muted}>{startLabel} çevresinde, ayırdığın süreye göre en değerli yerleri seçip en kısa sırayla dizer.</Text>

    <Text style={styles.label}>Ne kadar vaktin var?</Text>
    <View style={styles.choices}>
      {hourOptions.map((value) => <Choice key={value} label={value + ' saat'} selected={hours === value} onPress={() => setHours(value)} />)}
    </View>
    <Text style={styles.label}>Nasıl gezeceksin?</Text>
    <View style={styles.choices}>
      <Choice label="Araçla" icon="car-outline" selected={mode === 'Araç'} onPress={() => setMode('Araç')} />
      <Choice label="Yürüyerek" icon="walk-outline" selected={mode === 'Yaya'} onPress={() => setMode('Yaya')} />
    </View>
    <Text style={styles.label}>Neye bakalım?</Text>
    <View style={styles.choices}>
      {interests.map(({ value, icon }) => <Choice key={value} label={value} icon={icon} selected={interest === value} onPress={() => setInterest(value)} />)}
    </View>

    {plan && plan.stops.length ? <>
      <View style={styles.summary}>
        <Ionicons name="sparkles" size={16} color={colors.green} />
        <Text style={styles.summaryText}>
          {beginsAt >= 1440 ? 'Yarın · ' : ''}{plan.stops.length} durak · {plan.totalKm < 10 ? plan.totalKm.toFixed(1) : Math.round(plan.totalKm)} km · {clock(beginsAt)}–{clock(beginsAt + plan.totalMin)}
        </Text>
      </View>
      {plan.stops.map((stop, index) => <View key={stop.place.id} style={styles.stop}>
        <View style={styles.rail}>
          <Text style={styles.time}>{clock(beginsAt + stop.arriveMin)}</Text>
          {index < plan.stops.length - 1 ? <View style={styles.line} /> : null}
        </View>
        <View style={styles.icon}><CartoonIcon name={cartoonPlaceIcon(stop.place)} size={34} /></View>
        <View style={ui.flex}>
          <Text style={ui.itemTitle} numberOfLines={1}>{stop.place.name}</Text>
          <Text style={ui.muted} numberOfLines={1}>
            {(stop.place.typeLabel ?? stop.place.category) + ' · ' + duration(stop.visitMin)}
            {stop.travelMin >= 2 ? ' · ' + duration(stop.travelMin) + (mode === 'Araç' ? ' yol' : ' yürüyüş') : ''}
          </Text>
        </View>
      </View>)}
      <Text style={styles.note}>Yol süreleri tahmindir; gerçek süre rota hesaplanınca görünür.</Text>
      <ActionButton icon="navigate" title="Bu planla rotayı çiz" onPress={() => onStart(plan, mode)} />
    </> : <StatusCard icon="map-outline" title="Bu çevrede plan çıkmadı"
      detail={mode === 'Yaya' ? 'Yürüme mesafesinde uygun yer yok. Araçla dene ya da süreyi uzat.' : 'Haritayı bir şehrin üstüne getirip yeniden dene.'} />}
  </Sheet>;
}

const styles = StyleSheet.create({
  label: { ...type.caption, fontWeight: '700', color: colors.ink, marginTop: spacing.sm },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  summary: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, padding: spacing.sm, borderRadius: radius.md, backgroundColor: colors.paleMint, marginTop: spacing.sm },
  summaryText: { ...type.caption, fontWeight: '700', color: colors.greenDark, flex: 1 },
  stop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 56 },
  rail: { width: 46, alignItems: 'center', alignSelf: 'stretch', paddingTop: 18 },
  time: { ...type.caption, fontWeight: '700', color: colors.ink, fontVariant: ['tabular-nums'] },
  line: { flex: 1, width: 2, borderRadius: 1, backgroundColor: colors.green + '33', marginTop: 4 },
  icon: { width: 40, alignItems: 'center' },
  note: { ...type.caption, color: colors.muted, marginTop: spacing.xs },
});
