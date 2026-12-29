import type { Language } from '../i18n';

/*
 * TELEFONUN KENDİ SESİYLE NAVİGASYON (30 Aralık 2026)
 * Hazır kayıtlar yalnız Türkçe ve İngilizce; öbür on dilde navigasyon sessizdi. O dillerde cümle telefonun kendi
 * sesiyle okunur: indirme ve internet gerekmez. Türkçe ve İngilizce kayıtlara dokunulmaz (iki ses birbirine karışmaz).
 */
type Speech = typeof import('expo-speech');
type Voice = { language: string; identifier?: string };
let speech: Speech | null | undefined;
function engine() {
  if (speech === undefined) try { speech = require('expo-speech') as Speech; } catch { speech = null; }
  return speech;
}

const locales: Partial<Record<Language, string>> = {
  de: 'de-DE', fr: 'fr-FR', es: 'es-ES', it: 'it-IT', ru: 'ru-RU', az: 'az-AZ', ja: 'ja-JP', zh: 'zh-CN', ko: 'ko-KR', ar: 'ar-SA',
};
/** Telefonda bulunan sesler; `null` = bu dilin sesi yok. Liste gelene kadar var sayılır. */
const chosen = new Map<string, Voice | null>();
let voices: Promise<void> | undefined;

function pick(list: Array<{ identifier: string; language: string; quality?: string }>, locale: string): Voice | null {
  const wanted = locale.toLowerCase();
  const near = list.filter((voice) => voice.language.replace('_', '-').toLowerCase().split('-')[0] === wanted.split('-')[0]);
  const rank = (voice: { language: string; quality?: string }) => (voice.language.replace('_', '-').toLowerCase() === wanted ? 2 : 0) + (voice.quality === 'Enhanced' ? 1 : 0);
  const best = near.sort((a, b) => rank(b) - rank(a))[0];
  return best ? { language: best.language.replace('_', '-'), identifier: best.identifier } : null;
}

export function loadPhoneVoices() {
  const voice = engine();
  if (!voice) return Promise.resolve();
  return voices ??= voice.getAvailableVoicesAsync().then((list) => {
    if (!list.length) return; // Android'de motor geç uyanabiliyor: liste boşsa dil koduyla denenir
    for (const [language, locale] of Object.entries(locales)) {
      // Azerbaycanca ses iPhone'da yok: Türkçe ses, Türkçe harflerle okur (`readable`).
      chosen.set(language, pick(list, locale) ?? (language === 'az' ? pick(list, 'tr-TR') : null));
    }
  }).catch(() => { voices = undefined; });
}

export function canSpeak(language: Language) {
  return Boolean(locales[language]) && chosen.get(language) !== null && Boolean(engine());
}

function readable(text: string, language: Language) {
  if (language !== 'az' || !chosen.get('az')?.language.toLowerCase().startsWith('tr')) return text;
  return text.replace(/ə/g, 'e').replace(/Ə/g, 'E').replace(/x/g, 'h').replace(/X/g, 'H').replace(/q/g, 'g').replace(/Q/g, 'G');
}

/** Okumayı başlatır; `ended` bitince, durdurulunca ya da ses açılamayınca bir kez çağrılır. Döneni çağırmak okumayı keser. */
export function speakGuidance(parts: readonly string[], language: Language, rate: number, on: { start: () => void; ended: () => void }) {
  const voice = engine();
  if (!voice) return undefined;
  let over = false;
  const end = () => { if (!over) { over = true; on.ended(); } };
  const picked = chosen.get(language);
  void voice.stop().catch(() => undefined);
  voice.speak(readable(parts.join('. '), language), {
    language: picked?.language ?? locales[language], voice: picked?.identifier, rate,
    onStart: () => { if (!over) on.start(); }, onDone: end, onStopped: end,
    onError: () => { if (!picked) chosen.set(language, null); end(); },
  });
  return () => { over = true; void voice.stop().catch(() => undefined); };
}
