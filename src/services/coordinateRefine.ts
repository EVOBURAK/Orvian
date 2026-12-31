import AsyncStorage from '@react-native-async-storage/async-storage';
import { lowerTr } from '../data/turkishCase';
import { coordinateOverrides } from '../data/coordinateOverrides';
import { getPlaceCoordinates, parsePlaceCoordinates } from '../data/places';
import type { Place } from '../data/places';
import type { GeoPoint } from './geocoding';
import { distanceMeters } from './mapGeometry';
import { overpassQuery, selectWithCoordinates } from './osmPlaces';
import type { OverpassElement } from './osmPlaces';
import { searchCatalog } from '../data/searchCatalog';
import { requestJson } from './request';
import { collapseTwinMask, nameTokens } from '../core';

/**
 * Konum düzeltme. İki tür hatalı konum düzeltilir:
 *  1) Yaklaşık konum: elle girilmiş (2 ondalık ≈ 1 km), yuvarlanmış ya da GeoNames kaynaklı koordinatlar.
 *  2) Yerleşime "yapışmış" konum: Wikidata/Wikipedia'da dağdaki kale, antik kent ya da şelale kaydına
 *     çoğu zaman bağlı olduğu köyün/ilçenin merkez koordinatı kopyalanmıştır. Bunlar 5 ondalıklı olduğu için
 *     hassas görünür ama yer haritada şehrin ortasında çıkar.
 * Her iki durumda yer, OpenStreetMap'te aynı adlı ve aynı türden kayıtla eşleştirilip gerçek konumuna taşınır.
 * Yerleşim merkezine yapışmış konumlar için 14 km'ye kadar aranır (dağdaki kale ilçeden uzakta olabilir).
 * Bulunamazsa konum değişmez ama "yaklaşık" olarak işaretlenir; kullanıcıya bu söylenir.
 * Sonuçlar (bulunamayanlar dahil) cihazda 60 gün saklanır; aynı yer tekrar sorgulanmaz.
 */
// v3: eski sonuçlar nokta kayıtları koordinatsız gelirken hesaplanmıştı (çoğu "bulunamadı"), yeniden denenir.
const STORAGE_KEY = 'roamly.coordinate-refine.v3';
const MAX_AGE = 60 * 24 * 60 * 60 * 1000;
const NEAR_RADIUS = 2_500;
// Yerleşime yapışık kayıtlarda aranacak en uzak mesafe. 14 km'ydi: aynı adlı başka ilçedeki yapıya taşıyabiliyordu
// ("Yeni Cami", "Ulu Cami"). Gömülü veri seti artık OSM ile doğrulandığı için (verify-place-locations) 6 km yeter.
const FAR_RADIUS = 6_000;

type Entry = { at: number; point?: GeoPoint; approx?: boolean; manual?: boolean };
type Stored = Record<string, Entry>;
let stored: Stored = {};
let loaded: Promise<void> | null = null;
const listeners = new Set<() => void>();
let version = 0;

export function onCoordinatesRefined(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function coordinatesVersion() { return version; }

function notify() {
  version += 1;
  listeners.forEach((listener) => listener());
}

/** Kayıtlı düzeltmeleri bir kez yükler ve uygular. */
export function loadCoordinateRefinements() {
  loaded ??= AsyncStorage.getItem(STORAGE_KEY).then((raw) => {
    if (!raw) return;
    const parsed = JSON.parse(raw) as Stored;
    const now = Date.now();
    for (const [id, entry] of Object.entries(parsed)) {
      if (!entry || (!entry.manual && now - entry.at > MAX_AGE)) continue;
      stored[id] = entry;
      if (entry.point) coordinateOverrides.set(id, entry.point);
    }
    if (coordinateOverrides.size) notify();
  }).catch(() => undefined);
  return loaded;
}

function save() {
  // Depo büyümesin: en yeni 4000 kayıt tutulur.
  const entries = Object.entries(stored);
  if (entries.length > 4000) stored = Object.fromEntries(entries.sort((a, b) => Number(Boolean(b[1].manual)) - Number(Boolean(a[1].manual)) || b[1].at - a[1].at).slice(0, 4000));
  void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(stored)).catch(() => undefined);
}

function decimals(label: string) {
  const numbers = label.match(/-?\d+(?:\.(\d+))?/g) ?? [];
  if (numbers.length < 2) return 0;
  // "37.9200" aslında 2 ondalıktır: sondaki sıfırlar hassasiyet değildir.
  return Math.min(...numbers.slice(0, 2).map((value) => (value.split('.')[1] ?? '').replace(/0+$/, '').length));
}

// ---- Yerleşim merkezleri (GeoNames, uygulamayla gelen dizin) ----
let settlementGrid: Map<string, GeoPoint[]> | null = null;
const CELL = 0.05;
function grid() {
  if (settlementGrid) return settlementGrid;
  settlementGrid = new Map();
  // Yalnız Türkiye'deki yerleşimler (1.913 kayıt, 130 KB). Dünya dizini (36 bin kayıt, 2,7 MB) harita ilk açılırken
  // yükleniyor ve ızgaraya diziliyordu; uygulama yalnız Türkiye'yi gösterdiği için gerek yok.
  for (const row of searchCatalog.turkeyCities) {
    const point = { latitude: row[5], longitude: row[6] };
    const key = Math.floor(point.latitude / CELL) + ':' + Math.floor(point.longitude / CELL);
    const list = settlementGrid.get(key);
    if (list) list.push(point); else settlementGrid.set(key, [point]);
  }
  return settlementGrid;
}
/** Nokta bir şehir/kasaba merkezinin `meters` yakınında mı? (koordinat yerleşimden kopyalanmış olabilir) */
export function nearSettlementCenter(point: GeoPoint, meters = 350) {
  const index = grid();
  const row = Math.floor(point.latitude / CELL);
  const column = Math.floor(point.longitude / CELL);
  for (let dr = -1; dr <= 1; dr += 1) {
    for (let dc = -1; dc <= 1; dc += 1) {
      for (const center of index.get((row + dr) + ':' + (column + dc)) ?? []) if (distanceMeters(point, center) <= meters) return true;
    }
  }
  return false;
}

/** Kasabaya bitişik ya da içinde, gezilebilen antik kentler (28 Aralık 2026; konumları OpenStreetMap ile denetlendi). */
const openAncientSites = new Set(['Q18986', 'Q181007', 'Q652024', 'Q411571', 'Q1779332', 'Q1643467', 'Q1848789', 'Q656954', 'Q579468',
  'Q11815679', 'Q14800358', 'Q1135603', 'Q462630', 'Q102128005', 'Q20191364', 'Q118868223']);
/**
 * Bugünkü şehrin merkezine oturan antik kent kaydı (Konstantinopolis, Nikomedia) şehrin kendisidir, gezilecek durak değil.
 * Ölçüt eskiden yalnız uzaklıktı: Bergama, Hattuşa, Myra ve Aizanoi de geri plana düşüyor, gün planına hiç girmiyordu.
 */
export function isModernCity(id: string, point: GeoPoint) {
  return !openAncientSites.has(id.replace('wd-', '')) && nearSettlementCenter(point, 2_500);
}
/**
 * Yalnız eski kaynaklardan bilinen antik yerleşim ya da manastır: fotoğrafı yok, konumu doğrulanmamış, en çok üç dilde yazısı
 * var; açıklaması da yoksa altı dile kadar (Agatheira, Sosandra). İstanbul'un ilk rota önerisi "Fildamı Sarnıcı ve Henaton"
 * çıkıyordu; Henaton'da görülecek bir şey yok. Hiçbir dilde yazısı olmayan manastırlar yerel envanterden: yeri belli, kalırlar.
 * Haritada hepsi durur; rota ve gün planı oraya göndermez. Satır karşılığı: turkeyPlaces.ts `onlyInBooks`.
 */
export function isPaperCity(place: Place) {
  const links = place.details?.sitelinks ?? 0;
  if (links > 6 || place.imageUrl || !place.id.startsWith('wd-') || place.verificationLabel.includes('doğrulandı')) return false;
  const nameless = place.description === place.typeLabel + '.';
  if (place.typeLabel === 'Antik kent') return links <= 3 || nameless;
  return place.typeLabel === 'Manastır' && links > 0 && nameless;
}
const plainName = /^(?:(?:eski|yeni|büyük|küçük|tarih[iî]|antik|roma|bizans|osmanlı|rum|ermeni|taş|kaya|su|yapı|kilise|manastır|cami|mescit|türbe|mezar|hamam|han|köprü|çeşme|kale|kule|sur|kemer|sarnı[cç]|şapel|tapına[kğ]|mağara|şelale|göl|ada|değirmen|kalıntı|harabe|höyü[kğ]|tümülüs|kona[kğ]|ev)(?:s?[ıiuü]|l[ae]r[ıi]?)?(?: |$))+$/;
/** Adı bir şey anlatmayan kayıt: "Kalıntı 2", "Eski Kilise", "Galata Sur Kalıntısı 21". Fotoğrafı ya da bir dilde yazısı yoksa rota önermez. */
export function isPlainName(place: Place) {
  // Asma köprü ve boğazın kendisi durulacak nokta değil: ortası araç yolu ya da deniz. Haritada ve aramada dururlar.
  if (place.typeLabel === 'Köprü' || place.typeLabel === 'Boğaz') return true;
  if (place.imageUrl || place.details?.sitelinks) return false;
  return /\s\d{1,2}$|^\d+-\d+$/.test(place.name) || plainName.test(lowerTr(place.name));
}

/** Yerleşim içinde olması olağan olmayan, çoğu zaman kırda/dağda olan yer türleri. */
const outdoorLabel = /kale|ören|antik|harabe|kalıntı|tümülüs|manastır|arkeolojik|tiyatro|şelale|mağara|kanyon|göl|milli park|millî park|zirve|seyir|kaya|kervansaray|su kemeri|köprü|yayla|vadi|tabiat|anıt|kilise kalıntı|nekropol|mezar/i;
const outdoorName = /\b(kalesi|kale|hisar[ıi]?|antik|kenti|ören|kaya|anıtı|nekropol|harabe(leri|si)?|tümülüs|manastır[ıi]?|şelalesi|selalesi|mağaras[ıi]|kanyonu?|gölü|dağı|tepesi|yaylas[ıi]|vadisi|castle|fortress|ancient|ruins|monastery|waterfall|cave|canyon|lake|mount|valley)\b/i;
export function isOutdoorPlace(place: Place) {
  if (place.category === 'Konaklama') return false;
  if (/müze|museum|cami|mosque|kilise|church|otel|hotel/i.test(place.typeLabel ?? '')) return false;
  return place.category === 'Doğa' || place.category === 'Manzara' || place.category === 'Yürüyüş'
    || outdoorLabel.test(place.typeLabel ?? '') || outdoorName.test(place.name);
}

/**
 * Kaynağı kesin konum veren (OpenStreetMap, Google, kullanıcının kendi işareti) yerler ve gömülü veri setinde
 * konumu OSM ile doğrulanmış olanlar (scripts/verify-place-locations.mjs). Bunlar çalışırken yeniden "düzeltilmez":
 * Photon aramasıyla aynı adlı başka bir yapıya (Türkiye'de yüzlerce "Yeni Cami" var) taşınma riski yok.
 */
function trusted(place: Place) {
  return place.id.startsWith('osm-') || place.id.startsWith('g-') || Boolean(place.author)
    || /OpenStreetMap ile doğrulandı/.test(place.verificationLabel ?? '');
}

/** Kaynağın kendisinin "yerleşim merkezi" dediği ya da şehir merkezine yapışık görünen konum. */
function settlementSnapped(place: Place, point: GeoPoint) {
  if (/yerleşim merkez/i.test(place.verificationLabel ?? '')) return true;
  return isOutdoorPlace(place) && nearSettlementCenter(point);
}

/** Konumu yaklaşık mı? (az ondalık, GeoNames kaynağı ya da "yaklaşık" etiketi) */
export function isApproximate(place: Place) {
  if (place.sponsored) return false;
  if (trusted(place)) return false;
  return decimals(place.coordinateLabel) <= 3 || place.id.startsWith('gn-')
    || /yaklaşık|approx/i.test(place.coordinateLabel + ' ' + (place.verificationLabel ?? ''));
}

/** Kullanıcının elle düzelttiği konum: süresiz saklanır, otomatik düzeltmenin önüne geçer. */
export function setManualLocation(id: string, point: GeoPoint) {
  stored[id] = { at: Date.now(), point, manual: true };
  coordinateOverrides.set(id, point);
  save();
  notify();
}
export function clearManualLocation(id: string, previous?: GeoPoint) {
  delete stored[id];
  if (previous) coordinateOverrides.set(id, previous); else coordinateOverrides.delete(id);
  save();
  notify();
}

/** Konum doğrulama durumu: kullanıcıya gösterilir. */
export function locationStatus(place: Place): 'exact' | 'refined' | 'approximate' | 'unchecked' | 'manual' {
  const entry = stored[place.id];
  if (entry?.manual) return 'manual';
  if (trusted(place)) return 'exact';
  if (entry?.point || coordinateOverrides.has(place.id)) return 'refined';
  if (entry?.approx) return 'approximate';
  if (entry) return 'exact';
  const point = parsePlaceCoordinates(place.coordinateLabel);
  return isApproximate(place) || (point && settlementSnapped(place, point)) ? 'approximate' : 'unchecked';
}

// Ad kelimeleri Rust'ta (core/orvian-core names.rs; 10 Aralık 2026'ya kadar burada JS'teydi, sonuçlar birebir aynı):
// küçük harf (I → ı, İ → i), Türkçe harfler Latin karşılığına, aksanlar atılır; `core` tür kelimeleri (kalesi, müzesi,
// antik, park…) çıkarılmış hâlidir. Aynı adlar her karo/kaynak birleştirmesinde yeniden soruluyordu: sonuçlar önbellekte.
const tokenCache = new Map<string, { all: Set<string>; core: Set<string> }>();
function tokens(value: string) {
  const cached = tokenCache.get(value);
  if (cached) return cached;
  if (tokenCache.size >= 20_000) tokenCache.clear();
  const words = nameTokens(value);
  const result = { all: new Set(words.all), core: new Set(words.core) };
  tokenCache.set(value, result);
  return result;
}

/** Ad içindeki tür kelimeleri: "Bodrum Kalesi" yalnızca bir kaleyle eşleşsin, "Bodrum Belediyesi" ile değil. */
const typeWords: Record<string, string> = {
  kale: 'castle', kalesi: 'castle', castle: 'castle', hisar: 'castle', hisari: 'castle', fortress: 'castle',
  muze: 'museum', muzesi: 'museum', museum: 'museum',
  cami: 'mosque', camii: 'mosque', mosque: 'mosque',
  park: 'park', parki: 'park', national: 'park',
  gol: 'lake', golu: 'lake', lake: 'lake',
  selale: 'waterfall', selalesi: 'waterfall', waterfall: 'waterfall',
  kopru: 'bridge', koprusu: 'bridge', bridge: 'bridge',
  otel: 'hotel', hotel: 'hotel', pansiyon: 'hotel', resort: 'hotel',
  antik: 'ancient', kenti: 'ancient', harabeleri: 'ancient', oren: 'ancient',
};
function typesOf(words: Set<string>) {
  const found = new Set<string>();
  words.forEach((word) => { const type = typeWords[word]; if (type) found.add(type); });
  return found;
}
function tagTypes(tags: Record<string, string>) {
  const found = new Set<string>();
  if (/^(castle|fort|citywalls)$/.test(tags.historic ?? '') || tags.castle_type) found.add('castle');
  if (tags.tourism === 'museum') found.add('museum');
  if (tags.amenity === 'place_of_worship' && tags.religion === 'muslim') found.add('mosque');
  if (tags.leisure === 'park' || tags.leisure === 'nature_reserve' || tags.boundary === 'national_park' || tags.boundary === 'protected_area') found.add('park');
  if (tags.natural === 'water' || tags.water === 'lake') found.add('lake');
  if (tags.waterway === 'waterfall' || tags.natural === 'waterfall') found.add('waterfall');
  if (tags.man_made === 'bridge' || tags.bridge || tags.historic === 'bridge') found.add('bridge');
  if (/^(hotel|guest_house|hostel|motel|apartment|chalet)$/.test(tags.tourism ?? '')) found.add('hotel');
  if (/^(archaeological_site|ruins)$/.test(tags.historic ?? '')) found.add('ancient');
  return found;
}

/** 0–1 arası ad benzerliği: ayırt edici kelimelerin örtüşmesi; adda tür varsa aday da o türden olmalı. */
function similarity(a: string, b: string, tags: Record<string, string> = {}) {
  const x = tokens(a);
  const y = tokens(b);
  const wanted = typesOf(x.all);
  if (wanted.size) {
    const offered = new Set([...typesOf(y.all), ...tagTypes(tags)]);
    let compatible = false;
    wanted.forEach((type) => { if (offered.has(type)) compatible = true; });
    if (!compatible) return 0;
  }
  let common = 0;
  x.core.forEach((word) => { if (y.core.has(word) || y.all.has(word)) common += 1; });
  return common / Math.max(1, Math.min(x.core.size, y.core.size));
}

function elementNames(element: OverpassElement) {
  const tags = element.tags ?? {};
  return [tags.name, tags['name:tr'], tags['name:en'], tags.alt_name, tags.old_name].filter((value): value is string => Boolean(value));
}

type Target = { place: Place; point: GeoPoint; radius: number; snapped: boolean; approx: boolean; word?: string; qid?: string };

/** Yerin Wikidata kimliği (Wikidata/OpenTripMap kaydı ya da kaynak bağlantısından). */
export function wikidataId(place: Place) {
  return place.details?.wikidata ?? /^wd-(Q\d+)$/.exec(place.id)?.[1] ?? /wikidata\.org\/wiki\/(Q\d+)/.exec(place.sourceUrl ?? '')?.[1];
}

const genericWord = /^(antik|kenti|kent|harabeleri|harabesi|oren|yeri|muzesi|museum|kalesi|kale|castle|camii|cami|mosque|milli|parki|park|national|selalesi|waterfall|golu|lake|koprusu|bridge|otel|hotel|the|of|kaya|aniti|dagi|tepesi|vadisi|magarasi|kanyonu|manastiri|tiyatrosu|ancient|city|ruins|monastery|mount)$/;
/** Adın ayırt edici en uzun kelimesi (OSM'de ad araması için): "Kybele Kaya Anıtı" → "Kybele". */
function keyWord(name: string) {
  const words = name.split(/[^\p{L}\p{N}]+/u).filter((word) => word.length >= 4);
  const fold = (word: string) => [...tokens(word).all][0] ?? '';
  const distinct = words.filter((word) => !genericWord.test(fold(word)));
  return distinct.sort((a, b) => b.length - a.length)[0];
}

function targetOf(place: Place): Target | undefined {
  if (trusted(place) || stored[place.id]) return undefined;
  const point = parsePlaceCoordinates(place.coordinateLabel);
  if (!point) return undefined;
  const approx = isApproximate(place);
  const outdoor = isOutdoorPlace(place);
  const snapped = settlementSnapped(place, point);
  const qid = wikidataId(place);
  // Wikidata kimliği olan yerler her zaman doğrulanır (kimlikle eşleşme ucuz ve kesin). Kimliksiz, hassas görünen
  // ve kırsal türden olmayan (müze, cami…) kayıtlara dokunulmaz.
  if (!qid && !approx && !snapped && !outdoor) return undefined;
  const radius = snapped ? FAR_RADIUS : approx && outdoor ? 8_000 : NEAR_RADIUS;
  return { place, point, radius, snapped, approx, qid, word: keyWord(place.name) };
}

function siteLike(tags: Record<string, string>) {
  return Boolean(tags.historic || tags.natural || tags.heritage || tags['ref:kulturvarliklari'] || tags.waterway === 'waterfall'
    || /^(attraction|viewpoint|museum)$/.test(tags.tourism ?? '') || /^(national_park|protected_area)$/.test(tags.boundary ?? '')
    || tags.leisure === 'nature_reserve' || tags.leisure === 'park');
}

const settlementTags = /^(city|town|village|hamlet|suburb|quarter|neighbourhood)$/;

const pointOf = (element: OverpassElement): GeoPoint | undefined => {
  const latitude = element.lat ?? element.center?.lat;
  const longitude = element.lon ?? element.center?.lon;
  return typeof latitude === 'number' && typeof longitude === 'number' ? { latitude, longitude } : undefined;
};

async function refineBatch(targets: Target[], signal?: AbortSignal) {
  const ll = (point: GeoPoint) => point.latitude.toFixed(5) + ',' + point.longitude.toFixed(5);
  // 1) Wikidata kimliğiyle tam eşleşme (OSM'deki "wikidata=Q…" etiketi; etiket dizininden, çok hızlı).
  const qids = [...new Set(targets.flatMap((target) => (target.qid ? [target.qid] : [])))];
  const byId = qids.map((qid) => 'nwr["wikidata"="' + qid + '"];').join('');
  // 2) Ad araması: ayırt edici kelimeyle (yoğun şehirde bütün kayıtları çekmemek için), uzak arama yalnızca
  //    yerleşime yapışık/yaklaşık konumlarda. 3) Konumun dibindeki yerleşim noktası.
  const byName = targets.map(({ point, radius, word }) => {
    const near = word ? 'nwr(around:' + NEAR_RADIUS + ',' + ll(point) + ')["name"~"' + word + '",i];'
      : 'nwr(around:1500,' + ll(point) + ')["name"][~"^(historic|tourism|natural|heritage)$"~"."];';
    const far = radius > NEAR_RADIUS && word ? 'nwr(around:' + radius + ',' + ll(point) + ')["name"~"' + word + '",i];' : '';
    return near + far + 'node(around:220,' + ll(point) + ')["place"];';
  }).join('');
  // Sinyalsiz: başlamış düzeltme sorgusu yarıda kesilmez (sunucuda boşa çalışıp IP kotasını doldurmasın); sonucu
  // önbelleğe yazılır, harita başka yere gitse bile işe yarar.
  void signal;
  const body = await overpassQuery('[out:json][timeout:25];' + selectWithCoordinates(byId + byName, 700), undefined, 26_000, 6_000, { background: true });
  const elements = (body.elements ?? []) as OverpassElement[];
  let changed = 0;
  const now = Date.now();
  for (const target of targets) {
    const { place, point } = target;
    if (stored[place.id]?.manual) continue;
    let best: { point: GeoPoint; score: number; distance: number } | undefined;
    // Kimlik eşleşmesi: aynı varlık — ad/tür kontrolü gerekmez (yalnızca 80 km akıl sınırı).
    if (target.qid) {
      for (const element of elements) {
        const candidate = element.tags?.wikidata === target.qid ? pointOf(element) : undefined;
        if (!candidate) continue;
        const distance = distanceMeters(point, candidate);
        if (distance <= 80_000 && (!best || distance < best.distance)) best = { point: candidate, score: 2, distance };
      }
    }
    const onSettlement = elements.some((element) => {
      if (element.type !== 'node' || !settlementTags.test(element.tags?.place ?? '')) return false;
      const candidate = pointOf(element);
      return Boolean(candidate && distanceMeters(point, candidate) <= 220 && similarity(place.name, element.tags?.name ?? '') < 0.6);
    });
    const snapped = target.snapped || (onSettlement && isOutdoorPlace(place));
    const radius = snapped ? Math.max(target.radius, 8_000) : target.radius;
    if (!best) {
      for (const element of elements) {
        if (element.tags?.place) continue;
        const candidate = pointOf(element);
        if (!candidate) continue;
        const distance = distanceMeters(point, candidate);
        if (distance > radius) continue;
        // Uzaktaki ya da yerleşime yapışmış kayıt için aday gerçek bir ören/doğa yeri olmalı (aynı adlı otel, lokanta değil).
        if ((distance > NEAR_RADIUS || snapped) && !siteLike(element.tags ?? {})) continue;
        const score = Math.max(...elementNames(element).map((name) => similarity(place.name, name, element.tags ?? {})));
        // Uzaktaki aday için daha sıkı eşleşme: ad + tür birlikte tutmalı.
        if (score < (distance > NEAR_RADIUS ? 0.75 : 0.6)) continue;
        if (!best || score > best.score + 0.05 || (Math.abs(score - best.score) <= 0.05 && distance < best.distance)) best = { point: candidate, score, distance };
      }
    }
    const moved = best && best.distance > 20 ? best.point : undefined;
    // OSM aynı noktayı doğruladıysa (≤20 m) konum kesindir; hiç eşleşme yoksa şüpheli konum "yaklaşık" kalır.
    stored[place.id] = { at: now, point: moved, approx: !best && (snapped || target.approx) ? true : undefined };
    if (moved) {
      coordinateOverrides.set(place.id, moved);
      changed += 1;
    }
  }
  return changed;
}

/* ───────────── Photon ile düzeltme (Overpass yerine) ─────────────
 * 1 Aralık 2026 ölçümü: overpass-api.de otomatik istemcileri artık açıkça reddediyor ("for automated use, run a local
 * Overpass instance"), overpass.private.coffee ve overpass.kumi.systems cevap vermiyor. Konum düzeltme yalnız
 * Overpass'a bağlı olduğu için yaklaşık konumlar HİÇ düzeltilmiyor, yerler köy/ilçe merkezinde kalıyordu (rota da
 * oraya çiziliyordu). Photon (photon.komoot.io, OpenStreetMap verisi) ad + yakınlıkla aynı kaydı buluyor
 * (ör. Teos: Seferihisar merkezinden 5,2 km ötedeki gerçek yerine). Ücretsiz sunucuyu yormamak için saniyede en
 * fazla bir istek ve yalnız şüpheli (yerleşime yapışık / yaklaşık) konumlar.
 */
const photonEndpoint = process.env.EXPO_PUBLIC_PHOTON_URL || 'https://photon.komoot.io/api/';
type PhotonFeature = { geometry?: { coordinates?: number[] }; properties?: { name?: string; osm_key?: string; osm_value?: string } };
let photonNext = 0;
let photonBlockedUntil = 0;

async function photonSearch(name: string, point: GeoPoint): Promise<PhotonFeature[]> {
  const now = Date.now();
  if (now < photonBlockedUntil) throw new Error('Photon kısa bir süre bekletiyor.');
  const wait = Math.max(0, photonNext - now);
  photonNext = Math.max(now, photonNext) + 1_100;
  if (wait) await new Promise<void>((resolve) => setTimeout(resolve, wait));
  const url = photonEndpoint + '?limit=8&q=' + encodeURIComponent(name)
    + '&lat=' + point.latitude.toFixed(5) + '&lon=' + point.longitude.toFixed(5);
  try {
    const body = await requestJson<{ features?: PhotonFeature[] }>(url, { headers: { Accept: 'application/json', 'User-Agent': 'Roamly-Discovery/1.0' } }, 9_000);
    return body.features ?? [];
  } catch (error) {
    // Hız sınırı ya da HTML hata sayfası: bir dakika dinlen.
    photonBlockedUntil = Date.now() + 60_000;
    throw error;
  }
}

/** Tek yeri Photon'la eşleştirir. Sonuç kaydedilir; ağ hatasında kaydedilmez (sonra yeniden denenir). */
async function refineWithPhoton(target: Target) {
  const { place, point } = target;
  const queries = [place.name, ...(target.word && target.word !== place.name ? [target.word] : [])];
  let best: { point: GeoPoint; score: number; distance: number } | undefined;
  let onSettlementOnly = false;
  for (const query of queries) {
    const features = await photonSearch(query, point);
    for (const feature of features) {
      const [longitude, latitude] = feature.geometry?.coordinates ?? [];
      const props = feature.properties ?? {};
      if (typeof latitude !== 'number' || typeof longitude !== 'number' || !props.name) continue;
      const candidate = { latitude, longitude };
      const distance = distanceMeters(point, candidate);
      const tags: Record<string, string> = props.osm_key && props.osm_value ? { [props.osm_key]: props.osm_value } : {};
      if (props.osm_key === 'place') {
        // Aynı adlı köy/ilçe: yer gerçekten yerleşim merkezine yapışmış (dağdaki kale köyün adını taşır).
        if (distance <= 400) onSettlementOnly = true;
        continue;
      }
      if (/^(highway|railway|building|boundary|landuse|shop|office)$/.test(props.osm_key ?? '') && !siteLike(tags)) continue;
      const radius = target.snapped || onSettlementOnly ? Math.max(target.radius, 8_000) : target.radius;
      if (distance > radius) continue;
      if ((distance > NEAR_RADIUS || target.snapped) && !siteLike(tags) && props.osm_key !== 'amenity') continue;
      const score = similarity(place.name, props.name, tags);
      if (score < (distance > NEAR_RADIUS ? 0.75 : 0.6)) continue;
      if (!best || score > best.score + 0.05 || (Math.abs(score - best.score) <= 0.05 && distance < best.distance)) best = { point: candidate, score, distance };
    }
    if (best) break;
  }
  if (stored[place.id]?.manual) return 0;
  const moved = best && best.distance > 20 ? best.point : undefined;
  stored[place.id] = { at: Date.now(), point: moved, approx: !best && (target.snapped || target.approx) ? true : undefined };
  if (moved) coordinateOverrides.set(place.id, moved);
  return moved ? 1 : 0;
}

/** Kendi Overpass sunucusu tanımlı değilse kamuya açık Overpass kullanılmaz (bkz. yukarıdaki ölçüm). */
const ownOverpass = Boolean(process.env.EXPO_PUBLIC_OVERPASS_URL);

/**
 * Verilen yerlerden yaklaşık ya da yerleşime yapışmış olanları düzeltir.
 * Kendi Overpass sunucusu varsa: en fazla 36, 12'li gruplar. Yoksa Photon: en şüpheli 8 yer, tek tek.
 * Dönen sayı: konumu değişen yer sayısı.
 */
// Aynı anda tek düzeltme işi: harita her durduğunda yenisi sıraya girer, eskisi bitmeden yenisi sunucuya gitmez.
let refineChain: Promise<unknown> = Promise.resolve();

export function refinePlaces(places: Place[], signal?: AbortSignal): Promise<number> {
  const run = refineChain.then(() => (signal?.aborted ? 0 : refineNow(places, signal)));
  refineChain = run.catch(() => undefined);
  return run;
}

/** Rota, arka plandaki doğrulama kuyruğunu bekleyip gecikmesin. */
export async function waitForRouteCoordinate(place: Place, fallback: GeoPoint, signal: AbortSignal): Promise<GeoPoint> {
  if (!signal.aborted && !stored[place.id]) {
    await new Promise<void>((done) => {
      const timer = setTimeout(finish, 650);
      function finish() {
        clearTimeout(timer);
        signal.removeEventListener('abort', finish);
        done();
      }
      signal.addEventListener('abort', finish, { once: true });
      void refinePlaces([place], signal).then(finish, finish);
    });
  }
  return getPlaceCoordinates(place) ?? fallback;
}

async function refineNow(places: Place[], signal?: AbortSignal): Promise<number> {
  await loadCoordinateRefinements();
  if (signal?.aborted) return 0;
  // Önce en şüpheliler: yerleşime yapışmışlar, sonra yaklaşıklar, sonra diğer kırsal yerler.
  const targets = places.flatMap((place) => { const target = targetOf(place); return target ? [target] : []; })
    .sort((a, b) => Number(b.snapped) - Number(a.snapped) || Number(b.approx) - Number(a.approx)).slice(0, 36);
  if (!targets.length) return 0;
  let changed = 0;
  let completed = false;
  if (!ownOverpass) {
    // Yalnız gerçekten şüpheli olanlar (Wikidata kimliği olan ama konumu sağlam görünen yerler Photon'a sorulmaz).
    const suspicious = targets.filter((target) => target.snapped || target.approx).slice(0, 8);
    for (const target of suspicious) {
      if (signal?.aborted) break;
      try {
        changed += await refineWithPhoton(target);
        completed = true;
      } catch {
        break; // ağ/hız sınırı: kalanlar sonra denenir
      }
    }
    if (completed) { save(); notify(); }
    return changed;
  }
  for (let index = 0; index < targets.length && !signal?.aborted; index += 12) {
    try {
      changed += await refineBatch(targets.slice(index, index + 12), signal);
      completed = true;
    } catch {
      if (signal?.aborted) break;
    }
  }
  if (completed) { save(); notify(); }
  return changed;
}

/** Adın ayırt edici çekirdeği: "Aigai Antik Kenti" ve "Aigai" aynı anahtarı verir. */
const nameKeys = new Map<string, string>();
export function placeNameKey(name: string) {
  let key = nameKeys.get(name);
  if (key === undefined) {
    if (nameKeys.size >= 20_000) nameKeys.clear();
    key = [...tokens(name).core].sort().join(' ');
    nameKeys.set(name, key);
  }
  return key;
}

/** Yerin Vikipedi sayfası ("@tr.wikipedia.org/wiki/Ayasofya"); yoksa boş. */
function articleKey(place: Place) {
  const page = /^https?:\/\/([a-z-]+\.)(?:m\.)?(wikipedia\.org\/wiki\/[^?#]+)/.exec(place.sourceUrl ?? '');
  return page ? '@' + page[1] + page[2] : '';
}

/**
 * Farklı kaynaklardan gelen aynı yerin kopyalarını teke indirir: OpenStreetMap/Google kaydı (kesin konum) varken,
 * aynı adlı Wikidata/Wikipedia/OpenTripMap kaydı 15 km'ye kadar uzakta olsa da atılır (o kayıt büyük ihtimalle
 * yerleşim merkezine yapışmıştır). Aynı ad ama 15 km'den uzak: farklı yer sayılır.
 */
export function collapseTwins(places: Place[], keep?: (id: string) => boolean) {
  if (places.length < 2) return places;
  // Wikidata kimlikleri sayıya çevrilir (aynı kimlik aynı sayı); karar Rust'ta (twins.rs collapse_twins).
  const ids = new Map<string, number>();
  const trustedFlags = new Uint8Array(places.length);
  const qids = new Uint32Array(places.length);
  places.forEach((place, index) => {
    trustedFlags[index] = trusted(place) ? 1 : 0;
    const qid = wikidataId(place);
    if (!qid) return;
    let id = ids.get(qid);
    if (id === undefined) { id = ids.size + 1; ids.set(qid, id); }
    qids[index] = id;
  });
  const mask = collapseTwinMask(places.map((place) => place.name), places.map(getPlaceCoordinates), trustedFlags, qids);
  const drop = new Set<string>();
  mask.forEach((value, index) => { if (value) drop.add(places[index].id); });
  // Konumu doğrulanmış gömülü yer ile aynı yerin canlı OSM kaydı: ikisi de kesin konumlu olduğundan yukarıdaki kural
  // birini seçemiyor, Ayasofya haritada ve kartlarda iki kez görünüyordu. Kimliği sabit olan (kayıt, ziyaret, tanınırlık) kalır.
  // Kullanıcının kaydettiği ya da gittiği OSM kaydı (keep) gizlenmez.
  // Ayasofya OSM'de iki kez çizili: kimliksiz olanın adı da farklı ("Ayasofya-i Kebir Câmi-i Şerifi"), yalnız Vikipedi
  // sayfası aynı. Sayfası aynı olan kimlikli kaydın 150 m içindeyse o da elenir.
  const articles = new Map<string, Place[]>();
  places.forEach((place, index) => {
    const key = qids[index] && trustedFlags[index] ? articleKey(place) : '';
    if (key) articles.set(key, [...(articles.get(key) ?? []), place]);
  });
  const verified = new Map<string, Place[]>();
  places.forEach((place, index) => {
    if (!trustedFlags[index] || !place.id.startsWith('wd-')) return;
    for (const key of ['#' + qids[index], lowerTr(place.name.trim())]) verified.set(key, [...(verified.get(key) ?? []), place]);
  });
  if (verified.size || articles.size) places.forEach((place, index) => {
    if (!place.id.startsWith('osm-') || place.author || drop.has(place.id) || keep?.(place.id)) return;
    if (qids[index] && verified.has('#' + qids[index])) { drop.add(place.id); return; }
    const point = getPlaceCoordinates(place);
    if (!point || qids[index]) return;
    const same = [...(verified.get(lowerTr(place.name.trim())) ?? []), ...(articles.get(articleKey(place)) ?? [])];
    if (same.some((other) => {
      const anchor = getPlaceCoordinates(other);
      return anchor && distanceMeters(anchor, point) <= 150;
    })) drop.add(place.id);
  });
  return drop.size ? places.filter((place) => !drop.has(place.id)) : places;
}

/** Aynı yerin iki kaynaktaki kaydı mı? (ad + tür tutuyor; konum en fazla `meters` uzak) */
export function samePlaceName(a: string, b: string) {
  return similarity(a, b) >= 0.8 && similarity(b, a) >= 0.8;
}

/** Bir yerin (düzeltilmiş) konumu: kolaylık için. */
export function refinedPoint(place: Place) {
  return getPlaceCoordinates(place);
}
