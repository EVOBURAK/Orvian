import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { t } from '../../i18n';
import { clock, shortDate } from '../../i18n/dates';
import { Alert } from '../../services/appAlert';
import { daysFromToday } from '../../services/dates';
import { haptics } from '../../services/haptics';
import { OrvianAvatar } from '../OrvianAvatar';
import { Pressable } from '../Pressable';
import { TravelButton } from '../TravelUI';
import { clearConversations, readConversations, removeConversation, type ConversationInfo } from './chatStore';
import { tone } from './tone';

function when(at: number) {
  const date = new Date(at);
  const days = daysFromToday(date);
  return days === 0 ? clock(date) : days === -1 ? t('Dün') : shortDate(date);
}

/** Geçmiş sohbetler: yalnız bu telefonda durur, tek tek ya da topluca silinir. */
export function HistoryPanel({ owner, currentId, onOpen, onRemoved, onNew }: { owner: string; currentId: string; onOpen: (id: string) => void; onRemoved: (ids: string[]) => void; onNew: () => void }) {
  const [list, setList] = useState<ConversationInfo[]>();
  const load = useCallback(() => { void readConversations(owner).then(setList); }, [owner]);
  useEffect(load, [load]);
  const remove = (item: ConversationInfo) => Alert.alert(t('Sohbet silinsin mi?'), item.title, [
    { text: t('Vazgeç'), style: 'cancel' },
    { text: t('Sil'), style: 'destructive', onPress: () => { haptics.warning(); setList((now) => now?.filter((other) => other.id !== item.id)); void removeConversation(owner, item.id); onRemoved([item.id]); } },
  ]);
  const clear = () => Alert.alert(t('Bütün sohbetler silinsin mi?'), t('Geçmiş yalnız bu telefonda durur, geri getirilemez.'), [
    { text: t('Vazgeç'), style: 'cancel' },
    { text: t('Tümünü sil'), style: 'destructive', onPress: () => { haptics.warning(); onRemoved((list ?? []).map((item) => item.id)); setList([]); void clearConversations(owner); } },
  ]);
  return <FlatList data={list ?? []} keyExtractor={(item) => item.id} contentContainerStyle={styles.list} showsVerticalScrollIndicator={false}
    ListEmptyComponent={list ? <View style={styles.empty}>
      <OrvianAvatar size={88} pose="wide" />
      <Text accessibilityRole="header" style={styles.emptyTitle}>{t('Henüz sohbet yok')}</Text>
      <TravelButton icon="create-outline" title={t('Yeni sohbet')} onPress={onNew} />
    </View> : undefined}
    ListFooterComponent={list?.length ? <View style={styles.footer}>
      <Text style={styles.note}>{t('Son 30 sohbetin yalnız bu telefonda durur.')}</Text>
      <Pressable accessibilityRole="button" onPress={clear} style={styles.clear}><Text style={styles.clearText}>{t('Tümünü sil')}</Text></Pressable>
    </View> : undefined}
    renderItem={({ item }) => <View style={[styles.row, item.id === currentId && styles.current]}>
      <Pressable accessibilityRole="button" accessibilityState={{ selected: item.id === currentId }} onPress={() => onOpen(item.id)} style={styles.main}>
        <View style={styles.head}>
          <Text style={styles.title} numberOfLines={1}>{item.title}</Text>
          <Text style={styles.when}>{when(item.at)}</Text>
        </View>
        {item.placeName ? <View style={styles.place}><Ionicons name="location" size={12} color={tone.accent} /><Text style={styles.placeText} numberOfLines={1}>{item.placeName}</Text></View> : null}
        <Text style={styles.last} numberOfLines={2}>{item.last}</Text>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Sohbeti sil') + ', ' + item.title} onPress={() => remove(item)} style={styles.remove}>
        <Ionicons name="trash-outline" size={19} color={tone.muted} />
      </Pressable>
    </View>} />;
}

const styles = StyleSheet.create({
  list: { flexGrow: 1, gap: 9, paddingHorizontal: 16, paddingTop: 6, paddingBottom: 30 },
  row: { flexDirection: 'row', alignItems: 'center', borderRadius: 20, borderCurve: 'continuous', backgroundColor: tone.card, borderWidth: 1, borderColor: tone.line },
  current: { borderColor: '#C1ACFA' },
  main: { flex: 1, minWidth: 0, gap: 3, paddingStart: 15, paddingVertical: 12 },
  head: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  title: { flex: 1, color: tone.ink, fontSize: 16, lineHeight: 21, fontWeight: '700' },
  when: { color: tone.muted, fontSize: 12.5, lineHeight: 17 },
  place: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  placeText: { flexShrink: 1, color: tone.accent, fontSize: 13, lineHeight: 17, fontWeight: '600' },
  last: { color: tone.muted, fontSize: 14, lineHeight: 19 },
  remove: { width: 48, minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  footer: { alignItems: 'center', gap: 2, paddingTop: 10 },
  note: { color: tone.muted, fontSize: 13, lineHeight: 18, textAlign: 'center' },
  clear: { minHeight: 44, paddingHorizontal: 16, justifyContent: 'center' },
  clearText: { color: tone.danger, fontSize: 14.5, fontWeight: '700' },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 14 },
  emptyTitle: { color: tone.ink, fontSize: 19, lineHeight: 25, fontWeight: '800' },
});
