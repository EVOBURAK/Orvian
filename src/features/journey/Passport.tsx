import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Animated, StyleSheet, Text, View } from 'react-native';
import { dual } from '../../appearance/darkColors';
import { Scout } from '../../components/AnimatedArtwork';
import { liquid } from '../../components/liquid';
import { useReduceMotion } from '../../components/motion';
import { Pressable } from '../../components/Pressable';
import { ProvinceMap, ProvinceShape } from '../../components/profile/ProvinceMap';
import { ProvinceStamp } from '../../components/profile/ProvinceStamp';
import { journeyStages, stageAt } from '../../components/profile/TravelMap';
import { TravelButton, travel } from '../../components/TravelUI';
import { askForLocation, provinceHere, useVisitToggle } from '../../components/useVisit';
import { useDiscovery } from '../../context/DiscoveryContext';
import { cityForPlace } from '../../data/cityBadges';
import { places } from '../../data/places';
import type { Place } from '../../data/places';
import { provincePlateAt } from '../../data/provinceLocation';
import { geoRegions, provinces } from '../../data/provinces';
import type { GeoRegion, Province } from '../../data/provinces';
import { regionalDishes } from '../../data/regionalDishes';
import { t, tn, tType, tx } from '../../i18n';
import { ltr } from '../../i18n/direction';
import { Alert } from '../../services/appAlert';
import { cityHighlights } from '../../services/cityHighlights';
import { useCurrentLocation } from '../../services/currentLocation';
import { haptics } from '../../services/haptics';
import { provincesFromPoints } from '../../services/timelineImport';
import { appleSpring } from '../../theme';
import { regionalFoods } from '../guide';
import { useStored } from '../storage';

const GOAL = 5;
const byPlate = new Map(provinces.map((item) => [item.plate, item]));

export type JourneyMove = { place: Place; directions?: boolean };

/**
 * 81 İL (29 Aralık 2026'da yeniden kuruldu). Bir ilin kilidi yalnız telefon o ildeyken açılır; ildeki yerlerin kilidi de
 * yerin yanındayken (services/visitCheck). Haritadan ya da bölge listesinden bir ile dokununca o ilin görevleri açılır.
 * Eskiden kazanılmış iller korunur.
 */
export function Passport({ owner, visited, onMove }: { owner: string; visited?: { plate: number }[]; onMove: (move: JourneyMove) => void }) {
  const { catalogPlaces, userPlaces, visitedPlaceIds, travelPoints, importTravel } = useDiscovery();
  const [gear, equip] = useStored<string>('atlas.gear.' + owner, 'Otomatik');
  const open = useMemo(() => {
    if (visited) return visited.map((item) => item.plate);
    const all = new Map([...places, ...catalogPlaces, ...userPlaces].map((place) => [place.id, place]));
    const timeline = provincesFromPoints(travelPoints);
    const plates = new Set(provinces.filter((item) => timeline.has(item.name)).map((item) => item.plate));
    for (const id of visitedPlaceIds) { const place = all.get(id); const plate = place && cityForPlace(place)?.plate; if (plate) plates.add(plate); }
    return [...plates];
  }, [visited, visitedPlaceIds, catalogPlaces, userPlaces, travelPoints]);
  const unlocked = useMemo(() => new Set(open), [open]);
  const [focus, setFocus] = useState<{ plate: number; region?: GeoRegion }>();
  const [fresh, setFresh] = useState<Province>();
  const [finding, setFinding] = useState(false);
  // Konum son 10 dakikada bilindiyse nerede olduğun hemen yazar; bilinmiyorsa düğmeye basınca aranır.
  const { location: last } = useCurrentLocation();
  const recent = last && Date.now() - last.at < 600_000 ? last : null;
  const here = recent ? byPlate.get(provincePlateAt(recent) ?? 0) : undefined;

  const count = unlocked.size;
  const stage = stageAt(count);
  const worn = journeyStages.slice(0, stage + 1).find((item) => item.title === gear) ?? journeyStages[stage];

  async function unlockHere() {
    if (finding) return;
    setFinding(true);
    try {
      const found = await provinceHere();
      if (!found) { askForLocation(t('Bir ilin kilidi ancak o ildeyken açılır. Konumunu açıp yeniden dene.')); return; }
      if (!found.province) {
        haptics.warning();
        Alert.alert(t('Bir il bulunamadı'), t('Şu an Türkiye’deki bir ilin sınırları içinde görünmüyorsun.'), undefined, { icon: 'lock-closed-outline' });
        return;
      }
      const { province, fix } = found;
      if (!unlocked.has(province.plate)) {
        importTravel([{ latitude: fix.latitude, longitude: fix.longitude, at: new Date(fix.at).toISOString() }], []);
        haptics.success();
        setFresh(province);
      }
      setFocus({ plate: province.plate });
    } finally { setFinding(false); }
  }

  const select = (plate: number, region?: GeoRegion) => {
    haptics.selection();
    setFocus((now) => now?.plate === plate && now.region === region ? undefined : { plate, region });
  };
  const chosen = focus && byPlate.get(focus.plate);
  const detail = chosen ? <ProvinceDetail key={chosen.plate} province={chosen} open={unlocked.has(chosen.plate)} here={here?.plate === chosen.plate} owner={owner}
    known={catalogPlaces} mine={userPlaces} visitedIds={visitedPlaceIds} busy={finding} onUnlock={() => { void unlockHere(); }} onMove={onMove} /> : null;

  return <View style={styles.page}>
    <View style={styles.head}>
      <View style={styles.flex}>
        <Text style={styles.count}>{count}<Text style={styles.of}> {t('/ 81 il')}</Text></Text>
        <Text style={styles.soft}>{t(worn.title)}</Text>
      </View>
      <Scout scene={worn.scene} size={96} />
    </View>
    <MapBox open={open} selected={focus?.plate} onSelect={select} />

    {fresh ? <FreshStamp province={fresh} /> : null}
    <View style={styles.here}>
      <View style={[styles.hereIcon, here && unlocked.has(here.plate) && styles.hereIconOn]}>
        <Ionicons name={here ? unlocked.has(here.plate) ? 'lock-open' : 'lock-closed' : 'navigate'} size={21} color={travel.pine} />
      </View>
      <View style={styles.flex}>
        <Text style={styles.hereTitle}>{here ? t('Buradasın: {name}', { name: tx(here.name) }) : t('Hangi ildesin?')}</Text>
        <Text style={styles.soft}>{here && unlocked.has(here.plate) ? t('Bu ilin kilidi açık.') : t('Bir ilin kilidi ancak o ildeyken açılır.')}</Text>
      </View>
    </View>
    {here && unlocked.has(here.plate) ? null
      : <TravelButton title={t(here ? 'Bu ilin kilidini aç' : 'Bulunduğum ili aç')} icon="lock-open-outline" busy={finding} onPress={() => { void unlockHere(); }} />}

    {focus && !focus.region ? detail : null}

    <Text accessibilityRole="header" style={styles.heading}>{t('Bölgeler')}</Text>
    {geoRegions.map((region) => {
      const list = provinces.filter((item) => item.region === region);
      const done = list.filter((item) => unlocked.has(item.plate)).length;
      return <View key={region} style={styles.region}>
        <View style={styles.regionHead}>
          <Text style={styles.regionName}>{tx(region)}</Text>
          <Text style={styles.regionCount}>{ltr(done + ' / ' + list.length)}</Text>
        </View>
        <View style={styles.rail}><View style={[styles.railFill, { width: `${done / list.length * 100}%` }]} /></View>
        <View style={styles.chips}>
          {list.map((item) => {
            const on = unlocked.has(item.plate);
            const active = focus?.plate === item.plate;
            return <Pressable key={item.plate} accessibilityRole="button" accessibilityState={{ selected: active }} accessibilityLabel={tx(item.name) + ', ' + t(on ? 'açık' : 'kilitli')}
              onPress={() => select(item.plate, region)} style={({ pressed }) => [styles.chip, on && styles.chipOn, active && styles.chipActive, pressed && styles.pressed]}>
              {on ? <Ionicons name="checkmark" size={14} color={travel.pine} /> : null}
              <Text style={[styles.chipText, on && styles.chipTextOn]}>{tx(item.name)}</Text>
            </Pressable>;
          })}
        </View>
        {focus?.region === region ? detail : null}
      </View>;
    })}

    <Text accessibilityRole="header" style={styles.heading}>{t('Seviyeler')}</Text>
    <View style={styles.stages}>
      {journeyStages.map((item, index) => {
        const reached = index <= stage;
        const on = worn.title === item.title;
        return <Pressable key={item.title} accessibilityRole="button" disabled={!reached} accessibilityState={{ selected: on, disabled: !reached }}
          accessibilityLabel={t(item.title) + ', ' + tn('{n} il', item.from)} onPress={() => { haptics.selection(); equip(item.title); }}
          style={({ pressed }) => [styles.stage, on && styles.stageOn, !reached && styles.stageLocked, pressed && styles.pressed]}>
          <Ionicons name={reached ? item.icon : 'lock-closed'} size={20} color={reached ? travel.pine : travel.faint} />
          <Text style={[styles.stageName, !reached && styles.stageSoft]}>{t(item.title)}</Text>
          <Text style={styles.stageFrom}>{tn('{n} il', item.from)}</Text>
        </Pressable>;
      })}
    </View>
  </View>;
}

function MapBox({ open, selected, onSelect }: { open: readonly number[]; selected?: number; onSelect: (plate: number) => void }) {
  const [width, setWidth] = useState(0);
  return <View style={styles.map} onLayout={(event) => setWidth(Math.floor(event.nativeEvent.layout.width))}>
    {width ? <ProvinceMap open={open} selected={selected} width={width} onSelect={onSelect} /> : null}
  </View>;
}

/** Kilidi yeni açılan ilin damgası yukarıdan iner. */
function FreshStamp({ province }: { province: Province }) {
  const reduce = useReduceMotion();
  const [drop] = useState(() => new Animated.Value(reduce ? 1 : 0));
  useEffect(() => { if (!reduce) Animated.spring(drop, { toValue: 1, useNativeDriver: true, ...appleSpring(0.42, 0.62) }).start(); }, [drop, reduce]);
  return <View style={styles.fresh} accessibilityLiveRegion="polite">
    <Animated.View style={{ opacity: drop.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0, 1, 1] }), transform: [{ scale: drop.interpolate({ inputRange: [0, 1], outputRange: [2.1, 1] }) }] }}>
      <ProvinceStamp plate={province.plate} name={province.name} size={128} />
    </Animated.View>
    <Text style={styles.freshText}>{t('{name} açıldı', { name: tx(province.name) })}</Text>
  </View>;
}

function ProvinceDetail({ province, open, here, owner, known, mine, visitedIds, busy, onUnlock, onMove }: {
  province: Province; open: boolean; here: boolean; owner: string; known: readonly Place[]; mine: readonly Place[]; visitedIds: readonly string[];
  busy: boolean; onUnlock: () => void; onMove: (move: JourneyMove) => void;
}) {
  const toggleVisit = useVisitToggle();
  const [top, setTop] = useState<Place[]>();
  const [foods, setFoods, loaded] = useStored<string[]>('atlas.foods.' + owner, []);
  useEffect(() => {
    const controller = new AbortController();
    void cityHighlights(province.name, province.point, controller.signal, GOAL + 3).then((found) => { if (!controller.signal.aborted) setTop(found.slice(0, GOAL)); }).catch(() => setTop([]));
    return () => controller.abort();
  }, [province]);
  const seen = useMemo(() => new Set(visitedIds), [visitedIds]);
  // Listede olmayan ama bu ilde gezilmiş yerler de sayılır.
  const others = useMemo(() => [...places, ...known, ...mine].filter((place) => seen.has(place.id) && cityForPlace(place)?.plate === province.plate), [known, mine, seen, province.plate]);
  const rows = useMemo(() => {
    const list = top ?? [];
    const extra = [...new Map(others.map((place) => [place.id, place])).values()].filter((place) => !list.some((item) => item.id === place.id));
    return [...extra.slice(0, 3), ...list];
  }, [top, others]);
  const done = Math.min(GOAL, rows.filter((place) => seen.has(place.id)).length);
  const meals = [...new Set(regionalFoods[province.name] ?? regionalDishes[province.plate]?.map((dish) => dish.name) ?? [])];

  return <View style={styles.detail}>
    <View style={styles.detailHead}>
      <ProvinceShape plate={province.plate} size={62} color={open ? dual('#7149CD', '#A585FF') : dual('#CFC5E8', '#463A6B')} />
      <View style={styles.flex}>
        <Text style={styles.detailName}>{tx(province.name)}</Text>
        <Text style={styles.soft}>{tx(province.region)} · {t(open ? 'açık' : 'kilitli')}</Text>
      </View>
      <Ionicons name={open ? 'lock-open' : 'lock-closed'} size={22} color={open ? travel.pine : travel.faint} />
    </View>
    {!open && here ? <TravelButton title={t('Bu ilin kilidini aç')} icon="lock-open-outline" busy={busy} onPress={onUnlock} /> : null}
    {!open && !here ? <Text style={styles.soft}>{t('Buraya gelince bu ilin ve yerlerinin kilidini açabilirsin.')}</Text> : null}

    <View style={styles.regionHead}>
      <Text style={styles.subheading}>{t('Görülecek yerler')}</Text>
      <Text style={styles.regionCount}>{ltr(done + ' / ' + GOAL)}</Text>
    </View>
    {top ? rows.map((place) => {
      const on = seen.has(place.id);
      return <View key={place.id} style={styles.place}>
        <Pressable accessibilityRole="button" accessibilityHint={t('Haritada göster')} onPress={() => { haptics.selection(); onMove({ place }); }}
          style={({ pressed }) => [styles.placeOpen, pressed && styles.pressed]}>
          <Text style={styles.placeName} numberOfLines={2}>{tx(place.name)}</Text>
          <Text style={styles.placeType} numberOfLines={1}>{tType(place.typeLabel ?? place.category)}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityState={{ checked: on }} accessibilityLabel={tx(place.name) + ', ' + t(on ? 'açık' : 'kilidini aç')}
          onPress={() => { void toggleVisit(place, { onDirections: () => onMove({ place, directions: true }) }); }}
          style={({ pressed }) => [styles.lock, on ? liquid.selected : liquid.quiet, pressed && styles.pressed]}>
          <Ionicons name={on ? 'checkmark' : 'lock-closed'} size={18} color={travel.pine} />
        </Pressable>
      </View>;
    }) : <ActivityIndicator color={travel.pine} style={styles.wait} />}

    {meals.length ? <>
      <Text style={styles.subheading}>{t('Yöresel lezzetler')}</Text>
      <View style={styles.chips}>
        {meals.map((name) => {
          const key = province.name + '/' + name;
          const on = foods.includes(key);
          return <Pressable key={name} accessibilityRole="checkbox" accessibilityState={{ checked: on, disabled: !open || !loaded }} disabled={!open || !loaded}
            onPress={() => { haptics.selection(); setFoods((list) => on ? list.filter((item) => item !== key) : [...list, key]); }}
            style={({ pressed }) => [styles.chip, on && styles.chipOn, !open && styles.chipLocked, pressed && styles.pressed]}>
            <Ionicons name={on ? 'checkmark' : open ? 'restaurant-outline' : 'lock-closed'} size={14} color={open ? travel.pine : travel.faint} />
            <Text style={[styles.chipText, on && styles.chipTextOn]}>{tx(name)}</Text>
          </Pressable>;
        })}
      </View>
    </> : null}
  </View>;
}

const styles = StyleSheet.create({
  page: { gap: 14 },
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.65 },
  soft: { color: travel.muted, fontSize: 15, lineHeight: 21, fontWeight: '500' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 92 },
  count: { color: travel.ink, fontSize: 54, lineHeight: 61, fontWeight: '900', letterSpacing: -2.2, fontVariant: ['tabular-nums'] },
  of: { color: travel.muted, fontSize: 19, fontWeight: '700', letterSpacing: -0.3 },
  map: { marginHorizontal: -10, marginTop: -4, minHeight: 130 },
  here: { flexDirection: 'row', alignItems: 'center', gap: 13, marginTop: 4 },
  hereIcon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: travel.subtle },
  hereIconOn: { backgroundColor: travel.mint },
  hereTitle: { color: travel.ink, fontSize: 18, lineHeight: 24, fontWeight: '800', letterSpacing: -0.35 },
  fresh: { alignItems: 'center', gap: 8, paddingVertical: 8 },
  freshText: { color: travel.ink, fontSize: 20, lineHeight: 26, fontWeight: '800', letterSpacing: -0.5 },
  heading: { color: travel.ink, fontSize: 23, lineHeight: 29, fontWeight: '800', letterSpacing: -0.6, marginTop: 12 },
  region: { gap: 10, paddingBottom: 10 },
  regionHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 },
  regionName: { flexShrink: 1, color: travel.ink, fontSize: 18, lineHeight: 24, fontWeight: '800', letterSpacing: -0.35 },
  regionCount: { color: travel.muted, fontSize: 15, lineHeight: 20, fontWeight: '700', fontVariant: ['tabular-nums'] },
  rail: { height: 6, borderRadius: 3, overflow: 'hidden', backgroundColor: dual('#E6DFF5', '#2E2449') },
  railFill: { height: 6, borderRadius: 3, backgroundColor: travel.pine },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 40, paddingHorizontal: 13, borderRadius: 20, backgroundColor: travel.surface, borderWidth: 1.5, borderColor: travel.line },
  chipOn: { backgroundColor: travel.mint, borderColor: travel.mint },
  chipActive: { borderColor: dual('#EE7623', '#FF9A4D') },
  chipLocked: { opacity: 0.7 },
  chipText: { color: travel.muted, fontSize: 15, lineHeight: 20, fontWeight: '600' },
  chipTextOn: { color: travel.pine, fontWeight: '800' },
  detail: { gap: 13, padding: 16, borderRadius: 26, borderCurve: 'continuous', backgroundColor: travel.surface, borderWidth: 1, borderColor: travel.line },
  detailHead: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  detailName: { color: travel.ink, fontSize: 24, lineHeight: 30, fontWeight: '800', letterSpacing: -0.7 },
  subheading: { color: travel.ink, fontSize: 17, lineHeight: 23, fontWeight: '800', letterSpacing: -0.3 },
  place: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingTop: 11, borderTopWidth: StyleSheet.hairlineWidth, borderColor: travel.line },
  placeOpen: { flex: 1, minWidth: 0, minHeight: 44, justifyContent: 'center' },
  placeName: { color: travel.ink, fontSize: 16, lineHeight: 21, fontWeight: '700' },
  placeType: { color: travel.muted, fontSize: 14, lineHeight: 19 },
  lock: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  wait: { paddingVertical: 24 },
  stages: { flexDirection: 'row', flexWrap: 'wrap', gap: 9 },
  stage: { flexGrow: 1, flexBasis: '30%', minHeight: 92, padding: 12, borderRadius: 22, borderCurve: 'continuous', gap: 3, justifyContent: 'center', alignItems: 'center', backgroundColor: travel.surface, borderWidth: 1.5, borderColor: travel.line },
  stageOn: { borderColor: travel.pine, backgroundColor: travel.mint },
  stageLocked: { backgroundColor: travel.subtle },
  stageName: { color: travel.ink, fontSize: 15, lineHeight: 20, fontWeight: '800', textAlign: 'center' },
  stageSoft: { color: travel.muted },
  stageFrom: { color: travel.muted, fontSize: 13, lineHeight: 17, fontWeight: '600' },
});
