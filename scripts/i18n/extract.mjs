// Dil desteği: kaynakta t('...') / tn('...') ile çağrılan bütün Türkçe metinleri toplar ve her dilde eksikleri sayar.
// Kullanım: node scripts/i18n/extract.mjs [--keys çıktı.txt]
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('../../', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const files = [];
(function walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) { if (name !== 'locales') walk(path); }
    else if (/\.(tsx?|jsx?)$/.test(name)) files.push(path);
  }
})(join(root, 'src'));
const keys = new Set();
const pattern = /\bt[n]?\(\s*'((?:[^'\\\n]|\\.)*)'/g;
for (const file of files) {
  const text = readFileSync(file, 'utf8');
  for (const match of text.matchAll(pattern)) keys.add(match[1].replace(/\\(.)/g, '$1'));
}
const list = [...keys].sort((a, b) => a.localeCompare(b, 'tr'));
const out = process.argv.indexOf('--keys');
if (out > 0) writeFileSync(process.argv[out + 1], list.join('\n') + '\n');
console.log('anahtar', list.length);
for (const lang of ['en', 'de', 'fr', 'es', 'it', 'ru', 'az', 'ja', 'zh', 'ko', 'ar']) {
  const dict = JSON.parse(readFileSync(join(root, 'src/i18n/locales', lang + '.json'), 'utf8'));
  console.log(lang, 'eksik', list.filter((key) => !dict[key]).length);
}
