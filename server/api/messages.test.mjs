// Özel mesajlar (28 Aralık 2026): sesli mesaj, yanıtlama, tepki, geri alma, düzenleme, sabitleme, sessize alma, arama, çevrimiçi; eski sürümlerin gördüğü metin. Yalnız bellekte SQLite. Node 24+.
// Çalıştır: node server/api/messages.test.mjs
import { registerHooks } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
registerHooks({ load(url, context, next) {
  if (/\.(?:jpg|gif|png)$/.test(url)) return { format: 'module', source: 'export default new ArrayBuffer(0)', shortCircuit: true };
  return next(url, context);
} });
globalThis.caches ??= { default: { match: async () => undefined, put: async () => undefined } };
const { default: worker } = await import('./worker.js');

const sql = new DatabaseSync(':memory:');
sql.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
sql.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8')); // ikinci kez çalıştırmak güvenli olmalı
let queries = 0;
const DB = { prepare(query) {
  const numbered = /\?\d/.test(query);
  const stmt = sql.prepare(query); let args = [];
  return { query, bind(...v) { args = numbered ? [Object.fromEntries(v.map((x, i) => [String(i + 1), x]))] : v; return this; },
    first: async () => { queries++; return stmt.get(...args) ?? null; }, all: async () => { queries++; return { results: stmt.all(...args) }; }, run: async () => { queries++; return { meta: stmt.run(...args) }; } };
}, batch: async (items) => { const out = []; for (const item of items) out.push(/^\s*(SELECT|WITH)/i.test(item.query) ? await item.all() : await item.run()); return out; } };

const hash = (s) => createHash('sha256').update(s).digest('hex');
const people = ['ayse', 'mert', 'can'];
const tokens = Object.fromEntries(people.map((name, i) => [name, 'abc'[i].repeat(40)]));
people.forEach((name) => sql.prepare('INSERT INTO users (id,token_hash,handle,name,search,created_at) VALUES (?,?,?,?,?,?)').run(name, hash(tokens[name]), name, name, name, 1));
sql.prepare("INSERT INTO friendships (a,b,requested_by,status,created_at) VALUES ('ayse','mert','ayse','accepted',1)").run();
const operator = 'f'.repeat(64);
sql.prepare('INSERT INTO console_keys VALUES (?,0)').run(hash(operator));
const env = { DB, SALT: 'deneme' };
const call = async (path, { method = 'GET', body, raw, type = 'application/json', as = 'ayse', bearer = tokens[as] } = {}) => {
  const response = await worker.fetch(new Request('https://local' + path, { method, body: raw ?? (body === undefined ? undefined : JSON.stringify(body)),
    headers: { ...(bearer ? { Authorization: 'Bearer ' + bearer } : {}), 'cf-connecting-ip': '203.0.113.9', 'Content-Type': type } }), env, { waitUntil: () => undefined });
  const kind = response.headers.get('content-type') ?? '';
  return { status: response.status, type: kind, data: kind.startsWith('audio/') || kind.startsWith('image/') ? new Uint8Array(await response.arrayBuffer()) : await response.json().catch(() => ({})) };
};
const say = (as, to, text, extra = {}) => call('/v1/messages/' + to + '?photos=1&v=2', { method: 'POST', as, body: { text, clientId: randomUUID(), ...extra } });
const page = async (as, to, query = '&v=2') => (await call('/v1/messages/' + to + '?photos=1' + query, { as })).data;
/** Küçük, geçerli başlıklı M4A (ftyp kutusu + dolgu). */
const m4a = (size = 4_000, seed = 7) => { const bytes = new Uint8Array(size).map((_, i) => (i * seed) & 255); bytes.set([0, 0, 0, 24, 102, 116, 121, 112, 77, 52, 65, 32]); return bytes; };
const voice = (as, to, { ms = 12_400, wave = '0f3z9', clientId = randomUUID(), bytes = m4a(), type = 'audio/mp4', extra = '', rich = '&v=2' } = {}) =>
  call('/v1/messages/' + to + '/voice?photos=1' + rich + '&clientId=' + clientId + '&ms=' + ms + '&wave=' + wave + extra, { method: 'POST', as, raw: bytes, type });

// 1) Sesli mesaj: gider, alıcı dinler, başkası dinleyemez; aynı istek ikinci kez gelirse kopya oluşmaz.
const id1 = randomUUID();
const sent = await voice('ayse', 'mert', { clientId: id1 });
assert.equal(sent.status, 201, JSON.stringify(sent.data));
const v1 = sent.data.message;
assert.deepEqual([v1.senderId, v1.text, v1.voice], ['ayse', '', { ms: 12_400, wave: '0f3z9' }]);
assert.equal((await voice('ayse', 'mert', { clientId: id1 })).data.message.id, v1.id, 'tekrar denenen gönderim aynı mesajı döndürür');
assert.equal((await voice('ayse', 'mert', { clientId: id1, bytes: m4a(4_000, 9) })).status, 409);
const heard = await call('/v1/messages/ayse/' + v1.id + '/voice', { as: 'mert' });
assert.equal(heard.type, 'audio/mp4');
assert.deepEqual([...heard.data], [...m4a()], 'ses bozulmadan geri gelir');
assert.equal((await call('/v1/messages/ayse/' + v1.id + '/voice', { as: 'can' })).status, 404);
assert.equal((await voice('can', 'mert')).status, 403, 'arkadaş olmayan sesli mesaj gönderemez');

// 2) Geçersiz sesler geri çevrilir.
for (const [options, status] of [[{ ms: 100 }, 400], [{ ms: 999_999 }, 400], [{ wave: 'A!' }, 400], [{ type: 'image/jpeg' }, 415],
  [{ bytes: new Uint8Array(900).fill(5) }, 415], [{ bytes: m4a(900_001) }, 413], [{ clientId: 'x' }, 400]]) {
  assert.equal((await voice('ayse', 'mert', options)).status, status, JSON.stringify({ ...options, bytes: options.bytes?.length }));
}
assert.equal((await voice('ayse', 'mert', { bytes: m4a(900_000, 3), ms: 225_000 })).status, 201, 'en uzun ses sığar');

// 3) Eski sürüm (v=2 yok) sesli mesajı okunur bir metin olarak görür.
let old = await page('mert', 'ayse', '');
assert.equal(old.messages[0].text, '🎤 Sesli mesaj · 0:12');
assert.equal(old.messages[0].voice, undefined);
assert.equal(old.unsent, undefined);

// 4) Yanıtlama: alıntı metni gelir; başka sohbetteki mesaj alıntılanamaz.
const q = await say('mert', 'ayse', 'Yarın Efes’e gidelim mi?');
const answer = await say('ayse', 'mert', 'Olur!', { replyTo: q.data.message.id });
assert.deepEqual(answer.data.message.replyTo, { id: q.data.message.id, senderId: 'mert', text: 'Yarın Efes’e gidelim mi?' });
const toVoice = await say('mert', 'ayse', 'Dinledim', { replyTo: v1.id });
assert.deepEqual(toVoice.data.message.replyTo, { id: v1.id, senderId: 'ayse', text: '', voiceMs: 12_400 });
const voiceAnswer = await voice('mert', 'ayse', { extra: '&replyTo=' + answer.data.message.id });
assert.equal(voiceAnswer.data.message.replyTo.text, 'Olur!');
sql.prepare("INSERT INTO direct_messages (id,a,b,sender,client_id,body,created_at) VALUES ('aaaaaaaaaaaaaaaaaaaa','can','mert','can','k','gizli',5)").run();
assert.equal((await say('ayse', 'mert', 'deneme', { replyTo: 'aaaaaaaaaaaaaaaaaaaa' })).data.message.replyTo, undefined, 'başka sohbetin mesajı sızmaz');
assert.equal((await say('ayse', 'mert', 'x', { replyTo: 'kötü' })).status, 400);

// 5) Tepki: kişi başına bir tane, değiştirilebilir; eski sürüm kalp görür.
const target = q.data.message.id;
const react = (as, to, body) => call('/v1/messages/' + to + '/' + target + '/heart', { method: 'POST', as, body });
assert.equal((await react('ayse', 'mert', { on: true, emoji: '😂' })).status, 200);
assert.equal((await react('mert', 'ayse', { on: true })).status, 200);
let view = await page('ayse', 'mert');
assert.deepEqual([view.hearts[target].sort(), view.emojis[target]], [['ayse', 'mert'], { ayse: '😂' }]);
old = await page('mert', 'ayse', '');
assert.deepEqual([old.hearts[target].sort(), old.emojis], [['ayse', 'mert'], undefined]);
await react('ayse', 'mert', { on: true, emoji: '👍' });
assert.equal((await page('ayse', 'mert')).emojis[target].ayse, '👍');
await react('ayse', 'mert', { on: true });
assert.equal((await page('ayse', 'mert')).emojis[target], undefined, 'eski sürümün kalbi emojinin yerini alır');
await react('ayse', 'mert', { on: false });
assert.deepEqual((await page('ayse', 'mert')).hearts[target], ['mert']);
assert.equal((await react('ayse', 'mert', { on: true, emoji: '<b>' })).status, 400);
assert.equal((await react('can', 'mert', { on: true })).status, 404);

// 6) Nabız: tepki ve geri alma değişmediyse baştan gönderilmez (açık sohbet 3 sn'de bir sorar).
view = await page('ayse', 'mert');
queries = 0;
const quiet = await page('ayse', 'mert', '&v=2&pulse=' + view.pulse + '&after=' + view.messages.at(-1).id);
assert.deepEqual([quiet.hearts, quiet.messages.length, quiet.pulse], [undefined, 0, view.pulse]);
const calm = queries;
await react('ayse', 'mert', { on: true, emoji: '🙏' });
queries = 0;
const changed = await page('ayse', 'mert', '&v=2&pulse=' + view.pulse + '&after=' + view.messages.at(-1).id);
assert.equal(changed.emojis[target].ayse, '🙏');
assert.ok(calm < queries, 'değişiklik yokken daha az sorgu');

// 7) Geri alma: iki tarafta da içerik gider, alıntılar boşalır, ses ve fotoğraf silinir.
assert.equal((await call('/v1/messages/mert/' + v1.id, { method: 'DELETE', as: 'can' })).status, 404);
assert.equal((await call('/v1/messages/ayse/' + v1.id, { method: 'DELETE', as: 'mert' })).status, 404, 'başkasının mesajı geri alınamaz');
assert.equal((await call('/v1/messages/mert/' + v1.id, { method: 'DELETE', as: 'ayse' })).status, 200);
assert.equal((await call('/v1/messages/mert/' + v1.id, { method: 'DELETE', as: 'ayse' })).status, 200, 'ikinci kez de hata vermez');
assert.equal((await call('/v1/messages/ayse/' + v1.id + '/voice', { as: 'mert' })).status, 404);
assert.equal(sql.prepare('SELECT count(*) n FROM direct_message_voices WHERE message_id = ?').get(v1.id).n, 0);
view = await page('mert', 'ayse');
assert.deepEqual([view.unsent, view.messages[0].unsent, view.messages[0].text, view.messages[0].voice], [[v1.id], true, '', undefined]);
assert.deepEqual(view.messages.find((m) => m.id === toVoice.data.message.id).replyTo, { id: v1.id, senderId: 'ayse', text: '', unsent: true });
assert.equal((await page('mert', 'ayse', '')).messages[0].text, 'Bu mesaj geri alındı');
assert.equal((await call('/v1/messages/ayse/' + v1.id + '/heart', { method: 'POST', as: 'mert', body: { on: true } })).status, 404);

// 8) Şikâyet edilmiş mesaj geri alınsa da incelemede görünür; sohbette görünmez.
const bad = await voice('mert', 'ayse', { bytes: m4a(2_000, 5) });
assert.equal((await call('/v1/console/message-media?target=message:' + bad.data.message.id, { bearer: operator })).status, 404, 'şikâyetsiz mesajı kimse açamaz');
assert.equal((await call('/v1/flags', { method: 'POST', as: 'ayse', body: { target: 'message:' + bad.data.message.id, reason: 'mesaj' } })).status, 200);
await call('/v1/messages/ayse/' + bad.data.message.id, { method: 'DELETE', as: 'mert' });
const [row] = (await call('/v1/console/flags', { bearer: operator })).data.rows;
assert.deepEqual([row.text, row.voice_ms, row.member], ['🎤 Sesli mesaj · 0:12', 12_400, 'mert']);
assert.ok(row.unsent_at > 0);
assert.ok((await call('/v1/console/message-media?target=message:' + bad.data.message.id, { bearer: operator })).data.audio.length > 100);
assert.equal((await call('/v1/messages/mert/' + bad.data.message.id + '/voice', { as: 'ayse' })).status, 404);
// İnceleme kapanınca saklanan kopya da silinir.
assert.equal((await call('/v1/console/dismiss', { method: 'POST', bearer: operator, body: { target: 'message:' + bad.data.message.id } })).status, 200);
assert.equal(sql.prepare('SELECT count(*) n FROM direct_message_voices WHERE message_id = ?').get(bad.data.message.id).n, 0);
assert.equal(sql.prepare('SELECT kept FROM direct_message_unsent WHERE message_id = ?').get(bad.data.message.id).kept, null);

// 9) Sohbet listesi: son mesajın sesi ve geri alınması; okunma anı.
await voice('mert', 'ayse', { ms: 5_000 });
const list = async (as, query = '&v=2') => (await call('/v1/messages?photos=1' + query, { as })).data.conversations[0];
assert.equal((await list('ayse')).lastMessage.voice.ms, 5_000);
assert.equal((await list('ayse', '')).lastMessage.text, '🎤 Sesli mesaj · 0:05');
const first = await page('ayse', 'mert', '&v=2&read=1');
assert.equal(first.myReadAt, 0);
assert.ok((await page('ayse', 'mert')).myReadAt > 0);

// 10) Düzenleme: yalnız kendi yazılı mesajın, 15 dakika içinde; açık sohbet düzeltmeyi nabızla alır.
const later = (ms) => { const real = Date.now; Date.now = () => real() + ms; return () => { Date.now = real; }; };
const edit = (as, to, id, text) => call('/v1/messages/' + to + '/' + id, { method: 'PATCH', as, body: { text } });
const wrong = await say('ayse', 'mert', 'Yarın saat onda');
const wrongId = wrong.data.message.id;
view = await page('mert', 'ayse');
assert.equal((await edit('mert', 'ayse', wrongId, 'x')).status, 404, 'başkasının mesajı düzenlenemez');
assert.equal((await edit('can', 'mert', wrongId, 'x')).status, 404);
assert.equal((await edit('ayse', 'mert', wrongId, '  ')).status, 400);
assert.equal((await edit('ayse', 'mert', wrongId, 'x'.repeat(1001))).status, 400);
assert.equal((await edit('ayse', 'mert', wrongId, 'orospu')).status, 400, 'süzgeç düzenlemede de çalışır');
assert.equal((await edit('ayse', 'mert', wrongId, 'Yarın saat on birde')).status, 200);
const fixed = await page('mert', 'ayse', '&v=2&pulse=' + view.pulse + '&after=' + view.messages.at(-1).id);
assert.deepEqual(fixed.edits, [{ id: wrongId, text: 'Yarın saat on birde' }]);
const shown = (await page('mert', 'ayse')).messages.at(-1);
assert.deepEqual([shown.text, shown.edited], ['Yarın saat on birde', true]);
old = await page('mert', 'ayse', '');
assert.deepEqual([old.messages.at(-1).text, old.messages.at(-1).edited, old.edits, old.level], ['Yarın saat on birde', undefined, undefined, undefined], 'eski sürüm yalnız yeni metni görür');
const myVoice = await voice('ayse', 'mert');
assert.equal((await edit('ayse', 'mert', myVoice.data.message.id, 'x')).status, 404, 'ses düzenlenemez');
let back = later(16 * 60_000);
assert.equal((await edit('ayse', 'mert', wrongId, 'geç')).status, 403);
back();
// Düzenlenen mesajın gönderimi tekrar denenirse (yanıt yolda kaybolmuşsa) kopya oluşmaz, hata da çıkmaz.
const twice = randomUUID();
const slow = await call('/v1/messages/mert?v=2', { method: 'POST', as: 'ayse', body: { text: 'ilk hâli', clientId: twice } });
await edit('ayse', 'mert', slow.data.message.id, 'son hâli');
const again = await call('/v1/messages/mert?v=2', { method: 'POST', as: 'ayse', body: { text: 'ilk hâli', clientId: twice } });
assert.deepEqual([again.status, again.data.message.id, again.data.message.text], [200, slow.data.message.id, 'son hâli']);
// Şikâyet edilmiş mesaj düzenlenirse ilk metni incelemede görünür.
const rude = await say('mert', 'ayse', 'ilk söylenen');
await call('/v1/flags', { method: 'POST', as: 'ayse', body: { target: 'message:' + rude.data.message.id, reason: 'mesaj' } });
await edit('mert', 'ayse', rude.data.message.id, 'temiz metin');
await edit('mert', 'ayse', rude.data.message.id, 'daha temiz metin');
const [report] = (await call('/v1/console/flags', { bearer: operator })).data.rows;
assert.deepEqual([report.text, report.reason], ['daha temiz metin', 'mesaj\nDüzenlemeden önce: ilk söylenen']);
await call('/v1/messages/ayse/' + rude.data.message.id, { method: 'DELETE', as: 'mert' });
assert.ok(!(await page('ayse', 'mert')).edits.some((item) => item.id === rude.data.message.id), 'geri alınan mesaj düzeltmelerde kalmaz');

// 11) Çevrimiçi: yalnız `here=1` yazar; karşılıklıdır; kapatan görmez ve görünmez.
const chatOf = (as, to, query = '') => page(as, to, '&v=2' + query);
let seen = await chatOf('ayse', 'mert');
assert.deepEqual([seen.level, seen.friendOnline, seen.friendSeenAt], [3, false, 0], 'eski sürüm kullanan arkadaş için bilgi yok');
await chatOf('mert', 'ayse', '&here=1');
seen = await chatOf('ayse', 'mert');
assert.equal(seen.friendOnline, true);
back = later(3 * 60_000);
seen = await chatOf('ayse', 'mert');
assert.deepEqual([seen.friendOnline, seen.friendSeenAt > 0], [false, true], 'üç dakika sonra son görülme kalır');
back();
queries = 0; await chatOf('mert', 'ayse', '&here=1'); const quick = queries;
queries = 0; await chatOf('mert', 'ayse'); assert.equal(quick, queries, '25 sn dolmadan yeniden yazılmaz');
assert.equal((await list('ayse')).online, true);
assert.equal((await list('ayse', '')).online, undefined);
await call('/v1/messages/ayse/typing', { method: 'POST', as: 'mert' });
assert.deepEqual([(await chatOf('ayse', 'mert')).friendTyping, (await list('ayse')).typing], [true, true]);
const settings = (as, body) => call('/v1/messages/settings', { method: 'POST', as, body });
assert.equal((await settings('ayse', { presence: 'hayır' })).status, 400);
assert.equal((await settings('ayse', {})).status, 400);
assert.deepEqual((await settings('ayse', { presence: false })).data.settings, { presence: false, receipts: true });
seen = await chatOf('ayse', 'mert', '&here=1');
assert.deepEqual([seen.friendOnline, seen.friendSeenAt, seen.friendTyping], [false, 0, false], 'kapatan başkasınınkini görmez');
seen = await chatOf('mert', 'ayse');
assert.deepEqual([seen.friendOnline, seen.friendSeenAt], [false, 0], 'kapatanın bilgisi görünmez');
assert.equal(sql.prepare("SELECT at FROM chat_presence WHERE member = 'ayse'").get().at, 0, 'kapalıyken hiç yazılmaz');
// Okundu bilgisi de karşılıklıdır.
await page('mert', 'ayse', '&v=2&read=1');
assert.ok((await chatOf('ayse', 'mert')).friendReadAt > 0);
await settings('mert', { receipts: false });
assert.deepEqual([(await chatOf('ayse', 'mert')).friendReadAt, (await page('ayse', 'mert', '')).friendReadAt, (await list('ayse')).friendReadAt], [0, 0, 0]);
assert.equal((await chatOf('mert', 'ayse')).friendReadAt, 0);
assert.deepEqual((await settings('mert', { receipts: true })).data.settings, { presence: true, receipts: true });
assert.deepEqual((await call('/v1/messages?v=2', { as: 'ayse' })).data.settings, { presence: false, receipts: true });
await settings('ayse', { presence: true });

// 12) Sabitleme ve sessize alma yalnız kendi listeni etkiler; sessizdeki sohbetten bildirim gitmez.
const prefs = (as, to, body) => call('/v1/messages/' + to + '/prefs', { method: 'POST', as, body });
assert.equal((await prefs('can', 'ayse', { pinned: true })).status, 403);
for (const body of [{}, { pinned: 1 }, { mute: -2 }, { mute: 1.5 }, { mute: 999_999 }]) assert.equal((await prefs('ayse', 'mert', body)).status, 400, JSON.stringify(body));
const ada = ['ada1', 'ada2', 'ada3', 'ada4', 'ada5'];
ada.forEach((name, i) => {
  sql.prepare('INSERT INTO users (id,token_hash,handle,name,search,created_at) VALUES (?,?,?,?,?,?)').run(name, 'özet' + i, name, name, name, 1);
  sql.prepare("INSERT INTO friendships (a,b,requested_by,status,created_at) VALUES (?,'ayse','ayse','accepted',1)").run(name);
  sql.prepare('INSERT INTO direct_messages (id,a,b,sender,client_id,body,created_at) VALUES (?,?,?,?,?,?,?)').run(String(i).repeat(20), name, 'ayse', name, 'k' + i, 'ŞİMDİ Işıklar yanıyor', 10 + i);
});
assert.equal((await list('ayse')).friend.id, 'ada5');
assert.deepEqual((await prefs('ayse', 'mert', { pinned: true })).data, { pinned: true, mutedUntil: 0 });
let inbox = (await call('/v1/messages?v=2', { as: 'ayse' })).data.conversations;
assert.deepEqual([inbox[0].friend.id, inbox[0].pinned, inbox[1].pinned], ['mert', true, false]);
assert.equal((await list('mert')).pinned, false, 'karşı taraf görmez');
for (const name of ada.slice(0, 4)) assert.equal((await prefs('ayse', name, { pinned: true })).status, 200);
assert.equal((await prefs('ayse', 'ada5', { pinned: true })).status, 400, 'en çok 5');
const pushed = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (address, init) => { pushed.push(...JSON.parse(init.body)); return Response.json({ data: [] }); };
sql.prepare("INSERT INTO push_tokens (token,user,platform,created_at,updated_at) VALUES ('ExponentPushToken[aaaaaaaaaaaa]','mert','ios',1,1)").run();
const settle = () => new Promise((done) => setTimeout(done, 20));
back = later(5 * 60_000); // dakikalık bildirim sınırı yukarıda dolmuş olabilir
await say('ayse', 'mert', 'sesli bildirim'); await settle();
assert.equal(pushed.length, 1);
const muted = (await prefs('mert', 'ayse', { mute: 480 })).data;
assert.ok(muted.mutedUntil > Date.now() + 479 * 60_000 && muted.mutedUntil <= Date.now() + 480 * 60_000);
await say('ayse', 'mert', 'sessiz'); await settle();
assert.equal(pushed.length, 1, 'sessizdeyken bildirim yok');
assert.equal((await list('mert')).mutedUntil, muted.mutedUntil);
assert.ok((await prefs('mert', 'ayse', { mute: -1 })).data.mutedUntil > 4e12);
assert.equal((await prefs('mert', 'ayse', { mute: 0 })).data.mutedUntil, 0);
globalThis.fetch = realFetch;
back();

// 13) Arama: Türkçe harften ve büyük küçükten bağımsız; ses, açıklamasız fotoğraf ve geri alınan mesaj çıkmaz; yabancı sohbet sızmaz.
const find = async (as, q, to) => (await call('/v1/messages/' + (to ? to + '/' : '') + 'search?q=' + encodeURIComponent(q), { as }));
assert.deepEqual((await find('ayse', 'simdi isiklar')).data.messages.map((m) => m.friendId), ['ada5', 'ada4', 'ada3', 'ada2', 'ada1']);
assert.deepEqual((await find('ayse', 'IŞIK', 'ada3')).data.messages.map((m) => m.friendId), ['ada3']);
assert.equal((await find('ayse', 'sesli mesaj')).data.messages.length, 0);
assert.equal((await find('ayse', 'geri alindi')).data.messages.length, 0);
assert.equal((await find('ayse', '100%_')).data.messages.length, 0, 'özel karakterler joker değil');
assert.equal((await find('mert', 'gizli')).data.messages.length, 0, 'arkadaş olmayanla eski sohbet aranmaz');
assert.equal((await find('ayse', 'a')).data.messages.length, 0);
sql.prepare("INSERT INTO blocks (user,blocked) VALUES ('ada3','ayse')").run();
assert.equal((await find('ayse', 'isiklar')).data.messages.length, 4, 'engelleyen kişinin sohbeti aranmaz');
sql.prepare('DELETE FROM blocks').run();

// 14) Uzaktaki mesaja tek istekte iniş; okunmamış sayısı geri alınanı saymaz.
const put = sql.prepare("INSERT INTO direct_messages (id,a,b,sender,client_id,body,created_at) VALUES (?,'ada1','ayse','ada1',?,?,?)");
const idOf = (n) => 'f' + n.toString(16).padStart(19, '0');
for (let n = 1; n <= 500; n += 1) put.run(idOf(n), 'c' + n, 'mesaj ' + n, 100 + n);
let far = await page('ayse', 'ada1');
assert.deepEqual([far.messages.length, far.hasMore, far.messages[0].text], [40, true, 'mesaj 461']);
const jump = await page('ayse', 'ada1', '&v=2&before=' + idOf(461) + '&until=' + idOf(200));
assert.deepEqual([jump.messages[0].text, jump.messages.at(-1).text, jump.hasMore], ['mesaj 189', 'mesaj 460', true]);
const deep = await page('ayse', 'ada1', '&v=2&before=' + idOf(461) + '&until=' + idOf(2));
assert.deepEqual([deep.messages.length, deep.messages[0].text, deep.hasMore], [300, 'mesaj 161', true]);
const end = await page('ayse', 'ada1', '&v=2&before=' + idOf(161) + '&until=' + idOf(2));
assert.deepEqual([end.messages.length, end.hasMore], [161, false]);
assert.deepEqual([(await page('ayse', 'ada1', '&v=2&before=' + idOf(161) + '&until=' + target)).messages.length, (await page('ayse', 'ada1', '&v=2&before=' + idOf(161) + '&until=' + target)).hasMore], [0, true]);
assert.equal((await call('/v1/messages/ada1?until=' + idOf(2), { as: 'ayse' })).status, 400);
const reopened = await page('ayse', 'ada1', '&v=2&open=1&after=' + idOf(498));
assert.deepEqual([reopened.messages.length, reopened.myReadAt, reopened.pinned], [2, 0, true]);
const row1 = async () => (await call('/v1/messages?v=2', { as: 'ayse' })).data.conversations.find((item) => item.friend.id === 'ada1');
assert.equal((await row1()).unread, 99);
sql.prepare("INSERT INTO chat_state (member,other,read_at) VALUES ('ayse','ada1',?)").run(100 + 495);
assert.equal((await row1()).unread, 5);
sql.prepare("INSERT INTO direct_message_unsent (a,b,message_id,at) VALUES ('ada1','ayse',?,1)").run(idOf(498));
assert.equal((await row1()).unread, 4);

// 15) Engellenince hiçbir yol açık kalmaz; hesap silinince her şey gider.
await prefs('ayse', 'mert', { pinned: true });
await prefs('mert', 'ayse', { pinned: true });
const mine = (await say('ayse', 'mert', 'son')).data.message.id;
sql.prepare("INSERT INTO blocks (user,blocked) VALUES ('mert','ayse')").run();
assert.equal((await voice('ayse', 'mert')).status, 403);
assert.equal((await edit('ayse', 'mert', mine, 'düzeltme')).status, 404);
assert.equal((await prefs('ayse', 'mert', { mute: 480 })).status, 403);
assert.deepEqual([(await find('ayse', 'son')).data.messages.some((m) => m.friendId === 'mert'), (await call('/v1/messages?v=2', { as: 'ayse' })).data.conversations.some((c) => c.friend.id === 'mert')], [false, false]);
assert.equal((await page('ayse', 'mert')).error, 'Yalnızca mevcut arkadaşlarınla mesajlaşabilirsin.');
sql.prepare('DELETE FROM blocks').run();
assert.equal((await call('/v1/me', { method: 'DELETE', as: 'mert' })).status, 200);
assert.equal(sql.prepare("SELECT count(*) n FROM direct_messages WHERE 'mert' IN (a, b)").get().n, 0);
for (const table of ['direct_message_voices', 'direct_message_replies', 'direct_message_edits', 'direct_message_reactions', 'direct_message_hearts', 'chat_pulse']) {
  assert.equal(sql.prepare('SELECT count(*) n FROM ' + table).get().n, 0, table);
}
assert.equal(sql.prepare("SELECT count(*) n FROM chat_prefs WHERE 'mert' IN (member, other)").get().n, 0);
assert.equal(sql.prepare("SELECT count(*) n FROM chat_presence WHERE member = 'mert'").get().n, 0);
assert.equal(sql.prepare("SELECT count(*) n FROM direct_message_unsent WHERE 'mert' IN (a, b)").get().n, 0);
console.log('messages: tamam');
