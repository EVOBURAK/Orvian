import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { Place } from '../data/places';
import { cartoonPlaceIcon } from '../data/cartoonPlaceIcon';
import { offlinePlacesIn } from '../data/turkeyPlaces';
import { planDay, refinePlanWithRoads } from '../services/dayPlanner';
import { PlusQuota } from './PlusBanner';
import type { DayPlan, PlanInterest, PlanMode } from '../services/dayPlanner';
import { locationStatus } from '../services/coordinateRefine';
import { inProvince, provinceFor, type PlanOrigin } from '../services/placeScope';
import type { DayPlanRequest } from '../navigation/types';
import { findProvince } from '../data/provinces';
import { Pressable } from './Pressable';
import { TravelButton, TravelPanel, travel } from './TravelUI';
import type { IconName } from '../icons';
import { colors, radius, spacing, type } from '../theme';
import { CartoonIcon } from './CartoonIcon';
import { Choice, StatusCard, ui } from './ScreenKit';
import { Sheet } from './Sheet';

import { t, tn, tType, tx } from '../i18n';
import { formatDistance, formatDuration, localTimeUnit } from '../i18n/routeUnits';
const hourOptions = [0, 2, 4, 6, 8] as const;
const interests: ReadonlyArray<{ value: PlanInterest; icon: IconName }> = [
  { value: 'Karışık', icon: 'apps-outline' },
  { value: 'Tarih', icon: 'business-outline' },
  { value: 'Doğa', icon: 'leaf-outline' },
  { value: 'Müze', icon: 'library-outline' },
  { value: 'Manzara', icon: 'camera-outline' },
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
const duration = (minutes: number) => formatDuration(Math.round(minutes) * 60);

/**
 * "Bugün ne gezeyim?": bulunduğun yerden, ayırdığın süreye ve ilgine göre gezilecek yerleri seçip sıralar
 * (services/dayPlanner.ts). Yerler haritada yüklü olanlar + gömülü Türkiye veri seti; ağ gerektirmez.
 */
export function DayPlanSheet({ visible, initial, current, onLocate, places, visitedIds, preset, onClose, onStart, onManual }: {
  visible: boolean; initial: PlanOrigin; current?: PlanOrigin; places: Place[]; visitedIds: string[];
  onLocate: (signal: AbortSignal) => Promise<PlanOrigin['point']>;
  preset?: DayPlanRequest; onClose: () => void; onManual: () => void;
  onStart: (plan: DayPlan, mode: PlanMode, origin: PlanOrigin) => void;
}) {
  const [hours, setHours] = useState(0);
  const [count, setCount] = useState(4);
  const [mode, setMode] = useState<PlanMode>('Araç');
  const [interest, setInterest] = useState<PlanInterest>('Karışık');
  const [custom, setCustom] = useState<PlanOrigin>();
  const [choosing, choose] = useState(false);
  const request = useRef<AbortController | null>(null);
  const [locating, setLocating] = useState(false);
  const [locateError, setLocateError] = useState(false);
  useEffect(() => {
    setLocating(false);
    setLocateError(false);
    return () => { request.current?.abort(); request.current = null; };
  }, [visible, choosing, preset]);
  async function locate() {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setLocating(true);
    setLocateError(false);
    try {
      const here = current ?? {name: t('Konumum'), current: true, point: await onLocate(controller.signal)};
      if (!controller.signal.aborted) { setCustom(here); choose(false); }
    } catch {
      if (!controller.signal.aborted) setLocateError(true);
    } finally {
      if (request.current === controller) { request.current = null; setLocating(false); }
    }
  }
  const origin = custom ?? initial;
  const start = origin.point;
  const city = useMemo(() => visible ? provinceFor(start) : undefined, [start, visible]);
  const CityPicker = choosing ? (require('../features/journey/UI') as typeof import('../features/journey/UI')).CityPicker : null;
  useEffect(() => {
    if (!visible) return;
    setCustom(undefined);
    choose(false);
    setInterest(preset?.interest ?? 'Karışık');
    setMode(preset?.mode ?? 'Araç');
    setHours(0);
    setCount(4);
  }, [visible, preset]);
  const beginsAt = useMemo(() => startClock(), [visible]);

  // Şehir değişmedikçe katalog ve il sınırı hesabı, sayaç değiştiğinde yeniden çalışmaz.
  const pool = useMemo(() => {
    if (!visible) return [];
    const offline = offlinePlacesIn({ ...start, latitudeDelta: 0.84, longitudeDelta: 1.1 }, city?.name ?? '', 3000);
    return inProvince([...offline, ...places], city?.plate);
  }, [visible, start, places, city]);
  const plan = useMemo(() => !visible ? null : planDay(start, pool, {
    hours: hours || 8, flexibleTime: hours === 0, maxStops: count, mode, interest, strictInterest: true, minimumStartMeters: 15,
    visited: new Set(visitedIds), approximate: (place) => locationStatus(place) === 'approximate',
  }), [visible, start, pool, count, hours, mode, interest, visitedIds]);

  // Plan önce anında (kuş uçuşu tahminiyle) görünür; ardından gerçek yol süreleriyle sıra ve saatler düzeltilir.
  const [refined, setRefined] = useState<{ from: DayPlan; plan: DayPlan } | null>(null);
  useEffect(() => {
    if (!plan?.stops.length) return undefined;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      refinePlanWithRoads(start, plan, { mode, hours: hours || 8, trim: hours > 0 }, controller.signal)
        .then((better) => { if (!controller.signal.aborted) setRefined({ from: plan, plan: better }); })
        .catch(() => undefined);
    }, 350);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [plan, start, mode, hours]);
  const shown = refined && refined.from === plan ? refined.plan : plan;

  return <Sheet title={t('Rota planla')} visible={visible} onClose={onClose} appearance="minimal" swipeToClose avoidKeyboard>
    <View style={styles.content}>
    <TravelPanel style={styles.origin}>
      <Pressable accessibilityRole="button" accessibilityState={{expanded:choosing}} onPress={() => choose(v => !v)}
        style={({pressed}) => [styles.row, pressed && {opacity:0.65}]}>
        <View style={styles.pin}><Ionicons name="location-outline" color={travel.pine} size={22} /></View>
        <View style={ui.flex}>
          <Text style={ui.muted}>{origin.current ? t('Konumumdan başla') : t('Başlangıç noktası')}</Text>
          <Text style={styles.city}>{origin.current ? city?.name ?? origin.name : origin.name}</Text>
        </View>
        <Ionicons name={choosing ? 'chevron-up' : 'chevron-down'} color={travel.pine} size={18} />
      </Pressable>
      {CityPicker && <>
        {!origin.current && <TravelButton title={t('Konumumu kullan')} secondary icon="locate-outline"
          busy={locating} onPress={() => void locate()} />}
        {locateError && <Text accessibilityLiveRegion="polite" style={styles.note}>
          {t('Konum alınamadı. Konum iznini kontrol et veya bir şehir seç.')}
        </Text>}
        <CityPicker city={city?.name ?? ''} onChange={name => {
          const picked = findProvince(name);
          if (picked) { request.current?.abort(); setCustom({name, point: picked.point}); choose(false); }
        }} />
      </>}
    </TravelPanel>
    <View style={styles.row}>
      <Text style={[styles.label, ui.flex]}>{t('Kaç yer gezmek istiyorsun?')}</Text>
      <View style={styles.stepper}>
        <Pressable accessibilityRole="button" disabled={count <= 1} accessibilityLabel={t('Durak azalt')}
          onPress={() => setCount(n => Math.max(1,n-1))} style={styles.step}>
          <Ionicons name="remove" size={21} color={count <= 1 ? travel.faint : travel.pine} />
        </Pressable>
        <Text accessibilityLiveRegion="polite" accessibilityLabel={tn('{n} durak', count)} style={styles.number}>{count}</Text>
        <Pressable accessibilityRole="button" disabled={count >= 8} accessibilityLabel={t('Durak artır')}
          onPress={() => setCount(n => Math.min(8,n+1))} style={styles.step}>
          <Ionicons name="add" size={21} color={count >= 8 ? travel.faint : travel.pine} />
        </Pressable>
      </View>
    </View>
    <Text style={styles.label}>{t('Ne kadar vaktin var?')}</Text>
    <View style={styles.choices}>
      {hourOptions.map((value) => <Choice key={value} label={value ? value + ' ' + localTimeUnit('sa') : t('Esnek')} selected={hours === value} onPress={() => setHours(value)} />)}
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
          {beginsAt >= 1440 ? t('Yarın') + ' · ' : ''}{tn('{n} durak', shown.stops.length)} · {formatDistance(shown.totalKm * 1000)} · {clock(beginsAt)}–{clock(beginsAt + shown.totalMin)}
        </Text>
      </View>
      {shown.stops.length < count && <Text accessibilityLiveRegion="polite" style={styles.note}>
        {t('{total} duraktan {n} tanesi seçimine uyuyor.', { total: count, n: shown.stops.length })} {hours ? t('Süreyi uzatabilir veya ilgi alanını değiştirebilirsin.') : t('Dilersen ilgi alanını değiştirebilirsin.')}
      </Text>}
      <TravelButton icon="navigate" title={t('Bu planla rotayı çiz')} onPress={() => onStart(shown, mode, origin)} />
      <PlusQuota feature="dayPlan" />
      {shown.stops.map((stop, index) => <View key={stop.place.id} style={styles.stop}>
        <View style={styles.rail}>
          <Text style={styles.time}>{clock(beginsAt + stop.arriveMin)}</Text>
          {index < shown.stops.length - 1 ? <View style={styles.line} /> : null}
        </View>
        <View style={styles.icon}><CartoonIcon name={cartoonPlaceIcon(stop.place)} size={34} /></View>
        <View style={ui.flex}>
          <Text style={ui.itemTitle}>{tx(stop.place.name)}</Text>
          <Text style={ui.muted}>
            {tType(stop.place.typeLabel ?? stop.place.category) + ' · ' + duration(stop.visitMin)}
            {stop.travelMin >= 2 ? ' · ' + t(mode === 'Araç' ? '{duration} yol' : '{duration} yürüyüş', { duration: duration(stop.travelMin) }) : ''}
          </Text>
          {stop.walkMeters && mode === 'Araç' ? <Text style={styles.walk}>
            {t('Yoldan ~{d} yürüme', { d: formatDistance(Math.round(stop.walkMeters / 50) * 50) })}
          </Text> : null}
        </View>
      </View>)}
      <Text style={styles.note}>{shown.roads ? t('Süreye ziyaretler ve yolculuk dahil. Trafik hesaba katılmadı.') : t('Yol süreleri tahminidir. Rota çizildiğinde yol süresini ayrıca görebilirsin.')}</Text>
    </> : <StatusCard icon="map-outline" title={t('Bu çevrede plan çıkmadı')}
      detail={mode === 'Yaya' ? t('Yürüme mesafesinde uygun yer yok. Araçla dene ya da süreyi uzat.') : t('Şehri veya ilgi alanını değiştirip tekrar dene.')} />}
    <TravelButton title={t('Başlangıç ve varışı kendim seçeyim')} secondary icon="map-outline" onPress={onManual} />
    </View>
  </Sheet>;
}

const styles = StyleSheet.create({
  content: {gap:10},
  origin: {borderRadius:24, gap:12, padding:14},
  row: {flexDirection:'row', gap:12, alignItems:'center', minHeight:48},
  pin: {width:44,height:44,backgroundColor:travel.mint,borderRadius:18,alignItems:'center',justifyContent:'center'},
  city: {color:travel.ink,fontWeight:'800',fontSize:19},
  stepper:{flexDirection:'row',alignItems:'center',borderRadius:23,backgroundColor:travel.mint},
  step:{width:44,height:44,alignItems:'center',justifyContent:'center'},
  number:{fontSize:20,minWidth:28,textAlign:'center',fontVariant:['tabular-nums'],fontWeight:'800',color:travel.ink},
  label: { fontSize:16, fontWeight: '700', color: colors.ink, marginTop: spacing.sm },
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  summary: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, padding: spacing.sm, borderRadius: radius.md, backgroundColor: colors.paleMint, marginTop: spacing.sm },
  summaryText: { ...type.caption, fontWeight: '700', color: colors.greenDark, flex: 1 },
  stop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 56 },
  rail: { width: 46, alignItems: 'center', alignSelf: 'stretch', paddingTop: 18 },
  time: { ...type.caption, fontWeight: '700', color: colors.ink, fontVariant: ['tabular-nums'] },
  line: { flex: 1, width: 2, borderRadius: 1, backgroundColor: colors.green + '33', marginTop: 4 },
  icon: { width: 40, alignItems: 'center' },
  note: { ...type.caption, color: colors.muted, marginTop: spacing.xs },
  walk: { ...type.caption, color: '#9A481D' },
});
