import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Image, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useSocial } from '../../context/SocialContext';
import { haptics } from '../../services/haptics';
import type { RemoteComment, RemotePost } from '../../services/social/api';
import { addComment, deleteComment, loadComments } from '../../services/social/useRemoteFeed';
import { PersonAvatar } from '../social/PeopleSheet';
import { Sheet } from '../Sheet';
import { TravelButton, TravelIconButton, TravelMaterial, travel } from '../TravelUI';

const numberFormat = new Intl.NumberFormat('tr-TR');
const dateFormat = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });

/**
 * GÖNDERİ DETAY SAYFASI (11 Aralık 2026; eskiden yalnız yorumlar): yazar, tam boy fotoğraf, başlık, metnin tamamı, konum,
 * etiketler, beğen / paylaş / yer ve yorumlar. Akış'ta karta, yorum düğmesine ya da gönderi bildirimine / linkine dokununca açılır.
 * Yorumlar: gönderiyi görebilen herkes okur ve yazar; kendi yorumunu ya da kendi gönderindekileri silebilirsin.
 */
export function RemoteCommentsSheet({ post, onClose, onDismiss, onCountChange, onLike, onShare, onAuthorPress, onOpenPlace, onPhotoPress, authorName, authorAvatar }: {
  post: RemotePost; onClose: () => void; onDismiss?: () => void; onCountChange: (delta: number) => void;
  onLike?: () => void; onShare?: () => void; onAuthorPress?: () => void; onOpenPlace?: () => void; onPhotoPress?: () => void;
  /** Kendi gönderinde profildeki güncel ad / fotoğraf. */
  authorName?: string; authorAvatar?: string | null;
}) {
  const social = useSocial();
  const [comments, setComments] = useState<RemoteComment[]>();
  const [failed, setFailed] = useState<string>();
  const [attempt, setAttempt] = useState(0);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const open = useRef(false);
  const inFlightSend = useRef(false);
  const deleting = useRef(new Set<string>());
  const ownPost = post.author.id === social.me?.id;

  useEffect(() => {
    open.current = true;
    const controller = new AbortController();
    loadComments(post.id, controller.signal).then((list) => { if (!controller.signal.aborted) setComments(list); })
      .catch((problem: unknown) => {
        if (!controller.signal.aborted) setFailed(problem instanceof Error ? problem.message : 'Yorumlar yüklenemedi');
      });
    return () => { open.current = false; controller.abort(); };
  }, [attempt, post.id]);

  async function submit() {
    const text = draft.trim();
    if (!text || !comments || inFlightSend.current) return;
    inFlightSend.current = true;
    setSending(true);
    try {
      const comment = await addComment(post.id, text);
      onCountChange(1);
      if (open.current) {
        setComments((current) => [...(current ?? []), comment]);
        setDraft((current) => current.trim() === text ? '' : current);
        haptics.success();
      }
    } catch (problem) {
      if (open.current) Alert.alert('Yorum gönderilemedi', problem instanceof Error ? problem.message : 'Tekrar dene.');
    } finally {
      inFlightSend.current = false;
      if (open.current) setSending(false);
    }
  }

  async function remove(comment: RemoteComment) {
    if (deleting.current.has(comment.id)) return;
    deleting.current.add(comment.id);
    try {
      await deleteComment(comment.id);
      onCountChange(-1);
      if (open.current) {
        setComments((current) => current?.filter((item) => item.id !== comment.id));
        haptics.selection();
      }
    } catch {
      if (open.current) Alert.alert('Silinemedi', 'Tekrar dene.');
    } finally {
      deleting.current.delete(comment.id);
    }
  }

  function options(comment: RemoteComment) {
    const canDelete = comment.mine || ownPost;
    Alert.alert(comment.author.name, comment.text, [
      ...(canDelete ? [{ text: 'Sil', style: 'destructive' as const, onPress: () => { void remove(comment); } }] : []),
      ...(!comment.mine ? [{ text: 'Şikâyet et', onPress: () => {
        void social.report('comment:' + comment.id, 'yorum').then(() => {
          if (open.current) {
            setComments((current) => current?.filter((item) => item.id !== comment.id));
            Alert.alert('Teşekkürler', 'Yorum incelenecek ve senden gizlendi.');
          }
        }).catch(() => { if (open.current) Alert.alert('Gönderilemedi', 'Tekrar dene.'); });
      } }] : []),
      { text: 'Kapat', style: 'cancel' as const },
    ]);
  }

  const name = authorName || post.author.name;
  const ratio = post.aspect && post.aspect > 0 ? Math.min(2, Math.max(0.6, post.aspect)) : 1.25;
  return <Sheet title="Paylaşım" visible onClose={onClose} onDismiss={onDismiss} appearance="minimal" swipeToClose>
    <View style={styles.section}>
      <Pressable accessibilityRole={onAuthorPress ? 'button' : undefined} accessibilityLabel={onAuthorPress ? name + ' profilini aç' : undefined}
        disabled={!onAuthorPress} onPress={onAuthorPress} style={({ pressed }) => [styles.authorRow, pressed && onAuthorPress && styles.pressed]}>
        <PersonAvatar name={name} avatar={authorAvatar !== undefined ? authorAvatar : post.author.avatar} size={44} />
        <View style={styles.copy}>
          <Text style={styles.authorName} numberOfLines={1}>{name}</Text>
          <Text style={styles.meta} numberOfLines={1}>@{post.author.handle} · {dateFormat.format(new Date(post.createdAt))}</Text>
        </View>
        {post.visibility === 'friends' ? <View style={styles.badge}><Ionicons name="people-outline" size={13} color={travel.pine} /><Text style={styles.badgeText}>Arkadaşlar</Text></View> : null}
      </Pressable>
      {post.photo ? <Pressable accessibilityRole={onPhotoPress ? 'imagebutton' : 'image'} accessibilityLabel={post.title || 'Paylaşım fotoğrafı'}
        disabled={!onPhotoPress} onPress={onPhotoPress} style={[styles.photoFrame, { aspectRatio: ratio }]}>
        <Image source={{ uri: post.photo }} style={styles.photo} resizeMode="cover" accessibilityIgnoresInvertColors />
      </Pressable> : null}
      {post.title ? <Text accessibilityRole="header" style={styles.title}>{post.title}</Text> : null}
      {post.text ? <Text selectable style={styles.body}>{post.text}</Text> : null}
      {post.location || post.point ? <Pressable accessibilityRole={onOpenPlace ? 'button' : undefined} disabled={!onOpenPlace} onPress={onOpenPlace}
        style={({ pressed }) => [styles.placeRow, pressed && onOpenPlace && styles.pressed]}>
        <Ionicons name="location-outline" size={16} color={travel.pine} />
        <Text style={styles.placeText} numberOfLines={2}>{post.location || (post.point ? post.point.latitude.toFixed(4) + ', ' + post.point.longitude.toFixed(4) : '')}</Text>
        {onOpenPlace ? <Ionicons name="chevron-forward" size={16} color={travel.faint} /> : null}
      </Pressable> : null}
      {post.tags.length ? <View style={styles.tags}>
        {post.tags.map((tag, index) => <Text key={tag + index} style={styles.tag}>#{tag.toLocaleLowerCase('tr-TR').replace(/[\s#]+/g, '')}</Text>)}
      </View> : null}
      <View style={styles.actions}>
        {onLike ? <Pressable accessibilityRole="button" accessibilityState={{ selected: post.liked }} accessibilityLabel={post.liked ? 'Beğeniyi kaldır' : 'Beğen'}
          onPress={onLike} style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
          <Ionicons name={post.liked ? 'heart' : 'heart-outline'} size={21} color={post.liked ? '#D33B5C' : travel.ink} />
          <Text style={styles.actionText}>{post.likes ? numberFormat.format(post.likes) : 'Beğen'}</Text>
        </Pressable> : null}
        <View style={styles.action}>
          <Ionicons name="chatbubble-outline" size={20} color={travel.ink} />
          <Text style={styles.actionText}>{numberFormat.format(comments?.length ?? post.comments)} yorum</Text>
        </View>
        {onShare ? <Pressable accessibilityRole="button" accessibilityLabel="Paylaş" onPress={onShare} style={({ pressed }) => [styles.action, pressed && styles.pressed]}>
          <Ionicons name="arrow-redo-outline" size={20} color={travel.ink} />
          <Text style={styles.actionText}>Paylaş</Text>
        </Pressable> : null}
      </View>
      <Text accessibilityRole="header" style={styles.heading}>Yorumlar</Text>
      <View style={styles.commentBox}>
        <TravelMaterial radius={23} />
        <TextInput accessibilityLabel="Yorum yaz" value={draft} onChangeText={setDraft} placeholder="Yorum yaz…"
          placeholderTextColor={travel.faint} maxLength={500} multiline style={styles.input} />
      </View>
      <TravelButton title="Yorum gönder" icon="chatbubble-outline" onPress={() => { void submit(); }} busy={sending} disabled={!comments || !draft.trim()} />
      {failed ? <View style={styles.section}>
        <Text accessibilityLiveRegion="polite" style={styles.empty}>{failed}</Text>
        <TravelButton title="Tekrar dene" icon="refresh-outline" secondary onPress={() => { setFailed(undefined); setAttempt((value) => value + 1); }} />
      </View>
        : !comments ? <ActivityIndicator color={travel.pine} style={styles.loading} />
          : comments.length ? <View style={styles.group}>
            <TravelMaterial radius={23} />
            {comments.map((comment, index) => <View key={comment.id} style={[styles.row, index > 0 && styles.divider]}>
              <PersonAvatar name={comment.author.name} avatar={comment.author.avatar} size={34} />
              <View style={styles.copy}>
                <Text style={styles.strong}>{comment.author.name}</Text>
                <Text style={styles.detail}>{comment.text}</Text>
              </View>
              <TravelIconButton icon="ellipsis-horizontal" label={comment.author.name + ' yorumu, seçenekler'} onPress={() => options(comment)} />
            </View>)}
          </View> : <Text style={styles.empty}>İlk yorumu sen yaz.</Text>}
    </View>
  </Sheet>;
}

const styles = StyleSheet.create({
  section: { gap: 12 },
  heading: { color: travel.ink, fontSize: 18, fontWeight: '800', marginTop: 4 },
  pressed: { opacity: 0.6 },
  authorRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  authorName: { color: travel.ink, fontSize: 16, fontWeight: '800' },
  meta: { color: travel.muted, fontSize: 13 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, paddingVertical: 5, borderRadius: 999, backgroundColor: travel.mint },
  badgeText: { color: travel.pine, fontSize: 12, fontWeight: '700' },
  photoFrame: { width: '100%', borderRadius: 22, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: travel.subtle },
  photo: { width: '100%', height: '100%' },
  title: { color: travel.ink, fontSize: 22, lineHeight: 27, fontWeight: '900', letterSpacing: -0.4 },
  body: { color: '#342941', fontSize: 16, lineHeight: 23 },
  placeRow: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 },
  placeText: { flex: 1, color: travel.pine, fontSize: 15, fontWeight: '600' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tag: { color: travel.accent, fontSize: 14, fontWeight: '600' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 18, paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: travel.line },
  action: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36 },
  actionText: { color: travel.ink, fontSize: 14, fontWeight: '600' },
  commentBox: { minHeight: 88, borderRadius: 23, padding: 12 },
  input: { minHeight: 64, fontSize: 16, color: travel.ink, textAlignVertical: 'top' },
  group: { borderRadius: 23, paddingHorizontal: 12 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, paddingVertical: 10 },
  divider: { borderTopColor: travel.line, borderTopWidth: StyleSheet.hairlineWidth },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  strong: { color: travel.ink, fontSize: 14, fontWeight: '700' },
  detail: { color: travel.muted, fontSize: 14, lineHeight: 19 },
  empty: { color: travel.muted, textAlign: 'center', paddingVertical: 16 },
  loading: { paddingVertical: 20 },
});
