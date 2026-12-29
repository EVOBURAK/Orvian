import { Ionicons } from '@react-native-vector-icons/ionicons';
import { memo, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useDiscovery } from '../../context/DiscoveryContext';
import { catalogPlace } from '../../data/turkeyPlaces';
import { t, tn, tType, tx } from '../../i18n';
import type { IconName } from '../../icons';
import { spotArea, type Spot } from '../../services/placeNames';
import { Pressable } from '../Pressable';
import { tone } from './tone';

const icons: Record<Spot['kind'], IconName> = { il: 'business-outline', 'ilçe': 'business-outline', belde: 'home-outline', yer: 'camera-outline', adres: 'location-outline', 'bölge': 'map-outline' };
export type PlaceActions = { onOpen: (spot: Spot) => void; onDirections: (spot: Spot) => void; onAdd: (spot: Spot) => void };
const FIRST = 3;

/** Yanıtta geçen yerler: ada dokununca haritada açılır; sağda yol tarifi ve geziye ekle. */
export const PlaceRows = memo(function PlaceRows({ spots, actions }: { spots: Spot[]; actions: PlaceActions }) {
  const [all, setAll] = useState(false);
  // Gidilen yer yalnız telefonda işaretlenir; asistana gönderilmez.
  const { visitedPlaceIds } = useDiscovery();
  const visited = useMemo(() => new Set(visitedPlaceIds), [visitedPlaceIds]);
  const shown = all ? spots : spots.slice(0, FIRST);
  return <View style={styles.box}>
    {shown.map((spot, index) => {
      const name = tx(spot.name);
      const been = spot.row !== undefined && visited.has(catalogPlace(spot.row)?.id ?? '');
      const detail = [spot.type && spot.kind !== 'il' && spot.kind !== 'ilçe' ? tType(spot.type) : '', spotArea(spot)].filter(Boolean).join(' · ');
      return <View key={spot.key} style={[styles.row, index > 0 && styles.divided]}>
        <Pressable accessibilityRole="button" accessibilityLabel={name + ', ' + t('Haritada gör')} onPress={() => actions.onOpen(spot)} style={styles.main}>
          <View style={styles.icon}><Ionicons name={icons[spot.kind]} size={18} color={tone.accent} /></View>
          <View style={styles.text}>
            <Text style={styles.name} numberOfLines={2}>{name}</Text>
            <Text style={styles.detail} numberOfLines={1}>{been ? <Text style={styles.been}>{t('Gittin')}{detail ? ' · ' : ''}</Text> : null}{detail || (been ? '' : t('Haritada gör'))}</Text>
          </View>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={name + ', ' + t('Yol tarifi')} onPress={() => actions.onDirections(spot)} style={styles.action}>
          <Ionicons name="navigate-outline" size={20} color={tone.accent} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={name + ', ' + t('Geziye ekle')} onPress={() => actions.onAdd(spot)} style={styles.action}>
          <Ionicons name="add-circle-outline" size={22} color={tone.accent} />
        </Pressable>
      </View>;
    })}
    {spots.length > FIRST && !all ? <Pressable accessibilityRole="button" onPress={() => setAll(true)} style={[styles.more, styles.divided]}>
      <Text style={styles.moreText}>{tn('{n} yer daha', spots.length - FIRST)}</Text>
      <Ionicons name="chevron-down" size={15} color={tone.accent} />
    </Pressable> : null}
  </View>;
});

const styles = StyleSheet.create({
  box: { paddingHorizontal: 10, borderRadius: 20, borderCurve: 'continuous', backgroundColor: tone.card, borderWidth: 1, borderColor: tone.line },
  row: { flexDirection: 'row', alignItems: 'center' },
  divided: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: tone.line },
  main: { flex: 1, minWidth: 0, minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 7 },
  icon: { width: 36, height: 36, borderRadius: 12, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', backgroundColor: tone.soft },
  text: { flex: 1, minWidth: 0 },
  name: { color: tone.ink, fontSize: 15, lineHeight: 20, fontWeight: '700' },
  detail: { color: tone.muted, fontSize: 13, lineHeight: 17 },
  been: { color: '#0F7A50', fontWeight: '700' },
  action: { width: 44, height: 48, alignItems: 'center', justifyContent: 'center' },
  more: { minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 },
  moreText: { color: tone.accent, fontSize: 14, fontWeight: '700' },
});
