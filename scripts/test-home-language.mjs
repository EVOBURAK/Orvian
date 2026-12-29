// İlk açılışın dili: önce telefonun dili, desteklenmiyorsa ülkeninki. node --experimental-strip-types --no-warnings scripts/test-home-language.mjs
import assert from 'node:assert/strict';
import { homeLanguage, regionOf, supportedLanguage } from '../src/i18n/homeLanguage.ts';

const ios = (languages, locale, zone) => homeLanguage({ tags: languages.split(','), locale, zone });
const android = (locale, zone) => homeLanguage({ tags: [locale], locale, zone });

const cases = [
  // Telefonun birinci dili destekleniyorsa her zaman o; ülke değiştirmez.
  ['Türkçe iPhone, Türkiye', ios('tr-TR', 'tr_TR', 'Europe/Istanbul'), 'tr'],
  ['Türkçe iPhone, Almanya', ios('tr-DE,de-DE', 'tr_DE', 'Europe/Berlin'), 'tr'],
  ['Alman turist, Antalya', ios('de-DE,en-DE', 'de_DE', 'Europe/Istanbul'), 'de'],
  ['Japonca iPhone, Japonya', ios('ja-JP', 'ja_JP', 'Asia/Tokyo'), 'ja'],
  ['Azerbaycanca Android', android('az-Latn-AZ', 'Asia/Baku'), 'az'],
  // İngilizce de bir seçimdir: ülke ne olursa olsun İngilizce.
  ['İngilizce iPhone, Türkiye', ios('en-TR,tr-TR', 'en_TR', 'Europe/Istanbul'), 'en'],
  ['İngilizce iPhone, Almanya', ios('en-DE,de-DE', 'en_DE', 'Europe/Berlin'), 'en'],
  ['İngilizce iPhone, Suudi Arabistan', ios('en-SA,ar-SA', 'en_SA', 'Asia/Riyadh'), 'en'],
  ['Amerikalı turist, İstanbul', ios('en-US', 'en_US', 'Europe/Istanbul'), 'en'],
  ['İngiliz turist, Bodrum', ios('en-GB', 'en_GB', 'Europe/Istanbul'), 'en'],
  ['Bölgesi elle Türkiye yapılmış iPhone', ios('en-US', 'en_US@rg=trzzzz', 'America/New_York'), 'en'],
  ['İngilizce Android, Türkiye', android('en-US', 'Europe/Istanbul'), 'en'],
  ['İngilizce Android, ABD', android('en-US', 'America/New_York'), 'en'],
  ['Hintli turist, İstanbul', android('en-IN', 'Europe/Istanbul'), 'en'],
  ['Avustralya', ios('en-AU', 'en_AU', 'Australia/Sydney'), 'en'],
  // Arapça: hangi ülkenin Arapçası olursa olsun, telefon nerede olursa olsun.
  ['Arapça iPhone, Suudi Arabistan', ios('ar-SA,en-SA', 'ar_SA', 'Asia/Riyadh'), 'ar'],
  ['Arapça iPhone, hicrî takvim ve doğu rakamı', ios('ar-SA', 'ar_SA@calendar=islamic-umalqura;numbers=arab', 'Asia/Riyadh'), 'ar'],
  ['Arap turist, İstanbul', ios('ar-SA,en-SA', 'ar_SA', 'Europe/Istanbul'), 'ar'],
  ['Arapça iPhone, Türkiye bölgesi', ios('ar-TR,tr-TR', 'ar_TR', 'Europe/Istanbul'), 'ar'],
  ['Arapça Android, Mısır', android('ar-EG', 'Africa/Cairo'), 'ar'],
  ['Arapça Android, bölgesiz etiket', android('ar', 'Asia/Dubai'), 'ar'],
  ['Arapça telefon, Fas', android('ar-MA', 'Africa/Casablanca'), 'ar'],
  ['Fransızca telefon, Fas', ios('fr-MA,ar-MA', 'fr_MA', 'Africa/Casablanca'), 'fr'],
  // Desteklenmeyen telefon dili: önce ülke, sonra listedeki desteklenen dil, sonra İngilizce.
  ['Lehçe telefon, Almanya', ios('pl-DE,en-DE', 'pl_DE', 'Europe/Berlin'), 'de'],
  ['Lehçe telefon, Polonya', ios('pl-PL', 'pl_PL', 'Europe/Warsaw'), 'en'],
  ['Kürtçe telefon, Türkiye', android('ku-TR', 'Europe/Istanbul'), 'tr'],
  ['Kürtçe telefon, Irak', android('ckb-IQ', 'Asia/Baghdad'), 'ar'],
  ['Berberî telefon, Fas; bölge etikette yok', android('tzm', 'Africa/Casablanca'), 'ar'],
  ['Farsça telefon, İran', android('fa-IR', 'Asia/Tehran'), 'en'],
  ['Nahuatlca telefon, Meksika', android('nah', 'America/Mexico_City'), 'es'],
  ['Felemenkçe telefon, Belçika; ikinci dili Fransızca', ios('nl-BE,fr-BE', 'nl_BE', 'Europe/Brussels'), 'fr'],
  ['Kazakça telefon, Kazakistan', android('kk-KZ', 'Asia/Almaty'), 'ru'],
  ['Hiç bilgi yok', homeLanguage({ tags: [] }), 'tr'],
];
let wrong = 0;
for (const [name, got, want] of cases) if (got !== want) { wrong++; console.error(`YANLIŞ  ${name}: ${got}, beklenen ${want}`); }
assert.equal(regionOf('zh-Hans-CN'), 'CN');
assert.equal(regionOf('en-US-u-rg-trzzzz'), 'TR');
assert.equal(regionOf('sr_Latn_RS@calendar=gregorian'), 'RS');
assert.equal(regionOf('de'), undefined);
assert.equal(supportedLanguage(['pl-PL', 'fr-FR']), 'fr');
assert.equal(supportedLanguage(['ar_TR']), 'ar');
assert.equal(wrong, 0);
console.log(`${cases.length} telefon ayarı doğru dili seçti.`);
