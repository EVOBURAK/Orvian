import { Directory, File, Paths } from 'expo-file-system';
import { api, apiBase, sendFile } from './api';
import type { SocialUser } from './api';

export const messageMaxLength = 1_000;
export const friendMessagePhotoMaxBytes = 900_000;
export const friendMessagePhotoMaxSide = 8_192;
export const friendMessagePhotoMaxPixels = 32_000_000;

type PhotoSize = { width: number; height: number };
export type FriendMessagePhotoUpload = PhotoSize & { base64: string; mimeType: 'image/jpeg' };
/** Sesli mesaj: süresi ve baloncukta çizilen ses yükseklikleri (services/social/voice.ts). */
export type MessageVoice = { ms: number; wave: string };
/** Yanıtlanan mesajın kısa hâli. */
export type MessageQuote = { id: string; senderId: string; text: string; photo?: boolean; voiceMs?: number; unsent?: boolean };
/** Hikâyeye yazılan yanıt. Hikâyenin süresi geçtiyse `photo` boş gelir. */
export type MessageStory = { id: string; authorId: string; photo: string | null };
/** Sunucu fotoğrafın yolunu verir (/m/…), kuyruktaki mesajda tam adres durur. */
export const storyPhotoUri = (story: MessageStory) => story.photo?.startsWith('/') ? apiBase + story.photo : story.photo;
export type FriendMessage = { id: string; senderId: string; text: string; createdAt: number; photo?: PhotoSize; voice?: MessageVoice;
  replyTo?: MessageQuote; unsent?: boolean; edited?: boolean; story?: MessageStory };
/** Mesaja bırakılabilen tepkiler (server/api/worker.js REACTIONS ile aynı). */
export const reactions = ['❤️', '👍', '😂', '😮', '😢', '🙏'];
/** Sunucunun düzenleme, arama, sabitleme ve çevrimiçi bilgisini tanıdığı ilk `level`. Eski sunucuda alan yoktur, bunlar gösterilmez. */
export const chatLevel = 3;
/** Mesaj gönderildikten sonra bu süre içinde düzenlenebilir (server/api/messages.js EDIT_MS). */
export const editWindowMs = 15 * 60_000;
/** "Her zaman" sessize alınan sohbet: sunucu bunu 2100 yılı olarak yazar. */
export const mutedForever = (until: number) => until > 4e12;
export type ChatSettings = { presence: boolean; receipts: boolean };
/** `pinned`…`friendReadAt`: yalnız `chatLevel` destekleyen sunucudan gelir. */
export type FriendConversation = { friend: SocialUser; lastMessage: FriendMessage; unread?: number;
  pinned?: boolean; mutedUntil?: number; online?: boolean; typing?: boolean; friendReadAt?: number };
export type FriendInbox = { conversations: FriendConversation[]; level?: number; now?: number; settings?: ChatSettings };
/**
 * Sohbet sayfası: mesajlar + arkadaşın okuduğu an, "yazıyor…" ve tepkiler. `hearts`: tepki bırakanlar, `emojis`: kalpten başka
 * bir şey bırakanlarınki. `unsent`: geri alınan mesajlar. `pulse`: bunların en son değiştiği an; aynı değer geri gönderilirse
 * sunucu tekrar yollamaz. `myReadAt`: bu sohbeti en son okuduğum an ("Yeni mesajlar" çizgisi için, yalnız açılışta).
 * `edits`: son düzeltilen mesajlar. `friendSeenAt`: son görülme; bilgisini paylaşmıyorsa 0. `now`: sunucunun saati.
 */
export type FriendMessagePage = { messages: FriendMessage[]; hasMore: boolean; friendReadAt?: number; friendTyping?: boolean;
  hearts?: Record<string, string[]>; emojis?: Record<string, Record<string, string>>; unsent?: string[]; edits?: { id: string; text: string }[]; pulse?: number; myReadAt?: number;
  level?: number; now?: number; friendOnline?: boolean; friendSeenAt?: number; receipts?: boolean; pinned?: boolean; mutedUntil?: number };
type MessageRequest = { signal: AbortSignal; bearer: string };
const chatPath = (friendId: string) => '/v1/messages/' + encodeURIComponent(friendId);
/** Bu sürüm fotoğrafı, sesi, yanıtı ve geri almayı tanır; sunucu onları metne çevirmeden yollar. */
const rich = '?photos=1&v=2';

/** Sohbet listesi. Yalnız uygulama öndeyken sorulur; çevrimiçi bilgisi (`here`) bu isteğin yanında gider. */
export function listFriendConversations(request: MessageRequest) {
  return api<FriendInbox>('/v1/messages' + rich + '&here=1', request);
}

/** `open`: sohbet eldeki mesajlarla açıldı, okuma anı da gelsin. `until`: aranan mesaja kadar tek istekte in. */
export function listFriendMessages(friendId: string, request: MessageRequest, cursor?: { direction: 'before' | 'after'; id: string; until?: string },
  { read, pulse, open }: { read?: boolean; pulse?: number; open?: boolean } = {}) {
  const query = (cursor ? '&' + cursor.direction + '=' + encodeURIComponent(cursor.id) : '') + (cursor?.until ? '&until=' + encodeURIComponent(cursor.until) : '')
    + (cursor?.direction === 'before' ? '' : '&here=1') + (read ? '&read=1' : '') + (open ? '&open=1' : '') + (pulse === undefined ? '' : '&pulse=' + pulse);
  return api<FriendMessagePage>(chatPath(friendId) + rich + query, request);
}

/** Kendi yazdığın metni ya da fotoğraf açıklamasını düzelt. */
export function editFriendMessage(friendId: string, messageId: string, text: string, bearer: string) {
  return api<{ text: string }>(chatPath(friendId) + '/' + encodeURIComponent(messageId), { bearer, method: 'PATCH', body: { text } });
}
/** Sabitle ya da sessize al. `mute` dakika: 0 sessizi kaldırır, -1 her zaman. */
export function saveChatPrefs(friendId: string, prefs: { pinned?: boolean; mute?: number }, bearer: string) {
  return api<{ pinned: boolean; mutedUntil: number }>(chatPath(friendId) + '/prefs', { bearer, method: 'POST', body: prefs });
}
/** Çevrimiçi ve okundu bilgisi. Karşılıklı: kapatan başkasınınkini de görmez. */
export async function saveChatSettings(settings: Partial<ChatSettings>, bearer: string) {
  return (await api<{ settings: ChatSettings }>('/v1/messages/settings', { bearer, method: 'POST', body: settings })).settings;
}
export type FoundMessage = { id: string; friendId: string; senderId: string; text: string; createdAt: number; photo?: boolean };
/** Mesajlarda arama; `friendId` yoksa bütün sohbetlerde. */
export async function searchFriendMessages(query: string, request: MessageRequest, friendId?: string) {
  return (await api<{ messages: FoundMessage[] }>((friendId ? chatPath(friendId) : '/v1/messages') + '/search?q=' + encodeURIComponent(query), request)).messages;
}

/** "Yazıyor…" sinyali (çağıran en çok 4 sn'de bir gönderir). Hata yutulur. */
export function sendTyping(friendId: string, bearer: string) {
  return api(chatPath(friendId) + '/typing', { bearer, method: 'POST', body: {} }).catch(() => undefined);
}

/** Mesaja tepki bırak; `emoji` yoksa tepkini kaldırır. */
export function setMessageReaction(friendId: string, messageId: string, emoji: string | undefined, bearer: string) {
  return api(chatPath(friendId) + '/' + encodeURIComponent(messageId) + '/heart', { bearer, method: 'POST', body: emoji ? { on: true, emoji } : { on: false } });
}

/** Kendi mesajını iki taraftan geri al. */
export function unsendFriendMessage(friendId: string, messageId: string, bearer: string) {
  return api(chatPath(friendId) + '/' + encodeURIComponent(messageId), { bearer, method: 'DELETE' });
}

/** Ekranda açık sohbetin arkadaşı: o kişiden gelen mesaj bildirimi ön planda afiş göstermez. */
let openChatFriend: string | undefined;
export function setOpenChat(friendId: string | undefined) { openChatFriend = friendId; }
export function isChatOpen(friendId: string | undefined) { return Boolean(friendId) && friendId === openChatFriend; }

export type OutgoingMessage = { clientId: string; text: string; replyTo?: string; story?: string; photo?: FriendMessagePhotoUpload; voice?: MessageVoice & { uri: string } };
export async function sendFriendMessage(friendId: string, { clientId, text, replyTo, photo, voice, story }: OutgoingMessage, request: MessageRequest) {
  if (voice) {
    const query = '&clientId=' + clientId + '&ms=' + Math.round(voice.ms) + '&wave=' + voice.wave + (replyTo ? '&replyTo=' + encodeURIComponent(replyTo) : '');
    const data = await sendFile(voice.uri, chatPath(friendId) + '/voice' + rich + query, 'POST', { type: 'audio/mp4', bearer: request.bearer, failed: 'Sesli mesaj gönderilemedi.' });
    return (data as unknown as { message: FriendMessage }).message;
  }
  const data = await api<{ message: FriendMessage }>(chatPath(friendId) + (photo ? '/photo' : '') + rich, {
    ...request, method: 'POST', body: { text, clientId, photo, replyTo, story }, timeoutMs: photo ? 25_000 : undefined,
  });
  return data.message;
}

export function friendMessageVoiceSource(friendId: string, messageId: string, bearer: string) {
  return { uri: apiBase + chatPath(friendId) + '/' + encodeURIComponent(messageId) + '/voice', headers: { Authorization: 'Bearer ' + bearer } };
}

/*
 * Sohbet fotoğrafları dosyaya iner; yalnız önbellekte durur ve Mesajlar kapanınca silinir (`clearChatPhotos`).
 * Aynı anda en çok üç fotoğraf iner, ekrandaki bir fotoğraf iki kez istenmez.
 */
const photoFolder = () => new Directory(Paths.cache, 'orvian-chat-photos');
const photoFiles = new Map<string, string>();
const photoJobs = new Map<string, Promise<string>>();
const photoQueue: (() => void)[] = [];
let photoLoads = 0;
/** İnmiş fotoğrafın yeri; ilk çizimde boş kutu görünmez. */
export const knownChatPhoto = (messageId: string) => photoFiles.get(messageId);
function photoTarget(messageId: string) {
  const folder = photoFolder();
  if (!folder.exists) folder.create({ intermediates: true, idempotent: true });
  return new File(folder, messageId.replace(/[^\w-]/g, '') + '.jpg');
}
/** Az önce gönderilen fotoğraf yeniden indirilmez. */
export async function keepChatPhoto(messageId: string, uri: string) {
  const target = photoTarget(messageId);
  await new File(uri).move(target, { overwrite: true });
  photoFiles.set(messageId, target.uri);
}
export function loadChatPhoto(friendId: string, messageId: string, bearer: string): Promise<string> {
  const ready = photoFiles.get(messageId);
  if (ready) return Promise.resolve(ready);
  const running = photoJobs.get(messageId);
  if (running) return running;
  const job = (async () => {
    if (photoLoads >= 3) await new Promise<void>((go) => photoQueue.push(go));
    photoLoads += 1;
    try {
      const target = photoTarget(messageId);
      // Yarım kalan indirme geçerli bir fotoğraf sanılmasın: önce ayrı bir dosyaya iner.
      const part = new File(photoFolder(), target.name + '.part');
      await File.downloadFileAsync(apiBase + chatPath(friendId) + '/' + encodeURIComponent(messageId) + '/photo', part, { headers: { Authorization: 'Bearer ' + bearer }, idempotent: true });
      await part.move(target, { overwrite: true });
      photoFiles.set(messageId, target.uri);
      return target.uri;
    } finally {
      photoLoads -= 1;
      photoQueue.shift()?.();
    }
  })().finally(() => { photoJobs.delete(messageId); });
  photoJobs.set(messageId, job);
  return job;
}
export function clearChatPhotos() {
  photoFiles.clear();
  try { const folder = photoFolder(); if (folder.exists) folder.delete(); } catch { /* sistem zaten silmiş */ }
}
