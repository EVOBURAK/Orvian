import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { PropsWithChildren } from 'react';

/*
 * DİL DESTEĞİ (12 Aralık 2026, kullanıcı: "uygulamaya dil desteği ekle, bir sürü dil, girişte de sorsun").
 * - Anahtar Türkçe metnin kendisidir: t('Yorumlar'). Çeviri yoksa Türkçe görünür (eksik çeviri uygulamayı bozmaz).
 * - Değişken: t('{n} yorum', { n: 3 }).
 * - Çeviriler src/i18n/locales/<kod>.json (yalnız seçilen dil yüklenir).
 * - Dil değişince uygulama kökten yeniden çizilir (LanguageProvider anahtarı), bütün ekranlar yeni dille açılır.
 * - Seçim cihazda saklanır (roamly.language.v1). Hiç seçilmediyse açılışta dil sorulur.
 */

export type Language = 'tr' | 'en' | 'de' | 'fr' | 'es' | 'it' | 'ru' | 'az' | 'ja' | 'zh' | 'ko';

export const languages: { code: Language; name: string; english: string; flag: string; locale: string }[] = [
  { code: 'tr', name: 'Türkçe', english: 'Turkish', flag: '🇹🇷', locale: 'tr-TR' },
  { code: 'en', name: 'English', english: 'English', flag: '🇬🇧', locale: 'en-GB' },
  { code: 'de', name: 'Deutsch', english: 'German', flag: '🇩🇪', locale: 'de-DE' },
  { code: 'fr', name: 'Français', english: 'French', flag: '🇫🇷', locale: 'fr-FR' },
  { code: 'es', name: 'Español', english: 'Spanish', flag: '🇪🇸', locale: 'es-ES' },
  { code: 'it', name: 'Italiano', english: 'Italian', flag: '🇮🇹', locale: 'it-IT' },
  { code: 'ru', name: 'Русский', english: 'Russian', flag: '🇷🇺', locale: 'ru-RU' },
  { code: 'az', name: 'Azərbaycanca', english: 'Azerbaijani', flag: '🇦🇿', locale: 'az-AZ' },
  { code: 'ja', name: '日本語', english: 'Japanese', flag: '🇯🇵', locale: 'ja-JP' },
  { code: 'zh', name: '简体中文', english: 'Chinese', flag: '🇨🇳', locale: 'zh-CN' },
  { code: 'ko', name: '한국어', english: 'Korean', flag: '🇰🇷', locale: 'ko-KR' },
];

type Dictionary = Record<string, string>;

const loaders: Record<Exclude<Language, 'tr'>, () => Dictionary> = {
  en: () => require('./locales/en.json'),
  de: () => require('./locales/de.json'),
  fr: () => require('./locales/fr.json'),
  es: () => require('./locales/es.json'),
  it: () => require('./locales/it.json'),
  ru: () => require('./locales/ru.json'),
  az: () => require('./locales/az.json'),
  ja: () => require('./locales/ja.json'),
  zh: () => require('./locales/zh.json'),
  ko: () => require('./locales/ko.json'),
};

const STORAGE_KEY = 'roamly.language.v1';
let current: Language = 'tr';
let dictionary: Dictionary | null = null;

function isLanguage(value: unknown): value is Language {
  return typeof value === 'string' && languages.some((item) => item.code === value);
}

function apply(code: Language) {
  current = code;
  try { dictionary = code === 'tr' ? null : loaders[code](); } catch { dictionary = null; }
}

/** Cihazın dili (Intl üzerinden; desteklenmiyorsa Türkçe). */
export function deviceLanguage(): Language {
  try {
    const tag = Intl.DateTimeFormat().resolvedOptions().locale.toLowerCase();
    const base = tag.split(/[-_]/)[0];
    return isLanguage(base) ? base : 'tr';
  } catch {
    return 'tr';
  }
}

/** Çeviri. Anahtar Türkçe metin; {ad} yer tutucuları değiştirilir. */
export function t(source: string, vars?: Record<string, string | number>) {
  const text = (dictionary && dictionary[source]) || source;
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (match, key: string) => (vars[key] !== undefined ? String(vars[key]) : match));
}

/** Metinse çevirir, değilse (sayı, öğe) aynen döner: <Text>{tx(item.label)}</Text>. */
export function tx<T>(value: T): T {
  return (typeof value === 'string' ? t(value) : value) as T;
}

/** Sayıya göre tekil/çoğul (Türkçede ikisi aynı; diğer dillerde "|one" anahtarı varsa 1 için o kullanılır). */
export function tn(source: string, n: number, vars?: Record<string, string | number>) {
  const one = n === 1 && dictionary ? dictionary[source + '|one'] : undefined;
  const text = one ?? ((dictionary && dictionary[source]) || source);
  return text.replace(/\{(\w+)\}/g, (match, key: string) => key === 'n' ? String(vars?.n ?? n) : vars?.[key] !== undefined ? String(vars[key]) : match);
}

export function currentLanguage() { return current; }
/** Intl biçimleri için BCP-47 etiketi (ör. tarih, sayı). */
export function currentLocale() { return languages.find((item) => item.code === current)?.locale ?? 'tr-TR'; }

type LanguageState = { language: Language; chosen: boolean; ready: boolean; setLanguage: (code: Language) => Promise<void> };
const LanguageContext = createContext<LanguageState>({ language: 'tr', chosen: true, ready: true, setLanguage: async () => undefined });

export function useLanguage() { return useContext(LanguageContext); }

export function LanguageProvider({ children }: PropsWithChildren) {
  const [state, setState] = useState<{ language: Language; chosen: boolean; ready: boolean }>({ language: 'tr', chosen: true, ready: false });
  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem(STORAGE_KEY).then((saved) => {
      const code = isLanguage(saved) ? saved : deviceLanguage();
      apply(code);
      if (alive) setState({ language: code, chosen: isLanguage(saved), ready: true });
    }).catch(() => { if (alive) setState({ language: 'tr', chosen: false, ready: true }); });
    return () => { alive = false; };
  }, []);
  const setLanguage = useCallback(async (code: Language) => {
    apply(code);
    setState({ language: code, chosen: true, ready: true });
    await AsyncStorage.setItem(STORAGE_KEY, code).catch(() => undefined);
  }, []);
  const value = useMemo(() => ({ ...state, setLanguage }), [state, setLanguage]);
  // Anahtar: dil değişince alt ağaç baştan kurulur, bütün metinler yeni dille çizilir.
  return <LanguageContext.Provider value={value}>{state.ready ? <LanguageKeyed key={state.language}>{children}</LanguageKeyed> : null}</LanguageContext.Provider>;
}

function LanguageKeyed({ children }: PropsWithChildren) {
  return <>{children}</>;
}
