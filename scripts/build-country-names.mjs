/*
 * Ülke adları: geonames-index.json'daki 243 ülkenin adı on bir yabancı dilde (src/i18n/countries.json).
 * Kaynak Node'un içindeki CLDR verisi (Unicode License); ağ ya da ek dosya gerekmez.
 * Çalıştırma: node scripts/build-country-names.mjs   (ülke listesi ya da diller değişince)
 */
import { readFileSync, writeFileSync } from 'node:fs';

// Sütun sırası src/i18n/index.tsx içindeki countryColumns ile aynı.
const languages = ['en', 'de', 'fr', 'es', 'it', 'ru', 'az', 'ja', 'zh', 'ko', 'ar'];
const source = new URL('../src/data/geonames-index.json', import.meta.url);
const target = new URL('../src/i18n/countries.json', import.meta.url);

const names = languages.map((language) => new Intl.DisplayNames(language, { type: 'region', fallback: 'none' }));
const { countries } = JSON.parse(readFileSync(source, 'utf8'));
const table = Object.fromEntries(countries.map(([code, turkish]) => {
  const row = names.map((name) => name.of(code));
  const missing = languages.filter((_, index) => !row[index]);
  if (missing.length) throw new Error(code + ' adı yok: ' + missing.join(', '));
  return [turkish, row];
}));

writeFileSync(target, JSON.stringify(table) + '\n');
console.log(Object.keys(table).length + ' ülke, ' + languages.length + ' dil yazıldı.');
