import AsyncStorage from '@react-native-async-storage/async-storage';
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { PropsWithChildren } from 'react';
import { Platform, Settings } from 'react-native';
import { isRTL, matchDirection } from './direction';
import { homeLanguage, supportedLanguage } from './homeLanguage';

/*
 * DİL DESTEĞİ (12 Aralık 2026, kullanıcı: "uygulamaya dil desteği ekle, bir sürü dil, girişte de sorsun").
 * - Anahtar Türkçe metnin kendisidir: t('Yorumlar'). Çeviri yoksa Türkçe görünür (eksik çeviri uygulamayı bozmaz).
 * - Değişken: t('{n} yorum', { n: 3 }).
 * - Çeviriler src/i18n/locales/<kod>.json (yalnız seçilen dil yüklenir).
 * - Dil değişince uygulama kökten yeniden çizilir (LanguageProvider anahtarı), bütün ekranlar yeni dille açılır.
 * - Seçim cihazda saklanır (roamly.language.v1). Hiç seçilmediyse telefonun dili kullanılır (homeLanguage.ts).
 * - Arapça sağdan sola: yön değişince uygulama bir kez yeniden başlar (direction.ts).
 */

export type Language = 'tr' | 'en' | 'de' | 'fr' | 'es' | 'it' | 'ru' | 'az' | 'ja' | 'zh' | 'ko' | 'ar';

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
  // Arapça yirmiden çok ülkenin dili: bayrak yerine dünya. BAE biçimi: rakamlar 0–9, takvim miladî (Suudi Arabistan'da hicrî,
  // Mısır'da rakamlar ٠–٩). Eski Android'de BAE de ٠–٩ yazdığından orada açıkça belirtilir; iPhone'da etiket ses için yalın kalır.
  { code: 'ar', name: 'العربية', english: 'Arabic', flag: '🌍', locale: Platform.OS === 'android' ? 'ar-AE-u-hc-h23-nu-latn' : 'ar-AE' },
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
  ar: () => require('./locales/ar.json'),
};

// countries.json sütunları (scripts/build-country-names.mjs ile aynı sıra).
const countryColumns: Language[] = ['en', 'de', 'fr', 'es', 'it', 'ru', 'az', 'ja', 'zh', 'ko', 'ar'];

const STORAGE_KEY = 'roamly.language.v1';
let current: Language = 'tr';
let dictionary: Dictionary | null = null;
let countries: Record<string, string[] | undefined> | null = null;

/** Yalnız Arapça sağdan sola yazılır. */
const rightToLeft = (code: Language) => code === 'ar';

function isLanguage(value: unknown): value is Language {
  return typeof value === 'string' && languages.some((item) => item.code === value);
}

function apply(code: Language) {
  current = code;
  try { dictionary = code === 'tr' ? null : loaders[code](); } catch { dictionary = null; }
  countries = code === 'tr' ? null : require('./countries.json');
}

/** Sözlükteki karşılık, orada yoksa ülke adı ("Yunanistan"). İkisi de değilse (yer, kişi adı) metin aynen kalır. */
function translated(source: string) {
  return (dictionary && dictionary[source]) || countries?.[source]?.[countryColumns.indexOf(current)] || source;
}

/** Telefonda ayarlı diller, tercih sırasıyla. iPhone'da liste sistemden okunur: Intl orada telefonun değil uygulamanın dilini verebiliyor. */
function deviceTags(): string[] {
  try {
    const preferred: unknown = Platform.OS === 'ios' ? Settings.get('AppleLanguages') : null;
    if (Array.isArray(preferred) && preferred.length) return preferred.map(String);
  } catch { /* ayar okunamadı */ }
  try { return [Intl.DateTimeFormat().resolvedOptions().locale]; } catch { return []; }
}

/** İlk açılışın dili: telefonun dili, desteklenmiyorsa ülkeninki (kural homeLanguage.ts'te). */
export function firstLanguage(): Language {
  let locale: string | undefined, zone: string | undefined;
  try { const own: unknown = Platform.OS === 'ios' ? Settings.get('AppleLocale') : undefined; if (typeof own === 'string') locale = own; } catch { /* ayar okunamadı */ }
  try { const intl = Intl.DateTimeFormat().resolvedOptions(); zone = intl.timeZone; if (Platform.OS !== 'ios') locale = intl.locale; } catch { /* Intl yok */ }
  return homeLanguage({ tags: deviceTags(), locale, zone });
}

/** Telefonun dillerinden desteklenen ilki; ilk seçim ülkeye göre başka çıktıysa tek dokunuşla buna geçilir. */
export function phoneLanguage(): Language | undefined { return supportedLanguage(deviceTags()); }

/** Arapçada sayılan ad beş biçim alır: 1, 2, 3–10, 11–99 ve 0/100+. Temel anahtar 3–10 biçimidir ("5 أيام"). */
function arabicForms(n: number) {
  if (n === 1) return ['|one'];
  if (n === 2) return ['|two'];
  const rest = Math.abs(n) % 100;
  return rest >= 3 && rest <= 10 ? [] : rest > 10 ? ['|many', '|other'] : ['|other', '|many'];
}
/** Metnin bu sayıya uyan biçimi; yoksa boş (temel anahtar kullanılır). */
function counted(source: string, n: number) {
  if (!dictionary) return undefined;
  if (current !== 'ar') return n === 1 ? dictionary[source + '|one'] : undefined;
  for (const form of arabicForms(n)) if (dictionary[source + form]) return dictionary[source + form];
  return undefined;
}

/** Arapça ek "Fatih · 310 م" gibi Latin harfle başlayan satıra girince sayı birimin yanlış yanına düşer; baştaki yön işareti ikisini birlikte tutar. */
export const numberFirst = (text: string) => current === 'ar' && /^\d/.test(text) ? '\u200F' + text : text;

/** Çeviri. Anahtar Türkçe metin; {ad} yer tutucuları değiştirilir. */
export function t(source: string, vars?: Record<string, string | number>) {
  if (!vars) return translated(source);
  // Arapçada sayı `tn` dışında da adı değiştirir ("3 أيام", "15 يومًا").
  const n = current === 'ar' && vars.n !== undefined ? Number(vars.n) : NaN;
  const text = (Number.isNaN(n) ? undefined : counted(source, n)) ?? translated(source);
  return numberFirst(text.replace(/\{(\w+)\}/g, (match, key: string) => (vars[key] !== undefined ? String(vars[key]) : match)));
}

/** Metinse çevirir, değilse (sayı, öğe) aynen döner: <Text>{tx(item.label)}</Text>. */
export function tx<T>(value: T): T {
  return (typeof value === 'string' ? t(value) : value) as T;
}

/** Sayıya göre tekil/çoğul (Türkçede ikisi aynı; diğer dillerde "|one" anahtarı varsa 1 için o; Arapçada `arabicForms`). */
export function tn(source: string, n: number, vars?: Record<string, string | number>) {
  const text = counted(source, n) ?? ((dictionary && dictionary[source]) || source);
  return numberFirst(text.replace(/\{(\w+)\}/g, (match, key: string) => key === 'n' ? String(vars?.n ?? n) : vars?.[key] !== undefined ? String(vars[key]) : match));
}

/**
 * Cümlenin içine öğe (bağlantı, kalın yazı) koymak için: "{yer}" tutucusunun öncesi ve sonrası.
 * Sözcük sırası dile göre değiştiğinden cümle parça parça değil bütün çevrilir.
 */
export function tSplit(source: string, slot: string, vars?: Record<string, string | number>): [string, string] {
  const [before, ...rest] = t(source, vars).split('{' + slot + '}');
  return [before, rest.join('')];
}

/** Yer türü. Aynı adda ilçeler olduğundan ("Konak", "Kale", "Saray") kendi anahtarıyla çevrilir: "Konak|tür". */
export function tType(label: string) { return (dictionary && dictionary[label + '|tür']) || t(label); }

/** " · " ile birleşik etiketi parça parça çevirir ("Ege · Türkiye"). Tür adı ilk parçada; `all` ise her parçada olabilir. */
/** Yer satırındaki konum: yalnız ülke adı çevrilir ("Athen · Yunanistan"). İlçe adı olduğu gibi kalır; Çankırı'nın Orta'sı "Mäßig" olmasın. */
export function tArea(text: string) {
  return !countries || !text ? text : text.split(' · ').map((part) => countries?.[part]?.[countryColumns.indexOf(current)] || part).join(' · ');
}
export function tParts(text: string, all = false) {
  return current === 'tr' ? text : text.split(' · ').map((part, index) => all || index === 0 ? tType(part) : t(part)).join(' · ');
}

/** Büyük harfli üst başlık: çevrilmiş metin seçili dilin kurallarıyla büyütülür (Türkçede "i" → "İ"). */
export function upper(text: string) { return text.toLocaleUpperCase(currentLocale()); }

/** Çevrilmiş adı cümle içinde küçük harfle kullanmak için; Almanca adlar ve kısaltmalar (LPG) büyük kalır. */
export function tLower(source: string) {
  if (current === 'tr') return source.toLocaleLowerCase('tr-TR');
  const text = t(source);
  return current === 'de' || text === text.toUpperCase() ? text : text.toLowerCase();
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
    AsyncStorage.getItem(STORAGE_KEY).then(async (saved) => {
      const code = isLanguage(saved) ? saved : firstLanguage();
      apply(code);
      // Hiçbir şey çizilmeden önce: ters düzen görünmesin.
      await matchDirection(rightToLeft(code));
      if (alive) setState({ language: code, chosen: isLanguage(saved), ready: true });
    }).catch(() => { if (alive) setState({ language: 'tr', chosen: false, ready: true }); });
    return () => { alive = false; };
  }, []);
  const setLanguage = useCallback(async (code: Language) => {
    if (rightToLeft(code) !== isRTL) {
      await AsyncStorage.setItem(STORAGE_KEY, code).catch(() => undefined);
      // Ekran boşalır, kapanan ekranlar bekleyen kayıtlarını yazar; sonra uygulama yeni yönle açılır.
      setState((now) => ({ ...now, ready: false }));
      await new Promise((resolve) => { setTimeout(resolve, 350); });
      await matchDirection(rightToLeft(code));
    }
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
