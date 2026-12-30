import { useStored } from '../../features/storage';
import { palettes, themePaint, type Palette } from './veyoraStyle';

/*
 * HARİTA GÖRÜNÜMLERİ (30 Aralık 2026): aynı harita, başka renk ailesi. Yalnız keşif haritasının gündüz hâlini değiştirir;
 * navigasyonun açık ve koyu teması ile karanlık tema okunurluk için hep aynı kalır.
 * Yol türü, park ve su her görünümde ayırt edilir. "Orvian" ve "Lavanta" herkese açık, ötekiler Plus (data/plus.ts mapLook).
 */
export type MapLookId = 'orvian' | 'lavanta' | 'atlas' | 'gunbatimi' | 'buzul' | 'yayla' | 'gece';

export type MapLook = {
  label: string;
  palette: Partial<Palette>;
  /** Uzak bakışta yükseklik renkleri: deniz kıyısından zirveye altı ton (0, 250, 700, 1300, 2200, 3200 m). */
  relief: [string, string, string, string, string, string];
  /** Şehir odağında ilin dışı, sınır çizgisi ve parlaması. */
  focus: { mask: string; line: string; glow: string };
  /** Arazi gölgesinin rengi (#RRGGBB). */
  shade: string;
};

export const mapLooks: Record<MapLookId, MapLook> = {
  // Varsayılan: serin beyaz kara, açık mavi su. Arayüzün mavisiyle aynı aile (kullanıcı isteği: beyaz temada mor yakışmıyor).
  orvian: {
    label: 'Orvian',
    palette: {},
    relief: ['#DCEFE2', '#E3F0E3', '#EEF0E6', '#EEEBE4', '#E0DFE0', '#FAFBFD'],
    focus: { mask: '#DFE4EA', line: '#1F5FC4', glow: '#6FA8F5' }, shade: '#3E4C60',
  },
  lavanta: {
    label: 'Lavanta',
    palette: {
      background: '#F6F3FB', residential: '#EEEAF5', commercial: '#F4EEF7', industrial: '#EDEAF2', park: '#D6EDDF', wood: '#CBE6D7',
      grass: '#E0F1E7', farmland: '#F2F3F4', sand: '#F8F0E2', wetland: '#D3EBE9', cemetery: '#DBEBE2', hospital: '#FBE6EC', school: '#F6EEE9',
      water: '#B7D0F7', waterLine: '#9CBCEF', waterLabel: '#3F5FA8', building: '#E7E2F0', tower: '#EBE7F3', buildingLine: '#D6CFE4',
      primaryCase: '#C6BEDA', secondaryCase: '#CFC8E0', minorCase: '#DAD4E8', path: '#B7A6BD', track: '#C8BACB', rail: '#B7B1C6', label: '#463E5C',
      labelMuted: '#766E8C', city: '#1C1035', boundary: '#BAB1D0', poi: '#5C5475', poiDot: '#7A58D6', aeroway: '#EAE6F2', pitch: '#D0EADB',
      mask: '#E6E2EE', maskLabel: '#857D9A', border: '#C8C1D8', turkey: '#5B3CC4', turkeyGlow: '#A08CF5', province: '#B0A1DE',
    },
    relief: ['#DDEFE4', '#E4F0E6', '#EEEFEA', '#EFEAEC', '#E3DAE8', '#FBF9FE'],
    focus: { mask: '#E3DEEC', line: '#5B3CC4', glow: '#A08CF5' }, shade: '#4C4068',
  },
  // Eski basılı atlas: krem kâğıt, solgun yeşil, kiremit yollar.
  atlas: {
    label: 'Atlas',
    palette: {
      background: '#F6EDD9', residential: '#EFE3CA', commercial: '#F2E4CC', industrial: '#EBDFC8', park: '#D3DDB2', wood: '#C3D2A2', grass: '#DDE4BE',
      farmland: '#F3EACF', sand: '#F5E3B8', wetland: '#CBDDC8', cemetery: '#D8DFBC', hospital: '#F3D9CB', school: '#F1E0BE', ice: '#FFFBF2',
      water: '#A5CBC9', waterLine: '#82B1B0', waterLabel: '#33686A', building: '#E6D8BC', tower: '#EADDC4', buildingLine: '#D3C1A0',
      motorway: '#E08B5B', motorwayCase: '#B5623A', trunk: '#EFB67E', trunkCase: '#C68A52', primary: '#FFF9EA', primaryCase: '#C3AB84',
      secondary: '#FFFBF0', secondaryCase: '#CDB891', minor: '#FFFCF4', minorCase: '#DAC9A8', service: '#FFFCF4', path: '#A98D62', track: '#B99F76', rail: '#A89A80',
      label: '#4B3B26', labelMuted: '#7D6A4C', halo: '#FBF4E4', city: '#2B1D0E', boundary: '#B79E78', poi: '#6A5636', poiDot: '#B4562C', aeroway: '#EADFC8', pitch: '#CEDAAB',
      mask: '#E3D8C2', maskLabel: '#8C7B5E', border: '#C2B08E', turkey: '#A3431F', turkeyGlow: '#E3A070', province: '#C9A27C',
    },
    relief: ['#D9E2BC', '#E3E5BF', '#EFE3BD', '#E9D3A6', '#DBBF93', '#FBF5E8'],
    focus: { mask: '#DFD2B8', line: '#A3431F', glow: '#E3A070' }, shade: '#6A4E2C',
  },
  gunbatimi: {
    label: 'Gün batımı',
    palette: {
      background: '#FDF1EA', residential: '#F9E5DC', commercial: '#FBE4DF', industrial: '#F3E2DC', park: '#DDE6C6', wood: '#D0DDB8', grass: '#E6ECD2',
      farmland: '#FBEFE2', sand: '#FCE5BE', wetland: '#D8E2D4', cemetery: '#E0E6CE', hospital: '#FBD9D9', school: '#FBE7CC',
      water: '#9FB9E0', waterLine: '#839FD0', waterLabel: '#3E558F', building: '#F1D9CF', tower: '#F4DED5', buildingLine: '#E2C3B7',
      motorway: '#FF9E6B', motorwayCase: '#D8703C', trunk: '#FFC48E', trunkCase: '#DE9856', primaryCase: '#DDBBAE', secondaryCase: '#E4C6BA', minorCase: '#ECD5CB',
      path: '#C39784', track: '#CFA895', rail: '#C2A9A3', label: '#57383A', labelMuted: '#8B6664', halo: '#FFF8F4', city: '#33161D', boundary: '#CFA5A0',
      poi: '#714C4B', poiDot: '#E0524A', aeroway: '#F3E0D9', pitch: '#D8E2C0', mask: '#EEDDD6', maskLabel: '#967A74', border: '#D6B9B0',
      turkey: '#C53B4E', turkeyGlow: '#FF9C86', province: '#E0A59A',
    },
    relief: ['#E3EACC', '#EDECCF', '#F8E6CD', '#F7D5BE', '#E8BFB4', '#FFF7F2'],
    focus: { mask: '#EAD6CE', line: '#C53B4E', glow: '#FF9C86' }, shade: '#6E3A3E',
  },
  // Neredeyse tek renk: işaretler ve rota öne çıkar.
  buzul: {
    label: 'Buzul',
    palette: {
      background: '#F7FAFB', residential: '#EFF4F6', commercial: '#F2F5F7', industrial: '#EDF2F4', park: '#DDEEEC', wood: '#D2E7E5', grass: '#E5F2F0',
      farmland: '#F4F8F8', sand: '#F3F2EC', wetland: '#DAEDEE', cemetery: '#E0EDEB', hospital: '#F6EAEE', school: '#F3F2EC',
      water: '#C3E2EC', waterLine: '#A3D0DE', waterLabel: '#3D7888', building: '#E6EDF0', tower: '#EBF1F3', buildingLine: '#D3DEE3',
      motorway: '#BFD3DE', motorwayCase: '#8FAEBE', trunk: '#D6E3EA', trunkCase: '#A9C1CD', primaryCase: '#BDCED6', secondaryCase: '#C9D7DD', minorCase: '#D7E2E6',
      path: '#A9BBC1', track: '#B9C8CD', rail: '#B2C0C6', label: '#3D5058', labelMuted: '#71858D', city: '#13242B', boundary: '#B3C4CB', poi: '#566A72', poiDot: '#2A97B5',
      aeroway: '#EAF0F2', pitch: '#D8EBE8', mask: '#E4EBEE', maskLabel: '#81929A', border: '#C5D1D6', turkey: '#1B7C99', turkeyGlow: '#7CCBE0', province: '#9CC3D0',
    },
    relief: ['#E0F0EE', '#E6F2F0', '#EEF4F3', '#EDF1F2', '#DFE7EB', '#FFFFFF'],
    focus: { mask: '#E0E8EB', line: '#1B7C99', glow: '#7CCBE0' }, shade: '#4B6570',
  },
  // Doğa öne çıkar: orman, çayır ve patika belirgin.
  yayla: {
    label: 'Yayla',
    palette: {
      background: '#F1F5E9', residential: '#E8ECDD', commercial: '#F0EFE0', industrial: '#E6E9DC', park: '#B9DFA6', wood: '#A3D18F', grass: '#CDE8B8',
      farmland: '#EAF1D4', sand: '#F5EAC6', wetland: '#BFE2D3', cemetery: '#CFE4BD', hospital: '#F8E3DD', school: '#F3EBD2',
      water: '#8FCDE6', waterLine: '#6CB7D8', waterLabel: '#1F6785', building: '#E1E3D2', tower: '#E6E8D9', buildingLine: '#CDD1B9',
      motorway: '#FFCE6B', motorwayCase: '#D79E33', trunk: '#FFE5A3', trunkCase: '#D9BB6C', primaryCase: '#BFC6A8', secondaryCase: '#CBD1B6', minorCase: '#D6DBC4',
      path: '#9A6B34', track: '#A98250', rail: '#ABAF9C', label: '#34442B', labelMuted: '#66775A', halo: '#FBFDF6', city: '#142410', boundary: '#A9B893', poi: '#4A5E3F', poiDot: '#3C8C3A',
      aeroway: '#E5E8DB', pitch: '#B4DDA0', mask: '#DDE3D2', maskLabel: '#7C8870', border: '#BAC4A8', turkey: '#2E7D32', turkeyGlow: '#8ED08A', province: '#93BD8B',
    },
    relief: ['#C3E4B0', '#D0E8B6', '#E1EAB9', '#E8DEB0', '#D5C3A0', '#FAFBF4'],
    focus: { mask: '#D6DECA', line: '#2E7D32', glow: '#8ED08A' }, shade: '#3F5230',
  },
  // Aydınlık temada da koyu harita. Boya gönderilmez: MapScreen bu görünümde haritanın kendi gece temasını açar.
  gece: { label: 'Gece mavisi', palette: palettes.night, relief: ['#1F3338', '#22383A', '#2E3A3C', '#3A3B3E', '#46434A', '#5B5D6B'],
    focus: { mask: '#1A1D1A', line: '#9CBDF5', glow: '#4F86E6' }, shade: '#050814' },
};

/** Harita sayfasına giden görünüm: gömülü gündüz stilinden farklı boyalar ve gölge renkleri. */
export function lookPaint(id: MapLookId) {
  const { palette, relief, focus, shade } = mapLooks[id];
  return { paint: themePaint({ ...palettes.day, ...palette }, 'day'), relief, focus, shade };
}
export type MapLookPaint = ReturnType<typeof lookPaint>;

const painted = new Map<MapLookId, MapLookPaint>();
/** Bir kez hesaplanır: aynı nesne döner, harita yalnız görünüm değişince yeniden boyanır. */
export function mapLookPaint(id: MapLookId) {
  // Varsayılan görünüm sayfanın kendi stili, gece de kendi teması: ikisinde de hiçbir şey gönderilmez.
  if (id === 'orvian' || id === 'gece') return undefined;
  let look = painted.get(id);
  if (!look) painted.set(id, look = lookPaint(id));
  return look;
}

export function useMapLook() {
  const [stored, setStored] = useStored<MapLookId>('map.look', 'orvian');
  return [mapLooks[stored] ? stored : 'orvian', setStored] as const;
}
