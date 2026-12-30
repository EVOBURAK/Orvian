import { Ionicons } from '@react-native-vector-icons/ionicons';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Keyboard, Platform, SectionList, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useSocial } from '../../../context/SocialContext';
import { t } from '../../../i18n';
import { clock, shortDate, weekday } from '../../../i18n/dates';
import { useAppForeground } from '../../../services/appForeground';
import { haptics } from '../../../services/haptics';
import { onNotificationReceived } from '../../../services/pushNotifications';
import type { SocialPerson } from '../../../services/social/api';
import { chatLevel, listFriendConversations, mutedForever, saveChatPrefs, saveChatSettings, searchFriendMessages } from '../../../services/social/messages';
import type { ChatSettings, FoundMessage, FriendConversation, FriendInbox } from '../../../services/social/messages';
import { foldText, highlightParts, snippet } from '../../../services/social/messageText';
import { SignInPrompt } from '../../account/SignInPrompt';
import { SpringPressable } from '../../motion';
import { PersonName } from '../../PlusBadge';
import { Pressable } from '../../Pressable';
import { Scene } from '../../Scene';
import { Sheet } from '../../Sheet';
import { TravelPanel } from '../../TravelUI';
import { ChatMark } from '../ChatMark';
import { PersonAvatar } from '../PeopleSheet';
import { chat, ChatIcon, Notice, parts } from './ChatParts';
import { messageSummary } from './MessageBubble';
import type { BubbleStatus } from './MessageBubble';
import { rememberedInbox, rememberInbox, useDrafts } from './memory';
import { MessageMenu } from './MessageMenu';
import type { MenuAction } from './MessageMenu';
import { useAllWaiting } from './outbox';
import { closeOpenRow, ROW_GAP, SwipeRow } from './SwipeRow';
import { muteChoices, muteEnd } from './Thread';
import { endsAccess, messageError } from './useChat';

type Row = { key: string; friend: SocialPerson; conversation?: FriendConversation; found?: FoundMessage };
type Section = { title: string; data: Row[] };
const byOrder = (a: FriendConversation, b: FriendConversation) => Number(Boolean(b.pinned)) - Number(Boolean(a.pinned)) || b.lastMessage.createdAt - a.lastMessage.createdAt;
const isMuted = (row: FriendConversation) => (row.mutedUntil ?? 0) > Date.now();

function rowTime(at: number) {
  const date = new Date(at), today = new Date();
  if (date.toDateString() === today.toDateString()) return clock(date);
  const days = (new Date(today.toDateString()).getTime() - new Date(date.toDateString()).getTime()) / 86_400_000;
  return days < 1.5 ? t('Dün') : days < 6.5 ? weekday(date) : shortDate(date);
}

/** Mesajlar listesi: son sohbetler, yeni sohbet ve arama (kişiler ile bütün mesajlar). */
export function Inbox({ open, bearer, onClose, onOpen }: { open: boolean; bearer?: string; onClose: () => void; onOpen: (friend: SocialPerson, messageId?: string) => void }) {
  const { status, enabled, me, friends, connect, refreshFriends } = useSocial();
  const meId = me?.id;
  const foreground = useAppForeground();
  const [data, setData] = useState<FriendInbox | undefined>(rememberedInbox);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const [retry, setRetry] = useState(0);
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<{ term: string; messages: FoundMessage[] }>();
  const [searching, setSearching] = useState(false);
  const [menu, setMenu] = useState<{ key: number; preview: string; actions: MenuAction[] }>();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const drafts = useDrafts();
  const waiting = useAllWaiting();
  const modern = (data?.level ?? 0) >= chatLevel;
  /** Az önce değiştirilen sabitleme ve sessiz bilgisi: yoldaki eski yanıt üstüne yazmasın. */
  const saving = useRef(0);

  const show = useCallback((next: FriendInbox | undefined) => { rememberInbox(next); setData(next); }, []);
  useEffect(() => {
    if (!open || !foreground || !meId || !bearer) return undefined;
    const controller = new AbortController();
    const request = { bearer, signal: controller.signal };
    let timer: ReturnType<typeof setTimeout> | undefined;
    let busy = false;
    setLoading(true);
    async function load() {
      if (busy) return;
      busy = true;
      clearTimeout(timer);
      const at = Date.now();
      let wait = 18_000;
      try {
        const next = await listFriendConversations(request);
        if (controller.signal.aborted) return;
        if (saving.current < at) show(next);
        setError(undefined);
        // Biri çevrimiçiyken "yazıyor…" zamanında görünsün.
        if (next.conversations.some((row) => row.online || row.typing)) wait = 8_000;
      } catch (problem) {
        if (controller.signal.aborted) return;
        if (endsAccess(problem)) show(undefined);
        setError(messageError(problem, t('Sohbetler yüklenemedi.')));
      } finally {
        busy = false;
        if (!controller.signal.aborted) { setLoading(false); timer = setTimeout(() => { void load(); }, wait); }
      }
    }
    void load();
    const stopPush = onNotificationReceived((payload) => { if (payload.type === 'message') void load(); });
    return () => { controller.abort(); clearTimeout(timer); stopPush(); };
  }, [bearer, foreground, meId, open, retry, show]);
  useEffect(() => { if (!open) { closeOpenRow(); setMenu(undefined); setNotice(undefined); } }, [open]);

  const typed = query.trim();
  const term = foldText(typed);
  useEffect(() => {
    if (term.length < 2 || !bearer || !modern) { setSearching(false); return undefined; }
    const controller = new AbortController();
    setSearching(true);
    const timer = setTimeout(() => {
      void searchFriendMessages(typed, { bearer, signal: controller.signal }).then((messages) => { if (!controller.signal.aborted) setFound({ term, messages }); })
        .catch((problem: unknown) => { if (!controller.signal.aborted) setNotice(messageError(problem, t('Arama yapılamadı.'))); })
        .finally(() => { if (!controller.signal.aborted) setSearching(false); });
    }, 380);
    return () => { controller.abort(); clearTimeout(timer); };
  }, [bearer, modern, term, typed]);

  // Uygulama bağlantısız açıldıysa arkadaş listesi boş kalır: sohbetler geldiyse liste de yeniden istenir.
  const stale = Boolean(open && bearer && data?.conversations.some((row) => !friends.some((friend) => friend.id === row.friend.id)));
  useEffect(() => { if (stale) void refreshFriends(); }, [data, refreshFriends, stale]);
  const sections = useMemo<Section[]>(() => {
    const people = new Map<string, SocialPerson>(friends.map((friend) => [friend.id, friend]));
    if (!friends.length) for (const row of data?.conversations ?? []) people.set(row.friend.id, row.friend);
    const conversations = (bearer ? data?.conversations ?? [] : []).filter((row) => people.has(row.friend.id));
    const talking = new Set(conversations.map((row) => row.friend.id));
    const rows = (list: SocialPerson[]): Row[] => list.map((friend) => ({ key: friend.id, friend }));
    if (term) {
      const matches = [...people.values()].filter((friend) => foldText(friend.name + ' @' + friend.handle).includes(term));
      const messages: Row[] = (found?.term === term ? found.messages : []).flatMap((message) => {
        const friend = people.get(message.friendId);
        return friend ? [{ key: 'mesaj-' + message.id, friend, found: message }] : [];
      });
      return [{ title: t('Arkadaşlar'), data: rows(matches) }, { title: t('Mesajlar'), data: messages }].filter((section) => section.data.length);
    }
    return [{ title: t('Son sohbetler'), data: conversations.map((conversation): Row => ({ key: conversation.friend.id, friend: people.get(conversation.friend.id)!, conversation })) },
      { title: t('Yeni sohbet'), data: rows(friends.filter((friend) => !talking.has(friend.id))) }].filter((section) => section.data.length);
  }, [bearer, data, found, friends, term]);

  async function savePrefs(row: FriendConversation, patch: { pinned?: boolean; mute?: number }) {
    if (!bearer || !data) return;
    const before = data;
    const write = (change: Partial<FriendConversation>) => show({ ...before, conversations: before.conversations.map((item) => (item.friend.id === row.friend.id ? { ...item, ...change } : item)).sort(byOrder) });
    saving.current = Infinity;
    if (patch.pinned !== undefined) write({ pinned: patch.pinned });
    else write({ mutedUntil: patch.mute === 0 ? 0 : patch.mute === -1 ? 5e12 : Date.now() + (patch.mute ?? 0) * 60_000 });
    haptics.selection();
    try { write(await saveChatPrefs(row.friend.id, patch, bearer)); } catch (problem) {
      haptics.error();
      show(before);
      setNotice(messageError(problem, t('Kaydedilemedi. Tekrar dene.')));
    } finally { saving.current = Date.now(); }
  }
  const openMenu = (preview: string, actions: MenuAction[]) => { Keyboard.dismiss(); setMenu({ key: Date.now(), preview, actions }); };
  const togglePin = (row: FriendConversation) => { void savePrefs(row, { pinned: !row.pinned }); };
  function toggleMute(row: FriendConversation) {
    if (isMuted(row)) { void savePrefs(row, { mute: 0 }); return; }
    openMenu(t('Mesajlar gelmeye devam eder, telefon haber vermez.'), muteChoices((mute) => { void savePrefs(row, { mute }); }));
  }
  const handlers = {
    open: (row: Row) => { closeOpenRow(); Keyboard.dismiss(); haptics.selection(); onOpen(row.friend, row.found?.id); },
    pin: togglePin, mute: toggleMute,
    menu: (row: FriendConversation) => {
      haptics.medium();
      const until = row.mutedUntil ?? 0;
      openMenu(row.friend.name, [
        { icon: row.pinned ? 'pin' : 'pin-outline', label: row.pinned ? t('Sabitlemeyi kaldır') : t('Sabitle'), onPress: () => togglePin(row) },
        isMuted(row) ? { icon: 'notifications-outline', label: t('Sesi aç'), detail: mutedForever(until) ? undefined : muteEnd(until), onPress: () => toggleMute(row) }
          : { icon: 'notifications-off-outline', label: t('Sessize al'), onPress: () => toggleMute(row) },
      ]);
    },
  };
  const latest = useRef(handlers);
  latest.current = handlers;
  const [actions] = useState<RowActions>(() => ({ open: (row) => latest.current.open(row), pin: (row) => latest.current.pin(row), mute: (row) => latest.current.mute(row), menu: (row) => latest.current.menu(row) }));
  const pending = useMemo(() => {
    const map = new Map<string, BubbleStatus>();
    for (const item of waiting) if (map.get(item.friendId) !== 'failed') map.set(item.friendId, item.status);
    return map;
  }, [waiting]);
  const renderItem = useCallback(({ item }: { item: Row }) => item.found ? <FoundRow row={item} query={typed} meId={meId} actions={actions} />
    : <ConversationRow row={item} meId={meId} modern={modern} draft={drafts[item.friend.id]} pending={pending.get(item.friend.id)} actions={actions} />, [actions, drafts, meId, modern, pending, typed]);

  return <View style={styles.fill}>
    <View style={styles.top}>
      <View style={styles.titleRow}>
        <View style={styles.spread}>
          <Text accessibilityRole="header" style={styles.title}>{t('Mesajlar')}</Text>
          <Text style={styles.meta}>{t('Arkadaşlarınla özel sohbet')}</Text>
        </View>
        {modern && data?.settings ? <ChatIcon icon="options-outline" label={t('Mesaj ayarları')} onPress={() => { Keyboard.dismiss(); haptics.selection(); setSettingsOpen(true); }} /> : null}
        <ChatIcon icon="close" label={t('Mesajları kapat')} onPress={onClose} />
      </View>
      {status === 'guest' ? null : <View style={styles.search}>
        <Ionicons name="search-outline" size={21} color={chat.accent} />
        <TextInput accessibilityLabel={t('Arkadaş ya da mesaj ara')} placeholder={modern ? t('Arkadaş ya da mesaj ara') : t('Arkadaş ara')} placeholderTextColor={chat.muted}
          value={query} onChangeText={setQuery} autoCorrect={false} returnKeyType="search" style={styles.searchInput} />
        {searching ? <ActivityIndicator size="small" color={chat.accent} /> : query ? <Pressable accessibilityRole="button" accessibilityLabel={t('Aramayı temizle')} hitSlop={12} onPress={() => setQuery('')}>
          <Ionicons name="close-circle" size={20} color="#A99FB8" />
        </Pressable> : null}
      </View>}
    </View>
    {error ? <Notice text={error} onRetry={bearer ? () => setRetry((value) => value + 1) : undefined} /> : null}
    {notice ? <Notice text={notice} onClose={() => setNotice(undefined)} /> : null}
    <SectionList<Row, Section> sections={sections} keyboardShouldPersistTaps="handled" keyboardDismissMode="on-drag" onScrollBeginDrag={closeOpenRow} style={styles.fill}
      contentContainerStyle={styles.rows} showsVerticalScrollIndicator={false} stickySectionHeadersEnabled={false} keyExtractor={(row) => row.key} renderItem={renderItem}
      renderSectionHeader={({ section }) => <Text accessibilityRole="header" style={styles.group}>{section.title}</Text>}
      ListEmptyComponent={error ? undefined : status === 'guest' ? <SignInPrompt bare icon="chatbubble-ellipses-outline" title={t('Arkadaşlarınla mesajlaş')}
        detail={t('Sohbet etmek ve fotoğraf paylaşmak için hesabınla giriş yap.')} /> : <View style={styles.empty}>
        {(loading || searching) && bearer ? <ActivityIndicator color={chat.accent} /> : term || !bearer ? <View style={styles.emptyMark}><ChatMark size={34} /></View> : <Scene of="kamp" />}
        <Text style={styles.emptyTitle}>{!bearer ? enabled ? t('Topluluk bağlantısı bekleniyor') : t('Topluluk bağlantısı kapalı')
          : term ? searching ? t('Aranıyor') : t('Sonuç bulunamadı') : loading ? t('Sohbetler yükleniyor') : t('Henüz sohbet yok')}</Text>
        {(!loading && !searching) || !bearer ? <Text style={styles.emptyHint}>{!bearer ? t('Arkadaşlarınla sohbet etmek için topluluk bağlantısı gerekiyor.')
          : term ? t('Başka bir ad ya da kelime dene.') : t('Kabul ettiğin arkadaşlarınla buradan sohbet başlatabilirsin.')}</Text> : null}
        {!bearer && status === 'error' && enabled ? <Pressable accessibilityRole="button" onPress={connect} style={parts.textButton}>
          <Text style={parts.link}>{t('Yeniden bağlan')}</Text>
        </Pressable> : null}
      </View>}
    />
    {menu ? <MessageMenu key={menu.key} preview={menu.preview} actions={menu.actions} onClosed={() => setMenu(undefined)} /> : null}
    {data?.settings && bearer ? <SettingsSheet visible={settingsOpen} settings={data.settings} onClose={() => setSettingsOpen(false)}
      onChange={async (patch) => {
        const before = data;
        saving.current = Infinity;
        show({ ...before, settings: { ...before.settings!, ...patch } });
        try { show({ ...before, settings: await saveChatSettings(patch, bearer) }); setRetry((value) => value + 1); } catch (problem) { haptics.error(); show(before); setNotice(messageError(problem, t('Kaydedilemedi. Tekrar dene.'))); }
        finally { saving.current = Date.now(); }
      }} /> : null}
  </View>;
}

type RowActions = { open: (row: Row) => void; pin: (row: FriendConversation) => void; mute: (row: FriendConversation) => void; menu: (row: FriendConversation) => void };
const ConversationRow = memo(function ConversationRow({ row, meId, modern, draft, pending, actions }: { row: Row; meId?: string; modern: boolean; draft?: string; pending?: BubbleStatus; actions: RowActions }) {
  const { friend, conversation } = row;
  const last = conversation?.lastMessage;
  const unread = conversation?.unread ?? 0;
  const muted = Boolean(conversation && isMuted(conversation));
  const mine = last?.senderId === meId;
  const seen = Boolean(last && mine && !last.unsent && (conversation?.friendReadAt ?? 0) >= last.createdAt);
  const summary = last ? messageSummary(last) : '@' + friend.handle;
  const body = <SpringPressable accessibilityRole="button" accessibilityLabel={[t('{name} ile sohbet aç', { name: friend.name }), conversation?.pinned && t('Sabitlendi'), muted && t('Sessizde'),
    conversation?.online && t('çevrimiçi'), unread && t('{n} okunmamış', { n: unread }), last && summary].filter(Boolean).join(', ')} onPress={() => actions.open(row)}
    onLongPress={conversation && modern ? () => actions.menu(conversation) : undefined} delayLongPress={280} scaleTo={0.97} style={[styles.row, unread > 0 && styles.unreadRow]}>
    <View>
      <PersonAvatar name={friend.name} avatar={friend.avatar} size={50} />
      {conversation?.online ? <View style={styles.dot} /> : null}
    </View>
    <View style={styles.spread}>
      <View style={styles.nameRow}>
        <PersonName style={styles.name} name={friend.name} plus={friend.plus} biz={friend.biz} mark={friend.mark} />
        {muted ? <Ionicons name="notifications-off" size={13} color="#9187A0" /> : null}
      </View>
      {conversation?.typing ? <Text numberOfLines={1} style={[styles.meta, styles.typing]}>{t('yazıyor…')}</Text>
        : draft ? <Text numberOfLines={1} style={styles.meta}><Text style={styles.draft}>{t('Taslak')}: </Text>{draft.replace(/\s+/g, ' ')}</Text>
        : pending ? <View style={styles.previewRow}><Ionicons name={pending === 'failed' ? 'alert-circle' : 'time-outline'} size={15} color={pending === 'failed' ? chat.danger : chat.muted} />
          <Text numberOfLines={1} style={[styles.meta, styles.preview, pending === 'failed' && styles.draft]}>{pending === 'failed' ? t('Gönderilmedi') : pending === 'waiting' ? t('Bağlantı bekleniyor') : t('Gönderiliyor…')}</Text></View>
        : <View style={styles.previewRow}>
          {last && mine && !last.unsent && modern ? <Ionicons name={seen ? 'checkmark-done' : 'checkmark'} size={15} color={seen ? chat.accent : '#9187A0'} /> : null}
          <Text numberOfLines={1} style={[styles.meta, styles.preview, unread > 0 && styles.unreadPreview]}>{(mine && !modern ? t('Sen') + ': ' : '') + summary}</Text>
        </View>}
    </View>
    {last ? <View style={styles.end}>
      <Text style={[styles.time, unread > 0 && !muted && styles.unreadTime]}>{rowTime(last.createdAt)}</Text>
      <View style={styles.marks}>
        {conversation?.pinned ? <Ionicons name="pin" size={14} color="#9187A0" /> : null}
        {unread ? <View style={[styles.badge, muted && styles.mutedBadge]}><Text style={styles.badgeText}>{unread > 99 ? '99+' : unread}</Text></View> : null}
      </View>
    </View> : <Ionicons name="chatbubble-outline" size={18} color={chat.accent} />}
  </SpringPressable>;
  if (!conversation || !modern) return body;
  return <SwipeRow actions={[
    { icon: muted ? 'notifications' : 'notifications-off', label: muted ? t('Sesi aç') : t('Sessize al'), color: '#7A6E8C', onPress: () => actions.mute(conversation) },
    { icon: 'pin', label: conversation.pinned ? t('Kaldır') : t('Sabitle'), color: chat.accent, onPress: () => actions.pin(conversation) },
  ]}>{body}</SwipeRow>;
});

/** Arama sonucu: mesajın aranan kelimenin geçtiği parçası. */
const FoundRow = memo(function FoundRow({ row, query, meId, actions }: { row: Row; query: string; meId?: string; actions: RowActions }) {
  const message = row.found!;
  const text = snippet(message.text.replace(/\s+/g, ' '), query);
  return <SpringPressable accessibilityRole="button" accessibilityLabel={row.friend.name + ': ' + text} onPress={() => actions.open(row)} scaleTo={0.97} style={styles.row}>
    <PersonAvatar name={row.friend.name} avatar={row.friend.avatar} size={42} />
    <View style={styles.spread}>
      <PersonName style={styles.name} name={row.friend.name} plus={row.friend.plus} biz={row.friend.biz} mark={row.friend.mark} />
      <Text numberOfLines={2} style={styles.meta}>{message.senderId === meId ? t('Sen') + ': ' : ''}{message.photo ? '📷 ' : ''}
        {highlightParts(text, query).map((part, index) => part.hit ? <Text key={index} style={styles.hit}>{part.text}</Text> : part.text)}</Text>
    </View>
    <Text style={[styles.time, styles.foundTime]}>{rowTime(message.createdAt)}</Text>
  </SpringPressable>;
});

function SettingsSheet({ visible, settings, onClose, onChange }: { visible: boolean; settings: ChatSettings; onClose: () => void; onChange: (patch: Partial<ChatSettings>) => void }) {
  const line = (key: keyof ChatSettings, title: string, detail: string) => <View style={styles.setting}>
    <View style={styles.spread}>
      <Text style={styles.name}>{title}</Text>
      <Text style={styles.meta}>{detail}</Text>
    </View>
    <Switch accessibilityLabel={title} value={settings[key]} onValueChange={(value) => { haptics.selection(); onChange({ [key]: value }); }}
      trackColor={{ true: chat.accent, false: '#D8CFE3' }} ios_backgroundColor="#D8CFE3" thumbColor={Platform.OS === 'android' ? '#FFFFFF' : undefined} />
  </View>;
  return <Sheet title={t('Mesaj ayarları')} visible={visible} onClose={onClose} appearance="minimal">
    <TravelPanel style={styles.settings}>
      {line('presence', t('Çevrimiçi ve son görülme'), t('Arkadaşların ne zaman burada olduğunu görür. Kapatırsan sen de onlarınkini göremezsin.'))}
      <View style={styles.rule} />
      {line('receipts', t('Okundu bilgisi'), t('Mesajı okuduğunda arkadaşın görür. Kapatırsan sen de onların okuduğunu göremezsin.'))}
    </TravelPanel>
    <Text style={styles.settingsNote}>{t('Bu bilgileri yalnız arkadaşların görür. Engellediğin kişiler hiçbirini göremez.')}</Text>
  </Sheet>;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  spread: { flex: 1, minWidth: 0, gap: 2 },
  top: { gap: 14, paddingHorizontal: 16, paddingTop: 5, paddingBottom: 11 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  title: { color: chat.ink, fontSize: 37, fontWeight: '900', letterSpacing: -1.4 },
  meta: { color: chat.muted, fontSize: 14, lineHeight: 19 },
  search: { minHeight: 48, borderColor: '#E7DBF2', borderWidth: 1, borderRadius: 18, borderCurve: 'continuous', alignItems: 'center', backgroundColor: '#FFFFFFE8', flexDirection: 'row', gap: 9, paddingHorizontal: 12 },
  searchInput: { flex: 1, color: chat.ink, minHeight: 44, fontSize: 16 },
  rows: { paddingHorizontal: 16, paddingTop: 3, paddingBottom: 18 },
  group: { color: chat.ink, fontSize: 17, fontWeight: '900', paddingTop: 9, marginBottom: 7, paddingStart: 2 },
  row: { minHeight: 76, marginBottom: ROW_GAP, borderRadius: 18, borderCurve: 'continuous', borderWidth: StyleSheet.hairlineWidth, borderColor: '#ECE4EF', backgroundColor: '#FFFFFF',
    paddingHorizontal: 11, paddingVertical: 9, alignItems: 'center', flexDirection: 'row', gap: 11 },
  unreadRow: { borderColor: '#D9C9F5', backgroundColor: '#FBF8FF' },
  dot: { position: 'absolute', end: 0, bottom: 0, width: 14, height: 14, borderRadius: 7, backgroundColor: '#26A866', borderWidth: 2, borderColor: '#FFFFFF' },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  name: { flexShrink: 1, color: chat.ink, fontSize: 16, lineHeight: 21, fontWeight: '800' },
  previewRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  preview: { flexShrink: 1 },
  typing: { color: '#1C7F4C', fontWeight: '700' },
  draft: { color: chat.danger, fontWeight: '700' },
  unreadPreview: { color: chat.ink, fontWeight: '700' },
  end: { alignItems: 'flex-end', gap: 5, minHeight: 42 },
  marks: { minHeight: 21, flexDirection: 'row', alignItems: 'center', gap: 5 },
  time: { color: chat.muted, fontSize: 12, fontWeight: '600', fontVariant: ['tabular-nums'] },
  foundTime: { alignSelf: 'flex-start', paddingTop: 3 },
  unreadTime: { color: chat.accent, fontWeight: '800' },
  badge: { minWidth: 21, height: 21, borderRadius: 11, paddingHorizontal: 6, backgroundColor: chat.accent, alignItems: 'center', justifyContent: 'center' },
  mutedBadge: { backgroundColor: '#8A7F99' },
  badgeText: { color: '#FFFFFF', fontSize: 11, fontWeight: '800', fontVariant: ['tabular-nums'] },
  hit: { color: chat.accent, fontWeight: '800' },
  empty: { alignItems: 'center', justifyContent: 'center', minHeight: 190, borderRadius: 27, marginTop: 9, borderWidth: StyleSheet.hairlineWidth, borderColor: '#ECE1F0', backgroundColor: '#FFFFFFBE', padding: 16, gap: 5 },
  emptyTitle: { fontSize: 19, color: chat.ink, fontWeight: '900', textAlign: 'center' },
  emptyMark: { width: 64, height: 64, borderRadius: 23, backgroundColor: '#F5EEFF', alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  emptyHint: { textAlign: 'center', color: chat.muted, fontSize: 14, lineHeight: 20 },
  settings: { borderRadius: 24, paddingHorizontal: 15, paddingVertical: 6 },
  setting: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 11 },
  rule: { height: StyleSheet.hairlineWidth, backgroundColor: '#E7DBF2' },
  settingsNote: { color: chat.muted, fontSize: 13, lineHeight: 18, paddingHorizontal: 6, paddingTop: 11 },
});
