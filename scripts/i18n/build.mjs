// Dil desteği: scripts/i18n/translations/<dil>.tsv → src/i18n/locales/<dil>.json
// TSV satırı: "<sıra>\t<çeviri>" (sıra = scripts/i18n/keys.txt'teki 1'den başlayan satır). "<sıra>.1\t..." = tekil biçim (tn, n = 1).
// Kullanım: node scripts/i18n/build.mjs   (ardından: node scripts/i18n/extract.mjs ile eksikleri gör)
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('../../', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const keys = readFileSync(join(root, 'scripts/i18n/keys.txt'), 'utf8').split('\n').map((line) => line.replace(/\r$/, '')).filter(Boolean);
const dir = join(root, 'scripts/i18n/translations');
let failed = false;
for (const file of readdirSync(dir).filter((name) => name.endsWith('.tsv'))) {
  const lang = file.replace('.tsv', '');
  const dict = JSON.parse(readFileSync(join(root,'src/i18n/locales',lang+'.json'),'utf8'));
  const lines = readFileSync(join(dir, file), 'utf8').split('\n').map((line) => line.replace(/\r$/, '')).filter((line) => line.trim());
  for (const line of lines) {
    const tab = line.indexOf('\t');
    const id = line.slice(0, tab);
    const text = line.slice(tab + 1).replace(/^\s+/, '');
    const match = /^(\d+)(\.1)?$/.exec(id);
    if (tab < 0 || !match || !text) { console.error(lang, 'bozuk satır:', line); failed = true; continue; }
    const key = keys[Number(match[1]) - 1];
    if (!key) { console.error(lang, 'olmayan sıra:', id); failed = true; continue; }
    // Yer tutucular çeviride de olmalı.
    for (const holder of key.match(/\{\w+\}/g) ?? []) if (!match[2] && !text.includes(holder)) { console.error(lang, id, 'yer tutucu eksik', holder); failed = true; }
    dict[match[2] ? key + '|one' : key] = text;
  }
  const missing = keys.filter((key) => !dict[key]).length;
  writeFileSync(join(root, 'src/i18n/locales', lang + '.json'), JSON.stringify(dict, null, 0).replace(/","/g, '",\n"') + '\n');
  console.log(lang, Object.keys(dict).length, 'çeviri', missing ? missing + ' eksik' : '');
}
if (failed) process.exit(1);

const [keysRow,...rows]=readFileSync(join(root,'scripts/i18n/essentials.txt'),'utf8').trim().split(/\r?\n/).map(row=>row.split('|'));
for(const [lang,...texts] of rows){
  if(texts.length!==keysRow.length-1)throw new Error('Invalid columns for '+lang);
  const path=join(root,'src/i18n/locales',lang+'.json');
  const dict=JSON.parse(readFileSync(path,'utf8'));
  texts.forEach((text,i)=>{dict[keysRow[i+1]]=text;});
  writeFileSync(path,JSON.stringify(dict).replace(/","/g,'",\n"')+'\n');
}
