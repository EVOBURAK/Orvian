import type { Language } from './index';

/*
 * İLK AÇILIŞIN DİLİ (29 Aralık 2026, kullanıcı: "yüklediğimiz cihazın diline göre otomatik dil keşfi").
 *  1. Telefonun birinci dili destekleniyorsa her zaman o: Türkiye'deki İngilizce telefon İngilizce, Fas'taki Arapça telefon Arapça.
 *  2. Desteklenmiyorsa ülkenin dili: Türkiye'deki Kürtçe telefonda Türkçe, Meksika'daki Nahuatlca telefonda İspanyolca.
 *  3. Ülkenin dili de desteklenmiyorsa telefonun sıradaki desteklenen dili, o da yoksa İngilizce.
 * Ülke, telefonun bölge ayarıdır; dil etiketinde bölge yoksa saat dilimine bakılır. Mağazanın ülkesi JS'ten okunamaz, ağa da sorulmaz.
 * Yanlış tahmin tek dokunuşla düzelir: tanıtımın üstünde telefonun desteklenen dili ayrı bir düğmedir.
 */

/** Resmî dili 12 dilden biri olan ülkeler (App Store'daki ülke seçimiyle aynı kural); İngilizce olanlar yazılmaz. */
const byRegion: Partial<Record<Language, string>> = {
  tr: 'TR', az: 'AZ', de: 'DE AT CH LI', it: 'IT SM VA', ru: 'RU BY KZ KG', ja: 'JP', ko: 'KR KP', zh: 'CN',
  es: 'ES MX AR BO CL CO CR CU DO EC SV GQ GT HN NI PA PY PE PR UY VE',
  fr: 'FR MC LU BJ BF BI CM CF TD KM CG CD CI DJ GA GN HT MG ML NE SN TG GP MQ GF RE YT NC PF PM WF BL MF',
  ar: 'SA AE QA KW BH OM YE JO LB SY IQ PS EG SD LY TN DZ MA MR SO EH',
};

const byZone: Partial<Record<Language, RegExp>> = {
  tr: /^(Europe|Asia)\/Istanbul$|^Turkey$/,
  az: /^Asia\/Baku$/,
  de: /^Europe\/(Berlin|Busingen|Vienna|Zurich|Vaduz)$/,
  it: /^Europe\/(Rome|San_Marino|Vatican)$/,
  fr: /^Europe\/(Paris|Monaco|Luxembourg)$|^Indian\/(Reunion|Mayotte|Comoro|Antananarivo)$|^America\/(Guadeloupe|Martinique|Cayenne|Port-au-Prince)$|^Pacific\/(Noumea|Tahiti)$|^Africa\/(Abidjan|Dakar|Bamako|Ouagadougou|Niamey|Lome|Porto-Novo|Libreville|Brazzaville|Kinshasa|Lubumbashi|Conakry|Ndjamena|Bangui|Djibouti|Bujumbura|Douala)$/,
  es: /^Europe\/Madrid$|^Africa\/(Ceuta|Malabo)$|^Atlantic\/Canary$|^Pacific\/(Easter|Galapagos)$|^America\/(Argentina\/.+|Buenos_Aires|Mexico_City|Cancun|Merida|Monterrey|Matamoros|Chihuahua|Ciudad_Juarez|Ojinaga|Hermosillo|Mazatlan|Bahia_Banderas|Tijuana|La_Paz|Santiago|Punta_Arenas|Coyhaique|Bogota|Costa_Rica|Havana|Santo_Domingo|Guayaquil|El_Salvador|Guatemala|Tegucigalpa|Managua|Panama|Asuncion|Lima|Puerto_Rico|Montevideo|Caracas)$/,
  ru: /^Europe\/(Moscow|Kaliningrad|Samara|Saratov|Ulyanovsk|Astrakhan|Volgograd|Kirov|Minsk)$|^Asia\/(Yekaterinburg|Omsk|Novosibirsk|Barnaul|Tomsk|Novokuznetsk|Krasnoyarsk|Irkutsk|Chita|Yakutsk|Khandyga|Vladivostok|Ust-Nera|Magadan|Sakhalin|Srednekolymsk|Kamchatka|Anadyr|Almaty|Qyzylorda|Qostanay|Aqtobe|Aqtau|Atyrau|Oral|Bishkek)$/,
  ja: /^Asia\/Tokyo$/, ko: /^Asia\/(Seoul|Pyongyang)$/, zh: /^Asia\/(Shanghai|Urumqi)$/,
  ar: /^Asia\/(Riyadh|Dubai|Qatar|Kuwait|Bahrain|Muscat|Aden|Amman|Beirut|Damascus|Baghdad|Gaza|Hebron)$|^Africa\/(Cairo|Khartoum|Tripoli|Tunis|Algiers|Casablanca|El_Aaiun|Nouakchott|Mogadishu)$/,
};
const supported = ['tr', 'en', 'de', 'fr', 'es', 'it', 'ru', 'az', 'ja', 'zh', 'ko', 'ar'];
const find = <T,>(table: Partial<Record<Language, T>>, match: (value: T) => boolean) =>
  (Object.keys(table) as Language[]).find((code) => match(table[code] as T));

/** "en_TR", "zh-Hans-CN", "en_US@rg=trzzzz", "en-US-u-rg-trzzzz" → ülke kodu. Bölge ayrıca değiştirildiyse o geçerli. */
export function regionOf(locale = ''): string | undefined {
  const changed = /[@;-]rg[=-]([a-z]{2})zzzz/i.exec(locale)?.[1];
  const own = locale.split('@')[0].split(/-u-/i)[0].split(/[-_]/).slice(1).find((part) => /^[a-z]{2}$/i.test(part));
  return (changed ?? own)?.toUpperCase();
}

/** Telefonun dillerinden desteklenen ilki. */
export function supportedLanguage(tags: readonly string[]): Language | undefined {
  return tags.map((tag) => tag.toLowerCase().split(/[-_]/)[0]).find((base) => supported.includes(base)) as Language | undefined;
}

export type PhoneSettings = {
  /** Telefonda ayarlı diller, tercih sırasıyla. */ tags: readonly string[];
  /** Bölge biçimi: iPhone'da AppleLocale, Android'de sistem dili. */ locale?: string;
  /** IANA saat dilimi. */ zone?: string;
};

export function homeLanguage({ tags, locale, zone = '' }: PhoneSettings): Language {
  if (!tags[0]) return 'tr';
  // Yalnız birinci dil bilinçli seçimdir; listedeki sonrakiler çoğu telefonda sistemin eklediği yedeklerdir.
  const own = supportedLanguage(tags.slice(0, 1));
  if (own) return own;
  const region = regionOf(locale) ?? regionOf(tags[0]);
  const home = region ? find(byRegion, (regions) => regions.split(' ').includes(region)) : find(byZone, (zones) => zones.test(zone));
  return home ?? supportedLanguage(tags) ?? 'en';
}
