/*
 * SALLAMA (27 Aralık 2026): telefonu iki üç kez sertçe sallamak "Orvian'a sor"u açar (components/ShakeToAsk).
 * Yerçekimi süzülür; kısa aralıklarla birbirine TERS yönde gelen güçlü itmeler sayılır. Yürüyüş ve yol sarsıntısı zayıf,
 * koşu ve telefonu masaya bırakmak tek yönlüdür; hiçbiri sayılmaz (scripts/test-shake.mjs).
 */
/** İvmeölçer aralığı (ms). */
export const SHAKE_SAMPLE_MS = 70;
/** Güçlü itme (g, yerçekimi çıkarılmış). */
const STRONG = 1.45;
/** Ters yöndeki iki itmenin arası en çok bu kadar (ms). */
const GAP_MS = 340;
const TURNS = 4;
const WINDOW_MS = 1_100;
/** Açıldıktan sonra yeniden dinlemeden önce bekleme. */
const REST_MS = 2_500;

export function createShakeDetector() {
  let gravity: [number, number, number] | undefined;
  let last: { x: number; y: number; z: number; at: number } | undefined;
  let turns: number[] = [];
  let restUntil = 0;
  /** Yeni ölçüm (g); sallama tamamlandıysa true. */
  return (x: number, y: number, z: number, now: number) => {
    if (!gravity) { gravity = [x, y, z]; return false; }
    gravity = [gravity[0] * 0.85 + x * 0.15, gravity[1] * 0.85 + y * 0.15, gravity[2] * 0.85 + z * 0.15];
    const push = { x: x - gravity[0], y: y - gravity[1], z: z - gravity[2], at: now };
    const force = Math.hypot(push.x, push.y, push.z);
    if (force < STRONG || now < restUntil) return false;
    if (last && now - last.at <= GAP_MS) {
      // Yön belirgin biçimde ters mi? (kosinüs < -0,3)
      const cosine = (push.x * last.x + push.y * last.y + push.z * last.z) / (force * Math.hypot(last.x, last.y, last.z));
      if (cosine < -0.3) turns.push(now);
    } else if (last) turns = [];
    last = push;
    turns = turns.filter((at) => now - at <= WINDOW_MS);
    if (turns.length < TURNS) return false;
    turns = [];
    last = undefined;
    restUntil = now + REST_MS;
    return true;
  };
}

/*
 * İKİ KEZ SALLAMA (28 Aralık 2026): navigasyonda açık/koyu temayı değiştirir (useDoubleShake). Bir sallama = gidiş + dönüş,
 * yani iki sallamada art arda ters yönde DÖRT itme olur. Araçta yanlışlıkla açılmasın diye şunlar sayılmaz: çukurun sönen
 * titreşimi (itmeler giderek zayıflar), tutucunun ve bozuk yolun hızlı titremesi (dört itme 0,25 sn'den kısa sürer), koşunun
 * aksak ritmi (itmelerin arası bir uzun bir kısa) ve kesintisiz sarsıntı (sallama durgun telefonla başlar).
 * Bir hareket tek değişim: yeniden dinlemek için telefonun 0,6 sn durması gerekir.
 */
export const DOUBLE_SHAKE_SAMPLE_MS = 30;
/** Dört itmenin en az üçü bu kadar güçlü olmalı (g); hareketin başı ya da sonu daha yumuşak olabilir. */
const SWING = 1.5;
const SOFT_SWING = 0.85;
/** Bunun altı "durgun" sayılır; itmenin süresi de bu eşiğin üstünde ölçülür. */
const STILL = 0.6;
const SWING_GAP_MS = [45, 330] as const;
const SPAN_MS = 250;
/** Elin ritmi düzenlidir: itmelerin arası birbirinin en çok bu kadar katı. */
const RHYTHM = 2.2;
/** Hareket, telefon en az bu kadar durduktan sonra başlamalı ve bu sürede tamamlanmalı. */
const CALM_MS = 180;
const GESTURE_MS = 1_500;
const SETTLE_MS = 600;

type Swing = { x: number; y: number; z: number; force: number; at: number; from: number; counted: boolean };

export function createDoubleShakeDetector() {
  let gravity: [number, number, number] | undefined;
  let push: Swing | undefined;
  let swings: Swing[] = [];
  let resting = false;
  let movedAt = -SETTLE_MS;
  let startedAt = 0;
  /** Yeni ölçüm (g); ikinci sallama tamamlandıysa true. */
  return (x: number, y: number, z: number, now: number) => {
    if (!gravity) { gravity = [x, y, z]; return false; }
    gravity = [gravity[0] * 0.935 + x * 0.065, gravity[1] * 0.935 + y * 0.065, gravity[2] * 0.935 + z * 0.065];
    const a = x - gravity[0], b = y - gravity[1], c = z - gravity[2], force = Math.hypot(a, b, c);
    if (resting) {
      if (force >= STILL) movedAt = now;
      else if (now - movedAt >= SETTLE_MS) resting = false;
      return false;
    }
    if (force < STILL) { push = undefined; return false; }
    if (now - movedAt >= CALM_MS) startedAt = now;
    movedAt = now;
    if (push && a * push.x + b * push.y + c * push.z > 0) {
      if (force > push.force) { push.x = a; push.y = b; push.z = c; push.force = force; push.at = now; }
    } else push = { x: a, y: b, z: c, force, at: now, from: now, counted: false };
    if (!push.counted) {
      if (push.force < SOFT_SWING || (push.force < SWING && now - push.from < DOUBLE_SHAKE_SAMPLE_MS * 0.8)) return false;
      // Yeni itme: öncekinin tersi yönde ve hemen ardından mı geldi?
      const last = swings.at(-1);
      const gap = last ? push.at - last.at : 0;
      const against = last && (push.x * last.x + push.y * last.y + push.z * last.z) / (push.force * last.force) < -0.5
        && gap >= SWING_GAP_MS[0] && gap <= SWING_GAP_MS[1];
      push.counted = true;
      swings = against ? [...swings.slice(-3), push] : [push];
    }
    if (swings.length < 4 || now - startedAt > GESTURE_MS || push.at - swings[0].at < SPAN_MS) return false;
    const gaps = swings.slice(1).map((swing, index) => swing.at - swings[index].at);
    if (Math.max(...gaps) > RHYTHM * Math.min(...gaps)) return false;
    const strong = swings.filter((swing) => swing.force >= SWING).length;
    if (strong < 3 || push.force < 0.45 * Math.max(...swings.map((swing) => swing.force))) return false;
    push = undefined;
    swings = [];
    resting = true;
    return true;
  };
}
