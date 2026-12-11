import { api, apiBase, ApiError } from './api';
import type { SocialUser } from './api';

export const messageMaxLength = 1_000;
export const friendMessagePhotoMaxBytes = 900_000;
export const friendMessagePhotoMaxSide = 8_192;
export const friendMessagePhotoMaxPixels = 32_000_000;

type PhotoSize = { width: number; height: number };
export type FriendMessagePhotoUpload = PhotoSize & { base64: string; mimeType: 'image/jpeg' };
export type FriendMessage = { id: string; senderId: string; text: string; createdAt: number; photo?: PhotoSize };
export type FriendConversation = { friend: SocialUser; lastMessage: FriendMessage; unread?: number };
/** Sohbet sayfası: mesajlar + arkadaşın okuduğu an, "yazıyor…" ve kalpler (11 Aralık 2026; eski sunucuda yok). */
export type FriendMessagePage = { messages: FriendMessage[]; hasMore: boolean; friendReadAt?: number; friendTyping?: boolean;
  hearts?: Record<string, string[]> };
type MessageRequest = { signal: AbortSignal; bearer: string };
const chatPath = (friendId: string) => '/v1/messages/' + encodeURIComponent(friendId);

export async function listFriendConversations(request: MessageRequest) {
  const data = await api<{ conversations: FriendConversation[] }>('/v1/messages?photos=1', request);
  return data.conversations;
}

export function listFriendMessages(friendId: string, request: MessageRequest, cursor?: { direction: 'before' | 'after'; id: string }, read?: boolean) {
  const query = (cursor ? '&' + cursor.direction + '=' + encodeURIComponent(cursor.id) : '') + (read ? '&read=1' : '');
  return api<FriendMessagePage>(chatPath(friendId) + '?photos=1' + query, request);
}

/** "Yazıyor…" sinyali (çağıran en çok 4 sn'de bir gönderir). Hata yutulur. */
export function sendTyping(friendId: string, bearer: string) {
  return api(chatPath(friendId) + '/typing', { bearer, method: 'POST', body: {} }).catch(() => undefined);
}

/** Mesaja kalp koy / kaldır. */
export function setMessageHeart(friendId: string, messageId: string, on: boolean, bearer: string) {
  return api(chatPath(friendId) + '/' + encodeURIComponent(messageId) + '/heart', { bearer, method: 'POST', body: { on } });
}

/** Ekranda açık sohbetin arkadaşı: o kişiden gelen mesaj bildirimi ön planda afiş göstermez. */
let openChatFriend: string | undefined;
export function setOpenChat(friendId: string | undefined) { openChatFriend = friendId; }
export function isChatOpen(friendId: string | undefined) { return Boolean(friendId) && friendId === openChatFriend; }

export async function sendFriendMessage(friendId: string, text: string, clientId: string, request: MessageRequest, photo?: FriendMessagePhotoUpload) {
  const data = await api<{ message: FriendMessage }>(chatPath(friendId) + (photo ? '/photo' : ''), {
    ...request, method: 'POST', body: { text, clientId, photo }, timeoutMs: photo ? 25_000 : undefined,
  });
  return data.message;
}

function friendMessagePhotoSource(friendId: string, messageId: string, bearer: string) {
  return {
    uri: apiBase + chatPath(friendId) + '/' + encodeURIComponent(messageId) + '/photo',
    headers: { Authorization: 'Bearer ' + bearer },
  };
}

export async function loadFriendMessagePhoto(friendId: string, messageId: string, { bearer, signal }: MessageRequest): Promise<string> {
  if (!apiBase || !bearer) throw new ApiError('Oturum yok', 401);
  const source = friendMessagePhotoSource(friendId, messageId, bearer);
  const controller = new AbortController();
  const cancel = () => controller.abort();
  signal.addEventListener('abort', cancel);
  if (signal.aborted) cancel();
  const timeout = setTimeout(cancel, 15_000);
  try {
    const response = await fetch(source.uri, { headers: source.headers, signal: controller.signal });
    if (!response.ok) throw new ApiError('Fotoğraf yüklenemedi.', response.status);
    if (response.headers.get('Content-Type')?.split(';')[0] !== 'image/jpeg'
        || Number(response.headers.get('Content-Length')) > friendMessagePhotoMaxBytes) {
      throw new ApiError('Fotoğraf okunamadı.', 415);
    }
    const blob = await response.blob();
    if (blob.size < 1 || blob.size > friendMessagePhotoMaxBytes) throw new ApiError('Fotoğraf okunamadı.', 415);
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      const abort = () => reader.abort();
      reader.onloadend = () => {
        controller.signal.removeEventListener('abort', abort);
        if (typeof reader.result === 'string' && !controller.signal.aborted) resolve(reader.result);
        else reject(new ApiError('Fotoğraf yüklenemedi.', 0));
      };
      if (controller.signal.aborted) { reject(new ApiError('Fotoğraf yüklenemedi.', 0)); return; }
      controller.signal.addEventListener('abort', abort);
      reader.readAsDataURL(blob);
    });
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener('abort', cancel);
  }
}
