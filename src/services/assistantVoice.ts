import { setAudioModeAsync } from 'expo-audio';
import { File } from 'expo-file-system';
import { useSyncExternalStore } from 'react';
import { currentLanguage, currentLocale, t } from '../i18n';
import { api, ApiError } from './social/api';
import { stopVoice, type VoiceDraft } from './social/voice';

/*
 * SESLİ SORU VE SESLİ OKUMA (29 Aralık 2026)
 * Kayıt sunucuda yazıya çevrilir (POST /v1/ai/voice), hiçbir yerde saklanmaz. Telefondaki kopya sohbet açık kaldıkça
 * dinlenebilsin diye önbellekte durur, sayfa kapanınca silinir (`forgetRecording`).
 */
export const questionMaxMs = 60_000;

export async function transcribe(voice: VoiceDraft, signal: AbortSignal) {
  const audio = (await new File(voice.uri).base64()).replace(/\s+/g, '');
  const { text } = await api<{ text: string }>('/v1/ai/voice', { method: 'POST', signal, timeoutMs: 45_000, body: { lang: currentLanguage(), ms: Math.round(voice.ms), audio } });
  return text.trim();
}

/** Aynı kayıt yeniden gönderilince sonuç değişebilir mi (bağlantı, yoğunluk)? Anlaşılmayan kayıt yine anlaşılmaz. */
export const worthResending = (error: unknown) => !(error instanceof ApiError && [400, 413, 415, 422].includes(error.status));

export function transcribeError(error: unknown) {
  const status = error instanceof ApiError ? error.status : -1;
  if (status === 0) return t('Bağlantı kurulamadı. İnternetini kontrol et.');
  if (status === 422) return t('Söylediğin anlaşılmadı. Biraz daha yakından tekrar dene.');
  if (status === 429) return t('Çok fazla sesli soru gönderdin. Bir süre yazarak sor.');
  if (status === 413) return t('Ses kaydı çok uzun.');
  return t('Ses yazıya çevrilemedi. Tekrar dene ya da yazarak sor.');
}

export function forgetRecording(uri: string) {
  try { const file = new File(uri); if (file.exists) file.delete(); } catch { /* sistem zaten silmiş */ }
}

// ---------- sesli okuma: telefonun kendi sesi, aynı anda tek yanıt
type Speech = typeof import('expo-speech');
let speech: Speech | null | undefined;
function engine() {
  if (speech === undefined) try { speech = require('expo-speech') as Speech; } catch { speech = null; }
  return speech;
}
let reading: string | undefined;
let turn = 0;
const listeners = new Set<() => void>();
const set = (id: string | undefined) => { if (reading === id) return; reading = id; listeners.forEach((listener) => listener()); };
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };
export const useReadingAloud = (id: string) => useSyncExternalStore(subscribe, () => reading === id);

export function stopReading() {
  if (!reading) return;
  turn += 1;
  set(undefined);
  void engine()?.stop().catch(() => undefined);
}

/** `failed`: telefonda bu dilin sesi yok ya da ses açılamadı. */
export async function readAloud(id: string, text: string, failed: () => void) {
  const same = reading === id;
  stopReading();
  if (same) return;
  const voice = engine();
  if (!voice) { failed(); return; }
  stopVoice();
  const mine = turn += 1;
  set(id);
  const end = () => { if (mine === turn) set(undefined); };
  // Sessiz anahtarı açıkken de duyulsun: okumayı kullanıcı kendisi istedi.
  await setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'duckOthers', allowsRecording: false }).catch(() => undefined);
  if (mine !== turn) return;
  voice.speak(text.slice(0, Math.min(4_000, voice.maxSpeechInputLength) - 1), {
    language: currentLocale(), onDone: end, onStopped: end, onError: () => { if (mine === turn) { end(); failed(); } },
  });
}
