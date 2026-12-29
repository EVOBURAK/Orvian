import { isLittleKnown } from '../../services/littleKnown';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { memo, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { Pressable } from '../Pressable';
import type { Place } from '../../data/places';
import type { GeoPoint } from '../../services/geocoding';
import { haptics } from '../../services/haptics';
import { distanceMeters } from '../../services/mapGeometry';
import { formatDistance } from '../../i18n/routeUnits';
import { PlaceImage } from '../glass/GlassKit';
import { EnterRow } from '../motion';
import { Sheet } from '../Sheet';
import { travel } from '../TravelUI';
import { liquid } from '../liquid';

import { t, tn, tType, tx } from '../../i18n';

/**
 * HARİTA LİSTESİ (16 Aralık 2026): eskiden haritadaki yerler yalnız alttaki tek tek kaydırılan kartlardan görülüyordu.
 * Bu sayfa görünür alandaki BÜTÜN yerleri (otel kipinde otelleri) listeler: arama, sıralama, sayılı süzgeçler, yön ve
 * uzaklık, satırdan kaydetme ve yol tarifi, "Şansıma bir yer". Veri haritadakiyle aynı; yeni istek atılmaz.
 */
export type ListItem = { place: Place; point: GeoPoint };
type Sort = 'near' | 'famous' | 'name';
type Lens = 'all' | 'history' | 'nature' | 'view' | 'hidden' | 'saved' | 'unvisited' | 'walk' | 'stars';

const PAGE = 40;
const WALK_METERS = 1_500;

const sorts: Array<{ value: Sort; label: string; icon: 'navigate-outline' | 'star-outline' | 'text-outline' }> = [
  { value: 'near', label: 'Yakın', icon: 'navigate-outline' },
  { value: 'famous', label: 'Öne çıkan', icon: 'star-outline' },
  { value: 'name', label: 'A–Z', icon: 'text-outline' },
];

/** Aramada Türkçe karakter ve büyük/küçük harf farkını yok say. */
function fold(text: string) {
  return text.toLocaleLowerCase('tr-TR').replace(/ı/g, 'i').normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/** Tanınırlık: UNESCO, Vikipedi dil sayısı, otelde yıldız. */
function fame(place: Place) {
  return (place.details?.unesco ? 60 : 0) + (place.details?.sitelinks ?? 0) + (place.details?.stars ? 10 * parseInt(place.details.stars, 10) : 0)
    + (place.lesserKnown ? -2 : 0);
}

const directions = ['kuzeyde', 'kuzeydoğuda', 'doğuda', 'güneydoğuda', 'güneyde', 'güneybatıda', 'batıda', 'kuzeybatıda'];
/** Başlangıçtan yere pusula yönü (ör. "kuzeydoğuda"). Çok yakın yerlerde yön söylenmez. */
function compass(from: GeoPoint, to: GeoPoint, meters: number) {
  if (meters < 60) return undefined;
  const y = to.latitude - from.latitude;
  const x = (to.longitude - from.longitude) * Math.cos((from.latitude * Math.PI) / 180);
  const degrees = (Math.atan2(x, y) * 180) / Math.PI;
  return directions[Math.round(((degrees + 360) % 360) / 45) % 8];
}

function matches(lens: Lens, place: Place, meters: number, saved: boolean, visited: boolean) {
  switch (lens) {
    case 'history': return place.category === 'Tarih' || place.category === 'Mimari miras';
    case 'nature': return place.category === 'Doğa' || place.category === 'Yürüyüş';
    case 'view': return place.category === 'Manzara';
    case 'hidden': return isLittleKnown(place);
    case 'saved': return saved;
    case 'unvisited': return !visited;
    case 'walk': return meters <= WALK_METERS;
    case 'stars': return Boolean(place.details?.stars);
    default: return true;
  }
}

export function MapPlaceList({ visible, onClose, ...props }: {
  visible: boolean; onClose: () => void; title: string; items: ListItem[]; hotels: boolean;
  origin: GeoPoint; fromUser: boolean; saved: Set<string>; visited: Set<string>;
  onOpen: (place: Place) => void; onSave: (place: Place) => void; onDirections: (place: Place) => void;
}) {
  return <Sheet appearance="minimal" visible={visible} onClose={onClose} swipeToClose
    title={props.hotels ? t('Bu alandaki oteller') : t('Bu alandaki yerler')}>
    {visible ? <ListContent {...props} /> : null}
  </Sheet>;
}

function ListContent({ title, items, hotels, origin, fromUser, saved, visited, onOpen, onSave, onDirections }: {
  title: string; items: ListItem[]; hotels: boolean; origin: GeoPoint; fromUser: boolean; saved: Set<string>; visited: Set<string>;
  onOpen: (place: Place) => void; onSave: (place: Place) => void; onDirections: (place: Place) => void;
}) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<Sort>('near');
  const [lens, setLens] = useState<Lens>('all');
  const [shown, setShown] = useState(PAGE);
  // Satırlar yalnız sayfa ilk açılırken ve süzgeç değişince sırayla süzülerek gelir.
  const [since, setSince] = useState(() => Date.now());
  const lastSurprise = useRef<string | undefined>(undefined);

  // Uzaklık ve yön bir kez hesaplanır (yer listesi değişmedikçe).
  const rows = useMemo(() => items.map((item) => {
    const meters = distanceMeters(origin, item.point);
    // Türün hem Türkçesi hem seçili dildeki adı aranır ("cami" / "mosque").
    const kind = item.place.typeLabel ? item.place.typeLabel + ' ' + tType(item.place.typeLabel) : '';
    return { ...item, meters, side: compass(origin, item.point, meters), key: fold(item.place.name + ' ' + kind + ' ' + item.place.district) };
  }), [items, origin]);

  const lenses = useMemo(() => {
    const base: Array<{ value: Lens; label: string }> = hotels
      ? [{ value: 'all', label: 'Tümü' }, { value: 'stars', label: 'Yıldızlı' }, { value: 'walk', label: 'Yürüme mesafesi' }, { value: 'saved', label: 'Kaydettiklerim' }]
      : [{ value: 'all', label: 'Tümü' }, { value: 'history', label: 'Tarih' }, { value: 'nature', label: 'Doğa' }, { value: 'view', label: 'Manzara' },
        { value: 'hidden', label: 'Saklı köşeler' }, { value: 'walk', label: 'Yürüme mesafesi' }, { value: 'unvisited', label: 'Gitmediklerim' },
        { value: 'saved', label: 'Kaydettiklerim' }];
    // Sayılar her süzgecin yanında; boş süzgeçler gizlenir (seçili olan kalır).
    return base.map((item) => ({ ...item, count: item.value === 'all' ? rows.length
      : rows.filter(({ place, meters }) => matches(item.value, place, meters, saved.has(place.id), visited.has(place.id))).length }))
      .filter((item) => item.value === 'all' || item.count > 0 || item.value === lens);
  }, [hotels, rows, saved, visited, lens]);

  const list = useMemo(() => {
    const needle = fold(query.trim());
    const kept = rows.filter(({ place, meters, key }) => (!needle || key.includes(needle))
      && matches(lens, place, meters, saved.has(place.id), visited.has(place.id)));
    if (sort === 'name') kept.sort((a, b) => a.place.name.localeCompare(b.place.name, 'tr'));
    else if (sort === 'famous') kept.sort((a, b) => fame(b.place) - fame(a.place) || a.meters - b.meters);
    else kept.sort((a, b) => a.meters - b.meters);
    return kept;
  }, [rows, query, lens, sort, saved, visited]);

  const savedCount = rows.filter(({ place }) => saved.has(place.id)).length;
  const visitedCount = rows.filter(({ place }) => visited.has(place.id)).length;

  function chooseLens(value: Lens) {
    haptics.selection();
    setLens(value);
    setShown(PAGE);
    setSince(Date.now());
  }
  function chooseSort(value: Sort) {
    haptics.selection();
    setSort(value);
    setShown(PAGE);
    setSince(Date.now());
  }
  function surprise() {
    // Gidilmemiş yerlerden rastgele biri (aynısı art arda gelmez); hepsine gidildiyse herhangi biri.
    const pool = list.filter(({ place }) => !visited.has(place.id));
    const from = (pool.length ? pool : list).filter(({ place }) => place.id !== lastSurprise.current);
    const pick = from[Math.floor(Math.random() * from.length)] ?? list[0];
    if (!pick) return;
    lastSurprise.current = pick.place.id;
    haptics.success();
    onOpen(pick.place);
  }

  if (!rows.length) return <View style={styles.empty}>
    <Ionicons name={hotels ? 'bed-outline' : 'map-outline'} size={34} color={travel.faint} />
    <Text style={styles.emptyTitle}>{hotels ? t('Bu alanda otel görünmüyor') : t('Bu alanda yer görünmüyor')}</Text>
    <Text style={styles.emptyText}>{t('Haritayı kaydır ya da uzaklaş; liste ekrandaki alana göre dolar.')}</Text>
  </View>;

  return <View style={styles.content}>
    <View style={styles.summary}>
      <Text style={styles.summaryTitle} numberOfLines={1}>{tx(title)}</Text>
      <Text style={styles.summaryText}>{[hotels ? tn('{n} konaklama yeri', rows.length) : tn('{n} yer', rows.length),
        savedCount ? tn('{n} kayıtlı', savedCount) : '', visitedCount ? tn('{n} gidildi', visitedCount) : ''].filter(Boolean).join(' · ')}</Text>
    </View>

    <View style={styles.search}>
      <Ionicons name="search" size={18} color={travel.faint} />
      <TextInput value={query} onChangeText={(value) => { setQuery(value); setShown(PAGE); }} placeholder={t('Listede ara')}
        placeholderTextColor={travel.faint} style={styles.searchInput} autoCorrect={false} returnKeyType="search"
        accessibilityLabel={t('Listede ara')} />
      {query ? <Pressable accessibilityRole="button" accessibilityLabel={t('Aramayı temizle')} hitSlop={10}
        onPress={() => setQuery('')}><Ionicons name="close-circle" size={18} color={travel.faint} /></Pressable> : null}
    </View>

    <View style={styles.sortRow} accessibilityRole="tablist">
      {sorts.map((item) => <Pressable key={item.value} accessibilityRole="tab" accessibilityState={{ selected: sort === item.value }}
        onPress={() => chooseSort(item.value)} style={[styles.sort, sort === item.value && styles.sortOn]}>
        <Ionicons name={item.icon} size={14} color={sort === item.value ? travel.inverse : travel.pine} />
        <Text style={[styles.sortText, sort === item.value && styles.sortTextOn]}>{t(item.label)}</Text>
      </Pressable>)}
      <View style={styles.flex} />
      <Pressable accessibilityRole="button" accessibilityLabel={t('Şansıma bir yer')} accessibilityHint={t('Listeden rastgele bir yeri haritada açar')}
        motion="wobble" onPress={surprise} style={styles.dice}>
        <Ionicons name="shuffle" size={18} color={travel.inverse} />
      </Pressable>
    </View>

    <View style={styles.chips}>
      {lenses.map((item) => <Pressable key={item.value} accessibilityRole="button" accessibilityState={{ selected: lens === item.value }}
        accessibilityLabel={t(item.label) + ', ' + item.count} onPress={() => chooseLens(item.value)}
        style={[styles.chip, lens === item.value && styles.chipOn]}>
        <Text style={[styles.chipText, lens === item.value && styles.chipTextOn]}>{t(item.label)}</Text>
        <Text style={[styles.chipCount, lens === item.value && styles.chipTextOn]}>{item.count}</Text>
      </Pressable>)}
    </View>

    <Text style={styles.hint}>{fromUser ? t('Uzaklıklar senden') : t('Uzaklıklar harita ortasından')}</Text>

    {list.length ? <View style={styles.list}>
      {list.slice(0, shown).map((item, index) => <EnterRow key={item.place.id} index={index} since={since}>
        <Row item={item} divided={index > 0} saved={saved.has(item.place.id)} visited={visited.has(item.place.id)}
          onOpen={onOpen} onSave={onSave} onDirections={onDirections} />
      </EnterRow>)}
    </View> : <Text style={styles.emptyText}>{t('Bu süzgece uyan yer yok.')}</Text>}

    {list.length > shown ? <Pressable accessibilityRole="button" onPress={() => { haptics.selection(); setShown((value) => value + PAGE); }}
      style={styles.more}>
      <Text style={styles.moreText}>{t('Daha fazla göster') + ' (' + (list.length - shown) + ')'}</Text>
      <Ionicons name="chevron-down" size={16} color={travel.pine} />
    </Pressable> : null}
  </View>;
}

const Row = memo(function Row({ item, divided, saved, visited, onOpen, onSave, onDirections }: {
  item: ListItem & { meters: number; side?: string }; divided: boolean; saved: boolean; visited: boolean;
  onOpen: (place: Place) => void; onSave: (place: Place) => void; onDirections: (place: Place) => void;
}) {
  const { place } = item;
  const kind = place.typeLabel ? tType(place.typeLabel) : tx(place.category);
  const where = [formatDistance(item.meters), item.side ? t(item.side) : ''].filter(Boolean).join(' ');
  return <View style={[styles.row, divided && styles.divided]}>
    <Pressable accessibilityRole="button" accessibilityLabel={[place.name, kind, where, saved ? t('Kayıtlı') : '', visited ? t('Ziyaret edildi') : ''].filter(Boolean).join(', ')}
      accessibilityHint={t('Haritada gösterir')} onPress={() => { haptics.selection(); onOpen(place); }} style={styles.rowMain}>
      <PlaceImage place={place} style={styles.photo} iconSize={30} />
      <View style={styles.flex}>
        <Text style={styles.rowTitle} numberOfLines={2}>{tx(place.name)}</Text>
        <Text style={styles.rowMeta} numberOfLines={1}>{[kind, place.district].filter(Boolean).join(' · ')}</Text>
        <View style={styles.rowTags}>
          <Ionicons name="location-outline" size={12} color={travel.pine} />
          <Text style={styles.rowDistance} numberOfLines={1}>{where}</Text>
          {place.details?.stars ? <Text style={styles.stars}>{'★'.repeat(Math.min(5, parseInt(place.details.stars, 10) || 0))}</Text> : null}
          {place.details?.unesco ? <Text style={styles.unesco}>UNESCO</Text> : null}
          {visited ? <Ionicons name="checkmark-circle" size={14} color={travel.accent} /> : null}
        </View>
      </View>
    </Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel={saved ? t('Kayıttan çıkar') : t('Kaydet')} motion="wobble" hitSlop={4}
      onPress={() => { haptics.light(); onSave(place); }} style={styles.action}>
      <Ionicons name={saved ? 'bookmark' : 'bookmark-outline'} size={20} color={travel.pine} />
    </Pressable>
    <Pressable accessibilityRole="button" accessibilityLabel={t('Yol tarifi')} motion="wobble" hitSlop={4}
      onPress={() => { haptics.selection(); onDirections(place); }} style={[styles.action, styles.go]}>
      <Ionicons name="navigate" size={18} color={travel.inverse} />
    </Pressable>
  </View>;
});

const styles = StyleSheet.create({
  flex: { flex: 1, minWidth: 0 },
  content: { gap: 12, paddingTop: 2 },
  summary: { gap: 2 },
  summaryTitle: { color: travel.ink, fontSize: 15, fontWeight: '800' },
  summaryText: { color: travel.muted, fontSize: 13 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingHorizontal: 14, borderRadius: 22,
    backgroundColor: travel.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: travel.line },
  searchInput: { flex: 1, color: travel.ink, fontSize: 16, paddingVertical: 8 },
  sortRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  sort: { flexDirection: 'row', alignItems: 'center', gap: 5, minHeight: 34, paddingHorizontal: 12, ...liquid.quiet, borderRadius: 17 },
  sortOn: { ...liquid.primary },
  sortText: { color: travel.pine, fontSize: 13, fontWeight: '700' },
  sortTextOn: { color: travel.inverse },
  dice: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', ...liquid.primary },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 34, paddingHorizontal: 12, borderRadius: 17,
    ...liquid.quiet },
  chipOn: { ...liquid.primary },
  chipText: { color: travel.ink, fontSize: 13, fontWeight: '600' },
  chipCount: { color: travel.faint, fontSize: 12, fontWeight: '700' },
  chipTextOn: { color: travel.inverse },
  hint: { color: travel.faint, fontSize: 12 },
  list: { borderRadius: 22, backgroundColor: travel.surface, paddingHorizontal: 12, borderWidth: StyleSheet.hairlineWidth, borderColor: travel.line },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, minHeight: 76 },
  divided: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: travel.line },
  rowMain: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10 },
  photo: { width: 54, height: 54, borderRadius: 14, overflow: 'hidden' },
  rowTitle: { color: travel.ink, fontSize: 15, fontWeight: '700' },
  rowMeta: { color: travel.muted, fontSize: 13, marginTop: 1 },
  rowTags: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 4 },
  rowDistance: { flexShrink: 1, color: travel.pine, fontSize: 12, fontWeight: '700' },
  stars: { color: '#C98A12', fontSize: 11 },
  unesco: { color: travel.accent, fontSize: 10, fontWeight: '800', letterSpacing: 0.4 },
  action: { width: 38, height: 38, ...liquid.quiet, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  go: { ...liquid.primary },
  more: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 44, ...liquid.quiet, borderRadius: 22 },
  moreText: { color: travel.pine, fontSize: 14, fontWeight: '700' },
  empty: { alignItems: 'center', gap: 8, paddingHorizontal: 30, paddingVertical: 40 },
  emptyTitle: { color: travel.ink, fontSize: 17, fontWeight: '800', textAlign: 'center' },
  emptyText: { color: travel.muted, fontSize: 14, lineHeight: 20, textAlign: 'center' },
});
