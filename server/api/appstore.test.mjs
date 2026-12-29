// App Store hazırlığı (17 Aralık 2026): Apple izninin geri alınması ve inceleme hesabı. Yalnız bellekte SQLite. Node 24+.
// Çalıştır: node server/api/appstore.test.mjs
import { registerHooks } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { generateKeyPairSync, verify } from 'node:crypto';
import assert from 'node:assert/strict';
registerHooks({ load(url, context, next) {
  if (/\.(?:jpg|gif|png)$/.test(url)) return { format: 'module', source: 'export default new ArrayBuffer(0)', shortCircuit: true };
  return next(url, context);
} });
globalThis.caches ??= { default: { match: async () => undefined, put: async () => undefined } };
const { default: worker } = await import('./worker.js');
import { legalPages } from './legalPages.js';

const sql = new DatabaseSync(':memory:');
sql.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
const DB = { prepare(query) {
  const numbered = /\?\d/.test(query);
  const stmt = sql.prepare(query); let args = [];
  return { query, bind(...v) { args = numbered ? [Object.fromEntries(v.map((x, i) => [String(i + 1), x]))] : v; return this; },
    first: async () => stmt.get(...args), all: async () => ({ results: stmt.all(...args) }), run: async () => ({ meta: stmt.run(...args) }) };
}, batch: async (items) => Promise.all(items.map((item) => /^\s*(SELECT|WITH)/i.test(item.query) ? item.all() : item.run())) };

// Arka plan işleri (e-posta) beklenir: sahte fetch geri alınmadan bitsinler, gerçek ağa istek gitmesin.
const pending = [];
const call = (env, path, body, ip = '203.0.113.9') => worker.fetch(new Request('https://local' + path, {
  method: 'POST', body: JSON.stringify(body), headers: { 'cf-connecting-ip': ip, 'Content-Type': 'application/json' } }), env, { waitUntil: (job) => { pending.push(job); } });
const settle = async () => { while (pending.length) await pending.shift(); };
globalThis.fetch = async (url) => { throw new Error('test dışarı istek atmamalı: ' + url); };

// 1) Sırlar yoksa geri alma 501 (uygulama silmeyi yine bitirir); bozuk kod 400.
const base = { DB, SALT: 'deneme' };
assert.equal((await call(base, '/v1/auth/apple/revoke', { authorizationCode: 'c0de.abcdefghij' })).status, 501);
assert.equal((await call(base, '/v1/auth/apple/revoke', { authorizationCode: '<script>' })).status, 400);

// 2) Sırlar varsa: kod anahtara çevrilir, anahtar geri alınır; istemci sırrı geçerli bir ES256 imzası.
const { privateKey, publicKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
const pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
const apple = { ...base, APPLE_TEAM_ID: 'TEAM123456', APPLE_KEY_ID: 'KEY1234567', APPLE_PRIVATE_KEY: pem };
const seen = [];
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  const form = new URLSearchParams(init.body);
  seen.push({ url: String(url), form });
  if (String(url).endsWith('/auth/token')) return Response.json(form.get('code') === 'good.code.123' ? { refresh_token: 'r-token', access_token: 'a' } : { error: 'invalid_grant' }, { status: form.get('code') === 'good.code.123' ? 200 : 400 });
  if (String(url).endsWith('/auth/revoke')) return new Response('', { status: 200 });
  throw new Error('beklenmeyen istek ' + url);
};
const ok = await call(apple, '/v1/auth/apple/revoke', { authorizationCode: 'good.code.123' });
assert.equal(ok.status, 200);
assert.deepEqual(await ok.json(), { revoked: true });
assert.equal(seen.length, 2);
assert.equal(seen[1].url, 'https://appleid.apple.com/auth/revoke');
assert.equal(seen[1].form.get('token'), 'r-token');
assert.equal(seen[1].form.get('token_type_hint'), 'refresh_token');
assert.equal(seen[0].form.get('client_id'), 'dev.evocorp.orvian');
const [h, p, s] = seen[0].form.get('client_secret').split('.');
const claims = JSON.parse(Buffer.from(p, 'base64url'));
assert.equal(JSON.parse(Buffer.from(h, 'base64url')).kid, 'KEY1234567');
assert.equal(claims.iss, 'TEAM123456');
assert.equal(claims.aud, 'https://appleid.apple.com');
assert.ok(verify('sha256', Buffer.from(h + '.' + p), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(s, 'base64url')), 'ES256 imzası');
assert.equal((await call(apple, '/v1/auth/apple/revoke', { authorizationCode: 'bad.code.1234' }, '203.0.113.10')).status, 400);
globalThis.fetch = realFetch;

// 3) İnceleme hesabı: posta gönderilmez, sabit kod geçer; başka e-postada sabit kod geçmez; sırlar eksikse kapalı.
const mails = [];
globalThis.fetch = async (url, init) => { mails.push(String(url)); return Response.json({ id: 'x' }); };
const review = { ...base, RESEND_API_KEY: 'test', REVIEW_EMAIL: 'Review@Orvian.app', REVIEW_CODE: '246810' };
const reg = await call(review, '/v1/auth/email/register', { email: 'review@orvian.app', password: 'inceleme-123', name: 'App Review' }, '198.51.100.1');
assert.ok(reg.status < 300, 'kayıt ' + reg.status);
const first = await call(review, '/v1/auth/email/login', { email: 'review@orvian.app', password: 'inceleme-123' }, '198.51.100.1');
assert.equal(first.status, 202);
await settle();
assert.equal(mails.length, 0, 'inceleme hesabına posta gitmez');
assert.equal((await call(review, '/v1/auth/email/login', { email: 'review@orvian.app', password: 'inceleme-123', code: '111111' }, '198.51.100.1')).status, 400);
const signed = await call(review, '/v1/auth/email/login', { email: 'review@orvian.app', password: 'inceleme-123', code: '246810' }, '198.51.100.1');
assert.equal(signed.status, 200);
assert.ok((await signed.json()).token, 'oturum anahtarı');
assert.equal((await call(review, '/v1/auth/email/login', { email: 'review@orvian.app', password: 'yanlis-sifre', code: '246810' }, '198.51.100.1')).status >= 400, true, 'yanlış şifre');
await settle();
await call(review, '/v1/auth/email/register', { email: 'baska@orvian.app', password: 'baska-1234', name: 'Başka' }, '198.51.100.2');
assert.equal((await call(review, '/v1/auth/email/login', { email: 'baska@orvian.app', password: 'baska-1234', code: '246810' }, '198.51.100.2')).status, 400);
await settle();
const before = mails.length;
const closed = { ...review, REVIEW_CODE: '' };
await call(closed, '/v1/auth/email/login', { email: 'review@orvian.app', password: 'inceleme-123' }, '198.51.100.3');
await settle();
assert.equal(mails.length, before + 1, 'sır yoksa normal posta');
globalThis.fetch = realFetch;
console.log('appstore: tamam');

// 4) Hukuki sayfalar herkese açık (App Store Connect: Gizlilik ve Destek adresi). Türkçe sayfanın İngilizcesi ayrı adreste.
const pages = [['/gizlilik', 'tr'], ['/kosullar', 'tr'], ['/kvkk', 'tr'], ['/aydinlatma', 'tr'], ['/destek', 'tr'],
  ['/privacy', 'en'], ['/terms', 'en'], ['/data-protection', 'en'], ['/support', 'en']];
for (const [path, lang] of pages) {
  const page = await worker.fetch(new Request('https://local' + path), { DB, SALT: 'deneme' }, { waitUntil: () => undefined });
  assert.equal(page.status, 200, path);
  assert.match(page.headers.get('Content-Type'), /text\/html/);
  assert.match(page.headers.get('Content-Security-Policy') ?? '', /default-src 'none'/);
  const html = await page.text();
  assert.match(html, /iletisim@evocorp\.dev/);
  assert.match(html, new RegExp(`^<!DOCTYPE html><html lang="${lang}">`), path);
  // Sayfadaki bağlantıların hepsi var olan sayfalara gider; İngilizce sayfada Türkçe harf yalnız Türkçe bağlantısında ve "Türkiye"de olur.
  for (const [, href] of html.matchAll(/href="(\/[^"]*)"/g)) assert.ok(pages.some(([known]) => known === href), path + ' → ' + href);
  if (lang === 'en') assert.doesNotMatch(html.replaceAll('Türkiye', '').replaceAll('Türkçe', '').replaceAll('Art. 5/2-ç', ''), /[çğışöüÇĞİŞÖÜ]/, path + ': Türkçe kalmış metin');
}
// İki dil aynı bölümleri anlatır.
const headings = (path) => (legalPages[path].match(/<h2>\d+\./g) ?? []).length;
for (const [tr, en] of [['/gizlilik', '/privacy'], ['/kosullar', '/terms'], ['/kvkk', '/data-protection']]) assert.equal(headings(tr), headings(en), tr + ' ve ' + en + ' bölüm sayısı');
console.log('hukuki sayfalar: tamam');
