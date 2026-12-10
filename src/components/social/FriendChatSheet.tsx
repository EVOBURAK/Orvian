import { Ionicons } from '@react-native-vector-icons/ionicons';
import { randomUUID } from 'expo-crypto';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PropsWithChildren } from 'react';
import { ActivityIndicator, Animated, Easing, FlatList, Image, Keyboard, KeyboardAvoidingView, Modal, Platform, Pressable, SectionList, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import type { FlatListProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSocial } from '../../context/SocialContext';
import { useAppForeground } from '../../services/appForeground';
import { haptics } from '../../services/haptics';
import { ApiError, apiToken } from '../../services/social/api';
import type { SocialPerson } from '../../services/social/api';
import { friendMessagePhotoMaxBytes, friendMessagePhotoMaxPixels, friendMessagePhotoMaxSide, listFriendConversations, listFriendMessages,
  loadFriendMessagePhoto, messageMaxLength, sendFriendMessage } from '../../services/social/messages';
import type { FriendConversation, FriendMessage, FriendMessagePhotoUpload } from '../../services/social/messages';
import { ChatMark } from './ChatMark';
import { PersonAvatar } from './PeopleSheet';

const timeFormat = new Intl.DateTimeFormat('tr-TR', { hour: '2-digit', minute: '2-digit' });
const dateFormat = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
const shortDate = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short' });
const retainPosition = { minIndexForVisible: 0, autoscrollToTopThreshold: 48 };
const viewability = { itemVisiblePercentThreshold: 15, minimumViewTime: 80 };
const POLL_MS = 6_000;
const INBOX_POLL_MS = 15_000;
const emptyMessages = { history: [] as FriendMessage[], delivered: [] as FriendMessage[] };
const ink = '#211638';
const muted = '#655C73';
const accent = '#5939BD';
const background = '#FBF9F7';
const violet = '#EEE7FF';

type ChatProps = { visible: boolean; friend: SocialPerson; onClose: () => void; onDismiss?: () => void };
type PhotoDraft = { localUri: string; upload: FriendMessagePhotoUpload };
type MessagePhotoView = { uri: string; owner: string };

function messageError(problem: unknown, fallback: string) {
  if (problem instanceof ApiError && problem.status === 404) return 'Mesajlar şu anda kullanılamıyor.';
  return problem instanceof Error ? problem.message : fallback;
}
const endsAccess = (error: unknown) => error instanceof ApiError && (error.status === 403 || error.status === 401);

function appendMessages(current: FriendMessage[], next: FriendMessage[]) {
  if (!next.length) return current;
  const known = new Set(current.map((message) => message.id));
  const additions = next.filter((message) => !known.has(message.id));
  return additions.length ? [...current, ...additions] : current;
}

/** Tek kişiyle sohbet, kendi tam ekran sayfasında (Profil › arkadaş kartından). */
export function FriendChatSheet({ visible, friend, onClose, onDismiss }: ChatProps) {
  return <ChatWindow visible={visible} onClose={onClose} onDismiss={onDismiss}>
    <ChatThreadView visible={visible} friend={friend} onBack={onClose} back="close" />
  </ChatWindow>;
}

/** Sohbet görünümü: Mesajlar sayfasının içinde sağdan kayarak açılır ya da `FriendChatSheet` ile tek başına. */
function ChatThreadView({ visible, friend, onBack, back }: { visible: boolean; friend: SocialPerson; onBack: () => void; back: 'back' | 'close' }) {
  const { status, me } = useSocial();
  const bearer = status === 'ready' ? apiToken() : undefined;
  const owner = (me?.id ?? 'no-user') + ':' + friend.id;
  const [viewer, setViewer] = useState<MessagePhotoView>();
  const openPhoto = useCallback((uri: string) => { Keyboard.dismiss(); setViewer({ uri, owner }); }, [owner]);
  const closePhoto = useCallback(() => setViewer(undefined), []);
  const foreground = useAppForeground();
  const image = visible && foreground && bearer && viewer?.owner === owner ? viewer.uri : undefined;
  useEffect(() => { if (!visible || !bearer || !foreground) closePhoto(); }, [bearer, closePhoto, foreground, visible]);
  return <View style={styles.chatColumn}>
    <View style={styles.chatHeader}>
      {back === 'back' ? <ChatIcon icon="chevron-back" label="Mesajlara dön" onPress={onBack} /> : null}
      <PersonAvatar name={friend.name} avatar={friend.avatar} size={46} />
      <View style={styles.spread}>
        <Text accessibilityRole="header" style={styles.chatTitle} numberOfLines={1}>{friend.name}</Text>
        <Text style={styles.meta} numberOfLines={1}>@{friend.handle}</Text>
      </View>
      {back === 'close' ? <ChatIcon icon="close" label="Sohbeti kapat" onPress={onBack} /> : null}
    </View>
    <Thread key={owner} visible={visible} friendId={friend.id} meId={me?.id} bearer={bearer} onViewPhoto={openPhoto} onRevoke={closePhoto} />
    {image ? <View style={styles.viewer} accessibilityViewIsModal>
      <StatusBar style="light" />
      <View style={styles.viewerControls}><ChatIcon icon="close" label="Fotoğrafı kapat" onPress={closePhoto} light /></View>
      <Image accessibilityLabel="Sohbet fotoğrafı" source={{ uri: image }} style={styles.viewerImage} resizeMode="contain" />
    </View> : null}
  </View>;
}

/** Mesajlar ayrı, tam ekran bir sayfa (11 Aralık 2026; eskiden yarım açılan kart sayfası). */
function ChatWindow({ children, visible, onClose, onDismiss }: PropsWithChildren<{
  visible: boolean; onClose: () => void; onDismiss?: () => void;
}>) {
  return <Modal visible={visible} animationType="slide" presentationStyle="fullScreen"
    onRequestClose={onClose} onDismiss={onDismiss}>
    <SafeAreaView style={styles.chatSurface} edges={['top', 'bottom', 'left', 'right']} accessibilityViewIsModal>
      {visible ? <StatusBar style="dark" /> : null}
      <LinearGradient pointerEvents="none" colors={['#F5EEFF', background, '#FBF6F1']} locations={[0, 0.37, 1]} style={StyleSheet.absoluteFill} />
      <KeyboardAvoidingView style={styles.chatColumn} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        {children}
      </KeyboardAvoidingView>
    </SafeAreaView>
  </Modal>;
}

function ChatIcon({ icon, label, onPress, disabled, light }: {
  icon: 'close' | 'image-outline' | 'chevron-back'; label: string; onPress: () => void; disabled?: boolean; light?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: Boolean(disabled) }}
    onPress={onPress} disabled={disabled} style={({ pressed }) => [styles.iconButton, light && styles.lightIcon, disabled && styles.sendDisabled, pressed && styles.pressed]}>
    <Ionicons name={icon} size={23} color={light ? '#FFFFFF' : accent} />
  </Pressable>;
}

function Thread({ visible, friendId, meId, bearer, onViewPhoto, onRevoke }: {
  visible: boolean; friendId: string; meId?: string; bearer?: string; onViewPhoto: (uri: string) => void; onRevoke: () => void;
}) {
  const foreground = useAppForeground();
  const [{ history, delivered }, setMessages] = useState(emptyMessages);
  const [draft, setDraft] = useState('');
  const [photo, setPhoto] = useState<PhotoDraft>();
  const [picking, setPicking] = useState(false);
  const [activePhotoIds, setActivePhotoIds] = useState<ReadonlySet<string>>(() => new Set());
  const [loading, setLoading] = useState(true);
  const [more, setMore] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string>();
  const [sendFailure, setSendFailure] = useState<string>();
  const [forbidden, setForbidden] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const cursor = useRef<string | undefined>(undefined);
  const revoked = useRef(false);
  const previousRequest = useRef<AbortController | undefined>(undefined);
  const outgoingRequest = useRef<AbortController | undefined>(undefined);
  const resend = useRef<{ text: string; clientId: string; photo?: PhotoDraft } | undefined>(undefined);
  const pickerRequest = useRef<object | undefined>(undefined);
  const onViewableItemsChanged = useRef<NonNullable<FlatListProps<FriendMessage>['onViewableItemsChanged']>>(({ viewableItems }) => {
    setActivePhotoIds(new Set(viewableItems.filter(({ item }) => item.photo).map(({ item }) => item.id)));
  }).current;

  const revoke = useCallback((problem: unknown) => {
    revoked.current = true;
    cursor.current = undefined;
    resend.current = undefined;
    pickerRequest.current = undefined;
    previousRequest.current?.abort();
    outgoingRequest.current?.abort();
    setMessages(emptyMessages);
    setDraft('');
    setPhoto(undefined);
    setPicking(false);
    setMore(false);
    setLoading(false);
    setLoadingOlder(false);
    setSending(false);
    setSendFailure(undefined);
    setFailure(messageError(problem, 'Sohbet artık erişilebilir değil.'));
    setForbidden(true);
    onRevoke();
  }, [onRevoke]);

  useEffect(() => {
    if (!visible || !foreground || !bearer || !meId || forbidden) return undefined;
    const controller = new AbortController();
    const request = { bearer, signal: controller.signal };
    let poll: ReturnType<typeof setTimeout> | undefined;
    async function fetchNext() {
      const after = cursor.current;
      let wait = POLL_MS;
      try {
        if (controller.signal.aborted || revoked.current) return;
        const page = await listFriendMessages(friendId, request, after ? { direction: 'after', id: after } : undefined);
        if (controller.signal.aborted || revoked.current) return;
        if (!after) setMore(page.hasMore);
        if (page.messages.length) {
          cursor.current = page.messages.at(-1)?.id;
          const confirmedIds = new Set(page.messages.map((message) => message.id));
          setMessages((current) => ({
            history: appendMessages(current.history, page.messages),
            delivered: current.delivered.filter((message) => !confirmedIds.has(message.id)),
          }));
        }
        if (after && page.hasMore) wait = 800;
        setFailure(undefined);
      } catch (problem) {
        if (controller.signal.aborted || revoked.current) return;
        if (endsAccess(problem)) { revoke(problem); return; }
        setFailure(messageError(problem, 'Mesajlar yüklenemedi.'));
        wait = 15_000;
      } finally {
        if (!controller.signal.aborted && !revoked.current) {
          setLoading(false);
          poll = setTimeout(() => { void fetchNext(); }, wait);
        }
      }
    }
    void fetchNext();
    return () => { controller.abort(); clearTimeout(poll); };
  }, [bearer, forbidden, foreground, friendId, meId, refresh, revoke, visible]);

  useEffect(() => {
    if (!visible || !bearer) {
      setSending(false);
      setLoadingOlder(false);
      setPicking(false);
      setPhoto(undefined);
      resend.current = undefined;
    }
    return () => {
      previousRequest.current?.abort();
      outgoingRequest.current?.abort();
      previousRequest.current = undefined;
      outgoingRequest.current = undefined;
      pickerRequest.current = undefined;
    };
  }, [bearer, visible]);

  async function loadEarlier() {
    const first = history[0]?.id;
    if (!first || !bearer || !more || revoked.current || previousRequest.current) return;
    const controller = new AbortController();
    previousRequest.current = controller;
    setLoadingOlder(true);
    try {
      const page = await listFriendMessages(friendId, { bearer, signal: controller.signal }, { direction: 'before', id: first });
      if (controller.signal.aborted || revoked.current) return;
      if (page.messages.length) setMessages((current) => ({ ...current, history: appendMessages(page.messages, current.history) }));
      setMore(page.hasMore);
      setFailure(undefined);
    } catch (problem) {
      if (controller.signal.aborted || revoked.current) return;
      if (endsAccess(problem)) revoke(problem);
      else setFailure(messageError(problem, 'Önceki mesajlar yüklenemedi.'));
    } finally {
      if (previousRequest.current === controller) { previousRequest.current = undefined; setLoadingOlder(false); }
    }
  }

  async function pickPhoto() {
    if (!visible || !bearer || revoked.current || pickerRequest.current || outgoingRequest.current) return;
    const request = {};
    pickerRequest.current = request;
    Keyboard.dismiss();
    setPicking(true);
    setSendFailure(undefined);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], base64: true, quality: 0.38 });
      if (pickerRequest.current !== request || result.canceled || revoked.current) return;
      const selected = result.assets[0];
      if (!selected?.base64?.startsWith('/9j/')) {
        setSendFailure('Fotoğraf okunamadı. Başka bir fotoğraf seç.');
        return;
      }
      const { base64, width, height, uri } = selected;
      const size = Math.floor(base64.length * 3 / 4) - (base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0);
      if (size > friendMessagePhotoMaxBytes || Math.max(width, height) > friendMessagePhotoMaxSide || width * height > friendMessagePhotoMaxPixels) {
        setSendFailure('Bu fotoğraf çok büyük. Daha küçük bir fotoğraf seç.');
        return;
      }
      if (!(width > 0 && height > 0)) {
        setSendFailure('Fotoğraf okunamadı. Başka bir fotoğraf seç.');
        return;
      }
      setPhoto({ localUri: uri, upload: { base64, width, height, mimeType: 'image/jpeg' } });
    } catch {
      if (pickerRequest.current === request) setSendFailure('Fotoğraf seçilemedi. Tekrar dene.');
    } finally {
      if (pickerRequest.current === request) { pickerRequest.current = undefined; setPicking(false); }
    }
  }

  async function send() {
    const text = draft.trim();
    if (!bearer || (!text && !photo) || text.length > messageMaxLength || revoked.current || outgoingRequest.current || pickerRequest.current) return;
    const pending = resend.current;
    const attempt = pending?.text === text && pending.photo === photo ? pending : { text, clientId: randomUUID(), photo };
    resend.current = attempt;
    const controller = new AbortController();
    outgoingRequest.current = controller;
    setSending(true);
    setSendFailure(undefined);
    try {
      const message = await sendFriendMessage(friendId, text, attempt.clientId, { bearer, signal: controller.signal }, photo?.upload);
      if (controller.signal.aborted || revoked.current) return;
      setMessages((current) => current.history.some((item) => item.id === message.id)
        ? current : { ...current, delivered: appendMessages(current.delivered, [message]) });
      resend.current = undefined;
      setDraft('');
      setPhoto(undefined);
      haptics.selection();
      setRefresh((value) => value + 1);
    } catch (problem) {
      if (controller.signal.aborted || revoked.current) return;
      if (endsAccess(problem)) revoke(problem);
      else if (photo && problem instanceof ApiError && problem.status === 404) setSendFailure('Fotoğraf gönderimi bu sunucuda henüz kullanılamıyor.');
      else setSendFailure(messageError(problem, 'Mesaj gönderilemedi. Tekrar dene.'));
    } finally {
      if (outgoingRequest.current === controller) { outgoingRequest.current = undefined; setSending(false); }
    }
  }

  const rows = useMemo(() => [...appendMessages(history, delivered)].reverse(), [history, delivered]);
  const ready = Boolean(meId && bearer && !forbidden);
  const canCompose = ready && !loading && !sending && !picking && (!failure || rows.length > 0);
  const canSend = canCompose && Boolean(draft.trim() || photo);
  const retry = () => {
    revoked.current = false;
    setForbidden(false);
    setFailure(undefined);
    setLoading(!rows.length);
    setRefresh((value) => value + 1);
  };

  return <>
    <FlatList data={ready ? rows : []} inverted keyExtractor={(message) => message.id}
      style={styles.messageList} contentContainerStyle={styles.messageContent}
      maintainVisibleContentPosition={retainPosition} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      viewabilityConfig={viewability} onViewableItemsChanged={onViewableItemsChanged} windowSize={7} initialNumToRender={10} maxToRenderPerBatch={6}
      renderItem={({ item, index }) => <MessageBubble message={item} mine={item.senderId === meId}
        friendId={friendId} bearer={visible && foreground && activePhotoIds.has(item.id) ? bearer : undefined}
        onOpen={onViewPhoto} onRevoke={revoke}
        showDate={!rows[index + 1] || new Date(item.createdAt).toDateString() !== new Date(rows[index + 1].createdAt).toDateString()} />}
      ListFooterComponent={ready && more ? <Pressable accessibilityRole="button" onPress={() => { void loadEarlier(); }} disabled={loadingOlder} style={styles.textButton}>
        {loadingOlder ? <ActivityIndicator color={accent} /> : <Text style={styles.link}>Önceki mesajlar</Text>}
      </Pressable> : undefined}
      ListEmptyComponent={<View style={styles.empty}>
        {loading && ready ? <ActivityIndicator color={accent} /> : <View style={styles.emptyMark}><ChatMark size={33} /></View>}
        <Text style={styles.emptyTitle}>{forbidden ? 'Sohbet açılamadı' : !ready ? 'Oturum bekleniyor' : loading ? 'Mesajlar yükleniyor' : failure ? 'Mesajlar açılamadı' : 'Henüz mesaj yok'}</Text>
        {!failure && ready && !loading ? <Text style={styles.emptyHint}>Bir mesaj veya fotoğraf gönder.</Text> : null}
      </View>}
    />
    {failure ? <Notice text={failure} onRetry={bearer ? retry : undefined} /> : null}
    {sendFailure ? <Notice text={sendFailure} onRetry={canSend && Boolean(resend.current) ? () => { void send(); } : undefined} /> : null}
    {photo ? <View style={styles.attachmentDraft}>
      <Image source={{ uri: photo.localUri }} resizeMode="cover" style={styles.draftImage} accessibilityLabel="Gönderilecek fotoğraf" />
      <View style={styles.spread}>
        <Text style={styles.friendName}>Fotoğraf hazır</Text>
        <Text style={styles.meta}>İstersen bir açıklama yaz.</Text>
      </View>
      <ChatIcon icon="close" label="Fotoğrafı kaldır" disabled={sending || picking} onPress={() => {
        setPhoto(undefined); setSendFailure(undefined); resend.current = undefined;
      }} />
    </View> : null}
    <View style={styles.composer}>
      {picking ? <View style={styles.iconButton}><ActivityIndicator color={accent} accessibilityLabel="Fotoğraf seçiliyor" /></View>
        : <ChatIcon icon="image-outline" label="Galeriden fotoğraf ekle" onPress={() => { void pickPhoto(); }} disabled={!canCompose} />}
      <TextInput accessibilityLabel={photo ? 'Fotoğraf açıklaması' : 'Mesaj'} placeholder={photo ? 'Açıklama yaz' : 'Mesaj yaz'} placeholderTextColor={muted}
        multiline maxLength={messageMaxLength} value={draft} editable={ready && !sending} onChangeText={(value) => { setDraft(value); setSendFailure(undefined); }}
        style={styles.input} />
      <Pressable accessibilityRole="button" accessibilityLabel={sending ? 'Mesaj gönderiliyor' : 'Mesajı gönder'}
        accessibilityState={{ disabled: !canSend, busy: sending }} disabled={!canSend} onPress={() => { void send(); }}
        style={({ pressed }) => [styles.send, !canSend && styles.sendDisabled, pressed && styles.pressed]}>
        {sending ? <ActivityIndicator color="#FFFFFF" /> : <Ionicons name="arrow-up" size={24} color="#FFFFFF" />}
      </Pressable>
    </View>
  </>;
}

function MessageBubble({ message, mine, showDate, bearer, friendId, onOpen, onRevoke }: {
  message: FriendMessage; mine: boolean; showDate: boolean; bearer?: string; friendId: string;
  onOpen: (uri: string) => void; onRevoke: (problem: unknown) => void;
}) {
  return <>
    {showDate ? <Text style={styles.date}>{dateFormat.format(message.createdAt)}</Text> : null}
    <View style={[styles.bubble, mine ? styles.mine : styles.theirs, Boolean(message.photo) && styles.withPhoto]}>
      {message.photo ? <PrivatePhoto {...message.photo} friendId={friendId} messageId={message.id} bearer={bearer}
        onOpen={onOpen} onRevoke={onRevoke} /> : null}
      {message.text ? <Text style={[styles.body, Boolean(message.photo) && styles.caption]} selectable>{message.text}</Text> : null}
      <Text style={[styles.clock, mine && styles.mineClock]}>{timeFormat.format(message.createdAt)}</Text>
    </View>
  </>;
}

function PrivatePhoto({ width, height, friendId, messageId, bearer, onOpen, onRevoke }: {
  width: number; height: number; friendId: string; messageId: string; bearer?: string;
  onOpen: (uri: string) => void; onRevoke: (problem: unknown) => void;
}) {
  const [result, setResult] = useState<{ bearer: string; uri?: string; error?: true }>();
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    if (!bearer) { setResult(undefined); return; }
    const controller = new AbortController();
    void loadFriendMessagePhoto(friendId, messageId, { bearer, signal: controller.signal }).then((uri) => {
      if (!controller.signal.aborted) setResult({ bearer, uri });
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      if (endsAccess(error)) onRevoke(error);
      else setResult({ bearer, error: true });
    });
    return () => controller.abort();
  }, [bearer, friendId, messageId, onRevoke, retry]);

  const displayed = bearer && result?.bearer === bearer ? result : undefined;
  const uri = displayed?.uri;
  const retryPhoto = () => { setResult(undefined); setRetry((value) => value + 1); };
  const label = uri ? 'Fotoğrafı büyüt' : displayed?.error ? 'Fotoğrafı yeniden yükle' : 'Sohbet fotoğrafı';
  return <Pressable accessibilityRole={uri || displayed?.error ? 'button' : 'image'} accessibilityLabel={label}
    disabled={!uri && !displayed?.error} onPress={uri ? () => onOpen(uri) : retryPhoto}
    style={({ pressed }) => [styles.messagePhoto, { aspectRatio: Math.max(0.82, Math.min(1.7, width / height)) }, pressed && styles.pressed]}>
    {uri ? <Image accessible={false} source={{ uri }} style={styles.messageImage} resizeMode="cover" resizeMethod="resize" fadeDuration={0}
      onError={() => { if (bearer) setResult({ bearer, error: true }); }} />
      : bearer && !displayed?.error ? <ActivityIndicator color={accent} />
      : <><Ionicons name={displayed?.error ? 'refresh-outline' : 'image-outline'} size={25} color={accent} />
        {displayed?.error ? <Text style={styles.link}>Tekrar yükle</Text> : null}</>}
  </Pressable>;
}

function Notice({ text, onRetry }: { text: string; onRetry?: () => void }) {
  return <View style={styles.notice} accessibilityLiveRegion="polite">
    <Text style={styles.noticeText}>{text}</Text>
    {onRetry ? <Pressable accessibilityRole="button" onPress={onRetry} style={styles.textButton}><Text style={styles.link}>Tekrar dene</Text></Pressable> : null}
  </View>;
}

export function FriendInboxSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  const { status, enabled, me, friends, connect } = useSocial();
  const meId = me?.id;
  const foreground = useAppForeground();
  const bearer = status === 'ready' ? apiToken() : undefined;
  const [query, setQuery] = useState('');
  const [retry, setRetry] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();
  const [recent, setRecent] = useState<{ owner: string; rows: FriendConversation[] }>();
  const [thread, setThread] = useState<SocialPerson>();
  const inboxOpen = visible && !thread;
  const { width } = useWindowDimensions();
  const [slide] = useState(() => new Animated.Value(1));
  const closeThread = useCallback(() => {
    Keyboard.dismiss();
    Animated.timing(slide, { toValue: 1, duration: 230, easing: Easing.in(Easing.cubic), useNativeDriver: true })
      .start(() => setThread(undefined));
  }, [slide]);

  useEffect(() => {
    if (!visible) { setQuery(''); setThread(undefined); setRecent(undefined); setError(undefined); }
  }, [visible]);

  useEffect(() => {
    if (!inboxOpen || !foreground || !meId || !bearer) return undefined;
    const controller = new AbortController();
    const request = { bearer, signal: controller.signal };
    const owner = meId;
    let poll: ReturnType<typeof setTimeout> | undefined;
    setLoading(true);
    function load() {
      void listFriendConversations(request).then((rows) => {
        if (!controller.signal.aborted) { setRecent({ owner, rows }); setError(undefined); }
      }).catch((problem: unknown) => {
        if (controller.signal.aborted) return;
        if (endsAccess(problem)) setRecent(undefined);
        setError(messageError(problem, 'Sohbetler yüklenemedi.'));
      }).finally(() => {
        if (!controller.signal.aborted) { setLoading(false); poll = setTimeout(load, INBOX_POLL_MS); }
      });
    }
    load();
    return () => { controller.abort(); clearTimeout(poll); };
  }, [bearer, foreground, inboxOpen, meId, retry]);

  const accepted = useMemo(() => new Set(friends.map((friend) => friend.id)), [friends]);
  const rows = bearer && recent && recent.owner === meId ? recent.rows : [];
  const conversations = rows.filter((row) => accepted.has(row.friend.id));
  const active = new Set(conversations.map(({ friend }) => friend.id));
  const term = query.trim().toLocaleLowerCase('tr-TR');
  const filtered = friends.filter((friend) => term
    ? (friend.name + ' @' + friend.handle).toLocaleLowerCase('tr-TR').includes(term) : !active.has(friend.id));
  const sections = [
    ...(!term && conversations.length ? [{ title: 'Son sohbetler', data: conversations.map(({ friend, lastMessage }) => ({
      friend,
      preview: (lastMessage.senderId === meId ? 'Sen: ' : '') + (lastMessage.photo ? 'Fotoğraf' + (lastMessage.text ? ' · ' + lastMessage.text : '') : lastMessage.text),
      time: lastMessage.createdAt,
    })) }] : []),
    ...(filtered.length ? [{ title: term ? 'Arkadaşlar' : 'Yeni sohbet', data: filtered.map((friend) => ({ friend } as InboxRow)) }] : []),
  ];
  function open(friend: SocialPerson) {
    if (!accepted.has(friend.id)) return;
    Keyboard.dismiss();
    haptics.selection();
    setThread(friend);
    slide.setValue(1);
    Animated.timing(slide, { toValue: 0, duration: 280, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }

  return <>
    <ChatWindow visible={visible} onClose={thread ? closeThread : onClose}>
      <View style={styles.inboxTop}>
        <View style={styles.inboxTitleRow}>
          <View style={styles.spread}>
            <Text accessibilityRole="header" style={styles.inboxTitle}>Mesajlar</Text>
            <Text style={styles.meta}>Arkadaşlarınla özel sohbet</Text>
          </View>
          <ChatIcon icon="close" label="Mesajları kapat" onPress={onClose} />
        </View>
        <View style={styles.search}>
          <Ionicons name="search-outline" size={21} color={accent} />
          <TextInput accessibilityLabel="Arkadaş ara" placeholder="Arkadaş ara" placeholderTextColor={muted}
            value={query} onChangeText={setQuery} autoCorrect={false} style={styles.searchInput} />
        </View>
      </View>
      {error ? <Notice text={error} onRetry={bearer ? () => setRetry((value) => value + 1) : undefined} /> : null}
      <SectionList<InboxRow> sections={sections} keyboardShouldPersistTaps="handled" style={styles.messageList}
        contentContainerStyle={styles.inboxRows} showsVerticalScrollIndicator={false} stickySectionHeadersEnabled={false}
        keyExtractor={({ friend }) => friend.id} renderItem={({ item }) => <ConversationRow {...item} onOpen={open} />}
        renderSectionHeader={({ section }) => <Text accessibilityRole="header" style={styles.groupTitle}>{section.title}</Text>}
        ListEmptyComponent={error ? undefined : <View style={styles.inboxEmpty}>
          {loading && bearer ? <ActivityIndicator color={accent} /> : <View style={styles.emptyMark}><ChatMark size={34} /></View>}
          <Text style={styles.emptyTitle}>{!bearer ? enabled ? 'Topluluk bağlantısı bekleniyor' : 'Topluluk bağlantısı kapalı'
            : term ? 'Arkadaş bulunamadı' : loading ? 'Sohbetler yükleniyor' : 'Henüz sohbet yok'}</Text>
          {!loading || !bearer ? <Text style={styles.emptyHint}>{!bearer ? 'Arkadaşlarınla sohbet etmek için topluluk bağlantısı gerekiyor.'
            : term ? 'Başka bir ad ya da kullanıcı adı dene.' : 'Kabul ettiğin arkadaşlarınla buradan sohbet başlatabilirsin.'}</Text> : null}
          {!bearer && status === 'error' && enabled ? <Pressable accessibilityRole="button" onPress={connect} style={styles.textButton}>
            <Text style={styles.link}>Yeniden bağlan</Text>
          </Pressable> : null}
        </View>}
      />
      {thread ? <Animated.View style={[StyleSheet.absoluteFill, styles.threadLayer, { transform: [{ translateX: Animated.multiply(slide, width) }] }]}>
        <ChatThreadView key={thread.id} visible={visible} friend={thread} onBack={closeThread} back="back" />
      </Animated.View> : null}
    </ChatWindow>
  </>;
}

type InboxRow = { friend: SocialPerson; preview?: string; time?: number };

function ConversationRow({ friend, preview, time, onOpen }: InboxRow & { onOpen: (friend: SocialPerson) => void }) {
  const today = time && new Date(time).toDateString() === new Date().toDateString();
  return <Pressable accessibilityRole="button" accessibilityLabel={friend.name + ' ile sohbet aç'} onPress={() => onOpen(friend)}
    style={({ pressed }) => [styles.conversation, pressed && styles.pressed]}>
    <PersonAvatar name={friend.name} avatar={friend.avatar} size={46} />
    <View style={styles.spread}>
      <Text style={styles.friendName} numberOfLines={1}>{friend.name}</Text>
      <Text numberOfLines={1} style={styles.meta}>{preview ?? '@' + friend.handle}</Text>
    </View>
    {time !== undefined ? <Text style={styles.rowTime}>{today ? timeFormat.format(time) : shortDate.format(time)}</Text> : <Ionicons name="chevron-forward" size={18} color={accent} />}
  </Pressable>;
}

const styles = StyleSheet.create({
  chatSurface: { flex: 1, backgroundColor: background },
  threadLayer: { backgroundColor: background },
  chatColumn: { flex: 1, width: '100%', maxWidth: 700, alignSelf: 'center' },
  handleBar: { alignSelf: 'center', width: 31, height: 4, borderRadius: 2, marginTop: 7, marginBottom: 7, backgroundColor: '#C6B8DA' },
  chatHeader: { minHeight: 68, paddingHorizontal: 16, paddingVertical: 7, flexDirection: 'row', alignItems: 'center', gap: 11,
    borderBottomColor: '#DDD2ED', borderBottomWidth: StyleSheet.hairlineWidth },
  spread: { flex: 1, minWidth: 0, gap: 3 },
  chatTitle: { color: ink, fontSize: 22, fontWeight: '900', letterSpacing: -0.45 },
  meta: { color: muted, fontSize: 13, lineHeight: 18 },
  iconButton: { width: 46, height: 46, borderRadius: 17, justifyContent: 'center', alignItems: 'center', backgroundColor: violet },
  lightIcon: { backgroundColor: '#FFFFFF1F' },
  messageList: { flex: 1 },
  messageContent: { flexGrow: 1, paddingHorizontal: 16, paddingVertical: 12 },
  date: { color: muted, backgroundColor: '#F0EAEF', alignSelf: 'center', borderRadius: 12, paddingHorizontal: 11, paddingVertical: 4,
    overflow: 'hidden', fontSize: 12, textAlign: 'center', fontWeight: '700', marginTop: 6, marginBottom: 11 },
  bubble: { maxWidth: '85%', paddingHorizontal: 13, paddingVertical: 8, borderRadius: 19, borderCurve: 'continuous', marginBottom: 7, gap: 4 },
  mine: { alignSelf: 'flex-end', backgroundColor: '#EDE4FF', borderBottomRightRadius: 5 },
  theirs: { alignSelf: 'flex-start', backgroundColor: '#FFFFFF', borderColor: '#ECE4E1', borderWidth: StyleSheet.hairlineWidth, borderBottomLeftRadius: 5 },
  body: { fontSize: 16, lineHeight: 22, color: ink },
  clock: { color: muted, textAlign: 'right', fontSize: 11, paddingHorizontal: 2, fontVariant: ['tabular-nums'] },
  mineClock: { color: '#635081' },
  withPhoto: { paddingHorizontal: 5, paddingVertical: 5, width: 238 },
  caption: { paddingHorizontal: 8 },
  messagePhoto: { width: '100%', minHeight: 111, justifyContent: 'center', alignItems: 'center', gap: 5,
    backgroundColor: '#E6DBF7', overflow: 'hidden', borderRadius: 15, borderCurve: 'continuous' },
  messageImage: { ...StyleSheet.absoluteFill, width: '100%', height: '100%' },
  viewer: { ...StyleSheet.absoluteFill, backgroundColor: '#1F1730' },
  viewerControls: { alignItems: 'flex-end', padding: 12 },
  viewerImage: { flex: 1, width: '100%' },
  attachmentDraft: { flexDirection: 'row', alignItems: 'center', gap: 9, marginHorizontal: 14, marginTop: 5,
    padding: 7, backgroundColor: '#F2EAFB', borderRadius: 20 },
  draftImage: { width: 53, height: 53, borderRadius: 13, backgroundColor: '#E4D7F4' },
  composer: { flexDirection: 'row', alignItems: 'flex-end', flexShrink: 0, gap: 8, paddingHorizontal: 14, paddingTop: 9, paddingBottom: 9,
    backgroundColor: '#FBF8FC', borderTopColor: '#E8DFF0', borderTopWidth: StyleSheet.hairlineWidth },
  input: { flex: 1, minHeight: 46, maxHeight: 115, paddingHorizontal: 13, paddingTop: 11, paddingBottom: 11, borderRadius: 19,
    borderWidth: StyleSheet.hairlineWidth, borderColor: '#E2D5ED', backgroundColor: '#FFFFFF', color: ink, fontSize: 16 },
  send: { width: 46, height: 46, borderRadius: 17, justifyContent: 'center', alignItems: 'center', backgroundColor: accent },
  sendDisabled: { opacity: 0.45 },
  empty: { alignItems: 'center', justifyContent: 'center', paddingVertical: 24, paddingHorizontal: 16, gap: 6 },
  emptyTitle: { fontSize: 19, color: ink, fontWeight: '900', textAlign: 'center' },
  emptyMark: { width: 64, height: 64, borderRadius: 23, backgroundColor: '#F5EEFF', alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  emptyHint: { textAlign: 'center', color: muted, fontSize: 14, lineHeight: 20 },
  notice: { marginHorizontal: 14, marginVertical: 4, backgroundColor: '#FCEBDD', paddingHorizontal: 11, minHeight: 44,
    borderRadius: 15, flexDirection: 'row', gap: 7, alignItems: 'center' },
  noticeText: { flex: 1, color: '#65412F', fontSize: 13, lineHeight: 18, paddingVertical: 7 },
  textButton: { minHeight: 44, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 5 },
  link: { color: accent, fontWeight: '800', fontSize: 13 },
  inboxTop: { gap: 14, paddingHorizontal: 16, paddingTop: 5, paddingBottom: 11 },
  inboxTitleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 9 },
  inboxTitle: { color: ink, fontSize: 37, fontWeight: '900', letterSpacing: -1.4 },
  search: { minHeight: 48, borderColor: '#E7DBF2', borderWidth: 1, borderRadius: 18, alignItems: 'center',
    backgroundColor: '#FFFFFFE8', flexDirection: 'row', gap: 9, paddingHorizontal: 12 },
  searchInput: { flex: 1, color: ink, minHeight: 44, fontSize: 16 },
  inboxRows: { paddingHorizontal: 16, paddingTop: 3, paddingBottom: 18 },
  inboxEmpty: { alignItems: 'center', justifyContent: 'center', minHeight: 190, borderRadius: 27, marginTop: 9,
    borderWidth: StyleSheet.hairlineWidth, borderColor: '#ECE1F0', backgroundColor: '#FFFFFFBE', padding: 16, gap: 5 },
  groupTitle: { color: ink, fontSize: 17, fontWeight: '900', paddingTop: 9, marginBottom: 7, paddingLeft: 2 },
  conversation: { minHeight: 72, marginBottom: 5, borderRadius: 18, borderCurve: 'continuous', borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#ECE4EF', backgroundColor: '#FFFFFF', paddingHorizontal: 11, paddingVertical: 8, alignItems: 'center', flexDirection: 'row', gap: 10 },
  friendName: { color: ink, fontSize: 16, fontWeight: '800' },
  rowTime: { color: muted, fontSize: 11, fontWeight: '600', fontVariant: ['tabular-nums'] },
  pressed: { opacity: 0.67 },
});
