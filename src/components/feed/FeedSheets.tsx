import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useState } from 'react';
import { Image, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { Alert } from '../../services/appAlert';
import { Pressable } from '../Pressable';
import type { FeedComment } from '../../context/DiscoveryContext';
import type { IconName } from '../../icons';
import { haptics } from '../../services/haptics';
import { PhotoCredit } from '../PhotoCredit';
import { Sheet } from '../Sheet';
import { TravelButton, TravelIconButton, TravelMaterial, travel } from '../TravelUI';
import { liquid } from '../liquid';
import type { CommunityFeedPhoto } from './CommunityFeedCard';

import { t, tx } from '../../i18n';
export type FeedComposerMode = 'story' | 'post';
export type FeedPostAction = { label: string; icon: IconName; run: () => void; destructive?: boolean };

const composeOptions: ReadonlyArray<{ mode: FeedComposerMode; icon: IconName; title: string; detail: string }> = [
  { mode: 'story', icon: 'camera-outline', title: 'Hikâye ekle', detail: 'Fotoğrafın hikâye şeridinde 24 saat görünür.' },
  { mode: 'post', icon: 'create-outline', title: 'Gönderi paylaş', detail: 'Bir fotoğraf, konum veya keşif notu ekle.' },
];

export type FeedVisibility = 'public' | 'friends';
const audiences: ReadonlyArray<{ id: FeedVisibility; label: string; icon: IconName }> = [
  { id: 'public', label: 'Herkes', icon: 'earth-outline' },
  { id: 'friends', label: 'Arkadaşlar', icon: 'people-outline' },
];

export function FeedComposeOptions({ storyOnly, visible, onClose, onDismiss, onChoose, visibility, onVisibility }: {
  storyOnly?: boolean; visible: boolean; onClose: () => void; onDismiss: () => void; onChoose: (mode: FeedComposerMode) => void;
  /** Topluluk açıksa: paylaşımı kimler görsün. Verilmezse seçim gösterilmez (paylaşım yalnız cihazda). */
  visibility?: FeedVisibility; onVisibility?: (value: FeedVisibility) => void;
}) {
  return <Sheet title={t(storyOnly?'Hikâye ekle':'Paylaş')} visible={visible} onClose={onClose} onDismiss={onDismiss} appearance="minimal" swipeToClose>
    {visibility && onVisibility ? <View style={styles.audience}>
      <Text style={styles.detail}>{t('Kimler görsün?')}</Text>
      <View style={styles.audienceRow} accessibilityRole="radiogroup">
        {audiences.map(({ id, label, icon }) => {
          const selected = visibility === id;
          return <Pressable key={id} accessibilityRole="radio" accessibilityState={{ selected }} accessibilityLabel={tx(label)}
            onPress={() => { haptics.selection(); onVisibility(id); }}
            style={({ pressed }) => [styles.audienceChip, selected && styles.audienceChipOn, pressed && styles.pressed]}>
            <Ionicons name={icon} size={16} color={selected ? travel.inverse : travel.ink} />
            <Text style={[styles.audienceText, selected && styles.audienceTextOn]}>{tx(label)}</Text>
          </Pressable>;
        })}
      </View>
    </View> : null}
    <View style={styles.group}>
      <TravelMaterial radius={23} />
      {composeOptions.filter(option=>!storyOnly||option.mode==='story').map(({ mode, icon, title, detail }, index) => <Pressable key={mode} accessibilityRole="button"
        accessibilityLabel={tx(title)} accessibilityHint={tx(detail)} onPress={() => { haptics.selection(); onChoose(mode); }}
        style={({ pressed }) => [styles.option, index > 0 && styles.divider, pressed && styles.pressed]}>
        <View style={styles.icon}><Ionicons name={icon} size={22} color={travel.pine} /></View>
        <View style={styles.copy}><Text style={styles.strong}>{tx(title)}</Text><Text style={styles.detail}>{tx(detail)}</Text></View>
        <Ionicons name="chevron-forward" size={18} color={travel.muted} />
      </Pressable>)}
    </View>
  </Sheet>;
}

export function FeedPostOptions({ visible, actions, onChoose, onClose, onDismiss }: {
  visible: boolean; actions: readonly FeedPostAction[]; onChoose: (action: FeedPostAction) => void;
  onClose: () => void; onDismiss: () => void;
}) {
  return <Sheet title={t('Gönderi seçenekleri')} visible={visible} onClose={onClose} onDismiss={onDismiss} appearance="minimal" swipeToClose>
    <View style={styles.group}>
      <TravelMaterial radius={23} />
      {actions.map((action, index) => <Pressable key={action.label} accessibilityRole="button" accessibilityLabel={tx(action.label)}
        onPress={() => { haptics.selection(); onChoose(action); }}
        style={({ pressed }) => [styles.option, index > 0 && styles.divider, pressed && styles.pressed]}>
        <View style={styles.icon}><Ionicons name={action.icon} size={22} color={action.destructive ? '#9D274F' : travel.pine} /></View>
        <Text style={[styles.copy, styles.strong, action.destructive && styles.destructive]}>{tx(action.label)}</Text>
      </Pressable>)}
    </View>
  </Sheet>;
}

export function FeedCommentsSheet({ heading, comments, onClose, onAdd, onRemove }: {
  heading: string; comments: readonly FeedComment[]; onClose: () => void;
  onAdd: (text: string) => void; onRemove: (id: string) => void;
}) {
  const [draft, setDraft] = useState('');

  function submit() {
    if (!draft.trim()) return;
    onAdd(draft);
    setDraft('');
    haptics.success();
  }

  return <Sheet title={t('Yorumlar')} visible onClose={onClose} appearance="minimal" swipeToClose>
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.heading}>{tx(heading)}</Text>
      <Text style={styles.detail}>{t('Yorumların bu cihazda saklanır.')}</Text>
      <View style={styles.commentBox}>
        <TravelMaterial radius={23} />
        <TextInput accessibilityLabel={t('Yorum yaz')} value={draft} onChangeText={setDraft} placeholder={t('Yorum yaz…')}
          placeholderTextColor={travel.faint} maxLength={500} multiline style={styles.input} />
      </View>
      <TravelButton title={t('Yorum ekle')} icon="chatbubble-outline" onPress={submit} disabled={!draft.trim()} />
      {comments.length ? <View style={styles.group}>
        <TravelMaterial radius={23} />
        {comments.map((comment, index) => <View key={comment.id} style={[styles.option, index > 0 && styles.divider]}>
          <View style={styles.copy}><Text style={styles.strong}>{comment.author}</Text><Text style={styles.detail}>{comment.text}</Text></View>
          <TravelIconButton icon="trash-outline" label={t('Yorumu sil')} onPress={() => {
            Alert.alert(t('Yorum silinsin mi?'), comment.text, [
              { text: t('Vazgeç'), style: 'cancel' },
              { text: t('Sil'), style: 'destructive', onPress: () => { onRemove(comment.id); haptics.selection(); } },
            ]);
          }} />
        </View>)}
      </View> : <Text style={styles.empty}>{t('Henüz yorum yok.')}</Text>}
    </View>
  </Sheet>;
}

export function FeedGallerySheet({ heading, photos, initial, onClose }: {
  heading: string; photos: readonly CommunityFeedPhoto[]; initial: number; onClose: () => void;
}) {
  const [index, setIndex] = useState(initial);
  const { height } = useWindowDimensions();
  const photo = photos[index];
  if (!photo) return null;

  function show(next: number) {
    haptics.selection();
    setIndex(next);
  }

  return <Sheet title={heading} visible onClose={onClose} appearance="minimal" swipeToClose>
    <View style={styles.section}>
      <Image key={index} source={photo.source} accessibilityLabel={photo.label ?? heading} resizeMode="contain"
        style={[styles.photo, { height: Math.min(460, height * 0.53) }]} />
      {photos.length > 1 ? <View style={styles.galleryControls}>
        {index > 0 ? <TravelIconButton icon="chevron-back" label={t('Önceki fotoğraf')} onPress={() => show(index - 1)} /> : <View style={styles.navSpacer} />}
        <Text accessibilityLiveRegion="polite" style={styles.strong}>{index + 1} / {photos.length}</Text>
        {index + 1 < photos.length ? <TravelIconButton icon="chevron-forward" label={t('Sonraki fotoğraf')} onPress={() => show(index + 1)} /> : <View style={styles.navSpacer} />}
      </View> : null}
      {photo.label ? <Text style={styles.detail}>{tx(photo.label)}</Text> : null}
      {photo.credit ? <PhotoCredit photo={photo.credit} /> : null}
    </View>
  </Sheet>;
}

const styles = StyleSheet.create({
  section: { gap: 10 },
  group: { borderRadius: 23, borderCurve: 'continuous', paddingHorizontal: 12 },
  option: { minHeight: 68, paddingVertical: 9, flexDirection: 'row', alignItems: 'center', gap: 10 },
  divider: { borderTopColor: travel.line, borderTopWidth: StyleSheet.hairlineWidth },
  icon: { width: 44, height: 44, borderRadius: 15, backgroundColor: travel.mint, alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  strong: { color: travel.ink, fontSize: 15, fontWeight: '800', lineHeight: 20 },
  destructive: { color: '#9D274F' },
  detail: { color: travel.muted, fontSize: 13, lineHeight: 18 },
  heading: { fontSize: 18, color: travel.ink, fontWeight: '800', lineHeight: 24 },
  commentBox: { borderRadius: 23 },
  input: { minHeight: 72, maxHeight: 150, color: travel.ink, padding: 12, fontSize: 16, textAlignVertical: 'top' },
  empty: { color: travel.muted, alignSelf: 'center', paddingVertical: 8 },
  photo: { width: '100%', backgroundColor: travel.night, borderRadius: 20, borderCurve: 'continuous' },
  galleryControls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  navSpacer: { width: 44, height: 44 },
  pressed: { opacity: 0.68 },
  audience: { gap: 7, marginBottom: 12 },
  audienceRow: { flexDirection: 'row', gap: 8 },
  audienceChip: { flex: 1, minHeight: 44, borderRadius: 22, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    ...liquid.quiet },
  audienceChipOn: { ...liquid.primary },
  audienceText: { color: travel.ink, fontSize: 14, fontWeight: '700' },
  audienceTextOn: { color: travel.inverse },
});
