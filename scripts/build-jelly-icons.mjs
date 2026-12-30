/**
 * Hareketli "jelly" ikonlar (30 Aralık 2026, kullanıcı: "npm install madeofjelly, bunlardan kullansana").
 * Paket web için yazılmış: SVG'yi tarayıcıda, her karede öznitelik değiştirerek oynatıyor; React Native'de çalışmaz.
 * Burada her ikon Chrome'da sanal saatle bir kez oynatılır, her karedeki dönüşüm, yol, renk ve saydamlık okunur ve aynı
 * hareket Lottie'ye yazılır (assets/animations/jelly.json). Paket uygulamaya girmez; lisansı MIT: licenses/madeofjelly.txt.
 *
 *   npm pack madeofjelly   (ya da kayıt defterinden .tgz) → boş bir klasöre aç
 *   node scripts/build-jelly-icons.mjs <açılan klasör>/package
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = new URL('../', import.meta.url);
const from = process.argv[2];
if (!from || !existsSync(join(from, 'source'))) throw new Error('Kullanım: node scripts/build-jelly-icons.mjs <madeofjelly paketinin klasörü>');
/** Uygulamada kullanılanlar. Yenisi gerekince adı buraya eklenir, betik yeniden çalıştırılır. */
const icons = ('Agent Alarm Announce Approval Bell Bookmark Briefcase Calendar Camera Car Checklist Clock Cloud Coffee Compass Contact Coupon Gem Gift Globe Headphones History ' +
  'Image Info Invite Knowledge Layers Lightbulb Like Location Lock LogOut Map Medal Moon Navigation Palette Phone Pin Plane Plus Reply Rocket Search Settings Share ShieldAlert ShoppingBag Smartphone Sparkles ' +
  'Star Sun Swap Target Ticket Translate Trash Trophy TokenUsage Typing User Users Verified Volume Wallet Warning ' +
  // 31 Aralık 2026: arayüzün geneline yayıldı.
  'Bank Billing Bolt CalendarClock Check CircleX Coin Company CreditCard Dashboard Download Edit Eye Flame Folder HeartPulse Help Home Key LineChart List Mail Mic Milestone Music ' +
  'PartyPopper PieChart Plan Rain RemoveUser Report Restore Retry Ruler Send Sliders Sprout Tag Temperature Thread Timer Tools Train Truck VideoCall Wifi').split(' ');
/** Kendi çizimimiz, paketin hareketiyle: Orvian Plus mührü (onay mührünün esnemesi; rozetle aynı çizim, scripts/build-badges.mjs). */
const seal = 'M-3-9Q0-13 3-9Q9-10 9-4Q13 0 9 4Q9 10 3 9Q0 13-3 9Q-9 10-9 4Q-13 0-9-4Q-9-10-3-9';
const own = { PlusSeal: { move: 'Verified', art: (art) => art
  .replace(/<path fill="#339CFF" d="[^"]+"\/>/, `<path fill="#2B84D9" transform="translate(0 1.1)" d="${seal}"/><path fill="#339CFF" d="${seal}"/>`)
  .replace(/<path d="M-4 0l2\.8 3 5\.5-6"[^>]*\/>/, '<path d="M-4.7 .2H4.7M0-4.5V4.9" stroke="white" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" fill="none"/>'), ink: [255, 178, 28] } };
/** Paket bunları aç/kapa düğmesi diye çizmiş, son karesi ilkinden farklı. Uygulamada ikon düğme değil: "açık" hâli durağan hâlidir. */
const restsAtEnd = new Set(['Bookmark', 'Like', 'Pin', 'Star']);
/** Hoparlör sonunda "sessiz", göz kapalı, mikrofon dalga hâlinde kalıyordu: ortasında geri döner. */
const returns = { Volume: 34, Eye: 30, Mic: 34 };
/** Uygulamada mor yok (kullanıcı kararı): paketin moru uygulamanın mavisine çekilir. */
const recolor = { '#977AFF': '#5B8DEF', '#8D5CFF': '#4C7FF0' };

icons.push(...Object.keys(own));
const sources = Object.fromEntries(icons.map((name) => {
  const text = readFileSync(join(from, 'source', 'Jelly' + (own[name]?.move ?? name) + '.jsx'), 'utf8');
  const art = /const artwork = ("(?:[^"\\]|\\.)*");/.exec(text);
  const start = text.indexOf('\nfunction animate(');
  if (!art || start < 0) throw new Error(name + ': beklenen biçimde değil');
  return [name, { art: own[name] ? own[name].art(JSON.parse(art[1])) : JSON.parse(art[1]), code: text.slice(start).replace(/\nexport [\s\S]*$/, '') }];
}));

/* ───────────── Tarayıcıda: kareleri oku ───────────── */
function capture() {
  let now = 1000, queue = [], ids = 0;
  window.requestAnimationFrame = (run) => { queue.push([++ids, run]); return ids; };
  window.cancelAnimationFrame = (id) => { queue = queue.filter((item) => item[0] !== id); };
  performance.now = () => now;
  // Bilgisayarda "hareketi azalt" açıksa ikonlar hiç oynamaz.
  window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
  const number = (node, key, otherwise = 0) => { const value = parseFloat(node.getAttribute(key)); return Number.isFinite(value) ? value : otherwise; };
  const round = (value, step = 1000) => Math.round(value * step) / step;
  const result = {};
  for (const [name, { art, animate }] of Object.entries(window.SOURCES)) {
    const slot = document.createElement('button');
    slot.innerHTML = art;
    document.body.append(slot);
    const nodes = [], known = new Map(), notes = new Set();
    const see = (node, parent) => {
      let entry = known.get(node);
      if (!entry) { entry = { id: nodes.length, tag: node.localName, parent, frames: [] }; known.set(node, entry); nodes.push(entry); }
      return entry;
    };
    let frame = 0;
    const shoot = () => {
      const svg = slot.querySelector('svg');
      const walk = (node, parent) => {
        const entry = see(node, parent);
        for (const key of ['clip-path', 'mask', 'filter', 'stroke-dasharray', 'pathLength', 'mix-blend-mode']) if (node.hasAttribute(key)) notes.add(key);
        if (node.style && node.style.cssText) notes.add('style:' + node.style.cssText);
        if (node.localName === 'defs' || node.localName === 'clipPath' || node.localName === 'mask') { notes.add(node.localName); return; }
        const list = node.transform?.baseVal, matrix = list?.numberOfItems ? list.consolidate().matrix : undefined;
        if (matrix) node.setAttribute('transform', `matrix(${matrix.a} ${matrix.b} ${matrix.c} ${matrix.d} ${matrix.e} ${matrix.f})`);
        const state = { order: [...node.parentNode.children].indexOf(node), m: matrix ? [matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f] : [1, 0, 0, 1, 0, 0], o: number(node, 'opacity', 1) };
        for (const key of ['fill', 'stroke', 'fill-rule', 'stroke-linecap', 'stroke-linejoin']) if (node.hasAttribute(key)) state[key] = node.getAttribute(key);
        for (const key of ['stroke-width', 'fill-opacity', 'stroke-opacity']) if (node.hasAttribute(key)) state[key] = number(node, key);
        if (node.localName === 'path') state.d = node.getAttribute('d');
        else if (node.localName === 'circle') state.box = [number(node, 'cx'), number(node, 'cy'), 2 * number(node, 'r'), 2 * number(node, 'r')];
        else if (node.localName === 'ellipse') state.box = [number(node, 'cx'), number(node, 'cy'), 2 * number(node, 'rx'), 2 * number(node, 'ry')];
        else if (node.localName === 'rect') {
          const width = number(node, 'width'), height = number(node, 'height'), rx = number(node, 'rx', number(node, 'ry')), ry = number(node, 'ry', rx);
          state.box = [number(node, 'x') + width / 2, number(node, 'y') + height / 2, width, height];
          state.r = Math.min(rx, width / 2, height / 2);
          if (Math.abs(rx - ry) > .01 && node.hasAttribute('ry')) notes.add('rx≠ry');
        } else if (node.localName !== 'g' && node.localName !== 'svg') notes.add('bilinmeyen:' + node.localName);
        entry.frames[frame] = state;
        for (const child of node.children) walk(child, entry.id);
      };
      for (const child of svg.children) walk(child, -1);
      frame += 1;
    };
    const tick = () => { now += 1000 / 60; const run = queue; queue = []; for (const [, call] of run) call(now); };
    const fire = (type, Kind = PointerEvent) => slot.dispatchEvent(new Kind(type, { button: 0, isPrimary: true, pointerId: 1, bubbles: true }));
    let toggle = false;
    try {
      const api = animate(slot, 1, 'click', slot, undefined, undefined);
      toggle = Boolean(api.toggle);
      shoot();
      fire('pointerdown');
      for (let i = 0; i < 4; i += 1) { tick(); shoot(); }
      fire('pointerup'); fire('click', MouseEvent);
      for (let i = 0; i < 170 && queue.length; i += 1) { tick(); shoot(); }
      if (queue.length) notes.add('bitmedi');
      api.destroy?.();
    } catch (error) { notes.add('HATA ' + error.message); }
    queue = [];
    slot.remove();
    const base = art.match(/viewBox="([^"]+)"/)[1].split(' ').map(Number);
    result[name] = { toggle, base, count: frame, notes: [...notes], nodes: nodes.map((node) => ({ ...node, frames: Array.from({ length: frame }, (_, i) => {
      const state = node.frames[i];
      return state ? { ...state, m: state.m.map((value) => round(value, 1e5)), o: round(state.o) } : null;
    }) })) };
  }
  const out = document.createElement('script');
  out.type = 'application/json'; out.id = 'out';
  out.textContent = btoa(unescape(encodeURIComponent(JSON.stringify(result))));
  document.body.append(out);
}

const work = mkdtempSync(join(tmpdir(), 'orvian-jelly-'));
const page = join(work, 'index.html');
writeFileSync(page, '<!doctype html><meta charset="utf-8"><body><script>window.SOURCES={};\n'
  + Object.entries(sources).map(([name, { art, code }]) => `window.SOURCES[${JSON.stringify(name)}]={art:${JSON.stringify(art).replace(/<\//g, '<\\/')},animate:(()=>{${code.replace(/<\//g, '<\\/')}\nreturn animate})()};`).join('\n')
  + `\n(${capture})();</script></body>`);
const chrome = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].find((file) => file && existsSync(file));
if (!chrome) throw new Error('Chrome bulunamadı (CHROME_PATH ile yolunu ver).');
let dom;
try {
  dom = execFileSync(chrome, ['--headless=new', '--no-first-run', '--disable-extensions', '--user-data-dir=' + join(work, 'profil'), '--dump-dom', pathToFileURL(page).href],
    { encoding: 'utf8', maxBuffer: 1 << 30, stdio: ['ignore', 'pipe', 'ignore'], timeout: 90_000 });
} finally { try { rmSync(work, { recursive: true, force: true }); } catch { /* Chrome dosyayı hâlâ tutuyor olabilir */ } }
const found = /id="out">([^<]+)</.exec(dom);
if (!found) throw new Error('Sayfa sonuç üretmedi.');
const captured = JSON.parse(Buffer.from(found[1], 'base64').toString('utf8'));

/* ───────────── Lottie'ye çevir ───────────── */
/** Ölçek: SVG birimi × 10. Sıçrama kenara taşar, tuvale her yandan pay bırakılır (bileşen aynı payı geri alır). */
const UNIT = 10, PAD = 0.36;
const near = (value, step = 100) => Math.round(value * step) / step;

/** SVG yolu → alt yollar: { v, i, o, c } (Lottie: teğetler köşeye göre). */
function parsePath(text) {
  const tokens = text.match(/[a-zA-Z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) ?? [];
  const shapes = [];
  let shape, x = 0, y = 0, startX = 0, startY = 0, command = '', at = 0, lastCubic, lastQuad;
  const next = () => Number(tokens[at++]);
  const open = () => { if (!shape) { shape = { v: [[x, y]], i: [[0, 0]], o: [[0, 0]], c: false }; shapes.push(shape); } };
  const curve = (x1, y1, x2, y2, toX, toY) => {
    open();
    shape.o[shape.o.length - 1] = [x1 - x, y1 - y];
    shape.v.push([toX, toY]); shape.i.push([x2 - toX, y2 - toY]); shape.o.push([0, 0]);
    x = toX; y = toY;
  };
  const line = (toX, toY) => { open(); shape.v.push([toX, toY]); shape.i.push([0, 0]); shape.o.push([0, 0]); x = toX; y = toY; };
  const arc = (rx, ry, turn, large, sweep, toX, toY) => {
    if (!rx || !ry || (x === toX && y === toY)) return line(toX, toY);
    const phi = turn * Math.PI / 180, cos = Math.cos(phi), sin = Math.sin(phi), dx = (x - toX) / 2, dy = (y - toY) / 2;
    const px = cos * dx + sin * dy, py = -sin * dx + cos * dy;
    let a = Math.abs(rx), b = Math.abs(ry);
    const grow = Math.sqrt(px * px / (a * a) + py * py / (b * b));
    if (grow > 1) { a *= grow; b *= grow; }
    const under = Math.max(0, (a * a * b * b - a * a * py * py - b * b * px * px) / (a * a * py * py + b * b * px * px));
    const k = (large === sweep ? -1 : 1) * Math.sqrt(under), qx = k * a * py / b, qy = -k * b * px / a;
    const cx = cos * qx - sin * qy + (x + toX) / 2, cy = sin * qx + cos * qy + (y + toY) / 2;
    const first = Math.atan2((py - qy) / b, (px - qx) / a);
    let span = Math.atan2((-py - qy) / b, (-px - qx) / a) - first;
    if (sweep && span < 0) span += 2 * Math.PI; else if (!sweep && span > 0) span -= 2 * Math.PI;
    const pieces = Math.max(1, Math.ceil(Math.abs(span) / (Math.PI / 2) - 1e-6)), step = span / pieces, h = 4 / 3 * Math.tan(step / 4);
    const point = (u, w) => [cx + a * u * cos - b * w * sin, cy + a * u * sin + b * w * cos];
    for (let n = 0; n < pieces; n += 1) {
      const s = first + n * step, e = s + step;
      const [x1, y1] = point(Math.cos(s) - h * Math.sin(s), Math.sin(s) + h * Math.cos(s)), [x2, y2] = point(Math.cos(e) + h * Math.sin(e), Math.sin(e) - h * Math.cos(e));
      const [ex, ey] = n === pieces - 1 ? [toX, toY] : point(Math.cos(e), Math.sin(e));
      curve(x1, y1, x2, y2, ex, ey);
    }
  };
  while (at < tokens.length) {
    if (/[a-z]/i.test(tokens[at])) command = tokens[at++]; else if (command === 'M') command = 'L'; else if (command === 'm') command = 'l';
    const rel = command === command.toLowerCase(), ox = rel ? x : 0, oy = rel ? y : 0, kind = command.toUpperCase();
    const cubicBefore = lastCubic, quadBefore = lastQuad;
    lastCubic = lastQuad = undefined;
    if (kind === 'Z') { if (shape) { shape.c = true; shape = undefined; } x = startX; y = startY; }
    else if (kind === 'M') { x = ox + next(); y = oy + next(); startX = x; startY = y; shape = undefined; }
    else if (kind === 'L') { const tx = ox + next(), ty = oy + next(); line(tx, ty); }
    else if (kind === 'H') line(ox + next(), y);
    else if (kind === 'V') line(x, oy + next());
    else if (kind === 'C' || kind === 'S') {
      const [x1, y1] = kind === 'C' ? [ox + next(), oy + next()] : cubicBefore ? [2 * x - cubicBefore[0], 2 * y - cubicBefore[1]] : [x, y];
      const x2 = ox + next(), y2 = oy + next(), tx = ox + next(), ty = oy + next();
      curve(x1, y1, x2, y2, tx, ty); lastCubic = [x2, y2];
    } else if (kind === 'Q' || kind === 'T') {
      const [qx, qy] = kind === 'Q' ? [ox + next(), oy + next()] : quadBefore ? [2 * x - quadBefore[0], 2 * y - quadBefore[1]] : [x, y];
      const tx = ox + next(), ty = oy + next();
      curve(x + 2 / 3 * (qx - x), y + 2 / 3 * (qy - y), tx + 2 / 3 * (qx - tx), ty + 2 / 3 * (qy - ty), tx, ty); lastQuad = [qx, qy];
    } else if (kind === 'A') {
      const rx = next(), ry = next(), turn = next();
      // Yay bayrakları bitişik yazılabilir ("0 01-3"): simge, bayrak ve kalan sayıya ayrılır.
      const flag = () => { const token = tokens[at]; if (token.length > 1 && /^[01]/.test(token) && token !== '0' && token !== '1') { tokens[at] = token.slice(1); return Number(token[0]); } return next(); };
      const large = flag(), sweep = flag(), tx = ox + next(), ty = oy + next();
      arc(rx, ry, turn, large, sweep, tx, ty);
    } else throw new Error('Yol komutu bilinmiyor: ' + command);
  }
  for (const item of shapes) {
    const last = item.v.length - 1;
    if (item.c && last > 0 && Math.hypot(item.v[0][0] - item.v[last][0], item.v[0][1] - item.v[last][1]) < 1e-3) {
      item.i[0] = item.i[last]; item.v.pop(); item.i.pop(); item.o.pop();
    }
    for (const key of ['v', 'i', 'o']) item[key] = item[key].map((pair) => pair.map((value) => near(value * UNIT, 10)));
  }
  return shapes;
}

const flat = (value) => Array.isArray(value) ? value.flatMap(flat) : typeof value === 'object' && value ? [...flat(value.v), ...flat(value.i), ...flat(value.o)] : [Number(value)];
const mix = (a, b, k) => a.map((value, n) => value + (b[n] - value) * k);
/** Değerler → sabit ya da en az sayıda doğrusal anahtar kare (sapma `tolerance`ı geçmez). */
function track(values, tolerance, wrap = (value) => value) {
  const numbers = values.map(flat);
  const same = numbers.every((row) => row.length === numbers[0].length && row.every((value, n) => Math.abs(value - numbers[0][n]) <= tolerance / 2));
  if (same) return { a: 0, k: wrap(values[0], false) };
  const keep = new Set([0, values.length - 1]);
  const split = (from, to) => {
    let worst = 0, at = -1;
    for (let n = from + 1; n < to; n += 1) {
      const guess = mix(numbers[from], numbers[to], (n - from) / (to - from));
      const off = Math.max(...guess.map((value, k) => Math.abs(value - numbers[n][k])));
      if (off > worst) { worst = off; at = n; }
    }
    if (worst > tolerance) { keep.add(at); split(from, at); split(at, to); }
  };
  split(0, values.length - 1);
  return { a: 1, k: [...keep].sort((a, b) => a - b).map((t) => ({ t, s: wrap(values[t], true) })) };
}

const paintOf = (text) => {
  let value = text;
  if (/^(white|#fff)$/i.test(value)) value = '#FFFFFF';
  const match = /^#([0-9a-f]{6})([0-9a-f]{2})?$/i.exec(value);
  if (!match) throw new Error('Renk okunamadı: ' + text);
  return { rgb: [0, 2, 4].map((n) => parseInt(match[1].slice(n, n + 2), 16)), alpha: match[2] ? parseInt(match[2], 16) / 255 : 1 };
};
const recoloredAll = (() => {
  const pairs = Object.entries(recolor).map(([a, b]) => [paintOf(a).rgb, paintOf(b).rgb]);
  // Mor aile: kırmızısı yeşilden, mavisi ikisinden yüksek. Açıklığı korunarak maviye döner.
  return ([r, g, b]) => {
    const exact = pairs.find(([from]) => from[0] === r && from[1] === g && from[2] === b);
    if (exact) return exact[1];
    if (!(b > 150 && r > g + 8 && b > r + 30)) return [r, g, b];
    const light = (r + g + b) / 3;
    return [Math.max(0, light - 88), Math.max(0, light - 38), 239].map((value) => Math.round(Math.min(255, value)));
  };
})();

function toLottie(name, { base, nodes, count, notes, toggle }) {
  /** Kendi çizimimizde mavinin yerini bizim rengimiz alır, koyuluğu korunur. */
  const ink = own[name]?.ink;
  const recolored = (rgb) => !ink || !(rgb[2] > rgb[0] + 60 && rgb[2] > rgb[1] + 20) ? recoloredAll(rgb) : ink.map((part) => Math.round(part * rgb[2] / 255));
  const bad = notes.filter((note) => !/^style:(overflow|transform)/.test(note));
  if (bad.length) console.log('  ' + name + ':', bad.join(', '));
  const children = (id) => nodes.filter((node) => node.parent === id && node.frames.some(Boolean)).sort((a, b) => (a.frames.find(Boolean)?.order ?? 0) - (b.frames.find(Boolean)?.order ?? 0));
  const inherited = (node, frame, key) => {
    for (let at = node; at; at = nodes[at.parent]) if (at.frames[frame]?.[key] !== undefined) return at.frames[frame][key];
    return undefined;
  };
  /** Kaybolan ya da sonradan gelen düğüm: olmadığı karede saydam, değerleri en yakın kareden. */
  const filled = (node) => {
    const known = node.frames.map((state, n) => state && n).filter((n) => n !== null && n !== undefined);
    return node.frames.map((state, n) => state ?? { ...node.frames[known.reduce((best, item) => Math.abs(item - n) < Math.abs(best - n) ? item : best)], o: 0 });
  };
  function build(node) {
    const states = filled(node);
    let items;
    if (node.tag === 'g') items = children(node.id).map(build).filter(Boolean).reverse();
    else {
      const fills = states.map((_, n) => inherited(node, Math.min(n, count - 1), 'fill') ?? '#000000'), strokes = states.map((_, n) => inherited(node, n, 'stroke') ?? 'none');
      items = [];
      if (states[0].d !== undefined) {
        const paths = states.map((state) => parsePath(state.d));
        if (paths.some((list) => list.length !== paths[0].length || list.some((item, n) => item.v.length !== paths[0][n].v.length))) console.log('  ' + name + ': yolun köşe sayısı değişiyor');
        paths[0].forEach((_, n) => { if (paths[0][n].v.length > 1) items.push({ ty: 'sh', ks: track(paths.map((list) => list[n]), .6, (value, key) => key ? [value] : value) }); });
      } else if (node.tag === 'rect') items.push({ ty: 'rc', d: 1, p: track(states.map((s) => [near(s.box[0] * UNIT), near(s.box[1] * UNIT)]), .4), s: track(states.map((s) => [near(s.box[2] * UNIT), near(s.box[3] * UNIT)]), .4), r: track(states.map((s) => near(s.r * UNIT)), .4, (v, key) => key ? [v] : v) });
      else items.push({ ty: 'el', d: 1, p: track(states.map((s) => [near(s.box[0] * UNIT), near(s.box[1] * UNIT)]), .4), s: track(states.map((s) => [near(s.box[2] * UNIT), near(s.box[3] * UNIT)]), .4) });
      const color = (texts) => {
        const usable = texts.map((text) => text === 'none' ? texts.find((other) => other !== 'none') : text);
        return track(usable.map((text) => recolored(paintOf(text).rgb)), 5, (value) => [...value.map((part) => near(part / 255, 1000)), 1]);
      };
      const alpha = (texts, key) => track(texts.map((text, n) => near((text === 'none' ? 0 : paintOf(text).alpha) * (inherited(node, n, key) ?? 1) * 100, 10)), 1.5, (v, keyed) => keyed ? [v] : v);
      if (strokes.some((text) => text !== 'none')) items.push({ ty: 'st', c: color(strokes), o: alpha(strokes, 'stroke-opacity'),
        w: track(states.map((_, n) => near((inherited(node, n, 'stroke-width') ?? 1) * UNIT)), .3, (v, key) => key ? [v] : v),
        lc: { butt: 1, round: 2, square: 3 }[inherited(node, 0, 'stroke-linecap') ?? 'butt'], lj: { miter: 1, round: 2, bevel: 3 }[inherited(node, 0, 'stroke-linejoin') ?? 'miter'], ml: 4 });
      if (fills.some((text) => text !== 'none')) items.push({ ty: 'fl', c: color(fills), o: alpha(fills, 'fill-opacity'), r: inherited(node, 0, 'fill-rule') === 'evenodd' ? 2 : 1 });
      if (!items.some((item) => item.ty === 'st' || item.ty === 'fl')) return null;
    }
    if (!items.length) return null;
    let turn = 0;
    const parts = states.map(({ m: [a, b, c, d, e, f] }) => {
      const sx = Math.hypot(a, b) || 1e-4;
      let angle = Math.atan2(b, a) * 180 / Math.PI;
      while (angle - turn > 180) angle -= 360;
      while (angle - turn < -180) angle += 360;
      turn = angle;
      const sy = (a * d - b * c) / sx, shear = (a * c + b * d) / (sx * (Math.abs(sy) || 1));
      if (Math.abs(shear) > .03) notes.push('eğilme ' + shear.toFixed(2));
      return { p: [near(e * UNIT), near(f * UNIT)], s: [near(sx * 100, 10), near(sy * 100, 10)], r: near(angle, 10), sk: Math.abs(shear) > .01 ? near(-Math.atan(shear) * 180 / Math.PI, 10) : 0 };
    });
    const one = (v, key) => key ? [v] : v;
    items.push({ ty: 'tr', p: track(parts.map((x) => x.p), .35), a: { a: 0, k: [0, 0] }, s: track(parts.map((x) => x.s), .5), r: track(parts.map((x) => x.r), .35, one),
      o: track(states.map((x) => near(x.o * 100, 10)), 1.5, one), sk: track(parts.map((x) => x.sk), .5, one), sa: { a: 0, k: 0 } });
    return { ty: 'gr', it: items };
  }
  const size = base[2] * UNIT * (1 + 2 * PAD);
  const skews = notes.filter((note) => note.startsWith('eğilme'));
  if (skews.length) console.log('  ' + name + ': ' + skews.length + ' karede eğilme');
  const shapes = children(-1).map(build).filter(Boolean).reverse();
  return { v: '5.7.0', fr: 60, ip: 0, op: count, w: near(size, 1), h: near(size, 1), nm: name + (toggle ? ' (aç/kapa)' : ''), ddd: 0, assets: [],
    layers: [{ ddd: 0, ind: 1, ty: 4, nm: name, sr: 1, ks: { o: { a: 0, k: 100 }, r: { a: 0, k: 0 }, p: { a: 0, k: [near(size / 2), near(size / 2), 0] }, a: { a: 0, k: [0, 0, 0] }, s: { a: 0, k: [100, 100, 100] } }, ao: 0, shapes, ip: 0, op: count, st: 0, bm: 0 }] };
}

/* ───────────── Durağan hâl ───────────── */
const blend = (a, b, p) => typeof a === 'number' ? near(a + (b - a) * p) : Array.isArray(a) ? a.map((item, n) => blend(item, b[n], p))
  : a && typeof a === 'object' ? Object.fromEntries(Object.entries(a).map(([key, value]) => [key, blend(value, b[key], p)])) : a;
const valueAt = (keys, t) => {
  const next = keys.findIndex((key) => key.t >= t);
  if (next < 0) return keys.at(-1).s;
  if (!next || keys[next].t === t) return keys[next].s;
  return blend(keys[next - 1].s, keys[next].s, (t - keys[next - 1].t) / (keys[next].t - keys[next - 1].t));
};
/** Uygulama ikonu hep ilk karede bekletir ve bir kez oynatır: ilk ve son kare aynı görünmeli. */
function settle(name, art) {
  const cut = returns[name];
  if (!cut && !restsAtEnd.has(name)) return art;
  const walk = (node) => {
    if (!node || typeof node !== 'object') return;
    if (node.a === 1 && Array.isArray(node.k)) {
      if (cut) {
        const there = [...node.k.filter((key) => key.t < cut), { t: cut, s: valueAt(node.k, cut) }];
        node.k = [...there, ...there.slice(0, -1).reverse().map((key) => ({ t: 2 * cut - key.t, s: key.s }))];
      } else node.k = [{ t: 0, s: node.k.at(-1).s, h: 1 }, ...node.k.map((key) => ({ t: key.t + 1, s: key.s }))];
      return;
    }
    Object.values(node).forEach(walk);
  };
  walk(art.layers);
  art.op = art.layers[0].op = cut ? 2 * cut + 1 : art.op + 1;
  return art;
}

const out = {};
for (const name of icons) out[name] = settle(name, toLottie(name, captured[name]));
// Her ikon ayrı bir JSON dizgisi: uygulama açılırken hiçbiri çözülmez, yalnız ekrana gelen çözülür (src/data/jelly.ts).
writeFileSync(new URL('assets/animations/jelly.json', root), JSON.stringify(Object.fromEntries(Object.entries(out).map(([name, value]) => [name, JSON.stringify(value)])), null, 0).replace(/","/g, '",\n"') + '\n');
writeFileSync(new URL('src/data/jellyNames.ts', root), '// scripts/build-jelly-icons.mjs üretir; elle değiştirme.\nexport type JellyName =\n  | ' + icons.map((name) => `'${name}'`).join('\n  | ') + ';\n');
copyFileSync(join(from, 'LICENSE'), new URL('licenses/madeofjelly.txt', root));
const sizes = Object.entries(out).map(([name, value]) => [name, JSON.stringify(value).length, value.op]).sort((a, b) => b[1] - a[1]);
console.log(sizes.length + ' ikon, ' + Math.round(sizes.reduce((sum, item) => sum + item[1], 0) / 1024) + ' KB. En büyükler: ' + sizes.slice(0, 6).map(([name, size, frames]) => `${name} ${Math.round(size / 1024)} KB/${frames} kare`).join(', '));
