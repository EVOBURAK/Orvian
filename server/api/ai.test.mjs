// Orvian asistanı (21 Aralık 2026) için denetim: sahte Workers AI, bellekte SQLite. Node 24+.
// Çalıştır: node server/api/ai.test.mjs
import { registerHooks } from 'node:module';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
registerHooks({ load(url, context, next) {
  if (/\.(?:jpg|gif|png)$/.test(url)) return { format: 'module', source: 'export default new ArrayBuffer(0)', shortCircuit: true };
  return next(url, context);
} });
const store = new Map();
globalThis.caches = { default: { match: async (r) => store.get(r.url)?.clone(), put: async (r, res) => { store.set(r.url, res); } } };
const { default: worker } = await import('./worker.js');
const { answerText, systemPrompt, cleanPlace } = await import('./ai.js');

const sql = new DatabaseSync(':memory:');
sql.exec(readFileSync(new URL('./schema.sql', import.meta.url), 'utf8'));
const DB = { prepare(query) {
  const numbered = /\?\d/.test(query);
  const stmt = sql.prepare(query); let args = [];
  return { query, bind(...v) { args = numbered ? [Object.fromEntries(v.map((x, i) => [String(i + 1), x]))] : v; return this; },
    first: async () => stmt.get(...args), all: async () => ({ results: stmt.all(...args) }), run: async () => ({ meta: stmt.run(...args) }) };
}, batch: async (items) => Promise.all(items.map((item) => item.run())) };
const hash = (s) => createHash('sha256').update(s).digest('hex');
const token = 'a'.repeat(40);
sql.prepare('INSERT INTO users (id,token_hash,handle,name,search,created_at) VALUES (?,?,?,?,?,?)').run('ayse', hash(token), 'ayse', 'Ayşe', 'ayse', 1);

const calls = [];
const AI = { run: async (model, input) => { calls.push({ model, input }); return { choices: [{ message: { content: '<think>x</think>**Efes** antik kentidir.\n- Sabah git\n- Su al' } }] }; } };
const waits = [];
const call = async (body, env = { DB, SALT: 'x', AI }, auth = true) => {
  const response = await worker.fetch(new Request('https://local/v1/ai/ask', { method: 'POST', body: JSON.stringify(body),
    headers: { ...(auth ? { Authorization: 'Bearer ' + token } : {}), 'Content-Type': 'application/json' } }), env, { waitUntil: (p) => waits.push(p) });
  await Promise.all(waits.splice(0));
  return { status: response.status, data: await response.json().catch(() => ({})) };
};
const place = { id: 'wd-Q47611', name: 'Efes', type: 'Antik kent', region: 'İzmir', district: 'Selçuk', lat: 37.94, lon: 27.34, summary: 'Efes, Selçuk yakınlarında antik kent.' };

// 1) Oturumsuz soru reddedilir, bağlama yoksa 503.
assert.equal((await call({ question: 'Ne zaman gideyim?' }, undefined, false)).status, 401);
assert.equal((await call({ question: 'Ne zaman gideyim?' }, { DB, SALT: 'x' })).status, 503);
// 2) Boş / uzun soru.
assert.equal((await call({ question: '   ' })).status, 400);
assert.equal((await call({ question: 'a'.repeat(401) })).status, 400);
// 3) Yanıt: düşünme bloğu ve markdown temizlenir, yer bilgisi sistem iletisinde, dil İngilizce.
const first = await call({ lang: 'en', question: 'When should I visit?', place });
assert.equal(first.status, 200);
assert.equal(first.data.answer, 'Efes antik kentidir.\n• Sabah git\n• Su al');
assert.equal(calls.length, 1);
assert.match(calls[0].input.messages[0].content, /answer in English/);
assert.match(calls[0].input.messages[0].content, /Name: Efes/);
assert.match(calls[0].input.messages[0].content, /Selçuk, İzmir, Turkey/);
assert.equal(calls[0].input.messages.at(-1).content, 'When should I visit?');
// 4) Aynı soru önbellekten gelir, model yeniden çağrılmaz.
const again = await call({ lang: 'en', question: 'when should i visit?', place });
assert.equal(again.data.cached, true);
assert.equal(calls.length, 1);
// 5) Geçmişli soru önbelleğe bakmaz; geçmiş en çok 6 tur, roller korunur.
const history = Array.from({ length: 9 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', text: 'tur ' + i }));
assert.equal((await call({ lang: 'tr', question: 'Peki ya otopark?', place, history })).status, 200);
assert.equal(calls.length, 2);
assert.equal(calls[1].input.messages.length, 1 + 6 + 1);
assert.equal(calls[1].input.messages[1].content, 'tur 3');
assert.match(calls[1].input.messages[0].content, /answer in Turkish/);
// 6) Bilinmeyen dil Türkçeye düşer; model değişkeni geçersizse varsayılan.
await call({ lang: 'xx', question: 'Tarihi?', place }, { DB, SALT: 'x', AI, AI_MODEL: 'kötü model' });
assert.match(calls.at(-1).input.messages[0].content, /answer in Turkish/);
assert.equal(calls.at(-1).model, '@cf/google/gemma-4-26b-a4b-it');
// 7) Saatlik sınır: 20 soru (önbelleğe takılmayanlar) sonra 429.
let status = 200;
for (let i = 0; i < 25 && status === 200; i++) status = (await call({ question: 'Soru ' + i, place })).status;
assert.equal(status, 429);
// 8) Model hata verirse 502.
const broken = { run: async () => { throw new Error('down'); } };
sql.exec('DELETE FROM rate');
assert.equal((await call({ question: 'Bozuk?' }, { DB, SALT: 'x', AI: broken })).status, 502);
// 9) Yardımcılar.
assert.equal(cleanPlace({ name: '' }), null);
assert.equal(answerText({ response: '## Başlık\nmetin' }), 'Başlık\nmetin');
assert.match(systemPrompt('tr', null), /No specific place/);
console.log('ai: tamam');
