import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Platform, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { ActionButton, Choice, GlassCard, IconButton, ui } from '../components/ScreenKit';
import type { GeoPoint } from '../services/geocoding';
import { haptics } from '../services/haptics';
import { distanceMeters } from '../services/mapGeometry';
import { overpassQuery, selectWithCoordinates } from '../services/osmPlaces';
import { formatDistance } from '../services/routing';
import { colors, radius, spacing } from '../theme';
import { useHerePoint } from './daylight';
import { toolStyles } from './ui';

/** Yol tarifi: uygulama içi haritaya verilir; yoksa (araç başka bir yerde açıldıysa) cihazın haritası açılır. */
function openDirections(point: GeoPoint, label: string, inApp?: (target: { name: string; latitude: number; longitude: number }) => void) {
  if (inApp) { inApp({ name: label, latitude: point.latitude, longitude: point.longitude }); return; }
  const ll = point.latitude + ',' + point.longitude;
  const url = Platform.OS === 'ios' ? 'https://maps.apple.com/?daddr=' + ll + '&q=' + encodeURIComponent(label) : 'https://www.google.com/maps/dir/?api=1&destination=' + ll;
  Linking.openURL(url).catch(() => undefined);
}

/* 7 ─ Yakınımdaki hizmetler (OpenStreetMap) */
const essentials = [
  { id: 'pharmacy', label: 'Eczane', icon: 'medkit-outline', filter: '["amenity"="pharmacy"]', color: '#16A34A' },
  { id: 'hospital', label: 'Hastane', icon: 'medical-outline', filter: '["amenity"~"^(hospital|clinic)$"]', color: '#DC2626' },
  { id: 'atm', label: 'ATM', icon: 'card-outline', filter: '["amenity"~"^(atm|bank)$"]', color: '#2F5FD0' },
  { id: 'toilets', label: 'Tuvalet', icon: 'man-outline', filter: '["amenity"="toilets"]', color: '#4B5563' },
  { id: 'water', label: 'Su çeşmesi', icon: 'water-outline', filter: '["amenity"="drinking_water"]', color: '#0EA5E9' },
  { id: 'parking', label: 'Otopark', icon: 'car-outline', filter: '["amenity"="parking"]', color: '#6B7280' },
  { id: 'police', label: 'Polis', icon: 'shield-outline', filter: '["amenity"="police"]', color: '#1E3A8A' },
  { id: 'fuel', label: 'Benzinlik', icon: 'speedometer-outline', filter: '["amenity"="fuel"]', color: '#F27A1A' },
] as const;
type Essential = { id: string; name: string; point: GeoPoint; distance: number; hours?: string; phone?: string };

export function NearbyEssentialsTool({ onDirections }: { onDirections?: (target: { name: string; latitude: number; longitude: number }) => void } = {}) {
  const here = useHerePoint();
  const [kind, setKind] = useState<typeof essentials[number]['id']>('pharmacy');
  const [items, setItems] = useState<Essential[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const meta = essentials.find((item) => item.id === kind)!;
  useEffect(() => {
    const controller = new AbortController();
    setState('loading');
    const { latitude, longitude } = here.point;
    const query = '[out:json][timeout:15];' + selectWithCoordinates('nwr' + meta.filter + '(around:2500,' + latitude.toFixed(5) + ',' + longitude.toFixed(5) + ');', 60);
    overpassQuery(query, controller.signal, 16_000).then((body) => {
      const found = (body.elements ?? []).flatMap((element): Essential[] => {
        const lat = element.lat ?? element.center?.lat;
        const lon = element.lon ?? element.center?.lon;
        if (typeof lat !== 'number' || typeof lon !== 'number') return [];
        const tags = element.tags ?? {};
        const point = { latitude: lat, longitude: lon };
        return [{ id: element.type + element.id, name: tags.name || tags.brand || tags.operator || meta.label, point, distance: distanceMeters(here.point, point), hours: tags.opening_hours, phone: tags.phone || tags['contact:phone'] }];
      }).sort((a, b) => a.distance - b.distance).slice(0, 25);
      setItems(found);
      setState('ready');
    }).catch(() => { if (!controller.signal.aborted) setState('error'); });
    return () => controller.abort();
  }, [kind, here.point.latitude, here.point.longitude]); // eslint-disable-line react-hooks/exhaustive-deps

  return <View style={toolStyles.stack}>
    <View style={toolStyles.chips}>{essentials.map((item) => <Choice key={item.id} icon={item.icon} label={item.label} selected={kind === item.id} onPress={() => setKind(item.id)} />)}</View>
    <Text style={ui.muted}>{here.label} çevresinde 2,5 km · OpenStreetMap</Text>
    {kind === 'pharmacy' ? <Text style={ui.muted}>Nöbetçi eczane bilgisi için il eczacı odasının sitesine veya e-Devlet’e bak; buradaki liste tüm eczaneleri gösterir.</Text> : null}
    {state === 'loading' ? <ActivityIndicator style={styles.spaced} color={colors.green} /> : null}
    {state === 'error' ? <Text style={ui.muted}>Yakındaki yerler alınamadı. Tekrar dene.</Text> : null}
    {state === 'ready' && !items.length ? <Text style={ui.muted}>2,5 km içinde kayıtlı {meta.label.toLocaleLowerCase('tr-TR')} bulunamadı.</Text> : null}
    {items.map((item) => <Pressable key={item.id} accessibilityRole="button" onPress={() => openDirections(item.point, item.name, onDirections)} style={styles.row}>
      <View style={[styles.icon, { backgroundColor: meta.color + '1C' }]}><Ionicons name={meta.icon} size={18} color={meta.color} /></View>
      <View style={ui.flex}>
        <Text style={ui.itemTitle} numberOfLines={1}>{item.name}</Text>
        <Text style={ui.muted} numberOfLines={1}>{formatDistance(item.distance)}{item.hours ? ' · ' + item.hours : ''}</Text>
      </View>
      {item.phone ? <IconButton icon="call-outline" label={item.name + ' ara'} onPress={() => Linking.openURL('tel:' + item.phone!.replace(/[^\d+]/g, '')).catch(() => undefined)} /> : null}
      <Ionicons name="navigate-outline" size={18} color={colors.green} />
    </Pressable>)}
  </View>;
}

/* 8 ─ Acil durum kartı */
const emergencyNumbers = [
  { number: '112', label: 'Acil Çağrı Merkezi', detail: 'Ambulans, itfaiye, polis, jandarma — tek numara', color: '#DC2626', icon: 'alert-circle' },
  { number: '155', label: 'Polis İmdat', detail: 'Şehir merkezleri', color: '#1E3A8A', icon: 'shield' },
  { number: '156', label: 'Jandarma', detail: 'Kırsal alan ve köy yolları', color: '#166534', icon: 'shield-half' },
  { number: '177', label: 'Orman yangını', detail: 'Duman veya ateş görürsen', color: '#EA580C', icon: 'flame' },
  { number: '158', label: 'Sahil Güvenlik', detail: 'Denizde acil durum', color: '#0369A1', icon: 'boat' },
  { number: '184', label: 'Sağlık Bakanlığı (SABİM)', detail: 'Sağlık danışma ve şikâyet', color: '#0F766E', icon: 'medical' },
] as const;

export function EmergencyTool() {
  const here = useHerePoint();
  const coords = here.point.latitude.toFixed(5) + ', ' + here.point.longitude.toFixed(5);
  function call(number: string) {
    haptics.medium();
    Alert.alert(number + ' aransın mı?', undefined, [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Ara', style: 'destructive', onPress: () => { Linking.openURL('tel:' + number).catch(() => undefined); } },
    ]);
  }
  return <View style={toolStyles.stack}>
    <GlassCard style={[toolStyles.card, styles.coordsCard]}>
      <Text style={toolStyles.eyebrow}>KONUMUN (ARAYANA SÖYLE)</Text>
      <Text selectable style={styles.coords}>{coords}</Text>
      <Text style={ui.muted}>{here.live ? 'Canlı konum' : 'Son seçilen bölge — haritada konumunu açınca güncellenir'}</Text>
    </GlassCard>
    {emergencyNumbers.map((item) => <Pressable key={item.number} accessibilityRole="button" accessibilityLabel={item.label + ', ' + item.number + ' ara'}
      onPress={() => call(item.number)} style={styles.emergency}>
      <View style={[styles.badge, { backgroundColor: item.color }]}><Ionicons name={item.icon} size={18} color={colors.onDark} /></View>
      <View style={ui.flex}><Text style={ui.itemTitle}>{item.label}</Text><Text style={ui.muted}>{item.detail}</Text></View>
      <Text style={[styles.number, { color: item.color }]}>{item.number}</Text>
    </Pressable>)}
    <Text style={ui.muted}>Acil numaralar ücretsizdir; kontörün bitmiş olsa da aranabilir. Avrupa Birliği ülkelerinde de acil numara 112’dir.</Text>
  </View>;
}

/* 9 ─ Konumumu paylaş */
export function ShareLocationTool() {
  const here = useHerePoint();
  const [note, setNote] = useState<'here' | 'safe' | 'meet'>('here');
  const { latitude, longitude } = here.point;
  const messages = { here: 'Şu an buradayım', safe: 'Güvendeyim, buradayım', meet: 'Burada buluşalım' } as const;
  const text = messages[note] + ' 📍\nApple Haritalar: https://maps.apple.com/?ll=' + latitude.toFixed(5) + ',' + longitude.toFixed(5)
    + '\nGoogle Maps: https://maps.google.com/?q=' + latitude.toFixed(5) + ',' + longitude.toFixed(5);
  return <View style={toolStyles.stack}>
    <View style={toolStyles.chips}>
      <Choice label="Buradayım" selected={note === 'here'} onPress={() => setNote('here')} />
      <Choice label="Güvendeyim" selected={note === 'safe'} onPress={() => setNote('safe')} />
      <Choice label="Burada buluşalım" selected={note === 'meet'} onPress={() => setNote('meet')} />
    </View>
    <GlassCard style={toolStyles.card}><Text selectable style={styles.preview}>{text}</Text></GlassCard>
    <ActionButton title="Paylaş (WhatsApp, Mesajlar…)" icon="share-outline" onPress={() => { haptics.light(); void Share.share({ message: text }); }} />
    <Text style={ui.muted}>{here.live ? 'Canlı konumun paylaşılır.' : 'Canlı konum yok: haritada “Konumuma git”e dokunup tekrar aç, ya da seçili bölge paylaşılır.'} Konum yalnızca seçtiğin kişiye gider.</Text>
  </View>;
}

const styles = StyleSheet.create({
  spaced: { marginTop: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xs, minHeight: 52 },
  icon: { width: 36, height: 36, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  coordsCard: { alignItems: 'flex-start' },
  coords: { fontSize: 24, fontWeight: '800', color: colors.ink, fontVariant: ['tabular-nums'] },
  emergency: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 60, paddingVertical: spacing.xs, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
  badge: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  number: { fontSize: 24, fontWeight: '800', fontVariant: ['tabular-nums'] },
  preview: { fontSize: 15, lineHeight: 21, color: colors.ink },
});
