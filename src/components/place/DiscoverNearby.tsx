import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { memo, useMemo, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Pressable } from '../Pressable';
import type { ImageSourcePropType, StyleProp, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getBundledNearbyPhoto } from '../../data/placeGalleryPhotos';
import type { Place } from '../../data/places';
import type { IconName } from '../../icons';
import { haptics } from '../../services/haptics';
import { formatDistance } from '../../services/routing';
import { PhotoCredit } from '../PhotoCredit';
import { TravelButton, TravelIconButton, travel } from '../TravelUI';
import { usePlacePhoto } from '../usePlacePhoto';

import { t, tx } from '../../i18n';
export type NearbyFilter = 'forYou' | 'popular' | 'museums' | 'history' | 'views' | 'nature';

type RankedPlace = { place: Place; distance: number };

type Props = {
  ranked: readonly RankedPlace[];
  title: string;
  activeFilter: NearbyFilter | 'saved' | 'hidden';
  onFilter: (filter: NearbyFilter) => void;
  loading?: boolean;
  error?: boolean;
  showDistance?: boolean;
  loadPhotos: boolean;
  limit?: number;
  savedIds: ReadonlySet<string>;
  visitedIds?: ReadonlySet<string>;
  onOpen: (place: Place) => void;
  onSave: (place: Place) => void;
  onMap: () => void;
  onMore: () => void;
  onRetry: () => void;
  featured?: RankedPlace;
};

const filters: ReadonlyArray<{ id: NearbyFilter; title: string; icon: IconName }> = [
  { id: 'forYou', title: 'Yakında', icon: 'location-outline' },
  { id: 'popular', title: 'Popüler', icon: 'flame-outline' },
  { id: 'museums', title: 'Müze', icon: 'business-outline' },
  { id: 'history', title: 'Tarih', icon: 'hourglass-outline' },
  { id: 'views', title: 'Manzara', icon: 'camera-outline' },
  { id: 'nature', title: 'Açık Hava', icon: 'leaf-outline' },
];
const GUTTER = 18;
const GRID_GAP = 7;

export const DiscoverNearby = memo(function DiscoverNearby({
  ranked, title, activeFilter, onFilter, loading = false, error = false, showDistance = true, loadPhotos, limit = 6,
  savedIds, visitedIds, onOpen, onSave, onMap, onMore, onRetry, featured,
}: Props) {
  const { width, fontScale } = useWindowDimensions();
  const { left, right } = useSafeAreaInsets();
  const [layoutWidth, setLayoutWidth] = useState(0);
  const contentWidth = layoutWidth || Math.max(1, Math.min(width - left - right, 740) - GUTTER * 2);
  const columns = fontScale >= 1.35 || contentWidth < 320 ? 1 : 2;
  const savedOnly = activeFilter === 'saved';
  const cellWidth = (contentWidth - GRID_GAP * (columns - 1)) / columns;
  const [lead, entries] = useMemo(() => {
    const item = featured ? ranked.find(({ place }) => place.id === featured.place.id) : undefined;
    const pictures = ranked.slice(0, 24).flatMap((candidate) => {
      const photo = getBundledNearbyPhoto(candidate.place);
      return candidate.place.photoUri || photo ? [{ candidate, archival: !candidate.place.photoUri && photo?.archival }] : [];
    });
    const first = item ?? pictures.find(({ archival }) => !archival)?.candidate ?? pictures[0]?.candidate ?? ranked[0];
    const remaining = first ? ranked.filter(({ place }) => place.id !== first.place.id) : [];
    if (activeFilter !== 'forYou' || !showDistance) return [first, remaining] as const;
    const closest = remaining.slice(0, 2);
    const included = new Set([first?.place.id, ...closest.map(({ place }) => place.id)]);
    const illustrated = pictures.map(({ candidate }) => candidate)
      .filter(({ place, distance }) => distance <= 3_500 && !included.has(place.id)).slice(0, 4);
    for (const { place } of illustrated) included.add(place.id);
    return [first, [...closest, ...illustrated, ...remaining.filter(({ place }) => !included.has(place.id))]] as const;
  }, [activeFilter, featured, ranked, showDistance]);

  return <View style={styles.section} onLayout={(event) => setLayoutWidth(event.nativeEvent.layout.width)}>
    <View style={styles.heading}>
      <View style={styles.flex}>
        <Text accessibilityRole="header" style={styles.title}>{tx(title)}</Text>
        {!loading ? <Text style={styles.count}>{ranked.length.toLocaleString('tr-TR')} yer</Text> : null}
      </View>
      {loading ? <ActivityIndicator size="small" color={travel.pine} accessibilityLabel={t('Yerler yükleniyor')} /> : null}
      {!savedOnly ? <TravelIconButton icon="map-outline" label={t('Yakındaki yerleri haritada gör')} onPress={onMap} /> : null}
    </View>
    {!savedOnly ? <ScrollView horizontal accessibilityRole="tablist" showsHorizontalScrollIndicator={false} style={styles.filterRail}
      contentContainerStyle={styles.filters}>
      {filters.map(({ id, title: label, icon }) => {
        const selected = activeFilter === id;
        return <Pressable key={id} accessibilityRole="tab" accessibilityLabel={label} accessibilityState={{ selected }} onPress={() => onFilter(id)}
          style={({ pressed }) => [styles.filter, selected && styles.filterSelected, pressed && styles.pressed]}>
          <Ionicons name={icon} size={17} color={selected ? travel.inverse : travel.muted} />
          <Text style={[styles.filterLabel, selected && styles.filterLabelSelected]}>{tx(label)}</Text>
        </Pressable>;
      })}
    </ScrollView> : null}

    {lead ? <>
      <FeaturedNearby item={lead} showDistance={showDistance} loadPhoto={loadPhotos}
        saved={savedIds.has(lead.place.id)} visited={visitedIds?.has(lead.place.id)} onOpen={onOpen} onSave={onSave} />
      {entries.length ? <View style={styles.grid}>
        {entries.slice(0, limit).map((item) => <NearbyCell key={item.place.id} item={item} width={cellWidth}
          showDistance={showDistance} loadPhoto={loadPhotos} saved={savedIds.has(item.place.id)} visited={visitedIds?.has(item.place.id)} onOpen={onOpen} onSave={onSave} />)}
      </View> : null}
    </> : <View style={styles.empty}>
      <Ionicons name={loading ? 'location-outline' : activeFilter === 'saved' ? 'bookmark-outline' : 'compass-outline'} color={travel.pine} size={23} />
      <View style={styles.flex}>
        <Text style={styles.emptyTitle}>{loading ? 'Yakındaki yerler aranıyor'
          : error && !savedOnly ? 'Yerler yüklenemedi' : savedOnly ? 'Bu bölgede kaydettiğin yer yok' : 'Bu kategoride yer bulunamadı'}</Text>
        {!loading && !error && !savedOnly ? <Text style={styles.emptyBody}>{t('Başka bir kategori seçebilirsin.')}</Text> : null}
      </View>
    </View>}

    {!lead && error && !loading && !savedOnly ? <TravelButton secondary title={t('Tekrar dene')} icon="refresh-outline" onPress={onRetry} /> : null}
    {entries.length > limit ? <TravelButton secondary title={t('Daha fazla göster')} icon="chevron-down" onPress={onMore} style={styles.more} /> : null}
  </View>;
});

type PlaceCardProps = {
  item: RankedPlace;
  saved: boolean;
  visited?: boolean;
  showDistance: boolean;
  loadPhoto: boolean;
  onOpen: (place: Place) => void;
  onSave: (place: Place) => void;
};

function placeDistance(distance: number, show: boolean) {
  return show && Number.isFinite(distance) ? formatDistance(distance) : undefined;
}

function getRating(place: Place) {
  const parsed = place.details?.rating?.match(/^([1-5](?:[.,]\d+)?)\s*★/);
  if (!parsed) return undefined;
  const rating = Number(parsed[1].replace(',', '.'));
  return rating >= 1 && rating <= 5 ? rating.toLocaleString('tr-TR', { maximumFractionDigits: 1 }) : undefined;
}

function NearbyPhoto({ place, source, style, large }: { place: Place; source?: ImageSourcePropType; style?: StyleProp<ViewStyle>; large?: boolean }) {
  const [failedKey, setFailedKey] = useState<string>();
  const sourceKey = source ? Image.resolveAssetSource(source)?.uri : undefined;
  return <View style={[styles.photo, large && styles.featurePhoto, style]}>
    {source && sourceKey !== failedKey ? <Image source={source} style={styles.fillImage} resizeMode="cover"
      onError={() => setFailedKey(sourceKey)} accessible={false} />
      : <Ionicons name={place.icon} size={large ? 42 : 23} color={large ? travel.inverse : travel.faint} />}
  </View>;
}

const FeaturedNearby = memo(function FeaturedNearby({ item: { place, distance }, saved, visited, showDistance, loadPhoto, onOpen, onSave }: PlaceCardProps) {
  const photo = usePlacePhoto(place, loadPhoto);
  const bundled = photo.source ? undefined : getBundledNearbyPhoto(place);
  const credit = photo.credit ?? bundled;
  const range = placeDistance(distance, showDistance);
  const category = place.typeLabel || place.category;
  const rating = getRating(place);
  const badge = rating ? rating + ' · Google' : place.details?.unesco ? 'UNESCO' : place.details?.heritageRef ? 'Tescilli' : 'Öne çıkan';
  return <View style={styles.featureWrap}>
    <View style={styles.featureCard}>
      <Pressable accessibilityRole="button" accessibilityLabel={[place.name, category, range, rating && 'Google puanı ' + rating, visited && 'Gidildi'].filter(Boolean).join(', ')}
        onPress={() => onOpen(place)} style={({ pressed }) => [styles.featurePress, pressed && styles.pressed]}>
        <NearbyPhoto place={place} source={photo.source ?? bundled?.source} large style={StyleSheet.absoluteFill} />
        <LinearGradient pointerEvents="none" colors={['#160E2400', '#160E2424', '#160E24DA']} locations={[0.18, 0.48, 1]} style={StyleSheet.absoluteFill} />
        <View style={styles.featureBadge}>
          <Ionicons name={rating ? 'star' : 'sparkles-outline'} size={14} color={travel.pine} />
          <Text style={styles.featureBadgeText}>{tx(badge)}</Text>
        </View>
        <View style={styles.featureFooter}>
          <View style={styles.flex}>
            <Text style={styles.featureTitle} numberOfLines={2}>{tx(place.name)}</Text>
            <View style={styles.featureMeta}>
              <View style={styles.featureMetaItem}><Ionicons name={place.icon} size={16} color={travel.inverse} />
                <Text style={styles.featureMetaText} numberOfLines={2}>{tx(category)}</Text></View>
              {range ? <View style={styles.featureMetaItem}><Ionicons name="location-outline" size={16} color={travel.inverse} />
                <Text style={styles.featureMetaText}>{tx(range)}</Text></View> : null}
              {visited ? <View style={styles.featureMetaItem}><Ionicons name="checkmark-circle-outline" size={16} color={travel.inverse} />
                <Text style={styles.featureMetaText}>{t('Gidildi')}</Text></View> : null}
            </View>
          </View>
          <View style={styles.featureArrow}><Ionicons name="arrow-forward" size={22} color={travel.night} /></View>
        </View>
      </Pressable>
      <SaveControl place={place} saved={saved} onSave={onSave} featured />
    </View>
    {credit ? <View style={styles.credit}><PhotoCredit photo={credit} showSubject /></View> : null}
  </View>;
});

const NearbyCell = memo(function NearbyCell({ item: { place, distance }, width, saved, visited, showDistance, loadPhoto, onOpen, onSave }: PlaceCardProps & { width: number }) {
  const { source } = usePlacePhoto(place, loadPhoto);
  const bundled = source ? undefined : getBundledNearbyPhoto(place);
  const category = place.typeLabel || place.category;
  const range = placeDistance(distance, showDistance);
  const rating = getRating(place);
  return <View style={[styles.cell, { width }]}>
    <Pressable accessibilityRole="button" accessibilityLabel={[place.name, category, range, rating && 'Google puanı ' + rating, visited && 'Gidildi'].filter(Boolean).join(', ')}
      onPress={() => onOpen(place)} style={({ pressed }) => [styles.cellPress, pressed && styles.pressed]}>
      <NearbyPhoto source={source ?? bundled?.source} place={place} style={[styles.thumbnail, { width: Math.max(42, Math.min(69, width * 0.37)) }]} />
      <View style={styles.cellCopy}>
        <Text style={styles.cellTitle} numberOfLines={3}>{tx(place.name)}</Text>
        <View style={styles.cellLine}>
          <Ionicons name={place.icon} size={12} color={travel.muted} />
          <Text style={styles.cellMeta} numberOfLines={2}>{tx(category)}</Text>
        </View>
        {range || rating || visited ? <View style={styles.cellDetails}>
          {range ? <View style={styles.cellLine}><Ionicons name="location-outline" size={12} color={travel.muted} />
            <Text style={styles.cellMeta}>{tx(range)}</Text></View> : null}
          {rating ? <View style={styles.cellLine}><Ionicons name="star" size={10} color={travel.pine} />
            <Text style={styles.cellMeta}>{rating} · Google</Text></View> : null}
          {visited ? <Ionicons name="checkmark-circle-outline" size={13} color={travel.pine} /> : null}
        </View> : null}
      </View>
    </Pressable>
    <SaveControl place={place} saved={saved} onSave={onSave} />
  </View>;
});

function SaveControl({ place, saved, onSave, featured }: Pick<PlaceCardProps, 'saved' | 'onSave'> & { place: Place; featured?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ selected: saved }}
    accessibilityLabel={place.name + (saved ? ' kaydını kaldır' : ' kaydet')}
    onPress={() => { haptics.selection(); onSave(place); }}
    style={({ pressed }) => [styles.save, featured && styles.featureSave, pressed && styles.pressed]}>
    <View style={[styles.saveGlyph, featured && styles.featureSaveGlyph, saved && styles.savedGlyph]}>
      <Ionicons name={saved ? 'bookmark' : 'bookmark-outline'} size={featured ? 18 : 16} color={saved ? travel.inverse : travel.ink} />
    </View>
  </Pressable>;
}

const styles = StyleSheet.create({
  section: { gap: 10 },
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.72 },
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 34, gap: 6 },
  title: { color: travel.ink, fontSize: 27, lineHeight: 33, fontWeight: '900', letterSpacing: -0.75 },
  count: { color: travel.muted, fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
  filterRail: { marginHorizontal: -GUTTER },
  filters: { paddingHorizontal: GUTTER, gap: 5 },
  filter: { minHeight: 44, justifyContent: 'center', alignItems: 'center', gap: 4, flexDirection: 'row', paddingHorizontal: 9,
    paddingVertical: 5, borderRadius: 22, backgroundColor: '#FFFFFF92', borderWidth: 1, borderColor: '#FFFFFFE8' },
  filterSelected: { backgroundColor: travel.pine, borderColor: travel.pine },
  filterLabel: { color: travel.muted, fontSize: 12.5, fontWeight: '700' },
  filterLabelSelected: { color: travel.inverse },
  featureWrap: { gap: 2 },
  featureCard: { borderRadius: 23, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: travel.night },
  featurePress: { width: '100%', minHeight: 154, aspectRatio: 2.42, justifyContent: 'space-between' },
  photo: { backgroundColor: travel.mint, justifyContent: 'center', alignItems: 'center', overflow: 'hidden' },
  fillImage: { position: 'absolute', top: 0, left: 0, width: '100%', height: '100%' },
  featurePhoto: { backgroundColor: '#685887' },
  featureBadge: { alignSelf: 'flex-start', margin: 11, minHeight: 28, borderRadius: 15, flexDirection: 'row', alignItems: 'center',
    gap: 4, paddingHorizontal: 8, paddingVertical: 3, backgroundColor: '#FAF5FEF0' },
  featureBadgeText: { color: travel.ink, fontSize: 11, fontWeight: '800' },
  featureFooter: { flexDirection: 'row', alignItems: 'flex-end', gap: 7, padding: 13 },
  featureTitle: { color: travel.inverse, fontSize: 24, lineHeight: 27, fontWeight: '900', letterSpacing: -0.45 },
  featureMeta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, marginTop: 3 },
  featureMetaItem: { flexDirection: 'row', alignItems: 'center', maxWidth: '100%', gap: 3 },
  featureMetaText: { color: '#FFFFFFF0', fontSize: 12, lineHeight: 15, fontWeight: '700', flexShrink: 1 },
  featureArrow: { width: 38, height: 38, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: '#EFE4FE' },
  credit: { paddingHorizontal: 3 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GRID_GAP },
  cell: { borderRadius: 18, borderCurve: 'continuous', minHeight: 89, borderWidth: 1, borderColor: '#FFFFFFF4',
    backgroundColor: '#FFFFFFB8' },
  cellPress: { flex: 1, flexDirection: 'row', gap: 6, alignItems: 'stretch', padding: 5 },
  thumbnail: { alignSelf: 'stretch', minHeight: 68, borderRadius: 13, borderCurve: 'continuous' },
  cellCopy: { flex: 1, minWidth: 0, justifyContent: 'center', paddingTop: 4, paddingBottom: 2, gap: 3 },
  cellTitle: { color: travel.ink, fontSize: 12.2, lineHeight: 15, fontWeight: '900', paddingRight: 21, letterSpacing: -0.13 },
  cellLine: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  cellDetails: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', columnGap: 4, rowGap: 1 },
  cellMeta: { color: travel.muted, fontSize: 10.5, lineHeight: 13, flexShrink: 1, fontWeight: '600' },
  save: { position: 'absolute', right: 0, top: 0, width: 44, height: 44, alignItems: 'flex-end', justifyContent: 'flex-start',
    paddingRight: 4, paddingTop: 4 },
  featureSave: { right: 6, top: 6, alignItems: 'center', justifyContent: 'center', paddingRight: 0, paddingTop: 0 },
  saveGlyph: { width: 27, height: 27, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: '#FFFFFFB0' },
  featureSaveGlyph: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#FFFFFFE0' },
  savedGlyph: { backgroundColor: travel.pine },
  empty: { minHeight: 75, padding: 12, alignItems: 'center', flexDirection: 'row', gap: 8,
    borderRadius: 19, borderWidth: 1, borderColor: '#FFFFFFF4', backgroundColor: '#FFFFFFAB' },
  emptyTitle: { color: travel.ink, fontSize: 14, lineHeight: 18, fontWeight: '800' },
  emptyBody: { color: travel.muted, fontSize: 12, lineHeight: 16, marginTop: 2 },
  more: { minHeight: 44, alignSelf: 'stretch' },
});
