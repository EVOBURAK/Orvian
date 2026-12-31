import voiceCommands from './voiceCommands.js';
import { legalPages, legalPageAliases } from './legalPages.js';
import { consoleRoute, voiceClipId } from './moderation.js';
import { journey } from './journey.js';
import { clearUploads, clipRoute } from './video.js';
import { flushTripActivity, tripRoute, tripTables } from './trips.js';
import { aiRoute } from './ai.js';
import { canBuyOn, faceOf, FREE_VOICE_MS, freeTier, giftRoute, PLUS, plusHook, plusOf, syncPlus } from './plus.js';
import { acceptedLanguage, dirOf, langOf, mailText, pageText, pushText } from './strings.js';
import { profanityFilter } from './profanity.js';
import { sponsorRoute } from './sponsors.js';
import { businessOf, businessRoute, notifyBusiness, roleOf, staffRoute } from './accounts.js';
import { CHAT_LEVEL, chatExtras } from './messages.js';
import { dropMember, dropStory, purgeStories, readPoll, savePoll, STORY_MS, storyRoute } from './stories.js';
import { visitRoute } from './visits.js';
import { GROUP_COLUMNS, GROUP_VISIBLE, groupForPost, groupPostReadable, groupReadable, groupRoute, groupsInCommon, leaveGroups } from './groups.js';
import mailHero from './mail/hero.jpg';
import mailLogo from './mail/logo.png';
import mailHeroes from './mail/heroes.js';
import iconPinCool from './mail/i-pin-cool.gif';
import iconRouteCool from './mail/i-route-cool.gif';
import iconStampCool from './mail/i-stamp-cool.gif';
import iconPinWarm from './mail/i-pin-warm.gif';
import iconRouteWarm from './mail/i-route-warm.gif';
import iconStampWarm from './mail/i-stamp-warm.gif';
import { fuelRoute, fuelTick } from './fuel.js';

/** Postadaki hareketli ikonlar (GIF; Outlook ilk kareyi gösterir). */
const mailIcons = {
  'i-pin-cool.gif': iconPinCool, 'i-route-cool.gif': iconRouteCool, 'i-stamp-cool.gif': iconStampCool,
  'i-pin-warm.gif': iconPinWarm, 'i-route-warm.gif': iconRouteWarm, 'i-stamp-warm.gif': iconStampWarm,
};
// Orvian ortak sunucusu (Cloudflare Worker + D1). Uygulama tarafı: src/services/social/*, src/services/roadReports.ts.
//
// Kimlik: hesap uygulamada açılır (Apple / e-posta, cihazda). Sunucuya ilk bağlanışta POST /v1/users ile bir profil
// açılır ve rastgele bir erişim anahtarı (token) döner; sunucu yalnız anahtarın SHA-256 özetini saklar. Sonraki her
// istek `Authorization: Bearer <token>`. Şifre, e-posta, cihaz kimliği sunucuya gitmez.
// Google ile giriş: uygulama Google ID token'ını gönderir; imza Google'ın JWKS anahtarlarıyla, `aud` GOOGLE_CLIENT_IDS
// listesiyle, `iss`/`exp` ayrıca doğrulanır. Saklanan yalnız Google hesap kimliği (`sub`, identities tablosu); e-posta,
// ad gibi Google bilgileri sunucuda tutulmaz. Aynı Google hesabıyla başka cihazdan girilirse aynı profile ek bir
// anahtar (tokens tablosu) verilir, eski cihazın anahtarı geçerli kalır.
//
// Uç noktalar (JSON):
//   POST   /v1/users                 { name, handle? }            → { user, token }
//   GET|PUT|DELETE /v1/visits        arkadaşlara açılan ziyaretler (il + yer + ay), bkz. visits.js
//   POST   /v1/auth/google/code      { idToken } → 202 kod e-postaya · { idToken, code } → { ok }  (her Google girişinde)
//   POST   /v1/auth/google           { idToken, name? }  [Bearer isteğe bağlı] → { user, token?, restored? }
//          Google kimliği bir profile bağlıysa: o profil + yeni anahtar (restored: true; aynı profilse anahtarsız).
//          Bağlı değilse ve Bearer varsa: o profile bağlanır (anahtarsız). İkisi de değilse: yeni profil + anahtar.
//   POST   /v1/auth/apple            { identityToken, name? } [Bearer isteğe bağlı] → Google ile aynı (aud = paket kimliği)
//   POST   /v1/auth/email/register   { email, password, name } [Bearer: var olan profile bağla] → { user, token?, verified }
//   POST   /v1/auth/email/login      { email, password } → 202 { codeRequired } (giriş kodu e-postaya)
//                                     { email, password, code } → { user, token, verified }   (11 Aralık 2026: her girişte kod)
//   POST   /v1/auth/email/reset      { email } → kod e-postası · { email, code, password } → { user, token }
//   GET    /v1/auth/email · POST /v1/auth/email/verify {} → kod gönder · { code } → doğrula
//   GET    /v1/backup/info · GET|PUT|DELETE /v1/backup (JSON, gzip'li saklanır) · PUT /v1/backup/photos/:ad · POST /v1/backup/photos/prune
//   GET    /v1/me · PATCH /v1/me { name?, handle?, bio?, avatar? } · DELETE /v1/me (hesap ve bütün içerik silinir)
//   POST   /v1/plus/sync → { plus } · POST /v1/plus/webhook (RevenueCat): plus.js
//   GET    /v1/users/search?q=        kişi arama (ad / kullanıcı adı)
//   GET    /v1/users/:id              profil + ilişki + sayılar
//   GET    /v1/friends                { friends, incoming, outgoing }
//   POST   /v1/friends/:id            istek gönder / gelen isteği kabul et
//   DELETE /v1/friends/:id            arkadaşlıktan çıkar / isteği geri çek / reddet
//   GET    /v1/messages               son mesajlaşmalar (yalnız arkadaşlar)
//   GET    /v1/messages/:id?before=&after=&limit=   bir arkadaşla özel mesajlar
//   POST   /v1/messages/:id            { text, clientId } → { message }
//   POST   /v1/messages/:id/photo      { text, clientId, photo: { base64, mimeType, width, height } } → { message }
//   GET    /v1/messages/:id/:messageId/photo   yetkili arkadaşlar için ham JPEG
//   POST   /v1/messages/:id/voice?clientId=&ms=&wave=&replyTo=   ham M4A gövde → { message } · GET /v1/messages/:id/:messageId/voice
//   DELETE /v1/messages/:id/:messageId   kendi mesajını iki taraftan geri al
//   (GET /v1/messages/:id yanıtında ayrıca friendReadAt, friendTyping, hearts; ?read=1 okundu işaretler.
//    ?v=2: sesli mesaj, yanıt, geri alma ve tepkiler de gelir; eski sürümler onların yerine okunur bir metin görür.
//    ?pulse=: tepki, geri alma ve düzeltmeler son istekten beri değişmediyse baştan gönderilmez.
//    ?here=1: uygulama açık; çevrimiçi bilgisi bu istekle yazılır. friendOnline, friendSeenAt yalnız iki taraf da açık tutuyorsa.
//    ?before=&until=<id>: uzaktaki bir mesaja tek istekte inmek için o mesaja kadar (en çok 300).)
//   PATCH  /v1/messages/:id/:messageId { text }   kendi metnini 15 dk içinde düzelt
//   POST   /v1/messages/:id/prefs { pinned?, mute? }   sabitle, sessize al (dakika; 0 kaldırır, -1 her zaman)
//   POST   /v1/messages/settings { presence?, receipts? }   çevrimiçi ve okundu bilgisi (karşılıklı)
//   GET    /v1/messages/search?q= · /v1/messages/:id/search?q=   mesajlarda arama
//   POST   /v1/messages/:id/typing     "yazıyor…" (en çok 7 sn geçerli)
//   POST   /v1/messages/:id/:messageId/heart   { on, emoji? } mesaja tepki koy / kaldır (emoji yoksa kalp)
//   POST|DELETE /v1/blocks/:id        engelle / engeli kaldır
//   POST   /v1/media                  ham JPEG/PNG/WebP (≤6 MB, 1,5 MB'lık parçalarla saklanır) → { id, url }      GET /m/:id
//   GET    /v1/feed?scope=all|friends|mine|user&user=&before=&limit=
//   POST   /v1/posts · GET|DELETE /v1/posts/:id · POST|DELETE /v1/posts/:id/like
//   GET|POST /v1/posts/:id/comments { text, parent? } · DELETE /v1/comments/:id
//   POST|DELETE /v1/comments/:id/pin (gönderi sahibi) · POST|DELETE /v1/comments/:id/like
//   POST   /v1/flags { target: 'post|comment|user|photo|message|reply|ai:<id>', reason, note? }  (3 şikâyette gönderi gizlenir;
//                    note yalnız 'ai:' için: incelenecek soru ve yanıt)
//   GET    /v1/traffic?cells=… · POST /v1/traffic (anonim hız örnekleri)
//   POST   /v1/stays/rates           { latitude, longitude, checkin, checkout, adults, rooms, currency } → { offers } (Booking Demand API;
//                                    BOOKING_DEMAND_TOKEN + BOOKING_AFFILIATE_ID sırları yoksa 503)
//   GET    /v1/road-reports?bbox=güney,batı,kuzey,doğu · POST /v1/road-reports · POST /v1/road-reports/:id/vote
//   POST   /v1/photos { places: [{ key, id, name, file, wikidata, wiki, lat, lon }] }   toplu yer fotoğrafı (30 gün önbellek)
//   GET    /v1/places/:id/photos · POST /v1/places/:id/photos { media, name, lat, lon } · DELETE /v1/place-photos/:id
//   GET    /v1/notifications          arkadaşlık istekleri/kabuller, beğeniler, yorumlar (son 30 gün)
//   POST   /v1/push-tokens { token, platform }   cihazın Expo push anahtarını hesaba bağla
//   DELETE /v1/push-tokens { token? }            anahtarı (yoksa hesabın bütün anahtarlarını) sil
//   POST   /v1/push-tokens/test                  kendine deneme bildirimi
//   POST   /v1/ai/ask { lang, question, place?, history? } → { answer }   Orvian asistanı (Workers AI; ayrıntı ai.js)
// Push: arkadaşlık isteği/kabulü, beğeni ve yorum olunca Expo Push API ile telefona bildirim (uygulama kapalıyken de).
// Paylaşım sayfaları (HTML, uygulama yüklü olmasa da açılır):
//   GET /p?ll=enlem,boylam&n=ad&s=alt başlık&i=görsel    yer
//   GET /r?from=enlem,boylam&to=enlem,boylam&n=varış&m=Araç  rota
//   GET /s/:postId                                        herkese açık gönderi
//
// App Store 1.2 (kullanıcı içeriği): şikâyet, engelleme, uygunsuz ifade süzgeci ve hesabı silme burada.

const DAY = 86_400_000;
const MAX_MEDIA = 6_000_000;
const MEDIA_PART = 1_500_000;
const MAX_DIRECT_MESSAGE = 1_000;
const MAX_DIRECT_MESSAGE_BODY = 8_192;
const MAX_DIRECT_PHOTO_BYTES = 900_000;
const MAX_DIRECT_PHOTO_BASE64 = 4 * Math.ceil(MAX_DIRECT_PHOTO_BYTES / 3);
const MAX_DIRECT_PHOTO_SIDE = 8_192;
const MAX_DIRECT_PHOTO_PIXELS = 32_000_000;
const MAX_DIRECT_VOICE_BYTES = 900_000;
const MAX_DIRECT_VOICE_MS = 240_000;
/** Aramadan ya da alıntıdan uzaktaki mesaja inerken tek istekte gelen mesaj. */
const MAX_JUMP = 300;
const UNSENT_TEXT = 'Bu mesaj geri alındı';
/** Mesaja bırakılabilen tepkiler; ilki kalp (direct_message_hearts). */
const REACTIONS = ['❤️', '👍', '😂', '😮', '😢', '🙏'];
const REPORT_KINDS = {
  accident: 60, police: 90, roadwork: 360, damaged: 3 * 1440, ice: 360, snow: 240, fog: 120, hazard: 60,
  stopped: 45, jam: 30, flood: 240, animal: 45,
};

// ---------- yardımcılar
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE', 'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Orvian-Lang' };
// Güvenlik başlıkları (16 Aralık 2026): her yanıta eklenir (bkz. withSecurityHeaders). HTML paylaşım sayfaları ayrıca
// sıkı bir CSP alır: betik yok, form yok, başka sitede çerçeve (clickjacking) yok.
const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Strict-Transport-Security': 'max-age=31536000; includeSubDomains',
  'X-Frame-Options': 'DENY',
  'Cross-Origin-Resource-Policy': 'cross-origin',
};
const PAGE_CSP = "default-src 'none'; img-src https: data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
function withSecurityHeaders(response) {
  // Bazı yanıtların (önbellekten gelen) başlıkları değiştirilemez: kopyası üzerinde çalışılır.
  const out = new Response(response.body, response);
  for (const [key, value] of Object.entries(SECURITY_HEADERS)) if (!out.headers.has(key)) out.headers.set(key, value);
  if ((out.headers.get('Content-Type') ?? '').startsWith('text/html') && !out.headers.has('Content-Security-Policy')) out.headers.set('Content-Security-Policy', PAGE_CSP);
  return out;
}
/** Gövde baştan büyükse (Content-Length) okumadan reddedilir: 100 MB'lık gövde belleğe alınıp sonra atılmasın. */
function tooLarge(request, limit) {
  const length = Number(request.headers.get('Content-Length'));
  return Number.isFinite(length) && length > limit;
}
/** Bozuk yüzde kodlaması (ör. "%E0%A4%A") decodeURIComponent'i fırlatır; 500 yerine null. */
function safeDecode(value) {
  try { return decodeURIComponent(value); } catch { return null; }
}
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...cors } });
const fail = (status, message) => json({ error: message }, status);
const newId = () => crypto.randomUUID().replace(/-/g, '').slice(0, 20);

async function sha256(value) {
  const bytes = typeof value === 'string' ? new TextEncoder().encode(value) : value;
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
function randomToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Türkçe harfleri sadeleştirip küçült: "Şükrü Öztürk" → "sukru ozturk". Arama ve süzgeç için. */
function fold(text) {
  return String(text ?? '').toLocaleLowerCase('tr-TR')
    .replace(/ı/g, 'i').replace(/ğ/g, 'g').replace(/ü/g, 'u').replace(/ş/g, 's').replace(/ö/g, 'o').replace(/ç/g, 'c')
    .normalize('NFD').replace(/[̀-ͯ]/g, '');
}

// Uygunsuz ifade süzgeci (App Store kullanıcı içeriği şartı), 11 dilde: profanity.js
const offensive = profanityFilter(fold);

function cleanText(value, max) {
  if (value === undefined || value === null) return null;
  const text = String(value).replace(/\s+\n/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, max);
  return text || null;
}
function cleanNumber(value, min, max) {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) && number >= min && number <= max ? number : null;
}

/** Gövdeyi en çok `limit` bayt okur; aşarsa RangeError. */
async function readBytes(request, limit) {
  if (!request.body) return new Uint8Array(0);
  if (Number(request.headers.get('content-length')) > limit) throw new RangeError('Mesaj çok uzun');
  const reader = request.body.getReader();
  const buffer = new Uint8Array(limit);
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (length + value.byteLength > buffer.length) {
        void reader.cancel().catch(() => undefined);
        throw new RangeError('Mesaj çok uzun');
      }
      buffer.set(value, length);
      length += value.byteLength;
    }
    return buffer.subarray(0, length);
  } finally {
    reader.releaseLock();
  }
}
async function readMessageBody(request, limit = MAX_DIRECT_MESSAGE_BODY) {
  if (!request.body) return null;
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(await readBytes(request, limit)));
}

const CHAT_ALLOWED = `SELECT 1 FROM friendships WHERE a = ?1 AND b = ?2 AND status = 'accepted'
  AND NOT EXISTS (SELECT 1 FROM blocks WHERE user = ?1 AND blocked = ?2)
  AND NOT EXISTS (SELECT 1 FROM blocks WHERE user = ?2 AND blocked = ?1)`;
const chatForbidden = () => fail(403, 'Yalnızca mevcut arkadaşlarınla mesajlaşabilirsin.');
const validChatUser = (member, other) => member !== other && /^[A-Za-z0-9-]{1,64}$/.test(other);
const validMessageId = (id) => /^[a-f0-9]{20}$/.test(id);

/** Mesajın yanında okunan ekler: fotoğraf, ses, yanıtlanan mesaj, geri alma. MESSAGE_JOINS'in `m`si direct_messages satırının takma adıdır. */
const MESSAGE_EXTRAS = `p.width, p.height, p.has_caption, v.ms, v.wave, x.message_id AS unsent,
    ed.at AS edited, r.reply_to, q.sender AS quote_sender, q.body AS quote_body, qp.has_caption AS quote_caption, qv.ms AS quote_ms, qx.message_id AS quote_unsent,
    st.post AS story_id, sp.media AS story_media, sp.author AS story_author, sp.created_at AS story_at`;
const MESSAGE_JOINS = (m) => `LEFT JOIN direct_message_photos p ON p.message_id = ${m}.id
    LEFT JOIN direct_message_voices v ON v.message_id = ${m}.id
    LEFT JOIN direct_message_unsent x ON x.message_id = ${m}.id
    LEFT JOIN direct_message_edits ed ON ed.message_id = ${m}.id
    LEFT JOIN direct_message_replies r ON r.message_id = ${m}.id
    LEFT JOIN direct_messages q ON q.id = r.reply_to
    LEFT JOIN direct_message_photos qp ON qp.message_id = q.id
    LEFT JOIN direct_message_voices qv ON qv.message_id = q.id
    LEFT JOIN direct_message_unsent qx ON qx.message_id = q.id
    LEFT JOIN direct_message_stories st ON st.message_id = ${m}.id
    LEFT JOIN posts sp ON sp.id = st.post AND sp.flags < 3`;

/** `view.photos`: fotoğrafı tanıyan sürüm. `view.rich` (?v=2): ses, yanıt ve geri almayı da tanıyan sürüm. */
function messageView(row, view) {
  const base = { id: row.id, senderId: row.sender, createdAt: row.created_at };
  if (row.unsent) return { ...base, text: view.rich ? '' : UNSENT_TEXT, ...(view.rich && { unsent: true }) };
  const photo = view.photos && row.width != null ? { width: row.width, height: row.height } : undefined;
  const voice = view.rich && row.ms != null ? { ms: row.ms, wave: row.wave } : undefined;
  const replyTo = view.rich && row.reply_to ? row.quote_sender && !row.quote_unsent ? {
    id: row.reply_to, senderId: row.quote_sender, text: row.quote_ms != null || row.quote_caption === 0 ? '' : clip(row.quote_body, 140),
    ...(row.quote_caption != null && { photo: true }), ...(row.quote_ms != null && { voiceMs: row.quote_ms }),
  } : { id: row.reply_to, senderId: row.quote_sender ?? '', text: '', unsent: true } : undefined;
  return { ...base, text: voice || (photo && !row.has_caption) ? '' : row.body, ...(photo && { photo }), ...(voice && { voice }), ...(replyTo && { replyTo }),
    ...(view.rich && row.edited && { edited: true }),
    // Hikâyeye yanıt: süresi geçince küçük resim gelmez, "hikâyeye yanıt" yazısı kalır.
    ...(view.rich && row.story_id && { story: { id: row.story_id, authorId: row.story_author ?? '',
      photo: row.story_media && Date.now() - row.story_at < STORY_MS ? '/m/' + row.story_media : null } }) };
}
const chatView = (url) => ({ photos: url.searchParams.get('photos') === '1', rich: url.searchParams.get('v') === '2' });
/** Eski sürümlerin göreceği metin: "🎤 Sesli mesaj · 0:12". */
const voiceText = (ms) => '🎤 Sesli mesaj · ' + Math.floor(ms / 60_000) + ':' + String(Math.round(ms / 1_000) % 60).padStart(2, '0');

function encodeBase64(bytes) {
  if (typeof bytes.toBase64 === 'function') return bytes.toBase64();
  let binary = '';
  for (let i = 0; i < bytes.length; i += 32_768) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 32_768));
  return btoa(binary);
}
function decodePhoto(base64) {
  if (typeof Uint8Array.fromBase64 === 'function') return Uint8Array.fromBase64(base64);
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function jpegSize(bytes) {
  if (bytes.length < 16 || bytes[0] !== 0xff || bytes[1] !== 0xd8 || bytes.at(-2) !== 0xff || bytes.at(-1) !== 0xd9) return null;
  let size = null;
  let at = 2;
  while (at + 3 < bytes.length && bytes[at] === 0xff) {
    do { at++; } while (bytes[at] === 0xff);
    const marker = bytes[at++];
    const length = (bytes[at] << 8) | bytes[at + 1];
    if (length < 2 || at + length >= bytes.length) return null;
    if (marker === 0xda) return size;
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      const channels = bytes[at + 7];
      if (size || ![1, 3, 4].includes(channels) || length !== 8 + channels * 3) return null;
      size = { width: (bytes[at + 5] << 8) | bytes[at + 6], height: (bytes[at + 3] << 8) | bytes[at + 4] };
    }
    at += length;
  }
  return null;
}

async function readFriendMessages(db, url, a, b, meId, other, now) {
  const before = url.searchParams.get('before');
  const after = url.searchParams.get('after');
  const cursor = before ?? after;
  const until = url.searchParams.get('until');
  if ((before !== null && after !== null) || (cursor !== null && !validMessageId(cursor)) || (until !== null && (before === null || !validMessageId(until)))) return fail(400, 'Geçersiz mesaj sayfası');
  const limit = until ? MAX_JUMP : Math.floor(cleanNumber(url.searchParams.get('limit'), 1, 50) ?? 40);
  const order = after !== null ? 'ASC' : 'DESC';
  const compare = after !== null ? '>' : '<';
  const view = chatView(url);
  // Erişim ve mesajlar aynı sorguda değerlendirilir. Boş geçerli konuşma için LEFT JOIN bir satır döndürür.
  const { results } = await db.prepare(`WITH allowed AS (${CHAT_ALLOWED}), page AS (
    SELECT seq, id, sender, body, created_at FROM direct_messages
    WHERE a = ?1 AND b = ?2 AND EXISTS (SELECT 1 FROM allowed)
      AND (?3 IS NULL OR seq ${compare} (SELECT seq FROM direct_messages WHERE id = ?3 AND a = ?1 AND b = ?2))
      ${until ? `AND seq >= (SELECT min(seq) FROM (SELECT seq FROM direct_messages WHERE a = ?1 AND b = ?2
        AND seq <= (SELECT seq FROM direct_messages WHERE id = ?5 AND a = ?1 AND b = ?2) ORDER BY seq DESC LIMIT 12))` : ''}
    ORDER BY seq ${order} LIMIT ?4
  ) SELECT page.*, ${MESSAGE_EXTRAS} FROM allowed LEFT JOIN page ON TRUE
    ${MESSAGE_JOINS('page')} ORDER BY page.seq ${order}`).bind(a, b, cursor, limit + 1, ...(until ? [until] : [])).all();
  if (!results.length) return chatForbidden();
  const messages = results[0].id ? results.slice(0, limit).map((row) => messageView(row, view)) : [];
  // Aranan mesaj bu sohbette yoksa sayfa boş gelir; bu, daha eski mesaj yok demek değildir.
  const older = until && results.length <= limit
    ? !results[0].id || Boolean(await db.prepare('SELECT 1 FROM direct_messages WHERE a = ?1 AND b = ?2 AND seq < ?3 LIMIT 1').bind(a, b, results.at(-1).seq).first()) : results.length > limit;
  // Sohbet durumu: arkadaşın en son okuduğu/yazdığı an, benim önceki okumam, tepkilerin en son değiştiği an.
  const known = Number(url.searchParams.get('pulse') ?? -1);
  const opening = cursor === null || url.searchParams.get('open') === '1';
  const [state, mine, beat, near, prefs] = await Promise.all([
    db.prepare('SELECT read_at, typing_at FROM chat_state WHERE member = ?1 AND other = ?2').bind(other, meId).first().catch(() => null),
    opening ? db.prepare('SELECT read_at FROM chat_state WHERE member = ?1 AND other = ?2').bind(meId, other).first().catch(() => null) : null,
    view.rich ? db.prepare('SELECT at FROM chat_pulse WHERE a = ?1 AND b = ?2').bind(a, b).first().catch(() => null) : null,
    chat.presenceOf(db, meId, [other]),
    view.rich && opening ? db.prepare('SELECT pinned_at, muted_until FROM chat_prefs WHERE member = ?1 AND other = ?2').bind(meId, other).first().catch(() => null) : null,
  ]);
  const friend = near.of(other, now);
  if (url.searchParams.get('here') === '1') await chat.markHere(db, meId, near.mine, now);
  const pulse = beat?.at ?? 0;
  const extra = view.rich && pulse === known ? { pulse } : await chatMarks(db, a, b, view.rich, pulse);
  if (url.searchParams.get('read') === '1') {
    await db.prepare(`INSERT INTO chat_state (member, other, read_at) VALUES (?1, ?2, ?3)
      ON CONFLICT(member, other) DO UPDATE SET read_at = excluded.read_at`).bind(meId, other, now).run().catch(() => null);
  }
  return json({ messages: order === 'DESC' ? messages.reverse() : messages, hasMore: older,
    friendReadAt: friend.receipts ? state?.read_at ?? 0 : 0, friendTyping: Boolean(friend.typing && state && now - state.typing_at < 7_000),
    ...(opening && { myReadAt: mine?.read_at ?? 0 }), ...extra,
    ...(view.rich && { level: CHAT_LEVEL, now, friendOnline: friend.online, friendSeenAt: friend.seenAt, receipts: friend.receipts,
      ...(opening && { pinned: (prefs?.pinned_at ?? 0) > 0, mutedUntil: prefs?.muted_until ?? 0 }) }) });
}

/** Son 200 mesajdaki tepkiler, geri alınan ve düzeltilen mesajlar. Tablolar yoksa (şema eski) boş geçer. */
async function chatMarks(db, a, b, rich, pulse) {
  const [hearts, removed, edits] = await Promise.all([
    db.prepare(`SELECT h.message_id, h.member${rich ? ', e.emoji' : ''} FROM direct_message_hearts h JOIN direct_messages m ON m.id = h.message_id
      ${rich ? 'LEFT JOIN direct_message_reactions e ON e.message_id = h.message_id AND e.member = h.member' : ''}
      WHERE m.a = ?1 AND m.b = ?2 AND m.seq > coalesce((SELECT seq FROM direct_messages WHERE a = ?1 AND b = ?2 ORDER BY seq DESC LIMIT 1 OFFSET 200), 0)`)
      .bind(a, b).all().then((r) => r.results).catch(() => []),
    rich ? db.prepare('SELECT message_id FROM direct_message_unsent WHERE a = ?1 AND b = ?2 ORDER BY at DESC LIMIT 200')
      .bind(a, b).all().then((r) => r.results).catch(() => []) : [],
    rich ? chat.recentEdits(db, a, b) : [],
  ]);
  const heartMap = {}, emojis = {};
  for (const row of hearts) {
    (heartMap[row.message_id] ??= []).push(row.member);
    if (row.emoji) (emojis[row.message_id] ??= {})[row.member] = row.emoji;
  }
  return { hearts: heartMap, ...(rich && { emojis, unsent: removed.map((row) => row.message_id), edits, pulse }) };
}
const touchChat = (db, a, b, now) => db.prepare(`INSERT INTO chat_pulse (a, b, at) VALUES (?1, ?2, ?3)
  ON CONFLICT(a, b) DO UPDATE SET at = max(excluded.at, at + 1)`).bind(a, b, now);

/** Mesaja tepki: kişi başına bir tane. Kalp dışındakiler ayrıca direct_message_reactions'ta durur. */
async function reactToMessage(db, a, b, id, member, body, now) {
  if (!validMessageId(id)) return fail(404, 'Mesaj bulunamadı.');
  const emoji = body?.emoji ?? REACTIONS[0];
  if (!REACTIONS.includes(emoji)) return fail(400, 'Bu tepki desteklenmiyor.');
  const found = await db.prepare(`SELECT x.message_id AS unsent FROM direct_messages m LEFT JOIN direct_message_unsent x ON x.message_id = m.id
    WHERE m.id = ?3 AND m.a = ?1 AND m.b = ?2 AND EXISTS (${CHAT_ALLOWED})`).bind(a, b, id).first();
  if (!found || found.unsent) return fail(404, 'Mesaj bulunamadı.');
  const plain = db.prepare('DELETE FROM direct_message_reactions WHERE message_id = ?1 AND member = ?2').bind(id, member);
  await db.batch([
    ...(body?.on === false ? [plain, db.prepare('DELETE FROM direct_message_hearts WHERE message_id = ?1 AND member = ?2').bind(id, member)] : [
      db.prepare('INSERT OR IGNORE INTO direct_message_hearts (message_id, member, created_at) VALUES (?1, ?2, ?3)').bind(id, member, now),
      emoji === REACTIONS[0] ? plain : db.prepare(`INSERT INTO direct_message_reactions (message_id, member, emoji) VALUES (?1, ?2, ?3)
        ON CONFLICT(message_id, member) DO UPDATE SET emoji = excluded.emoji`).bind(id, member, emoji),
    ]),
    touchChat(db, a, b, now),
  ]);
  return json({ ok: true });
}

/**
 * Kendi mesajını iki taraftan geri al. Satır kalır (sohbet sırası ve alıntılar bozulmasın), içeriği silinir.
 * Şikâyet edilmiş mesajın metni ve ekleri inceleme bitene kadar saklanır; sohbette yine de kimse göremez.
 */
async function unsendMessage(db, a, b, id, member, now) {
  if (!validMessageId(id)) return fail(404, 'Mesaj bulunamadı.');
  const row = await db.prepare(`SELECT m.body, x.message_id AS unsent, EXISTS (SELECT 1 FROM flags WHERE target = 'message:' || m.id) AS flagged
    FROM direct_messages m LEFT JOIN direct_message_unsent x ON x.message_id = m.id
    WHERE m.id = ?3 AND m.a = ?1 AND m.b = ?2 AND m.sender = ?4`).bind(a, b, id, member).first();
  if (!row) return fail(404, 'Mesaj bulunamadı.');
  if (row.unsent) return json({ ok: true });
  const drop = (table) => db.prepare(`DELETE FROM ${table} WHERE message_id = ?1`).bind(id);
  await db.batch([
    db.prepare('INSERT OR IGNORE INTO direct_message_unsent (a, b, message_id, at, kept) VALUES (?1, ?2, ?3, ?4, ?5)').bind(a, b, id, now, row.flagged ? row.body : null),
    db.prepare('UPDATE direct_messages SET body = ?2 WHERE id = ?1').bind(id, UNSENT_TEXT),
    ...(row.flagged ? [] : [drop('direct_message_photos'), drop('direct_message_voices')]),
    drop('direct_message_hearts'), drop('direct_message_reactions'), drop('direct_message_replies'), drop('direct_message_stories'),
    touchChat(db, a, b, now),
  ]);
  return json({ ok: true });
}

async function readFriendMessagePhoto(db, a, b, id) {
  if (!validMessageId(id)) return fail(404, 'Fotoğraf bulunamadı.');
  const row = await db.prepare(`SELECT p.data_base64 FROM direct_messages m JOIN direct_message_photos p ON p.message_id = m.id
    WHERE m.a = ?1 AND m.b = ?2 AND m.id = ?3 AND EXISTS (${CHAT_ALLOWED})
      AND NOT EXISTS (SELECT 1 FROM direct_message_unsent WHERE message_id = m.id)`).bind(a, b, id).first();
  if (!row) return fail(404, 'Fotoğraf bulunamadı.');
  const bytes = decodePhoto(row.data_base64);
  return new Response(bytes, { headers: { ...cors, 'Content-Type': 'image/jpeg', 'Content-Length': String(bytes.length),
    'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Authorization' } });
}

async function readFriendMessageVoice(db, a, b, id) {
  if (!validMessageId(id)) return fail(404, 'Ses bulunamadı.');
  const row = await db.prepare(`SELECT v.data_base64 FROM direct_messages m JOIN direct_message_voices v ON v.message_id = m.id
    WHERE m.a = ?1 AND m.b = ?2 AND m.id = ?3 AND EXISTS (${CHAT_ALLOWED})
      AND NOT EXISTS (SELECT 1 FROM direct_message_unsent WHERE message_id = m.id)`).bind(a, b, id).first();
  if (!row) return fail(404, 'Ses bulunamadı.');
  const bytes = decodePhoto(row.data_base64);
  return new Response(bytes, { headers: { ...cors, 'Content-Type': 'audio/mp4', 'Content-Length': String(bytes.length),
    'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', Vary: 'Authorization' } });
}

/** Yazılı ve fotoğraflı mesajın gövdesi (JSON): { text, clientId, replyTo?, photo? }. Hatalıysa `error` yanıtı döner. */
async function readTextMessage(request, withPhoto) {
  let data;
  try {
    data = await readMessageBody(request, (withPhoto ? MAX_DIRECT_PHOTO_BASE64 : 0) + MAX_DIRECT_MESSAGE_BODY);
  } catch (error) {
    return { error: error instanceof RangeError ? fail(413, withPhoto ? 'Fotoğraf en fazla 900 KB olabilir.' : 'Mesaj çok uzun.') : fail(400, 'Mesaj okunamadı.') };
  }
  const text = withPhoto ? data?.text ?? '' : data?.text;
  if (typeof text !== 'string' || text.length > MAX_DIRECT_MESSAGE) return { error: fail(400, 'Mesaj en fazla 1000 karakter olabilir.') };
  const caption = cleanText(text, MAX_DIRECT_MESSAGE);
  if (!caption && !withPhoto) return { error: fail(400, 'Mesaj yaz.') };
  if (caption && offensive(caption)) return { error: fail(400, 'Mesajda uygunsuz ifade var.') };
  const message = { clientId: data?.clientId, replyTo: data?.replyTo, story: data?.story, caption, body: caption ?? 'Fotoğraf' };
  if (!withPhoto) return message;
  const { base64, mimeType, width, height } = data.photo ?? {};
  if (typeof base64 !== 'string' || !base64.length || mimeType !== 'image/jpeg') return { error: fail(415, 'JPEG fotoğraf seç.') };
  if (base64.length > MAX_DIRECT_PHOTO_BASE64) return { error: fail(413, 'Fotoğraf en fazla 900 KB olabilir.') };
  let bytes;
  try { bytes = decodePhoto(base64); } catch { return { error: fail(415, 'JPEG fotoğraf okunamadı.') }; }
  if (bytes.length > MAX_DIRECT_PHOTO_BYTES) return { error: fail(413, 'Fotoğraf en fazla 900 KB olabilir.') };
  const size = jpegSize(bytes);
  if (!size) return { error: fail(415, 'JPEG fotoğraf okunamadı.') };
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1
      || Math.max(width, height) > MAX_DIRECT_PHOTO_SIDE || width * height > MAX_DIRECT_PHOTO_PIXELS) {
    return { error: fail(400, 'Fotoğrafın boyutları desteklenmiyor. Daha küçük bir fotoğraf seç.') };
  }
  if (!(width === size.width && height === size.height) && !(height === size.width && width === size.height)) return { error: fail(400, 'Fotoğrafın ölçüleri geçersiz.') };
  return { ...message, photo: { base64, width, height, hash: await sha256(bytes), has_caption: caption ? 1 : 0 } };
}

/** Sesli mesaj: ham M4A gövde; süre ve ses yükseklikleri adreste. */
async function readVoiceMessage(request, url) {
  const ms = Math.round(cleanNumber(url.searchParams.get('ms'), 300, MAX_DIRECT_VOICE_MS) ?? 0);
  if (!ms) return { error: fail(400, 'Sesli mesajın süresi geçersiz.') };
  const wave = url.searchParams.get('wave') ?? '';
  if (!/^[0-9a-z]{0,64}$/.test(wave)) return { error: fail(400, 'Sesli mesaj okunamadı.') };
  if (!/^audio\/(mp4|m4a|x-m4a|aac)$/.test((request.headers.get('content-type') ?? '').split(';')[0].trim())) return { error: fail(415, 'Sesli mesaj okunamadı.') };
  let bytes;
  try { bytes = await readBytes(request, MAX_DIRECT_VOICE_BYTES); } catch (error) {
    return { error: error instanceof RangeError ? fail(413, 'Sesli mesaj çok uzun.') : fail(400, 'Sesli mesaj okunamadı.') };
  }
  // MP4 kabı: ilk kutunun adı "ftyp".
  if (bytes.length < 200 || String.fromCharCode(...bytes.subarray(4, 8)) !== 'ftyp') return { error: fail(415, 'Sesli mesaj okunamadı.') };
  return { clientId: url.searchParams.get('clientId'), replyTo: url.searchParams.get('replyTo') ?? undefined, caption: null, body: voiceText(ms),
    voice: { ms, wave, base64: encodeBase64(bytes), hash: await sha256(bytes) } };
}

/** `kind`: text, photo, voice. */
async function writeFriendMessage(request, env, url, a, b, member, now, kind, ctx, sender) {
  const db = env.DB;
  const view = { ...chatView(url), ...(kind === 'photo' && { photos: true }) };
  if (kind !== 'text' && !await db.prepare(CHAT_ALLOWED).bind(a, b).first()) return chatForbidden();
  const { error, clientId, replyTo, story, caption, body, photo, voice } = kind === 'voice' ? await readVoiceMessage(request, url) : await readTextMessage(request, kind === 'photo');
  if (error) return error;
  if (typeof clientId !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(clientId)) return fail(400, 'Geçersiz mesaj kimliği');
  if (replyTo !== undefined && replyTo !== null && !validMessageId(replyTo)) return fail(400, 'Yanıtlanan mesaj bulunamadı.');

  if (story !== undefined && story !== null && !validMessageId(story)) return fail(400, 'Hikâye bulunamadı.');

  // Fotoğraf ve sesin eski istemcilerde görünen metni de `body`dedir ("Fotoğraf", "🎤 Sesli mesaj · 0:12").
  const findPrevious = () => db.prepare(`WITH allowed AS (${CHAT_ALLOWED})
    SELECT m.id, m.sender, m.body, m.created_at, p.content_hash AS photo_hash, v.content_hash AS voice_hash, ${MESSAGE_EXTRAS}
    FROM allowed LEFT JOIN direct_messages m ON m.a = ?1 AND m.b = ?2 AND m.sender = ?3 AND m.client_id = ?4
    ${MESSAGE_JOINS('m')}`).bind(a, b, member, clientId).first();
  function duplicate(row) {
    if (!row) return chatForbidden();
    const same = row.id && (row.unsent || row.edited || (row.body === body && (row.photo_hash ?? null) === (photo?.hash ?? null) && (row.voice_hash ?? null) === (voice?.hash ?? null)
      && (!photo || (row.width === photo.width && row.height === photo.height && row.has_caption === photo.has_caption))));
    if (!same) return fail(409, 'Mesaj kimliği daha önce kullanılmış.');
    return json({ message: messageView(row, view) });
  }
  const previous = await findPrevious();
  if (!previous) return chatForbidden();
  if (previous.id) return duplicate(previous);
  if (await limited(env, 'message', member, 30, 60_000)) return fail(429, 'Çok hızlı mesaj gönderdin. Biraz sonra tekrar dene.');
  if (photo && await limited(env, 'message-photo', member, 60, 3_600_000)) return fail(429, 'Fotoğraf gönderme sınırına ulaştın. Daha sonra tekrar dene.');
  if (voice && voice.ms > FREE_VOICE_MS + 1_000 && freeTier(env, sender)) return json({ error: 'Ücretsiz hesapta sesli mesaj en çok 1 dakika.', plus: true }, 403);
  if (voice && await limited(env, 'message-voice', member, 40, 3_600_000)) return fail(429, 'Sesli mesaj gönderme sınırına ulaştın. Daha sonra tekrar dene.');

  const id = newId();
  const [sent] = await db.batch([
    db.prepare(`INSERT INTO direct_messages (id, a, b, sender, client_id, body, created_at)
      SELECT ?3, ?1, ?2, ?4, ?5, ?6, ?7 WHERE EXISTS (${CHAT_ALLOWED})
      ON CONFLICT(sender, client_id) DO NOTHING`).bind(a, b, id, member, clientId, body, now),
    ...(photo ? [db.prepare(`INSERT INTO direct_message_photos (message_id, width, height, has_caption, content_hash, data_base64)
      SELECT id, ?2, ?3, ?4, ?5, ?6 FROM direct_messages WHERE id = ?1`).bind(id, photo.width, photo.height, photo.has_caption, photo.hash, photo.base64)] : []),
    ...(voice ? [db.prepare(`INSERT INTO direct_message_voices (message_id, ms, wave, content_hash, data_base64)
      SELECT id, ?2, ?3, ?4, ?5 FROM direct_messages WHERE id = ?1`).bind(id, voice.ms, voice.wave, voice.hash, voice.base64)] : []),
    // Yalnız aynı sohbetteki bir mesaj yanıtlanabilir; başka bir kimlik gelirse mesaj alıntısız gider.
    ...(replyTo ? [db.prepare(`INSERT INTO direct_message_replies (message_id, reply_to)
      SELECT m.id, q.id FROM direct_messages m JOIN direct_messages q ON q.id = ?2 AND q.a = ?3 AND q.b = ?4 WHERE m.id = ?1`).bind(id, replyTo, a, b)] : []),
    // Yalnız karşıdakinin yayındaki hikâyesi: başka bir kimlik gelirse düz mesaj gider.
    ...(story ? [db.prepare(`INSERT INTO direct_message_stories (message_id, post)
      SELECT m.id, p.id FROM direct_messages m JOIN posts p ON p.id = ?2 AND p.story = 1 AND p.author = ?3 AND p.created_at > ?4 WHERE m.id = ?1`)
      .bind(id, story, member === a ? b : a, now - STORY_MS)] : []),
  ]);
  const saved = await findPrevious();
  if (!sent.meta.changes || !saved?.id) return duplicate(saved);
  const other = member === a ? b : a;
  // Gönderen yazmayı bitirdi; alıcıya bildirim (aynı kişiden dakikada en çok 4).
  await db.prepare('UPDATE chat_state SET typing_at = 0 WHERE member = ?1 AND other = ?2').bind(member, other).run().catch(() => null);
  if (sender && !await chat.isMuted(db, other, member, now) && !await limited(env, 'push-message', member + ':' + other, 4, 60_000)) {
    await notifyUser(env, ctx, { to: other, from: member, topic: 'message', kind: 'message',
      vars: { name: sender.name, photo: Boolean(photo), voice: voice?.ms, text: clip(photo ? caption : body, 140) }, data: { type: 'message', userId: member } });
  }
  return json({ message: messageView(saved, view) }, 201);
}

async function who(request, env) {
  return (await sha256((env.SALT ?? 'orvian') + (request.headers.get('cf-connecting-ip') ?? 'yok'))).slice(0, 24);
}

/** true: sınır aşıldı. `windowMs` dilimi içinde en çok `max` işlem. */
// ---------- otel fiyatları (Booking.com Demand API 3.3)
const STAY_CURRENCIES = new Set(['TRY', 'EUR', 'USD', 'GBP']);
const STAY_PLATFORMS = new Set(['ios', 'android', 'desktop', 'mobile', 'tablet']);
function stayDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(Number(date)) && date.toISOString().slice(0, 10) === value ? Number(date) : NaN;
}
function validStayRequest(input, now) {
  if (!input || typeof input !== 'object') return false;
  const { latitude, longitude, checkin, checkout, adults, rooms, currency } = input;
  const day = 86_400_000, first = stayDate(checkin), last = stayDate(checkout), today = Math.floor(now / day) * day;
  return Number.isFinite(latitude) && Math.abs(latitude) <= 90 && Number.isFinite(longitude) && Math.abs(longitude) <= 180
    && first >= today - day && last <= today + 500 * day && last - first >= day && last - first <= 90 * day
    && Number.isInteger(adults) && adults >= 1 && adults <= 8 && Number.isInteger(rooms) && rooms >= 1 && rooms <= Math.min(adults, 4)
    && STAY_CURRENCIES.has(currency);
}
function stayText(value) {
  if (typeof value === 'string') return value.trim();
  if (!value || typeof value !== 'object') return '';
  return [value['tr-tr'], value.tr, value['en-gb'], value['en-us'], ...Object.values(value)]
    .find((item) => typeof item === 'string' && item.trim())?.trim() ?? '';
}
function stayPrice(item) {
  const total = item.price?.total;
  for (const [field, currency] of [['booker_currency', item.currency?.booker], ['accommodation_currency', item.currency?.accommodation]]) {
    if (Number.isFinite(total?.[field]) && total[field] > 0 && /^[A-Z]{3}$/.test(currency ?? '')) return { total: total[field], currency };
  }
}
async function lookupStays(stay, config) {
  async function demand(path, body) {
    const response = await fetch('https://demandapi.booking.com/3.3' + path, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + config.token, 'X-Affiliate-Id': config.affiliate, 'Content-Type': 'application/json' },
      body: JSON.stringify(body), signal: AbortSignal.timeout(8_000),
    });
    if (!response.ok) throw new Error('Booking HTTP ' + response.status);
    const { data } = await response.json();
    if (!Array.isArray(data)) throw new Error('Booking yanıt biçimi');
    return data;
  }
  const found = await demand('/accommodations/search', {
    booker: { country: config.bookerCountry, platform: STAY_PLATFORMS.has(stay.platform) ? stay.platform : 'mobile' },
    checkin: stay.checkin, checkout: stay.checkout,
    coordinates: { latitude: stay.latitude, longitude: stay.longitude, radius: Math.min(25, Math.max(2, Number(stay.radius) || 10)) },
    guests: { number_of_adults: stay.adults, number_of_rooms: stay.rooms },
    currency: stay.currency, rows: 40, sort: { by: 'price', direction: 'ascending' },
  });
  const valid = found.flatMap((item) => {
    const price = stayPrice(item);
    return Number.isSafeInteger(item.id) && item.id > 0 && price && /^https:\/\/(?:www\.)?booking\.com\//i.test(item.url ?? '')
      ? [{ id: item.id, url: item.url, ...price }] : [];
  });
  if (!valid.length) return [];
  const details = await demand('/accommodations/details', { accommodations: [...new Set(valid.map((item) => item.id))], languages: ['tr-tr', 'en-gb'] });
  const byId = new Map(details.map((item) => [item.id, item]));
  return valid.flatMap((offer) => {
    const info = byId.get(offer.id);
    const name = stayText(info?.name);
    if (!name) return [];
    const point = info?.location?.coordinates;
    const stars = Number(info?.rating?.stars);
    const review = Number(info?.rating?.review_score);
    return [{ ...offer, name, address: stayText(info?.location?.address) || undefined,
      latitude: Number.isFinite(point?.latitude) ? point.latitude : undefined, longitude: Number.isFinite(point?.longitude) ? point.longitude : undefined,
      stars: Number.isFinite(stars) && stars > 0 ? stars : undefined, review: Number.isFinite(review) && review > 0 ? review : undefined }];
  });
}

async function limited(env, action, subject, max, windowMs) {
  const slot = Math.floor(Date.now() / windowMs);
  const row = await env.DB.prepare('INSERT INTO rate (key, count, until) VALUES (?1, 1, ?2) ON CONFLICT(key) DO UPDATE SET count = count + 1 RETURNING count')
    .bind(action + ':' + subject + ':' + slot, (slot + 1) * windowMs).first();
  return (row?.count ?? 0) > max;
}

class Suspended extends Error {}
async function checkAccount(env, member) {
  if (await env.DB.prepare('SELECT 1 FROM suspended_accounts WHERE member=?').bind(member).first()) throw new Suspended();
}
async function authenticate(request, env) {
  const header = request.headers.get('Authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  if (token.length < 20) return null;
  const hash = await sha256(token);
  let user = await env.DB.prepare(`SELECT u.*, ${PLUS} FROM users u WHERE u.token_hash = ?1`).bind(hash).first();
  // Ek cihaz anahtarları (Google ile başka cihazdan giriş). Tablo henüz kurulmadıysa yok sayılır.
  if (!user) user = await env.DB.prepare(`SELECT u.*, ${PLUS} FROM tokens t JOIN users u ON u.id = t.user WHERE t.hash = ?1`).bind(hash).first().catch(() => null);
  if (user) await checkAccount(env, user.id);
  if (user && !canBuyOn(request.headers)) user.noStore = true;
  if (user && (!user.seen_at || Date.now() - user.seen_at > 3_600_000)) {
    await env.DB.prepare('UPDATE users SET seen_at = ?2 WHERE id = ?1').bind(user.id, Date.now()).run();
  }
  return user;
}

// ---------- Google ID token doğrulaması (https://developers.google.com/identity/sign-in/ios/backend-auth)
const GOOGLE_ISSUERS = new Set(['accounts.google.com', 'https://accounts.google.com']);
const GOOGLE_CERTS = 'https://www.googleapis.com/oauth2/v3/certs';
let googleKeys = { until: 0, fetched: 0, keys: new Map() };

function base64UrlBytes(text) {
  const binary = atob(text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (text.length % 4)) % 4));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}
const base64UrlJson = (text) => JSON.parse(new TextDecoder().decode(base64UrlBytes(text)));

/** Google'ın imza anahtarı (kid). Anahtarlar Cache-Control süresince bellekte; bilinmeyen kid en çok dakikada bir yeniden çekilir. */
async function googleKey(kid) {
  const now = Date.now();
  if (now > googleKeys.until || (!googleKeys.keys.has(kid) && now - googleKeys.fetched > 60_000)) {
    const response = await fetch(GOOGLE_CERTS);
    if (!response.ok) throw new Error('Google anahtarları alınamadı: ' + response.status);
    const { keys } = await response.json();
    const maxAge = Number(/max-age=(\d+)/.exec(response.headers.get('cache-control') ?? '')?.[1] ?? 3600);
    const map = new Map();
    for (const jwk of Array.isArray(keys) ? keys : []) {
      if (jwk?.kty !== 'RSA' || typeof jwk.kid !== 'string') continue;
      map.set(jwk.kid, await crypto.subtle.importKey('jwk', { kty: 'RSA', n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
        { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']));
    }
    googleKeys = { until: now + Math.min(Math.max(maxAge, 60), 86_400) * 1000, fetched: now, keys: map };
  }
  return googleKeys.keys.get(kid);
}

/** Geçerli bir Google ID token'ının gövdesi; geçersizse null. `audiences`: kabul edilen OAuth istemci kimlikleri. */
async function verifyGoogleToken(token, audiences) {
  if (typeof token !== 'string' || token.length > 4096) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const header = base64UrlJson(parts[0]);
    const claims = base64UrlJson(parts[1]);
    if (header.alg !== 'RS256' || typeof header.kid !== 'string') return null;
    const key = await googleKey(header.kid);
    if (!key) return null;
    const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, base64UrlBytes(parts[2]), new TextEncoder().encode(parts[0] + '.' + parts[1]));
    if (!valid) return null;
    const now = Date.now() / 1000;
    const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (!GOOGLE_ISSUERS.has(claims.iss)) return null;
    if (!aud.some((value) => audiences.includes(value))) return null;
    if (typeof claims.exp !== 'number' || claims.exp < now - 60) return null;
    if (typeof claims.iat === 'number' && claims.iat > now + 300) return null;
    if (typeof claims.sub !== 'string' || !/^\d{1,64}$/.test(claims.sub)) return null;
    return claims;
  } catch (error) {
    if (String(error?.message ?? '').startsWith('Google anahtarları')) throw error;
    return null;
  }
}

/** Bir profile yeni cihaz anahtarı verir; profil başına en yeni 10 anahtar tutulur. */
async function issueToken(env, userId) {
  await checkAccount(env, userId);
  const token = randomToken();
  await env.DB.batch([
    env.DB.prepare('INSERT INTO tokens (hash, user, created_at) VALUES (?1, ?2, ?3)').bind(await sha256(token), userId, Date.now()),
    env.DB.prepare('DELETE FROM tokens WHERE user = ?1 AND hash NOT IN (SELECT hash FROM tokens WHERE user = ?1 ORDER BY created_at DESC LIMIT 10)').bind(userId),
  ]);
  return token;
}

// ---------- Apple ile giriş (https://developer.apple.com/documentation/sign_in_with_apple/verifying_a_user)
const APPLE_KEYS_URL = 'https://appleid.apple.com/auth/keys';
let appleKeys = { until: 0, fetched: 0, keys: new Map() };

async function appleKey(kid) {
  const now = Date.now();
  if (now > appleKeys.until || (!appleKeys.keys.has(kid) && now - appleKeys.fetched > 60_000)) {
    const response = await fetch(APPLE_KEYS_URL);
    if (!response.ok) throw new Error('Apple anahtarları alınamadı: ' + response.status);
    const { keys } = await response.json();
    const map = new Map();
    for (const jwk of Array.isArray(keys) ? keys : []) {
      if (jwk?.kty !== 'RSA' || typeof jwk.kid !== 'string') continue;
      map.set(jwk.kid, await crypto.subtle.importKey('jwk', { kty: 'RSA', n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
        { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']));
    }
    appleKeys = { until: now + 6 * 3_600_000, fetched: now, keys: map };
  }
  return appleKeys.keys.get(kid);
}

/** Apple identityToken'ı doğrular; `aud` uygulamanın paket kimliği (APPLE_AUDIENCES, yoksa dev.evocorp.orvian). */
async function verifyAppleToken(token, audiences) {
  if (typeof token !== 'string' || token.length > 4096) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const header = base64UrlJson(parts[0]);
    const claims = base64UrlJson(parts[1]);
    if (header.alg !== 'RS256' || typeof header.kid !== 'string') return null;
    const key = await appleKey(header.kid);
    if (!key) return null;
    const valid = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, base64UrlBytes(parts[2]), new TextEncoder().encode(parts[0] + '.' + parts[1]));
    if (!valid) return null;
    const now = Date.now() / 1000;
    const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (claims.iss !== 'https://appleid.apple.com') return null;
    if (!aud.some((value) => audiences.includes(value))) return null;
    if (typeof claims.exp !== 'number' || claims.exp < now - 60) return null;
    if (typeof claims.sub !== 'string' || !/^[\w.]{6,128}$/.test(claims.sub)) return null;
    return claims;
  } catch (error) {
    if (String(error?.message ?? '').startsWith('Apple anahtarları')) throw error;
    return null;
  }
}

// ---------- Apple izninin geri alınması (hesap silinince; App Store 5.1.1(v), Apple TN3194)
// Sırlar: APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_PRIVATE_KEY (Apple Developer › Keys › "Sign in with Apple" anahtarının .p8 içeriği).
// İsteğe bağlı APPLE_CLIENT_ID (yoksa dev.evocorp.orvian). Sırlar yoksa uç 501 döner; uygulama silmeyi yine tamamlar.
function base64UrlFrom(bytes) {
  let text = '';
  for (const byte of bytes) text += String.fromCharCode(byte);
  return btoa(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Apple'ın istediği 5 dakikalık ES256 istemci sırrı (JWT). */
async function appleClientSecret(env, clientId) {
  const pem = String(env.APPLE_PRIVATE_KEY).replace(/\\n/g, '\n').replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(pem), (char) => char.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const now = Math.floor(Date.now() / 1000);
  const part = (value) => base64UrlFrom(new TextEncoder().encode(JSON.stringify(value)));
  const unsigned = part({ alg: 'ES256', kid: String(env.APPLE_KEY_ID) }) + '.'
    + part({ iss: String(env.APPLE_TEAM_ID), iat: now, exp: now + 300, aud: 'https://appleid.apple.com', sub: clientId });
  const signature = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(unsigned)));
  return unsigned + '.' + base64UrlFrom(signature);
}

/** Yetki kodunu anahtara çevirip Apple'da geri alır. 'unconfigured' | 'invalid' | 'failed' | 'revoked'. */
async function revokeAppleAuthorization(env, code) {
  if (!env.APPLE_TEAM_ID || !env.APPLE_KEY_ID || !env.APPLE_PRIVATE_KEY) return 'unconfigured';
  const clientId = String(env.APPLE_CLIENT_ID ?? 'dev.evocorp.orvian');
  const secret = await appleClientSecret(env, clientId);
  const form = (values) => ({ method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(values).toString() });
  const exchanged = await fetch('https://appleid.apple.com/auth/token',
    form({ client_id: clientId, client_secret: secret, code, grant_type: 'authorization_code' }));
  if (!exchanged.ok) return 'invalid';
  const tokens = await exchanged.json().catch(() => ({}));
  const token = tokens.refresh_token ?? tokens.access_token;
  if (typeof token !== 'string') return 'invalid';
  const revoked = await fetch('https://appleid.apple.com/auth/revoke', form({
    client_id: clientId, client_secret: secret, token, token_type_hint: tokens.refresh_token ? 'refresh_token' : 'access_token',
  }));
  return revoked.ok ? 'revoked' : 'failed';
}

// ---------- e-posta hesabı: şifre özeti, tek kullanımlık kodlar, posta gönderimi
// Şifre PBKDF2-SHA256 (Workers'ın izin verdiği en çok 100.000 tur) + hesaba özel rastgele tuzla saklanır.
const PBKDF2_ROUNDS = 100_000;
const CODE_MS = 15 * 60_000;
const normalizeEmail = (value) => String(value ?? '').trim().toLocaleLowerCase('en-US');
const validEmail = (value) => value.length <= 160 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value);
const hexOf = (buffer) => [...new Uint8Array(buffer)].map((b) => b.toString(16).padStart(2, '0')).join('');

// The same atomic cleanup applies to account owners and console operators.
function accountDeletion(db,meId) {
  return [
    db.prepare("DELETE FROM flags WHERE target='user:'||?1 OR target IN (SELECT 'photo:'||id FROM place_photos WHERE owner=?1 UNION ALL SELECT 'post:'||id FROM posts WHERE author=?1 UNION ALL SELECT 'comment:'||id FROM comments WHERE author=?1 OR post IN (SELECT id FROM posts WHERE author=?1))").bind(meId),
    db.prepare("DELETE FROM flags WHERE target IN (SELECT 'message:'||id FROM direct_messages WHERE a=?1 OR b=?1 UNION ALL SELECT 'reply:'||id FROM journey_replies WHERE member=?1 OR card IN (SELECT id FROM journey_cards WHERE owner=?1) UNION ALL SELECT 'journey:'||id FROM journey_cards WHERE owner=?1)").bind(meId),
    db.prepare('DELETE FROM chat_state WHERE member=?1 OR other=?1').bind(meId),
    db.prepare('DELETE FROM chat_pulse WHERE a=?1 OR b=?1').bind(meId),
    db.prepare('DELETE FROM chat_prefs WHERE member=?1 OR other=?1').bind(meId),
    db.prepare('DELETE FROM chat_presence WHERE member=?1').bind(meId),
    db.prepare('DELETE FROM direct_message_hearts WHERE member=?1').bind(meId),
    db.prepare('DELETE FROM direct_message_reactions WHERE member=?1').bind(meId),
    db.prepare('DELETE FROM direct_messages WHERE a=?1 OR b=?1').bind(meId),
    db.prepare('DELETE FROM likes WHERE user = ?1 OR post IN (SELECT id FROM posts WHERE author = ?1)').bind(meId),
    db.prepare('DELETE FROM comment_likes WHERE user = ?1 OR comment IN (SELECT id FROM comments WHERE author = ?1 OR post IN (SELECT id FROM posts WHERE author = ?1))').bind(meId),
    db.prepare('UPDATE comments SET parent=NULL WHERE parent IN (SELECT id FROM comments WHERE author=?1)').bind(meId),
    db.prepare('DELETE FROM comments WHERE author = ?1 OR post IN (SELECT id FROM posts WHERE author = ?1)').bind(meId),
    ...dropMember(db, meId),
    db.prepare('DELETE FROM posts WHERE author = ?1').bind(meId),
    db.prepare('DELETE FROM place_photos WHERE owner = ?1').bind(meId),
    db.prepare('DELETE FROM media_parts WHERE id IN (SELECT id FROM media WHERE owner = ?1)').bind(meId),
    db.prepare('DELETE FROM media WHERE owner = ?1').bind(meId),
    db.prepare('DELETE FROM visit_shares WHERE member = ?1').bind(meId),
    db.prepare('DELETE FROM friendships WHERE a = ?1 OR b = ?1').bind(meId),
    db.prepare('DELETE FROM blocks WHERE user = ?1 OR blocked = ?1').bind(meId),
    db.prepare('DELETE FROM flags WHERE reporter = ?1').bind(meId),
    ...tripTables(db, meId),
    ...leaveGroups(db, meId),
    db.prepare('DELETE FROM push_tokens WHERE user = ?1').bind(meId),
    db.prepare('DELETE FROM identities WHERE user = ?1').bind(meId),
    db.prepare('DELETE FROM media_parts WHERE id IN (SELECT media FROM backup_photos WHERE user = ?1)').bind(meId),
    db.prepare('DELETE FROM backup_photos WHERE user = ?1').bind(meId),
    db.prepare('DELETE FROM backup_parts WHERE user = ?1').bind(meId),
    db.prepare('DELETE FROM backups WHERE user = ?1').bind(meId),
    db.prepare('DELETE FROM email_codes WHERE user = ?1 OR email IN (SELECT email FROM email_logins WHERE user = ?1)').bind(meId),
    db.prepare('DELETE FROM email_logins WHERE user = ?1').bind(meId),
    db.prepare('DELETE FROM tokens WHERE user = ?1').bind(meId),
    db.prepare("DELETE FROM sponsor_stats WHERE target = 'biz:' || ?1").bind(meId),
    db.prepare('DELETE FROM business_logos WHERE member = ?1').bind(meId),
    db.prepare('DELETE FROM business_accounts WHERE member = ?1').bind(meId),
    db.prepare('DELETE FROM account_roles WHERE member = ?1').bind(meId),
    db.prepare('DELETE FROM user_marks WHERE member = ?1').bind(meId),
    db.prepare('DELETE FROM age_confirmed WHERE member = ?1').bind(meId),
    db.prepare('DELETE FROM users WHERE id = ?1').bind(meId),
  ];
}

async function passwordHash(password, salt) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: new TextEncoder().encode(salt), iterations: PBKDF2_ROUNDS }, key, 256);
  return hexOf(bits);
}
function sameText(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
function validPassword(password) {
  return typeof password === 'string' && password.length >= 8 && password.length <= 200;
}

/**
 * Posta gönderimi. RESEND_API_KEY sırrı varsa Resend (ücretsiz: ayda 3.000, günde 100 posta; alan adı evocorp.dev
 * Resend'de doğrulanmış olmalı). Yoksa Cloudflare Email Sending bağı (EMAIL; ücretsiz planda yalnız doğrulanmış
 * adreslere gider). İkisi de yoksa (yerel deneme) posta konsola yazılır. Hata olursa fırlatır.
 */
async function sendMail(env, to, subject, text, html) {
  const from = env.MAIL_FROM ?? 'noreply@evocorp.dev';
  if (env.RESEND_API_KEY) {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + env.RESEND_API_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ from: 'Orvian <' + from + '>', to: [to], subject, text, html, reply_to: env.MAIL_REPLY_TO ?? 'iletisim@evocorp.dev' }),
    });
    if (!response.ok) throw new Error('Resend ' + response.status + ': ' + (await response.text()).slice(0, 300));
    return true;
  }
  if (!env.EMAIL?.send) { console.log('posta (gönderici yok)', to, subject, text); return false; }
  await env.EMAIL.send({ from: { name: 'Orvian', email: from }, to, subject, text, html });
  return true;
}

const MAIL_ORIGIN = 'https://orvian-api.burakhusta.workers.dev';
const escapeMail = (text) => String(text ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** Kod postası. kind: welcome (yeni hesap), verify (yeniden doğrulama), login (giriş), reset (şifre sıfırlama).
 *  Metinler `lang` dilinde (strings.js). Her postada afişlerden biri rastgele seçilir; renkler afişin gökyüzüne göre
 *  (serin mavi ya da sıcak şeftali). Yazılı afişte Türkçe "hoş geldin" var: öbür dillerde yazısız kırpım kullanılır. */
function codeMail(env, code, kind, name, pick = Math.random(), lang = 'tr') {
  const origin = env.PUBLIC_URL ?? MAIL_ORIGIN;
  const welcome = kind === 'welcome';
  const copy = mailText(lang, kind, name && name !== 'Gezgin' ? name.split(' ')[0] : '', code);
  const poster = welcome && lang === 'tr';

  const index = mailHeroes.length ? Math.floor(pick * mailHeroes.length) % mailHeroes.length : -1;
  const hero = index >= 0 ? mailHeroes[index] : null;
  const sky = hero?.sky ?? '#BFE6F8';
  const warm = parseInt(sky.slice(1, 3), 16) > parseInt(sky.slice(5, 7), 16);
  const t = warm
    ? { page: '#FBF4EE', soft: '#F7EDE6', cell: '#FFFFFF', line: '#EFE2D8', ink: '#3A1F4A', body: '#6B5A72', mute: '#A1909F', accent: '#E07A4F' }
    : { page: '#EEF6FB', soft: '#E6F2FA', cell: '#FFFFFF', line: '#DCEAF3', ink: '#0F1E3D', body: '#55657A', mute: '#94A2B3', accent: '#1F9D7A' };
  const font = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Helvetica,Arial,sans-serif";
  const digits = code.split('').map((digit) =>
    `<td style="padding:0 4px"><div style="width:44px;height:58px;line-height:58px;border-radius:16px;background:${t.cell};border:1px solid ${t.line};box-shadow:0 2px 0 ${t.line};font-family:${font};font-size:28px;font-weight:700;color:${t.ink};text-align:center">${digit}</div></td>`).join('');

  const top = poster && hero
    ? `<tr><td style="padding:0;font-size:0;line-height:0"><img src="${origin}/mail/w${index + 1}.jpg" width="560" alt="Orvian’a hoş geldin" style="display:block;border:0;width:100%;max-width:560px;height:auto"></td></tr>`
    : `<tr><td style="padding:26px 30px 0"><img src="${origin}/mail/logo.png" width="112" alt="Orvian" style="display:block;border:0;width:112px;height:auto"></td></tr>`
      + (hero ? `<tr><td align="center" style="padding:18px 30px 0"><img src="${origin}/mail/c${index + 1}.jpg" width="200" alt="" style="display:block;border:0;width:200px;height:auto;border-radius:28px"></td></tr>` : '');

  const perks = welcome ? `<tr><td style="padding:10px 26px 4px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${t.soft};border-radius:22px"><tr><td style="padding:18px 20px">
${copy.perks.map(([head, body], i) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
<td width="62" valign="middle" style="padding:${i ? 14 : 0}px 0 0"><img src="${origin}/mail/i-${['pin', 'route', 'stamp'][i]}-${warm ? 'warm' : 'cool'}.gif" width="48" height="48" alt="" style="display:block;border:0;width:48px;height:48px;border-radius:14px"></td>
<td valign="middle" style="padding:${i ? 14 : 0}px 0 0;font-family:${font}"><div style="font-size:15px;line-height:1.35;font-weight:700;color:${t.ink}">${head}</div><div style="font-size:13.5px;line-height:1.45;color:${t.body}">${body}</div></td></tr></table>`).join('\n')}
</td></tr></table></td></tr>` : '';

  const spaced = code.slice(0, 3) + ' ' + code.slice(3);
  const text = `${copy.title}\n\n${copy.lead}\n\n${copy.label}: ${spaced}\n\n${copy.validText} ${copy.ignore}\n\nOrvian · Beyond the Known.\nEvo Corp`;
  const html = `<!doctype html><html lang="${lang}" dir="${dirOf(lang)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only"><meta name="supported-color-schemes" content="light only"><title>${escapeMail(copy.title)}</title></head>
<body style="margin:0;padding:0;background:${t.page};-webkit-text-size-adjust:100%">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${copy.label}: ${spaced} · ${copy.validText}</div>
<table role="presentation" dir="${dirOf(lang)}" width="100%" cellpadding="0" cellspacing="0" style="background:${t.page}"><tr><td align="center" style="padding:28px 12px 36px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#FFFFFF;border-radius:32px;overflow:hidden;box-shadow:0 18px 50px rgba(15,30,61,0.08);font-family:${font}">
${top}
<tr><td style="padding:${poster ? 26 : 20}px 30px 0">
<h1 style="margin:0 0 8px;font-family:${font};font-size:26px;line-height:1.2;font-weight:800;letter-spacing:-0.4px;color:${t.ink}">${escapeMail(copy.title)}</h1>
<p style="margin:0;font-size:16px;line-height:1.55;color:${t.body}">${copy.lead}</p></td></tr>
<tr><td style="padding:22px 26px 4px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${t.soft};border-radius:24px"><tr><td align="center" style="padding:20px 10px 18px">
<div style="font-size:12px;letter-spacing:1.4px;text-transform:uppercase;font-weight:700;color:${t.accent};margin-bottom:12px">${copy.label}</div>
<table role="presentation" dir="ltr" cellpadding="0" cellspacing="0"><tr>${digits}</tr></table>
<div style="margin-top:14px;font-size:13px;line-height:1.4;color:${t.mute}">${copy.valid}</div>
</td></tr></table></td></tr>
${perks}
<tr><td style="padding:22px 30px 28px">
<div style="border-top:1px solid ${t.line};padding-top:18px;font-size:12.5px;line-height:1.6;color:${t.mute}">
${copy.ignore}<br>
<span style="color:${t.ink};font-weight:700">Orvian</span> · Beyond the Known. · Evo Corp</div></td></tr>
</table></td></tr></table></body></html>`;
  return { subject: copy.subject, text, html };
}

/** 6 haneli kod üretir, özetini saklar ve gönderir. Aynı amaç için önceki kod geçersiz olur. `options.lang`: posta dili. */
async function sendCode(env, email, purpose, user, options = {}) {
  // App Store inceleme hesabı e-posta kutusuna erişemez: sabit kod (REVIEW_CODE) geçerlidir, posta gönderilmez.
  if (reviewAccount(env, email)) return true;
  const code = String(100000 + (crypto.getRandomValues(new Uint32Array(1))[0] % 900000));
  const hash = await sha256((env.SALT ?? 'orvian') + ':' + purpose + ':' + email + ':' + code);
  await env.DB.prepare('INSERT INTO email_codes (email, purpose, hash, user, expires, tries) VALUES (?1, ?2, ?3, ?4, ?5, 0) ON CONFLICT(email, purpose) DO UPDATE SET hash = ?3, user = ?4, expires = ?5, tries = 0')
    .bind(email, purpose, hash, user ?? null, Date.now() + CODE_MS).run();
  const mail = codeMail(env, code, options.welcome ? 'welcome' : purpose, options.name, undefined, options.lang);
  return sendMail(env, email, mail.subject, mail.text, mail.html);
}

/**
 * App Store inceleme hesabı (sırlar: REVIEW_EMAIL, REVIEW_CODE — 6 hane). İkisi de tanımlıysa yalnız bu e-posta için
 * giriş/doğrulama kodu e-postaya gitmez, REVIEW_CODE kabul edilir. Şifre sıfırlama bu yoldan geçmez.
 */
function reviewAccount(env, email) {
  const review = normalizeEmail(env.REVIEW_EMAIL ?? '');
  return Boolean(review && /^\d{6}$/.test(String(env.REVIEW_CODE ?? '')) && email === review);
}

/** Kod doğruysa kaydı siler ve true döner. En çok 5 deneme. */
async function useCode(env, email, purpose, code) {
  if (purpose !== 'reset' && reviewAccount(env, email)) return sameText(String(code ?? '').replace(/\D/g, ''), String(env.REVIEW_CODE));
  const row = await env.DB.prepare('SELECT * FROM email_codes WHERE email = ?1 AND purpose = ?2').bind(email, purpose).first();
  if (!row || row.expires < Date.now() || row.tries >= 5) return false;
  const hash = await sha256((env.SALT ?? 'orvian') + ':' + purpose + ':' + email + ':' + String(code ?? '').replace(/\D/g, ''));
  if (!sameText(hash, row.hash)) {
    await env.DB.prepare('UPDATE email_codes SET tries = tries + 1 WHERE email = ?1 AND purpose = ?2').bind(email, purpose).run();
    return false;
  }
  await env.DB.prepare('DELETE FROM email_codes WHERE email = ?1 AND purpose = ?2').bind(email, purpose).run();
  return true;
}

// ---------- bulut yedeği: JSON gzip'lenip 1,5 MB'lık parçalarla saklanır (D1 satır sınırı 2 MB)
const MAX_BACKUP = 24_000_000;
const MAX_BACKUP_PHOTOS = 400;

async function gzip(bytes) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer());
}
async function gunzip(bytes) {
  return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
}

const mediaUrl = (origin, id) => (id ? origin + '/m/' + id : null);
const userView = (origin, row) => ({ id: row.id, name: row.name, handle: row.handle, avatar: mediaUrl(origin, faceOf(row)), bio: row.bio ?? null, ...plusOf(row) });

function handleFrom(text) {
  const base = fold(text).replace(/[^a-z0-9_.]+/g, '').replace(/^[._]+|[._]+$/g, '').slice(0, 18);
  return base.length >= 3 ? base : (base + 'gezgin').slice(0, 18);
}
async function uniqueHandle(env, wanted, selfId) {
  const base = handleFrom(wanted);
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const handle = attempt ? (base.slice(0, 14) + Math.floor(100 + Math.random() * 9900)) : base;
    const taken = await env.DB.prepare('SELECT id FROM users WHERE handle = ?1').bind(handle).first();
    if (!taken || taken.id === selfId) return handle;
  }
  return base.slice(0, 10) + newId().slice(0, 8);
}

const pair = (x, y) => (x < y ? [x, y] : [y, x]);
const FRIENDS_OF = "SELECT CASE WHEN a = ?1 THEN b ELSE a END FROM friendships WHERE (a = ?1 OR b = ?1) AND status = 'accepted'";
const NOT_BLOCKED = '%COL% NOT IN (SELECT blocked FROM blocks WHERE user = ?1) AND %COL% NOT IN (SELECT user FROM blocks WHERE blocked = ?1)';
const notBlocked = (column) => NOT_BLOCKED.replaceAll('%COL%', column);

async function relation(env, me, other) {
  if (me === other) return 'self';
  const [a, b] = pair(me, other);
  const row = await env.DB.prepare('SELECT status, requested_by FROM friendships WHERE a = ?1 AND b = ?2').bind(a, b).first();
  if (!row) return 'none';
  if (row.status === 'accepted') return 'friend';
  return row.requested_by === me ? 'outgoing' : 'incoming';
}

function postView(origin, row) {
  return {
    id: row.id,
    author: { id: row.author, name: row.name, handle: row.handle, avatar: mediaUrl(origin, faceOf(row)), ...plusOf(row) },
    title: row.title, text: row.text ?? '', location: row.location, kind: row.kind,
    tags: row.tags ? JSON.parse(row.tags) : [],
    point: row.lat === null || row.lat === undefined ? null : { latitude: row.lat, longitude: row.lon },
    photo: mediaUrl(origin, row.media), aspect: row.aspect,
    visibility: row.visibility, story: Boolean(row.story), createdAt: row.created_at,
    likes: row.like_count ?? 0, comments: row.comment_count ?? 0, liked: Boolean(row.liked),
    ...(row.group_id && { group: { id: row.group_id, name: row.group_name } }),
  };
}

const POST_SELECT = `SELECT p.*, u.name, u.handle, u.avatar, ${PLUS}, ${GROUP_COLUMNS},
  (SELECT COUNT(*) FROM likes l WHERE l.post = p.id) AS like_count,
  (SELECT COUNT(*) FROM comments c WHERE c.post = p.id) AS comment_count,
  EXISTS (SELECT 1 FROM likes l WHERE l.post = p.id AND l.user = ?1) AS liked
  FROM posts p JOIN users u ON u.id = p.author`;

async function canSee(env, me, post) {
  if (!post || post.flags >= 3) return false;
  if (post.author === me) return true;
  const blocked = await env.DB.prepare('SELECT 1 FROM blocks WHERE (user = ?1 AND blocked = ?2) OR (user = ?2 AND blocked = ?1)').bind(me, post.author).first();
  if (blocked) return false;
  if (post.visibility === 'group') return groupPostReadable(env.DB, me, post.id);
  return post.visibility === 'public' || (await relation(env, me, post.author)) === 'friend';
}

// ---------- paylaşım sayfaları
const escapeHtml = (text) => String(text ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function parsePoint(text) {
  const [lat, lon] = String(text ?? '').split(',').map(Number);
  return Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null;
}
/** `words`: pageText(dil); sayfanın dili tarayıcınınki (Accept-Language). */
function page(env, words, { title, subtitle, body = '', image, buttons, url, noindex = false, eyebrow = words.shared, openInApp = false }) {
  const app = env.APP_URL ? `<a class="ghost" href="${escapeHtml(env.APP_URL)}">${escapeHtml(words.get)}</a>` : '';
  // Evrensel bağlantı çalışmadıysa (uygulama içi tarayıcı, adres çubuğuna yapıştırma) aynı yol orvian:// şemasıyla uygulamada açılır.
  let open = '';
  if (openInApp) {
    const target = new URL(url);
    open = `<a class="primary" href="${escapeHtml('orvian://' + target.pathname.replace(/^\/+/, '') + target.search)}">${escapeHtml(words.open)}</a>`;
  }
  return new Response(`<!DOCTYPE html><html lang="${words.lang}" dir="${words.dir}"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${escapeHtml(title === 'Orvian' ? title : title + ' · Orvian')}</title>
<meta property="og:title" content="${escapeHtml(title)}"><meta property="og:description" content="${escapeHtml(subtitle || words.shared)}">
<meta property="og:site_name" content="Orvian"><meta property="og:url" content="${escapeHtml(url)}">
${image ? `<meta property="og:image" content="${escapeHtml(image)}"><meta name="twitter:card" content="summary_large_image">` : ''}
${noindex ? '<meta name="robots" content="noindex">' : ''}<meta name="theme-color" content="#1C1035">
<style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#fff;
background:linear-gradient(180deg,#1C1035 0%,#3B1F73 60%,#5B2DB8 100%);display:flex;justify-content:center}
main{width:100%;max-width:480px;padding:28px 22px 40px}
.brand{display:flex;align-items:center;gap:8px;font-weight:700;letter-spacing:.3px;opacity:.9}
.dot{width:26px;height:26px;border-radius:9px;background:#fff;color:#3B1F73;display:grid;place-items:center;font-weight:900}
.card{margin-top:22px;border-radius:26px;background:#ffffff14;border:1px solid #ffffff2e;overflow:hidden}
.card img{width:100%;display:block;max-height:340px;object-fit:cover}
.inner{padding:20px}
.eyebrow{color:#F4C577;font-size:12px;font-weight:700;letter-spacing:1.3px;text-transform:uppercase}
h1{font-family:Georgia,serif;font-size:30px;line-height:1.15;margin:8px 0 6px}
p{color:#ffffffcc;line-height:1.45;margin:6px 0}
.meta{color:#ffffffaa;font-size:14px}
.buttons{display:grid;gap:10px;margin-top:22px}
a{display:flex;align-items:center;justify-content:center;gap:8px;height:52px;border-radius:999px;text-decoration:none;font-weight:600;font-size:16px}
.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:4px;margin-top:16px;border-radius:14px;overflow:hidden}.grid img{width:100%;aspect-ratio:1;object-fit:cover;max-height:none}.card img.avatar{width:84px;height:84px;border-radius:50%;object-fit:cover;border:3px solid #ffffff55;display:block}.stats{display:flex;gap:18px;margin-top:10px;color:#ffffffcc;font-size:14px}.stats b{color:#fff;font-size:17px;display:block}.primary{background:#fff;color:#3B1F73}.secondary{background:#ffffff1f;color:#fff;border:1px solid #ffffff33}.ghost{color:#ffffffcc;height:44px}
</style></head><body><main>
<div class="brand"><div class="dot">O</div>Orvian</div>
<div class="card">${image ? `<img src="${escapeHtml(image)}" alt="">` : ''}<div class="inner">
<div class="eyebrow">${escapeHtml(eyebrow)}</div><h1>${escapeHtml(title)}</h1>${subtitle ? `<p class="meta">${escapeHtml(subtitle)}</p>` : ''}${body}
</div></div>
<div class="buttons">${open}${buttons.map(([label, href, kind]) => `<a class="${open && kind === 'primary' ? 'secondary' : kind}" href="${escapeHtml(href)}">${escapeHtml(label)}</a>`).join('')}${app}</div>
</main></body></html>`, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=300', 'Content-Language': words.lang, Vary: 'Accept-Language' } });
}
function placeButtons(words, point, name) {
  const ll = point.lat + ',' + point.lon;
  return [
    [words.directions, 'https://maps.apple.com/?daddr=' + ll + '&dirflg=d', 'primary'],
    [words.apple, 'https://maps.apple.com/?ll=' + ll + '&q=' + encodeURIComponent(name || words.place), 'secondary'],
    [words.google, 'https://www.google.com/maps/search/?api=1&query=' + ll, 'secondary'],
  ];
}

// ---------- yer fotoğrafları (8 Aralık 2026)
// Uygulama her yer için Wikimedia'ya 2–5 ardışık istek atıyordu (Commons dosyası → Wikidata P18 → Vikipedi görseli →
// yakındaki makaleler); kuyruk 2 eşzamanlıydı, sonuç yalnız bellekte tutuluyordu. Şimdi uygulama 30 yere kadar TEK
// istek atar; sunucu Wikimedia'nın toplu uçlarını (tek imageinfo, tek SPARQL, dil başına tek pageimages) kullanır ve
// sonucu D1'de 30 gün saklar. Kullanıcıların yerlere yüklediği fotoğraflar (place_photos) Wikimedia yoksa kullanılır.
const WIKI_HEADERS = { 'User-Agent': 'Orvian/1.0 (https://orvian-api.burakhusta.workers.dev; travel app)', Accept: 'application/json' };
const FREE_LICENSE = /^(CC BY(?:-SA)?(?:\s|$)|CC0|Public domain)/i;
const NATURE = /yayla|şelale|selale|göl|gol|dağ|dag|tepe|kanyon|vadi|mağara|magara|plaj|koy|orman|seyir|manzara|milli park|tabiat|ada|kaplıca|kaplica|baraj/i;

const plainText = (value) => String(value ?? '').replace(/<[^>]*>/g, '').replace(/&(?:nbsp|amp|quot|#39);/g, (e) => ({ '&nbsp;': ' ', '&amp;': '&', '&quot;': '"', '&#39;': "'" }[e] ?? '')).replace(/\s+/g, ' ').trim();
const foldName = (text) => fold(text).replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
function sameName(candidate, name) {
  const expected = foldName(name), actual = foldName(candidate);
  return actual === expected || (expected.length >= 6 && (' ' + actual + ' ').includes(' ' + expected + ' '))
    || (actual.length >= 6 && (' ' + expected + ' ').includes(' ' + actual + ' '));
}

// Bir çözümleme sırasında Wikimedia'ya giden isteklerden biri düşerse "bulunamadı" uzun süre saklanmaz.
let upstreamFailures = 0;
async function wikiJson(url, timeoutMs = 6_000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { headers: WIKI_HEADERS, signal: controller.signal, cf: { cacheTtl: 86_400, cacheEverything: true } });
    const data = response.ok ? await response.json() : null;
    // Wikimedia sınırı aşılınca 200 ile { error } döner: bu da hata sayılır.
    if (!data || data.error) { upstreamFailures += 1; return null; }
    return data;
  } catch { upstreamFailures += 1; return null; } finally { clearTimeout(timer); }
}
const mw = (host, params) => wikiJson('https://' + host + '/w/api.php?' + new URLSearchParams({ action: 'query', format: 'json', formatversion: '2', ...params }));

/** Commons dosyaları → lisansı uygun 640 px küçük görseller. Tek istekte 50 dosya. */
async function commonsInfo(files) {
  const out = new Map();
  const unique = [...new Set(files.filter(Boolean))];
  for (let i = 0; i < unique.length; i += 50) {
    const chunk = unique.slice(i, i + 50);
    const body = await mw('commons.wikimedia.org', { prop: 'imageinfo', iiprop: 'url|mime|extmetadata', iiurlwidth: '640', redirects: '1',
      iiextmetadatafilter: 'Artist|Credit|LicenseShortName|LicenseUrl', titles: chunk.map((f) => 'File:' + f.replace(/^File:/i, '')).join('|') });
    const alias = new Map();
    for (const n of body?.query?.normalized ?? []) alias.set(n.to, n.from);
    for (const r of body?.query?.redirects ?? []) alias.set(r.to, alias.get(r.from) ?? r.from);
    for (const page of body?.query?.pages ?? []) {
      const image = page.imageinfo?.[0];
      const meta = image?.extmetadata ?? {};
      const license = plainText(meta.LicenseShortName?.value);
      const author = plainText(meta.Artist?.value) || plainText(meta.Credit?.value);
      const url = image?.thumburl ?? image?.url;
      if (!url || !FREE_LICENSE.test(license) || !/^image\/(jpeg|png|webp)$/i.test(image?.mime ?? '') || (!author && /^CC BY/i.test(license))) continue;
      const original = (alias.get(page.title) ?? page.title).replace(/^File:/i, '');
      const photo = { url: url.replace(/\?.*$/, ''), author: author.slice(0, 120) || 'Wikimedia Commons', license,
        licenseUrl: /^https:\/\/creativecommons\.org\//.test(meta.LicenseUrl?.value ?? '') ? meta.LicenseUrl.value : image.descriptionurl, page: image.descriptionurl };
      out.set(original, photo);
      out.set(original.replace(/_/g, ' '), photo);
    }
  }
  return out;
}

async function resolvePhotos(env, origin, items) {
  const db = env.DB;
  const now = Date.now();
  const result = {};
  const failuresAtStart = upstreamFailures;
  const keys = await Promise.all(items.map((item) => sha256(item.key).then((h) => h.slice(0, 32))));
  // 1) önbellek
  const cached = new Map();
  for (let i = 0; i < keys.length; i += 90) {
    const part = keys.slice(i, i + 90);
    const { results } = await db.prepare(`SELECT key, data FROM photo_cache WHERE expires > ?1 AND key IN (${part.map((_, n) => '?' + (n + 2)).join(',')})`).bind(now, ...part).all();
    for (const row of results) cached.set(row.key, row.data ? JSON.parse(row.data) : null);
  }
  // 2) kullanıcı fotoğrafları (yer kimliğine göre)
  const ids = [...new Set(items.map((item) => item.id).filter(Boolean))];
  const userPhotos = new Map();
  if (ids.length) {
    const { results } = await db.prepare(`SELECT pp.place, pp.media, u.name FROM place_photos pp JOIN users u ON u.id = pp.owner
      WHERE pp.flags < 3 AND pp.place IN (${ids.map((_, n) => '?' + (n + 1)).join(',')}) ORDER BY pp.created_at DESC`).bind(...ids).all();
    for (const row of results) if (!userPhotos.has(row.place)) userPhotos.set(row.place, { url: mediaUrl(origin, row.media), author: row.name, license: 'Orvian topluluğu', user: true });
  }
  const todo = [];
  items.forEach((item, index) => {
    if (cached.has(keys[index])) { result[item.key] = cached.get(keys[index]) ?? userPhotos.get(item.id) ?? null; return; }
    todo.push({ ...item, hash: keys[index], files: item.file ? [item.file] : [] });
  });
  if (todo.length) {
    // 3) Wikidata görseli: pageprops.page_image_free (P18'den; 50 öğe tek istekte ~0,2 sn — SPARQL 1–7 sn sürüyordu)
    const needWd = todo.filter((t) => /^Q\d{1,12}$/.test(t.wikidata ?? ''));
    for (let i = 0; i < needWd.length; i += 50) {
      const part = needWd.slice(i, i + 50);
      const body = await mw('www.wikidata.org', { prop: 'pageprops', ppprop: 'page_image_free', titles: [...new Set(part.map((t) => t.wikidata))].join('|') });
      for (const page of body?.query?.pages ?? []) {
        const file = page.pageprops?.page_image_free;
        if (!file || /\.svg$/i.test(file)) continue;
        for (const t of part) if (t.wikidata === page.title && !t.files.includes(file)) t.files.push(file);
      }
    }
    // 4) Vikipedi makale görseli (dil başına tek istek)
    const byLang = new Map();
    for (const t of todo) {
      const m = /^([a-z-]{2,12}):(.+)$/.exec(t.wiki ?? '');
      if (m) { if (!byLang.has(m[1])) byLang.set(m[1], []); byLang.get(m[1]).push([t, m[2].replace(/_/g, ' ')]); }
    }
    for (const [lang, list] of byLang) {
      const body = await mw(lang + '.wikipedia.org', { prop: 'pageimages', piprop: 'name', pilicense: 'free', redirects: '1', titles: list.map(([, title]) => title).slice(0, 50).join('|') });
      const alias = new Map();
      for (const n of [...(body?.query?.normalized ?? []), ...(body?.query?.redirects ?? [])]) alias.set(n.to, alias.get(n.from) ?? n.from);
      for (const page of body?.query?.pages ?? []) {
        if (!page.pageimage) continue;
        const asked = alias.get(page.title) ?? page.title;
        for (const [t, title] of list) if (title === asked || title === page.title) t.files.push(page.pageimage);
      }
    }
    let info = await commonsInfo(todo.flatMap((t) => t.files));
    const photoOf = (t) => { for (const f of t.files) { const p = info.get(f) ?? info.get(f.replace(/_/g, ' ')); if (p) return p; } return null; };
    // 5) Bulunamayanlar: yakındaki aynı adlı Vikipedi makalesi; doğa yerlerinde (yayla, şelale, göl…) yakındaki Commons fotoğrafı.
    const missing = todo.filter((t) => !photoOf(t) && Number.isFinite(t.lat) && Number.isFinite(t.lon)).slice(0, 8);
    const extra = [];
    // Aynı anda en çok 3 yer (Wikimedia ani yükte boş/hata dönüyor).
    const lookups = missing.map((t) => async () => {
      const coord = t.lat.toFixed(4) + '|' + t.lon.toFixed(4);
      const articles = await mw('tr.wikipedia.org', { generator: 'geosearch', ggscoord: coord, ggsradius: '1500', ggslimit: '10', ggsnamespace: '0', prop: 'pageimages', piprop: 'name', pilicense: 'free' });
      const match = (articles?.query?.pages ?? []).find((p) => p.pageimage && sameName(p.title, t.name ?? ''));
      if (match) { t.files.push(match.pageimage); extra.push(match.pageimage); return; }
      if (!NATURE.test((t.name ?? '') + ' ' + (t.type ?? ''))) return;
      const near = await mw('commons.wikimedia.org', { list: 'geosearch', gscoord: coord, gsradius: '1200', gslimit: '12', gsnamespace: '6' });
      const files = (near?.query?.geosearch ?? []).map((g) => g.title.replace(/^File:/, '')).filter((f) => /\.(jpe?g|png|webp)$/i.test(f) && !/map|harita|logo|plan|diagram|svg/i.test(f));
      const named = files.filter((f) => sameName(f.replace(/\.[a-z]+$/i, '').replace(/[_-]/g, ' '), t.name ?? ''));
      for (const f of [...named, ...files].slice(0, 4)) { t.files.push(f); extra.push(f); }
    });
    for (let i = 0; i < lookups.length; i += 3) await Promise.all(lookups.slice(i, i + 3).map((run) => run()));
    if (extra.length) { const more = await commonsInfo(extra); for (const [k, v] of more) info.set(k, v); }
    const writes = [];
    const shaky = upstreamFailures !== failuresAtStart;
    for (const t of todo) {
      const photo = photoOf(t);
      result[t.key] = photo ?? userPhotos.get(t.id) ?? null;
      writes.push(db.prepare('INSERT OR REPLACE INTO photo_cache (key, data, expires) VALUES (?1, ?2, ?3)')
        .bind(t.hash, photo ? JSON.stringify(photo) : null, now + (photo ? 30 * DAY : shaky ? 3_600_000 : 3 * DAY)));
    }
    if (writes.length) await db.batch(writes);
  }
  return result;
}

function placePhotoView(origin, row, meId) {
  return { id: row.id, place: row.place, url: mediaUrl(origin, row.media), createdAt: row.created_at, mine: row.owner === meId,
    author: { id: row.owner, name: row.name, handle: row.handle, avatar: mediaUrl(origin, faceOf(row)), ...plusOf(row) } };
}

// ---------- push bildirimleri (Expo Push API → APNs / FCM)
// İstek yanıtı beklemez: gönderim ctx.waitUntil ile arka planda biter. Engellenmiş kişiden bildirim gitmez.
// EXPO_ACCESS_TOKEN (isteğe bağlı sır): Expo hesabında "Enhanced push security" açıksa gerekir.
// EXPO_PUSH_URL (isteğe bağlı): yerel denemede sahte sunucu adresi.
/** Kullanıcının kapatabildiği sunucu bildirim türleri. */
const PUSH_TOPICS = ['friend_post', 'milestone', 'digest', 'message', 'trip', 'group'];
const PUSH_TOKEN = /^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,200}\]$/;
const clip = (text, max) => { const value = String(text ?? '').replace(/\s+/g, ' ').trim(); return value.length > max ? value.slice(0, max - 1) + '…' : value; };

async function sendPush(env, messages) {
  if (!messages.length) return;
  const headers = { 'Content-Type': 'application/json', Accept: 'application/json', 'Accept-Encoding': 'gzip, deflate' };
  if (env.EXPO_ACCESS_TOKEN) headers.Authorization = 'Bearer ' + env.EXPO_ACCESS_TOKEN;
  for (let i = 0; i < messages.length; i += 100) {
    const chunk = messages.slice(i, i + 100);
    try {
      const response = await fetch(env.EXPO_PUSH_URL || 'https://exp.host/--/api/v2/push/send', { method: 'POST', headers, body: JSON.stringify(chunk) });
      const body = await response.json().catch(() => null);
      if (!response.ok) { console.error('push', response.status, JSON.stringify(body)?.slice(0, 300)); continue; }
      // Uygulaması silinmiş / izni kapatılmış cihazın anahtarı düşer.
      const dead = (body?.data ?? []).flatMap((ticket, index) => ticket?.details?.error === 'DeviceNotRegistered' ? [chunk[index].to] : []);
      if (dead.length) await env.DB.batch(dead.map((token) => env.DB.prepare('DELETE FROM push_tokens WHERE token = ?1').bind(token)));
    } catch (error) { console.error('push', String(error)); }
  }
}

/**
 * `to` kullanıcısının bütün cihazlarına bildirim. `from` engelliyse ya da kendisiyse gönderilmez.
 * `topic`: kullanıcının Ayarlar'dan kapatabildiği tür (push_tokens.mute, virgüllü liste). Konusuz bildirim her zaman gider.
 * `kind` + `vars`: metnin adı ve değişkenleri (strings.js); her cihaz kendi dilinde alır.
 */
async function notifyUser(env, ctx, { to, from, kind, vars, data, topic }) {
  if (!to || to === from) return;
  const job = (async () => {
    if (from) {
      const blocked = await env.DB.prepare('SELECT 1 FROM blocks WHERE (user = ?1 AND blocked = ?2) OR (user = ?2 AND blocked = ?1)').bind(to, from).first();
      if (blocked) return;
    }
    const { results } = await env.DB.prepare(`SELECT token, (SELECT lang FROM push_preferences WHERE token=push_tokens.token) AS lang FROM push_tokens WHERE user = ?1
      AND (?2 = '' OR mute IS NULL OR instr(',' || mute || ',', ',' || ?2 || ',') = 0) ORDER BY updated_at DESC LIMIT 10`).bind(to, topic ?? '').all();
    await sendPush(env, results.map((row) => ({ to: row.token, ...pushText(row.lang, kind, vars), data, sound: row.lang ? 'orvian.wav' : 'default', priority: 'high', channelId: row.lang ? 'social-v2' : 'social' })));
  })().catch((error) => console.error('push', String(error)));
  if (ctx?.waitUntil) ctx.waitUntil(job); else await job;
}

/** Akşam özeti: son 24 saatte arkadaşları paylaşım yapan herkese tek bildirim + dünkü yanıtlanmamış istekler. */
async function eveningDigest(env, now) {
  const db = env.DB;
  const { results: users } = await db.prepare('SELECT DISTINCT user FROM push_tokens').all();
  for (const { user } of users) {
    try {
      if (await limited(env, 'push-digest', user, 1, 20 * 3_600_000)) continue;
      const { results: authors } = await db.prepare(`SELECT u.name, COUNT(*) AS n FROM posts p JOIN users u ON u.id = p.author
        WHERE p.created_at > ?2 AND p.flags < 3 AND p.visibility <> 'group' AND p.author IN (${FRIENDS_OF}) GROUP BY p.author ORDER BY n DESC LIMIT 5`).bind(user, now - DAY).all();
      if (authors.length) {
        const total = authors.reduce((sum, row) => sum + row.n, 0);
        await notifyUser(env, null, { to: user, topic: 'digest', kind: 'digest',
          vars: { n: total, names: authors.map((row) => row.name.split(' ')[0]) }, data: { type: 'digest' } });
      }
      // İstek 20–44 saat önce geldiyse ve hâlâ bekliyorsa bir kez hatırlat.
      const pending = await db.prepare(`SELECT u.id, u.name FROM friendships f JOIN users u ON u.id = f.requested_by
        WHERE (f.a = ?1 OR f.b = ?1) AND f.requested_by != ?1 AND f.status = 'pending' AND f.created_at BETWEEN ?2 AND ?3 LIMIT 3`)
        .bind(user, now - 44 * 3_600_000, now - 20 * 3_600_000).all();
      if (pending.results.length) {
        await notifyUser(env, null, { to: user, topic: 'digest', kind: 'pending',
          vars: { name: pending.results[0].name, more: pending.results.length - 1 },
          data: pending.results.length === 1 ? { type: 'friend_request', userId: pending.results[0].id } : { type: 'friend_request' } });
      }
    } catch (error) { console.error('digest', String(error)); }
  }
}

const chat = chatExtras({ json, fail, fold, limited, cleanText, offensive, validMessageId, touchChat, CHAT_ALLOWED, chatForbidden, notBlocked, maxLength: MAX_DIRECT_MESSAGE });

// ---------- uç noktalar
async function route(request, env, ctx) {
  const url = new URL(request.url);
  const origin = url.origin;
  const path = url.pathname.replace(/\/+$/, '') || '/';
  const method = request.method;
  const now = Date.now();
  const db = env.DB;
  const segments = path.split('/').filter(Boolean);
  // E-postanın dili: uygulamada seçili dil. Başlığı göndermeyen eski sürümler Türkçe alır.
  const lang = langOf(request.headers.get('X-Orvian-Lang')) ?? 'tr';

  if (method === 'OPTIONS') return new Response(null, { headers: cors });

  if (method === 'GET' && path === '/v1/fuel-prices') return fuelRoute(env, { json, fail, limited });

  // Sesli yönlendirme kayıtları (15 Aralık 2026'dan beri uygulama paketinde değil, buradan indirilir).
  // Kimlik = sha256(sürüm:dil:cümle) → içerik değişirse kimlik de değişir; uçta (Cloudflare önbelleği) bir yıl tutulur.
  if (method==='GET' && /^\/v1\/guidance\/[a-f0-9]{32}$/.test(path)) {
    const cacheKey=new Request(url.origin+path);
    const cached=await caches.default.match(cacheKey);
    if (cached) return cached;
    const row=await db.prepare('SELECT audio FROM voice_work WHERE id=?').bind(segments[2]).first();
    if (!row?.audio) return fail(404,'Hazır değil');
    const response=new Response(new Uint8Array(row.audio),{headers:{'Content-Type':'audio/mpeg','Cache-Control':'public, max-age=31536000, immutable'}});
    ctx.waitUntil(caches.default.put(cacheKey,response.clone()));
    return response;
  }
  // Hazır kayıtların toplu yüklenmesi (scripts/upload-voice-clips.mjs). Yalnız VOICE_UPLOAD_KEY sırrını bilen yükler.
  if (method==='POST' && path==='/v1/guidance/upload') {
    const key=request.headers.get('x-upload-key')??'';
    if (!env.VOICE_UPLOAD_KEY || key.length<32 || !sameText(key,env.VOICE_UPLOAD_KEY)) return fail(403,'Yetki yok');
    const body=await request.json().catch(()=>null);
    if (body?.list) {
      const { results }=await db.prepare('SELECT id FROM voice_work WHERE audio IS NOT NULL').all();
      return json({ ids: results.map((row)=>row.id) });
    }
    const lang=body?.lang, phrase=typeof body?.phrase==='string'?body.phrase:'';
    if (!['tr','en'].includes(lang)||!phrase||phrase.length>600||typeof body.mp3!=='string'||body.mp3.length>400000) return fail(400,'Geçersiz ses');
    const id=await voiceClipId(sha256,lang,phrase);
    const bytes=Uint8Array.from(atob(body.mp3),(c)=>c.charCodeAt(0));
    if (bytes.length<500||bytes[0]!==73||bytes[1]!==68||bytes[2]!==51) return fail(400,'MP3 bekleniyor');
    await db.prepare('INSERT INTO voice_work(id,language,phrase,requested,audio) VALUES(?1,?2,?3,?4,?5) ON CONFLICT(id) DO UPDATE SET audio=excluded.audio')
      .bind(id,lang,phrase,now,bytes.buffer).run();
    return json({ id });
  }
  if (path === '/v1/partners' || path === '/v1/sponsor-events' || path === '/v1/sponsor-leads') {
    const answer = await sponsorRoute(request, db, { json, fail, newId, cleanText, clean: (text) => !offensive(text),
      limit: async (action, max, windowMs) => limited(env, action, await who(request, env), max, windowMs) });
    if (answer) return answer;
  }
  if (path.startsWith('/v1/campaigns/') || path === '/v1/campaigns' || path === '/v1/sponsored-places' || path.startsWith('/v1/sponsored-places/') || path.startsWith('/v1/console/')) {
    const answer = await consoleRoute(request, db, { json, fail, sha256, newId, cleanText, fold, randomToken, passwordHash, accountDeletion,
      businessNotice: (row, approve) => notifyBusiness(env, ctx, notifyUser, row, approve),
      strike: async () => limited(env, 'console-key', await who(request, env), 20, 600_000) });
    // Yönetim yolları tarayıcıdan çağrılmaz: hiçbir site sonucu okuyamasın.
    if (path.startsWith('/v1/console/')) for (const name of Object.keys(cors)) answer.headers.delete(name);
    return answer;
  }

  // --- sayfalar
  const words = method === 'GET' ? pageText(acceptedLanguage(request.headers.get('Accept-Language'))) : null;
  if (method === 'GET' && path === '/') return page(env, words, { title: 'Orvian', subtitle: words.tagline, eyebrow: 'Beyond the Known.', buttons: [], url: url.href });
  // Kullanım Koşulları, Gizlilik Politikası, KVKK Aydınlatma Metni, Destek (App Store Connect adresleri). Üretici: scripts/build-legal-pages.mjs
  if (method === 'GET') {
    const legal = legalPages[legalPageAliases[path] ?? path];
    if (legal) return new Response(legal, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
  }
  // E-posta görselleri (kod postaları bunları adresle gösterir).
  if (method === 'GET' && (path === '/mail/hero.jpg' || path === '/mail/logo.png')) {
    const jpg = path.endsWith('.jpg');
    return new Response(jpg ? mailHero : mailLogo, { headers: { 'Content-Type': jpg ? 'image/jpeg' : 'image/png', 'Cache-Control': 'public, max-age=604800', ...cors } });
  }
  // Hoş geldin afişleri: /mail/w<n>.jpg (yazılı afiş), /mail/c<n>.jpg (yazısız kırpım).
  if (method === 'GET' && path.startsWith('/mail/i-') && mailIcons[path.slice(6)]) {
    return new Response(mailIcons[path.slice(6)], { headers: { 'Content-Type': 'image/gif', 'Cache-Control': 'public, max-age=2592000, immutable', ...cors } });
  }
  const heroMatch = method === 'GET' ? /^\/mail\/([wc])(\d+)\.jpg$/.exec(path) : null;
  if (heroMatch) {
    const hero = mailHeroes[Number(heroMatch[2]) - 1];
    if (!hero) return new Response('Not found', { status: 404, headers: cors });
    return new Response(heroMatch[1] === 'w' ? hero.wide : hero.crop, { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=2592000, immutable', ...cors } });
  }
  // Evrensel bağlantılar: /p, /r, /s/… uygulama yüklüyse uygulamada açılır (iOS associatedDomains, Android App Links).
  if (method === 'GET' && (path === '/.well-known/apple-app-site-association' || path === '/apple-app-site-association')) {
    const appId = (env.APPLE_TEAM_ID ?? 'FG2GTV3JLB') + '.' + (env.APPLE_BUNDLE_ID ?? 'dev.evocorp.orvian');
    return new Response(JSON.stringify({ applinks: { details: [{ appIDs: [appId],
      components: [{ '/': '/p', comment: 'yer' }, { '/': '/r', comment: 'rota' }, { '/': '/s/*', comment: 'gönderi' }, { '/': '/u/*', comment: 'profil' }] }] } }),
    { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3600' } });
  }
  if (method === 'GET' && path === '/.well-known/assetlinks.json') {
    const prints = String(env.ANDROID_CERT_SHA256 ?? 'FA:1E:23:0E:CD:CD:19:B5:B2:F9:D6:93:BD:12:9E:0B:F0:CC:28:73:16:E3:CD:6D:DA:B0:88:C8:08:1D:40:C4').split(',').map((v) => v.trim());
    return new Response(JSON.stringify([{ relation: ['delegate_permission/common.handle_all_urls'],
      target: { namespace: 'android_app', package_name: env.ANDROID_PACKAGE ?? 'com.roamly.discovery', sha256_cert_fingerprints: prints } }]),
    { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3600' } });
  }
  if (method === 'GET' && path === '/p') {
    const point = parsePoint(url.searchParams.get('ll'));
    if (!point) return fail(400, 'konum');
    const name = cleanText(url.searchParams.get('n'), 120) ?? words.place;
    const image = url.searchParams.get('i');
    return page(env, words, { title: name, subtitle: cleanText(url.searchParams.get('s'), 200) ?? point.lat.toFixed(5) + ', ' + point.lon.toFixed(5),
      image: image && /^https:\/\//.test(image) ? image : undefined, buttons: placeButtons(words, point, name), url: url.href, openInApp: true });
  }
  if (method === 'GET' && path === '/r') {
    const to = parsePoint(url.searchParams.get('to'));
    if (!to) return fail(400, 'varış');
    const from = parsePoint(url.searchParams.get('from'));
    const name = cleanText(url.searchParams.get('n'), 120);
    const mode = url.searchParams.get('m') === 'Yaya' ? 'w' : 'd';
    const saddr = from ? '&saddr=' + from.lat + ',' + from.lon : '';
    return page(env, words, { title: words.route(name), subtitle: cleanText(url.searchParams.get('s'), 200) ?? undefined, url: url.href, openInApp: true, buttons: [
      [words.routeApple, 'https://maps.apple.com/?daddr=' + to.lat + ',' + to.lon + saddr + '&dirflg=' + mode, 'primary'],
      [words.google, 'https://www.google.com/maps/dir/?api=1&destination=' + to.lat + ',' + to.lon + (from ? '&origin=' + from.lat + ',' + from.lon : '') + '&travelmode=' + (mode === 'w' ? 'walking' : 'driving'), 'secondary'],
    ] });
  }
  // Herkese açık profil (9 Aralık 2026): /u/<kullanıcı adı>. Yalnız uygulamada zaten herkese açık olanlar: ad, foto,
  // tanıtım, herkese açık paylaşım sayısı ve son 6 herkese açık fotoğraf. Arkadaş listesi ve konum gösterilmez; noindex.
  if (method === 'GET' && segments[0] === 'u' && segments[1]) {
    const handle = fold(safeDecode(segments[1]) ?? '').replace(/^@/, '').slice(0, 24);
    const row = await db.prepare(`SELECT u.*, ${PLUS} FROM users u WHERE u.handle = ?1`).bind(handle).first();
    if (!row) return page(env, words, { title: words.noProfile, subtitle: words.noProfileText, buttons: [], url: url.href, noindex: true });
    const counts = await db.prepare(`SELECT (SELECT COUNT(*) FROM posts WHERE author = ?1 AND visibility = 'public' AND flags < 3 AND story = 0) AS posts,
      (SELECT COUNT(*) FROM friendships WHERE (a = ?1 OR b = ?1) AND status = 'accepted') AS friends`).bind(row.id).first();
    const { results } = await db.prepare(`SELECT id, media FROM posts WHERE author = ?1 AND visibility = 'public' AND flags < 3 AND story = 0 AND media IS NOT NULL
      ORDER BY created_at DESC LIMIT 6`).bind(row.id).all();
    const avatar = mediaUrl(origin, faceOf(row));
    const photos = results.map((post) => `<a href="${escapeHtml(origin + '/s/' + post.id)}" style="height:auto;border-radius:0"><img src="${escapeHtml(mediaUrl(origin, post.media))}" alt=""></a>`).join('');
    const body = (avatar ? `<img class="avatar" src="${escapeHtml(avatar)}" alt="">` : '')
      + (row.bio ? `<p>${escapeHtml(row.bio)}</p>` : '')
      + `<div class="stats"><span><b>${counts.posts}</b>${words.count(counts.posts, 'posts')}</span><span><b>${counts.friends}</b>${words.count(counts.friends, 'friends')}</span></div>`
      + (photos ? `<div class="grid">${photos}</div>` : '');
    return page(env, words, { title: row.name, subtitle: '@' + row.handle + ' · ' + words.traveller, eyebrow: words.profile, body, url: url.href, noindex: true, openInApp: true,
      image: avatar ?? (results[0] ? mediaUrl(origin, results[0].media) : undefined), buttons: [] });
  }
  if (method === 'GET' && segments[0] === 's' && segments[1]) {
    const row = await db.prepare('SELECT p.*, u.name FROM posts p JOIN users u ON u.id = p.author WHERE p.id = ?1').bind(segments[1]).first();
    if (!row || row.visibility !== 'public' || row.flags >= 3) return page(env, words, { title: words.noPost, subtitle: words.noPostText, buttons: [], url: url.href });
    const point = row.lat === null ? null : { lat: row.lat, lon: row.lon };
    return page(env, words, { title: row.title || row.location || words.posted(row.name), subtitle: [row.name, row.location].filter(Boolean).join(' · '),
      body: row.text ? `<p>${escapeHtml(row.text)}</p>` : '', image: mediaUrl(origin, row.media) ?? undefined, url: url.href, openInApp: true,
      buttons: point ? placeButtons(words, point, row.title || row.location) : [] });
  }
  if (method === 'GET' && segments[0] === 'm' && segments[1]) {
    const row = await db.prepare('SELECT type, size FROM media WHERE id = ?1').bind(segments[1]).first();
    if (!row) return new Response('yok', { status: 404 });
    const { results } = await db.prepare('SELECT data FROM media_parts WHERE id = ?1 ORDER BY part').bind(segments[1]).all();
    const bytes = new Uint8Array(row.size);
    let offset = 0;
    for (const part of results) {
      const chunk = new Uint8Array(part.data);
      // Bozuk/eksik parça kaydı RangeError ile 500 veriyordu: taşmayan kısım yazılır.
      if (offset + chunk.byteLength > bytes.length) break;
      bytes.set(chunk, offset); offset += chunk.byteLength;
    }
    // Yalnız görsel türleri sunulur (eski kayıtlarda başka bir tür varsa indirilebilir dosya olarak, sayfada çalışmaz).
    const type = /^image\/(jpeg|png|webp)$/.test(row.type) ? row.type : 'application/octet-stream';
    return new Response(bytes.subarray(0, offset), { headers: { 'Content-Type': type, 'Cache-Control': 'public, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; sandbox", ...cors } });
  }

  // --- Anlar videosu (imzalı adres, parça parça): video.js
  if ((method === 'GET' || method === 'HEAD') && segments[0] === 'v1' && segments[1] === 'clips' && segments[2] && segments.length === 3) {
    return clipRoute(request, env, ctx, { id: segments[2], query: url.searchParams, now, fail });
  }

  // --- yol bildirimleri (anonim; IP özetiyle sınırlı)
  if (segments[0] === 'v1' && segments[1] === 'road-reports') {
    if (method === 'GET' && segments.length === 2) {
      const box = (url.searchParams.get('bbox') ?? '').split(',').map(Number);
      if (box.length !== 4 || box.some((v) => !Number.isFinite(v))) return fail(400, 'bbox');
      const [south, west, north, east] = box;
      if (north - south > 1.6 || east - west > 1.6 || north < south || east < west) return fail(400, 'kutu çok büyük');
      const { results } = await db.prepare('SELECT id, kind, lat, lon, heading, at, expires_at, yes FROM road_reports WHERE lat BETWEEN ?1 AND ?2 AND lon BETWEEN ?3 AND ?4 AND expires_at > ?5 AND no < 2 LIMIT 500')
        .bind(south, north, west, east, now).all();
      return json({ reports: results.map((r) => ({ id: r.id, kind: r.kind, lat: r.lat, lon: r.lon, heading: r.heading ?? undefined, at: r.at, expiresAt: r.expires_at, confirmations: r.yes })) });
    }
    const ip = await who(request, env);
    if (method === 'POST' && segments.length === 2) {
      const body = await request.json().catch(() => null);
      const lat = cleanNumber(body?.lat, 35.5, 42.5), lon = cleanNumber(body?.lon, 25.5, 45);
      const life = typeof body?.kind === 'string' && Object.hasOwn(REPORT_KINDS, body.kind) ? REPORT_KINDS[body.kind] : undefined;
      if (!life || lat === null || lon === null) return fail(400, 'geçersiz bildirim');
      if (await limited(env, 'report', ip, 12, 600_000)) return fail(429, 'Çok fazla deneme. Biraz sonra tekrar dene.');
      const heading = Number.isFinite(Number(body.heading)) ? ((Math.round(Number(body.heading)) % 360) + 360) % 360 : null;
      // 150 m içinde aynı türden canlı bildirim varsa yenisi açılmaz, o uzatılır.
      const twin = await db.prepare('SELECT * FROM road_reports WHERE kind = ?1 AND lat BETWEEN ?2 AND ?3 AND lon BETWEEN ?4 AND ?5 AND expires_at > ?6 AND no < 2 LIMIT 1')
        .bind(body.kind, lat - 0.0014, lat + 0.0014, lon - 0.0018, lon + 0.0018, now).first();
      if (twin) {
        const expiresAt = Math.max(twin.expires_at, now + life * 60_000);
        await db.prepare('UPDATE road_reports SET expires_at = ?2, yes = yes + 1 WHERE id = ?1').bind(twin.id, expiresAt).run();
        return json({ id: twin.id, kind: twin.kind, lat: twin.lat, lon: twin.lon, heading: twin.heading ?? undefined, at: twin.at, expiresAt, confirmations: twin.yes + 1 });
      }
      const report = { id: newId(), kind: body.kind, lat: Math.round(lat * 1e5) / 1e5, lon: Math.round(lon * 1e5) / 1e5, heading, at: now, expiresAt: now + life * 60_000 };
      await db.prepare('INSERT INTO road_reports (id, kind, lat, lon, heading, at, expires_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)')
        .bind(report.id, report.kind, report.lat, report.lon, report.heading, report.at, report.expiresAt).run();
      return json({ ...report, heading: heading ?? undefined, confirmations: 0 }, 201);
    }
    if (method === 'POST' && segments[3] === 'vote') {
      const body = await request.json().catch(() => null);
      if (typeof body?.still !== 'boolean') return fail(400, 'geçersiz oy');
      if (await limited(env, 'vote', ip, 30, 600_000)) return fail(429, 'Çok fazla deneme. Biraz sonra tekrar dene.');
      const row = await db.prepare('SELECT kind, expires_at FROM road_reports WHERE id = ?1').bind(segments[2]).first();
      // Aynı bağlantı bir bildirime bir kez oy verir: eskiden tek kişi iki "artık yok" oyuyla her bildirimi silebiliyordu.
      if (row && !(await limited(env, 'vote-once', ip + ':' + segments[2], 1, DAY))) {
        if (body.still) await db.prepare('UPDATE road_reports SET yes = yes + 1, expires_at = MAX(expires_at, ?2) WHERE id = ?1').bind(segments[2], now + (REPORT_KINDS[row.kind] ?? 60) * 30_000).run();
        else await db.prepare('UPDATE road_reports SET no = no + 1 WHERE id = ?1').bind(segments[2]).run();
      }
      return json({ ok: true });
    }
    return fail(404, 'İçerik bulunamadı.');
  }

  // --- otel fiyatları (15 Aralık 2026): Booking.com Demand API (resmî ortaklık; fiyat kazıma YOK). scripts/stay-rates-server.mjs'in
  // sunucu karşılığı. Anahtarlar yalnız Worker sırrında; uygulamaya gitmez. Aynı sorgu 30 dk kenar önbelleğinde.
  if (segments[0] === 'v1' && segments[1] === 'stays' && segments[2] === 'rates' && segments.length === 3 && method === 'POST') {
    const token = env.BOOKING_DEMAND_TOKEN?.trim(), affiliate = env.BOOKING_AFFILIATE_ID?.trim();
    if (!token || !/^\d+$/.test(affiliate ?? '')) return fail(503, 'Fiyat sağlayıcısı yapılandırılmadı.');
    const input = await request.json().catch(() => null);
    if (!validStayRequest(input, now)) return fail(400, 'Tarih, konum veya konuk bilgisi geçersiz.');
    const ip = await who(request, env);
    if (await limited(env, 'stays', ip, 60, 3_600_000)) return fail(429, 'Biraz sonra tekrar dene.');
    const stay = { ...input, latitude: Math.round(input.latitude * 500) / 500, longitude: Math.round(input.longitude * 500) / 500 };
    const cacheKey = new Request('https://cache.orvian/stays/' + encodeURIComponent(JSON.stringify([stay.latitude, stay.longitude, stay.checkin,
      stay.checkout, stay.adults, stay.rooms, stay.currency])));
    const cached = await caches.default.match(cacheKey);
    if (cached) return json(await cached.json());
    try {
      const offers = await lookupStays(stay, { token, affiliate, bookerCountry: (env.BOOKING_BOOKER_COUNTRY || 'tr').toLowerCase() });
      const body = { offers };
      ctx.waitUntil(caches.default.put(cacheKey, new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=1800' } })));
      return json(body);
    } catch {
      return fail(502, 'Fiyat sağlayıcısı şu anda yanıt vermiyor.');
    }
  }

  // --- trafik (15 Aralık 2026): Orvian sürücülerinin anonim hız örnekleri. Kimlik, rota, konum geçmişi YOK:
  // yalnız ~220 m'lik ızgara hücresi, 8'li yön dilimi, ortalama hız ve o yolun sınırı. Son 20 dakika okunur.
  if (segments[0] === 'v1' && segments[1] === 'traffic' && segments.length === 2) {
    const cellPattern = /^-?\d{1,6}_-?\d{1,6}$/;
    if (method === 'POST') {
      const body = await request.json().catch(() => null);
      const samples = Array.isArray(body?.samples) ? body.samples.slice(0, 40) : [];
      const ip = await who(request, env);
      if (await limited(env, 'traffic', ip, 120, 3_600_000)) return fail(429, 'Çok fazla deneme. Biraz sonra tekrar dene.');
      const minute = Math.floor(now / 60_000);
      const rows = samples.filter((s) => typeof s?.c === 'string' && cellPattern.test(s.c) && Number.isInteger(s.d) && s.d >= 0 && s.d < 8
        && Number.isFinite(s.s) && s.s >= 0 && s.s <= 200 && Number.isFinite(s.r) && s.r >= 10 && s.r <= 150);
      if (rows.length) await db.batch(rows.map((s) => db.prepare('INSERT INTO traffic (cell, dir, minute, speed, ref) VALUES (?1, ?2, ?3, ?4, ?5)')
        .bind(s.c, s.d, minute, Math.round(s.s * 10) / 10, Math.round(s.r))));
      // Bir saatten eski örnekler arada bir burada, yarım saatte bir de `scheduled` içinde silinir (gizlilik metni: en geç iki saat).
      if (Math.random() < 0.05) ctx.waitUntil(db.prepare('DELETE FROM traffic WHERE minute < ?1').bind(minute - 60).run());
      return json({ ok: true, saved: rows.length });
    }
    if (method === 'GET') {
      const cells = [...new Set((url.searchParams.get('cells') ?? '').split(',').filter((c) => cellPattern.test(c)))].slice(0, 300);
      if (!cells.length) return json({ cells: [] });
      const since = Math.floor(now / 60_000) - 20;
      const { results } = await db.prepare('SELECT cell, dir, speed, ref, minute FROM traffic WHERE minute >= ?1 AND cell IN (' + cells.map((_, i) => '?' + (i + 2)).join(',') + ')')
        .bind(since, ...cells).all();
      const groups = new Map();
      for (const row of results) {
        const key = row.cell + '|' + row.dir;
        const list = groups.get(key) ?? [];
        list.push(Math.min(1.3, row.speed / Math.max(10, row.ref)));
        groups.set(key, list);
      }
      const out = [];
      for (const [key, list] of groups) {
        list.sort((a, b) => a - b);
        const [cell, dir] = key.split('|');
        out.push([cell, Number(dir), Math.round(list[Math.floor(list.length / 2)] * 100) / 100, list.length]);
      }
      return new Response(JSON.stringify({ cells: out }), { headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=60', ...cors } });
    }
  }

  // --- yer fotoğrafları (kimliksiz okunur)
  if (method === 'POST' && path === '/v1/photos') {
    const body = await request.json().catch(() => null);
    const items = Array.isArray(body?.places) ? body.places.slice(0, 30).flatMap((p) => {
      const key = cleanText(p?.key, 400);
      if (!key) return [];
      return [{ key, id: cleanText(p.id, 120), name: cleanText(p.name, 160), file: cleanText(p.file, 240), wikidata: cleanText(p.wikidata, 16),
        wiki: cleanText(p.wiki, 260), type: cleanText(p.type, 60), lat: cleanNumber(p.lat, -90, 90) ?? undefined, lon: cleanNumber(p.lon, -180, 180) ?? undefined }];
    }) : [];
    if (!items.length) return json({ photos: {} });
    if (await limited(env, 'photos', await who(request, env), 900, 3_600_000)) return fail(429, 'Çok fazla deneme. Biraz sonra tekrar dene.');
    return json({ photos: await resolvePhotos(env, origin, items) });
  }
  if (method === 'GET' && segments[0] === 'v1' && segments[1] === 'places' && segments[2] && segments[3] === 'photos') {
    const viewer = await authenticate(request, env);
    const { results } = await db.prepare(`SELECT pp.*, u.name, u.handle, u.avatar, ${PLUS} FROM place_photos pp JOIN users u ON u.id = pp.owner
      WHERE pp.place = ?1 AND pp.flags < 3 ${viewer ? 'AND ' + notBlocked('pp.owner').replaceAll('?1', '?2') : ''} ORDER BY pp.created_at DESC LIMIT 60`)
      .bind(safeDecode(segments[2]) ?? '', ...(viewer ? [viewer.id] : [])).all();
    return json({ photos: results.map((row) => placePhotoView(origin, row, viewer?.id)) });
  }

  if (segments[0] !== 'v1') return fail(404, 'İçerik bulunamadı.');

  // --- hesap açma (kimliksiz)
  // --- Google ile giriş (Bearer isteğe bağlı)
  // --- Google ile girişte e-posta kodu (11 Aralık 2026, her girişte): { idToken } → kod Google'ın doğruladığı adrese,
  //     { idToken, code } → { ok }. Kod 'login' amacıyla e-postaya bağlı (e-posta girişiyle aynı tablo).
  if (method === 'POST' && path === '/v1/auth/google/code') {
    const audiences = String(env.GOOGLE_CLIENT_IDS ?? '').split(',').map((value) => value.trim()).filter(Boolean);
    if (!audiences.length) return fail(503, 'Google ile giriş sunucuda ayarlanmadı.');
    const body = await request.json().catch(() => null);
    if (await limited(env, 'google-code', await who(request, env), 30, 3_600_000)) return fail(429, 'Çok fazla deneme. Biraz sonra tekrar dene.');
    const claims = await verifyGoogleToken(body?.idToken, audiences);
    if (!claims) return fail(401, 'Google kimliği doğrulanamadı.');
    const email = normalizeEmail(claims.email);
    if (!validEmail(email) || claims.email_verified === false || claims.email_verified === 'false') return fail(400, 'Google hesabında doğrulanmış e-posta yok.');
    if (await limited(env, 'email', await sha256(email), 12, 3_600_000)) return fail(429, 'Çok fazla deneme. Biraz sonra tekrar dene.');
    const code = body?.code;
    if (code === undefined || code === null || code === '') {
      ctx.waitUntil(sendCode(env, email, 'login', null, { name: cleanText(claims.name, 40), lang }).catch((error) => console.error('google code mail', String(error))));
      return json({ codeRequired: true, email }, 202);
    }
    if (!(await useCode(env, email, 'login', code))) return fail(400, 'Kod hatalı ya da süresi geçmiş. Yeni kod iste.');
    return json({ ok: true, email });
  }

  if (method === 'POST' && path === '/v1/auth/google') {
    const audiences = String(env.GOOGLE_CLIENT_IDS ?? '').split(',').map((value) => value.trim()).filter(Boolean);
    if (!audiences.length) return fail(503, 'Google ile giriş sunucuda ayarlanmadı.');
    const body = await request.json().catch(() => null);
    if (await limited(env, 'google', await who(request, env), 40, 3_600_000)) return fail(429, 'Çok fazla deneme. Biraz sonra tekrar dene.');
    const claims = await verifyGoogleToken(body?.idToken, audiences);
    if (!claims) return fail(401, 'Google kimliği doğrulanamadı.');
    const current = await authenticate(request, env);
    const linked = await db.prepare("SELECT u.* FROM identities i JOIN users u ON u.id = i.user WHERE i.provider = 'google' AND i.subject = ?1")
      .bind(claims.sub).first();
    if (linked) {
      if (current?.id === linked.id) return json({ user: userView(origin, linked) });
      return json({ user: userView(origin, linked), token: await issueToken(env, linked.id), restored: true });
    }
    if (current) {
      await db.prepare("INSERT INTO identities (provider, subject, user, created_at) VALUES ('google', ?1, ?2, ?3)").bind(claims.sub, current.id, now).run();
      return json({ user: userView(origin, current) });
    }
    if (await limited(env, 'signup', await who(request, env), Number(env.SIGNUP_LIMIT ?? 6), 3_600_000)) return fail(429, 'Çok fazla deneme. Biraz sonra tekrar dene.');
    let name = cleanText(body?.name, 40) ?? cleanText(claims.name, 40);
    if (!name || name.length < 2 || offensive(name)) name = 'Gezgin';
    const token = randomToken();
    const id = newId();
    const handle = await uniqueHandle(env, name);
    await db.batch([
      db.prepare('INSERT INTO users (id, token_hash, name, handle, search, created_at, seen_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)')
        .bind(id, await sha256(token), name, handle, fold(name + ' ' + handle), now),
      db.prepare("INSERT INTO identities (provider, subject, user, created_at) VALUES ('google', ?1, ?2, ?3)").bind(claims.sub, id, now),
    ]);
    return json({ user: { id, name, handle, avatar: null, bio: null }, token }, 201);
  }

  // --- Apple iznini geri al (hesap silinirken uygulama taze bir yetki koduyla çağırır; kimlik gerekmez, kod Apple'a aittir)
  if (method === 'POST' && path === '/v1/auth/apple/revoke') {
    const body = await request.json().catch(() => null);
    const code = body?.authorizationCode;
    if (typeof code !== 'string' || code.length < 10 || code.length > 1024 || !/^[\w.-]+$/.test(code)) return fail(400, 'Geçersiz kod.');
    if (await limited(env, 'apple-revoke', await who(request, env), 10, 3_600_000)) return fail(429, 'Çok fazla deneme. Biraz sonra tekrar dene.');
    const outcome = await revokeAppleAuthorization(env, code).catch((error) => { console.error('apple revoke', String(error)); return 'failed'; });
    if (outcome === 'unconfigured') return fail(501, 'Apple izni geri alma ayarlanmamış.');
    if (outcome === 'invalid') return fail(400, 'Apple kodu kabul etmedi.');
    if (outcome === 'failed') return fail(502, 'Apple şu an cevap vermiyor.');
    return json({ revoked: true });
  }

  // --- Apple ile giriş (Bearer isteğe bağlı; Google ile aynı kurallar)
  if (method === 'POST' && path === '/v1/auth/apple') {
    const audiences = String(env.APPLE_AUDIENCES ?? 'dev.evocorp.orvian').split(',').map((value) => value.trim()).filter(Boolean);
    const body = await request.json().catch(() => null);
    if (await limited(env, 'apple', await who(request, env), 40, 3_600_000)) return fail(429, 'Çok fazla deneme. Biraz sonra tekrar dene.');
    const claims = await verifyAppleToken(body?.identityToken, audiences);
    if (!claims) return fail(401, 'Apple kimliği doğrulanamadı.');
    const current = await authenticate(request, env);
    const linked = await db.prepare("SELECT u.* FROM identities i JOIN users u ON u.id = i.user WHERE i.provider = 'apple' AND i.subject = ?1")
      .bind(claims.sub).first();
    if (linked) {
      if (current?.id === linked.id) return json({ user: userView(origin, linked) });
      return json({ user: userView(origin, linked), token: await issueToken(env, linked.id), restored: true });
    }
    if (current) {
      await db.prepare("INSERT INTO identities (provider, subject, user, created_at) VALUES ('apple', ?1, ?2, ?3)").bind(claims.sub, current.id, now).run();
      return json({ user: userView(origin, current) });
    }
    if (await limited(env, 'signup', await who(request, env), Number(env.SIGNUP_LIMIT ?? 6), 3_600_000)) return fail(429, 'Çok fazla deneme. Biraz sonra tekrar dene.');
    let name = cleanText(body?.name, 40);
    if (!name || name.length < 2 || offensive(name)) name = 'Gezgin';
    const token = randomToken();
    const id = newId();
    const handle = await uniqueHandle(env, name);
    await db.batch([
      db.prepare('INSERT INTO users (id, token_hash, name, handle, search, created_at, seen_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)')
        .bind(id, await sha256(token), name, handle, fold(name + ' ' + handle), now),
      db.prepare("INSERT INTO identities (provider, subject, user, created_at) VALUES ('apple', ?1, ?2, ?3)").bind(claims.sub, id, now),
    ]);
    return json({ user: { id, name, handle, avatar: null, bio: null }, token }, 201);
  }

  // --- e-posta + şifre (kimliksiz uçlar). Hangi e-postaların kayıtlı olduğu dışarı sızmaz.
  if (method === 'POST' && segments[1] === 'auth' && segments[2] === 'email' && ['register', 'login', 'reset'].includes(segments[3])) {
    const body = await request.json().catch(() => null);
    const email = normalizeEmail(body?.email);
    if (!validEmail(email)) return fail(400, 'Geçerli bir e-posta adresi yaz.');
    const ip = await who(request, env);
    if (await limited(env, 'email-ip', ip, 30, 3_600_000)) return fail(429, 'Çok fazla deneme. Biraz sonra tekrar dene.');
    if (await limited(env, 'email', await sha256(email), 12, 3_600_000)) return fail(429, 'Çok fazla deneme. Biraz sonra tekrar dene.');
    const login = await db.prepare('SELECT * FROM email_logins WHERE email = ?1').bind(email).first();
    // HER GİRİŞTE E-POSTA KODU (11 Aralık 2026, istisnasız): şifre doğru olsa da oturum anahtarı ancak e-postaya
    // giden 6 haneli kodla verilir. Kodsuz istek kodu gönderir (202), kodlu istek doğrular. Kod doğrulanınca e-posta
    // da doğrulanmış sayılır.
    const loginWithCode = async (user, restored) => {
      const code = body?.code;
      if (code === undefined || code === null || code === '') {
        ctx.waitUntil(sendCode(env, email, 'login', user.id, { name: user.name, lang }).catch((error) => console.error('login mail', String(error))));
        return json({ codeRequired: true }, 202);
      }
      if (!(await useCode(env, email, 'login', code))) return fail(400, 'Kod hatalı ya da süresi geçmiş. Yeni kod iste.');
      if (!login.verified) await db.prepare('UPDATE email_logins SET verified = 1 WHERE email = ?1').bind(email).run();
      return json({ user: userView(origin, user), token: await issueToken(env, user.id), verified: true, ...(restored ? { restored: true } : {}) });
    };

    if (segments[3] === 'register') {
      if (!validPassword(body?.password)) return fail(400, 'Şifre en az 8 karakter olmalı.');
      const current = await authenticate(request, env);
      if (login) {
        if (current?.id === login.user) return json({ user: userView(origin, current), verified: Boolean(login.verified) });
        // Aynı e-posta + doğru şifre: giriş say (ör. uygulama silinip kurulmuş). Girişte olduğu gibi önce e-posta kodu.
        if (sameText(await passwordHash(body.password, login.salt), login.hash)) {
          const user = await db.prepare('SELECT * FROM users WHERE id = ?1').bind(login.user).first();
          if (user) return loginWithCode(user, true);
        }
        return fail(409, 'Bu e-postayla bir Orvian hesabı var. Giriş yap ya da şifreni sıfırla.');
      }
      const salt = randomToken().slice(0, 22);
      const hash = await passwordHash(body.password, salt);
      if (current) {
        await db.batch([
          db.prepare('DELETE FROM email_logins WHERE user = ?1').bind(current.id),
          db.prepare('INSERT INTO email_logins (email, user, hash, salt, verified, created_at) VALUES (?1, ?2, ?3, ?4, 0, ?5)').bind(email, current.id, hash, salt, now),
        ]);
        ctx.waitUntil(sendCode(env, email, 'verify', current.id, { welcome: true, name: current.name, lang }).catch((error) => console.error('verify mail', String(error))));
        return json({ user: userView(origin, current), verified: false });
      }
      if (await limited(env, 'signup', ip, Number(env.SIGNUP_LIMIT ?? 6), 3_600_000)) return fail(429, 'Çok fazla deneme. Biraz sonra tekrar dene.');
      let name = cleanText(body?.name, 40);
      if (!name || name.length < 2 || offensive(name)) name = 'Gezgin';
      const token = randomToken();
      const id = newId();
      const handle = await uniqueHandle(env, name);
      await db.batch([
        db.prepare('INSERT INTO users (id, token_hash, name, handle, search, created_at, seen_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)')
          .bind(id, await sha256(token), name, handle, fold(name + ' ' + handle), now),
        db.prepare('INSERT INTO email_logins (email, user, hash, salt, verified, created_at) VALUES (?1, ?2, ?3, ?4, 0, ?5)').bind(email, id, hash, salt, now),
      ]);
      ctx.waitUntil(sendCode(env, email, 'verify', id, { welcome: true, name, lang }).catch((error) => console.error('verify mail', String(error))));
      return json({ user: { id, name, handle, avatar: null, bio: null }, token, verified: false }, 201);
    }

    if (segments[3] === 'login') {
      const ok = login && typeof body?.password === 'string' && sameText(await passwordHash(body.password, login.salt), login.hash);
      const user = ok ? await db.prepare('SELECT * FROM users WHERE id = ?1').bind(login.user).first() : null;
      if (!user) return fail(401, 'E-posta veya şifre hatalı.');
      return loginWithCode(user, false);
    }

    // reset: { email } → kod gönder · { email, code, password } → yeni şifre + oturum
    if (body?.code === undefined) {
      if (login) ctx.waitUntil(sendCode(env, email, 'reset', login.user, { lang }).catch((error) => console.error('reset mail', String(error))));
      return json({ ok: true });
    }
    if (!validPassword(body?.password)) return fail(400, 'Şifre en az 8 karakter olmalı.');
    if (!login || !(await useCode(env, email, 'reset', body.code))) return fail(400, 'Kod hatalı ya da süresi geçmiş.');
    const user = await db.prepare('SELECT * FROM users WHERE id = ?1').bind(login.user).first();
    if (!user) return fail(404, 'Hesap bulunamadı.');
    const salt = randomToken().slice(0, 22);
    await db.batch([
      db.prepare('UPDATE email_logins SET hash = ?2, salt = ?3, verified = 1 WHERE email = ?1').bind(email, await passwordHash(body.password, salt), salt),
      // Şifre sıfırlanınca hesaptaki bütün eski oturumlar kapanır (17 Aralık 2026). Biri e-postayı önceden kendi şifresiyle
      // kaydedip hesabı açık tutuyorsa, gerçek sahibi sıfırlayınca o oturum da düşer.
      db.prepare('UPDATE users SET token_hash = ?2 WHERE id = ?1').bind(user.id, await sha256(randomToken())),
      db.prepare('DELETE FROM tokens WHERE user = ?1').bind(user.id),
      db.prepare('DELETE FROM push_tokens WHERE user = ?1').bind(user.id),
    ]);
    return json({ user: userView(origin, user), token: await issueToken(env, user.id), verified: true, signedOutOthers: true });
  }

  // Retired: a revoked session must never silently create an anonymous account.
  if (method==='POST' && path==='/v1/users') return fail(410,'Lütfen yeniden giriş yapın.');

  if (method === 'POST' && path === '/v1/plus/webhook') return plusHook(request, env, { json, fail, sha256, now });

  const me = await authenticate(request, env);
  if (!me) return fail(401, 'Oturum geçersiz');
  const meId = me.id;
  // Satın alma, geri yükleme ve uygulama açılışından sonra: üyelik mağazaya sorulur, Plus rozeti buna göre yanar.
  if (method === 'POST' && path === '/v1/plus/sync') {
    if (await limited(env, 'plus-sync', meId, 10, 60_000)) return fail(429, 'Biraz bekleyip tekrar dene.');
    return json({ plus: await syncPlus(env, meId, now) });
  }
  if (path === '/v1/plus/gift') return giftRoute(request, env, ctx, { me, method, now }, { json, fail, limited, readBody: readMessageBody, notifyUser });
  // Yönetici ve işletme hesapları (30 Aralık 2026): accounts.js
  if (segments[1] === 'staff') return staffRoute(request, env, ctx, { me, segments, method, url, now, origin }, { json, fail, limited, readBody: readMessageBody, cleanText, fold, mediaUrl, notifyUser });
  if (segments[1] === 'business') return await businessRoute(request, env, { me, path, method, now, origin }, { json, fail, limited, readBody: readMessageBody, cleanText, offensive }) ?? fail(404, 'İçerik bulunamadı.');
  if (path === '/v1/visits') return visitRoute(request, env, { me, method, url, now }, { json, fail, limited, readBody: (req) => readMessageBody(req, 80_000) });
  if (segments[1] === 'groups' || segments[1] === 'group-events') {
    const handled = await groupRoute(request, env, ctx, { me, segments, method, url, now, origin },
      { json, fail, limited, readBody: readMessageBody, newId, offensive, cleanText, cleanNumber, fold, mediaUrl, notifyUser, notBlocked, PLUS, plusOf });
    return handled ?? fail(404, 'İçerik bulunamadı.');
  }
  if (segments[1] === 'stories' || segments[1] === 'highlights') {
    const handled = await storyRoute(request, env, { me, segments, method, url, now, origin },
      { json, fail, limited, readBody: readMessageBody, newId, cleanText, offensive, mediaUrl, notBlocked, PLUS, plusOf });
    return handled ?? fail(404, 'İçerik bulunamadı.');
  }
  if (segments[1] === 'journey') return journey(request,env,{me,segments,method,now},{json,fail,limited,readBody:readMessageBody,newId,offensive});
  // Ortak geziler (16 Aralık 2026): trips.js
  if (segments[1] === 'trips') {
    const handled = await tripRoute(request, env, ctx, { me, segments, method, now, origin },
      { json, fail, userView, limited, notifyUser, readBody: readMessageBody, newId });
    if (handled) return handled;
  }
  // Orvian asistanı (21 Aralık 2026): Workers AI ile yer hakkında soru-cevap. ai.js
  if (segments[1] === 'ai') return await aiRoute(request, env, ctx, { me, method, path }, { json, fail, limited, readBody: readMessageBody, sha256 }) ?? fail(404, 'İçerik bulunamadı.');
  if(path === '/v1/guidance' && method === 'POST'){
    const body=await request.json().catch(()=>null);
    const lang=body?.lang;
    if(!['tr','en'].includes(lang)||!Array.isArray(body?.texts)||body.texts.length>12)return fail(400,'Dil veya metin geçersiz');
    if(await limited(env,'voice',meId,180,3600000))return fail(429, 'Çok fazla deneme. Biraz sonra tekrar dene.');
    const words=voiceCommands[lang];
    const allowed=new Set(Object.values(words));
    for(let n=1;n<=12;n++)allowed.add(words.circle.replace('#',n));
    for(let n=5;n<=550;n+=5)allowed.add(words.distance.replace('#',n));
    for (const row of (await db.prepare('SELECT speech FROM campaign_details WHERE lang=? AND speech IS NOT NULL').bind(lang).all()).results)
      allowed.add((lang==='tr'?'Sponsor mesajı':'Sponsored message')+'. '+row.speech);
    const texts=[...new Set(body.texts.filter(text=>allowed.has(text)))];
    const items=await Promise.all(texts.map(async text=>({text,id:await voiceClipId(sha256,lang,text)})));
    if (items.length) await db.batch(items.map(({id,text})=>db.prepare('INSERT OR IGNORE INTO voice_work(id,language,phrase,requested) VALUES(?,?,?,?)').bind(id,lang,text,now)));
    const ready=items.length?(await db.prepare('SELECT id FROM voice_work WHERE audio IS NOT NULL AND id IN ('+items.map(()=>'?').join(',')+')').bind(...items.map(i=>i.id)).all()).results:[];
    return json({items:items.map(i=>({...i,ready:ready.some(r=>r.id===i.id)}))});
  }

  if (path === '/v1/messages' && method === 'GET') {
    const view = chatView(url);
    const { results } = await db.prepare(`SELECT u.id, u.name, u.handle, u.avatar, u.bio, ${PLUS},
      m.id AS message_id, m.sender, m.body, m.created_at AS message_created_at, ${MESSAGE_EXTRAS},
      coalesce(k.pinned_at, 0) AS pinned_at, coalesce(k.muted_until, 0) AS muted_until, coalesce(fs.read_at, 0) AS friend_read, coalesce(fs.typing_at, 0) AS friend_typing,
      CASE WHEN m.created_at > coalesce(s.read_at, 0) THEN (SELECT count(*) FROM (SELECT id, sender, created_at FROM direct_messages WHERE a = f.a AND b = f.b ORDER BY seq DESC LIMIT 120) d
        WHERE d.sender = u.id AND d.created_at > coalesce(s.read_at, 0) AND NOT EXISTS (SELECT 1 FROM direct_message_unsent WHERE message_id = d.id)) ELSE 0 END AS unread
      FROM friendships f JOIN users u ON u.id = CASE WHEN f.a = ?1 THEN f.b ELSE f.a END
      JOIN direct_messages m ON m.seq = (SELECT seq FROM direct_messages WHERE a = f.a AND b = f.b ORDER BY seq DESC LIMIT 1)
      ${MESSAGE_JOINS('m')}
      LEFT JOIN chat_state s ON s.member = ?1 AND s.other = u.id LEFT JOIN chat_state fs ON fs.member = u.id AND fs.other = ?1
      LEFT JOIN chat_prefs k ON k.member = ?1 AND k.other = u.id
      WHERE (f.a = ?1 OR f.b = ?1) AND f.status = 'accepted' AND ${notBlocked('u.id')}
      ORDER BY coalesce(k.pinned_at, 0) > 0 DESC, m.seq DESC LIMIT 60`).bind(meId).all();
    const near = view.rich ? await chat.presenceOf(db, meId, results.map((row) => row.id)) : null;
    if (near && url.searchParams.get('here') === '1') await chat.markHere(db, meId, near.mine, now);
    return json({ conversations: results.map((row) => {
      const friend = near?.of(row.id, now);
      return { friend: userView(origin, row), unread: Math.min(99, row.unread ?? 0), lastMessage: messageView({ ...row, id: row.message_id, created_at: row.message_created_at }, view),
        ...(friend && { pinned: row.pinned_at > 0, mutedUntil: row.muted_until, online: friend.online, typing: friend.typing && now - row.friend_typing < 7_000,
          friendReadAt: friend.receipts ? row.friend_read : 0 }) };
    }), ...(near && { level: CHAT_LEVEL, now, settings: near.settings }) });
  }
  if (path === '/v1/messages/settings' && method === 'POST') return chat.saveSettings(env, meId, await readMessageBody(request).catch(() => null), now);
  if (path === '/v1/messages/search' && method === 'GET') return chat.searchMessages(env, url, meId);
  if (segments[0] === 'v1' && segments[1] === 'messages' && segments.length >= 3) {
    const other = segments[2];
    if (!validChatUser(meId, other)) return fail(400, 'Geçersiz kişi');
    const [a, b] = pair(meId, other);
    if (segments.length === 3) {
      if (method === 'GET') return readFriendMessages(db, url, a, b, meId, other, now);
      if (method === 'POST') return writeFriendMessage(request, env, url, a, b, meId, now, 'text', ctx, me);
      return fail(405, 'Bu yöntem desteklenmiyor');
    }
    if (segments.length === 4 && (segments[3] === 'photo' || segments[3] === 'voice') && method === 'POST') {
      return writeFriendMessage(request, env, url, a, b, meId, now, segments[3], ctx, me);
    }
    if (segments.length === 4 && segments[3] === 'search' && method === 'GET') return chat.searchMessages(env, url, meId, other);
    if (segments.length === 4 && segments[3] === 'prefs' && method === 'POST') {
      return chat.savePrefs(env, a, b, meId, other, await readMessageBody(request).catch(() => null), now);
    }
    if (segments.length === 4 && method === 'PATCH') return chat.editMessage(env, a, b, segments[3], meId, await readMessageBody(request).catch(() => null), now);
    if (segments.length === 4 && method === 'DELETE') return unsendMessage(db, a, b, segments[3], meId, now);
    if (segments.length === 4 && segments[3] === 'typing' && method === 'POST') {
      if (!await db.prepare(CHAT_ALLOWED).bind(a, b).first()) return chatForbidden();
      await db.prepare(`INSERT INTO chat_state (member, other, typing_at) VALUES (?1, ?2, ?3)
        ON CONFLICT(member, other) DO UPDATE SET typing_at = excluded.typing_at`).bind(meId, other, now).run();
      return json({ ok: true });
    }
    if (segments.length === 5 && segments[4] === 'heart' && method === 'POST') {
      return reactToMessage(db, a, b, segments[3], meId, await request.json().catch(() => null), now);
    }
    if (segments.length === 5 && segments[4] === 'voice' && method === 'GET') return readFriendMessageVoice(db, a, b, segments[3]);
    if (segments.length === 5 && segments[4] === 'photo' && method === 'GET') {
      return readFriendMessagePhoto(db, a, b, segments[3]);
    }
    return fail(404, 'Mesaj yolu bulunamadı.');
  }

  if (path === '/v1/me') {
    if (method === 'GET') {
      const chosen = await db.prepare('SELECT (SELECT handle FROM chosen_handles WHERE member=?1) AS handle, (SELECT 1 FROM age_confirmed WHERE member=?1) AS age').bind(meId).first();
      const role = await roleOf(db, meId);
      return json({ user: {...userView(origin, me), chosen: chosen?.handle === me.handle, ageConfirmed: Boolean(chosen?.age), ...(role ? { role } : {})} });
    }
    if (method === 'PATCH') {
      const body = await request.json().catch(() => null);
      if (!body || typeof body !== 'object' || Array.isArray(body)) return fail(400, 'Güncellenecek alan yok.');
      // Yaş adımı telefonda geçildi: yalnız "onayladı" bilgisi yazılır, tarih gelmez. Bir daha sorulmaz (App.tsx).
      if (body.ageConfirmed === true) await db.prepare('INSERT OR IGNORE INTO age_confirmed(member,at) VALUES(?,?)').bind(meId,now).run();
      const name = body.name === undefined ? me.name : cleanText(body.name, 40);
      if (body.name !== undefined && (!name || name.length < 2 || offensive(name))) return fail(400, 'Bu ad kullanılamaz.');
      const bio = body.bio === undefined ? me.bio : cleanText(body.bio, 160);
      if (bio && offensive(bio)) return fail(400, 'Uygunsuz ifade');
      const handle = body.handle === undefined ? me.handle : String(body.handle).trim().toLowerCase();
      if (body.handle !== undefined && (!/^[a-z0-9][a-z0-9_.]{1,16}[a-z0-9]$/.test(handle) || offensive(handle))) return fail(400,'Geçersiz kullanıcı adı.');
      if (body.handle !== undefined && await db.prepare('SELECT 1 FROM users WHERE handle=? AND id!=?').bind(handle,meId).first()) return fail(409,'Kullanıcı adı alınmış.');
      const avatar = body.avatar === undefined ? me.avatar : (body.avatar ? String(body.avatar).replace(/^.*\/m\//, '') : null);
      // Profil fotoğrafı yalnız kişinin kendi yüklediği bir görsel olabilir (başkasının görseli ya da rastgele metin değil).
      if (body.avatar && avatar !== me.avatar && !(await db.prepare('SELECT 1 FROM media WHERE id = ?1 AND owner = ?2').bind(avatar, meId).first())) {
        return fail(400, 'Fotoğraf bulunamadı.');
      }
      // Only patch supplied columns. A concurrent avatar sync must not roll back a chosen handle.
      const changes = [];
      const values = [];
      for (const [key,value] of Object.entries({name,handle,bio,avatar})) {
        if (body[key] === undefined) continue;
        changes.push(key+'=?');
        values.push(value);
      }
      if(!changes.length)return body.ageConfirmed === true ? json({ ok: true }) : fail(400,'Güncellenecek alan yok.');
      const writes=[db.prepare('UPDATE users SET '+changes.join(',')+' WHERE id=?').bind(...values,meId)];
      if (body.handle !== undefined) writes.push(db.prepare('INSERT OR REPLACE INTO chosen_handles(member,handle) VALUES(?,?)').bind(meId,handle));
      if (body.name!==undefined || body.handle!==undefined) writes.push(db.prepare('UPDATE users SET search=? WHERE id=?').bind(fold(name+' '+handle),meId));
      const read=db.prepare(`SELECT u.id,u.name,u.handle,u.bio,u.avatar,h.handle AS picked,EXISTS(SELECT 1 FROM age_confirmed WHERE member=u.id) AS age,${PLUS} FROM users u LEFT JOIN chosen_handles h ON u.id=h.member WHERE u.id=?`).bind(meId);
      try {
        const result=await db.batch([...writes,read]);
        const user=result[result.length-1].results[0];
        if (!user)return fail(401,'Oturum geçersiz');
        const role=await roleOf(db,meId);
        return json({user:{...userView(origin,user),chosen:user.picked===user.handle,ageConfirmed:Boolean(user.age),...(role?{role}:{})}});
      } catch (e) {
        if (String(e).includes('UNIQUE constraint failed: users.handle')) return fail(409,'Kullanıcı adı alınmış.');
        throw e;
      }
    }
    if (method === 'DELETE') {
      await db.batch(accountDeletion(db,meId));
      return json({ ok: true });
    }
  }

  if (method === 'GET' && path === '/v1/users/search') {
    const words = fold(url.searchParams.get('q') ?? '').replace(/^@/, '').split(/\s+/).filter(Boolean).slice(0, 4);
    if (!words.length || words.join('').length < 2) return json({ users: [] });
    const clauses = words.map((_, index) => 'u.search LIKE ?' + (index + 2));
    const { results } = await db.prepare(`SELECT u.*, ${PLUS}, f.status, f.requested_by FROM users u
      LEFT JOIN friendships f ON (f.a = MIN(u.id, ?1) AND f.b = MAX(u.id, ?1))
      WHERE u.id != ?1 AND ${clauses.join(' AND ')} AND ${notBlocked('u.id')}
      ORDER BY (f.status = 'accepted') DESC, u.seen_at DESC LIMIT 25`)
      .bind(meId, ...words.map((word) => '%' + word + '%')).all();
    return json({ users: results.map((row) => ({ ...userView(origin, row),
      relation: !row.status ? 'none' : row.status === 'accepted' ? 'friend' : row.requested_by === meId ? 'outgoing' : 'incoming' })) });
  }

  if (method === 'GET' && segments[1] === 'users' && segments[2]) {
    // /v1/users/@kullanıcıadı: profil linkinden (/u/<ad>) uygulamada açarken.
    const decoded = safeDecode(segments[2]) ?? '';
    const byHandle = decoded.startsWith('@');
    const row = byHandle
      ? await db.prepare(`SELECT u.*, ${PLUS} FROM users u WHERE u.handle = ?1`).bind(fold(decoded.slice(1)).slice(0, 24)).first()
      : await db.prepare(`SELECT u.*, ${PLUS} FROM users u WHERE u.id = ?1`).bind(segments[2]).first();
    const blocked = row && await db.prepare('SELECT 1 FROM blocks WHERE (user = ?1 AND blocked = ?2) OR (user = ?2 AND blocked = ?1)').bind(meId, row.id).first();
    if (!row || blocked) return fail(404, 'Kişi bulunamadı');
    const counts = await db.prepare(`SELECT (SELECT COUNT(*) FROM posts WHERE author = ?1 AND flags < 3 AND visibility <> 'group') AS posts,
      (SELECT COUNT(*) FROM friendships WHERE (a = ?1 OR b = ?1) AND status = 'accepted') AS friends`).bind(row.id).first();
    return json({ user: { ...userView(origin, row), relation: await relation(env, meId, row.id), posts: counts.posts, friends: counts.friends,
      // Katıldığı ay yeter; gün ve saat verilmez.
      joined: row.created_at ? new Date(row.created_at).toISOString().slice(0, 7) : undefined,
      ...(row.biz ? { business: await businessOf(db, row.id, origin) } : {}), ...(await roleOf(db, row.id) ? { staff: true } : {}),
      groups: row.id === meId ? [] : await groupsInCommon(db, meId, row.id, now, (cover) => mediaUrl(origin, cover)) } });
  }

  // --- arkadaşlar
  if (path === '/v1/friends' && method === 'GET') {
    const { results } = await db.prepare(`SELECT u.*, ${PLUS}, f.status, f.requested_by, f.created_at AS since FROM friendships f
      JOIN users u ON u.id = CASE WHEN f.a = ?1 THEN f.b ELSE f.a END WHERE (f.a = ?1 OR f.b = ?1) ORDER BY f.created_at DESC`).bind(meId).all();
    const view = (row) => ({ ...userView(origin, row), since: row.since });
    return json({
      friends: results.filter((r) => r.status === 'accepted').map(view),
      incoming: results.filter((r) => r.status === 'pending' && r.requested_by !== meId).map(view),
      outgoing: results.filter((r) => r.status === 'pending' && r.requested_by === meId).map(view),
    });
  }
  if (segments[1] === 'friends' && segments[2]) {
    const other = segments[2];
    if (other === meId) return fail(400, 'Kendini arkadaş olarak ekleyemezsin.');
    const [a, b] = pair(meId, other);
    if (method === 'POST') {
      const exists = await db.prepare('SELECT 1 FROM users WHERE id = ?1').bind(other).first();
      const blocked = await db.prepare('SELECT 1 FROM blocks WHERE (user = ?1 AND blocked = ?2) OR (user = ?2 AND blocked = ?1)').bind(meId, other).first();
      if (!exists || blocked) return fail(404, 'Kişi bulunamadı');
      const current = await relation(env, meId, other);
      if (current === 'incoming') {
        await db.prepare("UPDATE friendships SET status = 'accepted', created_at = ?3 WHERE a = ?1 AND b = ?2").bind(a, b, now).run();
        await notifyUser(env, ctx, { to: other, from: meId, kind: 'accepted', vars: { name: me.name },
          data: { type: 'friend_accepted', userId: meId } });
      } else if (current === 'none') {
        if (await limited(env, 'friend', meId, 60, 3_600_000)) return fail(429, 'Çok fazla deneme. Biraz sonra tekrar dene.');
        await db.prepare("INSERT INTO friendships (a, b, status, requested_by, created_at) VALUES (?1, ?2, 'pending', ?3, ?4)").bind(a, b, meId, now).run();
        // İstek geri çekilip yeniden gönderilirse aynı kişiye saatte bir bildirim.
        if (!(await limited(env, 'push-friend', meId + ':' + other, 1, 3_600_000))) {
          await notifyUser(env, ctx, { to: other, from: meId, kind: 'request', vars: { name: me.name, handle: me.handle },
            data: { type: 'friend_request', userId: meId } });
        }
      }
      return json({ relation: await relation(env, meId, other) });
    }
    if (method === 'DELETE') {
      await db.prepare('DELETE FROM friendships WHERE a = ?1 AND b = ?2').bind(a, b).run();
      return json({ relation: 'none' });
    }
  }

  if (segments[1] === 'blocks' && segments[2] && segments[2] !== meId) {
    if (method === 'POST') {
      const [a, b] = pair(meId, segments[2]);
      await db.batch([
        db.prepare('INSERT OR IGNORE INTO blocks (user, blocked) VALUES (?1, ?2)').bind(meId, segments[2]),
        db.prepare('DELETE FROM friendships WHERE a = ?1 AND b = ?2').bind(a, b),
      ]);
      return json({ ok: true });
    }
    if (method === 'DELETE') {
      await db.prepare('DELETE FROM blocks WHERE user = ?1 AND blocked = ?2').bind(meId, segments[2]).run();
      return json({ ok: true });
    }
  }

  // --- e-posta doğrulama (oturumlu)
  if (segments[1] === 'auth' && segments[2] === 'email' && !segments[3]) {
    const login = await db.prepare('SELECT email, verified FROM email_logins WHERE user = ?1').bind(meId).first();
    if (method === 'GET') return json({ email: login?.email ?? null, verified: Boolean(login?.verified) });
  }
  if (method === 'POST' && path === '/v1/auth/email/verify') {
    const login = await db.prepare('SELECT email, verified FROM email_logins WHERE user = ?1').bind(meId).first();
    if (!login) return fail(404, 'Bu hesaba bağlı e-posta yok.');
    if (login.verified) return json({ verified: true });
    const body = await request.json().catch(() => ({}));
    if (body?.code === undefined) {
      if (await limited(env, 'verify-mail', meId, 6, 3_600_000)) return fail(429, 'Çok fazla deneme. Biraz sonra tekrar dene.');
      try {
        const sent = await sendCode(env, login.email, 'verify', meId, { lang });
        return json({ verified: false, sent });
      } catch (error) {
        console.error('verify mail', String(error));
        return fail(503, 'Şu an e-posta gönderilemiyor. Biraz sonra tekrar dene.');
      }
    }
    if (!(await useCode(env, login.email, 'verify', body.code))) return fail(400, 'Kod hatalı ya da süresi geçmiş.');
    await db.prepare('UPDATE email_logins SET verified = 1 WHERE user = ?1').bind(meId).run();
    return json({ verified: true });
  }

  // --- bulut yedeği
  if (segments[1] === 'backup') {
    if (path === '/v1/backup/info' && method === 'GET') {
      const row = await db.prepare('SELECT size, updated_at, device FROM backups WHERE user = ?1').bind(meId).first();
      const photos = await db.prepare('SELECT COUNT(*) AS n FROM backup_photos WHERE user = ?1').bind(meId).first();
      return json({ backup: row ? { size: row.size, updatedAt: row.updated_at, device: row.device ?? null, photos: photos?.n ?? 0 } : null });
    }
    if (path === '/v1/backup' && method === 'GET') {
      const row = await db.prepare('SELECT size, updated_at, device FROM backups WHERE user = ?1').bind(meId).first();
      if (!row) return fail(404, 'Yedek yok');
      const { results } = await db.prepare('SELECT data FROM backup_parts WHERE user = ?1 ORDER BY part').bind(meId).all();
      // D1 BLOB'u dizi olarak döndürebilir: önce baytlara çevir.
      const chunks = results.map((part) => new Uint8Array(part.data));
      const packed = new Uint8Array(chunks.reduce((sum, chunk) => sum + chunk.byteLength, 0));
      let offset = 0;
      for (const chunk of chunks) { packed.set(chunk, offset); offset += chunk.byteLength; }
      const text = new TextDecoder().decode(await gunzip(packed));
      const photos = await db.prepare('SELECT name, media FROM backup_photos WHERE user = ?1').bind(meId).all();
      const head = JSON.stringify({ updatedAt: row.updated_at, device: row.device ?? null, photos: photos.results.map((p) => ({ name: p.name, url: mediaUrl(origin, p.media) })) });
      return new Response(head.slice(0, -1) + ',"data":' + text + '}', { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...cors } });
    }
    if (path === '/v1/backup' && method === 'PUT') {
      if (await limited(env, 'backup', meId, 40, 3_600_000)) return fail(429, 'Çok fazla deneme. Biraz sonra tekrar dene.');
      const expected=request.headers.get('X-Revision');
      if (expected!=null) {
        const row=await db.prepare('SELECT updated_at FROM backups WHERE user=?').bind(meId).first();
        if (Number(expected)!==(row?.updated_at??0))return fail(409,'Bulut yedeği değişti');
      }
      if (tooLarge(request, MAX_BACKUP)) return fail(413, 'Yedek çok büyük');
      const raw = new Uint8Array(await request.arrayBuffer());
      if (!raw.byteLength || raw.byteLength > MAX_BACKUP) return fail(413, 'Yedek çok büyük');
      try { JSON.parse(new TextDecoder().decode(raw)); } catch { return fail(400, 'Yedek bozuk'); }
      const packed = await gzip(raw);
      const device = cleanText(request.headers.get('X-Device'), 60);
      const statements = [
        db.prepare('DELETE FROM backup_parts WHERE user = ?1').bind(meId),
        db.prepare('INSERT INTO backups (user, size, updated_at, device) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(user) DO UPDATE SET size = ?2, updated_at = ?3, device = ?4')
          .bind(meId, raw.byteLength, now, device),
      ];
      for (let at = 0, part = 0; at < packed.byteLength; at += MEDIA_PART, part += 1) {
        statements.push(db.prepare('INSERT INTO backup_parts (user, part, data) VALUES (?1, ?2, ?3)').bind(meId, part, packed.slice(at, at + MEDIA_PART)));
      }
      await db.batch(statements);
      return json({ updatedAt: now, size: raw.byteLength, stored: packed.byteLength });
    }
    if (path === '/v1/backup' && method === 'DELETE') {
      await db.batch([
        db.prepare('DELETE FROM media_parts WHERE id IN (SELECT media FROM backup_photos WHERE user = ?1)').bind(meId),
        db.prepare('DELETE FROM media WHERE id IN (SELECT media FROM backup_photos WHERE user = ?1)').bind(meId),
        db.prepare('DELETE FROM backup_photos WHERE user = ?1').bind(meId),
        db.prepare('DELETE FROM backup_parts WHERE user = ?1').bind(meId),
        db.prepare('DELETE FROM backups WHERE user = ?1').bind(meId),
      ]);
      return json({ ok: true });
    }
    // Yedek fotoğrafları: PUT /v1/backup/photos/<dosya adı> (ham görüntü) · POST /v1/backup/photos/prune { keep: [ad] }
    if (segments[2] === 'photos' && segments[3] === 'prune' && method === 'POST') {
      const body = await request.json().catch(() => null);
      const keep = new Set(Array.isArray(body?.keep) ? body.keep.map(String) : []);
      const { results } = await db.prepare('SELECT name, media FROM backup_photos WHERE user = ?1').bind(meId).all();
      const gone = results.filter((row) => !keep.has(row.name));
      const statements = gone.flatMap((row) => [
        db.prepare('DELETE FROM media_parts WHERE id = ?1').bind(row.media),
        db.prepare('DELETE FROM media WHERE id = ?1 AND owner = ?2').bind(row.media, meId),
        db.prepare('DELETE FROM backup_photos WHERE user = ?1 AND name = ?2').bind(meId, row.name),
      ]);
      if (statements.length) await db.batch(statements);
      return json({ removed: gone.length });
    }
    if (segments[2] === 'photos' && segments[3] && method === 'PUT') {
      const name = safeDecode(segments[3]);
      if (!name || !/^[\w.-]{1,100}$/.test(name)) return fail(400, 'Dosya adı');
      const existing = await db.prepare('SELECT media FROM backup_photos WHERE user = ?1 AND name = ?2').bind(meId, name).first();
      if (existing) return json({ name, url: mediaUrl(origin, existing.media) });
      const count = await db.prepare('SELECT COUNT(*) AS n FROM backup_photos WHERE user = ?1').bind(meId).first();
      if ((count?.n ?? 0) >= MAX_BACKUP_PHOTOS) return fail(507, 'Yedek fotoğraf sınırı doldu');
      if (await limited(env, 'backup-photo', meId, 400, 3_600_000)) return fail(429, 'Çok fazla deneme. Biraz sonra tekrar dene.');
      if (tooLarge(request, MAX_MEDIA)) return fail(413, 'Fotoğraf çok büyük');
      const data = await request.arrayBuffer();
      if (!data.byteLength || data.byteLength > MAX_MEDIA) return fail(413, 'Fotoğraf çok büyük');
      const head = new Uint8Array(data, 0, Math.min(12, data.byteLength));
      const type = head[0] === 0xFF && head[1] === 0xD8 ? 'image/jpeg'
        : head[0] === 0x89 && head[1] === 0x50 ? 'image/png'
          : String.fromCharCode(...head.slice(8, 12)) === 'WEBP' ? 'image/webp' : null;
      if (!type) return fail(415, 'Yalnız JPEG, PNG ya da WebP');
      const id = newId();
      const statements = [
        db.prepare('INSERT INTO media (id, owner, type, size, created_at) VALUES (?1, ?2, ?3, ?4, ?5)').bind(id, meId, type, data.byteLength, now),
        db.prepare('INSERT INTO backup_photos (user, name, media, created_at) VALUES (?1, ?2, ?3, ?4)').bind(meId, name, id, now),
      ];
      for (let offset = 0, part = 0; offset < data.byteLength; offset += MEDIA_PART, part += 1) {
        statements.push(db.prepare('INSERT INTO media_parts (id, part, data) VALUES (?1, ?2, ?3)').bind(id, part, data.slice(offset, offset + MEDIA_PART)));
      }
      await db.batch(statements);
      return json({ name, url: mediaUrl(origin, id) }, 201);
    }
    return fail(404, 'İçerik bulunamadı.');
  }

  // --- fotoğraflar
  if (method === 'POST' && path === '/v1/media') {
    if (await limited(env, 'media', meId, 40, 3_600_000)) return fail(429, 'Çok fazla deneme. Biraz sonra tekrar dene.');
    if (tooLarge(request, MAX_MEDIA)) return fail(413, 'Fotoğraf çok büyük');
    const data = await request.arrayBuffer();
    if (!data.byteLength || data.byteLength > MAX_MEDIA) return fail(413, 'Fotoğraf çok büyük');
    // Tür dosyanın ilk baytlarından (Android'in yükleyicisi Content-Type'ı boş ya da octet-stream gönderebiliyor).
    const head = new Uint8Array(data, 0, Math.min(12, data.byteLength));
    const sniffed = head[0] === 0xFF && head[1] === 0xD8 ? 'image/jpeg'
      : head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4E && head[3] === 0x47 ? 'image/png'
        : String.fromCharCode(...head.slice(0, 4)) === 'RIFF' && String.fromCharCode(...head.slice(8, 12)) === 'WEBP' ? 'image/webp' : null;
    // Tür YALNIZ içerikten: Content-Type başlığına güvenilmez (HTML/SVG gövdesi "image/png" diye yüklenemesin).
    const type = sniffed;
    if (!type) return fail(415, 'Yalnız JPEG, PNG ya da WebP');
    const id = newId();
    const statements = [db.prepare('INSERT INTO media (id, owner, type, size, created_at) VALUES (?1, ?2, ?3, ?4, ?5)').bind(id, meId, type, data.byteLength, now)];
    for (let offset = 0, part = 0; offset < data.byteLength; offset += MEDIA_PART, part += 1) {
      statements.push(db.prepare('INSERT INTO media_parts (id, part, data) VALUES (?1, ?2, ?3)').bind(id, part, data.slice(offset, offset + MEDIA_PART)));
    }
    await db.batch(statements);
    return json({ id, url: mediaUrl(origin, id) }, 201);
  }

  // --- akış
  if (method === 'GET' && path === '/v1/feed') {
    const scope = url.searchParams.get('scope') ?? 'all';
    const before = cleanNumber(url.searchParams.get('before'), 0, 1e15) ?? now + 60_000;
    const limit = Math.round(cleanNumber(url.searchParams.get('limit'), 1, 50) ?? 20);
    // Grup paylaşımı yalnız üyenin akışında; kişinin profilinde ve arkadaşlar akışında görünmez.
    const shared = `(p.visibility = 'public' OR (p.visibility = 'friends' AND p.author IN (${FRIENDS_OF})))`;
    const group = scope === 'group' ? url.searchParams.get('group') ?? '' : '';
    if (scope === 'group' && !(await groupReadable(db, meId, group, now))) return fail(404, 'Grup bulunamadı.');
    const filter = scope === 'friends' ? `p.author IN (${FRIENDS_OF}) AND p.visibility <> 'group'`
      : scope === 'mine' ? 'p.author = ?1'
        : scope === 'group' ? "p.visibility = 'group' AND p.id IN (SELECT post FROM post_groups WHERE grp = ?4)"
          : scope === 'groups' ? GROUP_VISIBLE
            : scope === 'user' ? `p.author = ?4 AND p.visibility <> 'group' AND (p.author = ?1 OR ${shared})` : `(p.author = ?1 OR ${shared} OR ${GROUP_VISIBLE})`;
    const sql = `${POST_SELECT} WHERE p.created_at < ?2 AND p.flags < 3 AND ${notBlocked('p.author')}
      AND (p.story = 0 OR p.created_at > ?5) AND ?4 IS NOT NULL AND ${filter} ORDER BY p.created_at DESC LIMIT ?3`;
    const { results } = await db.prepare(sql).bind(meId, before, limit, group || (url.searchParams.get('user') ?? ''), now - STORY_MS).all();
    return json({ posts: results.map((row) => postView(origin, row)), more: results.length === limit });
  }
  if (method === 'POST' && path === '/v1/posts') {
    const body = await request.json().catch(() => null);
    if (!body) return fail(400, 'boş');
    const title = cleanText(body.title, 120), text = cleanText(body.text, 2_000) ?? '', location = cleanText(body.location, 120);
    const media = body.media ? String(body.media).replace(/^.*\/m\//, '') : null;
    if (!title && !text && !media) return fail(400, 'Paylaşım boş');
    if ([title, text, location].some((value) => value && offensive(value))) return fail(400, 'Paylaşımda uygunsuz bir ifade var.');
    const group = body.group ? await groupForPost(db, meId, body.group, now) : null;
    if (body.group && !group) return fail(403, 'Önce gruba katıl.');
    const isStory = Boolean(body.story && !group);
    // Fotoğrafın üstüne yazılanlar: yalnız denetlenir, saklanmaz.
    if (isStory && offensive(cleanText(body.words, 1_000) ?? '')) return fail(400, 'Paylaşımda uygunsuz bir ifade var.');
    const poll = isStory ? readPoll(body.poll, cleanText) : null;
    if (poll === undefined) return fail(400, 'Ankete bir soru ve 2 ile 4 arası farklı seçenek yaz.');
    if (poll && [poll.question, ...poll.options].some(offensive)) return fail(400, 'Paylaşımda uygunsuz bir ifade var.');
    if (await limited(env, 'post', meId, 30, 3_600_000)) return fail(429, 'Çok sık paylaşım');
    if (media && !(await db.prepare('SELECT 1 FROM media WHERE id = ?1 AND owner = ?2').bind(media, meId).first())) return fail(400, 'Fotoğraf bulunamadı');
    const lat = cleanNumber(body.lat, -90, 90), lon = cleanNumber(body.lon, -180, 180);
    const tags = Array.isArray(body.tags) ? body.tags.map((tag) => cleanText(tag, 30)).filter(Boolean).slice(0, 6) : [];
    // Çift gönderim koruması (11 Aralık 2026): aynı kişi aynı içeriği 2 dk içinde yeniden gönderirse (ağ tekrarı, çift dokunuş)
    // yeni kayıt açılmaz, var olan gönderi döner.
    const twin = await db.prepare(`${POST_SELECT} WHERE p.author = ?1 AND p.created_at > ?2 AND p.text = ?3 AND COALESCE(p.title, '') = ?4
      AND COALESCE(p.media, '') = ?5 AND p.story = ?6 AND COALESCE((SELECT grp FROM post_groups WHERE post = p.id), '') = ?7 ORDER BY p.created_at DESC LIMIT 1`)
      .bind(meId, now - 120_000, text, title ?? '', media ?? '', body.story ? 1 : 0, group?.id ?? '').first();
    if (twin) return json({ post: postView(origin, twin) });
    const id = newId();
    const saved = db.prepare(`INSERT INTO posts (id, author, title, text, location, kind, tags, lat, lon, media, aspect, visibility, story, created_at)
      VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)`)
      .bind(id, meId, title, text, location, cleanText(body.kind, 40), JSON.stringify(tags), lat === null || lon === null ? null : lat, lat === null || lon === null ? null : lon,
        media, cleanNumber(body.aspect, 0.2, 5), group ? 'group' : body.visibility === 'friends' ? 'friends' : 'public', isStory ? 1 : 0, now);
    await db.batch([saved, ...(group ? [db.prepare('INSERT INTO post_groups (post, grp) VALUES (?1, ?2)').bind(id, group.id)] : []), ...(poll ? [savePoll(db, id, poll)] : [])]);
    const row = await db.prepare(POST_SELECT + ' WHERE p.id = ?2').bind(meId, id).first();
    // Arkadaşlara haber: kişi başına 3 saatte en çok bir bildirim (art arda paylaşım yağdırmasın).
    if (!group) ctx?.waitUntil?.((async () => {
      const { results: friends } = await db.prepare(FRIENDS_OF).bind(meId).all();
      const subject = title || location;
      for (const friend of friends) {
        const to = Object.values(friend)[0];
        if (await limited(env, 'push-fpost', meId + ':' + to, 1, 3 * 3_600_000)) continue;
        await notifyUser(env, null, { to, from: meId, topic: 'friend_post',
          kind: body.story ? 'story' : 'post',
          vars: { name: me.name, text: subject ? clip(subject, 90) + (text ? ' · ' + clip(text, 60) : '') : clip(text, 120) },
          data: { type: 'friend_post', postId: id } });
      }
    })().catch((error) => console.error('push', String(error))));
    return json({ post: postView(origin, row) }, 201);
  }
  if (segments[1] === 'posts' && segments[2]) {
    const post = await db.prepare('SELECT * FROM posts WHERE id = ?1').bind(segments[2]).first();
    if (method === 'DELETE' && segments.length === 3) {
      if (!post || post.author !== meId) return fail(404, 'İçerik bulunamadı.');
      await db.batch([
        db.prepare('DELETE FROM likes WHERE post = ?1').bind(post.id),
        db.prepare('DELETE FROM comment_likes WHERE comment IN (SELECT id FROM comments WHERE post = ?1)').bind(post.id),
        db.prepare('DELETE FROM comments WHERE post = ?1').bind(post.id),
        db.prepare('DELETE FROM media_parts WHERE id = ?1 AND EXISTS (SELECT 1 FROM media WHERE id = ?1 AND owner = ?2)').bind(post.media ?? '', meId),
        db.prepare('DELETE FROM media WHERE id = ?1 AND owner = ?2').bind(post.media ?? '', meId),
        ...dropStory(db, post.id),
        db.prepare('DELETE FROM posts WHERE id = ?1').bind(post.id),
      ]);
      return json({ ok: true });
    }
    if (!(await canSee(env, meId, post))) return fail(404, 'İçerik bulunamadı.');
    // Tek gönderi (bildirime dokununca uygulama açar).
    if (method === 'GET' && segments.length === 3) {
      const row = await db.prepare(POST_SELECT + ' WHERE p.id = ?2').bind(meId, post.id).first();
      return json({ post: postView(origin, row) });
    }
    if (segments[3] === 'like') {
      if (method === 'POST') {
        const added = await db.prepare('INSERT OR IGNORE INTO likes (post, user, created_at) VALUES (?1, ?2, ?3)').bind(post.id, meId, now).run();
        // Beğen-geri al-beğen bildirimi yağdırmasın: aynı gönderi için kişi başına günde bir.
        if (added.meta.changes && post.author !== meId && !(await limited(env, 'push-like', meId + ':' + post.id, 1, DAY))) {
          const subject = post.title || post.location;
          await notifyUser(env, ctx, { to: post.author, from: meId, kind: 'like', vars: { name: me.name, subject: clip(subject, 60) }, data: { type: 'like', postId: post.id } });
        }
      } else if (method === 'DELETE') await db.prepare('DELETE FROM likes WHERE post = ?1 AND user = ?2').bind(post.id, meId).run();
      const count = await db.prepare('SELECT COUNT(*) AS n FROM likes WHERE post = ?1').bind(post.id).first();
      // Eşik kutlaması (5, 10, 25, 50, 100 beğeni) gönderi başına bir kez.
      if (method === 'POST' && [5, 10, 25, 50, 100].includes(count.n) && !(await limited(env, 'push-milestone', post.id + ':' + count.n, 1, 365 * DAY))) {
        const subject = post.title || post.location;
        await notifyUser(env, ctx, { to: post.author, topic: 'milestone', kind: 'milestone', vars: { n: count.n, subject: clip(subject, 60) }, data: { type: 'like', postId: post.id } });
      }
      return json({ likes: count.n, liked: method === 'POST' });
    }
    if (segments[3] === 'comments') {
      if (method === 'GET') {
        const { results } = await db.prepare(`SELECT c.*, u.name, u.handle, u.avatar, ${PLUS},
          (SELECT COUNT(*) FROM comment_likes k WHERE k.comment = c.id) AS like_count,
          EXISTS (SELECT 1 FROM comment_likes k WHERE k.comment = c.id AND k.user = ?1) AS liked
          FROM comments c JOIN users u ON u.id = c.author
          WHERE c.post = ?2 AND ${notBlocked('c.author')}
          AND (SELECT count(*) FROM flags WHERE target='comment:'||c.id)<3 ORDER BY c.created_at LIMIT 300`).bind(meId, post.id).all();
        return json({ comments: results.map((row) => ({ id: row.id, text: row.text, createdAt: row.created_at, parent: row.parent ?? null,
          pinned: Boolean(row.pinned), likes: row.like_count ?? 0, liked: Boolean(row.liked),
          author: { id: row.author, name: row.name, handle: row.handle, avatar: mediaUrl(origin, faceOf(row)), ...plusOf(row) }, mine: row.author === meId })) });
      }
      if (method === 'POST') {
        const body = await request.json().catch(() => null);
        const text = cleanText(body?.text, 600);
        if (!text) return fail(400, 'Yorum boş');
        if (offensive(text)) return fail(400, 'Yorumda uygunsuz bir ifade var.');
        if (await limited(env, 'comment', meId, 60, 3_600_000)) return fail(429, 'Çok sık yorum');
        // Yanıt tek seviye: yanıta yanıt verilirse en üstteki yoruma bağlanır.
        let parent = null;
        if (body?.parent) {
          const above = await db.prepare('SELECT id, author, parent FROM comments WHERE id = ?1 AND post = ?2').bind(String(body.parent), post.id).first();
          if (!above) return fail(404, 'Yanıtlanan yorum silinmiş');
          parent = above.parent || above.id;
          if (above.author !== meId && above.author !== post.author) await notifyUser(env, ctx, { to: above.author, from: meId,
            kind: 'reply', vars: { name: me.name, text: clip(text, 160) }, data: { type: 'comment', postId: post.id } });
        }
        const id = newId();
        await db.prepare('INSERT INTO comments (id, post, author, text, created_at, parent) VALUES (?1, ?2, ?3, ?4, ?5, ?6)').bind(id, post.id, meId, text, now, parent).run();
        await notifyUser(env, ctx, { to: post.author, from: meId, kind: parent ? 'commentReply' : 'comment', vars: { name: me.name, text: clip(text, 160) },
          data: { type: 'comment', postId: post.id } });
        return json({ comment: { id, text, createdAt: now, parent, pinned: false, likes: 0, liked: false,
          author: { id: meId, name: me.name, handle: me.handle, avatar: mediaUrl(origin, faceOf(me)), ...plusOf(me) }, mine: true } }, 201);
      }
    }
  }
  if (segments[1] === 'comments' && segments[2] && (segments[3] === 'pin' || segments[3] === 'like') && (method === 'POST' || method === 'DELETE')) {
    const row = await db.prepare('SELECT c.id, c.post, c.author, c.parent, p.author AS owner FROM comments c JOIN posts p ON p.id = c.post WHERE c.id = ?1').bind(segments[2]).first();
    if (!row) return fail(404, 'Yorum silinmiş');
    if (segments[3] === 'pin') {
      if (row.owner !== meId) return fail(403, 'Yalnız gönderi sahibi sabitleyebilir');
      if (method === 'POST') await db.batch([
        db.prepare('UPDATE comments SET pinned = 0 WHERE post = ?1').bind(row.post),
        db.prepare('UPDATE comments SET pinned = 1 WHERE id = ?1').bind(row.parent || row.id),
      ]);
      else await db.prepare('UPDATE comments SET pinned = 0 WHERE id = ?1').bind(row.parent || row.id).run();
      return json({ ok: true, pinned: method === 'POST' ? (row.parent || row.id) : null });
    }
    // Göremediği (arkadaşa özel / engelli / gizlenmiş) gönderinin yorumu beğenilemez.
    if (!(await canSee(env, meId, await db.prepare('SELECT * FROM posts WHERE id = ?1').bind(row.post).first()))) return fail(404, 'Yorum silinmiş');
    if (method === 'POST') {
      if (await limited(env, 'comment-like', meId, 300, 3_600_000)) return fail(429, 'Çok sık');
      await db.prepare('INSERT OR IGNORE INTO comment_likes (comment, user, created_at) VALUES (?1, ?2, ?3)').bind(row.id, meId, now).run();
    } else await db.prepare('DELETE FROM comment_likes WHERE comment = ?1 AND user = ?2').bind(row.id, meId).run();
    const count = await db.prepare('SELECT COUNT(*) AS n FROM comment_likes WHERE comment = ?1').bind(row.id).first();
    return json({ likes: count.n, liked: method === 'POST' });
  }
  if (method === 'DELETE' && segments[1] === 'comments' && segments[2]) {
    const row = await db.prepare('SELECT c.id, c.author, p.author AS owner FROM comments c JOIN posts p ON p.id = c.post WHERE c.id = ?1').bind(segments[2]).first();
    if (!row || (row.author !== meId && row.owner !== meId)) return fail(404, 'İçerik bulunamadı.');
    // Yanıtlarıyla birlikte silinir.
    await db.batch([
      db.prepare('DELETE FROM comment_likes WHERE comment = ?1 OR comment IN (SELECT id FROM comments WHERE parent = ?1)').bind(row.id),
      db.prepare('DELETE FROM comments WHERE id = ?1 OR parent = ?1').bind(row.id),
    ]);
    return json({ ok: true });
  }

  // --- yere fotoğraf ekle / sil (önce POST /v1/media)
  if (method === 'POST' && segments[1] === 'places' && segments[2] && segments[3] === 'photos') {
    const body = await request.json().catch(() => null);
    const place = cleanText(safeDecode(segments[2]), 120);
    const media = body?.media ? String(body.media).replace(/^.*\/m\//, '') : null;
    if (!place || !media) return fail(400, 'eksik');
    if (await limited(env, 'place-photo', meId, 30, 3_600_000)) return fail(429, 'Çok sık fotoğraf');
    if (!(await db.prepare('SELECT 1 FROM media WHERE id = ?1 AND owner = ?2').bind(media, meId).first())) return fail(400, 'Fotoğraf bulunamadı');
    const id = newId();
    await db.prepare('INSERT INTO place_photos (id, place, owner, media, name, lat, lon, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)')
      .bind(id, place, meId, media, cleanText(body.name, 160), cleanNumber(body.lat, -90, 90), cleanNumber(body.lon, -180, 180), now).run();
    const row = await db.prepare(`SELECT pp.*, u.name, u.handle, u.avatar, ${PLUS} FROM place_photos pp JOIN users u ON u.id = pp.owner WHERE pp.id = ?1`).bind(id).first();
    return json({ photo: placePhotoView(origin, row, meId) }, 201);
  }
  if (method === 'DELETE' && segments[1] === 'place-photos' && segments[2]) {
    const row = await db.prepare('SELECT * FROM place_photos WHERE id = ?1 AND owner = ?2').bind(segments[2], meId).first();
    if (!row) return fail(404, 'İçerik bulunamadı.');
    await db.batch([
      db.prepare('DELETE FROM place_photos WHERE id = ?1').bind(row.id),
      db.prepare('DELETE FROM media_parts WHERE id = ?1').bind(row.media),
      db.prepare('DELETE FROM media WHERE id = ?1 AND owner = ?2').bind(row.media, meId),
    ]);
    return json({ ok: true });
  }

  // --- push anahtarları
  if (path === '/v1/push-tokens') {
    const body = await request.json().catch(() => ({}));
    if (method === 'POST') {
      const token = String(body?.token ?? '').trim();
      if (!PUSH_TOKEN.test(token)) return fail(400, 'Geçersiz bildirim anahtarı');
      if (await limited(env, 'push-token', meId, 30, 3_600_000)) return fail(429, 'Çok fazla deneme. Biraz sonra tekrar dene.');
      const platform = body.platform === 'ios' || body.platform === 'android' ? body.platform : null;
      const mute = Array.isArray(body.mute) ? body.mute.filter((topic) => PUSH_TOPICS.includes(topic)).join(',') || null : null;
      // Cihaz başka bir hesaba bağlıysa (aynı telefonda hesap değişti) bu hesaba geçer.
      await db.prepare(`INSERT INTO push_tokens (token, user, platform, created_at, updated_at, mute) VALUES (?1, ?2, ?3, ?4, ?4, ?5)
        ON CONFLICT(token) DO UPDATE SET user = ?2, platform = ?3, updated_at = ?4, mute = ?5`).bind(token, meId, platform, now, mute).run();
      if (body.tone === 2) await db.prepare('INSERT OR REPLACE INTO push_preferences(token,lang) VALUES(?,?)').bind(token,cleanText(body.lang,5) || 'tr').run();
      else await db.prepare('DELETE FROM push_preferences WHERE token=?').bind(token).run();
      // Hesap başına en çok 10 cihaz: eskiler düşer.
      // (16 Aralık 2026 düzeltmesi: alt sorgu iki sütun döndürüyordu → SQLite hatası, her kayıt 500 veriyordu.)
      await db.prepare('DELETE FROM push_tokens WHERE user = ?1 AND token NOT IN (SELECT token FROM push_tokens WHERE user = ?1 ORDER BY updated_at DESC LIMIT 10)').bind(meId).run();
      return json({ ok: true });
    }
    if (method === 'DELETE') {
      const token = cleanText(body?.token, 260);
      if (token) await db.prepare('DELETE FROM push_tokens WHERE token = ?1 AND user = ?2').bind(token, meId).run();
      else await db.prepare('DELETE FROM push_tokens WHERE user = ?1').bind(meId).run();
      return json({ ok: true });
    }
  }
  if (method === 'POST' && path === '/v1/push-tokens/test') {
    if (await limited(env, 'push-test', meId, 5, 3_600_000)) return fail(429, 'Çok sık deneme');
    const row = await db.prepare('SELECT COUNT(*) AS n FROM push_tokens WHERE user = ?1').bind(meId).first();
    if (!row?.n) return fail(404, 'Bu hesapta kayıtlı cihaz yok');
    await notifyUser(env, ctx, { to: meId, kind: 'test', data: { type: 'test' } });
    return json({ ok: true, devices: row.n });
  }

  // --- bildirimler: arkadaşlık istekleri, kabuller, beğeniler, yorumlar, fotoğraflarına gelenler (son 30 gün)
  if (method === 'GET' && path === '/v1/notifications') {
    const since = now - 30 * DAY;
    const person = (row) => ({ id: row.uid, name: row.name, handle: row.handle, avatar: mediaUrl(origin, faceOf(row)), ...plusOf(row) });
    const postInfo = (row) => ({ id: row.pid, title: row.title || row.location || null, photo: mediaUrl(origin, row.media) });
    const [requests, accepted, liked, commented] = await Promise.all([
      db.prepare(`SELECT u.id AS uid, u.name, u.handle, u.avatar, ${PLUS}, f.created_at AS at FROM friendships f JOIN users u ON u.id = f.requested_by
        WHERE (f.a = ?1 OR f.b = ?1) AND f.status = 'pending' AND f.requested_by != ?1 ORDER BY f.created_at DESC LIMIT 50`).bind(meId).all(),
      db.prepare(`SELECT u.id AS uid, u.name, u.handle, u.avatar, ${PLUS}, f.created_at AS at FROM friendships f
        JOIN users u ON u.id = CASE WHEN f.a = ?1 THEN f.b ELSE f.a END
        WHERE (f.a = ?1 OR f.b = ?1) AND f.status = 'accepted' AND f.requested_by = ?1 AND f.created_at > ?2 ORDER BY f.created_at DESC LIMIT 30`).bind(meId, since).all(),
      db.prepare(`SELECT u.id AS uid, u.name, u.handle, u.avatar, ${PLUS}, l.created_at AS at, p.id AS pid, p.title, p.location, p.media FROM likes l
        JOIN posts p ON p.id = l.post JOIN users u ON u.id = l.user
        WHERE p.author = ?1 AND l.user != ?1 AND l.created_at > ?2 AND ${notBlocked('l.user')} ORDER BY l.created_at DESC LIMIT 60`).bind(meId, since).all(),
      db.prepare(`SELECT u.id AS uid, u.name, u.handle, u.avatar, ${PLUS}, c.created_at AS at, c.text, c.id AS cid, p.id AS pid, p.title, p.location, p.media FROM comments c
        JOIN posts p ON p.id = c.post JOIN users u ON u.id = c.author
        WHERE p.author = ?1 AND c.author != ?1 AND c.created_at > ?2 AND ${notBlocked('c.author')} ORDER BY c.created_at DESC LIMIT 60`).bind(meId, since).all(),
    ]);
    const items = [
      ...requests.results.map((r) => ({ id: 'fr-' + r.uid, type: 'friend_request', at: r.at, user: person(r) })),
      ...accepted.results.map((r) => ({ id: 'fa-' + r.uid, type: 'friend_accepted', at: r.at, user: person(r) })),
      ...liked.results.map((r) => ({ id: 'lk-' + r.pid + '-' + r.uid, type: 'like', at: r.at, user: person(r), post: postInfo(r) })),
      ...commented.results.map((r) => ({ id: 'cm-' + r.cid, type: 'comment', at: r.at, user: person(r), post: postInfo(r), text: r.text.slice(0, 160) })),
    ].sort((a, b) => b.at - a.at).slice(0, 80);
    return json({ notifications: items, now });
  }

  // --- şikâyet
  if (method === 'POST' && path === '/v1/flags') {
    const body = await request.json().catch(() => null);
    const target = String(body?.target ?? '');
    if (!/^(post|comment|user|photo|message|reply|ai|group|event):[A-Za-z0-9]{1,64}$/.test(target)) return fail(400, 'hedef');
    // Sahte hesaplarla toplu şikâyet (içerik 3 şikâyette gizlenir) yavaşlasın: kişi başına saatte 20.
    if (await limited(env, 'flag', meId, 20, 3_600_000)) return fail(429, 'Çok sık şikâyet. Biraz sonra tekrar dene.');
    // Özel mesajı yalnız o sohbetin alıcısı şikâyet edebilir; ancak o zaman incelemeye açılır.
    if (target.startsWith('message:') && !await db.prepare('SELECT 1 FROM direct_messages WHERE id = ?1 AND ?2 IN (a, b) AND sender <> ?2')
      .bind(target.slice(8), meId).first()) return fail(404, 'İçerik bulunamadı.');
    // Yapay zekâ yanıtı sunucuda saklanmaz: incelenecek metin şikâyetle gelir.
    const note = target.startsWith('ai:') ? cleanText(body.note, 4_500) : null;
    const reason = [cleanText(body.reason, 200), note].filter(Boolean).join('\n') || null;
    const inserted = await db.prepare('INSERT OR IGNORE INTO flags (target, reporter, reason, created_at) VALUES (?1, ?2, ?3, ?4)')
      .bind(target, meId, reason, now).run();
    if (inserted.meta.changes && target.startsWith('post:')) await db.prepare('UPDATE posts SET flags = flags + 1 WHERE id = ?1').bind(target.slice(5)).run();
    if (inserted.meta.changes && target.startsWith('photo:')) await db.prepare('UPDATE place_photos SET flags = flags + 1 WHERE id = ?1').bind(target.slice(6)).run();
    return json({ ok: true });
  }

  return fail(404, 'İçerik bulunamadı.');
}

export default {
  async fetch(request, env, ctx) {
    try {
      return withSecurityHeaders(await route(request, env, ctx));
    } catch (error) {
      if (error instanceof Suspended) return withSecurityHeaders(json({error:'Hesabın askıya alındı.',code:'ACCOUNT_SUSPENDED'},403));
      console.error(error);
      return withSecurityHeaders(fail(500, 'Sunucu hatası'));
    }
  },
  // Yarım saatte bir: süresi dolan yol bildirimlerini ve sınır sayaçlarını temizle.
  // Her gün 18.00'de (Türkiye, UTC+3): arkadaş özeti ve bekleyen arkadaşlık isteği hatırlatması.
  async scheduled(event, env) {
    const now = Date.now();
    await env.DB.batch([
      env.DB.prepare('DELETE FROM road_reports WHERE expires_at < ?1 OR no >= 2').bind(now),
      env.DB.prepare('DELETE FROM group_events WHERE at < ?1').bind(now - 30 * DAY),
      ...purgeStories(env.DB, now),
      env.DB.prepare("DELETE FROM rate WHERE until < ?1 AND key NOT LIKE 'push-milestone:%'").bind(now),
      env.DB.prepare('DELETE FROM traffic WHERE minute < ?1').bind(Math.floor(now / 60_000) - 60),
    ]);
    const at = new Date(event?.scheduledTime ?? now);
    if (at.getUTCHours() === 15 && at.getUTCMinutes() < 30) await eveningDigest(env, now);
    await env.DB.prepare('DELETE FROM journey_shares WHERE expires<=? OR (updated IS NOT NULL AND updated<?)').bind(now,now-90000).run().catch(()=>{});
    await clearUploads(env, now).catch((error) => console.error('video', String(error)));
    await fuelTick(env, now).catch((error) => console.error('yakıt', String(error)));
    await flushTripActivity(env, now, notifyUser).catch((error) => console.error('trip activity', String(error)));
  },
};
