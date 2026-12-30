import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useEffect, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { ActivityIndicator, Keyboard, Platform, ScrollView, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { dual } from '../../appearance/darkColors';
import { t, tType, tx } from '../../i18n';
import { Alert } from '../../services/appAlert';
import { haptics } from '../../services/haptics';
import { AccountBadge, type Marked } from '../PlusBadge';
import { Pressable } from '../Pressable';
import { TravelPanel, TravelTabs, travel } from '../TravelUI';
import { CoverChoices, ProfileCover } from './ProfileCover';
import { ProfilePortrait } from './ProfileIdentity';

type Props = {
  cover: number;
  onCover: (index: number) => void;
  name: string;
  bio: string;
  accent: string;
  photo?: string | null;
  marks: Marked;
  accents: readonly { color: string; name: string }[];
  pickingPhoto: boolean;
  error?: string;
  /** Topluluk kullanıcı adı: burada yalnız görünür. */
  handle?: string;
  onName: (name: string) => void;
  onBio: (bio: string) => void;
  onAccent: (color: string) => void;
  onChoosePhoto: () => void;
  onRemovePhoto: () => void;
};

const nameLimit = 48;
const bioLimit = 160;
const { ink, muted, line } = travel;
const sections = ['info', 'look'] as const;
const sectionLabels = { info: 'Bilgiler', look: 'Görünüm' };

function useKeyboardOpen() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const ios = Platform.OS === 'ios';
    const shown = Keyboard.addListener(ios ? 'keyboardWillShow' : 'keyboardDidShow', () => setOpen(true));
    const hidden = Keyboard.addListener(ios ? 'keyboardWillHide' : 'keyboardDidHide', () => setOpen(false));
    return () => { shown.remove(); hidden.remove(); };
  }, []);
  return open;
}

/**
 * Profili düzenle: üstte profilin canlı hâli, altında iki bölüm (bilgiler, görünüm). Her ikisi de önizlemeyle birlikte tek
 * ekrana sığar. Klavye açılınca önizleme çekilir, bütün alanlar görünür kalır. "Kaydet" sayfanın altında sabittir.
 */
export function ProfileEditPanel({
  cover, onCover, name, bio, accent, photo, marks, accents, pickingPhoto, error, handle,
  onName, onBio, onAccent, onChoosePhoto, onRemovePhoto,
}: Props) {
  const { fontScale, height } = useWindowDimensions();
  const bioInput = useRef<ComponentRef<typeof TextInput>>(null);
  const [section, setSection] = useState<keyof typeof sectionLabels>('info');
  const typing = useKeyboardOpen();
  const stacked = fontScale > 1.25;
  const selectedName = accents.find((item) => item.color === accent)?.name;
  const shownName = name.trim() || t('Adın');

  function pressPhoto() {
    haptics.selection();
    if (!photo) { onChoosePhoto(); return; }
    Alert.alert(t('Profil fotoğrafı'), undefined, [
      { text: t('Fotoğrafı değiştir'), onPress: onChoosePhoto },
      { text: t('Fotoğrafı kaldır'), style: 'destructive', onPress: onRemovePhoto },
      { text: t('Vazgeç'), style: 'cancel' },
    ]);
  }

  return <View style={styles.root}>
    {typing ? null : <View style={styles.preview}>
      <View style={{ height: height < 700 ? 84 : 112 }}><ProfileCover index={cover} accent={accent} /></View>
      <View style={styles.previewBody}>
        <Pressable accessibilityRole="button" accessibilityLabel={photo ? t('Fotoğrafı değiştir') : t('Fotoğraf ekle')}
          accessibilityState={{ disabled: pickingPhoto, busy: pickingPhoto }} disabled={pickingPhoto} onPress={pressPhoto} style={styles.portrait}>
          <ProfilePortrait name={name} uri={photo} accent={accent} size={86} rim={4} />
          <View style={[styles.camera, { backgroundColor: accent }]} pointerEvents="none">
            {pickingPhoto ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Ionicons name="camera" size={15} color="#FFFFFF" />}
          </View>
        </Pressable>
        <View style={styles.previewName}>
          <Text style={[styles.name, !name.trim() && styles.nameEmpty]} numberOfLines={1}>{shownName}</Text>
          <AccountBadge of={marks} size={19} />
        </View>
        {handle ? <Text style={styles.previewHandle} numberOfLines={1}>@{handle}</Text> : null}
        {bio ? <Text style={styles.previewBio} numberOfLines={2}>{bio}</Text> : null}
      </View>
    </View>}

    {error ? <View style={styles.errorBox}>
      <Ionicons name="alert-circle-outline" size={19} color="#8B392C" accessible={false} />
      <Text accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>{tx(error)}</Text>
    </View> : null}

    {typing ? null : <TravelTabs values={sections} value={section} onChange={setSection} labels={sectionLabels} />}

    {section === 'info' ? <TravelPanel style={styles.fields}>
      <View style={[styles.row, stacked && styles.rowStacked]}>
        <Text style={[styles.label, stacked && styles.labelStacked]}>{t('Ad')}</Text>
        <TextInput accessibilityLabel={t('Ad')} autoComplete="name" textContentType="name" autoCapitalize="words" autoCorrect={false}
          value={name} onChangeText={onName} maxLength={nameLimit} placeholder={t('Adın')} placeholderTextColor={travel.faint} style={[styles.input, !stacked && styles.flex]}
          returnKeyType="next" submitBehavior="submit" onSubmitEditing={() => bioInput.current?.focus()} />
      </View>
      {handle ? <View style={[styles.row, stacked && styles.rowStacked]}>
        <Text style={[styles.label, stacked && styles.labelStacked]}>{t('Kullanıcı adı')}</Text>
        <Text style={[styles.input, styles.handle]} numberOfLines={1}>@{handle}</Text>
      </View> : null}
      <View style={[styles.rowStacked, styles.lastRow]}>
        <View style={styles.bioHead}>
          <Text style={[styles.label, styles.labelStacked]}>{tType('Hakkında')}</Text>
          <Text style={styles.counter}>{bioLimit - bio.length}</Text>
        </View>
        <TextInput ref={bioInput} accessibilityLabel={tType('Hakkında')} value={bio} onChangeText={onBio} multiline maxLength={bioLimit}
          placeholder={t('Kendinden kısaca bahset')} placeholderTextColor={travel.faint} style={[styles.input, styles.bio]} />
      </View>
    </TravelPanel> : <TravelPanel style={styles.look}>
      <Text accessibilityRole="header" style={styles.title}>{t('Kapak')}</Text>
      <CoverChoices index={cover} accent={accent} onChange={(index) => { haptics.selection(); onCover(index); }} />
      <Text accessibilityRole="header" style={[styles.title, styles.nextTitle]}>{t('Profil rengi')}{selectedName ? <Text style={styles.titleNote}>{'  ' + tx(selectedName)}</Text> : null}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={styles.swatchStrip} contentContainerStyle={styles.swatches}
        accessibilityRole="radiogroup" accessibilityLabel={t('Profil rengi')}>
        {accents.map(({ color, name: label }) => {
          const selected = color === accent;
          return <Pressable key={color} accessibilityRole="radio" accessibilityLabel={tx(label)} accessibilityState={{ selected, checked: selected }}
            onPress={() => { haptics.selection(); onAccent(color); }} style={({ pressed }) => [styles.swatch, pressed && styles.pressed]}>
            <View style={[styles.swatchRing, selected && { borderColor: color }]}>
              <View style={[styles.dot, { backgroundColor: color }]}>{selected ? <Ionicons name="checkmark" size={16} color="#FFFFFF" /> : null}</View>
            </View>
          </Pressable>;
        })}
      </ScrollView>
    </TravelPanel>}
  </View>;
}

const styles = StyleSheet.create({
  root: { width: '100%', maxWidth: 600, alignSelf: 'center', gap: 12 },
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.7 },
  preview: { borderRadius: 28, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: travel.background, borderWidth: 1, borderColor: '#E7DFF5' },
  // Portre profildeki gibi kapağın kenarına oturur, çerçevesi gövdenin rengindedir.
  previewBody: { alignItems: 'center', paddingHorizontal: 18, paddingBottom: 14, borderTopLeftRadius: 22, borderTopRightRadius: 22, marginTop: -20, backgroundColor: travel.background },
  portrait: { marginTop: -47 },
  camera: { position: 'absolute', end: 2, bottom: 2, width: 32, height: 32, borderRadius: 16, borderWidth: 3, borderColor: dual('#F8F5FE', '#0F0A1B'), alignItems: 'center', justifyContent: 'center' },
  previewName: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 4, maxWidth: '100%' },
  name: { flexShrink: 1, color: ink, fontSize: 23, lineHeight: 29, fontWeight: '900', letterSpacing: -0.7 },
  nameEmpty: { color: travel.faint },
  previewHandle: { color: muted, fontSize: 13.5, lineHeight: 18, fontWeight: '500' },
  previewBio: { color: ink, fontSize: 14, lineHeight: 19, textAlign: 'center', marginTop: 5 },
  fields: { borderRadius: 24, paddingHorizontal: 16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 54, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: line },
  rowStacked: { flexDirection: 'column', alignItems: 'stretch', gap: 0, paddingVertical: 9 },
  lastRow: { borderBottomWidth: 0, paddingTop: 13 },
  label: { color: muted, fontSize: 15, lineHeight: 20, fontWeight: '600', minWidth: 96 },
  labelStacked: { minWidth: 0 },
  counter: { color: travel.faint, fontSize: 13, lineHeight: 18, fontWeight: '600', fontVariant: ['tabular-nums'] },
  bioHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  input: { color: ink, fontSize: 17, lineHeight: 23, fontWeight: '600', paddingVertical: 10, paddingHorizontal: 0, margin: 0 },
  handle: { flex: 1, color: travel.faint, fontWeight: '500' },
  bio: { minHeight: 76, fontWeight: '400', fontSize: 16, lineHeight: 22, paddingTop: 6, textAlignVertical: 'top' },
  look: { padding: 16, borderRadius: 24, gap: 9 },
  title: { color: ink, fontSize: 16, lineHeight: 21, fontWeight: '800', letterSpacing: -0.2 },
  nextTitle: { marginTop: 7 },
  titleNote: { color: muted, fontSize: 14, fontWeight: '600' },
  swatchStrip: { marginHorizontal: -16 },
  swatches: { flexGrow: 1, justifyContent: 'space-between', paddingHorizontal: 9 },
  swatch: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  swatchRing: { width: 42, height: 42, borderRadius: 21, borderWidth: 2.5, borderColor: 'transparent', alignItems: 'center', justifyContent: 'center' },
  dot: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  errorBox: { flexDirection: 'row', alignItems: 'center', padding: 12, gap: 8, backgroundColor: '#FBEDE5', borderRadius: 16 },
  error: { flex: 1, color: '#803225', fontSize: 14, lineHeight: 19, fontWeight: '600' },
});
