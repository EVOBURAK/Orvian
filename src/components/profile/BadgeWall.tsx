import { Ionicons } from '@react-native-vector-icons/ionicons';
import { memo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { BadgeCity } from '../../data/cityBadges';
import { t, tx } from '../../i18n';
import type { IconName } from '../../icons';
import { CityBadge } from '../CityBadge';
import { Pressable } from '../Pressable';
import { travel } from '../TravelUI';
import { SectionHeader, TabEmpty } from './ProfileParts';
import { JellyGlyph } from '../JellyIcon';

export type Seal = { id: string; title: string; detail: string; icon: IconName; earned: boolean };

/** "Rozetler" sekmesi: kazanılan şehir rozetleri ve gezgin mühürleri. */
export const BadgeWall = memo(function BadgeWall({ cities, seals, width, accent, onAll, onExplore }: {
  /** Son kazanılan başta. */ cities: readonly BadgeCity[]; seals: readonly Seal[]; width: number; accent: string; onAll: () => void; onExplore: () => void;
}) {
  const cell = Math.floor((width - 32) / 4);
  const size = Math.min(74, cell - 12);
  const earned = seals.filter((seal) => seal.earned).length;
  return <View style={styles.root}>
    {cities.length ? <View>
      <SectionHeader title={t('Şehir rozetleri')} note={String(cities.length)} action={t('Tümü')} onAction={onAll} />
      <View style={styles.card}>
        {cities.slice(0, 8).map((city) => <Pressable key={city.id} accessibilityRole="button" accessibilityLabel={t('{city} rozeti', { city: city.name })}
          onPress={onAll} style={({ pressed }) => [styles.cell, { width: cell }, pressed && styles.pressed]}>
          <CityBadge city={city} earned size={size} />
          <Text style={styles.name} numberOfLines={1}>{tx(city.name)}</Text>
        </Pressable>)}
      </View>
    </View> : <TabEmpty icon="ribbon-outline" title={t('İlk rozetin seni bekliyor')} body={t('Bir şehirde gittiğin ilk yeri işaretle, rozeti burada açılsın.')}
      action={t('Keşfetmeye başla')} actionIcon="compass-outline" onAction={onExplore} />}
    <View>
      <SectionHeader title={t('Mühürler')} note={earned + ' / ' + seals.length} />
      <View style={styles.card}>
        {seals.map((seal) => <View key={seal.id} accessible accessibilityLabel={tx(seal.title) + ', ' + tx(seal.detail) + ', ' + t(seal.earned ? 'Kazanıldı' : 'Kilitli')}
          style={[styles.cell, styles.sealCell, { width: cell }]}>
          <View style={[styles.seal, { width: size, height: size, borderRadius: size / 2 }, seal.earned ? { borderColor: accent, backgroundColor: accent + '14' } : styles.locked]}>
            <View style={[styles.sealInset, { borderRadius: size / 2, borderColor: seal.earned ? accent + '40' : travel.line }]} />
            {seal.earned ? <JellyGlyph name={seal.icon} size={size * 0.38} color={accent} /> : <Ionicons name={seal.icon} size={size * 0.38} color="#B3A9C6" />}
            {seal.earned ? null : <View style={styles.lock}><Ionicons name="lock-closed" size={11} color={travel.faint} /></View>}
          </View>
          <Text style={[styles.name, !seal.earned && styles.nameLocked]} numberOfLines={1}>{tx(seal.title)}</Text>
          <Text style={styles.detail} numberOfLines={2}>{tx(seal.detail)}</Text>
        </View>)}
      </View>
    </View>
  </View>;
});

const styles = StyleSheet.create({
  root: { gap: 18 },
  pressed: { opacity: 0.65 },
  card: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 18, padding: 15, paddingVertical: 18, marginTop: 4, borderRadius: 26, borderCurve: 'continuous',
    backgroundColor: travel.surface, borderWidth: 1, borderColor: '#EBE4F7' },
  cell: { alignItems: 'center', gap: 7, paddingHorizontal: 3 },
  sealCell: { gap: 2 },
  name: { color: travel.ink, fontSize: 13, lineHeight: 17, fontWeight: '700', textAlign: 'center' },
  nameLocked: { color: travel.muted },
  detail: { color: travel.faint, fontSize: 11.5, lineHeight: 15, textAlign: 'center' },
  seal: { alignItems: 'center', justifyContent: 'center', borderWidth: 1.8, marginBottom: 5 },
  sealInset: { ...StyleSheet.absoluteFill, margin: 4, borderWidth: 1, borderStyle: 'dashed' },
  locked: { borderColor: '#D9CFEA', backgroundColor: '#F7F4FC' },
  lock: { position: 'absolute', end: -1, bottom: -1, width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: travel.surface, borderWidth: 1, borderColor: '#D9CFEA' },
});
