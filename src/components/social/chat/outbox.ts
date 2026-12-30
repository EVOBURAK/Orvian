import AsyncStorage from '@react-native-async-storage/async-storage';
import { randomUUID } from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import { useMemo, useSyncExternalStore } from 'react';
import { AppState } from 'react-native';
import { t } from '../../../i18n';
import { haptics } from '../../../services/haptics';
import { ApiError } from '../../../services/social/api';
import { keepChatPhoto, sendFriendMessage } from '../../../services/social/messages';
import type { FriendMessage, MessageQuote, MessageStory } from '../../../services/social/messages';
import { keepVoiceFile } from '../../../services/social/voice';

/*
 * GÖNDERİM KUYRUĞU (29 Aralık 2026). Yazılan mesaj ekranda hemen görünür ve sırayla gider. Bağlantı yoksa telefonda bekler,
 * gelince kendiliğinden gönderilir; sohbet ya da uygulama kapansa da kaybolmaz. Fotoğraf ve ses uygulamanın klasörüne
 * kopyalanır. Aynı `clientId` ikinci kez gelirse sunucu kopya oluşturmaz, bu yüzden yeniden denemek güvenlidir.
 */
/** 'sending' sırada ya da gidiyor, 'waiting' bağlantı bekliyor, 'failed' sunucu geri çevirdi. */
export type Waiting = {
  clientId: string; friendId: string; text: string; createdAt: number; status: 'sending' | 'waiting' | 'failed'; error?: string; quote?: MessageQuote; story?: MessageStory;
  photo?: { file: string; width: number; height: number }; voice?: { file: string; ms: number; wave: string };
};
export type NewMessage = { text?: string; quote?: MessageQuote; story?: MessageStory; photo?: { uri: string; width: number; height: number }; voice?: { uri: string; ms: number; wave: string } };

const RETRY = [4_000, 8_000, 15_000, 30_000, 60_000];
const none: Waiting[] = [];
let owner = '';
let bearer = '';
let items: Waiting[] = none;
let running = false;
let tries = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
const watchers = new Set<() => void>();
const receivers = new Set<(friendId: string, clientId: string, message: FriendMessage) => void>();

const storageKey = (id: string) => 'roamly.tool.chat.outbox.' + id;
const folder = (id: string) => new Directory(Paths.document, 'orvian-chat', id.replace(/[^\w-]/g, ''));
/** iPhone'da uygulama klasörünün yolu güncellemeyle değişir: kayıtta yalnız dosyanın adı durur. */
export const waitingFile = (name: string) => new File(folder(owner), name).uri;
function removeFile(item: Waiting) {
  for (const name of [item.photo?.file, item.voice?.file]) {
    if (name) try { const file = new File(folder(owner), name); if (file.exists) file.delete(); } catch { /* zaten yok */ }
  }
}
function set(next: Waiting[]) {
  items = next.length ? next : none;
  watchers.forEach((watch) => watch());
  const id = owner;
  (next.length ? AsyncStorage.setItem(storageKey(id), JSON.stringify(next)) : AsyncStorage.removeItem(storageKey(id))).catch(() => undefined);
}
const change = (clientId: string, patch: Partial<Waiting>) => set(items.map((item) => (item.clientId === clientId ? { ...item, ...patch } : item)));

/** Hesap hazır olunca çağrılır: önceki açılıştan bekleyenler yüklenir ve gönderim başlar. Başka hesaba geçilince kuyruk değişir. */
export function startOutbox(nextOwner: string, nextBearer: string) {
  bearer = nextBearer;
  if (owner === nextOwner) { resumeOutbox(); return; }
  owner = nextOwner;
  items = none;
  clearTimeout(timer);
  watchers.forEach((watch) => watch());
  void AsyncStorage.getItem(storageKey(nextOwner)).then((raw) => {
    if (owner !== nextOwner) return;
    let saved: Waiting[] = [];
    try { saved = raw ? JSON.parse(raw) as Waiting[] : []; } catch { /* bozuk kayıt */ }
    // Kayıt okunurken yazılan mesaj da kaybolmasın.
    const fresh = new Set(items.map((item) => item.clientId));
    set([...saved.filter((item) => !fresh.has(item.clientId)).map((item) => (item.status === 'failed' ? item : { ...item, status: 'waiting' as const })), ...items]);
    sweep();
    resumeOutbox();
  }).catch(() => undefined);
}
export function stopOutbox() {
  if (!owner) return;
  owner = '';
  bearer = '';
  items = none;
  clearTimeout(timer);
  watchers.forEach((watch) => watch());
}
/** Kuyrukta olmayan dosyalar (yarım kalan kopya, silinen mesaj) temizlenir. */
function sweep() {
  try {
    const directory = folder(owner);
    if (!directory.exists) return;
    const used = new Set(items.flatMap((item) => [item.photo?.file, item.voice?.file]));
    for (const entry of directory.list()) if (!used.has(entry.name)) entry.delete();
  } catch { /* sonraki açılışta yeniden denenir */ }
}

/** Bağlantı geri geldiğinde: bekleyenler hemen denenir. */
export function resumeOutbox() {
  if (!items.some((item) => item.status !== 'failed')) return;
  clearTimeout(timer);
  void pump();
}
AppState.addEventListener('change', (state) => { if (state === 'active') { tries = 0; resumeOutbox(); } });

async function pump() {
  if (running || !owner || !bearer) return;
  running = true;
  const id = owner;
  try {
    for (let next = items.find((item) => item.status !== 'failed'); next; next = items.find((item) => item.status !== 'failed')) {
      const item: Waiting = next;
      try {
        const { photo, voice } = item;
        const message = await sendFriendMessage(item.friendId, { clientId: item.clientId, text: item.text, replyTo: item.quote?.id, story: item.story?.id,
          photo: photo && { base64: await new File(folder(id), photo.file).base64(), width: photo.width, height: photo.height, mimeType: 'image/jpeg' },
          voice: voice && { uri: waitingFile(voice.file), ms: voice.ms, wave: voice.wave } }, { bearer, signal: new AbortController().signal });
        if (owner !== id) return;
        tries = 0;
        if (photo) await keepChatPhoto(message.id, waitingFile(photo.file)).catch(() => undefined);
        if (voice) await keepVoiceFile(message.id, waitingFile(voice.file)).catch(() => undefined);
        if (owner !== id) return;
        receivers.forEach((receive) => receive(item.friendId, item.clientId, message));
        set(items.filter((entry) => entry.clientId !== item.clientId));
      } catch (problem) {
        if (owner !== id) return;
        const status = problem instanceof ApiError ? problem.status : -1;
        // Bağlantı yok, sunucu meşgul ya da çok hızlı gönderildi: sıradakiler de bekler, sıra bozulmaz.
        if (status === 0 || status === 401 || status === 429 || status >= 500) {
          set(items.map((entry) => (entry.status === 'sending' ? { ...entry, status: 'waiting' } : entry)));
          clearTimeout(timer);
          timer = setTimeout(() => { void pump(); }, status === 429 ? 20_000 : RETRY[Math.min(tries, RETRY.length - 1)]);
          tries += 1;
          return;
        }
        change(item.clientId, { status: 'failed', error: status === -1 ? t('Dosya telefonda bulunamadı.') : status === 404 && item.voice ? t('Sesli mesaj bu sunucuda henüz kullanılamıyor.')
          : status === 404 && item.photo ? t('Fotoğraf gönderimi bu sunucuda henüz kullanılamıyor.') : (problem as Error).message });
        haptics.error();
      }
    }
  } finally {
    running = false;
    // Hesap değişirken bırakılan gönderim yeni hesabın kuyruğunu bekletmesin.
    if (owner && owner !== id) resumeOutbox();
  }
}

// Fotoğraf kopyalanırken yazılan mesaj onun önüne geçmesin: kuyruğa ekleme sırayla yapılır.
let adding = Promise.resolve();
export function enqueue(friendId: string, content: NewMessage, clientId: string = randomUUID()) {
  adding = adding.then(() => add(friendId, content, clientId)).catch(() => { haptics.error(); });
  return adding;
}
async function add(friendId: string, content: NewMessage, clientId: string) {
  const text = content.text ?? '';
  if (!owner || (!text && !content.photo && !content.voice)) return;
  const id = owner;
  const store = async (uri: string, name: string) => {
    const directory = folder(id);
    if (!directory.exists) directory.create({ intermediates: true, idempotent: true });
    await new File(uri).copy(new File(directory, name), { overwrite: true });
    return name;
  };
  const item: Waiting = { clientId, friendId, text, createdAt: Date.now(), status: 'sending', quote: content.quote, story: content.story };
  if (content.photo) item.photo = { file: await store(content.photo.uri, clientId + '.jpg'), width: content.photo.width, height: content.photo.height };
  if (content.voice) item.voice = { file: await store(content.voice.uri, clientId + '.m4a'), ms: content.voice.ms, wave: content.voice.wave };
  if (owner !== id) return;
  set([...items, item]);
  clearTimeout(timer);
  void pump();
}
export function retryWaiting(clientId: string) { change(clientId, { status: 'sending', error: undefined }); resumeOutbox(); }
export function discardWaiting(clientId: string) {
  const item = items.find((entry) => entry.clientId === clientId);
  if (!item) return;
  set(items.filter((entry) => entry !== item));
  removeFile(item);
}
/** Arkadaşlık bitti ya da kişi engellendi: ona gidecek mesaj kalmaz. */
export function discardFriend(friendId: string) {
  const gone = items.filter((item) => item.friendId === friendId);
  if (!gone.length) return;
  set(items.filter((item) => item.friendId !== friendId));
  gone.forEach(removeFile);
}
/** Giden her mesajın sunucudaki hâli; açık sohbet bekleyen satırı bununla değiştirir. */
export function onDelivered(receive: (friendId: string, clientId: string, message: FriendMessage) => void) {
  receivers.add(receive);
  return () => { receivers.delete(receive); };
}

const subscribe = (watch: () => void) => { watchers.add(watch); return () => { watchers.delete(watch); }; };
const snapshot = () => items;
export const useAllWaiting = () => useSyncExternalStore(subscribe, snapshot, snapshot);
export function useWaiting(friendId: string) {
  const all = useAllWaiting();
  return useMemo(() => { const mine = all.filter((item) => item.friendId === friendId); return mine.length ? mine : none; }, [all, friendId]);
}
