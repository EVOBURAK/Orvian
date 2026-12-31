import type { Place } from '../data/places';
import { getPlaceCoordinates } from '../data/places';
import { quotas } from '../data/plus';
import { currentLanguage, t } from '../i18n';
import { todayISO } from './dates';
import type { Spot } from './placeNames';
import { formatDuration } from './routing';
import { api, apiBase, ApiError, apiToken, limitHeader, serverText } from './social/api';
import { isEmptyResult, type gatherFacts, type Reading, type TravelRequest, type TravelResult } from './travelAssistant';
import { stopLine } from './routeStops';
import { asks, placeFacts, seasonLine, SUMMARY_MAX, themedPlaces, todayLine } from './travelFacts';

/*
 * ORVIAN ASİSTANI: soru-cevap (21 Aralık 2026), sohbet biçimi ve akan yanıt (29 Aralık 2026).
 * Model uygulamada değil, Orvian sunucusunda (Cloudflare Workers AI, server/api/ai.js) çalışır; uygulamada anahtar yok.
 * Sunucuya yalnız soru, sohbetin son turları ve sorulan yerin herkese açık bilgisi gider (travelFacts.ts). Kullanıcının
 * konumu ve ondan hesaplanan mesafeler GÖNDERİLMEZ. Sunucu soruyu ve yanıtı saklamaz; aynı yer + aynı ilk soru 7 gün önbellekte tutulur.
 */

export type AssistantTurn = { role: 'user' | 'assistant'; text: string };
/** `cut`: bağlantı koptu, yanıtın gelen kısmı gösterilir. */
export type AssistantAnswer = { text: string; suggestions: string[]; cut?: boolean };
export type AnswerOptions = {
  signal?: AbortSignal;
  /** Yanıt yazıldıkça o ana kadarki metnin tamamıyla çağrılır. Akış yoksa hiç çağrılmayabilir. */
  onText?: (text: string) => void;
  /** "Yeniden sor": sunucunun önbelleğindeki yanıt kullanılmaz. */
  fresh?: boolean;
};

const HISTORY = 10;
/** Bayt. Yayındaki eski sunucu 16 KB'tan büyük isteği almaz; yerin bilgisiyle birlikte altında kalınır. */
const HISTORY_BYTES = 7_000;
const FIRST_BYTE_MS = 45_000;
const NEXT_BYTE_MS = 20_000;

function byteLength(text: string) {
  let bytes = 0;
  for (let i = 0; i < text.length; i += 1) { const code = text.charCodeAt(i); bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : 3; }
  return bytes;
}
const shorten = (text: string, max: number) => text.length <= max ? text : text.slice(0, max).replace(/\s+\S*$/, '') + '…';

/** Sunucuya giden son turlar: en yenisi önce sığdırılır, sohbet hep kullanıcının sorusuyla başlar. */
export function recentTurns(turns: readonly AssistantTurn[]): AssistantTurn[] {
  const kept: AssistantTurn[] = [];
  let left = HISTORY_BYTES;
  for (let i = turns.length - 1; i >= 0 && kept.length < HISTORY; i -= 1) {
    const { role } = turns[i];
    const text = shorten(turns[i].text.trim(), role === 'user' ? 500 : 900);
    if (!text) continue;
    left -= byteLength(text) + 32;
    if (left < 0) break;
    kept.unshift({ role, text });
  }
  while (kept[0]?.role === 'assistant') kept.shift();
  return kept;
}

type Raw = { answer?: unknown; suggestions?: unknown; error?: unknown; plus?: unknown; d?: unknown };
function answerOf(data: Raw, cut = false): AssistantAnswer {
  const text = typeof data.answer === 'string' ? data.answer.trim() : '';
  if (!text) throw new ApiError('Asistan şu an yanıt veremedi, biraz sonra tekrar dene.', 502);
  return { text, suggestions: Array.isArray(data.suggestions) ? data.suggestions.filter((item): item is string => typeof item === 'string' && item.length > 2).slice(0, 3) : [], ...(cut && { cut }) };
}

type StreamFetch = typeof import('expo/fetch')['fetch'];
/** React Native'in kendi fetch'i gövdeyi parça parça okutmaz; Expo'nunki okutur ve `expo` paketinin içinde her derlemede var. */
function streamFetch(): StreamFetch | undefined {
  try { return (require('expo/fetch') as typeof import('expo/fetch')).fetch; } catch { return undefined; }
}

async function request(payload: Record<string, unknown>, { signal, onText, fresh }: AnswerOptions): Promise<AssistantAnswer> {
  const body = { ...payload, lang: currentLanguage(), format: 2, ...(fresh && { fresh }) };
  const send = streamFetch();
  if (!send || !apiBase) return answerOf(await api<Raw>('/v1/ai/ask', { method: 'POST', signal, timeoutMs: FIRST_BYTE_MS, body }));
  const controller = new AbortController();
  const stop = () => controller.abort();
  if (signal?.aborted) stop();
  signal?.addEventListener('abort', stop);
  let timer = setTimeout(stop, FIRST_BYTE_MS);
  let text = '';
  try {
    const token = apiToken();
    const response = await send(apiBase + '/v1/ai/ask', {
      method: 'POST', credentials: 'omit', signal: controller.signal, body: JSON.stringify({ ...body, stream: true }),
      headers: { Accept: 'text/event-stream, application/json', 'Content-Type': 'application/json', 'X-Orvian-Lang': currentLanguage(), ...limitHeader(), ...(token && { Authorization: 'Bearer ' + token }) },
    });
    if (!response.ok) {
      const data = await response.json().catch(() => ({})) as Raw;
      throw new ApiError(typeof data.error === 'string' ? serverText(data.error) : t('Sunucu yanıtı: {n}', { n: response.status }), response.status, data.plus === true);
    }
    // Önbellekteki yanıt ve eski sunucu tek parça JSON döner.
    if (!response.body || !(response.headers.get('content-type') ?? '').includes('event-stream')) return answerOf(await response.json() as Raw);
    const reader = response.body.getReader();
    let buffer = '';
    for (;;) {
      clearTimeout(timer);
      timer = setTimeout(stop, NEXT_BYTE_MS);
      const { done, value } = await reader.read();
      if (value) for (let i = 0; i < value.length; i += 1) buffer += String.fromCharCode(value[i]); // olaylar ASCII
      const events = buffer.split('\n\n');
      buffer = events.pop() ?? '';
      for (const event of events) {
        if (!event.startsWith('data:')) continue;
        const data = JSON.parse(event.slice(5)) as Raw;
        if (typeof data.error === 'string') throw new ApiError(data.error, 502);
        if (typeof data.answer === 'string') return answerOf(data);
        if (typeof data.d === 'string') { text += data.d; onText?.(text); }
      }
      if (done) break;
    }
    if (text.trim()) return answerOf({ answer: text }, true);
    throw new ApiError('Asistan şu an yanıt veremedi, biraz sonra tekrar dene.', 502);
  } catch (error) {
    if (signal?.aborted) throw error;
    if (text.trim().length > 80) return answerOf({ answer: text }, true);
    throw error instanceof ApiError ? error : new ApiError('Bağlantı kurulamadı. İnternetini kontrol et.', 0);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', stop);
  }
}

/* ───────────── Yer kartı ───────────── */
export async function askAboutPlace(place: Place, question: string, history: readonly AssistantTurn[], summary?: string, options: AnswerOptions = {}) {
  const point = getPlaceCoordinates(place);
  const wants = asks(question);
  const facts = await placeFacts(place, question, summary, options.signal ?? new AbortController().signal);
  return request({
    question: question.trim(),
    history: recentTurns(history),
    place: {
      // Sunucu ilk soruyu yer kimliğiyle 7 gün saklar: hava ya da "bugün" sorusunun cevabı ertesi gün eskimiş olur.
      id: wants.weather || wants.now ? place.id + ':' + todayISO() : place.id, name: place.name, type: place.typeLabel, region: place.region, district: place.district,
      description: place.description, summary: facts,
      lat: point?.latitude, lon: point?.longitude,
      openingHours: place.details?.openingHours, fee: place.details?.fee, unesco: place.details?.unesco === true,
    },
  }, options);
}

/* ───────────── Sohbet ───────────── */
/** Ekrandaki hesabın modele anlatılması: kartlar cevabın altında durduğu için metin onları yinelemez. */
function resultText(r: TravelRequest, result: TravelResult, followUp: boolean) {
  if (result.kind === 'plan') {
    const direction = followUp
      ? 'Use this earlier itinerary to answer the latest question directly. Only repeat relevant stops. No new card was created.'
      : 'The itinerary appears below your answer. Give 1–2 highlights, a start time suggestion and a local tip. Do not repeat the list.';
    const days = result.days.map((day, i) => 'Day ' + (i + 1) + ' ' + result.bases[i].name + ' (' + day.totalMin + ' min): '
      + day.stops.map(({ place }) => place.name.slice(0, 38)).join(' → ').slice(0, 207));
    return direction + '\n' + days.join('\n');
  }
  if (followUp && result.kind === 'stay') return 'Earlier accommodation options, not live availability: ' + result.hotels.map(({ place }) => place.name).join(', ');
  if (followUp && result.kind === 'route' && r.from.key === 'konum') return 'Answer the follow-up without inferring the private origin or distance.';
  if (followUp && result.kind === 'route') return 'Earlier route: ' + r.from.name + ' → ' + r.city.name + ', ' + Math.round(result.km) + ' km, ' + result.minutes + ' min. Answer just the follow-up.';
  if (result.kind === 'stay') return 'The app lists these places to stay right below your answer (straight-line distance from the centre). Do NOT list them again; say which area suits whom and what to check before booking: ' + result.hotels.map((hotel) => hotel.place.name + ' (' + hotel.meters + ' m)').join('; ');
  if (r.from.key === 'konum') return 'The app already shows the road distance and duration to ' + r.city.name + ' from where the user is. You do not know that starting point: state no numbers and do not guess it. Give practical tips for arriving.';
  return 'The app shows this route as a card right below your answer: ' + r.from.name + ' → ' + r.city.name + ', ' + Math.round(result.km) + ' km, about ' + formatDuration(result.minutes * 60) + (r.mode === 'Araç' ? ' by car' : ' on foot')
    + '. Mention the total once at most, no list of route details. ' + (result.stops?.length
      ? 'Sights this road really passes, in driving order (km from the start), also shown on the card: ' + result.stops.map(stopLine).join('; ') + '. Recommend one or two of these and say why; name no other stops. Add one arrival tip.'
      : 'Suggest when to take a break and give one arrival tip; name a stop only if you are sure it lies on this road.');
}

type Facts = Awaited<ReturnType<typeof gatherFacts>>;
/** Bulunulan nokta: adı, koordinatı ve bilgisi hiçbir yoldan sunucuya gitmez. */
const isHere = (spot: Pick<Spot, 'key'>) => spot.key === 'konum';

/** Sohbet sorusunun sunucuya giden hâli. */
export function chatPayload(reading: Reading, result: TravelResult | undefined, gathered: Facts, question: string, turns: readonly AssistantTurn[]) {
  const { req } = reading;
  const facts = gathered.filter((item) => !isHere(item.spot));
  const [first] = facts;
  const wants = asks(question);
  const others = reading.others.filter((spot) => !isHere(spot));
  const summary = [
    result && !isEmptyResult(result) && resultText(req, result, !reading.calculate),
    result?.kind === 'plan' && 'Preferences: ' + req.days + ' day(s), up to ' + req.count + ' stops per day, '
      + (req.hours ?? 8) + ' hours/day including travel, ' + (req.mode === 'Yaya' ? 'walking' : 'driving') + ', theme ' + req.interest
      + '. Respect the latest change. If days are missing, explain the shortfall. Durations are estimates, not verified opening times.',
    reading.calculate && !result && 'No matching result was calculated. Do not claim there is a card or invent times, availability or distances. Suggest one change and ask one focused question.',
    result?.kind === 'stay' && result.offline && 'From an offline directory. No live rates or availability are known.',
    first && !req.named && 'The user did not name a place; this uses the area selected in the app (' + first.spot.name + '). Say so briefly.',
    others.length && 'Other places with the same name: ' + others.map((spot) => spot.name + ' (' + spot.province + ')').join(', ') + '. The answer is about the one in ' + req.city.province + '.',
    !first && 'The user has not named a place yet. Answer for Turkey as a whole. When you suggest places, always give their province. Do not assume a city.',
    wants.now || wants.weather ? !first && todayLine() : seasonLine(),
    !first && themedPlaces(question),
    ...facts.map((item) => (facts.length > 1 ? item.spot.name + ' (' + item.spot.province + '): ' : '') + item.text),
  ].filter((line): line is string => Boolean(line)).join('\n').slice(0, SUMMARY_MAX);
  const spot = facts.length === 1 ? first.spot : undefined;
  // Sunucu ilk soruları yer kimliğiyle önbelleğe alır: farklı bilgi ya da plan farklı kimlik ister.
  let key = 2166136261;
  for (const letter of req.mode + summary) key = Math.imul(key ^ letter.charCodeAt(0), 16777619);
  return {
    question: question.trim(), history: recentTurns(turns),
    place: {
      id: ('trip-' + (result?.kind ?? 'chat') + '-' + (spot?.key ?? 'tr') + '-' + key).slice(0, 120),
      name: (facts.length ? facts.map((item) => item.spot.name).join(', ') : 'Türkiye').slice(0, 120),
      type: spot?.type ?? (facts.length > 1 ? 'Comparison' : 'General question'), region: spot?.province, district: spot?.district,
      description: first && spot ? first.about.slice(0, 400) : undefined,
      lat: spot && spot.kind !== 'bölge' ? spot.point.latitude : undefined, lon: spot && spot.kind !== 'bölge' ? spot.point.longitude : undefined, summary,
    },
  };
}

export const askChat = (reading: Reading, result: TravelResult | undefined, facts: Facts, question: string, turns: readonly AssistantTurn[], options: AnswerOptions) =>
  request(chatPayload(reading, result, facts, question, turns), options);

/** Hata iletisi kullanıcının dilinde (sunucunun metni Türkçe olduğundan duruma göre seçilir). */
export function assistantError(error: unknown) {
  const status = error instanceof ApiError ? error.status : -1;
  if (status === 0) return t('Bağlantı kurulamadı. İnternetini kontrol et.');
  if (error instanceof ApiError && error.plus) return t('Bu haftaki {n} ücretsiz sorunu kullandın', { n: quotas.ask.n });
  if (status === 429) return t('Bugünlük soru hakkın doldu, biraz sonra tekrar dene.');
  if (status === 401) return t('Asistanı kullanmak için Orvian hesabınla bağlan.');
  if (status === 503) return t('Asistan şu an kullanılamıyor.');
  return t('Asistan şu an yanıt veremedi, biraz sonra tekrar dene.');
}
