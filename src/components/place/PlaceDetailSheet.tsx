import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { startTransition, useCallback, useEffect, useMemo, useState } from 'react';
import { Image, Linking, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Alert } from '../../services/appAlert';
import { Modal } from '../Modal';
import { Pressable } from '../Pressable';
import type { ImageSourcePropType } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getBundledPlaceGallery } from '../../data/placeGalleryPhotos';
import { getPlaceCoordinates } from '../../data/places';
import type { Place, PlaceCoordinates } from '../../data/places';
import type { IconName } from '../../icons';
import { formatDistance } from '../../i18n/routeUnits';
import { useReduceMotion } from '../motion';
import { PassportStampHost } from '../PassportStamp';
import { SaveGlyph, JellyGlyph } from '../JellyIcon';
import { MuseumCardRow } from './MuseumCardRow';
import { PlaceInsights, usePlaceSummary } from '../PlaceInsights';
import { FriendsHere } from '../social/FriendsHere';
import { PlacePhotoGallery } from '../PlacePhotoGallery';
import { TravelButton, TravelIconButton, travel } from '../TravelUI';
import { usePlacePhoto } from '../usePlacePhoto';
import { useUserPlacePhotos } from '../useUserPlacePhotos';
import { useCommunityPhotos } from '../../services/social/placePhotos';
import type { CommunityPhoto } from '../../services/social/placePhotos';
import { GalleryPhotoCredit, PlaceDetailHero, PlaceDetailPhotoViewer, PlaceDetailThumbnails } from './PlaceDetailPhotography';
import { PlaceAssistant } from './PlaceAssistant';
import type { GalleryPhoto } from './PlaceDetailPhotography';

import { t, tArea, tx } from '../../i18n';
import { ModelCard } from '../models3d/ModelCard';
import { placeDescription } from '../../i18n/places';
export type PlaceDetailSheetProps = {
  visible: boolean;
  place: Place | null;
  distance?: number;
  saved: boolean;
  visited: boolean;
  planned: boolean;
  nearby?: Place[];
  onClose: () => void;
  onDismiss?: () => void;
  onSave: () => void;
  onVisited: () => void;
  onPlan: () => void;
  onMap: () => void;
  onDirections: () => void;
  onOpenNearby?: (place: Place) => void;
};

export function PlaceDetailSheet({ visible, place, onClose, onDismiss, ...actions }: PlaceDetailSheetProps) {
  const [galleryPlaceId, setGalleryPlaceId] = useState<string>();
  const [presented, setPresented] = useState(false);
  const open = visible && Boolean(place);
  const viewingPhotos = open && galleryPlaceId === place?.id;
  const { top, bottom } = useSafeAreaInsets();
  const { height, fontScale } = useWindowDimensions();
  const reduceMotion = useReduceMotion();
  const topGap = Math.max(top + 8, Math.round(height * 0.05));

  useEffect(() => {
    if (!open) {
      setPresented(false);
      setGalleryPlaceId(undefined);
      return undefined;
    }
    // Normalde yerel sunum onShow ile tamamlanır. Bu olay gelmezse içerik yine açılır.
    const fallback = setTimeout(() => setPresented(true), 450);
    return () => clearTimeout(fallback);
  }, [open]);

  useEffect(() => {
    if (galleryPlaceId && galleryPlaceId !== place?.id) setGalleryPlaceId(undefined);
  }, [galleryPlaceId, place?.id]);

  const closeGallery = useCallback(() => {
    setGalleryPlaceId(undefined);
  }, []);

  const closeSheet = useCallback(() => {
    closeGallery();
    onClose();
  }, [closeGallery, onClose]);

  return <Modal visible={open} transparent animationType={reduceMotion ? 'none' : 'slide'} presentationStyle="overFullScreen"
    onShow={() => { if (open) setPresented(true); }} onRequestClose={viewingPhotos ? closeGallery : closeSheet}
    onDismiss={onDismiss} statusBarTranslucent navigationBarTranslucent>
    <View style={styles.modal} accessibilityViewIsModal>
      {viewingPhotos ? <StatusBar style="light" /> : null}
      <Pressable accessible={false} importantForAccessibility="no" style={styles.scrim} onPress={closeSheet} />
      {place && open ? <PlaceDetail place={place} presented={presented}
        top={top} topGap={topGap} bottom={bottom} largeText={fontScale > 1.65} viewingPhotos={viewingPhotos}
        onOpenGallery={() => setGalleryPlaceId(place.id)} onCloseGallery={closeGallery} onClose={closeSheet} {...actions} /> : null}
      {visible ? <PassportStampHost /> : null}
    </View>
  </Modal>;
}

type DetailProps = Omit<PlaceDetailSheetProps, 'visible' | 'place' | 'onDismiss'> & {
  place: Place;
  top: number;
  bottom: number;
  topGap: number;
  largeText: boolean;
  presented: boolean;
  viewingPhotos: boolean;
  onOpenGallery: () => void;
  onCloseGallery: () => void;
};

function PlaceDetail({ place, top, bottom, topGap, largeText, distance, saved, visited, planned, nearby, presented, viewingPhotos, onOpenGallery,
  onCloseGallery, onClose, onSave, onVisited, onPlan, onMap, onDirections, onOpenNearby }: DetailProps) {
  const detailsReady = useDeferredPlaceContent(place.id, presented);
  const recommended = usePlacePhoto(place, detailsReady);
  const localPhotos = useUserPlacePhotos(place.id);
  const community = useCommunityPhotos(place.id, detailsReady);
  const [selection, setSelection] = useState<{ placeId: string; photoId: string }>();
  const point = getPlaceCoordinates(place);
  const credit = recommended.credit;
  const fallbackSource = !localPhotos.length && !place.photoUri && !credit ? recommended.source : undefined;
  const gallery = useMemo(() => getDetailGallery(place, localPhotos.map((photo) => photo.uri), { credit, source: fallbackSource }, community),
    [place, localPhotos, credit, fallbackSource, community]);
  const selectedPhoto = selection?.placeId === place.id ? selection.photoId : undefined;
  const activePhoto = gallery.find((photo) => photo.id === selectedPhoto) ?? gallery[0];
  const selectPhoto = useCallback((photoId: string) => {
    setSelection((previous) => previous?.placeId === place.id && previous.photoId === photoId ? previous : { placeId: place.id, photoId });
  }, [place.id]);
  const galleryProps = { title: place.name, photos: gallery, activeId: activePhoto?.id, onSelect: selectPhoto };
  const location = [tArea(place.district || place.region), distance !== undefined && Number.isFinite(distance) ? formatDistance(distance) : '']
    .filter(Boolean).join(' · ');
  const viewerOpen = viewingPhotos && Boolean(activePhoto);

  useEffect(() => {
    if (viewingPhotos && !activePhoto) onCloseGallery();
  }, [viewingPhotos, activePhoto, onCloseGallery]);

  function openPhoto(id: string) {
    selectPhoto(id);
    onOpenGallery();
  }

  return <>
    <View style={[styles.sheet, { marginTop: topGap }]} accessibilityElementsHidden={viewerOpen}
      pointerEvents={viewerOpen ? 'none' : 'auto'} importantForAccessibility={viewerOpen ? 'no-hide-descendants' : 'auto'} onAccessibilityEscape={onClose}>
      <LinearGradient colors={['#FCFAFF', '#F8F5FD', '#F4EFFB']} locations={[0, 0.55, 1]} style={StyleSheet.absoluteFill} pointerEvents="none" />
      <View style={styles.grabber} />
      <View style={styles.toolbar}>
        <TravelIconButton icon="close" label={t('Yer detayını kapat')} onPress={onClose} style={styles.close} />
      </View>

      <ScrollView key={place.id} style={styles.scroll} contentContainerStyle={[styles.scrollContent, { paddingBottom: Math.max(15, bottom + 7) }]}
        showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
        <PlaceDetailHero {...galleryProps} icon={place.icon} onOpen={onOpenGallery} covered={viewerOpen} />

        <View style={styles.overview}>
          <Text accessibilityRole="header" accessibilityLanguage="tr-TR" style={styles.title}>{tx(place.name)}</Text>
          {location ? <View style={styles.locationRow}>
            <Ionicons name="location-outline" size={18} color={travel.ink} />
            <Text style={styles.location}>{tx(location)}</Text>
          </View> : null}
          {place.description ? <Text style={styles.description}>{placeDescription(place.description)}</Text> : null}
        </View>
        <ModelCard place={place} />
        <MuseumCardRow place={place} />
        <FriendsHere placeId={place.id} />

        <View style={[styles.leadActions, largeText && styles.stacked]}>
          {point ? <TravelButton title={t('Yol tarifi al')} icon="navigate-outline" onPress={onDirections} style={styles.directions} /> : null}
          <Pressable accessibilityRole="button" accessibilityLabel={saved ? t('Kayıttan çıkar') : t('Kaydet')} accessibilityState={{ selected: saved }}
            onPress={onSave} style={({ pressed }) => [styles.save, saved && styles.saveActive, pressed && styles.pressed]}>
            <SaveGlyph saved={saved} size={20} color={travel.pine} />
            <Text style={styles.saveText}>{saved ? t('Kayıtlı') : t('Kaydet')}</Text>
          </Pressable>
        </View>

        <View style={styles.actionRows}>
          <PlaceAction icon={planned ? 'checkmark-circle-outline' : 'git-network-outline'} title={planned ? t('Rotada') : t('Rotaya ekle')}
            label={planned ? t('Rotadan çıkar') : undefined} selected={planned} onPress={onPlan} />
          <PlaceAction icon="map-outline" title={t('Haritada göster')} onPress={onMap} />
          <PlaceAction icon={visited ? 'checkmark-circle-outline' : 'flag-outline'} title={visited ? t('Gidildi') : t('Gittim')}
            label={visited ? t('Ziyaret işaretini kaldır') : undefined} selected={visited} onPress={onVisited} />
        </View>

        {detailsReady ? <>
          {gallery.length ? <View style={styles.group}>
            <View style={styles.groupHeader}>
              <Text accessibilityRole="header" style={styles.groupTitle}>{t('Fotoğraflar')}</Text>
              <Pressable accessibilityRole="button" accessibilityLabel={gallery.length === 1 ? t('Fotoğrafı gör') : t('Tüm {n} fotoğrafı gör', { n: gallery.length })} onPress={onOpenGallery}
                style={({ pressed }) => [styles.allPhotos, pressed && styles.pressed]}>
                <Text style={styles.allPhotosLabel}>{gallery.length === 1 ? t('Fotoğrafı gör') : t('Tümünü gör') + ` (${gallery.length})`}</Text>
                <Ionicons name="chevron-forward" size={15} color={travel.muted} />
              </Pressable>
            </View>
            <PlaceDetailThumbnails {...galleryProps} onSelect={openPhoto} />
            {activePhoto?.credit || activePhoto?.attribution ? <View style={styles.photoCredit}>
              <GalleryPhotoCredit photo={activePhoto} />
            </View> : null}
          </View> : null}

          {point ? <PlaceMapLinks place={place} point={point} largeText={largeText} /> : null}

          <PlacePhotoGallery placeId={place.id} place={place} photos={localPhotos} activeUri={localPhotos.find(({ uri }) => uri === activePhoto?.id)?.uri}
            onPreview={openPhoto} />
          <DetailInsights place={place} nearby={nearby} onOpenNearby={onOpenNearby} />
        </> : null}
      </ScrollView>
    </View>

    {viewerOpen ? <PlaceDetailPhotoViewer {...galleryProps} onClose={onCloseGallery} top={top} bottom={bottom} /> : null}
  </>;
}

function useDeferredPlaceContent(placeId: string, presented: boolean) {
  const entry = useMemo(() => ({ placeId }), [placeId]);
  const [readyEntry, setReadyEntry] = useState<typeof entry>();
  useEffect(() => {
    if (!presented) return undefined;
    const prepare = () => { startTransition(() => setReadyEntry(entry)); };
    if (typeof requestIdleCallback === 'function') {
      const idle = requestIdleCallback(prepare, { timeout: 140 });
      return () => cancelIdleCallback(idle);
    }
    const next = setTimeout(prepare, 0);
    return () => clearTimeout(next);
  }, [entry, presented]);
  return presented && readyEntry === entry;
}

function DetailInsights({ place, nearby, onOpenNearby }: Pick<DetailProps, 'place' | 'nearby' | 'onOpenNearby'>) {
  const summary = usePlaceSummary(place);
  return <>
    <PlaceInsights appearance="minimal" place={place} summary={summary.value} summaryLoading={summary.loading} nearby={nearby}
      onOpenNearby={onOpenNearby} mapLinks="streetView" />
    {/* Orvian asistanı: Vikipedi özeti gelince ona da dayanır (yüklenirken özetsiz sorulabilir). */}
    <PlaceAssistant place={place} summary={summary.value?.extract} />
  </>;
}

function getDetailGallery(place: Place, localUris: readonly string[], main: ReturnType<typeof usePlacePhoto>, community: readonly CommunityPhoto[] = []): GalleryPhoto[] {
  const gallery: GalleryPhoto[] = localUris.map((uri) => ({ id: uri, source: { uri } }));
  // Topluluk fotoğrafları (başka gezginlerin bu yere eklediği), Wikimedia fotoğrafından önce değil sonra.
  const mainUri = main.credit && typeof main.credit.source === 'object' && 'uri' in main.credit.source ? main.credit.source.uri : undefined;
  const shared = community.filter((photo) => photo.url !== mainUri).map((photo): GalleryPhoto => ({ id: 'c-' + photo.id, source: { uri: photo.url }, attribution: t('Fotoğraf: {name}', { name: photo.author.name }) + ' · Orvian' }));
  getBundledPlaceGallery(place).forEach((credit) => gallery.push({ id: credit.attributionUrl, source: credit.source, credit }));

  if (main.credit) gallery.push({ id: main.credit.attributionUrl, source: main.credit.source, credit: main.credit });
  else if (place.photoUri) gallery.push({ id: place.photoUri, source: { uri: place.photoUri }, attribution: place.details?.photoCredit });
  else if (main.source && !localUris.length) gallery.push({ id: place.imageUrl || place.id, source: main.source, attribution: place.details?.photoCredit });

  gallery.push(...shared);
  return Array.from(new Map(gallery.map((photo) => [photo.id, photo])).values());
}

function PlaceAction({ title, label, icon, selected, onPress }: { title: string; label?: string; icon: IconName; selected?: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label || title}
    accessibilityState={selected === undefined ? undefined : { selected }} onPress={onPress}
    style={({ pressed }) => [styles.actionRow, pressed && styles.pressed]}>
    <JellyGlyph name={icon} size={21} color={selected ? travel.pine : travel.ink} />
    <Text style={[styles.actionText, selected && styles.actionActive]}>{tx(title)}</Text>
    <Ionicons name="chevron-forward" size={17} color={travel.faint} />
  </Pressable>;
}

function PlaceMapLinks({ place, point, largeText }: { place: Place; point: PlaceCoordinates; largeText: boolean }) {
  const coords = `${point.latitude},${point.longitude}`;
  const id = place.details?.googlePlaceId;
  const google = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(id ? place.name : coords)
    + (id ? '&query_place_id=' + encodeURIComponent(id) : '');
  const apple = 'https://maps.apple.com/?ll=' + coords + '&q=' + encodeURIComponent(place.name);

  return <View style={styles.group}>
    <Text accessibilityRole="header" style={styles.groupTitle}>{t('Haritalarda Gör')}</Text>
    <View style={[styles.mapLinks, largeText && styles.stacked]}>
      <MapLink title={t('Google Haritalar')} source={require('../../../assets/experience/auth-google.png')} onPress={() => openExternal(google)} />
      <MapLink title={t('Apple Haritalar')} icon="logo-apple" onPress={() => openExternal(apple)} />
    </View>
  </View>;
}

function MapLink({ title, icon, source, onPress, external = true }: {
  title: string; icon?: IconName; source?: ImageSourcePropType; onPress: () => void; external?: boolean;
}) {
  return <Pressable accessibilityRole={external ? 'link' : 'button'} accessibilityLabel={tx(title)} onPress={onPress}
    style={({ pressed }) => [styles.mapLink, pressed && styles.pressed]}>
    {source ? <Image source={source} style={styles.mapLogo} resizeMode="contain" accessible={false} />
      : icon ? <Ionicons name={icon} size={24} color={icon === 'logo-apple' ? '#171717' : travel.ink} /> : null}
    <Text style={styles.mapLabel}>{tx(title)}</Text>
  </Pressable>;
}

function openExternal(url: string) {
  void Linking.openURL(url).catch(() => Alert.alert(t('Harita açılamadı'), t('Bağlantıyı kontrol edip tekrar dene.')));
}

const styles = StyleSheet.create({
  modal: { flex: 1, justifyContent: 'flex-end' },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: '#21193454' },
  sheet: { flex: 1, width: '100%', maxWidth: 690, alignSelf: 'center', overflow: 'hidden',
    borderTopLeftRadius: 31, borderTopRightRadius: 31, borderCurve: 'continuous', backgroundColor: '#FCFAFF' },
  grabber: { width: 33, height: 4, borderRadius: 2, alignSelf: 'center', marginTop: 7, backgroundColor: '#A9A0B8' },
  toolbar: { minHeight: 51, justifyContent: 'center', alignItems: 'flex-end', paddingHorizontal: 14, marginBottom: 3 },
  close: { width: 44, backgroundColor: '#F0EAF9' },
  scroll: { flex: 1 },
  scrollContent: { paddingHorizontal: 14, gap: 13 },
  overview: { gap: 7, paddingHorizontal: 6, paddingTop: 1 },
  title: { color: travel.ink, fontSize: 28, lineHeight: 32, letterSpacing: -0.8, fontWeight: '900' },
  locationRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  location: { flex: 1, color: travel.ink, fontSize: 14, lineHeight: 19, fontWeight: '600' },
  description: { color: travel.muted, fontSize: 14, lineHeight: 20, marginTop: 3 },
  leadActions: { flexDirection: 'row', gap: 9, paddingHorizontal: 6, alignItems: 'stretch' },
  stacked: { flexDirection: 'column' },
  directions: { flex: 1.9, minWidth: 0, paddingHorizontal: 8 },
  save: { flex: 1, minWidth: 0, minHeight: 48, gap: 7, flexDirection: 'row', alignItems: 'center', justifyContent: 'center',
    borderWidth: 1, borderRadius: 25, borderCurve: 'continuous', borderColor: travel.line, backgroundColor: '#FFFFFF67', paddingHorizontal: 8, paddingVertical: 6 },
  saveActive: { backgroundColor: '#EDE3FA', borderColor: '#D9C9EE' },
  saveText: { flexShrink: 1, color: travel.pine, fontSize: 14, lineHeight: 18, fontWeight: '800', textAlign: 'center' },
  actionRows: { paddingHorizontal: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: travel.line },
  actionRow: { minHeight: 44, paddingHorizontal: 9, paddingVertical: 4, flexDirection: 'row', alignItems: 'center', gap: 13,
    borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: travel.line },
  actionText: { flex: 1, color: travel.ink, fontSize: 14, lineHeight: 20, fontWeight: '600' },
  actionActive: { color: travel.pine, fontWeight: '800' },
  group: { paddingHorizontal: 12, paddingVertical: 10, gap: 7, borderRadius: 22, borderCurve: 'continuous',
    borderWidth: 1, borderColor: travel.line, backgroundColor: '#FFFFFF64' },
  groupHeader: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 5 },
  groupTitle: { color: travel.ink, fontSize: 18, lineHeight: 23, fontWeight: '900', letterSpacing: -0.2 },
  allPhotos: { flexDirection: 'row', minHeight: 44, minWidth: 44, alignItems: 'center', flexShrink: 1, gap: 4 },
  allPhotosLabel: { flexShrink: 1, color: travel.muted, fontSize: 12, lineHeight: 17, fontWeight: '700' },
  photoCredit: { paddingHorizontal: 3 },
  mapLinks: { flexDirection: 'row', gap: 7 },
  mapLink: { flex: 1, minWidth: 0, minHeight: 58, alignItems: 'center', justifyContent: 'center', gap: 5, paddingHorizontal: 4,
    paddingVertical: 5, borderWidth: 1, borderColor: travel.line, borderRadius: 17, borderCurve: 'continuous', backgroundColor: '#FFFFFF71' },
  mapLogo: { width: 21, height: 21 },
  mapLabel: { color: travel.muted, fontSize: 11, lineHeight: 15, fontWeight: '600', textAlign: 'center' },
  pressed: { opacity: 0.65 },
});
