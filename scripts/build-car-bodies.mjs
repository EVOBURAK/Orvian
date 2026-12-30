// Araç gövdelerinin React Native resimleri: src/data/carBodies.ts çizimlerinden iki katman (boya ve ayrıntı), assets/vehicle/bodies.
// Kullanım: node --experimental-strip-types scripts/build-car-bodies.mjs   (bilgisayardaki Chrome ile çizer; CHROME_PATH verilebilir)
import { existsSync, mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { carBodies, carSvg } from '../src/data/carBodies.ts';

const SIZE = 256;
const chrome = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].find((file) => file && existsSync(file));
if (!chrome) throw new Error('Chrome bulunamadı (CHROME_PATH ile yolunu ver).');
const out = path.resolve(import.meta.dirname, '../assets/vehicle/bodies');
mkdirSync(out, { recursive: true });
const work = mkdtempSync(path.join(tmpdir(), 'orvian-arac-'));
try {
  for (const id of Object.keys(carBodies)) for (const [layer, name] of [['paint', 'boya'], ['detail', 'ayrinti']]) {
    const page = path.join(work, 'arac.html'), file = path.join(out, `${id}-${name}.png`);
    writeFileSync(page, `<body style="margin:0;background:transparent">${carSvg(id, '#fff', layer).replace('<svg ', `<svg width="${SIZE}" height="${SIZE}" style="display:block" `)}</body>`);
    const { status } = spawnSync(chrome, ['--headless=new', '--no-first-run', '--hide-scrollbars', '--default-background-color=00000000', `--window-size=${SIZE},${SIZE}`,
      '--user-data-dir=' + path.join(work, 'profil'), '--screenshot=' + file, pathToFileURL(page).href], { stdio: 'ignore' });
    if (status || !existsSync(file)) throw new Error(id + ' çizilemedi');
    console.log(path.basename(file), statSync(file).size);
  }
} finally { rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
