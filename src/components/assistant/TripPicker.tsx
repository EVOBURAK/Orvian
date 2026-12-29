import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useEffect, useState } from 'react';
import { Animated, Pressable as Tap, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useDiscovery } from '../../context/DiscoveryContext';
import type { Place } from '../../data/places';
import { t, tn, tx } from '../../i18n';
import { shortDate, weekday } from '../../i18n/dates';
import { addDays, parseISODate } from '../../services/dates';
import { haptics } from '../../services/haptics';
import { useReduceMotion } from '../motion';
import { Pressable } from '../Pressable';
import { TravelButton } from '../TravelUI';
import { tone } from './tone';

/** Yanıttaki yeri bir gezinin gününe ekler. Sohbet sayfası zaten bir pencere: burada ikinci pencere açılmaz, kart aşağıdan kayar. */
export function TripPicker({ place, onClose, onAdded, onCreate }: { place: Place; onClose: () => void; onAdded: (trip: string) => void; onCreate: () => void }) {
  const { trips, registerPlaces, updateTrip } = useDiscovery();
  const { height } = useWindowDimensions();
  const reduce = useReduceMotion();
  const [rise] = useState(() => new Animated.Value(reduce ? 1 : 0));
  useEffect(() => { Animated.spring(rise, { toValue: 1, damping: 20, stiffness: 240, mass: 0.8, useNativeDriver: true }).start(); }, [rise]);
  const mine = trips.filter((trip) => trip.shared?.role !== 'viewer');
  const [open, setOpen] = useState(mine.length === 1 ? mine[0].id : undefined);
  function add(id: string, index: number, title: string) {
    registerPlaces([place]);
    updateTrip(id, (trip) => {
      const days = trip.days.length ? trip.days : [{ placeIds: [], note: '' }];
      if (!days[index] || days[index].placeIds.includes(place.id)) return trip;
      return { ...trip, days: days.map((day, at) => at === index ? { ...day, placeIds: [...day.placeIds, place.id] } : day) };
    });
    haptics.success();
    onAdded(title);
  }
  return <View style={styles.layer} accessibilityViewIsModal>
    <Animated.View style={[styles.scrim, { opacity: rise }]}><Tap accessibilityLabel={t('Kapat')} onPress={onClose} style={styles.fill} /></Animated.View>
    <Animated.View style={[styles.card, { maxHeight: height * 0.7, transform: [{ translateY: rise.interpolate({ inputRange: [0, 1], outputRange: [height * 0.6, 0] }) }] }]}>
      <View style={styles.head}>
        <Text accessibilityRole="header" style={styles.title} numberOfLines={2}>{t('{name} · geziye ekle', { name: tx(place.name) })}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Kapat')} onPress={onClose} style={styles.close}><Ionicons name="close" size={22} color={tone.accent} /></Pressable>
      </View>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.list}>
        {mine.map((trip) => {
          const start = parseISODate(trip.startDate) ?? new Date();
          const days = Math.max(1, trip.days.length);
          return <View key={trip.id} style={styles.trip}>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: open === trip.id }} onPress={() => setOpen(open === trip.id ? undefined : trip.id)} style={styles.tripHead}>
              <View style={[styles.dot, { backgroundColor: trip.color }]}><Ionicons name="airplane" size={15} color="#FFFFFF" /></View>
              <View style={styles.flex}>
                <Text style={styles.name} numberOfLines={1}>{tx(trip.title)}</Text>
                <Text style={styles.meta} numberOfLines={1}>{tn('{place} · {n} gün', days, { place: trip.destination })}</Text>
              </View>
              <Ionicons name={open === trip.id ? 'chevron-up' : 'chevron-down'} size={17} color={tone.accent} />
            </Pressable>
            {open === trip.id ? Array.from({ length: days }, (_, index) => {
              const date = addDays(start, index);
              const added = trip.days[index]?.placeIds.includes(place.id);
              return <Pressable key={index} accessibilityRole="button" accessibilityState={{ disabled: added }} disabled={added} onPress={() => add(trip.id, index, tx(trip.title))} style={styles.day}>
                <Text style={[styles.dayText, added && styles.added]}>{t('{n}. gün · {weekday} {date}', { n: index + 1, weekday: weekday(date), date: shortDate(date) })}</Text>
                <Ionicons name={added ? 'checkmark-circle' : 'add-circle-outline'} size={22} color={added ? tone.muted : tone.accent} />
              </Pressable>;
            }) : null}
          </View>;
        })}
        {mine.length ? null : <Text style={styles.empty}>{t('Henüz gezin yok')}</Text>}
        <TravelButton secondary={mine.length > 0} icon="add" title={t('Yeni gezi oluştur')} onPress={onCreate} />
      </ScrollView>
    </Animated.View>
  </View>;
}

const styles = StyleSheet.create({
  layer: { ...StyleSheet.absoluteFill, justifyContent: 'flex-end', zIndex: 6 },
  scrim: { position: 'absolute', left: 0, right: 0, top: -120, bottom: -120, backgroundColor: '#1C10355C' },
  fill: { flex: 1 },
  flex: { flex: 1, minWidth: 0 },
  card: { margin: 10, paddingTop: 14, borderRadius: 30, borderCurve: 'continuous', backgroundColor: '#FBF9FF', boxShadow: '0px 12px 36px #1C10352E' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingStart: 18, paddingEnd: 10 },
  title: { flex: 1, color: tone.ink, fontSize: 18, lineHeight: 23, fontWeight: '800', letterSpacing: -0.3 },
  close: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: tone.soft },
  list: { gap: 9, padding: 14 },
  trip: { paddingHorizontal: 12, borderRadius: 20, borderCurve: 'continuous', backgroundColor: tone.card, borderWidth: 1, borderColor: tone.line },
  tripHead: { minHeight: 60, flexDirection: 'row', alignItems: 'center', gap: 11 },
  dot: { width: 34, height: 34, borderRadius: 12, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center' },
  name: { color: tone.ink, fontSize: 16, lineHeight: 21, fontWeight: '700' },
  meta: { color: tone.muted, fontSize: 13, lineHeight: 18 },
  day: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: tone.line },
  dayText: { flex: 1, color: tone.ink, fontSize: 15, lineHeight: 20, fontWeight: '600' },
  added: { color: tone.muted },
  empty: { color: tone.muted, fontSize: 15, lineHeight: 21, textAlign: 'center', paddingVertical: 12 },
});
