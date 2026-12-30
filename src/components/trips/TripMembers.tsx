import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Alert } from '../../services/appAlert';
import { Pressable } from '../Pressable';
import type { Trip, TripMember } from '../../context/DiscoveryContext';
import { useSharedTrips } from '../../context/SharedTripsContext';
import { useSocial } from '../../context/SocialContext';
import { haptics } from '../../services/haptics';
import type { SocialPerson } from '../../services/social/api';
import { roleLabel } from '../../services/social/sharedTrips';
import { Sheet } from '../Sheet';
import { TravelButton, TravelPanel, travel } from '../TravelUI';
import { liquid } from '../liquid';
import { PersonAvatar } from '../social/PeopleSheet';
import { useKeepMounted } from '../useKeepMounted';
import { t, tn, tx } from '../../i18n';
import { PersonName } from '../PlusBadge';

/*
 * Ortak gezi kartı ve üyeler sayfası (16 Aralık 2026).
 * Davet yalnız arkadaş listesinden (sunucu da arkadaşlık ister). Roller: Sahip / Düzenleyebilir / Sadece bakar.
 */

const failure = (error: unknown) => error instanceof Error && error.message ? tx(error.message) : t('Bağlantıyı kontrol edip tekrar dene.');

export function TripMembersCard({ trip }: { trip: Trip }) {
  const shared = useSharedTrips();
  const [open, setOpen] = useState(false);
  const mounted = useKeepMounted(open);
  if (!shared.available && !trip.shared) return null;
  const members = trip.shared?.members ?? [];
  const role = trip.shared?.role;
  const others = members.filter((member) => member.id !== shared.me?.id);
  const title = trip.shared ? t('Birlikte planlanıyor') : t('Arkadaşlarla planla');
  const detail = trip.shared
    ? (others.length ? others.map((member) => member.name.split(' ')[0]).slice(0, 3).join(', ') + (others.length > 3 ? ' +' + (others.length - 3) : '') : t('Henüz kimse yok'))
      + (role && role !== 'owner' ? ' · ' + t('Sen') + ': ' + t(roleLabel[role]) : '')
    : t('Arkadaşını ekle, planı birlikte düzenleyin.');
  return <>
    <TravelPanel style={styles.card}>
      <Pressable accessibilityRole="button" accessibilityLabel={title + ', ' + detail} onPress={() => { haptics.light(); setOpen(true); }}
        style={({ pressed }) => [styles.cardRow, pressed && styles.pressed]}>
        {members.length ? <View style={styles.stack}>
          {members.slice(0, 4).map((member, index) => <View key={member.id} style={[styles.stacked, index > 0 && styles.overlap]}>
            <PersonAvatar name={member.name} avatar={member.avatar} size={32} />
          </View>)}
        </View> : <View style={styles.icon}><Ionicons name="people-outline" size={21} color={travel.ink} /></View>}
        <View style={styles.flex}>
          <Text style={styles.title}>{title}</Text>
          <Text numberOfLines={1} style={styles.meta}>{detail}</Text>
        </View>
        <Ionicons name="chevron-forward" size={16} color={travel.faint} />
      </Pressable>
    </TravelPanel>
    {mounted ? <TripMembersSheet trip={trip} visible={open} onClose={() => setOpen(false)} /> : null}
  </>;
}

function TripMembersSheet({ trip, visible, onClose }: { trip: Trip; visible: boolean; onClose: () => void }) {
  const shared = useSharedTrips();
  const social = useSocial();
  const [busy, setBusy] = useState<string>();
  const members = trip.shared?.members ?? [];
  const owner = !trip.shared || trip.shared.role === 'owner';
  const memberIds = new Set(members.map((member) => member.id));
  const candidates = social.friends.filter((friend) => !memberIds.has(friend.id));

  async function run(key: string, work: () => Promise<void>, failTitle: string) {
    if (busy) return;
    setBusy(key);
    try {
      await work();
      haptics.success();
    } catch (error) {
      Alert.alert(failTitle, failure(error));
    } finally {
      setBusy(undefined);
    }
  }

  function invite(friend: SocialPerson) {
    Alert.alert(t('{name} eklensin mi?', { name: friend.name }), t('Gezi planını görecek ve sana bildirim gelecek.'), [
      { text: t('Vazgeç'), style: 'cancel' },
      { text: t('Sadece bakar'), onPress: () => { void run(friend.id, () => shared.invite(trip, friend, 'viewer'), t('Eklenemedi')); } },
      { text: t('Düzenleyebilir'), onPress: () => { void run(friend.id, () => shared.invite(trip, friend, 'editor'), t('Eklenemedi')); } },
    ]);
  }

  function manage(member: TripMember) {
    const next = member.role === 'editor' ? 'viewer' : 'editor';
    Alert.alert(member.name, t(roleLabel[member.role]), [
      { text: t('Vazgeç'), style: 'cancel' },
      { text: next === 'editor' ? t('Düzenleyebilsin') : t('Sadece baksın'), onPress: () => { void run(member.id, () => shared.setRole(trip, member.id, next), t('Değiştirilemedi')); } },
      { text: t('Geziden çıkar'), style: 'destructive', onPress: () => { void run(member.id, () => shared.removeMember(trip, member.id), t('Çıkarılamadı')); } },
    ]);
  }

  return <Sheet title={t('Gezi arkadaşları')} visible={visible} onClose={onClose} appearance="minimal">
    <View style={styles.sheet}>
      {members.length ? <TravelPanel style={styles.group}>
        {members.map((member, index) => {
          const me = member.id === shared.me?.id;
          const editable = owner && !me && member.role !== 'owner';
          return <Pressable key={member.id} disabled={!editable || Boolean(busy)} accessibilityRole={editable ? 'button' : undefined}
            accessibilityLabel={member.name + ', ' + t(roleLabel[member.role])} onPress={() => manage(member)}
            style={({ pressed }) => [styles.row, index > 0 && styles.divided, pressed && styles.pressed]}>
            <PersonAvatar name={member.name} avatar={member.avatar} size={40} />
            <View style={styles.flex}>
              <PersonName style={styles.title} name={member.name + (me ? ' (' + t('sen') + ')' : '')} plus={member.plus} biz={member.biz} mark={member.mark} lines={2} />
              <Text style={styles.meta}>@{member.handle}</Text>
            </View>
            {busy === member.id ? <ActivityIndicator color={travel.ink} /> : <Text style={[styles.badge, member.role === 'owner' && styles.ownerBadge]}>{t(roleLabel[member.role])}</Text>}
          </Pressable>;
        })}
      </TravelPanel> : <Text style={styles.meta}>{t('Arkadaşını ekleyince gezi ortak olur: duraklar, gün notları ve oylar herkeste aynı görünür.')}</Text>}

      {owner ? <>
        <Text accessibilityRole="header" style={styles.heading}>{t('Arkadaş ekle')}</Text>
        {!shared.available ? <Text style={styles.meta}>{t('Topluluk bağlantısı kurulunca arkadaş ekleyebilirsin.')}</Text>
          : candidates.length ? <TravelPanel style={styles.group}>
            {candidates.map((friend, index) => <Pressable key={friend.id} disabled={Boolean(busy)} accessibilityRole="button"
              accessibilityLabel={friend.name + ', ' + t('geziye ekle')} onPress={() => invite(friend)}
              style={({ pressed }) => [styles.row, index > 0 && styles.divided, pressed && styles.pressed]}>
              <PersonAvatar name={friend.name} avatar={friend.avatar} size={40} />
              <View style={styles.flex}>
                <PersonName style={styles.title} name={friend.name} plus={friend.plus} biz={friend.biz} mark={friend.mark} lines={2} />
                <Text style={styles.meta}>@{friend.handle}</Text>
              </View>
              {busy === friend.id ? <ActivityIndicator color={travel.ink} /> : <Ionicons name="person-add-outline" size={20} color={travel.ink} />}
            </Pressable>)}
          </TravelPanel>
          : <Text style={styles.meta}>{social.friends.length ? t('Bütün arkadaşların bu gezide.') : t('Önce Profil › Arkadaşlar\'dan arkadaş ekle; sonra onları geziye davet edebilirsin.')}</Text>}
      </> : trip.shared ? <TravelButton secondary icon="exit-outline" title={t('Geziden ayrıl')} onPress={() => Alert.alert(t('Geziden ayrılsın mı?'),
        t('Plan bu telefondan kalkar; tekrar görmek için seni yeniden eklemeleri gerekir.'), [
          { text: t('Vazgeç'), style: 'cancel' },
          { text: t('Ayrıl'), style: 'destructive', onPress: () => { const me = shared.me?.id; if (me) void run(me, async () => { await shared.removeMember(trip, me); onClose(); }, t('Ayrılamadın')); } },
        ])} /> : null}
    </View>
  </Sheet>;
}

/** Durak satırındaki oy düğmesi: 👍 ve sayı. */
export function StopVote({ trip, placeId }: { trip: Trip; placeId: string }) {
  const shared = useSharedTrips();
  const voters = trip.shared?.votes[placeId] ?? [];
  const mine = Boolean(shared.me && voters.includes(shared.me.id));
  if (!trip.shared) return null;
  const names = voters.map((id) => trip.shared?.members.find((member) => member.id === id)?.name.split(' ')[0]).filter(Boolean);
  return <Pressable accessibilityRole="button" accessibilityState={{ selected: mine }}
    accessibilityLabel={(mine ? t('Oyunu geri al') : t('Bu durağa oy ver')) + ', ' + tn('{n} oy', voters.length) + (names.length ? ': ' + names.join(', ') : '')}
    onPress={() => {
      haptics.selection();
      shared.vote(trip, placeId, !mine).catch((error: unknown) => Alert.alert(t('Oy verilemedi'), failure(error)));
    }}
    style={({ pressed }) => [styles.vote, mine && styles.voteOn, pressed && styles.pressed]}>
    <Ionicons name={mine ? 'thumbs-up' : 'thumbs-up-outline'} size={15} color={mine ? travel.inverse : travel.ink} />
    {voters.length ? <Text style={[styles.voteText, mine && styles.voteTextOn]}>{voters.length}</Text> : null}
  </Pressable>;
}

/** "Ayşe ekledi" satırı (kendi eklediklerinde gösterilmez). */
export function addedByName(trip: Trip, placeId: string, meId?: string) {
  const by = trip.shared?.addedBy[placeId];
  if (!by || by === meId) return undefined;
  const member = trip.shared?.members.find((item) => item.id === by);
  return member ? t('{name} ekledi', { name: member.name.split(' ')[0] }) : undefined;
}

const styles = StyleSheet.create({
  card: { borderRadius: 23, paddingHorizontal: 12, paddingVertical: 4 },
  cardRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56 },
  icon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: travel.subtle },
  stack: { flexDirection: 'row' },
  stacked: { borderRadius: 18, borderWidth: 2, borderColor: travel.surface },
  overlap: { marginLeft: -12 },
  flex: { flex: 1, minWidth: 0, gap: 2 },
  title: { color: travel.ink, fontSize: 15, lineHeight: 20, fontWeight: '700' },
  heading: { color: travel.ink, fontSize: 17, lineHeight: 22, fontWeight: '800', marginTop: 6 },
  meta: { color: travel.muted, fontSize: 13, lineHeight: 18 },
  pressed: { opacity: 0.6 },
  sheet: { gap: 12, paddingBottom: 12 },
  group: { borderRadius: 22, paddingHorizontal: 12, paddingVertical: 2 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 60, paddingVertical: 6 },
  divided: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: travel.line },
  badge: { overflow: 'hidden', color: travel.ink, fontSize: 12, fontWeight: '700', paddingHorizontal: 9, paddingVertical: 4, borderRadius: 10, backgroundColor: travel.subtle },
  ownerBadge: { color: travel.inverse, backgroundColor: travel.pine },
  vote: { minWidth: 44, height: 32, paddingHorizontal: 9, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4,
    borderRadius: 16, borderWidth: 1, borderColor: travel.line, backgroundColor: travel.surface },
  voteOn: { ...liquid.primary, boxShadow: undefined },
  voteText: { color: travel.ink, fontSize: 13, fontWeight: '700', fontVariant: ['tabular-nums'] },
  voteTextOn: { color: travel.inverse },
});
