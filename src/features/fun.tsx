import { isLittleKnown } from '../services/littleKnown';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Image, StyleSheet, Text, View } from 'react-native';
import { Pressable } from '../components/Pressable';
import { useReduceMotion } from '../components/motion';
import { placeImage } from '../components/PlaceInsights';
import { TravelButton, TravelPanel, travel } from '../components/TravelUI';
import { useDiscovery } from '../context/DiscoveryContext';
import { getPlaceCoordinates, places as seedPlaces } from '../data/places';
import type { Place } from '../data/places';
import { haptics } from '../services/haptics';
import { distanceMeters } from '../services/mapGeometry';
import { formatDistance } from '../i18n/routeUnits';
import { radius, spacing } from '../theme';
import { useHerePoint } from './daylight';
import { useStored } from './storage';
import { toolStyles, ToolChoice } from './ui';

import { currentLocale, t, tArea, tn, tType, tx } from '../i18n';
import { placeDescription } from '../i18n/places';
function useAllPlaces() {
  const { catalogPlaces, userPlaces } = useDiscovery();
  return useMemo(() => [...new Map([...seedPlaces, ...catalogPlaces, ...userPlaces].map((place) => [place.id, place])).values()], [catalogPlaces, userPlaces]);
}

/* 15 ─ Bugün nereye? (rastgele yakın keşif) */
export function RandomDiscoveryTool({ onOpenPlace }: { onOpenPlace?: (place: Place) => void }) {
  const here = useHerePoint(true);
  const all = useAllPlaces();
  const reduce = useReduceMotion();
  const [filter, setFilter] = useState<'all' | 'lesser' | 'museum' | 'nature'>('all');
  const [shown, setShown] = useState<Place | null>(null);
  const [rolling, setRolling] = useState(false);
  const spin = useRef(new Animated.Value(0)).current;
  const pool = useMemo(() => all.flatMap((place) => {
    const point = getPlaceCoordinates(place);
    if (!point) return [];
    const distance = distanceMeters(here.point, point);
    if (distance > 50_000) return [];
    if (filter === 'lesser' && !isLittleKnown(place)) return [];
    if (filter === 'museum' && !(place.typeLabel === 'Müze' || /müze/i.test(place.name))) return [];
    if (filter === 'nature' && !['Doğa', 'Manzara', 'Yürüyüş'].includes(place.category)) return [];
    return [{ place, distance }];
  }), [all, here.point, filter]);

  function roll() {
    if (!pool.length) return;
    setRolling(true);
    haptics.medium();
    if (!reduce) {
      spin.setValue(0);
      Animated.timing(spin, { toValue: 1, duration: 1400, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
    }
    let step = 0;
    const steps = reduce ? 1 : 12;
    const tick = () => {
      step += 1;
      setShown(pool[Math.floor(Math.random() * pool.length)].place);
      if (step < steps) setTimeout(tick, 40 + step * step * 1.2);
      else { setRolling(false); haptics.success(); }
    };
    tick();
  }
  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '1080deg'] });
  const chosen = shown ? pool.find((item) => item.place.id === shown.id) : undefined;
  return <View style={toolStyles.stack}>
    <View style={toolStyles.chips}>
      <ToolChoice label={t('Hepsi')} selected={filter === 'all'} onPress={() => setFilter('all')} />
      <ToolChoice icon="sparkles-outline" label={t('Az bilinen')} selected={filter === 'lesser'} onPress={() => setFilter('lesser')} />
      <ToolChoice icon="business-outline" label={t('Müze')} selected={filter === 'museum'} onPress={() => setFilter('museum')} />
      <ToolChoice icon="leaf-outline" label={t('Doğa')} selected={filter === 'nature'} onPress={() => setFilter('nature')} />
    </View>
    <Pressable accessibilityRole="button" accessibilityLabel={t('Zarı at')} onPress={roll} disabled={rolling || !pool.length} style={styles.dieWrap}>
      <Animated.View style={[styles.die, { transform: [{ rotate }] }]}><Ionicons name="dice" size={44} color={travel.inverse} /></Animated.View>
      <Text style={styles.dieHint}>{pool.length ? (rolling ? t('Seçiliyor…') : t('Dokun, sana bir yer seçeyim')) : t('50 km içinde bu türde yer bulunamadı')}</Text>
    </Pressable>
    {shown ? <TravelPanel style={toolStyles.card}>
      {placeImage(shown) ? <Image source={placeImage(shown)!} style={styles.cover} /> : null}
      <Text style={styles.pickTitle}>{tx(shown.name)}</Text>
      <Text style={toolStyles.muted}>{[tType(shown.typeLabel ?? shown.category), tArea(shown.district), chosen ? formatDistance(chosen.distance) : ''].filter(Boolean).join(' · ')}</Text>
      {shown.description ? <Text style={styles.body} numberOfLines={4}>{placeDescription(shown.description)}</Text> : null}
      {!rolling && onOpenPlace ? <TravelButton title={t('Haritada aç')} icon="map-outline" onPress={() => onOpenPlace(shown)} /> : null}
    </TravelPanel> : null}
    <Text style={toolStyles.muted}>{tn('{n} aday', pool.length)} · {tx(here.label)}</Text>
  </View>;
}

/* 16 ─ Görevler ve başarımlar */
const zones = [
  { city: 'İstanbul', zone: 'Europe/Istanbul' }, { city: 'Londra', zone: 'Europe/London' }, { city: 'Paris', zone: 'Europe/Paris' },
  { city: 'Berlin', zone: 'Europe/Berlin' }, { city: 'Dubai', zone: 'Asia/Dubai' }, { city: 'Tokyo', zone: 'Asia/Tokyo' },
  { city: 'New York', zone: 'America/New_York' }, { city: 'Los Angeles', zone: 'America/Los_Angeles' }, { city: 'Bakü', zone: 'Asia/Baku' },
  { city: 'Moskova', zone: 'Europe/Moscow' }, { city: 'Sidney', zone: 'Australia/Sydney' }, { city: 'Bangkok', zone: 'Asia/Bangkok' },
];
function offsetHours(zone: string, date: Date) {
  const parts = new Intl.DateTimeFormat('en-US', { timeZone: zone, hour12: false, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).formatToParts(date);
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour') % 24, get('minute'));
  return Math.round((asUtc - date.getTime()) / 900_000) / 4;
}
export function WorldClockTool() {
  const [now, setNow] = useState(new Date());
  const [picked, setPicked] = useStored<string[]>('clocks', ['Europe/Istanbul', 'Europe/London', 'America/New_York', 'Asia/Tokyo']);
  useEffect(() => { const timer = setInterval(() => setNow(new Date()), 20_000); return () => clearInterval(timer); }, []);
  const mine = -now.getTimezoneOffset() / 60;
  return <View style={toolStyles.stack}>
    {picked.map((zone) => {
      const entry = zones.find((item) => item.zone === zone);
      if (!entry) return null;
      let time = '—';
      let diff = 0;
      try {
        time = now.toLocaleTimeString(currentLocale(), { timeZone: zone, hour: '2-digit', minute: '2-digit' });
        diff = offsetHours(zone, now) - mine;
      } catch { /* saat dilimi desteklenmiyor */ }
      return <TravelPanel key={zone} style={[toolStyles.card, styles.clock]}>
        <View style={toolStyles.flex}><Text style={toolStyles.itemTitle}>{tx(entry.city)}</Text><Text style={toolStyles.muted}>{diff === 0 ? t('Seninle aynı saat') : (diff > 0 ? '+' : '-') + tn('{n} saat', Math.abs(diff))}</Text></View>
        <Text style={styles.clockTime}>{tx(time)}</Text>
      </TravelPanel>;
    })}
    <View style={toolStyles.chips}>{zones.map((item) => <ToolChoice key={item.zone} label={item.city} selected={picked.includes(item.zone)}
      onPress={() => setPicked(picked.includes(item.zone) ? picked.filter((zone) => zone !== item.zone) : [...picked, item.zone])} />)}</View>
  </View>;
}

const styles = StyleSheet.create({
  dieWrap: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.md },
  die: { width: 85, height: 85, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: travel.ink },
  dieHint: { fontSize: 15, fontWeight: '600', color: travel.muted },
  cover: { width: '100%', aspectRatio: 16 / 9, borderRadius: radius.md },
  pickTitle: { fontSize: 24, fontWeight: '800', color: travel.ink, letterSpacing: -0.4 },
  body: { fontSize: 15, lineHeight: 21, color: travel.ink },
  clock: { flexDirection: 'row', alignItems: 'center' },
  clockTime: { fontSize: 32, fontWeight: '800', color: travel.ink, fontVariant: ['tabular-nums'] },
});
