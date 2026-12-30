import { Ionicons } from '@react-native-vector-icons/ionicons';
import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Image, StyleSheet, Text, View } from 'react-native';
import { CartoonIcon } from '../components/CartoonIcon';
import { useReduceMotion } from '../components/motion';
import { Pressable } from '../components/Pressable';
import { PlusQuota } from '../components/PlusBanner';
import { SpotPicker } from '../components/SpotPicker';
import { TravelButton, TravelIconButton, TravelPanel, TravelTabs, travel } from '../components/TravelUI';
import { usePlacePhoto } from '../components/usePlacePhoto';
import { useDiscovery } from '../context/DiscoveryContext';
import { cartoonPlaceIcon } from '../data/cartoonPlaceIcon';
import type { Place } from '../data/places';
import { catalogPlace } from '../data/turkeyPlaces';
import type { IconName } from '../icons';
import { t, tType, tx } from '../i18n';
import { formatDuration } from '../i18n/routeUnits';
import { haptics } from '../services/haptics';
import type { Spot } from '../services/placeNames';
import { REACH_LIMITS, reachRings, reachThemes, scanReach, type ReachItem, type ReachLimit, type ReachRing, type ReachScan, type ReachTheme } from '../services/reach';
import { countPlus, openPlus, plusNeeded } from '../services/plusGate';
import { spotStop, startingRequest } from '../services/travelAssistant';
import { aboutTime, Note, SpotRow, useHere, useSpotNames } from './tripUI';
import { ToolChoice } from './ui';

type Target = { name: string; latitude: number; longitude: number };
const THEMES: Record<ReachTheme, { label: string; icon: IconName; tint: string }> = {
  all: { label: 'Hepsi', icon: 'apps-outline', tint: '#5B3BC4' }, town: { label: 'Kasaba', icon: 'home-outline', tint: '#C24E17' },
  coast: { label: 'Deniz', icon: 'water-outline', tint: '#1673A8' }, nature: { label: 'Doğa', icon: 'leaf-outline', tint: '#2B7D46' },
  history: { label: 'Tarih', icon: 'library-outline', tint: '#8A5A12' }, museum: { label: 'Müze', icon: 'color-palette-outline', tint: '#A8337F' },
};
const LIMITS = REACH_LIMITS.map(String) as Array<`${ReachLimit}`>;
const limitLabels = () => Object.fromEntries(REACH_LIMITS.map((minutes) => [minutes, formatDuration(minutes * 60)])) as Record<`${ReachLimit}`, string>;

/** Rota sunucusu 10 sn'de bir tablo verir: son taramalar uygulama açık kaldıkça saklanır. */
const scans = new Map<string, ReachScan>();
const kept: { start?: Spot; minutes: ReachLimit; theme: ReachTheme } = { minutes: 60, theme: 'all' };
const scanKey = ({ point }: Spot) => point.latitude.toFixed(2) + ',' + point.longitude.toFixed(2);

const itemPlace = (item: ReachItem): Place => (item.row === undefined ? undefined : catalogPlace(item.row)) ?? spotStop(item.spot!).place;

export function ReachTool({ onOpenPlace, onDirections }: { onOpenPlace?: (place: Place) => void; onDirections?: (target: Target) => void }) {
  const { region, regionPoint, visitedPlaceIds } = useDiscovery();
  const { here, locating } = useHere();
  const [chosen, setStart] = useState<Spot | undefined>(kept.start);
  const [area] = useState(() => startingRequest(region, regionPoint).city);
  const start = chosen ?? here ?? area;
  // Rota sunucusu 10 sn'de bir tablo verir: konum birazdan gelecekse önce bölge için hesap yapılmaz.
  const waiting = !chosen && locating;
  const [minutes, setMinutes] = useState(kept.minutes);
  const [theme, setTheme] = useState(kept.theme);
  const [picking, setPicking] = useState(false);
  const [scan, setScan] = useState(() => scans.get(scanKey(start)));
  const [failed, setFailed] = useState(false);
  /** Bu haftaki ücretsiz hesap hakkı doldu. */
  const [full, setFull] = useState(false);
  const [picked, setPicked] = useState<string>();
  useSpotNames();

  useEffect(() => {
    if (waiting) return undefined;
    const key = scanKey(start);
    const ready = scans.get(key);
    setScan(ready);
    setFailed(false);
    setFull(false);
    if (ready) return undefined;
    if (plusNeeded('roadTime')) { setFull(true); return undefined; }
    const controller = new AbortController();
    scanReach(start.point, controller.signal).then((value) => {
      if (controller.signal.aborted) return;
      countPlus('roadTime');
      // Tahminî tarama saklanmaz: sayfa yeniden açılınca gerçek yol süresi bir daha denenir.
      if (value.roads) { scans.set(key, value); if (scans.size > 4) scans.delete(scans.keys().next().value!); }
      setScan(value);
    }, () => { if (!controller.signal.aborted) setFailed(true); });
    return () => controller.abort();
  }, [start, waiting]);

  const hidden = useMemo(() => new Set(visitedPlaceIds), [visitedPlaceIds]);
  const rings = useMemo(() => scan && reachRings(scan, minutes, theme, hidden), [scan, minutes, theme, hidden]);
  const count = rings?.reduce((sum, ring) => sum + ring.items.length, 0) ?? 0;
  const selected = rings?.flatMap((ring) => ring.items).find((item) => item.key === picked);
  const open = onOpenPlace ? (item: ReachItem) => { haptics.light(); onOpenPlace(itemPlace(item)); } : undefined;
  const go = onDirections ? (item: ReachItem) => { haptics.light(); onDirections({ name: item.name, ...item.point }); } : undefined;

  return <View style={s.stack}>
    <TravelPanel style={s.card}>
      <SpotRow spot={waiting ? undefined : start} placeholder={t('Konum alınıyor')} open={picking} onPress={() => setPicking(!picking)}
        lead={<View style={s.startIcon}><Ionicons name="navigate" size={16} color="#FFFFFF" /></View>} />
      {picking ? <View style={s.picker}><SpotPicker value={start} here={here} onChange={(spot) => { haptics.selection(); setPicked(undefined); kept.start = spot; setStart(spot); setPicking(false); }} /></View> : null}
    </TravelPanel>
    <TravelTabs values={LIMITS} value={String(minutes) as `${ReachLimit}`} labels={limitLabels()}
      onChange={(value) => { const next = Number(value) as ReachLimit; kept.minutes = next; setPicked(undefined); setMinutes(next); }} />
    <View style={s.chips}>
      {reachThemes.map((item) => <ToolChoice key={item} label={THEMES[item].label} icon={THEMES[item].icon} selected={theme === item}
        onPress={() => { kept.theme = item; setPicked(undefined); setTheme(item); }} />)}
    </View>

    <PlusQuota feature="roadTime" />
    <Radar rings={rings} minutes={minutes} busy={!rings && !failed && !full} selected={picked} onSelect={(item) => { haptics.selection(); setPicked(item.key); }} />
    {selected ? <TravelPanel style={s.bubble}><ReachRow item={selected} last onOpen={open} onDirections={go} /></TravelPanel> : null}

    {full ? <TravelButton title={t('Orvian Plus’ı incele')} onPress={() => openPlus('roadTime')} />
      : failed ? <Note icon="alert-circle-outline">{t('Hesaplanamadı. Biraz sonra tekrar dene.')}</Note>
      : !rings ? <Text accessibilityLiveRegion="polite" style={s.wait}>{t('Yol süreleri hesaplanıyor…')}</Text>
        : !count ? <Note icon="compass-outline">{t('Bu sürede bu türde gitmediğin bir yer yok. Süreyi ya da türü değiştir.')}</Note>
          : rings.map((ring) => ring.items.length ? <View key={ring.to} style={s.group}>
            <Text accessibilityRole="header" style={s.groupTitle}>{ring.from ? formatDuration(ring.from * 60) + ' – ' + formatDuration(ring.to * 60) : t('{time} içinde', { time: formatDuration(ring.to * 60) })}</Text>
            <TravelPanel style={s.list}>
              {ring.items.map((item, index) => <ReachRow key={item.key} item={item} last={index === ring.items.length - 1} onOpen={open} onDirections={go} />)}
            </TravelPanel>
          </View> : null)}
    {rings && count ? <Note icon="car-outline">{scan?.roads === false ? t('Yol sunucusuna ulaşılamadı; süreler kuş uçuşu mesafeden tahmin edildi.')
      : t('Süreler araçla ve trafiksiz hesaplandı.') + (visitedPlaceIds.length ? ' ' + t('Gittiğin yerler gösterilmez.') : '')}</Note> : null}
  </View>;
}

const ReachRow = memo(function ReachRow({ item, last, onOpen, onDirections }: { item: ReachItem; last?: boolean; onOpen?: (item: ReachItem) => void; onDirections?: (item: ReachItem) => void }) {
  const place = useMemo(() => itemPlace(item), [item]);
  const { source } = usePlacePhoto(place);
  const [broken, setBroken] = useState<unknown>();
  const key = typeof source === 'number' ? source : source && 'uri' in source ? source.uri : undefined;
  const time = aboutTime(item.seconds);
  return <View style={[s.row, !last && s.divided]}>
    <Pressable accessibilityRole="button" accessibilityLabel={[tx(item.name), tType(item.type), item.area, time, t('Haritada aç')].join(', ')} disabled={!onOpen}
      onPress={() => onOpen?.(item)} style={({ pressed }) => [s.rowMain, pressed && s.pressed]}>
      {source && key !== broken ? <Image source={source} accessible={false} style={s.photo} onError={() => setBroken(key)} />
        : <View style={[s.photo, s.photoEmpty]}><CartoonIcon name={cartoonPlaceIcon(place)} size={38} /></View>}
      <View style={s.copy}>
        <Text style={s.name} numberOfLines={2}>{tx(item.name)}</Text>
        <Text style={s.meta} numberOfLines={1}>{[tType(item.type), item.area].filter(Boolean).join(' · ')}</Text>
        <Text style={s.time}>{time}</Text>
      </View>
    </Pressable>
    {onDirections ? <TravelIconButton icon="navigate-outline" animate={false} label={t('Yol tarifi') + ', ' + tx(item.name)} onPress={() => onDirections(item)} /> : null}
  </View>;
}, (a, b) => a.item === b.item && a.last === b.last);

/* ── Radar: ortada başlangıç, halkalar süre, noktalar yön ve süreye göre ── */
const LABELS = 6;
type Box = { left: number; top: number; right: number; bottom: number };
const hits = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/** 11,5 punto kalın yazının yaklaşık genişliği (çizmeden önce yerleştirmek için). */
function labelWidth(text: string) {
  let width = 13;
  for (const letter of text) width += letter > '\u2e80' ? 12 : /[mwMWЖШЩЮжшщюм]/.test(letter) ? 10.8 : /[iıljtfrI.,'’ ]/.test(letter) ? 4.6 : 7.3;
  return Math.min(112, width);
}

function layout(rings: ReachRing[], minutes: number, radius: number) {
  const center = radius;
  const dots = rings.flatMap((ring) => ring.items).map((item) => {
    // Merkezdeki başlangıç simgesinin üstüne binmesin.
    const far = Math.max(20, Math.min(1, item.seconds / 60 / minutes) * (radius - 9));
    const angle = item.bearing * Math.PI / 180;
    return { item, x: center + Math.sin(angle) * far, y: center - Math.cos(angle) * far };
  });
  const taken: Box[] = [{ left: center - 17, top: center - 17, right: center + 17, bottom: center + 17 },
    ...dots.map(({ x, y }) => ({ left: x - 7, top: y - 7, right: x + 7, bottom: y + 7 }))];
  const labels: Array<{ item: ReachItem; box: Box }> = [];
  for (const dot of [...dots].sort((a, b) => b.item.value - a.item.value)) {
    if (labels.length >= LABELS) break;
    const width = labelWidth(tx(dot.item.name));
    const places: Box[] = [
      { left: dot.x + 9, right: dot.x + 9 + width, top: dot.y - 9, bottom: dot.y + 9 }, { left: dot.x - 9 - width, right: dot.x - 9, top: dot.y - 9, bottom: dot.y + 9 },
      { left: dot.x - width / 2, right: dot.x + width / 2, top: dot.y + 9, bottom: dot.y + 27 }, { left: dot.x - width / 2, right: dot.x + width / 2, top: dot.y - 27, bottom: dot.y - 9 },
    ];
    const free = places.find((box) => box.left >= 0 && box.right <= radius * 2 && box.top >= 0 && box.bottom <= radius * 2 && !taken.some((other) => hits(box, other)));
    if (free) { taken.push(free); labels.push({ item: dot.item, box: free }); }
  }
  return { dots, labels };
}

const Radar = memo(function Radar({ rings, minutes, busy, selected, onSelect }: {
  rings?: ReachRing[]; minutes: ReachLimit; busy: boolean; selected?: string; onSelect: (item: ReachItem) => void;
}) {
  const [width, setWidth] = useState(0);
  const size = Math.min(width, 348);
  const radius = size / 2;
  const { dots, labels } = useMemo(() => rings && radius ? layout(rings, minutes, radius) : { dots: [], labels: [] }, [rings, minutes, radius]);
  const edges = rings?.map((ring) => ring.to) ?? [minutes / 2, minutes];
  const reduce = useReduceMotion();
  const sweep = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!busy || reduce) return undefined;
    sweep.setValue(0);
    const loop = Animated.loop(Animated.timing(sweep, { toValue: 1, duration: 1_700, easing: Easing.out(Easing.quad), useNativeDriver: true, isInteraction: false }));
    loop.start();
    return () => loop.stop();
  }, [busy, reduce, sweep]);
  // Liste aynı bilgiyi okunaklı sırayla verir; ekran okuyucu radarı atlar.
  return <View style={s.radarBox} onLayout={({ nativeEvent }) => setWidth(nativeEvent.layout.width)} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    {size ? <View style={{ width: size, height: size, direction: 'ltr' }}>
      {[...edges].reverse().map((edge) => {
        const r = edge / minutes * radius;
        return <View key={edge} style={[s.ring, { left: radius - r, top: radius - r, width: r * 2, height: r * 2, borderRadius: r }]} />;
      })}
      {busy && !reduce ? <Animated.View style={[s.sweep, { width: size, height: size, borderRadius: radius,
        opacity: sweep.interpolate({ inputRange: [0, .75, 1], outputRange: [.5, .16, 0] }), transform: [{ scale: sweep.interpolate({ inputRange: [0, 1], outputRange: [.08, 1] }) }] }]} /> : null}
      {edges.map((edge) => <View key={edge} pointerEvents="none" style={[s.edge, { top: Math.max(4, radius - edge / minutes * radius - 9), width: size }]}>
        <Text style={s.edgeText}>{formatDuration(edge * 60)}</Text>
      </View>)}
      <View style={[s.center, { left: radius - 14, top: radius - 14 }]}><Ionicons name="navigate" size={14} color="#FFFFFF" /></View>
      {dots.map(({ item, x, y }) => {
        const on = item.key === selected;
        return <Pressable key={item.key} accessible={false} hitSlop={9} onPress={() => onSelect(item)}
          style={[s.point, { left: x - 7, top: y - 7, backgroundColor: THEMES[item.theme].tint }, on && s.pointOn]} />;
      })}
      {labels.map(({ item, box }) => <Pressable key={item.key} accessible={false} onPress={() => onSelect(item)} style={[s.label, { left: box.left, top: box.top, width: box.right - box.left }]}>
        <Text style={[s.labelText, item.key === selected && s.labelOn]} numberOfLines={1}>{tx(item.name)}</Text>
      </Pressable>)}
    </View> : null}
  </View>;
});

const s = StyleSheet.create({
  stack: { gap: 13, paddingBottom: 18 },
  card: { borderRadius: 24, paddingHorizontal: 13, paddingVertical: 3 },
  picker: { paddingBottom: 9 },
  startIcon: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: travel.pine },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  wait: { textAlign: 'center', fontSize: 14, lineHeight: 20, fontWeight: '600', color: travel.muted },
  group: { gap: 8 },
  groupTitle: { fontSize: 17, lineHeight: 22, fontWeight: '800', color: travel.ink, paddingHorizontal: 3 },
  list: { borderRadius: 24, paddingHorizontal: 12, paddingVertical: 3 },
  bubble: { borderRadius: 24, paddingHorizontal: 12, paddingVertical: 1, borderColor: '#BFAAF0', borderWidth: 1.5 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  divided: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: travel.line },
  rowMain: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 76, paddingVertical: 9 },
  photo: { width: 58, height: 58, borderRadius: 16, backgroundColor: travel.subtle },
  photoEmpty: { alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, minWidth: 0, gap: 1 },
  name: { fontSize: 15.5, lineHeight: 20, fontWeight: '700', color: travel.ink },
  meta: { fontSize: 13, lineHeight: 18, color: travel.muted },
  time: { fontSize: 13, lineHeight: 18, fontWeight: '800', color: travel.pine, fontVariant: ['tabular-nums'] },
  pressed: { opacity: 0.6 },
  radarBox: { alignItems: 'center', minHeight: 60 },
  ring: { position: 'absolute', backgroundColor: '#7B4FE012', borderWidth: 1, borderColor: '#CDBBF3' },
  sweep: { position: 'absolute', left: 0, top: 0, backgroundColor: '#8E6BE8' },
  edge: { position: 'absolute', left: 0, alignItems: 'center' },
  edgeText: { fontSize: 11, lineHeight: 15, fontWeight: '700', color: travel.muted, paddingHorizontal: 6, borderRadius: 8, overflow: 'hidden', backgroundColor: '#F3EDFD' },
  center: { position: 'absolute', width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: travel.pine, borderWidth: 2, borderColor: '#FFFFFF' },
  point: { position: 'absolute', width: 14, height: 14, borderRadius: 7, borderWidth: 2, borderColor: '#FFFFFF' },
  pointOn: { transform: [{ scale: 1.5 }] },
  label: { position: 'absolute', height: 18, justifyContent: 'center', alignItems: 'center' },
  labelText: { fontSize: 11.5, lineHeight: 15, fontWeight: '700', color: travel.ink, paddingHorizontal: 5, borderRadius: 7, overflow: 'hidden', backgroundColor: '#FFFFFFD9' },
  labelOn: { color: '#FFFFFF', backgroundColor: travel.pine },
});
