import { Ionicons } from '@react-native-vector-icons/ionicons';
import * as ImagePicker from 'expo-image-picker';
import { useRef, useState } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Alert } from '../services/appAlert';
import { Pressable } from './Pressable';
import { useSocial } from '../context/SocialContext';
import type { Place } from '../data/places';
import { accountNeeded } from '../services/accountGate';
import { haptics } from '../services/haptics';
import { deleteCommunityPhoto, shareCommunityPhoto, useCommunityPhotos } from '../services/social/placePhotos';
import type { CommunityPhoto } from '../services/social/placePhotos';
import { addUserPlacePhoto, removeUserPlacePhoto } from '../services/placePhotoCollection';
import type { UserPlacePhoto } from '../services/placePhotoCollection';
import { TravelMaterial, TravelPanel, travel } from './TravelUI';

import { t, tx } from '../i18n';
export function PlacePhotoGallery({ placeId, place, photos, activeUri, onPreview }: {
  placeId: string; place?: Place; photos: readonly UserPlacePhoto[]; activeUri?: string; onPreview: (uri: string) => void;
}) {
  const pending = useRef(false);
  const [adding, setAdding] = useState(false);
  const [sharing, setSharing] = useState(false);
  const social = useSocial();
  const canShare = Boolean(place && social.enabled && social.status === 'ready');
  const community = useCommunityPhotos(placeId, Boolean(place && social.enabled));

  async function share(uri: string) {
    if (!place) return;
    setSharing(true);
    try {
      await shareCommunityPhoto(place, uri);
      haptics.success();
    } catch (problem) {
      Alert.alert(t('Paylaşılamadı'), problem instanceof Error ? tx(problem.message) : t('Tekrar dene.'));
    } finally {
      setSharing(false);
    }
  }

  function communityOptions(photo: CommunityPhoto) {
    Alert.alert(photo.author.name, photo.mine ? t('Bu fotoğrafı sen paylaştı.') : t('Bu fotoğrafı {name} paylaştı.', { name: photo.author.name }), [
      ...(photo.mine ? [{ text: t('Herkesten kaldır'), style: 'destructive' as const, onPress: () => {
        void deleteCommunityPhoto(placeId, photo.id).catch(() => Alert.alert(t('Kaldırılamadı'), t('Tekrar dene.')));
      } }] : [{ text: t('Şikâyet et'), onPress: () => {
        void social.report('photo:' + photo.id, 'yer fotoğrafı').then(() => Alert.alert(t('Teşekkürler'), t('Fotoğraf incelenecek.')))
          .catch(() => Alert.alert(t('Şikâyet gönderilemedi'), t(social.status === 'guest' ? 'Şikâyet göndermek için hesabınla giriş yap.' : 'İnternet bağlantını kontrol edip tekrar dene.')));
      } }]),
      { text: t('Kapat'), style: 'cancel' as const },
    ]);
  }

  async function choosePhoto() {
    if (pending.current || accountNeeded('share')) return;
    pending.current = true;
    setAdding(true);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.86 });
      const image = result.canceled ? undefined : result.assets[0];
      if (!image) return;
      await addUserPlacePhoto(placeId, image.uri);
      haptics.success();
      // Herkesle paylaş: fotoğraf bu yere bağlanır, diğer gezginler de görür.
      if (canShare) Alert.alert(t('Herkesle paylaşılsın mı?'), t('{name} sayfasında diğer gezginler de bu fotoğrafı görür. Adın fotoğrafın altında yazar.', { name: place?.name ?? t('Bu yer') }), [
        { text: t('Yalnız bende kalsın'), style: 'cancel' },
        { text: t('Paylaş'), onPress: () => { void share(image.uri); } },
      ]);
    } catch {
      Alert.alert(t('Fotoğraf eklenemedi'), t('Fotoğraflara erişimi veya cihazındaki boş alanı kontrol edip tekrar dene.'));
    } finally {
      pending.current = false;
      setAdding(false);
    }
  }

  function remove(uri: string) {
    Alert.alert(t('Fotoğraf kaldırılsın mı?'), t('Bu yer için eklediğin kopya cihazdan kaldırılacak.'), [
      { text: t('Vazgeç'), style: 'cancel' },
      { text: t('Kaldır'), style: 'destructive', onPress: () => {
        void removeUserPlacePhoto(placeId, uri).catch(() => {
          Alert.alert(t('Fotoğraf kaldırılamadı'), t('Tekrar deneyebilirsin.'));
        });
      } },
    ]);
  }

  return (
    <TravelPanel style={styles.gallery}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.title}>{t('Fotoğraflarım')}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={t('Mekâna fotoğraf ekle')}
          accessibilityState={{ disabled: adding, busy: adding }} disabled={adding} onPress={() => { void choosePhoto(); }}
          style={({ pressed }) => [styles.add, pressed && styles.pressed]}>
          <TravelMaterial radius={22} />
          {adding ? <ActivityIndicator size="small" color={travel.ink} />
            : <Ionicons name="camera-outline" size={19} color={travel.ink} />}
          <Text style={styles.addText}>{t('Fotoğraf ekle')}</Text>
        </Pressable>
      </View>
      {photos.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photos}>
        {photos.map(({ uri }, index) => (
          <View key={uri} style={styles.photoItem}>
            <Pressable accessibilityRole="button" accessibilityLabel={t('{n}. fotoğrafı göster', { n: index + 1 })}
              accessibilityState={{ selected: uri === activeUri }} onPress={() => onPreview(uri)}
              style={[styles.thumb, uri === activeUri && styles.active]}>
              <Image source={{ uri }} accessible={false} resizeMode="cover" style={styles.thumbImage} />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={t('{n}. fotoğrafı kaldır', { n: index + 1 })}
              onPress={() => remove(uri)} style={styles.remove}>
              <View style={styles.removeIcon}><Ionicons name="close" size={15} color={travel.ink} /></View>
            </Pressable>
          </View>
        ))}
      </ScrollView> : <Text style={styles.private}>{canShare ? t('Eklediğin fotoğraf cihazında saklanır; istersen herkesle paylaşırsın.') : t('Bu yere eklediğin fotoğraflar cihazında saklanır.')}</Text>}
      {sharing ? <View style={styles.sharing}><ActivityIndicator size="small" color={travel.ink} /><Text style={styles.private}>{t('Herkesle paylaşılıyor…')}</Text></View> : null}
      {community.length ? <>
        <Text accessibilityRole="header" style={[styles.title, styles.communityTitle]}>{t('Gezginlerin fotoğrafları')} · {community.length}</Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photos}>
          {community.map((photo) => <Pressable key={photo.id} accessibilityRole="button" accessibilityLabel={t('{name} fotoğrafı', { name: photo.author.name })}
            onPress={() => onPreview('c-' + photo.id)} onLongPress={() => communityOptions(photo)} delayLongPress={350} style={styles.communityItem}>
            <View style={[styles.thumb, activeUri === 'c-' + photo.id && styles.active]}>
              <Image source={{ uri: photo.url }} accessible={false} resizeMode="cover" style={styles.thumbImage} />
            </View>
            <Text style={styles.author} numberOfLines={1}>{photo.mine ? t('Sen') : photo.author.name}</Text>
          </Pressable>)}
        </ScrollView>
      </> : null}
    </TravelPanel>
  );
}

const styles = StyleSheet.create({
  gallery: { padding: 13, gap: 8, borderRadius: 26 },
  header: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { color: travel.ink, fontSize: 17, fontWeight: '800' },
  add: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 11, paddingVertical: 5,
    borderRadius: 22 },
  addText: { color: travel.ink, fontSize: 13, fontWeight: '700' },
  private: { color: travel.muted, fontSize: 13, lineHeight: 18 },
  photos: { gap: 8, paddingTop: 1 },
  photoItem: { width: 91, height: 78 },
  thumb: { width: 89, height: 76, borderWidth: 2, borderColor: travel.line, borderRadius: 13, overflow: 'hidden', backgroundColor: travel.subtle },
  thumbImage: { width: '100%', height: '100%' },
  active: { borderColor: travel.ink },
  remove: { position: 'absolute', top: 0, right: 0, width: 44, height: 44, justifyContent: 'flex-start', alignItems: 'flex-end', padding: 4 },
  removeIcon: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: travel.surface },
  pressed: { opacity: 0.75 },
  sharing: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  communityTitle: { fontSize: 15, marginTop: 4 },
  communityItem: { width: 91, gap: 3 },
  author: { color: travel.muted, fontSize: 12, fontWeight: '600' },
});
