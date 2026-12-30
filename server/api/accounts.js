import { faceOf, PLUS } from './plus.js';
import { dropStory } from './stories.js';
import { dayOf } from './sponsors.js';

/*
 * YÖNETİCİ VE İŞLETME HESAPLARI (30 Aralık 2026)
 *  - account_roles: ekipten birine uygulamanın içinden denetim yetkisi. Yetkiyi YALNIZ yönetim konsolu verir ve alır;
 *    'mod' herkese açık içeriği inceler, 'admin' ayrıca işletme başvurularını onaylar ve hesap askıya alır.
 *    Özel mesaj, hediye Plus, reklam ve yetki işleri burada YOK: hepsi konsolda kalır. Her işlem moderation_log'a yazılır.
 *  - business_accounts: işletme profili. Onaylanınca profilde rozet, iletişim düğmeleri ve sayılar açılır.
 *    Sayılar sponsor_stats'ta `biz:<hesap>` hedefiyle tutulur: gün, olay ve adet; kimin baktığı yazılmaz.
 */
export const ROLES = ['mod', 'admin'];
/** Adın yanındaki hesap işareti: onaylı hesap, influencer. Yalnız konsoldan verilir (moderation.js set-mark). */
export const MARKS = ['verified', 'creator'];
export const BUSINESS_KINDS = ['food', 'cafe', 'hotel', 'shop', 'tour', 'guide', 'rental', 'other'];
const DAYS = 30;
const PUBLIC_KINDS = ['post', 'photo', 'comment', 'reply', 'group', 'event', 'user'];

/**
 * Bir içerik ya da hesap üzerindeki denetim işlemi; konsol (moderation.js) ve uygulamadaki yöneticiler aynı kuralı kullanır.
 * Dönen: { ops } (toplu yazılacak satırlar) ya da { error, status }.
 */
export async function moderate(db, { action, kind, id, note, now }) {
  const stmt = (sql, ...values) => db.prepare(sql).bind(...values);
  const ops = [], target = kind + ':' + id;
  if (kind === 'user' && (action === 'ban' || action === 'unban')) {
    if (!await stmt('SELECT id FROM users WHERE id=?', id).first()) return { error: 'Kullanıcı bulunamadı', status: 404 };
    if (action === 'ban') {
      if (!note) return { error: 'Gerekçe gerekli', status: 400 };
      ops.push(stmt('INSERT OR REPLACE INTO suspended_accounts VALUES(?,?,?)', id, note, now), stmt('DELETE FROM push_tokens WHERE user=?', id));
    } else ops.push(stmt('DELETE FROM suspended_accounts WHERE member=?', id));
    return { ops };
  }
  if (action !== 'dismiss' && action !== 'delete') return { error: 'İşlem geçersiz', status: 400 };
  if (action === 'dismiss') {
    if (kind === 'post' || kind === 'photo') ops.push(stmt('UPDATE ' + (kind === 'post' ? 'posts' : 'place_photos') + ' SET flags=0 WHERE id=?', id));
    // Geri alınmış mesajın inceleme için saklanan kopyası, inceleme bitince silinir.
    if (kind === 'message') ops.push(stmt('UPDATE direct_message_unsent SET kept=NULL WHERE message_id=?', id),
      ...['photos', 'voices'].map((part) => stmt('DELETE FROM direct_message_' + part + ' WHERE message_id=? AND message_id IN (SELECT message_id FROM direct_message_unsent)', id)));
  } else {
    if (kind === 'user') return { error: 'Hesap silinemez', status: 400 };
    if (kind === 'comment') ops.push(
      stmt('DELETE FROM comment_likes WHERE comment IN (SELECT id FROM comments WHERE id=? OR parent=?)', id, id),
      stmt("DELETE FROM flags WHERE target IN (SELECT 'comment:'||id FROM comments WHERE parent=?)", id),
      stmt('DELETE FROM comments WHERE id=? OR parent=?', id, id));
    else if (kind === 'message') ops.push(stmt('DELETE FROM direct_messages WHERE id=?', id));
    else if (kind === 'reply') ops.push(stmt('DELETE FROM journey_replies WHERE id=?', id));
    else if (kind === 'event') ops.push(stmt('DELETE FROM group_events WHERE id=?', id));
    // Hazır gruplar panelden silinmez.
    else if (kind === 'group') ops.push(stmt('DELETE FROM travel_groups WHERE id=? AND official=0', id));
    else if (kind !== 'ai') {
      const table = kind === 'post' ? 'posts' : 'place_photos';
      const item = await stmt('SELECT media FROM ' + table + ' WHERE id=?', id).first();
      if (!item) return { error: 'İçerik artık mevcut değil', status: 404 };
      if (kind === 'post') ops.push(stmt('DELETE FROM likes WHERE post=?', id),
        stmt('DELETE FROM comment_likes WHERE comment IN (SELECT id FROM comments WHERE post=?)', id),
        stmt("DELETE FROM flags WHERE target IN (SELECT 'comment:'||id FROM comments WHERE post=?)", id),
        stmt('DELETE FROM comments WHERE post=?', id), ...dropStory(db, id));
      ops.push(stmt('DELETE FROM ' + table + ' WHERE id=?', id));
      if (item.media) {
        ops.push(...dropMedia(db, item.media));
      }
    }
  }
  ops.push(stmt('DELETE FROM flags WHERE target=?', target));
  return { ops };
}

/** Hiçbir yerde kullanılmayan görseli siler; kullanıldığı satır aynı toplu işlemde önce silinmeli. */
function dropMedia(db, id) {
  const orphan = ' WHERE id=?1' + [['posts', 'media'], ['place_photos', 'media'], ['users', 'avatar'], ['backup_photos', 'media'], ['business_logos', 'media']]
    .map(([table, column]) => ` AND NOT EXISTS(SELECT 1 FROM ${table} WHERE ${column}=?1)`).join('');
  return ['media_parts', 'media'].map((table) => db.prepare('DELETE FROM ' + table + orphan).bind(id));
}

const LOGO = '(SELECT media FROM business_logos WHERE member=b.member) AS logo';
const viewOf = (row, origin) => ({ logo: row.logo ? origin + '/m/' + row.logo : null, name: row.name, kind: row.kind, about: row.about ?? null, phone: row.phone ?? null, url: row.url ?? null, address: row.address ?? null,
  hours: row.hours ?? null, point: Number.isFinite(row.lat) && Number.isFinite(row.lon) ? { latitude: row.lat, longitude: row.lon } : null });

/** Profilde herkesin gördüğü işletme kartı; yalnız onaylıysa. */
export async function businessOf(db, id, origin) {
  const row = await db.prepare(`SELECT b.*,${LOGO} FROM business_accounts b WHERE b.member=?1 AND b.status='approved'`).bind(id).first();
  return row ? viewOf(row, origin) : undefined;
}
export const roleOf = async (db, id) => (await db.prepare('SELECT role FROM account_roles WHERE member=?1').bind(id).first())?.role;

/** Onay ya da ret; konsol ve uygulamadaki yöneticiler kullanır. Dönen: işletme satırı ya da null. */
export async function reviewBusiness(db, { member, approve, note, now, log }) {
  const row = await db.prepare('SELECT * FROM business_accounts WHERE member=?1').bind(member).first();
  if (!row) return null;
  await db.batch([db.prepare('UPDATE business_accounts SET status=?1,note=?2,reviewed_at=?3 WHERE member=?4').bind(approve ? 'approved' : 'rejected', approve ? null : note || null, now, member),
    log('user:' + member, (approve ? row.name : [row.name, note].filter(Boolean).join(' · ')).slice(0, 240), approve ? 'approve-business' : 'reject-business')]);
  return row;
}

/** Son 30 günün sayıları ve bir önceki 30 günün toplamı (karşılaştırma için). */
async function statsOf(db, target, now) {
  const first = dayOf(now) - DAYS + 1;
  const { results } = await db.prepare('SELECT day,event,n FROM sponsor_stats WHERE target=?1 AND day>=?2').bind(target, first - DAYS).all();
  const out = {};
  for (const { day, event, n } of results) {
    const item = out[event] ??= { days: Array(DAYS).fill(0), total: 0, before: 0 };
    if (day >= first) { if (item.days[day - first] !== undefined) item.days[day - first] = n; item.total += n; } else item.before += n;
  }
  return out;
}

const httpsUrl = (value) => {
  const text = String(value ?? '').trim();
  if (!text) return null;
  try {
    const u = new URL(/^[a-z]+:/i.test(text) ? text : 'https://' + text);
    return u.protocol === 'https:' && !u.username && !u.password && /\.[a-z]{2,}$/i.test(u.hostname) && u.href.length <= 300 ? u.href : undefined;
  } catch { return undefined; }
};

/** GET /v1/business/me · PUT /v1/business · DELETE /v1/business */
export async function businessRoute(request, env, { me, path, method, now, origin }, { json, fail, limited, readBody, cleanText, offensive }) {
  const db = env.DB;
  const mine = await db.prepare(`SELECT b.*,${LOGO} FROM business_accounts b WHERE b.member=?1`).bind(me.id).first();
  if (path === '/v1/business/me' && method === 'GET') {
    if (!mine) return json({ business: null });
    const place = mine.place && await db.prepare(`SELECT p.id,p.name,p.ends_at,coalesce(x.tier,1) tier FROM sponsored_places p LEFT JOIN sponsor_extras x ON x.id=p.id WHERE p.id=?1`).bind(mine.place).first();
    return json({ business: { ...viewOf(mine, origin), status: mine.status, note: mine.status === 'rejected' ? mine.note ?? null : null },
      ...(mine.status === 'approved' ? { days: DAYS, stats: await statsOf(db, 'biz:' + me.id, now) } : {}),
      // Haritadaki sponsorlu yeri bu hesaba bağlandıysa onun raporu da burada görünür.
      ...(place ? { place: { name: place.name, tier: place.tier, endsAt: place.ends_at || null, stats: await statsOf(db, 'place:' + place.id, now) } } : {}) });
  }
  if (path !== '/v1/business') return undefined;
  if (method === 'DELETE') {
    await db.batch([db.prepare('DELETE FROM business_accounts WHERE member=?1').bind(me.id), db.prepare("DELETE FROM sponsor_stats WHERE target='biz:'||?1").bind(me.id),
      db.prepare('DELETE FROM business_logos WHERE member=?1').bind(me.id), ...(mine?.logo ? dropMedia(db, mine.logo) : [])]);
    return json({ ok: true });
  }
  if (method !== 'PUT') return undefined;
  if (await limited(env, 'business', me.id, 12, 3_600_000)) return fail(429, 'Çok fazla deneme. Biraz sonra tekrar dene.');
  const body = await readBody(request).catch(() => null);
  const name = cleanText(body?.name, 60), about = cleanText(body?.about, 300) || null, phone = cleanText(body?.phone, 24) || null;
  const address = cleanText(body?.address, 140) || null, hours = cleanText(body?.hours, 80) || null, link = httpsUrl(body?.url);
  const lat = Number(body?.latitude), lon = Number(body?.longitude), placed = body?.latitude != null && body?.longitude != null;
  if (!name || name.length < 2) return fail(400, 'İşletmenin adını yaz.');
  if (!BUSINESS_KINDS.includes(body.kind)) return fail(400, 'İşletmenin türünü seç.');
  if (phone && (!/^\+?[0-9 ()-]{7,24}$/.test(phone) || phone.replace(/\D/g, '').length < 7)) return fail(400, 'Telefon numarasını kontrol et.');
  if (link === undefined) return fail(400, 'Web adresini kontrol et.');
  if (placed && !(lat >= 35.7 && lat <= 42.3 && lon >= 25.5 && lon <= 45)) return fail(400, 'Konum Türkiye içinde olmalı.');
  if (!phone && !link && !placed) return fail(400, 'Telefon, web adresi ya da konumdan en az birini ekle.');
  if ([name, about, address, hours].some((text) => text && offensive(text))) return fail(400, 'Bu metin yayın kurallarına uymuyor.');
  // Logo: gönderilmediyse (eski uygulama) olduğu gibi kalır, null kaldırır; yalnız kişinin kendi yüklediği görsel olabilir.
  const before = mine?.logo ?? null, logo = body.logo === undefined ? before : body.logo ? String(body.logo).replace(/^.*\/m\//, '') : null;
  if (logo && logo !== before && !await db.prepare('SELECT 1 FROM media WHERE id=?1 AND owner=?2').bind(logo, me.id).first()) return fail(400, 'Fotoğraf bulunamadı.');
  // Onaylı işletme yalnız adını, türünü ya da logosunu değiştirince yeniden incelenir; telefon, saat ve adres hemen yayına girer.
  const status = mine?.status === 'approved' && mine.name === name && mine.kind === body.kind && (!logo || logo === before) ? 'approved' : 'pending';
  await db.batch([db.prepare(`INSERT INTO business_accounts(member,name,kind,about,phone,url,address,hours,lat,lon,status,created_at,updated_at) VALUES(?1,?2,?3,?4,?5,?6,?7,?8,?9,?10,?11,?12,?12)
    ON CONFLICT(member) DO UPDATE SET name=?2,kind=?3,about=?4,phone=?5,url=?6,address=?7,hours=?8,lat=?9,lon=?10,status=?11,note=NULL,updated_at=?12`)
    .bind(me.id, name, body.kind, about, phone, link, address, hours, placed ? lat : null, placed ? lon : null, status, now),
    ...(logo === before ? [] : [logo ? db.prepare('INSERT INTO business_logos(member,media) VALUES(?1,?2) ON CONFLICT(member) DO UPDATE SET media=?2').bind(me.id, logo)
      : db.prepare('DELETE FROM business_logos WHERE member=?1').bind(me.id), ...(before ? dropMedia(db, before) : [])])]);
  return json({ business: { ...viewOf({ logo, name, kind: body.kind, about, phone, url: link, address, hours, lat: placed ? lat : undefined, lon: placed ? lon : undefined }, origin), status, note: null } }, mine ? 200 : 201);
}

const FLAGS = `SELECT f.target, json_group_array(DISTINCT f.reason) AS reasons, count(*) AS reports, max(f.created_at) AS created_at,
  coalesce(p.title,ph.name,tg.name,ge.title) AS title, coalesce(p.text,c.text,jr.text,tg.about,ge.text,CASE WHEN f.target LIKE 'user:%' THEN u.bio END) AS text,
  coalesce(p.media,ph.media,CASE WHEN f.target LIKE 'user:%' THEN coalesce((SELECT l.media FROM business_logos l JOIN business_accounts b ON b.member=l.member WHERE l.member=u.id AND b.status='approved'),u.avatar) END) AS media, u.id AS member,u.name,u.handle,u.avatar,${PLUS},s.reason AS banned
  FROM flags f LEFT JOIN posts p ON p.id=substr(f.target,6) AND f.target LIKE 'post:%'
  LEFT JOIN comments c ON c.id=substr(f.target,9) AND f.target LIKE 'comment:%'
  LEFT JOIN place_photos ph ON ph.id=substr(f.target,7) AND f.target LIKE 'photo:%'
  LEFT JOIN journey_replies jr ON jr.id=substr(f.target,7) AND f.target LIKE 'reply:%'
  LEFT JOIN travel_groups tg ON tg.id=substr(f.target,7) AND f.target LIKE 'group:%'
  LEFT JOIN group_events ge ON ge.id=substr(f.target,7) AND f.target LIKE 'event:%'
  LEFT JOIN users u ON u.id=coalesce(p.author,c.author,ph.owner,jr.member,tg.owner,ge.author,CASE WHEN f.target LIKE 'user:%' THEN substr(f.target,6) END)
  LEFT JOIN suspended_accounts s ON s.member=u.id
  WHERE substr(f.target,1,instr(f.target,':')-1) IN (${PUBLIC_KINDS.map((kind) => `'${kind}'`).join(',')})
  GROUP BY f.target ORDER BY reports DESC, created_at DESC LIMIT 30 OFFSET ?1`;

/**
 * Uygulamadaki yönetim ekranı. Yetkisi olmayana uç "yokmuş" gibi cevap verir (404).
 * GET /v1/staff · GET /v1/staff/flags · POST /v1/staff/act · GET|POST /v1/staff/business · GET /v1/staff/users · GET /v1/staff/log
 */
export async function staffRoute(request, env, ctx, { me, segments, method, url, now, origin }, { json, fail, limited, readBody, cleanText, fold, mediaUrl, notifyUser }) {
  const db = env.DB, role = await roleOf(db, me.id), page = segments[2] ?? '', admin = role === 'admin';
  if (!role) return fail(404, 'İçerik bulunamadı.');
  if (await limited(env, 'staff', me.id, 400, 3_600_000)) return fail(429, 'Çok fazla istek.');
  const stmt = (sql, ...values) => db.prepare(sql).bind(...values);
  const log = (target, note, action) => stmt('INSERT INTO moderation_log(operator,action,target,note,created_at) VALUES(?,?,?,?,?)', 'user:' + me.id, action, target, note ?? '', now);
  const offset = Math.max(0, Math.min(100_000, Number.parseInt(url.searchParams.get('offset'), 10) || 0));
  const person = (row) => row.member ? { id: row.member, name: row.name, handle: row.handle, avatar: mediaUrl(origin, faceOf(row)) } : null;
  if (method === 'GET' && !page) {
    const week = now - 7 * 86_400_000;
    const counts = await stmt(`SELECT (SELECT count(DISTINCT target) FROM flags WHERE target NOT LIKE 'message:%' AND target NOT LIKE 'ai:%' AND target NOT LIKE 'journey:%') flags,
      (SELECT count(DISTINCT target) FROM flags WHERE target LIKE 'message:%') messages,(SELECT count(*) FROM business_accounts WHERE status='pending') business,
      (SELECT count(*) FROM users) users,(SELECT count(*) FROM users WHERE created_at>=?1) users_week,(SELECT count(*) FROM users WHERE seen_at>=?2) active,
      (SELECT count(*) FROM posts WHERE created_at>=?1) posts_week,(SELECT count(*) FROM suspended_accounts) suspended,(SELECT count(*) FROM business_accounts WHERE status='approved') businesses`, week, now - 86_400_000).first();
    return json({ role, counts: admin ? counts : { flags: counts.flags, messages: counts.messages } });
  }
  if (method === 'GET' && page === 'flags') {
    const { results } = await stmt(FLAGS, offset).all();
    return json({ rows: results.map((row) => ({ target: row.target, reasons: JSON.parse(row.reasons || '[]').filter(Boolean).slice(0, 6), reports: row.reports, createdAt: row.created_at,
      title: row.title ?? null, text: row.text ?? null, photo: mediaUrl(origin, row.media), person: person(row), banned: Boolean(row.banned) })), more: results.length === 30 });
  }
  if (method === 'GET' && page === 'log') {
    const { results } = await stmt(`SELECT l.seq,l.action,l.target,l.created_at,u.name FROM moderation_log l LEFT JOIN users u ON 'user:'||u.id=l.operator
      ${admin ? "WHERE l.operator LIKE 'user:%'" : 'WHERE l.operator=?2'} ORDER BY l.seq DESC LIMIT 40 OFFSET ?1`, ...(admin ? [offset] : [offset, 'user:' + me.id])).all();
    return json({ rows: results.map((row) => ({ id: row.seq, action: row.action, target: row.target, createdAt: row.created_at, by: row.name ?? null })) });
  }
  if (method === 'POST' && page === 'act') {
    const body = await readBody(request).catch(() => null), target = String(body?.target ?? ''), note = cleanText(body?.note, 240) || '';
    const [kind, id] = target.split(':');
    if (!PUBLIC_KINDS.includes(kind) || !/^[a-zA-Z0-9]{1,40}$/.test(id ?? '')) return fail(400, 'Hedef geçersiz');
    if (['ban', 'unban'].includes(body.action)) {
      if (!admin) return fail(403, 'Bu işlem için yönetici yetkisi gerekir.');
      if (kind !== 'user') return fail(400, 'Hedef geçersiz');
      if (id === me.id || await roleOf(db, id)) return fail(403, 'Ekipten birinin hesabı buradan kapatılamaz.');
    }
    const result = await moderate(db, { action: body.action, kind, id, note, now });
    if (result.error) return fail(result.status, result.error);
    await db.batch([...result.ops, log(target, note, body.action)]);
    return json({ ok: true });
  }
  if (!admin) return fail(404, 'İçerik bulunamadı.');
  if (page === 'business' && method === 'GET') {
    const { results } = await stmt(`SELECT b.*,${LOGO},u.name AS person,u.handle,u.avatar,u.created_at AS joined FROM business_accounts b JOIN users u ON u.id=b.member
      WHERE b.status=?2 ORDER BY b.updated_at LIMIT 30 OFFSET ?1`, offset, url.searchParams.get('status') === 'approved' ? 'approved' : 'pending').all();
    return json({ rows: results.map((row) => ({ ...viewOf(row, origin), status: row.status, updatedAt: row.updated_at, person: person({ member: row.member, name: row.person, handle: row.handle, avatar: row.avatar }) })), more: results.length === 30 });
  }
  if (page === 'business' && method === 'POST') {
    const body = await readBody(request).catch(() => null), member = String(body?.member ?? ''), approve = body?.approve === true, note = cleanText(body?.note, 160) || '';
    if (member === me.id) return fail(403, 'Kendi işletmeni sen onaylayamazsın.');
    if (!approve && !note) return fail(400, 'Neden onaylanmadığını yaz.');
    const row = await reviewBusiness(db, { member, approve, note, now, log });
    if (!row) return fail(404, 'Başvuru bulunamadı.');
    await notifyBusiness(env, ctx, notifyUser, row, approve);
    return json({ ok: true });
  }
  if (page === 'users' && method === 'GET') {
    const q = cleanText(url.searchParams.get('q'), 60) || '';
    if (q.length < 2) return json({ rows: [] });
    const { results } = await stmt(`SELECT u.id AS member,u.name,u.handle,u.avatar,${PLUS},u.created_at,s.reason AS banned,r.role FROM users u LEFT JOIN suspended_accounts s ON s.member=u.id
      LEFT JOIN account_roles r ON r.member=u.id WHERE instr(u.search,?1)>0 OR u.handle=?1 ORDER BY u.seen_at DESC LIMIT 25`, fold(q).replace(/^@/, '')).all();
    return json({ rows: results.map((row) => ({ person: person(row), joined: row.created_at, banned: row.banned ?? null, role: row.role ?? null })) });
  }
  return fail(404, 'İçerik bulunamadı.');
}

export const notifyBusiness = (env, ctx, notifyUser, row, approve) => notifyUser(env, ctx, { to: row.member, kind: approve ? 'businessOk' : 'businessNo', vars: { name: row.name }, data: { type: 'business' } });
