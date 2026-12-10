import { api, apiBase, ApiError } from './api';
import type { SocialUser } from './api';

export const messageMaxLength = 1_000;
export const friendMessagePhotoMaxBytes = 900_000;
export const friendMessagePhotoMaxSide = 8_192;
export const friendMessagePhotoMaxPixels = 32_000_000;

type PhotoSize = { width: number; height: number };
export type FriendMessagePhotoUpload = PhotoSize & { base64: string; mimeType: 'image/jpeg' };
export type FriendMessage = { id: string; senderId: string; text: string; createdAt: number; photo?: PhotoSize };
export type FriendConversation = { friend: SocialUser; lastMessage: FriendMessage };
type MessageRequest = { signal: AbortSignal; bearer: string };
const chatPath = (friendId: string) => '/v1/messages/' + encodeURIComponent(friendId);

export async function listFriendConversations(request: MessageRequest) {
  const data = await api<{ conversations: FriendConversation[] }>('/v1/messages?photos=1', request);
  return data.conversations;
}

export function listFriendMessages(friendId: string, request: MessageRequest, cursor?: { direction: 'before' | 'after'; id: string }) {
  const query = cursor ? '&' + cursor.direction + '=' + encodeURIComponent(cursor.id) : '';
  return api<{ messages: FriendMessage[]; hasMore: boolean }>(chatPath(friendId) + '?photos=1' + query, request);
}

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
