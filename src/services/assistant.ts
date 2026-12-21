import type { Place } from '../data/places';
import { getPlaceCoordinates } from '../data/places';
import { currentLanguage, t } from '../i18n';
import { api, ApiError } from './social/api';

/*
 * ORVIAN ASİSTANI (21 Aralık 2026): yer hakkında soru-cevap.
 * Model uygulamada değil, Orvian sunucusunda (Cloudflare Workers AI, server/api/ai.js) çalışır; uygulamada anahtar yok.
 * Sunucuya yalnız soru, son birkaç sohbet turu ve yerin herkese açık bilgisi (ad, tür, il/ilçe, açıklama, Vikipedi
 * özeti, konum) gider. Sunucu soruyu/yanıtı saklamaz; aynı yer + aynı soru 7 gün önbellekte tutulur.
 */

export type AssistantTurn = { role: 'user' | 'assistant'; text: string };

/** Sunucuya gönderilecek en fazla sohbet turu (sunucu da 6'dan fazlasını almaz). */
const HISTORY = 6;

export async function askAboutPlace(place: Place, question: string, history: readonly AssistantTurn[], summary?: string, signal?: AbortSignal) {
  const point = getPlaceCoordinates(place);
  const result = await api<{ answer: string; cached?: boolean }>('/v1/ai/ask', {
    method: 'POST', signal, timeoutMs: 35_000,
    body: {
      lang: currentLanguage(),
      question: question.trim(),
      history: history.slice(-HISTORY),
      place: {
        id: place.id, name: place.name, type: place.typeLabel, region: place.region, district: place.district,
        description: place.description, summary: summary?.slice(0, 1_500),
        lat: point?.latitude, lon: point?.longitude,
        openingHours: place.details?.openingHours, fee: place.details?.fee, unesco: place.details?.unesco === true,
      },
    },
  });
  return result.answer;
}

/** Hata iletisi kullanıcının dilinde (sunucunun metni Türkçe olduğundan duruma göre seçilir). */
export function assistantError(error: unknown) {
  const status = error instanceof ApiError ? error.status : -1;
  if (status === 0) return t('Bağlantı kurulamadı. İnternetini kontrol et.');
  if (status === 429) return t('Bugünlük soru hakkın doldu, biraz sonra tekrar dene.');
  if (status === 401) return t('Asistanı kullanmak için Orvian hesabınla bağlan.');
  if (status === 503) return t('Asistan şu an kullanılamıyor.');
  return t('Asistan şu an yanıt veremedi, biraz sonra tekrar dene.');
}
