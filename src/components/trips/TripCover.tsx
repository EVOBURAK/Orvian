import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import type { Trip } from '../../context/DiscoveryContext';
import { destinationPhoto, placePhotos } from '../../data/placePhotos';
import type { PlacePhoto } from '../../data/placePhotos';
import { countdownLabel, dateRange, parseISODate } from '../../services/dates';
import { haptics } from '../../services/haptics';
import { PhotoCredit } from '../PhotoCredit';
import { travel } from '../TravelUI';

function photoForTrip(trip: Trip) {
  for (const day of trip.days) {
    for (const id of day.placeIds) {
      const photo = placePhotos[id];
      if (photo) return photo;
    }
  }
  return destinationPhoto(trip.destination, trip.destinationPoint);
}

export function formatTripDates(trip: Trip) {
  const date = parseISODate(trip.startDate);
  return date ? dateRange(date, Math.max(1, trip.days.length)) + ' ' + date.getFullYear() : 'Tarih belirtilmedi';
}

export function tripStopCount(trip: Trip) {
  return trip.days.reduce((sum, day) => sum + day.placeIds.length, 0);
}

export function TripCover({ trip, onPress }: { trip: Trip; onPress: () => void }) {
  const [failed, setFailed] = useState<PlacePhoto>();
  const photo = photoForTrip(trip);
  const image = photo === failed ? undefined : photo;
  const start = parseISODate(trip.startDate);
  const status = start ? countdownLabel(start, Math.max(1, trip.days.length)) : undefined;
  const date = formatTripDates(trip);
  const destination = trip.title === trip.destination ? undefined : trip.destination;
  const plan = tripStopCount(trip) + ' durak · ' + trip.days.length + ' gün';

  return (
    <View style={styles.wrapper}>
      <Pressable accessibilityRole="button" accessibilityLabel={[trip.title, destination, date, status, plan].filter(Boolean).join(', ')}
        onPress={() => { haptics.light(); onPress(); }} style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
        <View style={styles.artwork}>
          {image ? <Image source={image.source} accessible={false} resizeMode="cover" style={styles.image} onError={() => setFailed(image)} />
            : <Ionicons name="image-outline" size={24} color={travel.pine} />}
        </View>
        <View style={styles.content}>
          <Text numberOfLines={2} style={styles.title}>{trip.title}</Text>
          <View style={styles.metaRow}>
            <Ionicons name="calendar-outline" size={14} color={travel.pine} />
            <Text style={styles.meta}>{date}</Text>
          </View>
          <View style={styles.metaRow}>
            <Ionicons name="location-outline" size={14} color={travel.pine} />
            <Text style={styles.meta}>{plan}</Text>
          </View>
        </View>
        <View style={styles.arrow}><Ionicons name="arrow-forward" size={19} color={travel.pine} /></View>
      </Pressable>
      {image ? <PhotoCredit photo={image} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: 3 },
  card: { minHeight: 73, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 7, borderRadius: 19, borderCurve: 'continuous',
    borderWidth: 1, borderColor: '#FFFFFFE8', borderLeftWidth: 3, borderLeftColor: travel.pine, backgroundColor: '#FFFFFFB8' },
  pressed: { opacity: 0.72 },
  artwork: { width: '29%', maxWidth: 148, minHeight: 60, alignSelf: 'stretch', borderRadius: 11, borderCurve: 'continuous',
    overflow: 'hidden', backgroundColor: travel.mint, alignItems: 'center', justifyContent: 'center' },
  image: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  arrow: { width: 32, height: 32, borderRadius: 16, backgroundColor: travel.mint, alignItems: 'center', justifyContent: 'center' },
  content: { flex: 1, minWidth: 0, gap: 4, paddingVertical: 2 },
  title: { color: travel.ink, fontSize: 17, lineHeight: 20, fontWeight: '800', letterSpacing: -0.43 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  meta: { flexShrink: 1, color: travel.muted, fontSize: 11.5, lineHeight: 15 },
});
