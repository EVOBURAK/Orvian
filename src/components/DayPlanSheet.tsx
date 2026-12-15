import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { Place } from '../data/places';
import { cartoonPlaceIcon } from '../data/cartoonPlaceIcon';
import { offlinePlacesIn } from '../data/turkeyPlaces';
import { planDay, refinePlanWithRoads } from '../services/dayPlanner';
import type { DayPlan, PlanInterest, PlanMode } from '../services/dayPlanner';
import { locationStatus } from '../services/coordinateRefine';
import type { GeoPoint } from '../services/geocoding';
import { colors, radius, spacing, type } from '../theme';
import { CartoonIcon } from './CartoonIcon';
import { ActionButton, Choice, StatusCard, ui } from './ScreenKit';
import { Sheet } from './Sheet';

import { t, tx } from '../i18n';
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
export function DayPlanSheet({ visible, start, startLabel, places, visitedIds, preset, onClose, onStart }: {
  visible: boolean;
  start: GeoPoint;
  startLabel: string;
  places: Place[];
  visitedIds: string[];
  /** Açılışta seçili ilgi/ulaşım (Keşfet'teki rota önerisi çipleri). `request` değişince yeniden uygulanır. */
  preset?: { interest: PlanInterest; mode?: PlanMode; request: number };
  onClose: () => void;
  onStart: (plan: DayPlan, mode: PlanMode) => void;
}) {
  const [hours, setHours] = useState<number>(4);
  const [mode, setMode] = useState<PlanMode>('Araç');
  const [interest, setInterest] = useState<PlanInterest>('Karışık');
  useEffect(() => {
    if (!preset) return;
    setInterest(preset.interest);
    if (preset.mode) setMode(preset.mode);
    if (preset.mode === 'Yaya') setHours((value) => Math.min(value, 4));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preset?.request]);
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

  // Plan önce anında (kuş uçuşu tahminiyle) görünür; ardından gerçek yol süreleriyle sıra ve saatler düzeltilir.
  const [refined, setRefined] = useState<{ from: DayPlan; plan: DayPlan } | null>(null);
  useEffect(() => {
    if (!plan?.stops.length) return undefined;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      refinePlanWithRoads(start, plan, { mode, hours, trim: true }, controller.signal)
        .then((better) => { if (!controller.signal.aborted) setRefined({ from: plan, plan: better }); })
        .catch(() => undefined);
    }, 350);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [plan, start, mode, hours]);
  const shown = refined && refined.from === plan ? refined.plan : plan;

  return <Sheet title={t('Bugün ne gezeyim?')} visible={visible} onClose={onClose}>
    <Text style={ui.muted}>{startLabel} çevresinde, ayırdığın süreye göre en değerli yerleri seçip en kısa sırayla dizer.</Text>

    <Text style={styles.label}>{t('Ne kadar vaktin var?')}</Text>
    <View style={styles.choices}>
      {hourOptions.map((value) => <Choice key={value} label={value + ' saat'} selected={hours === value} onPress={() => setHours(value)} />)}
    </View>
    <Text style={styles.label}>{t('Nasıl gezeceksin?')}</Text>
    <View style={styles.choices}>
      <Choice label={t('Araçla')} icon="car-outline" selected={mode === 'Araç'} onPress={() => setMode('Araç')} />
      <Choice label={t('Yürüyerek')} icon="walk-outline" selected={mode === 'Yaya'} onPress={() => setMode('Yaya')} />
    </View>
    <Text style={styles.label}>{t('Neye bakalım?')}</Text>
    <View style={styles.choices}>
      {interests.map(({ value, icon }) => <Choice key={value} label={value} icon={icon} selected={interest === value} onPress={() => setInterest(value)} />)}
    </View>

    {shown && shown.stops.length ? <>
      <View style={styles.summary}>
        <Ionicons name="sparkles" size={16} color={colors.green} />
        <Text style={styles.summaryText}>
          {beginsAt >= 1440 ? 'Yarın · ' : ''}{shown.stops.length} durak · {shown.totalKm < 10 ? shown.totalKm.toFixed(1) : Math.round(shown.totalKm)} km · {clock(beginsAt)}–{clock(beginsAt + shown.totalMin)}
        </Text>
      </View>
      {shown.stops.map((stop, index) => <View key={stop.place.id} style={styles.stop}>
        <View style={styles.rail}>
          <Text style={styles.time}>{clock(beginsAt + stop.arriveMin)}</Text>
          {index < shown.stops.length - 1 ? <View style={styles.line} /> : null}
        </View>
        <View style={styles.icon}><CartoonIcon name={cartoonPlaceIcon(stop.place)} size={34} /></View>
        <View style={ui.flex}>
          <Text style={ui.itemTitle} numberOfLines={1}>{tx(stop.place.name)}</Text>
          <Text style={ui.muted} numberOfLines={1}>
            {(stop.place.typeLabel ?? stop.place.category) + ' · ' + duration(stop.visitMin)}
            {stop.travelMin >= 2 ? ' · ' + duration(stop.travelMin) + (mode === 'Araç' ? ' yol' : ' yürüyüş') : ''}
          </Text>
          {stop.walkMeters && mode === 'Araç' ? <Text style={styles.walk} numberOfLines={1}>
            Yoldan ~{stop.walkMeters >= 1000 ? (stop.walkMeters / 1000).toFixed(1) + ' km' : Math.round(stop.walkMeters / 50) * 50 + ' m'} yürüme
          </Text> : null}
        </View>
      </View>)}
      <Text style={styles.note}>{shown.roads ? 'Sıra ve saatler gerçek yol sürelerine göre (trafiksiz).' : 'Yol süreleri tahmindir; gerçek süre rota hesaplanınca görünür.'}</Text>
      <ActionButton icon="navigate" title={t('Bu planla rotayı çiz')} onPress={() => onStart(shown, mode)} />
    </> : <StatusCard icon="map-outline" title={t('Bu çevrede plan çıkmadı')}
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
  walk: { ...type.caption, color: colors.coral },
});
