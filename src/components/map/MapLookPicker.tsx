import { Ionicons } from '@react-native-vector-icons/ionicons';
import { memo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { pin } from '../../appearance/darkColors';
import { usePremium } from '../../context/PremiumContext';
import { plusLooks } from '../../data/plus';
import { t } from '../../i18n';
import { haptics } from '../../services/haptics';
import { plusOnly } from '../../services/plusGate';
import { PlusCorner } from '../PlusBadge';
import { PlusNudge } from '../plus/vitrin/PlusSpot';
import { Pressable } from '../Pressable';
import { travel } from '../TravelUI';
import { mapLooks, type MapLookId } from './mapLooks';
import { palettes, type Palette } from './veyoraStyle';

/** Küçük harita: gerçek görünümün renkleriyle kara, su, park, yollar ve bir rota. */
export const MapLookArt = memo(function MapLookArt({ id }: { id: MapLookId }) {
  const p: Palette = { ...palettes.day, ...mapLooks[id].palette };
  const road = (color: string, line: string, style: object, width: number) => <>
    <View style={[styles.road, style, { height: width + 2.4, backgroundColor: pin(line) }]} />
    <View style={[styles.road, style, { height: width, marginTop: 1.2, backgroundColor: pin(color) }]} />
  </>;
  return <View style={[styles.map, { backgroundColor: pin(p.background) }]}>
    <View style={[styles.block, { left: 8, top: 44, width: 26, height: 20, backgroundColor: pin(p.building) }]} />
    <View style={[styles.block, { left: 62, top: 66, width: 24, height: 18, backgroundColor: pin(p.building) }]} />
    <View style={[styles.park, { backgroundColor: pin(p.wood) }]} />
    <View style={[styles.water, { backgroundColor: pin(p.water) }]} />
    {road(p.minor, p.minorCase, styles.roadA, 3)}
    {road(p.primary, p.primaryCase, styles.roadB, 4)}
    {road(p.motorway, p.motorwayCase, styles.roadC, 5.5)}
    <View style={[styles.dot, { backgroundColor: pin(p.turkey), borderColor: pin(p.halo) }]} />
  </View>;
});

export function MapLookPicker({ value, onChange }: { value: MapLookId; onChange: (next: MapLookId) => void }) {
  const { limited } = usePremium();
  return <><ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityRole="radiogroup" contentContainerStyle={styles.list}>
    {(Object.keys(mapLooks) as MapLookId[]).map((id) => {
      const on = id === value;
      return <Pressable key={id} accessibilityRole="radio" accessibilityLabel={t(mapLooks[id].label)} accessibilityState={{ checked: on }} style={({ pressed }) => [styles.item, pressed && styles.pressed]}
        onPress={() => { if (on || plusOnly(plusLooks.mapLook(id))) return; haptics.selection(); onChange(id); }}>
        <View style={[styles.ring, on && styles.ringOn]}>
          <MapLookArt id={id} />
          {on ? <View style={styles.check}><Ionicons name="checkmark" size={13} color="#FFFFFF" /></View> : limited && plusLooks.mapLook(id) ? <PlusCorner /> : null}
        </View>
        <Text style={[styles.label, on && styles.labelOn]} numberOfLines={1} adjustsFontSizeToFit>{t(mapLooks[id].label)}</Text>
      </Pressable>;
    })}
  </ScrollView>
  <PlusNudge id="looks" feature="looks" text={t('Bütün harita görünümleri ve araç renkleri Plus’ta')} style={styles.nudge} /></>;
}

const styles = StyleSheet.create({
  list: { gap: 10, paddingHorizontal: 13, paddingTop: 13, paddingBottom: 11 },
  item: { width: 100, gap: 6, alignItems: 'center' },
  ring: { padding: 3, borderRadius: 23, borderCurve: 'continuous', borderWidth: 2, borderColor: 'transparent' },
  ringOn: { borderColor: travel.pine },
  map: { width: 90, height: 90, borderRadius: 18, borderCurve: 'continuous', overflow: 'hidden' },
  water: { position: 'absolute', width: 86, height: 62, borderRadius: 30, right: -34, top: -26, transform: [{ rotate: '24deg' }] },
  park: { position: 'absolute', width: 44, height: 34, borderRadius: 14, left: 34, top: 38 },
  block: { position: 'absolute', borderRadius: 3 },
  road: { position: 'absolute', borderRadius: 4 },
  roadA: { width: 120, left: -20, top: 36, transform: [{ rotate: '64deg' }] },
  roadB: { width: 130, left: -20, top: 66, transform: [{ rotate: '-18deg' }] },
  roadC: { width: 140, left: -26, top: 30, transform: [{ rotate: '-52deg' }] },
  dot: { position: 'absolute', left: 37, top: 27, width: 15, height: 15, borderRadius: 8, borderWidth: 3 },
  check: { position: 'absolute', right: 0, bottom: 0, width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: travel.pine },
  label: { maxWidth: '100%', fontSize: 13, fontWeight: '600', color: travel.muted },
  labelOn: { color: travel.ink, fontWeight: '800' },
  pressed: { opacity: 0.7 },
  nudge: { marginHorizontal: 13, marginBottom: 13 },
});
