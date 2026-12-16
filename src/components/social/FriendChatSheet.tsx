import { Ionicons } from '@react-native-vector-icons/ionicons';
import { randomUUID } from 'expo-crypto';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ComponentRef, PropsWithChildren, RefObject } from 'react';
import { ActivityIndicator, Alert, Animated, BackHandler, Easing, FlatList, Image, Keyboard, LayoutAnimation, Modal, Platform, SectionList, Share, StyleSheet, Text, TextInput, useWindowDimensions, View } from 'react-native';
import { Pressable } from '../Pressable';
import type { KeyboardEvent } from 'react-native';
import type { FlatListProps } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useSocial } from '../../context/SocialContext';
import { useAppForeground } from '../../services/appForeground';
import { SpringPressable, useReduceMotion } from '../motion';
import { haptics } from '../../services/haptics';
import { ApiError, apiToken } from '../../services/social/api';
import type { SocialPerson } from '../../services/social/api';
import { friendMessagePhotoMaxBytes, friendMessagePhotoMaxPixels, friendMessagePhotoMaxSide, listFriendConversations, listFriendMessages,
  loadFriendMessagePhoto, messageMaxLength, sendFriendMessage, sendTyping, setMessageHeart, setOpenChat } from '../../services/social/messages';
import type { FriendConversation, FriendMessage, FriendMessagePhotoUpload } from '../../services/social/messages';
import { ChatMark } from './ChatMark';
import { PersonAvatar } from './PeopleSheet';
import { PersonProfileBody } from './PersonProfileSheet';

import { t, tx } from '../../i18n';
const timeFormat = new Intl.DateTimeFormat('tr-TR', { hour: '2-digit', minute: '2-digit' });
const dateFormat = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' });
const shortDate = new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short' });
const retainPosition = { minIndexForVisible: 0, autoscrollToTopThreshold: 48 };
const viewability = { itemVisiblePercentThreshold: 15, minimumViewTime: 80 };
const POLL_MS = 3_000;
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
  const [typing, setTyping] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const openProfile = useCallback(() => { Keyboard.dismiss(); haptics.selection(); setProfileOpen(true); }, []);
  const closeProfile = useCallback(() => setProfileOpen(false), []);
  useEffect(() => { if (!visible) setProfileOpen(false); }, [visible]);
  const image = visible && foreground && bearer && viewer?.owner === owner ? viewer.uri : undefined;
  useEffect(() => { if (!visible || !bearer || !foreground) closePhoto(); }, [bearer, closePhoto, foreground, visible]);
  return <View style={styles.chatColumn}>
    <View style={styles.chatHeader}>
      {back === 'back' ? <ChatIcon icon="chevron-back" label={t('Mesajlara dön')} onPress={onBack} /> : null}
      {/* Kişiye dokununca profili ayrı sayfa açılmadan sohbetin içinde görünür (12 Aralık 2026). */}
      <Pressable accessibilityRole="button" accessibilityLabel={friend.name + ' profilini göster'} onPress={openProfile}
        style={({ pressed }) => [styles.headerPerson, pressed && styles.pressed]}>
        <PersonAvatar name={friend.name} avatar={friend.avatar} size={46} />
        <View style={styles.spread}>
          <Text accessibilityRole="header" style={styles.chatTitle} numberOfLines={1}>{tx(friend.name)}</Text>
          <Text style={[styles.meta, typing && styles.typingMeta]} numberOfLines={1}>{typing ? 'yazıyor…' : '@' + friend.handle + ' · profili gör'}</Text>
        </View>
      </Pressable>
      {back === 'close' ? <ChatIcon icon="close" label={t('Sohbeti kapat')} onPress={onBack} /> : null}
    </View>
    <Thread key={owner} visible={visible} friendId={friend.id} meId={me?.id} bearer={bearer} onViewPhoto={openPhoto} onRevoke={closePhoto} onTyping={setTyping} />
    <ChatProfile open={profileOpen} friend={friend} onClose={closeProfile} onBlocked={onBack} />
    {image ? <View style={styles.viewer} accessibilityViewIsModal>
      <StatusBar style="light" />
      <View style={styles.viewerControls}><ChatIcon icon="close" label={t('Fotoğrafı kapat')} onPress={closePhoto} light /></View>
      <Image accessibilityLabel={t('Sohbet fotoğrafı')} source={{ uri: image }} style={styles.viewerImage} resizeMode="contain" />
    </View> : null}
  </View>;
}

/** Sohbetin içinde sağdan kayan kişi profili (Profil sayfasıyla aynı kartlar). Geri: başlıktaki ok ya da Android geri tuşu. */
function ChatProfile({ open, friend, onClose, onBlocked }: { open: boolean; friend: SocialPerson; onClose: () => void; onBlocked: () => void }) {
  const { width } = useWindowDimensions();
  const reduce = useReduceMotion();
  const [shown, setShown] = useState(open);
  const [slide] = useState(() => new Animated.Value(open ? 0 : 1));
  useEffect(() => {
    if (open) setShown(true);
    const done = () => { if (!open) setShown(false); };
    if (reduce) { slide.setValue(open ? 0 : 1); done(); return; }
    Animated.spring(slide, { toValue: open ? 0 : 1, damping: 26, stiffness: 260, mass: 0.9, useNativeDriver: true }).start(done);
  }, [open, reduce, slide]);
  useEffect(() => {
    if (!open) return undefined;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => { onClose(); return true; });
    return () => subscription.remove();
  }, [onClose, open]);
  if (!shown) return null;
  return <Animated.View accessibilityViewIsModal={open} style={[styles.profileLayer, { transform: [{ translateX: slide.interpolate({ inputRange: [0, 1], outputRange: [0, width] }) }] }]}>
    <LinearGradient pointerEvents="none" colors={['#F5EEFF', background, '#FBF6F1']} locations={[0, 0.37, 1]} style={StyleSheet.absoluteFill} />
    <View style={styles.chatHeader}>
      <ChatIcon icon="chevron-back" label={t('Sohbete dön')} onPress={onClose} />
      <View style={styles.spread}>
        <Text accessibilityRole="header" style={styles.chatTitle} numberOfLines={1}>{t('Profil')}</Text>
        <Text style={styles.meta} numberOfLines={1}>{tx(friend.name)}</Text>
      </View>
    </View>
    <View style={styles.profileBody}>
      <PersonProfileBody person={friend} onBlocked={onBlocked} />
    </View>
  </Animated.View>;
}

/**
 * Klavye açılınca sayfanın altı klavyenin üstüne kalkar (12 Aralık 2026). KeyboardAvoidingView alt boşluk (padding)
 * veriyordu; Mesajlar'da sohbet mutlak konumlu bir katman olduğundan boşluğu görmüyor, yazma çubuğu klavyenin altında
 * kalıyordu. Burada alt KENAR BOŞLUĞU (margin) verilir: mutlak katmanlar da küçülür. Pencere kendisi küçüldüyse
 * (Android adjustResize) çakışma 0 çıkar, iki kez kaldırılmaz.
 */
export function useKeyboardLift(column: RefObject<ComponentRef<typeof View> | null>) {
  const [lift, setLift] = useState(0);
  const current = useRef(0);
  useEffect(() => {
    const apply = (next: number, event?: KeyboardEvent) => {
      if (Math.abs(next - current.current) < 1) return;
      current.current = next;
      if (Platform.OS === 'ios') LayoutAnimation.configureNext({ duration: event?.duration || 250, update: { type: LayoutAnimation.Types.keyboard } });
      setLift(next);
    };
    const show = (event: KeyboardEvent) => {
      const top = event.endCoordinates.screenY;
      column.current?.measureInWindow((_x, y, _width, height) => apply(Math.max(0, Math.round(y + height + current.current - top)), event));
    };
    const hide = (event?: KeyboardEvent) => apply(0, event);
    const subscriptions = Platform.OS === 'ios'
      ? [Keyboard.addListener('keyboardWillChangeFrame', show), Keyboard.addListener('keyboardWillHide', hide)]
      : [Keyboard.addListener('keyboardDidShow', show), Keyboard.addListener('keyboardDidHide', hide)];
    return () => subscriptions.forEach((subscription) => subscription.remove());
  }, [column]);
  return lift;
}

/** Mesajlar ayrı, tam ekran bir sayfa (11 Aralık 2026; eskiden yarım açılan kart sayfası). */
function ChatWindow({ children, visible, onClose, onDismiss }: PropsWithChildren<{
  visible: boolean; onClose: () => void; onDismiss?: () => void;
}>) {
  const column = useRef<ComponentRef<typeof View>>(null);
  const lift = useKeyboardLift(column);
  return <Modal visible={visible} animationType="slide" presentationStyle="fullScreen"
    onRequestClose={onClose} onDismiss={onDismiss}>
    <SafeAreaView style={styles.chatSurface} edges={['top', 'bottom', 'left', 'right']} accessibilityViewIsModal>
      {visible ? <StatusBar style="dark" /> : null}
      <LinearGradient pointerEvents="none" colors={['#F5EEFF', background, '#FBF6F1']} locations={[0, 0.37, 1]} style={StyleSheet.absoluteFill} />
      <View ref={column} style={[styles.chatColumn, { marginBottom: lift }]}>
        {children}
      </View>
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

/** Gönderilmeyi bekleyen mesaj: ekranda hemen görünür, sırayla gönderilir; olmazsa "Tekrar dene". */
type Outgoing = { clientId: string; text: string; photo?: PhotoDraft; createdAt: number; status: 'sending' | 'failed'; error?: string };
/** Listede bir satır: sunucudaki mesaj ya da bekleyen mesaj. */
type ChatRow = { key: string; message: FriendMessage; outgoing?: Outgoing };

const GROUP_MS = 5 * 60_000;
const sameDay = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString();
function dayLabel(time: number) {
  const now = Date.now();
  if (sameDay(time, now)) return 'Bugün';
  if (sameDay(time, now - 86_400_000)) return 'Dün';
  return dateFormat.format(time);
}
const quickStarts = ['Selam 👋', 'Nasılsın?', 'Bir yere gidelim mi? 🗺️'];

function Thread({ visible, friendId, meId, bearer, onViewPhoto, onRevoke, onTyping }: {
  visible: boolean; friendId: string; meId?: string; bearer?: string; onViewPhoto: (uri: string) => void; onRevoke: () => void;
  onTyping: (typing: boolean) => void;
}) {
  const foreground = useAppForeground();
  const reduceMotion = useReduceMotion();
  const [{ history, delivered }, setMessages] = useState(emptyMessages);
  const [outbox, setOutbox] = useState<Outgoing[]>([]);
  const [draft, setDraft] = useState('');
  const [photo, setPhoto] = useState<PhotoDraft>();
  const [picking, setPicking] = useState(false);
  const [activePhotoIds, setActivePhotoIds] = useState<ReadonlySet<string>>(() => new Set());
  const [loading, setLoading] = useState(true);
  const [more, setMore] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [failure, setFailure] = useState<string>();
  const [pickFailure, setPickFailure] = useState<string>();
  const [forbidden, setForbidden] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [friendReadAt, setFriendReadAt] = useState(0);
  const [friendTyping, setFriendTyping] = useState(false);
  const [hearts, setHearts] = useState<Record<string, string[]>>({});
  const cursor = useRef<string | undefined>(undefined);
  const revoked = useRef(false);
  const previousRequest = useRef<AbortController | undefined>(undefined);
  const outgoingRequest = useRef<AbortController | undefined>(undefined);
  const pickerRequest = useRef<object | undefined>(undefined);
  const queue = useRef<Outgoing[]>([]);
  const pumping = useRef(false);
  const needsRead = useRef(true);
  const lastTyping = useRef(0);
  const heartLock = useRef(0);
  // Sunucu mesajı bekleyen mesajın yerini alınca satır anahtarı değişmesin (yeniden canlanmasın).
  const keyOf = useRef(new Map<string, string>());
  // İlk yüklemeden sonra gelen mesajlar canlanarak girer.
  const fresh = useRef(new Set<string>());
  const loaded = useRef(false);
  const onViewableItemsChanged = useRef<NonNullable<FlatListProps<ChatRow>['onViewableItemsChanged']>>(({ viewableItems }) => {
    setActivePhotoIds(new Set(viewableItems.filter(({ item }) => item.message.photo && !item.outgoing).map(({ item }) => item.message.id)));
  }).current;

  const syncQueue = useCallback(() => setOutbox([...queue.current]), []);
  useEffect(() => { onTyping(friendTyping); }, [friendTyping, onTyping]);
  useEffect(() => {
    if (!visible || !foreground) return undefined;
    setOpenChat(friendId);
    return () => setOpenChat(undefined);
  }, [foreground, friendId, visible]);

  const revoke = useCallback((problem: unknown) => {
    revoked.current = true;
    cursor.current = undefined;
    pickerRequest.current = undefined;
    queue.current = [];
    previousRequest.current?.abort();
    outgoingRequest.current?.abort();
    setMessages(emptyMessages);
    setOutbox([]);
    setDraft('');
    setPhoto(undefined);
    setPicking(false);
    setMore(false);
    setLoading(false);
    setLoadingOlder(false);
    setPickFailure(undefined);
    setFriendTyping(false);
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
      const read = needsRead.current;
      let wait = POLL_MS;
      try {
        if (controller.signal.aborted || revoked.current) return;
        const page = await listFriendMessages(friendId, request, after ? { direction: 'after', id: after } : undefined, read);
        if (controller.signal.aborted || revoked.current) return;
        if (read) needsRead.current = false;
        if (!after) setMore(page.hasMore);
        if (page.messages.length) {
          cursor.current = page.messages.at(-1)?.id;
          if (loaded.current) for (const message of page.messages) if (!keyOf.current.has(message.id)) fresh.current.add(message.id);
          const confirmedIds = new Set(page.messages.map((message) => message.id));
          setMessages((current) => ({
            history: appendMessages(current.history, page.messages),
            delivered: current.delivered.filter((message) => !confirmedIds.has(message.id)),
          }));
          // Okunmadan gelen mesaj: hemen bir sonraki istekte okundu işaretlenir.
          if (!read && page.messages.some((message) => message.senderId !== meId)) { needsRead.current = true; wait = 250; }
          if (loaded.current && page.messages.some((message) => message.senderId !== meId)) haptics.light();
        }
        loaded.current = true;
        if (page.friendReadAt !== undefined) setFriendReadAt((value) => Math.max(value, page.friendReadAt ?? 0));
        setFriendTyping(Boolean(page.friendTyping));
        if (page.hearts && Date.now() - heartLock.current > 2_500) setHearts(page.hearts);
        if (after && page.hasMore) wait = 600;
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
      setLoadingOlder(false);
      setPicking(false);
      setPhoto(undefined);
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
    if (!visible || !bearer || revoked.current || pickerRequest.current) return;
    const request = {};
    pickerRequest.current = request;
    Keyboard.dismiss();
    setPicking(true);
    setPickFailure(undefined);
    try {
      const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], base64: true, quality: 0.38 });
      if (pickerRequest.current !== request || result.canceled || revoked.current) return;
      const selected = result.assets[0];
      if (!selected?.base64?.startsWith('/9j/')) {
        setPickFailure('Fotoğraf okunamadı. Başka bir fotoğraf seç.');
        return;
      }
      const { base64, width, height, uri } = selected;
      const size = Math.floor(base64.length * 3 / 4) - (base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0);
      if (size > friendMessagePhotoMaxBytes || Math.max(width, height) > friendMessagePhotoMaxSide || width * height > friendMessagePhotoMaxPixels) {
        setPickFailure('Bu fotoğraf çok büyük. Daha küçük bir fotoğraf seç.');
        return;
      }
      if (!(width > 0 && height > 0)) {
        setPickFailure('Fotoğraf okunamadı. Başka bir fotoğraf seç.');
        return;
      }
      setPhoto({ localUri: uri, upload: { base64, width, height, mimeType: 'image/jpeg' } });
    } catch {
      if (pickerRequest.current === request) setPickFailure('Fotoğraf seçilemedi. Tekrar dene.');
    } finally {
      if (pickerRequest.current === request) { pickerRequest.current = undefined; setPicking(false); }
    }
  }

  /** Bekleyen mesajları sırayla gönderir (aynı anda tek istek; sıra korunur). */
  async function pump() {
    if (pumping.current || !bearer) return;
    pumping.current = true;
    try {
      for (let next = queue.current.find((item) => item.status === 'sending'); next && !revoked.current;
        next = queue.current.find((item) => item.status === 'sending')) {
        const item = next;
        const controller = new AbortController();
        outgoingRequest.current = controller;
        try {
          const message = await sendFriendMessage(friendId, item.text, item.clientId, { bearer, signal: controller.signal }, item.photo?.upload);
          if (controller.signal.aborted || revoked.current) return;
          keyOf.current.set(message.id, item.clientId);
          queue.current = queue.current.filter((entry) => entry !== item);
          setMessages((current) => current.history.some((entry) => entry.id === message.id)
            ? current : { ...current, delivered: appendMessages(current.delivered, [message]) });
          syncQueue();
        } catch (problem) {
          if (controller.signal.aborted || revoked.current) return;
          if (endsAccess(problem)) { revoke(problem); return; }
          const error = item.photo && problem instanceof ApiError && problem.status === 404
            ? 'Fotoğraf gönderimi bu sunucuda henüz kullanılamıyor.' : messageError(problem, 'Gönderilemedi.');
          queue.current = queue.current.map((entry) => entry === item ? { ...entry, status: 'failed', error } : entry);
          syncQueue();
          haptics.error();
        } finally {
          if (outgoingRequest.current === controller) outgoingRequest.current = undefined;
        }
      }
    } finally {
      pumping.current = false;
    }
  }

  function enqueue(text: string, attachment?: PhotoDraft) {
    if (!bearer || revoked.current || (!text && !attachment) || text.length > messageMaxLength) return;
    const item: Outgoing = { clientId: randomUUID(), text, photo: attachment, createdAt: Date.now(), status: 'sending' };
    fresh.current.add(item.clientId);
    queue.current = [...queue.current, item];
    syncQueue();
    haptics.selection();
    lastTyping.current = 0;
    void pump();
  }
  function send() {
    if (pickerRequest.current) return;
    enqueue(draft.trim(), photo);
    setDraft('');
    setPhoto(undefined);
    setPickFailure(undefined);
  }
  function retry(item: Outgoing) {
    queue.current = queue.current.map((entry) => entry.clientId === item.clientId ? { ...entry, status: 'sending', error: undefined } : entry);
    syncQueue();
    void pump();
  }
  function discard(item: Outgoing) {
    queue.current = queue.current.filter((entry) => entry.clientId !== item.clientId);
    syncQueue();
  }
  function typed(value: string) {
    setDraft(value);
    const now = Date.now();
    if (bearer && value.trim() && now - lastTyping.current > 4_000) { lastTyping.current = now; void sendTyping(friendId, bearer); }
  }
  const toggleHeart = useCallback((message: FriendMessage) => {
    if (!bearer || !meId) return;
    const on = !(hearts[message.id] ?? []).includes(meId);
    heartLock.current = Date.now();
    setHearts((current) => {
      const list = (current[message.id] ?? []).filter((id) => id !== meId);
      return { ...current, [message.id]: on ? [...list, meId] : list };
    });
    if (on) haptics.light(); else haptics.selection();
    void setMessageHeart(friendId, message.id, on, bearer).catch(() => { heartLock.current = 0; });
  }, [bearer, friendId, hearts, meId]);

  const rows = useMemo<ChatRow[]>(() => {
    const sent = appendMessages(history, delivered).map((message) => ({ key: keyOf.current.get(message.id) ?? message.id, message }));
    const waiting = outbox.map((item) => ({ key: item.clientId, outgoing: item, message: {
      id: 'local-' + item.clientId, senderId: meId ?? '', text: item.text, createdAt: item.createdAt,
      photo: item.photo ? { width: item.photo.upload.width, height: item.photo.upload.height } : undefined,
    } }));
    return [...sent, ...waiting].reverse();
  }, [delivered, history, meId, outbox]);
  // "Görüldü / Gönderildi" yalnız en yeni (gönderilmiş) mesajımın altında.
  const lastMine = rows.find((row) => !row.outgoing && row.message.senderId === meId)?.message.id;
  const ready = Boolean(meId && bearer && !forbidden);
  const canCompose = ready && !loading && !picking && (!failure || rows.length > 0);
  const canSend = canCompose && Boolean(draft.trim() || photo);
  const reload = () => {
    revoked.current = false;
    setForbidden(false);
    setFailure(undefined);
    setLoading(!rows.length);
    setRefresh((value) => value + 1);
  };

  return <>
    <FlatList data={ready ? rows : []} inverted keyExtractor={(row) => row.key}
      style={styles.messageList} contentContainerStyle={styles.messageContent}
      maintainVisibleContentPosition={retainPosition} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      viewabilityConfig={viewability} onViewableItemsChanged={onViewableItemsChanged} windowSize={7} initialNumToRender={12} maxToRenderPerBatch={8}
      ListHeaderComponent={ready && friendTyping ? <TypingBubble reduceMotion={reduceMotion} /> : undefined}
      renderItem={({ item, index }) => {
        const { message } = item;
        const older = rows[index + 1]?.message;
        const newer = rows[index - 1]?.message;
        const joinsOlder = Boolean(older && older.senderId === message.senderId && sameDay(older.createdAt, message.createdAt) && message.createdAt - older.createdAt < GROUP_MS);
        const joinsNewer = Boolean(newer && newer.senderId === message.senderId && sameDay(newer.createdAt, message.createdAt) && newer.createdAt - message.createdAt < GROUP_MS);
        const mine = message.senderId === meId;
        const status = item.outgoing ? item.outgoing.status
          : mine && message.id === lastMine ? (friendReadAt >= message.createdAt ? 'seen' : 'sent') : undefined;
        return <MessageBubble message={message} mine={mine} dayLabel={!older || !sameDay(older.createdAt, message.createdAt) ? dayLabel(message.createdAt) : undefined}
          joinsOlder={joinsOlder} joinsNewer={joinsNewer} status={status} error={item.outgoing?.error}
          localPhoto={item.outgoing?.photo?.localUri} hearts={hearts[message.id]} meId={meId}
          animate={!reduceMotion && fresh.current.has(item.key)} onShown={() => fresh.current.delete(item.key)}
          friendId={friendId} bearer={!item.outgoing && visible && foreground && activePhotoIds.has(message.id) ? bearer : undefined}
          onOpen={onViewPhoto} onRevoke={revoke}
          onHeart={item.outgoing ? undefined : toggleHeart}
          onRetry={item.outgoing?.status === 'failed' ? () => retry(item.outgoing as Outgoing) : undefined}
          onDiscard={item.outgoing?.status === 'failed' ? () => discard(item.outgoing as Outgoing) : undefined} />;
      }}
      ListFooterComponent={ready && more ? <Pressable accessibilityRole="button" onPress={() => { void loadEarlier(); }} disabled={loadingOlder} style={styles.textButton}>
        {loadingOlder ? <ActivityIndicator color={accent} /> : <Text style={styles.link}>{t('Önceki mesajlar')}</Text>}
      </Pressable> : undefined}
      ListEmptyComponent={<View style={styles.empty}>
        {loading && ready ? <ActivityIndicator color={accent} /> : <View style={styles.emptyMark}><ChatMark size={33} /></View>}
        <Text style={styles.emptyTitle}>{forbidden ? 'Sohbet açılamadı' : !ready ? 'Oturum bekleniyor' : loading ? 'Mesajlar yükleniyor' : failure ? 'Mesajlar açılamadı' : 'Henüz mesaj yok'}</Text>
        {!failure && ready && !loading ? <>
          <Text style={styles.emptyHint}>{t('İlk mesajı sen gönder. Çift dokunarak mesaja kalp bırakabilirsin.')}</Text>
          <View style={styles.quickRow}>
            {quickStarts.map((text) => <SpringPressable key={text} accessibilityRole="button" accessibilityLabel={text + ' gönder'}
              onPress={() => enqueue(text)} style={styles.quickChip}>
              <Text style={styles.quickText}>{tx(text)}</Text>
            </SpringPressable>)}
          </View>
        </> : null}
      </View>}
    />
    {failure ? <Notice text={failure} onRetry={bearer ? reload : undefined} /> : null}
    {pickFailure ? <Notice text={pickFailure} /> : null}
    {photo ? <View style={styles.attachmentDraft}>
      <Image source={{ uri: photo.localUri }} resizeMode="cover" style={styles.draftImage} accessibilityLabel={t('Gönderilecek fotoğraf')} />
      <View style={styles.spread}>
        <Text style={styles.friendName}>{t('Fotoğraf hazır')}</Text>
        <Text style={styles.meta}>{t('İstersen bir açıklama yaz.')}</Text>
      </View>
      <ChatIcon icon="close" label={t('Fotoğrafı kaldır')} disabled={picking} onPress={() => { setPhoto(undefined); setPickFailure(undefined); }} />
    </View> : null}
    <View style={styles.composer}>
      {picking ? <View style={styles.iconButton}><ActivityIndicator color={accent} accessibilityLabel={t('Fotoğraf seçiliyor')} /></View>
        : <ChatIcon icon="image-outline" label={t('Galeriden fotoğraf ekle')} onPress={() => { void pickPhoto(); }} disabled={!canCompose} />}
      <TextInput accessibilityLabel={photo ? 'Fotoğraf açıklaması' : 'Mesaj'} placeholder={photo ? 'Açıklama yaz' : 'Mesaj yaz'} placeholderTextColor={muted}
        multiline maxLength={messageMaxLength} value={draft} editable={ready} onChangeText={typed}
        style={styles.input} />
      <SendButton enabled={canSend} onPress={send} />
    </View>
  </>;
}

/** Gönder düğmesi: yazınca yaylanarak belirginleşir. */
function SendButton({ enabled, onPress }: { enabled: boolean; onPress: () => void }) {
  const [scale] = useState(() => new Animated.Value(enabled ? 1 : 0.82));
  useEffect(() => {
    Animated.spring(scale, { toValue: enabled ? 1 : 0.82, damping: 13, stiffness: 320, mass: 0.6, useNativeDriver: true }).start();
  }, [enabled, scale]);
  return <Animated.View style={{ transform: [{ scale }] }}>
    <Pressable accessibilityRole="button" accessibilityLabel={t('Mesajı gönder')} accessibilityState={{ disabled: !enabled }} disabled={!enabled}
      onPress={onPress} style={({ pressed }) => [styles.send, !enabled && styles.sendDisabled, pressed && styles.pressed]}>
      <Ionicons name="arrow-up" size={24} color="#FFFFFF" />
    </Pressable>
  </Animated.View>;
}

/** "Yazıyor…": üç nokta sırayla zıplar. */
function TypingBubble({ reduceMotion }: { reduceMotion: boolean }) {
  const [dots] = useState(() => [0, 1, 2].map(() => new Animated.Value(0)));
  const [enter] = useState(() => new Animated.Value(reduceMotion ? 1 : 0));
  useEffect(() => {
    Animated.spring(enter, { toValue: 1, damping: 16, stiffness: 260, useNativeDriver: true }).start();
    if (reduceMotion) return undefined;
    const loop = Animated.loop(Animated.stagger(140, dots.map((dot) => Animated.sequence([
      Animated.timing(dot, { toValue: 1, duration: 260, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.timing(dot, { toValue: 0, duration: 260, easing: Easing.in(Easing.quad), useNativeDriver: true }),
    ]))));
    loop.start();
    return () => loop.stop();
  }, [dots, enter, reduceMotion]);
  return <Animated.View accessibilityLabel={t('Yazıyor')} accessibilityLiveRegion="polite"
    style={[styles.bubble, styles.theirs, styles.typing, { opacity: enter, transform: [{ scale: enter.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }) }] }]}>
    {dots.map((dot, index) => <Animated.View key={index} style={[styles.typingDot, {
      opacity: dot.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1] }),
      transform: [{ translateY: dot.interpolate({ inputRange: [0, 1], outputRange: [0, -4] }) }],
    }]} />)}
  </Animated.View>;
}

function MessageBubble({ message, mine, dayLabel: day, joinsOlder, joinsNewer, status, error, localPhoto, hearts, meId, animate, onShown,
  bearer, friendId, onOpen, onRevoke, onHeart, onRetry, onDiscard }: {
  message: FriendMessage; mine: boolean; dayLabel?: string; joinsOlder: boolean; joinsNewer: boolean;
  status?: 'sending' | 'failed' | 'sent' | 'seen'; error?: string; localPhoto?: string; hearts?: string[]; meId?: string;
  animate: boolean; onShown: () => void; bearer?: string; friendId: string;
  onOpen: (uri: string) => void; onRevoke: (problem: unknown) => void; onHeart?: (message: FriendMessage) => void;
  onRetry?: () => void; onDiscard?: () => void;
}) {
  const [enter] = useState(() => new Animated.Value(animate ? 0 : 1));
  useEffect(() => {
    if (!animate) return;
    Animated.spring(enter, { toValue: 1, damping: 15, stiffness: 240, mass: 0.7, useNativeDriver: true }).start(onShown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const lastTap = useRef(0);
  const heartCount = hearts?.length ?? 0;
  const heartedByMe = Boolean(meId && hearts?.includes(meId));
  function tap() {
    if (onRetry) { onRetry(); return; }
    const now = Date.now();
    if (onHeart && now - lastTap.current < 300) { lastTap.current = 0; onHeart(message); return; }
    lastTap.current = now;
  }
  function menu() {
    haptics.medium();
    if (onRetry) {
      Alert.alert(t('Mesaj gönderilemedi'), error, [
        { text: 'Tekrar gönder', onPress: onRetry },
        { text: 'Sil', style: 'destructive', onPress: onDiscard },
        { text: 'Vazgeç', style: 'cancel' },
      ]);
      return;
    }
    Alert.alert(message.text ? message.text.slice(0, 80) : 'Fotoğraf', undefined, [
      ...(onHeart ? [{ text: heartedByMe ? 'Kalbi kaldır' : 'Kalp bırak ❤️', onPress: () => onHeart(message) }] : []),
      ...(message.text ? [{ text: 'Paylaş', onPress: () => { void Share.share({ message: message.text }); } }] : []),
      { text: 'Vazgeç', style: 'cancel' as const },
    ]);
  }
  const statusText = status === 'sending' ? 'Gönderiliyor…' : status === 'failed' ? 'Gönderilmedi · Tekrar dene'
    : status === 'seen' ? 'Görüldü' : status === 'sent' ? 'Gönderildi' : undefined;
  return <View>
    {day ? <Text style={styles.date}>{tx(day)}</Text> : null}
    <Animated.View style={[mine ? styles.mineRow : styles.theirsRow, joinsNewer ? styles.grouped : styles.groupEnd, heartCount > 0 && styles.heartSpace, {
      opacity: enter,
      transform: [
        { translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) },
        { scale: enter.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] }) },
      ],
    }]}>
      <Pressable onPress={tap} onLongPress={menu} delayLongPress={320} accessibilityHint={onHeart ? 'Çift dokun: kalp bırak. Basılı tut: seçenekler.' : undefined}
        style={[styles.bubble, mine ? styles.mine : styles.theirs, Boolean(message.photo) && styles.withPhoto,
          joinsOlder && (mine ? styles.mineJoinTop : styles.theirsJoinTop), joinsNewer && (mine ? styles.mineJoinBottom : styles.theirsJoinBottom),
          status === 'sending' && styles.pending, status === 'failed' && styles.failed]}>
        {localPhoto ? <View style={[styles.messagePhoto, { aspectRatio: Math.max(0.82, Math.min(1.7, (message.photo?.width ?? 1) / (message.photo?.height ?? 1))) }]}>
          <Image accessible={false} source={{ uri: localPhoto }} style={styles.messageImage} resizeMode="cover" fadeDuration={0} />
        </View> : message.photo ? <PrivatePhoto {...message.photo} friendId={friendId} messageId={message.id} bearer={bearer}
          onOpen={onOpen} onRevoke={onRevoke} /> : null}
        {message.text ? <Text style={[styles.body, mine && styles.mineBody, Boolean(message.photo) && styles.caption]}>{tx(message.text)}</Text> : null}
        {!joinsNewer ? <Text style={[styles.clock, mine && styles.mineClock]}>{timeFormat.format(message.createdAt)}</Text> : null}
        {heartCount ? <HeartBadge count={heartCount} mine={mine} /> : null}
      </Pressable>
    </Animated.View>
    {statusText ? <Text style={[styles.status, status === 'failed' && styles.statusFailed, status === 'seen' && styles.statusSeen]}
      onPress={onRetry} accessibilityRole={onRetry ? 'button' : undefined}>{tx(statusText)}</Text> : null}
  </View>;
}

/** Baloncuğun köşesindeki kalp: belirirken yaylanır. */
function HeartBadge({ count, mine }: { count: number; mine: boolean }) {
  const [pop] = useState(() => new Animated.Value(0));
  useEffect(() => {
    pop.setValue(0);
    Animated.spring(pop, { toValue: 1, damping: 9, stiffness: 300, mass: 0.6, useNativeDriver: true }).start();
  }, [count, pop]);
  return <Animated.View accessibilityLabel={count + ' kalp'} style={[styles.heart, mine ? styles.heartMine : styles.heartTheirs, { transform: [{ scale: pop }] }]}>
    <Ionicons name="heart" size={13} color="#E5484D" />
    {count > 1 ? <Text style={styles.heartCount}>{tx(count)}</Text> : null}
  </Animated.View>;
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
        {displayed?.error ? <Text style={styles.link}>{t('Tekrar yükle')}</Text> : null}</>}
  </Pressable>;
}

function Notice({ text, onRetry }: { text: string; onRetry?: () => void }) {
  return <View style={styles.notice} accessibilityLiveRegion="polite">
    <Text style={styles.noticeText}>{tx(text)}</Text>
    {onRetry ? <Pressable accessibilityRole="button" onPress={onRetry} style={styles.textButton}><Text style={styles.link}>{t('Tekrar dene')}</Text></Pressable> : null}
  </View>;
}

export function FriendInboxSheet({ visible, onClose, openChat }: { visible: boolean; onClose: () => void; openChat?: { id: string; request: number } }) {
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
    ...(!term && conversations.length ? [{ title: 'Son sohbetler', data: conversations.map(({ friend, lastMessage, unread }) => ({
      friend, unread,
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

  // Bildirimden gelen istek: arkadaş listesi hazır olunca sohbet açılır (her istek bir kez).
  const handledChat = useRef(0);
  useEffect(() => {
    if (!visible || !openChat || handledChat.current === openChat.request) return;
    const friend = friends.find((item) => item.id === openChat.id);
    if (!friend) return;
    handledChat.current = openChat.request;
    open(friend);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [friends, openChat, visible]);

  return <>
    <ChatWindow visible={visible} onClose={thread ? closeThread : onClose}>
      <View style={styles.inboxTop}>
        <View style={styles.inboxTitleRow}>
          <View style={styles.spread}>
            <Text accessibilityRole="header" style={styles.inboxTitle}>{t('Mesajlar')}</Text>
            <Text style={styles.meta}>{t('Arkadaşlarınla özel sohbet')}</Text>
          </View>
          <ChatIcon icon="close" label={t('Mesajları kapat')} onPress={onClose} />
        </View>
        <View style={styles.search}>
          <Ionicons name="search-outline" size={21} color={accent} />
          <TextInput accessibilityLabel={t('Arkadaş ara')} placeholder={t('Arkadaş ara')} placeholderTextColor={muted}
            value={query} onChangeText={setQuery} autoCorrect={false} style={styles.searchInput} />
        </View>
      </View>
      {error ? <Notice text={error} onRetry={bearer ? () => setRetry((value) => value + 1) : undefined} /> : null}
      <SectionList<InboxRow> sections={sections} keyboardShouldPersistTaps="handled" style={styles.messageList}
        contentContainerStyle={styles.inboxRows} showsVerticalScrollIndicator={false} stickySectionHeadersEnabled={false}
        keyExtractor={({ friend }) => friend.id} renderItem={({ item }) => <ConversationRow {...item} onOpen={open} />}
        renderSectionHeader={({ section }) => <Text accessibilityRole="header" style={styles.groupTitle}>{tx(section.title)}</Text>}
        ListEmptyComponent={error ? undefined : <View style={styles.inboxEmpty}>
          {loading && bearer ? <ActivityIndicator color={accent} /> : <View style={styles.emptyMark}><ChatMark size={34} /></View>}
          <Text style={styles.emptyTitle}>{!bearer ? enabled ? 'Topluluk bağlantısı bekleniyor' : 'Topluluk bağlantısı kapalı'
            : term ? 'Arkadaş bulunamadı' : loading ? 'Sohbetler yükleniyor' : 'Henüz sohbet yok'}</Text>
          {!loading || !bearer ? <Text style={styles.emptyHint}>{!bearer ? 'Arkadaşlarınla sohbet etmek için topluluk bağlantısı gerekiyor.'
            : term ? 'Başka bir ad ya da kullanıcı adı dene.' : 'Kabul ettiğin arkadaşlarınla buradan sohbet başlatabilirsin.'}</Text> : null}
          {!bearer && status === 'error' && enabled ? <Pressable accessibilityRole="button" onPress={connect} style={styles.textButton}>
            <Text style={styles.link}>{t('Yeniden bağlan')}</Text>
          </Pressable> : null}
        </View>}
      />
      {thread ? <Animated.View style={[StyleSheet.absoluteFill, styles.threadLayer, { transform: [{ translateX: Animated.multiply(slide, width) }] }]}>
        <ChatThreadView key={thread.id} visible={visible} friend={thread} onBack={closeThread} back="back" />
      </Animated.View> : null}
    </ChatWindow>
  </>;
}

type InboxRow = { friend: SocialPerson; preview?: string; time?: number; unread?: number };

function ConversationRow({ friend, preview, time, unread, onOpen }: InboxRow & { onOpen: (friend: SocialPerson) => void }) {
  const today = time && new Date(time).toDateString() === new Date().toDateString();
  return <SpringPressable accessibilityRole="button" accessibilityLabel={friend.name + ' ile sohbet aç' + (unread ? ', ' + unread + ' okunmamış' : '')} onPress={() => onOpen(friend)}
    scaleTo={0.97} style={[styles.conversation, Boolean(unread) && styles.unreadRow]}>
    <PersonAvatar name={friend.name} avatar={friend.avatar} size={46} />
    <View style={styles.spread}>
      <Text style={styles.friendName} numberOfLines={1}>{tx(friend.name)}</Text>
      <Text numberOfLines={1} style={[styles.meta, Boolean(unread) && styles.unreadPreview]}>{preview ?? '@' + friend.handle}</Text>
    </View>
    {time !== undefined ? <View style={styles.rowEnd}>
      <Text style={[styles.rowTime, Boolean(unread) && styles.unreadTime]}>{today ? timeFormat.format(time) : shortDate.format(time)}</Text>
      {unread ? <View style={styles.unreadBadge}><Text style={styles.unreadText}>{unread > 9 ? '9+' : unread}</Text></View> : null}
    </View> : <Ionicons name="chevron-forward" size={18} color={accent} />}
  </SpringPressable>;
}

const styles = StyleSheet.create({
  chatSurface: { flex: 1, backgroundColor: background },
  threadLayer: { backgroundColor: background },
  chatColumn: { flex: 1, width: '100%', maxWidth: 700, alignSelf: 'center' },
  handleBar: { alignSelf: 'center', width: 31, height: 4, borderRadius: 2, marginTop: 7, marginBottom: 7, backgroundColor: '#C6B8DA' },
  chatHeader: { minHeight: 68, paddingHorizontal: 16, paddingVertical: 7, flexDirection: 'row', alignItems: 'center', gap: 11,
    borderBottomColor: '#DDD2ED', borderBottomWidth: StyleSheet.hairlineWidth },
  spread: { flex: 1, minWidth: 0, gap: 3 },
  headerPerson: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 11 },
  profileLayer: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: background, zIndex: 5 },
  profileBody: { flex: 1, paddingHorizontal: 20, paddingTop: 14 },
  chatTitle: { color: ink, fontSize: 22, fontWeight: '900', letterSpacing: -0.45 },
  meta: { color: muted, fontSize: 13, lineHeight: 18 },
  iconButton: { width: 46, height: 46, borderRadius: 17, justifyContent: 'center', alignItems: 'center', backgroundColor: violet },
  lightIcon: { backgroundColor: '#FFFFFF1F' },
  messageList: { flex: 1 },
  messageContent: { flexGrow: 1, paddingHorizontal: 16, paddingVertical: 12 },
  date: { color: muted, backgroundColor: '#F0EAEF', alignSelf: 'center', borderRadius: 12, paddingHorizontal: 11, paddingVertical: 4,
    overflow: 'hidden', fontSize: 12, textAlign: 'center', fontWeight: '700', marginTop: 6, marginBottom: 11 },
  bubble: { maxWidth: '82%', paddingHorizontal: 13, paddingVertical: 8, borderRadius: 20, borderCurve: 'continuous', gap: 3 },
  mineRow: { alignItems: 'flex-end' },
  theirsRow: { alignItems: 'flex-start' },
  grouped: { marginBottom: 2 },
  groupEnd: { marginBottom: 10 },
  mine: { backgroundColor: accent, borderBottomRightRadius: 6 },
  theirs: { backgroundColor: '#FFFFFF', borderColor: '#ECE4E1', borderWidth: StyleSheet.hairlineWidth, borderBottomLeftRadius: 6 },
  mineJoinTop: { borderTopRightRadius: 7 },
  mineJoinBottom: { borderBottomRightRadius: 7 },
  theirsJoinTop: { borderTopLeftRadius: 7 },
  theirsJoinBottom: { borderBottomLeftRadius: 7 },
  pending: { opacity: 0.7 },
  failed: { backgroundColor: '#B8433C' },
  body: { fontSize: 16, lineHeight: 22, color: ink },
  mineBody: { color: '#FFFFFF' },
  clock: { color: muted, textAlign: 'right', fontSize: 11, paddingHorizontal: 2, fontVariant: ['tabular-nums'] },
  mineClock: { color: '#FFFFFFB8' },
  status: { color: muted, fontSize: 11, fontWeight: '700', textAlign: 'right', marginTop: -6, marginBottom: 10, paddingRight: 4 },
  statusSeen: { color: accent },
  statusFailed: { color: '#B8433C' },
  heart: { position: 'absolute', bottom: -10, flexDirection: 'row', alignItems: 'center', gap: 2, minWidth: 22, height: 20, paddingHorizontal: 4,
    justifyContent: 'center', borderRadius: 10, backgroundColor: '#FFFFFF', borderWidth: StyleSheet.hairlineWidth, borderColor: '#E7DBE2' },
  heartSpace: { marginBottom: 15 },
  heartMine: { left: -6 },
  heartTheirs: { right: -6 },
  heartCount: { color: ink, fontSize: 11, fontWeight: '800' },
  typing: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', paddingVertical: 14, paddingHorizontal: 15, marginBottom: 10 },
  typingDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#8D82A0' },
  typingMeta: { color: accent, fontWeight: '700' },
  quickRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 12 },
  quickChip: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 18, borderCurve: 'continuous', backgroundColor: '#FFFFFF',
    borderWidth: 1, borderColor: '#E7DBF2' },
  quickText: { color: accent, fontWeight: '700', fontSize: 14 },
  withPhoto: { paddingHorizontal: 5, paddingVertical: 5, width: 238 },
  caption: { paddingHorizontal: 8 },
  messagePhoto: { width: '100%', minHeight: 111, justifyContent: 'center', alignItems: 'center', gap: 5,
    backgroundColor: '#E6DBF7', overflow: 'hidden', borderRadius: 15, borderCurve: 'continuous' },
  messageImage: { ...StyleSheet.absoluteFill },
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
  rowEnd: { alignItems: 'flex-end', gap: 5 },
  unreadRow: { borderColor: '#D9C9F5', backgroundColor: '#FBF8FF' },
  unreadPreview: { color: ink, fontWeight: '700' },
  unreadTime: { color: accent, fontWeight: '800' },
  unreadBadge: { minWidth: 21, height: 21, borderRadius: 11, paddingHorizontal: 6, backgroundColor: accent, alignItems: 'center', justifyContent: 'center' },
  unreadText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800', fontVariant: ['tabular-nums'] },
  pressed: { opacity: 0.67 },
});
