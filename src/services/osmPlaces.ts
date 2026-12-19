import type { Place, PlaceCategory, PlaceDetails, PlaceKind } from '../data/places';
import { provinceNameAt, provinceNamesAt } from '../data/provinceLocation';
import type { GeoPoint } from './geocoding';
import { requestJson } from './request';
import { createTileLayer, tileBoxString } from './tileCache';
import type { TileBox } from './tileCache';

export type OverpassElement = {
  geometry?: Array<{ lat: number; lon: number } | null>;
  members?: Array<{ type: string; ref: number; role?: string }>;
  type: string;
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
};

export type OverpassResponse = { elements?: OverpassElement[]; remark?: string };

/**
 * Sorgu sonucunu KOORDİNATLARIYLA yazdırır: noktalar kendi enlem/boylamıyla (`out body`), yollar ve ilişkiler
 * merkez noktasıyla (`out tags center`, üye listeleri olmadan).
 * DİKKAT: "out tags center" tek noktalı kayıtların koordinatını VERMEZ ("tags" kipi geometri içermez, "center"
 * yalnızca yol/ilişkiye merkez ekler). Eskiden bütün sorgular böyleydi: müze, kale, otel, benzinlik, lokanta gibi
 * nokta olarak işaretli kayıtların hepsi koordinatsız gelip eleniyordu.
 */
export function selectWithCoordinates(statements: string, limit: number) {
  return '(' + statements + ')->.found;node.found;out body ' + limit + ';(way.found;relation.found;);out tags center ' + limit + ';';
}

export async function queryEuropeanOverpass(query: string, signal?: AbortSignal, timeoutMs = 3_500) {
  const configured = process.env.EXPO_PUBLIC_OVERPASS_URL;
  if (configured && configured !== 'https://overpass-api.de/api/interpreter') return undefined;
  return requestJson<OverpassResponse>(
    'https://ovp.dresel.systems/api/interpreter?data=' + encodeURIComponent(query),
    { signal, headers: { Accept: 'application/json', 'User-Agent': 'Orvian/1.0 (travel app)' } },
    timeoutMs,
  );
}

/*
 * Overpass istemcisi
 * ------------------
 * Ücretsiz, anahtarsız ve dünya kapsamlı üç sunucu kullanılır (OSM wiki "Overpass API" listesi):
 * FOSSGIS ana sunucusu (sık sık aşırı yüklü) ve private.coffee (hız sınırı yok).
 *  - Sunucu başına en fazla 2 eş zamanlı istek (nezaket kuralı); iş yükü en hızlı/boş sunucuya gider.
 *  - "Yedek istek": cevap birkaç saniyede gelmezse aynı sorgu diğer sunucuya da gönderilir, ilk gelen kullanılır.
 *  - 429/5xx/zaman aşımı veren sunucu bir süre dinlenmeye alınır, istek diğerinde denenir.
 * EXPO_PUBLIC_OVERPASS_URL tanımlıysa önce o kullanılır.
 *
 * 1 Aralık 2026 ölçümü (haritada OSM yerlerinin hiç gelmemesinin sebebi):
 *  - overpass-api.de otomatik istemcileri artık reddediyor (502 + "for automated use, run a local instance"):
 *    kurallarına uyulur, listeden çıkarıldı.
 *  - overpass.private.coffee ve overpass.kumi.systems 15 sn'de cevap vermiyor (yedek olarak kalıyor).
 *  - ovp.dresel.systems (Avrupa + Türkiye verisi) çalışıyor: İstanbul tarihî yarımada 0,2° karo 4 sn / 555 kayıt;
 *    Manisa, Van, Erzurum, Şanlıurfa < 1 sn. Yalnız Avrupa/Türkiye kutusunda kullanılır (dışında boş döner ve
 *    o boş sonuç günlerce önbellekte kalırdı).
 */
const EUROPE_ENDPOINT = 'https://ovp.dresel.systems/api/interpreter';
const endpoints = Array.from(new Set([
  process.env.EXPO_PUBLIC_OVERPASS_URL,
  EUROPE_ENDPOINT,
  'https://overpass.private.coffee/api/interpreter',
  // kumi.systems: Almanya'da, yüksek kapasiteli ücretsiz ayna (OSM wiki listesi).
  'https://overpass.kumi.systems/api/interpreter',
].filter((value): value is string => Boolean(value))));
const MAX_PER_ENDPOINT = 2;
const health = new Map(endpoints.map((url, index) => [url, { inFlight: 0, failures: 0, coolUntil: 0, latency: 2_000 + index * 300, lastStart: 0 }]));
const headers = { Accept: 'application/json', 'User-Agent': 'Roamly-Discovery/1.0 (travel app)' };

function pickEndpoint(exclude: Set<string>, limit: number) {
  const now = Date.now();
  const open = endpoints.filter((url) => !exclude.has(url));
  const ready = open.filter((url) => { const h = health.get(url)!; return h.coolUntil <= now && h.inFlight < limit; });
  // Önce en boş, sonra en hızlı sunucu: yük sunuculara dağılır. Eskiden hep aynı sunucuya (overpass-api.de) gidiliyor,
  // onun IP başına sorgu sınırı dolunca 429 ("rate_limited") alınıp her şey birden kopuyordu.
  // 16 Aralık 2026 (ölçüldü): private.coffee ve kumi 0,16 sn'de 200 + HTML hata sayfası dönüyor (veritabanları yok). Boş
  // oldukları için hep ilk seçiliyorlardı. Artık son isteği hatasız olan sunucu önce gelir.
  if (ready.length) return ready.sort((a, b) => Number(health.get(a)!.failures > 0) - Number(health.get(b)!.failures > 0)
    || health.get(a)!.inFlight - health.get(b)!.inFlight || health.get(a)!.latency - health.get(b)!.latency)[0];
  return undefined;
}

/** Denenebilecek bütün sunucular "dinlenmede" mi (yakın zamanda hata/zaman aşımı verdi)? */
function allCooling(exclude: Set<string>) {
  const now = Date.now();
  const open = endpoints.filter((url) => !exclude.has(url));
  return open.length > 0 && open.every((url) => health.get(url)!.coolUntil > now);
}

async function acquireEndpoint(exclude: Set<string>, signal: AbortSignal | undefined, limit: number) {
  for (;;) {
    if (signal?.aborted) throw new Error('İstek iptal edildi.');
    const url = pickEndpoint(exclude, limit);
    if (url) {
      const h = health.get(url)!;
      // Aynı sunucuya art arda çok hızlı istek gönderme.
      const wait = Math.max(0, 250 - (Date.now() - h.lastStart));
      h.inFlight += 1;
      h.lastStart = Date.now() + wait;
      if (wait) await new Promise<void>((resolve) => setTimeout(resolve, wait));
      return url;
    }
    if (endpoints.every((item) => exclude.has(item))) throw new Error('Overpass sunucularına ulaşılamadı.');
    // Sunucuların hepsi az önce hata verdiyse (çöktü / "kapasite dolu") sıra bekleyip onları daha da yorma:
    // hemen vazgeç; harita gömülü veri ve diğer kaynaklarla devam eder, karo dinlenme süresi sonunda yeniden denenir.
    if (allCooling(exclude)) throw new Error('OpenStreetMap sunucuları şu an yanıt vermiyor.');
    await waitForEndpoint(exclude, signal);
  }
}

// Boş sunucu bekleyenler: eskiden her bekleyen 150 ms'de bir yoklama yapıyordu. Onlarca karo sıradayken bu JS iş
// parçacığını saniyelerce meşgul ediyordu (6 Aralık 2026 profili: harita açılışında 22 sn'nin 10,5 sn'si). Şimdi bir
// istek bitince ya da dinlenme süresi dolunca uyandırılırlar.
const endpointWaiters = new Set<() => void>();
function releaseEndpoint(h: { inFlight: number }) {
  h.inFlight = Math.max(0, h.inFlight - 1);
  for (const wake of [...endpointWaiters]) wake();
}
function waitForEndpoint(exclude: Set<string>, signal: AbortSignal | undefined) {
  const now = Date.now();
  // Dinlenmesi en erken biten sunucu: o anda da bir kez bak (istek bitmese bile).
  const cooling = endpoints.filter((url) => !exclude.has(url)).map((url) => health.get(url)!.coolUntil).filter((until) => until > now);
  const delay = Math.min(5_000, Math.max(100, cooling.length ? Math.min(...cooling) - now : 5_000));
  return new Promise<void>((resolve) => {
    const done = () => {
      endpointWaiters.delete(done);
      clearTimeout(timer);
      signal?.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, delay);
    endpointWaiters.add(done);
    signal?.addEventListener('abort', done);
  });
}

async function runOn(url: string, query: string, signal: AbortSignal, timeoutMs: number) {
  const started = Date.now();
  const h = health.get(url)!;
  try {
    let body: OverpassResponse;
    try {
      body = await requestJson<OverpassResponse>(url, {
        method: 'POST', signal, headers: { ...headers, 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(query),
      }, timeoutMs);
    } catch (error) {
      if (signal.aborted || !(error instanceof Error) || !/Servis yanıtı: (405|406)$/.test(error.message)) throw error;
      body = await requestJson<OverpassResponse>(url + '?data=' + encodeURIComponent(query), { signal, headers }, timeoutMs);
    }
    // Sunucu zaman aşımında 200 + "remark" döndürür: bu da hata sayılır.
    if (body.remark && /runtime error|timed out|out of memory|rate_limited/i.test(body.remark) && !body.elements?.length) throw new Error('Overpass: ' + body.remark);
    h.failures = 0;
    h.coolUntil = 0;
    h.latency = h.latency * 0.6 + (Date.now() - started) * 0.4;
    return body;
  } catch (error) {
    if (!signal.aborted) {
      h.failures += 1;
      // "Kapasite dolu" (502/503/504) ya da cevapsızlık: sunucu çökük demektir, art arda denemek boşuna.
      const overloaded = error instanceof Error && /Servis yanıtı: (502|503|504|429)|abort/i.test(error.message);
      h.coolUntil = Date.now() + (overloaded ? 30_000 : 15_000) * Math.min(h.failures, 4);
      h.latency = h.latency * 0.6 + Math.max(timeoutMs, Date.now() - started) * 0.4;
    }
    throw error;
  } finally {
    releaseEndpoint(h);
  }
}

/**
 * Ortak Overpass çağrısı. `hedgeMs` sonra cevap yoksa sorgu ikinci sunucuya da gönderilir; ilk başarılı cevap döner.
 * `background`: konum düzeltme, rota koridoru gibi kullanıcının beklemediği sorgular. Bunlar sunucu başına en fazla
 * 1 yer kaplar ve yedek istek göndermez; böylece ekrandaki alanın taraması hiçbir zaman sıra beklemez
 * (eskiden arka plan sorguları 4 yerin hepsini doldurunca "Çevre taranıyor" sonsuza dek bekleyebiliyordu).
 * Her çağrının kesin bir süre sınırı vardır (sıra bekleme dahil).
 */
export function overpassQuery(query: string, signal?: AbortSignal, timeoutMs = 20_000, hedgeMs = 4_000, options: { background?: boolean; outsideEurope?: boolean } = {}): Promise<OverpassResponse> {
  const limit = options.background ? MAX_PER_ENDPOINT - 1 : MAX_PER_ENDPOINT;
  return new Promise<OverpassResponse>((resolve, reject) => {
    // Avrupa sunucusu Avrupa dışını bilmez: oraya sorulmaz (denenmiş sayılır).
    const tried = new Set<string>(options.outsideEurope ? [EUROPE_ENDPOINT] : []);
    const controllers: AbortController[] = [];
    let running = 0;
    let finished = false;
    let lastError: unknown = new Error('Overpass isteği başarısız.');
    let hedge: ReturnType<typeof setTimeout> | undefined;
    const deadline = setTimeout(() => finish(new Error('Overpass zaman aşımı.')), timeoutMs * (options.background ? 2 : 1) + 6_000);
    const finish = (error: unknown, body?: OverpassResponse) => {
      if (finished) return;
      finished = true;
      clearTimeout(deadline);
      if (hedge) clearTimeout(hedge);
      signal?.removeEventListener('abort', onAbort);
      controllers.forEach((controller) => controller.abort());
      if (body) resolve(body); else reject(error);
    };
    const onAbort = () => finish(new Error('İstek iptal edildi.'));
    if (signal?.aborted) { clearTimeout(deadline); reject(new Error('İstek iptal edildi.')); return; }
    signal?.addEventListener('abort', onAbort);
    const launch = () => {
      if (finished || tried.size >= endpoints.length) return;
      running += 1;
      const controller = new AbortController();
      controllers.push(controller);
      let acquired = false;
      acquireEndpoint(tried, controller.signal, limit).then((url) => {
        acquired = true;
        tried.add(url);
        if (finished) { releaseEndpoint(health.get(url)!); return; }
        return runOn(url, query, controller.signal, timeoutMs).then((body) => finish(null, body));
      }).catch((error: unknown) => {
        if (finished || controller.signal.aborted) return;
        lastError = error;
      }).finally(() => {
        running -= 1;
        if (finished) return;
        // Sunucu bile alınamadıysa (hepsi dinlenmede): yeniden denemek aynı hatayı hemen verir. Eskiden burada
        // `tried` büyümediği için launch() kendini beklemeden sonsuz kez çağırıyor, zaman aşımına (~20 sn) kadar JS iş
        // parçacığını kilitliyordu: harita dokunuşları gelmiyor, "Yol tarifi" donuyordu (6 Aralık 2026, profille ölçüldü).
        if (!acquired) { if (running === 0) finish(lastError); return; }
        // Başarısız oldu: denenmemiş sunucu varsa orada dene, yoksa (başka deneme sürmüyorsa) hata.
        if (tried.size < endpoints.length) launch();
        else if (running === 0) finish(lastError);
      });
    };
    launch();
    if (endpoints.length > 1 && !options.background) hedge = setTimeout(() => { if (!finished && running < 2) launch(); }, hedgeMs);
  });
}

function coordinateLabel(point: GeoPoint) {
  const latitudeDirection = point.latitude < 0 ? 'S' : 'N';
  const longitudeDirection = point.longitude < 0 ? 'W' : 'E';
  // 6 ondalık ≈ 10 cm: konum metne yazılırken yuvarlanıp sapmasın (4 ondalık ~11 m kaydırıyordu).
  return Math.abs(point.latitude).toFixed(6) + '° ' + latitudeDirection + ' · '
    + Math.abs(point.longitude).toFixed(6) + '° ' + longitudeDirection;
}

function elementCenter(element: OverpassElement) {
  return element.center ?? (element.lat !== undefined && element.lon !== undefined ? { lat: element.lat, lon: element.lon } : undefined);
}

export function makePlace(element: OverpassElement, scanRegion: string, resolvedRegion?: string): Place | undefined {
  const tags = element.tags ?? {};
  const name = tags['name:tr'] || tags.name || tags['name:en'];
  const point = elementCenter(element);
  if (!name || !point) return undefined;
  // İl, taranan bölgeden değil yerin kendi konumundan (data/provinceLocation).
  const region = resolvedRegion ?? provinceNameAt({ latitude: point.lat, longitude: point.lon }, scanRegion);

  // Anma plaketi, sınır taşı gibi gezilecek yer olmayan tarihî kayıtları ele.
  if (tags.historic && !tags['ref:kulturvarliklari'] && /^(memorial|boundary_stone|milestone|wayside_cross|wayside_shrine|marker|district|yes|building|house|tomb|grave)$/.test(tags.historic)
    && !tags.tourism && !tags.wikidata) return undefined;
  const isMuseum = tags.amenity === 'museum' || tags.tourism === 'museum';
  const isViewpoint = tags.tourism === 'viewpoint' || tags.viewpoint === 'yes';
  const isWaterfall = tags.natural === 'waterfall';
  const isCave = tags.natural === 'cave_entrance';
  const isPeak = tags.natural === 'peak';
  const isHistoric = Boolean(tags.historic);
  const historicLabels: Record<string, string> = {
    castle: 'Kale', fort: 'Kale', ruins: 'Harabe', archaeological_site: 'Ören yeri', monument: 'Anıt', aqueduct: 'Su kemeri',
    bridge: 'Tarihî köprü', caravanserai: 'Kervansaray', city_gate: 'Kent kapısı', church: 'Tarihî kilise', mosque: 'Tarihî cami',
    monastery: 'Manastır', tumulus: 'Tümülüs', rock_cut_tomb: 'Kaya mezarı', citywalls: 'Sur', tower: 'Tarihî kule', fountain: 'Tarihî çeşme',
  };
  const typeLabel = isMuseum ? 'Müze' : isViewpoint ? 'Seyir noktası' : isWaterfall ? 'Şelale' : isCave ? 'Mağara' : isPeak ? 'Zirve'
    : isHistoric ? historicLabels[tags.historic] ?? 'Tarihî yer' : tags['ref:kulturvarliklari'] ? 'Tescilli kültür varlığı' : 'Gezilecek yer';
  const lesserKnown = !tags.wikidata && !tags.wikipedia;
  const commons = tags.wikimedia_commons && /^File:/i.test(tags.wikimedia_commons) ? tags.wikimedia_commons.replace(/^File:/i, '') : undefined;
  const imageUrl = commons ? 'https://commons.wikimedia.org/wiki/Special:FilePath/' + encodeURIComponent(commons) + '?width=640'
    : tags.image && /^https:\/\//.test(tags.image) ? tags.image : undefined;
  const wikiMatch = tags.wikipedia ? /^([a-z]{2,3}):(.+)$/.exec(tags.wikipedia) : null;
  const wikipediaUrl = wikiMatch ? 'https://' + wikiMatch[1] + '.wikipedia.org/wiki/' + encodeURIComponent(wikiMatch[2].replace(/ /g, '_')) : undefined;
  const fee = tags.fee === 'no' ? 'Ücretsiz' : tags.fee === 'yes' ? 'Ücretli' : tags.charge ? tags.charge : undefined;
  const wheelchair: PlaceDetails['wheelchair'] = tags.wheelchair === 'yes' || tags.wheelchair === 'limited' || tags.wheelchair === 'no' ? tags.wheelchair : undefined;
  const details: PlaceDetails = {
    openingHours: tags.opening_hours,
    fee,
    website: tags.website || tags['contact:website'],
    phone: tags.phone || tags['contact:phone'],
    elevation: tags.ele && /^\d+(\.\d+)?$/.test(tags.ele) ? Math.round(Number(tags.ele)) + ' m' : undefined,
    wheelchair,
    heritageRef: tags['ref:kulturvarliklari'],
  };
  const hasDetails = Object.values(details).some(Boolean);
  const kind: PlaceKind = isViewpoint ? 'Gizli seyir noktası' : isHistoric || isMuseum || tags['ref:kulturvarliklari'] ? 'Bilinen tarihî yer' : 'Keşif adayı';
  const category: PlaceCategory = isMuseum || isHistoric ? 'Tarih' : isViewpoint ? 'Manzara' : tags['ref:kulturvarliklari'] ? 'Mimari miras' : 'Doğa';
  const settlement = tags['addr:city'] || tags['addr:town'] || tags['addr:village'];
  const country = tags['addr:country']?.trim();
  const countryCode = country && /^[a-z]{2}$/i.test(country) ? country.toUpperCase() : undefined;
  const district = settlement || tags['addr:county'] || tags['addr:district'] || region;
  const icon = isMuseum ? 'library-outline' : isHistoric ? 'business-outline' : isViewpoint ? 'eye-outline' : isWaterfall ? 'water-outline'
    : isCave ? 'moon-outline' : isPeak ? 'triangle-outline' : 'sparkles-outline';
  const color = isMuseum || isHistoric ? '#D39A4E' : isViewpoint ? '#D87863' : '#66879A';
  return {
    id: 'osm-' + element.type + '-' + element.id,
    name,
    district,
    region,
    regionKeys: [region],
    country: country || 'OpenStreetMap',
    locality: settlement ? { name: settlement, countryCode, country: countryCode ? undefined : country, province: tags['addr:province'] || tags['addr:state'] } : undefined,
    category,
    kind,
    description: tags['description:tr'] || tags.description || tags['description:en'] || typeLabel + (lesserKnown ? ' · haritada az bilinen bir kayıt.' : '.'),
    duration: 'Yerinde keşfet',
    coordinateLabel: coordinateLabel({ latitude: point.lat, longitude: point.lon }),
    verificationLabel: 'OpenStreetMap · ' + typeLabel + (lesserKnown ? ' · az bilinen' : ''),
    sourceUrl: wikipediaUrl ?? 'https://www.openstreetmap.org/' + element.type + '/' + element.id,
    imageUrl,
    details: hasDetails || tags.wikidata ? { ...details, wikidata: /^Q\d+$/.test(tags.wikidata ?? '') ? tags.wikidata : undefined } : undefined,
    lesserKnown,
    typeLabel,
    icon,
    color,
    mapX: 0.5,
    mapY: 0.5,
    worldX: 0.5,
    worldY: 0.5,
  };
}


/* ───────────── Yer taraması: karo karo, cihazda kalıcı ─────────────
 * Yakın görünüm (≤ 0,9°): 0,2°'lik "ayrıntı" karoları; az bilinen yerler dahil her şey.
 * Uzak görünüm (≤ 5°): 1°'lik "öne çıkanlar" karoları; yalnızca Wikidata/Wikipedia bağlantılı (bilinen) yerler.
 * Eskiden tek, dev bir sorgu atılıyordu; büyük alanlarda sunucu süresi doluyor, kaydırınca yarıda kesiliyordu.
 */
const placeJunk = '^(memorial|boundary_stone|milestone|wayside_cross|wayside_shrine|marker|district|yes|building|house|tomb|grave)$';
const keptTags = /^(name|name:tr|name:en|historic|tourism|amenity|natural|viewpoint|wikidata|wikipedia|wikimedia_commons|image|ref:kulturvarliklari|opening_hours|fee|charge|website|contact:website|phone|contact:phone|ele|wheelchair|description|description:tr|description:en|stars|rooms|addr:(city|town|village|county|district|country|province|state))$/;

/** Saklanacak kadarını tutar (geometri ve gereksiz etiketler atılır): karo başına depolama ~3 kat küçülür. */
export function compactElement(element: OverpassElement): OverpassElement {
  const tags: Record<string, string> = {};
  for (const [key, value] of Object.entries(element.tags ?? {})) if (keptTags.test(key)) tags[key] = value;
  return { type: element.type, id: element.id, lat: element.lat, lon: element.lon, center: element.center, tags };
}

/** Karo Avrupa/Türkiye veri kapsamının dışında mı? */
function outsideEurope(box: TileBox) {
  return box.south < 34 || box.north > 72 || box.west < -25 || box.east > 45.5;
}

async function fetchOverpassTile(query: string, box: TileBox) {
  // Karo isteği sinyalsiz gönderilir: harita kaysa da yarıda kesilmez (sunucuda boşa çalışan sorgu kalmaz).
  const body = await overpassQuery(query, undefined, 14_000, 5_000, { outsideEurope: outsideEurope(box) });
  // Süresi dolmuş/yarım cevap önbelleğe yazılıp günlerce eksik gösterilmesin: hata sayılır, karo sonra yeniden denenir.
  if (body.remark && (!body.elements?.length || /runtime error|timed out|out of memory/i.test(body.remark))) throw new Error('Overpass: ' + body.remark);
  return (body.elements ?? []).map(compactElement);
}

const detailTiles = createTileLayer<OverpassElement>({
  id: 'osm-detail-v1',
  tileSize: 0.2,
  ttlMs: 3 * 24 * 60 * 60 * 1000,
  maxAgeMs: 45 * 24 * 60 * 60 * 1000,
  maxStored: 220,
  concurrency: 2,
  retryMs: 25_000,
  fetchTile: (box: TileBox) => {
    const area = '(' + tileBoxString(box) + ')';
    const filters = [
      '["historic"]["name"]["historic"!~"' + placeJunk + '"]',
      '["historic"~"' + placeJunk + '"]["name"]["wikidata"]',
      '["amenity"="museum"]["name"]',
      '["tourism"~"^(museum|attraction|viewpoint)$"]["name"]',
      '["natural"~"^(waterfall|cave_entrance)$"]["name"]',
      // Türkiye kültürel miras projesi: Kültür Varlıkları tescil numarası olan yapılar.
      '["ref:kulturvarliklari"]["name"]',
    ];
    return fetchOverpassTile('[out:json][timeout:25];' + selectWithCoordinates(filters.map((filter) => 'nwr' + filter + area + ';').join(''), 500)
      // Zirveler dağlık bölgede yüzlercedir: ayrı, küçük bir kotayla gelir ki tarihî yerlerin yerini kapmasın.
      + 'node["natural"="peak"]["name"]' + area + ';out body 40;', box);
  },
});

const notableTiles = createTileLayer<OverpassElement>({
  id: 'osm-notable-v1',
  tileSize: 1,
  ttlMs: 7 * 24 * 60 * 60 * 1000,
  maxAgeMs: 60 * 24 * 60 * 60 * 1000,
  maxStored: 120,
  concurrency: 2,
  retryMs: 30_000,
  fetchTile: (box: TileBox) => {
    const area = '(' + tileBoxString(box) + ')';
    const filters = [
      '["historic"]["name"]["wikidata"]["historic"!~"^(memorial|boundary_stone|milestone|wayside_cross|wayside_shrine|marker|district|tomb|grave)$"]',
      '["tourism"~"^(museum|attraction|viewpoint)$"]["name"]["wikidata"]',
      '["amenity"="museum"]["name"]["wikidata"]',
      '["natural"~"^(waterfall|cave_entrance|peak|canyon|gorge)$"]["name"]["wikidata"]',
    ];
    return fetchOverpassTile('[out:json][timeout:25];' + selectWithCoordinates(filters.map((filter) => 'nwr' + filter + area + ';').join(''), 400), box);
  },
});

/**
 * Çevrimdışı indirme: alanın bütün ayrıntı karolarını cihaza yazar (en çok `maxTiles`). Karo başına ilerleme bildirir.
 * Karolar önbellekte olduğu için sonra internetsiz açılan haritada yerler gelir.
 */
export async function prefetchOpenStreetMapArea(
  area: { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number },
  options: { signal?: AbortSignal; maxTiles?: number; onTile?: () => void } = {},
) {
  const maxTiles = options.maxTiles ?? 49;
  const result = await detailTiles.load(area, { signal: options.signal, maxTiles, onTile: () => options.onTile?.() });
  const places = result.items.flatMap((element) => { const place = makePlace(element, 'Çevrimdışı'); return place ? [place] : []; });
  return { tiles: result.tiles, failed: result.failed, places };
}
export function openStreetMapTileCount(area: { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number }, maxTiles = 49) {
  return detailTiles.tilesFor(area, maxTiles).length;
}

export async function getOpenStreetMapPlaces(
  region: { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number },
  regionName: string,
  signal?: AbortSignal,
  options: { onPartial?: (places: Place[]) => void; onComplete?: (info: { failedTiles: number; tiles: number }) => void } = {},
): Promise<Place[]> {
  const span = Math.max(region.latitudeDelta, region.longitudeDelta);
  if (span > 5) return [];
  const detail = span <= 0.9;
  const found = new Map<string, Place>();
  const add = (elements: OverpassElement[]) => {
    if (signal?.aborted) return;
    const fresh: OverpassElement[] = [];
    const points: GeoPoint[] = [];
    for (const element of elements) {
      if (found.has(element.type + '/' + element.id)) continue;
      const point = elementCenter(element);
      if (!point) continue;
      fresh.push(element);
      points.push({ latitude: point.lat, longitude: point.lon });
    }
    if (!fresh.length) return;
    const provinces = provinceNamesAt(points, regionName);
    for (let i = 0; i < fresh.length; i++) {
      const element = fresh[i];
      const id = element.type + '/' + element.id;
      if (found.has(id)) continue;
      const place = makePlace(element, regionName, provinces[i]);
      if (place) found.set(id, place);
    }
  };
  // Yoğun şehirlerde karolardan binlerce kayıt gelebilir: haritanın akıcı kalması için merkeze en yakın 1500'ü.
  const nearest = () => {
    const list = Array.from(found.values());
    if (list.length <= 1500) return list;
    const cos = Math.cos((region.latitude * Math.PI) / 180);
    const gap = (place: Place) => {
      const point = /([\d.]+)° ([NS]) · ([\d.]+)° ([EW])/.exec(place.coordinateLabel);
      if (!point) return Infinity;
      const lat = Number(point[1]) * (point[2] === 'S' ? -1 : 1);
      const lon = Number(point[3]) * (point[4] === 'W' ? -1 : 1);
      return Math.hypot(lat - region.latitude, (lon - region.longitude) * cos);
    };
    return list.map((place) => ({ place, gap: gap(place) })).sort((a, b) => a.gap - b.gap).slice(0, 1500).map(({ place }) => place);
  };
  const result = await (detail ? detailTiles : notableTiles).load(region, {
    signal,
    maxTiles: detail ? 25 : 20,
    onTile: (elements) => {
      const before = found.size;
      add(elements);
      if (found.size > before) options.onPartial?.(nearest());
    },
  });
  add(result.items);
  options.onComplete?.({ failedTiles: result.failed, tiles: result.tiles });
  return nearest();
}

