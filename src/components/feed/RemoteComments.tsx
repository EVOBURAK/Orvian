import { useEffect, useMemo, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { ActivityIndicator, Image, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { Alert } from '../../services/appAlert';
import { Modal } from '../Modal';
import { Pressable } from '../Pressable';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@react-native-vector-icons/ionicons';
import { EnterRow, Rise, SpringPressable } from '../motion';
import { timeAgo } from '../../services/social/notifications';
import { useSocial } from '../../context/SocialContext';
import { haptics } from '../../services/haptics';
import type { RemoteComment, RemotePost } from '../../services/social/api';
import { addComment, deleteComment, likeComment, loadComments, pinComment } from '../../services/social/useRemoteFeed';
import { PersonAvatar } from '../social/PeopleSheet';
import { useKeyboardLift } from '../social/FriendChatSheet';
import { TravelBackdrop, TravelButton, TravelIconButton, TravelMaterial, travel } from '../TravelUI';
import { liquid } from '../liquid';
import { currentLocale, t, tn, tx } from '../../i18n';
import { PersonName } from '../PlusBadge';

const quickEmojis = ['😍', '🔥', '👏', '🙌', '📍', '😮', '❤️'];
const shownReplies = 2;

/**
 * GÖNDERİ SAYFASI (12 Aralık 2026, kullanıcı: "yorumlara sabitleme, cevap verme koy; post kısımlarını düzgün yap; tam ekrana sığsın").
 * Tam ekran: üstte yazar, fotoğraf (iki kez dokun: beğen), eylem çubuğu, başlık, metin, konum, etiketler; altta yorumlar.
 * Yorumlar: yanıt (tek seviye, ilk 2 yanıt görünür, gerisi "N yanıtı daha gör"), beğeni, gönderi sahibi bir yorumu sabitler
 * (en üstte "Sabitlendi"). Yazma çubuğu ekranın altında, klavyenin üstünde durur; yanıtlarken kime yazdığın üstünde görünür.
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
  const [pending, setPending] = useState<RemoteComment>();
  const [inputFocused, setInputFocused] = useState(false);
  const [replyTo, setReplyTo] = useState<RemoteComment>();
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [heart, setHeart] = useState(0);
  const loadedAt = useRef(0);
  const open = useRef(false);
  const inFlightSend = useRef(false);
  const busy = useRef(new Set<string>());
  const lastPhotoTap = useRef(0);
  const photoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const input = useRef<ComponentRef<typeof TextInput>>(null);
  const column = useRef<ComponentRef<typeof View>>(null);
  const lift = useKeyboardLift(column);
  const ownPost = post.author.id === social.me?.id;

  useEffect(() => {
    open.current = true;
    const controller = new AbortController();
    loadComments(post.id, controller.signal).then((list) => { if (!controller.signal.aborted) { loadedAt.current = Date.now(); setComments(list); } })
      .catch((problem: unknown) => {
        if (!controller.signal.aborted) setFailed(problem instanceof Error ? problem.message : t('Yorumlar yüklenemedi'));
      });
    return () => { open.current = false; controller.abort(); if (photoTimer.current) clearTimeout(photoTimer.current); };
  }, [attempt, post.id]);

  // Konuşmalar: üst yorumlar (sabitli en üstte, sonra eskiden yeniye) + altlarında yanıtlar.
  const threads = useMemo(() => {
    const list = comments ? (pending ? [...comments, pending] : comments) : [];
    const ids = new Set(list.map((item) => item.id));
    const replies = new Map<string, RemoteComment[]>();
    const top: RemoteComment[] = [];
    for (const item of list) {
      if (item.parent && ids.has(item.parent)) {
        const group = replies.get(item.parent) ?? [];
        group.push(item);
        replies.set(item.parent, group);
      } else top.push(item);
    }
    top.sort((a, b) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || a.createdAt - b.createdAt);
    return top.map((item) => ({ comment: item, replies: (replies.get(item.id) ?? []).sort((a, b) => a.createdAt - b.createdAt) }));
  }, [comments, pending]);

  function patch(id: string, change: (comment: RemoteComment) => RemoteComment) {
    setComments((list) => list?.map((item) => (item.id === id ? change(item) : item)));
  }

  function startReply(comment: RemoteComment) {
    haptics.selection();
    setReplyTo(comment);
    const mention = !comment.mine && comment.author.handle ? '@' + comment.author.handle + ' ' : '';
    setDraft((current) => (current.trim() ? current : mention));
    requestAnimationFrame(() => input.current?.focus());
  }

  async function submit() {
    const text = draft.trim();
    if (!text || !comments || inFlightSend.current) return;
    inFlightSend.current = true;
    const target = replyTo;
    const parent = target ? (target.parent || target.id) : undefined;
    setSending(true);
    setDraft('');
    setReplyTo(undefined);
    haptics.light();
    setPending({ id: 'pending', text, createdAt: Date.now(), mine: true, parent: parent ?? null,
      author: { id: social.me?.id ?? 'me', name: social.me?.name ?? t('Sen'), handle: social.me?.handle ?? '', avatar: social.me?.avatar ?? null, plus: social.me?.plus } });
    if (parent) setExpanded((current) => new Set(current).add(parent));
    else requestAnimationFrame(() => scroll.current?.scrollToEnd({ animated: true }));
    try {
      const comment = await addComment(post.id, text, parent);
      onCountChange(1);
      if (open.current) {
        setComments((current) => [...(current ?? []), { ...comment, parent: comment.parent ?? parent ?? null }]);
        haptics.success();
      }
    } catch (problem) {
      if (open.current) {
        setDraft((current) => current || text);
        setReplyTo(target);
        Alert.alert(t('Yorum gönderilemedi'), problem instanceof Error ? tx(problem.message) : t('Tekrar dene.'));
      }
    } finally {
      inFlightSend.current = false;
      if (open.current) { setSending(false); setPending(undefined); }
    }
  }

  async function remove(comment: RemoteComment) {
    if (busy.current.has(comment.id)) return;
    busy.current.add(comment.id);
    try {
      await deleteComment(comment.id);
      const gone = 1 + (comment.parent ? 0 : (comments ?? []).filter((item) => item.parent === comment.id).length);
      onCountChange(-gone);
      if (open.current) {
        setComments((current) => current?.filter((item) => item.id !== comment.id && item.parent !== comment.id));
        if (replyTo && (replyTo.id === comment.id || replyTo.parent === comment.id)) setReplyTo(undefined);
        haptics.selection();
      }
    } catch {
      if (open.current) Alert.alert(t('Silinemedi'), t('Tekrar dene.'));
    } finally {
      busy.current.delete(comment.id);
    }
  }

  async function toggleLike(comment: RemoteComment) {
    if (comment.id === 'pending' || busy.current.has('like:' + comment.id)) return;
    busy.current.add('like:' + comment.id);
    const liked = !comment.liked;
    haptics.light();
    patch(comment.id, (item) => ({ ...item, liked, likes: Math.max(0, (item.likes ?? 0) + (liked ? 1 : -1)) }));
    try {
      const result = await likeComment(comment.id, liked);
      if (open.current) patch(comment.id, (item) => ({ ...item, liked: result.liked, likes: result.likes }));
    } catch {
      if (open.current) patch(comment.id, (item) => ({ ...item, liked: !liked, likes: Math.max(0, (item.likes ?? 0) + (liked ? -1 : 1)) }));
    } finally {
      busy.current.delete('like:' + comment.id);
    }
  }

  async function togglePin(comment: RemoteComment) {
    const pinned = !comment.pinned;
    const before = comments;
    haptics.medium();
    setComments((list) => list?.map((item) => ({ ...item, pinned: pinned ? item.id === comment.id : item.id === comment.id ? false : item.pinned })));
    if (pinned) requestAnimationFrame(() => scroll.current?.scrollTo({ y: 0, animated: true }));
    try {
      await pinComment(comment.id, pinned);
    } catch (problem) {
      if (open.current) {
        setComments(before);
        Alert.alert(t('Sabitlenemedi'), problem instanceof Error ? tx(problem.message) : t('Tekrar dene.'));
      }
    }
  }

  function options(comment: RemoteComment) {
    const canDelete = comment.mine || ownPost;
    const canPin = ownPost && !comment.parent;
    Alert.alert(comment.author.name, comment.text, [
      { text: t('Yanıtla'), onPress: () => startReply(comment) },
      ...(canPin ? [{ text: comment.pinned ? t('Sabitlemeyi kaldır') : t('Yorumu sabitle'), onPress: () => { void togglePin(comment); } }] : []),
      ...(canDelete ? [{ text: t('Sil'), style: 'destructive' as const, onPress: () => {
        const replies = comment.parent ? 0 : (comments ?? []).filter((item) => item.parent === comment.id).length;
        if (!replies) { void remove(comment); return; }
        Alert.alert(t('Yorum silinsin mi?'), tn('{n} yanıtı da silinecek.', replies), [
          { text: t('Vazgeç'), style: 'cancel' },
          { text: t('Sil'), style: 'destructive', onPress: () => { void remove(comment); } },
        ]);
      } }] : []),
      ...(!comment.mine ? [{ text: t('Şikâyet et'), onPress: () => {
        void social.report('comment:' + comment.id, 'yorum').then(() => {
          if (open.current) {
            setComments((current) => current?.filter((item) => item.id !== comment.id && item.parent !== comment.id));
            Alert.alert(t('Teşekkürler'), t('Yorum incelenecek ve senden gizlendi.'));
          }
        }).catch(() => { if (open.current) Alert.alert(t('Gönderilemedi'), t('Tekrar dene.')); });
      } }] : []),
      { text: t('Kapat'), style: 'cancel' as const },
    ]);
  }

  // Fotoğraf: tek dokunuş büyütür, iki dokunuş beğenir (kalp belirir).
  function photoTap() {
    const now = Date.now();
    if (onLike && now - lastPhotoTap.current < 280) {
      lastPhotoTap.current = 0;
      if (photoTimer.current) { clearTimeout(photoTimer.current); photoTimer.current = null; }
      if (!post.liked) onLike(); else haptics.light();
      setHeart((value) => value + 1);
      setTimeout(() => { if (open.current) setHeart(0); }, 850);
      return;
    }
    lastPhotoTap.current = now;
    if (!onPhotoPress) return;
    photoTimer.current = setTimeout(() => { photoTimer.current = null; onPhotoPress(); }, 290);
  }

  const name = authorName || post.author.name;
  const ratio = post.aspect && post.aspect > 0 ? Math.min(2, Math.max(0.68, post.aspect)) : 1.25;
  const count = comments ? comments.length : post.comments;
  const number = new Intl.NumberFormat(currentLocale());
  const date = new Intl.DateTimeFormat(currentLocale(), { day: 'numeric', month: 'long', year: 'numeric' });
  const replyName = replyTo ? (replyTo.mine ? t('kendi yorumun') : replyTo.author.name) : undefined;

  return <Modal visible animationType="slide" presentationStyle="fullScreen" onRequestClose={onClose} onDismiss={onDismiss}>
    <SafeAreaView style={styles.screen} edges={['top', 'bottom', 'left', 'right']} accessibilityViewIsModal>
      <StatusBar style="dark" />
      <TravelBackdrop />
      <View ref={column} style={[styles.column, { marginBottom: lift }]}>
        <View style={styles.header}>
          <TravelIconButton icon="chevron-down" label={t('Kapat')} onPress={onClose} />
          <Text accessibilityRole="header" style={styles.headerTitle} numberOfLines={1}>{t('Paylaşım')}</Text>
          {onShare ? <TravelIconButton icon="share-outline" label={t('Paylaş')} onPress={onShare} /> : <View style={styles.headerSpacer} />}
        </View>

        <ScrollView ref={scroll} style={styles.flex} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive">
          <Pressable accessibilityRole={onAuthorPress ? 'button' : undefined} accessibilityLabel={onAuthorPress ? t('{name} profilini aç', { name }) : undefined}
            disabled={!onAuthorPress} onPress={onAuthorPress} style={({ pressed }) => [styles.authorRow, pressed && onAuthorPress && styles.pressed]}>
            <PersonAvatar name={name} avatar={authorAvatar !== undefined ? authorAvatar : post.author.avatar} size={46} />
            <View style={styles.copy}>
              <PersonName style={styles.authorName} name={name} plus={post.author.plus} biz={post.author.biz} mark={post.author.mark} />
              <Text style={styles.meta} numberOfLines={1}>@{post.author.handle} · {timeAgo(post.createdAt)}</Text>
            </View>
            {post.visibility === 'friends' ? <View style={styles.badge}>
              <Ionicons name="people" size={12} color={travel.pine} /><Text style={styles.badgeText}>{t('Arkadaşlar')}</Text>
            </View> : null}
          </Pressable>

          {post.photo ? <Pressable accessibilityRole="imagebutton" accessibilityLabel={post.title || t('Paylaşım fotoğrafı')}
            accessibilityHint={onLike ? t('İki kez dokun: beğen') : undefined} onPress={photoTap} style={[styles.photoFrame, { aspectRatio: ratio }]}>
            <Image source={{ uri: post.photo }} style={styles.photo} resizeMode="cover" accessibilityIgnoresInvertColors />
            {heart ? <Rise key={heart} style={styles.heartBurst}>
              <Ionicons name="heart" size={92} color="#FFFFFFEE" />
            </Rise> : null}
          </Pressable> : null}

          {/* Eylem çubuğu */}
          <View style={styles.actions}>
            {onLike ? <SpringPressable accessibilityRole="button" accessibilityState={{ selected: post.liked }} accessibilityLabel={post.liked ? t('Beğeniyi kaldır') : t('Beğen')}
              onPress={onLike} style={[styles.actionPill, post.liked && styles.actionLiked]}>
              <Ionicons name={post.liked ? 'heart' : 'heart-outline'} size={20} color={post.liked ? '#D33B5C' : travel.ink} />
              <Text style={[styles.actionText, post.liked && styles.actionLikedText]}>{post.likes ? number.format(post.likes) : t('Beğen')}</Text>
            </SpringPressable> : null}
            <SpringPressable accessibilityRole="button" accessibilityLabel={t('Yorum yaz')} onPress={() => { setReplyTo(undefined); input.current?.focus(); }} style={styles.actionPill}>
              <Ionicons name="chatbubble-outline" size={19} color={travel.ink} />
              <Text style={styles.actionText}>{count ? number.format(count) : t('Yorum')}</Text>
            </SpringPressable>
            <View style={styles.flex} />
            {onShare ? <SpringPressable accessibilityRole="button" accessibilityLabel={t('Paylaş')} onPress={onShare} style={styles.actionRound}>
              <Ionicons name="paper-plane-outline" size={19} color={travel.ink} />
            </SpringPressable> : null}
          </View>

          {post.title || post.text ? <View style={styles.textBlock}>
            {post.title ? <Text accessibilityRole="header" style={styles.title}>{post.title}</Text> : null}
            {post.text ? <Text selectable style={styles.body}>{post.text}</Text> : null}
          </View> : null}

          {post.tags.length ? <View style={styles.tags}>
            {post.tags.map((tag, index) => <View key={tag + index} style={styles.tag}>
              <Text style={styles.tagText}>#{tag.toLocaleLowerCase(currentLocale()).replace(/[\s#]+/g, '')}</Text>
            </View>)}
          </View> : null}

          {post.location || post.point ? <Pressable accessibilityRole={onOpenPlace ? 'button' : undefined} disabled={!onOpenPlace} onPress={onOpenPlace}
            style={({ pressed }) => [styles.placeCard, pressed && onOpenPlace && styles.pressed]}>
            <TravelMaterial radius={18} />
            <View style={styles.placeIcon}><Ionicons name="location" size={18} color="#FFFFFF" /></View>
            <View style={styles.copy}>
              <Text style={styles.placeLabel}>{t('Konum')}</Text>
              <Text style={styles.placeText} numberOfLines={2}>{post.location || (post.point ? post.point.latitude.toFixed(4) + ', ' + post.point.longitude.toFixed(4) : '')}</Text>
            </View>
            {onOpenPlace ? <Text style={styles.placeAction}>{t('Haritada aç')}</Text> : null}
          </Pressable> : null}

          <Text style={styles.date}>{date.format(new Date(post.createdAt))}</Text>

          <View style={styles.headingRow}>
            <Text accessibilityRole="header" style={styles.heading}>{t('Yorumlar')}</Text>
            {count ? <View style={styles.countPill}><Text style={styles.countText}>{number.format(count)}</Text></View> : null}
          </View>

          {failed ? <View style={styles.section}>
            <Text accessibilityLiveRegion="polite" style={styles.empty}>{tx(failed)}</Text>
            <TravelButton title={t('Tekrar dene')} icon="refresh-outline" secondary onPress={() => { setFailed(undefined); setAttempt((value) => value + 1); }} />
          </View>
            : !comments ? <ActivityIndicator color={travel.pine} style={styles.loading} />
              : threads.length ? <View style={styles.thread}>
                {threads.map(({ comment, replies }, index) => {
                  const open = expanded.has(comment.id);
                  const visible = open ? replies : replies.slice(-shownReplies);
                  const hidden = replies.length - visible.length;
                  return <EnterRow key={comment.id} index={index} since={comment.id === 'pending' ? Date.now() : loadedAt.current}>
                    <View style={[styles.threadBlock, comment.pinned && styles.pinnedBlock]}>
                      {comment.pinned ? <View style={styles.pinnedLabel}>
                        <Ionicons name="pin" size={13} color={travel.pine} />
                        <Text style={styles.pinnedText}>{t('{name} sabitledi', { name: ownPost ? t('Sen') : name.split(' ')[0] })}</Text>
                      </View> : null}
                      <CommentRow comment={comment} postAuthor={post.author.id} onReply={startReply} onLike={toggleLike} onOptions={options} />
                      {hidden > 0 ? <Pressable accessibilityRole="button" onPress={() => { haptics.selection(); setExpanded((current) => new Set(current).add(comment.id)); }}
                        style={styles.moreReplies}>
                        <View style={styles.moreLine} />
                        <Text style={styles.moreText}>{tn('{n} yanıtı daha gör', hidden)}</Text>
                      </Pressable> : null}
                      {visible.map((reply) => <CommentRow key={reply.id} reply comment={reply} postAuthor={post.author.id}
                        onReply={startReply} onLike={toggleLike} onOptions={options} />)}
                      {open && replies.length > shownReplies ? <Pressable accessibilityRole="button" style={styles.moreReplies}
                        onPress={() => setExpanded((current) => { const next = new Set(current); next.delete(comment.id); return next; })}>
                        <View style={styles.moreLine} />
                        <Text style={styles.moreText}>{t('Yanıtları gizle')}</Text>
                      </Pressable> : null}
                    </View>
                  </EnterRow>;
                })}
              </View> : <View style={styles.emptyBox}>
                <Text style={styles.emptyEmoji}>💬</Text>
                <Text style={styles.emptyTitle}>{t('Henüz yorum yok')}</Text>
                <Text style={styles.empty}>{t('Sohbeti sen başlat.')}</Text>
              </View>}
        </ScrollView>

        {/* Yazma çubuğu: ekranın altında, klavye açılınca onun üstünde. */}
        <View style={styles.composerDock}>
          {replyTo ? <View style={styles.replyBar}>
            <Ionicons name="return-down-forward" size={15} color={travel.pine} />
            <Text style={styles.replyText} numberOfLines={1}>{t('{name} yanıtlanıyor', { name: replyName ?? '' })}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel={t('Yanıtı iptal et')} hitSlop={10}
              onPress={() => { setReplyTo(undefined); setDraft((current) => current.replace(/^@\S+\s*/, '')); }}>
              <Ionicons name="close-circle" size={20} color={travel.faint} />
            </Pressable>
          </View> : null}
          {inputFocused ? <View style={styles.emojis}>
            {quickEmojis.map((emoji) => <SpringPressable key={emoji} accessibilityRole="button" accessibilityLabel={t('{emoji} ekle', { emoji })}
              onPress={() => { haptics.selection(); setDraft((current) => (current + ' ' + emoji).trimStart().slice(0, 500)); }} style={styles.emoji}>
              <Text style={styles.emojiText}>{tx(emoji)}</Text>
            </SpringPressable>)}
          </View> : null}
          <View style={[styles.composer, inputFocused && styles.composerFocused]}>
            <PersonAvatar name={social.me?.name ?? t('Sen')} avatar={social.me?.avatar} size={34} />
            <TextInput ref={input} accessibilityLabel={t('Yorum yaz')} value={draft} onChangeText={setDraft}
              placeholder={replyTo ? t('Yanıtını yaz…') : ownPost ? t('Yorumlara cevap yaz…') : t('{name} için bir yorum yaz…', { name: name.split(' ')[0] })}
              placeholderTextColor={travel.faint} maxLength={500} multiline style={styles.input}
              onFocus={() => setInputFocused(true)} onBlur={() => setInputFocused(false)} />
            <SpringPressable accessibilityRole="button" accessibilityLabel={t('Gönder')} accessibilityState={{ disabled: !comments || !draft.trim() || sending }}
              disabled={!comments || !draft.trim() || sending} onPress={() => { void submit(); }}
              style={[styles.send, (!comments || !draft.trim()) && styles.sendOff]}>
              {sending ? <ActivityIndicator size="small" color="#FFFFFF" /> : <Ionicons name="arrow-up" size={20} color="#FFFFFF" />}
            </SpringPressable>
          </View>
        </View>
      </View>
    </SafeAreaView>
  </Modal>;
}

function CommentRow({ comment, reply, postAuthor, onReply, onLike, onOptions }: {
  comment: RemoteComment; reply?: boolean; postAuthor: string;
  onReply: (comment: RemoteComment) => void; onLike: (comment: RemoteComment) => void; onOptions: (comment: RemoteComment) => void;
}) {
  const waiting = comment.id === 'pending';
  const author = comment.author.id === postAuthor;
  const likes = comment.likes ?? 0;
  return <Pressable onLongPress={waiting ? undefined : () => { haptics.medium(); onOptions(comment); }} delayLongPress={320}
    accessibilityHint={waiting ? undefined : t('Basılı tut: seçenekler')} style={[styles.row, reply && styles.replyRow, waiting && styles.waiting]}>
    <PersonAvatar name={comment.author.name} avatar={comment.author.avatar} size={reply ? 28 : 36} />
    <View style={styles.bubbleColumn}>
      <View style={[styles.bubble, comment.mine && styles.bubbleMine]}>
        <View style={styles.nameRow}>
          <PersonName style={styles.strong} name={comment.author.name} plus={comment.author.plus} biz={comment.author.biz} mark={comment.author.mark} size={14} />
          {author ? <View style={styles.authorBadge}><Text style={styles.authorBadgeText}>{t('Yazar')}</Text></View>
            : comment.mine ? <View style={[styles.authorBadge, styles.meBadge]}><Text style={[styles.authorBadgeText, styles.meBadgeText]}>{t('Sen')}</Text></View> : null}
        </View>
        <Text selectable style={styles.detail}>{highlight(comment.text)}</Text>
      </View>
      <View style={styles.metaRow}>
        <Text style={styles.time}>{waiting ? t('Gönderiliyor…') : timeAgo(comment.createdAt)}</Text>
        {waiting ? null : <>
          <Pressable accessibilityRole="button" hitSlop={8} onPress={() => onReply(comment)}>
            <Text style={styles.metaAction}>{t('Yanıtla')}</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel={comment.author.name + ', ' + t('seçenekler')} hitSlop={8} onPress={() => onOptions(comment)}>
            <Ionicons name="ellipsis-horizontal" size={16} color={travel.faint} />
          </Pressable>
        </>}
      </View>
    </View>
    {waiting ? null : <Pressable accessibilityRole="button" accessibilityState={{ selected: Boolean(comment.liked) }}
      accessibilityLabel={comment.liked ? t('Beğeniyi kaldır') : t('Beğen')} hitSlop={8} onPress={() => onLike(comment)} style={styles.likeColumn}>
      <Ionicons name={comment.liked ? 'heart' : 'heart-outline'} size={17} color={comment.liked ? '#D33B5C' : travel.faint} />
      {likes ? <Text style={[styles.likeCount, comment.liked && styles.likeCountOn]}>{tx(likes)}</Text> : null}
    </Pressable>}
  </Pressable>;
}

/** @ad bahsetmelerini vurgular. */
function highlight(text: string) {
  const parts = text.split(/(@[\p{L}\p{N}_.]+)/u);
  if (parts.length === 1) return text;
  return parts.map((part, index) => part.startsWith('@') ? <Text key={index} style={styles.mention}>{tx(part)}</Text> : part);
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: travel.background },
  column: { flex: 1, width: '100%', maxWidth: 700, alignSelf: 'center' },
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingTop: 4, paddingBottom: 6 },
  headerTitle: { flex: 1, textAlign: 'center', color: travel.ink, fontSize: 17, fontWeight: '800' },
  headerSpacer: { width: 44 },
  content: { paddingHorizontal: 16, paddingBottom: 24, gap: 14 },
  section: { gap: 12 },
  pressed: { opacity: 0.6 },
  authorRow: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingTop: 4 },
  authorName: { color: travel.ink, fontSize: 17, fontWeight: '800' },
  meta: { color: travel.muted, fontSize: 13 },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, paddingVertical: 5, borderRadius: 999, backgroundColor: travel.mint },
  badgeText: { color: travel.pine, fontSize: 12, fontWeight: '700' },
  photoFrame: { width: '100%', borderRadius: 26, borderCurve: 'continuous', overflow: 'hidden', backgroundColor: travel.subtle,
    alignItems: 'center', justifyContent: 'center' },
  photo: { ...StyleSheet.absoluteFill },
  heartBurst: { alignItems: 'center', justifyContent: 'center' },
  actions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  actionPill: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 40, paddingHorizontal: 14, borderRadius: 20,
    backgroundColor: travel.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: travel.line },
  actionLiked: { backgroundColor: '#FDEBF0', borderColor: '#F6C6D3' },
  actionText: { color: travel.ink, fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
  actionLikedText: { color: '#B82A4B' },
  actionRound: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center',
    backgroundColor: travel.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: travel.line },
  textBlock: { gap: 6 },
  title: { color: travel.ink, fontSize: 23, lineHeight: 28, fontWeight: '900', letterSpacing: -0.5 },
  body: { color: '#342941', fontSize: 16, lineHeight: 23 },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  tag: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: travel.ice },
  tagText: { color: travel.accent, fontSize: 13.5, fontWeight: '700' },
  placeCard: { flexDirection: 'row', alignItems: 'center', gap: 11, padding: 11, borderRadius: 18, borderCurve: 'continuous', overflow: 'hidden' },
  placeIcon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: travel.pine },
  placeLabel: { color: travel.muted, fontSize: 12, fontWeight: '700' },
  placeText: { color: travel.ink, fontSize: 15, fontWeight: '700' },
  placeAction: { color: travel.pine, fontSize: 13, fontWeight: '800' },
  date: { color: travel.faint, fontSize: 12.5, fontWeight: '600' },
  headingRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2, paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth, borderColor: travel.line },
  heading: { color: travel.ink, fontSize: 19, fontWeight: '800' },
  countPill: { minWidth: 26, height: 24, paddingHorizontal: 8, borderRadius: 12, backgroundColor: travel.mint, alignItems: 'center', justifyContent: 'center' },
  countText: { color: travel.pine, fontSize: 13, fontWeight: '800', fontVariant: ['tabular-nums'] },
  thread: { gap: 16, paddingTop: 2 },
  threadBlock: { gap: 10 },
  pinnedBlock: { padding: 10, marginHorizontal: -10, borderRadius: 20, borderCurve: 'continuous', backgroundColor: '#EFE7FC' },
  pinnedLabel: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingLeft: 4 },
  pinnedText: { color: travel.pine, fontSize: 12.5, fontWeight: '800' },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 9 },
  replyRow: { marginLeft: 45 },
  waiting: { opacity: 0.55 },
  bubbleColumn: { flex: 1, minWidth: 0, gap: 3 },
  bubble: { alignSelf: 'flex-start', maxWidth: '100%', borderRadius: 18, borderCurve: 'continuous', borderTopLeftRadius: 6,
    paddingHorizontal: 12, paddingVertical: 8, gap: 2, backgroundColor: travel.surface, borderWidth: StyleSheet.hairlineWidth, borderColor: travel.line },
  bubbleMine: { backgroundColor: travel.ice },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  strong: { color: travel.ink, fontSize: 14, fontWeight: '800', flexShrink: 1 },
  detail: { color: '#342941', fontSize: 15, lineHeight: 20 },
  mention: { color: travel.accent, fontWeight: '700' },
  authorBadge: { paddingHorizontal: 6, height: 18, borderRadius: 9, backgroundColor: travel.pine, justifyContent: 'center' },
  authorBadgeText: { color: '#FFFFFF', fontSize: 10.5, fontWeight: '800' },
  meBadge: { backgroundColor: travel.mint },
  meBadgeText: { color: travel.pine },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingLeft: 6 },
  time: { color: travel.faint, fontSize: 12, fontWeight: '600' },
  metaAction: { color: travel.muted, fontSize: 12.5, fontWeight: '800' },
  likeColumn: { width: 30, alignItems: 'center', paddingTop: 10, gap: 1 },
  likeCount: { color: travel.faint, fontSize: 11, fontWeight: '700', fontVariant: ['tabular-nums'] },
  likeCountOn: { color: '#D33B5C' },
  moreReplies: { flexDirection: 'row', alignItems: 'center', gap: 8, marginLeft: 45, minHeight: 26 },
  moreLine: { width: 22, height: 1, backgroundColor: travel.faint },
  moreText: { color: travel.muted, fontSize: 13, fontWeight: '800' },
  emptyBox: { alignItems: 'center', paddingVertical: 22, gap: 2 },
  emptyEmoji: { fontSize: 30 },
  emptyTitle: { color: travel.ink, fontSize: 16, fontWeight: '800', marginTop: 4 },
  empty: { color: travel.muted, textAlign: 'center', paddingVertical: 4 },
  loading: { paddingVertical: 20 },
  composerDock: { paddingHorizontal: 12, paddingTop: 8, paddingBottom: 6, gap: 8, backgroundColor: travel.background,
    borderTopWidth: StyleSheet.hairlineWidth, borderColor: travel.line },
  replyBar: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 14, backgroundColor: travel.mint },
  replyText: { flex: 1, color: travel.pine, fontSize: 13.5, fontWeight: '700' },
  emojis: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 2 },
  emoji: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center', backgroundColor: travel.subtle },
  emojiText: { fontSize: 20 },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 9, borderRadius: 24, borderCurve: 'continuous', padding: 6, paddingLeft: 7,
    backgroundColor: travel.surface, borderWidth: 1.5, borderColor: travel.line },
  composerFocused: { borderColor: travel.accent },
  input: { flex: 1, minHeight: 36, maxHeight: 120, fontSize: 16, color: travel.ink, paddingTop: 8, paddingBottom: 8, textAlignVertical: 'top' },
  send: { width: 36, height: 36, ...liquid.primary, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  sendOff: { opacity: 0.35 },
});
