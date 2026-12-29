/*
 * ANLAR VİDEOLARI (25 Aralık 2026): parçalı yükleme ve akış.
 *
 * Saklama: journey_media, parça başına 360.000 bayt (base64 metin 480.000 karakter). BLOB kullanılmaz: D1 BLOB'u sayı
 * dizisi olarak döndürüyor, çözmesi çok işlemci harcıyor. Eski kayıtlar da aynı parça boyundadır, onlar da akar.
 *
 * Yükleme (ham ikili gövde; eskiden bütün video tek JSON içinde base64 gidiyordu, %33 fazla veri):
 *   GET    /v1/journey/video           → { max, part, seconds, left }  (bu uç yoksa istemci eski /upload yolunu kullanır)
 *   POST   /v1/journey/video           { size, duration, width, height } → { id }   gizli kayıt
 *   PUT    /v1/journey/video/:id/:n    n. parça (part bayt; sonuncusu kalan kadar). Aynı parça yeniden gönderilebilir.
 *   PUT    /v1/journey/video/:id/poster  kapak (JPEG, en çok 90 KB); GET /v1/clips/:id?…&p=1
 *   POST   /v1/journey/video/:id       { title, city, detail } → yayınla (bütün parçalar geldiyse)
 *   DELETE /v1/journey/cards/:id       vazgeç
 *
 * Akış: GET /v1/clips/:id?e=<bitiş>&s=<imza>  Oynatıcı yetki başlığı ekleyemediği için adres kısa ömürlü ve imzalıdır
 *   (cards listesi verir). Range desteklenir. `&w=1` (web oynatıcısı ve parça parça indirme): ucu açık istekte en çok
 *   bir yükleme parçası döner; istek kısa sürer, oynatıcı devamını kendisi ister.
 */
const PART = 360_000, STEP = 3, CHUNK = PART * STEP;
export const MAX_VIDEO = 24_000_000, MAX_SECONDS = 90;
/** Yüklemesi süren kayıt: `reports` bu değerdeyken hiçbir listede görünmez. */
export const UPLOADING = 1_000_000;
const STORE_LIMIT = 300_000_000, DAILY = 10, WINDOW = 6 * 3_600_000;
/** Kapak, videonun parçalarından önce durur (journey_media.part). */
const POSTER = -1, MAX_POSTER = 90_000;

const toText = (bytes) => {
  if (bytes.toBase64) return bytes.toBase64();
  let out = '';
  for (let at = 0; at < bytes.length; at += 24_576) out += btoa(String.fromCharCode(...bytes.subarray(at, at + 24_576)));
  return out;
};
const toBytes = (value) => (Uint8Array.fromBase64 ? Uint8Array.fromBase64(value) : Uint8Array.from(atob(value), (char) => char.charCodeAt(0)));

const keys = new Map();
async function sign(env, expires) {
  if (!env.SALT) return '';
  let key = keys.get(env.SALT);
  if (!key) {
    key = await crypto.subtle.importKey('raw', new TextEncoder().encode('orvian-clip:' + env.SALT), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
    keys.set(env.SALT, key);
  }
  const mac = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(String(expires))));
  return Array.from(mac.subarray(0, 16), (value) => value.toString(16).padStart(2, '0')).join('');
}

/** Listedeki videoların akış adresi eki. Altı saat aynı kalır: tekrar izlenen video telefonun önbelleğinden gelir. */
export async function clipQuery(env, now) {
  const expires = (Math.floor(now / WINDOW) + 2) * WINDOW;
  const signature = await sign(env, expires);
  return signature ? '?e=' + expires + '&s=' + signature : '';
}

/** Kayıttaki toplam bayt; eski kayıtlarda son parçadan hesaplanır. */
async function sizeOf(db, id, payload) {
  if (Number.isSafeInteger(payload?.size)) return payload.size;
  const last = await db.prepare('SELECT part, length(data) AS chars, substr(data, -2) AS tail FROM journey_media WHERE card = ?1 ORDER BY part DESC LIMIT 1').bind(id).first();
  if (!last) return 0;
  return last.part * PART + (last.chars / 4) * 3 - (last.tail === '==' ? 2 : last.tail.endsWith('=') ? 1 : 0);
}

export async function clipRoute(request, env, ctx, { id, query, now, fail }) {
  const expires = Number(query.get('e'));
  if (!Number.isSafeInteger(expires) || expires < now || expires > now + 3 * WINDOW || !env.SALT || query.get('s') !== await sign(env, expires)) return fail(403, 'Bağlantının süresi doldu.');
  const card = await env.DB.prepare(`SELECT payload FROM journey_cards c WHERE id = ?1 AND kind = 'video' AND reports < 3
    AND NOT EXISTS (SELECT 1 FROM suspended_accounts WHERE member = c.owner)`).bind(id).first();
  if (!card) return fail(404, 'İçerik bulunamadı.');
  if (query.get('p') === '1') {
    const poster = await env.DB.prepare('SELECT data FROM journey_media WHERE card = ?1 AND part = ?2').bind(id, POSTER).first();
    if (!poster) return fail(404, 'İçerik bulunamadı.');
    return new Response(toBytes(poster.data), { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, max-age=21600, immutable', 'X-Content-Type-Options': 'nosniff' } });
  }
  const payload = JSON.parse(card.payload);
  const total = await sizeOf(env.DB, id, payload);
  if (!total) return fail(404, 'İçerik bulunamadı.');
  const asked = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('Range') ?? '');
  let from = 0, to = total - 1;
  if (asked && (asked[1] || asked[2])) {
    if (asked[1]) {
      from = Number(asked[1]);
      if (asked[2]) to = Math.min(to, Number(asked[2]));
      // Ucu açık istek: parça sınırında biten kısa yanıt.
      else if (query.get('w') === '1') to = Math.min(to, (Math.floor(from / CHUNK) + 1) * CHUNK - 1);
    } else from = Math.max(0, total - Number(asked[2]));
  }
  const headers = {
    'Content-Type': ['video/webm', 'video/quicktime'].includes(payload.mime) ? payload.mime : 'video/mp4',
    'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=21600, immutable', 'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; sandbox", 'Access-Control-Allow-Origin': '*',
    'Access-Control-Expose-Headers': 'Content-Range', 'Content-Length': String(to - from + 1),
  };
  if (from > to || from >= total) return new Response(null, { status: 416, headers: { 'Content-Range': 'bytes */' + total, 'Cache-Control': 'no-store' } });
  const ranged = Boolean(asked && (asked[1] || asked[2]));
  if (ranged) headers['Content-Range'] = 'bytes ' + from + '-' + to + '/' + total;
  const status = ranged ? 206 : 200;
  if (request.method === 'HEAD') return new Response(null, { status, headers });

  /** İstenen aralığın sıradaki dilimleri: tek sorguda en çok üç parça okunur. */
  async function* slices() {
    for (let part = Math.floor(from / PART), last = Math.floor(to / PART); part <= last; part += STEP) {
      const { results } = await env.DB.prepare('SELECT part, data FROM journey_media WHERE card = ?1 AND part BETWEEN ?2 AND ?3 ORDER BY part')
        .bind(id, part, Math.min(last, part + STEP - 1)).all();
      if (results.length !== Math.min(last, part + STEP - 1) - part + 1) throw new Error('eksik parça');
      for (const row of results) {
        const start = row.part * PART;
        yield toBytes(row.data).subarray(Math.max(0, from - start), Math.max(0, to + 1 - start));
      }
    }
  }
  if (to - from < CHUNK) {
    const body = new Uint8Array(to - from + 1);
    let at = 0;
    for await (const slice of slices()) { body.set(slice, at); at += slice.length; }
    return new Response(body, { status, headers });
  }
  // Uzun aralık: oynatıcı okudukça gönderilir; oynatıcı bağlantıyı keserse kalan parçalar hiç okunmaz.
  const { readable, writable } = typeof FixedLengthStream === 'undefined' ? new TransformStream() : new FixedLengthStream(to - from + 1);
  const writer = writable.getWriter();
  ctx?.waitUntil((async () => {
    try {
      for await (const slice of slices()) await writer.write(slice);
      await writer.close();
    } catch (error) {
      await writer.abort(error).catch(() => undefined);
    }
  })());
  return new Response(readable, { status, headers });
}

const cleanText = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const measure = (value, max) => (Number.isFinite(value) && value > 0 && value <= max ? Math.round(value) : undefined);

/** /v1/journey/video … (oturum açık). */
export async function videoUpload(request, env, { me, segments, method, now }, { fail, json, limited, readBody, newId, offensive = () => false }) {
  const db = env.DB, [, , , item, number] = segments;
  const used = async () => (await db.prepare("SELECT COALESCE(SUM(COALESCE(json_extract(payload, '$.size'), 3000000)), 0) AS total FROM journey_cards WHERE kind = 'video'").first())?.total ?? 0;
  if (method === 'GET' && !item) {
    const row = await db.prepare('SELECT count FROM rate WHERE key = ?1').bind('journey-upload:' + me.id + ':' + Math.floor(now / 86_400_000)).first();
    return json({ max: MAX_VIDEO, part: CHUNK, seconds: MAX_SECONDS, left: Math.max(0, DAILY - (row?.count ?? 0)) });
  }
  if (method === 'POST' && !item) {
    const body = await readBody(request, 2_000).catch(() => null);
    if (!Number.isSafeInteger(body?.size) || body.size < 1_000) return fail(400, 'Bilgileri kontrol et.');
    if (body.size > MAX_VIDEO || body.duration > (MAX_SECONDS + 2) * 1_000) return fail(413, 'Video çok uzun. En fazla ' + MAX_SECONDS + ' saniye.');
    if (await used() + body.size > (Number(env.VIDEO_STORE_LIMIT) || STORE_LIMIT)) return fail(507, 'Video alanı şu an dolu. Daha sonra tekrar dene.');
    if (await limited(env, 'journey-upload', me.id, DAILY, 86_400_000)) return fail(429, 'Günlük video sınırı doldu.');
    const id = newId();
    const payload = { mime: 'video/mp4', size: body.size, duration: measure(body.duration, 120_000), width: measure(body.width, 8_192), height: measure(body.height, 8_192) };
    await db.prepare("INSERT INTO journey_cards(id,owner,kind,city,title,detail,payload,price,approved,created,reports) VALUES(?1,?2,'video','','','',?3,0,0,?4,?5)")
      .bind(id, me.id, JSON.stringify(payload), now, UPLOADING).run();
    return json({ id, part: CHUNK });
  }
  if (!item || (method !== 'PUT' && method !== 'POST')) return fail(404, 'Bilinmeyen işlem.');
  const card = await db.prepare("SELECT payload FROM journey_cards WHERE id = ?1 AND owner = ?2 AND kind = 'video' AND reports = ?3").bind(item, me.id, UPLOADING).first();
  if (!card) return fail(404, 'İçerik bulunamadı.');
  const { size } = JSON.parse(card.payload), chunks = Math.ceil(size / CHUNK);
  if (method === 'PUT' && number === 'poster') {
    if (await limited(env, 'video-part', me.id, 120, 60_000)) return fail(429, 'Biraz bekleyip tekrar dene.');
    if (Number(request.headers.get('Content-Length')) > MAX_POSTER) return fail(413, 'Bilgileri kontrol et.');
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.length > MAX_POSTER) return fail(413, 'Bilgileri kontrol et.');
    if (bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes[2] !== 0xff) return fail(400, 'Bilgileri kontrol et.');
    await db.batch([
      db.prepare('INSERT OR REPLACE INTO journey_media(card,part,data) VALUES(?1,?2,?3)').bind(item, POSTER, toText(bytes)),
      db.prepare("UPDATE journey_cards SET payload = json_set(payload, '$.poster', 1) WHERE id = ?1").bind(item),
    ]);
    return json({ ok: true });
  }
  if (method === 'PUT') {
    const index = Number(number);
    if (!Number.isSafeInteger(index) || index < 0 || index >= chunks) return fail(400, 'Bilgileri kontrol et.');
    if (await limited(env, 'video-part', me.id, 120, 60_000)) return fail(429, 'Biraz bekleyip tekrar dene.');
    const expected = Math.min(CHUNK, size - index * CHUNK), announced = Number(request.headers.get('Content-Length'));
    if (Number.isFinite(announced) && announced > expected) return fail(413, 'Bilgileri kontrol et.');
    const bytes = new Uint8Array(await request.arrayBuffer());
    if (bytes.length !== expected) return fail(400, 'Parça eksik geldi.');
    if (!index && String.fromCharCode(...bytes.subarray(4, 8)) !== 'ftyp') return fail(415, 'Bu video biçimi desteklenmiyor.');
    const writes = [];
    for (let at = 0; at < bytes.length; at += PART) {
      writes.push(db.prepare('INSERT OR REPLACE INTO journey_media(card,part,data) VALUES(?1,?2,?3)').bind(item, index * STEP + at / PART, toText(bytes.subarray(at, at + PART))));
    }
    await db.batch(writes);
    return json({ ok: true });
  }
  const body = await readBody(request, 8_000).catch(() => null);
  const title = cleanText(body?.title, 100);
  if (!title) return fail(400, 'Bilgileri kontrol et.');
  if (offensive(title) || offensive(cleanText(body.detail, 400))) return fail(400, 'Paylaşımda uygunsuz bir ifade var.');
  const parts = await db.prepare('SELECT count(*) AS n FROM journey_media WHERE card = ?1 AND part >= 0').bind(item).first();
  if (parts?.n !== Math.ceil(size / PART)) return fail(409, 'Video tamamlanmadı.');
  await db.prepare('UPDATE journey_cards SET title = ?2, city = ?3, detail = ?4, approved = 1, reports = 0, created = ?5 WHERE id = ?1')
    .bind(item, title, cleanText(body.city, 100), cleanText(body.detail, 400), now).run();
  return json({ id: item });
}

/** Yarım kalan yüklemeler (yarım saatte bir çalışan temizlik). */
export const clearUploads = (env, now) => env.DB.prepare("DELETE FROM journey_cards WHERE kind = 'video' AND reports = ?1 AND created < ?2").bind(UPLOADING, now - 3_600_000).run();
