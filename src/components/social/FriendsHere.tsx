import { Ionicons } from '@react-native-vector-icons/ionicons';
import { memo, useMemo, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useSocial } from '../../context/SocialContext';
import { t, tn } from '../../i18n';
import { haptics } from '../../services/haptics';
import type { SocialPerson } from '../../services/social/api';
import { useVisits, visitSentence, visitWhen } from '../../services/social/visits';
import { Pressable } from '../Pressable';
import { travel } from '../TravelUI';
import { useKeepMounted } from '../useKeepMounted';
import { PersonAvatar } from './PeopleSheet';

/**
 * Yer kartında arkadaşların ziyareti (30 Aralık 2026): "Ayşe geçen ay buradaydı". Tek kişiyse dokununca profili, birden
 * çoksa kimlerin gittiği açılır. Kimse gitmediyse ya da paylaşım kapalıysa hiçbir şey çizmez.
 */
export const FriendsHere = memo(function FriendsHere({ placeId }: { placeId: string }) {
  const { byPlace } = useVisits();
  const { friends } = useSocial();
  const rows = byPlace.get(placeId);
  const people = useMemo(() => rows?.flatMap(({ id, month }) => {
    const person = friends.find((item) => item.id === id);
    return person ? [{ person, month }] : [];
  }) ?? [], [friends, rows]);
  const [opened, setOpened] = useState<string>();
  const [person, setPerson] = useState<SocialPerson | null>(null);
  const Profile = useKeepMounted(!!person) ? (require('./PersonProfileSheet') as typeof import('./PersonProfileSheet')).PersonProfileSheet : null;
  if (!people.length) return null;
  const [first, ...others] = people;
  const open = opened === placeId && others.length > 0;
  const text = others.length ? tn('{name} ve {n} arkadaşın daha buraya gitti', others.length, { name: first.person.name }) : visitSentence(first.person.name, first.month);
  return <View style={styles.box}>
    <Pressable accessibilityRole="button" accessibilityLabel={text} accessibilityState={others.length ? { expanded: open } : undefined}
      onPress={() => { haptics.selection(); if (others.length) setOpened(open ? undefined : placeId); else setPerson(first.person); }}
      style={({ pressed }) => [styles.line, pressed && styles.pressed]}>
      <View style={styles.faces}>
        {people.slice(0, 3).map((item, index) => <View key={item.person.id} style={[styles.face, index > 0 && styles.faceNext]}>
          <PersonAvatar name={item.person.name} avatar={item.person.avatar} size={28} />
        </View>)}
      </View>
      <Text style={styles.text} numberOfLines={2}>{text}</Text>
      <Ionicons name={others.length ? open ? 'chevron-up' : 'chevron-down' : 'chevron-forward'} size={16} color={travel.faint} />
    </Pressable>
    {open ? people.map((item) => <Pressable key={item.person.id} accessibilityRole="button" accessibilityLabel={t('{name} profilini aç', { name: item.person.name })}
      onPress={() => { haptics.selection(); setPerson(item.person); }} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <PersonAvatar name={item.person.name} avatar={item.person.avatar} size={32} />
      <Text style={styles.name} numberOfLines={1}>{item.person.name}</Text>
      <Text style={styles.when}>{visitWhen(item.month)}</Text>
    </Pressable>) : null}
    {Profile ? <Profile person={person} onClose={() => setPerson(null)} /> : null}
  </View>;
});

const styles = StyleSheet.create({
  box: { borderRadius: 20, borderCurve: 'continuous', backgroundColor: travel.surface, borderWidth: 1, borderColor: travel.line, paddingHorizontal: 12 },
  line: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 9, paddingVertical: 6 },
  faces: { flexDirection: 'row' },
  face: { borderRadius: 16, borderWidth: 2, borderColor: travel.surface },
  faceNext: { marginStart: -12 },
  text: { flex: 1, minWidth: 0, color: travel.ink, fontSize: 15, lineHeight: 20, fontWeight: '700' },
  row: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: travel.line },
  name: { flex: 1, minWidth: 0, color: travel.ink, fontSize: 15, lineHeight: 20, fontWeight: '700' },
  when: { color: travel.muted, fontSize: 14, lineHeight: 19, fontWeight: '600' },
  pressed: { opacity: 0.65 },
});
