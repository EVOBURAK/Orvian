// Grant digital goods only from server-side evidence, never client prices or flags.
export const storeEnabled = (env) =>
  Boolean(env.JOURNEY_STORE === '1' && env.REVENUECAT_V1_SECRET && env.JOURNEY_TEST !== '1');
export async function customerId(db, id) {
  await db
    .prepare('INSERT OR IGNORE INTO journey_customers(member,alias) VALUES(?,?)')
    .bind(id, crypto.randomUUID())
    .run();
  return (await db.prepare('SELECT alias FROM journey_customers WHERE member=?').bind(id).first()).alias;
}
export async function subscriber(env, id) {
  if (!storeEnabled(env)) return;
  const alias = await customerId(env.DB, id);
  const response = await fetch('https://api.revenuecat.com/v1/subscribers/' + encodeURIComponent(alias), {
    headers: { Authorization: 'Bearer ' + env.REVENUECAT_V1_SECRET, Accept: 'application/json' },
    // Cloudflare `redirect: 'error'` değerini tanımaz: istek hiç gitmeden hata verir. 'manual' da anahtarı başka adrese taşımaz.
    redirect: 'manual',
    signal: AbortSignal.timeout(7000),
  });
  if (!response.ok) {
    // 401/403: anahtar yanlış. Kayda yalnız durum kodu yazılır.
    console.error('RevenueCat cevabı', response.status);
    return;
  }
  return (await response.json()).subscriber;
}
export function hasRoute(info, cardId) {
  return (
    info?.non_subscriptions?.['orvian_route_' + cardId]?.some(
      (p) => p.is_sandbox === false && !p.refunded_at && p.id != null,
    ) ?? false
  );
}
