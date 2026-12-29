import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { t, tx } from '../../../i18n';
import { haptics } from '../../../services/haptics';
import { onNotificationReceived } from '../../../services/pushNotifications';
import { ApiError } from '../../../services/social/api';
import { editFriendMessage, listFriendMessages, setMessageReaction, unsendFriendMessage } from '../../../services/social/messages';
import type { FriendMessage } from '../../../services/social/messages';
import { forgetChat, rememberChat, rememberedChat } from './memory';
import { discardFriend, onDelivered, resumeOutbox } from './outbox';

export const HEART = '❤️';
type Marks = Record<string, Record<string, string>>;
type Messages = { history: FriendMessage[]; delivered: FriendMessage[] };
/** Arkadaşın açık sohbette görünen hâli. `seenAt` 0: bilgisini paylaşmıyor. */
export type FriendState = { typing: boolean; online: boolean; seenAt: number; readAt: number };
const noFriend: FriendState = { typing: false, online: false, seenAt: 0, readAt: 0 };

/** Arkadaşlık bitti, engellendi ya da oturum düştü. Orvian Plus sınırı da 403 döner ama sohbeti kapatmaz. */
export const endsAccess = (error: unknown) => error instanceof ApiError && !error.plus && (error.status === 403 || error.status === 401);
export function messageError(problem: unknown, fallback: string) {
  if (problem instanceof ApiError && problem.status === 404) return t('Mesajlar şu anda kullanılamıyor.');
  return problem instanceof Error ? tx(problem.message) : fallback;
}

/** Yoklama aralığı: konuşma sürerken sık, sessizleştikçe seyrek. */
function pollDelay(idle: number) {
  return idle < 25_000 ? 2_000 : idle < 60_000 ? 3_000 : idle < 180_000 ? 6_000 : idle < 600_000 ? 12_000 : 20_000;
}
function append(current: FriendMessage[], next: FriendMessage[]) {
  if (!next.length) return current;
  const known = new Set(current.map((message) => message.id));
  const additions = next.filter((message) => !known.has(message.id));
  return additions.length ? [...current, ...additions] : current;
}
/** Geri alınan ve düzeltilen mesajlar yerinde değişir; değişmeyen mesajın nesnesi aynı kalır (balonu yeniden çizilmez). */
function revise(list: FriendMessage[], gone: ReadonlySet<string>, edits: ReadonlyMap<string, string>) {
  let changed = false;
  const next = list.map((message) => {
    let item = message;
    const text = edits.get(message.id);
    if (gone.has(message.id)) { if (!message.unsent) item = { id: message.id, senderId: message.senderId, createdAt: message.createdAt, text: '', unsent: true }; }
    else if (text !== undefined && text !== message.text) item = { ...message, text, edited: true };
    const quote = item.replyTo;
    if (quote && !quote.unsent) {
      const quoted = edits.get(quote.id)?.slice(0, 140);
      if (gone.has(quote.id)) item = { ...item, replyTo: { id: quote.id, senderId: quote.senderId, text: '', unsent: true } };
      else if (quoted !== undefined && quoted !== quote.text) item = { ...item, replyTo: { ...quote, text: quoted } };
    }
    if (item !== message) changed = true;
    return item;
  });
  return changed ? next : list;
}

/** Bir sohbetin mesajları ve canlı durumu. `active`: sohbet ekranda ve uygulama önde; değilken hiç istek gitmez. */
export function useChat({ friendId, meId, bearer, active, onRevoked }: { friendId: string; meId?: string; bearer?: string; active: boolean; onRevoked: () => void }) {
  const [start] = useState(() => rememberedChat(friendId));
  const store = useRef<Messages>({ history: start?.history ?? [], delivered: [] });
  const [messages, setMessages] = useState(store.current);
  const [marks, setMarks] = useState<Marks>(start?.marks ?? {});
  const [friend, setFriend] = useState<FriendState>(() => ({ ...noFriend, readAt: start?.friendReadAt ?? 0 }));
  const [more, setMore] = useState(start?.more ?? false);
  const [loading, setLoading] = useState(!start?.history.length);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [failure, setFailure] = useState<string>();
  const [forbidden, setForbidden] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const [level, setLevel] = useState(0);
  const [prefs, setPrefs] = useState<{ pinned: boolean; mutedUntil: number }>();
  const [unreadFrom, setUnreadFrom] = useState<string>();
  /** İlk sayfadan sonra gelen mesajların sayısı (liste yukarıdayken düğmedeki sayaç için). */
  const [incoming, setIncoming] = useState(0);
  const revoked = useRef(false);
  const older = useRef<AbortController | undefined>(undefined);
  const needsRead = useRef(true);
  const markLock = useRef(0);
  const pulse = useRef(start?.pulse);
  const loaded = useRef(false);
  /** Okuma anı yalnız ilk yanıtta geçerlidir: o istek sohbeti okundu işaretler. */
  const asked = useRef(false);
  const lastActive = useRef(Date.now());
  const wake = useRef<() => void>(() => undefined);
  // Sunucudaki mesaj bekleyen satırın yerini alınca anahtar değişmesin (satır yeniden canlanmasın).
  const [keyOf] = useState(() => new Map<string, string>());
  // İlk yüklemeden sonra gelen mesajlar canlanarak girer.
  const [fresh] = useState(() => new Set<string>());
  const latest = useRef({ more, marks, readAt: friend.readAt });
  latest.current = { more, marks, readAt: friend.readAt };

  const commit = useCallback((next: Messages) => {
    if (next.history === store.current.history && next.delivered === store.current.delivered) return;
    store.current = next;
    setMessages(next);
  }, []);
  const cursorId = () => store.current.history.at(-1)?.id;
  /** Ekranda bir şey oldu (yazma, kaydırma, gönderme): yoklama yeniden sıklaşır. */
  const touch = useCallback(() => {
    const idle = Date.now() - lastActive.current;
    lastActive.current = Date.now();
    if (idle > 25_000) wake.current();
  }, []);

  const revoke = useCallback((problem: unknown) => {
    revoked.current = true;
    pulse.current = undefined;
    older.current?.abort();
    forgetChat(friendId);
    discardFriend(friendId);
    commit({ history: [], delivered: [] });
    setMarks({});
    setFriend(noFriend);
    setMore(false);
    setLoading(false);
    setLoadingOlder(false);
    setFailure(messageError(problem, t('Sohbet artık erişilebilir değil.')));
    setForbidden(true);
    onRevoked();
  }, [commit, friendId, onRevoked]);

  useEffect(() => {
    if (!active || !bearer || !meId || forbidden) return undefined;
    const controller = new AbortController();
    const request = { bearer, signal: controller.signal };
    let timer: ReturnType<typeof setTimeout> | undefined;
    let busy = false;
    let failures = 0;
    lastActive.current = Date.now();
    async function next() {
      if (busy || controller.signal.aborted || revoked.current) return;
      busy = true;
      clearTimeout(timer);
      const after = cursorId();
      const read = needsRead.current;
      const opening = !loaded.current;
      let wait: number | undefined;
      try {
        const page = await listFriendMessages(friendId, request, after ? { direction: 'after', id: after } : undefined, { read, pulse: pulse.current, open: opening });
        if (controller.signal.aborted || revoked.current) return;
        failures = 0;
        if (read) needsRead.current = false;
        if (!after) setMore(page.hasMore);
        if (page.level) setLevel(page.level);
        if (page.pinned !== undefined) setPrefs({ pinned: page.pinned, mutedUntil: page.mutedUntil ?? 0 });
        const theirs = page.messages.filter((message) => message.senderId !== meId).length;
        if (!opening) for (const message of page.messages) if (!keyOf.has(message.id)) fresh.add(message.id);
        const ids = new Set(page.messages.map((message) => message.id));
        const { delivered } = store.current;
        let history = append(store.current.history, page.messages);
        let sent = delivered.some((message) => ids.has(message.id)) ? delivered.filter((message) => !ids.has(message.id)) : delivered;
        if (page.unsent || page.edits) {
          const gone = new Set(page.unsent);
          const edits = new Map((page.edits ?? []).map((item) => [item.id, item.text]));
          history = revise(history, gone, edits);
          sent = revise(sent, gone, edits);
        }
        commit({ history, delivered: sent });
        if (!asked.current && page.myReadAt) setUnreadFrom(history.find((message) => message.senderId !== meId && message.createdAt > (page.myReadAt ?? 0))?.id);
        asked.current = true;
        if (theirs) {
          lastActive.current = Date.now();
          // Okunmadan gelen mesaj hemen bir sonraki istekte okundu işaretlenir.
          if (!read) { needsRead.current = true; wait = 200; }
          if (!opening) { haptics.light(); setIncoming((count) => count + theirs); }
        }
        if (page.friendTyping) lastActive.current = Date.now();
        setFriend((current) => {
          const now: FriendState = { typing: Boolean(page.friendTyping), online: Boolean(page.friendOnline), seenAt: page.friendSeenAt ?? 0, readAt: page.friendReadAt ?? 0 };
          return current.typing === now.typing && current.online === now.online && current.seenAt === now.seenAt && current.readAt === now.readAt ? current : now;
        });
        if (page.hearts && Date.now() - markLock.current > 2_500) {
          pulse.current = page.pulse;
          setMarks(Object.fromEntries(Object.entries(page.hearts).map(([id, members]) =>
            [id, Object.fromEntries(members.map((member) => [member, page.emojis?.[id]?.[member] ?? HEART]))])));
        }
        if (after && page.hasMore) wait = 60;
        else loaded.current = true;
        setFailure(undefined);
        resumeOutbox();
      } catch (problem) {
        if (controller.signal.aborted || revoked.current) return;
        if (endsAccess(problem)) { revoke(problem); return; }
        setFailure(messageError(problem, t('Mesajlar yüklenemedi.')));
        wait = [3_000, 6_000, 12_000, 20_000][Math.min(failures, 3)];
        failures += 1;
      } finally {
        busy = false;
        if (!controller.signal.aborted && !revoked.current) {
          setLoading(false);
          timer = setTimeout(() => { void next(); }, wait ?? pollDelay(Date.now() - lastActive.current));
        }
      }
    }
    wake.current = () => { void next(); };
    const stopPush = onNotificationReceived((data) => {
      if (data.type !== 'message' || data.userId !== friendId) return;
      lastActive.current = Date.now();
      wake.current();
    });
    void next();
    return () => {
      controller.abort();
      clearTimeout(timer);
      stopPush();
      wake.current = () => undefined;
      older.current?.abort();
      older.current = undefined;
      setLoadingOlder(false);
      if (!revoked.current && store.current.history.length) {
        rememberChat(friendId, { history: store.current.history, more: latest.current.more, marks: latest.current.marks, pulse: pulse.current, friendReadAt: latest.current.readAt });
      }
    };
  }, [active, bearer, commit, forbidden, fresh, friendId, keyOf, meId, refresh, revoke]);

  useEffect(() => onDelivered((to, clientId, message) => {
    if (to !== friendId || revoked.current) return;
    keyOf.set(message.id, clientId);
    const { history, delivered } = store.current;
    if (!history.some((entry) => entry.id === message.id)) commit({ history, delivered: append(delivered, [message]) });
    lastActive.current = Date.now();
  }), [commit, friendId, keyOf]);

  const has = (id: string) => store.current.history.some((message) => message.id === id) || store.current.delivered.some((message) => message.id === id);
  /** Önceki sayfa; `until` verilirse aranan mesaja kadar tek istekte. Yeni mesaj gelmediyse false. */
  const loadOlder = useCallback(async (until?: string) => {
    const first = store.current.history[0]?.id;
    if (!first || !bearer || !latest.current.more || revoked.current || older.current) return false;
    const controller = new AbortController();
    older.current = controller;
    setLoadingOlder(true);
    try {
      const page = await listFriendMessages(friendId, { bearer, signal: controller.signal }, { direction: 'before', id: first, until });
      if (controller.signal.aborted || revoked.current) return false;
      const { history, delivered } = store.current;
      commit({ history: append(page.messages, history), delivered });
      latest.current.more = page.hasMore;
      setMore(page.hasMore);
      return page.messages.length > 0;
    } catch (problem) {
      if (!controller.signal.aborted && !revoked.current) {
        if (endsAccess(problem)) revoke(problem);
        else setFailure(messageError(problem, t('Önceki mesajlar yüklenemedi.')));
      }
      return false;
    } finally {
      if (older.current === controller) { older.current = undefined; setLoadingOlder(false); }
    }
  }, [bearer, commit, friendId, revoke]);
  /** Alıntı ya da arama sonucu listede yoksa ona kadar olan mesajları getirir. */
  const reach = useCallback(async (id: string) => {
    for (let tries = 0; tries < 8 && !has(id); tries += 1) if (!await loadOlder(id)) break;
    return has(id);
  }, [loadOlder]);

  const react = useCallback((message: FriendMessage, emoji: string | undefined) => {
    if (!bearer || !meId) return;
    markLock.current = Date.now();
    lastActive.current = Date.now();
    setMarks((current) => {
      const { [meId]: _mine, ...others } = current[message.id] ?? {};
      return { ...current, [message.id]: emoji ? { ...others, [meId]: emoji } : others };
    });
    if (emoji) haptics.light(); else haptics.selection();
    void setMessageReaction(friendId, message.id, emoji, bearer).catch(() => { markLock.current = 0; pulse.current = undefined; });
  }, [bearer, friendId, meId]);
  const unsend = useCallback(async (message: FriendMessage) => {
    if (!bearer) return;
    await unsendFriendMessage(friendId, message.id, bearer);
    const gone = new Set([message.id]);
    commit({ history: revise(store.current.history, gone, new Map()), delivered: revise(store.current.delivered, gone, new Map()) });
  }, [bearer, commit, friendId]);
  const edit = useCallback(async (message: FriendMessage, text: string) => {
    if (!bearer) return;
    const edits = new Map([[message.id, text]]);
    commit({ history: revise(store.current.history, new Set(), edits), delivered: revise(store.current.delivered, new Set(), edits) });
    try {
      await editFriendMessage(friendId, message.id, text, bearer);
    } catch (problem) {
      const undo = (list: FriendMessage[]) => list.map((item) => (item.id === message.id ? message : item));
      commit({ history: undo(store.current.history), delivered: undo(store.current.delivered) });
      throw problem;
    }
  }, [bearer, commit, friendId]);

  const reload = useCallback(() => {
    revoked.current = false;
    setForbidden(false);
    setFailure(undefined);
    setLoading(!store.current.history.length);
    setRefresh((value) => value + 1);
  }, []);
  const list = useMemo(() => append(messages.history, messages.delivered), [messages]);
  return { messages: list, marks, friend, more, loading, loadingOlder, failure, forbidden, level, prefs, setPrefs, unreadFrom, clearUnread: useCallback(() => setUnreadFrom(undefined), []),
    incoming, keyOf, fresh, touch, loadOlder, reach, react, unsend, edit, reload };
}
export type Chat = ReturnType<typeof useChat>;
