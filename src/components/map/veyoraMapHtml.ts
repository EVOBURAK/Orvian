import { cartoonMapImages } from '../../data/cartoonMapImages';
import { vehicleMarkerProjection } from '../../data/vehicleSprites';
import { webVehicleImages } from '../../data/webVehicleImages';
import { patchMapEngine } from './mapEnginePatch';
import { FIRST_LABEL_LAYER, MAP_LIMITS, turkeyMask, turkeyOutline, turkeyWithin, veyoraStyle } from './veyoraStyle';

/*
 * VEYORA HARİTA SAYFASI — MapLibre GL JS, WebView içinde (Expo Go'da da çalışır; native SDK gerekmez).
 * React Native tarafı (OpenMapSurface, engine="veyora") ile aynı mesaj sözleşmesi:
 *   RN → harita: window.veyoraMap(komut, veri)
 *     sync {removed, upserts, geometry} · region {lat, lon, deltalar} · camera {center, heading, pitch, zoom, duration}
 *     fit {points, padding, animated} · padding {top, right, bottom, left} · theme 'day'|'night'
 *     focus {rings, bounds, fit?} | null (şehir odağı: ilin dışı gri, kamera ille sınırlı)
 *     prefetch [[z, x, y], …] · suspend boolean (harita görünmüyorken çizim ve önden indirmeyi durdurur)
 *   harita → RN: ready · region {region, heading, pitch, zoom} · drag · click · contextmenu (uzun bas) · press {id}
 *
 * Animasyonlar: işaretler yaylanarak belirir/kaybolur; ana rota çizgisi baştan sona "çizilerek" gelir; kamera
 * geçişleri yumuşak eğrili; kendi konumun nabız atan halka.
 */
function script() {
  const assets: Record<string, unknown> = {
    __DAY__: veyoraStyle('day', true), __NIGHT__: veyoraStyle('night', true),
    __GEO_MASK__: turkeyMask(), __GEO_WITHIN__: turkeyWithin(), __GEO_OUTLINE__: turkeyOutline(),
    __ART__: { ...cartoonMapImages, ...webVehicleImages },
  };
  return `
// Sürükleyici görünümde harita olayları uygulamaya gitmez (kamera her karede oynuyor; dokunuş kartları kapatmasın).
const QUIET_WHILE_IMMERSIVE = new Set(['region', 'drag', 'click', 'press', 'contextmenu']);
const send = (data) => {
  if (immersive && QUIET_WHILE_IMMERSIVE.has(data.type)) return;
  window.ReactNativeWebView.postMessage(JSON.stringify(data));
};
const DEBUG = ${typeof __DEV__ !== 'undefined' && __DEV__};
const STYLES = { day: __DAY__, night: __NIGHT__ };
// Türkiye sınırı bir kez gömülür; iki temanın yer tutucuları burada doldurulur.
const TR = { mask: __GEO_MASK__, outline: __GEO_OUTLINE__, within: __GEO_WITHIN__ };
for (const style of [STYLES.day, STYLES.night]) {
  style.sources['turkey-mask'].data = TR.mask;
  style.sources['turkey-outline'].data = TR.outline;
  for (const layer of style.layers) {
    if (Array.isArray(layer.filter)) layer.filter = layer.filter.map((part) => Array.isArray(part) && part[0] === 'within' ? ['within', TR.within] : part);
    if (Array.isArray(layer.filter) && layer.filter[0] === 'within') layer.filter = ['within', TR.within];
  }
}
const FIRST_LABEL = ${JSON.stringify(FIRST_LABEL_LAYER)};
const artwork = __ART__;
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
let theme = 'day';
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
  container: 'map', style: STYLES.day, attributionControl: false,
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
function paintPin(outer, layer, animate) {
  const glyph = document.createElement('div');
  const art = layer.artwork;
  const source = art && artwork[art.name];
  if (layer.glyph === 'signal') {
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
}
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

const mapAlignedPins = new Set();
map.on('rotate', () => mapAlignedPins.forEach(renderPinTurn));
function shortestTurn(delta) { return ((delta % 360 + 540) % 360) - 180; }
function settlePin(entry) {
  if (entry.frame !== null) cancelAnimationFrame(entry.frame);
  entry.frame = null;
  const { latitude, longitude } = entry.point;
  if (entry.latitude !== latitude || entry.longitude !== longitude) entry.marker.setLngLat([longitude, latitude]);
  entry.latitude = latitude;
  entry.longitude = longitude;
  entry.shownTurn = entry.turn;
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
  const dLat = latitude - fromLatitude, dLng = shortestTurn(longitude - fromLongitude);
  const distance = Math.hypot(dLat, dLng * Math.cos(fromLatitude * Math.PI / 180)) * 111_320;
  if (suspended || !glide || !wasGliding || reducedMotion.matches || distance > 400 || !Number.isFinite(fromTurn) || !Number.isFinite(turn)) {
    settlePin(entry);
    return;
  }
  const dTurn = shortestTurn(turn - fromTurn);
  let lastPaint = started;
  const step = (now) => {
    const fraction = (now - started) / duration;
    if (fraction >= 1 || reducedMotion.matches) {
      settlePin(entry);
      return;
    }
    // Kamera da kayarken araç her karede yerini alır (30 fps'te kalınca harita üstünde titriyordu).
    if (map.isMoving() || now - lastPaint >= 32) {
      lastPaint = now;
      if (dLat || dLng) {
        entry.latitude = fromLatitude + dLat * fraction;
        entry.longitude = fromLongitude + dLng * fraction;
        entry.marker.setLngLat([entry.longitude, entry.latitude]);
      }
      if (dTurn) {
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
/* YUMUŞAK KÖŞELER (10 Aralık 2026): OSM yol geometrisinde kavşak tek düğüm; rota orada keskin bir açıyla kırılıyordu.
   Yalnız çizim için: ≥ 25° dönüşlerde köşe, iki yanda en çok 12 m (kenarın yarısını geçmeden) kesilip ikinci derece
   eğriyle dolanılır (aracın gerçekten izlediği yol gibi). Sapma 90° dönüşte ~3,5 m; navigasyon hesapları tam
   geometriyle yapılır. U dönüşü (> 165°) olduğu gibi kalır. */
const CORNER_M = 12, CORNER_MIN = 25 * Math.PI / 180, CORNER_MAX = 165 * Math.PI / 180;
function roundCorners(points) {
  if (!points || points.length < 3) return points;
  const mx = 111320 * Math.cos(points[0][1] * Math.PI / 180), my = 110540;
  const out = [points[0]];
  for (let i = 1; i < points.length - 1; i++) {
    const a = points[i - 1], b = points[i], c = points[i + 1];
    const ax = (b[0] - a[0]) * mx, ay = (b[1] - a[1]) * my, cx = (c[0] - b[0]) * mx, cy = (c[1] - b[1]) * my;
    const la = Math.hypot(ax, ay), lc = Math.hypot(cx, cy);
    const t = Math.min(CORNER_M, la / 2, lc / 2);
    if (t < 2) { out.push(b); continue; }
    const turn = Math.acos(Math.max(-1, Math.min(1, (ax * cx + ay * cy) / (la * lc))));
    if (turn < CORNER_MIN || turn > CORNER_MAX) { out.push(b); continue; }
    const p0x = b[0] - ax / la * t / mx, p0y = b[1] - ay / la * t / my;
    const p2x = b[0] + cx / lc * t / mx, p2y = b[1] + cy / lc * t / my;
    const steps = turn > 1.2 ? 8 : 5;
    for (let k = 0; k <= steps; k++) {
      const u = k / steps, v = 1 - u;
      out.push([v * v * p0x + 2 * v * u * b[0] + u * u * p2x, v * v * p0y + 2 * v * u * b[1] + u * u * p2y]);
    }
  }
  out.push(points[points.length - 1]);
  return out;
}
/* Akan rota boyası. Basamaklı ('step') geçişte MapLibre her karo için ekran kartının izin verdiği en büyük dokuyu (4096+)
   her adımda yeniden hesaplıyor; doğrusal geçişte 256 nokta yeter, uç da yumuşak görünür. */
function flowPaint(color, progress) {
  const end = Math.max(0.0001, Math.min(0.995, progress));
  return ['interpolate', ['linear'], ['line-progress'], 0, color, end, color, end + 0.004, 'rgba(0,0,0,0)'];
}
const lineReveals = new Map();
function finishReveal(id, complete) {
  const task = lineReveals.get(id);
  if (!task) return;
  lineReveals.delete(id);
  cancelAnimationFrame(task.frame);
  if (complete && map.getLayer(id)) {
    map.setPaintProperty(id, 'line-gradient', null);
    map.setPaintProperty(id, 'line-color', task.color);
  }
}
function reveal(id, color) {
  // Ana rota baştan sona çizilerek gelir (≈700 ms).
  if (suspended || reducedMotion.matches) return;
  const start = performance.now();
  let lastPaint = 0;
  const task = { color, frame: 0 };
  const step = (now) => {
    if (!map.getLayer(id)) { finishReveal(id, false); return; }
    const t = Math.min(1, (now - start) / 700);
    if (suspended || t >= 1) { finishReveal(id, true); return; }
    if (now - lastPaint >= 32) {
      lastPaint = now;
      const eased = 1 - Math.pow(1 - t, 3);
      map.setPaintProperty(id, 'line-gradient', flowPaint(color, eased));
    }
    task.frame = requestAnimationFrame(step);
  };
  lineReveals.set(id, task);
  task.frame = requestAnimationFrame(step);
}

/* ROTA AKIŞI (16 Aralık 2026, kullanıcı isteği): rota hesaplanınca ve navigasyon başlayınca rota çizgisi başlangıçtan
   varışa doğru akarak çizilir, önünde parlak bir uç gider. Uygulama 'reveal' komutuyla ister (rota kimliği değişince).
   Düz çizgiler line-gradient ile (kaynakta lineMetrics), kesikli yaya/patika çizgisi kaynak verisi kırpılarak; kısa
   trafik parçaları akış bitince belirir. Hareketi azalt açıkken ve harita askıdayken akış yok. */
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
    if (!map.getLayer(item.id)) continue;
    if (item.mode === 'gradient') {
      map.setPaintProperty(item.id, 'line-gradient', null);
      map.setPaintProperty(item.id, 'line-color', drawn.get(item.id)?.color || item.color);
    } else if (item.mode === 'slice') {
      const source = map.getSource(item.source.id);
      if (source && item.source.points) source.setData(lineData(item.source.points));
    } else map.setPaintProperty(item.id, 'line-opacity', 1);
  }
  hideFlowHead();
}
function startRouteFlow() {
  stopRouteFlow();
  if (suspended || reducedMotion.matches) return;
  const items = [];
  const sliced = new Set();
  let lead = null;
  for (const [id, entry] of drawn.entries()) {
    const order = entry.order || 0;
    if (entry.kind !== 'line' || order < ROUTE_ORDER_MIN || order >= ROUTE_ORDER_MAX || !map.getLayer(id)) continue;
    const source = entry.source;
    if (!source || !source.points || source.points.length < 2) continue;
    if (order > 7.1) { map.setPaintProperty(id, 'line-opacity', 0); items.push({ id, mode: 'hide' }); continue; }
    if (source.solid) items.push({ id, mode: 'gradient', color: entry.color });
    else if (!sliced.has(source.id)) { sliced.add(source.id); items.push({ id, mode: 'slice', source }); }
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
        if (!map.getLayer(item.id)) continue;
        if (item.mode === 'gradient') {
          map.setPaintProperty(item.id, 'line-gradient', flowPaint(drawn.get(item.id)?.color || item.color, progress));
        } else if (item.mode === 'slice') {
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
    finishReveal(id, false);
    interactiveLines.delete(id);
    if (map.getLayer(id)) map.removeLayer(id);
    if (entry.source) {
      entry.source.layers.delete(id);
      if (!entry.source.layers.size && map.getSource(entry.source.id)) map.removeSource(entry.source.id);
    } else if (map.getSource(id)) map.removeSource(id);
  }
}
function orderLines() {
  const lines = [...drawn.entries()].filter(([, e]) => e.kind !== 'pin').sort((a, b) => (a[1].order || 0) - (b[1].order || 0));
  const before = map.getLayer(FIRST_LABEL) ? FIRST_LABEL : undefined;
  for (const [id] of lines) if (map.getLayer(id)) map.moveLayer(id, before);
  for (const id of ARROW_LAYERS) if (map.getLayer(id)) map.moveLayer(id, before);
}
/* Dönüş oku (15 Aralık 2026): gövde rotanın geometrisi, ok başı yere yatık üçgen. Genişlikler metre cinsinden
   (zoom'la birlikte ölçeklenir), böylece gövde ile ok başı her ölçekte aynı oranda kalır. */
const ARROW_LAYERS = ['vy-arrow-casing', 'vy-arrow-edge', 'vy-arrow-line', 'vy-arrow-head'];
function metersWide(meters, latitude) {
  const perPixelAtZero = 156543.03 * Math.cos(latitude * Math.PI / 180);
  return ['interpolate', ['exponential', 2], ['zoom'], 10, meters * 1024 / perPixelAtZero, 22, meters * 4194304 / perPixelAtZero];
}
function applyArrow(data) {
  const shape = { type: 'FeatureCollection', features: data ? [
    { type: 'Feature', properties: { part: 'shaft' }, geometry: { type: 'LineString', coordinates: roundCorners(data.shaft) } },
    { type: 'Feature', properties: { part: 'head' }, geometry: { type: 'Polygon', coordinates: [[...data.head, data.head[0]]] } },
  ] : [] };
  const shaft = ['==', ['get', 'part'], 'shaft'], head = ['==', ['get', 'part'], 'head'];
  if (!map.getSource('vy-arrow')) {
    if (!data) return;
    map.addSource('vy-arrow', { type: 'geojson', data: shape, maxzoom: LINE_MAXZOOM });
    const before = map.getLayer(FIRST_LABEL) ? FIRST_LABEL : undefined;
    map.addLayer({ id: 'vy-arrow-casing', type: 'line', source: 'vy-arrow', filter: shaft, layout: { 'line-cap': 'butt', 'line-join': 'round' },
      paint: { 'line-color': '#0B3B27', 'line-opacity': 0.92 } }, before);
    map.addLayer({ id: 'vy-arrow-edge', type: 'line', source: 'vy-arrow', filter: head, layout: { 'line-join': 'round' },
      paint: { 'line-color': '#0B3B27', 'line-width': 3, 'line-opacity': 0.92 } }, before);
    map.addLayer({ id: 'vy-arrow-line', type: 'line', source: 'vy-arrow', filter: shaft, layout: { 'line-cap': 'butt', 'line-join': 'round' },
      paint: { 'line-color': '#FFFFFF' } }, before);
    map.addLayer({ id: 'vy-arrow-head', type: 'fill', source: 'vy-arrow', filter: head, paint: { 'fill-color': '#FFFFFF', 'fill-antialias': true } }, before);
  } else {
    map.getSource('vy-arrow').setData(shape);
  }
  if (data) {
    const latitude = data.head[1][1];
    map.setPaintProperty('vy-arrow-casing', 'line-width', metersWide(7.8, latitude));
    map.setPaintProperty('vy-arrow-line', 'line-width', metersWide(5.2, latitude));
  }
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
    || [...existing.layers].every((id) => batch.coordinatesByLayer.get(id) === coordinates))) {
    // Do not overwrite a shared source while an unchanged layer still needs its previous line.
    source = existing;
    if (source.points !== coordinates) {
      source.points = coordinates;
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
      if (previous.shape !== shape) paintPin(element, layer, false);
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
      frame: null, lastTargetAt: performance.now() };
    drawn.set(id, entry);
    if (entry.glide) mapAlignedPins.add(entry);
    renderPinTurn(entry);
    return;
  }
  const before = map.getLayer(FIRST_LABEL) ? FIRST_LABEL : undefined;
  if (layer.kind === 'tiles') {
    const key = JSON.stringify(layer);
    if (previous?.key === key) return;
    if (previous) remove(id);
    map.addSource(id, { type: 'raster', tiles: [layer.url], tileSize: 256, maxzoom: layer.maxZoom || 18 });
    map.addLayer({ id, type: 'raster', source: id, paint: { 'raster-opacity': 0.85, 'raster-fade-duration': 200 } }, before);
    drawn.set(id, { kind: 'tiles', key, order: layer.order });
    lineOrderDirty = true;
    return;
  }
  const width = layer.width || 3;
  const color = layer.color || '#1F4FB8';
  const dash = layer.dash?.length ? layer.dash.map((v) => Math.max(0.1, v / Math.max(1, width))) : null;
  const dashKey = JSON.stringify(dash);
  const solid = !dash;
  const source = sourceForLine(previous, batch.coordinatesByLayer.get(id), solid, batch);
  if (!source) return;
  if (previous?.kind === 'line' && previous.source === source) {
    if (previous.color !== color) {
      finishReveal(id, true);
      map.setPaintProperty(id, 'line-color', color);
    }
    if (previous.width !== width) map.setPaintProperty(id, 'line-width', width);
    if (previous.dashKey !== dashKey) map.setPaintProperty(id, 'line-dasharray', dash);
    if (previous.order !== layer.order) lineOrderDirty = true;
    Object.assign(previous, { color, width, order: layer.order, dashKey });
    if (layer.interactive) interactiveLines.add(id); else interactiveLines.delete(id);
    return;
  }
  if (previous) remove(id);
  const paint = { 'line-color': color, 'line-width': width, 'line-opacity': 1 };
  if (dash) paint['line-dasharray'] = dash;
  map.addLayer({ id, type: 'line', source: source.id, layout: { 'line-cap': solid ? 'round' : 'butt', 'line-join': 'round' }, paint }, before);
  source.layers.add(id);
  if (layer.interactive) interactiveLines.add(id); else interactiveLines.delete(id);
  drawn.set(id, { kind: 'line', color, width, order: layer.order, dashKey, source });
  // Büyük, kalın ana rota çizgisi ilk kez eklenince çizilerek belirir.
  if (!previous && solid && (layer.order || 0) >= 7 && source.points.length > 2 && !revealPending && !routeFlow) reveal(id, paint['line-color']);
  lineOrderDirty = true;
}
function pinShape(layer) {
  const a = layer.artwork;
  return a ? [a.name, a.size, a.checked ? 1 : 0, a.light, Number.isFinite(a.tilt), layer.glyph, layer.ax, layer.ay].join('|')
    : 'dot|' + layer.glyph + '|' + layer.color;
}

/* ── Şehir odağı (3 Aralık 2026) ──
 * Geziler'den bir il seçilince: ilin dışındaki kara gri örtüyle kapanır (denizler mavi kalır), il sınırı mor çizgiyle
 * çevrilir, kamera ile sığdırılır ve il çevresinden fazla uzaklaşamaz. data = null odağı kaldırır. */
const BASE_BOUNDS = ${JSON.stringify(MAP_LIMITS.bounds)};
let focusState = null;
function focusColors() {
  return theme === 'night' ? { mask: '#1A1D1A', line: '#B79BFF', glow: '#9469F0' } : { mask: '#E3E2DF', line: '#5B3CC4', glow: '#A08CF5' };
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
  if (!focusState) { map.setMaxBounds(BASE_BOUNDS); return; }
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
  const padX = Math.max(0.35, (e - w) * 0.6), padY = Math.max(0.3, (n - s) * 0.6);
  map.setMaxBounds([[w - padX, s - padY], [e + padX, n + padY]]);
  if (focusState.fit !== false) {
    map.fitBounds([[w, s], [e, n]], { padding: 18, animate: true, duration: 900, maxZoom: 13, bearing: 0, pitch: 0 });
  }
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
    lineReveals.forEach((_, id) => finishReveal(id, true));
    stopRouteFlow();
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
  if (command === 'immersiveReplay') { if (immersive) replayImmersive(); return; }
  if (immersive) {
    // Sürükleyici görünüm kamerayı kendisi sürer; uygulamanın kamera istekleri yok sayılır, boşluk ve tema çıkışta uygulanır.
    if (command === 'camera' || command === 'fit' || command === 'region') return;
    if (command === 'padding') { padding = data; immersive.saved.padding = data; return; }
    if (command === 'theme') { immersive.appTheme = data; return; }
  }
  if (command === 'sync') {
    const animatePins = data.removed.length < 24 && !suspended;
    data.removed.forEach((id) => remove(id, animatePins));
    const batch = { coordinatesByLayer: new Map(), solid: new Map(), dashed: new Map() };
    for (const [id, layer] of data.upserts) {
      if (layer.kind === 'line' && layer.geometry !== undefined) batch.coordinatesByLayer.set(id, data.geometry[layer.geometry]);
    }
    data.upserts.sort((a, b) => (a[1].order || 0) - (b[1].order || 0)).forEach(([id, layer]) => upsert(id, layer, batch));
    if (lineOrderDirty) { lineOrderDirty = false; orderLines(); }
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
    padding = data;
    if (suspended || map.isMoving()) pendingPadding = data; else map.setPadding(data);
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
    const pad = data.padding || {};
    if (!data.points.length) return;
    const b = new maplibregl.LngLatBounds();
    data.points.forEach((p) => b.extend([p.longitude, p.latitude]));
    // Haritanın kendi iç boşluğu (üst kart + alt panel, setPadding) fitBounds boşluğuna EKLENİR. İkisi birden ekranı
    // aşınca MapLibre sığdırmayı sessizce yapmıyordu: rota hesaplanınca kamera yerinde kalıyor, rota ekran dışında
    // kalıyordu (2 Aralık, yaya rotası, ölçüldü). Uygulamanın gönderdiği boşluk zaten paneli kapsıyor: farkı al.
    const own = map.getPadding();
    const extra = (side) => Math.max(14, (pad[side] || 0) - (own[side] || 0));
    let fit = { top: extra('top'), right: extra('right'), bottom: extra('bottom'), left: extra('left') };
    const box = map.getContainer();
    if (own.top + own.bottom + fit.top + fit.bottom > box.clientHeight - 40 || own.left + own.right + fit.left + fit.right > box.clientWidth - 40) {
      fit = { top: 14, right: 14, bottom: 14, left: 14 };
    }
    map.fitBounds(b, { padding: fit, animate: data.animated !== false, duration: 800, maxZoom: 16.5, bearing: 0, pitch: 0 });
  } else if (command === 'focus') {
    applyFocus(data);
  } else if (command === 'arrow') {
    applyArrow(data);
  } else if (command === 'theme') {
    applyTheme(data);
  }
};
function applyTheme(data) {
    if (data === theme) return;
    theme = data;
    // Aynı katman kimlikleri: yalnız renkler değişir (rota çizgileri ve işaretler yerinde kalır).
    for (const layer of STYLES[data].layers) {
      if (!map.getLayer(layer.id)) continue;
      for (const [name, value] of Object.entries(layer.paint || {})) map.setPaintProperty(layer.id, name, value);
    }
    paintFocus();
    paintShade();
    document.body.classList.toggle('night', data === 'night');
}
/* ── SÜRÜKLEYİCİ GÖRÜNÜM (16 Aralık 2026, kullanıcı isteği: "immersive map tarzı") ──
   Yer: kamera eğilir (68°), 3B arazi + binalar, gökyüzü ve güneş ışığı; yer etrafında yavaşça döner.
   Rota: kamera rotanın üstünden başlangıçtan varışa uçar (yol yönüne bakar), sonunda varışın etrafında döner.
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
const IMMERSIVE_PITCH = 68, ROUTE_PITCH = 64, ORBIT_DEG_PER_S = 3.2, RESUME_MS = 2500, BLEND_MS = 900;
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
    paint: { 'circle-radius': 22, 'circle-color': '#7B5CF0', 'circle-opacity': 0.3, 'circle-blur': 0.9, 'circle-pitch-alignment': 'map' } });
  map.addLayer({ id: 'vy-im-dot', type: 'circle', source: 'vy-im-point',
    paint: { 'circle-radius': 7, 'circle-color': '#FFFFFF', 'circle-stroke-width': 3.5, 'circle-stroke-color': '#6A4CE0', 'circle-pitch-alignment': 'map' } });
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
function bearingOf(a, b) {
  const mx = Math.cos(a[1] * Math.PI / 180);
  return Math.atan2((b[0] - a[0]) * mx, b[1] - a[1]) * 180 / Math.PI;
}
function turnBetween(from, to) { return ((to - from + 540) % 360) - 180; }
function cameraNow() {
  const c = map.getCenter();
  return { center: [c.lng, c.lat], zoom: map.getZoom(), bearing: map.getBearing(), pitch: map.getPitch() };
}
function routeLook(im, fraction) {
  const here = pathAt(im.points, im.cumul, fraction).point;
  const ahead = pathAt(im.points, im.cumul, Math.min(1, fraction + im.look)).point;
  return { here, bearing: here[0] === ahead[0] && here[1] === ahead[1] ? map.getBearing() : bearingOf(here, ahead) };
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
  immersive = { kind: data.kind, saved, appTheme, light: 'day', held: Boolean(data.paused), touching: false, resumeAt: 0,
    flying: false, idle: false, blendFrom: null, blendStart: 0, last: 0, frame: 0, done: false };
  applyImmersiveLight(data.light || 'day');
  map.setPadding({ top: 0, right: 0, bottom: 0, left: 0 });
  syncTerrain();
  if (data.kind === 'route' && Array.isArray(data.points) && data.points.length > 1) {
    const im = immersive;
    im.points = data.points;
    im.cumul = measurePath(im.points);
    const km = im.cumul[im.cumul.length - 1] * 111.2;
    im.km = km;
    im.zoom = km < 4 ? 15.4 : km < 25 ? 14.2 : km < 120 ? 13 : 11.8;
    im.duration = Math.min(50000, Math.max(16000, 10000 + km * 400));
    im.look = Math.min(0.08, Math.max(0.004, 0.5 / Math.max(km, 0.5)));
    replayImmersive();
  } else {
    immersive.kind = 'place';
    immersivePoint(data.center);
    flyImmersive({ center: data.center, zoom: data.zoom || 16, pitch: IMMERSIVE_PITCH, bearing: map.getBearing() - 35, duration: 2600 });
  }
  immersive.frame = requestAnimationFrame(immersiveTick);
}
function replayImmersive() {
  const im = immersive;
  if (im.kind !== 'route') return;
  im.progress = 0;
  im.done = false;
  const start = routeLook(im, 0);
  im.bearing = start.bearing;
  immersivePoint(start.here);
  flyImmersive({ center: start.here, zoom: im.zoom, pitch: ROUTE_PITCH, bearing: start.bearing, duration: 2400 });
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
  let target;
  if (im.kind === 'route' && !im.done) {
    im.progress = Math.min(1, im.progress + dt / im.duration);
    const p = im.progress, eased = p * p * (3 - 2 * p);
    const look = routeLook(im, eased);
    im.bearing += turnBetween(im.bearing, look.bearing) * Math.min(1, dt / 650);
    immersivePoint(look.here);
    target = { center: look.here, zoom: im.zoom, bearing: im.bearing, pitch: ROUTE_PITCH };
    if (im.progress >= 1) { im.done = true; send({ type: 'immersive-end' }); }
  } else {
    const c = map.getCenter();
    target = { center: [c.lng, c.lat], zoom: map.getZoom(), bearing: map.getBearing() - ORBIT_DEG_PER_S * dt / 1000, pitch: map.getPitch() };
  }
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
   Spil Dağı karosu 83 KB, 0,3 sn, en yüksek 1.500 m). Gölgelendirme her zaman açık; 3B arazi kamera eğilince (≥ 12°)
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
const OVERLAYS = STYLES.day.layers.filter((layer) => /^turkey-(?:mask|glow|line)$|^water-over$|^world-border$|-top$/.test(layer.id));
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
    : { 'hillshade-shadow-color': '#57534B5C', 'hillshade-highlight-color': '#FFFFFF70', 'hillshade-accent-color': '#6A665E40' };
}
// Yükseklik renklendirmesi: arazi örtüsü verisi 7. ölçekten önce yok; uzak bakışta ovalar yeşil, yaylalar bej, dağlar
// kahverengi, zirveler açık görünür. Yakınlaştıkça söner, yerini orman/tarla/çayır renklerine bırakır.
function reliefPaint() {
  const stops = theme === 'night'
    ? [0, '#1F3338', 250, '#22383A', 700, '#2E3A3C', 1300, '#3A3B3E', 2200, '#46434A', 3200, '#5B5D6B']
    : [0, '#E1EFD6', 250, '#E7EFD5', 700, '#EEECD6', 1300, '#EAE1CB', 2200, '#E0D3BC', 3200, '#F7F5F1'];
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
`.replace(/__(?:DAY|NIGHT|GEO_MASK|GEO_WITHIN|GEO_OUTLINE|ART)__/g, (key) => JSON.stringify(assets[key]));
}

const css = `
html,body,#map{margin:0;width:100%;height:100%;background:#F7F6F3;overflow:hidden;-webkit-user-select:none;-webkit-touch-callout:none}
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
