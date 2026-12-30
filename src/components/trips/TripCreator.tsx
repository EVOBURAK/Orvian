import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Animated, Image, Keyboard, StyleSheet, Text, TextInput, View } from 'react-native';
import { useDiscovery } from '../../context/DiscoveryContext';
import type { NewTrip } from '../../context/DiscoveryContext';
import { destinationPhoto, getBundledPlacePhoto, placePhotos } from '../../data/placePhotos';
import type { PlacePhoto } from '../../data/placePhotos';
import { getPlaceCoordinates } from '../../data/places';
import type { Place } from '../../data/places';
import { isInTurkey } from '../../data/turkeyBorder';
import { normalizeSearch } from '../../data/searchCatalog';
import type { IconName } from '../../icons';
import { t, tn, tParts, tType, tx } from '../../i18n';
import { dateRange, shortDate, weekday } from '../../i18n/dates';
import { addDays, parseISODate, toISODate, todayISO } from '../../services/dates';
import type { PlanInterest, PlanMode } from '../../services/dayPlanner';
import type { GeoPoint } from '../../services/geocoding';
import { haptics } from '../../services/haptics';
import { countPlus, plusNeeded } from '../../services/plusGate';
import { placeFame } from '../../services/placeScope';
import { searchLocations } from '../../services/searchIndex';
import { draftTripDays, refineDraft } from '../../services/tripPlanner';
import type { DraftDay, TripPace } from '../../services/tripPlanner';
import { Rise, useReduceMotion } from '../motion';
import { PhotoCredit } from '../PhotoCredit';
import { Pressable } from '../Pressable';
import { TravelButton, TravelPanel, travel } from '../TravelUI';
import { usePlacePhoto } from '../usePlacePhoto';
import { RangeCalendar, weekend } from './RangeCalendar';

/*
 * GEZİ OLUŞTURMA (30 Aralık 2026)
 * Üç adım, her adımda tek karar: yer, tarih, hazır plan. Tempo, ilgi alanı ve ulaşım sorulmaz; plan en çok istenen ayarla
 * gelir, değiştirmek isteyen planın üstündeki satırdan değiştirir ve plan o an yenilenir.
 */
type Step = 'where' | 'when' | 'plan';
type Destination = { name: string; point?: GeoPoint; region?: boolean };
/** Sayfanın başlığı, alt çubuğu ve geri düğmesi. `page` değişince sayfa başa kayar. */
export type CreatorChrome = { page?: Step; title?: string; footer?: ReactNode; onBack?: () => void };

/** Sıra gerçek ziyaretçi sayısına göre (data/placeVisits): İstanbul ve Antalya her yıl açık ara önde. */
const popular: Destination[] = [
  { name: 'İstanbul', point: { latitude: 41.01, longitude: 28.98 } },
  { name: 'Antalya', point: { latitude: 36.885, longitude: 30.705 } },
  { name: 'Kapadokya', point: { latitude: 38.64, longitude: 34.84 }, region: true },
  { name: 'İzmir', point: { latitude: 38.42, longitude: 27.14 } },
  { name: 'Bodrum', point: { latitude: 37.04, longitude: 27.43 } },
  { name: 'Pamukkale', point: { latitude: 37.92, longitude: 29.12 } },
  { name: 'Trabzon', point: { latitude: 41.0, longitude: 39.72 } },
];
/** Kapadokya'da peribacaları (kaya kilisesinin içi değil), Trabzon'da Sümela: listede yeri dağın içinde, şehir merkezinde değil. */
const tilePhoto = (item: Destination) => item.name === 'Kapadokya' ? placePhotos.pasabag : destinationPhoto(item.name, item.name === 'Trabzon' ? { latitude: 40.69, longitude: 39.66 } : item.point);
const paces: Array<{ value: TripPace; label: string }> = [{ value: 'Sakin', label: 'Sakin' }, { value: 'Dengeli', label: 'Dengeli' }, { value: 'Dolu', label: 'Dolu' }];
const interests: Array<{ value: PlanInterest; label: string }> = [
  { value: 'Karışık', label: 'Karışık' }, { value: 'Tarih', label: 'Tarih' }, { value: 'Doğa', label: 'Doğa' }, { value: 'Müze', label: 'Müze' }, { value: 'Manzara', label: 'Manzara' },
];
const modes: Array<{ value: PlanMode; label: string }> = [{ value: 'Araç', label: 'Arabayla' }, { value: 'Yaya', label: 'Yürüyerek' }];
type Taste = { pace: TripPace; interest: PlanInterest; mode: PlanMode };

export function TripCreator({ region, regionPoint, firstStop, places, onChrome, onSave }: {
  region?: string; regionPoint?: GeoPoint;
  /** Yer kartından "Geziye ekle" ile gelindiyse ilk günün ilk durağı. */
  firstStop?: Place;
  /** Kullanıcının ve katalogun yerleri (öneri havuzuna katılır). */
  places: ReadonlyMap<string, Place>;
  onChrome: (chrome: CreatorChrome) => void;
  onSave: (input: NewTrip, days: Place[][]) => void;
}) {
  const { savedPlaceIds, visitedPlaceIds } = useDiscovery();
  const [destination, setDestination] = useState<Destination | undefined>(region ? { name: region, point: regionPoint } : undefined);
  const [step, setStep] = useState<Step>(region ? 'when' : 'where');
  const [query, setQuery] = useState('');
  const [start, setStart] = useState(() => weekend(addDays(parseISODate(todayISO()) ?? new Date(), 1)));
  const [dayCount, setDayCount] = useState(2);
  const [taste, setTaste] = useState<Taste>({ pace: 'Dengeli', interest: 'Karışık', mode: 'Araç' });
  const [tasteOpen, setTasteOpen] = useState(false);
  const [draft, setDraft] = useState<Map<number, DraftDay>>();
  const [busy, setBusy] = useState<number | 'all'>();
  const [rejected, setRejected] = useState<Place[]>([]);
  const request = useRef<AbortController>(undefined);
  const roads = useRef<AbortController>(undefined);
  const counted = useRef(false);
  useEffect(() => () => { request.current?.abort(); roads.current?.abort(); }, []);

  const matches = useMemo(() => query.trim().length < 2 ? []
    : searchLocations(query, 12).filter((item) => item.kind === 'city' || item.kind === 'region').slice(0, 7), [query]);
  // Kaydettiği yerlerin toplandığı iller: "İzmir · 4 kayıtlı yer".
  const savedCities = useMemo(() => {
    const count = new Map<string, { places: number; point: GeoPoint }>();
    for (const id of savedPlaceIds) {
      const place = places.get(id);
      const point = place && getPlaceCoordinates(place);
      if (!place?.region || !point || !isInTurkey(point)) continue;
      const seen = count.get(place.region);
      count.set(place.region, { places: (seen?.places ?? 0) + 1, point: seen?.point ?? point });
    }
    return [...count].sort((a, b) => b[1].places - a[1].places).slice(0, 3);
  }, [places, savedPlaceIds]);
  const inTurkey = !destination?.point || isInTurkey(destination.point) || Boolean(destination.region);

  function go(next: Step) {
    Keyboard.dismiss();
    setStep(next);
  }
  function choose(next: Destination) {
    haptics.selection();
    setDestination(next);
    setQuery('');
    go('when');
  }
  function leavePlan() {
    request.current?.abort();
    request.current = undefined;
    roads.current?.abort();
    setBusy(undefined);
    setDraft(undefined);
    setRejected([]);
    setTasteOpen(false);
    go('when');
  }

  /** `only`: tek günü başka yerlerle yeniden kur. `next`: tempo, ilgi alanı ya da ulaşım değişti, bütün plan yenilensin. */
  async function plan(only?: number, next: Taste = taste) {
    if (!destination || (only !== undefined && request.current) || (!counted.current && plusNeeded('dayPlan'))) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    roads.current?.abort();
    setBusy(only ?? 'all');
    if (only === undefined) { haptics.light(); go('plan'); }
    const keep = only === undefined ? [] : [...draft ?? []].flatMap(([day, item]) => day === only ? [] : item.plan.stops.map(({ place }) => place));
    const dropped = only === undefined ? rejected : [...rejected, ...(draft?.get(only)?.plan.stops.map(({ place }) => place) ?? [])];
    if (only !== undefined) setRejected(dropped);
    try {
      const days = await draftTripDays({
        destination: destination.name, point: destination.point, ...next, visited: new Set(visitedPlaceIds), extra: places.values(),
        targets: only === undefined ? Array.from({ length: dayCount }, (_, index) => index) : [only],
        taken: [...(firstStop ? [firstStop] : []), ...keep, ...dropped],
      }, controller.signal).catch(() => new Map<number, DraftDay>());
      if (controller.signal.aborted) return;
      setDraft(only === undefined ? days : new Map([...draft ?? [], ...days].sort((a, b) => a[0] - b[0])));
      if (!counted.current) { counted.current = true; countPlus('dayPlan'); }
      if (days.size) haptics.success();
      const online = new AbortController();
      roads.current = online;
      void refineDraft(days, next.mode, online.signal, (day, better) => setDraft((current) => {
        const item = current?.get(day);
        // Kullanıcı o arada durak çıkardıysa sırası bozulmaz.
        if (!current || !item || item.plan !== days.get(day)?.plan) return current;
        return new Map(current).set(day, { ...item, plan: better });
      }));
    } finally {
      if (request.current === controller) { request.current = undefined; setBusy(undefined); }
    }
  }
  function change(part: Partial<Taste>) {
    const next = { ...taste, ...part };
    setTaste(next);
    void plan(undefined, next);
  }
  function removeStop(day: number, place: Place) {
    haptics.selection();
    setRejected((list) => [...list, place]);
    setDraft((current) => {
      const item = current?.get(day);
      if (!current || !item) return current;
      const stops = item.plan.stops.filter((stop) => stop.place.id !== place.id);
      const next = new Map(current);
      if (stops.length) next.set(day, { ...item, plan: { ...item.plan, stops } });
      else next.delete(day);
      return next;
    });
  }
  function save(empty: boolean) {
    if (!destination) return;
    request.current?.abort();
    roads.current?.abort();
    Keyboard.dismiss();
    const days = Array.from({ length: dayCount }, (_, day) => [
      ...(day === 0 && firstStop ? [firstStop] : []),
      ...(empty ? [] : draft?.get(day)?.plan.stops.map(({ place }) => place) ?? []),
    ]);
    onSave({ title: '', destination: destination.name, destinationPoint: destination.point, startDate: toISODate(start), dayCount, color: travel.ink }, days);
  }

  const total = draft ? [...draft.values()].reduce((sum, { plan: item }) => sum + item.stops.length, 0) : 0;
  // Alt çubuk sayfada (kaydırmayla gitmez): düğmeler güncel hâli kullansın diye her çizimde tazelenir.
  const actions = useRef({ plan, save, leavePlan });
  actions.current = { plan, save, leavePlan };
  const preset = Boolean(region);
  useEffect(() => {
    if (step === 'where') onChrome({ page: step, title: 'Nereye gidiyorsun?' });
    else if (step === 'when') onChrome({ page: step, title: 'Ne zaman?', onBack: preset ? undefined : () => setStep('where'), footer: <View>
      <TravelButton icon="sparkles" title={t('Planımı hazırla')} onPress={() => { void actions.current.plan(); }} />
      <Pressable accessibilityRole="button" onPress={() => actions.current.save(true)} style={({ pressed }) => [styles.quiet, pressed && styles.pressed]}>
        <Text style={styles.quietText}>{t('Günleri kendim doldurayım')}</Text>
      </Pressable>
    </View> });
    else onChrome({ page: step, title: busy === 'all' ? 'Planın hazırlanıyor' : total ? 'Planın hazır' : 'Yeni gezi', onBack: () => actions.current.leavePlan(),
      footer: <TravelButton icon="checkmark" title={t('Geziyi oluştur')} disabled={busy !== undefined} onPress={() => actions.current.save(false)} /> });
  }, [busy, onChrome, preset, step, total]);
  useEffect(() => () => onChrome({}), [onChrome]);

  if (step === 'where' || !destination) return <Rise key="where" style={styles.page}>
    <View style={styles.search}>
      <Ionicons name="search" size={20} color={travel.muted} />
      <TextInput accessibilityLabel={t('Şehir veya bölge')} placeholder={t('Şehir, ilçe ya da bölge ara')} placeholderTextColor={travel.muted} value={query}
        onChangeText={setQuery} maxLength={60} autoCorrect={false} returnKeyType="done" style={styles.searchInput}
        onSubmitEditing={() => {
          const exact = matches.find((item) => normalizeSearch(item.name) === normalizeSearch(query)) ?? matches[0];
          if (exact) choose({ name: exact.name, point: exact.point, region: exact.kind === 'region' });
          else if (query.trim()) choose({ name: query.trim() });
        }} />
      {query ? <Pressable accessibilityRole="button" accessibilityLabel={t('Aramayı temizle')} hitSlop={8} onPress={() => setQuery('')} style={styles.clear}>
        <Ionicons name="close" size={17} color={travel.ink} />
      </Pressable> : null}
    </View>
    {query.trim().length >= 2 ? matches.length ? <TravelPanel style={styles.list}>{matches.map((item, index) => <Row key={item.id} icon={item.kind === 'region' ? 'map-outline' : 'location-outline'}
      title={item.kind === 'region' ? tType(item.name) : tx(item.name)} line={tParts(item.subtitle)} divided={index > 0}
      onPress={() => choose({ name: item.name, point: item.point, region: item.kind === 'region' })} />)}</TravelPanel>
      : <TravelPanel style={styles.list}><Row icon="add" title={query.trim()} line={t('Listede yok, bu adla devam et')} onPress={() => choose({ name: query.trim() })} /></TravelPanel>
      : <>
        {savedCities.length ? <>
          <Text accessibilityRole="header" style={styles.heading}>{t('Kaydettiğin yerler')}</Text>
          <TravelPanel style={styles.list}>{savedCities.map(([name, info], index) => <Row key={name} icon="bookmark-outline" title={tx(name)} line={tn('{n} kayıtlı yer', info.places)} divided={index > 0}
            onPress={() => choose({ name, point: searchLocations(name, 1)[0]?.point ?? info.point })} />)}</TravelPanel>
        </> : null}
        <Text accessibilityRole="header" style={styles.heading}>{t('En çok gidilenler')}</Text>
        <View style={styles.tiles}>{popular.map((item, index) => <DestinationTile key={item.name} item={item} wide={index === 0} onPress={() => choose(item)} />)}</View>
        <PhotoSources photos={popular.map((item) => ({ name: tx(item.name), photo: tilePhoto(item) }))} />
      </>}
  </Rise>;

  if (step === 'when') {
    const today = parseISODate(todayISO()) ?? new Date();
    const quick = [
      { label: 'Bu hafta sonu', start: weekend(today), days: 2 },
      { label: 'Gelecek hafta sonu', start: weekend(today, 1), days: 2 },
      { label: '1 hafta', start, days: 7 },
    ];
    const photo = tilePhoto(destination);
    return <Rise key="when" style={styles.page}>
      <View style={styles.summary}>
        <View style={styles.summaryPhoto}>{photo ? <Image source={photo.source} accessible={false} resizeMode="cover" style={styles.fill} fadeDuration={0} />
          : <Ionicons name="location" size={24} color={travel.accent} />}</View>
        <View style={styles.flex}>
          <Text style={styles.summaryTitle} numberOfLines={1}>{destination.region ? tType(destination.name) : tx(destination.name)}</Text>
          <Text accessibilityLiveRegion="polite" style={styles.summaryLine}>{dateRange(start, dayCount) + ' · ' + tn('{n} gün', dayCount)}</Text>
          {firstStop ? <Text style={styles.muted} numberOfLines={1}>{t('İlk durak')} · {tx(firstStop.name)}</Text> : null}
        </View>
      </View>
      <View style={styles.chips}>{quick.map((item) => {
        const selected = toISODate(item.start) === toISODate(start) && item.days === dayCount;
        return <Pressable key={item.label} accessibilityRole="button" accessibilityState={{ selected }} onPress={() => { haptics.selection(); setStart(item.start); setDayCount(item.days); }}
          style={({ pressed }) => [styles.chip, selected && styles.chipOn, pressed && styles.pressed]}>
          <Text style={[styles.chipText, selected && styles.chipTextOn]} numberOfLines={1}>{t(item.label)}</Text>
        </Pressable>;
      })}</View>
      <TravelPanel style={styles.calendar}>
        <RangeCalendar start={start} dayCount={dayCount} minimum={today} onChange={(nextStart, days) => { setStart(nextStart); setDayCount(days); }} />
      </TravelPanel>
      {!inTurkey ? <Text style={styles.note}>
        {t('Orvian haritası şimdilik Türkiye’yi kapsıyor. Planın burada durur, duraklar telefonunun harita uygulamasında açılır.')}</Text> : null}
    </Rise>;
  }

  const heroPhoto = tilePhoto(destination);
  return <Rise key="plan" style={styles.page}>
    <View style={styles.hero}>
      {heroPhoto ? <Image source={heroPhoto.source} accessible={false} resizeMode="cover" style={styles.fill} fadeDuration={0} />
        : <LinearGradient pointerEvents="none" colors={['#6B44C9', '#2E1A66']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />}
      <LinearGradient pointerEvents="none" colors={['#0A102214', '#0A1022D9']} locations={[0.2, 1]} style={StyleSheet.absoluteFill} />
      <Text accessibilityRole="header" style={styles.heroTitle} numberOfLines={2}>{t('{city} gezisi', { city: tx(destination.name) })}</Text>
      <Text style={styles.heroLine}>{[dateRange(start, dayCount, true), total ? tn('{n} durak', total) : undefined].filter(Boolean).join(' · ')}</Text>
    </View>
    {inTurkey ? <TravelPanel style={styles.list}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: tasteOpen }} accessibilityLabel={t('Planı ayarla')} onPress={() => { haptics.selection(); setTasteOpen(!tasteOpen); }}
        style={({ pressed }) => [styles.taste, pressed && styles.pressed]}>
        <Ionicons name="options-outline" size={20} color={travel.accent} />
        <Text style={[styles.strong, styles.flex]} numberOfLines={1}>{[t(taste.pace), t(taste.interest), t(modes.find((item) => item.value === taste.mode)!.label)].join(' · ')}</Text>
        <Ionicons name={tasteOpen ? 'chevron-up' : 'chevron-down'} size={18} color={travel.faint} />
      </Pressable>
      {tasteOpen ? <View style={styles.tasteBody}>
        <Options label="Tempo" values={paces} value={taste.pace} onChange={(pace) => change({ pace })} />
        <Options label="İlgi alanı" values={interests} value={taste.interest} onChange={(interest) => change({ interest })} />
        <Options label="Ulaşım" values={modes} value={taste.mode} onChange={(mode) => change({ mode })} />
      </View> : null}
    </TravelPanel> : null}
    {busy === 'all' && !draft ? <Waiting count={Math.min(dayCount, 3)} />
      : !draft?.size ? <TravelPanel style={styles.none}>
        <Ionicons name="map-outline" size={26} color={travel.accent} />
        <Text style={styles.noneTitle}>{t('Hazır plan çıkmadı')}</Text>
        <Text style={styles.muted}>{t(inTurkey ? 'Burası için yeterli yer bulunamadı. Üstteki satırdan ilgi alanını değiştir ya da geziyi oluşturup durakları kendin ekle.'
          : 'Yurt dışında duraklar kendiliğinden gelmez. Geziyi oluştur, istediğin yerleri arayıp eklersin.')}</Text>
      </TravelPanel>
        : <View style={[styles.page, busy === 'all' && styles.stale]}>
          {Array.from({ length: dayCount }, (_, day) => <DayCard key={day} day={day} date={addDays(start, day)} draft={draft.get(day)} alone={dayCount === 1}
            first={day === 0 ? firstStop : undefined} busy={busy === day} locked={busy !== undefined} onRemove={(place) => removeStop(day, place)} onRenew={() => { void plan(day); }} />)}
        </View>}
    {total ? <PhotoSources photos={[{ name: tx(destination.name), photo: heroPhoto }]} stops={[...draft!.values()].flatMap((item) => item.plan.stops.map(({ place }) => place))} /> : null}
  </Rise>;
}

function Row({ icon, title, line, divided, onPress }: { icon: IconName; title: string; line?: string; divided?: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={[title, line].filter(Boolean).join(', ')} onPress={onPress}
    style={({ pressed }) => [styles.row, divided && styles.divided, pressed && styles.pressed]}>
    <View style={styles.rowIcon}><Ionicons name={icon} size={18} color={travel.accent} /></View>
    <View style={styles.flex}>
      <Text style={styles.strong} numberOfLines={1}>{title}</Text>
      {line ? <Text style={styles.muted} numberOfLines={1}>{line}</Text> : null}
    </View>
    <Ionicons name="chevron-forward" size={17} color={travel.faint} />
  </Pressable>;
}

function DestinationTile({ item, wide, onPress }: { item: Destination; wide: boolean; onPress: () => void }) {
  const photo = tilePhoto(item);
  return <Pressable accessibilityRole="button" accessibilityLabel={tx(item.name)} onPress={onPress} style={({ pressed }) => [styles.tile, wide && styles.tileWide, pressed && styles.pressed]}>
    {photo ? <Image source={photo.source} accessible={false} resizeMode="cover" style={styles.fill} fadeDuration={0} /> : null}
    <LinearGradient pointerEvents="none" colors={['#0A102200', '#0A1022C7']} locations={[0.4, 1]} style={StyleSheet.absoluteFill} />
    <Text style={[styles.tileText, wide && styles.tileTextWide]} numberOfLines={1}>{tx(item.name)}</Text>
  </Pressable>;
}

function Options<T extends string>({ label, values, value, onChange }: { label: string; values: readonly { value: T; label: string }[]; value: T; onChange: (value: T) => void }) {
  return <View style={styles.optionRow}>
    <Text style={styles.optionLabel}>{t(label)}</Text>
    <View accessibilityRole="radiogroup" accessibilityLabel={t(label)} style={styles.track}>{values.map((item) => <Pressable key={item.value} accessibilityRole="radio" accessibilityState={{ checked: item.value === value }}
      onPress={() => { if (item.value !== value) onChange(item.value); }} style={[styles.option, item.value === value && styles.optionOn]}>
      <Text style={[styles.optionText, item.value === value && styles.optionTextOn]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.75}>{t(item.label)}</Text>
    </Pressable>)}</View>
  </View>;
}

/** Plan gelene kadar günlerin yeri belli olsun (çoğu telefonda bir saniyeden kısa). */
function Waiting({ count }: { count: number }) {
  const reduce = useReduceMotion();
  const [glow] = useState(() => new Animated.Value(0.5));
  useEffect(() => {
    if (reduce) return undefined;
    const pulse = Animated.loop(Animated.sequence([1, 0.5].map((toValue) => Animated.timing(glow, { toValue, duration: 650, useNativeDriver: true, isInteraction: false }))));
    pulse.start();
    return () => pulse.stop();
  }, [glow, reduce]);
  return <Animated.View accessibilityLabel={t('Planın hazırlanıyor')} style={[styles.page, { opacity: glow }]}>
    {Array.from({ length: count }, (_, index) => <View key={index} style={styles.waiting} />)}
  </Animated.View>;
}

function DayCard({ day, date, draft, first, alone, busy, locked, onRemove, onRenew }: {
  day: number; date: Date; draft?: DraftDay; first?: Place; alone: boolean; busy: boolean; locked: boolean; onRemove: (place: Place) => void; onRenew: () => void;
}) {
  const [open, setOpen] = useState(alone);
  const stops = draft?.plan.stops ?? [];
  const all = [...(first ? [first] : []), ...stops.map(({ place }) => place)];
  // Günün adı en bilinen durağı: "Derinkuyu Yeraltı Şehri". İlçe adı aynı gezide her gün aynı çıkıyordu.
  const star = [...all].sort((a, b) => placeFame(b) - placeFame(a))[0];
  const minutes = stops.reduce((sum, stop) => sum + stop.travelMin + stop.visitMin, 0);
  const pictured = [...all].sort((a, b) => Number(hasPhoto(b)) - Number(hasPhoto(a)));
  const line = [weekday(date) + ' ' + shortDate(date), all.length ? tn('{n} durak', all.length) : undefined, stops.length ? t('yaklaşık {n} saat', { n: Math.max(1, Math.round(minutes / 60)) }) : undefined].filter(Boolean).join(' · ');
  return <TravelPanel style={styles.day}>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={[t('{n}. gün', { n: day + 1 }), star && tx(star.name), line].filter(Boolean).join(', ')}
      onPress={() => { haptics.selection(); setOpen(!open); }} style={({ pressed }) => [styles.dayHead, pressed && styles.pressed]}>
      <View style={styles.dayBadge}><Text style={styles.dayNumber}>{day + 1}</Text></View>
      <View style={styles.flex}>
        <Text style={styles.dayTitle} numberOfLines={1}>{star ? tx(star.name) : t('Boş gün')}</Text>
        <Text style={styles.muted} numberOfLines={1}>{line}</Text>
      </View>
      <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={travel.faint} />
    </Pressable>
    {open ? <Rise>
      {first ? <DayStop place={first} last={!stops.length} /> : null}
      {stops.map((stop, index) => <DayStop key={stop.place.id} place={stop.place} visit={stop.visitMin} last={index === stops.length - 1} onRemove={() => onRemove(stop.place)} />)}
      <Pressable accessibilityRole="button" accessibilityState={{ busy, disabled: locked }} disabled={locked} onPress={onRenew} style={({ pressed }) => [styles.renew, (pressed || locked) && styles.pressed]}>
        <Ionicons name={busy ? 'hourglass-outline' : 'refresh'} size={17} color={travel.accent} /><Text style={styles.renewText}>{t('Başka yerler öner')}</Text>
      </Pressable>
    </Rise> : pictured.length ? <View pointerEvents="none" style={styles.thumbs}>
      {pictured.slice(0, 4).map((place, index) => <View key={place.id} style={styles.thumbWide}>
        <StopPhoto place={place} />
        {index === 3 && all.length > 4 ? <View style={styles.more}><Text style={styles.moreText}>+{all.length - 4}</Text></View> : null}
      </View>)}
    </View> : null}
  </TravelPanel>;
}

const hasPhoto = (place: Place) => Boolean(place.imageUrl || getBundledPlacePhoto(place));
function StopPhoto({ place }: { place: Place }) {
  const { source } = usePlacePhoto(place);
  return source ? <Image source={source} accessible={false} resizeMode="cover" style={styles.fill} /> : <Ionicons name="location-outline" size={19} color={travel.accent} />;
}

function DayStop({ place, visit, last, onRemove }: { place: Place; visit?: number; last: boolean; onRemove?: () => void }) {
  return <View style={styles.stop}>
    <View style={styles.rail}>
      <View style={styles.thumb}><StopPhoto place={place} /></View>
      {!last ? <View style={styles.line} /> : null}
    </View>
    <View style={styles.stopText}>
      <Text style={styles.strong} numberOfLines={2}>{tx(place.name)}</Text>
      <Text style={styles.muted} numberOfLines={1}>{[tType(place.typeLabel ?? place.category), visit ? tn('{n} dk', visit) : undefined].filter(Boolean).join(' · ')}</Text>
    </View>
    {onRemove ? <Pressable accessibilityRole="button" accessibilityLabel={t('{name} durağını çıkar', { name: tx(place.name) })} onPress={onRemove}
      style={({ pressed }) => [styles.remove, pressed && styles.pressed]}><Ionicons name="close" size={18} color={travel.faint} /></Pressable> : null}
  </View>;
}

/** Fotoğrafların sahibi ve lisansı tek yerde: her durağın altında ayrı satır olunca plan okunmuyordu. */
function PhotoSources({ photos, stops = [] }: { photos: { name: string; photo?: PlacePhoto }[]; stops?: Place[] }) {
  const [open, setOpen] = useState(false);
  return <View>
    <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setOpen(!open)} style={({ pressed }) => [styles.sources, pressed && styles.pressed]}>
      <Text style={styles.sourcesText}>{t('Fotoğraf kaynakları')}</Text>
      <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={13} color={travel.faint} />
    </Pressable>
    {open ? <View style={styles.sourceList}>
      {photos.map(({ name, photo }) => photo ? <View key={name}><Text style={styles.sourceName}>{name}</Text><PhotoCredit photo={photo} short /></View> : null)}
      {stops.map((place) => <StopSource key={place.id} place={place} />)}
    </View> : null}
  </View>;
}
function StopSource({ place }: { place: Place }) {
  const { source, credit } = usePlacePhoto(place);
  return source && credit ? <View><Text style={styles.sourceName}>{tx(place.name)}</Text><PhotoCredit photo={credit} short /></View> : null;
}

const styles = StyleSheet.create({
  page: { gap: 14 },
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.55 },
  stale: { opacity: 0.45 },
  strong: { color: travel.ink, fontSize: 16, lineHeight: 21, fontWeight: '700' },
  muted: { color: travel.muted, fontSize: 13, lineHeight: 18 },
  note: { color: travel.muted, fontSize: 13, lineHeight: 18, paddingHorizontal: 4 },
  heading: { color: travel.ink, fontSize: 18, lineHeight: 23, fontWeight: '800', letterSpacing: -0.4, marginTop: 8 },
  fill: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, width: 'auto', height: 'auto' },

  search: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 17, borderRadius: 28, backgroundColor: travel.surface, borderWidth: 1, borderColor: travel.line },
  searchInput: { flex: 1, minHeight: 54, color: travel.ink, fontSize: 17 },
  clear: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: travel.line },
  list: { borderRadius: 26, paddingHorizontal: 15 },
  row: { minHeight: 64, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 9 },
  rowIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: travel.mint },
  divided: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: travel.line },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { flexGrow: 1, flexBasis: '47%', height: 138, borderRadius: 26, borderCurve: 'continuous', overflow: 'hidden', justifyContent: 'flex-end', padding: 15, backgroundColor: '#2E1A66' },
  tileWide: { flexBasis: '100%', height: 184 },
  tileText: { color: '#FFFFFF', fontSize: 19, lineHeight: 24, fontWeight: '800', letterSpacing: -0.4 },
  tileTextWide: { fontSize: 27, lineHeight: 33, letterSpacing: -0.8 },

  summary: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  summaryPhoto: { width: 68, height: 68, borderRadius: 22, borderCurve: 'continuous', overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: travel.mint },
  summaryTitle: { color: travel.ink, fontSize: 22, lineHeight: 28, fontWeight: '800', letterSpacing: -0.6 },
  summaryLine: { color: travel.accent, fontSize: 16, lineHeight: 21, fontWeight: '700' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 42, justifyContent: 'center', paddingHorizontal: 14, borderRadius: 21, borderWidth: 1, borderColor: travel.line, backgroundColor: travel.surface },
  chipOn: { borderColor: travel.accent, backgroundColor: travel.mint },
  chipText: { color: travel.ink, fontSize: 14, fontWeight: '600' },
  chipTextOn: { color: travel.accent, fontWeight: '800' },
  calendar: { borderRadius: 28, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 14 },
  quiet: { minHeight: 46, alignItems: 'center', justifyContent: 'center' },
  quietText: { color: travel.muted, fontSize: 14, fontWeight: '700' },

  hero: { height: 178, borderRadius: 30, borderCurve: 'continuous', overflow: 'hidden', justifyContent: 'flex-end', padding: 19, backgroundColor: '#2E1A66' },
  heroTitle: { color: '#FFFFFF', fontSize: 27, lineHeight: 33, fontWeight: '800', letterSpacing: -0.8 },
  heroLine: { color: '#FFFFFFE6', fontSize: 15, lineHeight: 21, fontWeight: '600' },
  taste: { minHeight: 52, flexDirection: 'row', alignItems: 'center', gap: 10 },
  tasteBody: { gap: 13, paddingBottom: 16 },
  optionRow: { gap: 6 },
  optionLabel: { color: travel.muted, fontSize: 13, fontWeight: '600' },
  track: { flexDirection: 'row', padding: 3, borderRadius: 21, backgroundColor: travel.subtle },
  option: { flex: 1, minWidth: 0, minHeight: 38, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5, borderRadius: 19 },
  optionOn: { backgroundColor: travel.accent },
  optionText: { color: travel.muted, fontSize: 14, fontWeight: '600' },
  optionTextOn: { color: '#FFFFFF', fontWeight: '800' },
  waiting: { height: 142, borderRadius: 28, borderCurve: 'continuous', backgroundColor: travel.subtle },
  none: { borderRadius: 28, padding: 20, gap: 8, alignItems: 'flex-start' },
  noneTitle: { color: travel.ink, fontSize: 18, fontWeight: '800' },

  day: { borderRadius: 28, padding: 14 },
  dayHead: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 46 },
  dayBadge: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: travel.accent },
  dayNumber: { color: '#FFFFFF', fontSize: 17, fontWeight: '800' },
  dayTitle: { color: travel.ink, fontSize: 18, lineHeight: 23, fontWeight: '800', letterSpacing: -0.4 },
  thumbs: { flexDirection: 'row', gap: 7, marginTop: 12 },
  thumbWide: { flex: 1, height: 74, borderRadius: 18, borderCurve: 'continuous', overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: travel.ice },
  more: { position: 'absolute', top: 0, bottom: 0, left: 0, right: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: '#0A102299' },
  moreText: { color: '#FFFFFF', fontSize: 17, fontWeight: '800' },
  stop: { flexDirection: 'row', gap: 12, minHeight: 66 },
  rail: { alignItems: 'center', paddingTop: 12 },
  thumb: { width: 52, height: 52, borderRadius: 17, borderCurve: 'continuous', overflow: 'hidden', alignItems: 'center', justifyContent: 'center', backgroundColor: travel.ice },
  line: { flex: 1, width: 2, minHeight: 6, marginTop: 6, marginBottom: -6, borderRadius: 1, backgroundColor: travel.line },
  stopText: { flex: 1, minWidth: 0, justifyContent: 'center', height: 52, marginTop: 12 },
  remove: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginEnd: -10, marginTop: 16 },
  renew: { minHeight: 46, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, marginTop: 14, borderRadius: 23, backgroundColor: travel.mint },
  renewText: { color: travel.accent, fontSize: 15, fontWeight: '800' },
  sources: { alignSelf: 'flex-start', minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 4 },
  sourcesText: { color: travel.faint, fontSize: 12, fontWeight: '600' },
  sourceList: { gap: 8, paddingHorizontal: 4, paddingBottom: 6 },
  sourceName: { color: travel.muted, fontSize: 12, lineHeight: 16, fontWeight: '700' },
});
