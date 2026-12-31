import { storeEnabled, subscriber } from './journeyStore.js';

/*
 * ORVIAN PLUS (29 Aralık 2026): Plus rozeti, reklamsız kullanım ve kalkan sınırlar.
 * - Üyelik yalnız RevenueCat'in sunucu cevabından yazılır (`plus_members.until`); uygulamanın "aldım" demesi yetmez.
 *   `gift`: hesaba elle verilen süre (ekip, deneme). İkisinden hangisi uzunsa o geçerlidir.
 * - Mağaza bağlı değilken (JOURNEY_STORE=1 ve REVENUECAT_V1_SECRET yoksa) ücretsiz hesaba sınır uygulanmaz:
 *   satın alınamayan bir şeyin sınırı olmaz (App Store 2.1 ve 3.1.1).
 * - Deneme ortamı (sandbox) alımları sayılır: TestFlight ve App Store incelemesi yalnız orada alabilir.
 */
/** Ücretsiz hesabın sınırları (uygulamadaki karşılığı: src/data/plus.ts). */
export const FREE_ASKS = 10;
export const FREE_VOICE_MS = 60_000;

/** `users u` satırına eklenen sütunlar: Plus'ın bittiği an, onaylı işletmenin türü ve logosu (accounts.js), hesap işareti (moderation.js set-mark); yoksa null. */
export const PLUS = "(SELECT max(until, gift) FROM plus_members WHERE member = u.id) AS plus, (SELECT kind FROM business_accounts WHERE member = u.id AND status = 'approved') AS biz, (SELECT l.media FROM business_logos l JOIN business_accounts b ON b.member = l.member WHERE l.member = u.id AND b.status = 'approved') AS logo, (SELECT kind FROM user_marks WHERE member = u.id) AS mark";
/** Kişinin herkese görünen resmi: onaylı işletmede logosu, yoksa profil fotoğrafı. */
export const faceOf = (row) => row.logo ?? row.avatar;
export const plusOf = (row) => ({ ...(Number(row?.plus) > Date.now() ? { plus: true } : {}), ...(row?.biz ? { biz: row.biz } : {}), ...(row?.mark ? { mark: row.mark } : {}) });
const WEEK = 7 * 86_400_000;
/** 1 Ocak 1970 perşembeydi: hafta Türkiye saatiyle pazartesi 00.00'da başlasın (uygulamadaki sayaç da öyle). */
const MONDAY = 3 * 86_400_000 + 3 * 3_600_000;
/** Ücretsiz hesabın haftalık soru hakkından düşer; hak dolduysa reddeden cevabı verir, dolmadıysa null. */
export async function askQuota(env, member, json, now = Date.now()) {
  const week = Math.floor((now + MONDAY) / WEEK);
  const row = await env.DB.prepare('INSERT INTO rate (key, count, until) VALUES (?1, 1, ?2) ON CONFLICT(key) DO UPDATE SET count = count + 1 RETURNING count')
    .bind('ai-free:' + member + ':h' + week, (week + 1) * WEEK - MONDAY).first();
  return (row?.count ?? 0) > FREE_ASKS ? json({ error: 'Bu haftaki ücretsiz soru hakkın doldu.', plus: true }, 429) : null;
}

/**
 * Üyelik bu telefonda satın alınabiliyor mu: uygulama, mağaza gerçekten plan verdiğinde `X-Orvian-Limits` başlığını yollar.
 * Android'de ya da Apple fiyatları daha vermemişken başlık gelmez: alınamayanın sınırı da olmaz.
 */
export const canBuyOn = (headers) => headers.get('X-Orvian-Limits') === '1';
/** Bu hesaba ücretsiz sınırlar uygulanır mı. `me`: `authenticate` satırı (`noStore`: istek satışın olmadığı telefondan). */
export const freeTier = (env, me) => storeEnabled(env) && !me?.noStore && !(Number(me?.plus) > Date.now());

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
  const info = await subscriber(env, id).catch((error) => { console.error('RevenueCat sorulamadı', error?.name, error?.message); });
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

const GIFT_DAYS = 7;
const DAY = 86_400_000;
/** Aynı kişi 90 günde bir hediye alabilir: üyelik hediyelerle sürüp gitmesin. */
const GIFT_PAUSE = 90 * DAY;
const monthOf = (now) => new Date(now).toISOString().slice(0, 7);

/**
 * ARKADAŞA HEDİYE (30 Aralık 2026): GET /v1/plus/gift → { left } · POST { to } → { ok, until }
 * Yalnız mağazadan üye olan verebilir (`until`; hediyeyle üye olan başkasına hediye edemez), ayda bir, kabul edilmiş arkadaşa.
 */
export async function giftRoute(request, env, ctx, { me, method, now }, { json, fail, limited, readBody, notifyUser }) {
  const db = env.DB, month = monthOf(now);
  const mine = await db.prepare('SELECT until FROM plus_members WHERE member = ?1').bind(me.id).first();
  const paying = Number(mine?.until) > now;
  const used = await db.prepare('SELECT 1 FROM plus_gifts WHERE giver = ?1 AND month = ?2').bind(me.id, month).first();
  if (method === 'GET') return json({ left: paying && !used ? 1 : 0 });
  if (method !== 'POST') return fail(405, 'Yöntem desteklenmiyor');
  if (await limited(env, 'plus-gift', me.id, 10, 3_600_000)) return fail(429, 'Çok fazla deneme. Biraz sonra tekrar dene.');
  const to = String((await readBody(request).catch(() => null))?.to ?? '');
  if (!paying) return fail(403, 'Hediye göndermek için Orvian Plus üyesi olmalısın.');
  if (used) return fail(409, 'Bu ayki hediyeni gönderdin. Yenisi gelecek ay.');
  const friend = to && to !== me.id && await db.prepare("SELECT 1 FROM friendships WHERE a = ?1 AND b = ?2 AND status = 'accepted'")
    .bind(...[me.id, to].sort()).first();
  if (!friend) return fail(404, 'Yalnız arkadaşlarına hediye gönderebilirsin.');
  const theirs = await db.prepare('SELECT until, gift FROM plus_members WHERE member = ?1').bind(to).first();
  if (Number(theirs?.until) > now) return fail(409, 'Bu arkadaşın zaten Orvian Plus üyesi.');
  if (await db.prepare('SELECT 1 FROM plus_gifts WHERE receiver = ?1 AND created_at > ?2').bind(to, now - GIFT_PAUSE).first()) {
    return fail(409, 'Bu arkadaşın kısa süre önce hediye aldı.');
  }
  // Önce hak düşülür: iki istek aynı anda gelirse ikincisi satırı yazamaz.
  const taken = await db.prepare('INSERT OR IGNORE INTO plus_gifts (giver, month, receiver, created_at) VALUES (?1, ?2, ?3, ?4)').bind(me.id, month, to, now).run();
  if (!taken.meta?.changes) return fail(409, 'Bu ayki hediyeni gönderdin. Yenisi gelecek ay.');
  const until = Math.max(now, Number(theirs?.gift) || 0) + GIFT_DAYS * DAY;
  await db.prepare('INSERT INTO plus_members (member, gift) VALUES (?1, ?2) ON CONFLICT(member) DO UPDATE SET gift = excluded.gift').bind(to, until).run();
  await notifyUser(env, ctx, { to, from: me.id, kind: 'plusGift', vars: { name: me.name, days: GIFT_DAYS }, data: { type: 'plus_gift', userId: me.id } });
  return json({ ok: true, until });
}
