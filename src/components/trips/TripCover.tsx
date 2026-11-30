import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import type { Trip } from '../../context/DiscoveryContext';
import { destinationPhoto, placePhotos } from '../../data/placePhotos';
import type { PlacePhoto } from '../../data/placePhotos';
import { countdownLabel, dateRange, parseISODate } from '../../services/dates';
import { colors, radius, spacing, type } from '../../theme';
import { SpringPressable } from '../motion';
import { PhotoCredit } from '../PhotoCredit';

export function photoForTrip(trip: Trip) {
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

export function TripCover({ trip, photo, compact, onPress }: { trip: Trip; photo?: PlacePhoto; compact?: boolean; onPress?: () => void }) {
  const [failed, setFailed] = useState<PlacePhoto>();
  const image = photo === failed ? undefined : photo;
  const start = parseISODate(trip.startDate);
  const stops = trip.days.reduce((sum, day) => sum + day.placeIds.length, 0);
  const status = start ? countdownLabel(start, Math.max(1, trip.days.length)) : undefined;

  const content = (
    <>
      {image ? <Image source={image.source} accessibilityLabel={image.subject ?? trip.destination} resizeMode="cover"
        style={styles.image} onError={() => setFailed(image)} /> : null}
      {image ? <LinearGradient colors={['#14272006', '#14272068', '#12231DF2']} locations={[0, 0.35, 1]}
        style={StyleSheet.absoluteFill} pointerEvents="none" /> : null}
      <View style={styles.copy}>
        <Text style={[styles.destination, image && styles.lightCaption]}>{trip.destination}</Text>
        <Text accessibilityRole={onPress ? undefined : 'header'} style={[styles.title, compact && styles.compactTitle, image && styles.white]}
          numberOfLines={2}>{trip.title}</Text>
        <Text style={[styles.meta, image && styles.lightCaption]}>{formatTripDates(trip)} · {trip.days.length} gün · {stops} durak</Text>
        {onPress && status ? <Text style={[styles.status, image ? styles.white : { color: trip.color }]}>{status}</Text> : null}
      </View>
      {onPress ? <Ionicons name="chevron-forward" size={18} color={image ? colors.onDark : colors.greenDark} /> : null}
    </>
  );
  const card = [styles.card, image && styles.withPhoto, compact && image && styles.compact];

  return (
    <View style={styles.wrapper}>
      {onPress ? (
        <SpringPressable accessibilityRole="button" accessibilityLabel={[trip.title, trip.destination, formatTripDates(trip), status].filter(Boolean).join(', ')}
          scaleTo={0.985} onPress={onPress} style={card}>{content}</SpringPressable>
      ) : <View style={card}>{content}</View>}
      {image ? <PhotoCredit photo={image} showSubject /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: spacing.xxs },
  card: { minHeight: 117, flexDirection: 'row', alignItems: 'flex-end', padding: spacing.md, gap: spacing.xs, borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line, overflow: 'hidden', backgroundColor: colors.surface },
  withPhoto: { minHeight: 205, borderWidth: 0, backgroundColor: colors.greenDark },
  compact: { minHeight: 140 },
  image: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  copy: { flex: 1, minWidth: 0, gap: spacing.xxs },
  destination: { ...type.caption, fontWeight: '700', color: colors.greenDark },
  title: { ...type.display, color: colors.ink, fontSize: 27, lineHeight: 31 },
  compactTitle: { ...type.title, color: colors.ink },
  meta: { ...type.caption, color: colors.muted },
  white: { color: colors.onDark },
  lightCaption: { color: '#F5F8F4' },
  status: { ...type.caption, fontWeight: '700' },
});
