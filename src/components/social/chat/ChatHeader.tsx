import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { ActivityIndicator, StyleSheet, Text, TextInput, View } from 'react-native';
import { t } from '../../../i18n';
import { clock, longDate } from '../../../i18n/dates';
import type { SocialPerson } from '../../../services/social/api';
import { canFadeGlass } from '../../Glass';
import { PersonName } from '../../PlusBadge';
import { Pressable } from '../../Pressable';
import { TravelMaterial } from '../../TravelUI';
import { PersonAvatar } from '../PeopleSheet';
import { chat, ChatIcon, parts } from './ChatParts';
import type { FriendState } from './useChat';

/** Sohbette yüzen başlığın yüksekliği: en eski mesaj bunun altında durur. */
export const THREAD_TOP = 68;

export function lastSeen(at: number) {
  const date = new Date(at), today = new Date();
  const day = (offset: number) => new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset).toDateString() === date.toDateString();
  return day(0) ? t('son görülme bugün {time}', { time: clock(date) }) : day(1) ? t('son görülme dün {time}', { time: clock(date) }) : t('son görülme {date}', { date: longDate(date) });
}

/** Başlık mesajların üstünde yüzer: mesajlar camın altından kayar, üst kenarda yumuşakça silinir. */
export function ChatHeader({ friend, state, muted, back, onBack, onProfile, onMore }: {
  friend: SocialPerson; state: FriendState; muted: boolean; back: 'back' | 'close'; onBack: () => void; onProfile: () => void; onMore?: () => void;
}) {
  const live = state.typing || state.online;
  return <View pointerEvents="box-none" style={styles.top}>
    <LinearGradient pointerEvents="none" colors={['#F5EEFF', '#F5EEFFD9', '#F5EEFF00']} locations={[0, 0.5, 1]} style={styles.fade} />
    {back === 'back' ? <ChatIcon icon="chevron-back" label={t('Mesajlara dön')} onPress={onBack} /> : null}
    <Pressable accessibilityRole="button" accessibilityLabel={t('{name} profilini aç', { name: friend.name })} onPress={onProfile}
      style={({ pressed }) => [styles.person, pressed && canFadeGlass && parts.pressed]}>
      <TravelMaterial radius={27} floating />
      <View>
        <PersonAvatar name={friend.name} avatar={friend.avatar} size={42} />
        {state.online ? <View style={styles.dot} /> : null}
      </View>
      <View style={styles.copy}>
        <View style={styles.nameRow}>
          <PersonName style={styles.name} name={friend.name} plus={friend.plus} biz={friend.biz} mark={friend.mark} />
          {muted ? <Ionicons accessibilityLabel={t('Sessizde')} name="notifications-off" size={13} color={chat.muted} /> : null}
        </View>
        <Text style={[styles.state, live && styles.live]} numberOfLines={1}>{state.typing ? t('yazıyor…') : state.online ? t('çevrimiçi') : state.seenAt ? lastSeen(state.seenAt) : '@' + friend.handle}</Text>
      </View>
    </Pressable>
    <View pointerEvents="none" style={styles.space} />
    {onMore ? <ChatIcon icon="ellipsis-horizontal" label={t('Sohbet seçenekleri')} onPress={onMore} /> : null}
    {back === 'close' ? <ChatIcon icon="close" label={t('Sohbeti kapat')} onPress={onBack} /> : null}
  </View>;
}

/** Sohbette arama açıkken başlığın yerinde durur: yukarı ok daha eski, aşağı ok daha yeni sonuç. */
export function ChatSearchBar({ query, busy, count, position, onQuery, onOlder, onNewer, onClose }: {
  query: string; busy: boolean; count?: number; position: number; onQuery: (text: string) => void; onOlder: () => void; onNewer: () => void; onClose: () => void;
}) {
  return <View pointerEvents="box-none" style={styles.top}>
    <LinearGradient pointerEvents="none" colors={['#F5EEFF', '#F5EEFFD9', '#F5EEFF00']} locations={[0, 0.5, 1]} style={styles.fade} />
    <View style={styles.search}>
      <TravelMaterial radius={23} floating />
      <Ionicons name="search-outline" size={19} color={chat.accent} />
      <TextInput autoFocus accessibilityLabel={t('Sohbette ara')} placeholder={t('Sohbette ara')} placeholderTextColor={chat.muted} value={query} onChangeText={onQuery} autoCorrect={false}
        returnKeyType="search" onSubmitEditing={onOlder} submitBehavior="submit" style={styles.input} />
      {busy ? <ActivityIndicator size="small" color={chat.accent} /> : count !== undefined ? <Text style={styles.count}>{count ? position + 1 + '/' + count : t('Yok')}</Text> : null}
      <Pressable accessibilityRole="button" accessibilityLabel={t('Daha eski sonuç')} disabled={!count || position >= count - 1} onPress={onOlder} hitSlop={{ top: 6, bottom: 6 }}
        style={[styles.arrow, (!count || position >= count - 1) && parts.faint]}><Ionicons name="chevron-up" size={21} color={chat.accent} /></Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Daha yeni sonuç')} disabled={!count || position === 0} onPress={onNewer} hitSlop={{ top: 6, bottom: 6 }}
        style={[styles.arrow, (!count || position === 0) && parts.faint]}><Ionicons name="chevron-down" size={21} color={chat.accent} /></Pressable>
    </View>
    <ChatIcon icon="close" label={t('Aramayı kapat')} onPress={onClose} />
  </View>;
}

const styles = StyleSheet.create({
  top: { position: 'absolute', top: 0, start: 0, end: 0, minHeight: THREAD_TOP, paddingHorizontal: 14, paddingVertical: 6, flexDirection: 'row', alignItems: 'center', gap: 9 },
  fade: { position: 'absolute', top: 0, start: 0, end: 0, height: THREAD_TOP + 14 },
  person: { flexShrink: 1, minWidth: 0, minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 9, paddingStart: 6, paddingEnd: 18, borderRadius: 27, borderCurve: 'continuous', boxShadow: '0px 4px 16px #2E23401A' },
  dot: { position: 'absolute', end: -1, bottom: -1, width: 13, height: 13, borderRadius: 7, backgroundColor: '#26A866', borderWidth: 2, borderColor: '#FFFFFF' },
  copy: { flexShrink: 1, minWidth: 0 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  name: { flexShrink: 1, color: chat.ink, fontSize: 17, lineHeight: 21, fontWeight: '800', letterSpacing: -0.3 },
  state: { color: chat.muted, fontSize: 12, lineHeight: 16 },
  live: { color: '#1C7F4C', fontWeight: '700' },
  space: { flex: 1 },
  search: { flex: 1, minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 4, paddingStart: 14, paddingEnd: 5, borderRadius: 23, borderCurve: 'continuous', boxShadow: '0px 4px 16px #2E23401A' },
  input: { flex: 1, minWidth: 0, minHeight: 44, color: chat.ink, fontSize: 16, paddingHorizontal: 4, paddingVertical: 0 },
  count: { color: chat.muted, fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
  arrow: { width: 36, height: 40, alignItems: 'center', justifyContent: 'center' },
});
