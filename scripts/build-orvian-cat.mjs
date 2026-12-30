/*
 * ORVIAN'IN KARAKTERİ: Van kedisi (30 Aralık 2026). Model `scripts/orvian-cat/model.html` içinde uzaklık fonksiyonlarıyla
 * (SDF) kurulu; Chrome'un ekran kartında ışıkla çizilir, buradan kare kare görsele döner.
 *   node scripts/build-orvian-cat.mjs            → assets/orvian/cat.webp (yüz, 4 poz × 24 kare) ve cat-hello.webp (tam boy)
 *   node scripts/build-orvian-cat.mjs --preview=klasör → yalnız deneme kareleri
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const chrome = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe'].find(existsSync);
const page = pathToFileURL(resolve('scripts/orvian-cat/model.html')).href;
const profile = join(tmpdir(), 'orvian-cat-chrome');
function render(file, job) {
  execFileSync(chrome, ['--headless=new', '--hide-scrollbars', '--allow-file-access-from-files', '--ignore-gpu-blocklist', '--default-background-color=00000000', '--force-device-scale-factor=1',
    '--user-data-dir=' + profile, `--window-size=${job.width},${job.height}`, '--virtual-time-budget=20000', '--screenshot=' + resolve(file), page + '#' + encodeURIComponent(JSON.stringify(job))], { stdio: 'pipe', timeout: 110_000 });
}

export const FRAMES = 24, COLUMNS = 12, CELL = 128;
const smooth = (from, to, at) => { const k = Math.min(1, Math.max(0, (at - from) / (to - from))); return k * k * (3 - 2 * k); };
/** `from`–`to` arasında yükselip inen tek dalga. */
const bump = (from, to, at) => at <= from || at >= to ? 0 : Math.sin(Math.PI * (at - from) / (to - from)) ** 2;
const wave = (turns, at) => Math.sin(2 * Math.PI * turns * at);
const blink = (at, when) => 1 - Math.min(1, 1.25 * bump(when - .075, when + .075, at));
const poses = [
  // Sakin: başını hafifçe eğer, göz kırpar, bir kulağı oynar. İlk ve son kare aynı (düz bakış).
  (k) => { const o = blink(k, .28) * blink(k, .74); return { turn: [.16 * bump(.1, .9, k), .02 * wave(1, k), .10 * bump(.05, .95, k)], open: [o, o], ears: [0, .22 * bump(.42, .58, k) + .16 * bump(.56, .68, k)], happy: 0 }; },
  // Merakla dinler: kulaklar dik, gözler büyük, biraz öne gelir.
  (k) => { const w = smooth(0, .25, k), o = 1 + .13 * w; return { turn: [0, -.05 * w, -.09 * w + .03 * w * wave(1, k)], open: [o * blink(k, .62), o * blink(k, .62)], ears: [-.12 * w, -.12 * w], gaze: [0, .25 * w], lift: .045 * w, happy: 0 }; },
  // Göz kırpıp gülümser; son karede gülümsemesi kalır.
  (k) => { const w = bump(.2, .74, k) ** .6, s = smooth(.08, .3, k); return { turn: [-.10 * s, -.02 * s, .15 * s], open: [1, 1 - Math.min(1, 1.1 * w)], smile: s, ears: [0, -.10 * w], lift: .05 * bump(.05, .4, k) }; },
  // Düşünür: yukarı bakar, gözleri sağa sola gider (döngü).
  (k) => ({ turn: [.20 * wave(1, k), .11, .07 * wave(1, k)], gaze: [1.0 * wave(1, k), 1.15], open: [.94 * blink(k, .5), .94 * blink(k, .5)], ears: [.16 * bump(.05, .3, k), .16 * bump(.55, .8, k)], happy: 0 }),
];
const hello = { full: 1, zoom: 4.35, turn: [.10, 0, .10], smile: 1, wave: .5, tail: 1, ears: [0, -.05] };
const frames = poses.flatMap((pose) => Array.from({ length: FRAMES }, (_, i) => pose(i / (FRAMES - 1))));

const preview = process.argv.find((item) => item.startsWith('--preview='))?.slice(10);
if (preview) {
  mkdirSync(preview, { recursive: true });
  const picks = [frames[0], frames[8], frames[FRAMES + 12], frames[FRAMES * 2 + 11], frames[FRAMES * 3 + 6], frames[FRAMES * 3 + 18]];
  render(join(preview, 'yuz.png'), { width: 1152, height: 768, cell: 384, columns: 3, frames: picks });
  render(join(preview, 'tam.png'), { width: 760, height: 760, cell: 760, columns: 1, frames: [hello] });
} else {
  const work = join(tmpdir(), 'orvian-cat'); mkdirSync(work, { recursive: true }); mkdirSync('assets/orvian', { recursive: true });
  render(join(work, 'cat.png'), { width: CELL * COLUMNS, height: CELL * frames.length / COLUMNS, cell: CELL, columns: COLUMNS, frames });
  render(join(work, 'hello.png'), { width: 512, height: 512, cell: 512, columns: 1, frames: [hello] });
  execFileSync('python', ['-c', `from PIL import Image
import sys
w=sys.argv[1]
Image.open(w+'/cat.png').convert('RGBA').save('assets/orvian/cat.webp',quality=90,method=6)
im=Image.open(w+'/hello.png').convert('RGBA'); im=im.crop(im.getbbox()); im.save('assets/orvian/cat-hello.webp',quality=90,method=6); print(im.size)`, work], { stdio: 'inherit' });
  rmSync(work, { recursive: true, force: true });
}
rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
