import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import type { Trip } from '../../context/DiscoveryContext';
import { destinationPhoto, placePhotos } from '../../data/placePhotos';
import type { PlacePhoto } from '../../data/placePhotos';
import { countdownLabel, dateRange, parseISODate } from '../../services/dates';
import { haptics } from '../../services/haptics';
import { PhotoCredit } from '../PhotoCredit';
import { TravelMaterial, TravelPanel, travel } from '../TravelUI';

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
  const packing = trip.packing.length ? trip.packing.filter((item) => item.done).length + '/' + trip.packing.length + ' bavul' : undefined;
  const plan = [trip.days.length + ' gün', tripStopCount(trip) + ' durak', packing].filter(Boolean).join(' · ');

  return (
    <View style={styles.wrapper}>
      <Pressable accessibilityRole="button" accessibilityLabel={[trip.title, destination, date, status, plan].filter(Boolean).join(', ')}
        onPress={() => { haptics.light(); onPress(); }} style={({ pressed }) => [styles.card, pressed && styles.pressed]}>
        <TravelPanel style={styles.panel}>
          {image ? <View style={styles.artwork}>
            <Image source={image.source} accessible={false} resizeMode="cover" style={styles.image} onError={() => setFailed(image)} />
            <View style={styles.imageArrow}>
              <TravelMaterial radius={22} />
              <Ionicons name="arrow-forward" size={20} color={travel.ink} />
            </View>
          </View> : null}
          <View style={styles.content}>
            <View style={styles.text}>
              {status ? <Text style={styles.status}>{status}</Text> : null}
              <Text numberOfLines={3} style={styles.title}>{trip.title}</Text>
              <Text style={styles.meta}>{[destination, date].filter(Boolean).join(' · ')}</Text>
            </View>
            {!image ? <View style={styles.inlineArrow}><Ionicons name="arrow-forward" size={21} color={travel.ink} /></View> : null}
          </View>
          <View style={styles.footer}>
            <Ionicons name="calendar-outline" size={17} color={travel.muted} />
            <Text style={styles.plan}>{plan}</Text>
          </View>
        </TravelPanel>
      </Pressable>
      {image ? <PhotoCredit photo={image} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: 6 },
  card: { borderRadius: 30 },
  pressed: { opacity: 0.72 },
  panel: { gap: 13, padding: 10, borderRadius: 30 },
  artwork: { width: '100%', aspectRatio: 2.25, borderRadius: 22, overflow: 'hidden', backgroundColor: travel.mint },
  image: { width: '100%', height: '100%' },
  imageArrow: { position: 'absolute', bottom: 9, right: 9, width: 44, height: 44, borderRadius: 22,
    alignItems: 'center', justifyContent: 'center' },
  inlineArrow: { width: 44, height: 44, borderRadius: 16, backgroundColor: travel.mint, alignItems: 'center', justifyContent: 'center' },
  content: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingHorizontal: 5, paddingTop: 2 },
  text: { flex: 1, minWidth: 0, gap: 5 },
  title: { color: travel.ink, fontSize: 26, lineHeight: 31, fontWeight: '800', letterSpacing: -0.75 },
  status: { alignSelf: 'flex-start', color: travel.ink, fontSize: 12, fontWeight: '700', borderRadius: 11, overflow: 'hidden',
    paddingVertical: 4, paddingHorizontal: 8, backgroundColor: travel.mint },
  meta: { color: travel.muted, fontSize: 14, lineHeight: 19 },
  footer: { paddingHorizontal: 5, paddingTop: 10, paddingBottom: 4, marginHorizontal: 3,
    borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: travel.line, gap: 7, flexDirection: 'row', alignItems: 'center' },
  plan: { flex: 1, color: travel.muted, fontSize: 13, fontWeight: '600' },
});
