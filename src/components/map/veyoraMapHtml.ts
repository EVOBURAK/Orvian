import { cartoonMapImages } from '../../data/cartoonMapImages';
import { vehicleMarkerProjection } from '../../data/vehicleSprites';
import { webVehicleImages } from '../../data/webVehicleImages';
import { maplibreScript, maplibreStyle } from '../../vendor/maplibre';
import { FIRST_LABEL_LAYER, MAP_LIMITS, turkeyMask, turkeyOutline, turkeyWithin, veyoraStyle } from './veyoraStyle';

/*
 * VEYORA HARİTA SAYFASI — MapLibre GL JS, WebView içinde (Expo Go'da da çalışır; native SDK gerekmez).
 * React Native tarafı (OpenMapSurface, engine="veyora") ile aynı mesaj sözleşmesi:
 *   RN → harita: window.veyoraMap(komut, veri)
 *     upsert [[id, katman], …] · remove [id, …] · region {lat, lon, deltalar} · camera {center, heading, pitch, zoom, duration}
 *     fit {points, padding, animated} · padding {top, right, bottom, left} · theme 'day'|'night'
 *     focus {rings, bounds, fit?} | null (şehir odağı: ilin dışı gri, kamera ille sınırlı)
 *     prefetch [[z, x, y], …] (navigasyonda önündeki 5 km'nin karoları; bellekte tutulur, sinyal giderse buradan çizilir)
 *   harita → RN: ready · region {region, heading, pitch, zoom} · drag · click · contextmenu (uzun bas) · press {id}
 *
 * Animasyonlar: işaretler yaylanarak belirir/kaybolur; ana rota çizgisi baştan sona "çizilerek" gelir; kamera
 * geçişleri yumuşak eğrili; kendi konumun nabız atan halka.
 */
function script() {
  return `
const send = (data) => window.ReactNativeWebView.postMessage(JSON.stringify(data));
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
const markerPerspective = ${vehicleMarkerProjection.perspective};
const markerLift = ${vehicleMarkerProjection.lift};
let theme = 'day';

/* ── Karo belleği (2 Aralık 2026) ──
 * Bütün OpenFreeMap karoları 'vcache://' üzerinden geçer: önce bellekte aranır, yoksa ağdan alınıp saklanır.
 * Navigasyon önündeki 5 km'nin karolarını 'prefetch' ile önceden indirir; bunlar sabitlenir (silinmez). Pencere ileri
 * kayınca geride kalanların sabiti kalkar, sıradan karolar gibi en eski olan önce silinir (en çok ~140 karo). */
const tileMemory = new Map();
const pinned = new Set();
let tileBase = null;
const MEMORY_LIMIT = 140;
function remember(url, data) {
  tileMemory.delete(url);
  tileMemory.set(url, data);
  if (tileMemory.size <= MEMORY_LIMIT + pinned.size) return;
  for (const key of tileMemory.keys()) {
    if (tileMemory.size <= MEMORY_LIMIT + pinned.size) break;
    if (!pinned.has(key)) tileMemory.delete(key);
  }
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
let prefetching = false;
function flushPrefetch() {
  if (!tileBase || prefetching) return;
  const next = new Set(wanted.map(([z, x, y]) => tileBase + z + '/' + x + '/' + y + '.pbf'));
  for (const url of [...pinned]) if (!next.has(url)) pinned.delete(url);
  const todo = [...next].filter((url) => { pinned.add(url); return !tileMemory.has(url); });
  if (!todo.length) return;
  prefetching = true;
  let done = 0, ok = 0;
  const worker = async () => {
    for (let url = todo.shift(); url; url = todo.shift()) {
      try { const r = await fetch(url); if (r.ok) { remember(url, await r.arrayBuffer()); ok += 1; } } catch (e) { /* sinyal yok: sonra yeniden denenir */ }
      done += 1;
    }
  };
  Promise.all([worker(), worker(), worker()]).then(() => {
    prefetching = false;
    send({ type: 'log', message: 'önündeki yol: ' + ok + '/' + done + ' karo indirildi, bellekte ' + tileMemory.size });
  });
}

const map = new maplibregl.Map({
  transformRequest: (url, kind) => (kind === 'Tile' && url.startsWith('https://tiles.openfreemap.org/') ? { url: 'vcache://' + url } : { url }),
  container: 'map', style: STYLES.day, center: [35, 39], zoom: 5, attributionControl: false,
  // Kamera dünyaya kadar uzaklaşır (yerler yine yalnız Türkiye'de; bkz. MAP_LIMITS).
  maxBounds: ${JSON.stringify(MAP_LIMITS.bounds)}, minZoom: ${MAP_LIMITS.minZoom},
  maxPitch: 70, dragRotate: true, touchPitch: true, pitchWithRotate: true, fadeDuration: 180,
  localIdeographFontFamily: false, maxTileCacheSize: 400, cancelPendingTileRequestsWhileZooming: true,
});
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
  const b = map.getBounds(), c = map.getCenter();
  send({ type: 'region', region: { latitude: c.lat, longitude: c.wrap().lng,
    latitudeDelta: Math.abs(b.getNorth() - b.getSouth()), longitudeDelta: Math.min(360, Math.abs(b.getEast() - b.getWest())) },
    heading: map.getBearing(), pitch: map.getPitch(), zoom: map.getZoom() + 1 });
}
map.on('moveend', region);
map.on('dragstart', () => send({ type: 'drag' }));
map.on('rotatestart', (e) => { if (e.originalEvent) send({ type: 'drag' }); });
// Dokunuş: önce işarete basıldıysa (işaret kendi 'press'ini gönderir) yok say; sonra dokunulabilir çizgiler; yoksa boş harita.
let markerTouchAt = 0;
const interactiveLines = new Set();
map.on('click', (e) => {
  if (Date.now() - markerTouchAt < 450) return;
  const ids = [...interactiveLines].filter((id) => map.getLayer(id));
  const hit = ids.length ? map.queryRenderedFeatures([[e.point.x - 10, e.point.y - 10], [e.point.x + 10, e.point.y + 10]], { layers: ids })[0] : undefined;
  if (hit) { send({ type: 'press', id: hit.layer.id }); return; }
  send({ type: 'click', point: { latitude: e.lngLat.lat, longitude: e.lngLat.lng } });
});
// Uzun basış: WebView'de contextmenu güvenilir değil; tek parmak 550 ms kıpırdamadan basılı kalırsa.
let press = null;
const el = document.getElementById('map');
el.addEventListener('touchstart', (e) => {
  if (e.touches.length !== 1) { clearTimeout(press?.timer); press = null; return; }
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
  if (Math.hypot(t.clientX - press.x, t.clientY - press.y) > 9) { clearTimeout(press.timer); press = null; }
}, { passive: true });
el.addEventListener('touchend', () => { if (press) { clearTimeout(press.timer); press = null; } }, { passive: true });

/* ── İşaretler (DOM) ── */
function pinElement(id, layer) {
  const outer = document.createElement('div');
  outer.className = 'vy-pin-outer';
  const glyph = document.createElement('div');
  const art = layer.artwork;
  const source = art && artwork[art.name];
  if (layer.glyph === 'signal') {
    glyph.className = 'vy-signal';
    glyph.innerHTML = '<i></i><i></i><i></i>';
    outer.style.width = '14px'; outer.style.height = '28px';
    outer.style.marginLeft = '-7px'; outer.style.marginTop = '-14px';
  } else if (layer.glyph === 'me') {
    glyph.className = 'vy-me';
    glyph.innerHTML = '<i></i><b></b>';
    outer.style.width = outer.style.height = '22px';
    outer.style.marginLeft = outer.style.marginTop = '-11px';
  } else if (source) {
    glyph.className = 'vy-art';
    glyph.style.width = glyph.style.height = art.size + 'px';
    const rotation = Number.isFinite(art.rotation) ? 'rotate(' + art.rotation + 'deg)' : '';
    const light = art.light && artwork[art.light];
    let ground = glyph, body = glyph;
    if (Number.isFinite(art.tilt)) {
      const projection = 'perspective(' + markerPerspective + 'px) rotateX(' + art.tilt + 'deg)';
      const shadow = document.createElement('span'); shadow.className = 'vy-shadow'; shadow.style.transform = rotation;
      ground = document.createElement('span'); ground.className = 'vy-plane'; ground.style.transform = projection; ground.append(shadow);
      body = document.createElement('span'); body.className = 'vy-plane vy-body'; body.style.transform = 'translateY(-' + markerLift + 'px) ' + projection;
      glyph.append(ground, body);
    }
    if (light) { const glow = document.createElement('img'); glow.src = light; glow.className = 'vy-light'; glow.style.transform = rotation; ground.append(glow); }
    const image = document.createElement('img');
    image.src = source; image.alt = '';
    if (rotation) { image.style.position = 'relative'; image.style.transform = rotation; }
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
  outer.append(glyph);
  outer.style.zIndex = String(100 + (layer.order || 0));
  if (layer.tappable !== false) {
    outer.addEventListener('touchstart', () => { markerTouchAt = Date.now(); }, { passive: true });
    outer.addEventListener('click', (e) => { e.stopPropagation(); markerTouchAt = Date.now(); send({ type: 'press', id }); });
  } else outer.style.pointerEvents = 'none';
  return outer;
}

/* ── Çizgiler (GeoJSON) ── */
function lineData(layer) {
  return { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: layer.points.map((p) => [p.longitude, p.latitude]) } };
}
function reveal(id, color) {
  // Ana rota baştan sona çizilerek gelir (≈700 ms).
  const start = performance.now();
  const step = (now) => {
    if (!map.getLayer(id)) return;
    const t = Math.min(1, (now - start) / 700);
    const eased = 1 - Math.pow(1 - t, 3);
    if (t >= 1) { map.setPaintProperty(id, 'line-gradient', null); map.setPaintProperty(id, 'line-color', color); return; }
    map.setPaintProperty(id, 'line-gradient', ['step', ['line-progress'], color, Math.max(0.0001, eased), 'rgba(0,0,0,0)']);
    requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

const drawn = new Map();
function remove(id) {
  const entry = drawn.get(id);
  if (!entry) return;
  drawn.delete(id);
  if (entry.marker) {
    const node = entry.marker.getElement().firstChild;
    node.classList.add('vy-leave');
    setTimeout(() => entry.marker.remove(), 180);
  } else {
    interactiveLines.delete(id);
    if (map.getLayer(id)) map.removeLayer(id);
    if (map.getSource(id)) map.removeSource(id);
  }
}
function orderLines() {
  const lines = [...drawn.entries()].filter(([, e]) => e.kind !== 'pin').sort((a, b) => (a[1].order || 0) - (b[1].order || 0));
  const before = map.getLayer(FIRST_LABEL) ? FIRST_LABEL : undefined;
  for (const [id] of lines) if (map.getLayer(id)) map.moveLayer(id, before);
}
function upsert(id, layer) {
  const key = JSON.stringify(layer);
  const previous = drawn.get(id);
  if (previous && previous.key === key) return;
  if (layer.kind === 'pin') {
    if (previous && previous.marker && previous.shape === pinShape(layer)) {
      previous.marker.setLngLat([layer.point.longitude, layer.point.latitude]);
      previous.key = key;
      return;
    }
    if (previous) remove(id);
    const element = pinElement(id, layer);
    const marker = new maplibregl.Marker({ element, anchor: 'top-left' }).setLngLat([layer.point.longitude, layer.point.latitude]).addTo(map);
    drawn.set(id, { kind: 'pin', marker, key, shape: pinShape(layer) });
    return;
  }
  const before = map.getLayer(FIRST_LABEL) ? FIRST_LABEL : undefined;
  if (layer.kind === 'tiles') {
    if (previous) remove(id);
    map.addSource(id, { type: 'raster', tiles: [layer.url], tileSize: 256, maxzoom: layer.maxZoom || 18 });
    map.addLayer({ id, type: 'raster', source: id, paint: { 'raster-opacity': 0.85, 'raster-fade-duration': 200 } }, before);
    drawn.set(id, { kind: 'tiles', key, order: layer.order });
    orderLines();
    return;
  }
  const data = lineData(layer);
  const dash = layer.dash && layer.dash.length ? layer.dash.map((v) => Math.max(0.1, v / Math.max(1, layer.width || 3))) : null;
  if (previous && previous.kind === 'line' && map.getSource(id) && previous.dashKey === JSON.stringify(dash)) {
    map.getSource(id).setData(data);
    map.setPaintProperty(id, 'line-color', layer.color || '#1F4FB8');
    map.setPaintProperty(id, 'line-width', layer.width || 3);
    previous.key = key; previous.order = layer.order;
    orderLines();
    return;
  }
  if (previous) remove(id);
  const solid = !dash;
  map.addSource(id, { type: 'geojson', data, lineMetrics: solid, tolerance: 0.3 });
  const paint = { 'line-color': layer.color || '#1F4FB8', 'line-width': layer.width || 3, 'line-opacity': 1 };
  if (dash) paint['line-dasharray'] = dash;
  map.addLayer({ id, type: 'line', source: id, layout: { 'line-cap': solid ? 'round' : 'butt', 'line-join': 'round' }, paint }, before);
  if (layer.interactive) interactiveLines.add(id); else interactiveLines.delete(id);
  drawn.set(id, { kind: 'line', key, order: layer.order, dashKey: JSON.stringify(dash) });
  // Büyük, kalın ana rota çizgisi ilk kez eklenince çizilerek belirir.
  if (solid && (layer.order || 0) >= 7 && layer.points.length > 2) reveal(id, paint['line-color']);
  orderLines();
}
function pinShape(layer) {
  const a = layer.artwork;
  return a ? [a.name, a.size, a.checked ? 1 : 0, a.rotation, a.light, a.tilt, layer.glyph].join('|') : 'dot|' + layer.glyph + '|' + layer.color;
}

/* ── Şehir odağı (3 Aralık 2026) ──
 * Geziler'den bir il seçilince: ilin dışındaki kara gri örtüyle kapanır (denizler mavi kalır), il sınırı mor çizgiyle
 * çevrilir, kamera ile sığdırılır ve il çevresinden fazla uzaklaşamaz. data = null odağı kaldırır. */
const BASE_BOUNDS = ${JSON.stringify(MAP_LIMITS.bounds)};
let focusState = null;
function focusColors() {
  return theme === 'night' ? { mask: '#1A1D1A', line: '#B79BFF', glow: '#9469F0' } : { mask: '#D9D5E0', line: '#522AA2', glow: '#9469F0' };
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
window.veyoraMap = function (command, data) {
  // (isStyleLoaded karolar yüklenirken de false döner; yalnız ilk 'load' beklenir.)
  if (command === 'prefetch') { wanted = data || []; flushPrefetch(); return; }
  if (!loaded && command !== 'region' && command !== 'padding') { queue.push([command, data]); return; }
  if (command === 'upsert') data.sort((a, b) => (a[1].order || 0) - (b[1].order || 0)).forEach(([id, layer]) => upsert(id, layer));
  else if (command === 'remove') data.forEach(remove);
  else if (command === 'padding') {
    // setPadding süren kamera animasyonunu kesiyor (MapLibre jumpTo): panel kapanırken "Türkiye"/"Bölge" ya da yer
    // seçimi yarıda kalıyor, kamera yerinde duruyordu (3 Aralık 2026, ölçüldü). Hareket sürerken bitince uygulanır.
    padding = data;
    if (map.isMoving()) pendingPadding = data; else map.setPadding(data);
  }
  else if (command === 'region') {
    applyRegion(data);
  } else if (command === 'camera') {
    const options = { duration: Number.isFinite(data.duration) ? data.duration : 650, easing: (t) => t * (2 - t) };
    if (data.center) options.center = [data.center.longitude, data.center.latitude];
    if (Number.isFinite(data.heading)) options.bearing = data.heading;
    if (Number.isFinite(data.pitch)) options.pitch = data.pitch;
    const zoom = zoomOf(data);
    if (zoom !== undefined) options.zoom = zoom;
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
  } else if (command === 'theme') {
    if (data === theme) return;
    theme = data;
    // Aynı katman kimlikleri: yalnız renkler değişir (rota çizgileri ve işaretler yerinde kalır).
    for (const layer of STYLES[data].layers) {
      if (!map.getLayer(layer.id)) continue;
      for (const [name, value] of Object.entries(layer.paint || {})) map.setPaintProperty(layer.id, name, value);
    }
    paintFocus();
    document.body.className = data;
  }
};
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
  if (!pendingPadding) return;
  const next = pendingPadding;
  pendingPadding = null;
  map.setPadding(next);
});
map.on('load', () => {
  loaded = true;
  for (const [command, data] of queue.splice(0)) window.veyoraMap(command, data);
  send({ type: 'ready' });
  region();
});
map.on('error', (e) => send({ type: 'log', message: String(e && e.error && e.error.message || e) }));
`.replace('__DAY__', () => JSON.stringify(veyoraStyle('day', true)))
    .replace('__NIGHT__', () => JSON.stringify(veyoraStyle('night', true)))
    .replace('__GEO_MASK__', () => JSON.stringify(turkeyMask()))
    .replace('__GEO_WITHIN__', () => JSON.stringify(turkeyWithin()))
    .replace('__GEO_OUTLINE__', () => JSON.stringify(turkeyOutline()))
    .replace('__ART__', () => JSON.stringify({ ...cartoonMapImages, ...webVehicleImages }));
}

const css = `
html,body,#map{margin:0;width:100%;height:100%;background:#F4F0E7;overflow:hidden;-webkit-user-select:none;-webkit-touch-callout:none}
body.night,body.night #map{background:#0E1524}
.vy-pin-outer{position:absolute;left:0;top:0}
.vy-art,.vy-dot,.vy-me{position:relative;animation:vy-pop .42s cubic-bezier(.2,1.4,.4,1) both}
.vy-leave{animation:vy-out .18s ease-in forwards}
@keyframes vy-pop{0%{transform:scale(.3) translateY(10px);opacity:0}100%{transform:none;opacity:1}}
@keyframes vy-out{to{transform:scale(.4);opacity:0}}
.vy-art img{display:block;width:100%;height:100%;filter:drop-shadow(0 3px 4px #1B145055)}
.vy-art .vy-light{position:absolute;inset:0;filter:none;pointer-events:none}
.vy-plane{position:absolute;inset:0;pointer-events:none}
.vy-shadow{position:absolute;inset:15% 20%;border-radius:50%;background:radial-gradient(ellipse,#0B172D55 0%,#14223F25 50%,#14223F00 76%)}
.vy-art .vy-body img{filter:none}
.vy-check{position:absolute;right:0;top:2px;box-sizing:border-box;width:15px;height:15px;border:1.5px solid #fff;border-radius:50%;background:#5F45BD;color:#fff;text-align:center;font:bold 10px/12px system-ui;font-style:normal}
.vy-dot{width:26px;height:26px;box-sizing:border-box;display:flex;align-items:center;justify-content:center;border:2.5px solid #fff;border-radius:50%;background:#EE7623;color:#fff;font:700 12px system-ui;box-shadow:0 3px 8px #1B145055}
.vy-signal{position:relative;box-sizing:border-box;width:14px;height:28px;padding:3px 0;display:flex;flex-direction:column;align-items:center;justify-content:space-between;border-radius:4px;background:#1B1F27;border:1.5px solid #fff;box-shadow:0 2px 5px #0006;animation:vy-pop .42s cubic-bezier(.2,1.4,.4,1) both}
.vy-signal i{width:6px;height:6px;border-radius:50%}
.vy-signal i:nth-child(1){background:#FF4D4D}.vy-signal i:nth-child(2){background:#FFC23D}.vy-signal i:nth-child(3){background:#38D27A}
.vy-me{width:22px;height:22px}
.vy-me b{position:absolute;inset:3px;border-radius:50%;background:#2F6BFF;border:3px solid #fff;box-shadow:0 2px 6px #0B1A4A66}
.vy-me i{position:absolute;inset:-14px;border-radius:50%;background:#2F6BFF33;animation:vy-pulse 2.2s ease-out infinite}
@keyframes vy-pulse{0%{transform:scale(.35);opacity:.9}100%{transform:scale(1.25);opacity:0}}
`;

let cached: { html: string } | undefined;
/** WebView kaynağı (bir kez kurulur; ~1,4 MB: kütüphane + stil + işaret görselleri). */
export function veyoraMapSource() {
  cached ??= {
    html: '<!doctype html><html lang="tr"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">'
      + '<style>' + maplibreStyle + css + '</style><body class="day"><div id="map" aria-label="Veroya haritası"></div>'
      + '<script>' + maplibreScript + '</script><script>' + script() + '</script></body></html>',
  };
  return cached;
}
