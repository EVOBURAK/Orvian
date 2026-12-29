import { turkeyBorder } from '../../data/turkeyBorder';

/*
 * VEYORA HARİTA STİLİ (1 Aralık 2026) — Apple Haritalar yerine uygulamanın kendi haritası.
 * 28 Aralık 2026: keşif haritası uygulamanın lavanta ailesinde; navigasyon nötr kalır, açık ve koyu iki teması var.
 *
 * Veri: OpenFreeMap (OpenMapTiles şeması, OSM; anahtarsız, ücretsiz). Karo en çok z14'tür, MapLibre z22'ye kadar
 * ölçekleyerek çizer: cadde, sokak, patika, bina, kapı numarası (z17+) dahil. Stil burada sıfırdan yazıldı:
 *  - Orvian gündüz paleti: lavanta beyazı kara, yumuşak çivit mavisi su, nane yeşili park; otoyol bal rengi, devlet
 *    yolu açık sarı, caddeler beyaz + ince leylak kenar, patika kesikli, demiryolu çizgili.
 *  - TÜRKİYE ÖNE ÇIKAR: uzaktan mor parlamalı sınır ve büyük mor ad; il sınırları kesikli açık mor (yakında söner).
 *  - DÜNYA GÖRÜNÜR, YERLER YALNIZ TÜRKİYE'DE: kamera dünyaya kadar uzaklaşır (MAP_LIMITS). Dış ülkeler sade gri kara;
 *    yalnız ülke sınırları ve ülke adları görünür (yol, şehir, mekân adı yok). Keşif işaretleri yalnız Türkiye içinde.
 *  - Adlar Türkçe (name:tr → name), yol numaraları levha içinde (O- yeşil, D-/E- mavi; Türkiye levha renkleri).
 *  - z14'ten sonra binalar 3B yükselir (render_height); harita eğilince "perspektif" görünüm.
 *  - Temalar aynı katman kimlikleriyle: tema değişimi yalnız boya özelliklerini günceller (rota çizgileri kalır).
 */
/** day: keşif ve planlama · drive / night: navigasyonun açık ve koyu teması. */
export type MapTheme = 'day' | 'drive' | 'night';

type Palette = {
  background: string; residential: string; commercial: string; industrial: string; park: string; wood: string; grass: string;
  farmland: string; sand: string; wetland: string; cemetery: string; hospital: string; school: string; ice: string;
  water: string; waterLine: string; waterLabel: string; building: string; /** 3B binalar. */ tower: string; buildingLine: string;
  motorway: string; motorwayCase: string; trunk: string; trunkCase: string; primary: string; primaryCase: string;
  secondary: string; secondaryCase: string; minor: string; minorCase: string; service: string; path: string; track: string;
  rail: string; tunnelOpacity: number; label: string; labelMuted: string; halo: string; city: string; boundary: string;
  poi: string; poiDot: string; aeroway: string; pitch: string;
  /** Türkiye dışı: düz gri kara (yazı yok, etkileşim yok). */
  mask: string; maskLabel: string; border: string;
  /** Türkiye vurgusu (uzaktan bakışta sınır çizgisi + parlama, ülke adı) ve il sınırları. Evo moru. */
  turkey: string; turkeyGlow: string; province: string;
};

export const palettes: Record<MapTheme, Palette> = {
  // Gündüz (28 Aralık 2026): uygulamanın lavanta zeminiyle aynı aile. Kara lavanta beyazı, su yumuşak çivit mavisi, yeşil
  // alanlar nane, yollar beyaz + leylak kenar, otoyol bal rengi, yazılar mor mürekkep. Eski palet (sıcak kâğıt beyazı, canlı
  // mavi, çimen yeşili) arayüzden kopuk duruyordu. Renk yine yalnız anlam taşıyan yerde; anlamları değişmedi.
  day: {
    background: '#F6F3FB', residential: '#EEEAF5', commercial: '#F4EEF7', industrial: '#EDEAF2', park: '#D6EDDF', wood: '#CBE6D7',
    grass: '#E0F1E7', farmland: '#F2F3F4', sand: '#F8F0E2', wetland: '#D3EBE9', cemetery: '#DBEBE2', hospital: '#FBE6EC', school: '#F6EEE9',
    ice: '#FFFFFF', water: '#B7D0F7', waterLine: '#9CBCEF', waterLabel: '#3F5FA8', building: '#E7E2F0', tower: '#EBE7F3',
    buildingLine: '#D6CFE4', motorway: '#FFD795', motorwayCase: '#E6B565', trunk: '#FFEBC4', trunkCase: '#E2C893', primary: '#FFFFFF',
    primaryCase: '#C6BEDA', secondary: '#FFFFFF', secondaryCase: '#CFC8E0', minor: '#FFFFFF', minorCase: '#DAD4E8', service: '#FFFFFF',
    path: '#B7A6BD', track: '#C8BACB', rail: '#B7B1C6', tunnelOpacity: 0.5, label: '#463E5C', labelMuted: '#766E8C', halo: '#FFFFFF',
    city: '#1C1035', boundary: '#BAB1D0', poi: '#5C5475', poiDot: '#7A58D6', aeroway: '#EAE6F2', pitch: '#D0EADB',
    mask: '#E6E2EE', maskLabel: '#857D9A', border: '#C8C1D8',
    turkey: '#5B3CC4', turkeyGlow: '#A08CF5', province: '#B0A1DE',
  },
  // Navigasyonun iki teması arayüzün moruna çalmaz; ekranda tek canlı renk rota çizgisidir (kullanıcı isteği, 28 Aralık 2026).
  // Açık: sade, nötr, sıcak kâğıt beyazı kara; gökyüzü mavisi su, açık yeşil park, sarı otoyol.
  drive: {
    background: '#F5F4F0', residential: '#EDEBE6', commercial: '#F4F0EB', industrial: '#EFEEEB', park: '#DCEDD3', wood: '#D2E6C6',
    grass: '#E3F0DA', farmland: '#F4F3EC', sand: '#F6EEDB', wetland: '#D6EBE4', cemetery: '#E0ECD8', hospital: '#FBE6E5', school: '#F7EFE1',
    ice: '#FFFFFF', water: '#AAD3F2', waterLine: '#8FC1E8', waterLabel: '#3E78A8', building: '#ECEAE5', tower: '#EFEDE9',
    buildingLine: '#DEDAD3', motorway: '#FFD27F', motorwayCase: '#E2A94B', trunk: '#FFE8AE', trunkCase: '#E3C27C', primary: '#FFFFFF',
    primaryCase: '#C9C4BA', secondary: '#FFFFFF', secondaryCase: '#D0CBC2', minor: '#FFFFFF', minorCase: '#DAD6CE', service: '#FFFFFF',
    path: '#B9A58C', track: '#CBB89E', rail: '#B6B5B1', tunnelOpacity: 0.5, label: '#45474D', labelMuted: '#7A7C82', halo: '#FFFFFF',
    city: '#1F2126', boundary: '#BBB8C2', poi: '#5E6168', poiDot: '#4F7BD8', aeroway: '#ECEBE7', pitch: '#D6EACB',
    mask: '#E6E5E2', maskLabel: '#8C8B88', border: '#C8C6C2',
    turkey: '#5B3CC4', turkeyGlow: '#A08CF5', province: '#AFA2D8',
  },
  // Koyu (standart): çivit kara, mavi-gri yollar ve binalar, koyu yeşil parklar. Parlak rota en iyi bu zeminde seçilir.
  night: {
    background: '#283050', residential: '#2B3354', commercial: '#2D3556', industrial: '#29304F', park: '#24473F', wood: '#22423B',
    grass: '#26443E', farmland: '#2A3152', sand: '#34364A', wetland: '#243F47', cemetery: '#25433D', hospital: '#3A3150', school: '#32345A',
    ice: '#33395A', water: '#16244A', waterLine: '#1C2D58', waterLabel: '#7F9BD6', building: '#363F63', tower: '#3A4369',
    buildingLine: '#222944', motorway: '#C8913E', motorwayCase: '#6E4C1E', trunk: '#8F7748', trunkCase: '#4F4128', primary: '#56608A',
    primaryCase: '#262D4A', secondary: '#4D5781', secondaryCase: '#262D4A', minor: '#454F78', minorCase: '#252C48', service: '#3E4770',
    path: '#6E6C78', track: '#5F5D6C', rail: '#555D80', tunnelOpacity: 0.45, label: '#D6DBEC', labelMuted: '#97A0C2', halo: '#283050',
    city: '#F4F6FB', boundary: '#6E6880', poi: '#A9B1CF', poiDot: '#8E7CC3', aeroway: '#2E3557', pitch: '#26443E',
    mask: '#222622', maskLabel: '#5A5F58', border: '#4B504A',
    turkey: '#B79DF0', turkeyGlow: '#7B4DE0', province: '#7A6AA6',
  },
};

const FONT = ['Noto Sans Regular'];
const FONT_BOLD = ['Noto Sans Bold'];
const FONT_ITALIC = ['Noto Sans Italic'];
const NAME = ['coalesce', ['get', 'name:tr'], ['get', 'name'], ['get', 'name:latin']];

/** Zoom'a göre üstel genişlik: [[z, px], ...] */
const width = (...stops: Array<[number, number]>) => ['interpolate', ['exponential', 1.45], ['zoom'], ...stops.flat()];

type Layer = Record<string, unknown> & { id: string };

/**
 * ŞİMDİLİK YALNIZ TÜRKİYE: dünya dikdörtgeninden Türkiye halkaları oyulur; bu gri örtü yollar/binalar/yazıların
 * üstüne serilir (dış ülkeler düz gri), ardından su yeniden çizilir (denizler mavi kalsın). Yazılar Türkiye
 * içinde süzülür (within, sadeleştirilmiş sınır).
 */
export function turkeyMask() {
  const { mask } = turkeyBorder();
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]], ...mask] } };
}
export function turkeyOutline() {
  const { rings } = turkeyBorder();
  return { type: 'Feature', properties: {}, geometry: { type: 'MultiLineString', coordinates: rings.filter((ring) => ring.length > 60) } };
}
/** Yazı süzgecinin poligonu (sadeleştirilmiş Türkiye). */
export function turkeyWithin() {
  return { type: 'MultiPolygon', coordinates: turkeyBorder().simple.map((ring) => [ring]) };
}
// Sayfaya gömülürken büyük geometriler bir kez yazılır; stilde yer tutucu kalır (veyoraMapHtml doldurur).
const COMPACT = { mask: '__TR_MASK__', outline: '__TR_OUTLINE__', within: '__TR_WITHIN__' };
/** Uzaktan bakışta görünen, yakınlaştıkça sönen değer: [[z, değer], …] doğrusal. */
const byZoom = (...stops: Array<[number, number]>) => ['interpolate', ['linear'], ['zoom'], ...stops.flat()];
let compact = false;
function insideTurkey() {
  return ['within', compact ? COMPACT.within : turkeyWithin()];
}
/** Yazı katmanının süzgecine "Türkiye içinde" koşulu ekler. */
function onlyTurkey(layer: Layer): Layer {
  const filter = layer.filter as unknown[] | undefined;
  return { ...layer, filter: filter ? ['all', insideTurkey(), filter] : insideTurkey() };
}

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
    line('rail-hatch', ['all', brunnel, ['==', ['get', 'class'], 'rail']], p.rail, width([14, 3], [16, 6], [20, 10]), { 'line-dasharray': [0.2, 4] }, 14),
  ];
}

/** `placeholders`: sınır geometrileri yerine yer tutucu (WebView sayfasına bir kez gömülür). */
export function veyoraStyle(theme: MapTheme, placeholders = false) {
  compact = placeholders;
  const p = palettes[theme];
  const fill = (id: string, layer: string, filter: unknown, color: string, minzoom = 0, extra: Record<string, unknown> = {}): Layer => ({
    id, type: 'fill', source: 'omt', 'source-layer': layer, minzoom, ...(filter ? { filter } : {}), paint: { 'fill-color': color, 'fill-antialias': true, ...extra },
  });
  const landcover = (id: string, classes: string[], color: string, minzoom = 0) =>
    fill(id, 'landcover', ['in', ['get', 'class'], ['literal', classes]], color, minzoom);
  const landuse = (id: string, classes: string[], color: string, minzoom = 0) =>
    fill(id, 'landuse', ['in', ['get', 'class'], ['literal', classes]], color, minzoom);
  const halo = { 'text-halo-color': p.halo, 'text-halo-width': 1.6, 'text-halo-blur': 0.4 };

  const base: Layer[] = [
    { id: 'background', type: 'background', paint: { 'background-color': p.background } },
    // Arazi örtüsü verisi 7. ölçekten itibaren var (ölçüldü); eskiden 9'dan önce çizilmiyordu ve uzaklaşınca harita griye dönüyordu.
    landcover('farmland', ['farmland'], p.farmland, 7),
    landuse('residential', ['residential', 'suburb', 'neighbourhood'], p.residential, 8),
    landuse('commercial', ['commercial', 'retail'], p.commercial, 12),
    landuse('industrial', ['industrial', 'garages', 'railway', 'quarry'], p.industrial, 12),
    landcover('grass', ['grass'], p.grass, 7),
    landcover('wood', ['wood'], p.wood),
    landcover('wetland', ['wetland'], p.wetland, 7),
    landcover('sand', ['sand'], p.sand, 7),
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
    // Binalar her ölçekte düz taban olarak çizilir; z14'ten sonra üstüne 3B gövde yükselir (harita eğilince belirgin).
    { id: 'building', type: 'fill', source: 'omt', 'source-layer': 'building', minzoom: 13,
      paint: { 'fill-color': p.building, 'fill-outline-color': p.buildingLine, 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 13, 0, 14, 1] } },
    ...roads(p, 'tunnel-', []),
    ...roads(p, '', []),
    ...roads(p, 'bridge-', []),
    // İl sınırları (yalnız Türkiye'de görünür: dışarısı örtünün altında kalır). Kesikli, açık mor; şehir ölçeğinde söner.
    { id: 'boundary-state', type: 'line', source: 'omt', 'source-layer': 'boundary', minzoom: 5,
      filter: ['all', ['==', ['get', 'admin_level'], 4], ['!=', ['get', 'maritime'], 1]],
      layout: { 'line-join': 'round' },
      paint: { 'line-color': p.province, 'line-width': byZoom([5, 0.9], [8, 1.6], [12, 2.2]), 'line-dasharray': [2.5, 1.6],
        'line-opacity': byZoom([5, 0.55], [7, 0.75], [12, 0.5], [14, 0]) } },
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
    // ── Türkiye dışı örtü (yol adlarının üstünde, yer adlarının altında) ──
    // İl sınırları kıyıdan kesik: Boğaz, Haliç, Marmara örtünün altında kalır. Bu yüzden su örtünün üstünde yeniden
    // çizilir (denizler mavi), ardından köprüler suyun üstünde yeniden çizilir (Boğaz/Haliç/Çanakkale köprüleri).
    { id: 'turkey-mask', type: 'fill', source: 'turkey-mask', paint: { 'fill-color': p.mask, 'fill-antialias': false } },
    { id: 'water-over', type: 'fill', source: 'omt', 'source-layer': 'water', filter: ['!=', ['get', 'brunnel'], 'tunnel'],
      paint: { 'fill-color': p.water } },
    ...roads(p, 'bridge-', []).map((layer) => ({ ...layer, id: layer.id + '-top' })),
    // 3B binalar örtünün ÜSTÜNDE: eğik görünümde kıyıdaki yüksek binaların Boğaz'a taşan kısmı kesilmesin.
    { id: 'building-3d', type: 'fill-extrusion', source: 'omt', 'source-layer': 'building', minzoom: 14.5,
      paint: {
        // Tek renk: yüksekliğe göre renk veren ifade, tema her değiştiğinde ekrandaki bütün karoları baştan hazırlatıyordu.
        'fill-extrusion-color': p.tower,
        'fill-extrusion-height': ['interpolate', ['linear'], ['zoom'], 14.5, 0, 15.2, ['coalesce', ['get', 'render_height'], 6]],
        'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
        'fill-extrusion-opacity': 0.85,
        'fill-extrusion-vertical-gradient': true,
      } },
    // Türkiye vurgusu: uzaktan bakışta Türkiye mor parlamalı bir çizgiyle çevrilir (dünyada hemen seçilsin);
    // yakınlaştıkça söner (kıyı çizgisi şehir ölçeğinde rahatsız etmesin).
    { id: 'turkey-glow', type: 'line', source: 'turkey-outline', maxzoom: 10, layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': p.turkeyGlow, 'line-width': byZoom([1, 5], [5, 11], [9, 16]), 'line-blur': byZoom([1, 4], [9, 10]),
        'line-opacity': byZoom([1, 0.45], [5, 0.32], [7, 0.1], [8, 0]) } },
    { id: 'turkey-line', type: 'line', source: 'turkey-outline', maxzoom: 12, layout: { 'line-join': 'round', 'line-cap': 'round' },
      paint: { 'line-color': p.turkey, 'line-width': byZoom([1, 1.1], [5, 1.8], [9, 1.4]), 'line-opacity': byZoom([1, 0.95], [6, 0.75], [7.5, 0.3], [9, 0]) } },
    // Dünya görünümü: ülke sınırları örtünün üstünde (dış ülkeler gri ama şekilleri seçilsin).
    { id: 'world-border', type: 'line', source: 'omt', 'source-layer': 'boundary', minzoom: 0,
      filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1], ['!=', ['get', 'disputed'], 1]],
      layout: { 'line-join': 'round' },
      paint: { 'line-color': p.border, 'line-width': ['interpolate', ['linear'], ['zoom'], 1, 0.5, 5, 1, 10, 1.8], 'line-opacity': 0.8 } },
    // ── Rota çizgileri buraya eklenir (FIRST_LABEL'dan önce): örtünün ve köprülerin üstünde, yer adlarının altında ──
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
      paint: { 'circle-radius': 3, 'circle-color': p.poiDot, 'circle-stroke-color': p.halo, 'circle-stroke-width': 1.4 } },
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
      layout: { 'text-field': NAME, 'text-font': FONT_BOLD, 'text-size': ['interpolate', ['linear'], ['zoom'], 7, 11, 14, 16], 'text-max-width': 8 },
      paint: { 'text-color': p.city, ...halo } },
    { id: 'place-city', type: 'symbol', source: 'omt', 'source-layer': 'place', minzoom: 4, maxzoom: 14.5,
      filter: ['==', ['get', 'class'], 'city'],
      layout: { 'text-field': NAME, 'text-font': FONT_BOLD, 'text-size': ['interpolate', ['linear'], ['zoom'], 4, 11, 8, 14, 13, 20], 'text-max-width': 8,
        'symbol-sort-key': ['coalesce', ['get', 'rank'], 99] },
      paint: { 'text-color': p.city, ...halo, 'text-halo-width': 2 } },
    // Ülke adları her yerde (dünya görünümünde yön bulmak için); Türkiye dışında başka yazı yok.
    { id: 'place-country', type: 'symbol', source: 'omt', 'source-layer': 'place', maxzoom: 7,
      filter: ['all', ['==', ['get', 'class'], 'country'], ['!=', ['get', 'iso_a2'], 'TR']],
      layout: { 'text-field': ['upcase', NAME], 'text-font': FONT_BOLD, 'text-size': ['interpolate', ['linear'], ['zoom'], 1, 9, 4, 12, 6, 13],
        'text-letter-spacing': 0.2, 'text-max-width': 6, 'symbol-sort-key': ['coalesce', ['get', 'rank'], 99] },
      paint: { 'text-color': p.maskLabel, ...halo } },
    // Türkiye'nin adı ayrı katmanda ve en üstte (önce yerleşir, komşu ülke adları ona yer açar): büyük, mor.
    { id: 'turkey-name', type: 'symbol', source: 'omt', 'source-layer': 'place', maxzoom: 6.5,
      filter: ['all', ['==', ['get', 'class'], 'country'], ['==', ['get', 'iso_a2'], 'TR']],
      layout: { 'text-field': ['upcase', NAME], 'text-font': FONT_BOLD, 'text-size': byZoom([1, 9], [3, 12], [5, 17], [6, 19]),
        'text-letter-spacing': byZoom([1, 0.08], [4, 0.3]), 'symbol-sort-key': 0 },
      paint: { 'text-color': p.turkey, 'text-halo-color': p.halo, 'text-halo-width': 2, 'text-opacity': byZoom([5.5, 1], [6.5, 0]) } },
  ];

  // Türkiye dışında yalnız ülke ve deniz adları; şehir/köy/mekân yazıları "within" ile Türkiye'ye süzülür.
  // (Yol adları örtünün altında kaldığı için süzülmez.)
  const labelled = new Set(['housenumber', 'poi-dot', 'poi-label', 'place-minor', 'place-village', 'place-town', 'place-city']);
  const layers = base.filter((layer) => layer.id !== 'boundary-country')
    .map((layer) => labelled.has(layer.id) ? onlyTurkey(layer) : layer);

  return {
    version: 8,
    name: 'Orvian ' + theme,
    sources: {
      omt: { type: 'vector', url: 'https://tiles.openfreemap.org/planet', attribution: '© OpenFreeMap © OpenMapTiles © OpenStreetMap' },
      'turkey-mask': { type: 'geojson', data: placeholders ? COMPACT.mask : turkeyMask(), tolerance: 0.5, buffer: 16 },
      'turkey-outline': { type: 'geojson', data: placeholders ? COMPACT.outline : turkeyOutline(), tolerance: 0.4 },
    },
    glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
    layers,
  };
}

/**
 * Kamera sınırı: yok (dünya görünür) ve en uzak yakınlık dünya ölçeği. Yerler yine yalnız Türkiye'de: tarama, arama,
 * raptiye ve hazır yer listesi Türkiye içine süzülür (nearbyPlaces, geocoding, MapScreen).
 */
export const MAP_LIMITS = { bounds: null as [[number, number], [number, number]] | null, minZoom: 1.2 };

/** Rota çizgileri bu katmandan hemen önce eklenir: Türkiye örtüsünün ve köprülerin üstünde, yer adlarının altında. */
export const FIRST_LABEL_LAYER = 'water-label';

/** `theme` temasının `base` temasından farklı boyaları: { katman: { özellik: değer } } (sayfaya ikinci bir stil gömmemek için). */
export function themePaint(theme: MapTheme, base: MapTheme) {
  const from = new Map(veyoraStyle(base, true).layers.map((layer) => [layer.id, layer.paint as Record<string, unknown> | undefined]));
  const changed: Record<string, Record<string, unknown>> = {};
  for (const layer of veyoraStyle(theme, true).layers) {
    for (const [name, value] of Object.entries((layer.paint ?? {}) as Record<string, unknown>)) {
      if (JSON.stringify(value) !== JSON.stringify(from.get(layer.id)?.[name])) (changed[layer.id] ??= {})[name] = value;
    }
  }
  return changed;
}
