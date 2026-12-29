/*
 * ARKADAŞLARIN ZİYARETLERİ VE İL KAPIŞMASI (30 Aralık 2026).
 * - Yalnız kendi isteğiyle açan paylaşır (`visit_shares` satırı = açık rıza). Kapatınca satır hemen silinir.
 * - Karşılıklıdır: paylaşmayan, arkadaşlarınınkini de görmez. Yalnız kabul edilmiş arkadaşlar görür.
 * - Saklanan: il plakaları ve herkese açık yerlerin kimliği ile ziyaretin YALNIZ AYI (202612). Gün, saat ve konum
 *   noktası yazılmaz; kişinin elle bıraktığı yerler (ev, raptiye) uygulamadan hiç gönderilmez, burada da reddedilir.
 *
 *   GET    /v1/visits?known=<damga>  → { mine, sharing, stamp, friends? }   `friends` yalnız damga değiştiyse gelir
 *   PUT    /v1/visits  { plates, places: [[kimlik, ay]], start? }           `start` olmadan yalnız açık paylaşımı günceller
 *   DELETE /v1/visits
 */
const MAX_PLACES = 800;
// Yalnız Orvian'ın herkeste aynı olan yer kimlikleri (veri seti, OpenStreetMap, UNESCO, elle seçilenler). Kişinin kendi eklediği
// yerin kimliğinde hep sayı vardır, bu kalıba girmez.
const PLACE = /^(?:wd-Q\d{1,12}|(?:osm|food)-(?:node|way|relation)-\d{1,14}|otm-[A-Z]?\d{1,14}|gn-\d{1,12}|unesco-\d{1,6}(?::\d{1,3})?|tr-[a-z0-9-]{1,48}|[a-z]+(?:-[a-z]+)*)$/;

export function cleanVisits(body, now) {
  if (!body || typeof body !== 'object' || !Array.isArray(body.plates) || !Array.isArray(body.places)) return null;
  const plates = [...new Set(body.plates.slice(0, 200))].filter((plate) => Number.isInteger(plate) && plate >= 1 && plate <= 81).sort((a, b) => a - b);
  const date = new Date(now + 14 * 3_600_000);
  const newest = date.getUTCFullYear() * 100 + date.getUTCMonth() + 1;
  const seen = new Map();
  for (const row of body.places.slice(0, 4000)) {
    if (!Array.isArray(row) || seen.size >= MAX_PLACES) continue;
    const [id, month] = row;
    if (typeof id !== 'string' || id.length > 60 || !PLACE.test(id) || seen.has(id)) continue;
    // Ayı bilinmeyen (eski) ziyaret 0 ile durur: uygulama "burayı gezdi" yazar.
    const real = Number.isInteger(month) && month >= 200001 && month <= newest && month % 100 >= 1 && month % 100 <= 12;
    seen.set(id, real ? month : 0);
  }
  return { plates, places: [...seen] };
}

export async function visitRoute(request, env, { me, method, url, now }, { json, fail, limited, readBody }) {
  const db = env.DB;
  if (method === 'GET') {
    const { results } = await db.prepare(`SELECT s.member, s.plates, s.places, s.updated_at FROM visit_shares s
      WHERE s.member = ?1 OR (s.member IN (SELECT CASE WHEN a = ?1 THEN b ELSE a END FROM friendships WHERE (a = ?1 OR b = ?1) AND status = 'accepted')
        AND NOT EXISTS (SELECT 1 FROM suspended_accounts x WHERE x.member = s.member))
      ORDER BY s.updated_at DESC LIMIT 201`).bind(me.id).all();
    const mine = results.some((row) => row.member === me.id);
    const friends = results.filter((row) => row.member !== me.id);
    if (!mine) return json({ mine: false, sharing: friends.length, stamp: '' });
    // Damga: kim paylaşıyor ve en son ne zaman değiştirdi. Aynıysa liste yeniden gönderilmez.
    const stamp = friends.length + '.' + friends.reduce((sum, row) => (sum * 31 + row.updated_at + row.member.charCodeAt(0) * 7 + row.member.charCodeAt(row.member.length - 1)) % 9007199254, 7).toString(36);
    if (url.searchParams.get('known') === stamp) return json({ mine: true, sharing: friends.length, stamp });
    return json({ mine: true, sharing: friends.length, stamp,
      friends: friends.map((row) => ({ id: row.member, plates: JSON.parse(row.plates), places: JSON.parse(row.places) })) });
  }
  if (method === 'PUT') {
    if (await limited(env, 'visits', me.id, 60, 3_600_000)) return fail(429, 'Çok fazla deneme. Biraz sonra tekrar dene.');
    const body = await readBody(request).catch(() => null);
    const clean = cleanVisits(body, now);
    if (!clean) return fail(400, 'Ziyaretler okunamadı.');
    const values = [me.id, JSON.stringify(clean.plates), JSON.stringify(clean.places), now];
    if (body.start === true) {
      await db.prepare(`INSERT INTO visit_shares (member, plates, places, updated_at) VALUES (?1, ?2, ?3, ?4)
        ON CONFLICT(member) DO UPDATE SET plates = excluded.plates, places = excluded.places, updated_at = excluded.updated_at`).bind(...values).run();
      return json({ mine: true });
    }
    // Başka telefonda kapatıldıysa gecikmiş bir güncelleme paylaşımı yeniden açmaz.
    const row = await db.prepare('UPDATE visit_shares SET plates = ?2, places = ?3, updated_at = ?4 WHERE member = ?1 RETURNING member').bind(...values).first();
    return json({ mine: Boolean(row) });
  }
  if (method === 'DELETE') {
    await db.prepare('DELETE FROM visit_shares WHERE member = ?1').bind(me.id).run();
    return json({ mine: false });
  }
  return fail(405, 'İçerik bulunamadı.');
}
