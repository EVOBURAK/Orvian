import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { Pressable } from '../Pressable';
import { useSocial } from '../../context/SocialContext';
import { haptics } from '../../services/haptics';
import type { SocialPerson } from '../../services/social/api';
import { travel } from '../TravelUI';
import { ChatMark } from './ChatMark';
import { PeopleSheet } from './PeopleSheet';

import { t } from '../../i18n';
export function FriendsCard({ onMessages, onChat }: { onMessages: () => void; onChat: (friend: SocialPerson) => void }) {
  const social = useSocial();
  const [open, setOpen] = useState<'list' | 'search'>();
  const pendingChat = useRef<SocialPerson | undefined>(undefined);
  const requests = social.incoming.length;
  const summary = !social.enabled ? 'Bağlantı kapalı' : social.status === 'ready'
    ? social.friends.length.toLocaleString('tr-TR') + ' arkadaş'
    : social.status === 'error' ? 'Bağlantı kurulamadı' : 'Bağlanıyor…';

  function show(mode: 'list' | 'search') {
    haptics.selection();
    if (social.status === 'error') social.connect();
    setOpen(mode);
  }

  function startChat(person: SocialPerson) {
    if (Platform.OS === 'ios') pendingChat.current = person;
    setOpen(undefined);
    if (Platform.OS !== 'ios') onChat(person);
  }

  function finishDismiss() {
    const person = pendingChat.current;
    pendingChat.current = undefined;
    if (person) onChat(person);
  }

  return <>
    <View style={styles.card}>
      <Pressable accessibilityRole="button" accessibilityLabel={t('Mesajlar')} onPress={() => { haptics.selection(); onMessages(); }}
        style={({ pressed }) => [styles.entry, pressed && styles.pressed]}>
        <LinearGradient pointerEvents="none" colors={['#FFFDFC', '#FCE9D6']} style={StyleSheet.absoluteFill} />
        <View style={[styles.entryIcon, styles.messageIcon]}><ChatMark size={23} color="#5D3929" surface="#F9DFBF" /></View>
        <View style={styles.copy}>
          <Text style={styles.title}>{t('Mesajlar')}</Text>
          <Text style={styles.note}>{t('Özel sohbet')}</Text>
        </View>
      </Pressable>
      <Pressable accessibilityRole="button" accessibilityLabel={'Arkadaşlar, ' + summary + (requests ? ', ' + requests + ' yeni istek' : '')}
        onPress={() => show(social.enabled && social.status === 'ready' && !social.friends.length && !requests ? 'search' : 'list')}
        style={({ pressed }) => [styles.entry, pressed && styles.pressed]}>
        <LinearGradient pointerEvents="none" colors={['#FFFFFF', '#E4F3EB']} style={StyleSheet.absoluteFill} />
        <View style={[styles.entryIcon, styles.friendIcon]}><Ionicons name="people-outline" size={22} color={travel.pine} />
          {requests ? <View style={styles.requestDot} /> : null}
        </View>
        <View style={styles.copy}>
          <Text style={styles.title}>{t('Arkadaşlar')}</Text>
          <Text style={styles.note}>{requests ? requests + ' yeni istek' : social.enabled && social.status === 'ready' && !social.friends.length ? 'Arkadaş bul' : summary}</Text>
        </View>
      </Pressable>
    </View>
    <PeopleSheet visible={Boolean(open)} startWithSearch={open === 'search'} onClose={() => setOpen(undefined)}
      onDismiss={finishDismiss} onChat={startChat} />
  </>;
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  entry: { flexBasis: '47%', flexGrow: 1, minWidth: 138, minHeight: 67, flexDirection: 'row', alignItems: 'center', gap: 7,
    padding: 8, borderRadius: 21, borderCurve: 'continuous', borderColor: '#FFFFFF', borderWidth: 1, overflow: 'hidden' },
  entryIcon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  messageIcon: { backgroundColor: '#F9DFBF' },
  friendIcon: { backgroundColor: '#DDF0E7' },
  requestDot: { position: 'absolute', right: 5, top: 5, width: 7, height: 7, borderRadius: 4, backgroundColor: '#A94E53' },
  copy: { flex: 1, minWidth: 0, gap: 1 },
  title: { color: travel.ink, fontSize: 15, lineHeight: 19, fontWeight: '800' },
  note: { color: travel.muted, fontSize: 11, lineHeight: 15, fontWeight: '600' },
  pressed: { opacity: 0.72 },
});
