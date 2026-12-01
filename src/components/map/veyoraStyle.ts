/*
 * VEYORA HARİTA STİLİ (1 Aralık 2026) — Apple Haritalar yerine uygulamanın kendi haritası.
 *
 * Veri: OpenFreeMap (OpenMapTiles şeması, OSM; anahtarsız, ücretsiz). Karo en çok z14'tür, MapLibre z22'ye kadar
 * ölçekleyerek çizer: cadde, sokak, patika, bina, kapı numarası (z17+) dahil. Stil burada sıfırdan yazıldı:
 *  - Zemin fildişi, su kobalt-gök, yeşil alanlar yumuşak; yollar sınıfına göre: otoyol balkabağı, devlet yolu bal
 *    sarısı, ana cadde beyaz + belirgin kenar, sokak beyaz ince, patika kesikli toprak rengi, demiryolu çizgili.
 *  - Adlar Türkçe (name:tr → name), yol numaraları levha içinde (O- yeşil, D-/E- mavi; Türkiye levha renkleri).
 *  - z15'ten sonra binalar 3B yükselir (render_height); harita eğilince "perspektif" görünüm.
 *  - Gece teması aynı katman kimlikleriyle: tema değişimi yalnız boya özelliklerini günceller (rota çizgileri kalır).
 */
export type MapTheme = 'day' | 'night';

type Palette = {
  background: string; residential: string; commercial: string; industrial: string; park: string; wood: string; grass: string;
  farmland: string; sand: string; wetland: string; cemetery: string; hospital: string; school: string; ice: string;
  water: string; waterLine: string; waterLabel: string; building: string; buildingTop: string; buildingLine: string;
  motorway: string; motorwayCase: string; trunk: string; trunkCase: string; primary: string; primaryCase: string;
  secondary: string; secondaryCase: string; minor: string; minorCase: string; service: string; path: string; track: string;
  rail: string; tunnelOpacity: number; label: string; labelMuted: string; halo: string; city: string; boundary: string;
  poi: string; poiDot: string; aeroway: string; pitch: string;
};

export const palettes: Record<MapTheme, Palette> = {
  day: {
    background: '#F2EDE2', residential: '#ECE5D7', commercial: '#F2E5D9', industrial: '#EAE5DD', park: '#D2E8C2', wood: '#BFDDA9',
    grass: '#DCEDCC', farmland: '#EFEDDA', sand: '#F3E8C8', wetland: '#D2E6DA', cemetery: '#D9E5CC', hospital: '#F7DEDC', school: '#F3E8D2',
    ice: '#F4FAFD', water: '#9FCBEF', waterLine: '#86BAE6', waterLabel: '#2F679F', building: '#E0D5C2', buildingTop: '#EAE1D0',
    buildingLine: '#CDBFA8', motorway: '#F39A4E', motorwayCase: '#C96F24', trunk: '#FFC774', trunkCase: '#D99A42', primary: '#FFF3C9',
    primaryCase: '#D6C08A', secondary: '#FFFFFF', secondaryCase: '#D4C9B6', minor: '#FFFFFF', minorCase: '#DDD3C2', service: '#FBFAF7',
    path: '#A4865D', track: '#C3AB83', rail: '#9EA1A8', tunnelOpacity: 0.55, label: '#2D3344', labelMuted: '#6A6F7C', halo: '#FFFFFF',
    city: '#17203A', boundary: '#9B8FB8', poi: '#5B5F6B', poiDot: '#8E7CC3', aeroway: '#E2E0E8', pitch: '#CDE6C0',
  },
  night: {
    background: '#0E1524', residential: '#131B2C', commercial: '#161D2F', industrial: '#141A28', park: '#142A24', wood: '#132B22',
    grass: '#15281F', farmland: '#131C25', sand: '#1E1F24', wetland: '#13252A', cemetery: '#15241F', hospital: '#2A1A22', school: '#1E1D2A',
    ice: '#1B2433', water: '#0A2342', waterLine: '#123465', waterLabel: '#6D9BD1', building: '#1B2539', buildingTop: '#212D44',
    buildingLine: '#121A2A', motorway: '#D2742F', motorwayCase: '#7A3E12', trunk: '#A97A3D', trunkCase: '#5C3F1A', primary: '#4A5874',
    primaryCase: '#1E2638', secondary: '#3A4762', secondaryCase: '#1A2233', minor: '#2C3750', minorCase: '#171F30', service: '#253049',
    path: '#6E6250', track: '#5A513F', rail: '#4B5163', tunnelOpacity: 0.45, label: '#CBD4E5', labelMuted: '#8D97AB', halo: '#0E1524',
    city: '#EEF2FA', boundary: '#6F6493', poi: '#9AA3B6', poiDot: '#8E7CC3', aeroway: '#1A2032', pitch: '#17302A',
  },
};

const FONT = ['Noto Sans Regular'];
const FONT_BOLD = ['Noto Sans Bold'];
const FONT_ITALIC = ['Noto Sans Italic'];
const NAME = ['coalesce', ['get', 'name:tr'], ['get', 'name'], ['get', 'name:latin']];

/** Zoom'a göre üstel genişlik: [[z, px], ...] */
const width = (...stops: Array<[number, number]>) => ['interpolate', ['exponential', 1.45], ['zoom'], ...stops.flat()];

type Layer = Record<string, unknown> & { id: string };

function roads(p: Palette, prefix: '' | 'tunnel-' | 'bridge-', filter: unknown[]): Layer[] {
  const brunnel = prefix === 'tunnel-' ? ['==', ['get', 'brunnel'], 'tunnel'] : prefix === 'bridge-' ? ['==', ['get', 'brunnel'], 'bridge']
    : ['!', ['in', ['get', 'brunnel'], ['literal', ['tunnel', 'bridge']]]];
  const opacity = prefix === 'tunnel-' ? p.tunnelOpacity : 1;
  const cls = (...names: string[]) => ['all', brunnel, ['in', ['get', 'class'], ['literal', names]], ...filter];
  const line = (id: string, f: unknown, color: string, w: unknown, extra: Record<string, unknown> = {}, minzoom = 5): Layer => ({
    id: prefix + id, type: 'line', source: 'omt', 'source-layer': 'transportation', minzoom, filter: f,
    layout: { 'line-cap': prefix === 'tunnel-' ? 'butt' : 'round', 'line-join': 'round' },
    paint: { 'line-color': color, 'line-width': w, 'line-opacity': opacity, ...extra },
  });
  // Kenar (casing) çizgileri önce, dolgu sonra: kavşaklar temiz birleşir.
  return [
    line('path', cls('path'), p.path, width([14, 0.8], [18, 2.4]), { 'line-dasharray': [2, 1.2] }, 14),
    line('track', cls('track'), p.track, width([13, 0.8], [18, 2.6]), { 'line-dasharray': [3, 1.5] }, 13),
    line('service-case', cls('service'), p.minorCase, width([14, 1.2], [18, 9]), {}, 14),
    line('minor-case', cls('minor'), p.minorCase, width([12, 0.8], [14, 3], [18, 16], [20, 34]), {}, 12),
    line('secondary-case', cls('secondary', 'tertiary'), p.secondaryCase, width([8, 0.6], [12, 3], [14, 6], [18, 22], [20, 40]), {}, 8),
    line('primary-case', cls('primary'), p.primaryCase, width([7, 0.8], [12, 4], [14, 8], [18, 26], [20, 46]), {}, 7),
    line('trunk-case', cls('trunk'), p.trunkCase, width([5, 0.8], [10, 3], [14, 9], [18, 28], [20, 48]), {}, 5),
    line('motorway-case', cls('motorway'), p.motorwayCase, width([5, 1], [10, 3.4], [14, 10], [18, 30], [20, 52]), {}, 5),
    line('service', cls('service'), p.service, width([14, 0.6], [18, 7]), {}, 14),
    line('minor', cls('minor'), p.minor, width([12, 0.4], [14, 2], [18, 13], [20, 30]), {}, 12),
    line('secondary', cls('secondary', 'tertiary'), p.secondary, width([8, 0.4], [12, 2], [14, 4.4], [18, 18], [20, 36]), {}, 8),
    line('primary', cls('primary'), p.primary, width([7, 0.5], [12, 2.8], [14, 6], [18, 22], [20, 42]), {}, 7),
    line('trunk', cls('trunk'), p.trunk, width([5, 0.6], [10, 2.2], [14, 7], [18, 24], [20, 44]), {}, 5),
    line('motorway', cls('motorway'), p.motorway, width([5, 0.8], [10, 2.6], [14, 8], [18, 26], [20, 48]), {}, 5),
    line('rail', ['all', brunnel, ['in', ['get', 'class'], ['literal', ['rail', 'transit']]]], p.rail, width([10, 0.6], [16, 2], [20, 4]), {}, 10),
    line('rail-hatch', ['all', brunnel, ['==', ['get', 'class'], 'rail']], p.rail, width([13, 3], [16, 6], [20, 10]), { 'line-dasharray': [0.2, 4] }, 13),
  ];
}

export function veyoraStyle(theme: MapTheme) {
  const p = palettes[theme];
  const fill = (id: string, layer: string, filter: unknown, color: string, minzoom = 0, extra: Record<string, unknown> = {}): Layer => ({
    id, type: 'fill', source: 'omt', 'source-layer': layer, minzoom, ...(filter ? { filter } : {}), paint: { 'fill-color': color, 'fill-antialias': true, ...extra },
  });
  const landcover = (id: string, classes: string[], color: string, minzoom = 0) =>
    fill(id, 'landcover', ['in', ['get', 'class'], ['literal', classes]], color, minzoom);
  const landuse = (id: string, classes: string[], color: string, minzoom = 0) =>
    fill(id, 'landuse', ['in', ['get', 'class'], ['literal', classes]], color, minzoom);
  const halo = { 'text-halo-color': p.halo, 'text-halo-width': 1.6, 'text-halo-blur': 0.4 };

  const layers: Layer[] = [
    { id: 'background', type: 'background', paint: { 'background-color': p.background } },
    landcover('farmland', ['farmland'], p.farmland, 9),
    landuse('residential', ['residential', 'suburb', 'neighbourhood'], p.residential, 9),
    landuse('commercial', ['commercial', 'retail'], p.commercial, 12),
    landuse('industrial', ['industrial', 'garages', 'railway', 'quarry'], p.industrial, 12),
    landcover('grass', ['grass'], p.grass, 9),
    landcover('wood', ['wood'], p.wood),
    landcover('wetland', ['wetland'], p.wetland, 9),
    landcover('sand', ['sand'], p.sand, 9),
    landcover('ice', ['ice'], p.ice),
    fill('park', 'park', null, p.park, 6, { 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 6, 0.5, 11, 1] }),
    landuse('cemetery', ['cemetery'], p.cemetery, 12),
    landuse('hospital', ['hospital'], p.hospital, 12),
    landuse('school', ['school', 'university', 'college', 'kindergarten'], p.school, 12),
    landuse('pitch', ['pitch', 'stadium', 'playground'], p.pitch, 13),
    fill('aeroway', 'aeroway', ['==', ['geometry-type'], 'Polygon'], p.aeroway, 11),
    { id: 'waterway', type: 'line', source: 'omt', 'source-layer': 'waterway', minzoom: 8, filter: ['!=', ['get', 'brunnel'], 'tunnel'],
      layout: { 'line-cap': 'round' }, paint: { 'line-color': p.waterLine, 'line-width': ['interpolate', ['exponential', 1.4], ['zoom'], 8, ['match', ['get', 'class'], 'river', 1, 0.3], 18, ['match', ['get', 'class'], 'river', 12, 3]] } },
    fill('water', 'water', ['!=', ['get', 'brunnel'], 'tunnel'], p.water, 0),
    { id: 'aeroway-runway', type: 'line', source: 'omt', 'source-layer': 'aeroway', minzoom: 11, filter: ['in', ['get', 'class'], ['literal', ['runway', 'taxiway']]],
      paint: { 'line-color': p.aeroway, 'line-width': width([11, 2], [16, 30]) } },
    // 2B binalar (z13–15), sonra 3B
    // Binalar her ölçekte düz taban olarak çizilir; z15'ten sonra üstüne 3B gövde yükselir (harita eğilince belirgin).
    { id: 'building', type: 'fill', source: 'omt', 'source-layer': 'building', minzoom: 13,
      paint: { 'fill-color': p.building, 'fill-outline-color': p.buildingLine, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 13, 0, 14, 1] } },
    ...roads(p, 'tunnel-', []),
    ...roads(p, '', []),
    ...roads(p, 'bridge-', []),
    { id: 'building-3d', type: 'fill-extrusion', source: 'omt', 'source-layer': 'building', minzoom: 15,
      paint: {
        'fill-extrusion-color': ['interpolate', ['linear'], ['coalesce', ['get', 'render_height'], 6], 0, p.building, 40, p.buildingTop],
        'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 15, 0, 15.6, ['coalesce', ['get', 'render_height'], 6]],
        'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
        'fill-extrusion-opacity': 0.9,
        'fill-extrusion-vertical-gradient': true,
      } },
    { id: 'boundary-state', type: 'line', source: 'omt', 'source-layer': 'boundary', minzoom: 5,
      filter: ['all', ['==', ['get', 'admin_level'], 4], ['!=', ['get', 'maritime'], 1]],
      paint: { 'line-color': p.boundary, 'line-width': width([5, 0.6], [12, 1.6]), 'line-dasharray': [3, 2], 'line-opacity': 0.7 } },
    { id: 'boundary-country', type: 'line', source: 'omt', 'source-layer': 'boundary', minzoom: 0,
      filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]],
      paint: { 'line-color': p.boundary, 'line-width': width([3, 1], [10, 2.6]) } },
    // ── Yazılar (rota çizgileri bunun ALTINA eklenir: road-label ilk yazı katmanı) ──
    { id: 'road-label', type: 'symbol', source: 'omt', 'source-layer': 'transportation_name', minzoom: 13,
      filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'minor', 'service', 'path', 'track']]],
      layout: { 'symbol-placement': 'line', 'text-field': NAME, 'text-font': FONT, 'text-size': ['interpolate', ['linear'], ['zoom'], 13, 10, 18, 14],
        'text-max-angle': 30, 'symbol-spacing': 320, 'text-padding': 2 },
      paint: { 'text-color': p.label, ...halo } },
    { id: 'road-shield', type: 'symbol', source: 'omt', 'source-layer': 'transportation_name', minzoom: 7,
      filter: ['all', ['has', 'ref'], ['in', ['get', 'class'], ['literal', ['motorway', 'trunk', 'primary']]], ['<=', ['length', ['get', 'ref']], 7]],
      layout: { 'symbol-placement': 'line', 'symbol-spacing': ['interpolate', ['linear'], ['zoom'], 7, 220, 14, 500],
        'text-field': ['get', 'ref'], 'text-font': FONT_BOLD, 'text-size': 11, 'text-rotation-alignment': 'viewport',
        'icon-image': ['case', ['==', ['slice', ['get', 'ref'], 0, 1], 'O'], 'shield-motorway', 'shield-state'],
        'icon-text-fit': 'both', 'icon-text-fit-padding': [2, 5, 2, 5], 'icon-rotation-alignment': 'viewport' },
      paint: { 'text-color': '#FFFFFF' } },
    { id: 'water-label', type: 'symbol', source: 'omt', 'source-layer': 'water_name', minzoom: 5,
      layout: { 'text-field': NAME, 'text-font': FONT_ITALIC, 'text-size': ['interpolate', ['linear'], ['zoom'], 5, 11, 14, 15], 'text-letter-spacing': 0.1, 'text-max-width': 8 },
      paint: { 'text-color': p.waterLabel, 'text-halo-color': p.water, 'text-halo-width': 1 } },
    { id: 'housenumber', type: 'symbol', source: 'omt', 'source-layer': 'housenumber', minzoom: 17.5,
      layout: { 'text-field': ['get', 'housenumber'], 'text-font': FONT, 'text-size': 10 },
      paint: { 'text-color': p.labelMuted, ...halo } },
    // Mekân adları seyrek tutulur (dükkânlar yok): uygulamanın kendi keşif işaretleriyle yarışmasın.
    { id: 'poi-dot', type: 'circle', source: 'omt', 'source-layer': 'poi', minzoom: 16.5,
      filter: ['all', ['has', 'name'], ['in', ['get', 'class'], ['literal', ['place_of_worship', 'museum', 'attraction', 'monument', 'castle', 'ruins', 'historic',
        'art_gallery', 'theatre', 'cinema', 'library', 'town_hall', 'hospital', 'college', 'school', 'university', 'stadium', 'railway', 'bus', 'ferry_terminal',
        'aerialway', 'park', 'zoo', 'viewpoint', 'information', 'fuel', 'police']]], ['<=', ['coalesce', ['get', 'rank'], 99], 14]],
      paint: { 'circle-radius': 3.2, 'circle-color': p.poiDot, 'circle-stroke-color': p.halo, 'circle-stroke-width': 1.2 } },
    { id: 'poi-label', type: 'symbol', source: 'omt', 'source-layer': 'poi', minzoom: 16.5,
      filter: ['all', ['has', 'name'], ['in', ['get', 'class'], ['literal', ['place_of_worship', 'museum', 'attraction', 'monument', 'castle', 'ruins', 'historic',
        'art_gallery', 'theatre', 'cinema', 'library', 'town_hall', 'hospital', 'college', 'school', 'university', 'stadium', 'railway', 'bus', 'ferry_terminal',
        'aerialway', 'park', 'zoo', 'viewpoint', 'information', 'fuel', 'police']]], ['<=', ['coalesce', ['get', 'rank'], 99], 14]],
      layout: { 'text-field': NAME, 'text-font': FONT, 'text-size': 11, 'text-anchor': 'top', 'text-offset': [0, 0.5], 'text-max-width': 8, 'text-optional': true },
      paint: { 'text-color': p.poi, ...halo } },
    { id: 'place-minor', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 12,
      filter: ['in', ['get', 'class'], ['literal', ['suburb', 'quarter', 'neighbourhood', 'hamlet', 'isolated_dwelling']]],
      layout: { 'text-field': ['upcase', NAME], 'text-font': FONT_BOLD, 'text-size': ['interpolate', ['linear'], ['zoom'], 12, 10, 16, 12],
        'text-letter-spacing': 0.12, 'text-max-width': 8 },
      paint: { 'text-color': p.labelMuted, ...halo } },
    { id: 'place-village', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 10,
      filter: ['==', ['get', 'class'], 'village'],
      layout: { 'text-field': NAME, 'text-font': FONT, 'text-size': ['interpolate', ['linear'], ['zoom'], 10, 11, 15, 14], 'text-max-width': 8 },
      paint: { 'text-color': p.label, ...halo } },
    { id: 'place-town', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 7, maxzoom: 15,
      filter: ['==', ['get', 'class'], 'town'],
      layout: { 'text-field': NAME, 'text-font': FONT_BOLD, 'text-size': ['interpolate', ['linear'], ['zoom'], 7, 11, 14, 17], 'text-max-width': 8 },
      paint: { 'text-color': p.city, ...halo } },
    { id: 'place-city', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 4, maxzoom: 14.5,
      filter: ['==', ['get', 'class'], 'city'],
      layout: { 'text-field': NAME, 'text-font': FONT_BOLD, 'text-size': ['interpolate', ['linear'], ['zoom'], 4, 11, 8, 15, 13, 21], 'text-max-width': 8,
        'symbol-sort-key': ['coalesce', ['get', 'rank'], 99] },
      paint: { 'text-color': p.city, ...halo, 'text-halo-width': 2 } },
    { id: 'place-country', type: 'symbol', source: 'omt', 'source-layer': 'place', maxzoom: 7,
      filter: ['==', ['get', 'class'], 'country'],
      layout: { 'text-field': ['upcase', NAME], 'text-font': FONT_BOLD, 'text-size': 13, 'text-letter-spacing': 0.2, 'text-max-width': 6 },
      paint: { 'text-color': p.labelMuted, ...halo } },
  ];

  return {
    version: 8,
    name: 'Veyora ' + theme,
    sources: { omt: { type: 'vector', url: 'https://tiles.openfreemap.org/planet', attribution: '© OpenFreeMap © OpenMapTiles © OpenStreetMap' } },
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    layers,
  };
}

/** Rota çizgilerinin altına ekleneceği ilk yazı katmanı (yol adları rotanın üstünde okunur). */
export const FIRST_LABEL_LAYER = 'road-label';
