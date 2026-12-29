import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Platform, Share, StyleSheet, Text, View } from 'react-native';
import { Alert } from '../services/appAlert';
import { Pressable } from '../components/Pressable';
import { TravelButton, TravelIconButton, TravelPanel, travel } from '../components/TravelUI';
import type { GeoPoint } from '../services/geocoding';
import { haptics } from '../services/haptics';
import { distanceMeters } from '../services/mapGeometry';
import { overpassQuery, selectWithCoordinates } from '../services/osmPlaces';
import { formatDistance } from '../i18n/routeUnits';
import { radius, spacing } from '../theme';
import { useHerePoint } from './daylight';
import { toolStyles, ToolChoice } from './ui';

import { t, tLower, tx } from '../i18n';
/** Yol tarifi: uygulama içi haritaya verilir; yoksa (araç başka bir yerde açıldıysa) cihazın haritası açılır. */
function openDirections(point: GeoPoint, label: string, inApp?: (target: { name: string; latitude: number; longitude: number }) => void) {
  if (inApp) { inApp({ name: label, latitude: point.latitude, longitude: point.longitude }); return; }
  const ll = point.latitude + ',' + point.longitude;
  const url = Platform.OS === 'ios' ? 'https://maps.apple.com/?daddr=' + ll + '&q=' + encodeURIComponent(label) : 'https://www.google.com/maps/dir/?api=1&destination=' + ll;
  Linking.openURL(url).catch(() => undefined);
}

/* 7 ─ Yakınımdaki hizmetler (OpenStreetMap) */
const essentials = [
  { id: 'pharmacy', label: 'Eczane', icon: 'medkit-outline', filter: '["amenity"="pharmacy"]' },
  { id: 'hospital', label: 'Hastane', icon: 'medical-outline', filter: '["amenity"~"^(hospital|clinic)$"]' },
  { id: 'atm', label: 'ATM', icon: 'card-outline', filter: '["amenity"~"^(atm|bank)$"]' },
  { id: 'toilets', label: 'Tuvalet', icon: 'man-outline', filter: '["amenity"="toilets"]' },
  { id: 'water', label: 'Su çeşmesi', icon: 'water-outline', filter: '["amenity"="drinking_water"]' },
  { id: 'parking', label: 'Otopark', icon: 'car-outline', filter: '["amenity"="parking"]' },
  { id: 'police', label: 'Polis', icon: 'shield-outline', filter: '["amenity"="police"]' },
  { id: 'fuel', label: 'Benzinlik', icon: 'speedometer-outline', filter: '["amenity"="fuel"]' },
] as const;
type Essential = { id: string; name: string; point: GeoPoint; distance: number; hours?: string; phone?: string };

export function NearbyEssentialsTool({ onDirections }: { onDirections?: (target: { name: string; latitude: number; longitude: number }) => void } = {}) {
  const here = useHerePoint(true);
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
    <View style={toolStyles.chips}>{essentials.map((item) => <ToolChoice key={item.id} icon={item.icon} label={item.label} selected={kind === item.id} onPress={() => setKind(item.id)} />)}</View>
    <Text style={toolStyles.muted}>{t('{place} çevresinde 2,5 km · OpenStreetMap', { place: tx(here.label) })}</Text>
    {kind === 'pharmacy' ? <Text style={toolStyles.muted}>{t('Nöbetçi eczane bilgisi için il eczacı odasının sitesine veya e-Devlet’e bak; buradaki liste tüm eczaneleri gösterir.')}</Text> : null}
    {state === 'loading' ? <ActivityIndicator style={styles.spaced} color={travel.ink} /> : null}
    {state === 'error' ? <Text style={toolStyles.muted}>{t('Yakındaki yerler alınamadı. Tekrar dene.')}</Text> : null}
    {state === 'ready' && !items.length ? <Text style={toolStyles.muted}>{t('2,5 km içinde kayıtlı {type} bulunamadı.', { type: tLower(meta.label) })}</Text> : null}
    {items.map((item) => <Pressable key={item.id} accessibilityRole="button" onPress={() => openDirections(item.point, item.name, onDirections)} style={styles.row}>
      <View style={styles.icon}><Ionicons name={meta.icon} size={18} color={travel.ink} /></View>
      <View style={toolStyles.flex}>
        <Text style={toolStyles.itemTitle} numberOfLines={1}>{tx(item.name)}</Text>
        <Text style={toolStyles.muted} numberOfLines={1}>{formatDistance(item.distance)}{item.hours ? ' · ' + item.hours : ''}</Text>
      </View>
      {item.phone ? <TravelIconButton icon="call-outline" label={t('{name} ara', { name: tx(item.name) })} onPress={() => Linking.openURL('tel:' + item.phone!.replace(/[^\d+]/g, '')).catch(() => undefined)} /> : null}
      <Ionicons name="navigate-outline" size={18} color={travel.ink} />
    </Pressable>)}
  </View>;
}

/* 8 ─ Acil durum kartı */
const emergencyNumbers = [
  { number: '112', label: 'Acil Çağrı Merkezi', detail: 'Ambulans, itfaiye, polis, jandarma — tek numara', icon: 'alert-circle' },
  { number: '155', label: 'Polis İmdat', detail: 'Şehir merkezleri', icon: 'shield' },
  { number: '156', label: 'Jandarma', detail: 'Kırsal alan ve köy yolları', icon: 'shield-half' },
  { number: '177', label: 'Orman yangını', detail: 'Duman veya ateş görürsen', icon: 'flame' },
  { number: '158', label: 'Sahil Güvenlik', detail: 'Denizde acil durum', icon: 'boat' },
  { number: '184', label: 'Sağlık Bakanlığı (SABİM)', detail: 'Sağlık danışma ve şikâyet', icon: 'medical' },
] as const;

export function EmergencyTool() {
  const here = useHerePoint();
  const coords = here.point.latitude.toFixed(5) + ', ' + here.point.longitude.toFixed(5);
  function call(number: string) {
    haptics.medium();
    Alert.alert(t('{number} aransın mı?', { number }), undefined, [
      { text: t('Vazgeç'), style: 'cancel' },
      { text: t('Ara'), style: 'destructive', onPress: () => { Linking.openURL('tel:' + number).catch(() => undefined); } },
    ]);
  }
  return <View style={toolStyles.stack}>
    <TravelPanel style={[toolStyles.card, styles.coordsCard]}>
      <Text style={toolStyles.eyebrow}>{t('KONUMUN (ARAYANA SÖYLE)')}</Text>
      <Text selectable style={styles.coords}>{tx(coords)}</Text>
      <Text style={toolStyles.muted}>{here.live ? t('Canlı konum') : t('Son seçilen bölge — haritada konumunu açınca güncellenir')}</Text>
    </TravelPanel>
    {emergencyNumbers.map((item) => <Pressable key={item.number} accessibilityRole="button" accessibilityLabel={t('{name}, {number} ara', { name: t(item.label), number: item.number })}
      onPress={() => call(item.number)} style={styles.emergency}>
      <View style={[styles.badge, item.number === '112' && styles.emergencyPrimary]}><Ionicons name={item.icon} size={18} color={item.number === '112' ? travel.inverse : travel.ink} /></View>
      <View style={toolStyles.flex}><Text style={toolStyles.itemTitle}>{tx(item.label)}</Text><Text style={toolStyles.muted}>{tx(item.detail)}</Text></View>
      <Text style={[styles.number, item.number === '112' && styles.emergencyNumber]}>{tx(item.number)}</Text>
    </Pressable>)}
    <Text style={toolStyles.muted}>{t('Acil numaralar ücretsizdir; kontörün bitmiş olsa da aranabilir. Avrupa Birliği ülkelerinde de acil numara 112’dir.')}</Text>
  </View>;
}

/* 9 ─ Konumumu paylaş */
export function ShareLocationTool() {
  const here = useHerePoint();
  const [note, setNote] = useState<'here' | 'safe' | 'meet'>('here');
  const { latitude, longitude } = here.point;
  const messages = { here: 'Şu an buradayım', safe: 'Güvendeyim, buradayım', meet: 'Burada buluşalım' } as const;
  const text = t(messages[note]) + ' 📍\n' + t('Apple Haritalar') + ': https://maps.apple.com/?ll=' + latitude.toFixed(5) + ',' + longitude.toFixed(5)
    + '\nGoogle Maps: https://maps.google.com/?q=' + latitude.toFixed(5) + ',' + longitude.toFixed(5);
  return <View style={toolStyles.stack}>
    <View style={toolStyles.chips}>
      <ToolChoice label={t('Buradayım')} selected={note === 'here'} onPress={() => setNote('here')} />
      <ToolChoice label={t('Güvendeyim')} selected={note === 'safe'} onPress={() => setNote('safe')} />
      <ToolChoice label={t('Burada buluşalım')} selected={note === 'meet'} onPress={() => setNote('meet')} />
    </View>
    <TravelPanel style={toolStyles.card}><Text selectable style={styles.preview}>{tx(text)}</Text></TravelPanel>
    <TravelButton title={t('Paylaş (WhatsApp, Mesajlar…)')} icon="share-outline" onPress={() => { haptics.light(); void Share.share({ message: text }); }} />
    <Text style={toolStyles.muted}>{here.live ? t('Canlı konumun paylaşılır.') : t('Canlı konum yok: haritada “Konumuma git”e dokunup tekrar aç, ya da seçili bölge paylaşılır.')} {t('Konum yalnızca seçtiğin kişiye gider.')}</Text>
  </View>;
}

const styles = StyleSheet.create({
  spaced: { marginTop: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xs, minHeight: 52 },
  icon: { backgroundColor: travel.subtle, width: 36, height: 36, borderRadius: radius.sm, alignItems: 'center', justifyContent: 'center' },
  coordsCard: { alignItems: 'flex-start' },
  coords: { fontSize: 24, fontWeight: '800', color: travel.ink, fontVariant: ['tabular-nums'] },
  emergency: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 60, paddingVertical: spacing.xs, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: travel.line },
  emergencyPrimary: { backgroundColor: '#A52323' },
  emergencyNumber: { color: '#A52323' },
  badge: { backgroundColor: travel.subtle, width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  number: { color: travel.ink, fontSize: 24, fontWeight: '800', fontVariant: ['tabular-nums'] },
  preview: { fontSize: 15, lineHeight: 21, color: travel.ink },
});
