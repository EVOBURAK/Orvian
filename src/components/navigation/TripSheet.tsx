import { MotionGlyph, TravelOrb, type GlyphName } from '../OrvianMotion';
import { navText } from '../../i18n/navigation';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Image, PanResponder, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Pressable } from '../Pressable';
import type { NavProgress } from '../../routing';
import { formatDistance, formatDuration, localDistanceUnit, localTimeUnit, localNumber, speedUnit } from '../../i18n/routeUnits';
import { haptics } from '../../services/haptics';
import { serviceMeta, upcoming } from '../../services/roadServices';
import type { RoadService, ServiceKind } from '../../services/roadServices';
import type { RouteTown } from '../../services/routeTowns';
import { appleSpring, radius, spacing } from '../../theme';
import { SpringPressable, useReduceMotion } from '../motion';
import { clockAfter, distanceParts, durationParts } from './navFormat';
import { NavSymbol } from './NavSymbol';
import type { NavigationSymbol } from './NavSymbol';
import { NavGlass } from './NavGlass';
import { navCard, navDay, navNight, navShadow, useNavigationPalette } from './navTheme';
import type { NavPalette } from './navTheme';

import { t, tx } from '../../i18n';
export type VoiceLevel = 'full' | 'alerts' | 'off';
export type NavStop = { id: string; name: string; point: { latitude: number; longitude: number }; along: number };

type Props = {
  progress: NavProgress | null;
  destination: string;
  driving: boolean;
  trip: { startedAt: number; travelledMeters: number };
  towns: RouteTown[];
  services: RoadService[];
  servicesLoading?: boolean;
  servicesError?: boolean;
  onRetryServices: () => void;
  panel: ServiceKind | null;
  onPanel: (kind: ServiceKind | null) => void;
  onFocusService: (service: RoadService) => void;
  onAddService: (service: RoadService) => void;
  stops?: NavStop[];
  onRemoveStop?: (stop: NavStop) => void;
  voice: VoiceLevel;
  speaking?: boolean;
  onVoice: (level: VoiceLevel) => void;
  onToggleVoice: () => void;
  northUp: boolean;
  onToggleNorthUp: () => void;
  onShareEta: () => void;
  onOverview: () => void;
  onExit: () => void;
  /** Sürüş modu: araç çubuğu gizlenir, yalnız özet satırı kalır (durunca geri gelir). */
  compact?: boolean;
  onReveal?: () => void;
  onExpandedChange?: (open: boolean) => void;
  onOpenWalkingAr?: () => void;
  onToggleReport?: () => void;
  onToggleTheme?: () => void;
};

const driveKinds: ServiceKind[] = ['fuel', 'food', 'rest', 'ev'];
const snapSpring = appleSpring(0.38, 0.86);
const clamp = (value: number) => Math.max(0, Math.min(1, value));
const slowKinds: ServiceKind[] = ['food', 'rest'];

export function TripSheet(props: Props) {
  const nav = useNavigationPalette();
  const styles = sheetStyles(nav);
  const { label: ink, secondary: muted, blue: accent, onBlue: onAccent, hairline: line } = nav;
  const { progress, panel, compact, onReveal } = props;
  const [open, setOpen] = useState(false);
  const { height: screenHeight } = useWindowDimensions();
  const reduceMotion = useReduceMotion();
  // reveal: 0 kapalı … 1 açık. Sürüşte ayrıntılar bağlı tutulmaz, yalnız özet çizilir.
  const [reveal] = useState(() => new Animated.Value(0));
  const [bodyHeight, setBodyHeight] = useState(0);
  const maxBody = Math.min(380, Math.round(screenHeight * 0.46));
  const shownBody = Math.min(bodyHeight, maxBody);
  const live = useRef({ height: 1, start: 0, open: false, reduceMotion, compact, onReveal });
  // Gövde daha ölçülmediyse (sürüşte bağlı değildi) en büyük boy esas alınır: 1 sayılınca küçük bir çekiş paneli uca fırlatıyordu.
  live.current.height = shownBody || maxBody;
  live.current.compact = compact;
  live.current.onReveal = onReveal;
  live.current.reduceMotion = reduceMotion;

  useEffect(() => {
    if (!compact) return;
    reveal.stopAnimation();
    reveal.setValue(0);
    live.current.open = false;
    setOpen(false);
  }, [compact, reveal]);

  function snap(target: 0 | 1, velocity = 0) {
    const opening = target === 1;
    if (opening && compact) onReveal?.();
    if (live.current.open !== opening) haptics.selection();
    live.current.open = opening;
    setOpen(opening);
    if (opening) props.onExpandedChange?.(true);
    if (live.current.reduceMotion) { reveal.setValue(target); if (!opening) props.onExpandedChange?.(false); return; }
    // Kapandığı, hareket bitince bildirilir: sürüşte gövde hemen sökülünce panel kayarak değil bir anda kapanıyordu.
    Animated.spring(reveal, { toValue: target, velocity, useNativeDriver: false, overshootClamping: false, ...snapSpring })
      .start(({ finished }) => { if (finished && !live.current.open) props.onExpandedChange?.(false); });
  }
  const snapRef = useRef(snap);
  snapRef.current = snap;
  useEffect(() => { if (panel && !live.current.open) snapRef.current(1); }, [panel]);

  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => Math.abs(g.dy) > 6 && Math.abs(g.dy) > Math.abs(g.dx) * 1.2,
    onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => { if (live.current.compact) live.current.onReveal?.(); reveal.stopAnimation((value) => { live.current.start = clamp(value); }); },
    onPanResponderMove: (_, g) => {
      // Parmağı birebir izler; uçlarda lastik direnci (Apple sayfaları gibi sınırı biraz aşar, geri yaylanır).
      const raw = live.current.start - g.dy / live.current.height;
      const value = raw < 0 ? raw * 0.25 : raw > 1 ? 1 + (raw - 1) * 0.25 : raw;
      reveal.setValue(value);
    },
    onPanResponderRelease: (_, g) => {
      const value = live.current.start - g.dy / live.current.height;
      // Hızlı fiske yönü belirler.
      // Yavaş bırakınca üçte bir çekmek yeter (açıkken aşağı, kapalıyken yukarı).
      const target = g.vy < -0.3 ? 1 : g.vy > 0.3 ? 0 : value > (live.current.start > 0.5 ? 0.68 : 0.32) ? 1 : 0;
      snapRef.current(target, Math.max(-8, Math.min(8, (-g.vy * 1000) / live.current.height)));
    },
    onPanResponderTerminate: () => {
      reveal.stopAnimation((value) => snapRef.current(value > 0.5 ? 1 : 0));
    },
  }), [reveal]);

  // Ara değer düğümleri yalnız gövde yüksekliği değişince yeniden kurulur (her GPS anında değil).
  const bodyStyle = useMemo(() => ({
    height: reveal.interpolate({ inputRange: [0, 1, 1.5], outputRange: [0, shownBody, shownBody + 24], extrapolate: 'clamp' as const }),
    opacity: reveal.interpolate({ inputRange: [0, 0.25, 1], outputRange: [0, 1, 1], extrapolate: 'clamp' as const }),
  }), [reveal, shownBody]);

  const along = progress?.along ?? 0;
  const remainingMeters = progress?.remainingMeters ?? 0;
  const remainingSeconds = progress?.remainingSeconds ?? 0;
  const pace = remainingMeters > 0 ? remainingSeconds / remainingMeters : 0;
  const nextTowns = props.towns.filter((town) => town.role === 'via' && town.alongMeters > along + 300).slice(0, 6);
  const travelled = progress ? Math.max(0, Math.min(1, along / Math.max(1, along + remainingMeters))) : 0;
  const elapsed = Math.max(0, (Date.now() - props.trip.startedAt) / 1000);
  const kinds = props.driving ? driveKinds : slowKinds;
  const list = !compact && panel && progress ? upcoming(props.services, panel, along, 4) : [];
  const counts = useMemo(() => {
    const totals: Record<ServiceKind, number> = { fuel: 0, food: 0, rest: 0, ev: 0 };
    for (const service of props.services) if (service.alongMeters > along) totals[service.kind]++;
    return totals;
  }, [props.services, along]);
  // Geçilmiş duraklar listelenmez (rotada 30 m geride kalanlar).
  const stopsAhead = compact ? [] : (props.stops ?? []).filter((stop) => stop.along > along - 30);
  const duration = progress ? durationParts(remainingSeconds) : { value: '–', unit: 'dk' };
  const distance = progress ? distanceParts(remainingMeters) : { value: '–', unit: 'km' };
  const eta = progress ? clockAfter(remainingSeconds) : '–';
  const known = Boolean(progress);
  const { destination, voice, speaking } = props;
  const spoken = progress ? [destination,navText('eta'),eta,formatDuration(remainingSeconds),formatDistance(remainingMeters)].join(', ') : t('Varış hesaplanıyor');

  // Özet satırı yalnız görünen bir değer değişince yeniden kurulur. Sürüşte ekranda yalnız o var; eskiden her konumda
  // (saniyede bir) bütün parça baştan çiziliyordu. Düğmeler son çizimin işlevlerini ref'ten okur.
  const travelledStep = Math.round(travelled * 400) / 4;
  const toggleVoice = useRef(props.onToggleVoice);
  toggleVoice.current = props.onToggleVoice;
  const summary = useMemo(() => <View>
    <View {...pan.panHandlers}>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => snapRef.current(open ? 0 : 1)}
        style={({ pressed }) => [styles.headHit, pressed && styles.headPressed]}
        accessibilityHint={t('Seçenekler için yukarı sürükle ya da dokun')}
        accessibilityActions={[{ name: 'increment', label: t('Aç') }, { name: 'decrement', label: t('Kapat') }]}
        onAccessibilityAction={(event) => {
          if (event.nativeEvent.actionName === 'increment') snapRef.current(1);
          if (event.nativeEvent.actionName === 'decrement') snapRef.current(0);
        }}
        accessibilityLabel={spoken}>
        <View style={styles.grabber} />
        <View style={styles.trio}>
          <Value value={eta} label={navText('eta')} featured />
          <Value value={duration.value} unit={known ? localTimeUnit(duration.unit) : undefined} label={navText('duration')} />
          <Value value={localNumber(distance.value)} unit={known ? localDistanceUnit(distance.unit) : undefined} label={navText('remaining')} />
          <View style={styles.voiceSpace} />
        </View>
        <View style={styles.progress}>
          <View style={[styles.progressFill, { width: `${travelledStep}%` }]} />
        </View>
        <View style={styles.destinationRow}>
          <MotionGlyph name="MapPin" size={18} color={accent} trigger={open?2:1}/>
          <Text style={styles.destination} numberOfLines={1}>{destination}</Text>
          <View style={styles.chevron}><Ionicons name={open ? 'chevron-down' : 'chevron-up'} size={18} color={muted} /></View>
        </View>
      </Pressable>
    </View>
    <Pressable accessibilityRole="button" accessibilityLabel={voice === 'off' ? t('Sesi aç') : t('Sesi kapat')}
      accessibilityHint={voice === 'alerts' ? t('Yalnız uyarılar açık') : undefined}
      onPress={() => { haptics.selection(); toggleVoice.current(); }}
      style={({ pressed }) => [styles.voiceButton, pressed && styles.headPressed]}>
      {voice==='off'?<NavSymbol name="mute" size={22} color={muted}/>
        :speaking?<TravelOrb state="listening" size={26} color={accent}/>
        :<MotionGlyph name={voice==='alerts'?'TriangleAlert':'Volume2'} size={22} color={accent}/>}
    </Pressable>
  </View>, [styles, muted, accent, pan, open, known, eta, duration.value, duration.unit, distance.value, distance.unit,
    travelledStep, destination, spoken, voice, speaking]);

  return <View style={styles.sheet}>
    <NavGlass radius={32} />
    {summary}

    {!compact ? <Animated.View style={[styles.bodyClip, bodyStyle]} pointerEvents={open ? 'auto' : 'none'}
      importantForAccessibility={open ? 'auto' : 'no-hide-descendants'} accessibilityElementsHidden={!open}>
    {/* Ölçüm: içerik serbest yükseklikte çizilir (en çok maxBody), kapsayıcı yalnız görünen kısmı kırpar. */}
    <View style={styles.bodyMeasure} onLayout={(event) => setBodyHeight(Math.round(event.nativeEvent.layout.height))}>
    <ScrollView style={{ maxHeight: maxBody }} contentContainerStyle={styles.bodyContent} showsVerticalScrollIndicator={false} scrollEnabled={open}>
      {/* Tek kırmızı, tek ana eylem. Panel açmak zaten bilinçli bir adım: ikinci onay yok. */}
      <SpringPressable accessibilityRole="button" accessibilityLabel={t('Rotayı bitir')} scaleTo={0.97}
        onPress={() => { haptics.medium(); props.onExit(); }} style={styles.end}>
        <Image source={require('../../../assets/animations/end-route.png')} fadeDuration={0} accessible={false}
          style={{width:24,height:24,tintColor:nav.red}}/>
        <Text style={styles.endText}>{t('Rotayı bitir')}</Text>
      </SpringPressable>
      <Text accessibilityRole="header" style={styles.label}>{t('Sesli yönlendirme')}</Text>
      <View style={styles.segment}>
        {([['full', 'Tam', 'sound'], ['alerts', 'Yalnız uyarılar', 'alerts'], ['off', 'Sessiz', 'mute']] as const).map(([value, label, icon]) => {
          const active = props.voice === value;
          return <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected: active }} onPress={() => { haptics.selection(); props.onVoice(value); }}
            style={[styles.segmentItem, active && styles.segmentSelected]}>
            {icon==='mute'?<NavSymbol name="mute" size={17} color={active ? onAccent : muted}/>
              :<MotionGlyph name={icon==='sound'?'Volume2':'TriangleAlert'} trigger={open&&active} size={17} color={active ? onAccent : muted}/>}
            <Text style={[styles.segmentText, { color: active ? onAccent : ink }]}>{tx(label)}</Text>
          </Pressable>;
        })}
      </View>

      <View style={styles.actions}>
        <Action icon="route" label={t('Genel bakış')} onPress={() => { snap(0); props.onOverview(); }} />
        <Action icon={props.northUp ? 'north' : 'compass'} label={props.northUp ? t('Kuzey yukarı') : t('Gidiş yönü')} active={props.northUp} onPress={props.onToggleNorthUp} />
        <Action icon="share" label={t('Varışı paylaş')} onPress={props.onShareEta} />
        {props.onOpenWalkingAr ? <Action icon="ar" label={t('Yaya AR')} onPress={props.onOpenWalkingAr} /> : null}
        {props.onToggleTheme ? <Action icon={nav === navNight ? 'sun' : 'moon'} label={nav === navNight ? t('Açık tema') : t('Koyu tema')} onPress={props.onToggleTheme} /> : null}
        {props.onToggleReport ? <Action icon="alerts" label={t('Yol durumu bildir')} onPress={() => { snap(0); props.onToggleReport?.(); }} /> : null}
      </View>

      {stopsAhead.length && props.onRemoveStop ? <>
        <Text accessibilityRole="header" style={styles.label}>{t('Duraklar')}</Text>
        {stopsAhead.map((stop, index) => <View key={stop.id} style={[styles.row, { borderColor: line }]}>
          <View style={styles.rowIcon}><Text style={styles.stopNumber}>{index + 1}</Text></View>
          <View style={styles.flex}>
            <Text style={[styles.rowTitle, { color: ink }]} numberOfLines={1}>{tx(stop.name)}</Text>
            <Text style={[styles.rowMeta, { color: muted }]} numberOfLines={1}>{t('{distance} sonra', { distance: formatDistance(Math.max(0, stop.along - along)) })}{pace ? ' · ' + clockAfter((stop.along - along) * pace) : ''}</Text>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel={t('{name} durağını rotadan çıkar', { name: stop.name })} hitSlop={8}
            onPress={() => props.onRemoveStop?.(stop)} style={[styles.add, { backgroundColor: line }]}>
            <Ionicons name="close" size={18} color={ink} />
          </Pressable>
        </View>)}
      </> : null}

      <Text accessibilityRole="header" style={styles.label}>{t('Yol üstü')}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {kinds.map((kind) => {
          const count = counts[kind];
          const active = panel === kind;
          return <Pressable key={kind} accessibilityRole="button" accessibilityState={{ selected: active }} accessibilityLabel={t(serviceMeta[kind].label) + ', ' + count}
            onPress={() => { haptics.selection(); props.onPanel(active ? null : kind); }}
            style={[styles.chip, active && styles.chipActive]}>
            <Ionicons name={serviceMeta[kind].icon} size={16} color={active ? onAccent : accent} />
            <Text style={[styles.chipText, { color: active ? onAccent : ink }]}>{tx(serviceMeta[kind].short)}{count ? ' ' + count : ''}</Text>
          </Pressable>;
        })}
      </ScrollView>
      {panel ? list.length ? list.map((item) => <View key={item.id} style={[styles.row, { borderColor: line }]}>
        <Pressable accessibilityRole="button" onPress={() => props.onFocusService(item)} style={styles.serviceOpen}>
          <View style={styles.rowIcon}><Ionicons name={serviceMeta[panel].icon} size={17} color={accent} /></View>
          <View style={styles.flex}>
            <Text style={[styles.rowTitle, { color: ink }]} numberOfLines={1}>{item.name}{item.brand ? ' · ' + item.brand : ''}</Text>
            <Text style={[styles.rowMeta, { color: muted }]} numberOfLines={1}>{formatDistance(Math.max(0, item.alongMeters - along))} · {item.offsetMeters < 120 ? t('Yol kenarında') : t('Rotadan {distance}',{distance:formatDistance(item.offsetMeters)})}{item.local ? ' · '+t('Yöresel') : ''}</Text>
          </View>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={t('{name} durağını ekle', { name: item.name })} hitSlop={4} onPress={() => { haptics.light(); props.onAddService(item); props.onPanel(null); }}
          style={styles.add}><NavSymbol name="plus" size={20} color={nav.blue} /></Pressable>
      </View>) : props.servicesError ? <Pressable accessibilityRole="button" onPress={props.onRetryServices} style={[styles.row, { borderColor: line }]}>
        <Ionicons name="refresh-outline" size={18} color={accent} /><Text style={[styles.rowTitle, { color: ink }]}>{t('Yeniden yükle')}</Text>
      </Pressable> : <Text style={[styles.rowMeta, styles.empty, { color: muted }]}>{props.servicesLoading ? t('Yol üstü hizmetler yükleniyor…') : t('Bu rotada başka durak bulunamadı.')}</Text> : null}

      {nextTowns.length && pace ? <>
        <Text accessibilityRole="header" style={styles.label}>{t('Yol üstü şehirler')}</Text>
        {nextTowns.map((town) => <View key={town.id} style={[styles.townRow, { borderColor: line }]}>
          <View style={styles.townDot} />
          <View style={styles.flex}>
            <Text style={[styles.rowTitle, { color: ink }]} numberOfLines={1}>{tx(town.name)}</Text>
            {town.province && town.province !== town.name ? <Text style={[styles.rowMeta, { color: muted }]} numberOfLines={1}>{tx(town.province)}</Text> : null}
          </View>
          <View style={styles.townRight}>
            <Text style={[styles.townTime, { color: ink }]}>{clockAfter((town.alongMeters - along) * pace)}</Text>
            <Text style={[styles.rowMeta, { color: muted }]}>{formatDistance(town.alongMeters - along)}</Text>
          </View>
        </View>)}
      </> : null}

      <Text accessibilityRole="header" style={styles.label}>{t('Bu yolculuk')}</Text>
      <View style={[styles.stats, { borderColor: line }]}>
        <Stat label={t('Geçen süre')} value={formatDuration(elapsed)} ink={ink} muted={muted} />
        <Stat label={t('Kat edilen')} value={formatDistance(props.trip.travelledMeters)} ink={ink} muted={muted} />
        <Stat label={t('Ort. hız')} value={elapsed > 60 ? Math.round((props.trip.travelledMeters / elapsed) * 3.6) + ' ' + speedUnit() : '–'} ink={ink} muted={muted} />
      </View>
    </ScrollView>
    </View>
    </Animated.View> : null}
  </View>;
}

const actionIcons:Partial<Record<NavigationSymbol,GlyphName>>={
  route:'Route',north:'Navigation',compass:'Compass',share:'Share',ar:'Camera',alerts:'TriangleAlert',
};
function Action({ icon, label, active, onPress }: {
  icon: NavigationSymbol; label: string; active?: boolean; onPress: () => void;
}) {
  const nav = useNavigationPalette();
  const styles = sheetStyles(nav);
  const anim=actionIcons[icon];
  const [tap,setTap]=useState(1);
  return <SpringPressable onPressIn={()=>setTap(n=>n+1)} accessibilityRole="button" accessibilityLabel={tx(label)} accessibilityState={active === undefined ? undefined : { selected: active }} scaleTo={0.95}
    onPress={() => { haptics.selection(); onPress(); }} style={[styles.action, active && styles.actionActive]}>
    {anim?<MotionGlyph name={anim} size={21} trigger={tap} color={active ? nav.onBlue : nav.blue}/>
      :<NavSymbol name={icon} size={21} color={active ? nav.onBlue : nav.blue}/>}
    <Text style={[styles.actionText, { color: active ? nav.onBlue : nav.label }]}>{tx(label)}</Text>
  </SpringPressable>;
}

/** Alt karttaki tek değer: büyük rakam, altında küçük ikincil etiket. */
function Value({ value, label, unit, featured }: {
  value: string; label: string; unit?: string; featured?: boolean;
}) {
  const palette=useNavigationPalette();
  const styles=sheetStyles(palette);
  return <View style={styles.value}>
      <Text style={[styles.valueText, featured && styles.eta]} numberOfLines={1} adjustsFontSizeToFit>
        {value}{unit ? <Text style={styles.valueUnit}>{'\u00A0' + unit}</Text> : null}
      </Text>
      <View style={{flexDirection:'row',alignItems:'center',gap:4}}>
        <NavSymbol name={featured?'clock':unit==='km'||unit==='m'?'road':'route'} size={14} color={palette.secondary}/>
        <Text style={[styles.valueLabel,{flexShrink:1}]} numberOfLines={1} adjustsFontSizeToFit>{tx(label)}</Text>
      </View>
  </View>;
}

function Stat({ label, value, ink, muted }: { label: string; value: string; ink: string; muted: string }) {
  const styles = sheetStyles(useNavigationPalette());
  return <View style={styles.stat}><Text style={[styles.statValue, { color: ink }]}>{tx(value)}</Text><Text style={[styles.statLabel, { color: muted }]}>{tx(label)}</Text></View>;
}

function makeStyles(nav: NavPalette) {
const { label: ink, secondary: muted, blue: accent, hairline: line } = nav;
return StyleSheet.create({
  sheet: { borderRadius: 32, borderCurve: 'continuous', overflow: 'hidden',
    borderWidth: 1, borderColor: line, ...navCard(nav) },
  // Ses düğmesi üç değerin satırında durur; dokunma alanları iç içe olmasın diye satırda yeri boş bırakılır (voiceSpace).
  voiceSpace: { width: 48 },
  voiceButton: { position: 'absolute', top: 20, end: 14, width: 48, height: 48, borderRadius: 24, backgroundColor: nav.blueWash, alignItems: 'center', justifyContent: 'center' },
  headHit: { paddingHorizontal: 14, paddingBottom: 6, alignItems: 'center' },
  chevron: { width: 48, alignItems: 'center' },
  headPressed: { backgroundColor: nav.pressed },
  grabber: { width: 34, height: 4, borderRadius: 2, marginTop: 7, marginBottom: 5, backgroundColor: nav.hairline },
  trio: { gap: 6, minHeight: 56, flexDirection: 'row', alignSelf: 'stretch', alignItems: 'center' },
  value: { flex: 1, alignItems: 'center', minWidth: 0, paddingHorizontal: 4 },
  // Genişliği kutudan gelir: içeriğe göre ölçülünce Android bazen birimi (dk, km) alt satıra atıp gizliyordu.
  valueText: { alignSelf: 'stretch', textAlign: 'center', fontSize: 25, lineHeight: 32, fontWeight: '900', color: ink, letterSpacing: -0.65, fontVariant: ['tabular-nums'], includeFontPadding: false },
  valueLabel: { fontSize: 12, lineHeight: 16, fontWeight: '600', color: muted, textAlign: 'center', includeFontPadding: false },
  valueUnit: { fontSize: 13, fontWeight: '700', color: muted, letterSpacing: 0 },
  eta: { color: accent },
  progress: { alignSelf: 'stretch', height: 3, borderRadius: 2, marginTop: 8, marginBottom: 4, backgroundColor: nav.raised, overflow: 'hidden' },
  progressFill: { height: 3, borderRadius: 2, backgroundColor: accent },
  destinationRow: { minHeight: 38, flexDirection: 'row', alignItems: 'center', gap: 9, alignSelf: 'stretch', paddingStart: 4 },
  destination: { flex: 1, fontSize: 16, lineHeight: 22, fontWeight: '700', color: ink },
  end: { minHeight: 52, borderRadius: 23, borderCurve: 'continuous', flexDirection: 'row', gap: 8, alignItems: 'center', justifyContent: 'center',
    backgroundColor: nav.redWash, borderWidth: StyleSheet.hairlineWidth, borderColor: nav.hairline, marginTop: 4, paddingHorizontal: 8 },
  endText: { flexShrink:1, fontSize: 16, fontWeight: '700', color: nav.red },
  bodyClip: { overflow: 'hidden' },
  bodyMeasure: { position: 'absolute', top: 0, left: 0, right: 0 },
  bodyContent: { paddingHorizontal: spacing.md, paddingBottom: spacing.md, gap: spacing.xs },
  label: { fontSize: 13, fontWeight: '800', marginTop: spacing.sm, color: muted },
  segment: { flexDirection: 'row', borderRadius: 14, padding: 3, gap: 3, backgroundColor: nav.raised },
  segmentItem: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, minHeight: 44, borderRadius: 13, paddingHorizontal: 6 },
  segmentSelected: { backgroundColor: accent },
  segmentText: { fontSize: 13, fontWeight: '700', flexShrink: 1, textAlign: 'center' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, marginTop: spacing.xs },
  action: { flexGrow: 1, flexBasis: '29%', minHeight: 55, alignItems: 'center', justifyContent: 'center', gap: 5, paddingVertical: 10, paddingHorizontal: 4,
    borderRadius: 13, borderWidth: StyleSheet.hairlineWidth, borderColor: line, backgroundColor: nav.raised },
  actionActive: { backgroundColor: accent, borderColor: accent },
  actionText: { fontSize: 12, fontWeight: '700', textAlign: 'center' },
  chips: { gap: 6 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 44, paddingHorizontal: 12, borderRadius: 13,
    borderWidth: StyleSheet.hairlineWidth, borderColor: line, backgroundColor: nav.raised },
  chipActive: { backgroundColor: accent, borderColor: accent },
  chipText: { fontSize: 14, fontWeight: '600' },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 52, borderBottomWidth: StyleSheet.hairlineWidth },
  serviceOpen: { flex: 1, minWidth: 0, minHeight: 49, flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  rowIcon: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: nav.blueWash },
  rowTitle: { fontSize: 15, fontWeight: '600' },
  rowMeta: { fontSize: 13, marginTop: 1 },
  empty: { paddingVertical: spacing.xs },
  add: { width: 44, height: 44, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: nav.blueWash },
  stopNumber: { fontSize: 14, fontWeight: '800', color: accent },
  flex: { flex: 1, minWidth: 0 },
  townRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 48, borderBottomWidth: StyleSheet.hairlineWidth },
  townDot: { width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: accent, backgroundColor: nav.surface },
  townRight: { alignItems: 'flex-end' },
  townTime: { fontSize: 16, fontWeight: '800', fontVariant: ['tabular-nums'] },
  stats: { flexDirection: 'row', borderRadius: radius.lg, borderWidth: StyleSheet.hairlineWidth, paddingVertical: spacing.sm },
  stat: { flex: 1, alignItems: 'center' },
  statValue: { fontSize: 17, fontWeight: '800', fontVariant: ['tabular-nums'] },
  statLabel: { fontSize: 12, fontWeight: '600', marginTop: 1 },
});
}
const dayStyles = makeStyles(navDay);
const nightStyles = makeStyles(navNight);
const sheetStyles = (nav: NavPalette) => nav === navNight ? nightStyles : dayStyles;
