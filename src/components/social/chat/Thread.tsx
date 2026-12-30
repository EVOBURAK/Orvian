import { Ionicons } from '@react-native-vector-icons/ionicons';
import { useNavigation } from '@react-navigation/native';
import type { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import { randomUUID } from 'expo-crypto';
import { File } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import * as Sharing from 'expo-sharing';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ComponentRef } from 'react';
import { ActivityIndicator, Clipboard, FlatList, Image, Keyboard, Linking, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { useDiscovery } from '../../../context/DiscoveryContext';
import { getPlaceCoordinates } from '../../../data/places';
import type { Place } from '../../../data/places';
import { t } from '../../../i18n';
import { clock, longDate, shortDate } from '../../../i18n/dates';
import type { IconName } from '../../../icons';
import type { RootTabParamList } from '../../../navigation/types';
import { Alert } from '../../../services/appAlert';
import { useAppForeground } from '../../../services/appForeground';
import { getLocationInTurkey } from '../../../services/currentLocation';
import { haptics } from '../../../services/haptics';
import { openOrvianLink, parseOrvianLink } from '../../../services/incomingLinks';
import { shrinkPhoto } from '../../../services/media/photos';
import { placeLink } from '../../../services/shareLinks';
import type { SocialPerson } from '../../../services/social/api';
import { chatLevel, editWindowMs, friendMessagePhotoMaxBytes, friendMessagePhotoMaxPixels, friendMessagePhotoMaxSide, friendMessageVoiceSource, loadChatPhoto, messageMaxLength,
  mutedForever, reactions, saveChatPrefs, searchFriendMessages, sendTyping, setOpenChat } from '../../../services/social/messages';
import type { FoundMessage, FriendMessage, MessageQuote } from '../../../services/social/messages';
import { stopVoice, voiceFile } from '../../../services/social/voice';
import type { VoiceTrack } from '../../../services/social/voice';
import { useExternalLink } from '../../ExternalLinkDialog';
import { SpringPressable, useReduceMotion } from '../../motion';
import { Pressable } from '../../Pressable';
import { SearchResultRow, SearchSheet } from '../../SearchSheet';
import { TravelMaterial } from '../../TravelUI';
import { useKeepMounted } from '../../useKeepMounted';
import { ChatMark } from '../ChatMark';
import { useBackLayer } from './back';
import { ChatHeader, ChatSearchBar, THREAD_TOP } from './ChatHeader';
import { chat as colors, Notice, parts, TypingBubble } from './ChatParts';
import { Composer } from './Composer';
import { ForwardSheet } from './ForwardSheet';
import { MessageBubble, messageSummary } from './MessageBubble';
import type { BubbleActions, BubbleItem, BubbleStatus } from './MessageBubble';
import { draftOf, flushDrafts, saveDraft } from './memory';
import { MessageMenu } from './MessageMenu';
import type { MenuAction } from './MessageMenu';
import { discardWaiting, enqueue, retryWaiting, useWaiting, waitingFile } from './outbox';
import type { NewMessage, Waiting } from './outbox';
import { PhotoViewer } from './PhotoViewer';
import { HEART, messageError, useChat } from './useChat';
import { JellyGlyph } from '../../JellyIcon';

const retainPosition = { minIndexForVisible: 0, autoscrollToTopThreshold: 48 };
const MAX_PHOTOS = 10;
const GROUP_MS = 5 * 60_000;
const quickStarts = ['Selam 👋', 'Nasılsın?', 'Bir yere gidelim mi? 🗺️'];
type PhotoDraft = { uri: string; width: number; height: number };
/** Listede bir satır: tek mesaj ya da art arda gelen fotoğraflar. */
type ChatRow = BubbleItem & { key: string; album?: BubbleItem[]; mine: boolean; day?: string; unread: boolean; joinsOlder: boolean; joinsNewer: boolean; status?: BubbleStatus };
type OpenMenu = { key: number; preview: string; actions: MenuAction[]; message?: FriendMessage };

const sameDay = (a: number, b: number) => Math.abs(a - b) < 86_400_000 && new Date(a).getDate() === new Date(b).getDate();
function dayLabel(time: number) {
  const now = Date.now();
  if (sameDay(time, now)) return t('Bugün');
  if (sameDay(time, now - 86_400_000)) return t('Dün');
  return longDate(new Date(time), true);
}
const joins = (a: FriendMessage, b: FriendMessage) => a.senderId === b.senderId && b.createdAt - a.createdAt < GROUP_MS && sameDay(a.createdAt, b.createdAt);
const quoteOf = (message: FriendMessage): MessageQuote => ({ id: message.id, senderId: message.senderId, text: message.text.slice(0, 140),
  photo: Boolean(message.photo), voiceMs: message.voice?.ms, unsent: message.unsent });

/** Bekleyen mesajın balonda çizilen hâli; durum değişmedikçe aynı nesne döner. */
const drawn = new WeakMap<Waiting, FriendMessage>();
function messageOf(item: Waiting, meId: string) {
  let message = drawn.get(item);
  if (!message) {
    message = { id: 'local-' + item.clientId, senderId: meId, text: item.text, createdAt: item.createdAt, replyTo: item.quote, story: item.story,
      photo: item.photo && { width: item.photo.width, height: item.photo.height }, voice: item.voice && { ms: item.voice.ms, wave: item.voice.wave } };
    drawn.set(item, message);
  }
  return message;
}
const inAlbum = ({ message, waiting }: BubbleItem) => Boolean(message.photo) && !message.text && !message.replyTo && !message.unsent && waiting?.status !== 'failed';

function buildRows(messages: FriendMessage[], waiting: Waiting[], { meId, readAt, unreadFrom, keyOf, albums }: {
  meId?: string; readAt: number; unreadFrom?: string; keyOf: Map<string, string>; albums: Map<string, BubbleItem[]>;
}): ChatRow[] {
  if (!meId) return [];
  const items: BubbleItem[] = [...messages.map((message) => ({ message })), ...waiting.map((item) => ({ message: messageOf(item, meId), waiting: item }))];
  const groups: BubbleItem[][] = [];
  for (let index = 0; index < items.length;) {
    let end = index + 1;
    if (inAlbum(items[index])) while (end < items.length && inAlbum(items[end]) && joins(items[end - 1].message, items[end].message) && items[end].message.id !== unreadFrom) end += 1;
    if (end - index < 3) end = index + 1;
    groups.push(items.slice(index, end));
    index = end;
  }
  const statusOf = ({ message, waiting: item }: BubbleItem): BubbleStatus => item ? item.status : readAt >= message.createdAt ? 'seen' : 'sent';
  return groups.map((group, index) => {
    const [first] = group;
    const last = group[group.length - 1];
    const older = groups[index - 1]?.at(-1)?.message;
    const newer = groups[index + 1]?.[0].message;
    const key = first.waiting?.clientId ?? keyOf.get(first.message.id) ?? first.message.id;
    const mine = first.message.senderId === meId;
    let album = group.length > 1 ? group : undefined;
    if (album) {
      const known = albums.get(key);
      if (known?.length === album.length && known.every((item, at) => item.message === album![at].message && item.waiting === album![at].waiting)) album = known;
      else albums.set(key, album);
    }
    return { key, message: first.message, waiting: album ? undefined : first.waiting, album, mine,
      day: !older || !sameDay(older.createdAt, first.message.createdAt) ? dayLabel(first.message.createdAt) : undefined,
      unread: first.message.id === unreadFrom, joinsOlder: Boolean(older && joins(older, first.message)), joinsNewer: Boolean(newer && joins(last.message, newer)),
      status: mine && !first.message.unsent ? statusOf(last) : undefined };
  }).reverse();
}

function isJpeg(uri: string) {
  const file = new File(uri).open();
  try { const [a, b] = file.readBytesSync(2); return a === 0xFF && b === 0xD8; } finally { file.close(); }
}

export function Thread({ visible, friend, back, startAt, onBack, onLeave, onProfile, onReport, meId, bearer }: {
  visible: boolean; friend: SocialPerson; meId?: string; bearer?: string; back: 'back' | 'close'; /** Aramadan gelindiyse açılınca gidilecek mesaj. */ startAt?: string;
  onBack: () => void; onLeave: () => void; onProfile: () => void; onReport: (message: FriendMessage) => void;
}) {
  const friendId = friend.id;
  const foreground = useAppForeground();
  const reduceMotion = useReduceMotion();
  const navigation = useNavigation<BottomTabNavigationProp<RootTabParamList>>();
  const openExternal = useExternalLink();
  const { region, catalogPlaces, savedPlaceIds } = useDiscovery();
  const active = visible && foreground;
  /** Altta yüzen yazı alanının ölçülen yüksekliği. */
  const [dock, setDock] = useState(68);
  const [photos, setPhotos] = useState<PhotoDraft[]>([]);
  const [quote, setQuote] = useState<MessageQuote>();
  const [editing, setEditing] = useState<FriendMessage>();
  const [adding, setAdding] = useState(false);
  const [placing, setPlacing] = useState(false);
  const placingMounted = useKeepMounted(placing);
  const [picking, setPicking] = useState(false);
  const [menu, setMenu] = useState<OpenMenu>();
  const [forwarding, setForwarding] = useState<FriendMessage>();
  const forwardMounted = useKeepMounted(Boolean(forwarding));
  // Sayfa kapanırken içeriği boşalmasın.
  const lastForward = useRef(forwarding);
  if (forwarding) lastForward.current = forwarding;
  const [viewing, setViewing] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [away, setAway] = useState(false);
  const [seen, setSeen] = useState(0);
  const [flash, setFlash] = useState<{ id: string; at: number }>();
  const [search, setSearch] = useState<{ query: string; results?: FoundMessage[]; position: number; busy: boolean }>();
  const list = useRef<ComponentRef<typeof FlatList<ChatRow>>>(null);
  const pickerRequest = useRef<object | undefined>(undefined);
  const lastTyping = useRef(0);
  const awayNow = useRef(false);
  const [initialDraft] = useState(() => draftOf(friendId));

  const chat = useChat({ friendId, meId, bearer, active, onRevoked: useCallback(() => {
    pickerRequest.current = undefined;
    stopVoice();
    setPhotos([]);
    setQuote(undefined);
    setEditing(undefined);
    setMenu(undefined);
    setViewing(undefined);
    setSearch(undefined);
    setPicking(false);
    setNotice(undefined);
  }, []) });
  const waiting = useWaiting(friendId);
  const [albums] = useState(() => new Map<string, BubbleItem[]>());
  const { messages, marks, friend: state, unreadFrom, keyOf } = chat;
  const rows = useMemo(() => buildRows(messages, waiting, { meId, readAt: state.readAt, unreadFrom, keyOf, albums }), [albums, keyOf, meId, messages, state.readAt, unreadFrom, waiting]);
  const ready = Boolean(meId && bearer && !chat.forbidden);
  const modern = chat.level >= chatLevel;
  const muted = (chat.prefs?.mutedUntil ?? 0) > Date.now();
  const arrived = awayNow.current ? chat.incoming - seen : 0;

  useEffect(() => () => { stopVoice(); flushDrafts(); }, []);
  useEffect(() => {
    if (!active) return undefined;
    setOpenChat(friendId);
    return () => setOpenChat(undefined);
  }, [active, friendId]);
  useEffect(() => { if (!awayNow.current) setSeen(chat.incoming); }, [chat.incoming]);
  useEffect(() => { if (!visible || !bearer) { pickerRequest.current = undefined; setPicking(false); setViewing(undefined); } }, [bearer, visible]);

  // --- Gezinme: alıntıya, arama sonucuna, okunmamışların başına ---
  const indexOf = (id: string) => latest.current.rows.findIndex((row) => row.message.id === id || row.album?.some((item) => item.message.id === id));
  async function jumpTo(id: string, missing: string) {
    if (indexOf(id) < 0) {
      if (!await chat.reach(id)) { setNotice(missing); return; }
      // Gelen sayfa listeye yerleşsin.
      await new Promise((resolve) => { setTimeout(resolve, 90); });
    }
    const index = indexOf(id);
    if (index < 0) { setNotice(missing); return; }
    list.current?.scrollToIndex({ index, viewPosition: 0.5, animated: !reduceMotion && index < 40 });
    setFlash({ id, at: Date.now() });
  }
  const down = () => list.current?.scrollToOffset({ offset: 0, animated: !reduceMotion });
  const placed = useRef(false);
  useEffect(() => {
    if (placed.current || chat.loading || !rows.length || !active) return;
    placed.current = true;
    if (startAt) void jumpTo(startAt, t('Mesaj bulunamadı.'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, chat.loading, rows.length]);
  // Çok okunmamış varsa sohbet onların başından açılır.
  useEffect(() => {
    if (!unreadFrom || startAt) return undefined;
    const timer = setTimeout(() => {
      const index = indexOf(unreadFrom);
      if (index > 8) list.current?.scrollToIndex({ index, viewPosition: 0.75, animated: false });
    }, 60);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unreadFrom]);

  useBackLayer(Boolean(search), () => setSearch(undefined));

  // --- Sohbette arama ---
  const query = search?.query.trim() ?? '';
  useEffect(() => {
    if (query.length < 2 || !bearer) { setSearch((current) => current && { ...current, results: undefined, position: 0, busy: false }); return undefined; }
    const controller = new AbortController();
    setSearch((current) => current && { ...current, busy: true });
    const timer = setTimeout(() => {
      void searchFriendMessages(query, { bearer, signal: controller.signal }, friendId).then((results) => {
        if (controller.signal.aborted) return;
        setSearch((current) => current && { ...current, results, position: 0, busy: false });
        if (results[0]) void jumpTo(results[0].id, t('Mesaj bulunamadı.'));
      }).catch((problem: unknown) => {
        if (controller.signal.aborted) return;
        setSearch((current) => current && { ...current, busy: false });
        setNotice(messageError(problem, t('Arama yapılamadı.')));
      });
    }, 350);
    return () => { controller.abort(); clearTimeout(timer); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bearer, friendId, query]);
  function step(by: number) {
    const position = (search?.position ?? 0) + by;
    const found = search?.results?.[position];
    if (!found) return;
    haptics.selection();
    setSearch((current) => current && { ...current, position });
    void jumpTo(found.id, t('Mesaj bulunamadı.'));
  }

  // --- Gönderme ---
  function push(content: NewMessage) {
    const clientId = randomUUID();
    chat.fresh.add(clientId);
    void enqueue(friendId, content, clientId);
  }
  function sent() {
    setQuote(undefined);
    setNotice(undefined);
    chat.clearUnread();
    chat.touch();
    haptics.selection();
    lastTyping.current = 0;
    // Yeni satır listeye girsin, sonra en alta inilir.
    if (awayNow.current) setTimeout(down, 60);
  }
  function send(text: string) {
    if (!bearer || pickerRequest.current || text.length > messageMaxLength) return;
    if (editing) {
      const message = editing;
      setEditing(undefined);
      haptics.selection();
      void chat.edit(message, text).catch((problem: unknown) => { haptics.error(); setNotice(messageError(problem, t('Mesaj düzenlenemedi.'))); });
      return;
    }
    // Tek fotoğrafın açıklaması onunla gider; çok fotoğrafta metin arkalarından ayrı mesaj olur.
    if (photos.length === 1) push({ text, photo: photos[0], quote });
    else {
      photos.forEach((photo, index) => push({ photo, quote: index ? undefined : quote }));
      if (text) push({ text, quote: photos.length ? undefined : quote });
    }
    setPhotos([]);
    saveDraft(friendId, '');
    sent();
  }
  function sharePlace(place: { name: string; subtitle?: string; point: { latitude: number; longitude: number }; image?: string }) {
    setPlacing(false);
    const full = '📍 ' + place.name + '\n' + placeLink(place);
    push({ quote, text: full.length <= messageMaxLength ? full : '📍 ' + place.name.slice(0, 80) + '\n' + placeLink({ name: place.name.slice(0, 80), point: place.point }) });
    sent();
  }
  function shareKnown(place: Place) {
    const point = getPlaceCoordinates(place);
    if (point) sharePlace({ name: place.name, subtitle: [place.district, place.region].filter(Boolean).join(', '), point, image: place.imageUrl });
  }
  const typed = useCallback((value: string) => {
    saveDraft(friendId, value);
    setAdding(false);
    chat.touch();
    const at = Date.now();
    if (bearer && value.trim() && at - lastTyping.current > 4_000) { lastTyping.current = at; void sendTyping(friendId, bearer); }
  }, [bearer, chat.touch, friendId]);

  async function pickPhotos(camera: boolean) {
    const room = MAX_PHOTOS - photos.length;
    if (!visible || !bearer || pickerRequest.current || room < 1) return;
    const request = {};
    pickerRequest.current = request;
    Keyboard.dismiss();
    setAdding(false);
    setPicking(true);
    setNotice(undefined);
    try {
      if (camera) {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          if (!permission.canAskAgain) Alert.alert(t('Kamera kapalı'), t('Fotoğraf çekmek için telefonun ayarlarından Orvian’a kamera izni ver.'), [
            { text: t('Vazgeç'), style: 'cancel' }, { text: t('Ayarları aç'), onPress: () => { void Linking.openSettings(); } },
          ]);
          return;
        }
      }
      const result = camera ? await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], quality: 0.9 })
        : await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.9, allowsMultipleSelection: room > 1, selectionLimit: room, orderedSelection: true });
      if (pickerRequest.current !== request || result.canceled) return;
      let problem: string | undefined;
      for (const selected of result.assets.slice(0, room)) {
        // Telefonda mesaj boyuna indirilir (uzun kenar 1280): kamera fotoğrafı "çok büyük" diye geri çevrilmez.
        const { uri, width = selected.width, height = selected.height } = await shrinkPhoto(selected.uri, 'chat');
        if (pickerRequest.current !== request) return;
        if (new File(uri).size > friendMessagePhotoMaxBytes || Math.max(width, height) > friendMessagePhotoMaxSide || width * height > friendMessagePhotoMaxPixels) problem = t('Bu fotoğraf çok büyük. Daha küçük bir fotoğraf seç.');
        else if (!(width > 0 && height > 0) || !isJpeg(uri)) problem = t('Fotoğraf okunamadı. Başka bir fotoğraf seç.');
        else setPhotos((current) => [...current, { uri, width, height }].slice(0, MAX_PHOTOS));
      }
      if (problem) setNotice(problem);
    } catch {
      if (pickerRequest.current === request) setNotice(t('Fotoğraf seçilemedi. Tekrar dene.'));
    } finally {
      if (pickerRequest.current === request) { pickerRequest.current = undefined; setPicking(false); }
    }
  }

  // --- Mesajın ve sohbetin seçenekleri ---
  const openMenu = (next: Omit<OpenMenu, 'key'>) => { Keyboard.dismiss(); setMenu({ ...next, key: Date.now() }); };
  function unsend(message: FriendMessage) {
    Alert.alert(t('Mesaj geri alınsın mı?'), t('Mesaj iki taraftan da silinir.'), [
      { text: t('Vazgeç'), style: 'cancel' },
      { text: t('Geri al'), style: 'destructive', onPress: () => {
        void chat.unsend(message).then(() => { haptics.success(); stopVoice(); })
          .catch((problem: unknown) => { haptics.error(); setNotice(messageError(problem, t('Mesaj geri alınamadı.'))); });
      } },
    ], { icon: 'arrow-undo' });
  }
  async function share(message: FriendMessage) {
    try {
      if (message.photo && bearer) await Sharing.shareAsync(await loadChatPhoto(friendId, message.id, bearer), { mimeType: 'image/jpeg', UTI: 'public.jpeg' });
      else await Share.share({ message: message.text });
    } catch { /* paylaşım penceresi kapatıldı */ }
  }
  function messageMenu({ message, waiting: item }: BubbleItem) {
    if (item) {
      openMenu({ preview: item.error ?? (item.status === 'waiting' ? t('Bağlantı gelince kendiliğinden gönderilir.') : messageSummary(message)), actions: [
        { icon: 'refresh', label: t('Tekrar gönder'), onPress: () => retryWaiting(item.clientId) },
        { icon: 'trash-outline', label: t('Sil'), danger: true, onPress: () => discardWaiting(item.clientId) },
      ] });
      return;
    }
    const mine = message.senderId === meId;
    const editable = mine && modern && Boolean(message.text) && Date.now() - message.createdAt < editWindowMs - 20_000;
    const actions: MenuAction[] = [{ icon: 'arrow-undo-outline', label: t('Yanıtla'), onPress: () => { setEditing(undefined); setQuote(quoteOf(message)); } }];
    if (message.text) actions.push({ icon: 'copy-outline', label: t('Kopyala'), onPress: () => { Clipboard.setString(message.text); haptics.success(); } });
    actions.push({ icon: 'arrow-redo-outline', label: t('İlet'), onPress: () => setForwarding(message) });
    if (editable) actions.push({ icon: 'create-outline', label: t('Düzenle'), onPress: () => { setQuote(undefined); setPhotos([]); setEditing(message); } });
    if (message.text || message.photo) actions.push({ icon: 'share-outline', label: t('Paylaş'), onPress: () => { void share(message); } });
    actions.push(mine ? { icon: 'trash-outline', label: t('Geri al'), danger: true, onPress: () => unsend(message) }
      : { icon: 'flag-outline', label: t('Şikâyet et'), danger: true, onPress: () => onReport(message) });
    const at = new Date(message.createdAt);
    openMenu({ preview: messageSummary(message) + '\n' + longDate(at) + ' · ' + clock(at), message, actions });
  }
  function savePrefs(patch: { pinned?: boolean; mute?: number }, done: string) {
    if (!bearer) return;
    void saveChatPrefs(friendId, patch, bearer).then((prefs) => { haptics.success(); chat.setPrefs(prefs); setNotice(done); })
      .catch((problem: unknown) => { haptics.error(); setNotice(messageError(problem, t('Kaydedilemedi. Tekrar dene.'))); });
  }
  function chatMenu() {
    const until = chat.prefs?.mutedUntil ?? 0;
    openMenu({ preview: friend.name, actions: [
      { icon: 'search-outline', label: t('Sohbette ara'), onPress: () => setSearch({ query: '', position: 0, busy: false }) },
      muted ? { icon: 'notifications-outline', label: t('Sesi aç'), detail: mutedForever(until) ? undefined : muteEnd(until), onPress: () => savePrefs({ mute: 0 }, t('Bildirimler açıldı.')) }
        : { icon: 'notifications-off-outline', label: t('Sessize al'), onPress: () => openMenu({ preview: t('Mesajlar gelmeye devam eder, telefon haber vermez.'), actions: muteChoices((mute) => savePrefs({ mute }, t('Sohbet sessize alındı.'))) }) },
      { icon: chat.prefs?.pinned ? 'pin' : 'pin-outline', label: chat.prefs?.pinned ? t('Sabitlemeyi kaldır') : t('Sabitle'),
        onPress: () => savePrefs({ pinned: !chat.prefs?.pinned }, chat.prefs?.pinned ? t('Sohbetin sabitlemesi kaldırıldı.') : t('Sohbet en üste sabitlendi.')) },
      { icon: 'person-outline', label: t('Profili gör'), onPress: onProfile },
    ] });
  }
  async function forwardTo(friendIds: string[]) {
    const message = forwarding;
    setForwarding(undefined);
    if (!message || !bearer) return;
    try {
      const photo = message.photo && { ...message.photo, uri: await loadChatPhoto(friendId, message.id, bearer) };
      const voice = message.voice && { ...message.voice, uri: await voiceFile(message.id, friendMessageVoiceSource(friendId, message.id, bearer)) };
      for (const id of friendIds) {
        if (id === friendId) push({ text: message.text, photo, voice });
        else void enqueue(id, { text: message.text, photo, voice });
      }
      haptics.success();
      setNotice(friendIds.length > 1 ? t('{n} kişiye iletildi.', { n: friendIds.length }) : t('Mesaj iletildi.'));
    } catch { haptics.error(); setNotice(t('Mesaj iletilemedi.')); }
  }

  // --- Balonların işlemleri: nesne sabit, içi her çizimde güncel ---
  const openLink = (url: string) => {
    if (!parseOrvianLink(url)) { openExternal(url); return; }
    haptics.selection();
    if (openOrvianLink(url, navigation, catalogPlaces)) onLeave();
  };
  // Art arda gelen sesli mesajlar kendiliğinden sırayla çalar.
  const trackOf = ({ message, waiting: item }: BubbleItem): VoiceTrack => ({ id: message.id, ms: message.voice?.ms ?? 0,
    load: async () => item?.voice ? waitingFile(item.voice.file) : voiceFile(message.id, friendMessageVoiceSource(friendId, message.id, bearer ?? '')),
    next: () => {
      const newer = latest.current.rows[indexOf(message.id) - 1];
      return newer?.message.voice && message.senderId !== meId && newer.message.senderId === message.senderId ? trackOf(newer) : undefined;
    } });
  const handlers: BubbleActions = {
    heart: (message) => chat.react(message, meId && marks[message.id]?.[meId] ? undefined : HEART),
    reply: (message) => { setEditing(undefined); setQuote(quoteOf(message)); },
    menu: messageMenu,
    retry: (clientId) => { haptics.selection(); retryWaiting(clientId); },
    jump: (id) => { void jumpTo(id, t('Yanıtlanan mesaj bulunamadı.')); },
    photo: (id) => { Keyboard.dismiss(); setViewing(id); },
    link: openLink,
    directions: (spot) => { haptics.selection(); navigation.navigate('Harita', { directionsTo: { name: spot.name ?? t('Paylaşılan konum'), ...spot.point } }); onLeave(); },
    track: trackOf,
    shown: (key) => { chat.fresh.delete(key); },
  };
  const latest = useRef({ rows, handlers });
  latest.current = { rows, handlers };
  const [actions] = useState<BubbleActions>(() => ({
    heart: (message) => latest.current.handlers.heart(message), reply: (message) => latest.current.handlers.reply(message), menu: (item) => latest.current.handlers.menu(item),
    retry: (clientId) => latest.current.handlers.retry(clientId), jump: (id) => latest.current.handlers.jump(id), photo: (id) => latest.current.handlers.photo(id),
    link: (url) => latest.current.handlers.link(url), directions: (spot) => latest.current.handlers.directions(spot), track: (item) => latest.current.handlers.track(item),
    shown: (key) => latest.current.handlers.shown(key),
  }));

  const highlight = query.length >= 2 ? query : undefined;
  const { fresh } = chat;
  const renderRow = useCallback(({ item: row }: { item: ChatRow }) => {
    const given = (row.album ?? [row]).flatMap(({ message }) => message.unsent ? [] : Object.values(marks[message.id] ?? {}));
    return <MessageBubble id={row.key} message={row.message} waiting={row.waiting} album={row.album} mine={row.mine} day={row.day} unread={row.unread} joinsOlder={row.joinsOlder} joinsNewer={row.joinsNewer}
      status={row.status} marks={given.length ? reactions.filter((emoji) => given.includes(emoji)).join('') || given[0] : undefined} markCount={given.length}
      flash={flash && (row.message.id === flash.id || row.album?.some((item) => item.message.id === flash.id)) ? flash.at : 0} highlight={highlight}
      animate={!reduceMotion && fresh.has(row.key)} friendId={friendId} friendName={friend.name} bearer={bearer} actions={actions} />;
  }, [actions, bearer, flash, fresh, friend.name, friendId, highlight, marks, reduceMotion]);
  const gallery = useMemo(() => viewing ? messages.filter((message) => message.photo && !message.unsent) : [], [messages, viewing]);
  const saved = placingMounted ? savedPlaceIds.slice(-12).reverse().flatMap((id) => catalogPlaces.find((place) => place.id === id) ?? []) : [];
  const chosen = search?.results;

  return <>
    <FlatList ref={list} data={ready ? rows : []} inverted keyExtractor={(row) => row.key} renderItem={renderRow}
      style={styles.messageList} contentContainerStyle={[styles.messageContent, { paddingTop: dock + 8, paddingBottom: THREAD_TOP + 8 }]}
      scrollIndicatorInsets={{ top: dock, bottom: THREAD_TOP }}
      maintainVisibleContentPosition={retainPosition} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag"
      windowSize={9} initialNumToRender={14} maxToRenderPerBatch={8} onEndReachedThreshold={0.8} onEndReached={() => { if (chat.more && !chat.loading) void chat.loadOlder(); }}
      onScrollBeginDrag={chat.touch} scrollEventThrottle={100} onScroll={({ nativeEvent }) => {
        const { y } = nativeEvent.contentOffset;
        awayNow.current = y > 60;
        setAway(y > 420);
        if (y <= 60) setSeen(chat.incoming);
      }}
      onScrollToIndexFailed={({ index, averageItemLength }) => {
        list.current?.scrollToOffset({ offset: averageItemLength * index, animated: false });
        setTimeout(() => { if (index < latest.current.rows.length) list.current?.scrollToIndex({ index, viewPosition: 0.5, animated: false }); }, 140);
      }}
      ListHeaderComponent={ready && state.typing ? <TypingBubble reduceMotion={reduceMotion} /> : undefined}
      ListFooterComponent={ready && chat.more ? <Pressable accessibilityRole="button" onPress={() => { void chat.loadOlder(); }} disabled={chat.loadingOlder} style={parts.textButton}>
        {chat.loadingOlder ? <ActivityIndicator color={colors.accent} /> : <Text style={parts.link}>{t('Önceki mesajlar')}</Text>}
      </Pressable> : undefined}
      ListEmptyComponent={<View style={styles.empty}>
        {chat.loading && ready ? <ActivityIndicator color={colors.accent} /> : <View style={styles.emptyMark}><ChatMark size={33} /></View>}
        <Text style={styles.emptyTitle}>{chat.forbidden ? t('Sohbet açılamadı') : !ready ? t('Oturum bekleniyor') : chat.loading ? t('Mesajlar yükleniyor') : chat.failure ? t('Mesajlar açılamadı') : t('Henüz mesaj yok')}</Text>
        {!chat.failure && ready && !chat.loading ? <>
          <Text style={styles.emptyHint}>{t('İlk mesajı sen gönder: yaz, ses kaydet ya da bir yer paylaş.')}</Text>
          <View style={styles.quickRow}>
            {quickStarts.map((item) => t(item)).map((text) => <SpringPressable key={text} accessibilityRole="button" accessibilityLabel={t('{text} gönder', { text })}
              onPress={() => { push({ text }); sent(); }} style={styles.quickChip}>
              <Text style={styles.quickText}>{text}</Text>
            </SpringPressable>)}
          </View>
        </> : null}
      </View>}
    />
    {search ? <ChatSearchBar query={search.query} busy={search.busy} count={chosen?.length} position={search.position} onQuery={(text) => setSearch((current) => current && { ...current, query: text })}
      onOlder={() => step(1)} onNewer={() => step(-1)} onClose={() => { Keyboard.dismiss(); setSearch(undefined); }} />
      : <ChatHeader friend={friend} state={state} muted={muted} back={back} onBack={onBack} onProfile={onProfile} onMore={ready && modern ? chatMenu : undefined} />}
    {(away || arrived > 0) && ready ? <Pressable accessibilityRole="button" accessibilityLabel={arrived ? t('{n} yeni mesaj, en alta in', { n: arrived }) : t('En yeni mesaja in')}
      onPress={() => { haptics.selection(); down(); }} style={[styles.down, { bottom: dock + 8 }]}>
      <TravelMaterial radius={22} floating />
      <Ionicons name="chevron-down" size={22} color={colors.accent} />
      {arrived ? <View style={styles.downBadge}><Text style={styles.downCount}>{arrived > 99 ? '99+' : arrived}</Text></View> : null}
    </Pressable> : null}
    {/* Yazı alanı da yüzer; yüksekliği (uyarı, fotoğraf, çok satır) ölçülüp listenin altına boşluk olarak verilir. */}
    <View pointerEvents="box-none" style={styles.dock} onLayout={(event) => setDock(Math.ceil(event.nativeEvent.layout.height))}>
      <LinearGradient pointerEvents="none" colors={['#FBF6F100', '#FBF6F1E6', '#FBF6F1']} locations={[0, 0.45, 1]} style={StyleSheet.absoluteFill} />
      {chat.failure ? <Notice text={chat.failure} onRetry={bearer ? chat.reload : undefined} /> : null}
      {notice ? <Notice text={notice} onClose={() => setNotice(undefined)} /> : null}
      {adding ? <View style={styles.adding}>
        {([['image-outline', t('Fotoğraf'), () => { void pickPhotos(false); }], ['camera-outline', t('Kamera'), () => { void pickPhotos(true); }],
          ['location-outline', t('Yer'), () => { Keyboard.dismiss(); setAdding(false); setPlacing(true); }]] as [IconName, string, () => void][]).map(([icon, label, onPress]) =>
          <SpringPressable key={icon} accessibilityRole="button" onPress={() => { haptics.selection(); onPress(); }} style={styles.addButton}>
            <TravelMaterial radius={22} floating />
            <JellyGlyph name={icon} size={22} color={colors.accent} />
            <Text style={styles.addLabel} numberOfLines={1}>{label}</Text>
          </SpringPressable>)}
      </View> : null}
      {editing ? <Strip title={t('Mesaj düzenleniyor')} text={messageSummary(editing)} closeLabel={t('Düzenlemeyi iptal et')} onClose={() => setEditing(undefined)} />
        : quote ? <Strip title={t('{name} yanıtlanıyor', { name: quote.senderId === meId ? t('Mesajın') : friend.name })} text={messageSummary(quote)} closeLabel={t('Yanıtı iptal et')} onClose={() => setQuote(undefined)} /> : null}
      {photos.length ? <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" style={styles.photoStrip} contentContainerStyle={styles.photoRow}>
        {photos.map((photo, index) => <View key={photo.uri}>
          <Image source={{ uri: photo.uri }} resizeMode="cover" resizeMethod="resize" style={styles.draftImage} accessibilityLabel={t('Gönderilecek fotoğraf')} />
          <Pressable accessibilityRole="button" accessibilityLabel={t('Fotoğrafı kaldır')} hitSlop={10} disabled={picking} onPress={() => setPhotos((current) => current.filter((_, at) => at !== index))} style={styles.removePhoto}>
            <Ionicons name="close" size={15} color="#FFFFFF" />
          </Pressable>
        </View>)}
        {photos.length < MAX_PHOTOS ? <Pressable accessibilityRole="button" accessibilityLabel={t('Fotoğraf ekle')} disabled={picking} onPress={() => { void pickPhotos(false); }} style={styles.morePhotos}>
          {picking ? <ActivityIndicator color={colors.accent} /> : <Ionicons name="add" size={25} color={colors.accent} />}
        </Pressable> : null}
      </ScrollView> : null}
      <Composer ready={ready} canCompose={ready} busy={picking} initial={initialDraft} photos={photos.length} replying={quote?.id} editing={editing} adding={adding} active={active}
        onDraft={typed} onSend={send} onVoice={(voice) => { push({ voice, quote }); sent(); }} onAdd={() => { haptics.selection(); setAdding((value) => !value); }} onNotice={setNotice} />
    </View>
    {menu ? <MessageMenu key={menu.key} preview={menu.preview} picked={meId && menu.message ? marks[menu.message.id]?.[meId] : undefined}
      onReact={menu.message ? (emoji) => chat.react(menu.message!, emoji) : undefined} actions={menu.actions} onClosed={() => setMenu(undefined)} /> : null}
    {forwardMounted ? <ForwardSheet key={lastForward.current?.id} visible={Boolean(forwarding)} preview={lastForward.current ? messageSummary(lastForward.current) : ''} onClose={() => setForwarding(undefined)} onSend={(ids) => { void forwardTo(ids); }} /> : null}
    {placingMounted ? <SearchSheet title={t('Yer paylaş')} visible={placing} appearance="minimal" turkeyOnly region={region} places={catalogPlaces} near={getLocationInTurkey() ?? undefined}
      placeholder={t('Yer, adres, mahalle, dükkân veya koordinat')} onClose={() => setPlacing(false)} onPlace={shareKnown}
      onLocation={(found) => sharePlace({ name: found.name, subtitle: found.subtitle, point: found.point })}
      emptyContent={saved.length ? <View>
        <Text accessibilityRole="header" style={styles.savedTitle}>{t('Kaydettiklerin')}</Text>
        {saved.map((place, index) => <SearchResultRow key={place.id} title={place.name} detail={[place.district, place.region].filter(Boolean).join(', ')} icon={place.icon} divided={index > 0} onPress={() => shareKnown(place)} />)}
      </View> : undefined} /> : null}
    {viewing && active && gallery.length ? <PhotoViewer photos={gallery} startId={viewing} friendId={friendId} bearer={bearer} nameOf={(message) => message.senderId === meId ? t('Sen') : friend.name}
      onClose={() => setViewing(undefined)} /> : null}
  </>;
}

/** Sessize alma süreleri (dakika). */
export const muteChoices = (choose: (minutes: number) => void): MenuAction[] => [
  { icon: 'time-outline', label: t('8 saat'), onPress: () => choose(8 * 60) },
  { icon: 'calendar-outline', label: t('1 hafta'), onPress: () => choose(7 * 24 * 60) },
  { icon: 'notifications-off-outline', label: t('Her zaman'), onPress: () => choose(-1) },
];
export function muteEnd(until: number) {
  const date = new Date(until);
  return t('{time} kadar sessiz', { time: sameDay(until, Date.now()) ? clock(date) : shortDate(date) });
}

/** Yazı alanının üstünde: yanıtlanan ya da düzenlenen mesaj. */
function Strip({ title, text, closeLabel, onClose }: { title: string; text: string; closeLabel: string; onClose: () => void }) {
  return <View style={styles.quote}>
    <View style={styles.quoteBar} />
    <View style={styles.spread}>
      <Text style={styles.quoteName} numberOfLines={1}>{title}</Text>
      <Text style={styles.quoteText} numberOfLines={1}>{text}</Text>
    </View>
    <Pressable accessibilityRole="button" accessibilityLabel={closeLabel} hitSlop={10} onPress={onClose} style={styles.quoteClose}>
      <Ionicons name="close" size={20} color={colors.muted} />
    </Pressable>
  </View>;
}

const styles = StyleSheet.create({
  messageList: { flex: 1 },
  messageContent: { flexGrow: 1, paddingHorizontal: 12 },
  spread: { flex: 1, minWidth: 0, gap: 2 },
  empty: { alignItems: 'center', justifyContent: 'center', paddingVertical: 24, paddingHorizontal: 16, gap: 6 },
  emptyTitle: { fontSize: 19, color: colors.ink, fontWeight: '900', textAlign: 'center' },
  emptyMark: { width: 64, height: 64, borderRadius: 23, backgroundColor: '#F5EEFF', alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  emptyHint: { textAlign: 'center', color: colors.muted, fontSize: 14, lineHeight: 20 },
  quickRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8, marginTop: 12 },
  quickChip: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 15, borderRadius: 22, borderCurve: 'continuous', backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#E7DBF2' },
  quickText: { color: colors.accent, fontWeight: '700', fontSize: 14 },
  dock: { position: 'absolute', start: 0, end: 0, bottom: 0 },
  down: { position: 'absolute', end: 14, width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  downBadge: { position: 'absolute', top: -5, end: -3, minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accent },
  downCount: { color: '#FFFFFF', fontSize: 11, fontWeight: '800' },
  adding: { flexDirection: 'row', gap: 8, paddingHorizontal: 14, paddingTop: 10 },
  addButton: { flex: 1, minHeight: 66, borderRadius: 22, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', gap: 4, paddingHorizontal: 6 },
  addLabel: { color: colors.ink, fontSize: 13, fontWeight: '700' },
  quote: { flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: 14, marginTop: 8, paddingVertical: 8, paddingStart: 10, paddingEnd: 6,
    borderRadius: 18, borderCurve: 'continuous', backgroundColor: '#F2EAFB' },
  quoteBar: { width: 3, alignSelf: 'stretch', borderRadius: 2, backgroundColor: colors.accent },
  quoteName: { color: colors.accent, fontSize: 13, lineHeight: 17, fontWeight: '800' },
  quoteText: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  quoteClose: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  photoStrip: { marginTop: 8, flexGrow: 0 },
  photoRow: { gap: 9, paddingHorizontal: 14, paddingTop: 5 },
  draftImage: { width: 74, height: 74, borderRadius: 16, backgroundColor: '#E4D7F4' },
  removePhoto: { position: 'absolute', top: -5, end: -5, width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: '#FBF6F1', alignItems: 'center', justifyContent: 'center', backgroundColor: '#3B2D5C' },
  morePhotos: { width: 74, height: 74, borderRadius: 16, borderCurve: 'continuous', alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#C9B8EC', backgroundColor: '#F7F1FE' },
  savedTitle: { color: colors.ink, fontSize: 17, fontWeight: '900', marginBottom: 6 },
});
