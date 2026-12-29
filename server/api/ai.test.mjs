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
const { answerText, systemPrompt, cleanPlace, chatAnswer, visibleText, spokenText, AI_VOICE_MODEL } = await import('./ai.js');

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

/* ── Sohbet biçimi (29 Aralık 2026) ── */
const raw = '### Lezzetler\n**Boyoz** sabah yenir.\n- Kumru\n[[Boyoz nerede yenir? | Efes’e nasıl gidilir? | Kaç gün yeter?]]';
const send = async (path, body, AIx, headers = {}) => {
  const response = await worker.fetch(new Request('https://local' + path, { method: 'POST', body: JSON.stringify(body),
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', ...headers } }), { DB, SALT: 'x', AI: AIx }, { waitUntil: (p) => waits.push(p) });
  const text = await response.text();
  await Promise.all(waits.splice(0));
  return { status: response.status, type: response.headers.get('content-type'), text, data: text.startsWith('{') ? JSON.parse(text) : undefined };
};
const events = (text) => text.split('\n\n').filter(Boolean).map((item) => JSON.parse(item.slice(5)));
// 10) Biçimli yanıt: Markdown kalır, devam soruları ayrılır; geçmiş 10 tur.
sql.exec('DELETE FROM rate');
const seen = [];
const plainAI = { run: async (model, input) => { seen.push({ model, input }); return { choices: [{ message: { content: raw } }] }; } };
const chat = await send('/v1/ai/ask', { format: 2, lang: 'ar', question: 'Ne yenir?', place, history: Array.from({ length: 14 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', text: 'tur ' + i })) }, plainAI);
assert.equal(chat.data.answer, '### Lezzetler\n**Boyoz** sabah yenir.\n- Kumru');
assert.deepEqual(chat.data.suggestions, ['Boyoz nerede yenir?', 'Efes’e nasıl gidilir?', 'Kaç gün yeter?']);
assert.match(seen[0].input.messages[0].content, /Write only in Arabic/);
assert.equal(seen[0].input.messages.length, 1 + 10 + 1);
// 11) Akış: parçalar birleşince yanıtın kendisi; devam soruları ve düşünme bloğu ekrana hiç düşmez; veri ASCII.
const streamAI = (parts, { shape = (part) => ({ choices: [{ delta: { content: part } }] }), onCancel } = {}) => ({ run: async (model, input) => {
  seen.push({ model, input });
  const bytes = new TextEncoder().encode(parts.map((part) => 'data: ' + JSON.stringify(shape(part)) + '\n\n').join('') + 'data: [DONE]\n\n');
  let at = 0;
  // 7 baytlık parçalar: olay da harf de ortasından bölünür.
  return new ReadableStream({ pull(controller) { if (at >= bytes.length) controller.close(); else controller.enqueue(bytes.slice(at, at += 7)); }, cancel: onCancel });
} });
for (const shape of [undefined, (part) => ({ response: part })]) {
  const flow = await send('/v1/ai/ask', { format: 2, stream: true, fresh: true, lang: 'tr', question: 'Akış?', place }, streamAI(['<think>gizli</think>', ...(raw.match(/[\s\S]{1,5}/g))], { shape }));
  assert.match(flow.type, /event-stream/);
  assert.ok([...flow.text].every((letter) => letter.charCodeAt(0) < 128));
  const list = events(flow.text);
  assert.equal(list.slice(0, -1).map((item) => item.d).join(''), list.at(-1).answer + '\n');
  assert.equal(list.at(-1).answer, chat.data.answer);
  assert.equal(list.at(-1).suggestions.length, 3);
}
assert.equal(seen.at(-1).input.stream, true);
// 12) Akan yanıt da önbelleğe girer; `fresh` onu atlar; eski biçim ayrı saklanır.
const cached = await send('/v1/ai/ask', { format: 2, stream: true, lang: 'tr', question: 'akış', place }, streamAI(['başka']));
assert.deepEqual([cached.data.cached, cached.data.answer, cached.data.suggestions.length], [true, chat.data.answer, 3]);
const renewed = await send('/v1/ai/ask', { format: 2, stream: true, fresh: true, lang: 'tr', question: 'akış', place }, streamAI(['başka']));
assert.equal(events(renewed.text).at(-1).answer, 'başka');
assert.equal((await send('/v1/ai/ask', { lang: 'tr', question: 'akış', place }, plainAI)).data.cached, undefined);
// 13) Boş akış hata olayıyla biter.
assert.match(events((await send('/v1/ai/ask', { format: 2, stream: true, fresh: true, question: 'Boş?', place }, streamAI([]))).text).at(-1).error, /yanıt veremedi/);
// 14) Yarım gelen işaretler ekrana düşmez.
assert.equal(visibleText('Efes güzel. [['), 'Efes güzel. ');
assert.equal(visibleText('Efes <thi'), 'Efes ');
assert.deepEqual(chatAnswer('Yanıt [[1. Bir soru? | - İkinci soru?').suggestions, ['Bir soru?', 'İkinci soru?']);

/* ── Sesli soru ── */
const m4a = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypM4A '), Buffer.alloc(600, 7)]).toString('base64');
const heard = [];
const whisper = (text) => ({ run: async (model, input) => { heard.push({ model, input }); return { text }; } });
const voice = await send('/v1/ai/voice', { lang: 'tr', ms: 4_000, audio: m4a }, whisper(' Efes’te ne yapılır? '));
assert.deepEqual([voice.status, voice.data.text], [200, 'Efes’te ne yapılır?']);
assert.deepEqual([heard[0].model, heard[0].input.language, heard[0].input.vad_filter], [AI_VOICE_MODEL, 'tr', true]);
for (const [body, status] of [[{ lang: 'tr', ms: 70_000, audio: m4a }, 413], [{ lang: 'tr', ms: 4_000, audio: 'A'.repeat(800) }, 415], [{ lang: 'tr', ms: 4_000, audio: 'şş' }, 415],
  [{ lang: 'tr', audio: m4a }, 400], [{ lang: 'tr', ms: 4_000, audio: 'A'.repeat(710_000) }, 413]]) assert.equal((await send('/v1/ai/voice', body, whisper('x'))).status, status);
assert.equal(heard.length, 1);
for (const text of ['', ' . ', 'Altyazı M.K.', 'İzlediğiniz için teşekkür ederim.', 'Thank you for watching!']) assert.equal((await send('/v1/ai/voice', { lang: 'tr', ms: 4_000, audio: m4a }, whisper(text))).status, 422, text);
assert.equal(spokenText({ text: '東京' }), '東京');
assert.equal((await send('/v1/ai/voice', { lang: 'tr', ms: 4_000, audio: m4a }, whisper('x'), { Authorization: 'Bearer ' + 'b'.repeat(40) })).status, 401);
assert.equal((await send('/v1/ai/voice', { lang: 'tr', ms: 4_000, audio: m4a }, broken)).status, 502);
status = 200;
for (let i = 0; i < 35 && status === 200; i++) status = (await send('/v1/ai/voice', { lang: 'tr', ms: 4_000, audio: m4a }, whisper('Efes nerede?'))).status;
assert.equal(status, 429);
console.log('ai: tamam');
