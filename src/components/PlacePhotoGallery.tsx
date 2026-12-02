import { Ionicons } from '@react-native-vector-icons/ionicons';
import * as ImagePicker from 'expo-image-picker';
import { useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { haptics } from '../services/haptics';
import { addUserPlacePhoto, removeUserPlacePhoto } from '../services/placePhotoCollection';
import type { UserPlacePhoto } from '../services/placePhotoCollection';
import { TravelMaterial, TravelPanel, travel } from './TravelUI';

export function PlacePhotoGallery({ placeId, photos, activeUri, onPreview }: {
  placeId: string; photos: readonly UserPlacePhoto[]; activeUri?: string; onPreview: (uri: string) => void;
}) {
  const pending = useRef(false);
  const [adding, setAdding] = useState(false);

  async function choosePhoto() {
    if (pending.current) return;
    pending.current = true;
    setAdding(true);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.86 });
      const image = result.canceled ? undefined : result.assets[0];
      if (!image) return;
      await addUserPlacePhoto(placeId, image.uri);
      haptics.success();
    } catch {
      Alert.alert('Fotoğraf eklenemedi', 'Fotoğraflara erişimi veya cihazındaki boş alanı kontrol edip tekrar dene.');
    } finally {
      pending.current = false;
      setAdding(false);
    }
  }

  function remove(uri: string) {
    Alert.alert('Fotoğraf kaldırılsın mı?', 'Bu yer için eklediğin kopya cihazdan kaldırılacak.', [
      { text: 'Vazgeç', style: 'cancel' },
      { text: 'Kaldır', style: 'destructive', onPress: () => {
        void removeUserPlacePhoto(placeId, uri).catch(() => {
          Alert.alert('Fotoğraf kaldırılamadı', 'Tekrar deneyebilirsin.');
        });
      } },
    ]);
  }

  return (
    <TravelPanel style={styles.gallery}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.title}>Fotoğraflarım</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="Mekâna fotoğraf ekle"
          accessibilityState={{ disabled: adding, busy: adding }} disabled={adding} onPress={() => { void choosePhoto(); }}
          style={({ pressed }) => [styles.add, pressed && styles.pressed]}>
          <TravelMaterial radius={22} />
          {adding ? <ActivityIndicator size="small" color={travel.ink} />
            : <Ionicons name="camera-outline" size={19} color={travel.ink} />}
          <Text style={styles.addText}>Fotoğraf ekle</Text>
        </Pressable>
      </View>
      {photos.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photos}>
        {photos.map(({ uri }, index) => (
          <View key={uri} style={styles.photoItem}>
            <Pressable accessibilityRole="button" accessibilityLabel={(index + 1) + '. fotoğrafı göster'}
              accessibilityState={{ selected: uri === activeUri }} onPress={() => onPreview(uri)}
              style={[styles.thumb, uri === activeUri && styles.active]}>
              <Image source={{ uri }} accessible={false} resizeMode="cover" style={styles.thumbImage} />
            </Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel={(index + 1) + '. fotoğrafı kaldır'}
              onPress={() => remove(uri)} style={styles.remove}>
              <View style={styles.removeIcon}><Ionicons name="close" size={15} color={travel.ink} /></View>
            </Pressable>
          </View>
        ))}
      </ScrollView> : <Text style={styles.private}>Bu yere eklediğin fotoğraflar cihazında saklanır.</Text>}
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
});
