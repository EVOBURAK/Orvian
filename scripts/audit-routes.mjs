// Rota denetimi (8 Aralık 2026): gerçek Türkiye yolculuklarını OSRM ve Valhalla ile canlı hesaplatır, uygulamanın
// seçtiği rotada bilinen hata türlerini arar ve sayılarla raporlar. Hedefler gömülü yer veri setinden (turkeyPlaces.json)
// alınır; yani uygulamanın gerçekte rota çizdiği koordinatlar denenir.
//
// Kullanım: node --dns-result-order=ipv4first scripts/audit-routes.mjs [--only=ad] [--json=çıktı.json]
//
// Kontroller (her rota için):
//   başlangıç/varış oturması : istenen nokta ile rotanın ilk/son noktası arası (varış > 150 m: rota yere ulaşmıyor)
//   varış seçimi             : uygulamadaki gibi routing/arrival.chooseArrival (otopark + iki motorun bitişi); seçildiyse
//                              rota oraya yeniden hesaplanır ve kontroller o rotada yapılır (--raw: varış seçimi yok)
//   dolambaç                 : yol mesafesi / kuş uçuşu (araçta > 1,9; kısa yolda > 2,6) VE diğer motor ≥ %15 daha kısa
//                              (iki motor da uzunsa sebep coğrafya: Boğaz, körfez, dağ yolu)
//   U dönüşü                 : başlangıç dışında "U dönüşü" adımı
//   geri dönüş/çıkmaz        : rota bir noktadan geçip ≥ 400 m sonra aynı noktaya (≤ 12 m) geri geliyor (yonca kavşak
//                              rampaları ~250 m: sayılmaz)
//   motor farkı              : seçilen rota iki motorun kısa olanından > %25 uzun; süre tahminleri > %25 ayrı (bilgi)
//   yol cinsi                : toprak/tarla yolu > 300 m ve öbür motorun rotasında yarısından az (24 Aralık 2026)
//   hız                      : araçta ortalama hız < 18 km/sa (şehirlerarası) ya da > 105 km/sa
//   feribot                  : rotada feribot adımı
import { registerHooks } from 'node:module';
import { pathToFileURL } from 'node:url';
import { readCatalog } from './place-catalog.mjs';
import fs from 'node:fs';
import path from 'node:path';

registerHooks({ resolve(spec, ctx, next) {
  try { return next(spec, ctx); } catch (error) {
    for (const ext of ['.ts', '/index.ts']) { try { return next(spec + ext, ctx); } catch { /* sonraki */ } }
    throw error;
  }
} });
const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const R = await import(pathToFileURL(path.join(root, 'src', 'routing', 'index.ts')).href);
// Hesap çekirdeği yalnız Rust (core/orvian-core): Node'da node:ffi ile yüklenir, uygulamadakiyle aynı köprü.
const { nodeCore } = await import(pathToFileURL(path.join(root, 'scripts', 'lib', 'orvian-core-node.mjs')).href);
const { routingKernelsFor } = await import(pathToFileURL(path.join(root, 'src', 'core', 'routingKernels.ts')).href);
R.setRoutingKernels(routingKernelsFor(nodeCore));
const data = readCatalog(fs.readFileSync(path.join(root, 'src', 'data', 'turkeyPlaces.json'), 'utf8'));
const arg = (name) => process.argv.find((item) => item.startsWith('--' + name + '='))?.slice(name.length + 3);

const fold = (text) => text.toLocaleLowerCase('tr-TR').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ı/g, 'i');
/** Veri setinden ada göre yer (en çok bağlantılı olan). */
function place(name) {
  const key = fold(name);
  const rows = data.rows.filter((row) => fold(row[1]) === key);
  if (!rows.length) throw new Error('Veri setinde yok: ' + name);
  const row = rows.sort((a, b) => (b[5] ?? 0) - (a[5] ?? 0))[0];
  return { latitude: row[2] / 1e5, longitude: row[3] / 1e5, flags: row[6] };
}

const city = {
  İstanbulSultanahmet: { latitude: 41.0054, longitude: 28.9768 }, İstanbulKadıköy: { latitude: 40.9906, longitude: 29.0230 },
  İstanbulTaksim: { latitude: 41.0369, longitude: 28.9850 }, Ankara: { latitude: 39.9208, longitude: 32.8541 },
  İzmir: { latitude: 38.4189, longitude: 27.1287 }, Karşıyaka: { latitude: 38.4555, longitude: 27.1100 },
  Manisa: { latitude: 38.6148, longitude: 27.4265 }, Selçuk: { latitude: 37.9508, longitude: 27.3683 },
  Denizli: { latitude: 37.7765, longitude: 29.0864 }, Antalya: { latitude: 36.8841, longitude: 30.7056 },
  Fethiye: { latitude: 36.6213, longitude: 29.1164 }, Kaş: { latitude: 36.2018, longitude: 29.6377 },
  Nevşehir: { latitude: 38.6244, longitude: 34.7144 }, Trabzon: { latitude: 41.0027, longitude: 39.7168 },
  Rize: { latitude: 41.0201, longitude: 40.5234 }, Adıyaman: { latitude: 37.7648, longitude: 38.2786 },
  Bursa: { latitude: 40.1885, longitude: 29.0610 }, Bergama: { latitude: 39.1214, longitude: 27.1799 },
  Karabük: { latitude: 41.2061, longitude: 32.6204 }, Bartın: { latitude: 41.6344, longitude: 32.3375 },
  Kars: { latitude: 40.6013, longitude: 43.0975 }, Doğubayazıt: { latitude: 39.5470, longitude: 44.0840 },
  Konya: { latitude: 37.8746, longitude: 32.4932 }, Bolu: { latitude: 40.7350, longitude: 31.6061 },
  Aydın: { latitude: 37.8444, longitude: 27.8458 }, Muğla: { latitude: 37.2153, longitude: 28.3636 },
  Bodrum: { latitude: 37.0344, longitude: 27.4305 }, Çanakkale: { latitude: 40.1553, longitude: 26.4142 },
  Şanlıurfa: { latitude: 37.1591, longitude: 38.7969 }, Gaziantep: { latitude: 37.0662, longitude: 37.3833 },
  Mardin: { latitude: 37.3129, longitude: 40.7339 }, Edirne: { latitude: 41.6771, longitude: 26.5557 },
};

// [ad, başlangıç, varış (yer adı ya da nokta), mod]
const cases = [
  // Şehirler arası
  ['İstanbul → Ankara', city.İstanbulTaksim, city.Ankara, 'Araç'],
  ['İzmir → Antalya', city.İzmir, city.Antalya, 'Araç'],
  ['Manisa → İzmir', city.Manisa, city.İzmir, 'Araç'],
  ['Ankara → Konya', city.Ankara, city.Konya, 'Araç'],
  ['Bursa → Çanakkale', city.Bursa, city.Çanakkale, 'Araç'],
  // Şehir içi
  ['Kadıköy → Taksim', city.İstanbulKadıköy, city.İstanbulTaksim, 'Araç'],
  ['Konak → Karşıyaka', city.İzmir, city.Karşıyaka, 'Araç'],
  // Tarihî yerler (veri setindeki koordinata)
  ['Selçuk → Efes', city.Selçuk, 'Efes', 'Araç'],
  ['Denizli → Hierapolis', city.Denizli, 'Hierapolis', 'Araç'],
  ['Antalya → Aspendos', city.Antalya, 'Aspendos', 'Araç'],
  ['Antalya → Perge', city.Antalya, 'Perge', 'Araç'],
  ['Aydın → Afrodisias', city.Aydın, 'Afrodisias', 'Araç'],
  ['Bergama → Bergama Akropolü', city.Bergama, 'Pergamon', 'Araç'],
  ['Manisa → Aigai', city.Manisa, 'Aigai', 'Araç'],
  ['Manisa → Sardes', city.Manisa, 'Sardis', 'Araç'],
  ['Manisa → Manisa Kalesi', city.Manisa, 'Manisa Kalesi', 'Araç'],
  ['Trabzon → Sümela Manastırı', city.Trabzon, 'Sümela Manastırı', 'Araç'],
  ['Adıyaman → Nemrut Dağı', city.Adıyaman, 'Nemrut Dağı', 'Araç'],
  ['Kars → Ani', city.Kars, 'Ani', 'Araç'],
  ['Doğubayazıt → İshak Paşa Sarayı', city.Doğubayazıt, 'İshak Paşa Sarayı', 'Araç'],
  ['Şanlıurfa → Göbeklitepe', city.Şanlıurfa, 'Göbeklitepe', 'Araç'],
  ['Çanakkale → Troya', city.Çanakkale, 'Troya', 'Araç'],
  ['Muğla → Knidos', city.Muğla, 'Knidos', 'Araç'],
  ['Bodrum → Bodrum Kalesi', city.Bodrum, 'Bodrum Kalesi', 'Araç'],
  ['Konya → Çatalhöyük', city.Konya, 'Çatalhöyük', 'Araç'],
  ['Mardin → Deyrulzafaran Manastırı', city.Mardin, 'Deyrulzafaran Manastırı', 'Araç'],
  ['Edirne → Selimiye Camii', city.Edirne, 'Selimiye Camii', 'Araç'],
  ['Ankara → Anıtkabir', city.Ankara, 'Anıtkabir', 'Araç'],
  ['Sultanahmet → Topkapı Sarayı', city.İstanbulSultanahmet, 'Topkapı Sarayı', 'Araç'],
  // Doğa
  ['Fethiye → Ölüdeniz', city.Fethiye, 'Ölüdeniz-Kıdrak Tabiat Parkı', 'Araç'],
  ['Fethiye → Saklıkent Kanyonu', city.Fethiye, 'Saklıkent Kanyonu', 'Araç'],
  ['Kaş → Kaputaş Plajı', city.Kaş, 'Kaputaş Plajı', 'Araç'],
  ['Rize → Ayder Şelalesi', city.Rize, 'Ayder Şelalesi', 'Araç'],
  ['Trabzon → Uzungöl', city.Trabzon, 'Uzungöl', 'Araç'],
  ['Bolu → Abant Gölü', city.Bolu, 'Abant Gölü', 'Araç'],
  ['Bursa → Uludağ', city.Bursa, 'Uludağ', 'Araç'],
  ['Nevşehir → Göreme Ören Yeri', city.Nevşehir, 'Göreme Ören Yeri', 'Araç'],
  ['Manisa → Spil Dağı', city.Manisa, 'Spil Dağı', 'Araç'],
  ['Karabük → Safranbolu', city.Karabük, { latitude: 41.2510, longitude: 32.6940 }, 'Araç'],
  ['Bartın → Amasra Kalesi', city.Bartın, 'Amasra Kalesi', 'Araç'],
  // Yürüyüş
  ['Sultanahmet → Galata Kulesi (yaya)', city.İstanbulSultanahmet, 'Galata Kulesi', 'Yaya'],
  ['Sultanahmet → Süleymaniye Camii (yaya)', city.İstanbulSultanahmet, 'Süleymaniye Camii', 'Yaya'],
  ['Manisa → Manisa Kalesi (yaya)', city.Manisa, 'Manisa Kalesi', 'Yaya'],
  ['Selçuk → Efes (yaya)', city.Selçuk, 'Efes', 'Yaya'],
  ['Göreme → Uçhisar Kalesi (yaya)', { latitude: 38.6431, longitude: 34.8289 }, 'Uçhisar Kalesi', 'Yaya'],
  ['Kaş → Kaş Antik Tiyatrosu (yaya)', city.Kaş, { latitude: 36.1999, longitude: 29.6347 }, 'Yaya'],
];

const only = arg('only');
const raw = process.argv.includes('--raw');
/** Uygulamadaki services/arrivalAccess.parkingNear ile aynı sorgu. */
async function parkingNear(target) {
  const around = '(around:900,' + target.latitude.toFixed(5) + ',' + target.longitude.toFixed(5) + ')';
  const query = '[out:json][timeout:8];nwr' + around + '["amenity"="parking"]["access"!~"^(private|no|customers|permit|delivery)$"];out center 40;';
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const response = await fetch('https://ovp.dresel.systems/api/interpreter?data=' + encodeURIComponent(query), { headers: { Accept: 'application/json', 'User-Agent': 'Orvian/1.0 (route audit)' }, signal: AbortSignal.timeout(10_000) });
      if (!response.ok) throw new Error(String(response.status));
      const body = await response.json();
      return body.elements.flatMap((item) => (item.lat ?? item.center?.lat) === undefined ? [] : [{ latitude: item.lat ?? item.center.lat, longitude: item.lon ?? item.center.lon }]);
    } catch { await new Promise((resolve) => setTimeout(resolve, 4_000)); }
  }
  return [];
}
const selected = only ? cases.filter(([name]) => fold(name).includes(fold(only))) : cases;
const distance = R.distanceMeters;

function backtracks(coordinates) {
  // Rota üstünde kümülatif mesafe; i'den ≥ 150 m sonra i'ye ≤ 12 m dönen ilk yer.
  const along = [0];
  for (let i = 1; i < coordinates.length; i += 1) along.push(along[i - 1] + distance(coordinates[i - 1], coordinates[i]));
  const found = [];
  for (let i = 0; i < coordinates.length; i += 1) {
    for (let j = i + 2; j < coordinates.length; j += 1) {
      const gap = along[j] - along[i];
      if (gap > 4_000) break;
      if (gap >= 400 && distance(coordinates[i], coordinates[j]) <= 12) {
        found.push({ at: coordinates[i], meters: Math.round(gap) });
        i = j;
        break;
      }
    }
  }
  return found;
}

function inspect(route, from, to, mode, other) {
  const issues = [];
  const notes = [];
  const crow = distance(from, to);
  const startGap = distance(from, route.coordinates[0]);
  const endGap = distance(to, route.coordinates.at(-1));
  if (startGap > 150) issues.push(`başlangıç yola ${Math.round(startGap)} m uzakta`);
  // Yolun ulaşmadığı yer (ören yeri, zirve): 150–500 m bilgi (uygulama "Son X m yürüyerek" gösterir), fazlası sorun.
  if (endGap > 500) issues.push(`rota varışa ${Math.round(endGap)} m kala bitiyor`);
  else if (endGap > 150) notes.push(`son ${Math.round(endGap)} m yürüyerek`);
  const ratio = route.distanceMeters / Math.max(crow, 1);
  const limit = mode === 'Araç' ? (crow < 3_000 ? 2.6 : 1.9) : (crow < 1_500 ? 2.2 : 1.8);
  if (ratio > limit && (!other || other.distanceMeters < route.distanceMeters * 0.85)) issues.push(`dolambaç ×${ratio.toFixed(2)}`);
  // Başlangıçtaki U dönüşü (ilk 300 m) ayrı: uygulamada hareket hâlindeyken gidiş yönü verilir, denetimde yön yok.
  let walked = 0;
  const uturns = [];
  route.steps.forEach((step, index) => {
    if (index > 0 && (step.cue === 'uturn' || /u dönüş/i.test(step.instruction))) uturns.push({ step, early: walked < 300 });
    walked += step.distanceMeters;
  });
  const late = uturns.filter((item) => !item.early);
  if (late.length) issues.push(`${late.length} U dönüşü`);
  if (uturns.length > late.length) notes.push('başlangıçta U dönüşü (denetimde gidiş yönü yok; uygulama hareket hâlinde yön verir)');
  const loops = backtracks(route.coordinates);
  if (loops.length) issues.push(`${loops.length} geri dönüş (${loops.map((item) => item.meters + ' m').slice(0, 3).join(', ')})`);
  const ferry = route.steps.filter((step) => /feribot|ferry|vapur/i.test(step.instruction + ' ' + (step.road ?? '')));
  if (ferry.length) notes.push('feribot');
  if (mode === 'Araç') {
    const speed = (route.distanceMeters / 1000) / (route.durationSeconds / 3600);
    if (route.distanceMeters > 30_000 && speed < 18) issues.push(`ortalama ${speed.toFixed(0)} km/sa (yavaş)`);
    if (speed > 105) issues.push(`ortalama ${speed.toFixed(0)} km/sa (hızlı)`);
  }
  return { issues, notes, crow, ratio, startGap, endGap, loops, uturns: uturns.map((item) => item.step.instruction) };
}

const km = (meters) => (meters / 1000).toFixed(1);
const min = (seconds) => Math.round(seconds / 60);
const results = [];
for (const [name, from, target, mode] of selected) {
  let to;
  let flags = 0;
  try {
    if (typeof target === 'string') { const item = place(target); to = item; flags = item.flags; } else to = target;
  } catch (error) { results.push({ name, error: error.message }); console.log(`✗ ${name}: ${error.message}`); continue; }
  const started = Date.now();
  const [osrm, valhalla] = await Promise.allSettled([
    R.osrmRoutes([from, to], mode === 'Araç' ? 'Araç' : 'Yaya', undefined, false, 20_000),
    R.valhallaRoutes([from, to], mode, false, undefined, 25_000, false),
  ]);
  const o = osrm.status === 'fulfilled' ? osrm.value[0] : undefined;
  const v = valhalla.status === 'fulfilled' ? valhalla.value[0] : undefined;
  // Uygulamanın seçtiği (MapScreen ile aynı adımlar): araçta iki motorun ortak sıralaması, sonra yol kayıtlarıyla
  // doğrulanmış liste ve önerilen rota; yayada Valhalla (yoksa OSRM).
  let chosen = v ?? o;
  let direct;
  if (mode === 'Araç') {
    try {
      direct = await R.calculateRoutes([from, to], mode, false);
      const options = await R.findMoreRoutes([from, to], mode, false, direct);
      chosen = options[R.recommendedRouteIndex(options, mode)];
    } catch { chosen = o ?? v; }
  }
  let engine = chosen?.source === 'Valhalla' ? 'Valhalla' : 'OSRM';
  let arrival;
  if (chosen && !raw) {
    const choice = await R.chooseArrival(from, to, direct?.[0] ?? chosen, mode, undefined, () => parkingNear(to));
    if (choice) {
      arrival = { point: choice.point, kind: choice.kind, walkMeters: choice.walkMeters, before: { km: +km(chosen.distanceMeters), minutes: min(chosen.durationSeconds), endGap: Math.round(distance(to, chosen.coordinates.at(-1))) } };
      const options = await R.findMoreRoutes([from, choice.point], mode, false, choice.routes).catch(() => choice.routes);
      chosen = options[R.recommendedRouteIndex(options, mode)];
      engine = chosen.source === 'Valhalla' ? 'Valhalla' : 'OSRM';
    }
  }
  if (!chosen) {
    const why = [osrm, valhalla].map((item) => item.status === 'rejected' ? item.reason?.message : 'ok').join(' / ');
    results.push({ name, mode, error: 'rota yok: ' + why });
    console.log(`✗ ${name}: rota yok (${why})`);
    continue;
  }
  const goal = arrival ? arrival.point : to;
  const shortest = [o, v].filter(Boolean).sort((a, b) => a.distanceMeters - b.distanceMeters)[0];
  // Asfaltın bittiği yerde biten rota (planner.withPavedEnd) kendi sonuna göre denetlenir.
  const paved = chosen.endsAt;
  const check = inspect(chosen, from, paved ?? goal, mode, shortest);
  if (arrival || paved) check.endGap = distance(to, chosen.coordinates.at(-1));
  if (paved) check.notes.push(`asfaltın sonu: son ${Math.round(check.endGap)} m yürüyerek (kapıya kadar toprak yol vardı)`);
  if (o && v && !arrival) {
    const dd = Math.abs(o.distanceMeters - v.distanceMeters) / Math.min(o.distanceMeters, v.distanceMeters);
    const dt = Math.abs(o.durationSeconds - v.durationSeconds) / Math.min(o.durationSeconds, v.durationSeconds);
    // Seçilen rota kısa olandan %25'ten uzunsa sorun.
    if (chosen.distanceMeters > shortest.distanceMeters * 1.25) check.issues.push(`diğer motor %${Math.round(dd * 100)} daha kısa (OSRM ${km(o.distanceMeters)} / Valhalla ${km(v.distanceMeters)} km)`);
    // Süre: trafik verisi yok; OSRM şehir içinde iyimser, Valhalla kırsal yolda kötümser (bilgi).
    else if (mode === 'Araç' && dt > 0.25) check.notes.push(`süre tahmini belirsiz (OSRM ${min(o.durationSeconds)} / Valhalla ${min(v.durationSeconds)} dk)`);
  }
  const dirt = Math.round(chosen.roads?.unpavedMeters ?? 0);
  if (!arrival && dirt > 300 && [o, v].some((item) => item?.roads && item.roads.unpavedMeters < dirt / 2)) check.issues.push(`${dirt} m toprak yol (öbür motorda daha az)`);
  else if (dirt > 300) check.notes.push(`${dirt} m toprak yol (hedefin yolu)`);
  const other = engine === 'OSRM' ? v : o;
  const otherEnd = other ? distance(to, other.coordinates.at(-1)) : undefined;
  if (arrival) {
    check.issues = check.issues.filter((issue) => !issue.startsWith('rota varışa'));
    check.notes = check.notes.filter((note) => !note.startsWith('son '));
  }
  const row = {
    name, mode, engine, km: +km(chosen.distanceMeters), minutes: min(chosen.durationSeconds), crowKm: +km(check.crow),
    dirt, ratio: +check.ratio.toFixed(2), startGap: Math.round(check.startGap), endGap: Math.round(check.endGap), approx: Boolean(flags & 4),
    verified: Boolean(flags & 64), otherEndGap: otherEnd === undefined ? undefined : Math.round(otherEnd), issues: check.issues,
    loops: check.loops, uturns: check.uturns, to, from, ms: Date.now() - started, arrival, notes: check.notes,
    osrm: o ? { km: +km(o.distanceMeters), min: min(o.durationSeconds) } : osrm.reason?.message,
    valhalla: v ? { km: +km(v.distanceMeters), min: min(v.durationSeconds) } : valhalla.reason?.message,
  };
  results.push(row);
  const mark = check.issues.length ? '⚠' : '✓';
  const via = arrival ? ` · varış ${arrival.kind}, yere ${arrival.walkMeters} m (önce ${arrival.before.km} km ${arrival.before.minutes} dk, yere ${arrival.before.endGap} m)` : '';
  console.log(`${mark} ${name} · ${engine} ${row.km} km ${row.minutes} dk · kuş ${row.crowKm} km${row.approx ? ' · yaklaşık konum' : ''}${via}${check.issues.length ? '\n    - ' + check.issues.join('\n    - ') : ''}${check.notes.length ? '\n    · ' + check.notes.join('\n    · ') : ''}`);
}

const bad = results.filter((row) => row.error || row.issues?.length);
console.log(`\n${results.length} rota · sorunsuz ${results.length - bad.length} · sorunlu ${bad.length} · varışı düzeltilen ${results.filter((row) => row.arrival).length}`);
const tally = {};
for (const row of results) for (const issue of [...(row.issues ?? [row.error]), ...(row.notes ?? []).map((note) => 'bilgi: ' + note)]) {
  const kind = issue.replace(/[\d.,]+/g, '#').replace(/\(.*\)/, '').trim();
  tally[kind] = (tally[kind] ?? 0) + 1;
}
console.log(Object.entries(tally).sort((a, b) => b[1] - a[1]).map(([kind, count]) => `  ${count} × ${kind}`).join('\n'));
const out = arg('json');
if (out) fs.writeFileSync(out, JSON.stringify(results, null, 2));
