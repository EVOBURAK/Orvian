import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useState } from 'react';
import { Image, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { getPlaceCoordinates } from '../data/places';
import type { Place } from '../data/places';
import type { IconName } from '../icons';
import { haptics } from '../services/haptics';
import { formatDistance } from '../services/routing';
import { PhotoCredit } from './PhotoCredit';
import { PlaceInsights, usePlaceSummary } from './PlaceInsights';
import { SpringPressable } from './motion';
import { usePlacePhoto } from './usePlacePhoto';

type DiscoverPlaceDetailProps = {
  place: Place;
  distance?: number;
  saved: boolean;
  visited: boolean;
  planned: boolean;
  nearby: Place[];
  onSave: () => void;
  onVisited: () => void;
  onPlan: () => void;
  onMap: () => void;
  onDirections: () => void;
  onOpenNearby: (place: Place) => void;
};

const palette = {
  white: '#FFFFFF',
  paper: '#FAFBF7',
  ink: '#19271F',
  muted: '#536359',
  green: '#235C40',
  sage: '#E0EBDA',
  yellow: '#F6E7A9',
  line: '#DFE6DB',
};

export function DiscoverPlaceDetail({
  place, distance, saved, visited, planned, nearby, onSave, onVisited, onPlan, onMap, onDirections, onOpenNearby,
}: DiscoverPlaceDetailProps) {
  const summary = usePlaceSummary(place);
  const { source, credit } = usePlacePhoto(place);
  const { width, fontScale } = useWindowDimensions();
  const [failedPhotoKey, setFailedPhotoKey] = useState<string>();
  const photoKey = place.id + ':' + (source ? Image.resolveAssetSource(source)?.uri ?? '' : '');
  const photo = failedPhotoKey === photoKey ? undefined : source;
  const point = getPlaceCoordinates(place);
  const distanceLabel = distance !== undefined && Number.isFinite(distance) ? formatDistance(distance) : undefined;
  const wrapActions = width < 360 || fontScale >= 1.35;

  return (
    <View style={styles.detail}>
      <View style={styles.photoGroup}>
        {photo ? <Image key={photoKey} source={photo} style={styles.photo} resizeMode="cover"
          accessibilityLabel={place.name + ' fotoğrafı'} onError={() => setFailedPhotoKey(photoKey)} />
          : <View accessible={false} importantForAccessibility="no-hide-descendants" style={styles.photoFallback}>
            <View style={styles.fallbackIcon}><Ionicons name={place.icon} size={27} color={palette.green} /></View>
          </View>}
        {photo && credit ? <PhotoCredit photo={credit} /> : null}
      </View>

      <View style={styles.metadata}>
        <View style={styles.category}>
          <Text style={styles.categoryText}>{place.typeLabel ?? place.category}</Text>
        </View>
        {place.district ? <View style={styles.fact}>
          <Ionicons name="location-outline" size={16} color={palette.green} />
          <Text style={styles.factText}>{place.district}</Text>
        </View> : null}
        {distanceLabel ? <View style={styles.fact}>
          <Ionicons name="walk-outline" size={17} color={palette.green} />
          <Text style={styles.factText}>{distanceLabel}</Text>
        </View> : null}
      </View>

      <View style={styles.actions}>
        <DetailAction icon={saved ? 'bookmark' : 'bookmark-outline'} label={saved ? 'Kayıtlı' : 'Kaydet'}
          accessibilityLabel={saved ? 'Kaydı kaldır' : 'Yeri kaydet'} active={saved} wrap={wrapActions} onPress={onSave} />
        <DetailAction icon={visited ? 'checkmark-circle' : 'flag-outline'} label={visited ? 'Gidildi' : 'Gittim'}
          accessibilityLabel={visited ? 'Ziyareti kaldır' : 'Gidildi olarak işaretle'} active={visited} wrap={wrapActions} onPress={onVisited} />
        <DetailAction icon={planned ? 'git-commit' : 'trail-sign-outline'} label={planned ? 'Rotada' : 'Rotaya ekle'}
          accessibilityLabel={planned ? 'Rotadan çıkar' : 'Rotaya ekle'} active={planned} wrap={wrapActions} onPress={onPlan} />
        <DetailAction icon="map-outline" label="Harita" accessibilityLabel="Haritada göster" wrap={wrapActions} onPress={onMap} />
      </View>

      {point ? <SpringPressable accessibilityRole="button" accessibilityLabel="Yol tarifi al" onPress={() => {
        haptics.selection();
        onDirections();
      }} style={({ pressed }) => [styles.directions, pressed && styles.pressed]}>
        <Ionicons name="navigate-outline" size={19} color={palette.white} />
        <Text style={styles.directionsText}>Yol tarifi al</Text>
        <Ionicons name="arrow-forward" size={19} color={palette.white} />
      </SpringPressable> : null}

      <PlaceInsights place={place} summary={summary.value} summaryLoading={summary.loading} nearby={nearby} onOpenNearby={onOpenNearby} />
    </View>
  );
}

function DetailAction({ icon, label, accessibilityLabel, active, wrap, onPress }: {
  icon: IconName;
  label: string;
  accessibilityLabel: string;
  active?: boolean;
  wrap: boolean;
  onPress: () => void;
}) {
  return (
    <SpringPressable accessibilityRole="button" accessibilityLabel={accessibilityLabel}
      accessibilityState={active === undefined ? undefined : { selected: active }} scaleTo={0.97} hitSlop={0}
      onPress={() => { haptics.selection(); onPress(); }}
      style={({ pressed }) => [styles.action, wrap && styles.actionWrap, active && styles.actionSelected, pressed && styles.pressed]}>
      <Ionicons name={icon} size={21} color={palette.green} />
      <Text style={styles.actionText}>{label}</Text>
    </SpringPressable>
  );
}

const styles = StyleSheet.create({
  detail: { gap: 14 },
  photoGroup: { gap: 5 },
  photo: { width: '100%', aspectRatio: 1.8, maxHeight: 285, borderRadius: 20, backgroundColor: palette.sage },
  photoFallback: { minHeight: 112, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.sage },
  fallbackIcon: { width: 53, height: 53, borderRadius: 26.5, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.paper },
  metadata: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 9 },
  category: { backgroundColor: palette.yellow, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12 },
  categoryText: { color: palette.ink, fontSize: 12, fontWeight: '700' },
  fact: { flexDirection: 'row', alignItems: 'center', flexShrink: 1, gap: 4 },
  factText: { flexShrink: 1, color: palette.muted, fontSize: 13, fontWeight: '600' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  action: { flexGrow: 1, flexBasis: 0, minHeight: 67, paddingHorizontal: 4, paddingVertical: 8, gap: 5, borderRadius: 15,
    alignItems: 'center', justifyContent: 'center', backgroundColor: palette.paper, borderWidth: 1, borderColor: palette.line },
  actionWrap: { flexBasis: '46%' },
  actionSelected: { backgroundColor: palette.sage, borderColor: '#C6D9C1' },
  actionText: { color: palette.ink, fontSize: 12, fontWeight: '700', textAlign: 'center' },
  directions: { flexDirection: 'row', alignItems: 'center', gap: 9, borderRadius: 15, minHeight: 50,
    paddingVertical: 10, paddingHorizontal: 15, backgroundColor: palette.green },
  directionsText: { flex: 1, color: palette.white, fontSize: 14, fontWeight: '700' },
  pressed: { opacity: 0.78 },
});
