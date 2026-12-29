import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Place } from '../../data/places';
import { catalogRowName, offlinePlaceById } from '../../data/turkeyPlaces';
import type { AssistantTurn } from '../../services/assistant';
import type { Spot } from '../../services/placeNames';
import type { Reading, TravelRequest, TravelResult } from '../../services/travelAssistant';

/*
 * SOHBET GEÇMİŞİ: yalnız bu telefonda, hesap başına en çok 30 konuşma. Sunucuya ya da yedeğe gitmez.
 * `roamly.tool.` önekiyle durur: Ayarlar'daki "Tüm verileri sıfırla" bunları da siler.
 */
export type VoiceNote = { ms: number; wave: string; /** Yalnız kayıt bu oturumdaysa: dosya sayfa kapanınca silinir. */ uri?: string };
export type ChatMessage = AssistantTurn & {
  id: string; at: number; voice?: VoiceNote;
  /** Yanıtın konusu: başlıktaki yer adı, kartları ve düğmeleri. */
  about?: string; topics?: Spot[]; spots?: Spot[]; others?: Spot[]; suggestions?: string[];
  request?: TravelRequest; result?: TravelResult; cut?: boolean;
};
/** `place`: yer kartında başlayan sohbet · `reading`: "aynı adlı başka yer" seçeneği ve devam soruları için son okuma. */
export type Conversation = { id: string; at: number; place?: { id: string; name: string }; messages: ChatMessage[]; request?: TravelRequest; reading?: Reading };
export type ConversationInfo = { id: string; at: number; title: string; last: string; placeId?: string; placeName?: string };

export const maxConversations = 30;
const MAX_MESSAGES = 60;
const indexKey = (owner: string) => 'roamly.tool.ai.chats.' + owner;
const chatKey = (owner: string, id: string) => 'roamly.tool.ai.chat.' + owner + '.' + id;

// ---------- saklama biçimi: gömülü veri setindeki yer yalnız kimliğiyle yazılır
type Packed = Place | { id: string; offline: true };
const pack = (place: Place): Packed => offlinePlaceById(place.id) ? { id: place.id, offline: true } : place;
const unpack = (place: Packed): Place | undefined => 'offline' in place ? offlinePlaceById(place.id) : place;

function packResult(result: TravelResult): unknown {
  if (result.kind === 'plan') return { ...result, days: result.days.map((day) => ({ ...day, stops: day.stops.map((stop) => ({ ...stop, place: pack(stop.place) })) })) };
  if (result.kind === 'stay') return { ...result, hotels: result.hotels.map((hotel) => ({ ...hotel, place: pack(hotel.place) })) };
  if (result.kind === 'route' && result.stops) return { ...result, stops: result.stops.map((stop) => ({ ...stop, place: pack(stop.place) })) };
  return result;
}
function unpackResult(result: TravelResult): TravelResult {
  if (result.kind === 'plan') return { ...result, days: result.days.map((day) => ({ ...day, stops: day.stops.flatMap((stop) => { const place = unpack(stop.place as Packed); return place ? [{ ...stop, place }] : []; }) })) };
  if (result.kind === 'route' && result.stops) return { ...result, stops: result.stops.flatMap((stop) => { const place = unpack(stop.place as Packed); return place ? [{ ...stop, place }] : []; }) };
  if (result.kind === 'stay') return { ...result, hotels: result.hotels.flatMap((hotel) => { const place = unpack(hotel.place as Packed); return place ? [{ ...hotel, place }] : []; }) };
  return result;
}
/** Veri seti güncellenince satır sırası kayar: ad tutmuyorsa sıra atılır, yer noktasıyla açılır. */
const checkRow = <T extends Spot | undefined>(spot: T): T => spot && spot.row !== undefined && catalogRowName(spot.row) !== spot.name ? { ...spot, row: undefined } : spot;
const checkRequest = <T extends TravelRequest | undefined>(request: T): T => request && { ...request, city: checkRow(request.city), from: checkRow(request.from), tour: request.tour?.map(checkRow) };

export function packConversation(conversation: Conversation): string {
  return JSON.stringify({ ...conversation, messages: conversation.messages.slice(-MAX_MESSAGES).map(({ voice, result, ...message }) => ({
    ...message, ...(voice && { voice: { ms: voice.ms, wave: voice.wave } }), ...(result && { result: packResult(result) }),
  })) });
}
export function unpackConversation(raw: string): Conversation | undefined {
  try {
    const saved = JSON.parse(raw) as Conversation;
    if (!saved?.id || !Array.isArray(saved.messages)) return undefined;
    return { ...saved, request: checkRequest(saved.request),
      reading: saved.reading && { ...saved.reading, req: checkRequest(saved.reading.req), topics: saved.reading.topics.map(checkRow), others: saved.reading.others.map(checkRow) },
      messages: saved.messages.map((message) => ({ ...message, topics: message.topics?.map(checkRow), spots: message.spots?.map(checkRow), others: message.others?.map(checkRow),
        request: checkRequest(message.request), result: message.result && unpackResult(message.result) })) };
  } catch { return undefined; }
}

const oneLine = (text: string, max: number) => { const line = text.replace(/\s+/g, ' ').trim(); return line.length > max ? line.slice(0, max).trimEnd() + '…' : line; };
export function describe(conversation: Conversation): ConversationInfo {
  const { id, at, place, messages } = conversation;
  return { id, at, title: oneLine(messages.find((message) => message.role === 'user')?.text ?? '', 80),
    last: oneLine((messages.findLast((message) => message.role === 'assistant')?.text ?? '').replace(/^#+\s*|\*\*/gm, ''), 110),
    ...(place && { placeId: place.id, placeName: place.name }) };
}

// ---------- yazmalar sırayla: aynı anda biten iki sohbet dizini ezmesin
let queue: Promise<unknown> = Promise.resolve();
const inTurn = <T>(work: () => Promise<T>): Promise<T> => { const next = queue.then(work, work); queue = next.catch(() => undefined); return next; };

export async function readConversations(owner: string): Promise<ConversationInfo[]> {
  try {
    const list = JSON.parse(await AsyncStorage.getItem(indexKey(owner)) ?? '[]') as ConversationInfo[];
    return Array.isArray(list) ? list.sort((a, b) => b.at - a.at) : [];
  } catch { return []; }
}
export async function readConversation(owner: string, id: string) {
  const raw = await AsyncStorage.getItem(chatKey(owner, id)).catch(() => null);
  return raw ? unpackConversation(raw) : undefined;
}
/** Son sohbet; `placeId` verilirse o yerin kartında kalan sohbet. */
export async function lastConversation(owner: string, placeId?: string) {
  const info = (await readConversations(owner)).find((item) => item.placeId === placeId);
  return info && readConversation(owner, info.id);
}
export const saveConversation = (owner: string, conversation: Conversation) => inTurn(async () => {
  if (!conversation.messages.length) return;
  const list = [describe(conversation), ...(await readConversations(owner)).filter((item) => item.id !== conversation.id)];
  await AsyncStorage.setItem(chatKey(owner, conversation.id), packConversation(conversation));
  await AsyncStorage.setItem(indexKey(owner), JSON.stringify(list.slice(0, maxConversations)));
  const old = list.slice(maxConversations);
  if (old.length) await AsyncStorage.multiRemove(old.map((item) => chatKey(owner, item.id)));
}).catch(() => undefined);
export const removeConversation = (owner: string, id: string) => inTurn(async () => {
  await AsyncStorage.setItem(indexKey(owner), JSON.stringify((await readConversations(owner)).filter((item) => item.id !== id)));
  await AsyncStorage.removeItem(chatKey(owner, id));
}).catch(() => undefined);
export const clearConversations = (owner: string) => inTurn(async () => {
  const list = await readConversations(owner);
  await AsyncStorage.multiRemove([indexKey(owner), ...list.map((item) => chatKey(owner, item.id))]);
}).catch(() => undefined);
