/*
 * Uygulama içindeki Plus kartlarının sıklığı (components/plus/vitrin/PlusSpot.tsx). Saf işlevler: scripts/test-plus-tools.mjs dener.
 */
export type SpotRest = { until: number; times: number };
export type SpotRests = Record<string, SpotRest | undefined>;
const DAY = 86_400_000;
const REST_DAYS = 21, MAX_TIMES = 3;

/** Kapatılan kart dinleniyor mu; üç kez kapatıldıysa hep dinlenir. */
export const resting = (rest: SpotRest | undefined, now = Date.now()) => Boolean(rest && (rest.times >= MAX_TIMES || rest.until > now));
export const nextRest = (rest: SpotRest | undefined, now = Date.now()): SpotRest => ({ until: now + REST_DAYS * DAY, times: (rest?.times ?? 0) + 1 });

export type StoryId = 'plan' | 'garage' | 'night' | 'cover';
const order: readonly StoryId[] = ['plan', 'garage', 'night', 'cover'];
/** Keşfet'teki resimli kart her hafta değişir. */
export const storyOf = (now = Date.now()): StoryId => order[Math.floor(now / (7 * DAY)) % order.length];

/** Üyelik ekranının sahneleri. Karta dokunan kişi ekranı o konunun sahnesinde açar. */
export type SceneId = 'plan' | 'garage' | 'map' | 'road';
let start: SceneId | undefined;
export const startAt = (scene?: SceneId) => { start = scene; };
export const takeStart = () => { const scene = start; start = undefined; return scene; };
