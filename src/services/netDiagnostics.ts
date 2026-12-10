/*
 * Geçici ağ teşhisi (yalnızca geliştirme modunda): haritanın kullandığı her sunucuyu telefonun kendi internetinden
 * dener ve süre / durum / sonuç sayısını Expo (Metro) kayıtlarına "[AĞ]" önekiyle yazar.
 * Amaç: "veri gelmiyor / bağlantı kopuyor" şikâyetinde hangi halkanın koptuğunu ölçerek bulmak.
 */
import * as Location from 'expo-location';
import { getOpenStreetMapPlaces } from './osmPlaces';
import { getWikidataPlaces } from './wikidataPlaces';
import { calculateRoutes } from './routing';

type Point = { latitude: number; longitude: number };

const log = (line: string) => console.log('[AĞ] ' + line);

async function timed(label: string, task: () => Promise<string>, timeoutMs = 30_000) {
  const started = Date.now();
  try {
    const result = await Promise.race([
      task(),
      new Promise<string>((_, reject) => setTimeout(() => reject(new Error('cevap yok (' + Math.round(timeoutMs / 1000) + ' sn)')), timeoutMs)),
    ]);
    log(label.padEnd(18) + ' OK   ' + String(Date.now() - started).padStart(6) + ' ms  ' + result);
  } catch (error) {
    log(label.padEnd(18) + ' HATA ' + String(Date.now() - started).padStart(6) + ' ms  ' + (error instanceof Error ? error.message : String(error)).slice(0, 70));
  }
}

async function raw(url: string, init: RequestInit = {}, timeoutMs = 25_000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { ...init, signal: controller.signal });
    const text = await response.text();
    let summary = 'durum ' + response.status;
    try {
      const body = JSON.parse(text);
      if (Array.isArray(body?.elements)) summary += ', ' + body.elements.length + ' öğe' + (body.remark ? ', not: ' + String(body.remark).slice(0, 40) : '');
      else if (body?.query?.pages) summary += ', ' + body.query.pages.length + ' sayfa';
      else if (body?.results?.bindings) summary += ', ' + body.results.bindings.length + ' satır';
      else if (Array.isArray(body?.features)) summary += ', ' + body.features.length + ' sonuç';
      else if (Array.isArray(body?.routes)) summary += ', ' + body.routes.length + ' rota';
      else if (body?.trip) summary += ', rota var';
    } catch {
      summary += ', JSON değil: ' + text.slice(0, 50).replace(/\s+/g, ' ');
    }
    if (!response.ok) throw new Error(summary);
    return summary;
  } finally {
    clearTimeout(timer);
  }
}

function placesQuery(center: Point, delta: number) {
  const box = [center.latitude - delta * 0.55, center.longitude - delta * 0.55, center.latitude + delta * 0.55, center.longitude + delta * 0.55]
    .map((value) => value.toFixed(4)).join(',');
  const junk = '^(memorial|boundary_stone|milestone|wayside_cross|wayside_shrine|marker|district|yes|building|house|tomb|grave)$';
  const filters = ['["historic"]["name"]["historic"!~"' + junk + '"]', '["historic"~"' + junk + '"]["name"]["wikidata"]', '["amenity"="museum"]["name"]',
    '["tourism"~"^(museum|attraction|viewpoint)$"]["name"]', '["natural"~"^(waterfall|cave_entrance)$"]["name"]', '["ref:kulturvarliklari"]["name"]'];
  const statements = filters.map((filter) => 'nwr' + filter + '(' + box + ');').join('');
  return '[out:json][timeout:12];(' + statements + ')->.found;node.found;out body 450;(way.found;relation.found;);out tags center 450;';
}

export async function runNetworkDiagnostics() {
  let center: Point = { latitude: 41.0082, longitude: 28.9784 };
  let where = 'İstanbul (varsayılan)';
  try {
    const last = await Location.getLastKnownPositionAsync();
    if (last) { center = { latitude: last.coords.latitude, longitude: last.coords.longitude }; where = 'telefonun konumu'; }
  } catch { /* izin yoksa varsayılan */ }
  log('--- test başladı · ' + where + ' ' + center.latitude.toFixed(2) + ',' + center.longitude.toFixed(2) + ' ---');
  const area = { ...center, latitudeDelta: 0.12, longitudeDelta: 0.12 };
  const target = { latitude: center.latitude + 0.05, longitude: center.longitude + 0.06 };
  const post = (query: string) => ({ method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json',
    'User-Agent': 'Roamly-Discovery/1.0 (travel app)' }, body: 'data=' + encodeURIComponent(query) });
  const query = placesQuery(center, 0.12);

  // 1) Her Overpass sunucusu tek tek (aynı anda), haritanın gerçek sorgusuyla.
  await Promise.all([
    timed('overpass-api.de', () => raw('https://overpass-api.de/api/interpreter', post(query))),
    timed('private.coffee', () => raw('https://overpass.private.coffee/api/interpreter', post(query))),
    timed('kumi.systems', () => raw('https://overpass.kumi.systems/api/interpreter', post(query))),
  ]);
  // 2) Diğer kaynaklar (aynı anda).
  const wiki = 'https://tr.wikipedia.org/w/api.php?action=query&generator=geosearch&ggsnamespace=0&ggslimit=100&ggsradius=10000&format=json'
    + '&formatversion=2&origin=*&prop=coordinates&ggscoord=' + center.latitude.toFixed(4) + '%7C' + center.longitude.toFixed(4);
  const osrm = (profile: string) => 'https://routing.openstreetmap.de/' + profile + '/route/v1/driving/' + center.longitude.toFixed(5) + ','
    + center.latitude.toFixed(5) + ';' + target.longitude.toFixed(5) + ',' + target.latitude.toFixed(5) + '?overview=false&alternatives=3&steps=true';
  const valhalla = 'https://valhalla1.openstreetmap.de/route?json=' + encodeURIComponent(JSON.stringify({
    locations: [{ lat: center.latitude, lon: center.longitude }, { lat: target.latitude, lon: target.longitude }], costing: 'auto', alternates: 2 }));
  await Promise.all([
    timed('wikidata sparql', async () => {
      const places = await getWikidataPlaces(area, 'Test', undefined);
      return places.length + ' yer';
    }, 40_000),
    timed('tr.wikipedia geo', () => raw(wiki, { headers: { 'User-Agent': 'Roamly-Discovery/1.0' } })),
    timed('osrm araba', () => raw(osrm('routed-car'))),
    timed('osrm yaya', () => raw(osrm('routed-foot'))),
    timed('osrm bisiklet', () => raw(osrm('routed-bike'))),
    timed('valhalla araba', () => raw(valhalla)),
    timed('photon arama', () => raw('https://photon.komoot.io/api/?limit=5&q=' + encodeURIComponent('Ulu Camii') + '&lat=' + center.latitude.toFixed(3)
      + '&lon=' + center.longitude.toFixed(3))),
    timed('nominatim', () => raw('https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=' + center.latitude.toFixed(5) + '&lon='
      + center.longitude.toFixed(5), { headers: { 'User-Agent': 'Orvian/1.0 (travel app)', Accept: 'application/json' } })),
  ]);
  // 3) Uygulamanın kendi boru hattı (sıra, yedek sunucu, zaman aşımı dahil): ekranda gerçekte ne oluyor?
  await timed('APP yer taraması', async () => (await getOpenStreetMapPlaces({ ...area, latitude: area.latitude + 0.003 }, 'Test')).length + ' yer', 40_000);
  await timed('APP rota (araç)', async () => {
    const routes = await calculateRoutes([center, target], 'Araç', false);
    return routes.length + ' rota, ' + Math.round((routes[0]?.distanceMeters ?? 0) / 1000) + ' km';
  }, 40_000);
  log('--- test bitti ---');
}

