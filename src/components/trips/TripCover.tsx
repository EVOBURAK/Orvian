import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { memo, useMemo, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import type { Trip } from '../../context/DiscoveryContext';
import { destinationPhoto, placePhotos } from '../../data/placePhotos';
import type { PlacePhoto } from '../../data/placePhotos';
import { countdownLabel, parseISODate } from '../../services/dates';
import { haptics } from '../../services/haptics';
import { tripDatesLabel } from '../../services/tripExport';
import { PhotoCredit } from '../PhotoCredit';
const accent = '#5F43D7';
const fallbackArtwork = require('../../../assets/experience/orvian-shortcut-plan.webp');

function photoForTrip(trip: Trip) {
  for (const day of trip.days) {
    for (const id of day.placeIds) {
      const photo = placePhotos[id];
      if (photo) return photo;
    }
  }
  return destinationPhoto(trip.destination, trip.destinationPoint);
}

export function tripStopCount(trip: Trip) {
  return trip.days.reduce((sum, day) => sum + day.placeIds.length, 0);
}

export const TripCover = memo(function TripCover({ trip, onPress }: { trip: Trip; onPress: () => void }) {
  const [failed, setFailed] = useState<PlacePhoto>();
  const photo = useMemo(() => photoForTrip(trip), [trip]);
  const image = photo === failed ? undefined : photo;
  const start = parseISODate(trip.startDate);
  const status = start ? countdownLabel(start, Math.max(1, trip.days.length)) : undefined;
  const date = tripDatesLabel(trip);
  const destination = trip.title === trip.destination ? undefined : trip.destination;
  const plan = tripStopCount(trip) + ' durak · ' + trip.days.length + ' gün';

  return (
    <View style={styles.wrapper}>
      <Pressable accessibilityRole="button" accessibilityLabel={[trip.title, destination, date, status, plan].filter(Boolean).join(', ')}
        onPress={() => { haptics.light(); onPress(); }} style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
        <View style={styles.artwork}>
          {image ? <Image source={image.source} accessible={false} resizeMode="cover" style={styles.image}
            onError={() => setFailed(image)} fadeDuration={0} /> : <>
            <LinearGradient pointerEvents="none" colors={['#FFF0D7', '#F4E4FA']} style={StyleSheet.absoluteFill} />
            <Image source={fallbackArtwork} accessible={false} resizeMode="contain" style={styles.fallbackArtwork} fadeDuration={0} />
          </>}
        </View>
        <View style={styles.content}>
          <Text numberOfLines={2} style={styles.title}>{trip.title}</Text>
          <View style={styles.metaRow}>
            <Ionicons name="calendar-outline" size={14} color={accent} />
            <Text style={styles.meta}>{date}</Text>
          </View>
          <View style={styles.metaRow}>
            <Ionicons name="location-outline" size={14} color={accent} />
            <Text style={styles.meta}>{destination ? `${destination} · ${plan}` : plan}</Text>
          </View>
        </View>
        <View style={styles.arrow}><Ionicons name="arrow-forward" size={19} color={accent} /></View>
      </Pressable>
      {image ? <PhotoCredit photo={image} /> : null}
    </View>
  );
});

const styles = StyleSheet.create({
  wrapper: { gap: 3 },
  card: { minHeight: 84, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8, borderRadius: 23, borderCurve: 'continuous',
    borderWidth: 1, borderColor: '#FFFFFF', backgroundColor: '#FFFFFFD9', boxShadow: '0px 4px 14px #34265B16' },
  pressed: { opacity: 0.72 },
  artwork: { width: '28%', maxWidth: 148, minHeight: 66, alignSelf: 'stretch', borderRadius: 16, borderCurve: 'continuous',
    overflow: 'hidden', backgroundColor: '#EFE8FF', alignItems: 'center', justifyContent: 'center' },
  image: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  fallbackArtwork: { width: '84%', height: '88%' },
  arrow: { width: 33, height: 33, borderRadius: 17, backgroundColor: '#EEE7FF', alignItems: 'center', justifyContent: 'center' },
  content: { flex: 1, minWidth: 0, gap: 4, paddingVertical: 2 },
  title: { color: '#111127', fontSize: 17, lineHeight: 21, fontWeight: '900', letterSpacing: -0.43 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  meta: { flexShrink: 1, color: '#665D79', fontSize: 12, lineHeight: 16 },
});
