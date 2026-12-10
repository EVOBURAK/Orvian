import AsyncStorage from '@react-native-async-storage/async-storage';
import { getPlaceCoordinates, places } from '../data/places';
import type { Place } from '../data/places';
import { distanceMeters } from './mapGeometry';
import { requestJson } from './request';

/**
 * Seçkideki yerlerin koordinatları elle girildiği için yaklaşıktır.
 * Burada hepsi tek bir Wikidata sorgusuyla adlarından aranır; yaklaşık konuma en yakın kayıt seçilir
 * ve kayıtlı (P625) koordinatla değiştirilir. Sonuç cihazda 30 gün saklanır.
 */
const STORAGE_KEY = 'roamly.coordinate-fixes.v2';
const MAX_AGE = 30 * 24 * 60 * 60 * 1000;

/** Wikidata'daki adları uygulamadaki adlardan farklı olan yerler. */
const aliases: Record<string, string[]> = {
  sardes: ['Sardis', 'Sardes'],
  aigai: ['Aigai', 'Aigai (Aeolis)'],
  spil: ['Spil Dağı Millî Parkı', 'Spil Dağı Milli Parkı', 'Mount Sipylus National Park'],
  kybele: ['Kybele Kaya Anıtı', 'Mother Goddess Cybele'],
  'bafa-park': ['Bafa Gölü', 'Lake Bafa'],
  herakleia: ['Herakleia (Latmos)', 'Heraclea under Latmus', 'Herakleia'],
  'bodrum-castle': ['Bodrum Kalesi', 'Bodrum Castle'],
  sumela: ['Sümela Manastırı', 'Sumela Monastery'],
  goreme: ['Göreme Açık Hava Müzesi', 'Göreme Open Air Museum'],
  pasabag: ['Paşabağ', 'Paşabağları', 'Pasabag'],
  lauterbrunnen: ['Lauterbrunnen Valley', 'Lauterbrunnental'],
  'amalfi-cathedral': ['Amalfi Cathedral', 'Duomo di Amalfi'],
  geirangerfjord: ['Geirangerfjord'],
  'tr-gobeklitepe': ['Göbeklitepe', 'Göbekli Tepe'],
  'tr-ani': ['Ani'],
  'tr-hattusa': ['Hattuşa', 'Hattusa'],
  'tr-nemrut': ['Nemrut Dağı', 'Mount Nemrut'],
  'tr-hasankeyf': ['Hasankeyf'],
  'tr-ishak-pasa': ['İshak Paşa Sarayı', 'Ishak Pasha Palace'],
  'tr-afrodisias': ['Afrodisias', 'Aphrodisias'],
  'tr-sagalassos': ['Sagalassos'],
  'tr-termessos': ['Termessos'],
  'tr-catalhoyuk': ['Çatalhöyük'],
  'tr-aizanoi': ['Aizanoi', 'Aezani'],
  'tr-laodikeia': ['Laodikeia', 'Laodicea on the Lycus'],
  'tr-priene': ['Priene'],
  'tr-labranda': ['Labranda', 'Labraunda'],
  'tr-knidos': ['Knidos', 'Cnidus'],
  'tr-kaunos': ['Kaunos', 'Caunus'],
  'tr-tlos': ['Tlos'],
  'tr-kayakoy': ['Kayaköy'],
  'tr-assos': ['Assos'],
  'tr-derinkuyu': ['Derinkuyu Yeraltı Şehri', 'Derinkuyu underground city'],
  'tr-harran': ['Harran'],
  'tr-dara': ['Dara', 'Dara (Mesopotamia)'],
  'tr-mor-gabriel': ['Mor Gabriel Manastırı', 'Mor Gabriel Monastery'],
  'tr-akdamar': ['Akdamar Kilisesi', 'Cathedral of the Holy Cross, Aghtamar', 'Akdamar Adası'],
  'tr-hosap': ['Hoşap Kalesi', 'Hoşap Castle'],
  'tr-divrigi': ['Divriği Ulu Camii ve Darüşşifası', 'Great Mosque and Hospital of Divriği'],
  'tr-ahlat': ['Ahlat Selçuklu Meydan Mezarlığı', 'Ahlat Seljuk Cemetery'],
  'tr-frig-midas': ['Midas Anıtı', 'Midas Monument', 'Midas Şehri'],
  'tr-cumalikizik': ['Cumalıkızık'],
  'tr-safranbolu': ['Safranbolu'],
  'tr-sirince': ['Şirince'],
  'tr-zeugma-museum': ['Zeugma Mozaik Müzesi', 'Zeugma Mosaic Museum'],
  'tr-anadolu-medeniyetleri': ['Anadolu Medeniyetleri Müzesi', 'Museum of Anatolian Civilizations'],
  'tr-sanliurfa-museum': ['Şanlıurfa Arkeoloji Müzesi', 'Şanlıurfa Archaeology Museum'],
  'tr-efes-museum': ['Efes Müzesi', 'Ephesus Museum'],
  'tr-mevlana': ['Mevlana Müzesi', 'Mevlana Museum'],
  'tr-rahmi-koc': ['Rahmi M. Koç Müzesi', 'Rahmi M. Koç Museum'],
  'tr-omm': ['Odunpazarı Modern Müze', 'Odunpazarı Modern Museum'],
  'tr-ihlara': ['Ihlara Vadisi', 'Ihlara Valley'],
  'tr-soganli': ['Soğanlı Vadisi', 'Soğanlı'],
  'tr-uchisar': ['Uçhisar Kalesi', 'Uçhisar Castle', 'Uçhisar'],
  'tr-uzungol': ['Uzungöl'],
  'tr-ayder': ['Ayder Yaylası', 'Ayder'],
  'tr-karagol-artvin': ['Karagöl', 'Borçka Karagöl'],
  'tr-salda': ['Salda Gölü', 'Lake Salda'],
  'tr-nemrut-krater': ['Nemrut Gölü', 'Nemrut Krater Gölü', 'Lake Nemrut'],
  'tr-tortum': ['Tortum Şelalesi', 'Tortum Waterfall'],
  'tr-munzur': ['Munzur Gözeleri', 'Munzur Valley National Park'],
  'tr-saklikent': ['Saklıkent Kanyonu', 'Saklıkent Canyon'],
  'tr-koprulu': ['Köprülü Kanyon', 'Köprülü Canyon'],
  'tr-abant': ['Abant Gölü', 'Lake Abant'],
  'tr-yedigoller': ['Yedigöller Millî Parkı', 'Yedigöller National Park', 'Yedigöller'],
  'tr-kaputas': ['Kaputaş Plajı', 'Kaputaş Beach'],
  'tr-zigana': ['Zigana Geçidi', 'Zigana Pass'],
  'tr-kemaliye': ['Kemaliye'],
  'tr-babadag': ['Babadağ'],
};

type Fix = { latitude: number; longitude: number };
type Stored = { savedAt: number; fixes: Record<string, Fix> };
type Row = { name: { value: string; 'xml:lang'?: string }; coord: { value: string } };

function candidates(place: Place) {
  return [...new Set([...(aliases[place.id] ?? []), place.name.replace(/\s*·.*$/, '').trim()])];
}

function needsFix(place: Place) {
  return /yaklaşık/i.test(place.coordinateLabel + ' ' + place.verificationLabel);
}

function escapeLiteral(value: string) {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

/** Düzeltmeleri seçki yerlerine uygular (modül düzeyindeki diziyi günceller). */
export function applyCoordinateFixes(fixes: Record<string, Fix>) {
  if (!Object.keys(fixes).length) return 0;
  let count = 0;
  for (const place of places) {
    const fix = fixes[place.id];
    if (!fix || !Number.isFinite(fix.latitude) || !Number.isFinite(fix.longitude)) continue;
    const coordinate = fix.latitude.toFixed(5) + ', ' + fix.longitude.toFixed(5);
    const verification = place.verificationLabel.replace(/konum(u)? (yaklaşık|şematik)/i, 'konum Wikidata ile doğrulandı');
    if (coordinate === place.coordinateLabel && verification === place.verificationLabel) continue;
    place.coordinateLabel = coordinate;
    place.verificationLabel = verification;
    count += 1;
  }
  return count;
}

export async function loadStoredFixes(): Promise<{ fixes: Record<string, Fix>; fresh: boolean }> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    const stored = raw ? JSON.parse(raw) as Stored : null;
    if (stored && typeof stored.savedAt === 'number' && stored.fixes && typeof stored.fixes === 'object') {
      return { fixes: stored.fixes, fresh: Date.now() - stored.savedAt < MAX_AGE };
    }
  } catch {
    // Bozuk kayıt: yeniden çekilir.
  }
  return { fixes: {}, fresh: false };
}

/** Tüm yaklaşık yerleri tek sorguda çözer. En fazla 25 km uzaktaki eşleşme kabul edilir. */
export async function fetchCoordinateFixes(previous: Record<string, Fix>, signal?: AbortSignal): Promise<Record<string, Fix>> {
  const targets = places.filter(needsFix);
  if (!targets.length) return previous;
  const nameToPlaces = new Map<string, Place[]>();
  for (const place of targets) {
    for (const name of candidates(place)) {
      const list = nameToPlaces.get(name) ?? [];
      list.push(place);
      nameToPlaces.set(name, list);
    }
  }
  const values = [...nameToPlaces.keys()].flatMap((name) => ['"' + escapeLiteral(name) + '"@tr', '"' + escapeLiteral(name) + '"@en']).join(' ');
  const query = `SELECT ?name ?coord WHERE { VALUES ?name { ${values} } ?item rdfs:label|skos:altLabel ?name ; wdt:P625 ?coord . }`;
  const url = 'https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(query);
  const body = await requestJson<{ results?: { bindings?: Row[] } }>(url, {
    signal, headers: { Accept: 'application/sparql-results+json', 'User-Agent': 'Roamly/1.0 (travel discovery app)' },
  }, 30_000);
  const best = new Map<string, { fix: Fix; distance: number }>();
  for (const row of body.results?.bindings ?? []) {
    const match = /Point\(([-\d.]+) ([-\d.]+)\)/.exec(row.coord.value);
    if (!match) continue;
    const fix = { latitude: Number(match[2]), longitude: Number(match[1]) };
    if (!Number.isFinite(fix.latitude) || !Number.isFinite(fix.longitude)) continue;
    for (const place of nameToPlaces.get(row.name.value) ?? []) {
      const approx = getPlaceCoordinates(place);
      if (!approx) continue;
      const distance = distanceMeters(approx, fix);
      const current = best.get(place.id);
      if (distance <= 25_000 && (!current || distance < current.distance)) best.set(place.id, { fix, distance });
    }
  }
  const fixes = { ...previous, ...Object.fromEntries([...best.entries()].map(([id, { fix }]) => [id, fix])) };
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ savedAt: Date.now(), fixes } satisfies Stored)).catch(() => undefined);
  return fixes;
}
