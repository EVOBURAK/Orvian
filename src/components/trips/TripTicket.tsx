import { Ionicons } from '@react-native-vector-icons/ionicons';
import { memo, useEffect, useRef, useState } from 'react';
import { Animated, Easing, Image, StyleSheet, Text, View } from 'react-native';
import type { Trip } from '../../context/DiscoveryContext';
import type { PlacePhoto } from '../../data/placePhotos';
import { countdownLabel, daysFromToday, parseISODate } from '../../services/dates';
import { colors, spacing } from '../../theme';
import { SpringPressable, useReduceMotion } from '../motion';
import { formatTripDates } from './TripCover';

/*
 * GEZİ BİLETİ (1 Aralık 2026, waypath'in gezi ekranı gibi):
 *
 *            GEZİ · 3 GÜN
 *          Manisa'da hafta sonu
 *          [📅 12–14 Ara 2026]
 *    ☁        🚗               ☁
 *    ●━━━━━━━━━━━━━━━━━━━━━━━━━○      ← araba yolculuğun neresindeysen orada (öncesi başta, gezide gün gün, sonra sonda)
 *  ┌──────────────────────────────┐
 *  │ (◔) Manisa        7 durak    │  ← halka: gün başına durak doluluğu; sağda durak sayısı
 *  │ ⏳ Geri sayım     Bavul 4/9  │
 *  │ [ fotoğraf ]                 │
 *  └──────────────────────────────┘
 */
type Props = { trip: Trip; photo?: PlacePhoto; onPress?: () => void };

const RING = 46;
const RING_TICKS = 18;

export const TripTicket = memo(function TripTicket({ trip, photo, onPress }: Props) {
  const reduce = useReduceMotion();
  const start = parseISODate(trip.startDate);
  const dayCount = Math.max(1, trip.days.length);
  const until = start ? daysFromToday(start) : undefined;
  // Yolculuktaki konum: başlamadıysa 0, gezideyse geçen gün oranı, bittiyse 1.
  const journey = until === undefined ? 0 : until > 0 ? 0 : Math.min(1, (1 - until) / dayCount);
  const stops = trip.days.reduce((sum, day) => sum + day.placeIds.length, 0);
  // Doluluk: gün başına 3 durak "dolu plan" sayılır.
  const filled = Math.min(1, stops / (dayCount * 3));
  const packed = trip.packing.filter((item) => item.done).length;
  const status = start ? countdownLabel(start, dayCount) : 'Tarih yok';
  const [failed, setFailed] = useState(false);

  // Araba yolda ilerlerken hafifçe sallanır (yerel sürücü).
  const bob = useRef(new Animated.Value(0)).current;
  const drive = useRef(new Animated.Value(reduce ? journey : 0)).current;
  const [track, setTrack] = useState(0);
  useEffect(() => {
    if (reduce) { drive.setValue(journey); return undefined; }
    const enter = Animated.spring(drive, { toValue: journey, useNativeDriver: true, speed: 6, bounciness: 6 });
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(bob, { toValue: 1, duration: 420, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      Animated.timing(bob, { toValue: 0, duration: 420, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
    ]));
    enter.start();
    loop.start();
    return () => { enter.stop(); loop.stop(); };
  }, [journey, reduce, drive, bob]);
  const carX = drive.interpolate({ inputRange: [0, 1], outputRange: [0, Math.max(0, track - 44)] });
  const carY = bob.interpolate({ inputRange: [0, 1], outputRange: [0, -2] });

  const body = <>
    <Text style={styles.eyebrow}>GEZİ · {dayCount} GÜN</Text>
    <Text accessibilityRole={onPress ? undefined : 'header'} style={styles.title} numberOfLines={2}>{trip.title}</Text>
    <View style={styles.dateChip}>
      <View style={styles.dateIcon}><Ionicons name="calendar" size={14} color={colors.onYellow} /></View>
      <Text style={styles.dateText}>{formatTripDates(trip)}</Text>
    </View>

    {/* Yol şeridi */}
    <View style={styles.road} onLayout={(event) => setTrack(event.nativeEvent.layout.width)}>
      <Ionicons name="cloud" size={30} color="#D3D6CF" style={styles.cloudLeft} />
      <Ionicons name="cloud" size={24} color="#D3D6CF" style={styles.cloudRight} />
      <Animated.View style={[styles.car, { transform: [{ translateX: carX }, { translateY: carY }] }]}>
        <Ionicons name="car-sport" size={26} color={colors.onDark} />
      </Animated.View>
      <View style={styles.line}>
        <View style={[styles.lineDone, { width: journey * 100 + '%' }]} />
      </View>
      <View style={[styles.node, styles.nodeStart]} />
      <View style={[styles.node, styles.nodeEnd, journey >= 1 && styles.nodeStart]} />
    </View>

    {/* Özet kartı */}
    <View style={styles.summary}>
      <View style={styles.summaryRow}>
        <Ring value={filled} />
        <View style={styles.flex}>
          <Text style={styles.summaryTitle} numberOfLines={1}>{trip.destination}</Text>
          <Text style={styles.summaryMeta} numberOfLines={1}>{dayCount} gün · {Math.round(filled * 100)}% planlandı</Text>
        </View>
        <Text style={styles.big}>{stops}<Text style={styles.bigUnit}> durak</Text></Text>
      </View>
      <View style={styles.divider} />
      <View style={styles.summaryRow}>
        <Ionicons name="hourglass-outline" size={18} color={colors.coral} />
        <View style={styles.flex}>
          <Text style={styles.summaryMeta}>Durum</Text>
          <Text style={styles.summaryValue} numberOfLines={1}>{status}</Text>
        </View>
        <View style={styles.right}>
          <Text style={styles.summaryMeta}>Bavul</Text>
          <Text style={styles.summaryValue}>{trip.packing.length ? packed + ' / ' + trip.packing.length : 'Boş'}</Text>
        </View>
      </View>
      {photo && !failed ? <Image source={photo.source} style={styles.photo} resizeMode="cover" accessibilityLabel={photo.subject ?? trip.destination}
        onError={() => setFailed(true)} /> : null}
    </View>
  </>;

  return onPress
    ? <SpringPressable accessibilityRole="button" accessibilityLabel={[trip.title, trip.destination, formatTripDates(trip), status].join(', ')}
      scaleTo={0.985} onPress={onPress} style={styles.ticket}>{body}</SpringPressable>
    : <View style={styles.ticket}>{body}</View>;
});

/** Küçük doluluk halkası: çember üzerinde dizili çizgiler (SVG gerekmez). */
function Ring({ value }: { value: number }) {
  const lit = Math.round(value * RING_TICKS);
  return <View style={styles.ring} accessible accessibilityLabel={'Plan doluluğu yüzde ' + Math.round(value * 100)}>
    {Array.from({ length: RING_TICKS }, (_, index) => <View key={index} style={[styles.ringTick, {
      backgroundColor: index < lit ? colors.green : colors.line, transform: [{ rotate: (index * 360) / RING_TICKS + 'deg' }],
    }]} />)}
    <View style={styles.ringDot} />
  </View>;
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  ticket: { alignItems: 'center', gap: spacing.sm, paddingTop: spacing.md, paddingBottom: spacing.sm, paddingHorizontal: spacing.sm, borderRadius: 32, backgroundColor: '#F4F5F1' },
  eyebrow: { fontSize: 11, fontWeight: '700', letterSpacing: 1.4, color: colors.muted },
  title: { fontSize: 26, lineHeight: 31, fontWeight: '800', letterSpacing: -0.6, color: colors.ink, textAlign: 'center' },
  dateChip: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingLeft: 4, paddingRight: 12, paddingVertical: 4, borderRadius: 18, backgroundColor: colors.surface },
  dateIcon: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.yellow },
  dateText: { fontSize: 14, fontWeight: '700', color: colors.ink },
  road: { alignSelf: 'stretch', height: 64, marginTop: 2, justifyContent: 'flex-end' },
  cloudLeft: { position: 'absolute', left: 6, top: 2 },
  cloudRight: { position: 'absolute', right: 10, top: 10 },
  car: { position: 'absolute', left: 0, bottom: 12, width: 44, height: 30, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.green,
    shadowColor: '#000', shadowOpacity: 0.18, shadowRadius: 5, shadowOffset: { width: 0, height: 2 }, elevation: 3 },
  line: { height: 3, borderRadius: 2, marginHorizontal: 6, marginBottom: 4, backgroundColor: '#CFD2CB', overflow: 'hidden' },
  lineDone: { height: 3, backgroundColor: colors.ink },
  node: { position: 'absolute', bottom: 0, width: 12, height: 12, borderRadius: 6, borderWidth: 2, borderColor: colors.ink, backgroundColor: '#F4F5F1' },
  nodeStart: { backgroundColor: colors.ink },
  nodeEnd: { right: 0, borderColor: '#B9BCB5' },
  summary: { alignSelf: 'stretch', gap: 10, padding: spacing.sm, borderRadius: 26, backgroundColor: colors.surface },
  summaryRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  summaryTitle: { fontSize: 17, fontWeight: '800', color: colors.ink },
  summaryMeta: { fontSize: 12, fontWeight: '600', color: colors.muted },
  summaryValue: { fontSize: 15, fontWeight: '800', color: colors.ink },
  right: { alignItems: 'flex-end' },
  big: { fontSize: 24, fontWeight: '800', color: colors.ink, fontVariant: ['tabular-nums'] },
  bigUnit: { fontSize: 13, fontWeight: '700', color: colors.muted },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.line },
  photo: { width: '100%', aspectRatio: 2.1, borderRadius: 18, backgroundColor: colors.paperDeep },
  ring: { width: RING, height: RING, alignItems: 'center', justifyContent: 'center' },
  ringTick: { position: 'absolute', top: 0, left: RING / 2 - 2.5, width: 5, height: 10, borderRadius: 2.5, transformOrigin: `2.5px ${RING / 2}px` },
  ringDot: { width: 18, height: 18, borderRadius: 9, backgroundColor: colors.paleMint },
});
