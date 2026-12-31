import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Platform, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { pin } from '../../appearance/darkColors';
import { useDiscovery, type NewDiscovery } from '../../context/DiscoveryContext';
import { useSocial } from '../../context/SocialContext';
import { topicOf } from '../../data/groupTopics';
import { parsePlaceCoordinates } from '../../data/places';
import { t, tn, tx } from '../../i18n';
import type { DirectionsTarget } from '../../navigation/types';
import { useAppForeground } from '../../services/appForeground';
import { Alert } from '../../services/appAlert';
import { haptics } from '../../services/haptics';
import { ApiError, type RemotePost, type SocialPerson } from '../../services/social/api';
import { applyGroup, deleteEvent, deleteGroup, groupAbout, groupName, isManager, isMember, loadGroup, manageMember, setGoing, setMembership,
  type Group, type GroupDetail, type GroupEvent, type GroupPerson } from '../../services/social/groups';
import { useRemoteFeed } from '../../services/social/useRemoteFeed';
import { AddDiscoveryModal } from '../AddDiscoveryModal';
import { useOwnFace } from '../business/useOwnFace';
import { PhotoViewer } from '../feed/FeedSheets';
import { RemoteCommentsSheet } from '../feed/RemoteComments';
import { remoteToPost, sharePost } from '../feed/postTools';
import { useRemoteCard, useRemoteMenu } from '../feed/useRemotePosts';
import { MediaGlass } from '../Glass';
import { liquid } from '../liquid';
import { Modal } from '../Modal';
import { PersonName } from '../PlusBadge';
import { Pressable } from '../Pressable';
import { Sheet } from '../Sheet';
import { PersonAvatar } from '../social/PeopleSheet';
import { travel } from '../TravelUI';
import { ComposeBar } from '../feed/ComposeBar';
import { EventCard, EventEditor, SafetyNote } from './EventParts';
import { GroupEditor } from './GroupEditor';
import { Faces, GroupCover, JoinButton, memberText } from './GroupParts';
import { JellyGlyph } from '../JellyIcon';

const roleText = { owner: 'Kurucu', admin: 'Yönetici' } as const;
const failure = (problem: unknown) => Alert.alert(t('Olmadı'), problem instanceof Error ? tx(problem.message) : t('Tekrar dene.'));

/** Grubun kendi sayfası (30 Aralık 2026): kapak, katılma, buluşmalar, üyeler ve yalnız bu grubun paylaşımları. */
export function GroupSheet({ id, initial, onClose, onDirections }: { id: string; initial?: Group; onClose: () => void;
  /** Verilmezse (profilin içinden açılınca) yol tarifi seçeneği çıkmaz. */ onDirections?: (target: DirectionsTarget) => void }) {
  const { top, bottom } = useSafeAreaInsets();
  const { me, report } = useSocial();
  const { region, profileName } = useDiscovery();
  const profilePhotoUri = useOwnFace();
  const [detail, setDetail] = useState<GroupDetail | undefined>(initial && { group: initial, people: [], events: [] });
  const [failed, setFailed] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState<{ kind: 'edit' | 'event' | 'members' | 'post' } | { kind: 'comments' | 'photo'; post: RemotePost }>();
  const [person, setPerson] = useState<SocialPerson | null>(null);
  const PersonProfileSheet = person ? (require('../social/PersonProfileSheet') as typeof import('../social/PersonProfileSheet')).PersonProfileSheet : null;
  const afterMembers = useRef<(() => void) | undefined>(undefined);
  const [now, setNow] = useState(Date.now);
  const active = useAppForeground();
  const group = detail?.group;
  const member = Boolean(group && isMember(group)), manager = Boolean(group && isManager(group)), readable = Boolean(group && (group.open || member));
  const feed = useRemoteFeed(`group:${id}`, readable, active && !panel && !person);
  const close = useCallback(() => setPanel(undefined), []);

  const load = useCallback(async (signal?: AbortSignal) => {
    try {
      const next = await loadGroup(id, signal);
      if (signal?.aborted) return;
      setDetail(next);
      setFailed(undefined);
      applyGroup(id, next.group);
      setNow(Date.now());
    } catch (problem) {
      if (signal?.aborted) return;
      if (problem instanceof ApiError && problem.status === 404) applyGroup(id, null);
      setFailed(problem instanceof Error ? tx(problem.message) : t('Tekrar dene.'));
    }
  }, [id]);
  useEffect(() => { const controller = new AbortController(); void load(controller.signal); return () => controller.abort(); }, [load]);

  const setEvents = (events: GroupEvent[]) => {
    if (!group) return;
    const now = Date.now();
    const nextEvent = events.reduce<number | null>((first, event) =>
      event.at > now && (first == null || event.at < first) ? event.at : first, null);
    setDetail((current) => current && { ...current, events, group: { ...current.group, nextEvent } });
    if (group.nextEvent !== nextEvent) applyGroup(id, { ...group, nextEvent });
  };
  async function run(action: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    try { await action(); haptics.success(); } catch (problem) { failure(problem); } finally { setBusy(false); }
  }
  const change = (join: boolean) => run(async () => {
    const next = await setMembership(id, join);
    if (!next) { onClose(); return; }
    setDetail((current) => current && { ...current, group: next });
    if (next.role === 'pending') Alert.alert(t('İstek gönderildi'), t('Yönetici onaylayınca haber vereceğiz.'));
    await load();
  });
  function membership() {
    if (!group) return;
    haptics.selection();
    if (!group.role) { void change(true); return; }
    Alert.alert(group.role === 'pending' ? t('İstek geri çekilsin mi?') : t('Gruptan ayrılmak istiyor musun?'), group.role === 'owner' ? t('Kuruculuk en eski üyeye geçer. Başka üye yoksa grup silinir.') : undefined, [
      { text: t('Vazgeç'), style: 'cancel' }, { text: group.role === 'pending' ? t('Geri çek') : t('Ayrıl'), style: 'destructive', onPress: () => { void change(false); } }]);
  }
  function more() {
    if (!group) return;
    Alert.alert(groupName(group), undefined, [
      ...(manager ? [{ text: t('Grubu düzenle'), onPress: () => setPanel({ kind: 'edit' }) }] : []),
      ...(!group.official && !manager ? [{ text: t('Şikâyet et'), onPress: () => { void report('group:' + id, 'grup').then(() => Alert.alert(t('Teşekkürler'), t('Şikâyetin incelenecek.'))).catch(failure); } }] : []),
      ...(member ? [{ text: t('Gruptan ayrıl'), style: 'destructive' as const, onPress: membership }] : []),
      ...(group.role === 'owner' ? [{ text: t('Grubu sil'), style: 'destructive' as const, onPress: () => Alert.alert(t('Grup silinsin mi?'), t('Paylaşımlar ve buluşmalar bütün üyelerden kaldırılır.'), [
        { text: t('Vazgeç'), style: 'cancel' }, { text: t('Sil'), style: 'destructive', onPress: () => { void run(async () => { await deleteGroup(id); onClose(); }); } }]) }] : []),
      { text: t('Vazgeç'), style: 'cancel' }]);
  }
  function eventMenu(event: GroupEvent) {
    const point = event.point;
    Alert.alert(event.title, undefined, [
      ...(point && onDirections ? [{ text: t('Yol tarifi al'), onPress: () => onDirections({ name: event.place || event.title, ...point }) }] : []),
      ...(event.author.id === me?.id || manager ? [{ text: t('Buluşmayı sil'), style: 'destructive' as const, onPress: () => { void run(async () => setEvents(await deleteEvent(event.id))); } }]
        : [{ text: t('Şikâyet et'), onPress: () => { void report('event:' + event.id, 'buluşma').then(() => Alert.alert(t('Teşekkürler'), t('Şikâyetin incelenecek.'))).catch(failure); } }]),
      { text: t('Vazgeç'), style: 'cancel' }]);
  }
  const answer = (person: GroupPerson, action: 'accept' | 'remove') => run(async () => { await manageMember(id, person.id, action); await load(); });
  function memberMenu(person: GroupPerson) {
    if (!group || person.id === me?.id) return;
    const strong = group.role === 'owner' || manager && person.role === 'member';
    Alert.alert(person.name, person.handle ? '@' + person.handle : undefined, [
      { text: t('Profili aç'), onPress: () => leaveMembers(person) },
      ...(group.role === 'owner' ? [{ text: person.role === 'admin' ? t('Yöneticiliği al') : t('Yönetici yap'), onPress: () => { void run(async () => { await manageMember(id, person.id, person.role === 'admin' ? 'member' : 'admin'); await load(); }); } }] : []),
      ...(strong && person.role !== 'owner' ? [{ text: t('Gruptan çıkar'), style: 'destructive' as const, onPress: () => { void answer(person, 'remove'); } }] : []),
      { text: t('Vazgeç'), style: 'cancel' }]);
  }
  const openPerson = useCallback((next: Pick<GroupPerson, 'id' | 'name' | 'handle' | 'avatar' | 'plus'>) => setPerson({ id: next.id, name: next.name, handle: next.handle, avatar: next.avatar, plus: next.plus, bio: null }), []);
  /** Üye listesinden profile: iOS bir pencere kapanmadan ötekini açamaz. */
  function leaveMembers(next: GroupPerson) {
    if (Platform.OS === 'ios') afterMembers.current = () => openPerson(next); else openPerson(next);
    close();
  }
  const openComments = useCallback((post: RemotePost) => setPanel({ kind: 'comments', post }), []);
  const openPhoto = useCallback((post: RemotePost) => setPanel({ kind: 'photo', post }), []);
  const menu = useRemoteMenu(feed);
  const openMenu = useCallback((post: RemotePost) => menu(post, { manages: manager,
    extra: post.point && onDirections ? [{ text: t('Yol tarifi al'), onPress: () => onDirections({ name: post.title || post.location || post.author.name, ...post.point! }) }] : [] }), [manager, menu, onDirections]);
  const card = useRemoteCard({ toggleLike: feed.toggleLike, now, onComments: openComments, onMenu: openMenu, onPhoto: openPhoto, onPerson: setPerson });

  function share(input: NewDiscovery) {
    const point = input.coordinates ? parsePlaceCoordinates(input.coordinates) : undefined;
    feed.publish({ title: input.name.trim() || undefined, text: input.description.trim(), location: input.region.trim() || undefined, kind: point ? input.kind : undefined,
      tags: point ? [input.kind] : [], point, photoUri: input.photoUri, aspect: input.photoAspectRatio, visibility: 'public', group: id })
      .then(() => { haptics.success(); setNow(Date.now()); }).catch((problem: unknown) => Alert.alert(t('Paylaşılamadı'), problem instanceof Error ? tx(problem.message) : t('Tekrar dene.')));
  }

  const people = detail?.people ?? [], events = detail?.events ?? [], waiting = detail?.waiting ?? [];
  const header = group ? <View>
    <GroupCover key={group.cover} group={group} shade large style={[styles.cover, { height: 268 + top }]}>
      <LinearGradient pointerEvents="none" colors={[pin('#08122699'), pin('#08122600')]} style={[styles.coverTop, { height: top + 84 }]} />
      <View style={styles.badge}><Ionicons name={topicOf(group.topic).icon} size={15} color={pin('#FFFFFF')} /><Text style={styles.badgeText}>{t(topicOf(group.topic).label)}</Text></View>
      <Text accessibilityRole="header" style={styles.name}>{groupName(group)}</Text>
      <Text style={styles.meta}>{memberText(group)}</Text>
    </GroupCover>
    <View style={styles.body}>
      {group.about ? <Text style={styles.about}>{groupAbout(group)}</Text> : null}
      <View style={styles.actions}>
        <JoinButton group={group} busy={busy} wide onPress={membership} />
        {member ? <Pressable accessibilityRole="button" onPress={() => { haptics.selection(); setPanel({ kind: 'event' }); }} style={({ pressed }) => [styles.action, liquid.primary, pressed && styles.pressed]}>
          <Ionicons name="calendar" size={18} color="#FFFFFF" /><Text style={styles.actionText} numberOfLines={1}>{t('Buluşma kur')}</Text>
        </Pressable> : null}
      </View>
      {waiting.length ? <View style={styles.waiting}>
        <Text style={styles.sectionTitle}>{tn('{n} kişi katılmak istiyor', waiting.length)}</Text>
        {waiting.map((person) => <View key={person.id} style={styles.person}>
          <Pressable accessibilityRole="button" onPress={() => openPerson(person)} style={styles.personTap}><PersonAvatar name={person.name} avatar={person.avatar} size={44} />
            <View style={styles.flex}><PersonName name={person.name} plus={person.plus} biz={person.biz} mark={person.mark} style={styles.personName} /><Text style={styles.personMeta} numberOfLines={1}>@{person.handle}</Text></View></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={t('Reddet') + ', ' + person.name} disabled={busy} onPress={() => { void answer(person, 'remove'); }} style={[styles.round, liquid.quiet]}><Ionicons name="close" size={20} color={travel.ink} /></Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={t('Kabul et') + ', ' + person.name} disabled={busy} onPress={() => { void answer(person, 'accept'); }} style={[styles.round, liquid.primary]}><Ionicons name="checkmark" size={20} color="#FFFFFF" /></Pressable>
        </View>)}
      </View> : null}
      {readable && people.length ? <Pressable accessibilityRole="button" accessibilityLabel={t('Üyeler') + ', ' + tn('{n} üye', group.members)} onPress={() => { haptics.selection(); setPanel({ kind: 'members' }); }} style={({ pressed }) => [styles.members, pressed && styles.pressed]}>
        <Faces people={people.slice(0, 6)} size={34} more={Math.max(0, group.members - 6)} />
        <Text style={styles.membersText}>{t('Üyeler')}</Text><Ionicons name="chevron-forward" size={18} color={travel.muted} />
      </Pressable> : null}
      {events.length ? <View style={styles.section}>
        <Text accessibilityRole="header" style={styles.sectionTitle}>{t('Buluşmalar')}</Text>
        {events.map((event) => <EventCard key={event.id} event={event} member={member} busy={busy} onMore={() => eventMenu(event)}
          onGoing={() => { void run(async () => setEvents(await setGoing(event.id, !event.joined))); }}
          onDirections={event.point && onDirections ? () => onDirections({ name: event.place || event.title, ...event.point! }) : undefined} />)}
        {member ? <SafetyNote /> : null}
      </View> : null}
      {readable ? <View style={styles.section}>
        <Text accessibilityRole="header" style={styles.sectionTitle}>{t('Paylaşımlar')}</Text>
        {member ? <ComposeBar name={profileName || me?.name || ''} avatar={profilePhotoUri ?? me?.avatar} text={t('Gruba bir şey yaz')} onPress={() => setPanel({ kind: 'post' })} /> : null}
      </View> : detail && !failed ? <View style={styles.locked}><JellyGlyph name="lock-closed-outline" size={26} color={travel.pine} />
        <Text style={styles.lockedText}>{group.role === 'pending' ? t('Yönetici onaylayınca paylaşımlar ve buluşmalar burada açılır.') : t('Bu grubun paylaşımlarını ve buluşmalarını yalnız üyeler görür.')}</Text></View> : null}
    </View>
  </View> : undefined;

  const comments = panel?.kind === 'comments' ? feed.posts.find((item) => item.id === panel.post.id) ?? panel.post : undefined;
  const rows = useMemo(() => readable ? feed.posts : [], [feed.posts, readable]);
  return <Modal visible animationType="slide" presentationStyle="overFullScreen" onRequestClose={onClose}>
    <StatusBar style="light" />
    <View style={styles.screen}>
      {!group ? <View style={[styles.center, { paddingTop: top }]}>{failed ? <Text style={styles.lockedText}>{failed}</Text> : <ActivityIndicator accessibilityLabel={t('Yükleniyor…')} color={travel.pine} />}</View>
        : <FlatList data={rows} keyExtractor={(post) => post.id} renderItem={({ item }) => <View style={styles.row}>{card(item)}</View>} ListHeaderComponent={header}
          initialNumToRender={2} maxToRenderPerBatch={4} windowSize={7} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: Math.max(bottom, 16) + 24 }}
          refreshControl={<RefreshControl refreshing={feed.refreshing} tintColor={pin('#FFFFFF')} progressViewOffset={top} onRefresh={() => { void feed.load('refresh'); void load(); }} />}
          onEndReachedThreshold={0.6} onEndReached={() => { if (feed.more && !feed.loading && feed.failedMode !== 'more') void feed.load('more'); }}
          ListEmptyComponent={!readable ? undefined : feed.loading ? <ActivityIndicator color={travel.pine} style={styles.loading} />
            : <Text style={styles.empty}>{feed.error ? tx(feed.error) : member ? t('Henüz paylaşım yok. İlk yazan sen ol.') : t('Henüz paylaşım yok.')}</Text>} />}
      <View pointerEvents="box-none" style={[styles.bar, { top: top + 8 }]}>
        <RoundGlass icon="chevron-down" label={t('Kapat')} onPress={onClose} onCover={Boolean(group)} />
        {group && (member || !group.official) ? <RoundGlass icon="ellipsis-horizontal" label={t('Diğer seçenekler')} onPress={more} onCover /> : null}
      </View>
    </View>
    {panel?.kind === 'edit' && group ? <GroupEditor group={group} onClose={close} onSaved={(next) => { close(); setDetail((current) => current && { ...current, group: next }); }} /> : null}
    {panel?.kind === 'event' ? <EventEditor groupId={id} onClose={close} onCreated={setEvents} /> : null}
    <AddDiscoveryModal appearance="minimal" visible={panel?.kind === 'post'} region={region} onClose={close} onSubmit={share}
      seenBy={group?.open ? t('Bu grup açık: paylaşımını herkes görebilir.') : t('Paylaşımını yalnız grup üyeleri görür.')}
      audience={group ? <View style={styles.audience}><Ionicons name="people" size={18} color={travel.pine} /><Text style={styles.audienceText}>{t('{group} grubunda paylaşılacak', { group: groupName(group) })}</Text></View> : undefined} />
    <Sheet title={t('Üyeler')} visible={panel?.kind === 'members'} onClose={close} onDismiss={() => { const next = afterMembers.current; afterMembers.current = undefined; next?.(); }} appearance="minimal">
      <View style={styles.people}>{people.map((person) => <Pressable key={person.id} accessibilityRole="button" disabled={person.id === me?.id} onPress={() => { haptics.selection(); if (manager) memberMenu(person); else leaveMembers(person); }}
        style={({ pressed }) => [styles.personTap, pressed && styles.pressed]}>
        <PersonAvatar name={person.name} avatar={person.avatar} size={48} />
        <View style={styles.flex}><PersonName name={person.name} plus={person.plus} biz={person.biz} mark={person.mark} style={styles.personName} /><Text style={styles.personMeta} numberOfLines={1}>@{person.handle}</Text></View>
        {person.role === 'owner' || person.role === 'admin' ? <Text style={styles.role}>{t(roleText[person.role])}</Text> : null}
      </Pressable>)}</View>
    </Sheet>
    {comments ? <RemoteCommentsSheet key={comments.id} post={comments} onClose={close} authorName={comments.author.id === me?.id ? profileName || undefined : undefined}
      onCountChange={(delta) => feed.patch(comments.id, (post) => ({ comments: Math.max(0, post.comments + delta) }))}
      onLike={() => { haptics.light(); void feed.toggleLike(comments); }} onShare={() => { void sharePost(remoteToPost(comments), undefined, comments); }} /> : null}
    {panel?.kind === 'photo' && panel.post.photo ? <PhotoViewer photo={{ source: { uri: panel.post.photo }, label: panel.post.title ?? undefined }} onClose={close} /> : null}
    {PersonProfileSheet ? <PersonProfileSheet person={person} onClose={() => setPerson(null)} onDirections={onDirections ? (target) => { setPerson(null); onDirections(target); } : undefined} /> : null}
  </Modal>;
}

function RoundGlass({ icon, label, onPress, onCover }: { icon: 'chevron-down' | 'ellipsis-horizontal'; label: string; onPress: () => void; onCover: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [styles.glass, !onCover && liquid.quiet, pressed && styles.pressed]}>
    {onCover ? <MediaGlass radius={22} /> : null}<Ionicons name={icon} size={22} color={onCover ? pin('#FFFFFF') : travel.ink} />
  </Pressable>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: travel.background },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 30 },
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.68 },
  bar: { position: 'absolute', start: 14, end: 14, flexDirection: 'row', justifyContent: 'space-between' },
  glass: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  cover: { paddingHorizontal: 18, paddingBottom: 20, gap: 4, borderBottomLeftRadius: 34, borderBottomRightRadius: 34 },
  coverTop: { position: 'absolute', top: 0, start: 0, end: 0 },
  badge: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 11, paddingVertical: 5, borderRadius: 14, backgroundColor: pin('#FFFFFF33'), marginBottom: 4 },
  badgeText: { color: pin('#FFFFFF'), fontSize: 13.5, lineHeight: 18, fontWeight: '700' },
  name: { color: pin('#FFFFFF'), fontSize: 33, lineHeight: 39, fontWeight: '800', letterSpacing: -1 },
  meta: { color: pin('#E8EEFA'), fontSize: 15, lineHeight: 20, fontWeight: '600' },
  body: { width: '100%', maxWidth: 690, alignSelf: 'center', padding: 16, gap: 18 },
  about: { color: travel.ink, fontSize: 17, lineHeight: 24, paddingHorizontal: 2 },
  actions: { flexDirection: 'row', gap: 10 },
  action: { flex: 1, flexBasis: 0, minHeight: 50, borderRadius: 25, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
  actionText: { flexShrink: 1, color: '#FFFFFF', fontSize: 14.5, fontWeight: '800' },
  waiting: { gap: 12, padding: 15, borderRadius: 26, borderCurve: 'continuous', backgroundColor: travel.mint },
  person: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  personTap: { flexGrow: 1, flexShrink: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  personName: { color: travel.ink, fontSize: 16.5, lineHeight: 21, fontWeight: '700' },
  personMeta: { color: travel.muted, fontSize: 14, lineHeight: 19 },
  round: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  members: { minHeight: 58, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, borderRadius: 22, borderCurve: 'continuous', backgroundColor: travel.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: travel.line },
  membersText: { flex: 1, textAlign: 'right', color: travel.ink, fontSize: 15.5, fontWeight: '700' },
  section: { gap: 12 },
  sectionTitle: { color: travel.ink, fontSize: 21, lineHeight: 27, fontWeight: '800', letterSpacing: -0.5 },
  locked: { alignItems: 'center', gap: 10, padding: 24, borderRadius: 26, borderCurve: 'continuous', backgroundColor: travel.mint },
  lockedText: { color: travel.ink, fontSize: 16, lineHeight: 22, textAlign: 'center' },
  row: { width: '100%', maxWidth: 690, alignSelf: 'center', paddingHorizontal: 16, paddingBottom: 14 },
  loading: { paddingVertical: 30 },
  empty: { color: travel.muted, fontSize: 16, lineHeight: 22, textAlign: 'center', paddingHorizontal: 30, paddingVertical: 24 },
  people: { gap: 16 },
  role: { color: travel.pine, fontSize: 14, fontWeight: '700' },
  audience: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, minHeight: 48, borderRadius: 18, backgroundColor: travel.mint },
  audienceText: { flex: 1, color: travel.ink, fontSize: 15, fontWeight: '600' },
});
