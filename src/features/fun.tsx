import { Ionicons } from '@react-native-vector-icons/ionicons';
import * as ImagePicker from 'expo-image-picker';
import * as Sharing from 'expo-sharing';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { Alert, Animated, Easing, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import { useReduceMotion } from '../components/motion';
import { placeImage } from '../components/PlaceInsights';
import { TravelButton, TravelPanel, travel } from '../components/TravelUI';
import { useDiscovery } from '../context/DiscoveryContext';
import { getPlaceCoordinates, places as seedPlaces } from '../data/places';
import type { Place } from '../data/places';
import { provinces } from '../data/provinces';
import type { GeoRegion } from '../data/provinces';
import { nearestProvince } from '../services/currentLocation';
import { haptics } from '../services/haptics';
import { distanceMeters } from '../services/mapGeometry';
import { formatDistance } from '../services/routing';
import { provincesFromPoints } from '../services/timelineImport';
import { radius, spacing } from '../theme';
import { useHerePoint } from './daylight';
import { useStored } from './storage';
import { Stat, toolStyles, ToolChoice } from './ui';

function useAllPlaces() {
  const { catalogPlaces, userPlaces } = useDiscovery();
  return useMemo(() => [...new Map([...seedPlaces, ...catalogPlaces, ...userPlaces].map((place) => [place.id, place])).values()], [catalogPlaces, userPlaces]);
}

/** Gidilen il adları: Zaman Çizelgesi/konum noktaları + "gittim" işaretli yerler. */
function useVisitedProvinces() {
  const { travelPoints, visitedPlaceIds } = useDiscovery();
  const all = useAllPlaces();
  return useMemo(() => {
    const names = provincesFromPoints(travelPoints);
    for (const id of visitedPlaceIds) {
      const point = all.find((place) => place.id === id);
      const at = point && getPlaceCoordinates(point);
      const province = at && nearestProvince(at);
      if (province) names.add(province.name);
    }
    return names;
  }, [travelPoints, visitedPlaceIds, all]);
}

/* 15 ─ Bugün nereye? (rastgele yakın keşif) */
export function RandomDiscoveryTool({ onOpenPlace }: { onOpenPlace?: (place: Place) => void }) {
  const here = useHerePoint();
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
    if (filter === 'lesser' && !place.lesserKnown) return [];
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
      <ToolChoice label="Hepsi" selected={filter === 'all'} onPress={() => setFilter('all')} />
      <ToolChoice icon="sparkles-outline" label="Az bilinen" selected={filter === 'lesser'} onPress={() => setFilter('lesser')} />
      <ToolChoice icon="business-outline" label="Müze" selected={filter === 'museum'} onPress={() => setFilter('museum')} />
      <ToolChoice icon="leaf-outline" label="Doğa" selected={filter === 'nature'} onPress={() => setFilter('nature')} />
    </View>
    <Pressable accessibilityRole="button" accessibilityLabel="Zarı at" onPress={roll} disabled={rolling || !pool.length} style={styles.dieWrap}>
      <Animated.View style={[styles.die, { transform: [{ rotate }] }]}><Ionicons name="dice" size={44} color={travel.inverse} /></Animated.View>
      <Text style={styles.dieHint}>{pool.length ? (rolling ? 'Seçiliyor…' : 'Dokun, sana bir yer seçeyim') : '50 km içinde bu türde yer bulunamadı'}</Text>
    </Pressable>
    {shown ? <TravelPanel style={toolStyles.card}>
      {placeImage(shown) ? <Image source={placeImage(shown)!} style={styles.cover} /> : null}
      <Text style={styles.pickTitle}>{shown.name}</Text>
      <Text style={toolStyles.muted}>{[shown.typeLabel ?? shown.category, shown.district, chosen ? formatDistance(chosen.distance) : ''].filter(Boolean).join(' · ')}</Text>
      {shown.description ? <Text style={styles.body} numberOfLines={4}>{shown.description}</Text> : null}
      {!rolling && onOpenPlace ? <TravelButton title="Haritada aç" icon="map-outline" onPress={() => onOpenPlace(shown)} /> : null}
    </TravelPanel> : null}
    <Text style={toolStyles.muted}>{pool.length} aday · {here.label}</Text>
  </View>;
}

/* 16 ─ Görevler ve başarımlar */
type Challenge = { id: string; title: string; detail: string; value: number; goal: number };
export function ChallengesTool() {
  const { visitedPlaceIds, savedPlaceIds, trips, savedUserRoutes } = useDiscovery();
  const all = useAllPlaces();
  const provincesVisited = useVisitedProvinces();
  const [journal] = useStored<unknown[]>('journal', []);
  const [seen, setSeen] = useStored<string[]>('challenges.seen', []);
  const [party, setParty] = useState(0);
  const visited = visitedPlaceIds.flatMap((id) => { const place = all.find((item) => item.id === id); return place ? [place] : []; });
  const region = (name: GeoRegion) => provinces.filter((item) => item.region === name && provincesVisited.has(item.name)).length;
  const list: Challenge[] = [
    { id: 'first', title: 'İlk adım', detail: 'Bir yeri “gittim” olarak işaretle', value: visited.length, goal: 1 },
    { id: 'explorer', title: 'Kâşif', detail: '10 yere git', value: visited.length, goal: 10 },
    { id: 'museum', title: 'Müze kurdu', detail: '3 müze gez', value: visited.filter((place) => place.typeLabel === 'Müze' || /müze/i.test(place.name)).length, goal: 3 },
    { id: 'hidden', title: 'Gizli köşeler', detail: '5 az bilinen yer keşfet', value: visited.filter((place) => place.lesserKnown).length, goal: 5 },
    { id: 'provinces', title: 'İl avcısı', detail: '5 ile git', value: provincesVisited.size, goal: 5 },
    { id: 'aegean', title: 'Ege turu', detail: 'Ege’nin 4 iline git', value: region('Ege'), goal: 4 },
    { id: 'blacksea', title: 'Karadeniz yaylaları', detail: 'Karadeniz’de 3 il', value: region('Karadeniz'), goal: 3 },
    { id: 'planner', title: 'Planlayıcı', detail: '2 gezi planla', value: trips.length, goal: 2 },
    { id: 'routes', title: 'Yolların ustası', detail: '3 rota kaydet', value: savedUserRoutes.length, goal: 3 },
    { id: 'collector', title: 'Koleksiyoncu', detail: '20 yer kaydet', value: savedPlaceIds.length, goal: 20 },
    { id: 'writer', title: 'Günlük yazarı', detail: 'Günlüğe 5 sayfa yaz', value: journal.length, goal: 5 },
  ];
  const completed = list.filter((item) => item.value >= item.goal);
  useEffect(() => {
    const fresh = completed.filter((item) => !seen.includes(item.id));
    if (!fresh.length) return;
    setParty((value) => value + 1);
    haptics.success();
    setSeen([...seen, ...fresh.map((item) => item.id)]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [completed.length]);
  return <View style={toolStyles.stack}>
    <TravelPanel style={[toolStyles.card, styles.center]}>
      <Ionicons name={party ? 'sparkles' : 'trophy-outline'} size={32} color={travel.ink} />
      <Text style={styles.big}>{completed.length} / {list.length}</Text>
      <Text style={toolStyles.muted}>başarım tamamlandı</Text>
    </TravelPanel>
    {list.map((item) => {
      const done = item.value >= item.goal;
      const ratio = Math.min(1, item.value / item.goal);
      return <View key={item.id} style={styles.challenge}>
        <View style={[styles.medal, done && styles.medalDone]}><Ionicons name={done ? 'trophy' : 'trophy-outline'} size={18} color={done ? travel.inverse : travel.muted} /></View>
        <View style={toolStyles.flex}>
          <Text style={toolStyles.itemTitle}>{item.title}</Text>
          <Text style={toolStyles.muted}>{item.detail}</Text>
          <View style={styles.track}><View style={[styles.fill, { width: `${Math.round(ratio * 100)}%`, backgroundColor: travel.ink }]} /></View>
        </View>
        <Text style={styles.progress}>{Math.min(item.value, item.goal)}/{item.goal}</Text>
      </View>;
    })}
  </View>;
}

/* 17 ─ Gezi özeti (yıllık) */
export function RecapTool() {
  const { visitedPlaceIds, travelPoints, trips, savedPlaceIds, profileName } = useDiscovery();
  const all = useAllPlaces();
  const provincesVisited = useVisitedProvinces();
  const [journal] = useStored<unknown[]>('journal', []);
  const year = new Date().getFullYear();
  const km = useMemo(() => {
    const points = [...travelPoints].filter((point) => !point.at || point.at.startsWith(String(year))).sort((a, b) => (a.at ?? '').localeCompare(b.at ?? ''));
    let total = 0;
    for (let index = 1; index < points.length; index += 1) {
      const step = distanceMeters(points[index - 1], points[index]);
      if (step < 1_200_000) total += step;
    }
    return Math.round(total / 1000);
  }, [travelPoints, year]);
  const visited = visitedPlaceIds.flatMap((id) => { const place = all.find((item) => item.id === id); return place ? [place] : []; });
  const categoryCounts: Record<string, number> = {};
  for (const place of visited) categoryCounts[place.category] = (categoryCounts[place.category] ?? 0) + 1;
  const categories: Array<[string, number]> = Object.entries(categoryCounts)
    .sort((a, b) => b[1] - a[1]).slice(0, 3);
  const regions = Object.entries([...provincesVisited].reduce<Record<string, number>>((acc, name) => {
    const region = provinces.find((item) => item.name === name)?.region;
    if (region) acc[region] = (acc[region] ?? 0) + 1;
    return acc;
  }, {})).sort((a, b) => b[1] - a[1]);
  return <View style={toolStyles.stack}>
    <View style={styles.recapHero}>
      <Text style={styles.recapYear}>{year}</Text>
      <Text style={styles.recapName}>{profileName}’in gezi yılı</Text>
    </View>
    <View style={toolStyles.statRow}>
      <Stat label="il" value={String(provincesVisited.size)} accent />
      <Stat label="yer" value={String(visited.length)} />
      <Stat label="km (yaklaşık)" value={km.toLocaleString('tr-TR')} />
    </View>
    <View style={toolStyles.statRow}>
      <Stat label="gezi" value={String(trips.length)} />
      <Stat label="kayıtlı yer" value={String(savedPlaceIds.length)} />
      <Stat label="günlük sayfası" value={String(journal.length)} />
    </View>
    {regions.length ? <TravelPanel style={toolStyles.card}>
      <Text style={toolStyles.eyebrow}>EN ÇOK GEZDİĞİN BÖLGELER</Text>
      {regions.map(([name, count]) => <View key={name} style={toolStyles.row}><Text style={[toolStyles.itemTitle, toolStyles.flex]}>{name}</Text><Text style={styles.progress}>{count} il</Text></View>)}
    </TravelPanel> : null}
    {categories.length ? <TravelPanel style={toolStyles.card}>
      <Text style={toolStyles.eyebrow}>SEVDİĞİN YER TÜRLERİ</Text>
      {categories.map(([name, count]) => <View key={name} style={toolStyles.row}><Text style={[toolStyles.itemTitle, toolStyles.flex]}>{name}</Text><Text style={styles.progress}>{count}</Text></View>)}
    </TravelPanel> : null}
    <Text style={toolStyles.muted}>Kilometre, Google Zaman Çizelgesi aktarımı ve haritadaki konum noktalarından kuş uçuşu hesaplanır.</Text>
  </View>;
}

/* 18 ─ Kartpostal oluşturucu */
const frames = [
  { id: 'ivory', label: 'Fildişi', paper: '#FBF8F1', ink: '#1B1F27', accent: '#F27A1A' },
  { id: 'cobalt', label: 'Kobalt', paper: '#0B2E6E', ink: '#FFFFFF', accent: '#F9A35B' },
  { id: 'pumpkin', label: 'Balkabağı', paper: '#F27A1A', ink: '#FFFFFF', accent: '#0B2E6E' },
] as const;

export function PostcardTool() {
  const { visitedPlaceIds, profileName } = useDiscovery();
  const all = useAllPlaces();
  const here = useHerePoint();
  const card = useRef<ComponentRef<typeof View>>(null);
  const withImage = useMemo(() => {
    const visited = new Set(visitedPlaceIds);
    return all.filter((place) => placeImage(place)).sort((a, b) => Number(visited.has(b.id)) - Number(visited.has(a.id))).slice(0, 14);
  }, [all, visitedPlaceIds]);
  const [place, setPlace] = useState<Place | null>(withImage[0] ?? null);
  const [photo, setPhoto] = useState<string>();
  const [frame, setFrame] = useState<typeof frames[number]>(frames[0]);
  const [busy, setBusy] = useState(false);
  const source = photo ? { uri: photo } : place ? placeImage(place) : undefined;
  const title = place?.name ?? here.label;

  async function share() {
    if (!card.current) return;
    setBusy(true);
    try {
      const uri = await captureRef(card, { format: 'png', quality: 1, result: 'tmpfile' });
      if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: 'Kartpostalı paylaş' });
      haptics.success();
    } catch {
      Alert.alert('Kartpostal oluşturulamadı', 'Tekrar dene.');
    } finally {
      setBusy(false);
    }
  }

  return <View style={toolStyles.stack}>
    <View ref={card} collapsable={false} style={[styles.postcard, { backgroundColor: frame.paper }]}>
      {/* ImageBackground RN'de kullanımdan kalkıyor (uyarı veriyordu): görünüm + mutlak konumlu resim. */}
      {source ? <View style={styles.postcardImage}>
        <Image source={source} style={[StyleSheet.absoluteFill, styles.postcardImageInner]} resizeMode="cover" accessible={false} />
        <View style={styles.stamp}><Text style={styles.stampText}>VEROYA</Text><Text style={styles.stampSub}>{new Date().getFullYear()}</Text></View>
      </View> : <View style={[styles.postcardImage, styles.postcardEmpty]}><Ionicons name="image-outline" size={40} color={frame.accent} /></View>}
      <Text style={[styles.greeting, { color: frame.accent }]}>Selamlar</Text>
      <Text style={[styles.postTitle, { color: frame.ink }]} numberOfLines={2}>{title}</Text>
      <Text style={[styles.postFrom, { color: frame.ink }]}>— {profileName}</Text>
    </View>
    <View style={toolStyles.chips}>{frames.map((item) => <ToolChoice key={item.id} label={item.label} selected={frame.id === item.id} onPress={() => setFrame(item)} />)}</View>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.thumbs}>
      <Pressable accessibilityRole="button" accessibilityLabel="Kendi fotoğrafını seç" style={[styles.thumb, styles.thumbAdd]} onPress={() => {
        void ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [4, 3], quality: 0.85 })
          .then((result) => { if (!result.canceled && result.assets[0]?.uri) setPhoto(result.assets[0].uri); }).catch(() => undefined);
      }}><Ionicons name="add" size={26} color={travel.ink} /></Pressable>
      {withImage.map((item) => <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={item.name} onPress={() => { setPhoto(undefined); setPlace(item); }}
        style={[styles.thumb, place?.id === item.id && !photo && styles.thumbOn]}>
        <Image source={placeImage(item)!} style={styles.thumbImage} />
      </Pressable>)}
    </ScrollView>
    <TravelButton title="Kartpostalı paylaş" icon="share-outline" busy={busy} onPress={() => { void share(); }} />
  </View>;
}

/* 19 ─ Dünya saatleri */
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
        time = now.toLocaleTimeString('tr-TR', { timeZone: zone, hour: '2-digit', minute: '2-digit' });
        diff = offsetHours(zone, now) - mine;
      } catch { /* saat dilimi desteklenmiyor */ }
      return <TravelPanel key={zone} style={[toolStyles.card, styles.clock]}>
        <View style={toolStyles.flex}><Text style={toolStyles.itemTitle}>{entry.city}</Text><Text style={toolStyles.muted}>{diff === 0 ? 'Seninle aynı saat' : (diff > 0 ? '+' : '') + diff + ' saat'}</Text></View>
        <Text style={styles.clockTime}>{time}</Text>
      </TravelPanel>;
    })}
    <View style={toolStyles.chips}>{zones.map((item) => <ToolChoice key={item.zone} label={item.city} selected={picked.includes(item.zone)}
      onPress={() => setPicked(picked.includes(item.zone) ? picked.filter((zone) => zone !== item.zone) : [...picked, item.zone])} />)}</View>
  </View>;
}

const styles = StyleSheet.create({
  center: { alignItems: 'center' },
  big: { fontSize: 34, fontWeight: '800', color: travel.ink, fontVariant: ['tabular-nums'] },
  dieWrap: { alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.md },
  die: { width: 85, height: 85, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: travel.ink },
  dieHint: { fontSize: 15, fontWeight: '600', color: travel.muted },
  cover: { width: '100%', aspectRatio: 16 / 9, borderRadius: radius.md },
  pickTitle: { fontSize: 24, fontWeight: '800', color: travel.ink, letterSpacing: -0.4 },
  body: { fontSize: 15, lineHeight: 21, color: travel.ink },
  challenge: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xs },
  medal: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: travel.subtle },
  medalDone: { backgroundColor: travel.ink },
  track: { height: 6, borderRadius: 3, backgroundColor: travel.line, overflow: 'hidden', marginTop: 6 },
  fill: { height: 6, borderRadius: 3 },
  progress: { fontSize: 14, fontWeight: '700', color: travel.ink, fontVariant: ['tabular-nums'] },
  recapHero: { paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: travel.line, gap: 3 },
  recapYear: { fontSize: 38, fontWeight: '800', color: travel.ink, letterSpacing: -1.2 },
  recapName: { fontSize: 15, fontWeight: '600', color: travel.muted },
  postcard: { padding: spacing.md, borderRadius: radius.lg, gap: 4 },
  postcardImage: { width: '100%', aspectRatio: 4 / 3, justifyContent: 'flex-start', alignItems: 'flex-end' },
  postcardImageInner: { borderRadius: radius.md, width: '100%', height: '100%' },
  postcardEmpty: { alignItems: 'center', justifyContent: 'center', borderRadius: radius.md, backgroundColor: '#00000010' },
  stamp: { margin: spacing.sm, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6, borderWidth: 2, borderColor: '#FFFFFF', borderStyle: 'dashed', backgroundColor: '#171717A6', alignItems: 'center' },
  stampText: { fontSize: 12, fontWeight: '900', color: '#FFFFFF', letterSpacing: 2 },
  stampSub: { fontSize: 10, fontWeight: '700', color: '#FFFFFFCC' },
  greeting: { marginTop: spacing.sm, fontSize: 14, fontWeight: '800', letterSpacing: 2, textTransform: 'uppercase' },
  postTitle: { fontSize: 28, fontWeight: '800', letterSpacing: -0.6 },
  postFrom: { fontSize: 15, fontStyle: 'italic', opacity: 0.85 },
  thumbs: { gap: spacing.xs },
  thumb: { width: 64, height: 64, borderRadius: radius.sm, overflow: 'hidden', borderWidth: 2, borderColor: 'transparent' },
  thumbOn: { borderColor: travel.ink },
  thumbAdd: { alignItems: 'center', justifyContent: 'center', backgroundColor: travel.subtle },
  thumbImage: { width: '100%', height: '100%' },
  clock: { flexDirection: 'row', alignItems: 'center' },
  clockTime: { fontSize: 32, fontWeight: '800', color: travel.ink, fontVariant: ['tabular-nums'] },
});
