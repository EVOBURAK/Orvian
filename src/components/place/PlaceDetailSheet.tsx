import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { Alert, Image, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import type { ImageSourcePropType } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { getBundledPlaceGallery } from '../../data/placeGalleryPhotos';
import { getPlaceCoordinates } from '../../data/places';
import type { Place, PlaceCoordinates } from '../../data/places';
import type { IconName } from '../../icons';
import { formatDistance } from '../../services/routing';
import { useReduceMotion } from '../motion';
import { PassportStampHost } from '../PassportStamp';
import { PlaceInsights, usePlaceSummary } from '../PlaceInsights';
import { PlacePhotoGallery } from '../PlacePhotoGallery';
import { TravelButton, TravelIconButton, travel } from '../TravelUI';
import { usePlacePhoto } from '../usePlacePhoto';
import { useUserPlacePhotos } from '../useUserPlacePhotos';
import { GalleryPhotoCredit, PlaceDetailHero, PlaceDetailPhotoViewer, PlaceDetailThumbnails } from './PlaceDetailPhotography';
import type { GalleryPhoto } from './PlaceDetailPhotography';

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
  onShow3D?: () => void;
};

export function PlaceDetailSheet({ visible, place, onClose, onDismiss, ...actions }: PlaceDetailSheetProps) {
  const [galleryPlaceId, setGalleryPlaceId] = useState<string>();
  const viewingPhotos = Boolean(visible && place && galleryPlaceId === place.id);
  const { top, bottom } = useSafeAreaInsets();
  const { height, fontScale } = useWindowDimensions();
  const reduceMotion = useReduceMotion();
  const topGap = Math.max(top + 8, Math.round(height * 0.05));

  function closeGallery() {
    setGalleryPlaceId(undefined);
  }

  function closeSheet() {
    closeGallery();
    onClose();
  }

  return <Modal visible={visible && Boolean(place)} transparent animationType={reduceMotion ? 'none' : 'slide'} presentationStyle="overFullScreen"
    onRequestClose={viewingPhotos ? closeGallery : closeSheet} onDismiss={onDismiss} statusBarTranslucent navigationBarTranslucent>
    <View style={styles.modal} accessibilityViewIsModal>
      {viewingPhotos ? <StatusBar style="light" /> : null}
      <Pressable accessible={false} importantForAccessibility="no" style={styles.scrim} onPress={closeSheet} />
      {place && (visible || viewingPhotos) ? <PlaceDetail key={place.id} place={place}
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
  viewingPhotos: boolean;
  onOpenGallery: () => void;
  onCloseGallery: () => void;
};

function PlaceDetail({ place, top, bottom, topGap, largeText, distance, saved, visited, planned, nearby, viewingPhotos, onOpenGallery,
  onCloseGallery, onClose, onSave, onVisited, onPlan, onMap, onDirections, onOpenNearby, onShow3D }: DetailProps) {
  const summary = usePlaceSummary(place);
  const recommended = usePlacePhoto(place);
  const localPhotos = useUserPlacePhotos(place.id);
  const [selectedPhoto, setSelectedPhoto] = useState<string>();
  const point = getPlaceCoordinates(place);
  const gallery = getDetailGallery(place, localPhotos.map((photo) => photo.uri), recommended);
  const activePhoto = gallery.find((photo) => photo.id === selectedPhoto) ?? gallery[0];
  const galleryProps = { title: place.name, photos: gallery, activeId: activePhoto?.id, onSelect: setSelectedPhoto };
  const location = [place.district || place.region, distance !== undefined && Number.isFinite(distance) ? formatDistance(distance) : '']
    .filter(Boolean).join(' · ');

  function openPhoto(id: string) {
    setSelectedPhoto(id);
    onOpenGallery();
  }

  return <>
    <View style={[styles.sheet, { marginTop: topGap }]} accessibilityElementsHidden={viewingPhotos}
      importantForAccessibility={viewingPhotos ? 'no-hide-descendants' : 'auto'} onAccessibilityEscape={onClose}>
      <LinearGradient colors={['#FCFAFF', '#F8F5FD', '#F4EFFB']} locations={[0, 0.55, 1]} style={StyleSheet.absoluteFill} pointerEvents="none" />
      <View style={styles.grabber} />
      <View style={styles.toolbar}>
        <TravelIconButton icon="close" label="Yer detayını kapat" onPress={onClose} style={styles.close} />
      </View>

      <ScrollView style={styles.scroll} contentContainerStyle={[styles.scrollContent, { paddingBottom: Math.max(15, bottom + 7) }]}
        showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
        <PlaceDetailHero {...galleryProps} icon={place.icon} onOpen={onOpenGallery} />

        <View style={styles.overview}>
          <Text accessibilityRole="header" accessibilityLanguage="tr-TR" style={styles.title}>{place.name}</Text>
          {location ? <View style={styles.locationRow}>
            <Ionicons name="location-outline" size={18} color={travel.ink} />
            <Text style={styles.location}>{location}</Text>
          </View> : null}
          {place.description ? <Text style={styles.description}>{place.description}</Text> : null}
        </View>

        <View style={[styles.leadActions, largeText && styles.stacked]}>
          {point ? <TravelButton title="Yol tarifi al" icon="navigate-outline" onPress={onDirections} style={styles.directions} /> : null}
          <Pressable accessibilityRole="button" accessibilityLabel={saved ? 'Kayıttan çıkar' : 'Kaydet'} accessibilityState={{ selected: saved }}
            onPress={onSave} style={({ pressed }) => [styles.save, saved && styles.saveActive, pressed && styles.pressed]}>
            <Ionicons name={saved ? 'bookmark' : 'bookmark-outline'} size={20} color={travel.pine} />
            <Text style={styles.saveText}>{saved ? 'Kayıtlı' : 'Kaydet'}</Text>
          </Pressable>
        </View>

        <View style={styles.actionRows}>
          <PlaceAction icon={planned ? 'checkmark-circle-outline' : 'git-network-outline'} title={planned ? 'Rotada' : 'Rotaya ekle'}
            label={planned ? 'Rotadan çıkar' : undefined} selected={planned} onPress={onPlan} />
          <PlaceAction icon="map-outline" title="Haritada göster" onPress={onMap} />
          <PlaceAction icon={visited ? 'checkmark-circle-outline' : 'flag-outline'} title={visited ? 'Gidildi' : 'Gittim'}
            label={visited ? 'Ziyaret işaretini kaldır' : undefined} selected={visited} onPress={onVisited} />
        </View>

        {gallery.length ? <View style={styles.group}>
          <View style={styles.groupHeader}>
            <Text accessibilityRole="header" style={styles.groupTitle}>Fotoğraflar</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={gallery.length === 1 ? 'Fotoğrafı gör' : `Tüm ${gallery.length} fotoğrafı gör`} onPress={onOpenGallery}
              style={({ pressed }) => [styles.allPhotos, pressed && styles.pressed]}>
              <Text style={styles.allPhotosLabel}>{gallery.length === 1 ? 'Fotoğrafı gör' : `Tümünü gör (${gallery.length})`}</Text>
              <Ionicons name="chevron-forward" size={15} color={travel.muted} />
            </Pressable>
          </View>
          <PlaceDetailThumbnails {...galleryProps} onSelect={openPhoto} />
          {activePhoto?.credit || activePhoto?.attribution ? <View style={styles.photoCredit}>
            <GalleryPhotoCredit photo={activePhoto} />
          </View> : null}
        </View> : null}

        {point ? <PlaceMapLinks place={place} point={point} largeText={largeText} onShow3D={onShow3D} /> : null}

        <PlacePhotoGallery placeId={place.id} photos={localPhotos} activeUri={localPhotos.find(({ uri }) => uri === activePhoto?.id)?.uri}
          onPreview={openPhoto} />
        <PlaceInsights appearance="minimal" place={place} summary={summary.value} summaryLoading={summary.loading} nearby={nearby}
          onOpenNearby={onOpenNearby} mapLinks="streetView" />
      </ScrollView>
    </View>

    {viewingPhotos && activePhoto ? <PlaceDetailPhotoViewer {...galleryProps} onClose={onCloseGallery} top={top} bottom={bottom} /> : null}
  </>;
}

function getDetailGallery(place: Place, localUris: readonly string[], main: ReturnType<typeof usePlacePhoto>): GalleryPhoto[] {
  const gallery: GalleryPhoto[] = localUris.map((uri) => ({ id: uri, source: { uri } }));
  getBundledPlaceGallery(place).forEach((credit) => gallery.push({ id: credit.attributionUrl, source: credit.source, credit }));

  if (main.credit) gallery.push({ id: main.credit.attributionUrl, source: main.credit.source, credit: main.credit });
  else if (place.photoUri) gallery.push({ id: place.photoUri, source: { uri: place.photoUri }, attribution: place.details?.photoCredit });
  else if (main.source && !localUris.length) gallery.push({ id: place.imageUrl || place.id, source: main.source, attribution: place.details?.photoCredit });

  return Array.from(new Map(gallery.map((photo) => [photo.id, photo])).values());
}

function PlaceAction({ title, label, icon, selected, onPress }: { title: string; label?: string; icon: IconName; selected?: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label || title}
    accessibilityState={selected === undefined ? undefined : { selected }} onPress={onPress}
    style={({ pressed }) => [styles.actionRow, pressed && styles.pressed]}>
    <Ionicons name={icon} size={21} color={selected ? travel.pine : travel.ink} />
    <Text style={[styles.actionText, selected && styles.actionActive]}>{title}</Text>
    <Ionicons name="chevron-forward" size={17} color={travel.faint} />
  </Pressable>;
}

function PlaceMapLinks({ place, point, largeText, onShow3D }: { place: Place; point: PlaceCoordinates; largeText: boolean; onShow3D?: () => void }) {
  const coords = `${point.latitude},${point.longitude}`;
  const id = place.details?.googlePlaceId;
  const google = 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(id ? place.name : coords)
    + (id ? '&query_place_id=' + encodeURIComponent(id) : '');
  const apple = 'https://maps.apple.com/?ll=' + coords + '&q=' + encodeURIComponent(place.name);
  const earth = 'https://earth.google.com/web/@' + point.latitude.toFixed(6) + ',' + point.longitude.toFixed(6) + ',0a,1200d,35y,0h,60t,0r';

  return <View style={styles.group}>
    <Text accessibilityRole="header" style={styles.groupTitle}>Haritalarda Gör</Text>
    <View style={[styles.mapLinks, largeText && styles.stacked]}>
      <MapLink title="Google Haritalar" source={require('../../../assets/experience/auth-google.png')} onPress={() => openExternal(google)} />
      <MapLink title="Apple Haritalar" icon="logo-apple" onPress={() => openExternal(apple)} />
      <MapLink title="3B Görünüm" icon="map-outline" onPress={onShow3D || (() => openExternal(earth))} external={!onShow3D} />
    </View>
  </View>;
}

function MapLink({ title, icon, source, onPress, external = true }: {
  title: string; icon?: IconName; source?: ImageSourcePropType; onPress: () => void; external?: boolean;
}) {
  return <Pressable accessibilityRole={external ? 'link' : 'button'} accessibilityLabel={title} onPress={onPress}
    style={({ pressed }) => [styles.mapLink, pressed && styles.pressed]}>
    {source ? <Image source={source} style={styles.mapLogo} resizeMode="contain" accessible={false} />
      : icon ? <Ionicons name={icon} size={24} color={icon === 'logo-apple' ? '#171717' : travel.ink} /> : null}
    <Text style={styles.mapLabel}>{title}</Text>
  </Pressable>;
}

function openExternal(url: string) {
  void Linking.openURL(url).catch(() => Alert.alert('Harita açılamadı', 'Bağlantıyı kontrol edip tekrar dene.'));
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
