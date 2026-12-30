// Hesap rozetleri: Plus, onaylı hesap, influencer, işletme, Plus işletmesi → assets/badges/<ad>.webp (132×132, saydam).
// Kullanım: node scripts/build-badges.mjs   (bilgisayardaki Chrome çizer, Python/Pillow WebP yapar; CHROME_PATH verilebilir)
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const SIZE = 132;
const grad = (id, a, b) => `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
/** Kıvrımlı mühür: yarıçapı dalgalanan daire. */
const seal = (lobes, depth, r = 45) => {
  let d = '';
  for (let step = 0; step <= 360; step += 2) {
    const turn = step * Math.PI / 180, at = r + depth * Math.cos(lobes * turn);
    d += `${step ? 'L' : 'M'}${(50 + at * Math.sin(turn)).toFixed(2)} ${(50 - at * Math.cos(turn)).toFixed(2)}`;
  }
  return d + 'Z';
};
const star = (() => {
  let d = '';
  for (let i = 0; i < 10; i++) {
    const turn = i * Math.PI / 5, at = i % 2 ? 12.4 : 26;
    d += `${i ? 'L' : 'M'}${(50 + at * Math.sin(turn)).toFixed(2)} ${(51 - at * Math.cos(turn)).toFixed(2)}`;
  }
  return d + 'Z';
})();
const shop = (fill, door) => `<g fill="${fill}"><path d="M29 27H71L78 43C78 49 73.500 52.500 68.500 52.500S59.500 49 59.500 45C59.500 49 55 52.500 50 52.500S40.500 49 40.500 45C40.500 49 36.500 52.500 31.500 52.500S22 49 22 43Z"/><path d="M28 57H72V70Q72 74 68 74H32Q28 74 28 70Z"/></g><rect x="53" y="61" width="11" height="13" rx="1.500" fill="${door}"/>`;
const shine = '<path clip-path="url(#c)" d="M50 5A45 45 0 0 1 95 50C78 34 40 26 9 34A45 45 0 0 1 50 5Z" fill="#fff" opacity=".16"/>';

const badges = {
  plus: `<defs>${grad('g', '#FFC93C', '#EE7A1B')}<clipPath id="c"><path d="${seal(10, 2.5)}"/></clipPath></defs><path d="${seal(10, 2.5)}" fill="url(#g)"/>${shine}<path d="M50 28V72M28 50H72" stroke="#fff" stroke-width="13.500" stroke-linecap="round" fill="none"/>`,
  verified: `<defs>${grad('g', '#35ADF7', '#1277DB')}<clipPath id="c"><path d="${seal(10, 2.5)}"/></clipPath></defs><path d="${seal(10, 2.5)}" fill="url(#g)"/>${shine}<path d="M30.500 51.500 44 65 70 37.500" stroke="#fff" stroke-width="11.500" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`,
  creator: `<defs>${grad('g', '#FF7A8A', '#DB2463')}<clipPath id="c"><path d="${seal(10, 2.5)}"/></clipPath></defs><path d="${seal(10, 2.5)}" fill="url(#g)"/>${shine}<path d="${star}" fill="#fff" stroke="#fff" stroke-width="5" stroke-linejoin="round"/>`,
  business: `<defs>${grad('g', '#22A377', '#0C6A4B')}</defs><rect x="4" y="4" width="92" height="92" rx="29" fill="url(#g)"/>${shop('#fff', '#12805C')}`,
  'business-plus': `<defs>${grad('g', '#1C3F86', '#0A1A3C')}${grad('k', '#FFD866', '#F09A24')}</defs><rect x="4" y="4" width="92" height="92" rx="29" fill="url(#k)"/><rect x="11" y="11" width="78" height="78" rx="23" fill="url(#g)"/><g transform="translate(5 5) scale(.9)">${shop('#FFD25A', '#122B60')}</g>`,
};
const chrome = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].find((file) => file && existsSync(file));
if (!chrome) throw new Error('Chrome bulunamadı (CHROME_PATH ile yolunu ver).');
const out = path.resolve(import.meta.dirname, '../assets/badges');
mkdirSync(out, { recursive: true });
const work = mkdtempSync(path.join(tmpdir(), 'orvian-rozet-'));
try {
  await Promise.all(Object.entries(badges).map(async ([id, art]) => {
    const page = path.join(work, id + '.html'), file = path.join(work, id + '.png');
    writeFileSync(page, `<body style="margin:0;background:transparent"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" width="${SIZE * 4}" height="${SIZE * 4}" style="display:block">${art}</svg></body>`);
    await new Promise((done) => spawn(chrome, ['--headless=new', '--no-first-run', '--hide-scrollbars', '--default-background-color=00000000', `--window-size=${SIZE * 4},${SIZE * 4}`, '--user-data-dir=' + path.join(work, 'p-' + id), '--screenshot=' + file, pathToFileURL(page).href], { stdio: 'ignore' }).on('exit', done));
    if (!existsSync(file)) throw new Error(id + ' çizilemedi');
  }));
  const { status } = spawnSync('python', ['-c', `import os,sys\nfrom PIL import Image\nw,o,s=sys.argv[1],sys.argv[2],int(sys.argv[3])\nfor f in [f for f in os.listdir(w) if f.endswith('.png')]:\n    Image.open(os.path.join(w,f)).convert('RGBA').crop((0,0,s*4,s*4)).resize((s,s),Image.LANCZOS).save(os.path.join(o,f[:-4]+'.webp'),lossless=True,method=6)`, work, out, String(SIZE)], { stdio: 'inherit' });
  if (status) throw new Error('WebP yapılamadı');
} finally { rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
console.log(Object.keys(badges).length + ' rozet: ' + out);
