import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { memo, useState } from 'react';
import type { ReactNode } from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, TextInput, View } from 'react-native';
import type { StyleProp, TextInputProps, ViewStyle } from 'react-native';
import { pin } from '../../appearance/darkColors';
import { topicOf } from '../../data/groupTopics';
import { t, tArea, tn } from '../../i18n';
import { clock, shortDate } from '../../i18n/dates';
import type { IconName } from '../../icons';
import { groupAbout, groupName, isMember, type Group, type GroupPerson } from '../../services/social/groups';
import { PersonAvatar } from '../social/PeopleSheet';
import { liquid } from '../liquid';
import { Pressable } from '../Pressable';
import { travel } from '../TravelUI';

/** Kapak: üyelerin fotoğrafı, yoksa konunun çizimi. */
export function GroupCover({ group, style, shade, large, children }: { group: Pick<Group, 'topic' | 'cover'>; style?: StyleProp<ViewStyle>; shade?: boolean; large?: boolean; children?: ReactNode }) {
  const [failed, setFailed] = useState<string | null>(null);
  const topic = topicOf(group.topic);
  return <View style={[styles.cover, style]}>
    <Image source={group.cover && group.cover !== failed ? { uri: group.cover } : large ? topic.art : topic.logo} onError={() => setFailed(group.cover)} resizeMode="cover" fadeDuration={0} accessible={false} style={styles.fill} />
    {shade ? <LinearGradient pointerEvents="none" colors={[pin('#08122800'), pin('#081228D9')]} locations={[0.28, 1]} style={StyleSheet.absoluteFill} /> : null}
    {children}
  </View>;
}

const memberCount = (group: Group) => group.members ? tn('{n} üye', group.members) : t('İlk üye sen ol');
export const memberText = (group: Group) => [memberCount(group), group.city ? tArea(group.city) : '', group.open ? '' : t('Onayla girilir')].filter(Boolean).join(' · ');

/** Üyesi olduğun grup: kapaklı kart. */
export const GroupCard = memo(function GroupCard({ group, onOpen }: { group: Group; onOpen: (group: Group) => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={groupName(group) + ', ' + memberText(group)} onPress={() => onOpen(group)} style={({ pressed }) => pressed && styles.pressed}>
    <GroupCover group={group} shade style={styles.card}>
      {group.nextEvent && (group.open || isMember(group)) ? <View style={styles.when}><Ionicons name="calendar" size={13} color={pin('#FFFFFF')} />
        <Text style={styles.whenText} numberOfLines={1}>{shortDate(new Date(group.nextEvent)) + ' ' + clock(new Date(group.nextEvent))}</Text></View> : null}
      <Text style={styles.cardName} numberOfLines={2}>{groupName(group)}</Text>
      <Text style={styles.cardMeta} numberOfLines={1}>{group.role === 'pending' ? t('İstek gönderildi') : memberCount(group)}</Text>
    </GroupCover>
  </Pressable>;
});

export const GroupRow = memo(function GroupRow({ group, busy, onOpen, onJoin }: { group: Group; busy: boolean; onOpen: (group: Group) => void; onJoin: (group: Group) => void }) {
  return <View style={styles.row}>
    <Pressable accessibilityRole="button" accessibilityLabel={groupName(group) + ', ' + memberText(group)} onPress={() => onOpen(group)} style={({ pressed }) => [styles.rowOpen, pressed && styles.pressed]}>
      <GroupCover group={group} style={styles.thumb} />
      <View style={styles.rowCopy}>
        <Text style={styles.rowName} numberOfLines={2}>{groupName(group)}</Text>
        {group.open && group.nextEvent ? <Text style={styles.event}>{shortDate(new Date(group.nextEvent)) + ' · ' + clock(new Date(group.nextEvent))}</Text> : group.about ? <Text style={styles.rowAbout} numberOfLines={2}>{groupAbout(group)}</Text> : null}
        <Text style={styles.rowMeta} numberOfLines={1}>{memberText(group)}</Text>
      </View>
    </Pressable>
    <JoinButton group={group} busy={busy} onPress={() => onJoin(group)} />
  </View>;
});

export function JoinButton({ group, busy, onPress, wide }: { group: Group; busy?: boolean; onPress: () => void; wide?: boolean }) {
  const joined = isMember(group), waiting = group.role === 'pending';
  const icon: IconName | undefined = joined ? 'checkmark' : waiting ? 'time-outline' : wide ? 'add' : undefined;
  const label = joined ? t('Üyesin') : waiting ? t('İstek gönderildi') : t('Katıl');
  const color = joined || waiting ? travel.pine : pin('#FFFFFF');
  return <Pressable accessibilityRole="button" accessibilityLabel={groupName(group) + ', ' + label} accessibilityState={{ busy, disabled: busy, selected: joined }} disabled={busy} onPress={onPress}
    style={({ pressed }) => [styles.join, joined || waiting ? liquid.quiet : liquid.primary, wide && styles.joinWide, pressed && styles.pressed]}>
    {busy ? <ActivityIndicator size="small" color={color} /> : icon ? <Ionicons name={icon} size={17} color={color} /> : null}
    {wide || !waiting ? <Text style={[styles.joinText, { color }]} numberOfLines={1}>{label}</Text> : null}
  </Pressable>;
}

/** Üst üste binen küçük portreler. */
export function Faces({ people, size = 28, more = 0 }: { people: readonly GroupPerson[]; size?: number; more?: number }) {
  return <View style={styles.faces} accessible={false}>
    {people.map((person, index) => <View key={person.id} style={[styles.face, { borderRadius: size }, index > 0 && { marginStart: -size * 0.32 }]}><PersonAvatar name={person.name} avatar={person.avatar} size={size} /></View>)}
    {more > 0 ? <Text style={styles.more}>+{more}</Text> : null}
  </View>;
}

/** Etiketi üstünde duran yazı alanı (yazarken ne istendiği kaybolmaz). */
export function GroupField({ label, multiline, ...props }: TextInputProps & { label: string }) {
  return <View style={styles.field}>
    <Text style={styles.fieldLabel}>{label}</Text>
    <TextInput {...props} multiline={multiline} accessibilityLabel={label} placeholderTextColor={travel.faint} style={[styles.input, multiline && styles.inputLong]} />
  </View>;
}

const styles = StyleSheet.create({
  field: { gap: 8 },
  fieldLabel: { color: travel.ink, fontSize: 15, fontWeight: '700' },
  input: { minHeight: 52, paddingHorizontal: 15, paddingVertical: 12, borderRadius: 18, borderCurve: 'continuous', borderWidth: 1, borderColor: travel.line, backgroundColor: travel.surface, color: travel.ink, fontSize: 16 },
  inputLong: { minHeight: 104, lineHeight: 22, textAlignVertical: 'top' },
  cover: { overflow: 'hidden', borderCurve: 'continuous', backgroundColor: pin('#2F62D9'), justifyContent: 'flex-end' },
  // Kapağın iç boşluğu var: yüzde, boşluğun içini ölçer ve kenarda şerit bırakır; 'auto' dört kenara yaslar.
  fill: { position: 'absolute', top: 0, bottom: 0, start: 0, end: 0, width: 'auto', height: 'auto' },
  pressed: { opacity: 0.7 },
  card: { width: 158, height: 188, borderRadius: 26, padding: 13, gap: 1 },
  cardName: { color: pin('#FFFFFF'), fontSize: 18, lineHeight: 22, fontWeight: '800', letterSpacing: -0.3 },
  cardMeta: { color: pin('#E3EBFA'), fontSize: 13, lineHeight: 18, fontWeight: '600' },
  when: { position: 'absolute', top: 10, start: 10, maxWidth: 138, flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 9, paddingVertical: 5, borderRadius: 12, backgroundColor: pin('#081228B8') },
  whenText: { flexShrink: 1, color: pin('#FFFFFF'), fontSize: 12, lineHeight: 16, fontWeight: '700' },
  event: { fontWeight: '700', fontSize: 13, lineHeight: 19, color: travel.pine },
  row: { flexDirection: 'row', alignItems: 'center', gap: 9, padding: 10, backgroundColor: travel.surface, borderRadius: 22, borderCurve: 'continuous', borderWidth: StyleSheet.hairlineWidth, borderColor: travel.line },
  rowOpen: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 13 },
  thumb: { width: 68, height: 76, borderRadius: 15 },
  rowCopy: { flex: 1, minWidth: 0, gap: 1 },
  rowName: { color: travel.ink, fontSize: 17, lineHeight: 22, fontWeight: '800', letterSpacing: -0.2 },
  rowAbout: { color: travel.muted, fontSize: 13.5, lineHeight: 18 },
  rowMeta: { color: travel.pine, fontSize: 13, lineHeight: 18, fontWeight: '700' },
  join: { minHeight: 44, minWidth: 44, maxWidth: '32%', paddingHorizontal: 12, borderRadius: 20, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 },
  joinWide: { maxWidth: '100%', minHeight: 50, borderRadius: 25, flex: 1, paddingHorizontal: 16 },
  joinText: { flexShrink: 1, fontSize: 14.5, fontWeight: '800' },
  faces: { flexDirection: 'row', alignItems: 'center' },
  face: { borderWidth: 2, borderColor: travel.surface, backgroundColor: travel.surface },
  more: { marginStart: 5, color: travel.muted, fontSize: 13, fontWeight: '700' },
});
