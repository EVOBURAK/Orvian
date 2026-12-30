import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Image, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { pin } from '../../appearance/darkColors';
import { useSocial } from '../../context/SocialContext';
import { provincePlatesOf } from '../../data/provinceLocation';
import { findProvince, provinces } from '../../data/provinces';
import { currentLocale, t, tArea, tx } from '../../i18n';
import type { IconName } from '../../icons';
import { Alert } from '../../services/appAlert';
import { useAppForeground } from '../../services/appForeground';
import { haptics } from '../../services/haptics';
import { profileLink, shareLink } from '../../services/shareLinks';
import { api, type RemotePost, type SocialPerson } from '../../services/social/api';
import type { Group } from '../../services/social/groups';
import { useRemoteFeed } from '../../services/social/useRemoteFeed';
import { useVisits, visitWhen, type VisitRow } from '../../services/social/visits';
import { BusinessCard, type BusinessTarget } from '../business/BusinessCard';
import { MediaGlass } from '../Glass';
import { GroupCard } from '../groups/GroupParts';
import { liquid } from '../liquid';
import { Modal } from '../Modal';
import { AccountBadge } from '../PlusBadge';
import { Pressable } from '../Pressable';
import { HighlightsRow } from '../story/Highlights';
import { PostGrid } from '../profile/PostGrid';
import { ProfileCanvas, useCoverHeight } from '../profile/ProfileCanvas';
import { ProfileCover, profileCovers } from '../profile/ProfileCover';
import { ProfileIdentity, ProfilePortrait, ProfileStats, type ProfileStat } from '../profile/ProfileIdentity';
import { ProfileTabs, SectionHeader, TabEmpty } from '../profile/ProfileParts';
import { ProvinceMap } from '../profile/ProvinceMap';
import { journeyStages, stageAt } from '../profile/TravelMap';
import { travel } from '../TravelUI';
import { useKeepMounted } from '../useKeepMounted';
import { PersonPosts } from './PersonPosts';

/*
 * KİŞİ PROFİLİ (30 Aralık 2026'da yeniden yazıldı): kendi profilinle aynı iskelet. Kenardan kenara kapak (en sevilen
 * fotoğrafı), taşan portre, künye, eylemler, sayılar; altında Paylaşımlar, Haritası ve Ortak gruplar sekmeleri.
 * Profil `GET /v1/users/:id`, paylaşımlar `GET /v1/feed?scope=user` (yalnız görebildiklerin).
 */
export function PersonProfileSheet({ person, onClose, onDirections }: { person: SocialPerson | null; onClose: () => void; onDirections?: (target: BusinessTarget) => void }) {
  // Kapanırken içerik boşalmasın diye son kişi tutulur.
  const last = useRef(person);
  if (person) last.current = person;
  const shown = person ?? last.current;
  const [chat, setChat] = useState(false);
  useEffect(() => { setChat(false); }, [person?.id]);
  const Chat = useKeepMounted(chat) ? (require('./FriendChatSheet') as typeof import('./FriendChatSheet')).FriendChatSheet : null;
  return <Modal visible={Boolean(person)} animationType="slide" presentationStyle="overFullScreen" onRequestClose={onClose}>
    {shown ? <PersonProfile key={shown.id} person={shown} onClose={onClose} onBlocked={onClose} onMessage={() => setChat(true)} onDirections={onDirections} /> : null}
    {Chat && shown ? <Chat visible={chat} friend={shown} onClose={() => setChat(false)} /> : null}
  </Modal>;
}

type Tab = 'posts' | 'map' | 'groups';
const accent = travel.accent;

/** Profilin kendisi; sohbetin içinde sağdan kayan katmanda da kullanılır (`back`). */
export function PersonProfile({ person, onClose, back, onMessage, onBlocked, onDirections }: {
  person: SocialPerson; onClose: () => void; back?: boolean; onMessage?: () => void; onBlocked: () => void;
  /** İşletme kartındaki yol tarifi: açık sayfaları kapatıp haritaya geçmek açanın işidir. */ onDirections?: (target: BusinessTarget) => void;
}) {
  const social = useSocial();
  const { width } = useWindowDimensions();
  const inner = Math.min(width, 740) - 36;
  const coverHeight = useCoverHeight() + 26;
  const active = useAppForeground();
  const [profile, setProfile] = useState<SocialPerson>();
  const [failed, setFailed] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<Tab>('posts');
  const [opened, setOpened] = useState<string>();
  const [group, setGroup] = useState<Group>();
  const [duel, setDuel] = useState(false);
  const DuelSheet = useKeepMounted(duel) ? (require('./ProvinceDuel') as typeof import('./ProvinceDuel')).ProvinceDuelSheet : null;
  const GroupSheet = group ? (require('../groups/GroupSheet') as typeof import('../groups/GroupSheet')).GroupSheet : null;
  const id = person.id;
  const feed = useRemoteFeed(`user:${id}`, true, active);
  const posts = useMemo(() => feed.posts.filter((post) => !post.story), [feed.posts]);

  const [revision, refresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    api<{ user: SocialPerson }>('/v1/users/' + encodeURIComponent(id), { signal: controller.signal })
      .then(({ user }) => { if (!controller.signal.aborted) { setProfile(user); setFailed(undefined); } })
      .catch((problem: unknown) => { if (!controller.signal.aborted) setFailed(problem instanceof Error ? tx(problem.message) : t('Profil açılamadı')); });
    return () => controller.abort();
  }, [id, revision]);
  const reload = () => { refresh((value) => value + 1); void feed.load('reset'); };

  const shown = profile ?? person;
  const relation = social.relationOf(id) === 'none' && shown.relation ? shown.relation : social.relationOf(id);
  const known = relation === 'friend' || relation === 'self';

  async function run(action: 'add' | 'remove') {
    setBusy(true);
    try {
      const next = await social.setFriend(shown, action);
      setProfile((current) => ({ ...(current ?? shown), relation: next }));
      reload();
      void social.refreshNotifications();
      if (action === 'add') haptics.success(); else haptics.selection();
    } catch (problem) {
      Alert.alert(t('Olmadı'), problem instanceof Error ? tx(problem.message) : t('Tekrar dene.'));
    } finally { setBusy(false); }
  }
  function friendPress() {
    if (relation === 'none' || relation === 'incoming') { void run('add'); return; }
    Alert.alert(relation === 'friend' ? t('{name} arkadaşlıktan çıkarılsın mı?', { name: shown.name }) : t('İstek geri çekilsin mi?'), undefined, [
      { text: t('Vazgeç'), style: 'cancel' },
      { text: relation === 'friend' ? t('Çıkar') : t('Geri çek'), style: 'destructive', onPress: () => { void run('remove'); } },
    ]);
  }
  function more() {
    Alert.alert(shown.name, '@' + shown.handle, [
      { text: t('Şikâyet et'), onPress: () => { void social.report('user:' + id, 'kişi').then(() => Alert.alert(t('Teşekkürler'), t('Şikâyetin incelenecek.'))).catch(() => Alert.alert(t('Gönderilemedi'), t('Tekrar dene.'))); } },
      { text: t('Engelle'), style: 'destructive', onPress: () => {
        Alert.alert(t('{name} engellensin mi?', { name: shown.name }), t('Birbirinizin paylaşımlarını görmezsiniz ve arkadaşlığınız biter.'), [
          { text: t('Vazgeç'), style: 'cancel' },
          { text: t('Engelle'), style: 'destructive', onPress: () => { void social.block(id).then(() => { haptics.success(); onBlocked(); }).catch(() => Alert.alert(t('Engellenemedi'), t('Tekrar dene.'))); } },
        ]);
      } },
      { text: t('Kapat'), style: 'cancel' },
    ]);
  }

  // En sevilen fotoğraf kapakta durur; ızgarada zaten kendi yerinde.
  const cover = useMemo(() => posts.filter((post) => post.photo).sort((a, b) => b.likes - a.likes || b.createdAt - a.createdAt)[0]?.photo, [posts]);
  // Arkadaş ziyaretlerini paylaşıyorsa gerçekten gittiği iller; değilse paylaşımlarından çıkanlar.
  const { friends: sharing } = useVisits();
  const visits = sharing.find((item) => item.id === id);
  const posted = useMemo(() => {
    const points = posts.flatMap((post) => post.point ? [post.point] : []);
    // Noktası olmayan paylaşımda ("Uzungöl, Trabzon") il adından bakılır.
    const named = posts.flatMap((post) => post.point ? [] : (post.location ?? '').split(/[,·/]/).flatMap((part) => findProvince(part.trim())?.plate ?? []));
    return [...new Set([...(points.length ? provincePlatesOf(points) : []), ...named])].filter(Boolean);
  }, [posts]);
  const plates = visits?.plates ?? posted;
  const groups = profile?.groups ?? [];
  const likes = posts.reduce((sum, post) => sum + post.likes, 0);
  const link = profileLink(shown.handle);
  const first = (name: string) => name.split(' ')[0];

  const tabs: readonly { id: Tab; label: string; icon: IconName; iconOn: IconName }[] = [
    { id: 'posts', label: 'Paylaşımlar', icon: 'grid-outline', iconOn: 'grid' },
    { id: 'map', label: 'Haritası', icon: 'map-outline', iconOn: 'map' },
    ...(groups.length ? [{ id: 'groups' as const, label: 'Ortak gruplar', icon: 'people-outline' as const, iconOn: 'people' as const }] : []),
  ];
  const showMap = () => setTab('map');
  const stats: ProfileStat[] = [
    { label: 'Paylaşım', value: profile?.posts ?? (feed.loading ? undefined : posts.length), onPress: () => setTab('posts') },
    { label: 'Arkadaş', value: profile?.friends },
    ...(visits ? [{ label: 'İl', value: plates.length, of: '/81', onPress: showMap }] : [{ label: 'Beğeni', value: feed.loading && !posts.length ? undefined : likes }]),
  ];
  const actions = relation === 'self' ? undefined
    : relation === 'incoming' ? <>
      <Action primary icon="checkmark" label={t('İsteği kabul et')} busy={busy} onPress={friendPress} />
      <Action label={t('Reddet')} spoken={t('İsteği reddet')} busy={busy} onPress={() => { void run('remove'); }} />
    </> : relation === 'friend' ? <>
      {onMessage ? <Action primary icon="chatbubble-ellipses" label={t('Mesaj')} onPress={onMessage} /> : null}
      <Action icon="checkmark-done" label={t('Arkadaşsınız')} busy={busy} onPress={friendPress} />
      {visits ? <Action icon="git-compare" label={t('Kapış')} spoken={t('İl kapışması')} onPress={() => { haptics.selection(); setDuel(true); }} /> : null}
    </> : relation === 'outgoing' ? <Action icon="time-outline" label={t('İstek gönderildi')} busy={busy} onPress={friendPress} />
      : <Action primary icon="person-add" label={t('Arkadaş ekle')} busy={busy} onPress={friendPress} />;

  return <>
    <ProfileCanvas page coverHeight={coverHeight}
      cover={cover ? <View style={styles.cover}>
        <Image source={{ uri: cover }} style={styles.coverImage} resizeMode="cover" accessible={false} />
        <LinearGradient pointerEvents="none" colors={[pin('#08122699'), pin('#08122600'), pin('#08122659')]} locations={[0, 0.5, 1]} style={StyleSheet.absoluteFill} />
      </View> : <ProfileCover index={coverOf(id)} accent={accent} bar />}
      toolbar={<>
        <CoverButton icon={back ? 'chevron-back' : 'chevron-down'} label={back ? t('Sohbete dön') : t('Kapat')} onPress={onClose} />
        <View style={styles.flex} />
        {link ? <CoverButton icon="share-outline" label={t('Profili paylaş')} onPress={() => { haptics.selection(); void shareLink(link, { title: shown.name + ' · Orvian' }); }} /> : null}
        {relation !== 'self' ? <CoverButton icon="ellipsis-horizontal" label={t('Diğer seçenekler')} onPress={more} /> : null}
      </>}
      title={<View style={styles.barTitle}>
        <Pressable accessibilityRole="button" accessibilityLabel={back ? t('Sohbete dön') : t('Kapat')} hitSlop={8} onPress={onClose} style={styles.barBack}><Ionicons name={back ? 'chevron-back' : 'chevron-down'} size={22} color={travel.ink} /></Pressable>
        <ProfilePortrait name={shown.name} uri={shown.avatar} accent={accent} size={34} rim={1} />
        <Text style={styles.barName} numberOfLines={1}>{shown.name}</Text>
        <AccountBadge of={shown} size={18} />
      </View>}>
      <ProfileIdentity name={shown.name} plus={shown.plus} biz={shown.biz} mark={shown.mark} uri={shown.avatar} accent={accent} handle={shown.handle} badge={relation === 'friend' ? 'Arkadaşın' : undefined} bio={shown.bio}
        link={<Facts joined={profile?.joined} plates={visits ? plates.length : 0} staff={profile?.staff} />} actions={actions} />
      <ProfileStats items={stats} />
      {profile?.business ? <BusinessCard business={profile.business} plus={shown.plus} memberId={relation === 'self' ? undefined : id} onDirections={onDirections} /> : null}
      <HighlightsRow author={shown} />
      <ProfileTabs items={tabs} value={tabs.some((item) => item.id === tab) ? tab : 'posts'} accent={accent} onChange={setTab} />
      <View style={styles.tabBody}>
        {tab === 'map' ? <MapTab name={first(shown.name)} plates={plates} places={visits?.places} width={inner} known={known} />
          : tab === 'groups' && groups.length ? <View style={styles.groups}>{groups.map((item) => <GroupCard key={item.id} group={item} onOpen={(next) => { haptics.selection(); setGroup(next); }} />)}</View>
            : feed.loading && !posts.length ? <ActivityIndicator color={travel.pine} style={styles.spinner} />
              : (failed || feed.error) && !posts.length ? <TabEmpty icon="cloud-offline-outline" title={t('Bağlantı kurulamadı')} body={failed ?? tx(feed.error ?? '')} action={t('Tekrar dene')} actionIcon="refresh" onAction={reload} />
                : !posts.length ? <TabEmpty icon={known || !profile?.posts ? 'images-outline' : 'lock-closed-outline'} title={known || !profile?.posts ? t('Henüz paylaşım yok') : t('Paylaşımlar gizli')}
                  body={known || !profile?.posts ? t('Paylaşınca burada görünür.') : t('Arkadaş olunca arkadaşlara açık olanları görürsün.')} />
                  : <>
                    <PostGrid posts={posts} onOpen={(post: RemotePost) => setOpened(post.id)} />
                    {feed.more ? <Pressable accessibilityRole="button" disabled={feed.loading} onPress={() => { void feed.load('more'); }} style={({ pressed }) => [styles.more, pressed && styles.pressed]}>
                      {feed.loading ? <ActivityIndicator color={travel.pine} /> : <Text style={styles.moreText}>{t('Daha fazla göster')}</Text>}
                    </Pressable> : null}
                  </>}
      </View>
    </ProfileCanvas>
    {opened ? <PersonPosts name={shown.name} start={opened} feed={feed} onClose={() => setOpened(undefined)} /> : null}
    {DuelSheet ? <DuelSheet visible={duel} friendId={id} onClose={() => setDuel(false)} /> : null}
    {GroupSheet && group ? <GroupSheet key={group.id} id={group.id} initial={group} onClose={() => { setGroup(undefined); refresh((value) => value + 1); }} /> : null}
  </>;
}

/** Künyenin altındaki iki bilgi: gezgin seviyesi (ziyaretlerini paylaşıyorsa) ve ne zamandır burada olduğu. */
function Facts({ joined, plates, staff }: { joined?: string; plates: number; staff?: boolean }) {
  const [year, month] = (joined ?? '').split('-').map(Number);
  const stage = plates ? journeyStages[stageAt(plates)] : undefined;
  if (!year && !stage && !staff) return null;
  return <View style={styles.facts}>
    {staff ? <Fact icon="shield-checkmark" text={t('Orvian ekibi')} /> : null}
    {stage ? <Fact icon={stage.icon} text={t(stage.title)} /> : null}
    {year ? <Fact icon="calendar-outline" text={t('{date} tarihinde katıldı', { date: new Date(year, month - 1, 1).toLocaleDateString(currentLocale(), { month: 'long', year: 'numeric' }) })} /> : null}
  </View>;
}
function Fact({ icon, text }: { icon: IconName; text: string }) {
  return <View style={styles.fact}><Ionicons name={icon} size={15} color={travel.pine} /><Text style={styles.factText}>{text}</Text></View>;
}

/** Gittiği iller (ziyaretlerini paylaşan arkadaş) ya da paylaşımlarında konum olan iller; altında son gittiği yerler. */
function MapTab({ name, plates, places, width, known }: { name: string; plates: number[]; places?: readonly VisitRow[]; width: number; known: boolean }) {
  const recent = useMemo(() => {
    if (!places?.length) return [];
    const { offlinePlaceById } = require('../../data/turkeyPlaces') as typeof import('../../data/turkeyPlaces');
    return [...places].sort((a, b) => b[1] - a[1]).slice(0, 24).flatMap(([placeId, month]) => { const place = offlinePlaceById(placeId); return place ? [{ place, month }] : []; }).slice(0, 8);
  }, [places]);
  const names = plates.flatMap((plate) => provinces.find((item) => item.plate === plate)?.name ?? []);
  if (!plates.length) return <TabEmpty icon="map-outline" title={t('Haritası henüz boş')}
    body={known ? t('{name} gezilerini paylaşınca gittiği iller burada boyanır.', { name }) : t('Arkadaş olunca paylaştığı geziler burada görünür.')} />;
  return <View style={styles.map}>
    <View style={styles.mapHead}>
      <Text accessibilityRole="header" style={styles.mapTitle}>{t(places ? 'Gittiği iller' : 'Paylaştığı iller')}</Text>
      <Text style={styles.mapCount}>{plates.length}{places ? <Text style={styles.mapOf}> {t('/ 81 il')}</Text> : null}</Text>
    </View>
    <View accessible accessibilityLabel={name + ': ' + names.map((item) => tx(item)).join(', ')}><ProvinceMap open={plates} width={width} /></View>
    <View style={styles.pills}>
      {names.slice(0, 12).map((item) => <View key={item} style={styles.pill}><Text style={styles.pillText}>{tx(item)}</Text></View>)}
      {names.length > 12 ? <Text style={styles.pillMore}>{'+' + (names.length - 12)}</Text> : null}
    </View>
    {recent.length ? <View style={styles.recent}>
      <SectionHeader title={t('Son gittiği yerler')} />
      {recent.map(({ place, month }) => <View key={place.id} style={styles.place}>
        <View style={styles.placeIcon}><Ionicons name="location" size={18} color={travel.pine} /></View>
        <View style={styles.flex}>
          <Text style={styles.placeName} numberOfLines={1}>{tx(place.name)}</Text>
          <Text style={styles.placeArea} numberOfLines={1}>{[tArea(place.region), visitWhen(month)].filter(Boolean).join(' · ')}</Text>
        </View>
      </View>)}
    </View> : null}
  </View>;
}

/** Fotoğraflı paylaşımı olmayan kişinin kapağı: kimliğinden hep aynı fotoğraf seçilir, profiller birbirine benzemesin. */
function coverOf(id: string) {
  let sum = 0;
  for (const letter of id) sum = (sum * 31 + letter.charCodeAt(0)) % 9973;
  return sum % profileCovers.length;
}

/** Kapak fotoğrafının üstündeki cam düğme. */
function CoverButton({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [styles.coverButton, pressed && styles.pressed]}>
    <MediaGlass radius={22} />
    <Ionicons name={icon} size={21} color={pin('#FFFFFF')} />
  </Pressable>;
}

function Action({ icon, label, spoken, primary, busy, onPress }: { icon?: IconName; label: string; spoken?: string; primary?: boolean; busy?: boolean; onPress: () => void }) {
  const color = primary ? travel.inverse : travel.pine;
  return <Pressable accessibilityRole="button" accessibilityLabel={spoken ?? label} accessibilityState={{ busy, disabled: busy }} disabled={busy} onPress={onPress}
    style={({ pressed }) => [styles.action, primary ? liquid.primary : liquid.quiet, pressed && styles.pressed]}>
    {icon ? busy ? <ActivityIndicator size="small" color={color} /> : <Ionicons name={icon} size={18} color={color} /> : null}
    <Text style={[styles.actionText, { color }]} numberOfLines={2}>{label}</Text>
  </Pressable>;
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.67 },
  flex: { flex: 1, minWidth: 0 },
  cover: { ...StyleSheet.absoluteFill, overflow: 'hidden', backgroundColor: pin('#16233F') },
  coverImage: { ...StyleSheet.absoluteFill, width: 'auto', height: 'auto' },
  coverButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  barTitle: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  barBack: { width: 32, height: 40, alignItems: 'center', justifyContent: 'center' },
  barName: { flexShrink: 1, color: travel.ink, fontSize: 17, lineHeight: 22, fontWeight: '800', letterSpacing: -0.3 },
  facts: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 12 },
  fact: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32, paddingHorizontal: 12, paddingVertical: 5, borderRadius: 16, backgroundColor: travel.mint },
  factText: { flexShrink: 1, color: travel.ink, fontSize: 14, lineHeight: 18, fontWeight: '600' },
  action: { flex: 1, minHeight: 50, paddingHorizontal: 8, paddingVertical: 8, borderRadius: 25, borderCurve: 'continuous', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  actionText: { flexShrink: 1, fontSize: 15, lineHeight: 19, fontWeight: '700', textAlign: 'center' },
  tabBody: { paddingTop: 16, minHeight: 260 },
  spinner: { paddingVertical: 44 },
  more: { minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 24, backgroundColor: travel.mint, marginTop: 14 },
  moreText: { color: travel.pine, fontSize: 15, fontWeight: '800' },
  groups: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  map: { gap: 14 },
  mapHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 10 },
  mapTitle: { flexShrink: 1, color: travel.ink, fontSize: 20, lineHeight: 26, fontWeight: '800', letterSpacing: -0.5 },
  mapCount: { color: travel.pine, fontSize: 26, lineHeight: 31, fontWeight: '900', fontVariant: ['tabular-nums'] },
  mapOf: { color: travel.muted, fontSize: 15, fontWeight: '700' },
  pills: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 },
  pill: { minHeight: 32, justifyContent: 'center', paddingHorizontal: 13, borderRadius: 16, backgroundColor: travel.mint },
  pillText: { color: travel.ink, fontSize: 14, lineHeight: 18, fontWeight: '600' },
  pillMore: { color: travel.muted, fontSize: 15, fontWeight: '700' },
  recent: { gap: 6, paddingTop: 6 },
  place: { minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12 },
  placeIcon: { width: 42, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center', backgroundColor: travel.mint },
  placeName: { color: travel.ink, fontSize: 16, lineHeight: 21, fontWeight: '700' },
  placeArea: { color: travel.muted, fontSize: 14, lineHeight: 19 },
});
