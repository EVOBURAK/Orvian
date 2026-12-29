import { PostGrid } from '../profile/PostGrid';
import { ProfileCover, profileCovers } from '../profile/ProfileCover';
import { ProfilePortrait, ProfileStats } from '../profile/ProfileIdentity';
import { ProvinceMap } from '../profile/ProvinceMap';
import { useVisits } from '../../services/social/visits';
import { PlusBadge } from '../PlusBadge';
import { SectionHeader, TabEmpty } from '../profile/ProfileParts';
import { useKeepMounted } from '../useKeepMounted';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { pin } from '../../appearance/darkColors';
import { provincePlatesOf } from '../../data/provinceLocation';
import { findProvince, provinces } from '../../data/provinces';
import { Alert } from '../../services/appAlert';
import { Pressable } from '../Pressable';
import { useSocial } from '../../context/SocialContext';
import type { IconName } from '../../icons';
import { haptics } from '../../services/haptics';
import { profileLink, shareLink } from '../../services/shareLinks';
import { api, type RemotePost, type SocialPerson } from '../../services/social/api';
import { MediaGlass } from '../Glass';
import { Sheet } from '../Sheet';
import { TravelMaterial, travel } from '../TravelUI';
import { liquid } from '../liquid';

import { t, tx, tn, currentLocale } from '../../i18n';
/*
 * KİŞİ PROFİLİ (8 Aralık 2026): arkadaş listesinde, aramada ya da Akış'ta bir kişiye dokununca açılır.
 * Sunucudan profil (`GET /v1/users/:id`: ilişki + sayılar) ve kişinin görebildiğin paylaşımları
 * (`GET /v1/feed?scope=user`: herkese açık + arkadaşsan arkadaşlara açık olanlar) gelir.
 */

const ago = (time: number) => {
  const minutes = Math.max(1, Math.round((Date.now() - time) / 60_000));
  if (minutes < 60) return t('{n} dk önce', { n: minutes });
  const hours = Math.round(minutes / 60);
  if (hours < 24) return tn('{n} sa önce', hours);
  const days = Math.round(hours / 24);
  return days < 30 ? tn('{n} gün önce', days) : new Date(time).toLocaleDateString(currentLocale(), { day: 'numeric', month: 'long', year: 'numeric' });
};

export function PersonProfileSheet({ person, onClose }: { person: SocialPerson | null; onClose: () => void }) {
  const [chat, setChat] = useState<SocialPerson>();
  useEffect(() => { setChat(undefined); }, [person?.id]);
  const Chat = useKeepMounted(!!chat) ? (require('./FriendChatSheet') as typeof import('./FriendChatSheet')).FriendChatSheet : null;
  return <Sheet title={t('Profil')} visible={Boolean(person)} onClose={onClose} appearance="minimal" swipeToClose>
    {person ? <PersonProfileBody key={person.id} person={person} onBlocked={onClose} onMessage={setChat} /> : null}
    {Chat && person ? <Chat visible={chat?.id === person.id} friend={chat ?? person} onClose={() => setChat(undefined)} /> : null}
  </Sheet>;
}

/**
 * Kişi profilinin içeriği (29 Aralık 2026'da yeniden çizildi): kişinin en sevilen fotoğrafından boydan boya kapak, adı ve
 * portresi kapağın üstünde; altında eylemler, sayılar, paylaşımlarından çıkan il haritası, öne çıkan paylaşım ve ızgara. Hem `PersonProfileSheet` hem Mesajlar'daki sohbet (başlığa dokununca) kullanır.
 */
export function PersonProfileBody({ person, onBlocked, header, onMessage }: { person: SocialPerson; onMessage?: (friend: SocialPerson) => void; onBlocked?: () => void; header?: ReactNode }) {
  const social = useSocial();
  const [revision, refresh] = useState(0);
  function body(content: ReactNode) {
    return onMessage ? <View style={styles.body}>{content}</View>
      : <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>{content}</ScrollView>;
  }
  const [profile, setProfile] = useState<SocialPerson | null>(null);
  const [posts, setPosts] = useState<RemotePost[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<RemotePost | null>(null);
  const id = person.id;

  useEffect(() => {
    const controller = new AbortController();
    setLoading(true);
    setFailed(undefined);
    void Promise.all([
      api<{ user: SocialPerson }>('/v1/users/' + encodeURIComponent(id), { signal: controller.signal }),
      api<{ posts: RemotePost[] }>('/v1/feed?scope=user&limit=30&user=' + encodeURIComponent(id), { signal: controller.signal }),
    ]).then(([user, feed]) => {
      if (controller.signal.aborted) return;
      setProfile(user.user);
      setPosts(feed.posts.filter((post) => !post.story));
    }).catch((problem: unknown) => {
      if (!controller.signal.aborted) setFailed(problem instanceof Error ? problem.message : t('Profil açılamadı'));
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [id, revision]);

  const shown = profile ?? person;
  const relation = social.relationOf(shown.id) === 'none' && shown.relation ? shown.relation : social.relationOf(shown.id);


  async function run(action: 'add' | 'remove') {
    setBusy(true);
    try {
      const next = await social.setFriend(shown, action);
      setProfile((current) => ({ ...(current ?? shown), relation: next }));
      setPosts([]);
      refresh((v) => v + 1);
      void social.refreshNotifications();
      if (action === 'add') haptics.success(); else haptics.selection();
    } catch (problem) {
      Alert.alert(t('Olmadı'), problem instanceof Error ? tx(problem.message) : t('Tekrar dene.'));
    } finally {
      setBusy(false);
    }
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
      { text: t('Şikâyet et'), onPress: () => { void social.report('user:' + shown.id, 'kişi').then(() => Alert.alert(t('Teşekkürler'), t('Şikâyetin incelenecek.'))).catch(() => undefined); } },
      { text: t('Engelle'), style: 'destructive', onPress: () => {
        Alert.alert(t('{name} engellensin mi?', { name: shown.name }), t('Birbirinizin paylaşımlarını görmezsiniz ve arkadaşlığınız biter.'), [
          { text: t('Vazgeç'), style: 'cancel' },
          { text: t('Engelle'), style: 'destructive', onPress: () => { void social.block(shown.id).then(() => { haptics.success(); onBlocked?.(); }).catch(() => undefined); } },
        ]);
      } },
      { text: t('Kapat'), style: 'cancel' },
    ]);
  }

  const known = relation === 'friend' || relation === 'self';
  const link = profileLink(shown.handle);
  const message = onMessage && relation === 'friend' ? <Action key="message" primary icon="chatbubble-ellipses-outline" label={t('Mesaj gönder')} onPress={() => onMessage(shown)} /> : null;
  const actions = relation === 'self' ? null
    : relation === 'incoming' ? <>
      <Action primary icon="checkmark" label={t('İsteği kabul et')} busy={busy} onPress={friendPress} />
      <Action label={t('Reddet')} spoken={t('İsteği reddet')} busy={busy} onPress={() => { void run('remove'); }} />
    </> : <>
      {message}
      {relation === 'friend' ? <Action icon="checkmark-done" label={t('Arkadaşsınız')} busy={busy} onPress={friendPress} />
        : relation === 'outgoing' ? <Action icon="time-outline" label={t('İstek gönderildi')} busy={busy} onPress={friendPress} />
          : <Action primary icon="person-add" label={t('Arkadaş ekle')} busy={busy} onPress={friendPress} />}
    </>;
  const likes = posts.reduce((sum, post) => sum + post.likes, 0);
  // En sevilen fotoğraf öne çıkan kartta; kapakta bir sonraki durur ki aynı kare iki kez görünmesin.
  const photos = useMemo(() => posts.filter((post) => post.photo).sort((a, b) => b.likes - a.likes || b.createdAt - a.createdAt), [posts]);
  const best = photos.length > 1 && photos[0].likes > 0 ? photos[0] : undefined;
  const cover = (best ? photos[1] : photos[0])?.photo;
  // Arkadaş ziyaretlerini paylaşıyorsa gerçekten gittiği iller; değilse paylaşımlarından çıkanlar.
  const { friends: sharing } = useVisits();
  const visits = sharing.find((item) => item.id === shown.id);
  const [duel, setDuel] = useState(false);
  const DuelSheet = useKeepMounted(duel) ? (require('./ProvinceDuel') as typeof import('./ProvinceDuel')).ProvinceDuelSheet : null;
  const posted = useMemo(() => {
    const points = posts.flatMap((post) => post.point ? [post.point] : []);
    // Noktası olmayan paylaşımda ("Uzungöl, Trabzon") il adından bakılır.
    const named = posts.flatMap((post) => post.point ? [] : (post.location ?? '').split(/[,·/]/).flatMap((part) => findProvince(part.trim())?.plate ?? []));
    return [...new Set([...(points.length ? provincePlatesOf(points) : []), ...named])].filter(Boolean);
  }, [posts]);

  if (open) return body(<>
    {header}
    <Pressable accessibilityRole="button" accessibilityLabel={t('{name} profiline dön', { name: shown.name })} onPress={() => setOpen(null)}
      style={({ pressed }) => [styles.backRow, pressed && styles.pressed]}>
      <Ionicons name="chevron-back" size={18} color={profileTint} />
      <Text style={styles.backText}>{shown.name}</Text>
    </Pressable>
    <PostDetail post={open} />
  </>);

  return body(<>
    {header}
    <View style={styles.hero}>
      {cover ? <Image source={{ uri: cover }} style={styles.heroImage} resizeMode="cover" accessible={false} /> : <ProfileCover index={coverOf(shown.id)} accent={profileTint} />}
      <LinearGradient pointerEvents="none" colors={[pin('#160C2E66'), pin('#160C2E00'), pin('#160C2E8C'), pin('#160C2EF2')]} locations={[0, 0.28, 0.62, 1]} style={StyleSheet.absoluteFill} />
      <View style={styles.corner}>
        {link ? <CoverButton icon="share-outline" label={t('Profili paylaş')}
          onPress={() => { haptics.selection(); void shareLink(link, { title: shown.name + ' · Orvian' }); }} /> : null}
        {relation !== 'self' ? <CoverButton icon="ellipsis-horizontal" label={t('Diğer seçenekler')} onPress={more} /> : null}
      </View>
      <View style={styles.who}>
        <View style={styles.face}><ProfilePortrait name={shown.name} uri={shown.avatar} accent={profileTint} size={82} rim={0} /></View>
        <View style={styles.nameRow}>
          <Text accessibilityRole="header" style={[styles.name, shown.name.length > 16 && styles.longName]} numberOfLines={2}>{shown.name}</Text>
          {shown.plus ? <PlusBadge size={25} explain /> : null}
        </View>
        <Text style={styles.handle} numberOfLines={1}>@{shown.handle}{relation === 'friend' ? ' · ' + t('Arkadaşın') : ''}</Text>
      </View>
    </View>
    {shown.bio ? <Text style={styles.bio}>{shown.bio}</Text> : null}
    {actions ? <View style={styles.actions}>{actions}</View> : null}
    <ProfileStats items={[
      { label: 'Paylaşım', value: profile?.posts ?? (loading ? undefined : posts.length) },
      { label: 'Arkadaş', value: profile?.friends },
      { label: 'Beğeni', value: loading && !posts.length ? undefined : likes },
    ]} />
    {visits || posted.length ? <PlacesMap name={shown.name} plates={visits?.plates ?? posted} visited={!!visits} onDuel={visits ? () => { haptics.selection(); setDuel(true); } : undefined} /> : null}
    {DuelSheet ? <DuelSheet visible={duel} friendId={shown.id} onClose={() => setDuel(false)} /> : null}

    {loading && !posts.length ? <ActivityIndicator color={travel.pine} style={styles.spinner} />
      : failed ? <TabEmpty icon="cloud-offline-outline" title={t('Bağlantı kurulamadı')} body={tx(failed)} action={t('Tekrar dene')} actionIcon="refresh" onAction={() => refresh((v) => v + 1)} />
        : !posts.length ? <TabEmpty icon={known ? 'albums-outline' : 'lock-closed-outline'} title={known ? t('Henüz paylaşım yok') : t('Paylaşımlar gizli')}
          body={known ? t('Paylaşınca burada görünür.') : t('Arkadaş olunca arkadaşlara açık olanları görürsün.')} />
          : <View>
            {best ? <Featured post={best} onOpen={() => setOpen(best)} /> : null}
            <SectionHeader title={t('Paylaşımlar')} note={String(profile?.posts ?? posts.length)} />
            <PostGrid posts={posts} onOpen={setOpen} />
          </View>}
  </>);
}

/** Gittiği iller (ziyaretlerini paylaşan arkadaş) ya da paylaşımlarında konum olan iller. İkisini de yalnız görebildiğin kadarıyla. */
function PlacesMap({ name, plates, visited, onDuel }: { name: string; plates: number[]; visited: boolean; onDuel?: () => void }) {
  const [width, setWidth] = useState(0);
  const names = plates.flatMap((plate) => provinces.find((item) => item.plate === plate)?.name ?? []);
  return <View style={styles.places} onLayout={(event) => setWidth(Math.floor(event.nativeEvent.layout.width) - 28)}>
    <View style={styles.placesHead}>
      <Text style={styles.placesTitle}>{t(visited ? 'Gittiği iller' : 'Paylaştığı iller')}</Text>
      <Text style={styles.placesCount}>{plates.length}{visited ? <Text style={styles.placesOf}> {t('/ 81 il')}</Text> : null}</Text>
    </View>
    {width > 0 ? <View accessible accessibilityLabel={name + ': ' + names.map((item) => tx(item)).join(', ')}><ProvinceMap open={plates} width={width} /></View> : null}
    <Text style={styles.placesNames} numberOfLines={2}>{names.slice(0, 6).map((item) => tx(item)).join(' · ')}{names.length > 6 ? ' +' + (names.length - 6) : ''}</Text>
    {onDuel ? <View style={styles.duel}><Action icon="git-compare-outline" label={t('İl kapışması')} onPress={onDuel} /></View> : null}
  </View>;
}

/** En çok beğenilen fotoğraf, büyük. */
function Featured({ post, onOpen }: { post: RemotePost; onOpen: () => void }) {
  const caption = post.title || post.text;
  return <Pressable accessibilityRole="button" accessibilityLabel={t('En sevilen paylaşımı') + (caption ? ', ' + caption : '')} onPress={onOpen} style={({ pressed }) => [styles.featured, pressed && styles.pressed]}>
    <Image source={{ uri: post.photo ?? undefined }} style={styles.heroImage} resizeMode="cover" accessible={false} />
    <LinearGradient pointerEvents="none" colors={[pin('#160C2E00'), pin('#160C2ED9')]} locations={[0.45, 1]} style={StyleSheet.absoluteFill} />
    <View style={styles.featuredText}>
      <View style={styles.flex}>
        <Text style={styles.featuredLabel}>{t('En sevilen paylaşımı')}</Text>
        {caption ? <Text style={styles.featuredTitle} numberOfLines={2}>{caption}</Text> : null}
      </View>
      <Ionicons name="heart" size={17} color={pin('#FFFFFF')} /><Text style={styles.featuredLikes}>{post.likes.toLocaleString(currentLocale())}</Text>
    </View>
  </Pressable>;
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
    <Ionicons name={icon} size={20} color="#FFFFFF" />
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

function PostDetail({ post }: { post: RemotePost }) {
  return <View style={styles.body}>
    {post.photo ? <Image source={{ uri: post.photo }} resizeMode="cover"
      style={[styles.detailImage, { width: "100%", aspectRatio: Math.max(0.6, Math.min(1.8, post.aspect ?? 1)) }]} /> : null}
    <View style={styles.detailCard}>
      <TravelMaterial radius={22} />
      {post.title ? <Text style={styles.detailTitle}>{post.title}</Text> : null}
      {post.text ? <Text style={styles.detailText}>{post.text}</Text> : null}
      <View style={styles.detailMeta}>
        {post.location ? <><Ionicons name="location-outline" size={14} color={travel.muted} /><Text style={styles.detailMetaText}>{tx(post.location)}</Text></> : null}
        <Text style={styles.detailMetaText}>{ago(post.createdAt)}</Text>
        <Ionicons name={post.liked ? 'heart' : 'heart-outline'} size={14} color={travel.muted} /><Text style={styles.detailMetaText}>{tx(post.likes)}</Text>
        <Ionicons name="chatbubble-outline" size={13} color={travel.muted} /><Text style={styles.detailMetaText}>{tx(post.comments)}</Text>
      </View>
    </View>
  </View>;
}

const { ink, muted, accent: profileTint } = travel;

const styles = StyleSheet.create({
  body: { paddingBottom: 40, gap: 14 },
  pressed: { opacity: 0.67 },
  flex: { flex: 1, minWidth: 0 },
  hero: { height: 340, borderRadius: 32, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: pin('#2A1B4E'), justifyContent: 'flex-end' },
  heroImage: { ...StyleSheet.absoluteFill, width: 'auto', height: 'auto' },
  corner: { position: 'absolute', top: 12, end: 12, flexDirection: 'row', gap: 8 },
  who: { padding: 18, gap: 2 },
  face: { alignSelf: 'flex-start', borderRadius: 45, borderWidth: 3, borderColor: pin('#FFFFFF'), marginBottom: 8 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  name: { flexShrink: 1, color: pin('#FFFFFF'), fontSize: 34, lineHeight: 40, fontWeight: '900', letterSpacing: -1.1 },
  longName: { fontSize: 27, lineHeight: 33, letterSpacing: -0.8 },
  handle: { color: pin('#E6DDF8'), fontSize: 16, lineHeight: 22, fontWeight: '600' },
  bio: { color: travel.ink, fontSize: 16, lineHeight: 23, paddingHorizontal: 4 },
  actions: { flexDirection: 'row', gap: 10 },
  places: { borderRadius: 28, borderCurve: 'continuous', padding: 14, gap: 10, backgroundColor: travel.surface, borderWidth: 1, borderColor: travel.line },
  placesHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 10, paddingHorizontal: 4 },
  placesTitle: { flexShrink: 1, color: travel.ink, fontSize: 19, lineHeight: 25, fontWeight: '800', letterSpacing: -0.4 },
  placesCount: { color: travel.pine, fontSize: 24, lineHeight: 29, fontWeight: '900', fontVariant: ['tabular-nums'] },
  placesOf: { color: travel.muted, fontSize: 15, fontWeight: '700' },
  duel: { flexDirection: 'row' },
  placesNames: { color: travel.muted, fontSize: 15, lineHeight: 21, fontWeight: '600', paddingHorizontal: 4 },
  featured: { height: 250, borderRadius: 28, borderCurve: 'continuous', overflow: 'hidden', justifyContent: 'flex-end', backgroundColor: pin('#2A1B4E'), marginBottom: 8 },
  featuredText: { flexDirection: 'row', alignItems: 'flex-end', gap: 6, padding: 16 },
  featuredLabel: { color: pin('#E6DDF8'), fontSize: 14, lineHeight: 19, fontWeight: '700' },
  featuredTitle: { color: pin('#FFFFFF'), fontSize: 19, lineHeight: 25, fontWeight: '800', letterSpacing: -0.4 },
  featuredLikes: { color: pin('#FFFFFF'), fontSize: 16, lineHeight: 20, fontWeight: '800' },
  coverButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  action: { flex: 1, minHeight: 50, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 25, borderCurve: 'continuous', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
  actionText: { flexShrink: 1, fontSize: 15, lineHeight: 19, fontWeight: '700', textAlign: 'center' },
  spinner: { paddingVertical: 34 },
  backRow: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 36, alignSelf: 'flex-start' },
  backText: { color: profileTint, fontSize: 15, fontWeight: '700' },
  detailImage: { borderRadius: 22, alignSelf: 'center', backgroundColor: '#DCCDF3' },
  detailCard: { borderRadius: 22, padding: 16, gap: 8 },
  detailTitle: { color: ink, fontSize: 19, fontWeight: '900' },
  detailText: { color: ink, fontSize: 15, lineHeight: 22 },
  detailMeta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 5 },
  detailMetaText: { color: muted, fontSize: 13, fontWeight: '600', marginRight: 6 },
});
