// src/routing bağımsızlık denetimi: modüldeki her içe aktarma modülün kendi dosyalarına çıkmalı.
// (React, React Native, Expo, uygulama verisi ya da services/ yok.) Kullanım: npm run check:routing
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'src', 'routing');
const files = [];
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
  const full = path.join(dir, entry.name);
  if (entry.isDirectory()) walk(full); else if (/\.tsx?$/.test(entry.name)) files.push(full);
});
walk(root);
const problems = [];
for (const file of files) {
  const source = fs.readFileSync(file, 'utf8');
  for (const match of source.matchAll(/(?:import|export)[^'"]*?from\s+['"]([^'"]+)['"]|require\(\s*['"]([^'"]+)['"]\s*\)/g)) {
    const spec = match[1] ?? match[2];
    const target = spec.startsWith('.') ? path.resolve(path.dirname(file), spec) : null;
    if (!target || !(target === root || target.startsWith(root + path.sep))) problems.push(path.relative(root, file) + ' → ' + spec);
  }
}
if (problems.length) {
  console.error('src/routing bağımsız DEĞİL:\n  ' + problems.join('\n  '));
  process.exit(1);
}
console.log(`src/routing bağımsız: ${files.length} dosya, dışarıya içe aktarma yok.`);
