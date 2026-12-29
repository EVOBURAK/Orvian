import { Ionicons } from '@react-native-vector-icons/ionicons';
import { StyleSheet, Text, View } from 'react-native';
import { Pressable } from './Pressable';
import type { Place } from '../data/places';
import { colors, cardShadow } from '../theme';
import { liquid } from './liquid';

import { tx } from '../i18n';
type Props = {
  place: Place;
  saved?: boolean;
  onToggleSave?: () => void;
  onAddToRoute?: () => void;
  isPlanned?: boolean;
  compact?: boolean;
};

const kindStyle = (kind: Place['kind']) => {
  if (kind === 'Gizli seyir noktası') return styles.viewpointBadge;
  if (kind === 'Keşif adayı') return styles.candidateBadge;
  return styles.knownBadge;
};

export function PlaceCard({ place, saved = false, onToggleSave, onAddToRoute, isPlanned = false, compact = false }: Props) {
  return (
    <View style={[styles.card, compact && styles.compact]}>
      <View style={[styles.art, { backgroundColor: `${place.color}19` }, compact && styles.compactArt]}>
        <Ionicons name={place.icon} size={compact ? 22 : 27} color={place.color} />
        <View style={styles.artRing} />
      </View>
      <View style={styles.content}>
        <View style={styles.metaRow}>
          <Text style={styles.meta} numberOfLines={1}>{place.region} · {place.category}</Text>
          {onToggleSave ? (
            <Pressable accessibilityRole="button" accessibilityLabel={saved ? 'Kaydedilenlerden çıkar' : 'Öne çıkanlara kaydet'} onPress={onToggleSave} hitSlop={8}>
              <Ionicons name={saved ? 'bookmark' : 'bookmark-outline'} size={18} color={saved ? colors.green : colors.muted} />
            </Pressable>
          ) : null}
        </View>
        <Text style={styles.name} numberOfLines={compact ? 1 : 2}>{tx(place.name)}</Text>
        {!compact ? <Text style={styles.description} numberOfLines={2}>{tx(place.description)}</Text> : null}
        <View style={styles.bottomRow}>
          <View style={[styles.badge, kindStyle(place.kind)]}><Text style={styles.badgeText}>{place.kind.toLocaleUpperCase('tr-TR')}</Text></View>
          <Text style={styles.duration} numberOfLines={1}>{tx(place.duration)}</Text>
          {onAddToRoute ? (
            <Pressable accessibilityRole="button" onPress={onAddToRoute} style={[styles.routeButton, isPlanned && styles.routeActive]}>
              <Ionicons name={isPlanned ? 'checkmark' : 'add'} size={14} color={isPlanned ? '#fff' : colors.green} />
              <Text style={[styles.routeText, isPlanned && styles.routeTextActive]}>{isPlanned ? 'Eklendi' : 'Rotaya ekle'}</Text>
            </Pressable>
          ) : null}
        </View>
        {!compact && place.verificationLabel.includes('demo') || (!compact && place.verificationLabel.includes('doğrulan')) ? (
          <Text style={styles.verifyNote} numberOfLines={1}>{tx(place.verificationLabel)}</Text>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', padding: 12, backgroundColor: colors.surface, borderRadius: 20, marginBottom: 11, ...cardShadow },
  compact: { padding: 9, borderRadius: 16, marginBottom: 8 },
  art: { width: 76, minHeight: 104, borderRadius: 15, justifyContent: 'center', alignItems: 'center', overflow: 'hidden' },
  compactArt: { width: 50, minHeight: 58, borderRadius: 12 },
  artRing: { position: 'absolute', width: 53, height: 53, borderRadius: 27, borderWidth: 1, borderColor: '#FFFFFF90', bottom: -21, right: -12 },
  content: { flex: 1, marginLeft: 12, justifyContent: 'center' },
  metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 5 },
  meta: { color: colors.muted, fontSize: 11, fontWeight: '600', flex: 1 },
  name: { color: colors.ink, fontSize: 14, lineHeight: 18, fontWeight: '700' },
  description: { color: colors.muted, fontSize: 12, lineHeight: 15, marginTop: 5 },
  bottomRow: { flexDirection: 'row', alignItems: 'center', marginTop: 8, columnGap: 6 },
  badge: { paddingHorizontal: 6, paddingVertical: 4, borderRadius: 7 },
  knownBadge: { backgroundColor: colors.paleMint },
  viewpointBadge: { backgroundColor: colors.paleCoral },
  candidateBadge: { backgroundColor: colors.paleAmber },
  badgeText: { color: colors.green, fontSize: 12, letterSpacing: 0.35, fontWeight: '800' },
  duration: { color: colors.muted, fontSize: 11, flex: 1 },
  routeButton: { flexDirection: 'row', alignItems: 'center', borderRadius: 9, paddingHorizontal: 7, paddingVertical: 5, ...liquid.quiet, boxShadow: undefined, columnGap: 2 },
  routeActive: { ...liquid.primary, boxShadow: undefined },
  routeText: { color: colors.green, fontSize: 11, fontWeight: '700' },
  routeTextActive: { color: '#fff' },
  verifyNote: { color: '#9A6B3A', fontSize: 12, marginTop: 5 },
});
