import { cartoonMapImages } from '../../data/cartoonMapImages';
import { vehicleMarkerProjection } from '../../data/vehicleSprites';
import { carBodies, carDefs } from '../../data/carBodies';
import { webVehicleImages } from '../../data/webVehicleImages';
import { patchMapEngine } from './mapEnginePatch';
import { FIRST_LABEL_LAYER, MAP_LIMITS, themePaint, turkeyMask, turkeyOutline, turkeyWithin, veyoraStyle } from './veyoraStyle';

/*
 * VEYORA HARİTA SAYFASI — MapLibre GL JS, WebView içinde (Expo Go'da da çalışır; native SDK gerekmez).
 * React Native tarafı (OpenMapSurface, engine="veyora") ile aynı mesaj sözleşmesi:
 *   RN → harita: window.veyoraMap(komut, veri)
 *     sync {removed, upserts, geometry} · region {lat, lon, deltalar} · camera {center, heading, pitch, zoom, duration}
 *     fit {points, padding, animated} · padding {top, right, bottom, left} · theme 'day'|'drive'|'night'
 *     look {paint, relief, focus, shade} | null (keşif haritasının renk ailesi, mapLooks.ts)
 *     focus {rings, bounds, fit?} | null (şehir odağı: ilin dışı gri, kamera ille sınırlı)
 *     prefetch [[z, x, y], …] · suspend boolean (harita görünmüyorken çizim ve önden indirmeyi durdurur)
 *   harita → RN: ready · region {region, heading, pitch, zoom} · drag · click · contextmenu (uzun bas) · press {id}
 *
 * Animasyonlar: işaretler yaylanarak belirir/kaybolur; ana rota çizgisi baştan sona "çizilerek" gelir; kamera
 * geçişleri yumuşak eğrili; kendi konumun nabız atan halka.
 */
function script() {
  const assets: Record<string, unknown> = {
    __BASE__: veyoraStyle('day', true), __DRIVE__: themePaint('drive', 'day'), __NIGHT__: themePaint('night', 'day'),
    __GEO_MASK__: turkeyMask(), __GEO_WITHIN__: turkeyWithin(), __GEO_OUTLINE__: turkeyOutline(),
    __ART__: { ...cartoonMapImages, ...webVehicleImages },
    __CARS__: { defs: carDefs, bodies: Object.fromEntries(Object.entries(carBodies).map(([id, { paint, detail }]) => [id, [paint, detail]])) },
  };
  return `
// Sürükleyici görünümde harita olayları uygulamaya gitmez (kamera her karede oynuyor; dokunuş kartları kapatmasın).
const QUIET_WHILE_IMMERSIVE = new Set(['region', 'drag', 'click', 'press', 'contextmenu']);
const send = (data) => {
  if (immersive && QUIET_WHILE_IMMERSIVE.has(data.type)) return;
  window.ReactNativeWebView.postMessage(JSON.stringify(data));
};
const DEBUG = ${typeof __DEV__ !== 'undefined' && __DEV__};
const BASE = __BASE__;
// Temaların gündüzden farklı boyaları (day: keşif · drive / night: navigasyonun açık ve koyu hâli).
const PAINT = { day: {}, drive: __DRIVE__, night: __NIGHT__ };
// Türkiye sınırı bir kez gömülür; stilin yer tutucuları burada doldurulur.
const TR = { mask: __GEO_MASK__, outline: __GEO_OUTLINE__, within: __GEO_WITHIN__ };
BASE.sources['turkey-mask'].data = TR.mask;
BASE.sources['turkey-outline'].data = TR.outline;
for (const layer of BASE.layers) {
  if (Array.isArray(layer.filter)) layer.filter = layer.filter.map((part) => Array.isArray(part) && part[0] === 'within' ? ['within', TR.within] : part);
  if (Array.isArray(layer.filter) && layer.filter[0] === 'within') layer.filter = ['within', TR.within];
}
const FIRST_LABEL = ${JSON.stringify(FIRST_LABEL_LAYER)};
const artwork = __ART__;
// Garajdaki araç: "car:<gövde>:<renk>" adı gelince çizim o renkle hazırlanır (data/carBodies.ts), sonra saklanır.
const cars = __CARS__;
function artOf(name) {
  if (artwork[name]) return artwork[name];
  const [kind, body, color] = String(name).split(':'), shape = kind === 'car' && cars.bodies[body];
  if (!shape || !/^#[0-9a-f]{6}$/i.test(color)) return undefined;
  return artwork[name] = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 180 180" width="180" height="180">' + cars.defs + '<g fill="' + color + '">' + shape[0] + '</g>' + shape[1] + '</svg>');
}
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
let theme = 'day';
// Keşif haritasının seçilen görünümü (mapLooks.ts). Yalnız gündüz temasını boyar; navigasyon ve karanlık tema aynı kalır.
let look = null;
let suspended = false;
let immersive = null;

/* ── Karo belleği (2 Aralık 2026) ──
 * Bütün OpenFreeMap karoları 'vcache://' üzerinden geçer: önce bellekte aranır, yoksa ağdan alınıp saklanır.
 * Navigasyon önündeki 5 km'nin karolarını 'prefetch' ile önceden indirir; bunlar sabitlenir (silinmez). Pencere ileri
 * kayınca geride kalanların sabiti kalkar, sıradan karolar gibi en eski olan önce silinir (en çok ~240 karo). */
const tileMemory = new Map();
const pinned = new Set();
let tileBase = null;
const MEMORY_LIMIT = 240;
const BACKGROUND_MEMORY_LIMIT = 32;
function trimTileMemory() {
  const limit = (suspended ? BACKGROUND_MEMORY_LIMIT : MEMORY_LIMIT) + pinned.size;
  if (tileMemory.size <= limit) return;
  for (const key of tileMemory.keys()) {
    if (tileMemory.size <= limit) break;
    if (!pinned.has(key)) tileMemory.delete(key);
  }
}
function remember(url, data) {
  tileMemory.delete(url);
  tileMemory.set(url, data);
  trimTileMemory();
}
maplibregl.addProtocol('vcache', async (params, abort) => {
  const url = params.url.slice('vcache://'.length);
  const hit = tileMemory.get(url);
  if (hit) { remember(url, hit); return { data: hit.slice(0) }; }
  if (!tileBase) { const m = url.match(/^(.*\\/)\\d+\\/\\d+\\/\\d+\\.pbf/); if (m) { tileBase = m[1]; flushPrefetch(); } }
  const response = await fetch(url, { signal: abort.signal });
  if (!response.ok) throw new Error('karo ' + response.status);
  const data = await response.arrayBuffer();
  remember(url, data);
  return { data: data.slice(0) };
});
let wanted = [];
let prefetchTask = null;
function cancelPrefetch() {
  prefetchTask?.abort();
  prefetchTask = null;
}
function flushPrefetch() {
  if (suspended || !tileBase || prefetchTask) return;
  const next = new Set(wanted.map(([z, x, y]) => tileBase + z + '/' + x + '/' + y + '.pbf'));
  for (const url of [...pinned]) if (!next.has(url)) pinned.delete(url);
  const todo = [...next].filter((url) => { pinned.add(url); return !tileMemory.has(url); });
  trimTileMemory();
  if (!todo.length) return;
  const controller = new AbortController();
  prefetchTask = controller;
  let done = 0, ok = 0;
  const worker = async () => {
    for (let url = todo.shift(); url && !controller.signal.aborted; url = todo.shift()) {
      try {
        const response = await fetch(url, { signal: controller.signal });
        if (response.ok) {
          const data = await response.arrayBuffer();
          if (!controller.signal.aborted) { remember(url, data); ok += 1; }
        }
      } catch { /* Sinyal yoksa sonraki karo penceresiyle tekrar denenir. */ }
      done += 1;
    }
  };
  Promise.all([worker(), worker(), worker(), worker()]).then(() => {
    if (prefetchTask !== controller) return;
    prefetchTask = null;
    if (DEBUG) send({ type: 'log', message: 'önündeki yol: ' + ok + '/' + done + ' karo indirildi, bellekte ' + tileMemory.size });
  });
}

const box = document.getElementById('map');
const firstView = window.orvianBounds && box.clientWidth && box.clientHeight
  ? { bounds: window.orvianBounds, fitBoundsOptions: { maxZoom: 18, padding: 0 } }
  : { center: [35, 39], zoom: 5 };
const map = new maplibregl.Map({
  ...firstView,
  transformRequest: (url, kind) => (kind === 'Tile' && url.startsWith('https://tiles.openfreemap.org/') ? { url: 'vcache://' + url } : { url }),
  container: 'map', style: BASE, attributionControl: false,
  // Kamera dünyaya kadar uzaklaşır (yerler yine yalnız Türkiye'de; bkz. MAP_LIMITS).
  maxBounds: ${JSON.stringify(MAP_LIMITS.bounds)}, minZoom: ${MAP_LIMITS.minZoom},
  // Parmakla eğme kapalı (3B bakış kaldırıldı); navigasyon kamerası eğimi kendisi verir.
  maxPitch: 70, dragRotate: true, touchPitch: false, pitchWithRotate: false, fadeDuration: 180,
  // cancelPendingTileRequestsWhileZooming KAPALI (11 Aralık 2026): navigasyonda kamera her saniye kayıp kavşakta
  // yakınlaşırken bekleyen karo istekleri iptal ediliyor, haritanın parçaları boş kalıp geç geliyordu.
  localIdeographFontFamily: false, maxTileCacheSize: 600, cancelPendingTileRequestsWhileZooming: false,
  validateStyle: DEBUG,
});
// STİL DOĞRULAMASI (25 Aralık 2026): MapLibre her katman eklemede ve her boya değişiminde bütün stili metne çevirip baştan
// doğruluyor. Rota çizilirken ve navigasyon başlarken harita bu yüzden yüzlerce milisaniye donuyordu (ölçüldü). Stil sabit
// ve geliştirmede denetleniyor; yayında atlanır.
if (!DEBUG) Object.getPrototypeOf(map.style)._validate = () => false;
map.touchZoomRotate.enableRotation();

/* ── Yol numarası levhaları (sprite yok; tuvalde çizilir) ── */
function shield(fill) {
  const s = 2, w = 24 * s, h = 18 * s, r = 4 * s, c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  g.fillStyle = '#FFFFFF'; g.beginPath(); g.roundRect(0, 0, w, h, r + 1); g.fill();
  g.fillStyle = fill; g.beginPath(); g.roundRect(s * 1.5, s * 1.5, w - s * 3, h - s * 3, r); g.fill();
  return { image: g.getImageData(0, 0, w, h), options: { pixelRatio: s, stretchX: [[r + 2, w - r - 2]], stretchY: [[r + 2, h - r - 2]], content: [s * 3, s * 3, w - s * 3, h - s * 3] } };
}
map.on('styleimagemissing', (event) => {
  const color = event.id === 'shield-motorway' ? '#0B7A3E' : event.id === 'shield-state' ? '#1D4ED8' : null;
  if (!color || map.hasImage(event.id)) return;
  const made = shield(color);
  map.addImage(event.id, made.image, made.options);
});

/* ── Olaylar ── */
function region() {
  if (suspended || immersive) return;
  const b = map.getBounds(), c = map.getCenter();
  send({ type: 'region', region: { latitude: c.lat, longitude: c.wrap().lng,
    latitudeDelta: Math.abs(b.getNorth() - b.getSouth()), longitudeDelta: Math.min(360, Math.abs(b.getEast() - b.getWest())) },
    heading: map.getBearing(), pitch: map.getPitch(), zoom: map.getZoom() + 1 });
}
map.on('moveend', region);
map.on('dragstart', () => send({ type: 'drag' }));
map.on('rotatestart', (e) => { if (e.originalEvent) send({ type: 'drag' }); });
// İşaret yalnız kendi dokunuşunu alır. Hemen sonraki bir boş harita dokunuşu kartı kapatabilir.
const pinSelector = '[data-veyora-pin]';
const interactiveLines = new Set();
map.on('click', (e) => {
  if (e.originalEvent?.target?.closest?.(pinSelector)) return;
  const ids = [...interactiveLines].filter((id) => map.getLayer(id));
  const hit = ids.length ? map.queryRenderedFeatures([[e.point.x - 10, e.point.y - 10], [e.point.x + 10, e.point.y + 10]], { layers: ids })[0] : undefined;
  if (hit) { send({ type: 'press', id: hit.layer.id }); return; }
  send({ type: 'click', point: { latitude: e.lngLat.lat, longitude: e.lngLat.lng } });
});
// Uzun basış: WebView'de contextmenu güvenilir değil; tek parmak 550 ms kıpırdamadan basılı kalırsa.
let press = null;
const el = document.getElementById('map');
function cancelLongPress() {
  if (!press) return;
  clearTimeout(press.timer);
  press = null;
}
el.addEventListener('touchstart', (e) => {
  cancelLongPress();
  if (e.touches.length !== 1) return;
  const t = e.touches[0];
  press = { x: t.clientX, y: t.clientY, timer: setTimeout(() => {
    const p = map.unproject([press.x, press.y]);
    send({ type: 'contextmenu', point: { latitude: p.lat, longitude: p.lng } });
    press = null;
  }, 550) };
}, { passive: true });
el.addEventListener('touchmove', (e) => {
  if (!press) return;
  const t = e.touches[0];
  if (!t || Math.hypot(t.clientX - press.x, t.clientY - press.y) > 9) cancelLongPress();
}, { passive: true });
el.addEventListener('touchend', cancelLongPress, { passive: true });
el.addEventListener('touchcancel', cancelLongPress, { passive: true });

/* ── İşaretler (DOM) ── */
// Yol işaretleri (25 Aralık 2026): hız kamerası ve hemzemin geçit çarpısı.
const roadSigns = {
  camera: '<svg viewBox="0 0 24 24" width="15" height="15" fill="#fff"><path d="M9 4.5h6l1.4 2.3H20c.8 0 1.5.7 1.5 1.5v9.2c0 .8-.7 1.5-1.5 1.5H4c-.8 0-1.5-.7-1.5-1.5V8.3c0-.8.7-1.5 1.5-1.5h3.6z"/><circle cx="12" cy="12.7" r="3.5" fill="#D62D20"/></svg>',
  crossing: '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="#D62D20" stroke-width="4.2" stroke-linecap="round"><path d="M4 7l16 9M20 7L4 16"/></svg>',
};
// Sponsorlu işletmenin tabelası: türüne göre çizim (services/sponsoredPlaces.ts sponsorKinds).
const sponsorSigns = {
  'ad-food': '<path d="M7 3v7a2.5 2.5 0 0 0 5 0V3M9.5 12.5V21M17 3c-2 1.5-2.5 4-2.5 7H17zM17 3v18"/>',
  'ad-cafe': '<path d="M4 9h13v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM17 10h1.5a2.5 2.5 0 0 1 0 5H17M8 3v2.5M12.5 3v2.5"/>',
  'ad-hotel': '<path d="M3 19V6M3 15h18v4M21 15v-2a4 4 0 0 0-4-4h-6v6"/><circle cx="7" cy="11" r="1.8"/>',
  'ad-shop': '<path d="M5 8h14l1 12H4zM8.5 10.5V7a3.5 3.5 0 0 1 7 0v3.5"/>',
  'ad-tour': '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
  'ad-other': '<path d="M4 10v10h16V10M3 10l2-6h14l2 6a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0zM10 20v-5h4v5"/>',
};
function paintPin(outer, layer, animate) {
  const glyph = document.createElement('div');
  const art = layer.artwork;
  const source = art && artOf(art.name);
  if (layer.balloon) {
    // Rota süresi balonu (1 Ocak 2027): kuyruğu çizgiye değer, yönünü layoutBalloons seçer.
    const { title, detail, on, color } = layer.balloon;
    glyph.className = 'vy-bal' + (on ? ' on' : '');
    glyph.dir = 'auto';
    if (on && color) glyph.style.setProperty('--vy-bal', color);
    const name = document.createElement('b');
    name.textContent = title;
    glyph.append(name);
    if (detail) { const line = document.createElement('span'); line.textContent = detail; glyph.append(line); }
    outer.style.width = outer.style.height = '0px';
    outer.style.marginLeft = outer.style.marginTop = '0px';
  } else if (layer.glyph === 'signal') {
    // Direkli lamba (10 Aralık 2026): direğin dibindeki nokta ışığın OSM'deki gerçek yeri. Eskiden kutu noktanın üstüne
    // ortalanıyordu; eğik (navigasyon) haritada yolun yanında havada duruyor, hangi kavşakta olduğu seçilmiyordu.
    glyph.className = 'vy-signal';
    glyph.innerHTML = '<span class="vy-sig-head"><i></i><i></i><i></i></span><span class="vy-sig-pole"></span><span class="vy-sig-base"></span>';
    outer.style.width = '14px'; outer.style.height = '40px';
    outer.style.marginLeft = '-7px'; outer.style.marginTop = '-37px';
  } else if (roadSigns[layer.glyph]) {
    glyph.className = 'vy-dot vy-road-' + layer.glyph;
    glyph.innerHTML = roadSigns[layer.glyph];
    outer.style.width = outer.style.height = '26px';
    outer.style.marginLeft = outer.style.marginTop = '-13px';
  } else if (sponsorSigns[layer.glyph]) {
    // Sponsorlu işletme (29 Aralık 2026): yer işaretleri damla biçiminde, bu turuncu köşeli tabela; karışmaz.
    glyph.className = 'vy-ad';
    glyph.innerHTML = '<svg viewBox="0 0 24 24" width="21" height="21" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + sponsorSigns[layer.glyph] + '</svg>';
    outer.style.width = '38px'; outer.style.height = '44px';
    outer.style.marginLeft = '-19px'; outer.style.marginTop = '-43px';
  } else if (layer.glyph === 'me') {
    glyph.className = 'vy-me';
    glyph.innerHTML = '<i></i><b></b>';
    outer.style.width = outer.style.height = '22px';
    outer.style.marginLeft = outer.style.marginTop = '-11px';
  } else if (source) {
    glyph.className = 'vy-art';
    glyph.style.width = glyph.style.height = art.size + 'px';
    const light = art.light && artwork[art.light];
    let ground = glyph, body = glyph;
    if (Number.isFinite(art.tilt)) {
      const shadow = document.createElement('span'); shadow.className = 'vy-shadow vy-turn';
      ground = document.createElement('span'); ground.className = 'vy-plane vy-ground'; ground.append(shadow);
      body = document.createElement('span'); body.className = 'vy-plane vy-body';
      glyph.append(ground, body);
    }
    if (light) { const glow = document.createElement('img'); glow.src = light; glow.className = 'vy-light vy-turn'; ground.append(glow); }
    const image = document.createElement('img');
    image.src = source; image.alt = ''; image.className = 'vy-sprite vy-turn';
    body.append(image);
    if (art.checked) { const check = document.createElement('i'); check.className = 'vy-check'; check.textContent = '✓'; glyph.append(check); }
    outer.style.width = outer.style.height = art.size + 'px';
    outer.style.marginLeft = (-art.size * (layer.ax ?? 0.5)) + 'px';
    outer.style.marginTop = (-art.size * (layer.ay ?? 0.5)) + 'px';
    glyph.style.transformOrigin = ((layer.ax ?? 0.5) * 100) + '% ' + ((layer.ay ?? 0.5) * 100) + '%';
  } else {
    glyph.className = 'vy-dot';
    glyph.textContent = layer.glyph || '';
    if (layer.color) glyph.style.background = layer.color;
    outer.style.width = outer.style.height = '26px';
    outer.style.marginLeft = outer.style.marginTop = '-13px';
  }
  if (!animate) glyph.classList.add('vy-keep');
  outer.replaceChildren(glyph);
  if (layer.caption) {
    const name = document.createElement('span');
    name.className = layer.tag ? 'vy-name vy-name-ad' : 'vy-name';
    name.dir = 'auto';
    name.textContent = layer.caption;
    if (layer.tag) { const tag = document.createElement('em'); tag.textContent = layer.tag; name.append(tag); }
    outer.append(name);
  }
}
/* ── İşaretlerin altındaki adlar (29 Aralık 2026) ──
 * Yakınlaşınca her işaretin altında yerin adı yazar. Yer kalmıyorsa ad gizli kalır: başka bir işaretin ya da adın üstüne
 * binmez. Sıra: seçili yer, sponsorlu işletme, zaten görünen ad, sonra haritadaki sıra (önemliler önce gelir). */
const NAME_ZOOM = 12.4, AD_NAME_ZOOM = 10.5, NAME_WIDTH = 112;
const nameRuler = document.createElement('canvas').getContext('2d');
let nameTimer = 0;
function nameSize(entry) {
  if (entry.nameSize) return entry.nameSize;
  nameRuler.font = '600 11.5px system-ui';
  const width = nameRuler.measureText(entry.caption).width + 6;
  // Kelime kelime sarılır: iki satıra sığan genişlik, en uzun kelimeden dar olamaz.
  const box = Math.min(NAME_WIDTH, width);
  return entry.nameSize = { width: box, height: (width > NAME_WIDTH ? 28 : 15) + (entry.tag ? 15 : 0) };
}
function layoutNames() {
  nameTimer = 0;
  if (suspended || immersive) return;
  const zoom = map.getZoom(), canvas = map.getCanvas(), width = canvas.clientWidth, height = canvas.clientHeight;
  const pins = [], boxes = layoutBalloons(width, height);
  for (const entry of drawn.values()) {
    if (entry.kind !== 'pin' || entry.balloon) continue;
    const at = map.project([entry.longitude, entry.latitude]);
    if (at.x < -60 || at.y < -60 || at.x > width + 60 || at.y > height + 60) { if (entry.named) nameShown(entry, false); continue; }
    const box = entry.box, left = at.x + box.left, top = at.y + box.top;
    pins.push({ entry, x: at.x, bottom: top + box.height });
    // İşaret damla biçiminde: köşeleri boş, o yüzden kapladığı alan kutusundan dar sayılır.
    boxes.push({ entry, left: left + box.width * 0.2, right: left + box.width * 0.8, top: top + box.height * 0.12, bottom: top + box.height });
  }
  const wanted = pins.filter(({ entry }) => entry.caption);
  const weight = ({ entry }) => (entry.order >= 10 ? 4 : 0) + (entry.tag ? 2 : 0) + (entry.named ? 1 : 0);
  wanted.sort((a, b) => weight(b) - weight(a));
  for (const pin of wanted) {
    const { entry } = pin, active = entry.order >= 10;
    let shown = active || zoom >= (entry.tag ? AD_NAME_ZOOM : NAME_ZOOM);
    if (shown) {
      const size = nameSize(entry), left = pin.x - size.width / 2, top = pin.bottom - 1;
      const own = { entry, left, top, right: left + size.width, bottom: top + size.height };
      // Sponsorlu işletmenin adı ve etiketi hep görünür; öbür adlar ona yer açar.
      if (!active && !entry.tag) shown = !boxes.some((other) => other.entry !== entry && other.left + 3 < own.right && other.right - 3 > own.left && other.top + 3 < own.bottom && other.bottom - 2 > own.top);
      if (shown) boxes.push(own);
    }
    if (Boolean(entry.named) !== shown) nameShown(entry, shown);
  }
}
/**
 * Süre balonları: dört yönden (sağ üst, sol üst, sağ alt, sol alt) ekrandan taşmayan, başka balona, uç işaretlerine ve
 * rota çizgisine en az binen seçilir. Kapladıkları alan döner: yer adları altlarına girmez.
 */
const BALLOON_SIDES = ['ne', 'nw', 'se', 'sw'], BALLOON_ARM = 13;
function layoutBalloons(width, height) {
  const balloons = [...drawn.values()].filter((entry) => entry.balloon);
  if (!balloons.length) return [];
  const own = map.getPadding(), frame = { left: (own.left || 0) + 8, top: (own.top || 0) + 6, right: width - (own.right || 0) - 8, bottom: height - (own.bottom || 0) - 6 };
  const ends = [], route = [];
  for (const entry of drawn.values()) {
    if (entry.kind === 'pin' && !entry.balloon && entry.order >= 10) {
      const at = map.project([entry.longitude, entry.latitude]);
      ends.push({ left: at.x - 26, right: at.x + 26, top: at.y - 46, bottom: at.y + 20 });
    } else if (entry.kind === 'line' && entry.source && entry.source.points && entry.order >= ROUTE_ORDER_MIN && entry.order < ROUTE_ORDER_MAX) {
      const points = entry.source.points, jump = Math.max(1, Math.floor(points.length / 70));
      for (let i = 0; i < points.length; i += jump) route.push(map.project(points[i]));
    }
  }
  const cover = (a, b) => Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left)) * Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  // Seçili yol önde; en çok dört balon dört yönden denenir (256 düzen), en az çakışan alınır.
  const items = [];
  for (const entry of balloons.sort((a, b) => b.order - a.order).slice(0, 4)) {
    const glyph = entry.marker.getElement().firstElementChild;
    if (!glyph) continue;
    const size = entry.balloonSize || { width: glyph.offsetWidth, height: glyph.offsetHeight };
    if (!size.width) continue;
    entry.balloonSize = size;
    const at = map.project([entry.longitude, entry.latitude]);
    items.push({ entry, glyph, inside: (box) => cover(box, frame), area: size.width * size.height, options: BALLOON_SIDES.map((side) => {
      const left = side[1] === 'e' ? at.x + BALLOON_ARM : at.x - BALLOON_ARM - size.width;
      const top = side[0] === 'n' ? at.y - BALLOON_ARM - size.height : at.y + BALLOON_ARM;
      const box = { left, top, right: left + size.width, bottom: top + size.height };
      let cost = (size.width * size.height - cover(box, frame)) * 6 - (side === entry.side ? 260 : 0);
      for (const other of ends) cost += cover(box, other) * 3;
      for (const point of route) if (point.x > box.left && point.x < box.right && point.y > box.top && point.y < box.bottom) cost += 260;
      return { side, box, cost };
    }) });
  }
  let best = [], least = Infinity;
  const pick = (index, chosen, cost) => {
    if (cost >= least) return;
    if (index === items.length) { least = cost; best = chosen; return; }
    for (const option of items[index].options) {
      let next = cost + option.cost;
      for (const other of chosen) next += cover(option.box, other.box) * 9;
      pick(index + 1, chosen.concat(option), next);
    }
  };
  pick(0, [], -1e6);
  const placed = [];
  items.forEach(({ entry, glyph, area, inside }, index) => {
    // Yer kalmadıysa öbürünün üstüne binmek yerine gizlenir (uzaklaşınca, çok yakın seçeneklerde).
    const side = inside(best[index].box) < area * 0.6 || placed.some((other) => cover(best[index].box, other) > area * 0.06) ? null : best[index].side;
    if (entry.side !== side) { if (entry.side) glyph.classList.remove(entry.side); if (side) glyph.classList.add(side); entry.side = side; }
    if (side) placed.push(best[index].box);
  });
  return placed.map((box) => ({ entry: null, ...box }));
}
function nameShown(entry, shown) {
  entry.named = shown;
  const name = entry.marker.getElement().querySelector('.vy-name');
  if (name) name.classList.toggle('on', shown);
}
/** Boyutlar öğeden okunmaz (tarayıcıya yerleşim hesaplatır); paintPin'in yazdığı değerlerdir. */
function rememberName(entry, layer) {
  const style = entry.marker.getElement().style;
  entry.box = { width: parseFloat(style.width) || 26, height: parseFloat(style.height) || 26, left: parseFloat(style.marginLeft) || 0, top: parseFloat(style.marginTop) || 0 };
  entry.balloon = Boolean(layer.balloon); entry.balloonSize = null; entry.side = null;
  if (entry.caption !== layer.caption || entry.tag !== layer.tag) { entry.caption = layer.caption; entry.tag = layer.tag; entry.nameSize = null; }
}
function scheduleNames(delay) { clearTimeout(nameTimer); nameTimer = setTimeout(layoutNames, delay); }
function pinInteraction(outer, layer) {
  outer.style.zIndex = String(100 + (layer.order || 0));
  outer.style.pointerEvents = layer.tappable === false ? 'none' : '';
}
function pinPitch(outer, pitch) {
  if (Number.isFinite(pitch)) outer.style.setProperty('--vy-pitch', 'rotateX(' + pitch + 'deg)');
}
function renderPinTurn(entry) {
  const turn = Number.isFinite(entry.shownTurn) ? entry.shownTurn - (entry.glide ? map.getBearing() : 0) : undefined;
  if (entry.renderedTurn === turn) return;
  entry.renderedTurn = turn;
  entry.marker.getElement().style.setProperty('--vy-turn', turn === undefined ? 'none' : 'rotate(' + turn + 'deg)');
}
function pinElement(id, layer) {
  const outer = document.createElement('div');
  outer.className = 'vy-pin-outer';
  outer.setAttribute('data-veyora-pin', '');
  let touchAt;
  outer.addEventListener('pointerdown', (event) => {
    // Native X can be handled before this WebView dispatches the corresponding click.
    touchAt = event.timeStamp > 1e12 ? event.timeStamp : performance.timeOrigin + event.timeStamp;
  });
  outer.addEventListener('pointercancel', () => { touchAt = undefined; });
  outer.addEventListener('click', (event) => {
    if (outer.style.pointerEvents === 'none') return;
    event.stopPropagation();
    const at = touchAt ?? (event.timeStamp > 1e12 ? event.timeStamp : performance.timeOrigin + event.timeStamp);
    touchAt = undefined;
    send({ type: 'press', id, at });
  });
  paintPin(outer, layer, true);
  pinInteraction(outer, layer);
  pinPitch(outer, layer.artwork?.tilt);
  return outer;
}

map.on('moveend', () => scheduleNames(30));
// Uzaklaşırken adlar üst üste binmesin: eşik geçilince hareket bitmeden kaybolur.
map.on('zoom', () => { document.body.classList.toggle('vy-far', map.getZoom() < NAME_ZOOM - 0.15); });
const mapAlignedPins = new Set();
map.on('rotate', () => mapAlignedPins.forEach(renderPinTurn));
function shortestTurn(delta) { return ((delta % 360 + 540) % 360) - 180; }
/* Araç, çizilen rotanın üstünde kayar (28 Aralık 2026, kullanıcı: "çizgilerin geçişleri daha smooth olsun"). Eskiden iki GPS
   noktası arasında dümdüz gidiyor, virajda çizgiden çıkıyordu; gri "geçilen yol" da saniyede bir ileri atlıyordu. Şimdi
   araç ile çizginin boyası aynı karede ilerler (bkz. ROTA BOYASI). */
const RIDE_GAP_M = 14;
function rideFor(entry, layer) {
  const path = layer.artwork?.rail ? activePath() : null;
  if (!path) return null;
  const { latitude, longitude } = layer.point;
  let hit = nearestOn(path, longitude, latitude, path.at, 900);
  if (hit.gap > RIDE_GAP_M && path.at >= 0) hit = nearestOn(path, longitude, latitude, -1, 0);
  return hit.gap <= RIDE_GAP_M ? { path, to: hit.at } : null;
}
function showPin(entry, longitude, latitude) {
  if (entry.latitude === latitude && entry.longitude === longitude) return;
  entry.latitude = latitude;
  entry.longitude = longitude;
  entry.marker.setLngLat([longitude, latitude]);
}
function settlePin(entry) {
  if (entry.frame !== null) cancelAnimationFrame(entry.frame);
  entry.frame = null;
  const ride = entry.ride;
  if (ride) {
    const [longitude, latitude] = placeOn(ride.path, ride.to);
    showPin(entry, longitude, latitude);
    ride.path.at = ride.to;
    paintPath(ride.path, true);
    entry.shownTurn = entry.rideTurn ?? entry.turn;
  } else {
    showPin(entry, entry.point.longitude, entry.point.latitude);
    entry.shownTurn = entry.turn;
  }
  renderPinTurn(entry);
}
function movePin(entry, layer) {
  const { latitude, longitude } = layer.point;
  const turn = layer.artwork?.rotation;
  const glide = Boolean(layer.artwork?.glide);
  if (entry.point.latitude === latitude && entry.point.longitude === longitude && entry.turn === turn && entry.glide === glide) return;
  if (entry.frame !== null) cancelAnimationFrame(entry.frame);
  entry.frame = null;
  const started = performance.now();
  const duration = Math.max(250, Math.min(1_200, started - entry.lastTargetAt));
  entry.lastTargetAt = started;
  entry.point = layer.point;
  entry.turn = turn;
  const wasGliding = entry.glide;
  entry.glide = glide;
  if (glide) mapAlignedPins.add(entry); else mapAlignedPins.delete(entry);
  const fromLatitude = entry.latitude, fromLongitude = entry.longitude, fromTurn = entry.shownTurn;
  const ride = entry.ride = rideFor(entry, layer);
  const goal = ride ? placeOn(ride.path, ride.to) : [longitude, latitude];
  const dLat = goal[1] - fromLatitude, dLng = shortestTurn(goal[0] - fromLongitude);
  const distance = Math.hypot(dLat, dLng * Math.cos(fromLatitude * Math.PI / 180)) * 111_320;
  // Yolda giderken aracın burnu yolun yönüne bakar; dururken uygulamanın verdiği yön geçerli.
  entry.rideTurn = ride && layer.artwork.rail === 2 && distance > 1.5 ? headingOn(ride.path, ride.to) : null;
  if (suspended || !glide || !wasGliding || reducedMotion.matches || distance > 400 || !Number.isFinite(fromTurn) || !Number.isFinite(turn)) {
    settlePin(entry);
    return;
  }
  const rideFrom = ride ? nearestOn(ride.path, fromLongitude, fromLatitude, ride.to, distance * 2 + 60).at : 0;
  const base = ride ? placeOn(ride.path, rideFrom) : null;
  const dTurn = shortestTurn((entry.rideTurn ?? turn) - fromTurn);
  let lastPaint = started;
  const step = (now) => {
    const fraction = Math.max(0, (now - started) / duration);
    if (fraction >= 1 || reducedMotion.matches) {
      settlePin(entry);
      return;
    }
    // Kamera da kayarken araç her karede yerini alır (30 fps'te kalınca harita üstünde titriyordu).
    if (map.isMoving() || now - lastPaint >= 32) {
      lastPaint = now;
      if (ride) {
        const at = rideFrom + (ride.to - rideFrom) * fraction, spot = placeOn(ride.path, at);
        showPin(entry, spot[0] + (fromLongitude - base[0]) * (1 - fraction), spot[1] + (fromLatitude - base[1]) * (1 - fraction));
        ride.path.at = at;
        paintPath(ride.path, false);
      } else if (dLat || dLng) showPin(entry, fromLongitude + dLng * fraction, fromLatitude + dLat * fraction);
      if (entry.rideTurn !== null) {
        // Virajı dönerken yön, çizginin o andaki yönü; ilk çeyrekte eski yönden yumuşakça geçer.
        const along = headingOn(ride.path, rideFrom + (ride.to - rideFrom) * fraction), blend = Math.min(1, fraction * 4);
        entry.shownTurn = fromTurn + shortestTurn(along - fromTurn) * blend;
        renderPinTurn(entry);
      } else if (dTurn) {
        entry.shownTurn = fromTurn + dTurn * (1 - (1 - fraction) * (1 - fraction));
        renderPinTurn(entry);
      }
    }
    entry.frame = requestAnimationFrame(step);
  };
  entry.frame = requestAnimationFrame(step);
}

/* ── Çizgiler (GeoJSON) ── */
function lineData(points) {
  return { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: roundCorners(points) } };
}
/* YUMUŞAK KÖŞELER (10 ve 28 Aralık 2026): OSM yol geometrisi düz parçalardan oluşur; kavşakta tek düğüm keskin kırılıyor,
   virajda küçük açılar yan yana gelince çizgi çokgen gibi görünüyordu. Yalnız çizim için her köşe ikinci derece eğriyle
   dolanılır: küçük açıda uzun ve yumuşak (yoldan en çok 1,5 m sapar), kavşakta 12 m (90°'de ~4 m). Eğriler kenar
   ortasında birleşir, arada kırık kalmaz. Navigasyon hesapları tam geometriyle yapılır. U dönüşü (> 165°) kalır. */
const CORNER_M = 12, CORNER_MIN = 2 * Math.PI / 180, CORNER_MAX = 165 * Math.PI / 180, SOFT_CORNER = 25 * Math.PI / 180;
function roundCorners(points) {
  if (!points || points.length < 3) return points;
  const my = 110540, out = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i - 1], b = points[i], c = points[i + 1];
    const mx = 111320 * Math.cos(b[1] * Math.PI / 180);
    const ax = (b[0] - a[0]) * mx, ay = (b[1] - a[1]) * my, cx = (c[0] - b[0]) * mx, cy = (c[1] - b[1]) * my;
    const la = Math.hypot(ax, ay), lc = Math.hypot(cx, cy);
    if (la < 0.05 || lc < 0.05) continue;
    const turn = Math.acos(Math.max(-1, Math.min(1, (ax * cx + ay * cy) / (la * lc))));
    if (turn < CORNER_MIN || turn > CORNER_MAX) { out.push(b); continue; }
    const reach = turn >= SOFT_CORNER ? CORNER_M : Math.min(45, 3 / Math.sin(turn / 2));
    const t = Math.min(reach, la / 2, lc / 2);
    if (t < 0.6) { out.push(b); continue; }
    const p0x = b[0] - ax / la * t / mx, p0y = b[1] - ay / la * t / my;
    const p2x = b[0] + cx / lc * t / mx, p2y = b[1] + cy / lc * t / my;
    const steps = Math.max(2, Math.min(10, Math.ceil(turn * 8)));
    for (let k = 0; k <= steps; k++) {
      const u = k / steps, v = 1 - u;
      out.push([v * v * p0x + 2 * v * u * b[0] + u * u * p2x, v * v * p0y + 2 * v * u * b[1] + u * u * p2y]);
    }
  }
  out.push(points[points.length - 1]);
  return out;
}

/* ROTA BOYASI (28 Aralık 2026). Geride kalan yol, kalan yol ve yoğun trafik ayrı çizgiler değil, TEK çizginin renk
   geçişleridir: sınırlar keskin bitmez, ~20 m'de birbirine karışır; araç ilerledikçe boya altından kayar. Çizginin verisi
   hiç değişmediği için karo yeniden hesaplanmaz, yalnız 256 noktalık renk şeridi yazılır.
   Yol ölçüsü MapLibre'nin 'line-progress' ölçüsüyle aynıdır (Mercator uzunluğu). */
const EARTH_M = 40075016.686, FADE_M = 10;
const mercatorY = (latitude) => { const k = Math.sin(latitude * Math.PI / 180); return 0.5 - 0.25 * Math.log((1 + k) / (1 - k)) / Math.PI; };
const sameLine = (a, b) => a === b || (a.length === b.length && [0, a.length >> 1, a.length - 1].every((i) => a[i][0] === b[i][0] && a[i][1] === b[i][1]));
function pathOf(source) {
  if (source.path) return source.path;
  // Aynı rota iki ayrı kaynakta durabilir (yürüyüşteki üst şerit sonradan eklenir): yol ve aracın yeri ortaktır.
  for (const { source: other } of drawn.values()) if (other?.path && sameLine(other.points, source.points)) return source.path = other.path;
  const points = roundCorners(source.points), n = points.length;
  const x = new Float64Array(n), y = new Float64Array(n), run = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    x[i] = points[i][0] / 360 + 0.5;
    y[i] = mercatorY(points[i][1]);
    if (i) run[i] = run[i - 1] + Math.hypot(x[i] - x[i - 1], y[i] - y[i - 1]);
  }
  // at: aracın yeri (Mercator uzunluğu); -1 henüz bilinmiyor. metres: birimin metre karşılığı.
  return source.path = { points, x, y, run, total: Math.max(1e-12, run[n - 1]), metres: EARTH_M * Math.cos(points[0][1] * Math.PI / 180),
    at: -1, painted: -1, paintedAt: 0, turns: 0 };
}
function indexOn(path, at) {
  let low = 1, high = path.run.length - 1;
  while (low < high) { const middle = (low + high) >>> 1; if (path.run[middle] < at) low = middle + 1; else high = middle; }
  return low;
}
function placeOn(path, at) {
  const i = indexOn(path, at), a = path.points[i - 1], b = path.points[i], span = path.run[i] - path.run[i - 1];
  const k = span > 0 ? Math.min(1, Math.max(0, (at - path.run[i - 1]) / span)) : 0;
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];
}
function headingOn(path, at) {
  const reach = 6 / path.metres, a = placeOn(path, Math.max(0, at - reach)), b = placeOn(path, Math.min(path.total, at + reach));
  return Math.atan2((b[0] - a[0]) * Math.cos(a[1] * Math.PI / 180), b[1] - a[1]) * 180 / Math.PI;
}
/** Noktanın çizgideki yeri ve uzaklığı (m). near verilirse çevresinde (metre) aranır: rota kendi yanından geçerse atlamasın. */
function nearestOn(path, longitude, latitude, near, metres) {
  const px = longitude / 360 + 0.5, py = mercatorY(latitude), reach = metres / path.metres;
  const from = near >= 0 ? indexOn(path, near - reach) : 1, to = near >= 0 ? indexOn(path, near + reach) : path.run.length - 1;
  let best = Infinity, at = 0, gap = Infinity;
  for (let i = from; i <= to; i++) {
    const ax = path.x[i - 1], ay = path.y[i - 1], dx = path.x[i] - ax, dy = path.y[i] - ay, square = dx * dx + dy * dy;
    const k = square > 0 ? Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / square)) : 0;
    const off = Math.hypot(px - ax - dx * k, py - ay - dy * k), here = path.run[i - 1] + (path.run[i] - path.run[i - 1]) * k;
    const score = near >= 0 ? off + Math.abs(here - near) * 0.02 : off;
    if (score < best) { best = score; at = here; gap = off; }
  }
  return { at, gap: gap * path.metres };
}
const clear = (color) => (/^#[0-9a-fA-F]{6}/.test(color) ? color.slice(0, 7) + '00' : 'rgba(0,0,0,0)');
/** Çizginin renkleri: geride kalan → kalan (içinde trafik parçaları) → akış sürüyorsa limit'ten sonrası saydam. */
function routeGradient(entry, path, limit) {
  const look = entry.look, base = entry.color, cuts = [];
  const passed = look?.passed && path.at > 0 ? Math.min(1, path.at / path.total) : 0;
  let color = passed > 0 ? look.passed : base;
  const stops = [0, color];
  if (passed > 0) cuts.push([passed, base]);
  for (const span of look?.spans ?? []) {
    if (span.to <= passed) continue;
    if (span.from <= passed && cuts.length === 1 && passed > 0) cuts[0][1] = span.color;
    else {
      const last = cuts[cuts.length - 1];
      if (last && span.from <= last[0] + 1e-9) last[1] = span.color; else cuts.push([span.from, span.color]);
    }
    cuts.push([span.to, base]);
  }
  const soft = FADE_M / path.metres / path.total;
  const until = limit === undefined ? 2 : Math.max(0.0001, Math.min(0.995, limit));
  let end = 0;
  const put = (at, value) => { if (at > end + 1e-9 && at < 1) { stops.push(at, value); end = at; } };
  for (let i = 0; i < cuts.length; i++) {
    const [at, next] = cuts[i];
    if (at >= until || at >= 1) break;
    const half = Math.min(soft, (at - (i ? cuts[i - 1][0] : 0)) / 2, ((cuts[i + 1]?.[0] ?? 1) - at) / 2);
    put(at - half, color);
    put(at + half, next);
    color = next;
  }
  if (until < 1) { put(until, color); put(until + 0.004, clear(color)); stops.push(1, clear(color)); } else stops.push(1, color);
  return ['interpolate', ['linear'], ['line-progress']].concat(stops);
}
function paintLine(entry, limit) {
  if (!map.getLayer(entry.layer)) return;
  const look = entry.look;
  const plain = limit === undefined && !look?.spans?.length && !(look?.passed && pathOf(entry.source).at > 0);
  if (plain) {
    if (entry.gradient) map.setPaintProperty(entry.layer, 'line-gradient', undefined);
    entry.gradient = false;
    return;
  }
  map.setPaintProperty(entry.layer, 'line-gradient', routeGradient(entry, pathOf(entry.source), limit), { validate: false });
  entry.gradient = true;
}
/** Aracın gittiği yol: geride kalan rengi olan rota çizgisi. */
function activePath() {
  for (const entry of drawn.values()) if (entry.kind === 'line' && entry.look?.passed) return pathOf(entry.source);
  return null;
}
/** Aracın altındaki renk sınırını ilerletir: ekranda yarım pikselden az oynadıysa beklenir; beyaz kenar daha seyrek. */
function paintPath(path, force) {
  if (routeFlow || suspended) return;
  const now = performance.now(), pixel = path.metres / (512 * Math.pow(2, map.getZoom()));
  if (!force && (now - path.paintedAt < 30 || Math.abs(path.at - path.painted) * path.metres < pixel * 0.5)) return;
  path.painted = path.at;
  path.paintedAt = now;
  path.turns += 1;
  for (const entry of drawn.values()) {
    if (entry.kind !== 'line' || !entry.look?.passed || entry.source.path !== path) continue;
    if (force || (entry.order || 0) >= 7 || path.turns % 4 === 0) paintLine(entry);
  }
}
/** Rota değişince (yeniden rota) aracın yeni çizgideki yeri. */
function seatPath() {
  const path = activePath();
  if (!path || path.at >= 0) return;
  for (const entry of mapAlignedPins) {
    const hit = nearestOn(path, entry.longitude, entry.latitude, -1, 0);
    path.at = hit.gap <= RIDE_GAP_M * 3 ? hit.at : 0;
    paintPath(path, true);
    return;
  }
}

/* ROTA AKIŞI (16 Aralık 2026, kullanıcı isteği): rota hesaplanınca ve navigasyon başlayınca rota çizgisi başlangıçtan
   varışa doğru akarak çizilir, önünde parlak bir uç gider. Uygulama 'reveal' komutuyla ister (rota kimliği değişince).
   Düz çizgiler line-gradient ile (kaynakta lineMetrics), kesikli yaya/patika çizgisi kaynak verisi kırpılarak.
   Hareketi azalt açıkken ve harita askıdayken akış yok. Navigasyonda yeniden rota akmaz, yumuşakça yer değiştirir. */
const ROUTE_ORDER_MIN = 6, ROUTE_ORDER_MAX = 7.6;
let routeFlow = null;
let revealPending = 0;
let revealTimer = 0;
function measurePath(points) {
  const mx = Math.cos(points[0][1] * Math.PI / 180);
  const cumul = [0];
  for (let i = 1; i < points.length; i++) {
    const dx = (points[i][0] - points[i - 1][0]) * mx, dy = points[i][1] - points[i - 1][1];
    cumul.push(cumul[i - 1] + Math.sqrt(dx * dx + dy * dy));
  }
  return cumul;
}
function pathAt(points, cumul, fraction) {
  const total = cumul[cumul.length - 1];
  const want = total * fraction;
  let i = 1;
  while (i < cumul.length - 1 && cumul[i] < want) i++;
  const span = cumul[i] - cumul[i - 1];
  const k = span > 0 ? Math.min(1, Math.max(0, (want - cumul[i - 1]) / span)) : 1;
  const a = points[i - 1], b = points[i];
  return { index: i, point: [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k] };
}
function flowHead(color) {
  if (!map.getSource('vy-flow-head')) {
    map.addSource('vy-flow-head', { type: 'geojson', data: { type: 'FeatureCollection', features: [] }, maxzoom: LINE_MAXZOOM });
    map.addLayer({ id: 'vy-flow-glow', type: 'circle', source: 'vy-flow-head',
      paint: { 'circle-radius': 15, 'circle-color': color, 'circle-opacity': 0.28, 'circle-blur': 0.85 } });
    map.addLayer({ id: 'vy-flow-dot', type: 'circle', source: 'vy-flow-head',
      paint: { 'circle-radius': 6, 'circle-color': '#FFFFFF', 'circle-stroke-width': 3, 'circle-stroke-color': color } });
  } else {
    map.setPaintProperty('vy-flow-glow', 'circle-color', color);
    map.setPaintProperty('vy-flow-dot', 'circle-stroke-color', color);
  }
  const before = map.getLayer(FIRST_LABEL) ? FIRST_LABEL : undefined;
  map.moveLayer('vy-flow-glow', before);
  map.moveLayer('vy-flow-dot', before);
  map.setLayoutProperty('vy-flow-glow', 'visibility', 'visible');
  map.setLayoutProperty('vy-flow-dot', 'visibility', 'visible');
}
function hideFlowHead() {
  const source = map.getSource('vy-flow-head');
  if (source) source.setData({ type: 'FeatureCollection', features: [] });
}
function stopRouteFlow() {
  const flow = routeFlow;
  if (!flow) return;
  routeFlow = null;
  cancelAnimationFrame(flow.frame);
  for (const item of flow.items) {
    if (item.mode === 'gradient') paintLine(item.entry);
    else {
      const source = map.getSource(item.source.id);
      if (source && item.source.points) source.setData(lineData(item.source.points));
    }
  }
  hideFlowHead();
}
function startRouteFlow() {
  stopRouteFlow();
  if (suspended || reducedMotion.matches) return;
  const items = [];
  const sliced = new Set();
  let lead = null;
  for (const entry of drawn.values()) {
    const order = entry.order || 0;
    if (entry.kind !== 'line' || order < ROUTE_ORDER_MIN || order >= ROUTE_ORDER_MAX || !map.getLayer(entry.layer)) continue;
    const source = entry.source;
    if (!source || !source.points || source.points.length < 2) continue;
    if (source.solid) items.push({ mode: 'gradient', entry });
    else if (!sliced.has(source.id)) { sliced.add(source.id); items.push({ mode: 'slice', source }); }
    if (!lead || source.points.length > lead.points.length || (order >= 7 && lead.order < 7 && source.points.length >= lead.points.length)) {
      lead = { points: source.points, order, color: entry.color };
    }
  }
  if (!lead) return;
  lead.cumul = measurePath(lead.points);
  // Uzun rotada biraz daha uzun sürer (ekranda gözle izlenebilsin), en çok 1,6 sn.
  const duration = Math.min(1600, 900 + lead.points.length * 0.6);
  const headColor = /^#[0-9a-fA-F]{8}$/.test(lead.color || '') ? lead.color.slice(0, 7) : (lead.color || '#1F4FB8');
  flowHead(headColor);
  const flow = { items, lead, frame: 0, start: performance.now(), last: 0 };
  routeFlow = flow;
  const step = (now) => {
    if (routeFlow !== flow) return;
    const t = Math.min(1, (now - flow.start) / duration);
    if (suspended || t >= 1) { stopRouteFlow(); return; }
    if (now - flow.last >= 30) {
      flow.last = now;
      const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
      const progress = Math.max(0.0001, eased);
      for (const item of flow.items) {
        if (item.mode === 'gradient') paintLine(item.entry, progress);
        else {
          const points = item.source.points;
          const source = map.getSource(item.source.id);
          if (!source || !points || points.length < 2) continue;
          if (item.points !== points) { item.points = points; item.cumul = measurePath(points); }
          const at = pathAt(points, item.cumul, progress);
          source.setData(lineData([...points.slice(0, at.index), at.point]));
        }
      }
      const head = pathAt(flow.lead.points, flow.lead.cumul, progress);
      map.getSource('vy-flow-head')?.setData({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: head.point } });
    }
    flow.frame = requestAnimationFrame(step);
  };
  flow.frame = requestAnimationFrame(step);
}
/** Uygulama yeni rota için akış istedi: çizgiler genellikle hemen ardından gelen 'sync' ile gelir; gelmezse kısa
    beklemeden sonra eldeki rota akıtılır. */
function requestRouteFlow() {
  revealPending = performance.now();
  clearTimeout(revealTimer);
  revealTimer = setTimeout(() => { if (revealPending) { revealPending = 0; startRouteFlow(); } }, 220);
}
const drawn = new Map();
// Çizgi karoları altlıktan (en çok 14) ince bölünmez: yakın ölçekte ekrana 13 yerine 3–6 karo düşer. Karo içi hassasiyet 23 cm.
const LINE_MAXZOOM = 14;
let lineOrderDirty = false;
let nextLineSource = 0;
function remove(id, animatePin = true) {
  const entry = drawn.get(id);
  if (!entry) return;
  drawn.delete(id);
  if (entry.marker) {
    if (entry.frame !== null) cancelAnimationFrame(entry.frame);
    mapAlignedPins.delete(entry);
    if (!animatePin) { entry.marker.remove(); return; }
    const element = entry.marker.getElement();
    element.style.pointerEvents = 'none';
    element.firstChild.classList.add('vy-leave');
    setTimeout(() => entry.marker.remove(), 180);
  } else {
    interactiveLines.delete(id);
    dropLine(entry);
  }
}
function dropLine(entry) {
  if (map.getLayer(entry.layer)) map.removeLayer(entry.layer);
  if (!entry.source) { if (map.getSource(entry.layer)) map.removeSource(entry.layer); return; }
  entry.source.layers.delete(entry.layer);
  if (!entry.source.layers.size && map.getSource(entry.source.id)) map.removeSource(entry.source.id);
}
/* YENİDEN ROTA (28 Aralık 2026): eski çizgi bir karede kaybolup yenisi baştan çiziliyordu. Şimdi yeni rota eskisinin üstünde
   belirir, sonra eskisi erir; ortak yol hiç kararmaz. Yeni çizginin karoları hazır olmadan başlamaz. */
const SWAP_MS = 340;
let swap = null;
function finishSwap() {
  if (!swap) return;
  const { fresh, old, timers } = swap;
  swap = null;
  timers.forEach(clearTimeout);
  for (const entry of fresh) if (map.getLayer(entry.layer)) map.setPaintProperty(entry.layer, 'line-opacity', 1);
  old.forEach(dropLine);
}
function startSwap(fresh, old) {
  finishSwap();
  const mine = swap = { fresh, old, timers: [] };
  const started = performance.now(), sources = [...new Set(fresh.map((entry) => entry.source.id))];
  const show = () => {
    if (swap !== mine) return;
    if (performance.now() - started < 900 && sources.some((id) => map.getSource(id) && !map.isSourceLoaded(id))) { mine.timers.push(setTimeout(show, 30)); return; }
    for (const entry of fresh) if (map.getLayer(entry.layer)) map.setPaintProperty(entry.layer, 'line-opacity', 1);
    mine.timers.push(setTimeout(() => {
      for (const entry of old) if (map.getLayer(entry.layer)) map.setPaintProperty(entry.layer, 'line-opacity', 0);
    }, SWAP_MS * 0.6), setTimeout(finishSwap, SWAP_MS * 1.6 + 60));
  };
  mine.timers.push(setTimeout(show, 30));
}
function orderLines() {
  const lines = [...drawn.entries()].filter(([, e]) => e.kind !== 'pin').sort((a, b) => (a[1].order || 0) - (b[1].order || 0));
  const before = map.getLayer(FIRST_LABEL) ? FIRST_LABEL : undefined;
  for (const [, entry] of lines) if (map.getLayer(entry.layer)) map.moveLayer(entry.layer, before);
  for (const id of ARROW_LAYERS) if (map.getLayer(id)) map.moveLayer(id, before);
}
/* Dönüş oku (15 Aralık 2026): gövde rotanın geometrisi, ok başı yere yatık üçgen. Genişlikler metre cinsinden
   (zoom'la birlikte ölçeklenir), böylece gövde ile ok başı her ölçekte aynı oranda kalır. */
// Kenar gece laciverti: rota hangi renkte olursa olsun beyaz ok ondan ayrılır (eskiden yeşil rotaya göre koyu yeşildi).
const ARROW_EDGE = '#0F1830';
const ARROW_LAYERS = ['vy-arrow-casing', 'vy-arrow-edge', 'vy-arrow-line', 'vy-arrow-head'];
function metersWide(meters, latitude) {
  const perPixelAtZero = 156543.03 * Math.cos(latitude * Math.PI / 180);
  return ['interpolate', ['exponential', 2], ['zoom'], 10, meters * 1024 / perPixelAtZero, 22, meters * 4194304 / perPixelAtZero];
}
const ARROW_FADE_MS = 260;
let arrowTimer = 0;
function fadeArrow(shown, duration) {
  for (const id of ARROW_LAYERS) {
    const name = id === 'vy-arrow-head' ? 'fill-opacity' : 'line-opacity';
    map.setPaintProperty(id, name + '-transition', { duration, delay: 0 });
    map.setPaintProperty(id, name, shown ? (id === 'vy-arrow-casing' || id === 'vy-arrow-edge' ? 0.94 : 1) : 0);
  }
}
function drawArrow(data) {
  const shape = { type: 'FeatureCollection', features: data ? [
    { type: 'Feature', properties: { part: 'shaft' }, geometry: { type: 'LineString', coordinates: roundCorners(data.shaft) } },
    { type: 'Feature', properties: { part: 'head' }, geometry: { type: 'Polygon', coordinates: [[...data.head, data.head[0]]] } },
  ] : [] };
  const shaft = ['==', ['get', 'part'], 'shaft'], head = ['==', ['get', 'part'], 'head'];
  if (!map.getSource('vy-arrow')) {
    map.addSource('vy-arrow', { type: 'geojson', data: shape, maxzoom: LINE_MAXZOOM });
    const before = map.getLayer(FIRST_LABEL) ? FIRST_LABEL : undefined;
    map.addLayer({ id: 'vy-arrow-casing', type: 'line', source: 'vy-arrow', filter: shaft, layout: { 'line-cap': 'butt', 'line-join': 'round' },
      paint: { 'line-color': ARROW_EDGE, 'line-opacity': 0 } }, before);
    map.addLayer({ id: 'vy-arrow-edge', type: 'line', source: 'vy-arrow', filter: head, layout: { 'line-join': 'round' },
      paint: { 'line-color': ARROW_EDGE, 'line-width': 3, 'line-opacity': 0 } }, before);
    map.addLayer({ id: 'vy-arrow-line', type: 'line', source: 'vy-arrow', filter: shaft, layout: { 'line-cap': 'butt', 'line-join': 'round' },
      paint: { 'line-color': '#FFFFFF', 'line-opacity': 0 } }, before);
    map.addLayer({ id: 'vy-arrow-head', type: 'fill', source: 'vy-arrow', filter: head, paint: { 'fill-color': '#FFFFFF', 'fill-antialias': true, 'fill-opacity': 0 } }, before);
  } else {
    map.getSource('vy-arrow').setData(shape);
  }
  if (data) {
    const latitude = data.head[1][1];
    map.setPaintProperty('vy-arrow-casing', 'line-width', metersWide(7.8, latitude));
    map.setPaintProperty('vy-arrow-line', 'line-width', metersWide(5.2, latitude));
  }
}
/** Dönüş geçilince ok bir karede kaybolmaz: söner, yerine sıradaki dönüşünki belirir. */
function applyArrow(data) {
  clearTimeout(arrowTimer);
  const shown = map.getSource('vy-arrow');
  if (!shown && !data) return;
  const fade = suspended || reducedMotion.matches ? 0 : ARROW_FADE_MS;
  if (shown) fadeArrow(false, fade * 0.7);
  arrowTimer = setTimeout(() => {
    drawArrow(data);
    if (data) arrowTimer = setTimeout(() => fadeArrow(true, fade), 40);
  }, shown ? fade * 0.7 : 0);
}
function sourceForLine(previous, points, solid, batch) {
  const existing = previous?.kind === 'line' ? previous.source : undefined;
  if (!points && existing?.solid === solid) return existing;
  const coordinates = points ?? existing?.points;
  if (!coordinates) return undefined;
  const sources = solid ? batch.solid : batch.dashed;
  const shared = sources.get(coordinates);
  if (shared) return shared;
  let source;
  if (existing && existing.solid === solid && (existing.layers.size === 1
    || [...existing.layers].every((name) => batch.coordinatesByLayer.get(name.split('~')[0]) === coordinates))) {
    // Do not overwrite a shared source while an unchanged layer still needs its previous line.
    source = existing;
    if (source.points !== coordinates) {
      source.points = coordinates;
      source.path = undefined;
      map.getSource(source.id).setData(lineData(coordinates));
    }
  } else {
    source = { id: 'vy-line-source-' + (++nextLineSource), points: coordinates, solid, layers: new Set() };
    map.addSource(source.id, { type: 'geojson', data: lineData(coordinates), lineMetrics: solid, tolerance: 0.3, maxzoom: LINE_MAXZOOM });
  }
  sources.set(coordinates, source);
  return source;
}
function upsert(id, layer, batch) {
  const previous = drawn.get(id);
  if (layer.kind === 'pin') {
    const key = JSON.stringify(layer);
    if (previous?.key === key) return;
    const shape = pinShape(layer);
    if (previous?.marker) {
      // Seçili işaretin boyutu değişirken dokunulan DOM öğesini yerinde tut.
      const element = previous.marker.getElement();
      if (previous.shape !== shape) { paintPin(element, layer, false); previous.named = false; rememberName(previous, layer); }
      if (previous.order !== layer.order || previous.tappable !== layer.tappable) pinInteraction(element, layer);
      if (previous.tilt !== layer.artwork?.tilt) pinPitch(element, layer.artwork?.tilt);
      movePin(previous, layer);
      previous.key = key;
      previous.shape = shape;
      previous.order = layer.order;
      previous.tappable = layer.tappable;
      previous.tilt = layer.artwork?.tilt;
      return;
    }
    if (previous) remove(id);
    const element = pinElement(id, layer);
    const { latitude, longitude } = layer.point;
    const marker = new maplibregl.Marker({ element, anchor: 'top-left' }).setLngLat([longitude, latitude]);
    // Sürükleyici görünümde işaretler haritada değil (her karede yüzlerce işaretin konumu yeniden hesaplanmasın).
    if (!immersive) marker.addTo(map);
    const turn = layer.artwork?.rotation;
    const entry = { kind: 'pin', marker, key, shape, point: layer.point, latitude, longitude, turn, shownTurn: turn,
      tilt: layer.artwork?.tilt, glide: Boolean(layer.artwork?.glide), order: layer.order, tappable: layer.tappable,
      frame: null, lastTargetAt: performance.now(), ride: null, rideTurn: null };
    drawn.set(id, entry);
    rememberName(entry, layer);
    if (entry.glide) mapAlignedPins.add(entry);
    entry.ride = rideFor(entry, layer);
    settlePin(entry);
    return;
  }
  const before = map.getLayer(FIRST_LABEL) ? FIRST_LABEL : undefined;
  if (layer.kind === 'tiles') {
    const key = JSON.stringify(layer);
    if (previous?.key === key) return;
    if (previous) remove(id);
    // Patika ve bisiklet karoları dünyayı kapsıyor: Türkiye kutusunun dışı istenmez, kutuda kalan komşu ülkeler
    // Türkiye dışı örtüsünün altında kalır (yakın navigasyonda örtü çizilmez; o ölçekte yalnız sınır boyunda görünürler).
    const from = BASE.layers.findIndex((base) => base.id === 'turkey-mask');
    const cover = BASE.layers.slice(from).find((base) => map.getLayer(base.id));
    map.addSource(id, { type: 'raster', tiles: [layer.url], tileSize: 256, maxzoom: layer.maxZoom || 18, bounds: [25.6, 35.8, 44.85, 42.15] });
    map.addLayer({ id, type: 'raster', source: id, paint: { 'raster-opacity': 0.85, 'raster-fade-duration': 200 } }, cover ? cover.id : before);
    drawn.set(id, { kind: 'tiles', layer: id, key, order: layer.order });
    lineOrderDirty = true;
    return;
  }
  const width = layer.width || 3;
  const color = layer.color || '#1F4FB8';
  const dash = layer.dash?.length ? layer.dash.map((v) => Math.max(0.1, v / Math.max(1, width))) : null;
  const dashKey = JSON.stringify(dash);
  const solid = !dash;
  const route = (layer.order || 0) >= ROUTE_ORDER_MIN && (layer.order || 0) < ROUTE_ORDER_MAX;
  const points = batch.coordinatesByLayer.get(id);
  const swapping = route && navigating && !suspended && !reducedMotion.matches && !revealPending && previous?.kind === 'line' && points && previous.source.points !== points;
  if (swapping) {
    // Eski çizgi haritada kalır, yenisi üstünde belirince erir (startSwap).
    drawn.delete(id);
    interactiveLines.delete(id);
    batch.old.push(previous);
  }
  const kept = swapping ? undefined : previous;
  const source = sourceForLine(kept, points, solid, batch);
  if (!source) return;
  if (kept?.kind === 'line' && kept.source === source) {
    if (kept.color !== color) map.setPaintProperty(kept.layer, 'line-color', color);
    if (kept.width !== width) map.setPaintProperty(kept.layer, 'line-width', lineWidth(width, dash));
    if (kept.dashKey !== dashKey) map.setPaintProperty(kept.layer, 'line-dasharray', dash);
    if (kept.order !== layer.order) lineOrderDirty = true;
    Object.assign(kept, { color, width, order: layer.order, dashKey });
    if (layer.interactive) interactiveLines.add(id); else interactiveLines.delete(id);
    dressLine(kept, layer);
    return;
  }
  if (kept) remove(id);
  const name = swapping ? id + '~' + (++nextLineSource) : id;
  const paint = { 'line-color': color, 'line-width': lineWidth(width, dash), 'line-opacity': swapping ? 0 : 1 };
  if (route) paint['line-opacity-transition'] = { duration: SWAP_MS, delay: 0 };
  if (dash) paint['line-dasharray'] = dash;
  map.addLayer({ id: name, type: 'line', source: source.id, layout: { 'line-cap': solid ? 'round' : 'butt', 'line-join': 'round' }, paint }, before);
  source.layers.add(name);
  if (layer.interactive) interactiveLines.add(id); else interactiveLines.delete(id);
  const entry = { kind: 'line', layer: name, color, width, order: layer.order, dashKey, source, gradient: false };
  drawn.set(id, entry);
  if (swapping) batch.fresh.push(entry);
  dressLine(entry, layer);
  lineOrderDirty = true;
}
/** Kalın navigasyon çizgisi uzak bakışta incelir: yakınlaşırken kalınlık sıçramadan büyür. */
function lineWidth(width, dash) {
  return width < 8 || dash ? width : ['interpolate', ['linear'], ['zoom'], 9, width * 0.58, 13, width * 0.8, 16, width];
}
/** Geride kalan yolun rengi ve trafik parçaları. Parçaların uçları çizgide, uygulamanın bildirdiği orana en yakın yerde aranır. */
function dressLine(entry, layer) {
  const wants = layer.passed || layer.spans?.length;
  if (!wants && !entry.look) { if (entry.gradient && !routeFlow) paintLine(entry); return; }
  const path = pathOf(entry.source);
  const spans = (layer.spans ?? []).map((span) => {
    const [from, to] = [[span.start, span.from], [span.end, span.to]].map(([point, share]) => nearestOn(path, point[0], point[1], share * path.total, 1500).at / path.total);
    return { from, to, color: span.color };
  }).filter((span) => span.to > span.from).sort((a, b) => a.from - b.from);
  entry.look = wants ? { passed: layer.passed, spans } : null;
  if (!routeFlow) paintLine(entry);
}
function pinShape(layer) {
  if (layer.balloon) return 'balloon|' + JSON.stringify(layer.balloon);
  const a = layer.artwork;
  return a ? [a.name, a.size, a.checked ? 1 : 0, a.light, Number.isFinite(a.tilt), layer.glyph, layer.ax, layer.ay, layer.caption, layer.tag].join('|')
    : ['dot', layer.glyph, layer.color, layer.caption, layer.tag].join('|');
}

/* ── Şehir odağı (3 Aralık 2026) ──
 * Geziler'den bir il seçilince: ilin dışındaki kara gri örtüyle kapanır (denizler mavi kalır), il sınırı mor çizgiyle
 * çevrilir, kamera ile sığdırılır ve il çevresinden fazla uzaklaşamaz. data = null odağı kaldırır. */
const BASE_BOUNDS = ${JSON.stringify(MAP_LIMITS.bounds)};
let focusState = null;
function focusColors() {
  return theme === 'night' ? { mask: '#1A1D1A', line: '#9CBDF5', glow: '#4F86E6' } : look && theme === 'day' ? look.focus : { mask: '#DFE4EA', line: '#1F5FC4', glow: '#6FA8F5' };
}
function paintFocus() {
  const c = focusColors();
  if (map.getLayer('focus-mask')) map.setPaintProperty('focus-mask', 'fill-color', c.mask);
  if (map.getLayer('focus-glow')) map.setPaintProperty('focus-glow', 'line-color', c.glow);
  if (map.getLayer('focus-line')) map.setPaintProperty('focus-line', 'line-color', c.line);
}
function applyFocus(data) {
  for (const id of ['focus-line', 'focus-glow', 'focus-mask']) if (map.getLayer(id)) map.removeLayer(id);
  for (const id of ['focus-mask', 'focus-outline']) if (map.getSource(id)) map.removeSource(id);
  focusState = data && data.rings && data.rings.length ? data : null;
  if (!focusState) { lastFit = null; map.setMaxBounds(BASE_BOUNDS); return; }
  const world = [[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]];
  map.addSource('focus-mask', { type: 'geojson', tolerance: 0.3,
    data: { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [world].concat(focusState.rings) } } });
  map.addSource('focus-outline', { type: 'geojson', tolerance: 0.3,
    data: { type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: focusState.rings } } });
  // Örtü suyun altında (denizler ve göller mavi kalsın), sınır çizgisi yer adlarının altında.
  map.addLayer({ id: 'focus-mask', type: 'fill', source: 'focus-mask', paint: { 'fill-color': '#D9D5E0', 'fill-opacity': 0.86, 'fill-antialias': false } },
    map.getLayer('water-over') ? 'water-over' : undefined);
  const before = map.getLayer(FIRST_LABEL) ? FIRST_LABEL : undefined;
  map.addLayer({ id: 'focus-glow', type: 'line', source: 'focus-outline', layout: { 'line-join': 'round' },
    paint: { 'line-color': '#9469F0', 'line-width': 10, 'line-blur': 7, 'line-opacity': 0.35 } }, before);
  map.addLayer({ id: 'focus-line', type: 'line', source: 'focus-outline', layout: { 'line-join': 'round' },
    paint: { 'line-color': '#522AA2', 'line-width': ['interpolate', ['linear'], ['zoom'], 6, 1.6, 12, 2.6], 'line-opacity': 0.9 } }, before);
  paintFocus();
  const [w, s, e, n] = focusState.bounds;
  // Kamera sınırı ekranın tamamından geniş olmalı. Dar sınırda MapLibre kamerayı yakınlaşmaya zorluyor, geniş illerin
  // (Manisa, Konya…) yalnız yarısı görünüyordu (27 Aralık 2026, ölçüldü): il sığınca ekranda kalan alan kadar pay bırak.
  const box = map.getContainer();
  const fitted = map.cameraForBounds([[w, s], [e, n]], { padding: 18, maxZoom: 13, bearing: 0 });
  const worldPx = 512 * Math.pow(2, (fitted ? fitted.zoom : 6.5) - 0.5);
  const spanX = box.clientWidth / worldPx * 360, spanY = box.clientHeight / worldPx * 360 * Math.cos((s + n) / 2 * Math.PI / 180);
  const padX = Math.max(0.35, (e - w) * 0.6, spanX - (e - w) / 2), padY = Math.max(0.3, (n - s) * 0.6, spanY - (n - s) / 2);
  map.setMaxBounds([[w - padX, s - padY], [e + padX, n + padY]]);
  if (focusState.fit !== false) refit(() => map.fitBounds([[w, s], [e, n]], { padding: 18, animate: true, duration: 900, maxZoom: 13, bearing: 0, pitch: 0 }));
}

/* ── Kamera ── */
let initial = true;
let padding = { top: 0, right: 0, bottom: 0, left: 0 };
function zoomOf(data) {
  if (Number.isFinite(data.zoom)) return data.zoom - 1;
  if (Number.isFinite(data.altitude)) return Math.max(2, Math.min(19, Math.log2(35_000_000 / Math.max(50, data.altitude)) - 1));
  return undefined;
}
function suspendDrawing(next) {
  if (suspended === next) return;
  suspended = next;
  document.body.classList.toggle('vy-suspended', suspended);
  if (suspended) {
    cancelLongPress();
    map.stop();
    mapAlignedPins.forEach(settlePin);
    stopRouteFlow();
    finishSwap();
    endWave();
    cancelPrefetch();
    trimTileMemory();
    return;
  }
  if (pendingPadding) {
    const nextPadding = pendingPadding;
    pendingPadding = null;
    map.setPadding(nextPadding);
  }
  // Boyut aynıysa resize çağırma: tuvalin boyutunu yeniden yazmak WebGL çizimini siler, sekmeye dönünce
  // harita bir an boş görünüyordu (16 Aralık 2026).
  const box = map.getContainer(), canvas = map.getCanvas();
  if (Math.round(canvas.clientWidth) !== Math.round(box.clientWidth) || Math.round(canvas.clientHeight) !== Math.round(box.clientHeight)) map.resize();
  else map.triggerRepaint();
  region();
  flushPrefetch();
}
window.veyoraMap = function (command, data) {
  // (isStyleLoaded karolar yüklenirken de false döner; yalnız ilk stilin hazırlanması beklenir.)
  if (command === 'suspend') { suspendDrawing(data); return; }
  if (command === 'prefetch') { wanted = data || []; cancelPrefetch(); flushPrefetch(); return; }
  if (command === 'navigating') { setNavigating(Boolean(data)); return; }
  if (command === 'reveal') { if (data) requestRouteFlow(); else { revealPending = 0; stopRouteFlow(); } return; }
  if (!loaded && command !== 'region' && command !== 'padding') { queue.push([command, data]); return; }
  if (command === 'immersive') { if (data) enterImmersive(data); else exitImmersive(); return; }
  if (command === 'immersiveLight') { if (immersive) applyImmersiveLight(data); return; }
  if (command === 'immersivePause') { if (immersive) immersive.held = Boolean(data); return; }
  if (immersive) {
    // Sürükleyici görünüm kamerayı kendisi sürer; uygulamanın kamera istekleri yok sayılır, boşluk ve tema çıkışta uygulanır.
    if (command === 'camera' || command === 'fit' || command === 'region') return;
    if (command === 'padding') { padding = data; immersive.saved.padding = data; return; }
    if (command === 'theme') { immersive.appTheme = data; return; }
  }
  // Kamera başka bir yere yönlendirildiyse eski sığdırma artık geçerli değil.
  if (command === 'camera' || command === 'region') lastFit = null;
  if (command === 'sync') {
    const animatePins = data.removed.length < 24 && !suspended;
    data.removed.forEach((id) => remove(id, animatePins));
    const batch = { coordinatesByLayer: new Map(), solid: new Map(), dashed: new Map(), fresh: [], old: [] };
    for (const [id, layer] of data.upserts) {
      if (layer.kind === 'line' && layer.geometry !== undefined) batch.coordinatesByLayer.set(id, data.geometry[layer.geometry]);
    }
    data.upserts.sort((a, b) => (a[1].order || 0) - (b[1].order || 0)).forEach(([id, layer]) => upsert(id, layer, batch));
    scheduleNames(60);
    if (lineOrderDirty) { lineOrderDirty = false; orderLines(); }
    if (batch.fresh.length) startSwap(batch.fresh, batch.old);
    seatPath();
    // Akış istendikten sonra rota çizgileri geldiyse akış şimdi başlar (bekleme iptal).
    if (revealPending && performance.now() - revealPending < 1500
      && data.upserts.some(([, layer]) => layer.kind === 'line' && (layer.order || 0) >= ROUTE_ORDER_MIN && (layer.order || 0) < ROUTE_ORDER_MAX)) {
      revealPending = 0;
      clearTimeout(revealTimer);
      startRouteFlow();
    }
  }
  else if (command === 'padding') {
    // setPadding süren kamera animasyonunu kesiyor (MapLibre jumpTo): panel kapanırken "Türkiye"/"Bölge" ya da yer
    // seçimi yarıda kalıyor, kamera yerinde duruyordu (3 Aralık 2026, ölçüldü). Hareket sürerken bitince uygulanır.
    const same = padding && ['top', 'right', 'bottom', 'left'].every((side) => padding[side] === data[side]);
    padding = data;
    // İç boşluk değişirse (navigasyon kapandı, rota paneli büyüdü) sığdırılmış rota ya da il yeni boşlukla yeniden
    // sığdırılır: rota üst kartın ve panelin altına kayıyordu (27 Aralık 2026, ölçüldü). Kullanıcı haritaya dokununca
    // ya da başka bir kamera komutu gelince lastFit silinir, harita bir daha kendiliğinden oynamaz.
    if (!suspended && lastFit && !same) {
      pendingPadding = null;
      map.setPadding(data);
      lastFit();
    } else if (suspended || map.isMoving()) pendingPadding = data; else map.setPadding(data);
  }
  else if (command === 'region') {
    applyRegion(data);
  } else if (command === 'camera') {
    // Navigasyon takibi doğrusal: her GPS noktasında kamera bir sonrakine kadar sabit hızla kayar (araç simgesi de
    // movePin'de aynı süreyle doğrusal kayıyor). Eskiden 650 ms yavaşlayarak gidip duruyordu: araç ile harita ayrı
    // ritimde hareket ettiği için görüntü saniyede bir "atlıyordu" (8 Aralık 2026).
    const options = { duration: Number.isFinite(data.duration) ? data.duration : 650, easing: data.linear ? (t) => t : (t) => t * (2 - t) };
    if (data.center) options.center = [data.center.longitude, data.center.latitude];
    if (Number.isFinite(data.heading)) options.bearing = data.heading;
    if (Number.isFinite(data.pitch)) options.pitch = data.pitch;
    const zoom = zoomOf(data);
    if (zoom !== undefined) options.zoom = zoom;
    // Takip kaymaları birbirinin devamı sayılır: her saniye "hareket bitti/başladı" olayları (bölge hesabı, uygulamaya
    // mesaj, arazi denetimi) çalışmaz; araç durunca bir kez çalışır.
    if (navigating && data.linear) options.easeId = 'takip';
    map.easeTo(options);
  } else if (command === 'fit') {
    if (!data.points.length) return;
    // Bekleyen iç boşluk varsa önce o uygulanır; sığdırma eski boşlukla hesaplanmasın.
    if (pendingPadding && !suspended) { const next = pendingPadding; pendingPadding = null; map.setPadding(next); }
    refit(() => fitPoints(data));
  } else if (command === 'focus') {
    applyFocus(data);
  } else if (command === 'arrow') {
    applyArrow(data);
  } else if (command === 'theme') {
    applyTheme(data);
  } else if (command === 'look') {
    applyLook(data);
  }
};
let lastFit = null;
/** Sığdırır; sonra iç boşluk değişirse (üst kart büyüdü, panel açıldı) aynı sığdırma yinelenir. */
function refit(run) {
  lastFit = run;
  run();
}
map.on('dragstart', () => { lastFit = null; });
for (const name of ['zoomstart', 'rotatestart', 'pitchstart']) map.on(name, (event) => { if (event.originalEvent) lastFit = null; });
function fitPoints(data) {
    const pad = data.padding || {};
    const b = new maplibregl.LngLatBounds();
    data.points.forEach((p) => b.extend([p.longitude, p.latitude]));
    // Haritanın kendi iç boşluğu (üst kart + alt panel, setPadding) fitBounds boşluğuna EKLENİR. İkisi birden ekranı
    // aşınca MapLibre sığdırmayı sessizce yapmıyordu: rota hesaplanınca kamera yerinde kalıyor, rota ekran dışında
    // kalıyordu (2 Aralık, yaya rotası, ölçüldü). Uygulamanın gönderdiği boşluk zaten paneli kapsıyor: farkı al.
    const own = map.getPadding();
    // En az pay: varış iğnesi üst kartın, araç simgesi alt panelin altında yarım kalmasın.
    const least = { top: 40, right: 22, bottom: 34, left: 22 };
    const extra = (side) => Math.max(least[side], (pad[side] || 0) - (own[side] || 0));
    let fit = { top: extra('top'), right: extra('right'), bottom: extra('bottom'), left: extra('left') };
    const box = map.getContainer();
    if (own.top + own.bottom + fit.top + fit.bottom > box.clientHeight - 40 || own.left + own.right + fit.left + fit.right > box.clientWidth - 40) {
      fit = { top: 14, right: 14, bottom: 14, left: 14 };
    }
    map.fitBounds(b, { padding: fit, animate: data.animated !== false, duration: 800, maxZoom: 16.5, bearing: 0, pitch: 0 });
}
const basePaint = new Map(BASE.layers.map((layer) => [layer.id, layer.paint || {}]));
function applyTheme(data) {
  if (data === theme || !PAINT[data]) return;
  endWave();
  if (navigating && theme !== 'day' && data !== 'day') startWave();
  const from = PAINT[theme];
  theme = data;
  repaint(from, PAINT[data]);
}
/** Yeni görünüm: ekranda gündüz teması varsa hemen boyanır, yoksa gündüze dönülünce. */
function applyLook(data) {
  const from = PAINT.day;
  look = data;
  PAINT.day = data ? data.paint : {};
  if (theme === 'day') repaint(from, PAINT.day);
}
/** Aynı katman kimlikleri: yalnız iki temada farklı olan renkler değişir (rota çizgileri ve işaretler yerinde kalır). */
function repaint(from, to) {
  for (const id of new Set([...Object.keys(from), ...Object.keys(to)])) {
    if (!map.getLayer(id)) continue;
    const next = to[id] || {}, base = basePaint.get(id);
    for (const name of new Set([...Object.keys(from[id] || {}), ...Object.keys(next)])) map.setPaintProperty(id, name, name in next ? next[name] : base[name]);
  }
  paintFocus();
  paintShade();
  paintLight();
  document.body.classList.toggle('night', theme === 'night');
  document.body.classList.toggle('drive', theme === 'drive');
}
/** Binalara vuran ışık: açık navigasyon haritasında yumuşaktır, yan duvarlar sert gri çizgilere dönmez. */
const daylight = { anchor: 'viewport', position: [1.15, 210, 30], color: '#FFFFFF', intensity: 0.5 };
function paintLight() {
  try { map.setLight(theme === 'drive' ? { ...daylight, intensity: 0.26 } : daylight); } catch (error) { /* ışık yok */ }
}
/* ── Tema dalgası (28 Aralık 2026) ──
   Navigasyonda açık ↔ koyu geçişi: eski görüntü haritanın üstünde bir kâğıt gibi kalır, yeni renkler altına işlenir ve
   aracın bulunduğu noktadan büyüyen yumuşak kenarlı bir daire kâğıdı siler. Araç ve işaretler hep kâğıdın üstündedir;
   daire araçtan başladığı için sürücünün baktığı yer hiç donmaz. "Hareketi azalt" açıkken renkler doğrudan değişir. */
const WAVE_MS = 640, WAVE_EDGE = 54;
let wave = null;
function endWave() {
  if (!wave) return;
  cancelAnimationFrame(wave.frame);
  wave.sheet.remove();
  wave = null;
}
function waveCenter(width, height) {
  for (const entry of mapAlignedPins) {
    const at = map.project([entry.longitude, entry.latitude]);
    if (at.x > 0 && at.y > 0 && at.x < width && at.y < height) return at;
  }
  return { x: width / 2, y: height / 2 };
}
function startWave() {
  const canvas = map.getCanvas(), width = canvas.clientWidth, height = canvas.clientHeight;
  if (suspended || immersive || reducedMotion.matches || !width || !height) return;
  const sheet = document.createElement('canvas'), ink = sheet.getContext('2d');
  if (!ink) return;
  sheet.width = canvas.width;
  sheet.height = canvas.height;
  sheet.style.cssText = 'position:absolute;left:0;top:0;pointer-events:none;width:' + width + 'px;height:' + height + 'px';
  // Çizim ile kopya aynı görevde olmalı: WebGL görüntüsü görev bitince silinir.
  map.redraw();
  ink.drawImage(canvas, 0, 0);
  ink.globalCompositeOperation = 'destination-out';
  canvas.after(sheet);
  const scale = sheet.width / width, center = waveCenter(width, height);
  const x = center.x * scale, y = center.y * scale, edge = WAVE_EDGE * scale;
  const reach = Math.hypot(Math.max(x, sheet.width - x), Math.max(y, sheet.height - y)) + edge;
  const mine = wave = { sheet, frame: 0 };
  // Yeni renkler kâğıdın altında bekletmeden yerleşir (MapLibre renkleri 300 ms'de karıştırır; yumuşaklığı dalga verir).
  const rules = map.style.stylesheet, usual = rules.transition;
  rules.transition = { duration: 0, delay: 0 };
  let begun = 0;
  const step = (now) => {
    if (wave !== mine) return;
    begun = begun || now;
    const t = Math.min(1, (now - begun) / WAVE_MS), radius = reach * t * t * (3 - 2 * t);
    const hole = ink.createRadialGradient(x, y, Math.max(0, radius - edge), x, y, Math.max(1, radius));
    hole.addColorStop(0, '#000');
    hole.addColorStop(1, '#0000');
    ink.fillStyle = hole;
    ink.fillRect(0, 0, sheet.width, sheet.height);
    if (t < 1) mine.frame = requestAnimationFrame(step); else endWave();
  };
  map.once('render', () => {
    rules.transition = usual;
    if (wave === mine) mine.frame = requestAnimationFrame(step);
  });
}
/* ── SÜRÜKLEYİCİ GÖRÜNÜM (16 Aralık 2026, kullanıcı isteği: "immersive map tarzı") ──
   Kamera eğilir (68°), 3B arazi + binalar, gökyüzü ve güneş ışığı; yer etrafında yavaşça döner. Rotanın üstünden uçma
   28 Aralık 2026'da kaldırıldı (kullanıcı: çok kasıyor): yol boyunca durmadan yeni arazi ve bina karosu yüklüyordu.
   Dokununca durur, parmak kalkınca 2,5 sn sonra kaldığı yerden yumuşakça devam eder. Işık: gündüz, gün batımı, gece.
   Bu sürede uygulamanın kamera istekleri ve harita olayları susar; işaretler haritadan alınır, çıkışta her şey geri gelir. */
const IMMERSIVE_LIGHTS = {
  day: { theme: 'day', tint: '',
    sky: { 'sky-color': '#6FA8E8', 'horizon-color': '#D9E9F6', 'fog-color': '#EEF3F5', 'sky-horizon-blend': 0.6,
      'horizon-fog-blend': 0.55, 'fog-ground-blend': 0.88, 'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 10, 0.7, 16, 0.3] },
    light: { anchor: 'map', position: [1.4, 215, 38], color: '#FFFFFF', intensity: 0.32 } },
  golden: { theme: 'day', tint: 'golden',
    sky: { 'sky-color': '#5A6FBF', 'horizon-color': '#FFB47A', 'fog-color': '#F6CFAA', 'sky-horizon-blend': 0.75,
      'horizon-fog-blend': 0.7, 'fog-ground-blend': 0.82, 'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 1, 10, 0.8, 16, 0.4] },
    light: { anchor: 'map', position: [1.2, 255, 76], color: '#FFC58C', intensity: 0.55 } },
  night: { theme: 'night', tint: 'night',
    sky: { 'sky-color': '#040919', 'horizon-color': '#26315C', 'fog-color': '#121A33', 'sky-horizon-blend': 0.7,
      'horizon-fog-blend': 0.6, 'fog-ground-blend': 0.8, 'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 0.9, 10, 0.6, 16, 0.25] },
    light: { anchor: 'map', position: [1.2, 180, 62], color: '#9AAEFF', intensity: 0.2 } },
};
const IMMERSIVE_PITCH = 68, ORBIT_DEG_PER_S = 3.2, RESUME_MS = 2500, BLEND_MS = 900;
const tint = document.createElement('div');
tint.id = 'vy-tint';
document.body.appendChild(tint);
function immersivePoint(point) {
  const data = { type: 'FeatureCollection', features: point ? [{ type: 'Feature', geometry: { type: 'Point', coordinates: point }, properties: {} }] : [] };
  const source = map.getSource('vy-im-point');
  if (source) { source.setData(data); return; }
  if (!point) return;
  map.addSource('vy-im-point', { type: 'geojson', data });
  map.addLayer({ id: 'vy-im-glow', type: 'circle', source: 'vy-im-point',
    paint: { 'circle-radius': 22, 'circle-color': '#2F7DE1', 'circle-opacity': 0.3, 'circle-blur': 0.9, 'circle-pitch-alignment': 'map' } });
  map.addLayer({ id: 'vy-im-dot', type: 'circle', source: 'vy-im-point',
    paint: { 'circle-radius': 7, 'circle-color': '#FFFFFF', 'circle-stroke-width': 3.5, 'circle-stroke-color': '#1F6FD6', 'circle-pitch-alignment': 'map' } });
}
function setPinsAttached(attached) {
  for (const entry of drawn.values()) {
    if (entry.kind !== 'pin' || !entry.marker) continue;
    if (attached) entry.marker.addTo(map); else entry.marker.remove();
  }
}
function applyImmersiveLight(name) {
  const look = IMMERSIVE_LIGHTS[name] || IMMERSIVE_LIGHTS.day;
  immersive.light = name;
  applyTheme(look.theme);
  try { map.setSky(look.sky); } catch (error) { /* eski motor: gökyüzü yok */ }
  try { map.setLight(look.light); } catch (error) { /* ışık yok */ }
  tint.className = look.tint;
}
function turnBetween(from, to) { return ((to - from + 540) % 360) - 180; }
function cameraNow() {
  const c = map.getCenter();
  return { center: [c.lng, c.lat], zoom: map.getZoom(), bearing: map.getBearing(), pitch: map.getPitch() };
}
function flyImmersive(options) {
  immersive.flying = true;
  map.flyTo(Object.assign({ essential: true, padding: { top: 0, right: 0, bottom: 0, left: 0 } }, options));
}
function enterImmersive(data) {
  if (immersive) cancelAnimationFrame(immersive.frame);
  const saved = immersive ? immersive.saved : Object.assign(cameraNow(), { padding, maxPitch: map.getMaxPitch(),
    sky: map.getSky ? map.getSky() : undefined, light: map.getLight ? map.getLight() : undefined });
  const appTheme = immersive ? immersive.appTheme : theme;
  if (!immersive) {
    cancelLongPress();
    stopRouteFlow();
    map.stop();
    map.setMaxPitch(85);
    map.touchPitch.enable();
    setPinsAttached(false);
    document.body.classList.add('vy-immersive');
  }
  immersive = { saved, appTheme, light: 'day', held: Boolean(data.paused), touching: false, resumeAt: 0,
    flying: false, idle: false, blendFrom: null, blendStart: 0, last: 0, frame: 0 };
  applyImmersiveLight(data.light || 'day');
  map.setPadding({ top: 0, right: 0, bottom: 0, left: 0 });
  syncTerrain();
  immersivePoint(data.center);
  flyImmersive({ center: data.center, zoom: data.zoom || 16, pitch: IMMERSIVE_PITCH, bearing: map.getBearing() - 35, duration: 2600 });
  immersive.frame = requestAnimationFrame(immersiveTick);
}
function exitImmersive() {
  const im = immersive;
  if (!im) return;
  cancelAnimationFrame(im.frame);
  immersive = null;
  map.stop();
  immersivePoint(null);
  // setSky({}) hiçbir şeyi değiştirmez; undefined gökyüzünü stilden kaldırır (stilde gökyüzü yoktu).
  try { map.setSky(im.saved.sky); } catch (error) { /* yok */ }
  // Stilde ışık tanımlı değil: MapLibre'nin varsayılan ışığı açıkça geri verilir.
  try { map.setLight(im.saved.light || { anchor: 'viewport', position: [1.15, 210, 30], color: '#FFFFFF', intensity: 0.5 }); } catch (error) { /* yok */ }
  tint.className = '';
  document.body.classList.remove('vy-immersive');
  applyTheme(im.appTheme);
  map.touchPitch.disable();
  setPinsAttached(true);
  const s = im.saved;
  map.flyTo({ center: s.center, zoom: s.zoom, bearing: s.bearing, pitch: s.pitch, padding: s.padding, duration: 1100, essential: true });
  map.once('moveend', () => { if (!immersive) { map.setMaxPitch(s.maxPitch || 70); syncTerrain(); region(); } });
}
map.on('moveend', () => { if (immersive) immersive.flying = false; });
el.addEventListener('touchstart', () => { if (immersive) { immersive.touching = true; immersive.idle = false; } }, { passive: true });
function releaseTouch(e) {
  if (!immersive || e.touches.length) return;
  immersive.touching = false;
  immersive.resumeAt = performance.now() + RESUME_MS;
}
el.addEventListener('touchend', releaseTouch, { passive: true });
el.addEventListener('touchcancel', releaseTouch, { passive: true });
function immersiveTick(now) {
  const im = immersive;
  if (!im) return;
  im.frame = requestAnimationFrame(immersiveTick);
  const dt = im.last ? Math.min(64, now - im.last) : 16;
  im.last = now;
  if (suspended || im.flying || im.touching || im.held || now < im.resumeAt || map.isMoving() && !im.idle) { im.idle = false; return; }
  if (!im.idle) { im.idle = true; im.blendFrom = cameraNow(); im.blendStart = now; }
  const c = map.getCenter();
  let target = { center: [c.lng, c.lat], zoom: map.getZoom(), bearing: map.getBearing() - ORBIT_DEG_PER_S * dt / 1000, pitch: map.getPitch() };
  // Dokunuştan sonra kamera kaldığı yerden hedefe yumuşakça döner (birden sıçramasın).
  if (im.blendFrom) {
    const k = Math.min(1, (now - im.blendStart) / BLEND_MS), e = k * k * (3 - 2 * k), f = im.blendFrom;
    if (k >= 1) im.blendFrom = null;
    else target = { center: [f.center[0] + (target.center[0] - f.center[0]) * e, f.center[1] + (target.center[1] - f.center[1]) * e],
      zoom: f.zoom + (target.zoom - f.zoom) * e, bearing: f.bearing + turnBetween(f.bearing, target.bearing) * e, pitch: f.pitch + (target.pitch - f.pitch) * e };
  }
  map.jumpTo(target);
}
const queue = [];
let loaded = false;
// Bölgeye git. Sayfanın henüz boyutu yokken (WebView ilk yerleşimi) fitBounds sessizce hiçbir şey yapmıyordu: harita
// Türkiye görünümünde kalıyor, uygulama ise istenen bölgede sanıp orayı tarıyordu (6 Aralık 2026). Boyut gelince uygulanır.
// Kamera hiç kıpırdamadıysa (aynı yer ya da sığdırılamadı) gerçek görünüm yine de bildirilir: iki taraf aynı yeri bilir.
let pendingRegion = null;
function applyRegion(data) {
  const box = map.getContainer();
  if (!box.clientWidth || !box.clientHeight) { pendingRegion = data; return; }
  const x = data.longitudeDelta / 2, y = data.latitudeDelta / 2;
  const bounds = [[data.longitude - x, Math.max(-85, data.latitude - y)], [data.longitude + x, Math.min(85, data.latitude + y)]];
  const before = map.getCenter(), zoom = map.getZoom();
  map.fitBounds(bounds, { animate: !initial && data.animated !== false, duration: 700, maxZoom: 18, padding: 0, bearing: map.getBearing(), pitch: map.getPitch() });
  initial = false;
  const after = map.getCenter();
  if (!map.isMoving() && after.lng === before.lng && after.lat === before.lat && map.getZoom() === zoom) region();
}
map.on('resize', () => {
  if (!pendingRegion) return;
  const next = pendingRegion;
  pendingRegion = null;
  applyRegion(next);
});
let pendingPadding = null;
map.on('moveend', () => {
  if (suspended || !pendingPadding) return;
  const next = pendingPadding;
  pendingPadding = null;
  map.setPadding(next);
});
/* ── Arazi (8 Aralık 2026): dağlara derinlik. Mapterhorn yükseklik karoları (terrarium, 512 px, anahtarsız; ölçüldü:
   Spil Dağı karosu 83 KB, 0,3 sn, en yüksek 1.5 m). Gölgelendirme her zaman açık; 3B arazi kamera eğilince (≥ 12°)
   açılır, düzleşince kapanır (düz bakışta GPU ve veri harcamasın). İşaretler ve rota çizgileri araziye oturur. ── */
// KASMA DÜZELTMESİ (8 Aralık 2026): 3B arazi açıkken MapLibre her işaret için 100 ms'de bir GPU'dan derinlik okuyor
// (Marker._updateOpacity → terrain.depthAtPoint → gl.readPixels, işaret başına 2 kez). Haritada yüzlerce işaret var:
// her karede onlarca senkron GPU beklemesi. Bu yalnız dağın arkasında kalan işareti soldurmak için; kapatıldı.
maplibregl.Marker.prototype._updateOpacity = function () {};
// BOŞA MASKE (25 Aralık 2026): MapLibre her karede, kaynağı değişen her katman için ekrandaki bütün karolara kırpma maskesi
// çiziyor; katman gizli olsa ya da o geçişte hiçbir şey çizmeyecek olsa bile. Navigasyonda 780 çizim çağrısının 412'si
// buydu (ölçüldü; her biri tam ekran). Çizmeyecek katman maske de istemez: saydamsız geçişte yalnız dolgular çizilir.
const painting = Object.getPrototypeOf(map.painter);
const clipTiles = painting._renderTileClippingMasks;
if (clipTiles) painting._renderTileClippingMasks = function (layer, tiles, toTexture) {
  if (layer.isHidden(this.transform.zoom) || (this.renderPass === 'opaque' && layer.type !== 'fill')) return;
  return clipTiles.call(this, layer, tiles, toTexture);
};
// 3B arazi açıkken çizim çözünürlüğü en çok 2x (iPhone 3x'te piksel işi ~%55 azalır; fark gözle seçilmiyor).
const FULL_PIXEL_RATIO = window.devicePixelRatio || 1;
const TERRAIN_PIXEL_RATIO = Math.min(FULL_PIXEL_RATIO, 2);
const DEM_SOURCE = { type: 'raster-dem', tiles: ['https://tiles.mapterhorn.com/{z}/{x}/{y}.webp'], tileSize: 512, encoding: 'terrarium', maxzoom: 12 };
const TERRAIN_PITCH = 12;
let terrainOn = false;
let terrainExaggeration = 0;
// NAVİGASYON KASMASI (10 Aralık 2026): navigasyon kamerası hep eğik (55°) olduğu için 3B arazi sürekli açıktı. Sürüş
// ölçeğinde (z15–17) arazi kabartması gözle zor seçiliyor ama eğik haritayı kaydırınca ufka kadar yükseklik karoları
// yükleniyor ve her karede derinlik çiziliyordu. Navigasyonda arazi kapalı, gölgelendirme açık kalır.
let navigating = false;
// Türkiye dışını örten katmanlar (örtü, örtünün üstünde yeniden çizilen su ve köprüler, sınır çizgileri) yolda hiç
// görünmez ama 21 katman olarak her karede çiziliyor, her yeni karoda yeniden hazırlanıyordu. Navigasyonda yalnız uzak
// bakışta (rota özeti) kalır.
const OVERLAYS = BASE.layers.filter((layer) => /^turkey-(?:mask|glow|line)$|^water-over$|^world-border$|-top$/.test(layer.id));
function setNavigating(on) {
  if (navigating === on) return;
  navigating = on;
  for (const layer of OVERLAYS) {
    if (map.getLayer(layer.id)) map.setLayerZoomRange(layer.id, layer.minzoom ?? 0, on ? Math.min(10, layer.maxzoom ?? 24) : layer.maxzoom ?? 24);
  }
  syncTerrain();
}
// 120 Hz ekranda navigasyon haritası saniyede 120 kez çiziliyordu; kamera zaten sabit hızla kaydığı için 60 yeter.
const renderMap = map._render;
let lastFrameAt = 0;
map._render = function (at) {
  if (navigating && at - lastFrameAt < 10 && at >= lastFrameAt) { this.triggerRepaint(); return this; }
  lastFrameAt = at;
  return renderMap.call(this, at);
};
function shadePaint() {
  return theme === 'night'
    ? { 'hillshade-shadow-color': '#05081499', 'hillshade-highlight-color': '#7C8DB833', 'hillshade-accent-color': '#0A0F2266' }
    : theme === 'drive'
      ? { 'hillshade-shadow-color': '#57534B5C', 'hillshade-highlight-color': '#FFFFFF70', 'hillshade-accent-color': '#6A665E40' }
      : look ? { 'hillshade-shadow-color': look.shade + '5C', 'hillshade-highlight-color': '#FFFFFF70', 'hillshade-accent-color': look.shade + '40' }
      : { 'hillshade-shadow-color': '#3E4C605C', 'hillshade-highlight-color': '#FFFFFF70', 'hillshade-accent-color': '#5A687C40' };
}
// Yükseklik renklendirmesi: arazi örtüsü verisi 7. ölçekten önce yok; uzak bakışta ovalar nane, yaylalar kum beyazı, dağlar
// leylak, zirveler açık görünür. Yakınlaştıkça söner, yerini orman/tarla/çayır renklerine bırakır.
function reliefPaint() {
  const stops = theme === 'night'
    ? [0, '#1F3338', 250, '#22383A', 700, '#2E3A3C', 1300, '#3A3B3E', 2200, '#46434A', 3200, '#5B5D6B']
    : theme === 'drive'
      ? [0, '#E1EFD6', 250, '#E7EFD5', 700, '#EEECD6', 1300, '#EAE1CB', 2200, '#E0D3BC', 3200, '#F7F5F1']
      : look ? [0, 250, 700, 1300, 2200, 3200].flatMap((height, index) => [height, look.relief[index]])
      : [0, '#DCEFE2', 250, '#E3F0E3', 700, '#EEF0E6', 1300, '#EEEBE4', 2200, '#E0DFE0', 3200, '#FAFBFD'];
  return { 'color-relief-color': ['interpolate', ['linear'], ['elevation']].concat(stops),
    'color-relief-opacity': ['interpolate', ['linear'], ['zoom'], 4, 0.95, 7, 0.85, 9, 0.45, 11, 0] };
}
function addTerrain() {
  if (map.getSource('dem')) return;
  map.addSource('dem', DEM_SOURCE);
  try {
    map.addLayer({ id: 'relief', type: 'color-relief', source: 'dem', maxzoom: 11, paint: reliefPaint() },
      map.getLayer('farmland') ? 'farmland' : undefined);
  } catch (error) { /* eski motor: renklendirme yok, gölge yine çizilir */ }
  map.addLayer({ id: 'hillshade', type: 'hillshade', source: 'dem', minzoom: 5,
    paint: Object.assign({ 'hillshade-exaggeration': ['interpolate', ['linear'], ['zoom'], 5, 0.5, 9, 0.42, 13, 0.3, 16, 0.18],
      'hillshade-illumination-anchor': 'viewport' }, shadePaint()) },
  map.getLayer('waterway') ? 'waterway' : undefined);
  syncTerrain();
}
function paintShade() {
  if (map.getLayer('hillshade')) for (const [name, value] of Object.entries(shadePaint())) map.setPaintProperty('hillshade', name, value);
  if (map.getLayer('relief')) for (const [name, value] of Object.entries(reliefPaint())) map.setPaintProperty('relief', name, value);
}
function syncTerrain() {
  if (!map.getSource('dem')) return;
  const want = immersive ? true : !navigating && map.getPitch() >= TERRAIN_PITCH;
  // Yükseklik abartısı: Türkiye dağları geniş ölçekte basık görünüyor, hafif abartı derinliği belirginleştirir.
  const exaggeration = immersive ? 1.55 : 1.4;
  if (want === terrainOn && (!want || exaggeration === terrainExaggeration)) return;
  terrainOn = want;
  terrainExaggeration = want ? exaggeration : 0;
  map.setTerrain(want ? { source: 'dem', exaggeration } : null);
  if (TERRAIN_PIXEL_RATIO !== FULL_PIXEL_RATIO) map.setPixelRatio(want ? TERRAIN_PIXEL_RATIO : FULL_PIXEL_RATIO);
}
map.on('pitchend', syncTerrain);
map.on('moveend', syncTerrain);
// Let the host set the camera and place markers without waiting for remote
// tiles. Expensive terrain sources still wait for the first map load.
function bridgeReady() {
  if (loaded) return;
  loaded = true;
  for (const [command, data] of queue.splice(0)) window.veyoraMap(command, data);
  send({ type: 'ready' });
  region();
}
map.once('style.load', bridgeReady);
map.once('load', () => { bridgeReady(); addTerrain(); });
if (DEBUG) map.on('error', (e) => send({ type: 'log', message: String(e && e.error && e.error.message || e) }));
`.replace(/__[A-Z][A-Z_]*__/g, (key) => (key in assets ? JSON.stringify(assets[key]) : key));
}

const css = `
html,body,#map{margin:0;width:100%;height:100%;background:#F6F3FB;overflow:hidden;-webkit-user-select:none;-webkit-touch-callout:none}
body.drive,body.drive #map{background:#F7F6F3}
body.night,body.night #map{background:#0E1524}
.vy-suspended .vy-pin-outer *{animation-play-state:paused}
#vy-tint{position:fixed;inset:0;pointer-events:none;opacity:0;transition:opacity .6s ease;background:radial-gradient(ellipse at 50% 42%,#0000 52%,#0B0F2A59 100%)}
.vy-immersive #vy-tint{opacity:1}
#vy-tint.golden{background:radial-gradient(ellipse at 50% 42%,#0000 50%,#2A0F0A61 100%),linear-gradient(180deg,#FF9A5A2E 0%,#FFB27A14 45%,#FF7A4A24 100%)}
#vy-tint.night{background:radial-gradient(ellipse at 50% 42%,#0000 45%,#02040FA6 100%)}
.vy-pin-outer{position:absolute;left:0;top:0}
.vy-pin-outer>*{pointer-events:none}
.vy-art,.vy-dot,.vy-me{position:relative;animation:vy-pop .42s cubic-bezier(.2,1.4,.4,1) both}
.vy-leave{animation:vy-out .18s ease-in forwards}
.vy-keep:not(.vy-leave){animation:none}
@keyframes vy-pop{0%{transform:scale(.3) translateY(10px);opacity:0}100%{transform:none;opacity:1}}
@keyframes vy-out{to{transform:scale(.4);opacity:0}}
.vy-art img{display:block;width:100%;height:100%;filter:drop-shadow(0 3px 4px #1B145055)}
.vy-art .vy-light{position:absolute;inset:0;filter:none;pointer-events:none}
.vy-sprite{position:relative}
.vy-turn{transform:var(--vy-turn,none)}
.vy-plane{position:absolute;inset:0;pointer-events:none}
.vy-ground{transform:perspective(${vehicleMarkerProjection.perspective}px) var(--vy-pitch,rotateX(0deg))}
.vy-body{transform:translateY(-${vehicleMarkerProjection.lift}px) perspective(${vehicleMarkerProjection.perspective}px) var(--vy-pitch,rotateX(0deg))}
.vy-shadow{position:absolute;inset:15% 20%;border-radius:50%;background:radial-gradient(ellipse,#0B172D55 0%,#14223F25 50%,#14223F00 76%)}
.vy-art .vy-body img{filter:none}
.vy-check{position:absolute;right:0;top:2px;box-sizing:border-box;width:15px;height:15px;border:1.5px solid #fff;border-radius:50%;background:#5F45BD;color:#fff;text-align:center;font:bold 10px/12px system-ui;font-style:normal}
.vy-dot{width:26px;height:26px;box-sizing:border-box;display:flex;align-items:center;justify-content:center;border:2.5px solid #fff;border-radius:50%;background:#EE7623;color:#fff;font:700 12px system-ui;box-shadow:0 3px 8px #1B145055}
.vy-road-camera{background:#D62D20}.vy-road-crossing{background:#fff;border-color:#D62D20}
.vy-signal{position:relative;width:14px;height:40px;display:flex;flex-direction:column;align-items:center;transform-origin:50% 92%;animation:vy-pop .42s cubic-bezier(.2,1.4,.4,1) both}
.vy-sig-head{box-sizing:border-box;width:14px;height:26px;padding:3px 0;display:flex;flex-direction:column;align-items:center;justify-content:space-between;border-radius:4px;background:#1B1F27;border:1.5px solid #fff;box-shadow:0 2px 5px #0006}
.vy-sig-head i{width:6px;height:6px;border-radius:50%}
.vy-sig-head i:nth-child(1){background:#FF4D4D}.vy-sig-head i:nth-child(2){background:#FFC23D}.vy-sig-head i:nth-child(3){background:#38D27A}
.vy-sig-pole{width:2px;height:9px;background:#1B1F27;box-shadow:0 0 0 1px #fff}
.vy-sig-base{width:6px;height:6px;margin-top:-1px;border-radius:50%;background:#1B1F27;border:1.5px solid #fff;box-shadow:0 1px 3px #0007}
.vy-name{position:absolute;left:50%;top:100%;margin-top:-1px;width:max-content;max-width:112px;transform:translateX(-50%);opacity:0;transition:opacity .2s;
  font:600 11.5px/14px system-ui;color:#271C45;text-align:center;text-shadow:0 0 2px #fff,0 0 3px #fff,0 0 4px #fff,0 1px 3px #fff}
.vy-name.on{opacity:1}
.vy-far .vy-name.on:not(.vy-name-ad){opacity:0}
.vy-far [style*="z-index: 110"] .vy-name.on{opacity:1}
.night .vy-name{color:#F4F6FB;text-shadow:0 0 2px #0B111E,0 0 3px #0B111E,0 0 4px #0B111E,0 1px 3px #0B111E}
.vy-bal{--vy-bal:#FFFFFF;position:absolute;box-sizing:border-box;width:max-content;max-width:176px;padding:7px 12px 8px;border-radius:14px;background:var(--vy-bal);color:#1F5FD0;
  font:500 14.5px/18px system-ui;filter:drop-shadow(0 3px 7px #0B172D47);opacity:0;transition:opacity .18s}
.vy-bal b{display:block;font-weight:700;font-size:16.5px;line-height:20px;white-space:nowrap}
.vy-bal span{display:block;opacity:.86}
.vy-bal.on{--vy-bal:#1F6FEB;color:#fff}
.night .vy-bal:not(.on){--vy-bal:#2B313C;color:#8FBBFF}
.vy-bal:before{content:'';position:absolute;width:26px;height:22px;background:var(--vy-bal)}
.vy-bal.ne,.vy-bal.nw,.vy-bal.se,.vy-bal.sw{opacity:1}
.vy-bal.ne{left:13px;bottom:13px;border-bottom-left-radius:5px}.vy-bal.ne:before{left:-11px;bottom:-11px;clip-path:polygon(0 100%,42% 0,100% 50%)}
.vy-bal.nw{right:13px;bottom:13px;border-bottom-right-radius:5px}.vy-bal.nw:before{right:-11px;bottom:-11px;clip-path:polygon(100% 100%,58% 0,0 50%)}
.vy-bal.se{left:13px;top:13px;border-top-left-radius:5px}.vy-bal.se:before{left:-11px;top:-11px;clip-path:polygon(0 0,42% 100%,100% 50%)}
.vy-bal.sw{right:13px;top:13px;border-top-right-radius:5px}.vy-bal.sw:before{right:-11px;top:-11px;clip-path:polygon(100% 0,58% 100%,0 50%)}
.vy-name-ad{color:#A8420A;font-weight:800}
.night .vy-name-ad{color:#FFC08F}
.vy-name-ad em{display:block;width:max-content;margin:2px auto 0;padding:0 5px;border-radius:6px;background:#C2500F;color:#fff;font:700 9px/13px system-ui;text-shadow:none}
.vy-ad{position:relative;box-sizing:border-box;width:38px;height:38px;display:flex;align-items:center;justify-content:center;border-radius:12px;border:2.5px solid #fff;
  background:linear-gradient(160deg,#F58A3C,#D9560F);box-shadow:0 4px 10px #3A170266;transform-origin:50% 100%;animation:vy-pop .42s cubic-bezier(.2,1.4,.4,1) both}
.vy-ad:after{content:'';position:absolute;left:50%;bottom:-8px;width:10px;height:10px;margin-left:-5px;background:#D9560F;border:solid #fff;border-width:0 2.5px 2.5px 0;transform:rotate(45deg);clip-path:polygon(100% 0,100% 100%,0 100%)}
.vy-me{width:22px;height:22px}
.vy-me b{position:absolute;inset:3px;border-radius:50%;background:#2F6BFF;border:3px solid #fff;box-shadow:0 2px 6px #0B1A4A66}
.vy-me i{position:absolute;inset:-14px;border-radius:50%;background:#2F6BFF33;animation:vy-pulse 2.2s ease-out infinite}
@keyframes vy-pulse{0%{transform:scale(.35);opacity:.9}100%{transform:scale(1.25);opacity:0}}
`;

type StartRegion = { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number };

let basePage: string | undefined;
export function prepareMapPage() {
  if (basePage) return basePage;
  const { maplibreScript, maplibreStyle } = require('../../vendor/maplibre') as typeof import('../../vendor/maplibre');
  basePage = '<meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">'
      + '<style>' + maplibreStyle + css + '</style><body class="day"><div id="map" aria-label="Orvian haritası"></div>'
      + '<script>' + patchMapEngine(maplibreScript) + '</script><script>' + script() + '</script></body></html>';
  return basePage;
}

// Only numeric coordinates cross into the inline script. Subsequent camera
// changes go through the bridge and never replace the mounted page.
export function veyoraMapSource({ latitude, longitude, latitudeDelta, longitudeDelta }: StartRegion) {
  const x = longitudeDelta / 2, y = latitudeDelta / 2;
  const valid = [latitude, longitude, x, y].every(Number.isFinite)
    && Math.abs(latitude) <= 85 && Math.abs(longitude) <= 180 && x > 0 && x <= 180 && y > 0 && y <= 90;
  const bounds = valid ? [[longitude - x, Math.max(-85, latitude - y)], [longitude + x, Math.min(85, latitude + y)]] : null;
  return { html: '<!doctype html><html lang="tr"><script>window.orvianBounds='
    + JSON.stringify(bounds) + '</script>' + prepareMapPage() };
}
