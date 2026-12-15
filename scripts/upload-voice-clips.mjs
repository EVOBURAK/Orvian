// Hazır sesli yönlendirme kayıtlarını (voice-clips/) Orvian sunucusuna yükler; sunucuda olanları atlar.
// Kullanım: VOICE_UPLOAD_KEY=<sır> node --dns-result-order=ipv4first scripts/upload-voice-clips.mjs
// (Sır: wrangler secret VOICE_UPLOAD_KEY. Depoya yazılmaz.)
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const base = (process.env.ORVIAN_API_URL ?? 'https://orvian-api.burakhusta.workers.dev').replace(/\/+$/, '');
const key = process.env.VOICE_UPLOAD_KEY;
if (!key) throw new Error('VOICE_UPLOAD_KEY gerekli');
const folder = join(import.meta.dirname, '..', 'voice-clips');
const clips = JSON.parse(readFileSync(join(folder, 'index.json'), 'utf8'));

async function post(body) {
  const response = await fetch(base + '/v1/guidance/upload', {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-upload-key': key }, body: JSON.stringify(body),
  });
  if (!response.ok) throw new Error(response.status + ' ' + await response.text());
  return response.json();
}

const present = new Set((await post({ list: true })).ids);
const queue = clips.filter((clip) => !present.has(clip.id));
console.log(`${clips.length} kayıt, sunucuda ${clips.length - queue.length}, yüklenecek ${queue.length}`);
let done = 0, failed = 0;
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let clip = queue.shift(); clip; clip = queue.shift()) {
    const mp3 = readFileSync(join(folder, clip.id + '.mp3')).toString('base64');
    try {
      const { id } = await post({ lang: clip.lang, phrase: clip.phrase, mp3 });
      if (id !== clip.id) throw new Error('kimlik uyuşmadı: ' + clip.phrase);
      done += 1;
    } catch (error) {
      failed += 1;
      console.error(clip.lang, clip.phrase, String(error));
    }
  }
}));
console.log(`yüklendi ${done}, hata ${failed}`);
if (failed) process.exitCode = 1;
