import { Ionicons } from '@react-native-vector-icons/ionicons';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, TextInput, View } from 'react-native';
import { Pressable } from './Pressable';
import type { NewDiscovery } from '../context/DiscoveryContext';
import { parsePlaceCoordinates } from '../data/places';
import type { PlaceKind } from '../data/places';
import type { GeoPoint } from '../services/geocoding';
import { deletePhoto, storePhoto } from '../services/localPhotos';
import { haptics } from '../services/haptics';
import { brand, colors, radius, spacing, type } from '../theme';
import { ActionButton, Choice, IconButton, ui } from './ScreenKit';
import { Sheet } from './Sheet';
import { TravelButton, TravelIconButton, TravelMaterial, travel } from './TravelUI';

import { t, tx } from '../i18n';
type Props = {
  visible: boolean;
  region: string;
  initialPoint?: GeoPoint;
  appearance?: 'minimal';
  mode?: 'story' | 'post';
  /** Topluluğa giden paylaşım: kitle seçimi. Verilirse sayfa not değil paylaşım olarak yazılır. */
  audience?: ReactNode;
  /** Paylaşımı kimin göreceği (grupta: açık grupsa herkes). Verilmezse kitleye göre yazılır. */
  seenBy?: string;
  onClose: () => void;
  onSubmit: (discovery: NewDiscovery) => void;
};

export function AddDiscoveryModal({ visible, region, initialPoint, appearance, mode = 'post', audience, seenBy, onClose, onSubmit }: Props) {
  const [name, setName] = useState('');
  const [area, setArea] = useState('');
  const [coordinates, setCoordinates] = useState('');
  const [hasLocation, setHasLocation] = useState(false);
  const [description, setDescription] = useState('');
  const [kind, setKind] = useState<PlaceKind>('Gizli seyir noktası');
  const [photo, setPhoto] = useState<ImagePicker.ImagePickerAsset>();
  const [picking, setPicking] = useState(false);
  const [error, setError] = useState('');
  const saving = useRef(false);
  const locationVisible = Boolean(initialPoint) || hasLocation;
  const story = mode === 'story';

  useEffect(() => {
    if (!visible) return;
    if (initialPoint) {
      setArea(region);
      setCoordinates(initialPoint.latitude.toFixed(6) + ', ' + initialPoint.longitude.toFixed(6));
    }
    setError('');
  }, [visible, region, initialPoint]);

  async function choosePhoto() {
    if (picking) return;
    setPicking(true);
    setError('');
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.82 });
      if (!result.canceled) setPhoto(result.assets[0]);
    } catch {
      setError(t('Fotoğraf arşivi açılamadı.'));
    } finally {
      setPicking(false);
    }
  }

  function submit() {
    if (saving.current || picking) return;
    if (story && !photo) {
      haptics.warning();
      setError(t('Hikâyene bir fotoğraf ekle.'));
      return;
    }
    const coordinateInput = locationVisible ? coordinates.trim() : '';
    if ((initialPoint || coordinateInput) && !name.trim()) {
      haptics.warning();
      setError(t('Haritada görünecek keşif noktasına bir ad ver.'));
      return;
    }
    if (!name.trim() && !description.trim() && !photo) {
      haptics.warning();
      setError(t('Bir fotoğraf ekle veya kısa bir not yaz.'));
      return;
    }
    if ((initialPoint || coordinateInput)
      && (!/^-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?$/.test(coordinateInput) || !parsePlaceCoordinates(coordinateInput))) {
      haptics.warning();
      setError(t('Koordinatı enlem, boylam biçiminde yaz. Örneğin 38.59, 27.42.'));
      return;
    }
    saving.current = true;
    let photoUri: string | undefined;
    try {
      photoUri = photo ? storePhoto(photo.uri) : undefined;
      onSubmit({
        name, region: locationVisible ? area : '', coordinates: coordinateInput || undefined, description, kind, photoUri,
        photoAspectRatio: photo && photo.height > 0 && photo.width > 0 ? photo.width / photo.height : undefined,
        isStory: story || undefined,
      });
      setName('');
      setArea('');
      setCoordinates('');
      setDescription('');
      setPhoto(undefined);
      setHasLocation(false);
      setKind('Gizli seyir noktası');
      haptics.success();
      onClose();
    } catch {
      if (photoUri) deletePhoto(photoUri);
      setError(photo ? t('Fotoğraf kaydedilemedi. Başka bir fotoğraf seçip tekrar dene.') : t('Not kaydedilemedi. Tekrar dene.'));
    } finally {
      saving.current = false;
    }
  }

  const minimal = appearance === 'minimal';
  const RemoveButton = minimal ? TravelIconButton : IconButton;
  const submitTitle = story ? t('Hikâyeyi ekle') : audience ? t('Paylaş') : initialPoint ? t('Keşfi kaydet') : t('Notu kaydet');
  return <Sheet title={story ? t('Yeni hikâye') : audience ? t('Yeni paylaşım') : t('Yeni keşif notu')} visible={visible} onClose={onClose} appearance={appearance} avoidKeyboard>
    <View style={styles.form}>
      <View style={[styles.media, minimal && styles.glassMedia]}>
        {photo ? <Image source={{ uri: photo.uri }} style={styles.preview} accessibilityLabel={t('Seçili fotoğraf')} /> : null}
        <Pressable accessibilityRole="button" accessibilityLabel={photo ? t('Fotoğrafı değiştir') : t('Fotoğraf ekle')}
          accessibilityState={{ busy: picking, disabled: picking }} disabled={picking} onPress={() => { void choosePhoto(); }}
          style={({ pressed }) => [photo ? styles.replace : styles.photoButton, pressed && ui.pressed]}>
          {minimal ? <TravelMaterial radius={photo ? 22 : 27} /> : null}
          {picking ? <ActivityIndicator color={minimal ? travel.ink : brand.navy} /> : <Ionicons name={photo ? 'images-outline' : 'image-outline'} size={photo ? 20 : 26} color={minimal ? travel.ink : brand.navy} />}
          {photo ? null : <Text style={[styles.photoLabel, minimal && styles.minimalText]}>{t('Fotoğraf ekle')}</Text>}
        </Pressable>
        {photo ? <View style={styles.removePhoto}>
          <RemoveButton icon="close" label={t('Fotoğrafı kaldır')} onPress={() => setPhoto(undefined)} />
        </View> : null}
      </View>
      <Field label={initialPoint || (locationVisible && coordinates.trim()) ? t('Nokta adı') : t('Başlık (isteğe bağlı)')} value={name}
        onChange={setName} placeholder={t('Göl kıyısında bir akşam')} max={80} minimal={minimal} />
      <Field label={audience ? t('Ne anlatmak istersin?') : t('Keşif notu')} value={description} onChange={setDescription} placeholder={t('Burada neyi keşfettin?')} max={420} multiline minimal={minimal} />
      {!initialPoint ? <Pressable accessibilityRole="button" accessibilityState={{ expanded: locationVisible }}
        onPress={() => {
          setError('');
          if (locationVisible) { setArea(''); setCoordinates(''); }
          setHasLocation(!locationVisible);
        }}
        style={({ pressed }) => [styles.locationToggle, minimal && styles.glassLocation, pressed && ui.pressed]}>
        {minimal ? <TravelMaterial radius={24} /> : null}
        <Ionicons name="location-outline" size={20} color={minimal ? travel.pine : brand.navy} />
        <Text style={[styles.locationLabel, minimal && styles.minimalText]}>{locationVisible ? t('Konumu kaldır') : t('Konum ekle')}</Text>
        {locationVisible ? null : <Text style={styles.optional}>{t('İsteğe bağlı')}</Text>}
        <Ionicons name={locationVisible ? 'close' : 'add'} size={18} color={colors.muted} />
      </Pressable> : null}
      {locationVisible ? <View style={styles.locationFields}>
        <Field label={t('Bölge')} value={area} onChange={setArea} placeholder={region || t('Şehir veya bölge')} max={75} minimal={minimal} />
        <Field label={initialPoint ? t('Koordinat') : t('Koordinat (isteğe bağlı)')} value={coordinates} onChange={setCoordinates} placeholder="38.59, 27.42" max={45} minimal={minimal} />
        {initialPoint || coordinates.trim() ? <View style={styles.row}>{(['Gizli seyir noktası', 'Keşif adayı'] as const).map((item) =>
          <Choice label={item} key={item} selected={kind === item} onPress={() => setKind(item)} />)}</View> : null}
      </View> : null}
      {audience}
      {error ? <Text accessibilityLiveRegion="polite" style={styles.error}>{tx(error)}</Text> : null}
      {minimal ? <TravelButton icon="checkmark" title={submitTitle} busy={picking} onPress={submit} />
        : <ActionButton icon="checkmark" title={submitTitle} busy={picking} onPress={submit} />}
      <Text style={styles.privacy}>{seenBy ? seenBy : audience ? story ? t('Hikâyen 24 saat görünür.') : t('Paylaşımını yalnız seçtiğin kişiler görür.')
        : story ? t('Hikâyen bu cihazda saklanır ve hikâye şeridinde 24 saat görünür.') : t('Not ve fotoğraf bu cihazda saklanır.')}</Text>
    </View>
  </Sheet>;
}

function Field({ label, value, onChange, placeholder, max, multiline, minimal }: {
  label: string; value: string; onChange: (value: string) => void; placeholder: string; max: number; multiline?: boolean; minimal: boolean;
}) {
  return <View style={styles.field}>
    <Text style={[styles.label, minimal && styles.minimalText]}>{tx(label)}</Text>
    <TextInput accessibilityLabel={tx(label)} value={value} onChangeText={onChange} placeholder={tx(placeholder)} placeholderTextColor={minimal ? travel.muted : colors.muted}
      maxLength={max} multiline={multiline} style={[styles.input, minimal && styles.glassInput, multiline && styles.multiline]} />
  </View>;
}

const styles = StyleSheet.create({
  form: { gap: spacing.md },
  minimalText: { color: travel.ink },
  glassMedia: { borderRadius: 27, borderCurve: 'continuous', backgroundColor: 'transparent', borderColor: '#FFFFFFB8' },
  glassLocation: { borderRadius: 24, borderCurve: 'continuous', backgroundColor: 'transparent', borderColor: 'transparent' },
  glassInput: { borderRadius: 21, borderCurve: 'continuous', minHeight: 50, paddingHorizontal: 14, backgroundColor: '#FFFFFFD0', borderColor: '#FFFFFFBD', color: travel.ink },
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.xs },
  media: { width: '100%', backgroundColor: colors.surface, borderRadius: radius.lg, overflow: 'hidden', borderColor: colors.line, borderWidth: StyleSheet.hairlineWidth },
  preview: { width: '100%', aspectRatio: 1.6 },
  photoButton: { minHeight: 108, justifyContent: 'center', alignItems: 'center', gap: spacing.xs },
  photoLabel: { ...type.headline, color: brand.navy },
  replace: { position: 'absolute', left: spacing.sm, bottom: spacing.sm, width: 44, height: 44, borderRadius: 22,
    backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center' },
  removePhoto: { position: 'absolute', right: spacing.sm, top: spacing.sm, borderRadius: 22, backgroundColor: colors.surface },
  locationToggle: { flexDirection: 'row', alignItems: 'center', minHeight: 48, paddingHorizontal: spacing.sm, gap: spacing.xs,
    backgroundColor: colors.surface, borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line },
  locationLabel: { ...type.headline, color: brand.navy, flex: 1 },
  optional: { ...type.caption, color: colors.muted },
  locationFields: { gap: spacing.sm },
  field: { gap: 6 },
  label: { ...type.caption, fontWeight: '700', color: brand.navy },
  input: { minHeight: 48, borderRadius: radius.md, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.line, backgroundColor: colors.surface, color: colors.ink, fontSize: 16, paddingHorizontal: spacing.sm },
  multiline: { minHeight: 86, paddingTop: spacing.sm, textAlignVertical: 'top', lineHeight: 22 },
  error: { color: colors.coral, fontSize: 14 },
  privacy: { ...type.caption, color: colors.muted, textAlign: 'center', paddingBottom: spacing.xs },
});
