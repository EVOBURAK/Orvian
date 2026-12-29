import AsyncStorage from '@react-native-async-storage/async-storage';
import type { IconName } from '../icons';
import { bearingBetween } from '../routing';
import { snapAlong } from '../core';
import type { GeoPoint } from '../routing';
import { api, apiEnabled } from './social/api';

/*
 * YOL BİLDİRİMLERİ (8 Aralık 2026): sürücü "ileride kaza var", "hız kontrolü var" diye bildirir; rotasında bildirim olan
 * sürücüler önceden görür ve duyar. Yanından geçen "Hâlâ var" / "Yok" diye doğrular.
 *
 * Paylaşım: Orvian sunucusu (EXPO_PUBLIC_ORVIAN_API_URL → /v1/road-reports, bkz. server/api/). Bildirim bütün
 * sürücülere gider; sunucuya yalnız tür, konum, gidiş yönü ve zaman gider, hesap kimliği gitmez (istek anonim).
 * Sunucu tanımlı değilse bildirimler yalnız bu cihazda kalır.
 *
 * Süreler türe göre (aşağıda, sunucudaki REPORT_KINDS ile aynı). Aynı yerde aynı tür ikinci kez bildirilirse sunucu
 * birleştirir ve süreyi uzatır; her "Hâlâ var" süreyi uzatır, iki "Yok" bildirimi kaldırır.
 */
export type ReportKind = 'accident' | 'police' | 'roadwork' | 'damaged' | 'ice' | 'snow' | 'fog' | 'hazard' | 'stopped' | 'jam' | 'flood' | 'animal';
export type RoadReport = {
  id: string;
  kind: ReportKind;
  point: GeoPoint;
  /** Bildirenin gidiş yönü (derece). Hız kontrolü gibi tek yönü ilgilendiren bildirimler karşı şeritte gösterilmez. */
  heading?: number;
  at: number;
  expiresAt: number;
  /** Bu cihazdan bildirildi. */
  mine?: boolean;
};

type Meta = { label: string; ahead: string; speech: string; icon: IconName; color: string; glyph: string; lifeMs: number };
const minutes = (value: number) => value * 60_000;
export const reportMeta: Record<ReportKind, Meta> = {
  accident: { label: 'Kaza', ahead: 'İleride kaza', speech: 'İleride kaza bildirildi. Dikkatli olun.', icon: 'car-sport', color: '#E5484D', glyph: '!', lifeMs: minutes(60) },
  // Kimlik sunucuda 'police' kalır; App Store 1.4.4 yüzünden alkol/kimlik çevirmesi değil yalnız hız kontrolü bildirilir.
  police: { label: 'Hız kontrolü', ahead: 'İleride hız kontrolü', speech: 'İleride hız kontrolü bildirildi.', icon: 'speedometer', color: '#3E63DD', glyph: 'R', lifeMs: minutes(90) },
  jam: { label: 'Trafik', ahead: 'İleride yoğun trafik', speech: 'İleride yoğun trafik bildirildi.', icon: 'hourglass', color: '#D9480F', glyph: 'T', lifeMs: minutes(30) },
  roadwork: { label: 'Yol çalışması', ahead: 'İleride yol çalışması', speech: 'İleride yol çalışması var. Şerit daralabilir.', icon: 'construct', color: '#F08C00', glyph: 'Ç', lifeMs: minutes(360) },
  damaged: { label: 'Bozuk yol', ahead: 'İleride bozuk yol', speech: 'İleride bozuk yol bildirildi. Yavaşlayın.', icon: 'warning', color: '#9C6B30', glyph: 'B', lifeMs: minutes(3 * 1440) },
  hazard: { label: 'Yolda cisim', ahead: 'Yolda cisim', speech: 'İleride yolda cisim bildirildi. Dikkatli olun.', icon: 'cube', color: '#C2255C', glyph: 'C', lifeMs: minutes(60) },
  stopped: { label: 'Duran araç', ahead: 'Yolda duran araç', speech: 'İleride yolda duran araç var.', icon: 'car', color: '#862E9C', glyph: 'A', lifeMs: minutes(45) },
  ice: { label: 'Buzlanma', ahead: 'İleride buzlanma', speech: 'İleride buzlanma ve don bildirildi. Yavaşlayın.', icon: 'thermometer', color: '#1C7ED6', glyph: 'D', lifeMs: minutes(360) },
  snow: { label: 'Kar', ahead: 'İleride kar yağışı', speech: 'İleride kar yağışı bildirildi.', icon: 'snow', color: '#4DABF7', glyph: 'K', lifeMs: minutes(240) },
  fog: { label: 'Sis', ahead: 'İleride sis', speech: 'İleride yoğun sis bildirildi. Görüş azalabilir.', icon: 'cloudy', color: '#748FFC', glyph: 'S', lifeMs: minutes(120) },
  flood: { label: 'Su birikintisi', ahead: 'İleride su birikintisi', speech: 'İleride su birikintisi bildirildi.', icon: 'water', color: '#0B7285', glyph: 'W', lifeMs: minutes(240) },
  animal: { label: 'Hayvan', ahead: 'Yolda hayvan', speech: 'İleride yolda hayvan bildirildi.', icon: 'paw', color: '#5C940D', glyph: 'H', lifeMs: minutes(45) },
};
/** Bildirim düğmesindeki sıra: en sık kullanılanlar önce. */
export const reportKinds: readonly ReportKind[] = ['accident', 'police', 'jam', 'roadwork', 'damaged', 'hazard', 'stopped', 'ice', 'snow', 'fog', 'flood', 'animal'];
const isKind = (value: unknown): value is ReportKind => typeof value === 'string' && value in reportMeta;

const STORAGE_KEY = 'roamly.road-reports.v1';
export const reportsShared = apiEnabled;

let reports: RoadReport[] = [];
/** Bu cihazda "Yok" denen bildirimler: bir daha gösterilmez. */
let dismissed = new Set<string>();
let loaded: Promise<void> | null = null;
const listeners = new Set<(list: RoadReport[]) => void>();

function alive(now = Date.now()) {
  return reports.filter((item) => item.expiresAt > now && !dismissed.has(item.id));
}

function emit() {
  const list = alive();
  listeners.forEach((listener) => listener(list));
}

function persist() {
  const now = Date.now();
  const mine = reports.filter((item) => item.expiresAt > now);
  void AsyncStorage.setItem(STORAGE_KEY, JSON.stringify({ reports: mine, dismissed: [...dismissed].slice(-200) })).catch(() => undefined);
}

function load() {
  if (!loaded) loaded = AsyncStorage.getItem(STORAGE_KEY).then((text) => {
    if (!text) return;
    const saved = JSON.parse(text) as { reports?: RoadReport[]; dismissed?: string[] };
    const now = Date.now();
    reports = (saved.reports ?? []).filter((item) => item.expiresAt > now);
    dismissed = new Set(saved.dismissed ?? []);
    emit();
  }).catch(() => undefined);
  return loaded;
}

export function subscribeReports(listener: (list: RoadReport[]) => void) {
  listeners.add(listener);
  void load().then(() => listener(alive()));
  return () => { listeners.delete(listener); };
}

function merge(incoming: RoadReport[]) {
  const byId = new Map(reports.map((item) => [item.id, item]));
  for (const item of incoming) {
    const known = byId.get(item.id);
    byId.set(item.id, known ? { ...item, mine: known.mine } : item);
  }
  reports = [...byId.values()].filter((item) => item.expiresAt > Date.now());
}

/** Bildirimler anonim gider (hesap anahtarı eklenmez). */
const request = <T,>(path: string, init: { method?: string; body?: unknown; signal?: AbortSignal } = {}) =>
  api<T>('/v1/road-reports' + path, { ...init, auth: false, timeoutMs: 8_000 });

type WireReport = { id: string; kind: ReportKind; lat: number; lon: number; heading?: number; at: number; expiresAt: number; confirmations?: number };
const fromWire = (item: WireReport): RoadReport => ({
  id: item.id, kind: item.kind, point: { latitude: item.lat, longitude: item.lon }, heading: item.heading, at: item.at, expiresAt: item.expiresAt,
});

/** Bildir: hemen bu cihazda görünür; sunucu varsa paylaşılır (ağ yoksa yalnız yerelde kalır). */
export async function addReport(kind: ReportKind, point: GeoPoint, heading?: number) {
  await load();
  const now = Date.now();
  const local: RoadReport = { id: 'local-' + now.toString(36), kind, point, heading, at: now, expiresAt: now + reportMeta[kind].lifeMs, mine: true };
  // Aynı türden, 150 m içinde ve 10 dk içinde verilmiş kendi bildirimin varsa yenisi eklenmez (yanlışlıkla iki dokunuş).
  const twin = reports.find((item) => item.mine && item.kind === kind && now - item.at < 10 * 60_000
    && Math.abs(item.point.latitude - point.latitude) < 0.0014 && Math.abs(item.point.longitude - point.longitude) < 0.0018);
  if (twin) return twin;
  reports = [...reports, local];
  persist();
  emit();
  if (!reportsShared) return local;
  try {
    const saved = await request<WireReport>('', { method: 'POST', body: { kind, lat: point.latitude, lon: point.longitude, heading } });
    reports = reports.map((item) => (item.id === local.id ? { ...fromWire(saved), mine: true } : item));
    persist();
    emit();
  } catch { /* ağ yok: yerel bildirim kalır */ }
  return local;
}

/** Yanından geçen sürücünün doğrulaması. "Yok": bu cihazda hemen gizlenir; sunucuda iki "Yok" bildirimi kaldırır. */
export async function voteReport(id: string, still: boolean) {
  await load();
  const now = Date.now();
  if (!still) dismissed.add(id);
  else reports = reports.map((item) => (item.id === id ? { ...item, expiresAt: Math.max(item.expiresAt, now + reportMeta[item.kind].lifeMs / 2) } : item));
  persist();
  emit();
  if (!reportsShared || id.startsWith('local-')) return;
  try { await request('/' + encodeURIComponent(id) + '/vote', { method: 'POST', body: { still } }); } catch { /* sessiz */ }
}

/** Rotayı en çok 1,4°'lik kutulara böler (sunucu büyük kutuyu reddeder; uzun yolda tek kutu da yüzlerce boş hücre olur). */
function routeBoxes(coords: GeoPoint[]) {
  const boxes: Array<[number, number, number, number]> = [];
  let box: [number, number, number, number] | null = null;
  for (const { latitude, longitude } of coords) {
    if (box && Math.max(box[2], latitude) - Math.min(box[0], latitude) < 1.4 && Math.max(box[3], longitude) - Math.min(box[1], longitude) < 1.4) {
      box = [Math.min(box[0], latitude), Math.min(box[1], longitude), Math.max(box[2], latitude), Math.max(box[3], longitude)];
      continue;
    }
    if (box) boxes.push(box);
    box = [latitude, longitude, latitude, longitude];
  }
  if (box) boxes.push(box);
  return boxes.slice(0, 10);
}

/** Rotanın çevresindeki bildirimleri sunucudan al (kutular: rota + ~1 km). Sunucu yoksa yalnız yereller. */
export async function refreshReports(coords: GeoPoint[], signal?: AbortSignal) {
  await load();
  if (!reportsShared || coords.length < 2) { emit(); return; }
  for (const [south, west, north, east] of routeBoxes(coords)) {
    if (signal?.aborted) return;
    const bbox = [south - 0.01, west - 0.012, north + 0.01, east + 0.012].map((value) => value.toFixed(4)).join(',');
    try {
      const body = await request<{ reports: WireReport[] }>('?bbox=' + bbox, { signal });
      // Uygulamanın bu sürümünün tanımadığı (sonradan eklenen) türler atlanır.
      merge(body.reports.filter((item) => isKind(item.kind)).map(fromWire));
    } catch { /* ağ yok: eldekilerle devam */ }
  }
  emit();
}

export type ReportAhead = { report: RoadReport; along: number };
/** Hava ve yol yüzeyi bildirimleri iki yönü de ilgilendirir: karşı şeritten bildirilse de gösterilir. */
const bothWays = new Set<ReportKind>(['ice', 'snow', 'fog', 'flood', 'animal', 'damaged']);

/**
 * Rotanın üstündeki bildirimler (rota başından uzaklıkla). Bildiren yoldan 40 m'den uzaksa sayılmaz; gidiş yönü
 * biliniyorsa rotanın o noktadaki yönüyle 75°'den fazla çelişen (karşı şerit) bildirimler gösterilmez.
 */
export function reportsAlongRoute(coords: GeoPoint[], list: RoadReport[]): ReportAhead[] {
  return snapAlong(coords, list, (item) => item.point, 40).flatMap(({ item, along, segment }) => {
    if (item.heading !== undefined && !bothWays.has(item.kind) && coords[segment + 1]) {
      const bearing = bearingBetween(coords[segment], coords[segment + 1]);
      if (Math.abs(((item.heading - bearing + 540) % 360) - 180) > 75) return [];
    }
    return [{ report: item, along }];
  });
}
