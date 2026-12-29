import { storeEnabled, subscriber } from './journeyStore.js';

/*
 * ORVIAN PLUS (29 Aralık 2026): mavi tik, reklamsız kullanım ve kalkan sınırlar.
 * - Üyelik yalnız RevenueCat'in sunucu cevabından yazılır (`plus_members.until`); uygulamanın "aldım" demesi yetmez.
 *   `gift`: hesaba elle verilen süre (ekip, deneme). İkisinden hangisi uzunsa o geçerlidir.
 * - Mağaza bağlı değilken (JOURNEY_STORE=1 ve REVENUECAT_V1_SECRET yoksa) ücretsiz hesaba sınır uygulanmaz:
 *   satın alınamayan bir şeyin sınırı olmaz (App Store 2.1 ve 3.1.1).
 * - Deneme ortamı (sandbox) alımları sayılır: TestFlight ve App Store incelemesi yalnız orada alabilir.
 */
/** Ücretsiz hesabın sınırları (uygulamadaki karşılığı: src/data/plus.ts). */
export const FREE_ASKS = 5;
export const FREE_VOICE_MS = 60_000;

/** `users u` satırına eklenen sütun: Plus'ın bittiği an ya da null. */
export const PLUS = '(SELECT max(until, gift) FROM plus_members WHERE member = u.id) AS plus';
export const plusOf = (row) => (Number(row?.plus) > Date.now() ? { plus: true } : {});
/** Bu hesaba ücretsiz sınırlar uygulanır mı. `me`: `authenticate` satırı. */
export const freeTier = (env, me) => storeEnabled(env) && !(Number(me?.plus) > Date.now());

/** RevenueCat'in bildirdiği bitiş anı (ödeme gecikirse mağazanın tanıdığı ek süreyle); üyelik yoksa ya da iade edildiyse 0. */
export function paidUntil(info, now) {
  const entitlement = info?.entitlements?.veyora_plus;
  const proof = info?.subscriptions?.[entitlement?.product_identifier];
  if (!entitlement || !proof || proof.refunded_at) return 0;
  const ends = Math.max(Date.parse(entitlement.expires_date) || 0, Date.parse(entitlement.grace_period_expires_date) || 0);
  return ends > now ? ends : 0;
}

/** Üyeliği mağazaya sorup yazar. Mağaza cevap vermezse kayıtlı bilgi kalır. Dönen: Plus şu an açık mı. */
export async function syncPlus(env, id, now) {
  const info = await subscriber(env, id).catch(() => undefined);
  if (info) {
    await env.DB.prepare('INSERT INTO plus_members (member, until) VALUES (?1, ?2) ON CONFLICT(member) DO UPDATE SET until = excluded.until')
      .bind(id, paidUntil(info, now)).run();
  }
  const row = await env.DB.prepare('SELECT max(until, gift) AS plus FROM plus_members WHERE member = ?1').bind(id).first();
  return Number(row?.plus) > now;
}

/**
 * RevenueCat bildirimi (yenileme, iptal, iade): POST /v1/plus/webhook. Gövdedeki bilgiye güvenilmez, yalnız hangi
 * hesabın yeniden sorulacağını söyler. `Authorization` başlığı REVENUECAT_WEBHOOK sırrıyla aynı olmalı.
 */
export async function plusHook(request, env, { json, fail, sha256, now }) {
  const secret = env.REVENUECAT_WEBHOOK;
  if (typeof secret !== 'string' || secret.length < 16 || !storeEnabled(env)) return fail(404, 'İçerik bulunamadı.');
  if (await sha256(request.headers.get('Authorization') ?? '') !== await sha256(secret)) return fail(401, 'Oturum geçersiz');
  const event = (await request.json().catch(() => null))?.event;
  const aliases = [event?.app_user_id, event?.original_app_user_id, event?.aliases, event?.transferred_from, event?.transferred_to].flat()
    .filter((alias) => typeof alias === 'string' && alias.length < 80);
  const wanted = [...new Set(aliases)].slice(0, 12);
  if (!wanted.length) return json({ ok: true });
  const { results } = await env.DB.prepare(`SELECT DISTINCT member FROM journey_customers WHERE alias IN (${wanted.map(() => '?').join(',')})`).bind(...wanted).all();
  for (const { member } of results) await syncPlus(env, member, now);
  return json({ ok: true, updated: results.length });
}
