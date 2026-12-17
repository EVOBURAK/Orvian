/*
 * ORTAK GEZİLER (16 Aralık 2026, 1. aşama): arkadaşlarla birlikte planlanan gezi.
 *
 * Saklama: gezinin bütün planı tek satırda JSON (shared_trips.data) + sürüm numarası. Telefon planın tamamını değil
 * tek tek işlemleri gönderir (durak ekle / taşı / çıkar, gün notu, gezi bilgisi); sunucu işlemleri en güncel plana
 * uygular ve "sürüm hâlâ aynıysa yaz" koşuluyla kaydeder. Araya başka bir yazma girerse yeniden okuyup tekrar uygular,
 * böylece iki kişinin aynı anda yaptığı değişiklik birbirini ezmez.
 *
 * Roller: owner (sahip: üye ekler/çıkarır, geziyi siler), editor (planı düzenler), viewer (yalnız bakar ve oy verir).
 * Erişim: her uçta üyelik denetlenir; üye olmayana gezi yokmuş gibi 404 döner. Üye yalnız sahibin kabul edilmiş
 * arkadaşı olabilir. Duraklar yer bilgisinin küçük bir kopyasını taşır (öbür üyelerin telefonunda o yer olmayabilir);
 * Google içeriği (g- kimlikli yerler) şartlar gereği sunucuya yazılmaz.
 */

export const TRIP_ROLES = ['owner', 'editor', 'viewer'];
const MAX_DAYS = 30;
const MAX_STOPS_PER_DAY = 40;
const MAX_STOPS = 200;
const MAX_MEMBERS = 12;
const MAX_OPS = 500;
const MAX_BODY = 400_000;
const DEFAULT_COLOR = '#1F4FB8';
/** Toplu bildirim: son değişiklikten bu kadar sonra (ve en geç bir sonraki zamanlanmış çalışmada) gönderilir. */
const ACTIVITY_QUIET_MS = 10 * 60_000;

class TripInputError extends Error {}

const plain = (value, max) => typeof value === 'string'
  ? value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').replace(/[ \t]+/g, ' ').trim().slice(0, max)
  : '';
const finite = (value, min, max) => typeof value === 'number' && Number.isFinite(value) && value >= min && value <= max ? value : undefined;
const webUrl = (value, max = 500) => {
  const text = plain(value, max);
  return /^https?:\/\/[^\s/@]+\.[^\s/@]+(?:[/?#][^\s]*)?$/i.test(text) ? text : undefined;
};
const PLACE_ID = /^[A-Za-z0-9:_.\-]{1,120}$/;
// Yer kimlikleri nesne anahtarı olarak kullanılır: "__proto__", "constructor" gibi adlar düz nesnede prototipe düşer
// (17 Aralık 2026: bir üye "__proto__" yerine oy verince gezinin görünümü herkes için 500 veriyordu).
const RESERVED_KEYS = new Set(['__proto__', 'constructor', 'prototype', 'hasOwnProperty', 'toString', 'valueOf', 'isPrototypeOf',
  'propertyIsEnumerable', 'toLocaleString', '__defineGetter__', '__defineSetter__', '__lookupGetter__', '__lookupSetter__']);
const validPlaceId = (id) => typeof id === 'string' && PLACE_ID.test(id) && !RESERVED_KEYS.has(id);
/** Plandaki yerin kopyası (yalnız kendi alanı; prototipten gelen değil). */
export const placeIn = (data, id) => (validPlaceId(id) && Object.hasOwn(data.places, id) ? data.places[id] : undefined);

/** Yerin küçük kopyası: yalnız tanınan alanlar, boyları sınırlı. Google yeri, yerel fotoğraf ve puan alınmaz. */
export function cleanPlace(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = validPlaceId(raw.id) && !raw.id.startsWith('g-') ? raw.id : null;
  const name = plain(raw.name, 120);
  if (!id || !name) return null;
  const place = { id, name };
  for (const [key, max] of [['district', 80], ['region', 80], ['country', 60], ['category', 40], ['kind', 40], ['description', 500],
    ['duration', 40], ['coordinateLabel', 60], ['verificationLabel', 60], ['typeLabel', 40], ['author', 60]]) {
    const value = plain(raw[key], max);
    if (value) place[key] = value;
  }
  if (typeof raw.icon === 'string' && /^[a-z0-9-]{1,40}$/.test(raw.icon)) place.icon = raw.icon;
  if (typeof raw.color === 'string' && /^#[0-9A-Fa-f]{3,8}$/.test(raw.color)) place.color = raw.color;
  for (const key of ['mapX', 'mapY', 'worldX', 'worldY']) {
    const value = finite(raw[key], -1e7, 1e7);
    if (value !== undefined) place[key] = value;
  }
  if (Array.isArray(raw.regionKeys)) place.regionKeys = raw.regionKeys.slice(0, 8).map((key) => plain(key, 60)).filter(Boolean);
  if (raw.lesserKnown === true) place.lesserKnown = true;
  const image = webUrl(raw.imageUrl);
  if (image?.startsWith('https://')) place.imageUrl = image;
  const source = webUrl(raw.sourceUrl);
  if (source) place.sourceUrl = source;
  const details = raw.details && typeof raw.details === 'object' ? raw.details : null;
  if (details) {
    const out = {};
    for (const [key, max] of [['openingHours', 200], ['fee', 60], ['phone', 40], ['elevation', 20], ['heritageRef', 40], ['stars', 10], ['popularity', 10]]) {
      const value = plain(details[key], max);
      if (value) out[key] = value;
    }
    const website = webUrl(details.website, 300);
    if (website) out.website = website;
    if (typeof details.wikidata === 'string' && /^Q\d{1,12}$/.test(details.wikidata)) out.wikidata = details.wikidata;
    const sitelinks = finite(details.sitelinks, 0, 100_000);
    if (sitelinks !== undefined) out.sitelinks = Math.round(sitelinks);
    if (details.unesco === true) out.unesco = true;
    if (['yes', 'limited', 'no'].includes(details.wheelchair)) out.wheelchair = details.wheelchair;
    if (Object.keys(out).length) place.details = out;
  }
  return place;
}

function cleanPoint(value) {
  if (!value || typeof value !== 'object') return null;
  const latitude = finite(value.latitude, -90, 90);
  const longitude = finite(value.longitude, -180, 180);
  return latitude === undefined || longitude === undefined ? null : { latitude, longitude };
}

const validDate = (value) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value + 'T00:00:00Z'));

function emptyTrip(dayCount = 1) {
  return { title: 'Yeni gezi', destination: '', point: null, startDate: new Date().toISOString().slice(0, 10), color: DEFAULT_COLOR, notes: '',
    days: Array.from({ length: dayCount }, () => ({ note: '', stops: [] })), places: {} };
}

function locate(data, placeId) {
  for (let day = 0; day < data.days.length; day += 1) {
    const index = data.days[day].stops.findIndex((stop) => stop.id === placeId);
    if (index >= 0) return { day, index };
  }
  return null;
}

function dayOf(data, value) {
  if (!Number.isInteger(value) || value < 0 || value >= data.days.length) throw new TripInputError('Gün geçersiz.');
  return value;
}
const clampIndex = (value, length) => Number.isInteger(value) ? Math.max(0, Math.min(length, value)) : length;

/**
 * İşlemleri plana uygular (yerinde değiştirir). Dönen sayılar toplu bildirim içindir.
 * Bulunamayan durağı taşıma/çıkarma sessizce atlanır: başka biri o arada çıkarmış olabilir.
 */
export function applyOps(data, ops, meId) {
  if (!Array.isArray(ops) || !ops.length || ops.length > MAX_OPS) throw new TripInputError('İşlem listesi geçersiz.');
  let added = 0;
  let changed = 0;
  for (const op of ops) {
    const type = op?.type;
    if (type === 'add' || type === 'move') {
      const placeId = type === 'add' ? cleanPlace(op.place)?.id : (typeof op.placeId === 'string' ? op.placeId : null);
      if (!placeId) throw new TripInputError('Yer bilgisi geçersiz.');
      const day = dayOf(data, op.day);
      const found = locate(data, placeId);
      if (type === 'move' && !found) continue;
      let stop = { id: placeId, by: meId };
      if (found) stop = data.days[found.day].stops.splice(found.index, 1)[0];
      const list = data.days[day].stops;
      list.splice(clampIndex(op.index, list.length), 0, stop);
      if (type === 'add') {
        data.places[placeId] = cleanPlace(op.place);
        if (!found) added += 1; else changed += 1;
      } else changed += 1;
    } else if (type === 'remove') {
      const found = typeof op.placeId === 'string' ? locate(data, op.placeId) : null;
      if (!found) continue;
      data.days[found.day].stops.splice(found.index, 1);
      delete data.places[op.placeId];
      changed += 1;
    } else if (type === 'dayNote') {
      data.days[dayOf(data, op.day)].note = plain(op.note, 240);
      changed += 1;
    } else if (type === 'meta') {
      if (op.title !== undefined) data.title = plain(op.title, 80) || data.title;
      if (op.destination !== undefined) data.destination = plain(op.destination, 80);
      if (op.point !== undefined) data.point = cleanPoint(op.point);
      if (op.startDate !== undefined) {
        if (!validDate(op.startDate)) throw new TripInputError('Tarih geçersiz.');
        data.startDate = op.startDate;
      }
      if (op.color !== undefined && typeof op.color === 'string' && /^#[0-9A-Fa-f]{6}(?:[0-9A-Fa-f]{2})?$/.test(op.color)) data.color = op.color;
      if (op.notes !== undefined) data.notes = plain(op.notes, 2000);
      if (op.dayCount !== undefined) {
        const count = Number.isInteger(op.dayCount) ? Math.max(1, Math.min(MAX_DAYS, op.dayCount)) : null;
        if (!count) throw new TripInputError('Gün sayısı geçersiz.');
        // Gün azalırsa kaldırılan günlerin durakları silinmez, son güne taşınır.
        const removed = data.days.slice(count);
        data.days = data.days.slice(0, count);
        while (data.days.length < count) data.days.push({ note: '', stops: [] });
        for (const day of removed) data.days[count - 1].stops.push(...day.stops);
      }
      changed += 1;
    } else throw new TripInputError('Bilinmeyen işlem.');
  }
  const total = data.days.reduce((sum, day) => sum + day.stops.length, 0);
  if (total > MAX_STOPS || data.days.some((day) => day.stops.length > MAX_STOPS_PER_DAY)) throw new TripInputError('Gezide çok fazla durak var.');
  // Kullanılmayan yer kopyaları atılır.
  const used = new Set(data.days.flatMap((day) => day.stops.map((stop) => stop.id)));
  for (const id of Object.keys(data.places)) if (!used.has(id)) delete data.places[id];
  return { added, changed };
}

/** Akış/rol tablosu ve hesap silme için. */
export function tripTables(db, meId) {
  const owned = 'SELECT id FROM shared_trips WHERE owner = ?1';
  return [
    db.prepare(`DELETE FROM trip_votes WHERE user = ?1 OR trip IN (${owned})`).bind(meId),
    db.prepare(`DELETE FROM trip_activity WHERE actor = ?1 OR trip IN (${owned})`).bind(meId),
    db.prepare(`DELETE FROM trip_members WHERE user = ?1 OR trip IN (${owned})`).bind(meId),
    db.prepare('DELETE FROM shared_trips WHERE owner = ?1').bind(meId),
  ];
}

async function loadTrip(db, id, meId) {
  const row = await db.prepare(`SELECT t.*, m.role FROM shared_trips t JOIN trip_members m ON m.trip = t.id AND m.user = ?2 WHERE t.id = ?1`)
    .bind(id, meId).first();
  if (!row) return null;
  return { row, role: row.role, data: JSON.parse(row.data) };
}

async function tripView(db, origin, userView, row, data, role) {
  const [{ results: members }, { results: votes }] = await Promise.all([
    db.prepare(`SELECT u.id, u.name, u.handle, u.avatar, u.bio, m.role, m.created_at AS since FROM trip_members m JOIN users u ON u.id = m.user
      WHERE m.trip = ?1 ORDER BY CASE m.role WHEN 'owner' THEN 0 WHEN 'editor' THEN 1 ELSE 2 END, m.created_at`).bind(row.id).all(),
    db.prepare('SELECT place, user FROM trip_votes WHERE trip = ?1 ORDER BY created_at').bind(row.id).all(),
  ]);
  // Eski bir kayıtta ayrılmış adlı bir yer oyu kalmışsa da görünüm bozulmasın: yalnız plandaki yerlerin oyları.
  const voteMap = {};
  for (const vote of votes) {
    if (!placeIn(data, vote.place)) continue;
    if (!Object.hasOwn(voteMap, vote.place)) voteMap[vote.place] = [];
    voteMap[vote.place].push(vote.user);
  }
  return {
    id: row.id, revision: row.revision, updatedAt: row.updated_at, role,
    title: data.title, destination: data.destination, point: data.point, startDate: data.startDate, color: data.color, notes: data.notes,
    days: data.days.map((day) => ({ note: day.note, stops: day.stops.map((stop) => ({ placeId: stop.id, addedBy: stop.by })) })),
    places: data.places,
    members: members.map((member) => ({ ...userView(origin, member), role: member.role, since: member.since })),
    votes: voteMap,
  };
}

/** İşlemleri yaz: sürüm değişmediyse kaydet, değiştiyse yeniden okuyup tekrar uygula (en çok 4 deneme). */
async function writeOps(db, id, meId, ops, now) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const current = await loadTrip(db, id, meId);
    if (!current) return { missing: true };
    const counts = applyOps(current.data, ops, meId);
    const result = await db.prepare('UPDATE shared_trips SET data = ?3, revision = revision + 1, updated_at = ?4 WHERE id = ?1 AND revision = ?2')
      .bind(id, current.row.revision, JSON.stringify(current.data), now).run();
    if ((result?.meta?.changes ?? 0) === 1) {
      const used = JSON.stringify(Object.keys(current.data.places));
      await db.prepare('DELETE FROM trip_votes WHERE trip = ?1 AND place NOT IN (SELECT value FROM json_each(?2))').bind(id, used).run();
      return { ...counts, row: { ...current.row, revision: current.row.revision + 1, updated_at: now }, data: current.data, role: current.role };
    }
  }
  return { busy: true };
}

const bump = (db, id, now) => db.prepare('UPDATE shared_trips SET revision = revision + 1, updated_at = ?2 WHERE id = ?1').bind(id, now);

/**
 * /v1/trips uçları. İşlenmeyen istekte null döner. `h`: worker.js yardımcıları (döngüsel içe aktarma olmasın diye).
 */
export async function tripRoute(request, env, ctx, { me, segments, method, now, origin }, h) {
  if (segments[0] !== 'v1' || segments[1] !== 'trips') return null;
  const db = env.DB;
  const meId = me.id;
  const { json, fail, userView, limited, notifyUser, readBody, newId } = h;
  const body = async () => {
    try { return await readBody(request, MAX_BODY); } catch { throw new TripInputError('İstek çok büyük ya da okunamadı.'); }
  };
  const view = async (trip) => json({ trip: await tripView(db, origin, userView, trip.row, trip.data, trip.role) });

  try {
    // Gezi listesi: yalnız özet (telefon sürüm numarasına bakıp değişeni ayrıca ister).
    if (segments.length === 2 && method === 'GET') {
      const { results } = await db.prepare(`SELECT t.id, t.revision, t.updated_at, m.role, json_extract(t.data, '$.title') AS title
        FROM trip_members m JOIN shared_trips t ON t.id = m.trip WHERE m.user = ?1 ORDER BY t.updated_at DESC LIMIT 50`).bind(meId).all();
      // Bekleyen toplu bildirimler: zamanlayıcıyı (30 dk) beklemeden, açık telefonların yoklamasıyla gönderilir.
      const flush = flushTripActivity(env, now, h.notifyUser).catch((error) => console.error('trip activity', String(error)));
      if (ctx?.waitUntil) ctx.waitUntil(flush); else await flush;
      return json({ trips: results.map((row) => ({ id: row.id, revision: row.revision, updatedAt: row.updated_at, role: row.role, title: row.title })) });
    }

    // Yeni ortak gezi: telefondaki gezinin tamamı bir kez gönderilir, gönderen sahip olur.
    if (segments.length === 2 && method === 'POST') {
      if (await limited(env, 'trip-create', meId, 30, 86_400_000)) return fail(429, 'Bugün çok fazla ortak gezi açtın.');
      const input = await body();
      const days = Array.isArray(input?.days) ? input.days : [];
      const dayCount = Number.isInteger(input?.dayCount) ? input.dayCount : days.length || 1;
      if (dayCount < 1 || dayCount > MAX_DAYS || days.length > MAX_DAYS) return fail(400, 'Gün sayısı geçersiz.');
      const data = emptyTrip(dayCount);
      const ops = [{ type: 'meta', title: input?.title, destination: input?.destination ?? '', point: input?.point ?? null,
        startDate: validDate(input?.startDate) ? input.startDate : data.startDate, color: input?.color, notes: input?.notes ?? '' }];
      days.forEach((day, index) => {
        if (index >= dayCount) return;
        if (typeof day?.note === 'string' && day.note) ops.push({ type: 'dayNote', day: index, note: day.note });
        for (const place of Array.isArray(day?.stops) ? day.stops.slice(0, MAX_STOPS_PER_DAY) : []) ops.push({ type: 'add', day: index, place });
      });
      for (let i = 0; i < ops.length; i += MAX_OPS) applyOps(data, ops.slice(i, i + MAX_OPS), meId);
      const id = 'st' + newId();
      await db.batch([
        db.prepare('INSERT INTO shared_trips (id, owner, data, revision, created_at, updated_at) VALUES (?1, ?2, ?3, 1, ?4, ?4)').bind(id, meId, JSON.stringify(data), now),
        db.prepare("INSERT INTO trip_members (trip, user, role, added_by, created_at) VALUES (?1, ?2, 'owner', ?2, ?3)").bind(id, meId, now),
      ]);
      return view({ row: { id, revision: 1, updated_at: now }, data, role: 'owner' });
    }

    const id = segments[2];
    if (!id || !/^st[a-f0-9]{20}$/.test(id)) return fail(404, 'Gezi bulunamadı');
    const trip = await loadTrip(db, id, meId);
    if (!trip) return fail(404, 'Gezi bulunamadı');
    const owner = trip.role === 'owner';
    const canEdit = owner || trip.role === 'editor';
    const title = trip.data.title;

    if (segments.length === 3 && method === 'GET') {
      const since = Number(new URL(request.url).searchParams.get('since'));
      if (Number.isInteger(since) && since === trip.row.revision) return json({ unchanged: true, revision: since });
      return view(trip);
    }

    if (segments.length === 3 && method === 'DELETE') {
      if (!owner) return fail(403, 'Geziyi yalnız sahibi silebilir.');
      const { results: members } = await db.prepare("SELECT user FROM trip_members WHERE trip = ?1 AND role != 'owner'").bind(id).all();
      await db.batch([
        db.prepare('DELETE FROM trip_votes WHERE trip = ?1').bind(id),
        db.prepare('DELETE FROM trip_activity WHERE trip = ?1').bind(id),
        db.prepare('DELETE FROM trip_members WHERE trip = ?1').bind(id),
        db.prepare('DELETE FROM shared_trips WHERE id = ?1').bind(id),
      ]);
      for (const { user } of members) {
        await notifyUser(env, ctx, { to: user, from: meId, topic: 'trip', title: 'Ortak gezi silindi',
          body: me.name + ', “' + title + '” gezisini sildi.', data: { type: 'shared_trip', tripId: id } });
      }
      return json({ ok: true });
    }

    // Plan değişikliği: tek tek işlemler.
    if (segments[3] === 'ops' && segments.length === 4 && method === 'POST') {
      if (!canEdit) return fail(403, 'Bu gezide yalnız bakabilirsin.');
      if (await limited(env, 'trip-ops', meId, 900, 3_600_000)) return fail(429, 'çok sık');
      const input = await body();
      const result = await writeOps(db, id, meId, input?.ops, now);
      if (result.missing) return fail(404, 'Gezi bulunamadı');
      if (result.busy) return fail(409, 'Gezi şu an başkası tarafından düzenleniyor, birazdan tekrar dene.');
      if (result.added || result.changed) {
        await db.prepare(`INSERT INTO trip_activity (trip, actor, added, changed, first_at) VALUES (?1, ?2, ?3, ?4, ?5)
          ON CONFLICT (trip, actor) DO UPDATE SET added = added + excluded.added, changed = changed + excluded.changed`)
          .bind(id, meId, result.added, result.changed, now).run();
      }
      return view(result);
    }

    // Oy: her üye (bakan da) bir yere bir oy verir ya da geri alır.
    if (segments[3] === 'votes' && segments.length === 4 && method === 'POST') {
      const input = await body();
      const placeId = typeof input?.placeId === 'string' ? input.placeId : '';
      if (!placeIn(trip.data, placeId)) return fail(404, 'Durak bulunamadı');
      if (await limited(env, 'trip-vote', meId, 600, 3_600_000)) return fail(429, 'çok sık');
      await db.batch([
        input?.on === false
          ? db.prepare('DELETE FROM trip_votes WHERE trip = ?1 AND place = ?2 AND user = ?3').bind(id, placeId, meId)
          : db.prepare('INSERT OR IGNORE INTO trip_votes (trip, place, user, created_at) VALUES (?1, ?2, ?3, ?4)').bind(id, placeId, meId, now),
        bump(db, id, now),
      ]);
      return view({ ...trip, row: { ...trip.row, revision: trip.row.revision + 1, updated_at: now } });
    }

    // Üyeler: sahip ekler, rolünü değiştirir, çıkarır; üye kendisi ayrılabilir.
    if (segments[3] === 'members' && segments.length === 4 && method === 'POST') {
      if (!owner) return fail(403, 'Üyeleri yalnız gezinin sahibi ekleyebilir.');
      if (await limited(env, 'trip-member', meId, 60, 3_600_000)) return fail(429, 'çok sık');
      const input = await body();
      const other = typeof input?.userId === 'string' ? input.userId : '';
      const role = input?.role === 'viewer' ? 'viewer' : 'editor';
      if (!other || other === meId) return fail(400, 'Kişi geçersiz.');
      const [a, b] = meId < other ? [meId, other] : [other, meId];
      const friend = await db.prepare("SELECT 1 FROM friendships WHERE a = ?1 AND b = ?2 AND status = 'accepted'").bind(a, b).first();
      const blocked = await db.prepare('SELECT 1 FROM blocks WHERE (user = ?1 AND blocked = ?2) OR (user = ?2 AND blocked = ?1)').bind(meId, other).first();
      if (!friend || blocked) return fail(403, 'Geziye yalnız arkadaşlarını ekleyebilirsin.');
      const existing = await db.prepare('SELECT role FROM trip_members WHERE trip = ?1 AND user = ?2').bind(id, other).first();
      if (!existing) {
        const { n } = await db.prepare('SELECT COUNT(*) AS n FROM trip_members WHERE trip = ?1').bind(id).first();
        if (n >= MAX_MEMBERS) return fail(400, 'Bir geziye en çok ' + MAX_MEMBERS + ' kişi katılabilir.');
      }
      await db.batch([
        db.prepare(`INSERT INTO trip_members (trip, user, role, added_by, created_at) VALUES (?1, ?2, ?3, ?4, ?5)
          ON CONFLICT (trip, user) DO UPDATE SET role = excluded.role`).bind(id, other, role, meId, now),
        bump(db, id, now),
      ]);
      if (!existing) {
        await notifyUser(env, ctx, { to: other, from: meId, topic: 'trip', title: 'Ortak gezi',
          body: me.name + ' seni “' + title + '” gezisine ekledi.', data: { type: 'shared_trip', tripId: id } });
      }
      return view({ ...trip, row: { ...trip.row, revision: trip.row.revision + 1, updated_at: now } });
    }
    if (segments[3] === 'members' && segments[4] && segments.length === 5 && (method === 'PATCH' || method === 'DELETE')) {
      const other = segments[4];
      const target = await db.prepare('SELECT role FROM trip_members WHERE trip = ?1 AND user = ?2').bind(id, other).first();
      if (!target) return fail(404, 'Üye bulunamadı');
      if (target.role === 'owner') return fail(400, owner ? 'Sahip ayrılamaz; geziyi silebilirsin.' : 'Sahip çıkarılamaz.');
      if (method === 'PATCH') {
        if (!owner) return fail(403, 'Rolleri yalnız gezinin sahibi değiştirebilir.');
        const input = await body();
        const role = input?.role === 'viewer' ? 'viewer' : input?.role === 'editor' ? 'editor' : null;
        if (!role) return fail(400, 'Rol geçersiz.');
        await db.batch([db.prepare('UPDATE trip_members SET role = ?3 WHERE trip = ?1 AND user = ?2').bind(id, other, role), bump(db, id, now)]);
        return view({ ...trip, row: { ...trip.row, revision: trip.row.revision + 1, updated_at: now } });
      }
      if (!owner && other !== meId) return fail(403, 'Üyeleri yalnız gezinin sahibi çıkarabilir.');
      await db.batch([
        db.prepare('DELETE FROM trip_members WHERE trip = ?1 AND user = ?2').bind(id, other),
        db.prepare('DELETE FROM trip_votes WHERE trip = ?1 AND user = ?2').bind(id, other),
        db.prepare('DELETE FROM trip_activity WHERE trip = ?1 AND actor = ?2').bind(id, other),
        bump(db, id, now),
      ]);
      if (other === meId) return json({ ok: true, left: true });
      return view({ ...trip, row: { ...trip.row, revision: trip.row.revision + 1, updated_at: now } });
    }

    return fail(404, 'Bulunamadı');
  } catch (error) {
    if (error instanceof TripInputError) return fail(400, error.message);
    throw error;
  }
}

/**
 * Toplu bildirim (zamanlanmış çalışma): en az 10 dakikadır sessiz kalan değişiklikler, kişi başına tek bildirim:
 * "Ayşe “Kapadokya” gezisine 3 yer ekledi." Her düzenlemede ayrı bildirim gitmez.
 */
export async function flushTripActivity(env, now, notifyUser) {
  const db = env.DB;
  // Önce sil, silinenleri gönder: aynı anda çalışan iki istek aynı bildirimi iki kez göndermez.
  const { results: due } = await db.prepare('DELETE FROM trip_activity WHERE first_at < ?1 RETURNING trip, actor, added, changed')
    .bind(now - ACTIVITY_QUIET_MS).all();
  for (const item of due.slice(0, 200)) {
    try {
      const info = await db.prepare(`SELECT u.name, json_extract(t.data, '$.title') AS title FROM users u, shared_trips t WHERE u.id = ?1 AND t.id = ?2`)
        .bind(item.actor, item.trip).first();
      if (!info) continue;
      const row = { ...item, ...info };
      const { results: members } = await db.prepare('SELECT user FROM trip_members WHERE trip = ?1 AND user != ?2').bind(row.trip, row.actor).all();
      const first = String(row.name ?? '').split(' ')[0] || 'Bir arkadaşın';
      const body = row.added > 0
        ? first + ' “' + row.title + '” gezisine ' + row.added + ' yer ekledi' + (row.changed > 0 ? ' ve planı güncelledi.' : '.')
        : first + ' “' + row.title + '” gezisinin planını güncelledi.';
      for (const { user } of members) {
        await notifyUser(env, null, { to: user, from: row.actor, topic: 'trip', title: 'Ortak gezi', body, data: { type: 'shared_trip', tripId: row.trip } });
      }
    } catch (error) { console.error('trip activity', String(error)); }
  }
}
