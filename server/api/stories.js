// Hikâyeler (30 Aralık 2026): kişi kişi hikâye şeridi, kim gördü, anket, hikâyeye yanıt ve profildeki öne çıkanlar.
// Hikâyenin kendisi bir gönderidir (posts.story = 1): paylaşma, beğenme, silme ve şikâyet worker.js'teki gönderi uçlarından yürür.
// Bu dosya worker.js'i içe aktarmaz; yardımcılar oradan verilir.
import { faceOf } from './plus.js';

export const STORY_MS = 24 * 3_600_000;
/** Görenlerin listesi hikâye bittikten bir gün sonra silinir. */
const VIEW_KEEP_MS = 48 * 3_600_000;
const MAX_STORIES = 300, MAX_HIGHLIGHTS = 20, MAX_IN_HIGHLIGHT = 60, MAX_ARCHIVE = 60;
const validId = (id) => typeof id === 'string' && /^[a-f0-9]{20}$/.test(id);
const FRIENDS_OF = "SELECT CASE WHEN a = ?1 THEN b ELSE a END FROM friendships WHERE (a = ?1 OR b = ?1) AND status = 'accepted'";
/** `p` satırındaki hikâyeyi ?1 numaralı kişi görebilir mi (engel ayrı süzülür). */
const VISIBLE = `(p.author = ?1 OR p.visibility = 'public' OR (p.visibility = 'friends' AND p.author IN (${FRIENDS_OF})))`;

const COLUMNS = `p.id, p.author, p.title, p.text, p.location, p.kind, p.lat, p.lon, p.media, p.aspect, p.visibility, p.created_at,
  (SELECT COUNT(*) FROM likes l WHERE l.post = p.id) AS like_count,
  EXISTS (SELECT 1 FROM likes l WHERE l.post = p.id AND l.user = ?1) AS liked,
  EXISTS (SELECT 1 FROM story_views w WHERE w.post = p.id AND w.viewer = ?1) AS seen,
  CASE WHEN p.author = ?1 THEN (SELECT COUNT(*) FROM story_views w WHERE w.post = p.id) END AS views,
  q.question, q.options, q.c0, q.c1, q.c2, q.c3, (SELECT v.choice FROM story_votes v WHERE v.post = p.id AND v.voter = ?1) AS choice`;

/** Anketin görünümü. Oy vermeyen kişi sonucu görmez, yalnız seçenekleri görür. */
function pollView(row, own) {
  if (!row.question) return undefined;
  const options = JSON.parse(row.options);
  const open = own || row.choice !== null;
  return { question: row.question, options, choice: row.choice, ...(open && { counts: options.map((_, i) => row['c' + i] ?? 0) }) };
}

/** Paylaşımla gelen anket: { question, options: 2–4 kısa seçenek }. Yoksa null, geçersizse undefined. */
export function readPoll(value, cleanText) {
  if (value === undefined || value === null) return null;
  const question = cleanText(value.question, 80);
  const options = Array.isArray(value.options) ? value.options.map((option) => cleanText(option, 28)) : [];
  if (!question || options.length < 2 || options.length > 4 || options.some((option) => !option) || new Set(options).size !== options.length) return undefined;
  return { question, options };
}
export const savePoll = (db, post, poll) => db.prepare('INSERT INTO story_polls (post, question, options) VALUES (?1, ?2, ?3)').bind(post, poll.question, JSON.stringify(poll.options));

/** Gönderi silinirken ona bağlı hikâye satırları. */
export const dropStory = (db, post) => ['story_views', 'story_votes', 'story_polls', 'story_highlight_items'].map((table) => db.prepare(`DELETE FROM ${table} WHERE post = ?1`).bind(post));

/** Hesap silinirken: kişinin gördükleri ve oyları, kendi hikâyelerini görenler, öne çıkanları. Gönderiler silinmeden ÖNCE çalışır. */
export function dropMember(db, me) {
  const mine = '(SELECT id FROM posts WHERE author = ?1)';
  return [
    `UPDATE story_polls SET ${[0, 1, 2, 3].map((i) => `c${i} = c${i} - EXISTS (SELECT 1 FROM story_votes v WHERE v.post = story_polls.post AND v.voter = ?1 AND v.choice = ${i})`).join(', ')}
      WHERE post IN (SELECT post FROM story_votes WHERE voter = ?1)`,
    `DELETE FROM story_views WHERE viewer = ?1 OR post IN ${mine}`,
    `DELETE FROM story_votes WHERE voter = ?1 OR post IN ${mine}`,
    `DELETE FROM story_polls WHERE post IN ${mine}`,
    'DELETE FROM story_highlight_items WHERE highlight IN (SELECT id FROM story_highlights WHERE owner = ?1)',
    'DELETE FROM story_highlights WHERE owner = ?1',
  ].map((query) => db.prepare(query).bind(me));
}

/** Yarım saatte bir: süresi geçen hikâyelerin görenleri ve kimin neye oy verdiği silinir (oy sayıları kalır). */
export const purgeStories = (db, now) => ['story_views', 'story_votes'].map((table) => db.prepare(
  `DELETE FROM ${table} WHERE post NOT IN (SELECT id FROM posts WHERE story = 1 AND created_at > ?1)`).bind(now - VIEW_KEEP_MS));

export async function storyRoute(request, env, { me, segments, method, url, now, origin }, { json, fail, limited, readBody, newId, cleanText, offensive, mediaUrl, notBlocked, PLUS, plusOf }) {
  const db = env.DB, meId = me.id;
  const person = (row) => ({ id: row.author, name: row.name, handle: row.handle, avatar: mediaUrl(origin, faceOf(row)), ...plusOf(row) });
  const story = (row) => ({
    id: row.id, photo: mediaUrl(origin, row.media), aspect: row.aspect, title: row.title, text: row.text ?? '', location: row.location, kind: row.kind,
    point: row.lat === null ? null : { latitude: row.lat, longitude: row.lon }, visibility: row.visibility, createdAt: row.created_at,
    likes: row.like_count, liked: Boolean(row.liked), seen: row.author === meId || Boolean(row.seen),
    ...(row.author === meId && { views: row.views ?? 0 }), ...(row.question && { poll: pollView(row, row.author === meId) }),
  });
  const from = `FROM posts p JOIN users u ON u.id = p.author LEFT JOIN story_polls q ON q.post = p.id`;
  const open = `p.story = 1 AND p.media IS NOT NULL AND p.flags < 3 AND ${notBlocked('p.author')} AND ${VISIBLE}`;
  /** Şu an yayında olan ve görebildiğim hikâye. */
  const live = (id) => validId(id) ? db.prepare(`SELECT p.id, p.author FROM posts p WHERE p.id = ?2 AND p.created_at > ?3 AND ${open}`).bind(meId, id, now - STORY_MS).first() : null;
  const body = async () => await readBody(request).catch(() => null);
  const missing = () => fail(404, 'Hikâye bulunamadı.');

  if (segments[1] === 'stories' && segments.length === 2 && method === 'GET') {
    const { results } = await db.prepare(`SELECT ${COLUMNS}, u.name, u.handle, u.avatar, ${PLUS}, p.author IN (${FRIENDS_OF}) AS friend
      ${from} WHERE ${open} AND p.created_at > ?2 ORDER BY p.created_at DESC LIMIT ${MAX_STORIES}`).bind(meId, now - STORY_MS).all();
    const people = new Map();
    for (const row of results) {
      const entry = people.get(row.author) ?? { author: person(row), friend: Boolean(row.friend), own: row.author === meId, stories: [] };
      entry.stories.unshift(story(row));
      people.set(row.author, entry);
    }
    // Önce kendin, sonra görmediğin arkadaşlar, görmediğin herkes, en sonda hepsini gördüklerin. Kendi içinde en yeni paylaşan önde.
    const rank = (entry) => entry.own ? 0 : (entry.stories.every((item) => item.seen) ? 3 : 1) + (entry.friend ? 0 : 1);
    return json({ people: [...people.values()].map((entry, i) => ({ entry, i, at: rank(entry) })).sort((a, b) => a.at - b.at || a.i - b.i).map(({ entry }) => entry), now });
  }

  // Görüldü bilgisi toplu gelir. Yalnız gerçekten görebildiğim, yayındaki ve başkasına ait hikâyeler yazılır.
  if (segments[1] === 'stories' && segments[2] === 'seen' && method === 'POST') {
    const ids = [...new Set((await body())?.ids ?? [])].filter(validId).slice(0, 50);
    if (!ids.length) return json({ ok: true });
    if (await limited(env, 'story-seen', meId, 300, 3_600_000)) return fail(429, 'Çok fazla deneme. Biraz sonra tekrar dene.');
    await db.prepare(`INSERT OR IGNORE INTO story_views (post, viewer, at) SELECT p.id, ?1, ?2 FROM posts p
      WHERE p.id IN (SELECT value FROM json_each(?4)) AND p.author <> ?1 AND p.created_at > ?3 AND ${open}`).bind(meId, now, now - STORY_MS, JSON.stringify(ids)).run();
    return json({ ok: true });
  }

  // Kendi geçmiş hikâyelerin: öne çıkanlara seçmek için. Başkası göremez.
  if (segments[1] === 'stories' && segments[2] === 'archive' && method === 'GET') {
    const before = Number(url.searchParams.get('before')) || now + 60_000;
    const { results } = await db.prepare(`SELECT ${COLUMNS} FROM posts p LEFT JOIN story_polls q ON q.post = p.id
      WHERE p.author = ?1 AND p.story = 1 AND p.media IS NOT NULL AND p.created_at < ?2 ORDER BY p.created_at DESC LIMIT ${MAX_ARCHIVE}`).bind(meId, before).all();
    return json({ stories: results.map(story), more: results.length === MAX_ARCHIVE });
  }

  // Kimler gördü: yalnız sahibi. Beğenen ve ankete oy veren kişinin yanında yazar.
  if (segments[1] === 'stories' && segments[3] === 'viewers' && method === 'GET') {
    const own = validId(segments[2]) && await db.prepare(`SELECT ${COLUMNS} FROM posts p LEFT JOIN story_polls q ON q.post = p.id WHERE p.id = ?2 AND p.author = ?1 AND p.story = 1`).bind(meId, segments[2]).first();
    if (!own) return missing();
    const { results } = await db.prepare(`SELECT w.viewer AS author, w.at, u.name, u.handle, u.avatar, ${PLUS},
      EXISTS (SELECT 1 FROM likes l WHERE l.post = w.post AND l.user = w.viewer) AS liked,
      (SELECT v.choice FROM story_votes v WHERE v.post = w.post AND v.voter = w.viewer) AS choice
      FROM story_views w JOIN users u ON u.id = w.viewer WHERE w.post = ?2 AND ${notBlocked('w.viewer')} ORDER BY liked DESC, w.at DESC LIMIT 300`).bind(meId, own.id).all();
    return json({ story: story(own), viewers: results.map((row) => ({ person: person(row), at: row.at, liked: Boolean(row.liked), choice: row.choice })) });
  }

  // Ankete oy: kişi başına bir kez, değiştirilemez.
  if (segments[1] === 'stories' && segments[3] === 'vote' && method === 'POST') {
    const target = await live(segments[2]);
    if (!target || target.author === meId) return missing();
    const poll = await db.prepare('SELECT options FROM story_polls WHERE post = ?1').bind(target.id).first();
    const choice = (await body())?.choice;
    if (!poll || !Number.isInteger(choice) || choice < 0 || choice >= JSON.parse(poll.options).length) return fail(400, 'Geçersiz seçim.');
    if (await limited(env, 'story-vote', meId, 120, 3_600_000)) return fail(429, 'Çok fazla deneme. Biraz sonra tekrar dene.');
    await db.batch([
      db.prepare('INSERT OR IGNORE INTO story_votes (post, voter, choice, at) VALUES (?1, ?2, ?3, ?4)').bind(target.id, meId, choice, now),
      db.prepare(`UPDATE story_polls SET ${[0, 1, 2, 3].map((i) => `c${i} = (SELECT COUNT(*) FROM story_votes WHERE post = ?1 AND choice = ${i})`).join(', ')} WHERE post = ?1`).bind(target.id),
    ]);
    const row = await db.prepare('SELECT q.*, (SELECT choice FROM story_votes WHERE post = ?1 AND voter = ?2) AS choice FROM story_polls q WHERE q.post = ?1').bind(target.id, meId).first();
    return json({ poll: pollView(row, false) });
  }

  // --- öne çıkanlar: süresi geçen hikâyelerden profilde kalan albümler
  if (segments[1] === 'highlights') {
    if (method === 'GET' && segments.length === 2) {
      const owner = url.searchParams.get('user') || meId;
      if (!/^[A-Za-z0-9-]{1,64}$/.test(owner)) return missing();
      const { results } = await db.prepare(`SELECT ${COLUMNS}, h.id AS highlight, h.title AS album
        FROM story_highlights h JOIN story_highlight_items i ON i.highlight = h.id JOIN posts p ON p.id = i.post LEFT JOIN story_polls q ON q.post = p.id
        WHERE h.owner = ?2 AND p.author = ?2 AND ${open} ORDER BY h.created_at DESC, p.created_at LIMIT ${MAX_HIGHLIGHTS * MAX_IN_HIGHLIGHT}`).bind(meId, owner).all();
      const albums = new Map();
      for (const row of results) {
        const album = albums.get(row.highlight) ?? { id: row.highlight, title: row.album, stories: [] };
        album.stories.push({ ...story(row), seen: true });
        albums.set(row.highlight, album);
      }
      return json({ highlights: [...albums.values()] });
    }
    const id = segments[2];
    if (id !== undefined && (!validId(id) || !(await db.prepare('SELECT 1 FROM story_highlights WHERE id = ?1 AND owner = ?2').bind(id, meId).first()))) return missing();
    if (method === 'DELETE' && id) {
      await db.batch([db.prepare('DELETE FROM story_highlight_items WHERE highlight = ?1').bind(id), db.prepare('DELETE FROM story_highlights WHERE id = ?1').bind(id)]);
      return json({ ok: true });
    }
    // Yeni albüm (POST) ya da var olanın adı ve hikâyeleri (PUT). Yalnız kendi hikâyelerin girer.
    if ((method === 'POST' && !id) || (method === 'PUT' && id)) {
      const data = await body();
      const title = cleanText(data?.title, 24);
      const posts = [...new Set(Array.isArray(data?.stories) ? data.stories : [])].filter(validId).slice(0, MAX_IN_HIGHLIGHT);
      if (!title) return fail(400, 'Bir ad yaz.');
      if (offensive(title)) return fail(400, 'Bu ad uygun değil.');
      const { results } = await db.prepare(`SELECT id FROM posts WHERE author = ?1 AND story = 1 AND media IS NOT NULL AND id IN (SELECT value FROM json_each(?2))`).bind(meId, JSON.stringify(posts)).all();
      if (!results.length) return fail(400, 'En az bir hikâye seç.');
      if (await limited(env, 'highlight', meId, 60, 3_600_000)) return fail(429, 'Çok fazla deneme. Biraz sonra tekrar dene.');
      if (!id && (await db.prepare('SELECT COUNT(*) AS n FROM story_highlights WHERE owner = ?1').bind(meId).first()).n >= MAX_HIGHLIGHTS) return fail(400, 'En çok 20 öne çıkan oluşturabilirsin.');
      const album = id ?? newId();
      await db.batch([
        id ? db.prepare('UPDATE story_highlights SET title = ?2 WHERE id = ?1').bind(id, title)
          : db.prepare('INSERT INTO story_highlights (id, owner, title, created_at) VALUES (?1, ?2, ?3, ?4)').bind(album, meId, title, now),
        db.prepare('DELETE FROM story_highlight_items WHERE highlight = ?1').bind(album),
        db.prepare('INSERT INTO story_highlight_items (highlight, post) SELECT ?1, value FROM json_each(?2)').bind(album, JSON.stringify(results.map((row) => row.id))),
      ]);
      return json({ id: album }, id ? 200 : 201);
    }
  }
  return undefined;
}
