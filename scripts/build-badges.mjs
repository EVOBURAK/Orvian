// Hesap rozetleri: Plus, onaylı hesap, influencer, işletme, Plus işletmesi → assets/badges/<ad>.webp (132×132, saydam).
// Kullanım: node scripts/build-badges.mjs   (bilgisayardaki Chrome çizer, Python/Pillow WebP yapar; CHROME_PATH verilebilir)
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const SIZE = 132;
const grad = (id, a, b) => `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;
/*
 * Renkli ikonlarla aynı dil (31 Aralık 2026): yumuşak mühür, altında koyu bir kalınlık, üstünde ince ışık. Plus'ın hareketli
 * hâli aynı çizimdir (components/JellyIcon "PlusSeal", scripts/build-jelly-icons.mjs).
 */
const seal = 'M-3-9Q0-13 3-9Q9-10 9-4Q13 0 9 4Q9 10 3 9Q0 13-3 9Q-9 10-9 4Q-13 0-9-4Q-9-10-3-9Z';
const line = (d, width) => `<path d="${d}" stroke="#fff" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" fill="none"/>`;
/** base: altta görünen kalınlık · from → to: yüz. */
const stamp = (base, from, to, mark) => `<defs>${grad('g', from, to)}<clipPath id="c"><path d="${seal}"/></clipPath></defs><g transform="translate(50 47.6) scale(4.15)">`
  + `<path d="${seal}" fill="${base}" transform="translate(0 1.15)"/><path d="${seal}" fill="url(#g)"/>`
  + `<ellipse cx="-3" cy="-8.6" rx="9.5" ry="6" fill="#fff" opacity=".17" clip-path="url(#c)"/>`
  + `<g opacity=".32" transform="translate(0 .75)" style="filter:brightness(0) opacity(.55)">${mark}</g>${mark}</g>`;
const tile = (base, from, to, rim) => `<defs>${grad('g', from, to)}<clipPath id="c"><rect x="5" y="3" width="90" height="89" rx="29"/></clipPath></defs>`
  + `<rect x="5" y="8" width="90" height="89" rx="29" fill="${base}"/>` + (rim ? `<rect x="5" y="3" width="90" height="89" rx="29" fill="${rim}"/><rect x="12" y="10" width="76" height="75" rx="22" fill="url(#g)"/>`
    : `<rect x="5" y="3" width="90" height="89" rx="29" fill="url(#g)"/><ellipse cx="38" cy="6" rx="46" ry="26" fill="#fff" opacity=".17" clip-path="url(#c)"/>`);
const star = (() => {
  let d = '';
  for (let i = 0; i < 10; i++) {
    const turn = i * Math.PI / 5, at = i % 2 ? 2.75 : 5.6;
    d += `${i ? 'L' : 'M'}${(at * Math.sin(turn)).toFixed(2)} ${(.25 - at * Math.cos(turn)).toFixed(2)}`;
  }
  return d + 'Z';
})();
const shop = (fill, door) => `<g fill="${fill}"><path d="M29 27H71L78 43C78 49 73.500 52.500 68.500 52.500S59.500 49 59.500 45C59.500 49 55 52.500 50 52.500S40.500 49 40.500 45C40.500 49 36.500 52.500 31.500 52.500S22 49 22 43Z"/><path d="M28 57H72V70Q72 74 68 74H32Q28 74 28 70Z"/></g><rect x="53" y="61" width="11" height="13" rx="1.500" fill="${door}"/>`;

const badges = {
  plus: stamp('#D98A12', '#FFC83D', '#FFA61C', line('M-4.7 .1H4.7M0-4.6V4.8', 3.1)),
  verified: stamp('#1B6FCB', '#4DB1FF', '#2A8DF2', line('M-4.3.2l3 3.1 5.7-6.2', 2.95)),
  creator: stamp('#C81F4D', '#FF6F8B', '#F5365F', `<path d="${star}" fill="#fff" stroke="#fff" stroke-width="1.7" stroke-linejoin="round"/>`),
  business: `${tile('#0E8A60', '#34D9A2', '#17B881')}<g transform="translate(0 -2.5)">${shop('#fff', '#17A877')}</g>`,
  'business-plus': `${tile('#C67A0E', '#24509E', '#0D2450', '#FFBE33')}<g transform="translate(8 5.600) scale(.84)">${shop('#FFD25A', '#12305F')}</g>`,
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
