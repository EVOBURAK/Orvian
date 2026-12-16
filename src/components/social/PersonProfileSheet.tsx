import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { ActivityIndicator, Alert, Image, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { Pressable } from '../Pressable';
import { useSocial } from '../../context/SocialContext';
import { haptics } from '../../services/haptics';
import { profileLink, shareLink } from '../../services/shareLinks';
import { api, type RemotePost, type SocialPerson } from '../../services/social/api';
import { Sheet } from '../Sheet';
import { TravelMaterial, TravelPanel, travel } from '../TravelUI';

import { t, tx } from '../../i18n';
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
  return <Sheet title={person?.name ?? 'Profil'} visible={Boolean(person)} onClose={onClose} appearance="minimal" swipeToClose>
    {person ? <PersonProfileBody key={person.id} person={person} onBlocked={onClose} /> : null}
  </Sheet>;
}

/**
 * Kişi profilinin içeriği (12 Aralık 2026, kullanıcı kararı: kendi Profil sayfamızın aynısı): kimlik kartı (kare portre,
 * büyük ad, @kullanıcı adı, hakkında, arkadaşlık düğmesi), sayılar kartı, paylaşımlar ızgarası. Hem `PersonProfileSheet`
 * hem Mesajlar'daki sohbet (başlığa dokununca sohbetin içinde açılır) kullanır.
 */
export function PersonProfileBody({ person, onBlocked, header }: { person: SocialPerson; onBlocked?: () => void; header?: ReactNode }) {
  const social = useSocial();
  const { width } = useWindowDimensions();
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
      if (!controller.signal.aborted) setFailed(problem instanceof Error ? problem.message : 'Profil açılamadı');
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [id]);

  const shown = profile ?? person;
  const relation = social.relationOf(shown.id) === 'none' && shown.relation ? shown.relation : social.relationOf(shown.id);
  const cell = Math.floor((Math.min(width, 700) - 40 - 8) / 3);

  async function run(action: 'add' | 'remove') {
    setBusy(true);
    try {
      const next = await social.setFriend(shown, action);
      setProfile((current) => current ? { ...current, relation: next } : current);
      if (action === 'add') haptics.success(); else haptics.selection();
    } catch (problem) {
      Alert.alert(t('Olmadı'), problem instanceof Error ? problem.message : 'Tekrar dene.');
    } finally {
      setBusy(false);
    }
  }

  function friendPress() {
    if (relation === 'none' || relation === 'incoming') { void run('add'); return; }
    Alert.alert(relation === 'friend' ? shown.name + ' arkadaşlıktan çıkarılsın mı?' : 'İstek geri çekilsin mi?', undefined, [
      { text: 'Vazgeç', style: 'cancel' },
      { text: relation === 'friend' ? 'Çıkar' : 'Geri çek', style: 'destructive', onPress: () => { void run('remove'); } },
    ]);
  }

  function more() {
    Alert.alert(shown.name, '@' + shown.handle, [
      { text: 'Şikâyet et', onPress: () => { void social.report('user:' + shown.id, 'kişi').then(() => Alert.alert(t('Teşekkürler'), t('Şikâyetin incelenecek.'))).catch(() => undefined); } },
      { text: 'Engelle', style: 'destructive', onPress: () => {
        Alert.alert(shown.name + ' engellensin mi?', 'Birbirinizin paylaşımlarını görmezsiniz ve arkadaşlığınız biter.', [
          { text: 'Vazgeç', style: 'cancel' },
          { text: 'Engelle', style: 'destructive', onPress: () => { void social.block(shown.id).then(() => { haptics.success(); onBlocked?.(); }).catch(() => undefined); } },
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
  const stats = [
    { icon: 'images-outline' as const, value: profile?.posts ?? posts.length, label: 'Paylaşım' },
    { icon: 'people-outline' as const, value: profile?.friends, label: 'Arkadaş' },
    { icon: 'heart-outline' as const, value: posts.reduce((sum, post) => sum + post.likes, 0), label: 'Beğeni' },
  ];

  if (open) return <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
    {header}
    <Pressable accessibilityRole="button" accessibilityLabel={shown.name + ' profiline dön'} onPress={() => setOpen(null)}
      style={({ pressed }) => [styles.backRow, pressed && styles.pressed]}>
      <Ionicons name="chevron-back" size={18} color={profileTint} />
      <Text style={styles.backText}>{tx(shown.name)}</Text>
    </Pressable>
    <PostDetail post={open} />
  </ScrollView>;

  return <ScrollView contentContainerStyle={styles.body} showsVerticalScrollIndicator={false}>
    {header}
    {/* Kimlik kartı: Profil ekranındaki kartla aynı ölçüler. */}
    <TravelPanel style={styles.identity}>
      <View style={styles.identityRow}>
        <Portrait name={shown.name} uri={shown.avatar} />
        <View style={styles.flex}>
          <Text accessibilityRole="header" style={styles.name} numberOfLines={2}>{tx(shown.name)}</Text>
          <Text style={styles.handle} numberOfLines={1}>@{shown.handle}</Text>
          {relation === 'friend' ? <View style={styles.identityMeta}>
            <Ionicons name="people" size={14} color={profileTint} /><Text style={styles.metaFriend}>{t('Arkadaşın')}</Text>
          </View> : null}
        </View>
      </View>
      {shown.bio ? <Text style={styles.bio}>{tx(shown.bio)}</Text> : null}
      <View style={styles.actions}>
        {button ? <Pressable accessibilityRole="button" accessibilityLabel={button.label} disabled={busy} onPress={friendPress}
          style={({ pressed }) => [styles.action, button.primary ? styles.primary : styles.quiet, pressed && styles.pressed]}>
          {busy ? <ActivityIndicator size="small" color={button.primary ? travel.inverse : travel.pine} />
            : <Ionicons name={button.icon} size={17} color={button.primary ? travel.inverse : travel.pine} />}
          <Text style={[styles.actionText, !button.primary && styles.actionQuiet]}>{tx(button.label)}</Text>
        </Pressable> : null}
        <View style={styles.flex} />
        {profileLink(shown.handle) ? <Pressable accessibilityRole="button" accessibilityLabel={t('Profili paylaş')}
          onPress={() => { haptics.selection(); void shareLink(profileLink(shown.handle) as string, { title: shown.name + ' · Orvian' }); }}
          style={({ pressed }) => [styles.round, pressed && styles.pressed]}>
          <Ionicons name="share-outline" size={19} color={ink} />
        </Pressable> : null}
        {relation !== 'self' ? <Pressable accessibilityRole="button" accessibilityLabel={t('Diğer seçenekler')} onPress={more}
          style={({ pressed }) => [styles.round, pressed && styles.pressed]}>
          <Ionicons name="ellipsis-horizontal" size={19} color={ink} />
        </Pressable> : null}
      </View>
    </TravelPanel>

    {/* Sayılar: Profil ekranındaki istatistik şeridi gibi. */}
    <TravelPanel style={styles.statsPanel}>
      <View style={styles.stats}>
        {stats.map((stat) => <View key={stat.label} style={styles.statCell} accessible accessibilityLabel={(stat.value ?? 0) + ' ' + stat.label}>
          <View style={styles.statIcon}><Ionicons name={stat.icon} size={17} color={profileTint} /></View>
          <Text style={styles.statValue}>{stat.value === undefined ? '–' : stat.value.toLocaleString('tr-TR')}</Text>
          <Text style={styles.statLabel}>{tx(stat.label)}</Text>
        </View>)}
      </View>
    </TravelPanel>

    <Text accessibilityRole="header" style={styles.sectionTitle}>{t('Paylaşımlar')}</Text>
    {loading && !posts.length ? <ActivityIndicator color={travel.pine} style={styles.spinner} />
      : failed ? <Text style={styles.empty}>{tx(failed)}</Text>
        : !posts.length ? <TravelPanel style={styles.emptyRow}>
          <Ionicons name={relation === 'friend' || relation === 'self' ? 'images-outline' : 'lock-closed-outline'} size={26} color={profileTint} />
          <View style={styles.flex}>
            <Text style={styles.emptyTitle}>{relation === 'friend' || relation === 'self' ? 'Henüz paylaşım yok' : 'Paylaşımlar gizli'}</Text>
            <Text style={styles.empty}>{relation === 'friend' || relation === 'self' ? 'Paylaşınca burada görünür.' : 'Arkadaş olunca arkadaşlara açık olanları görürsün.'}</Text>
          </View>
        </TravelPanel>
          : <View style={styles.grid}>
            {posts.map((post) => <Pressable key={post.id} accessibilityRole="button" accessibilityLabel={(post.title || post.location || 'Paylaşım') + ', ' + post.likes + ' beğeni'}
              onPress={() => { haptics.selection(); setOpen(post); }}
              style={({ pressed }) => [styles.cell, { width: cell, height: cell }, pressed && styles.pressed]}>
              {post.photo ? <Image source={{ uri: post.photo }} style={styles.fill} resizeMode="cover" />
                : <View style={styles.textCell}><Text style={styles.textCellValue} numberOfLines={5}>{post.title || post.text}</Text></View>}
              <View style={styles.meta}>
                <Ionicons name="heart" size={11} color="#FFFFFF" /><Text style={styles.metaText}>{tx(post.likes)}</Text>
              </View>
            </Pressable>)}
          </View>}
  </ScrollView>;
}

function Portrait({ name, uri }: { name: string; uri: string | null | undefined }) {
  const [failed, setFailed] = useState<string>();
  return <View style={styles.portrait}>
    {uri && failed !== uri ? <Image source={{ uri }} style={styles.portraitImage} accessible={false} onError={() => setFailed(uri)} />
      : <Text style={styles.initials}>{initials(name)}</Text>}
  </View>;
}

const initials = (name: string) => name.trim().split(/\s+/).slice(0, 2).map((part) => part.charAt(0).toLocaleUpperCase('tr-TR')).join('') || '?';

function PostDetail({ post }: { post: RemotePost }) {
  const { width } = useWindowDimensions();
  const imageWidth = Math.min(width, 700) - 40;
  return <View style={styles.body}>
    {post.photo ? <Image source={{ uri: post.photo }} resizeMode="cover"
      style={[styles.detailImage, { width: imageWidth, height: imageWidth / Math.max(0.6, Math.min(1.8, post.aspect ?? 1)) }]} /> : null}
    <View style={styles.detailCard}>
      <TravelMaterial radius={22} />
      {post.title ? <Text style={styles.detailTitle}>{tx(post.title)}</Text> : null}
      {post.text ? <Text style={styles.detailText}>{tx(post.text)}</Text> : null}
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
  flex: { flex: 1, minWidth: 0 },
  pressed: { opacity: 0.67 },
  identity: { gap: 9, padding: 14, borderRadius: 27 },
  identityRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 63 },
  portrait: { width: 64, height: 64, borderRadius: 24, borderCurve: 'continuous', backgroundColor: '#EDE4FB', borderWidth: 1, borderColor: '#FFFFFF',
    overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  portraitImage: { width: '100%', height: '100%' },
  initials: { color: ink, fontSize: 25, fontWeight: '800', letterSpacing: -0.55 },
  name: { color: ink, fontSize: 25, lineHeight: 30, fontWeight: '900', letterSpacing: -0.65 },
  handle: { color: muted, fontSize: 13, lineHeight: 18, marginTop: 1 },
  identityMeta: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 },
  metaFriend: { color: profileTint, fontSize: 13, fontWeight: '700' },
  bio: { fontSize: 15, lineHeight: 21, color: ink },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  action: { minHeight: 44, paddingHorizontal: 16, borderRadius: 22, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
  primary: { backgroundColor: travel.pine },
  quiet: { backgroundColor: travel.mint },
  actionText: { color: travel.inverse, fontSize: 15, fontWeight: '800' },
  actionQuiet: { color: travel.pine },
  round: { width: 44, height: 44, borderRadius: 22, backgroundColor: travel.subtle, alignItems: 'center', justifyContent: 'center' },
  statsPanel: { padding: 8, borderRadius: 27 },
  stats: { flexDirection: 'row' },
  statCell: { flex: 1, minWidth: 0, minHeight: 73, paddingHorizontal: 3, alignItems: 'center', justifyContent: 'center', gap: 1 },
  statIcon: { width: 27, height: 27, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: travel.mint },
  statValue: { color: ink, fontSize: 21, lineHeight: 24, fontWeight: '800', letterSpacing: -0.45, fontVariant: ['tabular-nums'] },
  statLabel: { color: muted, fontSize: 12, fontWeight: '600', textAlign: 'center' },
  sectionTitle: { color: ink, fontSize: 23, lineHeight: 29, fontWeight: '900', letterSpacing: -0.65, marginTop: 4 },
  spinner: { paddingVertical: 24 },
  emptyRow: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 24 },
  emptyTitle: { color: ink, fontSize: 16, fontWeight: '800' },
  empty: { color: muted, fontSize: 14, lineHeight: 20 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  cell: { borderRadius: 14, overflow: 'hidden', backgroundColor: '#DCCDF3', borderCurve: 'continuous' },
  fill: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  textCell: { flex: 1, padding: 9, justifyContent: 'center' },
  textCellValue: { color: ink, fontSize: 12.5, lineHeight: 16, fontWeight: '700' },
  meta: { position: 'absolute', left: 6, bottom: 6, flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 6, paddingVertical: 2,
    borderRadius: 9, backgroundColor: '#1C103599' },
  metaText: { color: '#FFFFFF', fontSize: 11, fontWeight: '700' },
  backRow: { flexDirection: 'row', alignItems: 'center', gap: 2, minHeight: 36, alignSelf: 'flex-start' },
  backText: { color: profileTint, fontSize: 15, fontWeight: '700' },
  detailImage: { borderRadius: 22, alignSelf: 'center', backgroundColor: '#DCCDF3' },
  detailCard: { borderRadius: 22, padding: 16, gap: 8 },
  detailTitle: { color: ink, fontSize: 19, fontWeight: '900' },
  detailText: { color: ink, fontSize: 15, lineHeight: 22 },
  detailMeta: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 5 },
  detailMetaText: { color: muted, fontSize: 13, fontWeight: '600', marginRight: 6 },
});
