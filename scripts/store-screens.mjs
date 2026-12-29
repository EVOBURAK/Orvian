/*
 * App Store ekran görüntüleri: iPhone'dan alınan ham kareleri başlıklı JPEG'e çevirir (saydamlık yok).
 *   1206×2622: Apple'ın zorunlu tuttuğu orta boy (Dynamic Island) → magaza/hazir/<dil>/1.jpg
 *   1320×2868: büyük boy, isteğe bağlı                            → magaza/hazir/<dil>/buyuk/1.jpg
 *   magaza/ham/tr/1.png … 6.png  (öbür dillerin kareleri magaza/ham/<dil>; yoksa İngilizce, o da yoksa Türkçe kare kullanılır)
 *   node scripts/store-screens.mjs            → magaza/hazir/tr/1.jpg, magaza/hazir/en/1.jpg …
 *   node scripts/store-screens.mjs <ham> <hazir>
 * Kareler gerçek iPhone'dan olmalı: Apple başka platformun görüntüsünü reddeder (2.3.10).
 * Altı karenin arkasından tek bir rota geçer; mağazada yan yana durunca yol kareden kareye sürer.
 */
import { spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

/** Sayfa hep 1320 genişlikte çizilir, kare istenen boya küçültülerek alınır. */
const W = 1320;
const sizes = [{ dir: '', width: 1206, height: 2622 }, { dir: 'buyuk', width: 1320, height: 2868 }]
  .map((size) => ({ ...size, scale: size.width / W, H: Math.ceil(size.height * W / size.width) }));
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const [ham = path.join(root, 'magaza/ham'), hazir = path.join(root, 'magaza/hazir')] = process.argv.slice(2).map((p) => path.resolve(p));
const titles = {
  tr: ['Türkiye’nin 16\u00A0bin yeri cebinde', 'Yolu gör, duy, dönüşü kaçırma', 'Kendi haritamız, 3B\u00A0dağlar', 'Gezini gün gün planla', 'Salla, Orvian’a sor', 'Gittiğin her şehre bir damga'],
  en: ['16,000 places across Türkiye', 'See it, hear it, make every turn', 'Our own map, in 3D', 'Plan your trip day by day', 'Shake to ask Orvian', 'A stamp for every city'],
  // Sesli anlatım yalnız Türkçe ve İngilizce: öbür dillerin 2. başlığı ses vaat etmez.
  de: ['16.000 Orte in der Türkei', 'Jede Abbiegung klar im Blick', 'Unsere eigene Karte, in\u00A03D', 'Plane deine Reise Tag für Tag', 'Schütteln und Orvian fragen', 'Ein Stempel für jede Stadt'],
  fr: ['16\u00A0000 lieux en Turquie', 'Chaque virage, clair et à temps', 'Notre propre carte, en\u00A03D', 'Planifie ton voyage jour par jour', 'Secoue et demande à Orvian', 'Un tampon pour chaque ville'],
  es: ['16.000 lugares en Turquía', 'Cada giro, claro y a tiempo', 'Nuestro propio mapa, en\u00A03D', 'Planifica tu viaje día a día', 'Agita y pregunta a Orvian', 'Un sello por cada ciudad'],
  'es-MX': ['16,000 lugares en Turquía', 'Cada vuelta, clara y a tiempo', 'Nuestro propio mapa, en\u00A03D', 'Planea tu viaje día a día', 'Agita y pregunta a Orvian', 'Un sello por cada ciudad'],
  it: ['16.000 luoghi in Turchia', 'Ogni svolta, chiara e in tempo', 'La nostra mappa, in\u00A03D', 'Pianifica il viaggio giorno per giorno', 'Scuoti e chiedi a Orvian', 'Un timbro per ogni città'],
  ru: ['16\u00A0000 мест по всей Турции', 'Каждый поворот ясно и вовремя', 'Наша собственная карта в\u00A03D', 'Планируйте поездку по дням', 'Встряхните и спросите Orvian', 'Штамп за каждый город'],
  ja: ['トルコの<wbr>16,000か所', '次の曲がり角が<wbr>ひと目でわかる', '独自の<wbr>3D地図', '旅を<wbr>1日ごとに計画', '振って<wbr>Orvianに質問', '訪れた街ごとに<wbr>スタンプ'],
  zh: ['土耳其<wbr>16,000个地点', '每个路口<wbr>一目了然', '自有地图，<wbr>3D山脉', '逐日<wbr>规划行程', '摇一摇，<wbr>问Orvian', '每到一城，<wbr>盖一枚印章'],
  ko: ['튀르키예 명소 16,000곳', '다음 방향을 한눈에', '우리만의 3D\u00A0지도', '하루하루 여행 계획', '흔들어서 Orvian에게 질문', '방문한 도시마다 스탬프'],
  ar: ['16\u00A0ألف مكان في تركيا', 'كل منعطف واضح وفي وقته', 'خريطتنا الخاصة ثلاثية الأبعاد', 'خطط رحلتك يومًا بيوم', 'هزّ هاتفك واسأل Orvian', 'ختم لكل مدينة تزورها'],
};
/** Zodiak yalnız Latin harfleri taşır; öbür yazılar uygulamadaki gibi sistem yazısıyla çizilir. */
const faces = { ru: '"Segoe UI","Helvetica Neue",sans-serif', ja: '"Yu Gothic UI","Hiragino Sans",sans-serif', zh: '"Microsoft YaHei","PingFang SC",sans-serif', ko: '"Malgun Gothic","Apple SD Gothic Neo",sans-serif', ar: '"Segoe UI","Geeza Pro",sans-serif' };
const dark = [1, 4];
const chromes = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'];
const chromePath = chromes.find((p) => p && existsSync(p));
if (!chromePath) throw new Error('Chrome bulunamadı (CHROME_PATH ile yolunu ver).');

const shot = (lang, n) => [lang, 'en', 'tr'].flatMap((l) => ['png', 'jpg', 'jpeg'].map((e) => path.join(ham, l, n + '.' + e))).find((p) => existsSync(p));
const font = (name) => pathToFileURL(path.join(root, 'assets/fonts', name)).href;

/** Altı kare boyunca süren yol: tek parça eğri, her karede kendi dilimi görünür. */
const road = 'M-80 2320 C 380 2320 520 1980 900 2040 S 1420 2620 1900 2480 S 2300 1700 2760 1760 S 3240 2560 3760 2440 S 4180 1840 4640 1900 S 5200 2580 5640 2460 S 6240 1780 6700 1840 S 7400 2500 8020 2300';

const html = (lang, H) => `<!doctype html><html lang="${lang === 'zh' ? 'zh-Hans' : lang}"><meta charset="utf-8"><style>
@font-face{font-family:Zodiak;src:url("${font('Zodiak-Bold.otf')}")}
*{box-sizing:border-box;margin:0}body{width:${W}px;background:#EFE8FB}
.k{position:relative;width:${W}px;height:${H}px;overflow:hidden;background:#EFE8FB;color:#1C1035}
.k.d{background:#2B1560;color:#FFF}
.k svg{position:absolute;top:0;width:${W * 6}px;height:${H}px}
h1{position:absolute;left:92px;right:92px;top:0;height:560px;display:flex;align-items:center;justify-content:center;text-align:center;
 font:${faces[lang] ? '700 108px/1.16 ' + faces[lang] : '400 122px/1.06 Zodiak,serif'};letter-spacing:${lang === 'ar' ? '0;direction:rtl' : faces[lang] ? '-.01em' : '-.018em'};text-wrap:balance;word-break:keep-all}
.t{position:absolute;left:50%;top:580px;width:1012px;height:2196px;margin-left:-506px;padding:15px;border-radius:142px;background:#140B2B;
 box-shadow:0 60px 110px -30px #1C103570,0 12px 34px #1C103530}
.t img{display:block;width:100%;height:100%;object-fit:cover;object-position:top;border-radius:128px}
</style>${titles[lang].map((title, i) => {
    const src = shot(lang, i + 1);
    return src ? `<section class="k${dark.includes(i) ? ' d' : ''}"><svg style="left:${-W * i}px" viewBox="0 0 ${W * 6} ${H}" fill="none" stroke-linecap="round"><path d="${road}" stroke="${dark.includes(i) ? '#43278A' : '#DCCEF6'}" stroke-width="150"/><path d="${road}" stroke="#FF7A2F" stroke-width="26"/></svg><h1>${title}</h1><div class="t"><img src="${pathToFileURL(src).href}"></div></section>` : `<section class="k bos"></section>`;
  }).join('')}`;

const work = mkdtempSync(path.join(tmpdir(), 'orvian-magaza-'));
const port = 9400 + process.pid % 500;
const chrome = spawn(chromePath, ['--headless=new', '--no-first-run', '--hide-scrollbars', '--allow-file-access-from-files', '--remote-debugging-port=' + port,
  '--user-data-dir=' + path.join(work, 'profil'), 'about:blank'], { stdio: 'ignore' });
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
try {
  let page;
  for (let i = 0; i < 60 && !page; i++) {
    await wait(200);
    page = await fetch(`http://127.0.0.1:${port}/json`).then((r) => r.json()).then((list) => list.find((x) => x.type === 'page')).catch(() => undefined);
  }
  if (!page) throw new Error('Chrome açılmadı.');
  const socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((done) => { socket.onopen = done; });
  let id = 0;
  const waiting = new Map();
  socket.onmessage = (event) => { const message = JSON.parse(event.data); waiting.get(message.id)?.(message); waiting.delete(message.id); };
  const call = (method, params = {}) => new Promise((done, fail) => {
    waiting.set(++id, (m) => m.error ? fail(new Error(method + ': ' + m.error.message)) : done(m.result));
    socket.send(JSON.stringify({ id, method, params }));
  });
  await call('Page.enable');
  await call('Emulation.setDeviceMetricsOverride', { width: W, height: 2868, deviceScaleFactor: 1, mobile: false });
  let total = 0;
  for (const lang of Object.keys(titles)) for (const { dir, width, height, scale, H } of sizes) {
    const file = path.join(work, lang + dir + '.html');
    writeFileSync(file, html(lang, H));
    await call('Page.navigate', { url: pathToFileURL(file).href });
    await call('Runtime.evaluate', { awaitPromise: true, expression: "new Promise(r=>{const t=()=>document.readyState==='complete'?document.fonts.ready.then(()=>Promise.all([...document.images].map(i=>i.decode().catch(()=>0)))).then(()=>setTimeout(r,150)):setTimeout(t,80);setTimeout(t,120)})" });
    mkdirSync(path.join(hazir, lang, dir), { recursive: true });
    for (let i = 0; i < titles[lang].length; i++) {
      if (!shot(lang, i + 1)) { console.log(`${lang}/${i + 1}: ham kare yok, atlandı`); continue; }
      const { data } = await call('Page.captureScreenshot', { format: 'jpeg', quality: 93, captureBeyondViewport: true, clip: { x: 0, y: i * H, width: W, height: height / scale, scale } });
      const out = path.join(hazir, lang, dir, i + 1 + '.jpg');
      writeFileSync(out, Buffer.from(data, 'base64'));
      // JPEG başlığından gerçek boyut: Apple 1 piksel farkı bile kabul etmez.
      const bytes = readFileSync(out);
      let at = 2;
      while (bytes[at] === 0xFF && !(bytes[at + 1] >= 0xC0 && bytes[at + 1] <= 0xC3)) at += 2 + bytes.readUInt16BE(at + 2);
      const size = [bytes.readUInt16BE(at + 7), bytes.readUInt16BE(at + 5)];
      if (size[0] !== width || size[1] !== height) throw new Error(`${out}: ${size.join('×')}`);
      total++;
    }
  }
  console.log(`${total} görüntü hazır: ${hazir} (${sizes.map((size) => size.width + '×' + size.height).join(' ve ')}, JPEG)`);
  socket.close();
} finally {
  chrome.kill();
  await wait(500);
  rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
