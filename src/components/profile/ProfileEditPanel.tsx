import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { ActivityIndicator, Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { profileInitials } from '../../context/DiscoveryContext';
import { TravelButton, TravelMaterial, travel } from '../TravelUI';

type Props = {
  name: string;
  bio: string;
  accent: string;
  photo?: string | null;
  accents: readonly { color: string; name: string }[];
  pickingPhoto: boolean;
  error?: string;
  onName: (name: string) => void;
  onBio: (bio: string) => void;
  onAccent: (color: string) => void;
  onChoosePhoto: () => void;
  onRemovePhoto: () => void;
  onSave: () => void;
};

const nameLimit = 48;
const bioLimit = 160;

export function ProfileEditPanel({
  name, bio, accent, photo, accents, pickingPhoto, error,
  onName, onBio, onAccent, onChoosePhoto, onRemovePhoto, onSave,
}: Props) {
  const bioInput = useRef<ComponentRef<typeof TextInput>>(null);
  const [failedPhoto, setFailedPhoto] = useState<string>();
  const shownPhoto = photo && photo !== failedPhoto ? photo : undefined;
  const selectedName = accents.find((item) => item.color === accent)?.name;
  const photoLabel = photo ? 'Fotoğrafı değiştir' : 'Fotoğraf seç';

  return <View style={styles.paper}>
    <TravelMaterial radius={25} />
    <View style={styles.identity}>
      <Pressable accessibilityRole="button" accessibilityLabel={photoLabel} accessibilityHint="Profil fotoğrafı için arşivi açar"
        accessibilityState={{ disabled: pickingPhoto, busy: pickingPhoto }} disabled={pickingPhoto} onPress={onChoosePhoto}
        style={({ pressed }) => [styles.photoPick, pressed && styles.pressed]}>
        <View style={styles.avatarAction}>
          <View style={styles.portrait}>
            {shownPhoto ? <Image source={{ uri: shownPhoto }} style={styles.image} resizeMode="cover" fadeDuration={0}
              accessible={false} onError={() => setFailedPhoto(shownPhoto)} />
              : <Text style={styles.initials} allowFontScaling={false}>{profileInitials(name) || <Ionicons name="person-outline" size={28} color={travel.pine} />}</Text>}
          </View>
          <View style={styles.cameraBadge} pointerEvents="none" importantForAccessibility="no-hide-descendants">
            {pickingPhoto ? <ActivityIndicator size="small" color={travel.inverse} /> : <Ionicons name="camera-outline" size={16} color={travel.inverse} />}
          </View>
        </View>
        <View style={styles.identityCopy}>
          <Text style={styles.label}>Profil fotoğrafı</Text>
          <Text style={styles.photoCaption}>{pickingPhoto ? 'Fotoğraf arşivi açılıyor…' : photoLabel}</Text>
        </View>
        <Ionicons name="chevron-forward" size={17} color={travel.faint} accessible={false} />
      </Pressable>
      {photo ? <Pressable accessibilityRole="button" accessibilityLabel="Fotoğrafı kaldır"
        accessibilityState={{ disabled: pickingPhoto }} disabled={pickingPhoto} onPress={onRemovePhoto}
        style={({ pressed }) => [styles.remove, pressed && styles.pressed]}>
        <Ionicons name="trash-outline" size={16} color={travel.muted} accessible={false} />
        <Text style={styles.removeText}>Fotoğrafı kaldır</Text>
      </Pressable> : null}
    </View>

    <View style={styles.fields}>
      <View style={styles.field}>
        <Text style={styles.label}>Ad</Text>
        <TextInput accessibilityLabel="Ad" autoComplete="name" textContentType="name"
          autoCapitalize="words" autoCorrect={false} value={name} onChangeText={onName}
          maxLength={nameLimit} placeholder="Profilinde görünecek ad" placeholderTextColor={travel.faint} style={styles.input}
          returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => bioInput.current?.focus()} />
      </View>
      <View style={styles.field}>
        <View style={styles.fieldHeading}>
          <Text style={styles.label}>Hakkında</Text>
          <Text style={styles.counter}>{bio.length} / {bioLimit}</Text>
        </View>
        <TextInput ref={bioInput} accessibilityLabel="Hakkında" value={bio} onChangeText={onBio}
          multiline maxLength={bioLimit} placeholder="Kendinden kısaca bahset" placeholderTextColor={travel.faint}
          style={[styles.input, styles.bio]} />
      </View>
    </View>

    {accents.length ? <View style={styles.colors}>
      <View style={styles.fieldHeading}>
        <Text accessibilityRole="header" style={styles.label}>Profil rengi</Text>
        {selectedName ? <Text style={styles.selectedName}>{selectedName}</Text> : null}
      </View>
      <View style={styles.swatches} accessibilityRole="radiogroup" accessibilityLabel="Profil rengi">
        {accents.map(({ color, name: label }) => {
          const selected = color === accent;
          return <Pressable key={color} accessibilityRole="radio" accessibilityLabel={label}
            accessibilityState={{ selected, checked: selected }} onPress={() => onAccent(color)}
            style={({ pressed }) => [styles.swatch, selected && styles.swatchSelected, pressed && styles.pressed]}>
            <View style={[styles.color, { backgroundColor: color }]}>
              {selected ? <View style={styles.check}><Ionicons name="checkmark" size={15} color={travel.ink} /></View> : null}
            </View>
          </Pressable>;
        })}
      </View>
    </View> : null}

    {error ? <View style={styles.errorBox}>
      <Ionicons name="alert-circle-outline" size={19} color="#8B392C" accessible={false} />
      <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>{error}</Text>
    </View> : null}

    <TravelButton title="Değişiklikleri kaydet" icon="checkmark" busy={pickingPhoto} onPress={onSave} />
  </View>;
}

const styles = StyleSheet.create({
  paper: { width: '100%', maxWidth: 600, alignSelf: 'center', padding: 15, gap: 16, borderRadius: 25, borderCurve: 'continuous' },
  identity: { paddingBottom: 13, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: travel.line },
  photoPick: { flexDirection: 'row', alignItems: 'center', columnGap: 14 },
  avatarAction: { width: 78, height: 78, alignItems: 'center', justifyContent: 'center' },
  portrait: { width: 72, height: 72, borderRadius: 36, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth,
    borderColor: travel.line, backgroundColor: travel.mint, alignItems: 'center', justifyContent: 'center' },
  image: { width: '100%', height: '100%' },
  initials: { color: travel.pine, fontSize: 24, fontWeight: '800' },
  cameraBadge: { position: 'absolute', right: 0, bottom: 0, width: 29, height: 29, borderRadius: 15,
    backgroundColor: travel.pine, borderWidth: 2, borderColor: travel.surface, alignItems: 'center', justifyContent: 'center' },
  identityCopy: { minWidth: 0, flex: 1, gap: 3, alignItems: 'flex-start' },
  photoCaption: { color: travel.pine, fontSize: 13, lineHeight: 18, fontWeight: '700' },
  remove: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 44, paddingHorizontal: 3, marginLeft: 89 },
  removeText: { color: travel.muted, fontSize: 13, lineHeight: 17, fontWeight: '700' },
  fields: { gap: 14 },
  field: { gap: 6 },
  fieldHeading: { flexDirection: 'row', flexWrap: 'wrap', gap: 4, alignItems: 'baseline', justifyContent: 'space-between' },
  label: { color: travel.ink, fontSize: 16, lineHeight: 21, fontWeight: '800' },
  input: { color: travel.ink, borderColor: travel.line, borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 18, borderCurve: 'continuous', minHeight: 48, paddingVertical: 9,
    paddingHorizontal: 12, fontSize: 16, lineHeight: 22, backgroundColor: travel.ice },
  bio: { minHeight: 85, textAlignVertical: 'top' },
  counter: { color: travel.muted, fontSize: 12.5, fontWeight: '600' },
  colors: { gap: 7 },
  selectedName: { color: travel.muted, fontSize: 13, fontWeight: '700' },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  swatch: { width: 47, height: 47, borderRadius: 24, borderWidth: 1.5, borderColor: travel.line,
    alignItems: 'center', justifyContent: 'center' },
  swatchSelected: { borderColor: travel.pine, borderWidth: 2 },
  color: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  check: { width: 20, height: 20, borderRadius: 10, backgroundColor: travel.surface, alignItems: 'center', justifyContent: 'center' },
  errorBox: { flexDirection: 'row', alignItems: 'center', padding: 9, gap: 7, backgroundColor: '#FBEDE5', borderRadius: 12 },
  error: { flex: 1, color: '#803225', fontSize: 13.5, lineHeight: 19, fontWeight: '600' },
  pressed: { opacity: 0.64 },
});
