import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { Pressable } from './Pressable';
import { CartoonIcon } from './CartoonIcon';
import { cartoonPlaceIcon } from '../data/cartoonPlaceIcon';
import type { Place } from '../data/places';
import { haptics } from '../services/haptics';
import { colors, radius, spacing, type } from '../theme';
import { SpringPressable } from './motion';
import { PlaceBadges } from './PlaceBadges';
import { PhotoCredit } from './PhotoCredit';
import { travel } from './TravelUI';
import { usePlacePhoto } from './usePlacePhoto';

import { t, tArea, tType, tx } from '../i18n';
const kindTone: Record<Place['kind'], { wash: string; ink: string; label: string }> = {
  'Bilinen tarihî yer': { wash: colors.paleAmber, ink: colors.amber, label: 'Tarihî' },
  'Gizli seyir noktası': { wash: colors.paleCoral, ink: colors.coral, label: 'Seyir' },
  'Keşif adayı': { wash: colors.mint, ink: colors.green, label: 'Keşif' },
};

export function DiscoveryRow({ place, onOpen, saved, onSave, last, visited, distance, autoPhoto = true, minimal }: {
  place: Place; onOpen: () => void; saved: boolean; onSave?: () => void; last?: boolean; visited?: boolean; distance?: string; autoPhoto?: boolean; minimal?: boolean;
}) {
  const tone = kindTone[place.kind] ?? kindTone['Keşif adayı'];
  const [failedSource, setFailedSource] = useState<string>();
  const { source, credit } = usePlacePhoto(place, autoPhoto);
  const sourceKey = (typeof source === 'number' ? String(source) : source && 'uri' in source ? source.uri : undefined) ?? '';
  const image = sourceKey === failedSource ? undefined : source;
  const category = tType(place.typeLabel ?? (place.category === 'Doğa' ? 'Doğa' : tone.label));
  const subtitle = [category, tArea(place.district), distance].filter(Boolean).join(' · ');
  const muted = minimal ? travel.muted : colors.muted;
  return (
    <View style={[styles.row, !last && styles.divider, minimal && styles.neutralDivider]}>
      <SpringPressable accessibilityRole="button" accessibilityLabel={[place.name, subtitle, visited ? t('Gidildi') : ''].filter(Boolean).join(', ')}
        scaleTo={0.98} onPress={onOpen} style={styles.link}>
        <View>
          {image ? <Image source={image} style={styles.thumb} accessible={false} onError={() => setFailedSource(sourceKey)} />
            : <View style={[styles.thumb, { backgroundColor: minimal ? travel.line : tone.wash }]}>
              {minimal ? <Ionicons name="location-outline" size={21} color={muted} /> : <CartoonIcon name={cartoonPlaceIcon(place)} size={40} />}
            </View>}
          {visited ? <View style={styles.visited}><Ionicons name="checkmark" size={11} color={colors.onDark} /></View> : null}
        </View>
        <View style={styles.copy}>
          <Text style={[styles.title, minimal && styles.neutralTitle]} numberOfLines={2}>{tx(place.name)}</Text>
          <Text style={[styles.meta, { color: muted }]} numberOfLines={2}>{tx(subtitle)}</Text>
          <PlaceBadges place={place} max={2} minimal={minimal} />
          {credit && image ? <PhotoCredit photo={credit} /> : null}
        </View>
        {!onSave ? <Ionicons name="chevron-forward" size={15} color={muted} /> : null}
      </SpringPressable>
      {onSave ? <Pressable accessibilityRole="button" accessibilityLabel={saved ? t('{name} kaydını kaldır', { name: place.name }) : t('{name} yerini kaydet', { name: place.name })}
        accessibilityState={{ selected: saved }} onPress={() => { haptics.light(); onSave(); }}
        style={({ pressed }) => [styles.save, saved && (minimal ? styles.neutralSaved : styles.saved), pressed && styles.pressed]}>
        <Ionicons name={saved ? 'bookmark' : 'bookmark-outline'} size={19} color={saved ? (minimal ? travel.ink : colors.greenDark) : muted} />
      </Pressable> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: spacing.sm, gap: spacing.xs },
  link: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 68, paddingVertical: spacing.xs },
  thumb: { width: 50, height: 50, borderRadius: radius.md, justifyContent: 'center', alignItems: 'center', backgroundColor: colors.line },
  copy: { flex: 1, minWidth: 0, gap: 3 },
  divider: { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  neutralDivider: { borderBottomColor: travel.line },
  title: { ...type.headline, color: colors.ink },
  neutralTitle: { color: travel.ink },
  meta: { ...type.caption },
  visited: { position: 'absolute', right: -3, bottom: -3, width: 19, height: 19, borderRadius: 10, alignItems: 'center',
    justifyContent: 'center', backgroundColor: colors.green, borderWidth: 2, borderColor: colors.surface },
  save: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  saved: { backgroundColor: colors.paleMint },
  neutralSaved: { backgroundColor: travel.line },
  pressed: { opacity: 0.6 },
});
