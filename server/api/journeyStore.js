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
    redirect: 'error',
    signal: AbortSignal.timeout(7000),
  });
  if (!response.ok) return;
  return (await response.json()).subscriber;
}
export function plusExpiry(info, now) {
  const entitlement = info?.entitlements?.veyora_plus;
  const proof = info?.subscriptions?.[entitlement?.product_identifier];
  if (!entitlement || !proof || proof.is_sandbox !== false || proof.refunded_at) return 0;
  const expires = Math.min(Date.parse(entitlement.expires_date), Date.parse(proof.expires_date));
  return expires > now ? Math.min(expires, now + 300000) : 0;
}
export function hasRoute(info, cardId) {
  return (
    info?.non_subscriptions?.['orvian_route_' + cardId]?.some(
      (p) => p.is_sandbox === false && !p.refunded_at && p.id != null,
    ) ?? false
  );
}
