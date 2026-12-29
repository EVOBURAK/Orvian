import { Ionicons } from '@react-native-vector-icons/ionicons';
import { Accuracy, getForegroundPermissionsAsync } from 'expo-location';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Pressable } from '../components/Pressable';
import { travel } from '../components/TravelUI';
import type { IconName } from '../icons';
import { t, tx } from '../i18n';
import { formatDuration } from '../i18n/routeUnits';
import { getLastLocation, reportLocation, subscribeLocation } from '../services/currentLocation';
import { currentPosition, lastKnownPosition } from '../services/deviceLocation';
import { haptics } from '../services/haptics';
import { prepareNames, spotArea, type Spot } from '../services/placeNames';
import { hereSpot } from '../services/travelAssistant';

/** Tablo süresi rota ekranındakinden en çok %10–18 sapar (routing/table.ts): uzun yolda 10, orta yolda 5 dakikaya yuvarlanır. */
export function aboutTime(seconds: number) {
  const minutes = seconds / 60;
  const step = minutes >= 90 ? 10 : minutes >= 25 ? 5 : 1;
  return '≈ ' + formatDuration(Math.max(1, Math.round(minutes / step) * step) * 60);
}

/** Ad dizini (16 bin yer) sayfa açılırken küçük dilimlerle hazırlanır; yer seçici ilk harfte takılmasın. */
export function useSpotNames() {
  useEffect(() => {
    const controller = new AbortController();
    prepareNames(controller.signal).catch(() => undefined);
    return () => controller.abort();
  }, []);
}

/** Konum bu kadar beklenir; gelmezse araç Keşfet'teki bölgeyle başlar. */
const LOCATE_MS = 4_000;
/** Yol süresi için yarım saatlik konum yeterince yeni. */
const RECENT_MS = 30 * 60_000;

/**
 * Bulunduğun yer. Konum izni zaten varsa ama konum henüz bilinmiyorsa sessizce alınır (izin penceresi açılmaz).
 * `locating`: sonuç birazdan gelebilir; hesap o ana kadar bekletilirse aynı iş iki kez yapılmaz.
 */
export function useHere() {
  const [here, setHere] = useState(hereSpot);
  const [locating, setLocating] = useState(!here);
  useEffect(() => {
    if (getLastLocation()) return undefined;
    let active = true;
    const stop = subscribeLocation(() => {
      const spot = hereSpot();
      if (spot) setHere((current) => current ?? spot);
      if (getLastLocation()) setLocating(false);
    });
    const timer = setTimeout(() => setLocating(false), LOCATE_MS);
    void (async () => {
      const { granted } = await getForegroundPermissionsAsync();
      if (!active) return;
      if (!granted) { setLocating(false); return; }
      const { coords, timestamp } = await lastKnownPosition({ maxAge: RECENT_MS }) ?? await currentPosition({ accuracy: Accuracy.Balanced });
      reportLocation({ latitude: coords.latitude, longitude: coords.longitude, accuracy: coords.accuracy ?? undefined, at: timestamp });
    })().catch(() => { if (active) setLocating(false); });
    return () => { active = false; stop(); clearTimeout(timer); };
  }, []);
  return { here, locating: locating && !here };
}

/** Seçili yeri gösteren, dokununca altında yer seçici açılan satır. */
export function SpotRow({ spot, placeholder, lead, open, onPress, onRemove }: {
  spot?: Spot; placeholder: string; lead: React.ReactNode; open: boolean; onPress: () => void; onRemove?: () => void;
}) {
  const area = !spot ? '' : spot.kind === 'il' ? t('Türkiye') : spot.key === 'konum' ? spot.province : spotArea(spot);
  return <View style={s.row}>
    <Pressable accessibilityRole="button" accessibilityLabel={spot ? tx(spot.name) + ', ' + area : placeholder} accessibilityState={{ expanded: open }}
      onPress={() => { haptics.selection(); onPress(); }} style={({ pressed }) => [s.main, pressed && s.pressed]}>
      {lead}
      <View style={s.copy}>
        <Text style={[s.name, !spot && s.placeholder]} numberOfLines={1}>{spot ? tx(spot.name) : placeholder}</Text>
        {area ? <Text style={s.area} numberOfLines={1}>{area}</Text> : null}
      </View>
      <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={17} color={travel.muted} />
    </Pressable>
    {onRemove ? <Pressable accessibilityRole="button" accessibilityLabel={t('Kişiyi çıkar')} hitSlop={6}
      onPress={() => { haptics.light(); onRemove(); }} style={({ pressed }) => [s.remove, pressed && s.pressed]}>
      <Ionicons name="close" size={17} color={travel.muted} />
    </Pressable> : null}
  </View>;
}

export function Note({ icon, children }: { icon: IconName; children: string }) {
  return <View style={s.note}>
    <Ionicons name={icon} size={15} color={travel.muted} style={s.noteIcon} />
    <Text style={s.noteText}>{children}</Text>
  </View>;
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  main: { flex: 1, minWidth: 0, minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 6 },
  copy: { flex: 1, minWidth: 0 },
  name: { fontSize: 16, lineHeight: 21, fontWeight: '700', color: travel.ink },
  placeholder: { color: travel.muted, fontWeight: '600' },
  area: { fontSize: 13, lineHeight: 18, color: travel.muted },
  remove: { width: 40, height: 44, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.6 },
  note: { flexDirection: 'row', gap: 7, paddingHorizontal: 4 },
  noteIcon: { marginTop: 1.5 },
  noteText: { flex: 1, fontSize: 13, lineHeight: 18, color: travel.muted },
});
