import { createContext, useCallback, useContext, useEffect, useId, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ComponentProps, ReactNode, Ref } from 'react';
import { AppState, Image, Platform, StyleSheet, View } from 'react-native';
import MapView, { Marker, Polyline, UrlTile } from 'react-native-maps';
import type { Region } from 'react-native-maps';
import { WebView } from 'react-native-webview';
import type { WebViewMessageEvent } from 'react-native-webview';
import { cartoonMapImages } from '../data/cartoonMapImages';
import { webVehicleImages } from '../data/webVehicleImages';
import { vehicleMarkerProjection } from '../data/vehicleSprites';
import type { GeoPoint } from '../services/geocoding';
import { veyoraMapSource } from './map/veyoraMapHtml';
import type { MapTheme } from './map/veyoraStyle';
import type { MapLookPaint } from './map/mapLooks';
import type { CarBody } from '../data/carBodies';
import type { CartoonIconName } from './CartoonIcon';

import { t } from '../i18n';
export type MapCamera = Pick<MapView, 'animateToRegion' | 'animateCamera' | 'fitToCoordinates' | 'getCamera'>;
type VehicleLight = 'headlights' | 'beam';
type PinArtwork = {
  name: CartoonIconName | 'vehicleCar' | `car:${CarBody}:#${string}` | 'vehicleBike' | 'vehicleWalk' | 'vehicleHike';
  size: number;
  checked?: boolean;
  rotation?: number;
  light?: VehicleLight;
  tilt?: number;
  glide?: boolean;
  /** Navigasyonda araç çizilen rotanın üstünde kayar. 1: yalnız konum, 2: burnu da yolun yönüne döner. */
  rail?: 1 | 2;
};
type Pin = { kind: 'pin'; point: GeoPoint; label?: string; glyph?: string; color?: string; order?: number;
  artwork?: PinArtwork; ax?: number; ay?: number; tappable?: boolean;
  /** Yakınlaşınca işaretin altında yazan ad; `tag` onun altındaki küçük etiket ("Sponsorlu"). Yalnız Orvian haritasında. */
  caption?: string; tag?: string;
  /** Rota çizgisine bağlı süre balonu; `on` seçili yol. Yalnız Orvian haritasında. */
  balloon?: MapBalloonContent };
export type MapBalloonContent = { title: string; detail?: string; on?: boolean; color?: string };
/** Rota çizgisinin farklı renkteki parçası (trafik). start/end [boylam, enlem]; from/to parçanın rotadaki yeri (0–1). */
export type LineSpan = { from: number; to: number; start: [number, number]; end: [number, number]; color: string };
type Line = { kind: 'line'; points: GeoPoint[]; color?: string; width?: number; dash?: number[]; order?: number; interactive?: boolean;
  passed?: string; spans?: LineSpan[] };
type Tiles = { kind: 'tiles'; url: string; maxZoom?: number; order?: number };
type Layer = Pin | Line | Tiles;
type WireLayer = Pin | Tiles | (Omit<Line, 'points'> & { geometry?: number });
type LineCoordinates = Array<[longitude: number, latitude: number]>;
type Register = (id: string, layer: Layer | null, press?: () => void) => void;
const OpenMapLayers = createContext<Register | null>(null);
const VeyoraMapRenderer = createContext(false);

export function useVeyoraMapRenderer() { return useContext(VeyoraMapRenderer); }

function useLayer(layer: Layer, onPress?: () => void) {
  const register = useContext(OpenMapLayers);
  const id = useId();
  const latest = useRef(onPress);
  latest.current = onPress;
  const actionable = Boolean(onPress);
  useEffect(() => {
    register?.(id, layer, actionable ? () => latest.current?.() : undefined);
  }, [register, id, layer, actionable]);
  useEffect(() => () => register?.(id, null), [register, id]);
  return Boolean(register);
}

// Google haritası işaret içeriğini bir kez fotoğraflar (tracksViewChanges); Apple doğrudan çizer. MapScreen bildirir.
let snapshotMarkers = false;
export function setSnapshotMarkers(value: boolean) { snapshotMarkers = value; }

export function AdaptiveMarker({ webGlyph, webColor, artwork, caption, tag, ...props }: ComponentProps<typeof Marker> & {
  webGlyph?: string; webColor?: string; artwork?: PinArtwork; caption?: string; tag?: string;
}) {
  const { latitude, longitude } = props.coordinate;
  const label = props.title || props.accessibilityLabel;
  const color = webColor || props.pinColor;
  const order = props.zIndex;
  const ax = props.anchor?.x;
  const ay = props.anchor?.y;
  const name = artwork?.name;
  const size = artwork?.size;
  const checked = artwork?.checked;
  const rotation = artwork?.rotation;
  const light = artwork?.light;
  const tilt = artwork?.tilt;
  const glide = artwork?.glide;
  const rail = artwork?.rail;
  const tappable = props.tappable !== false && Boolean(props.onPress);
  const pin = useMemo<Pin>(() => ({ kind: 'pin', point: { latitude, longitude }, label, glyph: webGlyph, color, order, ax, ay, tappable, caption, tag,
    artwork: name && size ? { name, size, checked, rotation, light, tilt, glide, rail } : undefined }),
    [latitude, longitude, label, webGlyph, color, order, ax, ay, tappable, caption, tag, name, size, checked, rotation, light, tilt, glide, rail]);
  // iOS + New Architecture (bridgeless; Expo Go SDK 58): react-native-maps 1.29 `image` özelliğindeki resmi
  // `[RCTBridge currentBridge]` ile yüklüyor. Köprü olmadığı için resim hiç yüklenmiyor, işaret GÖRÜNMEZ kalıyordu
  // ("57 yer bu alanda" deyip haritada hiçbir şey göstermemesi). iOS'ta resim işaretin içine <Image> olarak konur.
  const childImage = Platform.OS === 'ios' && props.image && !props.children ? props.image : undefined;
  // Google (iOS) içeriği bir kez fotoğraflar: resim yüklenene kadar kısa süre canlı izlenir. Apple doğrudan çizer;
  // orada bu sayaç hiç kurulmaz (eskiden her işaret 700 ms sonra bir kez daha çiziliyordu: 70 işarete 70 güncelleme).
  const [settled, setSettled] = useState(!snapshotMarkers);
  useEffect(() => {
    if (!childImage || settled) return undefined;
    const timer = setTimeout(() => setSettled(true), 700);
    return () => clearTimeout(timer);
  }, [childImage]);
  const web = useLayer(pin, props.onPress ? () => props.onPress?.({} as Parameters<NonNullable<typeof props.onPress>>[0]) : undefined);
  if (web) return null;
  if (childImage) {
    const { image: _image, tracksViewChanges, ...rest } = props;
    return <Marker {...rest} tracksViewChanges={Boolean(tracksViewChanges) || !settled}>
      <Image source={childImage} fadeDuration={0} accessibilityIgnoresInvertColors />
    </Marker>;
  }
  return <Marker {...props} />;
}

/** Rota çizgisinin üstündeki süre balonu; ekrandaki yönünü harita sayfası seçer. */
export function MapBalloon({ point, title, detail, on, color, onPress }: MapBalloonContent & { point: GeoPoint; onPress?: () => void }) {
  const { latitude, longitude } = point;
  const pin = useMemo<Pin>(() => ({ kind: 'pin', point: { latitude, longitude }, label: title, order: on ? 14 : 13, tappable: Boolean(onPress),
    balloon: { title, detail, on, color } }), [latitude, longitude, title, detail, on, color, Boolean(onPress)]);
  useLayer(pin, onPress);
  return null;
}

/**
 * Yalnız Orvian haritasında (öbürlerinde yok sayılır):
 *  - `passed` aracın geride bıraktığı kısmın rengi: araç kaydıkça sınır altından yumuşakça ilerler.
 *  - `spans` başka renkteki parçalar (trafik); renkler birbirine karışarak geçer.
 */
export function AdaptivePolyline({ passed, spans, ...props }: ComponentProps<typeof Polyline> & { passed?: string; spans?: LineSpan[] }) {
  const { coordinates, strokeColor, strokeWidth, lineDashPattern, zIndex, tappable } = props;
  const line = useMemo<Line>(() => ({ kind: 'line', points: coordinates, color: strokeColor, width: strokeWidth, dash: lineDashPattern, order: zIndex, interactive: tappable, passed, spans }),
    [coordinates, strokeColor, strokeWidth, lineDashPattern, zIndex, tappable, passed, spans]);
  return useLayer(line, props.onPress ? () => props.onPress?.({} as Parameters<NonNullable<typeof props.onPress>>[0]) : undefined) ? null : <Polyline {...props} />;
}

export function AdaptiveTile(props: ComponentProps<typeof UrlTile>) {
  const { urlTemplate, maximumZ, zIndex } = props;
  const layer = useMemo<Tiles>(() => ({ kind: 'tiles', url: urlTemplate, maxZoom: maximumZ, order: zIndex }), [urlTemplate, maximumZ, zIndex]);
  return useLayer(layer) ? null : <UrlTile {...props} />;
}

const tileUrl = process.env.EXPO_PUBLIC_OSM_TILE_URL || 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
let cachedLeaflet: { html: string } | undefined;
function leafletMapSource() {
  if (cachedLeaflet) return cachedLeaflet;
  const { leafletScript, leafletStyle } = require('../vendor/leaflet') as typeof import('../vendor/leaflet');
  cachedLeaflet = { html: '<!doctype html><html lang="tr"><meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no"><style>' +
  leafletStyle + 'html,body,#map{margin:0;width:100%;height:100%;background:#e6e9df}' +
  '.veyora-pin{display:flex;align-items:center;justify-content:center;border:2px solid white;border-radius:50%;background:#194658;color:white;font:700 13px system-ui;box-shadow:0 2px 6px #071d3066}' +
  '.veyora-art img{display:block;width:100%;height:100%;filter:drop-shadow(0 1px 2px #22194466)}' +
  '.veyora-art .veyora-light{position:absolute;inset:0;filter:none;pointer-events:none}' +
  '.veyora-marker-plane{position:absolute;inset:0;pointer-events:none}' +
  '.veyora-marker-shadow{position:absolute;inset:15% 20%;border-radius:50%;background:radial-gradient(ellipse,#0B172D55 0%,#14223F25 50%,#14223F00 76%)}' +
  '.veyora-art .veyora-marker-body img{filter:none}' +
  '.veyora-art i{position:absolute;right:0;top:2px;box-sizing:border-box;width:15px;height:15px;border:1.5px solid #fff;border-radius:50%;background:#5F45BD;color:white;text-align:center;font:bold 10px/12px system-ui}' +
  '</style><div id="map" aria-label="Keşif haritası"></div><script>' + leafletScript + '</script><script>' + `
  const send = (data) => window.ReactNativeWebView.postMessage(JSON.stringify(data));
  const map = L.map('map', {zoomControl:false, attributionControl:false, preferCanvas:true, worldCopyJump:true, minZoom:2, maxZoom:19});
  L.tileLayer(__TILE_URL__, {maxZoom:19}).addTo(map);
  const drawn = new Map();
  const artwork = __MAP_ARTWORK__;
  const markerPerspective = ${vehicleMarkerProjection.perspective};
  const markerLift = ${vehicleMarkerProjection.lift};
  const coord = (point) => [point.latitude, point.longitude];
  const lineCoords = (points) => points.map(([longitude, latitude]) => [latitude, longitude]);
  let suspended = false;
  function emitRegion() {
    if (suspended) return;
    const center = map.getCenter();
    const bounds = map.getBounds();
    send({type:'region', region:{latitude:center.lat, longitude:center.wrap().lng,
      latitudeDelta:bounds.getNorth()-bounds.getSouth(), longitudeDelta:Math.min(360,bounds.getEast()-bounds.getWest())},zoom:map.getZoom()});
  }
  map.on('moveend', emitRegion);
  map.on('dragstart', () => send({type:'drag'}));
  map.on('click contextmenu', (event) => send({type:event.type, point:{latitude:event.latlng.lat,longitude:event.latlng.lng}}));
  function create(id, layer, points) {
    if (layer.kind === 'tiles') return L.tileLayer(layer.url,{maxNativeZoom:layer.maxZoom,zIndex:layer.order || 2}).addTo(map);
    if (layer.kind === 'line') {
      const line = L.polyline(lineCoords(points),{color:layer.color,weight:layer.width,opacity:1,
        dashArray:layer.dash?.join(' '),interactive:layer.interactive,bubblingMouseEvents:false}).addTo(map);
      if (layer.interactive) line.on('click', () => send({type:'press',id}));
      return line;
    }
    const glyph = document.createElement('span');
    const art = layer.artwork;
    const source = art && artwork[art.name];
    let icon;
    if (source) {
      const rotation = Number.isFinite(art.rotation) ? 'rotate(' + art.rotation + 'deg)' : '';
      const light = art.light && artwork[art.light];
      let ground = glyph;
      let body = glyph;
      if (Number.isFinite(art.tilt)) {
        const projection = 'perspective(' + markerPerspective + 'px) rotateX(' + art.tilt + 'deg)';
        const shadow = document.createElement('span');
        shadow.className = 'veyora-marker-shadow';
        shadow.style.transform = rotation;
        ground = document.createElement('span');
        ground.className = 'veyora-marker-plane';
        ground.style.transform = projection;
        ground.append(shadow);
        body = document.createElement('span');
        body.className = 'veyora-marker-plane veyora-marker-body';
        body.style.transform = 'translateY(-' + markerLift + 'px) ' + projection;
        glyph.append(ground, body);
      }
      if (light) {
        const glow = document.createElement('img');
        glow.src = light;
        glow.alt = '';
        glow.className = 'veyora-light';
        glow.style.transform = rotation;
        ground.append(glow);
      }
      const image = document.createElement('img');
      image.src = source;
      image.alt = '';
      if (rotation) {
        image.style.position = 'relative';
        image.style.transform = rotation;
      }
      body.append(image);
      if (art.checked) {
        const check = document.createElement('i');
        check.textContent = '✓';
        glyph.append(check);
      }
      icon = L.divIcon({html:glyph,className:'veyora-art',iconSize:[art.size,art.size],
        iconAnchor:[art.size * (layer.ax ?? 0.5),art.size * (layer.ay ?? 0.5)]});
    } else {
      glyph.textContent = layer.glyph || '•';
      icon = L.divIcon({html:glyph,className:'veyora-pin',iconSize:[26,26],iconAnchor:[13,13]});
    }
    const interactive = layer.tappable !== false;
    const marker = L.marker(coord(layer.point),{icon,title:layer.label || '',zIndexOffset:layer.order || 0,interactive,keyboard:interactive}).addTo(map);
    if (!source && layer.color) marker.getElement().style.backgroundColor = layer.color;
    if (interactive) marker.on('click', (event) => {
      const time = event.originalEvent?.timeStamp;
      const at = time > 1e12 ? time : performance.timeOrigin + time;
      send({type:'press',id,at});
    });
    return marker;
  }
  let initial = true;
  window.veyoraMap = function(command, data) {
    if (command === 'suspend') {
      suspended = data;
      if (suspended) map.stop();
      else { map.invalidateSize({ animate: false, pan: false }); emitRegion(); }
    } else if (command === 'sync') {
      for (const id of data.removed) {
        const entry = drawn.get(id);
        if (entry) map.removeLayer(entry.view);
        drawn.delete(id);
      }
      data.upserts.sort((a,b)=>(a[1].order || 0)-(b[1].order || 0)).forEach(([id,layer]) => {
        const { geometry, ...style } = layer;
        const key = JSON.stringify(style);
        const previous = drawn.get(id);
        const incoming = geometry === undefined ? undefined : data.geometry[geometry];
        if (previous?.key === key) {
          if (incoming) {
            previous.view.setLatLngs(lineCoords(incoming));
            previous.points = incoming;
          }
          return;
        }
        const points = layer.kind === 'line' ? incoming ?? previous?.points : undefined;
        if (layer.kind === 'line' && !points) return;
        if (previous) map.removeLayer(previous.view);
        drawn.set(id,{view:create(id,layer,points),key,points});
      });
    } else if (command === 'region') {
      const x = data.longitudeDelta / 2, y = data.latitudeDelta / 2;
      const bounds = [[Math.max(-85,data.latitude-y),data.longitude-x],[Math.min(85,data.latitude+y),data.longitude+x]];
      map.setView(coord(data),Math.min(18,map.getBoundsZoom(bounds,false)),{animate:!initial && data.animated !== false});
      initial = false;
    } else if (command === 'camera') {
      map.setView(data.center ? coord(data.center) : map.getCenter(),data.zoom ?? map.getZoom(),{animate:data.duration !== 0});
    } else if (command === 'fit') {
      const padding = data.padding || {};
      if (data.points.length) map.fitBounds(data.points.map(coord),{paddingTopLeft:[padding.left||0,padding.top||0],
        paddingBottomRight:[padding.right||0,padding.bottom||0],animate:data.animated,maxZoom:17});
    }
  };
  map.setView([39,35],5,{animate:false});
  send({type:'ready'});
  `.replace('__TILE_URL__', JSON.stringify(tileUrl)).replace('__MAP_ARTWORK__', JSON.stringify({ ...cartoonMapImages, ...webVehicleImages })) + '</script></html>' };
  return cachedLeaflet;
}

type MapEvent = { type: 'ready' } | { type: 'region'; region: Region; heading?: number; pitch?: number; zoom?: number }
  | { type: 'click' | 'contextmenu'; point: GeoPoint } | { type: 'drag' } | { type: 'press'; id: string; at?: number | null } | { type: 'log'; message: string };
type Padding = { top: number; right: number; bottom: number; left: number };
// `linear`: takip kamerası (navigasyon) sabit hızla kayar; araç simgesiyle aynı adımda ilerler (veyoraMapHtml 'camera').
type CameraPose = Parameters<MapCamera['animateCamera']>[0] & { duration?: number; linear?: boolean };
type CameraCommand = { name: 'camera'; data: CameraPose }
  | { name: 'region'; data: Region }
  | { name: 'fit'; data: { points: GeoPoint[]; padding?: Padding; animated?: boolean } };
type OpenMapProps = {
  ref?: Ref<MapCamera>; children: ReactNode; initialRegion: Region;
  onMapReady: () => void; onRegionChange: (region: Region) => void;
  onPress: () => void; onLongPress: (point: GeoPoint) => void; onDrag: () => void;
  /** Set false when a tab or AR view covers this surface. Live navigation remains independent. */
  renderingEnabled?: boolean;
  /** Ignore marker touches older than a close action handled outside the WebView. */
  markerPressCutoff?: { readonly current: number };
  /** 'leaflet': OSM raster (Android, anahtarsız). 'veyora': uygulamanın kendi vektör haritası (MapLibre, components/map). */
  engine?: 'leaflet' | 'veyora';
  /** Yalnız veyora: haritanın üst/alt panellerle örtülen kısmı (kamera ve sığdırma buna göre ortalanır). */
  padding?: Padding;
  theme?: MapTheme;
  /** Yalnız veyora: keşif haritasının renk ailesi (map/mapLooks mapLookPaint). */
  look?: MapLookPaint;
  /** Yalnız veyora: navigasyonda önündeki 5 km'nin karoları (services/routeAhead); WebView belleğinde tutulur. */
  prefetch?: { key: string; tiles: Array<[number, number, number]> };
  /** Yalnız veyora: şehir odağı (ilin dışı gri, kamera ille sınırlı). `key` değişince yeniden gönderilir. */
  focus?: MapFocus | null;
  /** Yalnız veyora: navigasyon sürüyor (3B arazi kapalı; eğik haritada kaydırırken kasmasın). */
  navigating?: boolean;
  /** Yalnız veyora: sıradaki dönüşün oku ([boylam, enlem]). `key` değişince yeniden gönderilir. */
  arrow?: MapArrow | null;
  /** Yalnız veyora: değişince rota çizgisi başlangıçtan varışa akarak çizilir (16 Aralık 2026). Boş: akış yok. */
  reveal?: string;
  /** Yalnız veyora: sürükleyici görünüm (16 Aralık 2026). `key` değişince yeniden başlar; boş: normal harita. */
  immersive?: MapImmersive | null;
};
export type MapImmersiveLight = 'day' | 'golden' | 'night';
/** Yerin etrafında dönen 3B görünüm. center [boylam, enlem]. paused: kullanıcı durdurdu. */
export type MapImmersive = { key: string; center: [number, number]; zoom: number; light: MapImmersiveLight; paused: boolean };
export type MapArrow = { key: string; shaft: Array<[number, number]>; head: Array<[number, number]> };
export type MapFocus = { key: string; rings: Array<Array<[number, number]>>; bounds: [number, number, number, number] };

export function OpenMapSurface({ ref, children, initialRegion, onMapReady, onRegionChange,
  onPress, onLongPress, onDrag, renderingEnabled = true, markerPressCutoff, engine = 'leaflet', padding, theme = 'day', look, prefetch, focus, navigating = false, arrow = null, reveal = '', immersive = null }: OpenMapProps) {
  const web = useRef<WebView<object>>(null);
  const [viewKey, setViewKey] = useState(0);
  const [viewMounted, setViewMounted] = useState(true);
  const liveView = useRef(0);
  const viewDead = useRef(false);
  const presented = useRef(renderingEnabled && (AppState.currentState == null || AppState.currentState === 'active'));
  const ready = useRef(false);
  const didNotifyReady = useRef(false);
  const registry = useRef(new Map<string, { layer: Layer; press?: () => void }>());
  // WebView yalnız değişen katmanları alır. Araç işareti ilerlerken rota çizgisi tekrar gönderilmez.
  const sent = useRef(new Map<string, Layer>());
  const pending = useRef(new Set<string>());
  const scheduled = useRef<ReturnType<typeof requestAnimationFrame> | null>(null);
  const camera = useRef({ heading: 0, pitch: 0, zoom: 6, altitude: 0, center: { latitude: initialRegion.latitude, longitude: initialRegion.longitude } });
  const cameraKnown = useRef(false);
  const restoreCamera = useRef<CameraPose | null>(null);
  const queuedCamera = useRef<CameraCommand[]>([]);
  const onReady = useRef(onMapReady);
  onReady.current = onMapReady;
  // Sayfanın duraklatılıp duraklatılmadığı (en son gönderilen 'suspend'). Harita görünürken sayfa duraklatılmış kalırsa
  // işaretler görünmez (giriş animasyonu durur) ve kamera hareketleri uygulamaya bildirilmez: yerler hiç yüklenmez.
  // 6 Aralık 2026'da emülatörde bu durumda kalan harita görüldü (Ankara'ya gidildi ama ekran Manisa'yı taramaya devam
  // etti). Görünür haritaya her komutta sayfa gerekirse yeniden uyandırılır.
  const pageSuspended = useRef(false);
  const send = useCallback((command: string, data: unknown) => {
    if (!ready.current) return;
    if (command === 'suspend') pageSuspended.current = data === true;
    const script = 'window.veyoraMap(' + JSON.stringify(command) + ',' + JSON.stringify(data) + ');true;';
    web.current?.injectJavaScript(script);
  }, []);
  const ensureAwake = useCallback(() => {
    if (pageSuspended.current && ready.current && presented.current) send('suspend', false);
  }, [send]);
  const cancelFlush = useCallback(() => {
    if (scheduled.current === null) return;
    cancelAnimationFrame(scheduled.current);
    scheduled.current = null;
  }, []);
  const flush = useCallback(() => {
    if (!ready.current || !presented.current || !pending.current.size || scheduled.current !== null) return;
    scheduled.current = requestAnimationFrame(() => {
      scheduled.current = null;
      if (!ready.current || !presented.current) return;
      ensureAwake();
      const upserts: Array<[string, WireLayer]> = [];
      const removed: string[] = [];
      const geometry: LineCoordinates[] = [];
      const coordinateIds = new Map<GeoPoint[], number>();
      for (const id of pending.current) {
        const layer = registry.current.get(id)?.layer;
        const previous = sent.current.get(id);
        if (layer && previous !== layer) {
          if (layer.kind === 'line') {
            const { points, ...style } = layer;
            if (previous?.kind === 'line' && previous.points === points) upserts.push([id, style]);
            else {
              let index = coordinateIds.get(points);
              if (index === undefined) {
                index = geometry.length;
                coordinateIds.set(points, index);
                geometry.push(points.map(({ longitude, latitude }) => [longitude, latitude]));
              }
              upserts.push([id, { ...style, geometry: index }]);
            }
          } else upserts.push([id, layer]);
          sent.current.set(id, layer);
        } else if (!layer && sent.current.delete(id)) removed.push(id);
      }
      pending.current.clear();
      if (removed.length || upserts.length) send('sync', { removed, upserts, geometry });
    });
  }, [send, ensureAwake]);
  const register = useCallback<Register>((id, layer, press) => {
    if (layer) {
      const previous = registry.current.get(id)?.layer;
      registry.current.set(id, { layer, press });
      if (previous === layer) return;
    } else if (!registry.current.delete(id)) return;
    pending.current.add(id);
    flush();
  }, [flush]);
  useEffect(() => cancelFlush, [cancelFlush]);
  const paddingKey = padding ? [padding.top, padding.right, padding.bottom, padding.left].map(Math.round).join(',') : '';
  const scene = useRef({ padding, paddingKey, theme, look, prefetch, focus, navigating, arrow, reveal, immersive });
  scene.current = { padding, paddingKey, theme, look, prefetch, focus, navigating, arrow, reveal, immersive };
  const sentScene = useRef<typeof scene.current | null>(null);
  const syncScene = useCallback(() => {
    if (engine !== 'veyora' || !ready.current || !presented.current) return;
    const next = scene.current, previous = sentScene.current;
    if (previous?.paddingKey !== next.paddingKey && next.padding) send('padding', next.padding);
    if (previous?.look !== next.look) send('look', next.look ?? null);
    if (previous?.theme !== next.theme) send('theme', next.theme);
    if (previous?.navigating !== next.navigating) send('navigating', next.navigating);
    if (previous?.prefetch?.key !== next.prefetch?.key) send('prefetch', next.prefetch?.tiles ?? []);
    if (previous?.focus?.key !== next.focus?.key) send('focus', next.focus ? { rings: next.focus.rings, bounds: next.focus.bounds } : null);
    if (previous?.arrow?.key !== next.arrow?.key) send('arrow', next.arrow ? { shaft: next.arrow.shaft, head: next.arrow.head } : null);
    if ((previous?.reveal ?? '') !== next.reveal) send('reveal', next.reveal || null);
    const was = previous?.immersive, now = next.immersive;
    if (was?.key !== now?.key) {
      send('immersive', now ? { center: now.center, zoom: now.zoom, light: now.light, paused: now.paused } : null);
    } else if (was && now) {
      if (was.light !== now.light) send('immersiveLight', now.light);
      if (was.paused !== now.paused) send('immersivePause', now.paused);
    }
    sentScene.current = next;
  }, [engine, send]);
  useEffect(() => { syncScene(); }, [syncScene, paddingKey, theme, look, prefetch?.key, focus?.key, navigating, arrow?.key, reveal,
    immersive?.key, immersive?.light, immersive?.paused]);
  const present = useCallback((resuming: boolean) => {
    if (viewDead.current) {
      viewDead.current = false;
      setViewMounted(true);
      return;
    }
    if (!ready.current) return;
    // Update the paused page first so a stale prefetch window never restarts.
    syncScene();
    if (resuming || pageSuspended.current) send('suspend', false);
    if (!didNotifyReady.current) {
      didNotifyReady.current = true;
      onReady.current();
      if (restoreCamera.current) {
        send('camera', { ...restoreCamera.current, duration: 0 });
        restoreCamera.current = null;
      }
    }
    for (const command of queuedCamera.current) {
      const immediate = command.name === 'camera' ? { duration: 0 } : { animated: false };
      send(command.name, { ...command.data, ...immediate });
    }
    queuedCamera.current = [];
    flush();
  }, [flush, send, syncScene]);
  useLayoutEffect(() => {
    const update = (foreground: boolean) => {
      const visible = renderingEnabled && foreground;
      if (presented.current === visible) return;
      presented.current = visible;
      if (visible) present(true);
      else {
        cancelFlush();
        send('suspend', true);
      }
    };
    const listener = AppState.addEventListener('change', (state) => update(state === 'active'));
    update(AppState.currentState == null || AppState.currentState === 'active');
    return () => listener.remove();
  }, [renderingEnabled, present, send, cancelFlush]);
  const move = useCallback((command: CameraCommand) => {
    if (ready.current && presented.current) {
      ensureAwake();
      send(command.name, command.data);
      return;
    }
    const queue = queuedCamera.current;
    const last = queue.at(-1);
    if (command.name === 'camera') {
      if (last?.name === 'camera') last.data = { ...last.data, ...command.data };
      else queue.push(command);
      return;
    }
    if (command.name === 'region') {
      // A region keeps orientation. Carry it forward when collapsing position commands.
      const orientation: CameraPose = {};
      for (const item of queue) {
        if (item.name === 'fit') Object.assign(orientation, { heading: 0, pitch: 0 });
        if (item.name === 'camera') {
          if (item.data.heading !== undefined) orientation.heading = item.data.heading;
          if (item.data.pitch !== undefined) orientation.pitch = item.data.pitch;
        }
      }
      queuedCamera.current = Object.keys(orientation).length ? [{ name: 'camera', data: orientation }, command] : [command];
    } else queuedCamera.current = [command];
  }, [send, ensureAwake]);
  useImperativeHandle(ref, () => ({
    animateToRegion: (region) => move({ name: 'region', data: region }),
    animateCamera: (next, options) => {
      // Takip kamerası sürerken harita bölge olayı göndermez; "+ / −" son istenen ölçekten başlasın.
      camera.current = { ...camera.current, ...next };
      move({ name: 'camera', data: { ...next, duration: options?.duration, linear: (options as { linear?: boolean } | undefined)?.linear } });
    },
    getCamera: async () => camera.current,
    fitToCoordinates: (points = [], options) => {
      if (points.length) move({ name: 'fit', data: { points, padding: options?.edgePadding, animated: options?.animated } });
    },
  }), [move]);
  function recoverRenderer() {
    if (viewKey !== liveView.current) return;
    ready.current = false;
    didNotifyReady.current = false;
    cancelFlush();
    if (cameraKnown.current) restoreCamera.current = camera.current;
    setViewKey(++liveView.current);
    viewDead.current = !presented.current;
    // Android does not allow a WebView whose renderer is gone to be reused.
    setViewMounted(presented.current);
  }
  function handleMessage({ nativeEvent }: WebViewMessageEvent) {
    if (viewKey !== liveView.current) return;
    let event: MapEvent;
    try { event = JSON.parse(nativeEvent.data) as MapEvent; } catch { return; }
    if (event.type !== 'ready' && (!ready.current || !presented.current)) return;
    switch (event.type) {
      case 'ready':
        ready.current = true;
        pageSuspended.current = false;
        sent.current.clear();
        sentScene.current = null;
        pending.current = new Set(registry.current.keys());
        if (presented.current) present(false);
        else send('suspend', true);
        break;
      case 'region':
        camera.current = { ...camera.current, center: { latitude: event.region.latitude, longitude: event.region.longitude },
          heading: event.heading ?? camera.current.heading, pitch: event.pitch ?? camera.current.pitch, zoom: event.zoom ?? camera.current.zoom };
        cameraKnown.current = true;
        onRegionChange(event.region);
        break;
      case 'log': if (__DEV__) console.log('[harita] ' + event.message); break;
      case 'press':
        if (event.at == null || event.at > (markerPressCutoff?.current ?? 0)) registry.current.get(event.id)?.press?.();
        break;
      case 'click': onPress(); break;
      case 'contextmenu': onLongPress(event.point); break;
      case 'drag': onDrag(); break;
    }
  }
  // Keep the 1.4 MB WebView source and all native props out of marker, GPS
  // and sheet renders. Discard events from a crashed/replaced renderer, while
  // clicks from the current one always use the latest committed selection.
  const handlers = useRef({ handleMessage, recoverRenderer });
  useLayoutEffect(() => { handlers.current = { handleMessage, recoverRenderer }; });
  const surface = useMemo(() => {
    if (!viewMounted) return null;
    const recover = () => {
      if (viewKey === liveView.current) handlers.current.recoverRenderer();
    };
    return <WebView<object> key={viewKey} ref={web} source={engine === 'veyora' ? veyoraMapSource(initialRegion) : leafletMapSource()}
      style={[StyleSheet.absoluteFill, engine === 'veyora' && styles.veyora]}
      onMessage={(event) => { if (viewKey === liveView.current) handlers.current.handleMessage(event); }} applicationNameForUserAgent="Orvian/1.0" originWhitelist={['*']}
      onShouldStartLoadWithRequest={({ url }) => url === 'about:blank'}
      onContentProcessDidTerminate={recover}
      onRenderProcessGone={recover}
      scrollEnabled={false} bounces={false} overScrollMode="never" setBuiltInZoomControls={false}
      allowsLinkPreview={false} textInteractionEnabled={false} webviewDebuggingEnabled={__DEV__} />;
  }, [engine, viewKey, viewMounted]);
  return <View accessibilityLabel={t('Keşif haritası')} style={StyleSheet.absoluteFill}>
    {surface}
    <OpenMapLayers.Provider value={register}>
      <VeyoraMapRenderer.Provider value={engine === 'veyora'}>{children}</VeyoraMapRenderer.Provider>
    </OpenMapLayers.Provider>
  </View>;
}

const styles = StyleSheet.create({
  veyora: { backgroundColor: '#F4F0E7' },
});
