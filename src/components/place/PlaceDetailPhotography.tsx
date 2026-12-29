import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useEffect, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { FlatList, Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Pressable } from '../Pressable';
import type { ImageSourcePropType, NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import type { PlacePhoto } from '../../data/placePhotos';
import type { IconName } from '../../icons';
import { PhotoCredit } from '../PhotoCredit';
import { TravelIconButton, travel } from '../TravelUI';

import { t, tType, tx } from '../../i18n';
import { railX } from '../../i18n/direction';
export type GalleryPhoto = { id: string; source: ImageSourcePropType; credit?: PlacePhoto; attribution?: string };

type PhotosProps = {
  title: string;
  photos: readonly GalleryPhoto[];
  activeId?: string;
  onSelect: (id: string) => void;
};

function photoIndex(photos: readonly GalleryPhoto[], id?: string) {
  return Math.max(0, photos.findIndex((photo) => photo.id === id));
}

export function PlaceDetailHero({ title, photos, activeId, onSelect, onOpen, icon, covered }: PhotosProps & {
  onOpen: () => void;
  icon: IconName;
  covered?: boolean;
}) {
  const index = photoIndex(photos, activeId);
  const count = photos.length;
  const firstDot = Math.max(0, Math.min(index - 3, count - 7));

  return <View style={styles.heroGroup}>
    <View style={styles.hero}>
      {count ? <>
        {covered ? null : <PhotoPager title={title} photos={photos} activeId={activeId} onSelect={onSelect} />}
        <View style={styles.expand}><TravelIconButton icon="expand-outline" label={t('Fotoğrafı tam ekran aç')} onPress={onOpen} dark floating /></View>
        <Text style={styles.count} accessibilityLabel={t('{n}. fotoğraf, toplam {count}', { n: index + 1, count })}>
          {index + 1} / {count}
        </Text>
      </> : <>
        <View style={styles.fallbackBackdrop} />
        <View style={styles.empty}>
          <Ionicons name={icon} size={42} color={travel.pine} />
          <Text style={styles.emptyLabel}>{t('Bu yerin fotoğrafı henüz yok')}</Text>
        </View>
      </>}
    </View>
    {count > 1 ? (
      <View style={styles.dots} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {photos.slice(firstDot, firstDot + 7).map((photo, offset) => <View key={photo.id} style={[styles.dot, firstDot + offset === index && styles.dotActive]} />)}
      </View>
    ) : null}
  </View>;
}

export function PlaceDetailThumbnails({ title, photos, activeId, onSelect, all = false, dark = false }: PhotosProps & { all?: boolean; dark?: boolean }) {
  const activeIndex = photoIndex(photos, activeId);
  const thumbnail = (photo: GalleryPhoto, index: number) => (
    <Pressable key={photo.id} accessibilityRole="button"
      accessibilityLabel={title + ', ' + t('{n}. fotoğraf', { n: index + 1 })} accessibilityState={{ selected: index === activeIndex }}
      onPress={() => onSelect(photo.id)} style={({ pressed }) => [styles.thumb, all && styles.filmThumb,
        index === activeIndex && (dark ? styles.darkSelected : styles.thumbSelected), pressed && styles.pressed]}>
      <GalleryImage source={photo.source} />
    </Pressable>
  );

  if (all) {
    return <FlatList horizontal showsHorizontalScrollIndicator={false} style={styles.filmStrip} data={photos}
      initialNumToRender={8} maxToRenderPerBatch={8} windowSize={3}
      initialScrollIndex={activeIndex > 0 ? activeIndex : undefined} getItemLayout={filmThumbLayout}
      onScrollToIndexFailed={() => undefined} ItemSeparatorComponent={FilmGap}
      keyExtractor={(photo) => photo.id} renderItem={({ item, index }) => thumbnail(item, index)} />;
  }
  return <View style={styles.thumbnails}>{photos.slice(0, 3).map(thumbnail)}</View>;
}

const filmThumbWidth = 62;
const filmGap = 7;
const filmThumbLayout = (_data: ArrayLike<GalleryPhoto> | null | undefined, index: number) =>
  ({ index, length: filmThumbWidth, offset: index * (filmThumbWidth + filmGap) });

function FilmGap() { return <View style={styles.filmGap} />; }

export function PlaceDetailPhotoViewer({ title, photos, activeId, onSelect, onClose, top, bottom }: PhotosProps & {
  onClose: () => void;
  top: number;
  bottom: number;
}) {
  const index = photoIndex(photos, activeId);
  const active = photos[index];
  const previous = photos[index - 1];
  const next = photos[index + 1];

  return <View style={[styles.viewer, { paddingTop: top + 6, paddingBottom: bottom + 6 }]} accessibilityViewIsModal onAccessibilityEscape={onClose}>
    <View style={styles.viewerHeader}>
      <View style={styles.viewerHeading}>
        <Text accessibilityRole="header" style={styles.viewerTitle}>{tx(title)}</Text>
        <Text style={styles.viewerCount}>{index + 1} / {photos.length}</Text>
      </View>
      <TravelIconButton icon="close" label={t('Fotoğraf galerisini kapat')} onPress={onClose} dark />
    </View>
    <View style={styles.viewerMedia}>
      <PhotoPager title={title} photos={photos} activeId={activeId} onSelect={onSelect} fullscreen />
    </View>
    {photos.length > 1 ? <View style={styles.viewerNavigation}>
      {previous ? <TravelIconButton icon="chevron-back" label={t('Önceki fotoğraf')} onPress={() => onSelect(previous.id)} dark /> : null}
      <PlaceDetailThumbnails title={title} photos={photos} activeId={activeId} onSelect={onSelect} all dark />
      {next ? <TravelIconButton icon="chevron-forward" label={t('Sonraki fotoğraf')} onPress={() => onSelect(next.id)} dark /> : null}
    </View> : null}
    {active?.credit || active?.attribution ? <ScrollView style={styles.viewerCredit} contentContainerStyle={styles.viewerCreditContent}>
      <GalleryPhotoCredit photo={active} />
    </ScrollView> : null}
  </View>;
}

export function GalleryPhotoCredit({ photo }: { photo?: GalleryPhoto }) {
  if (photo?.credit) return <PhotoCredit photo={photo.credit} showSubject />;
  return photo?.attribution ? <Text style={styles.credit}>{tx(photo.attribution)}</Text> : null;
}

function PhotoPager({ title, photos, activeId, onSelect, fullscreen = false }: PhotosProps & { fullscreen?: boolean }) {
  const [width, setWidth] = useState(0);
  const pager = useRef<ComponentRef<typeof ScrollView>>(null);
  const position = useRef({ index: 0, width: 0 });
  const index = photoIndex(photos, activeId);

  useEffect(() => {
    if (!width || (position.current.index === index && position.current.width === width)) return;
    position.current = { index, width };
    pager.current?.scrollTo({ x: railX(width * index, width * photos.length, width), animated: false });
  }, [index, photos.length, width]);

  function settle(event: NativeSyntheticEvent<NativeScrollEvent>) {
    if (!width) return;
    const index = Math.max(0, Math.min(photos.length - 1, Math.round(railX(event.nativeEvent.contentOffset.x, width * photos.length, width) / width)));
    position.current = { index, width };
    const photo = photos[index];
    if (photo && photo.id !== activeId) onSelect(photo.id);
  }

  if (photos.length === 1) {
    return <View key="photo" style={styles.pager} accessible accessibilityRole="image" accessibilityLabel={title + ', ' + t('{n}. fotoğraf', { n: 1 })}>
      <GalleryImage key={photos[0].id} source={photos[0].source} fullscreen={fullscreen} />
    </View>;
  }

  return <View key="pager" style={styles.pager} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
    {width > 0 ? <ScrollView horizontal pagingEnabled disableIntervalMomentum ref={pager} scrollEnabled={photos.length > 1} directionalLockEnabled
      contentContainerStyle={styles.slides}
      showsHorizontalScrollIndicator={false} onMomentumScrollEnd={settle} onScrollEndDrag={settle}
      accessibilityLabel={t('{name} fotoğraf galerisi', { name: title })}>
      {photos.map((photo, offset) => <View key={photo.id} style={[styles.slide, { width }]}
        accessible accessibilityRole="image" accessibilityLabel={title + ', ' + t('{n}. fotoğraf', { n: offset + 1 })}>
        {Math.abs(offset - index) <= 1 ? <GalleryImage source={photo.source} fullscreen={fullscreen} /> : null}
      </View>)}
    </ScrollView> : null}
  </View>;
}

function GalleryImage({ source, fullscreen }: { source: ImageSourcePropType; fullscreen?: boolean }) {
  const [failed, setFailed] = useState(false);
  if (failed) return <View style={styles.imageFallback} accessible accessibilityLabel={tType('Fotoğraf yüklenemedi')}>
    <Ionicons name="image-outline" size={24} color={travel.pine} />
  </View>;
  return <Image source={source} style={styles.image} resizeMode={fullscreen ? 'contain' : 'cover'} accessible={false} onError={() => setFailed(true)} />;
}

const styles = StyleSheet.create({
  heroGroup: { gap: 12 },
  hero: { aspectRatio: 2, minHeight: 115, overflow: 'hidden', borderRadius: 24, borderCurve: 'continuous', backgroundColor: travel.subtle },
  pager: { flex: 1 },
  slides: { height: '100%' },
  slide: { height: '100%' },
  image: { width: '100%', height: '100%' },
  imageFallback: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: travel.subtle },
  fallbackBackdrop: { ...StyleSheet.absoluteFill, backgroundColor: '#EDE5FA' },
  empty: { flex: 1, gap: 7, alignItems: 'center', justifyContent: 'center', padding: 8 },
  emptyLabel: { color: travel.faint, fontSize: 13, fontWeight: '600', textAlign: 'center' },
  expand: { position: 'absolute', top: 9, right: 9 },
  count: { position: 'absolute', bottom: 9, right: 9, paddingHorizontal: 10, paddingVertical: 4, overflow: 'hidden', borderRadius: 20,
    backgroundColor: '#141021CF', color: travel.inverse, fontSize: 12, lineHeight: 17, fontWeight: '700', fontVariant: ['tabular-nums'] },
  dots: { flexDirection: 'row', gap: 7, justifyContent: 'center', alignItems: 'center' },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#DAD1EA' },
  dotActive: { backgroundColor: travel.pine },
  thumbnails: { flexDirection: 'row', gap: 7 },
  thumb: { width: '31%', maxWidth: 184, aspectRatio: 1.86, minHeight: 48, overflow: 'hidden', borderRadius: 13, borderCurve: 'continuous',
    borderWidth: 2, borderColor: 'transparent', backgroundColor: travel.subtle },
  thumbSelected: { borderColor: travel.accent },
  darkSelected: { borderColor: '#E6D2FF' },
  pressed: { opacity: 0.75 },
  credit: { color: travel.muted, fontSize: 11, lineHeight: 17 },
  viewer: { ...StyleSheet.absoluteFill, zIndex: 3, backgroundColor: '#171122' },
  viewerHeader: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, marginBottom: 8 },
  viewerHeading: { flex: 1, minWidth: 0, gap: 4 },
  viewerTitle: { color: travel.inverse, fontSize: 18, fontWeight: '800' },
  viewerCount: { color: '#D3C4E5', fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'] },
  viewerMedia: { flex: 1, minHeight: 100 },
  viewerNavigation: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 12, paddingVertical: 10 },
  filmStrip: { flex: 1 },
  filmGap: { width: filmGap },
  filmThumb: { width: filmThumbWidth, minHeight: 44 },
  viewerCredit: { flexGrow: 0, maxHeight: 96, marginHorizontal: 12, borderRadius: 12, backgroundColor: travel.background },
  viewerCreditContent: { paddingHorizontal: 10, paddingVertical: 5 },
});
