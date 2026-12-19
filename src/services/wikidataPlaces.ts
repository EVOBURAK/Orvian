import type { Place, PlaceCategory, PlaceKind } from '../data/places';
import { provinceNameAt, provinceNamesAt } from '../data/provinceLocation';
import type { IconName } from '../icons';
import { requestJson } from './request';
import { createTileLayer } from './tileCache';
import type { TileBox } from './tileCache';

/**
 * Wikidata: Wikipedia'nın yapılandırılmış veritabanı. Görünür alanın etrafındaki müzeleri, ören yerlerini,
 * kaleleri, antik kentleri, şelaleleri, mağaraları ve kanyonları canlı sorgular.
 * Az bağlantısı (sitelink) olan kayıtlar "az bilinen" sayılır.
 */
type Area = { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number };
type Binding = { value: string };
type SparqlRow = {
  image?: Binding;
  unesco?: Binding;
  adminCoord?: Binding;
  item: Binding; itemLabel?: Binding; coord: Binding; type: Binding; sitelinks?: Binding; trArticle?: Binding; enArticle?: Binding; desc?: Binding;
};
type SparqlResponse = { results?: { bindings?: SparqlRow[] } };

export type TypeInfo = { category: PlaceCategory; kind: PlaceKind; icon: IconName; label: string };
export const types: Record<string, TypeInfo> = {
  Q33506: { category: 'Tarih', kind: 'Bilinen tarihî yer', icon: 'library-outline', label: 'Müze' },
  Q3329412: { category: 'Tarih', kind: 'Bilinen tarihî yer', icon: 'library-outline', label: 'Arkeoloji müzesi' },
  Q207694: { category: 'Tarih', kind: 'Bilinen tarihî yer', icon: 'color-palette-outline', label: 'Sanat müzesi' },
  Q756102: { category: 'Tarih', kind: 'Bilinen tarihî yer', icon: 'library-outline', label: 'Açık hava müzesi' },
  Q839954: { category: 'Tarih', kind: 'Bilinen tarihî yer', icon: 'business-outline', label: 'Ören yeri' },
  Q15661340: { category: 'Tarih', kind: 'Bilinen tarihî yer', icon: 'business-outline', label: 'Antik kent' },
  Q109607: { category: 'Tarih', kind: 'Keşif adayı', icon: 'business-outline', label: 'Harabe' },
  Q34023: { category: 'Tarih', kind: 'Keşif adayı', icon: 'triangle-outline', label: 'Tümülüs' },
  Q23413: { category: 'Mimari miras', kind: 'Bilinen tarihî yer', icon: 'shield-outline', label: 'Kale' },
  Q44613: { category: 'Mimari miras', kind: 'Bilinen tarihî yer', icon: 'business-outline', label: 'Manastır' },
  Q34038: { category: 'Doğa', kind: 'Keşif adayı', icon: 'water-outline', label: 'Şelale' },
  Q35509: { category: 'Doğa', kind: 'Keşif adayı', icon: 'moon-outline', label: 'Mağara' },
  Q150784: { category: 'Doğa', kind: 'Keşif adayı', icon: 'trail-sign-outline', label: 'Kanyon' },
  Q23397: { category: 'Manzara', kind: 'Gizli seyir noktası', icon: 'water-outline', label: 'Göl' },
  Q46169: { category: 'Doğa', kind: 'Keşif adayı', icon: 'leaf-outline', label: 'Milli park' },
  Q177380: { category: 'Doğa', kind: 'Keşif adayı', icon: 'thermometer-outline', label: 'Kaplıca' },
};

const endpoint = 'https://query.wikidata.org/sparql';
// Wikidata sorgu hizmeti IP başına dakikada ~60 sn sorgu süresi verir; aşılırsa 429 döner. Eskiden ağır sorgular
// 10 sn'de telefonda kesiliyor ama sunucuda sürüp bu süreyi yiyordu → sonraki tüm sorgular 429 → kaynak hep "kopuk".
// Şimdi: küçük kutu sorguları, yarıda kesilmez, aynı anda tek istek, 429 gelince 75 sn beklenir.
let blockedUntil = 0;
let lastRequestAt = 0;
function buildQuery(box: TileBox) {
  const values = Object.keys(types).map((id) => 'wd:' + id).join(' ');
  return `SELECT ?item ?itemLabel ?coord ?adminCoord ?type ?sitelinks ?trArticle ?enArticle ?desc ?image ?unesco WHERE {
  SERVICE wikibase:box {
    ?item wdt:P625 ?coord .
    bd:serviceParam wikibase:cornerSouthWest "Point(${box.west.toFixed(4)} ${box.south.toFixed(4)})"^^geo:wktLiteral .
    bd:serviceParam wikibase:cornerNorthEast "Point(${box.east.toFixed(4)} ${box.north.toFixed(4)})"^^geo:wktLiteral .
  }
  VALUES ?type { ${values} }
  ?item wdt:P31 ?type .
  OPTIONAL { ?item wikibase:sitelinks ?sitelinks . }
  OPTIONAL { ?trArticle schema:about ?item ; schema:isPartOf <https://tr.wikipedia.org/> . }
  OPTIONAL { ?enArticle schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> . }
  OPTIONAL { ?item schema:description ?desc . FILTER(LANG(?desc) = "tr") }
  OPTIONAL { ?item wdt:P18 ?image . }
  OPTIONAL { ?item wdt:P131 ?admin . ?admin wdt:P625 ?adminCoord . }
  OPTIONAL { ?item wdt:P1435 wd:Q9259 . BIND(true AS ?unesco) }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "tr,en". }
} LIMIT 900`;
}

function parsePoint(wkt: string) {
  const match = /Point\(([-\d.]+) ([-\d.]+)\)/.exec(wkt);
  if (!match) return undefined;
  const longitude = Number(match[1]);
  const latitude = Number(match[2]);
  return Number.isFinite(latitude) && Number.isFinite(longitude) ? { latitude, longitude } : undefined;
}

/** Karoda saklanan sade kayıt; yer (Place) her seferinde o anki bölge adıyla kurulur. */
export type WikidataRecord = {
  qid: string; name: string; lat: number; lon: number; type: string; sitelinks: number;
  article?: string; desc?: string; image?: string; unesco?: boolean; snapped?: boolean;
  /** İl ve ilçe adı (gömülü veri setinden; yoksa il konumdan bulunur). */
  province?: string;
  district?: string;
};

async function fetchWikidataTile(box: TileBox): Promise<WikidataRecord[]> {
  if (Date.now() < blockedUntil) throw new Error('Wikidata kısa bir süre bekletiyor.');
  const wait = Math.max(0, 1_000 - (Date.now() - lastRequestAt));
  if (wait) await new Promise<void>((resolve) => setTimeout(resolve, wait));
  lastRequestAt = Date.now();
  const url = endpoint + '?format=json&query=' + encodeURIComponent(buildQuery(box));
  let body: SparqlResponse;
  try {
    // Sinyalsiz: yarıda kesilmez. Kutu sorgusu birkaç saniyede biter; üst sınır 35 sn.
    body = await requestJson<SparqlResponse>(url, {
      headers: { Accept: 'application/sparql-results+json', 'User-Agent': 'LetsTravel/1.0 (travel discovery app; React Native)' },
    }, 35_000);
  } catch (error) {
    if (error instanceof Error && /Servis yanıtı: (429|503)/.test(error.message)) blockedUntil = Date.now() + 75_000;
    throw error;
  }
  const rows = body.results?.bindings ?? [];
  // Türkiye'deki pek çok ören yeri/kale kaydına bağlı olduğu köyün ya da ilçenin merkez koordinatı kopyalanmış:
  // kaydın konumu, bağlı olduğu yerleşimin (P131) konumuyla neredeyse aynıysa "yaklaşık" sayılır ve düzeltilir.
  const snapped = new Set<string>();
  for (const row of rows) {
    const own = parsePoint(row.coord.value);
    const admin = row.adminCoord ? parsePoint(row.adminCoord.value) : undefined;
    if (own && admin && Math.abs(own.latitude - admin.latitude) < 0.003 && Math.abs(own.longitude - admin.longitude) < 0.004) {
      snapped.add(row.item.value.split('/').pop() ?? '');
    }
  }
  const seen = new Set<string>();
  return rows.flatMap((row): WikidataRecord[] => {
    const qid = row.item.value.split('/').pop() ?? '';
    const type = row.type.value.split('/').pop() ?? '';
    const point = parsePoint(row.coord.value);
    const name = row.itemLabel?.value ?? '';
    // Etiketi olmayan kayıtlar (yalnızca Q numarası) kullanıcıya anlamsız görünür.
    if (!types[type] || !point || !name || /^Q\d+$/.test(name) || seen.has(qid)) return [];
    seen.add(qid);
    return [{
      qid, name, lat: point.latitude, lon: point.longitude, type, sitelinks: Number(row.sitelinks?.value ?? 0),
      article: row.trArticle?.value ?? row.enArticle?.value, desc: row.desc?.value, image: row.image?.value,
      unesco: row.unesco?.value === 'true' || undefined, snapped: snapped.has(qid) || undefined,
    }];
  });
}

const wikidataTiles = createTileLayer<WikidataRecord>({
  id: 'wikidata-v1',
  tileSize: 0.5,
  ttlMs: 10 * 24 * 60 * 60 * 1000,
  maxAgeMs: 90 * 24 * 60 * 60 * 1000,
  maxStored: 160,
  concurrency: 1,
  retryMs: 60_000,
  fetchTile: fetchWikidataTile,
});

/** İlk harfi Türkçe kurala göre büyütür. toLocaleUpperCase('tr-TR') Hermes'te pahalı; binlerce kayıt dönüştürülürken
 *  harita açılışında saniyeler sürüyordu (6 Aralık 2026 profili). */
function capitalizeTr(text: string) {
  const first = text.charAt(0);
  return (first === 'i' ? 'İ' : first === 'ı' ? 'I' : first.toUpperCase()) + text.slice(1);
}

export function toPlace(record: WikidataRecord, regionName: string, typeInfo?: TypeInfo): Place {
  const info = typeInfo ?? types[record.type];
  const lesserKnown = record.sitelinks <= 2;
  // İl, taranan bölgeden değil yerin kendi konumundan (data/provinceLocation).
  const region = record.province ?? provinceNameAt({ latitude: record.lat, longitude: record.lon }, regionName);
  return {
    id: 'wd-' + record.qid,
    name: record.name,
    district: record.district ?? region,
    region,
    regionKeys: [region],
    country: '',
    category: info.category,
    kind: lesserKnown && info.kind === 'Bilinen tarihî yer' ? 'Keşif adayı' : info.kind,
    description: record.desc ? capitalizeTr(record.desc) + '.' : info.label + '.',
    duration: '',
    coordinateLabel: record.lat.toFixed(5) + ', ' + record.lon.toFixed(5),
    verificationLabel: 'Wikidata · ' + info.label + (lesserKnown ? ' · az bilinen' : '') + (record.snapped ? ' · konum yerleşim merkezinden, yaklaşık' : ''),
    sourceUrl: record.article ?? 'https://www.wikidata.org/wiki/' + record.qid,
    icon: info.icon,
    color: info.category === 'Tarih' || info.category === 'Mimari miras' ? '#8A5A22' : info.category === 'Manzara' ? '#D2573F' : '#0E6B66',
    mapX: 0.5, mapY: 0.5, worldX: 0.5, worldY: 0.5,
    lesserKnown,
    typeLabel: info.label,
    details: record.unesco || record.sitelinks ? { ...(record.unesco ? { unesco: true } : null), sitelinks: record.sitelinks } : undefined,
    imageUrl: record.image ? record.image.replace(/^http:/, 'https:') + '?width=640' : undefined,
  };
}

/** Çevrimdışı indirme için: alanın Wikidata karolarını cihaza yazar. */
export async function prefetchWikidataArea(area: Area, options: { signal?: AbortSignal; onTile?: () => void } = {}) {
  const result = await wikidataTiles.load(area, { signal: options.signal, maxTiles: 16, onTile: () => options.onTile?.() });
  return { tiles: result.tiles, failed: result.failed, places: result.items.map((record) => toPlace(record, 'Çevrimdışı')) };
}
export function wikidataTileCount(area: Area) {
  return wikidataTiles.tilesFor(area, 16).length;
}

export async function getWikidataPlaces(
  area: Area, regionName: string, signal?: AbortSignal,
  options: { onPartial?: (places: Place[]) => void; onComplete?: (info: { failedTiles: number; tiles: number }) => void } = {},
): Promise<Place[]> {
  if (area.latitudeDelta > 3.6 || area.longitudeDelta > 5) return [];
  const found = new Map<string, Place>();
  const add = (records: WikidataRecord[]) => {
    if (signal?.aborted) return;
    const fresh = records.filter((record) => !found.has(record.qid) && types[record.type]);
    if (!fresh.length) return;
    const points = fresh.filter((record) => record.province == null)
      .map(({ lat, lon }) => ({ latitude: lat, longitude: lon }));
    const provinces = provinceNamesAt(points, regionName);
    let index = 0;
    for (const record of fresh) {
      const enriched = record.province == null ? { ...record, province: provinces[index++] } : record;
      if (!found.has(record.qid)) found.set(record.qid, toPlace(enriched, regionName));
    }
  };
  const result = await wikidataTiles.load(area, {
    signal,
    maxTiles: 16,
    onTile: (records) => {
      const before = found.size;
      add(records);
      if (found.size > before) options.onPartial?.(Array.from(found.values()));
    },
  });
  add(result.items);
  options.onComplete?.({ failedTiles: result.failed, tiles: result.tiles });
  return Array.from(found.values());
}
