import { museumCardFact, placeCardFact, rowMuseumCard } from '../data/museumCard';
import { getPlaceCoordinates, type Place } from '../data/places';
import { provinces } from '../data/provinces';
import { regionalDishes } from '../data/regionalDishes';
import { catalogPlace, catalogRow, catalogTop } from '../data/turkeyPlaces';
import { lowerTr } from '../data/turkishCase';
import { currentLanguage } from '../i18n';
import { todayISO } from './dates';
import type { GeoPoint } from './geocoding';
import { distanceMeters } from './mapGeometry';
import { findMentions, nameKey, prepareNames, holidayTowns, spotArea, type Spot } from './placeNames';
import { provinceFor } from './placeScope';
import { requestJson } from './request';
import { getWeatherReport } from './weather';

/*
 * ASİSTANA GİDEN BİLGİ (25 Aralık 2026)
 * Model yalnız adı görünce yer uyduruyor, ilçeleri karıştırıyordu. Sorulan yer için uygulamanın kendi verisi (çevredeki en
 * bilinen yerler, yöresel yemekler), Vikipedi özeti ve hava sorulduysa tahmin tek metinde toplanır; sunucu bu metni ana
 * kaynak olarak modele verir. Hepsi birlikte en çok 3 saniye bekler, gelmeyen parça atlanır.
 * Kullanıcının konumu bu metne yazılmaz; yalnız sorduğu yerin herkese açık bilgisi gider.
 */

const WAIT_MS = 3_000;
/** Sunucunun yer bilgisi sınırı (server/api/ai.js). */
export const SUMMARY_MAX = 2_200;

/** Soru Türkçe değil mi: arayüz dili ya da cümlenin kendisi ("How do I get to Ephesus" Türkçe arayüzde de yazılabilir). */
export const isForeign = (text = '') => !['tr', 'az'].includes(currentLanguage())
  || (text.toLowerCase().match(/\b(?:the|to|from|how|what|where|which|is|are|and|for|best|near|do|does|can|should|i|my|we|of|with|ich|wie|nach|der|die|das|und)\b/g)?.length ?? 0) >= 2;

/**
 * Sorunun kural aramaları için sade hâli. `normalizeSearch`ten farkı: Korece heceler, Japonca ga/do sesleri ve Arapça hemze
 * parçalanmış kalmaz; yoksa 일정, どう, أيام gibi kelimeler hiçbir kurala uymuyordu.
 */
export const questionText = (value: string) => value.normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f\u064b-\u0652\u0670]/g, '')
  .normalize('NFC').replace(/ı/g, 'i').replace(/['’]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** Müze kartı soruluyor: "MüzeKart nerede geçiyor", "museum pass". */
const CARD = /\bmuze ?kart|\bmuseum ?pass|\bmuseums? ?card|\bmuseumskarte|\bpass musee|ミュージアムパス|博物馆通票|박물관 ?패스|بطاقة المتاحف/;

export const asks = (question: string) => {
  const text = questionText(question);
  return {
    weather: /\b(?:hava\b|hava (?:durumu|nasil)|havasi|havalar|yagmur|yagis|kar yag|sicaklik|kac derece|ruzgar|firtina|weather|rain|forecast|temperature|wetter|regen|meteo|pluie|clima|tiempo|lluvia|pioggia)|погод|дожд|天気|雨|天气|날씨|طقس|مطر|حرارة/.test(text),
    food: /\b(?:ne yenir|ne yemeli|nerede yenir|yemek|yemeg|yemekler|lezzet|mutfa|restoran|lokanta|kahvalti|kebap|kebab|tatli|icilir|food|eat|dish|cuisine|breakfast|dinner|essen|gericht|manger|plat|comer|comida|mangiare|cibo)|еда|поесть|блюд|食|料理|美食|음식|먹|أكل|طعام|مطعم|أطباق|فطور/.test(text),
    now: /\b(?:bugun|yarin|su an|simdi|hafta sonu|bu hafta|bu ay|bu aksam|bu mevsim|now|today|tomorrow|tonight|weekend|this week|this month|heute|morgen|wochenende|aujourd|demain|hoy|manana|oggi|domani)|сегодня|завтра|выходн|今日|明日|週末|今天|明天|周末|오늘|내일|주말|اليوم|غدا|الآن|نهاية الأسبوع/.test(text),
    /** Başka yer önerisi: "Bodrum'dan daha sakin", "Kaş gibi bir yer". */
    instead: /\b(?:daha|yerine|benzer|alternatif|gibi|baska (?:bir )?(?:yer|neresi|nere)|sakin|kalabalik|quiet|less crowded|similar|instead|alternative|like|ruhig|statt|ahnlich|calme|similaire|tranquil|parecid|tranquill|simil)|спокойн|похож|静か|似た|安静|类似|조용|비슷|هادئ|مشابه|بديل|بدلا/.test(text),
    card: CARD.test(text) || /\b(?:bilet|giris ucret|ucretli|ucretsiz|kac (?:tl|lira)|ticket|admission|entry fee|entrance fee|eintritt|billet|tarif|entrada|biglietto|ingresso)|билет|入場|チケット|门票|票价|입장|티켓|تذكرة|تذاكر/.test(text),
    around: /\b(?:yakin|cevre|civar|baska n|oradan|sonra|near|around|else|next|nahe|umgebung|autour|cerca|vicin)|рядом|поблизости|近く|周辺|附近|周边|근처|주변|قريب|بالقرب|حول|بجوار/.test(text),
  };
};

const cut = (text: string, max: number) => (text.length <= max ? text : text.slice(0, Math.max(text.lastIndexOf(' ', max - 1), max - 30)) + '…');
const km = (meters: number) => (meters < 1_000 ? Math.round(meters / 50) * 50 + ' m' : Math.round(meters / 1_000) + ' km');

/** Süre dolunca ya da hata olunca boş döner: cevap eksik bilgiyle de verilebilir. */
function patient<T>(work: Promise<T>): Promise<T | undefined> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(undefined), WAIT_MS);
    work.then((value) => { clearTimeout(timer); resolve(value); }, () => { clearTimeout(timer); resolve(undefined); });
  });
}

/* ───────────── Vikipedi ───────────── */
type WikiPage = { title: string; missing?: boolean; extract?: string; description?: string; coordinates?: Array<{ lat: number; lon: number }> };
type Intro = { text: string; about: string };
const intros = new Map<string, Intro | null>();
const REACH: Record<Spot['kind'], number> = { bölge: 400_000, il: 110_000, ilçe: 35_000, belde: 14_000, yer: 14_000, adres: 6_000 };

/**
 * Olası başlıklar tek istekte sorulur, doğrusu konumla seçilir: "Kaş" insan kaşı, "Edremit" anlam ayrımı sayfasıdır.
 * Konumu olmayan maddede ilk cümle ilin adını içermelidir.
 */
async function encyclopedia(spot: Spot, signal: AbortSignal): Promise<Intro | undefined> {
  const saved = intros.get(spot.key);
  if (saved !== undefined) return saved ?? undefined;
  const { name, district, province, kind } = spot;
  const titles = Array.from(new Set(kind === 'bölge' ? [name + ' Bölgesi', name] : kind === 'il' ? [name]
    : kind === 'ilçe' ? [name + ', ' + province, name] : [name, district && name + ', ' + district, name + ', ' + province]))
    .filter((title): title is string => Boolean(title));
  const body = await requestJson<{ query?: { pages?: WikiPage[] } }>('https://tr.wikipedia.org/w/api.php?action=query&format=json&formatversion=2&redirects=1'
    + '&prop=extracts%7Ccoordinates%7Cdescription&exintro=1&explaintext=1&exlimit=max&colimit=max&titles=' + encodeURIComponent(titles.join('|')),
  { signal, headers: { Accept: 'application/json', 'User-Agent': 'Orvian/1.0 (travel app)' } }, WAIT_MS);
  let best: { page: WikiPage; far: number } | undefined;
  for (const page of body.query?.pages ?? []) {
    if (page.missing || !page.extract) continue;
    const at = page.coordinates?.[0];
    const far = at ? distanceMeters(spot.point, { latitude: at.lat, longitude: at.lon })
      : province && nameKey((page.description ?? '') + page.extract.slice(0, 240)).includes(nameKey(province)) ? REACH[kind] * 0.9 : Infinity;
    if (far <= REACH[kind] && (!best || far < best.far)) best = { page, far };
  }
  const intro = best ? { text: best.page.extract!.replace(/\s*\([^()]{0,160}\)/g, '').replace(/\s+/g, ' ').trim(), about: best.page.description ?? '' } : null;
  if (intros.size > 80) intros.clear();
  intros.set(spot.key, intro);
  return intro ?? undefined;
}

/* ───────────── Uygulamanın kendi verisi ───────────── */
/** Yalnız "Türkiye'de bir antik kent" diyen açıklama modele bir şey öğretmez. */
const telling = (text: string) => text.length >= 45 && !/^(?:Türkiye|Anadolu)['’]/.test(text);
/** Çevredeki en bilinen yerler: "Efes (antik kent, 3 km)". İl ve bölgede uzaklık yerine ilçe yazılır. İlk üçü kısa açıklamasıyla gider. */
function sights(spot: Pick<Spot, 'point' | 'plate' | 'plates' | 'row' | 'name'> & { kind: Spot['kind'] }, limit: number, told = 0) {
  const wide = spot.kind === 'il' || spot.kind === 'bölge';
  const rows = catalogTop(spot.plates ? { plates: spot.plates, minLinks: 4 } : wide ? { plates: [spot.plate], minLinks: 2 }
    : { point: spot.point, meters: spot.kind === 'ilçe' ? 30_000 : 20_000 }, limit + 4);
  const seen = new Set([nameKey(spot.name)]);
  const list: string[] = [];
  for (const index of rows) {
    const row = catalogRow(index);
    const place = catalogPlace(index);
    if (!row || !place || index === spot.row || seen.has(nameKey(row.name)) || list.length >= limit) continue;
    seen.add(nameKey(row.name));
    list.push(row.name + ' (' + [lowerTr(place.typeLabel ?? place.category), wide ? row.district ?? place.region : km(distanceMeters(spot.point, row.point))].join(', ') + ')'
      + (list.length < told && telling(place.description) ? ': ' + cut(place.description.replace(/\.+$/, ''), 110) : ''));
  }
  return list.join('; ');
}

/** Sorulan tür → veri setindeki tür etiketi. Model kendi başına plaj ya da şelale adı uydurmasın. */
const THEMES: Array<[asked: RegExp, label: RegExp, name: string]> = [
  [/\b(?:plaj|sahil|deniz|yuzme|yuzul|beach|strand|plage|playa|spiaggia|cimerlik)|пляж|ビーチ|海滩|해변|شاطئ|شواطئ/, /^Plaj$/, 'beaches'],
  [/\b(?:antik|oren yeri|harabe|arkeoloji|ancient|ruins?\b|ruinen|antike|ruines|ruinas|rovine)|античн|руин|遺跡|古城|유적|آثار/, /^(?:Antik kent|Ören yeri|Antik tiyatro)$/, 'ancient sites'],
  [/\b(?:selale|waterfall|wasserfall|cascade|cascada|cascata)|водопад|滝|瀑布|폭포|شلال/, /^Şelale$/, 'waterfalls'],
  [/\b(?:kanyon|canyon|schlucht)|каньон|渓谷|峡谷|협곡/, /^(?:Kanyon|Vadi)$/, 'canyons and valleys'],
  [/\b(?:magara|cave|hohle|grotte|cueva|grotta)|пещер|洞窟|洞穴|동굴|كهف/, /^Mağara$/, 'caves'],
  [/\b(?:muze|museum|musee|museo)|музе|博物|美術館|박물관|متحف|متاحف/, /üze(?:si)?$/, 'museums'],
  [/\b(?:kale\b|kaleler|kalesi|castle|fortress|burg\b|burgen|chateau|castillo|castello)|замок|крепост|城堡|성곽|قلعة|قلاع/, /^(?:Kale|Hisar)$/, 'castles'],
  [/\b(?:yayla|plateau|hochalm)|яйл|高原|고원/, /^Yayla$/, 'highland pastures'],
  [/\b(?:goller\b|golu\b|golleri|lake|lakes|see\b|seen\b|lago|laghi|\blacs?\b)|озер|湖|호수|بحيرة/, /^(?:Göl|Lagün)$/, 'lakes'],
  [/\b(?:kaplica|termal|thermal|hot spring|therme)|термал|温泉|온천/, /^Kaplıca$/, 'thermal springs'],
  [/\b(?:milli park|tabiat park|doga yuruyus|trekking|hiking|national park|nationalpark|parc national|parque nacional|parco nazionale|wander)|национальн|国立公園|国家公园|국립공원/, /^(?:Milli park|Tabiat parkı|Kanyon)$/, 'national and nature parks'],
  [/\b(?:kilise|manastir|church|monastery|kirche|kloster|eglise|monastere|iglesia|monasterio|chiesa|monastero)|церк|монастыр|教会|修道院|教堂|교회|수도원|كنيسة/, /ilise|^Manastır$/, 'churches and monasteries'],
];
const CARD_THEME: (typeof THEMES)[number] = [CARD, /./, 'places where MüzeKart or MuseumPass Türkiye is valid (official list, muze.gov.tr)'];
let labels: Map<string, string> | undefined;
/** Soruda bir tür geçiyorsa ("Muğla'nın plajları", "hangi antik kentler") o türün uygulamadaki en bilinen yerleri. */
export function themedPlaces(question: string, spot?: Pick<Spot, 'point' | 'plate' | 'plates' | 'kind'>, limit = 10) {
  const text = questionText(question);
  const byCard = CARD.test(text);
  const theme = byCard ? CARD_THEME : THEMES.find(([asked]) => asked.test(text));
  if (!theme) return '';
  const wide = spot && (spot.kind === 'il' || spot.kind === 'bölge');
  const rows = catalogTop(!spot ? { minLinks: 1 } : wide ? { plates: spot.plates ?? [spot.plate], minLinks: 0 } : { point: spot.point, meters: 45_000, minLinks: 0 }, 20_000);
  labels ??= new Map();
  const seen = new Set<string>();
  const list: string[] = [];
  for (const index of rows) {
    const row = catalogRow(index);
    if (!row || (byCard && !(rowMuseumCard(row.id)?.card || rowMuseumCard(row.id)?.pass))) continue;
    let label = labels.get(row.type);
    if (label === undefined) { label = catalogPlace(index)?.typeLabel ?? ''; labels.set(row.type, label); }
    if (!theme[1].test(label) || seen.has(nameKey(row.name))) continue;
    seen.add(nameKey(row.name));
    const province = provinces.find((item) => item.plate === row.plate)?.name;
    list.push(row.name + ' (' + (!spot || wide ? [row.district === province ? '' : row.district, spot?.kind === 'il' ? '' : province].filter(Boolean).join(', ') || province
      : km(distanceMeters(spot.point, row.point))) + ')');
    if (list.length >= limit) break;
  }
  return list.length ? 'Best-known ' + theme[2] + (spot ? wide ? ' in the area' : ' around (straight-line distance)' : ' in Turkey') + ': ' + list.join('; ') + '.' : '';
}

const dishes = (plate: number) => (regionalDishes[plate] ?? []).slice(0, 5).map((dish) => dish.name).join(', ');

async function forecast(point: GeoPoint, signal: AbortSignal) {
  const { current, days } = await getWeatherReport(point, signal);
  return [current && 'now ' + current.temperature + '°C ' + current.label,
    ...days.slice(0, 6).map((day) => day.date + ': ' + day.min + '–' + day.max + '°C ' + day.label + (day.rainChance === undefined ? '' : ' (rain ' + day.rainChance + '%)'))]
    .filter(Boolean).join('; ');
}

export const todayLine = () => 'Today: ' + todayISO() + ' (' + new Date().toLocaleDateString('en-GB', { weekday: 'long' }) + ').';

const SEASONS = ['winter', 'spring', 'summer', 'autumn'] as const;
/** Mevsim her soruda gider: aralıkta "Kaş'ta ne yapılır"a tekne turu ve yüzme önerilmesin. */
export function seasonLine(now = new Date()) {
  const season = SEASONS[Math.floor((now.getMonth() + 1) % 12 / 3)];
  return 'It is ' + now.toLocaleDateString('en-GB', { month: 'long' }) + ' (' + season + '). Let the advice fit the season unless the user names another time: what is good now, what is closed, too cold or too hot. Do not comment on the date itself.';
}

/** Bir yerin bilgisi, en önemlisi önce; toplam `max` karaktere sığar. */
export async function spotFacts(spot: Spot, question: string, signal: AbortSignal, max = SUMMARY_MAX): Promise<{ about: string; text: string }> {
  const want = asks(question);
  const [intro, weather] = await Promise.all([
    patient(encyclopedia(spot, signal)),
    // "Bu hafta sonu Kaş'ta ne yapılır" sorusunun cevabı da havaya bağlıdır.
    (want.weather || want.now) && spot.kind !== 'bölge' ? patient(forecast(spot.point, signal)) : undefined,
  ]);
  const province = provinces.find((item) => item.plate === spot.plate);
  const local = spot.plate ? dishes(spot.plate) : '';
  const wide = spot.kind === 'bölge';
  const towns = want.instead || wide ? holidayTowns(spot, spot.kind === 'il' ? 150_000 : 110_000, wide ? 16 : 9)
    .map((item) => item.spot.name + ' (' + item.spot.province + (wide ? '' : ', ' + km(item.far)) + ')').join('; ') : '';
  const parts = [
    weather && 'Weather forecast (Open-Meteo): ' + weather,
    (want.weather || want.now) && todayLine(),
    want.card && spot.row !== undefined && museumCardFact(spot.name, catalogRow(spot.row)?.id),
    themedPlaces(question, spot, max > 900 ? 9 : 5),
    want.food && local && 'Regional dishes of ' + province?.name + ': ' + local + '.',
    towns && (wide ? 'Holiday towns and villages in the region: ' : 'Other holiday towns and villages around, as alternatives: ') + towns + '.',
    intro && cut(intro.text, Math.round(max * 0.45)),
    'Best-known places ' + (spot.kind === 'il' || spot.kind === 'bölge' ? 'in the area' : 'nearby (straight-line distance)') + ': ' + sights(spot, max > 900 ? 9 : 5, max > 900 ? 3 : 0) + '.',
    !want.food && local && 'Regional dishes of ' + province?.name + ': ' + local + '.',
  ].filter((part): part is string => Boolean(part));
  let text = '';
  for (const part of parts) if (text.length + part.length + 1 <= max) text += (text ? '\n' : '') + part;
  return { about: intro?.about || (spot.row === undefined ? '' : catalogPlace(spot.row)?.description ?? ''), text };
}

/**
 * Yer kartındaki soru için ek bilgi: çevre, yemek ya da hava sorulduysa verisi; soruda başka bir yer geçiyorsa o yer.
 * Kartın yeri dışındaki ad eskiden yok sayılıyor, cevap hep açık olan yere göre geliyordu.
 */
export async function placeFacts(place: Place, question: string, summary: string | undefined, signal: AbortSignal) {
  const point = getPlaceCoordinates(place);
  const lines: string[] = [];
  const want = asks(question);
  const home = point && provinceFor(point);
  const named = await patient(prepareNames(signal)).then(() => findMentions(question, { plate: home?.plate, point: point ?? undefined, foreign: isForeign(question) }))
    .catch(() => []);
  const others = named.map((item) => item.spot).filter((spot) => nameKey(spot.name) !== nameKey(place.name)
    && !(point && spot.kind !== 'il' && distanceMeters(point, spot.point) < 400) && spot.plate !== (spot.kind === 'il' ? home?.plate : -1)).slice(0, 2);
  for (const spot of others) {
    const facts = await spotFacts(spot, question, signal, 420);
    lines.push('The user also mentions ' + spot.name + ' (' + [lowerTr(spot.type ?? ''), spotArea(spot)].filter(Boolean).join(', ') + ')'
      + (point ? ', ' + km(distanceMeters(point, spot.point)) + ' from here in a straight line' : '') + ': ' + facts.text.replace(/\n/g, ' '));
  }
  if ((want.weather || want.now) && point && !others.length) {
    const weather = await patient(forecast(point, signal));
    if (weather) lines.push('Weather forecast (Open-Meteo): ' + weather);
  }
  lines.push(want.weather || want.now ? todayLine() : seasonLine());
  if (want.card && placeCardFact(place)) lines.push(placeCardFact(place));
  if (want.food && home && dishes(home.plate)) lines.push('Regional dishes of ' + home.name + ': ' + dishes(home.plate) + '.');
  const themed = point && themedPlaces(question, { point, plate: home?.plate ?? 0, kind: 'yer' }, 7);
  if (themed) lines.push(themed);
  if ((want.around || want.food) && point) {
    const near = sights({ point, plate: home?.plate ?? 0, kind: 'yer', name: place.name }, 6);
    if (near) lines.push('Best-known places nearby (straight-line distance): ' + near + '.');
  }
  const extra = lines.join('\n');
  return [extra, summary && cut(summary, Math.max(300, SUMMARY_MAX - extra.length - 1))].filter(Boolean).join('\n').slice(0, SUMMARY_MAX);
}
