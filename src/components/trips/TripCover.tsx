import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { memo, useMemo, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { Pressable } from '../Pressable';
import type { Trip } from '../../context/DiscoveryContext';
import { destinationPhoto, placePhotos } from '../../data/placePhotos';
import type { PlacePhoto } from '../../data/placePhotos';
import { countdownLabel, parseISODate } from '../../services/dates';
import { haptics } from '../../services/haptics';
import { tripDatesLabel } from '../../services/tripExport';
import { useGlassMode } from '../Glass';
import { PhotoCredit } from '../PhotoCredit';
import { TravelMaterial } from '../TravelUI';
import { tx } from '../../i18n';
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

export const TripCover = memo(function TripCover({ trip, onPress, onDelete }: { trip: Trip; onPress: () => void; onDelete?: () => void }) {
  const [failed, setFailed] = useState<PlacePhoto>();
  const photo = useMemo(() => photoForTrip(trip), [trip]);
  const image = photo === failed ? undefined : photo;
  const start = parseISODate(trip.startDate);
  const status = start ? countdownLabel(start, Math.max(1, trip.days.length)) : undefined;
  const date = tripDatesLabel(trip);
  const destination = trip.title === trip.destination ? undefined : trip.destination;
  const plan = tripStopCount(trip) + ' durak · ' + trip.days.length + ' gün';
  const liquid = useGlassMode() === 'liquid';

  return (
    <View style={styles.wrapper}>
      <Pressable accessibilityRole="button" accessibilityLabel={[trip.title, destination, date, status, plan].filter(Boolean).join(', ')}
        accessibilityActions={onDelete ? [{ name: 'delete', label: 'Geziyi sil' }] : undefined}
        onAccessibilityAction={(event) => { if (event.nativeEvent.actionName === 'delete') onDelete?.(); }}
        onPress={() => { haptics.light(); onPress(); }} onLongPress={onDelete ? () => { haptics.medium(); onDelete(); } : undefined} style={({ pressed }) => [styles.card, liquid && styles.glassCard, pressed && styles.pressed]}>
        {liquid ? <TravelMaterial radius={23} /> : null}
        <View style={styles.artwork}>
          {image ? <Image source={image.source} accessible={false} resizeMode="cover" style={styles.image}
            onError={() => setFailed(image)} fadeDuration={0} /> : <>
            <LinearGradient pointerEvents="none" colors={['#FFF0D7', '#F4E4FA']} style={StyleSheet.absoluteFill} />
            <Image source={fallbackArtwork} accessible={false} resizeMode="contain" style={styles.fallbackArtwork} fadeDuration={0} />
          </>}
        </View>
        <View style={styles.content}>
          <Text numberOfLines={2} style={styles.title}>{tx(trip.title)}</Text>
          <View style={styles.metaRow}>
            <Ionicons name="calendar-outline" size={14} color={accent} />
            <Text style={styles.meta}>{tx(date)}</Text>
          </View>
          <View style={styles.metaRow}>
            <Ionicons name="location-outline" size={14} color={accent} />
            <Text style={styles.meta}>{destination ? `${destination} · ${plan}` : plan}</Text>
          </View>
        </View>
        {/* 15 Aralık 2026: listeden silme (onay + geri al). Basılı tutmak da siler. */}
        {onDelete ? <Pressable accessibilityRole="button" accessibilityLabel={trip.title + ', geziyi sil'} hitSlop={6}
          onPress={() => { haptics.light(); onDelete(); }} style={({ pressed }) => [styles.delete, pressed && styles.pressed]}>
          <Ionicons name="trash-outline" size={18} color="#B4364A" />
        </Pressable> : null}
        <View style={styles.arrow}><Ionicons name="arrow-forward" size={19} color={accent} /></View>
      </Pressable>
      {image ? <PhotoCredit photo={image} /> : null}
    </View>
  );
});

const styles = StyleSheet.create({
  wrapper: { gap: 3 },
  card: { minHeight: 92, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8, borderRadius: 23, borderCurve: 'continuous',
    borderWidth: 1, borderColor: '#FFFFFF', backgroundColor: '#FFFFFFD9', boxShadow: '0px 4px 14px #34265B16' },
  pressed: { opacity: 0.72 },
  // iOS 26: kartın zemini Liquid Glass (TravelMaterial); kendi rengi ve çizgisi kalkar.
  glassCard: { backgroundColor: 'transparent', borderWidth: 0 },
  // Sabit boy (11 Aralık): yüzde genişlik + alignSelf stretch iPhone'da kartı ekran boyu uzatıyordu.
  artwork: { width: 92, height: 76, borderRadius: 16, borderCurve: 'continuous',
    overflow: 'hidden', backgroundColor: '#EFE8FF', alignItems: 'center', justifyContent: 'center' },
  image: { position: 'absolute', top: 0, left: 0, width: 92, height: 76 },
  // Mutlak konumlu: yüzde boy, yüksekliği belli olmayan kutuda resmin kendi boyuna düşüyor ve kartı dev gibi uzatıyordu (11 Aralık).
  fallbackArtwork: { position: 'absolute', top: 6, left: 10, width: 72, height: 64 },
  delete: { width: 36, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: -4 },
  arrow: { width: 33, height: 33, borderRadius: 17, backgroundColor: '#EEE7FF', alignItems: 'center', justifyContent: 'center' },
  content: { flex: 1, minWidth: 0, gap: 4, paddingVertical: 2 },
  title: { color: '#111127', fontSize: 17, lineHeight: 21, fontWeight: '900', letterSpacing: -0.43 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  meta: { flexShrink: 1, color: '#665D79', fontSize: 12, lineHeight: 16 },
});
