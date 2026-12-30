// Sunucunun kullanıcıya gönderdiği metinler (28 Aralık 2026): bildirim, kod postası, paylaşım sayfası, küfür süzgeci.
// Yalnız bellekte SQLite, sahte hesaplar, sahte posta ve bildirim servisi. Node 24+.
// Çalıştır: node server/api/strings.test.mjs
import { registerHooks } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
registerHooks({ load(url, context, next) {
  if (/\.(?:jpg|gif|png)$/.test(url)) return { format: 'module', source: 'export default new ArrayBuffer(0)', shortCircuit: true };
  return next(url, context);
} });
globalThis.caches ??= { default: { match: async () => undefined, put: async () => undefined } };
const { LANGS, STRINGS, acceptedLanguage, dirOf, langOf, mailText, pageText, pushText } = await import('./strings.js');
const { default: worker } = await import('./worker.js');

/** Türkçeye özgü harf: yabancı metinde kalmışsa çeviri unutulmuş demektir (Azericede ş, ç, ö, ü, ğ, ı zaten var). */
const TURKISH = /[ğışĞİŞ]/;
const foreign = LANGS.filter((lang) => !['tr', 'az'].includes(lang));

// 1) Dil seçimi.
assert.equal(langOf('zh-Hans-CN'), 'zh');
assert.equal(langOf('DE'), 'de');
assert.equal(langOf('pt-BR'), undefined);
assert.equal(langOf('ar-SA'), 'ar');
assert.equal(acceptedLanguage('ar-EG,en;q=0.8'), 'ar');
assert.deepEqual(LANGS.filter((lang) => dirOf(lang) === 'rtl'), ['ar']);
assert.equal(pageText('ar-MA').dir, 'rtl');
assert.equal(acceptedLanguage(null), 'tr', 'başlık yoksa Türkçe');
assert.equal(acceptedLanguage('pt-BR,pt;q=0.9'), 'en', 'desteklenmeyen dil İngilizce');
assert.equal(acceptedLanguage('pt-BR,en;q=0.5,fr;q=0.8'), 'fr', 'q sırası');
assert.equal(acceptedLanguage('ja,en-US;q=0.9'), 'ja');
assert.equal(acceptedLanguage('de;q=0,en'), 'en', 'q=0 istenmiyor demek');

// 2) Her dilde aynı metinler var; hiçbirinde boşluk, "undefined" ya da Türkçe kalıntı yok.
const vars = { days: 7, group: 'Ararat', name: 'Anna', handle: 'anna', names: ['Anna', 'Tom', 'Kim', 'Lee'], n: 5, more: 2, subject: 'Aigai', trip: 'Kapadokya', added: 2, changed: true, text: '' };
const kinds = Object.keys(STRINGS.tr.push);
for (const lang of LANGS) {
  const s = STRINGS[lang];
  assert.deepEqual(Object.keys(s.push).sort(), [...kinds].sort(), lang + ' bildirimleri');
  assert.deepEqual(Object.keys(s.mail).sort(), Object.keys(STRINGS.tr.mail).sort(), lang + ' postaları');
  assert.deepEqual(Object.keys(s.page).sort(), Object.keys(STRINGS.tr.page).sort(), lang + ' sayfası');
  const seen = [];
  for (const kind of [...kinds, 'message']) {
    for (const extra of [{}, { subject: kind === 'groupEvent' ? 'Tour' : undefined, more: 0, added: 0, changed: false, names: ['Anna'], n: 1 }, { names: ['Anna', 'Tom'], more: 1, added: 1, changed: false }]) {
      const { title, body } = pushText(lang, kind, { ...vars, ...(kind === 'message' ? { text: 'x' } : {}), ...extra });
      assert.ok(title && body, `${lang}/${kind} boş`);
      seen.push(title, body);
    }
  }
  for (const kind of ['welcome', 'verify', 'login', 'reset']) for (const name of ['', 'Anna']) {
    const mail = mailText(lang, kind, name, '123456');
    assert.ok(mail.subject.includes('123456'), `${lang}/${kind} konu satırında kod yok`);
    assert.equal(mail.perks.length, 3);
    if (name && kind !== 'verify' && kind !== 'reset') assert.ok(mail.title.includes(name), `${lang}/${kind} ad`);
    seen.push(mail.subject, mail.title, mail.lead, mail.label, mail.valid, mail.validText, mail.ignore, ...mail.perks.flat());
  }
  const words = pageText(lang);
  assert.equal(words.lang, lang);
  seen.push(...Object.entries(words).flatMap(([key, value]) => typeof value === 'string' ? [value] : key === 'count' || typeof value === 'object' ? [] : [value('Anna'), value('')]));
  for (const n of [0, 1, 2, 5, 21]) seen.push(words.count(n, 'posts'), words.count(n, 'friends'));
  for (const line of seen) {
    assert.ok(typeof line === 'string' && line.trim(), lang + ': boş metin');
    assert.doesNotMatch(line, /undefined|NaN|\[object|\{\w+\}|\s{2}/, `${lang}: ${line}`);
    if (foreign.includes(lang)) assert.doesNotMatch(line, TURKISH, `${lang}: Türkçe kalmış: ${line}`);
  }
  if (lang !== 'tr') for (const kind of kinds) assert.notDeepEqual(pushText(lang, kind, vars), pushText('tr', kind, vars), `${lang}/${kind} çevrilmemiş`);
}
// Çoğullar.
assert.equal(pushText('en', 'digest', { names: ['A'], n: 1 }).title, 'Your friends shared 1 post today');
assert.equal(pushText('ru', 'digest', { names: ['A'], n: 1 }).title, 'Сегодня у ваших друзей 1 новая публикация');
assert.equal(pushText('ru', 'digest', { names: ['A'], n: 3 }).title, 'Сегодня у ваших друзей 3 новые публикации');
assert.equal(pushText('ru', 'digest', { names: ['A'], n: 12 }).title, 'Сегодня у ваших друзей 12 новых публикаций');
assert.equal(pushText('ru', 'tripActivity', { name: 'Анна', trip: 'X', added: 2, changed: false }).body, 'Анна: 2 новых места в поездке «X».');
assert.equal(pushText('es', 'digest', { names: ['Ayşe', 'İrem'], n: 2 }).body, 'Nuevos lugares de Ayşe e İrem. Échale un vistazo al Feed.');
for (const [n, title] of [[1, 'منشورًا واحدًا'], [2, 'منشورين'], [5, '5 منشورات'], [12, '12 منشورًا'], [100, '100 منشور'], [103, '103 منشورات']]) {
  assert.equal(pushText('ar', 'digest', { names: ['A'], n }).title, 'شارك أصدقاؤك اليوم ' + title);
}
assert.equal(pageText('ar').count(2, 'friends'), 'صديقان');
// Rakamlar her dilde 0-9.
assert.doesNotMatch(JSON.stringify(kinds.map((kind) => pushText('ar', kind, vars))), /[\u0660-\u0669]/);
// Eski uygulama (dil bildirmez) Türkçe alır; metinler eskisiyle aynı.
assert.deepEqual(pushText(null, 'request', { name: 'Ayşe Kaya', handle: 'ayse' }), { title: 'Arkadaşlık isteği', body: 'Ayşe Kaya (@ayse) sana arkadaşlık isteği gönderdi.' });
assert.deepEqual(pushText('tr', 'tripActivity', { name: 'Ayşe', trip: 'Kapadokya', added: 2, changed: true }), { title: 'Ortak gezi', body: 'Ayşe “Kapadokya” gezisine 2 yer ekledi ve planı güncelledi.' });
assert.deepEqual(pushText('tr', 'message', { name: 'Ayşe', photo: true, text: '' }), { title: 'Ayşe', body: '📷 Fotoğraf' });

// 3) Uçtan uca: aynı kişinin Türkçe ve Almanca iki telefonu, aynı istek iki dilde.
const sql = new DatabaseSync(':memory:');
sql.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
const DB = { prepare(query) {
  const numbered = /\?\d/.test(query);
  const stmt = sql.prepare(query); let args = [];
  return { query, bind(...v) { args = numbered ? [Object.fromEntries(v.map((x, i) => [String(i + 1), x]))] : v; return this; },
    first: async () => stmt.get(...args), all: async () => ({ results: stmt.all(...args) }), run: async () => ({ meta: stmt.run(...args) }) };
}, batch: async (items) => Promise.all(items.map((item) => /^\s*(SELECT|WITH)/i.test(item.query) ? item.all() : item.run())) };
const hash = (s) => createHash('sha256').update(s).digest('hex');
const tokens = { ayse: 'a'.repeat(40), mert: 'b'.repeat(40) };
for (const [name, token] of Object.entries(tokens)) {
  sql.prepare('INSERT INTO users (id,token_hash,handle,name,search,created_at) VALUES (?,?,?,?,?,?)').run(name, hash(token), name, name === 'ayse' ? 'Ayşe Kaya' : 'Mert Demir', name, 1);
}
const pushes = [], mails = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  const body = JSON.parse(init.body);
  if (String(url).includes('push')) { pushes.push(...body); return new Response(JSON.stringify({ data: body.map(() => ({ status: 'ok' })) })); }
  if (String(url).includes('resend')) { mails.push(body); return new Response('{}'); }
  throw new Error('beklenmeyen istek: ' + url);
};
const waiting = [];
const env = { DB, SALT: 'deneme', RESEND_API_KEY: 'deneme' };
const call = async (path, { method = 'GET', body, as, headers = {} } = {}) => {
  const response = await worker.fetch(new Request('https://local' + path, { method, body: body === undefined ? undefined : JSON.stringify(body),
    headers: { ...(as ? { Authorization: 'Bearer ' + tokens[as] } : {}), 'cf-connecting-ip': '203.0.113.9', 'Content-Type': 'application/json', ...headers } }), env, { waitUntil: (job) => waiting.push(job) });
  await Promise.all(waiting.splice(0));
  return response;
};
for (const [token, lang] of [['ExponentPushToken[turkcetelefon]', 'tr'], ['ExponentPushToken[deutschestelefon]', 'de']]) {
  assert.equal((await call('/v1/push-tokens', { method: 'POST', as: 'ayse', body: { token, platform: 'ios', tone: 2, lang } })).status, 200);
}
assert.equal((await call('/v1/friends/ayse', { method: 'POST', as: 'mert' })).status, 200);
assert.equal(pushes.length, 2);
const german = pushes.find((item) => item.to.includes('deutsches')), turkish = pushes.find((item) => item.to.includes('turkce'));
assert.deepEqual([german.title, german.body], ['Freundschaftsanfrage', 'Mert Demir (@mert) hat dir eine Freundschaftsanfrage geschickt.']);
assert.deepEqual([turkish.title, turkish.body], ['Arkadaşlık isteği', 'Mert Demir (@mert) sana arkadaşlık isteği gönderdi.']);
assert.equal(german.data.type, 'friend_request');

// 4) Kod postası uygulamanın dilinde; başlık göndermeyen eski sürüm Türkçe alır.
let index = 0;
const signUp = async (lang) => {
  sql.exec('DELETE FROM rate');
  const email = `kisi${index += 1}@example.test`;
  const response = await call('/v1/auth/email/register', { method: 'POST', body: { email, password: 'deneme-parolasi', name: 'Anna Berg' }, headers: lang ? { 'X-Orvian-Lang': lang } : {} });
  assert.equal(response.status, 201, lang + ' kayıt ' + response.status);
  return mails.at(-1);
};
for (const lang of LANGS) {
  const mail = await signUp(lang);
  assert.ok(new RegExp(`<html lang="${lang}"( dir="(rtl|ltr)")?>`).test(mail.html), lang + ' posta dili');
  assert.ok(mail.subject === mailText(lang, 'welcome', 'Anna', mail.subject.match(/\d{6}/)[0]).subject, lang + ' konu');
  if (foreign.includes(lang)) assert.doesNotMatch(mail.subject + mail.text + mail.html, TURKISH, lang + ' postasında Türkçe kalmış');
  // Yazılı afiş Türkçe: yalnız Türkçe postada.
  assert.equal(/\/mail\/w\d\.jpg/.test(mail.html), lang === 'tr', lang + ' afiş');
}
assert.match((await signUp(undefined)).subject, /^Orvian'a hoş geldin! Kodun: \d{6}$/);
// Addaki işaretler HTML'e olduğu gibi girmez.
sql.exec('DELETE FROM rate');
await call('/v1/auth/email/register', { method: 'POST', body: { email: 'html@example.test', password: 'deneme-parolasi', name: '<b>Ann</b>' }, headers: { 'X-Orvian-Lang': 'en' } });
assert.ok(mails.at(-1).html.includes('&lt;b&gt;Ann'), 'ad kaçışlı');
assert.ok(!mails.at(-1).html.includes('<b>Ann'), 'ham etiket');

// 5) Paylaşım sayfası tarayıcının dilinde.
const share = async (path, accept) => { const response = await call(path, { headers: accept ? { 'Accept-Language': accept } : {} }); return { html: await response.text(), response }; };
const place = '/p?ll=38.844,27.187&n=Aigai';
assert.match((await share(place, 'fr-FR,fr;q=0.9')).html, /<html lang="fr" dir="ltr">[\s\S]*Partagé avec Orvian[\s\S]*Obtenir l’itinéraire/);
assert.match((await share(place)).html, /<html lang="tr" dir="ltr">[\s\S]*Yol tarifi al/);
assert.equal((await share(place, 'de')).response.headers.get('Vary'), 'Accept-Language');
assert.match((await share('/r?to=38.844,27.187&n=Aigai', 'ko-KR')).html, /Aigai 가는 길/);
assert.match((await share('/r?to=38.844,27.187', 'en')).html, /Shared route/);
assert.match((await share('/u/mert', 'it')).html, /Profilo Orvian[\s\S]*<b>0<\/b>post<\/span><span><b>0<\/b>amici/);
assert.match((await share('/u/yok', 'ja')).html, /プロフィールが見つかりません/);
assert.match((await share('/s/yok', 'ru')).html, /Публикация не найдена/);
assert.doesNotMatch((await share('/', 'en')).html, TURKISH);

// 6) Küfür süzgeci: 11 dilde yakalar, masum sözcükte alarm vermez.
const say = async (name) => { sql.exec('DELETE FROM rate'); return (await call('/v1/me', { method: 'PATCH', as: 'mert', body: { bio: name } })).status; };
for (const bad of ['siktir git', 'PİÇ', 'what the FUCK', 'Du Arschloch', 'gros connard', 'hijo de puta', 'che stronzo', 'Ну ты мудак', 'Пошёл на ХУЙ', 'お前死ね', '你这个傻逼', '진짜 병신이네']) {
  assert.equal(await say(bad), 400, 'yakalanmadı: ' + bad);
}
for (const good of ['Nice pic!', 'Visita a Troia', 'Un cono de helado', 'Cap Nègre', 'Подстрахуй меня', '시발점에서 출발', '보지 못했어요', 'Pic du Midi', 'Şikago', 'Sikiyon antik kenti', 'Amsterdam', 'Scunthorpe', '旅行が好き', '我爱旅行']) {
  assert.equal(await say(good), 200, 'yanlış alarm: ' + good);
}
globalThis.fetch = realFetch;
console.log('strings: tamam (' + LANGS.length + ' dil, ' + kinds.length + ' bildirim, ' + mails.length + ' posta)');
