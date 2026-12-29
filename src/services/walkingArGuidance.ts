import { pin } from '../appearance/darkColors';
import type { NavModel } from '../routing';
import { bearingBetween, distanceMeters, type GeoPoint } from '../routing/geo';

/*
 * YAYA AR HESAPLARI (React'siz; scripts/test-ar.mjs ile sınanır). Üç bölüm: telefonun duruşu (sensörler), rotadaki
 * yer, kameraya izdüşüm. Cihaz eksenleri iki sistemde aynı: x sağa, y ekranın üstüne, z ekrandan kullanıcıya; arka
 * kamera -z yönüne bakar.
 */
export type Vector3 = Readonly<{ x: number; y: number; z: number }>;

const RAD = Math.PI / 180;

function normalizeHeading(angle: number) {
  return ((angle % 360) + 360) % 360;
}

/** Pozitif fark saat yönünde, negatif fark saat yönünün tersindedir. */
export function headingDifference(target: number, current: number): number {
  return normalizeHeading(target - current + 180) - 180;
}

const dot = (a: Vector3, b: Vector3) => a.x * b.x + a.y * b.y + a.z * b.z;
const size = (v: Vector3) => Math.hypot(v.x, v.y, v.z);
const cross = (a: Vector3, b: Vector3): Vector3 => ({ x: a.y * b.z - a.z * b.y, y: a.z * b.x - a.x * b.z, z: a.x * b.y - a.y * b.x });

function unit(v: Vector3): Vector3 | undefined {
  const length = size(v);
  return Number.isFinite(length) && length > 1e-9 ? { x: v.x / length, y: v.y / length, z: v.z / length } : undefined;
}

/** `v`yi birim `axis` çevresinde sağ el kuralıyla döndürür (radyan). */
function rotateAbout(v: Vector3, axis: Vector3, angle: number): Vector3 {
  const c = Math.cos(angle), s = Math.sin(angle), k = dot(v, axis) * (1 - c), side = cross(axis, v);
  return { x: v.x * c + side.x * s + axis.x * k, y: v.y * c + side.y * s + axis.y * k, z: v.z * c + side.z * s + axis.z * k };
}

/** Vektörün yatay (yukarıya dik) kısmı. */
function flatten(v: Vector3, up: Vector3): Vector3 {
  const k = dot(v, up);
  return { x: v.x - k * up.x, y: v.y - k * up.y, z: v.z - k * up.z };
}

const CAMERA: Vector3 = { x: 0, y: 0, z: -1 };

/* ── Sensör değerleri → ortak eksenler ── */

const GRAVITY = 9.80665;

/**
 * DeviceMotion'dan yukarı vektörü (g). Toplam ivmeden telefonun kendi hareketi çıkınca yerçekimi kalır; expo-sensors onu
 * iki sistemde de aşağı yönlü verir (Android'de ivme − 2 × yerçekimi). İvmeölçerin aksine adım sarsıntısı taşımaz.
 */
export function upFromMotion(total: Vector3 | null | undefined, own: Vector3 | null | undefined): Vector3 | undefined {
  if (!total || !own) return undefined;
  const up = { x: (own.x - total.x) / GRAVITY, y: (own.y - total.y) / GRAVITY, z: (own.z - total.z) / GRAVITY };
  return size(up) > 0.5 ? up : undefined;
}

/** Ham ivmeölçerden yukarı vektörü (g): iOS yerçekimini aşağı, Android yukarı gösterir. */
export function upFromAccelerometer(sample: Vector3, ios: boolean): Vector3 {
  return ios ? { x: -sample.x, y: -sample.y, z: -sample.z } : sample;
}

/** Dönüş hızı (rad/sn). expo-sensors alfa/beta/gamayı iOS'ta z/y/x, Android'de x/y/z eksenleri için veriyor. */
export function rateFromMotion(rate: { alpha: number; beta: number; gamma: number } | null | undefined, ios: boolean): Vector3 | undefined {
  if (!rate || !Number.isFinite(rate.alpha + rate.beta + rate.gamma)) return undefined;
  return ios ? { x: rate.gamma * RAD, y: rate.beta * RAD, z: rate.alpha * RAD } : { x: rate.alpha * RAD, y: rate.beta * RAD, z: rate.gamma * RAD };
}

/** Arka kameranın ufka göre açısı (yere bakınca eksi) ve sahnenin ekranda dönmesi gereken açı (derece, saat yönü artı). */
export function cameraTilt(up: Vector3): { elevation: number; roll: number } {
  return { elevation: Math.asin(Math.max(-1, Math.min(1, -up.z / size(up)))) / RAD, roll: Math.atan2(up.x, up.y) / RAD };
}

/** Kameranın kuzeyden saat yönünde açısı; `north` yatay kuzey vektörü (cihaz eksenlerinde). */
function azimuth(up: Vector3, north: Vector3) {
  const forward = unit(flatten(CAMERA, up));
  return forward ? normalizeHeading(Math.atan2(-dot(north, cross(forward, up)), dot(north, forward)) / RAD) : undefined;
}

/* ── Telefonun duruşu ── */

/**
 * Türkiye'de manyetik sapma (doğu, 2026–2028; il farkı ±1°). iOS gerçek kuzeyi ancak aynı konum yöneticisi konum da
 * istiyorsa verir; expo-location istemediği için `trueHeading` -1 gelebilir. Gelince ölçülen fark kullanılır.
 */
export const TURKEY_DECLINATION = 6;

export type ArReading = {
  /** loading: ilk ölçümler bekleniyor · calibrating: pusula güvenilmez · tilt: telefon yere ya da göğe bakıyor. */
  status: 'loading' | 'calibrating' | 'tilt' | 'unavailable' | 'ready';
  heading: number;
  elevation: number;
  roll: number;
  /** Yön kullanılabilir ama pusula şaşıyor olabilir: ok çizilir, kalibrasyon önerilir. */
  weak: boolean;
};

/** İlk ölçümler için süre; sonra "bekleniyor" yerine neden yazılır. */
const START_MS = 2_500;
/** Güvenilen yön, pusula bozulunca jiroskopla bu kadar sürdürülür. */
const HOLD_MS = 10_000;
/** Kalibrasyon bu kadar sürede gelmezse pusula kullanılamıyor denir (uyarı takılı kalmasın). */
const GIVE_UP_MS = 20_000;
/** Yerin manyetik alanı 25–65 µT; dışı yakındaki metal ya da mıknatıstır. 5 µT altı ölçüm değil (iOS kalibrasyonsuzken 0 verir). */
const FIELD = { min: 20, max: 75, none: 5 };

/**
 * Duruş süzgeci: jiroskop anlık dönüşü taşır, yerçekimi ve pusula onu yavaşça düzeltir. Böylece yön hem titremez hem
 * gecikmez. Jiroskop yoksa yalnız yumuşatma yapılır. Zamanlar milisaniye.
 */
export function createArTracker(startedAt: number) {
  let up: Vector3 | undefined;
  /** Manyetik kuzey, yatay birim vektör. */
  let north: Vector3 | undefined;
  let lastUp: Vector3 | undefined;
  let upAt = 0;
  let rateAt = 0;
  let northAt = 0;
  let northSince = 0;
  let fieldAt = 0;
  let oddSince = 0;
  let farSince = 0;
  let level: number | undefined;
  let trustedAt = 0;
  let troubleSince = 0;
  let weakSince = 0;
  let declination = TURKEY_DECLINATION;
  let tilted = false;
  let failed = false;

  const turning = (now: number) => now - rateAt < 500;

  /** Kuzeyi ölçülen yöne çeker. */
  function correct(target: Vector3, now: number, quality: number) {
    if (!up) return;
    if (!north || now - northAt > 5_000 && !turning(now)) { north = target; northAt = northSince = now; farSince = 0; return; }
    const error = Math.atan2(dot(cross(north, target), up), dot(north, target));
    // Kalibrasyon oturunca yön birden değişir: büyük fark sürüyorsa yavaş süzülerek beklenmez.
    // Metal yanında (`quality` düşük) tersi: alan sapıktır, yavaş izlenir.
    if (Math.abs(error) < 30 * RAD || quality < 1) farSince = 0;
    else if (!farSince) farSince = now;
    const quick = now - northSince < 1_500 || farSince > 0 && now - farSince > 700;
    const tau = quick ? 250 : turning(now) ? 1_200 : 350;
    north = rotateAbout(north, up, error * (1 - Math.exp(-Math.min(500, now - northAt) / tau)) * quality);
    northAt = now;
  }

  return {
    /** Yukarı vektörü (g). `fused`: sistem süzmüş (DeviceMotion); değilse adım sarsıntısı ayıklanır. */
    gravity(sample: Vector3, now: number, fused: boolean) {
      const next = unit(sample);
      // Android ölçümler arasında aynı değeri yineler; eski değer jiroskopla ilerleyen duruşu geri çekmesin.
      if (!next || lastUp && now - upAt < 300 && sample.x === lastUp.x && sample.y === lastUp.y && sample.z === lastUp.z) return;
      lastUp = sample;
      if (!up || now - upAt > 2_000 && !turning(now)) up = next;
      else {
        const shaking = Math.max(0.1, 1 - Math.abs(size(sample) - 1) / 0.4);
        const gain = (1 - Math.exp(-Math.min(500, now - upAt) / (fused ? 120 : turning(now) ? 800 : 250))) * (fused ? 1 : shaking);
        up = unit({ x: up.x + (next.x - up.x) * gain, y: up.y + (next.y - up.y) * gain, z: up.z + (next.z - up.z) * gain }) ?? next;
      }
      upAt = now;
      if (north) north = unit(flatten(north, up)) ?? north;
    },
    /** Dönüş hızı (rad/sn): dünyaya sabit yönler cihaz eksenlerinde ters yönde döner. `elapsed`: ölçümün kendi süresi (sn). */
    rotate(rate: Vector3, now: number, elapsed?: number) {
      const seconds = Math.min(0.25, elapsed ?? (rateAt ? (now - rateAt) / 1000 : 0));
      rateAt = now;
      const speed = size(rate);
      if (!(speed > 1e-4) || seconds <= 0) return;
      const axis = { x: rate.x / speed, y: rate.y / speed, z: rate.z / speed };
      if (up) up = rotateAbout(up, axis, -speed * seconds);
      if (north) north = rotateAbout(north, axis, -speed * seconds);
    },
    /** Manyetik alan (µT). */
    magnetic(field: Vector3, now: number) {
      const strength = size(field);
      if (!up || !Number.isFinite(strength) || strength < FIELD.none) return;
      const flat = flatten(field, up);
      const target = unit(flat);
      if (!target || size(flat) / strength < 0.18) return;
      fieldAt = now;
      const odd = strength < FIELD.min || strength > FIELD.max;
      if (!odd) oddSince = 0;
      else if (!oddSince) oddSince = now;
      correct(target, now, odd ? 0.25 : 1);
    },
    /** Sistemin pusulası: doğruluk, gerçek kuzey farkı ve manyetik alan yokken yedek yön. */
    compass(value: { trueHeading: number; magHeading: number; accuracy: number }, now: number) {
      const known = value.trueHeading >= 0 && value.magHeading >= 0 ? headingDifference(value.trueHeading, value.magHeading) : undefined;
      if (known !== undefined && Math.abs(known) <= 30) declination = known;
      level = value.accuracy;
      if (!up || value.accuracy < 1 || !(value.magHeading >= 0) || now - fieldAt < 1_500) return;
      // iOS manyetik alanı kalibre olana dek 0 verir; o sürede sistemin yönü. O yön telefonun üst kenarınındır, kameranınkiyle
      // yalnız telefon yana yatmadan biraz yere bakarken aynıdır; arada jiroskop taşır.
      const ahead = unit(flatten(CAMERA, up));
      if (!ahead || up.z < 0.1 || Math.abs(up.x) > up.z * 0.25) return;
      correct(rotateAbout(ahead, up, value.magHeading * RAD), now, 1);
    },
    /** Sensör yok ya da açılamadı. */
    fail() { failed = true; },
    /** Telefonun duruşu geliyor mu? */
    get moving() { return up !== undefined; },
    read(now: number): ArReading {
      const idle = (status: ArReading['status']): ArReading => ({ status, heading: 0, elevation: 0, roll: 0, weak: false });
      if (failed) return idle('unavailable');
      if (!up) return idle(now - startedAt > START_MS * 2 ? 'unavailable' : 'loading');
      // Kamera yere ya da göğe bakarken yatay yön anlamsız; sınırda gidip gelmesin diye iki eşik.
      const upright = Math.hypot(up.x, up.y);
      tilted = upright < (tilted ? 0.35 : 0.25);
      if (tilted) return { ...idle('tilt'), ...cameraTilt(up) };
      // Ölçülen alan yerin alanı kadarsa sistem "güvenilmez" dese de (ya da hiç haber vermese de) yön kullanılır.
      if (fieldAt > 0 && now - fieldAt < 1_500 && !oddSince || (level ?? 0) >= 1) trustedAt = now;
      const trusted = trustedAt > 0 && now - trustedAt < HOLD_MS;
      const heading = north && trusted ? azimuth(up, north) : undefined;
      if (heading === undefined) {
        if (!troubleSince) troubleSince = now;
        weakSince = 0;
        return idle(now - startedAt < START_MS ? 'loading' : now - troubleSince > GIVE_UP_MS ? 'unavailable' : 'calibrating');
      }
      troubleSince = 0;
      const doubtful = level !== undefined && level < 2 || oddSince > 0 && now - oddSince > 2_000;
      if (!doubtful) weakSince = 0;
      else if (!weakSince) weakSince = now;
      return { status: 'ready', heading: normalizeHeading(heading + declination), ...cameraTilt(up), weak: weakSince > 0 && now - weakSince > 1_500 };
    },
  };
}
export type ArTracker = ReturnType<typeof createArTracker>;

/* ── Rotadaki yer ── */

/**
 * GPS saniyede bir gelir; arada ölçülen yürüme hızıyla ilerlenir, yeni ölçüme yumuşak geçilir (ok sıçramasın). Durunca
 * ileride takılı kalmaz: ilerleme değişmeyen ölçüm hızı sıfırlar.
 */
export function createArWalker() {
  let model: NavModel | undefined;
  let fix: object | undefined;
  let base = 0;
  let baseAt = 0;
  let speed = 0;
  let shown = 0;
  let shownAt = 0;
  const target = (now: number) => base + speed * Math.max(0, Math.min(1_200, now - baseAt)) / 1000;
  return {
    /** `progress` her konumda yeni nesnedir; aynı nesne aynı ölçümdür. */
    update(nextModel: NavModel, progress: { along: number }, now: number) {
      if (progress === fix && nextModel === model) return;
      const seconds = (now - baseAt) / 1000;
      const jump = nextModel !== model || Math.abs(progress.along - target(now)) > 12;
      const measured = Math.max(0, Math.min(2.5, (progress.along - base) / Math.max(0.1, seconds)));
      speed = jump || seconds < 0.3 || seconds > 6 || measured < 0.1 ? 0 : speed * 0.5 + measured * 0.5;
      model = nextModel; fix = progress; base = progress.along; baseAt = now;
      if (jump) { shown = base; shownAt = now; }
    },
    at(now: number) {
      shown += (target(now) - shown) * (1 - Math.exp(-Math.max(0, now - shownAt) / 350));
      shownAt = now;
      return shown;
    },
  };
}

/** Rotada başlangıçtan `distance` metre ilerideki nokta. */
export function pointAlong(model: NavModel, distance: number) {
  const last = model.coords.length - 1;
  if (last < 1) return model.coords[0];
  const target = Math.max(0, Math.min(model.total, distance));
  let from = 0;
  let to = last;
  while (from + 1 < to) {
    const middle = Math.floor((from + to) / 2);
    if (model.cumulative[middle] < target) from = middle;
    else to = middle;
  }
  const a = model.coords[from];
  const b = model.coords[to];
  const length = model.cumulative[to] - model.cumulative[from];
  const t = length > 0 ? Math.max(0, Math.min(1, (target - model.cumulative[from]) / length)) : 1;
  return { latitude: a.latitude + (b.latitude - a.latitude) * t, longitude: a.longitude + (b.longitude - a.longitude) * t };
}

/* ── Kameraya izdüşüm ── */

/** `heading` kuzeyden saat yönünde, `elevation` ufka göre (yere bakınca eksi), `roll` sahnenin ekranda dönmesi (derece). */
export type ArPose = { heading: number; elevation: number; roll?: number };
/** Ekranın ortasına göre piksel (x sağa, y aşağı) ve uzaklık (m). Ortaya göre: sağdan sola dillerde ayna görüntüsü olmaz. */
export type ScreenPoint = { x: number; y: number; z: number };
/** Doğu/kuzey/yukarı metre (kullanıcının ayağı = 0,0,0). */
export type LocalPoint = { e: number; n: number; u: number };

/** Telefon göz hizasında değil göğüs hizasında tutulur. */
export const AR_EYE_HEIGHT = 1.35;
/**
 * Önizleme ekranı yükseklikten doldurur, yani dikey açı ana kameranın uzun kenar açısıdır: 28 mm'de 64° (iPhone SE),
 * 26 mm'de 67°, 24 mm'de 72° (iPhone Pro). Eski 64° yeni telefonlarda çizimi görüntüden %12 hızlı kaydırıyordu.
 */
const VERTICAL_FOV = 68 * RAD;
const NEAR = 0.6;

export function toLocal(origin: GeoPoint, point: GeoPoint, up = 0): LocalPoint {
  return {
    e: (point.longitude - origin.longitude) * 111_320 * Math.cos(origin.latitude * RAD),
    n: (point.latitude - origin.latitude) * 110_540,
    u: up,
  };
}

/** Basit iğne deliği kamera (telefon dikken; yana yatma sahnenin tamamına uygulanır). Kameranın arkasındaki nokta undefined. */
export function arProjector(pose: ArPose, height: number) {
  const yaw = pose.heading * RAD;
  const pitch = pose.elevation * RAD;
  const forward = [Math.sin(yaw) * Math.cos(pitch), Math.cos(yaw) * Math.cos(pitch), Math.sin(pitch)];
  const right = [Math.cos(yaw), -Math.sin(yaw), 0];
  const up = [
    right[1] * forward[2] - right[2] * forward[1],
    right[2] * forward[0] - right[0] * forward[2],
    right[0] * forward[1] - right[1] * forward[0],
  ];
  const focal = (height / 2) / Math.tan(VERTICAL_FOV / 2);
  return {
    focal,
    project(point: LocalPoint): ScreenPoint | undefined {
      const z0 = point.u - AR_EYE_HEIGHT;
      const z = point.e * forward[0] + point.n * forward[1] + z0 * forward[2];
      if (!(z > NEAR)) return undefined;
      const x = point.e * right[0] + point.n * right[1] + z0 * right[2];
      const y = point.e * up[0] + point.n * up[1] + z0 * up[2];
      return { x: focal * x / z, y: -focal * y / z, z };
    },
  };
}

type Project = (point: LocalPoint) => ScreenPoint | undefined;

function bearingOf(a: LocalPoint, b: LocalPoint) {
  return Math.atan2(b.e - a.e, b.n - a.n);
}

function offset(point: LocalPoint, bearing: number, forward: number, side: number, up = point.u): LocalPoint {
  return {
    e: point.e + Math.sin(bearing) * forward + Math.cos(bearing) * side,
    n: point.n + Math.cos(bearing) * forward - Math.sin(bearing) * side,
    u: up,
  };
}

/* ── 3B ok ── */

// Kalınlığı olan, yerden yükselmiş bir gövde + uç: dönüşte kıvrılıp yeni sokağı gösterir. SVG/GL kurulu değil; her yüz
// üçgenlere bölünür, ekrana ArArrow.tsx oturtur. Sıra ressam algoritması: gölge → görünen yan duvarlar → beyaz kenar → üst yüz.
/** `soft`: yarı saydam gölge; komşu üçgenler üst üste binmesin (ek yerleri koyulaşır). */
export type ArTriangle = { key: string; a: ScreenPoint; b: ScreenPoint; c: ScreenPoint; color: string; soft?: boolean };

const LIFT = 0.22;
const THICKNESS = 0.14;
const BODY_WIDTH = 0.95;
const HEAD_WIDTH = 1.9;
const HEAD_LENGTH = 1.55;
const RIM = 0.09;

// Ok kamera görüntüsünün üstünde: karanlık temada da aynı renk (pin).
const ARROW_TOP = pin('#2F6BFF');
const RIM_COLOR = pin('#FFFFFF');
const SHADOW = pin('#0A123038');
/** Yan duvarlar, koyudan açığa altı basamak: renk her karede değişince iOS üçgenin resmini her karede yeniden çiziyordu. */
const WALLS = [0, 1, 2, 3, 4, 5].map((step) => pin('rgb(' + [[12, 38], [34, 92], [110, 230]]
  .map(([dark, light]) => Math.round(dark + (light - dark) * (0.25 + step * 0.15))).join(',') + ')'));

/** Düz giden ara noktaları at (düz yolda gövde tek parça kalsın; üçgen sayısı ~10 kat azalır). */
function straighten(points: LocalPoint[]): LocalPoint[] {
  if (points.length <= 2) return points;
  const kept: LocalPoint[] = [points[0]];
  for (let i = 1; i + 1 < points.length; i += 1) {
    const turn = Math.abs(((bearingOf(kept[kept.length - 1], points[i]) - bearingOf(points[i], points[i + 1]) + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
    if (turn > 0.07) kept.push(points[i]);
  }
  kept.push(points[points.length - 1]);
  return kept;
}

/** Chaikin yumuşatması: dik dönüş ~2 m yarıçaplı kavise döner (iç kenar kendini kesmez). Uçlar sabit. */
function smooth(points: LocalPoint[], rounds = 2): LocalPoint[] {
  let line = points;
  for (let round = 0; round < rounds && line.length > 2; round += 1) {
    const next: LocalPoint[] = [line[0]];
    for (let i = 0; i + 1 < line.length; i += 1) {
      const a = line[i];
      const b = line[i + 1];
      if (i > 0) next.push({ e: a.e * 0.75 + b.e * 0.25, n: a.n * 0.75 + b.n * 0.25, u: 0 });
      if (i + 2 < line.length) next.push({ e: a.e * 0.25 + b.e * 0.75, n: a.n * 0.25 + b.n * 0.75, u: 0 });
    }
    next.push(line[line.length - 1]);
    line = next;
  }
  return line;
}

/** Okun ana hatları (yerde, sol ve sağ kenar + uç), istenen yükseklik ve kenar payıyla. */
function outline(center: LocalPoint[], headBearing: number, up: number, grow: number, scale: number) {
  const left: LocalPoint[] = [];
  const right: LocalPoint[] = [];
  center.forEach((point, index) => {
    const before = center[Math.max(0, index - 1)];
    const after = center[Math.min(center.length - 1, index + 1)];
    const bearing = index === center.length - 1 ? headBearing : bearingOf(before, after);
    // Kuyrukta kenar payı geriye de taşar (beyaz çerçeve kuyruğu da sarsın).
    const back = index === 0 ? -grow : 0;
    left.push(offset(point, bearing, back, -(BODY_WIDTH * scale / 2 + grow), up));
    right.push(offset(point, bearing, back, BODY_WIDTH * scale / 2 + grow, up));
  });
  const base = center[center.length - 1];
  const head = {
    left: offset(base, headBearing, -grow * 0.6, -(HEAD_WIDTH * scale / 2 + grow * 1.6), up),
    right: offset(base, headBearing, -grow * 0.6, HEAD_WIDTH * scale / 2 + grow * 1.6, up),
    tip: offset(base, headBearing, HEAD_LENGTH * scale + grow * 1.9, 0, up),
  };
  return { left, right, head };
}

/** Kameraya dönük yüz açık, yana bakan koyu. */
function shade(normalBearing: number, toward: number) {
  return WALLS[Math.round(Math.max(0, Math.cos(normalBearing - toward)) * 5)];
}

/**
 * Rota üstündeki ok. `center`: gövdenin yer düzlemindeki orta çizgisi (yakından uzağa, ≥ 2 nokta, ~1 m aralık);
 * uç, son noktadan `headBearing` yönünde uzar. `lift`: ok yerden ne kadar yüksekte; `scale`: genişlik/uç ölçeği.
 */
export function arrowTriangles(project: Project, rawCenter: LocalPoint[], headBearing: number, prefix: string, lift = LIFT, scale = 1): ArTriangle[] {
  if (rawCenter.length < 2) return [];
  const center = smooth(straighten(rawCenter));
  const bottom = lift;
  const top = lift + THICKNESS * scale;
  const out: ArTriangle[] = [];
  const walls: Array<ArTriangle & { depth: number }> = [];

  function tri(list: ArTriangle[], key: string, p: LocalPoint, q: LocalPoint, r: LocalPoint, color: string) {
    const a = project(p);
    const b = project(q);
    const c = project(r);
    if (a && b && c) list.push(color === SHADOW ? { key, a, b, c, color, soft: true } : { key, a, b, c, color });
  }
  function quad(list: ArTriangle[], key: string, p: LocalPoint, q: LocalPoint, r: LocalPoint, s: LocalPoint, color: string) {
    tri(list, key + 'a', p, q, r, color);
    tri(list, key + 'b', p, r, s, color);
  }
  function face(key: string, shape: ReturnType<typeof outline>, color: string) {
    for (let i = 0; i + 1 < shape.left.length; i += 1) quad(out, key + i, shape.left[i], shape.right[i], shape.right[i + 1], shape.left[i + 1], color);
    tri(out, key + 'h', shape.head.left, shape.head.tip, shape.head.right, color);
  }
  // Duvar: üst kenar p→q, alt kenar aynı noktalar `bottom` yükseklikte; dışa bakan yüzü p→q yönünün solu.
  function wall(key: string, p: LocalPoint, q: LocalPoint) {
    const normal = bearingOf(p, q) - Math.PI / 2;
    const toCamera = { e: -(p.e + q.e) / 2, n: -(p.n + q.n) / 2 };
    if (Math.sin(normal) * toCamera.e + Math.cos(normal) * toCamera.n <= 0) return;
    const list: ArTriangle[] = [];
    quad(list, key, p, q, { ...q, u: bottom }, { ...p, u: bottom }, shade(normal, Math.atan2(toCamera.e, toCamera.n)));
    for (const item of list) walls.push({ ...item, depth: (item.a.z + item.b.z + item.c.z) / 3 });
  }

  const lid = outline(center, headBearing, top, 0, scale);
  face(prefix + 's', outline(center, headBearing, 0, 0.05, scale), SHADOW);
  for (let i = 0; i + 1 < lid.left.length; i += 1) {
    wall(prefix + 'wl' + i, lid.left[i], lid.left[i + 1]);
    wall(prefix + 'wr' + i, lid.right[i + 1], lid.right[i]);
  }
  const last = lid.left.length - 1;
  wall(prefix + 'wt', lid.right[0], lid.left[0]);
  wall(prefix + 'whl', lid.head.left, lid.head.tip);
  wall(prefix + 'whr', lid.head.tip, lid.head.right);
  wall(prefix + 'wbl', lid.left[last], lid.head.left);
  wall(prefix + 'wbr', lid.head.right, lid.right[last]);
  walls.sort((x, y) => y.depth - x.depth);
  for (const { key, a, b, c, color } of walls) out.push({ key, a, b, c, color });
  face(prefix + 'r', outline(center, headBearing, top, RIM * scale, scale), RIM_COLOR);
  face(prefix + 't', lid, ARROW_TOP);
  return out;
}

/* ── Sahne ── */

/** Önde giden okun önünde durduğu mesafe (m). */
const LEAD_AHEAD = 5;
/** Dönüş oku bu mesafeden itibaren köşede görünür. */
const TURN_VISIBLE = 45;
/** Bu kadar kala önde giden ok çekilir, köşedeki ok öne çıkar. */
const TURN_TAKEOVER = 14;
/** Köşeye bu kadar kala ok yeni sokağa geçer. */
const TURN_PASS = 4;
/** Varış işareti bu mesafeden itibaren. */
const ARRIVAL_VISIBLE = 90;
const DOT_GAP = 2;
const DOT_RADIUS = 0.16;

export type ArDot = { key: number; x: number; y: number; w: number; h: number; angle: number; phase: number; fade: number };
export type ArMarker = { x: number; y: number; size: number; footX: number; footY: number; pole: number; poleAngle: number; shadow: number };
export type ArScene = {
  dots: ArDot[]; lead: ArTriangle[]; turn: ArTriangle[]; compass: ArTriangle[];
  turnSign?: ArMarker; arrival?: ArMarker;
  /** Gidilecek yer kadrajda mı; değilse `compass` oku ve kenar oku gösterilir. */
  inView: boolean;
  /** Kameranın baktığı yerden gidilecek yere dönüş (derece; eksi sol, artı sağ). */
  turnAngle: number;
};

export type SceneInput = {
  model: NavModel; along: number; turnAlong?: number; finalLeg: boolean; pose: ArPose; width: number; height: number;
  /** Önceki çizimde kadrajda mıydı (sınırda gidip gelmesin). */
  wasInView?: boolean;
  /** Rotadan ayrı: gerçek konumdan rotaya dönülecek nokta gösterilir. */
  back?: { from: GeoPoint; to: GeoPoint };
};

function span(a: ScreenPoint, b: ScreenPoint) {
  return { dx: b.x - a.x, dy: b.y - a.y, length: Math.hypot(b.x - a.x, b.y - a.y) };
}

/** Havada süzülen işaret (yerde gölgesi ve direği olan): dönüş tabelası, varış bayrağı. */
function marker(camera: ReturnType<typeof arProjector>, ground: LocalPoint, lift: number, min: number, max: number): ArMarker | undefined {
  const top = camera.project({ ...ground, u: lift });
  const foot = camera.project(ground);
  if (!top || !foot) return undefined;
  const pole = span(top, foot);
  return {
    x: top.x, y: top.y, size: Math.round(Math.max(min, Math.min(max, camera.focal * 0.95 / top.z))),
    footX: foot.x, footY: foot.y, shadow: Math.max(14, Math.min(120, camera.focal * 0.78 / foot.z)),
    pole: pole.length, poleAngle: Math.atan2(pole.dy, pole.dx) / RAD - 90,
  };
}

/**
 * Ok yere yatık dururken telefon dik tutulunca neredeyse yandan görünür (ince bir çizgi). Uzaktaki kısımlar biraz
 * kaldırılır: ok kameraya doğru eğilmiş bir rampa gibi yüzünü gösterir. Yerdeki gölge (u = 0) yerinde kalır.
 */
function tilted(project: Project, from: LocalPoint, slope: number, cap: number): Project {
  const ref = Math.hypot(from.e, from.n);
  return (point) => project(point.u > 0.01
    ? { ...point, u: point.u + Math.min(cap, slope * Math.max(0, Math.hypot(point.e, point.n) - ref)) }
    : point);
}

/** Kadraj dışındaki yönü gösteren ok: telefon ne kadar eğik tutulursa tutulsun ekranda aynı yerde durur, yalnız döner. */
function compassArrow(heading: number, toward: number, height: number) {
  // Yaklaşık 27° yukarıdan görünür: göz hizasından ince bir çizgi gibi kalıyor, ileri mi geri mi gösterdiği anlaşılmıyordu.
  const camera = arProjector({ heading, elevation: -24 }, height);
  const lowered: Project = (point) => camera.project({ ...point, u: point.u - 1.25 });
  const bearing = toward * RAD;
  const at = (forward: number) => offset({ e: Math.sin(heading * RAD) * 4, n: Math.cos(heading * RAD) * 4, u: 0 }, bearing, forward, 0);
  return arrowTriangles(lowered, [at(-0.9), at(0.05)], bearing, 'c', 0.55, 0.62);
}

export type ArEdge = { side: 'left' | 'right'; behind: boolean };

/** Yol iyice yandaysa ekranın kenarında dönülecek taraf. Önceki karar sınırlarda korunur: tam arkadayken sağ/sol gidip gelmez. */
export function arEdge(scene: Pick<ArScene, 'inView' | 'turnAngle'>, previous?: ArEdge): ArEdge | undefined {
  const away = Math.abs(scene.turnAngle);
  if (scene.inView || away < (previous ? 40 : 50)) return undefined;
  const side = previous && away > 150 ? previous.side : scene.turnAngle < 0 ? 'left' : 'right';
  const behind = away > (previous?.behind ? 125 : 140);
  return previous && previous.side === side && previous.behind === behind ? previous : { side, behind };
}

/** Bir karenin bütün çizimi: rota noktaları kullanıcının çevresinde metreye çevrilir, kameraya izdüşürülür. */
export function buildScene({ model, along: walked, turnAlong, finalLeg, pose, width, height, wasInView, back }: SceneInput): ArScene {
  if (back) {
    const toward = distanceMeters(back.from, back.to) < 1 ? pose.heading : bearingBetween(back.from, back.to);
    return { dots: [], lead: [], turn: [], compass: compassArrow(pose.heading, toward, height), inView: false, turnAngle: headingDifference(toward, pose.heading) };
  }
  const camera = arProjector(pose, height);
  // Köşeye gelince kullanıcı köşede sayılır (GPS payı zaten daha büyük): ok yeni sokağın ortasında, tam önünde durur.
  // Gerçek 2–4 m'lik fark korununca telefonu yeni sokağa çeviren kişinin oku ekranın kenarında kalıyordu.
  const along = turnAlong !== undefined && turnAlong - walked <= TURN_PASS ? turnAlong : walked;
  const origin = pointAlong(model, along);
  const local = (distance: number) => toLocal(origin, pointAlong(model, distance));
  // Yolun o noktadaki yönü: köşe noktasında ok birden dönmesin diye biraz geriden biraz ileriye bakılır.
  const bearingAt = (distance: number) => bearingOf(local(distance - 1.5), local(distance + 2));
  const toTurn = turnAlong !== undefined ? turnAlong - along : undefined;
  const toEnd = model.total - along;

  // Bakılacak yer: düz yolda 8 m ilerisi, dönüşe yaklaşınca köşenin kendisi, köşede yeni sokak. Hep 8 m ilerisine
  // bakılınca köşeye 6 m kala yeni sokağın içi kadraj dışında sayılıyor, dönüş oku tam gerektiği anda siliniyordu.
  const cornering = toTurn !== undefined && toTurn > TURN_PASS && toTurn <= TURN_TAKEOVER;
  const aim = cornering ? turnAlong! : along + 8;
  const place = local(aim);
  const toward = Math.hypot(place.e, place.n) < 1.5 ? bearingAt(along) : Math.atan2(place.e, place.n);
  const turnAngle = headingDifference(toward / RAD, pose.heading);
  const probe = camera.project(place);
  const roll = (pose.roll ?? 0) * RAD;
  const margin = wasInView ? 45 : 10;
  const inView = Boolean(probe
    && Math.abs(probe.x * Math.cos(roll) - probe.y * Math.sin(roll)) < width / 2 + margin
    && Math.abs(probe.x * Math.sin(roll) + probe.y * Math.cos(roll)) < height / 2 + margin);

  const arrival = finalLeg && toEnd < ARRIVAL_VISIBLE && toEnd > 1.5 ? marker(camera, local(model.total), 2.4, 60, 120) : undefined;
  if (!inView) return { dots: [], lead: [], turn: [], arrival, compass: compassArrow(pose.heading, toward / RAD, height), inView, turnAngle };

  // 1) Önde giden ok.
  let leadAt: number | undefined = cornering ? undefined : along + LEAD_AHEAD;
  if (leadAt !== undefined && leadAt > model.total - 1.5) leadAt = toEnd > 7 ? model.total - 2 : undefined;
  let lead: ArTriangle[] = [];
  if (leadAt !== undefined) {
    const bearing = bearingAt(leadAt);
    const base = local(leadAt);
    const tail = offset(base, bearing, -0.9, 0);
    lead = arrowTriangles(tilted(camera.project, tail, 0.5, 1.1), [tail, base], bearing, 'l', 0.3, 0.85);
  }

  // 2) Köşedeki dönüş oku: kavşaktan 3 m önce başlar, köşeyi kıvrılarak döner, yeni sokakta ucu ileri bakar.
  const turnShown = toTurn !== undefined && toTurn > TURN_PASS && toTurn < TURN_VISIBLE;
  let turn: ArTriangle[] = [];
  let turnSign: ArMarker | undefined;
  if (turnShown) {
    const center = [-3, -1.5, 0, 1.3, 2.4].map((k) => local(turnAlong! + k));
    turn = arrowTriangles(tilted(camera.project, center[0], 0.3, 1), center, bearingOf(local(turnAlong! + 1.2), local(turnAlong! + 2.8)), 't', 0.3, 1);
    turnSign = marker(camera, local(turnAlong!), 2.6, 58, 112);
  }

  // 3) Yerde noktalar: rotanın 2 m'lik katlarında (yere sabit), okların altında kalanlar çizilmez, uzaklaştıkça solar.
  const dots: ArDot[] = [];
  const dotEnd = Math.min(model.total - 0.5, along + 36, turnAlong !== undefined ? turnAlong + 10 : Infinity);
  for (let d = Math.ceil((along + 3) / DOT_GAP) * DOT_GAP; d < dotEnd; d += DOT_GAP) {
    if (leadAt !== undefined && d > leadAt - 1.5 && d < leadAt + 2.1) continue;
    if (turnShown && d > turnAlong! - 3.6 && d < turnAlong! + 4.6) continue;
    const center = local(d);
    const bearing = bearingAt(d);
    const middle = camera.project(center);
    const front = camera.project(offset(center, bearing, DOT_RADIUS, 0));
    const rear = camera.project(offset(center, bearing, -DOT_RADIUS, 0));
    const left = camera.project(offset(center, bearing, 0, -DOT_RADIUS));
    const right = camera.project(offset(center, bearing, 0, DOT_RADIUS));
    if (!middle || !front || !rear || !left || !right) continue;
    const across = span(left, right);
    const depth = span(rear, front);
    if (across.length < 2 || across.length > width) continue;
    // Elipsin kısa ekseni: derinlik vektörünün, genişlik vektörüne dik bileşeni.
    const h = Math.max(1.5, Math.abs(depth.dx * -across.dy + depth.dy * across.dx) / across.length);
    dots.push({ key: Math.round(d), x: middle.x, y: middle.y, w: across.length, h, angle: Math.atan2(across.dy, across.dx) / RAD,
      phase: Math.round(d / DOT_GAP) % 4, fade: Math.max(0.25, Math.min(1, 1.15 - (d - along) / 36)) });
  }
  return { dots, lead, turn, turnSign, arrival, compass: [], inView, turnAngle };
}
