import { ProfileCover, CoverChoices } from './ProfileCover';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, TextInput, View } from 'react-native';
import { Pressable } from '../Pressable';
import { profileInitials } from '../../context/DiscoveryContext';
import { haptics } from '../../services/haptics';
import { TravelButton, TravelPanel, travel } from '../TravelUI';

import { t, tx } from '../../i18n';
type Props = {
  cover: number;
  onCover: (index: number) => void;
  name: string;
  bio: string;
  accent: string;
  photo?: string | null;
  accents: readonly { color: string; name: string }[];
  pickingPhoto: boolean;
  error?: string;
  /** Profil kartındaki gibi görünür (topluluk kullanıcı adı, il, gezgin seviyesi). */
  handle?: string;
  province?: string;
  level?: string;
  onName: (name: string) => void;
  onBio: (bio: string) => void;
  onAccent: (color: string) => void;
  onChoosePhoto: () => void;
  onRemovePhoto: () => void;
  onSave: () => void;
};

const nameLimit = 48;
const bioLimit = 160;
const { ink, muted, line, accent: profileTint } = travel;

/**
 * Profili düzenle (12 Aralık 2026, kullanıcı kararı: "profil sayfasının aynısı"): Profil ekranındaki kimlik kartının
 * birebir kopyası; her şey yerinde düzenlenir: portreye dokun → fotoğraf, ada dokun → yaz, yazına dokun → yaz.
 * Altında profil rengi noktaları ve kaydet.
 */
export function ProfileEditPanel({
  cover, onCover, name, bio, accent, photo, accents, pickingPhoto, error, handle, province, level,
  onName, onBio, onAccent, onChoosePhoto, onRemovePhoto, onSave,
}: Props) {
  const nameInput = useRef<ComponentRef<typeof TextInput>>(null);
  const bioInput = useRef<ComponentRef<typeof TextInput>>(null);
  const [failedPhoto, setFailedPhoto] = useState<string>();
  const [focus, setFocus] = useState<'name' | 'bio'>();
  const shownPhoto = photo && photo !== failedPhoto ? photo : undefined;
  const selectedName = accents.find((item) => item.color === accent)?.name;

  return <View style={styles.root}>
    <TravelPanel style={styles.identity}>
      <ProfileCover index={cover} accent={accent} />
      <CoverChoices index={cover} accent={accent} onChange={onCover} />
      <View style={[styles.identityRow,{padding:8,borderRadius:20,backgroundColor:accent+'0C'}]}>
        <Pressable accessibilityRole="button" accessibilityLabel={photo ? 'Fotoğrafı değiştir' : 'Fotoğraf seç'}
          accessibilityState={{ disabled: pickingPhoto, busy: pickingPhoto }} disabled={pickingPhoto} onPress={onChoosePhoto}
          style={({ pressed }) => pressed && styles.pressed}>
          <View style={[styles.portrait, { borderColor: accent, borderWidth: 2 }]}>
            {shownPhoto ? <Image source={{ uri: shownPhoto }} style={styles.portraitImage} accessible={false} onError={() => setFailedPhoto(shownPhoto)} />
              : <Text style={styles.initials}>{profileInitials(name || 'Gezgin')}</Text>}
          </View>
          <View style={[styles.camera, { backgroundColor: accent }]} pointerEvents="none">
            {pickingPhoto ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Ionicons name="camera" size={12} color="#FFFFFF" />}
          </View>
        </Pressable>
        <View style={styles.flex}>
          <Pressable onPress={() => nameInput.current?.focus()} style={[styles.editable, focus === 'name' && styles.editing]}>
            <TextInput ref={nameInput} accessibilityLabel={t('Ad')} autoComplete="name" textContentType="name"
              autoCapitalize="words" autoCorrect={false} value={name} onChangeText={onName}
              onFocus={() => setFocus('name')} onBlur={() => setFocus(undefined)}
              maxLength={nameLimit} placeholder={t('Adın')} placeholderTextColor={travel.faint} style={styles.name}
              returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => bioInput.current?.focus()} />
            {focus === 'name' ? null : <Ionicons name="pencil" size={14} color={muted} />}
          </Pressable>
          {handle ? <Text style={styles.handle} numberOfLines={1}>@{handle}</Text> : null}
          <View style={styles.identityMeta}>
            {province ? <View style={styles.location}>
              <Ionicons name="location-outline" size={15} color={profileTint} />
              <Text style={styles.locationName}>{tx(province)}</Text>
            </View> : null}
            {level ? <Text style={styles.level}>{tx(level)}</Text> : null}
          </View>
        </View>
      </View>
      <Pressable onPress={() => bioInput.current?.focus()} style={[styles.editable, styles.bioBox, focus === 'bio' && styles.editing]}>
        <TextInput ref={bioInput} accessibilityLabel={t('Hakkında')} value={bio} onChangeText={onBio}
          onFocus={() => setFocus('bio')} onBlur={() => setFocus(undefined)}
          multiline maxLength={bioLimit} placeholder={t('Kendinden kısaca bahset')} placeholderTextColor={travel.faint} style={styles.bio} />
        {focus === 'bio' ? <Text style={styles.counter}>{bioLimit - bio.length}</Text> : <Ionicons name="pencil" size={14} color={muted} style={styles.bioPencil} />}
      </Pressable>
      {photo ? <Pressable accessibilityRole="button" accessibilityLabel={t('Fotoğrafı kaldır')} disabled={pickingPhoto}
        onPress={() => { haptics.selection(); onRemovePhoto(); }} style={({ pressed }) => [styles.remove, pressed && styles.pressed]}>
        <Ionicons name="trash-outline" size={15} color={muted} />
        <Text style={styles.removeText}>{t('Fotoğrafı kaldır')}</Text>
      </Pressable> : null}
    </TravelPanel>

    <Text style={styles.hint}>{t('Fotoğrafa, adına ya da yazına dokunarak düzenle.')}</Text>

    {accents.length ? <TravelPanel style={styles.colors}>
      <View style={styles.colorsHead}>
        <Text accessibilityRole="header" style={styles.colorsTitle}>{t('Profil rengi')}</Text>
        {selectedName ? <Text style={styles.colorsName}>{tx(selectedName)}</Text> : null}
      </View>
      <View style={styles.swatches} accessibilityRole="radiogroup" accessibilityLabel={t('Profil rengi')}>
        {accents.map(({ color, name: label }) => {
          const selected = color === accent;
          return <Pressable key={color} accessibilityRole="radio" accessibilityLabel={label} accessibilityState={{ selected, checked: selected }}
            onPress={() => { haptics.selection(); onAccent(color); }} hitSlop={4}
            style={({ pressed }) => [styles.swatch, selected && { borderColor: color }, pressed && styles.pressed]}>
            <View style={[styles.dot, { backgroundColor: color }]}>
              {selected ? <Ionicons name="checkmark" size={16} color="#FFFFFF" /> : null}
            </View>
          </Pressable>;
        })}
      </View>
    </TravelPanel> : null}

    {error ? <View style={styles.errorBox}>
      <Ionicons name="alert-circle-outline" size={19} color="#8B392C" accessible={false} />
      <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>{tx(error)}</Text>
    </View> : null}

    <TravelButton title={t('Değişiklikleri kaydet')} icon="checkmark" busy={pickingPhoto} onPress={onSave} />
  </View>;
}

const styles = StyleSheet.create({
  root: { width: '100%', maxWidth: 600, alignSelf: 'center', gap: 12 },
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.67 },
  // Profil ekranındaki kimlik kartıyla aynı ölçüler (ProfileScreen styles.identity…).
  identity: { gap: 13, padding: 11, borderRadius: 30 },
  identityRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 63 },
  portrait: { width: 70, height: 70, borderRadius: 35, borderCurve: 'continuous', backgroundColor: '#EDE4FB',
    overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  portraitImage: { width: '100%', height: '100%' },
  initials: { color: ink, fontSize: 25, fontWeight: '800', letterSpacing: -0.55 },
  camera: { position: 'absolute', right: -4, bottom: -4, width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: '#FFFFFF',
    alignItems: 'center', justifyContent: 'center' },
  editable: { flexDirection: 'row', alignItems: 'center', gap: 6, marginHorizontal: -6, paddingHorizontal: 6, borderRadius: 10,
    borderWidth: 1, borderColor: 'transparent' },
  editing: { borderColor: line, backgroundColor: travel.ice },
  name: { flex: 1, minWidth: 0, color: ink, fontSize: 25, lineHeight: 30, fontWeight: '900', letterSpacing: -0.65, padding: 0, margin: 0 },
  handle: { color: muted, fontSize: 13, lineHeight: 18, marginTop: 1 },
  identityMeta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 9, rowGap: 3, marginTop: 4 },
  location: { flexDirection: 'row', alignItems: 'center', gap: 3, maxWidth: '100%' },
  locationName: { flexShrink: 1, color: profileTint, fontSize: 13, fontWeight: '700' },
  level: { color: muted, fontSize: 12, fontWeight: '700' },
  bioBox: { alignItems: 'flex-start', paddingVertical: 4 },
  bio: { flex: 1, minWidth: 0, minHeight: 21, fontSize: 15, lineHeight: 21, color: ink, padding: 0, margin: 0, textAlignVertical: 'top' },
  bioPencil: { marginTop: 3 },
  counter: { color: muted, fontSize: 12, fontWeight: '700', marginTop: 2, fontVariant: ['tabular-nums'] },
  remove: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 32 },
  removeText: { color: muted, fontSize: 13, fontWeight: '700' },
  hint: { color: muted, fontSize: 13, textAlign: 'center', marginTop: -4 },
  colors: { gap: 10, padding: 14, borderRadius: 27 },
  colorsHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  colorsTitle: { color: ink, fontSize: 16, fontWeight: '800' },
  colorsName: { color: muted, fontSize: 13, fontWeight: '700' },
  swatches: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 8 },
  swatch: { width: 40, height: 40, borderRadius: 20, borderWidth: 2, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  dot: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  errorBox: { flexDirection: 'row', alignItems: 'center', padding: 10, gap: 7, backgroundColor: '#FBEDE5', borderRadius: 14 },
  error: { flex: 1, color: '#803225', fontSize: 13.5, lineHeight: 19, fontWeight: '600' },
});
