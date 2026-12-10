import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSocial } from '../../context/SocialContext';
import { haptics } from '../../services/haptics';
import { profileLink, shareLink } from '../../services/shareLinks';
import { api, type RemotePost, type SocialPerson } from '../../services/social/api';
import { Sheet } from '../Sheet';
import { TravelMaterial, travel } from '../TravelUI';
import { PersonAvatar } from './PeopleSheet';

/*
 * KİŞİ PROFİLİ (8 Aralık 2026): arkadaş listesinde, aramada ya da Akış'ta bir kişiye dokununca açılır.
 * Sunucudan profil (`GET /v1/users/:id`: ilişki + sayılar) ve kişinin görebildiğin paylaşımları
 * (`GET /v1/feed?scope=user`: herkese açık + arkadaşsan arkadaşlara açık olanlar) gelir.
 */

const ago = (time: number) => {
  const minutes = Math.max(1, Math.round((Date.now() - time) / 60_000));
  if (minutes < 60) return minutes + ' dk önce';
  const hours = Math.round(minutes / 60);
  if (hours < 24) return hours + ' sa önce';
  const days = Math.round(hours / 24);
  return days < 30 ? days + ' gün önce' : new Date(time).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
};

export function PersonProfileSheet({ person, onClose }: { person: SocialPerson | null; onClose: () => void }) {
  const social = useSocial();
  const { width } = useWindowDimensions();
  const [profile, setProfile] = useState<SocialPerson | null>(null);
  const [posts, setPosts] = useState<RemotePost[]>([]);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<RemotePost | null>(null);
  const id = person?.id;

  useEffect(() => {
    if (!id) { setProfile(null); setPosts([]); setOpen(null); setFailed(undefined); return undefined; }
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
      if (!controller.signal.aborted) setFailed(problem instanceof Error ? problem.message : 'Profil açılamadı');
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [id]);

  const shown = profile ?? person;
  const relation = shown ? (social.relationOf(shown.id) === 'none' && shown.relation ? shown.relation : social.relationOf(shown.id)) : 'none';
  const cell = Math.floor((Math.min(width, 740) - 48) / 3);

  async function run(action: 'add' | 'remove') {
    if (!shown) return;
    setBusy(true);
    try {
      const next = await social.setFriend(shown, action);
      setProfile((current) => current ? { ...current, relation: next } : current);
      if (action === 'add') haptics.success(); else haptics.selection();
    } catch (problem) {
      Alert.alert('Olmadı', problem instanceof Error ? problem.message : 'Tekrar dene.');
    } finally {
      setBusy(false);
    }
  }

  function friendPress() {
    if (!shown) return;
    if (relation === 'none' || relation === 'incoming') { void run('add'); return; }
    Alert.alert(relation === 'friend' ? shown.name + ' arkadaşlıktan çıkarılsın mı?' : 'İstek geri çekilsin mi?', undefined, [
      { text: 'Vazgeç', style: 'cancel' },
      { text: relation === 'friend' ? 'Çıkar' : 'Geri çek', style: 'destructive', onPress: () => { void run('remove'); } },
    ]);
  }

  function more() {
    if (!shown) return;
    Alert.alert(shown.name, '@' + shown.handle, [
      { text: 'Şikâyet et', onPress: () => { void social.report('user:' + shown.id, 'kişi').then(() => Alert.alert('Teşekkürler', 'Şikâyetin incelenecek.')).catch(() => undefined); } },
      { text: 'Engelle', style: 'destructive', onPress: () => {
        Alert.alert(shown.name + ' engellensin mi?', 'Birbirinizin paylaşımlarını görmezsiniz ve arkadaşlığınız biter.', [
          { text: 'Vazgeç', style: 'cancel' },
          { text: 'Engelle', style: 'destructive', onPress: () => { void social.block(shown.id).then(() => { haptics.success(); onClose(); }).catch(() => undefined); } },
        ]);
      } },
      { text: 'Kapat', style: 'cancel' },
    ]);
  }

  const button = relation === 'self' ? null
    : relation === 'friend' ? { label: 'Arkadaşsınız', icon: 'checkmark-done' as const, primary: false }
      : relation === 'outgoing' ? { label: 'İstek gönderildi', icon: 'time-outline' as const, primary: false }
        : relation === 'incoming' ? { label: 'İsteği kabul et', icon: 'checkmark' as const, primary: true }
          : { label: 'Arkadaş ekle', icon: 'person-add' as const, primary: true };

  return <Sheet title={open ? (open.title || 'Paylaşım') : shown?.name ?? 'Profil'} visible={Boolean(person)} onClose={onClose}
    onBack={open ? () => setOpen(null) : undefined} appearance="minimal" swipeToClose>
    {!shown ? null : open ? <PostDetail post={open} /> : <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
      <View style={styles.head}>
        <PersonAvatar name={shown.name} avatar={shown.avatar} size={92} />
        <Text style={styles.name} numberOfLines={2}>{shown.name}</Text>
        <Text style={styles.handle}>@{shown.handle}</Text>
        {shown.bio ? <Text style={styles.bio}>{shown.bio}</Text> : null}
        <View style={styles.stats}>
          <Stat value={profile?.posts ?? posts.length} label="Paylaşım" />
          <View style={styles.statLine} />
          <Stat value={profile?.friends} label="Arkadaş" />
        </View>
        <View style={styles.actions}>
          {button ? <Pressable accessibilityRole="button" accessibilityLabel={button.label} disabled={busy} onPress={friendPress}
            style={({ pressed }) => [styles.action, button.primary ? styles.primary : styles.quiet, pressed && styles.pressed]}>
            {busy ? <ActivityIndicator size="small" color={button.primary ? travel.inverse : travel.pine} />
              : <Ionicons name={button.icon} size={17} color={button.primary ? travel.inverse : travel.pine} />}
            <Text style={[styles.actionText, !button.primary && styles.actionQuiet]}>{button.label}</Text>
          </Pressable> : null}
          {profileLink(shown.handle) ? <Pressable accessibilityRole="button" accessibilityLabel="Profili paylaş"
            onPress={() => { haptics.selection(); void shareLink(profileLink(shown.handle) as string, { title: shown.name + ' · Orvian' }); }}
            style={({ pressed }) => [styles.moreButton, pressed && styles.pressed]}>
            <Ionicons name="share-outline" size={19} color={travel.pine} />
          </Pressable> : null}
          {relation !== 'self' ? <Pressable accessibilityRole="button" accessibilityLabel="Diğer seçenekler" onPress={more}
            style={({ pressed }) => [styles.moreButton, pressed && styles.pressed]}>
            <Ionicons name="ellipsis-horizontal" size={19} color={travel.pine} />
          </Pressable> : null}
        </View>
      </View>

      <Text style={styles.section}>Paylaşımlar</Text>
      {loading && !posts.length ? <ActivityIndicator color={travel.pine} style={styles.spinner} />
        : failed ? <Text style={styles.empty}>{failed}</Text>
          : !posts.length ? <View style={styles.emptyBlock}>
            <Ionicons name={relation === 'friend' || relation === 'self' ? 'images-outline' : 'lock-closed-outline'} size={26} color={travel.pine} />
            <Text style={styles.empty}>{relation === 'friend' || relation === 'self' ? 'Henüz paylaşım yok.' : 'Herkese açık paylaşımı yok. Arkadaş olunca arkadaşlara açık olanları görürsün.'}</Text>
          </View>
            : <View style={styles.grid}>
              {posts.map((post) => <Pressable key={post.id} accessibilityRole="button" accessibilityLabel={(post.title || post.location || 'Paylaşım') + ', ' + post.likes + ' beğeni'}
                onPress={() => { haptics.selection(); setOpen(post); }}
                style={({ pressed }) => [styles.cell, { width: cell, height: cell }, pressed && styles.pressed]}>
                {post.photo ? <Image source={{ uri: post.photo }} style={styles.fill} resizeMode="cover" />
                  : <View style={styles.textCell}><Text style={styles.textCellValue} numberOfLines={5}>{post.title || post.text}</Text></View>}
                <View style={styles.meta}>
                  <Ionicons name="heart" size={11} color="#FFFFFF" /><Text style={styles.metaText}>{post.likes}</Text>
                </View>
              </Pressable>)}
            </View>}
    </ScrollView>}
  </Sheet>;
}

function Stat({ value, label }: { value: number | undefined; label: string }) {
  return <View style={styles.stat}>
    <Text style={styles.statValue}>{value ?? '–'}</Text>
    <Text style={styles.statLabel}>{label}</Text>
  </View>;
}

function PostDetail({ post }: { post: RemotePost }) {
  const { width } = useWindowDimensions();
  const imageWidth = Math.min(width, 740) - 32;
  return <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
    {post.photo ? <Image source={{ uri: post.photo }} resizeMode="cover"
      style={[styles.detailImage, { width: imageWidth, height: imageWidth / Math.max(0.6, Math.min(1.8, post.aspect ?? 1)) }]} /> : null}
    <View style={styles.detailCard}>
      <TravelMaterial radius={22} />
      {post.title ? <Text style={styles.detailTitle}>{post.title}</Text> : null}
      {post.text ? <Text style={styles.detailText}>{post.text}</Text> : null}
      <View style={styles.detailMeta}>
        {post.location ? <><Ionicons name="location-outline" size={14} color={travel.muted} /><Text style={styles.detailMetaText}>{post.location}</Text></> : null}
        <Text style={styles.detailMetaText}>{ago(post.createdAt)}</Text>
        <Ionicons name={post.liked ? 'heart' : 'heart-outline'} size={14} color={travel.muted} /><Text style={styles.detailMetaText}>{post.likes}</Text>
        <Ionicons name="chatbubble-outline" size={13} color={travel.muted} /><Text style={styles.detailMetaText}>{post.comments}</Text>
      </View>
    </View>
  </ScrollView>;
}

const styles = StyleSheet.create({
  body: { paddingBottom: 40, gap: 12 },
  head: { alignItems: 'center', gap: 4, paddingTop: 6 },
  name: { color: travel.ink, fontSize: 24, fontWeight: '900', textAlign: 'center', marginTop: 8, letterSpacing: -0.4 },
  handle: { color: travel.muted, fontSize: 14, fontWeight: '600' },
  bio: { color: travel.ink, fontSize: 15, lineHeight: 21, textAlign: 'center', marginTop: 6, paddingHorizontal: 12 },
  stats: { flexDirection: 'row', alignItems: 'center', gap: 22, marginTop: 12 },
  stat: { alignItems: 'center', minWidth: 70 },
  statValue: { color: travel.ink, fontSize: 20, fontWeight: '900', fontVariant: ['tabular-nums'] },
  statLabel: { color: travel.muted, fontSize: 12, fontWeight: '700' },
  statLine: { width: StyleSheet.hairlineWidth, height: 30, backgroundColor: travel.line },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14 },
  action: { minHeight: 44, paddingHorizontal: 18, borderRadius: 22, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
  primary: { backgroundColor: travel.pine },
  quiet: { backgroundColor: travel.mint },
  actionText: { color: travel.inverse, fontSize: 15, fontWeight: '800' },
  actionQuiet: { color: travel.pine },
  moreButton: { width: 44, height: 44, borderRadius: 22, backgroundColor: travel.mint, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.7 },
  section: { color: travel.ink, fontSize: 19, fontWeight: '900', marginTop: 10, letterSpacing: -0.3 },
  spinner: { paddingVertical: 24 },
  emptyBlock: { alignItems: 'center', gap: 6, paddingVertical: 22, paddingHorizontal: 16 },
  empty: { color: travel.muted, fontSize: 14, lineHeight: 20, textAlign: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  cell: { borderRadius: 12, overflow: 'hidden', backgroundColor: '#DCCDF3', borderCurve: 'continuous' },
  fill: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  textCell: { flex: 1, padding: 9, justifyContent: 'center' },
  textCellValue: { color: travel.ink, fontSize: 12.5, lineHeight: 16, fontWeight: '700' },
  meta: { position: 'absolute', left: 6, bottom: 6, flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 6, paddingVertical: 2,
    borderRadius: 9, backgroundColor: '#1C103599' },
  metaText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  detailImage: { borderRadius: 22, alignSelf: 'center', backgroundColor: '#DCCDF3' },
  detailCard: { borderRadius: 22, padding: 16, gap: 8 },
  detailTitle: { color: travel.ink, fontSize: 19, fontWeight: '900' },
  detailText: { color: travel.ink, fontSize: 15, lineHeight: 22 },
  detailMeta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 5 },
  detailMetaText: { color: travel.muted, fontSize: 13, fontWeight: '600', marginRight: 6 },
});
