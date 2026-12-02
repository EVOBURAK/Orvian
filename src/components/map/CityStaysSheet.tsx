import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { getPlaceCoordinates } from '../../data/places';
import type { Place } from '../../data/places';
import { insideProvince } from '../../data/provinceLocation';
import type { IconName } from '../../icons';
import { parseISODate, shortDate } from '../../services/dates';
import type { GeoPoint } from '../../services/geocoding';
import { haptics } from '../../services/haptics';
import { distanceMeters } from '../../services/mapGeometry';
import { catalogLodging, getAreaLodging } from '../../services/mapLayers';
import { formatDistance } from '../../services/routing';
import { bookingSearchUrl } from '../../services/stayRates';
import type { StayRequest } from '../../services/stayRates';
import { Sheet } from '../Sheet';
import { TravelButton, TravelMaterial, travel } from '../TravelUI';

/*
 * ŞEHİRDE OTELLER (3 Aralık 2026). Geziler'de seçilen ilin haritadaki odağından açılır:
 *  - Yalnız oteller (kullanıcı isteği: pansiyon, hostel, apart, kamp listelenmez), il sınırı içinde
 *    (OpenStreetMap tourism=hotel + uygulamadaki otel kataloğu).
 *  - Yıldız süzgeci, sıralama (önerilen / gezi duraklarına yakın / yıldız), her otelde gezi duraklarına uzaklık.
 *  - En çok 3 otel seçip yan yana karşılaştırma; her sütunda en iyi değer vurgulanır.
 *  - Fiyat OpenStreetMap'te yok: "Fiyata bak" Booking.com aramasını gezinin tarihleriyle açar.
 */
type Area = { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number };
type Props = {
  visible: boolean;
  onClose: () => void;
  city: { name: string; plate: number; center: GeoPoint };
  /** Aranacak bölge (haritanın görünen kısmı ya da il merkezi çevresi). */
  area: Area;
  /** Gezinin bu ildeki durakları: otellerin onlara uzaklığı. Boşsa il merkezine uzaklık. */
  stops: Array<{ name: string; point: GeoPoint }>;
  stay: StayRequest;
  onShow: (place: Place) => void;
};

type Kind = 'Tümü' | '5 yıldız' | '4 yıldız' | '3 yıldız' | '1–2 yıldız' | 'Yıldızsız';
const kinds: Kind[] = ['Tümü', '5 yıldız', '4 yıldız', '3 yıldız', '1–2 yıldız', 'Yıldızsız'];
type Sort = 'Önerilen' | 'Yakın' | 'Yıldız';
const sorts: Sort[] = ['Önerilen', 'Yakın', 'Yıldız'];
const NEAR_STOP_M = 1_500;
const MAX_COMPARE = 3;

type Stay = {
  place: Place;
  point: GeoPoint;
  kind: string;
  stars?: number;
  superior: boolean;
  rooms?: number;
  /** Gezi duraklarının ortasına (ya da il merkezine) uzaklık. */
  distance: number;
  nearStops: number;
  website?: string;
  phone?: string;
  wheelchair?: string;
};

function describe(place: Place, anchor: GeoPoint, stops: Props['stops']): Stay | undefined {
  const point = getPlaceCoordinates(place);
  if (!point) return undefined;
  const starText = place.details?.stars;
  const stars = starText ? Number.parseInt(starText, 10) : undefined;
  const rooms = /(\d+) oda/.exec(place.description)?.[1];
  return {
    place, point,
    kind: place.typeLabel ?? 'Konaklama',
    stars: stars && Number.isFinite(stars) ? stars : undefined,
    superior: Boolean(starText?.includes('üstün')),
    rooms: rooms ? Number(rooms) : undefined,
    distance: distanceMeters(anchor, point),
    nearStops: stops.filter((stop) => distanceMeters(stop.point, point) <= NEAR_STOP_M).length,
    website: place.details?.website,
    phone: place.details?.phone,
    wheelchair: place.details?.wheelchair,
  };
}

/** Yıldız sınıfı (süzgeç çipleri). */
function kindOf(stay: Stay): Kind {
  if (!stay.stars) return 'Yıldızsız';
  if (stay.stars >= 5) return '5 yıldız';
  if (stay.stars === 4) return '4 yıldız';
  if (stay.stars === 3) return '3 yıldız';
  return '1–2 yıldız';
}

/** Önerilen sıra: yıldız, gezi duraklarına yakınlık ve bilgisi eksiksiz olan önde. */
function recommended(stay: Stay) {
  return (stay.stars ?? 2.5) * 2 + stay.nearStops * 1.5 + (stay.website ? 1 : 0) + (stay.kind === 'Otel' ? 0.5 : 0)
    - Math.min(20, stay.distance / 1000) * 0.6;
}

function openLink(url: string) {
  void Linking.openURL(url).catch(() => Alert.alert('Sayfa açılamadı', 'Bağlantıyı kontrol edip tekrar deneyebilirsin.'));
}

export function CityStaysSheet({ visible, onClose, ...props }: Props) {
  // Başlık sabit: Sheet başlık değişince içeriği yeniden kuruyor, seçimler kayboluyordu.
  return <Sheet appearance="minimal" visible={visible} onClose={onClose} swipeToClose title={props.city.name + ' · Oteller'}>
    {visible ? <StaysContent key={props.city.plate + ':' + props.area.latitude.toFixed(2) + ':' + props.area.longitude.toFixed(2)} {...props} /> : null}
  </Sheet>;
}

function StaysContent({ city, area, stops, stay, onShow }: Omit<Props, 'visible' | 'onClose'>) {
  const [comparing, onCompare] = useState(false);
  const [places, setPlaces] = useState<Place[]>(() => catalogLodging(area));
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [retry, setRetry] = useState(0);
  const [kind, setKind] = useState<Kind>('Tümü');
  const [sort, setSort] = useState<Sort>('Önerilen');
  const [limit, setLimit] = useState(15);
  const [picked, setPicked] = useState<string[]>([]);

  useEffect(() => {
    const request = new AbortController();
    setStatus('loading');
    getAreaLodging(area, city.name, request.signal, (partial) => { if (!request.signal.aborted) setPlaces(partial); })
      .then((found) => { if (!request.signal.aborted) { setPlaces(found); setStatus('ready'); } })
      .catch(() => { if (!request.signal.aborted) setStatus('error'); });
    return () => request.abort();
  }, [area, city.name, retry]);

  // Uzaklıklar gezi duraklarının ortasına; durak yoksa il merkezine.
  const anchor = useMemo<GeoPoint>(() => stops.length ? {
    latitude: stops.reduce((sum, stop) => sum + stop.point.latitude, 0) / stops.length,
    longitude: stops.reduce((sum, stop) => sum + stop.point.longitude, 0) / stops.length,
  } : city.center, [stops, city.center]);
  const anchorLabel = stops.length ? 'gezi duraklarına' : 'il merkezine';

  const all = useMemo(() => places.flatMap((place) => {
    const item = describe(place, anchor, stops);
    return item && item.kind === 'Otel' && insideProvince(item.point, city.plate) ? [item] : [];
  }), [places, anchor, stops, city.plate]);
  const counts = useMemo(() => {
    const result = new Map<Kind, number>([['Tümü', all.length]]);
    for (const item of all) result.set(kindOf(item), (result.get(kindOf(item)) ?? 0) + 1);
    return result;
  }, [all]);
  const listed = useMemo(() => all.filter((item) => kind === 'Tümü' || kindOf(item) === kind).sort((a, b) =>
    sort === 'Yakın' ? a.distance - b.distance
      : sort === 'Yıldız' ? (b.stars ?? 0) - (a.stars ?? 0) || a.distance - b.distance
        : recommended(b) - recommended(a)), [all, kind, sort]);
  const chosen = picked.flatMap((id) => { const item = all.find((value) => value.place.id === id); return item ? [item] : []; });

  function toggle(id: string) {
    haptics.selection();
    setPicked((list) => list.includes(id) ? list.filter((value) => value !== id)
      : list.length >= MAX_COMPARE ? [...list.slice(1), id] : [...list, id]);
  }

  const checkin = parseISODate(stay.checkin);
  const checkout = parseISODate(stay.checkout);
  const dates = checkin && checkout ? shortDate(checkin) + ' – ' + shortDate(checkout) + ' · ' + stay.adults + ' kişi' : '';
  const priceUrl = (item: Stay) => bookingSearchUrl(item.place.name + ', ' + city.name, stay);

  if (comparing && chosen.length >= 2) return <CompareView items={chosen} anchorLabel={anchorLabel} dates={dates} onBack={() => { haptics.selection(); onCompare(false); }}
    onShow={onShow} onPrice={(item) => openLink(priceUrl(item))} onRemove={(id) => {
      const next = picked.filter((value) => value !== id);
      setPicked(next);
      if (next.length < 2) onCompare(false);
    }} />;

  return <View style={styles.content}>
    <Text style={styles.lead}>
      {area.latitudeDelta > 0.6 ? city.name + ' genelindeki oteller. Bir ilçeye odaklanmak için haritada oraya yaklaşıp yeniden aç.'
        : 'Haritada görünen bölgedeki oteller (yalnız ' + city.name + ' sınırları içi). İlin tamamı için haritada uzaklaşıp yeniden aç.'}
    </Text>

    <View style={styles.chips}>
      {kinds.filter((value) => value === 'Tümü' || counts.get(value)).map((value) => {
        const selected = value === kind;
        return <Pressable key={value} accessibilityRole="button" accessibilityState={{ selected }} onPress={() => { haptics.selection(); setKind(value); setLimit(15); }}
          style={({ pressed }) => [styles.chip, selected && styles.chipSelected, pressed && styles.pressed]}>
          <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{value + ' ' + (counts.get(value) ?? 0)}</Text>
        </Pressable>;
      })}
    </View>
    <View style={styles.segment} accessibilityRole="tablist">
      <TravelMaterial radius={22} />
      {sorts.map((value) => {
        const selected = value === sort;
        return <Pressable key={value} accessibilityRole="tab" accessibilityState={{ selected }} onPress={() => { haptics.selection(); setSort(value); }}
          style={({ pressed }) => [styles.segmentItem, selected && styles.segmentSelected, pressed && styles.pressed]}>
          <Text style={[styles.segmentText, selected && styles.segmentTextSelected]}>{value}</Text>
        </Pressable>;
      })}
    </View>

    {/* Çubuk hep yerinde: ilk seçimde listenin kayıp dokunulan satırın yer değiştirmesi önlenir. */}
    <View style={styles.compareBar}>
      <Text style={styles.compareText} numberOfLines={2}>{!picked.length ? 'Karşılaştırmak için en çok 3 otel seç'
        : picked.length + ' otel seçildi' + (picked.length < 2 ? ' · bir tane daha seç' : '')}</Text>
      <TravelButton title="Karşılaştır" icon="git-compare-outline" disabled={picked.length < 2} onPress={() => { haptics.light(); onCompare(true); }} />
    </View>

    {status === 'loading' && !all.length ? <View style={styles.state}><ActivityIndicator color={travel.pine} /><Text style={styles.stateText}>Oteller aranıyor…</Text></View> : null}
    {status === 'error' && !all.length ? <View style={styles.state}>
      <Text style={styles.stateText}>Otel listesine ulaşılamadı.</Text>
      <TravelButton title="Tekrar dene" icon="refresh" secondary onPress={() => setRetry((value) => value + 1)} />
    </View> : null}
    {status === 'ready' && !all.length ? <Text style={styles.stateText}>Bu bölgede kayıtlı otel bulunamadı. Haritada şehir merkezine yaklaşıp yeniden dene.</Text> : null}

    <View style={styles.list}>
      {listed.slice(0, limit).map((item, index) => {
        const selected = picked.includes(item.place.id);
        return <View key={item.place.id} style={[styles.row, index > 0 && styles.divided]}>
          <Pressable accessibilityRole="button" accessibilityLabel={item.place.name + ', haritada göster'} onPress={() => { haptics.selection(); onShow(item.place); }}
            style={({ pressed }) => [styles.rowMain, pressed && styles.pressed]}>
            <View style={styles.rowIcon}><Ionicons name={(item.place.icon ?? 'bed-outline') as IconName} size={20} color={travel.pine} /></View>
            <View style={styles.flex}>
              <Text style={styles.rowTitle} numberOfLines={2}>{item.place.name}</Text>
              <Text style={styles.rowMeta} numberOfLines={2}>{[item.kind, item.stars ? '★'.repeat(Math.min(5, item.stars)) + (item.superior ? '+' : '') : undefined,
                formatDistance(item.distance) + ' ' + anchorLabel].filter(Boolean).join(' · ')}</Text>
              {stops.length && item.nearStops ? <Text style={styles.rowNear}>{item.nearStops + ' gezi durağı 1,5 km içinde'}</Text> : null}
            </View>
          </Pressable>
          <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: selected }} accessibilityLabel={item.place.name + ', karşılaştırmaya ekle'}
            onPress={() => toggle(item.place.id)} hitSlop={6} style={({ pressed }) => [styles.check, pressed && styles.pressed]}>
            <Ionicons name={selected ? 'checkmark-circle' : 'ellipse-outline'} size={26} color={selected ? travel.pine : travel.faint} />
          </Pressable>
        </View>;
      })}
    </View>
    {listed.length > limit ? <TravelButton title={'Daha fazla göster (' + (listed.length - limit) + ')'} secondary onPress={() => setLimit((value) => value + 15)} /> : null}
    {status === 'loading' && all.length ? <Text style={styles.hint}>Liste güncelleniyor…</Text> : null}
    <Text style={styles.credit}>Otel verisi: © OpenStreetMap katkıcıları. Fiyatlar Booking.com'da{dates ? ' gezi tarihlerinle (' + dates + ')' : ''} açılır.</Text>
  </View>;
}

function CompareView({ items, anchorLabel, dates, onBack, onShow, onPrice, onRemove }: {
  items: Stay[]; anchorLabel: string; dates: string; onBack: () => void;
  onShow: (place: Place) => void; onPrice: (item: Stay) => void; onRemove: (id: string) => void;
}) {
  // Her satırda en iyi değer (en yakın, en çok yıldız/oda/durak) mor ve kalın.
  const best = {
    distance: Math.min(...items.map((item) => item.distance)),
    stars: Math.max(...items.map((item) => item.stars ?? 0)),
    nearStops: Math.max(...items.map((item) => item.nearStops)),
    rooms: Math.max(...items.map((item) => item.rooms ?? 0)),
  };
  const rows: Array<{ label: string; value: (item: Stay) => string; win?: (item: Stay) => boolean }> = [
    { label: 'Yıldız', value: (item) => item.stars ? '★'.repeat(Math.min(5, item.stars)) + (item.superior ? '+' : '') : 'Belirtilmemiş',
      win: (item) => Boolean(item.stars) && item.stars === best.stars },
    { label: 'Uzaklık (' + anchorLabel + ')', value: (item) => formatDistance(item.distance), win: (item) => item.distance === best.distance },
    { label: 'Yakındaki gezi durağı', value: (item) => String(item.nearStops), win: (item) => best.nearStops > 0 && item.nearStops === best.nearStops },
    { label: 'Oda sayısı', value: (item) => item.rooms ? String(item.rooms) : '—', win: (item) => Boolean(item.rooms) && item.rooms === best.rooms },
    { label: 'Web sitesi', value: (item) => item.website ? 'Var' : '—' },
    { label: 'Telefon', value: (item) => item.phone ? 'Var' : '—' },
    { label: 'Erişilebilirlik', value: (item) => item.wheelchair === 'yes' ? 'Uygun' : item.wheelchair === 'limited' ? 'Kısmen' : item.wheelchair === 'no' ? 'Uygun değil' : '—' },
  ];
  return <View style={styles.content}>
    <Pressable accessibilityRole="button" accessibilityLabel="Listeye dön" onPress={onBack} hitSlop={6}
      style={({ pressed }) => [styles.back, pressed && styles.pressed]}>
      <Ionicons name="chevron-back" size={18} color={travel.pine} />
      <Text style={styles.backText}>Listeye dön</Text>
    </Pressable>
    <View style={styles.columns}>
      {items.map((item) => <View key={item.place.id} style={styles.column}>
        <TravelMaterial radius={22} />
        <View style={styles.columnHead}>
          <Text style={styles.columnTitle} numberOfLines={3} textBreakStrategy="balanced" android_hyphenationFrequency="normal">{item.place.name}</Text>
          <Pressable accessibilityRole="button" accessibilityLabel={item.place.name + ', karşılaştırmadan çıkar'} hitSlop={8} onPress={() => { haptics.selection(); onRemove(item.place.id); }}>
            <Ionicons name="close-circle" size={20} color={travel.faint} />
          </Pressable>
        </View>
        {rows.map((row) => {
          const win = row.win?.(item) && items.length > 1;
          return <View key={row.label} style={styles.cell}>
            <Text style={styles.cellLabel} numberOfLines={2}>{row.label}</Text>
            <Text style={[styles.cellValue, win && styles.cellWin]} numberOfLines={2}>{row.value(item)}</Text>
          </View>;
        })}
        <View style={styles.columnActions}>
          <Pressable accessibilityRole="button" accessibilityLabel={item.place.name + ', Booking.com fiyatları'} onPress={() => { haptics.light(); onPrice(item); }}
            style={({ pressed }) => [styles.columnButton, styles.columnPrimary, pressed && styles.pressed]}>
            <Ionicons name="pricetag-outline" size={15} color={travel.inverse} />
            <Text style={[styles.columnButtonText, { color: travel.inverse }]}>Fiyata bak</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={item.place.name + ', haritada göster'} onPress={() => { haptics.selection(); onShow(item.place); }}
            style={({ pressed }) => [styles.columnButton, pressed && styles.pressed]}>
            <Ionicons name="map-outline" size={15} color={travel.pine} />
            <Text style={styles.columnButtonText}>Haritada</Text>
          </Pressable>
          {item.website ? <Pressable accessibilityRole="link" accessibilityLabel={item.place.name + ', web sitesi'} onPress={() => openLink(item.website!)}
            style={({ pressed }) => [styles.columnButton, pressed && styles.pressed]}>
            <Ionicons name="globe-outline" size={15} color={travel.pine} />
            <Text style={styles.columnButtonText}>Web sitesi</Text>
          </Pressable> : null}
        </View>
      </View>)}
    </View>
    <Text style={styles.credit}>{'Mor değerler o satırdaki en iyisi. Fiyat ve müsaitlik Booking.com\'da' + (dates ? ' (' + dates + ')' : '') + ' görünür.'}</Text>
  </View>;
}

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.7 },
  content: { gap: 14, paddingHorizontal: 18, paddingTop: 4 },
  lead: { color: travel.muted, fontSize: 14, lineHeight: 20 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { minHeight: 36, paddingHorizontal: 14, borderRadius: 18, justifyContent: 'center', backgroundColor: travel.surface,
    borderWidth: StyleSheet.hairlineWidth, borderColor: travel.line },
  chipSelected: { backgroundColor: travel.pine, borderColor: travel.pine },
  chipText: { color: travel.ink, fontSize: 14, fontWeight: '600' },
  chipTextSelected: { color: travel.inverse },
  segment: { flexDirection: 'row', padding: 4, borderRadius: 22, gap: 4 },
  segmentItem: { flex: 1, minHeight: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  segmentSelected: { backgroundColor: travel.mint },
  segmentText: { color: travel.muted, fontSize: 14, fontWeight: '600' },
  segmentTextSelected: { color: travel.pine, fontWeight: '700' },
  compareBar: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, paddingLeft: 14, borderRadius: 22, backgroundColor: travel.mint },
  compareText: { flex: 1, color: travel.pine, fontSize: 14, fontWeight: '700' },
  hint: { color: travel.faint, fontSize: 13, lineHeight: 18 },
  state: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  stateText: { color: travel.muted, fontSize: 14, lineHeight: 20 },
  list: { borderRadius: 22, backgroundColor: travel.surface, paddingHorizontal: 14, borderWidth: StyleSheet.hairlineWidth, borderColor: travel.line },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  divided: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: travel.line },
  rowMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, minHeight: 60 },
  rowIcon: { width: 38, height: 38, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: travel.subtle },
  rowTitle: { color: travel.ink, fontSize: 16, fontWeight: '700' },
  rowMeta: { color: travel.muted, fontSize: 13, lineHeight: 18, marginTop: 2 },
  rowNear: { color: travel.pine, fontSize: 13, fontWeight: '600', marginTop: 2 },
  check: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  credit: { color: travel.faint, fontSize: 12, lineHeight: 17 },
  back: { alignSelf: 'flex-start', minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, borderRadius: 20,
    backgroundColor: travel.mint },
  backText: { color: travel.pine, fontSize: 14, fontWeight: '700' },
  columns: { flexDirection: 'row', gap: 8 },
  column: { flex: 1, minWidth: 0, padding: 8, gap: 8, borderRadius: 22, overflow: 'hidden' },
  columnHead: { flexDirection: 'row', alignItems: 'flex-start', gap: 2, minHeight: 58 },
  columnTitle: { flex: 1, color: travel.ink, fontSize: 14, lineHeight: 18, fontWeight: '800' },
  cell: { gap: 1, paddingTop: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: travel.line, minHeight: 44 },
  cellLabel: { color: travel.faint, fontSize: 11, lineHeight: 14 },
  cellValue: { color: travel.ink, fontSize: 14, lineHeight: 19, fontWeight: '600' },
  cellWin: { color: travel.pine, fontWeight: '800' },
  columnActions: { gap: 6, marginTop: 4 },
  columnButton: { minHeight: 40, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, borderRadius: 20,
    backgroundColor: travel.mint, paddingHorizontal: 6 },
  columnPrimary: { backgroundColor: travel.pine },
  columnButtonText: { color: travel.pine, fontSize: 13, fontWeight: '700' },
});
