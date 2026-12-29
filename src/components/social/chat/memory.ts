import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import type { FriendInbox, FriendMessage } from '../../../services/social/messages';

/*
 * Sohbetin telefonda kalan bilgisi (29 Aralık 2026).
 * Taslaklar sohbet başına telefonda saklanır. Okunan son mesajlar yalnız uygulama açıkken bellekte durur, diske yazılmaz:
 * sohbet yeniden açılınca boş ekran yerine hemen onlar görünür. Hesap değişince ikisi de bırakılır.
 */
export type OpenChat = { history: FriendMessage[]; more: boolean; marks: Record<string, Record<string, string>>; pulse?: number; friendReadAt: number };
const KEEP_MESSAGES = 60;
const KEEP_CHATS = 15;
let owner = '';
let drafts: Record<string, string> = {};
let saving: ReturnType<typeof setTimeout> | undefined;
const chats = new Map<string, OpenChat>();
let inbox: FriendInbox | undefined;
const watchers = new Set<() => void>();
const storageKey = (id: string) => 'roamly.tool.chat.drafts.' + id;
const tell = () => watchers.forEach((watch) => watch());

export function openMemory(nextOwner: string) {
  if (owner === nextOwner) return;
  flushDrafts();
  owner = nextOwner;
  drafts = {};
  chats.clear();
  inbox = undefined;
  tell();
  if (!nextOwner) return;
  void AsyncStorage.getItem(storageKey(nextOwner)).then((raw) => {
    if (owner !== nextOwner || !raw) return;
    try { drafts = { ...JSON.parse(raw) as Record<string, string>, ...drafts }; tell(); } catch { /* bozuk kayıt */ }
  }).catch(() => undefined);
}

/** Bekleyen taslağı hemen yazar; liste de ancak şimdi yenilenir (her harfte değil). */
export function flushDrafts() {
  if (!saving) return;
  clearTimeout(saving);
  saving = undefined;
  tell();
  if (owner) AsyncStorage.setItem(storageKey(owner), JSON.stringify(drafts)).catch(() => undefined);
}
export const draftOf = (friendId: string) => drafts[friendId] ?? '';
export function saveDraft(friendId: string, text: string) {
  if (text === draftOf(friendId)) return;
  const { [friendId]: _old, ...others } = drafts;
  drafts = text.trim() ? { ...others, [friendId]: text } : others;
  clearTimeout(saving);
  saving = setTimeout(flushDrafts, 700);
}
const subscribe = (watch: () => void) => { watchers.add(watch); return () => { watchers.delete(watch); }; };
const snapshot = () => drafts;
export const useDrafts = () => useSyncExternalStore(subscribe, snapshot, snapshot);

export const rememberedChat = (friendId: string) => chats.get(friendId);
export function rememberChat(friendId: string, chat: OpenChat) {
  chats.delete(friendId);
  const cut = chat.history.length > KEEP_MESSAGES;
  chats.set(friendId, { ...chat, history: cut ? chat.history.slice(-KEEP_MESSAGES) : chat.history, more: chat.more || cut });
  if (chats.size > KEEP_CHATS) chats.delete(chats.keys().next().value!);
}
export function forgetChat(friendId: string) { chats.delete(friendId); saveDraft(friendId, ''); flushDrafts(); }
export const rememberedInbox = () => inbox;
export function rememberInbox(next: FriendInbox | undefined) { inbox = next; }
