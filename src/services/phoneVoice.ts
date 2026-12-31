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
/** Liste yalnızca bir tercih. Eksik listede sistemin dil koduyla seçim yapmasına izin ver. */
const chosen = new Map<string, Voice | null>();
let voices: Promise<void> | undefined;

function pick(list: Array<{ identifier: string; language: string; quality?: string }>, locale: string): Voice | null {
  const wanted = locale.toLowerCase();
  const near = list.filter((voice) => voice.language?.toLowerCase().split(/[-_]/)[0] === wanted.split('-')[0]
    && !/network|notinstalled/i.test(voice.identifier));
  const rank = (voice: { language: string; quality?: string }) => (voice.language.replace('_', '-').toLowerCase() === wanted ? 2 : 0) + (voice.quality?.toLowerCase() === 'enhanced' ? 1 : 0);
  const best = near.sort((a, b) => rank(b) - rank(a))[0];
  return best ? { language: best.language.replace('_', '-'), identifier: best.identifier } : null;
}

export function loadPhoneVoices() {
  const voice = engine();
  if (!voice) return Promise.resolve();
  return voices ??= Promise.resolve().then(() => voice.getAvailableVoicesAsync()).then((list) => {
    if (!list.length) return; // Android'de motor geç uyanabiliyor: liste boşsa dil koduyla denenir
    for (const [language, locale] of Object.entries(locales)) {
      // Azerbaycanca ses iPhone'da yok: Türkçe ses, Türkçe harflerle okur (`readable`).
      chosen.set(language, pick(list, locale) ?? (language === 'az' ? pick(list, 'tr-TR') : null));
    }
  }).catch(() => undefined).finally(() => { voices = undefined; });
}

export function canSpeak(language: Language) {
  return Boolean(locales[language]) && Boolean(engine());
}

function readable(text: string, language: Language) {
  if (language !== 'az' || !chosen.get('az')?.language.toLowerCase().startsWith('tr')) return text;
  return text.replace(/ə/g, 'e').replace(/Ə/g, 'E').replace(/x/g, 'h').replace(/X/g, 'H').replace(/q/g, 'g').replace(/Q/g, 'G');
}

// Stop and start are asynchronous on both platforms. Never let a late stop
// from the previous instruction cancel a newer one.
let stopping: Promise<void> = Promise.resolve();
function halt(voice: Speech) {
  const previous = stopping;
  const next = Promise.resolve().then(() => voice.stop()).catch(() => undefined);
  stopping = Promise.all([previous, next]).then(() => undefined);
  return stopping;
}

export function speakGuidance(parts: readonly string[], language: Language, rate: number, on: {
  start: () => void; ended: () => void; failed?: () => void;
}) {
  const voice = engine();
  const locale = locales[language];
  if (!voice || !locale) return;
  let over = false;
  let attempt = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const finish = (failed = false) => {
    if (over) return;
    over = true;
    clearTimeout(timer);
    if (failed) on.failed?.();
    on.ended();
  };
  const run = async (retry: boolean) => {
    const id = ++attempt;
    const current = () => !over && attempt === id;
    let started = false;
    const failure = () => {
      if (!current()) return;
      clearTimeout(timer);
      if (started || retry) { void halt(voice); finish(!started); return; }
      // A stale enhanced voice ID is common after a language pack change.
      chosen.delete(language);
      void run(true);
    };
    try {
      await halt(voice);
      if (!current()) return;
      const { applyAudioMode } = require('./audioMode') as typeof import('./audioMode');
      const { setIsAudioActiveAsync } = require('expo-audio') as typeof import('expo-audio');
      await applyAudioMode().catch(() => undefined);
      if (!current()) return;
      await setIsAudioActiveAsync(true).catch(() => undefined);
      if (!current()) return;
      const picked = retry ? undefined : chosen.get(language);
      const text = readable(parts.join('. '), language);
      timer = setTimeout(failure, retry ? 2300 : 1400);
      voice.speak(text, {
        language: picked?.language ?? locale,
        ...(picked?.identifier ? { voice: picked.identifier } : {}),
        rate, useApplicationAudioSession: true,
        onStart: () => {
          if (!current() || started) return;
          clearTimeout(timer);
          started = true;
          on.start();
        },
        onDone: () => { if (current()) finish(); },
        onStopped: () => { if (current()) finish(); },
        onError: failure,
      });
    } catch { failure(); }
  };
  void run(false);
  return () => {
    if (over) return;
    over = true;
    clearTimeout(timer);
    void halt(voice);
  };
}
