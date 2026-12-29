import { Costs } from '../../features/journey/Costs';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Pressable } from '../Pressable';
import { provinceNameAt } from '../../data/provinceLocation';
import type { CalculatedRoute } from '../../routing/types';
import type { GeoPoint } from '../../services/geocoding';
import { haptics } from '../../services/haptics';
import { useVehicle } from '../../services/navPreferences';
import type { RouteTown } from '../../services/routeTowns';
import { arrivalTime, formatDistance, formatDuration } from '../../i18n/routeUnits';
import {
  BREAK_LENGTH_S, estimateFuel, fuelUnits, hazardMeta, overnightStop, planBreaks, routeElevation, routeWeather, timeProfile, weatherLook,
} from '../../services/tripInsights';
import type { ElevationProfile, FuelKind, HazardKind, RouteWeatherPoint, Vehicle } from '../../services/tripInsights';
import { colors, spacing } from '../../theme';
import { ui } from '../ScreenKit';
import { t, tn, tLower, tType, currentLocale, currentLanguage } from '../../i18n';

/*
 * YOLCULUK PLANI (15 Aralık 2026): rota panelinde, yol üstü şehirlerin üstünde.
 *  - Kalkış saati seç (şimdi, 1 sa, 3 sa, yarın sabah): varış ve yol boyu hava o saate göre.
 *  - Yol boyunca hava: her ~45 km'de, o noktaya VARILACAK saatteki tahmin + kar/buzlanma/sis/fırtına uyarısı.
 *  - Yükseklik: toplam tırmanış/iniş, en yüksek nokta, küçük profil.
 *  - Yakıt/enerji (araç): hız ve eğime göre; araç bilgisi karttan ya da Ayarlar'dan.
 *  - Mola planı: ~2 saatte bir, o saate denk gelen büyük şehirde.
 */

type Mode = 'Araç' | 'Yaya' | 'Bisiklet' | 'Trekking' | string;
type Props = {
  route: CalculatedRoute;
  mode: Mode;
  towns: RouteTown[];
  tone: string;
  onShowPoint: (point: GeoPoint) => void;
};

const departures = [
  { key: 'now', label: 'Şimdi' },
  { key: '1h', label: '1 sa sonra' },
  { key: '3h', label: '3 sa sonra' },
  { key: 'morning', label: 'Yarın 08:00' },
] as const;
type DepartKey = typeof departures[number]['key'];

function departTime(key: DepartKey, now: number) {
  if (key === '1h') return now + 3_600_000;
  if (key === '3h') return now + 3 * 3_600_000;
  if (key === 'morning') { const date = new Date(now); date.setDate(date.getDate() + 1); date.setHours(8, 0, 0, 0); return date.getTime(); }
  return now;
}

function clock(ms: number) {
  const date = new Date(ms);
  return String(date.getHours()).padStart(2, '0') + ':' + String(date.getMinutes()).padStart(2, '0');
}

/** Türkçe bulunma eki: Ankara'da, Sivas'ta, Erzurum'da, Kayseri'de. */
function locative(name: string) {
  const lower = name.toLocaleLowerCase('tr-TR');
  const vowel = [...lower].reverse().find((char) => 'aıoueiöü'.includes(char));
  const front = vowel !== undefined && 'eiöü'.includes(vowel);
  const hard = 'fstkçşhp'.includes(lower[lower.length - 1] ?? '');
  return "'" + (hard ? 't' : 'd') + (front ? 'e' : 'a');
}

function number(value: number, digits = 0) {
  return value.toLocaleString(currentLocale(), { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function TripPlanCard({ route, mode, towns, tone, onShowPoint }: Props) {
  const [depart, setDepart] = useState<DepartKey>('now');
  const [base] = useState(() => Date.now());
  const departAt = departTime(depart, depart === 'now' ? Date.now() : base);
  const [weather, setWeather] = useState<{ status: 'idle' | 'loading' | 'ready' | 'error'; points: RouteWeatherPoint[] }>({ status: 'idle', points: [] });
  const [elevation, setElevation] = useState<ElevationProfile | undefined>();
  const [vehicle, setVehicle] = useVehicle();
  const [editing, setEditing] = useState(false);
  const timeAt = useMemo(() => timeProfile(route), [route]);
  const driving = mode === 'Araç';
  const long = route.distanceMeters >= 15_000;

  // Yükseklik: rota değişince bir kez (yürüyüş/bisiklette 1,5 km'den, araçta 15 km'den uzun yolda).
  useEffect(() => {
    setElevation(undefined);
    if (driving && !long) return;
    const controller = new AbortController();
    routeElevation(route, controller.signal).then(setElevation).catch(() => undefined);
    return () => controller.abort();
  }, [route, driving, long]);

  // Yol boyu hava: rota ya da kalkış saati değişince.
  const departHour = Math.floor(departAt / 1_800_000);
  useEffect(() => {
    if (!long) { setWeather({ status: 'idle', points: [] }); return; }
    const controller = new AbortController();
    setWeather((current) => ({ status: 'loading', points: current.points }));
    routeWeather(route, departAt, controller.signal)
      .then((points) => { if (!controller.signal.aborted) setWeather({ status: points.length ? 'ready' : 'error', points }); })
      .catch(() => { if (!controller.signal.aborted) setWeather({ status: 'error', points: [] }); });
    return () => controller.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [route, departHour, long]);

  const breaks = useMemo(() => driving ? planBreaks(route.durationSeconds, towns, timeAt) : [], [driving, route, towns, timeAt]);
  const breakTotal = breaks.length * BREAK_LENGTH_S;
  const overnight = useMemo(() => driving ? overnightStop(route.durationSeconds, towns, timeAt) : undefined, [driving, route, towns, timeAt]);
  const [allBreaks, setAllBreaks] = useState(false);
  const fuel = driving && route.distanceMeters >= 1_000 ? estimateFuel(route, vehicle, elevation?.climb ?? 0) : undefined;
  const arrive = departAt + (route.durationSeconds + breakTotal) * 1000;

  // Uyarılar: her tür için ilk görüldüğü yer (kalkıştan en yakın), önem sırasıyla.
  const hazards = useMemo(() => {
    const seen = new Map<HazardKind, RouteWeatherPoint>();
    for (const point of weather.points) for (const kind of point.hazards) if (!seen.has(kind)) seen.set(kind, point);
    // Kar varsa ayrıca "yağmur" yazma; fırtına varsa sağanak ikincil.
    return [...seen.entries()].sort((a, b) => hazardMeta[a[0]].rank - hazardMeta[b[0]].rank).slice(0, 3);
  }, [weather.points]);
  const placeAt = (point: RouteWeatherPoint) => {
    const town = towns.reduce<RouteTown | undefined>((best, item) => Math.abs(item.alongMeters - point.along) < 12_000
      && (!best || Math.abs(item.alongMeters - point.along) < Math.abs(best.alongMeters - point.along)) ? item : best, undefined);
    return town?.name ?? provinceNameAt(point.point, '');
  };

  if (!long && !(elevation && elevation.climb >= 40) && !fuel) return null;

  return <View style={styles.wrap}>
    <View style={styles.head}>
      <Text style={[ui.eyebrow, styles.flex]}>{t('YOLCULUK PLANI')}</Text>
      {weather.status === 'loading' ? <ActivityIndicator size="small" color={tone} /> : null}
    </View>

    {long ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
      {departures.map((item) => {
        const active = item.key === depart;
        return <Pressable key={item.key} accessibilityRole="button" accessibilityState={{ selected: active }} accessibilityLabel={t('Kalkış {label}', { label: t(item.label) })}
          onPress={() => { haptics.selection(); setDepart(item.key); }}
          style={[styles.chip, active && { backgroundColor: tone, borderColor: tone }]}>
          <Text style={[styles.chipText, active && styles.chipTextOn]}>{t(item.label)}</Text>
        </Pressable>;
      })}
    </ScrollView> : null}

    <View style={styles.summary}>
      <Ionicons name="time" size={18} color={tone} />
      <Text style={styles.summaryText}>
        {t('Kalkış {from} → varış {to}', { from: clock(departAt), to: arrivalTime((arrive - departAt) / 1000, new Date(departAt)) })}
        {breaks.length ? ' ' + tn('({n} mola dahil)', breaks.length) : ''}
      </Text>
    </View>

    {hazards.length ? <View style={styles.hazards}>
      {hazards.map(([kind, point]) => <Pressable key={kind} accessibilityRole="button" onPress={() => onShowPoint(point.point)} style={styles.hazard}>
        <Ionicons name={hazardMeta[kind].icon as never} size={16} color={kind === 'rain' || kind === 'wind' ? colors.amber : '#B3261E'} />
        <Text style={styles.hazardText} numberOfLines={2}>
          {t(hazardMeta[kind].label) + ' · ' + [placeAt(point), t('{n}. km', { n: Math.round(point.along / 1000) }), clock(departAt + point.atSeconds * 1000), Math.round(point.temperature) + '°'].filter(Boolean).join(' · ')}
        </Text>
      </Pressable>)}
    </View> : null}

    {weather.points.length > 1 ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
      {weather.points.map((point, index) => {
        const at = departAt + point.atSeconds * 1000;
        const hour = new Date(at).getHours();
        const look = weatherLook(point.code, hour < 6 || hour >= 19);
        const warn = point.hazards.some((kind) => kind !== 'rain');
        return <Pressable key={index} accessibilityRole="button" accessibilityLabel={[placeAt(point), clock(at), tType(look.label), t('{n} derece', { n: Math.round(point.temperature) })].join(', ')}
          onPress={() => onShowPoint(point.point)} style={[styles.cell, warn && styles.cellWarn]}>
          <Text style={styles.cellTime}>{clock(at)}</Text>
          <Ionicons name={look.icon as never} size={22} color={warn ? '#B3261E' : tone} />
          <Text style={styles.cellTemp}>{Math.round(point.temperature)}°</Text>
          <Text style={styles.cellPlace} numberOfLines={1}>{index === 0 ? t('Kalkış') : index === weather.points.length - 1 ? t('Varış') : placeAt(point) || Math.round(point.along / 1000) + ' km'}</Text>
        </Pressable>;
      })}
    </ScrollView> : weather.status === 'error' && long ? <Text style={ui.muted}>{t('Yol boyu hava alınamadı.')}</Text> : null}

    {elevation && elevation.climb >= 40 ? <View style={styles.block}>
      <View style={styles.rowLine}>
        <Ionicons name="trending-up" size={18} color={tone} />
        <Text style={styles.summaryText}>{'↑ ' + number(elevation.climb) + ' m · ↓ ' + number(elevation.descent) + ' m'}</Text>
        <Text style={[ui.muted, styles.right]}>{t('en yüksek {n} m', { n: number(elevation.highest) })}</Text>
      </View>
      <Sparkline samples={elevation.samples} tone={tone} />
      {elevation.highest >= 1_200 && driving ? <Text style={ui.muted}>{t('Rotanın {distance} noktası {n} m: kışın zincir/kar lastiği düşün.', { distance: formatDistance(elevation.highestAlong), n: number(elevation.highest) })}</Text> : null}
    </View> : null}

    {fuel ? <View style={styles.block}>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Yakıt tahmini, aracını düzenle')} onPress={() => { haptics.selection(); setEditing((value) => !value); }} style={styles.rowLine}>
        <Ionicons name={vehicle.fuel === 'elektrik' ? 'flash' : 'water'} size={18} color={tone} />
        <Text style={styles.summaryText}>
          {'≈ ' + number(fuel.amount, fuel.amount < 10 ? 1 : 0) + ' ' + fuel.unit + ' ' + tLower(fuelLabels[vehicle.fuel])}
          {fuel.cost ? ' · ≈ ' + number(fuel.cost) + ' ₺' : ''}
        </Text>
        <Text style={[styles.edit, { color: tone }]}>{editing ? t('Tamam') : t('Aracım')}</Text>
      </Pressable>
      <Text style={ui.muted}>
        {t('{rate} {unit}/100 km bu rotada (aracın {own})', { rate: number(fuel.perHundred, 1), unit: fuel.unit, own: number(vehicle.consumption, 1) })}
        {fuel.climbShare >= 0.05 ? ' ' + t('· %{n}\'i yokuştan', { n: Math.round(fuel.climbShare * 100) }) : ''}
        {!fuel.cost ? ' ' + t('· fiyat girersen tutarı da hesaplarım') : ''}
      </Text>
      {editing ? <VehicleEditor vehicle={vehicle} onChange={setVehicle} tone={tone} /> : null}
      <Costs key={route.distanceMeters} fuel={fuel.cost} tone={tone} />
    </View> : null}

    {breaks.length ? <View style={styles.block}>
      <View style={styles.rowLine}>
        <Ionicons name="cafe" size={18} color={tone} />
        <Text style={styles.summaryText}>{t('Mola önerisi · her ~2 saatte 15 dk')}</Text>
      </View>
      {(allBreaks ? breaks : breaks.slice(0, 4)).map((item, index) => <Pressable key={index} accessibilityRole="button" disabled={!item.town}
        onPress={() => { if (item.town) onShowPoint(item.town.routePoint ?? item.town.point); }}
        style={styles.breakRow}>
        <Text style={styles.breakTime}>{clock(departAt + (item.atSeconds + index * BREAK_LENGTH_S) * 1000)}</Text>
        <Text style={styles.breakName} numberOfLines={1}>{item.name ? item.name + (item.province && item.province !== item.name ? ', ' + item.province : '') : t('Yol üstünde uygun bir dinlenme tesisi')}</Text>
        {item.town ? <Ionicons name="map-outline" size={14} color={tone} /> : null}
      </Pressable>)}
      {breaks.length > 4 ? <Pressable accessibilityRole="button" onPress={() => { haptics.selection(); setAllBreaks((value) => !value); }} style={styles.breakRow}>
        <Text style={[styles.edit, styles.left, { color: tone }]}>{allBreaks ? t('Daha az göster') : t('+{n} mola daha', { n: breaks.length - 4 })}</Text>
      </Pressable> : null}
    </View> : null}

    {overnight ? <Pressable accessibilityRole="button" onPress={() => onShowPoint(overnight.town.routePoint ?? overnight.town.point)} style={styles.night}>
      <Ionicons name="bed" size={18} color={tone} />
      <View style={styles.flex}>
        <Text style={styles.summaryText} numberOfLines={1}>{t('Yolu ikiye böl: {place} konakla', { place: overnight.town.name + (currentLanguage() === 'tr' ? locative(overnight.town.name) : '') })}</Text>
        <Text style={ui.muted}>{t('{driven} sürüş sonra · kalan {left} · şehre dokun, otelleri aşağıda', { driven: formatDuration(overnight.atSeconds), left: formatDuration(route.durationSeconds - overnight.atSeconds) })}</Text>
      </View>
    </Pressable> : null}
  </View>;
}

const fuelLabels: Record<FuelKind, string> = { benzin: 'Benzin', dizel: 'Dizel', lpg: 'LPG', elektrik: 'Elektrik' };
const defaults: Record<FuelKind, number> = { benzin: 7, dizel: 5.5, lpg: 9, elektrik: 17 };

/** Araç bilgisi düzenleyici: yakıt türü, karma tüketim (±0,5), birim fiyat. Ayarlar'da da kullanılır. */
export function VehicleEditor({ vehicle, onChange, tone }: { vehicle: Vehicle; onChange: (vehicle: Vehicle) => void; tone: string }) {
  const [price, setPrice] = useState(vehicle.price ? String(vehicle.price).replace('.', ',') : '');
  useEffect(() => { setPrice(vehicle.price ? String(vehicle.price).replace('.', ',') : ''); }, [vehicle.fuel]); // eslint-disable-line react-hooks/exhaustive-deps
  const step = vehicle.fuel === 'elektrik' ? 1 : 0.5;
  const unit = fuelUnits[vehicle.fuel];
  return <View style={styles.editor}>
    <View style={styles.fuelRow}>
      {(Object.keys(fuelLabels) as FuelKind[]).map((kind) => {
        const active = kind === vehicle.fuel;
        return <Pressable key={kind} accessibilityRole="radio" accessibilityState={{ checked: active }}
          onPress={() => { if (active) return; haptics.selection(); onChange({ fuel: kind, consumption: defaults[kind] }); }}
          style={[styles.fuelChip, active && { backgroundColor: tone, borderColor: tone }]}>
          <Text style={[styles.chipText, active && styles.chipTextOn]}>{t(fuelLabels[kind])}</Text>
        </Pressable>;
      })}
    </View>
    <View style={styles.rowLine}>
      <Text style={[styles.flex, styles.editorLabel]}>{t('Tüketim ({unit}/100 km)', { unit })}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Tüketimi azalt')} hitSlop={6} style={styles.stepper}
        onPress={() => { haptics.selection(); onChange({ ...vehicle, consumption: Math.max(step * 2, Math.round((vehicle.consumption - step) * 10) / 10) }); }}>
        <Ionicons name="remove" size={18} color={tone} />
      </Pressable>
      <Text style={styles.value}>{number(vehicle.consumption, 1)}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Tüketimi artır')} hitSlop={6} style={styles.stepper}
        onPress={() => { haptics.selection(); onChange({ ...vehicle, consumption: Math.min(60, Math.round((vehicle.consumption + step) * 10) / 10) }); }}>
        <Ionicons name="add" size={18} color={tone} />
      </Pressable>
    </View>
    <View style={styles.rowLine}>
      <Text style={[styles.flex, styles.editorLabel]}>{t('Fiyat (₺/{unit})', { unit })}</Text>
      <TextInput value={price} keyboardType="decimal-pad" placeholder={t('ör. 47,5')} placeholderTextColor={colors.muted} maxLength={6}
        accessibilityLabel={t('Birim fiyat, Türk lirası / {unit}', { unit })}
        onChangeText={(text) => {
          const clean = text.replace(/[^0-9.,]/g, '');
          setPrice(clean);
          const value = Number(clean.replace(',', '.'));
          onChange({ ...vehicle, price: Number.isFinite(value) && value > 0 && value < 1_000 ? value : undefined });
        }}
        style={styles.input} />
    </View>
  </View>;
}

function Sparkline({ samples, tone }: { samples: number[]; tone: string }) {
  const bars = useMemo(() => {
    const count = 48;
    const min = Math.min(...samples);
    const span = Math.max(50, Math.max(...samples) - min);
    return Array.from({ length: count }, (_, index) => {
      const value = samples[Math.min(samples.length - 1, Math.round(index / (count - 1) * (samples.length - 1)))];
      return 0.12 + 0.88 * (value - min) / span;
    });
  }, [samples]);
  return <View style={styles.spark} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    {bars.map((height, index) => <View key={index} style={[styles.bar, { height: (height * 100 + '%') as `${number}%`, backgroundColor: tone }]} />)}
  </View>;
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm, marginBottom: spacing.md },
  head: { flexDirection: 'row', alignItems: 'center' },
  flex: { flex: 1, minWidth: 0 },
  right: { marginLeft: 'auto' },
  left: { marginLeft: 0 },
  night: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.sm, borderRadius: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  chips: { gap: 6, paddingRight: spacing.md },
  chip: { minHeight: 34, paddingHorizontal: 13, borderRadius: 17, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, justifyContent: 'center' },
  chipText: { fontSize: 13, fontWeight: '600', color: colors.ink },
  chipTextOn: { color: '#FFFFFF' },
  summary: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  summaryText: { flexShrink: 1, fontSize: 15, fontWeight: '600', color: colors.ink },
  hazards: { gap: 4, padding: spacing.sm, borderRadius: 14, backgroundColor: '#FDECEA' },
  hazard: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 28 },
  hazardText: { flex: 1, fontSize: 13.5, fontWeight: '600', color: '#5C1A14' },
  strip: { gap: 6, paddingRight: spacing.md },
  cell: { width: 70, alignItems: 'center', gap: 2, paddingVertical: 8, borderRadius: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  cellWarn: { borderColor: '#F2B8B5', backgroundColor: '#FFF6F5' },
  cellTime: { fontSize: 12, fontWeight: '700', color: colors.muted, fontVariant: ['tabular-nums'] },
  cellTemp: { fontSize: 15, fontWeight: '700', color: colors.ink },
  cellPlace: { fontSize: 11, color: colors.muted, maxWidth: 62 },
  block: { gap: 6, paddingTop: spacing.xs },
  rowLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, minHeight: 30 },
  edit: { marginLeft: 'auto', fontSize: 14, fontWeight: '700' },
  spark: { flexDirection: 'row', alignItems: 'flex-end', height: 34, gap: 1.5 },
  bar: { flex: 1, borderTopLeftRadius: 2, borderTopRightRadius: 2, opacity: 0.55 },
  breakRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 34 },
  breakTime: { width: 48, fontSize: 14, fontWeight: '700', color: colors.ink, fontVariant: ['tabular-nums'] },
  breakName: { flex: 1, fontSize: 14, color: colors.ink },
  editor: { gap: 8, padding: spacing.sm, borderRadius: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.line },
  fuelRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  fuelChip: { minHeight: 34, paddingHorizontal: 12, borderRadius: 17, borderWidth: 1, borderColor: colors.line, justifyContent: 'center' },
  editorLabel: { fontSize: 14, color: colors.ink },
  stepper: { width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  value: { minWidth: 42, textAlign: 'center', fontSize: 15, fontWeight: '700', color: colors.ink, fontVariant: ['tabular-nums'] },
  input: { minWidth: 90, minHeight: 38, paddingHorizontal: 10, borderRadius: 10, borderWidth: 1, borderColor: colors.line, fontSize: 15, color: colors.ink, textAlign: 'right' },
});
