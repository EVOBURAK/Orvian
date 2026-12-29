import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { splitHeritage } from './heritage-seeds.mjs';

const source = resolve(process.argv[2] ?? '.expo/geonames');
const destination = new URL('../src/data/geonames-index.json', import.meta.url);
const retiredDestination = new URL('../src/data/geonames-retired.json', import.meta.url);
const cityDestination = new URL('../src/data/geonames-cities.json', import.meta.url);
const turkeyCityDestination = new URL('../src/data/geonames-turkey-cities.json', import.meta.url);
const rows = (name) => readFileSync(resolve(source, name), 'utf8').split(/\r?\n/)
  .filter((line) => line && !line.startsWith('#')).map((line) => line.split('\t'));
const keyOf = (value) => value.normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g, '')
  .replace(/ı/g, 'i').replace(/['’]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const compare = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const localizedCountries = new Intl.DisplayNames('tr', { type: 'region', fallback: 'none' });

const adminNames = Object.fromEntries(rows('admin1CodesASCII.txt').map(([code, name]) => [code, name]));
const citySource = rows('cities15000.txt');
const turkey = rows('TR.txt');
const turkeyDistricts = turkey.filter((row) => row[7] === 'PPLA2' || row[7] === 'PPLA3');
const heritageKinds = new Set(['MUS', 'HSTS', 'RUIN', 'CSTL', 'ANS', 'MNMT', 'TMPL', 'AMTH', 'PAL']);
const { kept: heritage, retired } = splitHeritage(turkey.filter((row) => heritageKinds.has(row[7])).map((row) => [
  Number(row[0]), row[1], adminNames['TR.' + row[10]] ?? '', row[7], Number(row[4]), Number(row[5]),
]));

const commonAliases = {
  1835848: ['Seul'],
  1850147: ['Tokyo'],
  1857910: ['Kyoto'],
  1816670: ['Pekin', 'Beijing'],
  2147714: ['Sidney'],
  292223: ['Dubai'],
  3067696: ['Prag', 'Prague'],
  3169070: ['Roma', 'Rome'],
  524901: ['Moskova', 'Moscow'],
  658225: ['Helsinki'],
  703448: ['Kiev', 'Kyiv'],
  745044: ['Istanbul'],
  756135: ['Varşova', 'Warsaw'],
  792680: ['Belgrad', 'Belgrade'],
  611717: ['Tiflis', 'Tbilisi'],
  1273294: ['Delhi'],
  1261481: ['Yeni Delhi', 'New Delhi'],
  1796236: ['Şanghay', 'Shanghai'],
  1880252: ['Singapur', 'Singapore'],
  2643743: ['Londra', 'London'],
  2618425: ['Kopenhag', 'Copenhagen'],
  2673730: ['Stokholm', 'Stockholm'],
  2761369: ['Viyana', 'Vienna'],
  3054643: ['Budapeşte', 'Budapest'],
  2267057: ['Lizbon', 'Lisbon'],
  264371: ['Atina', 'Athens'],
  360630: ['Kahire', 'Cairo'],
  2950159: ['Berlin'],
  2867714: ['Munich', 'Münih'],
  2968815: ['Paris'],
  5128581: ['New York', 'New York City', 'NYC'],
};

const locations = new Map([...citySource, ...turkeyDistricts].map((row) => [row[0], row]));
const cities = [];
for (const [id, name, ascii, , latitude, longitude, , , country, , admin, , , , population] of locations.values()) {
  const names = [name, ascii, ...(commonAliases[id] ?? [])];
  const byKey = new Map();
  for (const name of names) {
    const key = keyOf(name);
    if (key && !byKey.has(key)) byKey.set(key, name);
  }
  for (const [key, label] of byKey) {
    cities.push([key, Number(id), label, country, adminNames[country + '.' + admin] ?? '', Number(latitude), Number(longitude), Number(population)]);
  }
}
cities.sort(([first], [second]) => compare(first, second));

const capitals = new Map();
for (const row of citySource) {
  if (row[7] === 'PPLC') capitals.set(row[8], row);
}
const countryAliases = { US: ['ABD', 'Amerika', 'USA'], GB: ['İngiltere', 'UK'], TR: ['Turkey', 'Turkiye'], AE: ['BAE', 'UAE'] };
const countries = rows('countryInfo.txt').flatMap(([code, , , , english, capital]) => {
  const point = capitals.get(code) ?? citySource.find((row) => row[8] === code && row[1] === capital);
  if (!point) return [];
  return [[code, localizedCountries.of(code) ?? english, english, point[1], Number(point[4]), Number(point[5]), countryAliases[code] ?? []]];
});

writeFileSync(destination, JSON.stringify({ countries, heritage }) + '\n');
writeFileSync(retiredDestination, JSON.stringify(retired) + '\n');
writeFileSync(cityDestination, JSON.stringify(cities) + '\n');
writeFileSync(turkeyCityDestination, JSON.stringify(cities.filter((row) => row[3] === 'TR')) + '\n');
process.stdout.write(locations.size + ' şehir/ilçe, ' + countries.length + ' ülke, ' + heritage.length + ' tarihî nokta.\n');
