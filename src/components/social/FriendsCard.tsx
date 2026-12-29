import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useRef, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import { Pressable } from '../Pressable';
import { dual } from '../../appearance/darkColors';
import { useSocial } from '../../context/SocialContext';
import { haptics } from '../../services/haptics';
import type { SocialPerson } from '../../services/social/api';
import { travel } from '../TravelUI';
import { PeopleSheet, PersonAvatar } from './PeopleSheet';

import { t, tn } from '../../i18n';
/** Profilin üst bölümündeki arkadaş satırı: üst üste küçük portreler ve sayı; dokununca Arkadaşlar açılır. */
export function FriendsCard({ onChat }: { onChat: (friend: SocialPerson) => void }) {
  const social = useSocial();
  const [open, setOpen] = useState<'list' | 'search'>();
  const pendingChat = useRef<SocialPerson | undefined>(undefined);
  const ready = social.enabled && social.status === 'ready';
  const requests = ready ? social.incoming.length : 0;
  const friends = ready ? social.friends : [];
  const label = requests ? tn('{n} yeni istek', requests) : friends.length ? tn('{n} arkadaş', friends.length)
    : ready ? t('Arkadaş bul') : social.enabled && social.status === 'error' ? t('Bağlantı kurulamadı') : t('Arkadaşlar');
  const faces = requests ? social.incoming.slice(0, 3) : friends.slice(0, 3);

  function show() {
    haptics.selection();
    if (social.status === 'error') social.connect();
    setOpen(ready && !friends.length && !requests ? 'search' : 'list');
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
    <Pressable accessibilityRole="button" accessibilityLabel={t('Arkadaşlar') + ', ' + label} onPress={show} style={({ pressed }) => [styles.line, pressed && styles.pressed]}>
      {faces.length ? <View style={styles.faces}>
        {faces.map((person, index) => <View key={person.id} style={[styles.face, index > 0 && styles.faceNext]}>
          <PersonAvatar name={person.name} avatar={person.avatar} size={26} />
        </View>)}
      </View> : <Ionicons name="people-outline" size={19} color={travel.pine} />}
      <Text style={[styles.label, requests > 0 && styles.request]}>{label}</Text>
      <Ionicons name="chevron-forward" size={15} color={travel.faint} />
    </Pressable>
    <PeopleSheet visible={Boolean(open)} startWithSearch={open === 'search'} onClose={() => setOpen(undefined)}
      onDismiss={finishDismiss} onChat={startChat} />
  </>;
}

const styles = StyleSheet.create({
  line: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 12, marginTop: 6 },
  faces: { flexDirection: 'row' },
  face: { borderRadius: 16, borderWidth: 2, borderColor: dual('#F8F5FE', '#0F0A1B') },
  faceNext: { marginStart: -11 },
  label: { color: travel.ink, fontSize: 15, lineHeight: 20, fontWeight: '700' },
  request: { color: '#B4232E' },
  pressed: { opacity: 0.6 },
});
