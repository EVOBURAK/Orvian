import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useState } from 'react';
import { StatusBar } from 'expo-status-bar';
import { Image, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { pin } from '../../appearance/darkColors';
import { Alert } from '../../services/appAlert';
import { Pressable } from '../Pressable';
import type { FeedComment } from '../../context/DiscoveryContext';
import { haptics } from '../../services/haptics';
import { PhotoCredit } from '../PhotoCredit';
import { Sheet } from '../Sheet';
import { TravelButton, TravelIconButton, TravelMaterial, travel } from '../TravelUI';
import { MediaGlass } from '../Glass';
import { Modal } from '../Modal';
import type { FeedPhoto } from './FeedCard';

import { t, tx } from '../../i18n';
export type FeedComposerMode = 'story' | 'post';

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

  return <Sheet title={t('Yorumlar')} visible onClose={onClose} appearance="minimal" avoidKeyboard>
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

/** Fotoğraf tam ekranda, siyah zeminde (iPhone'da iki parmakla büyür). */
export function PhotoViewer({ photo, onClose }: { photo: FeedPhoto; onClose: () => void }) {
  const { width, height } = useWindowDimensions();
  const { top, bottom } = useSafeAreaInsets();
  return <Modal visible animationType="fade" presentationStyle="overFullScreen" onRequestClose={onClose}>
    <StatusBar style="light" />
    <View style={styles.viewer}>
      <ScrollView maximumZoomScale={4} minimumZoomScale={1} centerContent showsHorizontalScrollIndicator={false} showsVerticalScrollIndicator={false} contentContainerStyle={styles.viewerContent}>
        <Image source={photo.source} accessibilityLabel={photo.label ?? t('Gönderi fotoğrafı')} resizeMode="contain" style={{ width, height }} />
      </ScrollView>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Kapat')} onPress={onClose} style={({ pressed }) => [styles.viewerClose, { top: top + 8 }, pressed && styles.pressed]}>
        <MediaGlass radius={22} /><Ionicons name="close" size={23} color={pin('#FFFFFF')} />
      </Pressable>
      {photo.credit ? <View style={[styles.viewerCredit, { bottom: bottom + 14 }]}><PhotoCredit photo={photo.credit} onDark /></View> : null}
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  section: { gap: 10 },
  group: { borderRadius: 23, borderCurve: 'continuous', paddingHorizontal: 12 },
  option: { minHeight: 68, paddingVertical: 9, flexDirection: 'row', alignItems: 'center', gap: 10 },
  divider: { borderTopColor: travel.line, borderTopWidth: StyleSheet.hairlineWidth },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  strong: { color: travel.ink, fontSize: 15, fontWeight: '800', lineHeight: 20 },
  detail: { color: travel.muted, fontSize: 13, lineHeight: 18 },
  heading: { fontSize: 18, color: travel.ink, fontWeight: '800', lineHeight: 24 },
  commentBox: { borderRadius: 23 },
  input: { minHeight: 72, maxHeight: 150, color: travel.ink, padding: 12, fontSize: 16, textAlignVertical: 'top' },
  empty: { color: travel.muted, alignSelf: 'center', paddingVertical: 8 },
  viewer: { flex: 1, backgroundColor: pin('#000000') },
  viewerContent: { flexGrow: 1, alignItems: 'center', justifyContent: 'center' },
  viewerClose: { position: 'absolute', end: 14, width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  viewerCredit: { position: 'absolute', start: 18, end: 18 },
  pressed: { opacity: 0.68 },
});
