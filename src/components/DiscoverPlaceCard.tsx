import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { memo, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { cartoonPlaceIcon } from '../data/cartoonPlaceIcon';
import type { Place } from '../data/places';
import { haptics } from '../services/haptics';
import { formatDistance } from '../services/routing';
import { CartoonIcon } from './CartoonIcon';
import { discoverColors } from './DiscoverHeader';
import { SpringPressable } from './motion';
import { PlaceBadges } from './PlaceBadges';
import { usePlacePhoto } from './usePlacePhoto';

type Props = {
  place: Place;
  variant?: 'feature' | 'grid' | 'shelf';
  width?: number;
  wide?: boolean;
  distance?: number;
  saved: boolean;
  visited: boolean;
  onOpen: (place: Place) => void;
  onSave: (place: Place) => void;
};

export const DiscoverPlaceCard = memo(function DiscoverPlaceCard({
  place, variant = 'grid', width, wide, distance, saved, visited, onOpen, onSave,
}: Props) {
  const featured = variant === 'feature';
  const grid = variant === 'grid';
  const { source } = usePlacePhoto(place);
  const sourceKey = typeof source === 'number' ? String(source) : source && 'uri' in source ? source.uri : undefined;
  const [failedSource, setFailedSource] = useState<string>();
  const image = source && sourceKey !== failedSource ? source : undefined;
  const history = place.category === 'Tarih' || place.category === 'Mimari miras';
  const subtitle = [place.district || place.region, Number.isFinite(distance) ? formatDistance(distance!) : undefined].filter(Boolean).join(' · ');
  const label = [place.name, place.typeLabel ?? place.category, subtitle, visited ? 'Gidildi' : ''].filter(Boolean).join(', ');
  const artwork = (
    <View pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants"
      style={[styles.artwork, grid ? styles.gridArtwork : StyleSheet.absoluteFill, history && styles.historyArtwork]}>
      <View style={styles.contourOuter} />
      <View style={styles.contourInner} />
      <View style={styles.artworkIcon}><CartoonIcon name={cartoonPlaceIcon(place)} size={grid ? 38 : 54} /></View>
      {image ? <Image source={image} resizeMode="cover" accessible={false} style={StyleSheet.absoluteFill}
        onError={() => setFailedSource(sourceKey)} /> : null}
    </View>
  );

  return (
    <View style={[styles.card, featured ? styles.feature : grid ? styles.grid : { width, minHeight: 200 }, grid && wide && styles.wide]}>
      <SpringPressable accessibilityRole="button" accessibilityLabel={label} scaleTo={0.98} onPress={() => onOpen(place)}
        style={[styles.open, grid ? styles.openGrid : styles.openCover]}>
        {artwork}
        {grid ? (
          <View style={styles.gridCaption}>
            <Text style={styles.category} numberOfLines={1}>{place.typeLabel ?? place.category}</Text>
            <Text style={styles.gridTitle} numberOfLines={2}>{place.name}</Text>
            <Text style={styles.gridMeta} numberOfLines={1}>{subtitle}</Text>
          </View>
        ) : (
          <>
            <LinearGradient pointerEvents="none" colors={['#1022172E', '#10221700', '#102217F5']} locations={[0, 0.27, 1]}
              style={StyleSheet.absoluteFill} />
            <View style={styles.coverTop}>
              {featured ? <Text numberOfLines={1} style={styles.badge}>Öne çıkan</Text> : <PlaceBadges place={place} max={2} onDark />}
            </View>
            <View style={styles.coverBottom}>
              <View style={styles.coverCopy}>
                <Text style={styles.coverTitle} numberOfLines={featured ? 3 : 2}>{place.name}</Text>
                <Text style={styles.coverMeta} numberOfLines={1}>{subtitle}</Text>
              </View>
              {featured ? <View style={styles.arrow}><Ionicons name="arrow-up-outline" size={16} color={discoverColors.surface}
                style={styles.arrowIcon} /></View> : null}
            </View>
          </>
        )}
      </SpringPressable>
      {visited ? <View pointerEvents="none" style={styles.visited}><Ionicons name="checkmark" size={14} color={discoverColors.surface} /></View> : null}
      <Pressable accessibilityRole="button" accessibilityLabel={saved ? place.name + ' kaydını kaldır' : place.name + ' yerini kaydet'}
        accessibilityState={{ selected: saved }} onPress={() => { haptics.light(); onSave(place); }}
        style={({ pressed }) => [styles.save, pressed && styles.pressed]}>
        <View style={[styles.saveDisc, saved && styles.saveActive]}>
          <Ionicons name={saved ? 'bookmark' : 'bookmark-outline'} size={17} color={discoverColors.green} />
        </View>
      </Pressable>
    </View>
  );
});

const styles = StyleSheet.create({
  card: { borderRadius: 22, overflow: 'hidden', backgroundColor: discoverColors.surface },
  feature: { flex: 1, minHeight: 204 },
  grid: { width: '48.5%', borderWidth: 1, borderColor: discoverColors.line, borderRadius: 20 },
  wide: { width: '100%' },
  open: { flex: 1 },
  openCover: { justifyContent: 'space-between', backgroundColor: discoverColors.green, gap: 26 },
  openGrid: { padding: 5 },
  artwork: { alignItems: 'center', justifyContent: 'center', overflow: 'hidden', backgroundColor: discoverColors.sage },
  gridArtwork: { aspectRatio: 1.5, borderRadius: 15 },
  historyArtwork: { backgroundColor: '#F0E7D6' },
  artworkIcon: { alignItems: 'center', justifyContent: 'center', width: 62, height: 62, borderRadius: 31, backgroundColor: '#FFFFFF85' },
  contourOuter: { position: 'absolute', width: 210, height: 152, right: -57, bottom: -55, borderWidth: 1.5,
    borderColor: '#4A755630', borderRadius: 80, transform: [{ rotate: '-29deg' }] },
  contourInner: { position: 'absolute', width: 168, height: 116, right: -46, bottom: -38, borderWidth: 1.5,
    borderColor: '#4A755630', borderRadius: 70, transform: [{ rotate: '-29deg' }] },
  coverTop: { padding: 12, paddingRight: 52, minHeight: 45 },
  badge: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 6, borderRadius: 11, overflow: 'hidden',
    backgroundColor: discoverColors.butter, color: discoverColors.ink, fontSize: 10, fontWeight: '700' },
  coverBottom: { flexDirection: 'row', alignItems: 'flex-end', padding: 12, gap: 7 },
  coverCopy: { flex: 1, minWidth: 0, gap: 4 },
  coverTitle: { color: discoverColors.surface, fontSize: 20, lineHeight: 24, letterSpacing: -0.5, fontWeight: '800' },
  coverMeta: { color: '#E6F0E7', fontSize: 12, fontWeight: '500' },
  arrow: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderColor: '#FFFFFF70', backgroundColor: '#152D20B2' },
  arrowIcon: { transform: [{ rotate: '45deg' }] },
  gridCaption: { paddingHorizontal: 8, paddingTop: 8, paddingBottom: 10, gap: 3 },
  category: { color: discoverColors.green, fontSize: 11, fontWeight: '700' },
  gridTitle: { color: discoverColors.ink, fontSize: 15, lineHeight: 19, fontWeight: '700' },
  gridMeta: { color: discoverColors.muted, fontSize: 12, lineHeight: 16 },
  visited: { position: 'absolute', top: 8, right: 48, width: 24, height: 24, borderRadius: 12,
    alignItems: 'center', justifyContent: 'center', backgroundColor: discoverColors.green },
  save: { position: 'absolute', top: 4, right: 4, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  saveDisc: { width: 33, height: 33, borderRadius: 17, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFFF2' },
  saveActive: { backgroundColor: discoverColors.butter },
  pressed: { opacity: 0.7 },
});
