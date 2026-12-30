import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { Place } from '../../data/places';
import { getPlaceCoordinates } from '../../data/places';
import { isInTurkey } from '../../data/turkeyBorder';
import { useStored } from '../../features/storage';
import { t, tn, tArea, tType, tx } from '../../i18n';
import { formatDistance } from '../../i18n/routeUnits';
import type { IconName } from '../../icons';
import type { GeoPoint } from '../../services/geocoding';
import { haptics } from '../../services/haptics';
import { distanceMeters } from '../../services/mapGeometry';
import { spotKinds, spotMeta } from '../../services/savedSpots';
import type { SavedSpots } from '../../services/savedSpots';
import type { SearchLocation } from '../../services/searchIndex';
import { Pressable } from '../Pressable';
import { travel } from '../TravelUI';

/*
 * NEREYE? (30 Aralık 2026): varış seçilmeden önce panel boş ayar listesi gösteriyordu. Artık tek dokunuşluk varışlar:
 * Ev / İş / Aracım, son aramalar ve kaydettiklerinden en yakın olanlar. Hepsi telefondaki kayıtlardan; istek atılmaz.
 */
type Props = {
  spots: SavedSpots;
  saved: Place[];
  near?: GeoPoint;
  plannedCount: number;
  onChoose: (target: { name: string; point: GeoPoint; place?: Place }) => void;
  onPlanned: () => void;
};

export function RouteIdeas({ spots, saved, near, plannedCount, onChoose, onPlanned }: Props) {
  const [recent] = useStored<SearchLocation[]>('search.recent', []);
  const away = (point: GeoPoint) => near ? formatDistance(distanceMeters(near, point)) : undefined;
  const recents = useMemo(() => recent.filter((item) => isInTurkey(item.point)).slice(0, 4), [recent]);
  const closest = useMemo(() => saved.flatMap((place) => {
    const point = getPlaceCoordinates(place);
    return point ? [{ place, point, far: near ? distanceMeters(near, point) : 0 }] : [];
  }).sort((a, b) => a.far - b.far).slice(0, 4), [near, saved]);
  const shortcuts = spotKinds.flatMap((kind) => { const spot = spots[kind]; return spot ? [{ kind, spot }] : []; });

  return <View style={styles.wrap}>
    {shortcuts.length ? <View style={styles.shortcuts}>
      {shortcuts.map(({ kind, spot }) => <Pressable key={kind} accessibilityRole="button" accessibilityLabel={t(spotMeta[kind].label) + ', ' + spot.name}
        onPress={() => { haptics.selection(); onChoose({ name: t(spotMeta[kind].label), point: spot.point }); }}
        style={({ pressed }) => [styles.shortcut, pressed && styles.pressed]}>
        <View style={styles.shortcutIcon}><Ionicons name={spotMeta[kind].icon} size={18} color={travel.pine} /></View>
        <View style={styles.flex}>
          <Text style={styles.shortcutText} numberOfLines={1}>{t(spotMeta[kind].label)}</Text>
          {away(spot.point) ? <Text style={styles.sub} numberOfLines={1}>{away(spot.point)}</Text> : null}
        </View>
      </Pressable>)}
    </View> : null}
    {plannedCount > 1 ? <View style={styles.group}>
      <Row icon="flag" title={tn('Planındaki {n} durakla rota kur', plannedCount)} detail={t('Sonuncusu varış olur, sıra yola göre dizilir')} onPress={onPlanned} last />
    </View> : null}
    {recents.length ? <Section title={t('Son aramalar')}>
      {recents.map((item, index) => <Row key={item.id} icon={(item.icon ?? 'time-outline') as IconName} title={tx(item.name)} detail={tArea(item.area ?? item.subtitle)} side={away(item.point)}
        onPress={() => onChoose({ name: item.name, point: item.point })} last={index === recents.length - 1} />)}
    </Section> : null}
    {closest.length ? <Section title={t('Kaydettiklerin')}>
      {closest.map(({ place, point }, index) => <Row key={place.id} icon="bookmark" title={tx(place.name)} side={away(point)}
        detail={[tType(place.typeLabel ?? place.category), tArea(place.district)].filter(Boolean).join(' · ')} onPress={() => onChoose({ name: place.name, point, place })} last={index === closest.length - 1} />)}
    </Section> : null}
    {!shortcuts.length && !recents.length && !closest.length ? <Text style={styles.hint}>{t('Haritada bir yere basılı tut: oradan rota başlatabilir ya da evin olarak kaydedebilirsin.')}</Text> : null}
  </View>;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <View style={styles.section}>
    <Text accessibilityRole="header" style={styles.title}>{title}</Text>
    <View style={styles.group}>{children}</View>
  </View>;
}

function Row({ icon, title, detail, side, onPress, last }: { icon: IconName; title: string; detail?: string; side?: string; onPress: () => void; last?: boolean }) {
  return <Pressable accessibilityRole="button" onPress={() => { haptics.selection(); onPress(); }} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
    <View style={styles.icon}><Ionicons name={icon} size={17} color={travel.pine} /></View>
    <View style={[styles.body, !last && styles.divider]}>
      <View style={styles.flex}>
        <Text style={styles.name} numberOfLines={1}>{title}</Text>
        {detail ? <Text style={styles.sub} numberOfLines={1}>{detail}</Text> : null}
      </View>
      {side ? <Text style={styles.side}>{side}</Text> : null}
    </View>
  </Pressable>;
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  wrap: { gap: 14 },
  shortcuts: { flexDirection: 'row', gap: 8 },
  shortcut: { flex: 1, minWidth: 0, minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 10, borderRadius: 18, borderCurve: 'continuous',
    backgroundColor: travel.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: travel.line },
  shortcutIcon: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: travel.mint },
  shortcutText: { fontSize: 14.5, lineHeight: 19, fontWeight: '700', color: travel.ink },
  section: { gap: 7 },
  title: { fontSize: 14, lineHeight: 19, fontWeight: '800', color: travel.muted, paddingHorizontal: 4 },
  group: { borderRadius: 20, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: travel.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: travel.line },
  row: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 11, paddingLeft: 12 },
  icon: { width: 34, height: 34, borderRadius: 12, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', backgroundColor: travel.mint },
  body: { flex: 1, minWidth: 0, minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 8, paddingRight: 14 },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: travel.line },
  name: { fontSize: 15.5, lineHeight: 20, fontWeight: '700', letterSpacing: -0.2, color: travel.ink },
  sub: { fontSize: 13, lineHeight: 18, color: travel.muted },
  side: { fontSize: 13, fontWeight: '700', color: travel.muted, fontVariant: ['tabular-nums'] },
  hint: { fontSize: 14, lineHeight: 20, color: travel.muted, paddingHorizontal: 6 },
  pressed: { opacity: 0.62 },
});
